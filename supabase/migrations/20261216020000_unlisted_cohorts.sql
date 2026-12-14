-- A cohort people join by its leader's invitation link, never listed
-- (research/cohorts/GOOGLE-COHORT-DESIGN.md, B2 and build step 4). Ben's
-- decision, December 14, 2026: joining is by the leader's invite link only;
-- the cohort is never listed on the public cohorts page; any Google account
-- can use the link. And: "I don't want to create any barriers for them
-- joining a meeting or the cohort in general."
--
-- 1. cohorts.listed (default true, so every cohort that exists stays as it
--    is). The public read and the join rule accept a cohort only when it is
--    listed, or the reader is in it.
-- 2. The token is not a column of cohorts: every member reads a cohort's
--    row, and a role's column grants are all or nothing, so a member would
--    hold the link. cohort_invites keeps one random token per cohort
--    (122 random bits, as polls use), readable only by the cohort's
--    leaders, never by an agent, and changed only by new_invitation_link.
-- 3. join_cohort(t) joins whoever holds a right token, and nothing
--    else: a wrong, missing, or another cohort's token never joins, and a
--    draft or finished cohort cannot be joined. cohort_by_invite(t)
--    gives the join card its facts before sign-in.
-- 4. "Suggested account" (details.suggest_domain) is a mark pages read.
--    No policy, trigger, or function reads it, so nothing blocks anyone.

alter table public.cohorts add column listed boolean not null default true;
alter table public.cohorts add constraint cohorts_suggest_domain_shape check (
  details ->> 'suggest_domain' is null
  or (char_length(details ->> 'suggest_domain') <= 100
      and details ->> 'suggest_domain' ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'));

-- The signed-out cohort listing reads only its twelve columns (20261211160000);
-- the policy below reads listed, so anyone may see that column.
grant select (listed) on public.cohorts to anon;

create table public.cohort_invites (
  cohort_id  uuid primary key references public.cohorts (id) on delete cascade,
  token      uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now()
);
alter table public.cohort_invites enable row level security;
create policy cohort_invites_read on public.cohort_invites for select to authenticated
  using (private.teaches(cohort_id) and private.not_an_agent());

create function private.make_cohort_invite() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.cohort_invites (cohort_id) values (new.id) on conflict do nothing;
  return new;
end;
$$;
revoke all on function private.make_cohort_invite() from public, anon, authenticated;
create trigger cohort_gets_invite after insert on public.cohorts
  for each row execute function private.make_cohort_invite();
insert into public.cohort_invites (cohort_id) select id from public.cohorts on conflict do nothing;

-- A new link for the same cohort: the old one stops working. Its leaders only.
create function public.new_invitation_link(c uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  t uuid;
begin
  if auth.uid() is null or not private.not_an_agent() or not private.teaches(c) then
    raise exception 'Only a leader of this cohort can do this.';
  end if;
  update public.cohort_invites set token = gen_random_uuid(), created_at = now()
    where cohort_id = c returning token into t;
  if t is null then
    insert into public.cohort_invites (cohort_id) values (c) returning token into t;
  end if;
  return t;
end;
$$;
revoke all on function public.new_invitation_link(uuid) from public, anon;
grant execute on function public.new_invitation_link(uuid) to authenticated;

-- Who may see a cohort: a cohort that is listed, or one the reader is in or
-- made; never a draft but to its leaders.
drop policy cohorts_read on public.cohorts;
create policy cohorts_read on public.cohorts for select to anon, authenticated
  using ((status <> 'draft' and (listed or private.in_cohort(id)))
         or created_by = auth.uid() or private.teaches(id));

drop policy enrollments_join on public.enrollments;
create policy enrollments_join on public.enrollments for insert to authenticated
  with check (user_id = auth.uid() and role = 'student' and status = 'enrolled' and exists (
    select 1 from public.cohorts c where c.id = cohort_id and c.status = 'open' and c.listed));

-- The Google address a person signs in with becomes their calendar address
-- for the cohort, unless they chose one (also used by the enrollment trigger).
create function private.set_calendar_address(c uuid, u uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  addr text;
begin
  select i.identity_data ->> 'email' into addr
    from auth.identities i
   where i.user_id = u and i.provider = 'google'
     and i.identity_data ->> 'email' ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
     and char_length(i.identity_data ->> 'email') <= 254
   order by i.last_sign_in_at desc nulls last, i.created_at desc nulls last, i.id
   limit 1;
  if addr is not null then
    insert into public.calendar_contacts (cohort_id, user_id, email) values (c, u, addr)
      on conflict (cohort_id, user_id) do nothing;
  end if;
end;
$$;
revoke all on function private.set_calendar_address(uuid, uuid) from public, anon, authenticated;

create or replace function private.enrollment_calendar_address() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.set_calendar_address(new.cohort_id, new.user_id);
  return new;
end;
$$;

-- Join by invitation link. Open and running cohorts take people (as
-- mentors do); a leader of the cohort needs no enrollment.
create function public.join_cohort(t uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  c public.cohorts;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if not private.not_an_agent() then
    raise exception 'Joining a cohort is done by the person, on humanshaped.org.';
  end if;
  select k.* into c from public.cohorts k
    join public.cohort_invites i on i.cohort_id = k.id
   where t is not null and i.token = t;
  if c.id is null then raise exception 'That invitation link does not work.'; end if;
  if c.status not in ('open', 'running') then raise exception 'That cohort is not taking people now.'; end if;
  if not private.teaches(c.id) then
    -- Someone who left comes back with a fresh row (as a mentor does).
    delete from public.enrollments where cohort_id = c.id and user_id = me and status = 'left';
    insert into public.enrollments (cohort_id, user_id, role, status) values (c.id, me, 'student', 'enrolled')
      on conflict (cohort_id, user_id) do nothing;
    perform private.set_calendar_address(c.id, me);
  end if;
  return jsonb_build_object('id', c.id, 'slug', c.slug);
end;
$$;
revoke all on function public.join_cohort(uuid) from public, anon;
grant execute on function public.join_cohort(uuid) to authenticated;

-- What the join card shows before anyone has signed in: public facts only.
create function public.cohort_by_invite(t uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'slug', c.slug, 'title', c.title, 'description', c.description, 'status', c.status,
    'starts_on', c.starts_on, 'weeks', c.weeks, 'schedule', c.schedule,
    'session_weekday', c.session_weekday, 'session_time', c.session_time,
    'session_minutes', c.session_minutes, 'time_zone', c.time_zone,
    'suggest_domain', c.details ->> 'suggest_domain')
  from public.cohorts c join public.cohort_invites i on i.cohort_id = c.id
  where t is not null and i.token = t and c.status in ('open', 'running');
$$;
revoke all on function public.cohort_by_invite(uuid) from public;
grant execute on function public.cohort_by_invite(uuid) to anon, authenticated;
