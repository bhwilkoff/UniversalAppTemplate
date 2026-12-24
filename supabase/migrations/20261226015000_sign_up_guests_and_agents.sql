-- December 23, 2026, after migration 20261226010000: four more rules about
-- who may enter a cohort and what may change it. Each has a check in
-- supabase/tests/test_policies.py that was seen to fail before this file.

-- 1. A profile's GitHub name comes only from an account the auth server
--    made with GitHub. An anonymous sign-up records no provider at all and
--    keeps whatever `data` its caller sent, so "no provider and a GitHub
--    name" was never proof of GitHub. The test database now records the
--    provider as the auth server does.

CREATE OR REPLACE FUNCTION private.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare
  provider text := new.raw_app_meta_data ->> 'provider';
  is_github boolean;
  gh record;
begin
  is_github := provider = 'github';
  select * into gh from private.github_claims(new.raw_user_meta_data);
  insert into public.profiles (id, github_login, github_id, display_name, avatar_url)
  values (
    new.id,
    case when is_github then gh.login end,
    case when is_github then gh.gh_id end,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
    coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture')
  )
  on conflict (id) do nothing;
  if is_github and lower(gh.login) = 'bhwilkoff' then
    insert into public.teachers (user_id, can_approve, can_sign) values (new.id, true, true)
      on conflict (user_id) do update set can_approve = true, can_sign = true;
  end if;
  -- Google has verified this address; only then does it count.
  if provider = 'google' and new.email is not null
     and coalesce((new.raw_user_meta_data ->> 'email_verified')::boolean, false) then
    insert into public.cohort_teachers (cohort_id, user_id)
    select c.id, new.id from public.cohorts c
     where c.status = 'draft' and c.details -> 'sample_leaders' ? lower(new.email)
    on conflict do nothing;
  end if;
  return new;
end;
$$;


-- 2. Someone who left a cohort, or was removed from it, does not come back
--    as a guest with the call's link they still hold. (A second account
--    still can, until the leader changes the call's link.) An agent's token
--    makes no one a guest.

CREATE OR REPLACE FUNCTION public.join_call(code text, guest_name text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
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
  if not private.not_an_agent() then return null; end if;
  if exists (select 1 from public.enrollments e where e.cohort_id = c and e.user_id = me and e.status = 'left') then return null; end if;
  select coalesce(p.display_name, p.github_login) into known from public.profiles p where p.id = me;
  insert into public.call_guests (cohort_id, user_id, name)
  values (c, me, coalesce(nullif(left(trim(guest_name), 80), ''), left(known, 80)))
  on conflict (cohort_id, user_id) do update
    set name = coalesce(nullif(left(trim(guest_name), 80), ''), public.call_guests.name);
  return c;
end;
$$;


-- 3. Who leads a cohort is read by people who can see that cohort, not by
--    every signed-in visitor (a guest of the add-on is one). The list named
--    every draft and unlisted cohort and its leaders.
drop policy cohort_teachers_read on public.cohort_teachers;
create policy cohort_teachers_read on public.cohort_teachers for select to authenticated
  using (user_id = (select auth.uid()) or exists (select 1 from public.cohorts c where c.id = cohort_teachers.cohort_id));

-- 4. An AI agent's token changes nothing (migration 20261003010000), on the
--    tables made since without that rule as well; it reads no address
--    (calendar_contacts and reach_for already refuse it); and it does not
--    act in a call for the person.
do $$
declare
  t record;
begin
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
  loop
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t.relname and policyname = 'agents_cannot_insert') then
      execute format('create policy agents_cannot_insert on public.%I as restrictive for insert to authenticated with check (private.not_an_agent())', t.relname);
    end if;
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t.relname and policyname = 'agents_cannot_update') then
      execute format('create policy agents_cannot_update on public.%I as restrictive for update to authenticated using (private.not_an_agent())', t.relname);
    end if;
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t.relname and policyname = 'agents_cannot_delete') then
      execute format('create policy agents_cannot_delete on public.%I as restrictive for delete to authenticated using (private.not_an_agent())', t.relname);
    end if;
  end loop;
end $$;
create policy agents_cannot_read on public.calendar_preferences as restrictive for select to authenticated
  using (private.not_an_agent());

CREATE OR REPLACE FUNCTION public.my_sign_in_email()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select email from auth.users where id = auth.uid() and private.not_an_agent();
$$;

CREATE OR REPLACE FUNCTION public.my_invite_address(c uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select jsonb_build_object(
    'email', private.invite_address(auth.uid(), c),
    'invites', coalesce(p.invites, true),
    'from', case when p.email is not null then 'account'
                 when cc.email is not null then 'cohort'
                 else 'sign-in' end)
  from auth.users au
  left join public.calendar_preferences p on p.user_id = au.id
  left join public.calendar_contacts cc on cc.user_id = au.id and cc.cohort_id = c
  where au.id = auth.uid() and private.not_an_agent();
$$;

CREATE OR REPLACE FUNCTION public.run_in_call(code text, session uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare
  k text := lower(trim(code));
  c uuid;
  other uuid;
begin
  if not private.not_an_agent() then raise exception 'Only the person can do this, on humanshaped.org.'; end if;
  if auth.uid() is null or k !~ '^[a-z]{3}-[a-z]{4}-[a-z]{3}$' then raise exception 'That is not a Meet call.'; end if;
  select s.cohort_id into c from public.sessions s where s.id = session;
  if c is null then raise exception 'That session does not exist.'; end if;
  if not private.teaches(c) then raise exception 'Only a leader of this cohort can do this.'; end if;
  -- A run this leader set earlier in the call can be replaced by any cohort they lead.
  delete from public.call_runs r where r.code = k and r.set_by = auth.uid() and r.cohort_id <> c;
  select r.cohort_id into other from public.call_runs r where r.code = k and r.ends_at > now();
  if other is null then other := private.call_cohort(k); end if;
  if other is not null and other <> c then raise exception 'This call belongs to another cohort.'; end if;
  insert into public.call_runs (code, cohort_id, session_id, set_by)
  values (k, c, session, auth.uid())
  on conflict on constraint call_runs_pkey do update
    set cohort_id = excluded.cohort_id, session_id = excluded.session_id, set_by = excluded.set_by,
        set_at = now(), ends_at = now() + interval '3 hours';
  -- From its beginning: the place the last run left is cleared.
  delete from public.show_state st where st.session_id = session;
  return c;
end;
$$;

CREATE OR REPLACE FUNCTION public.stop_call_run(code text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare
  k text := lower(trim(code));
  c uuid;
begin
  if not private.not_an_agent() then raise exception 'Only the person can do this, on humanshaped.org.'; end if;
  select r.cohort_id into c from public.call_runs r where r.code = k;
  if c is null then return; end if;
  if not private.teaches(c) then raise exception 'Only a leader of this cohort can do this.'; end if;
  delete from public.call_runs r where r.code = k;
end;
$$;

CREATE OR REPLACE FUNCTION public.tie_call_guest(c uuid, guest uuid, member uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
begin
  if not private.not_an_agent() then raise exception 'Only the person can do this, on humanshaped.org.'; end if;
  if not private.teaches(c) then raise exception 'Only a leader of this cohort can do this.'; end if;
  if member is not null and not exists (
    select 1 from public.enrollments e where e.cohort_id = c and e.user_id = member and e.status <> 'left'
  ) then raise exception 'That person is not in this cohort.'; end if;
  update public.call_guests set member_id = member where cohort_id = c and user_id = guest;
  if not found then raise exception 'That guest is not in this cohort.'; end if;
  with moved as (
    delete from public.live_answers where cohort_id = c and (user_id = guest or via_guest = guest) returning *
  )
  insert into public.live_answers (id, check_id, cohort_id, user_id, choice, body, created_at, updated_at, value, via_guest)
  select m.id, m.check_id, m.cohort_id, coalesce(member, guest), m.choice, m.body, m.created_at, m.updated_at, m.value,
         case when member is null then null else guest end
    from moved m
   where member is null or not exists (
     select 1 from public.live_answers a where a.check_id = m.check_id and a.user_id = member and a.via_guest is distinct from guest);
end;
$$;

CREATE OR REPLACE FUNCTION public.queue_member_app(s uuid, member uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  c uuid;
  link text;
  checked text;
  found uuid;
begin
  if not private.not_an_agent() then raise exception 'Only the person can do this, on humanshaped.org.'; end if;
  select cohort_id into c from public.sessions where id = s;
  if c is null or not private.teaches(c) then raise exception 'Only this cohort''s leaders can do this.'; end if;
  select app_url, app_check into link, checked from public.enrollments where cohort_id = c and user_id = member and status <> 'left';
  if link is null or link !~ '^https://' then raise exception 'This person has no app to show.'; end if;
  select id into found from public.live_queue where session_id = s and user_id = member and url = link and state = 'waiting';
  if found is not null then return found; end if;
  insert into public.live_queue (cohort_id, session_id, user_id, kind, url)
    values (c, s, member, case when checked in ('refuses', 'signin', 'download') then 'tab' else 'app' end, link) returning id into found;
  return found;
end $$;

CREATE OR REPLACE FUNCTION public.name_speaker(s uuid, label text, member uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
#variable_conflict use_column
declare c uuid; n int;
begin
  if not private.not_an_agent() then raise exception 'Only the person can do this, on humanshaped.org.'; end if;
  select cohort_id into c from public.sessions where id = s;
  if c is null or not private.teaches(c) then raise exception 'Only a leader of this cohort can do this.'; end if;
  if not exists (select 1 from public.enrollments e where e.cohort_id = c and e.user_id = member)
     and not exists (select 1 from public.cohort_teachers t where t.cohort_id = c and t.user_id = member) then
    raise exception 'That person is not in this cohort.';
  end if;
  insert into public.talk_names (cohort_id, label, user_id) values (c, name_speaker.label, member)
    on conflict (cohort_id, label) do update set user_id = excluded.user_id;
  update public.session_talk t set user_id = member, name = null
    where t.cohort_id = c and t.user_id is null and t.name = name_speaker.label;
  get diagnostics n = row_count;
  update public.session_words w set user_id = member, name = null
    where w.cohort_id = c and w.user_id is null and w.name = name_speaker.label;
  return n;
end;
$$;

CREATE OR REPLACE FUNCTION public.set_call_guest_app(c uuid, url text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare n integer;
begin
  if not private.not_an_agent() then raise exception 'Only the person can do this, on humanshaped.org.'; end if;
  if url is not null and (url !~ '^https://' or char_length(url) > 2000) then
    raise exception 'A full address that starts with https://';
  end if;
  update public.call_guests set app_url = nullif(btrim(url), '')
   where cohort_id = c and user_id = auth.uid();
  get diagnostics n = row_count;
  return n > 0;
end;
$$;

CREATE OR REPLACE FUNCTION public.set_call_guest_app_check(c uuid, url text, v text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare n integer;
begin
  if not private.not_an_agent() then raise exception 'Only the person can do this, on humanshaped.org.'; end if;
  if v is not null and v not in ('ok', 'refuses', 'signin', 'download', 'unreachable', 'slow') then
    raise exception 'That is not a check.';
  end if;
  update public.call_guests set app_check = v
   where cohort_id = c and user_id = auth.uid() and app_url = url;
  get diagnostics n = row_count;
  return n > 0;
end;
$$;

CREATE OR REPLACE FUNCTION public.claim_invitation(t uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  a record;
begin
  if not private.not_an_agent() then raise exception 'Only the person can do this, on humanshaped.org.'; end if;
  if auth.uid() is null then return 'signed out'; end if;
  select x.id, x.contact, x.joined_by, p.cohort_id into a
    from public.time_poll_answers x join public.time_polls p on p.id = x.poll_id
   where x.invite_token = t and x.invited;
  if a.id is null or a.cohort_id is null then return 'unknown'; end if;
  if a.joined_by is not null and a.joined_by <> auth.uid() then return 'taken'; end if;
  if not exists (select 1 from public.enrollments e where e.cohort_id = a.cohort_id and e.user_id = auth.uid() and e.status = 'enrolled') then
    return 'not joined';
  end if;
  update public.time_poll_answers set joined_by = auth.uid() where id = a.id;
  if trim(a.contact) ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(trim(a.contact)) <= 254 then
    insert into public.calendar_contacts (cohort_id, user_id, email)
    values (a.cohort_id, auth.uid(), lower(trim(a.contact)))
    on conflict (cohort_id, user_id) do nothing;
  end if;
  return 'claimed';
end;
$$;
