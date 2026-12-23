-- What has to happen outside the database when someone leaves, deletes
-- their account, or deletes something they lead: access on GitHub, the
-- cohort's repository and files, and calendar events. The database writes
-- it down in the same transaction, so a closed page or a failed request
-- loses nothing, and the jobs that already run on a schedule do it.

create table public.cleanup_jobs (
  id         bigint generated always as identity primary key,
  kind       text not null check (kind in ('github-access', 'github-archive', 'files')),
  payload    jsonb not null,
  created_at timestamptz not null default now(),
  tries      int not null default 0,
  next_at    timestamptz not null default now(),
  last_error text,
  done_at    timestamptz
);
alter table public.cleanup_jobs enable row level security;
revoke all on public.cleanup_jobs from anon, authenticated;
create index cleanup_jobs_due on public.cleanup_jobs (next_at) where done_at is null;

-- 1. Someone who has left a cohort comes off its team and repository. The
--    page still asks cohort-access at once; this covers the time it cannot.
create function private.queue_access_on_leave() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.cleanup_jobs (kind, payload)
  select 'github-access', jsonb_build_object('login', p.github_login, 'team', c.github_team, 'repo', c.github_repo, 'cohort_id', c.id)
    from public.profiles p, public.cohorts c, public.github_access a
   where p.id = new.user_id and c.id = new.cohort_id and a.cohort_id = c.id and a.user_id = p.id
     and a.state <> 'removed' and p.github_login is not null and c.github_team is not null;
  return new;
end;
$$;
revoke all on function private.queue_access_on_leave() from public, anon, authenticated;
create trigger enrollments_queue_access after update of status on public.enrollments
  for each row when (new.status = 'left' and old.status <> 'left')
  execute function private.queue_access_on_leave();

-- 2. Deleting an account takes every cohort's access with it, and the
--    person's way into their reminders repository. Read here, before the
--    rows that name them are gone.
create function private.queue_access_on_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.github_login is null then return old; end if;
  insert into public.cleanup_jobs (kind, payload)
  select 'github-access', jsonb_build_object('login', old.github_login, 'team', c.github_team, 'repo', c.github_repo, 'cohort_id', c.id)
    from public.github_access a join public.cohorts c on c.id = a.cohort_id
   where a.user_id = old.id and a.state <> 'removed' and c.github_team is not null;
  insert into public.cleanup_jobs (kind, payload)
  select distinct 'github-access', jsonb_build_object('login', old.github_login, 'repo', 'humanshaped/' || t.repo)
    from public.reminder_threads t where t.user_id = old.id;
  return old;
end;
$$;
revoke all on function private.queue_access_on_delete() from public, anon, authenticated;
create trigger profiles_queue_access before delete on public.profiles
  for each row execute function private.queue_access_on_delete();

-- 3. A deleted cohort's repository is archived, never deleted, and its
--    files are removed, only once the rows are really gone.
create function private.queue_cohort_cleanup() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.github_repo is not null then
    insert into public.cleanup_jobs (kind, payload) values ('github-archive', jsonb_build_object('repo', old.github_repo));
  end if;
  insert into public.cleanup_jobs (kind, payload)
  select 'files', jsonb_build_object('bucket', b, 'prefix', old.id::text)
    from unnest(array['board-files', 'deck-pictures', 'workbook-files']) b;
  return old;
end;
$$;
revoke all on function private.queue_cohort_cleanup() from public, anon, authenticated;
create trigger cohorts_queue_cleanup before delete on public.cohorts
  for each row execute function private.queue_cohort_cleanup();

create function private.queue_board_files() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.cleanup_jobs (kind, payload)
  values ('files', jsonb_build_object('bucket', 'board-files', 'prefix', old.cohort_id::text || '/' || old.id::text));
  return old;
end;
$$;
revoke all on function private.queue_board_files() from public, anon, authenticated;
create trigger boards_queue_files after delete on public.boards
  for each row execute function private.queue_board_files();

-- 4. A deleted session's calendar event still has to be cancelled, so what
--    the calendar workers need is kept until one of them has done it.
create table public.calendar_cancellations (
  session_id     uuid primary key,
  cohort_id      uuid not null,
  calendar_by    text not null,
  owner          uuid references public.profiles (id) on delete set null,
  event_id       text not null,
  slug           text not null,
  cohort_title   text not null,
  number         int,
  title          text,
  starts_at      timestamptz not null,
  minutes        int,
  time_zone      text
);
alter table public.calendar_cancellations enable row level security;
revoke all on public.calendar_cancellations from anon, authenticated;

create function private.keep_cancellations(cohort uuid, only_session uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.calendar_cancellations
  select s.id, c.id, c.calendar_by, c.calendar_owner, s.calendar_event_id, c.slug, c.title,
         s.number, s.title, s.starts_at, c.session_minutes, c.time_zone
    from public.sessions s join public.cohorts c on c.id = s.cohort_id
   where c.id = cohort and (only_session is null or s.id = only_session)
     and s.calendar_event_id is not null and s.starts_at > now()
  on conflict (session_id) do nothing;
$$;
revoke all on function private.keep_cancellations(uuid, uuid) from public, anon, authenticated;

-- The cohort's own trigger runs while its sessions are still there; by the
-- time they cascade, the cohort cannot be read.
create function private.cancel_cohort_events() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.keep_cancellations(old.id, null);
  return old;
end;
$$;
revoke all on function private.cancel_cohort_events() from public, anon, authenticated;
create trigger cohorts_cancel_events before delete on public.cohorts
  for each row execute function private.cancel_cohort_events();

create function private.cancel_session_event() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.keep_cancellations(old.cohort_id, old.id);
  return old;
end;
$$;
revoke all on function private.cancel_session_event() from public, anon, authenticated;
create trigger sessions_cancel_event before delete on public.sessions
  for each row execute function private.cancel_session_event();

-- meet@'s script: the same list as before, and the events of deleted sessions.
alter function public.calendar_work(int) rename to calendar_work_live;
alter function public.calendar_work_live(int) set schema private;
revoke all on function private.calendar_work_live(int) from public, anon, authenticated, service_role;
create function public.calendar_work(n int default 30)
returns table (session_id uuid, cohort_id uuid, slug text, cohort_title text, number int, title text,
               starts_at timestamptz, minutes int, time_zone text, event_id text, guests text[], want text, meet_url text)
language sql stable security definer set search_path = '' as $$
  select w.session_id, w.cohort_id, w.slug, w.cohort_title, w.number::int, w.title, w.starts_at, w.minutes::int,
         w.time_zone, w.event_id, w.guests, w.want, w.meet_url
    from private.calendar_work_live(n) w
  union all
  select k.session_id, k.cohort_id, k.slug, k.cohort_title, k.number, k.title, k.starts_at, k.minutes,
         k.time_zone, k.event_id, '{}'::text[], 'cancel', null::text
    from public.calendar_cancellations k
   where k.calendar_by = 'meet' and k.starts_at > now();
$$;
revoke all on function public.calendar_work(int) from public, anon, authenticated;
grant execute on function public.calendar_work(int) to service_role;

create or replace function public.calendar_cancelled(s uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.calendar_cancellations where session_id = s;
  update public.sessions x
     set calendar_event_id = null, meet_url = null, calendar_synced = null, calendar_error = null, calendar_at = now()
   where x.id = s;
$$;

-- A leader's own calendar: a deleted session comes back with its cohort,
-- and a deleted cohort's sessions to whoever's calendar holds them, with
-- any cohort they bring up to date.
alter function private.leader_calendar_rows(uuid) rename to leader_calendar_live;
create function private.leader_calendar_rows(c uuid)
returns table (session_id uuid, slug text, cohort_title text, number int, title text, starts_at timestamptz,
               minutes int, time_zone text, event_id text, guests text[], want text, meet_url text)
language sql stable security definer set search_path = '' as $$
  select * from private.leader_calendar_live(c)
  union all
  select k.session_id, k.slug, k.cohort_title, k.number, k.title, k.starts_at, k.minutes, k.time_zone,
         k.event_id, '{}'::text[], 'cancel', null::text
    from public.calendar_cancellations k
   where k.calendar_by = 'leader' and k.starts_at > now()
     and (k.cohort_id = c or (k.owner = auth.uid() and not exists (select 1 from public.cohorts x where x.id = k.cohort_id)));
$$;
revoke all on function private.leader_calendar_rows(uuid) from public, anon, authenticated;

do $do$
declare d text; was text;
begin
  d := pg_get_functiondef('public.my_calendar_done(uuid,text,text,text,text,boolean)'::regprocedure); was := d;
  d := regexp_replace(d, '\mbegin\M', E'begin
  if cancelled and private.not_an_agent() then
    delete from public.calendar_cancellations k
     where k.session_id = s and (k.owner = auth.uid() or private.teaches(k.cohort_id));
    if found then return; end if;
  end if;', 'i');
  if d = was then raise exception 'my_calendar_done did not change'; end if;
  execute d;
end $do$;
