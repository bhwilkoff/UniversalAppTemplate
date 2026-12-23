-- Four ways someone could read or reach a cohort that is not theirs
-- (audit of December 23, 2026).

-- 1. A person's enrollment row is theirs to edit (app details, leaving),
--    but which cohort it is in is not: moving it skipped the invitation
--    and opened that cohort's private work. Only an account merge
--    (hs.merging) moves a row. create or replace keeps the trigger.
create or replace function private.guard_enrollment() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_setting('hs.merging', true) = 'on' then return new; end if;
  if auth.uid() is null then return new; end if;
  if new.cohort_id is distinct from old.cohort_id or new.user_id is distinct from old.user_id
     or new.joined_at is distinct from old.joined_at then
    raise exception 'An enrollment stays with its cohort and its person.';
  end if;
  if private.teaches(new.cohort_id) then
    return new;
  end if;
  if new.role is distinct from old.role then
    raise exception 'Only the cohort''s teachers change someone''s role.';
  end if;
  if new.status is distinct from old.status and new.status <> 'left' then
    raise exception 'Joining again is done from your account page, while the cohort is open.';
  end if;
  return new;
end;
$$;

-- 2. A public showcase can publish its Meet link to the whole web. The link
--    is then no proof of being in the cohort, so that code makes no guests.
--    Members and leaders still come in as themselves.
create function private.published_call(k text) returns boolean
language sql stable security definer set search_path = 'public' as $$
  select exists (
    select 1 from public.sessions s join public.cohorts co on co.id = s.cohort_id
     where s.public_showcase and s.showcase_shares_link and co.status <> 'draft'
       and s.meet_url ilike '%' || k || '%');
$$;
revoke all on function private.published_call(text) from public, anon, authenticated;

create or replace function public.join_call(code text, guest_name text default null) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare
  me uuid := auth.uid();
  k text := lower(trim(code));
  c uuid;
  known text;
begin
  if me is null or k !~ '^[a-z]{3}-[a-z]{4}-[a-z]{3}$' then return null; end if;
  c := private.call_cohort(k);
  if c is null then return null; end if;
  if private.teaches(c) or exists (select 1 from public.enrollments e where e.cohort_id = c and e.user_id = me and e.status <> 'left') then
    return c;
  end if;
  if private.published_call(k) then return null; end if;
  select coalesce(p.display_name, p.github_login) into known from public.profiles p where p.id = me;
  insert into public.call_guests (cohort_id, user_id, name)
  values (c, me, coalesce(nullif(left(trim(guest_name), 80), ''), left(known, 80)))
  on conflict (cohort_id, user_id) do update
    set name = coalesce(nullif(left(trim(guest_name), 80), ''), public.call_guests.name);
  return c;
end;
$$;

-- 3. A cohort's repository and team decide what the server changes on GitHub
--    in Human Shaped's name, so a leader cannot point them anywhere. The
--    server function writes them when it makes them (it has no signed-in
--    person); an admin may still name them by hand. Clearing stays open.
create function private.guard_cohort_github() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is null or private.is_admin() then return new; end if;
  if tg_op = 'INSERT' then
    if new.github_repo is null and new.github_team is null then return new; end if;
  elsif (new.github_repo is not distinct from old.github_repo or new.github_repo is null)
    and (new.github_team is not distinct from old.github_team or new.github_team is null) then
    return new;
  end if;
  raise exception 'Only an admin names a cohort''s repository or team by hand. Use Set up the repository instead.';
end;
$$;
revoke all on function private.guard_cohort_github() from public, anon, authenticated;
create trigger cohorts_guard_github before insert or update on public.cohorts
  for each row execute function private.guard_cohort_github();

-- 4. Leaving ends a call guest's way in too, as removing someone already did,
--    including a second account a leader tied to this person.
do $do$
declare d text; was text;
begin
  d := pg_get_functiondef('private.forget_member(uuid,uuid)'::regprocedure); was := d;
  d := replace(d, 'delete from public.app_hides where cohort_id = c and user_id = u;',
    'delete from public.app_hides where cohort_id = c and user_id = u;
  delete from public.call_guests where cohort_id = c and (user_id = u or member_id = u);');
  if d = was then raise exception 'forget_member did not change'; end if;
  execute d;
end $do$;

-- Guest rows left behind by people who have since left.
delete from public.call_guests g using public.enrollments e
 where e.cohort_id = g.cohort_id and e.status = 'left' and e.user_id in (g.user_id, g.member_id);
