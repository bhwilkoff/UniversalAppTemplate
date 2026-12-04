-- Recording breakout rooms (research/sessions-loop/K5-breakout-recording.md,
-- route (a)). Ben's three choices, December 4, 2026:
--   Who decides: "The leader turns it on at launch, and any member can choose
--     'Not this time' before it starts."
--   Who watches: "The cohort's leaders and that room's members."
--   What it feeds: "Watching only, with no talk time or reading."
--
-- So:
--   groups.record_asked     the leader ticked Record the rooms at launch;
--                           written by the leader's panel right after
--                           launch_breakouts, through groups_write, as
--                           back_on_own is.
--   room_recording_declines one row when anyone in the room chose Not this
--                           time. Nobody can take it back, a leader included,
--                           and it never says who.
--   room_recordings         one row for each piece a room member recorded:
--                           who started it, when it stopped, and its Drive
--                           link once it is uploaded.
-- Every write goes through the functions below; nobody writes these tables
-- directly. Only the cohort's leaders and that room's members read them.
--
-- A room's recording is never a session's recording: it is not in
-- sessions.recording_url, so the session reader (talk time, the Drive
-- transcript, words) never sees it (tools/test/room-recordings.test.mjs
-- checks that the reader never reads this table).

alter table public.groups
  add column record_asked boolean not null default false;

create table public.room_recording_declines (
  group_id    uuid primary key references public.groups (id) on delete cascade,
  cohort_id   uuid not null references public.cohorts (id) on delete cascade,
  session_id  uuid references public.sessions (id) on delete cascade,
  declined_at timestamptz not null default now()
);
create index room_recording_declines_cohort on public.room_recording_declines (cohort_id);

create table public.room_recordings (
  id          uuid primary key default gen_random_uuid(),
  cohort_id   uuid not null references public.cohorts (id) on delete cascade,
  session_id  uuid references public.sessions (id) on delete cascade,
  group_id    uuid not null references public.groups (id) on delete cascade,
  -- Who pressed Record this room. Deleting their account forgets who, and the
  -- room keeps its recording, as it keeps its shared workbook answers.
  created_by  uuid references public.profiles (id) on delete set null,
  started_at  timestamptz not null default now(),
  stopped_at  timestamptz,
  drive_url   text check (drive_url is null or drive_url ~ '^https://drive\.google\.com/file/d/[A-Za-z0-9_-]{10,200}/view$'),
  created_at  timestamptz not null default now()
);
create index room_recordings_group on public.room_recordings (group_id);
create index room_recordings_session on public.room_recordings (session_id);
create index room_recordings_cohort on public.room_recordings (cohort_id);

alter table public.room_recording_declines enable row level security;
alter table public.room_recordings enable row level security;
revoke all on public.room_recording_declines, public.room_recordings from anon, authenticated;
grant select on public.room_recording_declines, public.room_recordings to authenticated;

create policy room_recording_declines_read on public.room_recording_declines for select to authenticated
  using (private.teaches(cohort_id) or private.member_of_group(group_id));
create policy room_recordings_read on public.room_recordings for select to authenticated
  using (private.teaches(cohort_id) or private.member_of_group(group_id));

-- The room, locked, when it is an open breakout room whose leader asked for
-- it to be recorded and the person asking is in it; otherwise it says why not.
create function private.room_to_record(room uuid) returns public.groups
language plpgsql security definer set search_path = '' as $$
declare g public.groups;
begin
  if not private.not_an_agent() then raise exception 'Only a person in the room can do this.'; end if;
  select * into g from public.groups where id = room and breakout and ended_at is null for update;
  if g.id is null or not private.member_of_group(room) then
    raise exception 'Only someone in this room can do this.';
  end if;
  if not g.record_asked then raise exception 'Your leader has not asked for this room to be recorded.'; end if;
  return g;
end $$;
revoke all on function private.room_to_record(uuid) from public, anon, authenticated;

-- Not this time: anyone in the room, before anyone has started recording it.
create function public.decline_room_recording(room uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.groups := private.room_to_record(room);
begin
  if exists (select 1 from public.room_recordings r where r.group_id = room) then
    raise exception 'This room is already being recorded. Ask the person recording to stop.';
  end if;
  insert into public.room_recording_declines (group_id, cohort_id, session_id)
  values (room, g.cohort_id, g.session_id) on conflict (group_id) do nothing;
end $$;
revoke all on function public.decline_room_recording(uuid) from public, anon;
grant execute on function public.decline_room_recording(uuid) to authenticated;

-- Record this room: the recorder calls this once capture has begun and before
-- it keeps anything. A Not this time pressed first wins; a second person can
-- start a new piece only once the first has stopped.
create function public.start_room_recording(room uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  g public.groups := private.room_to_record(room);
  r uuid;
begin
  if exists (select 1 from public.room_recording_declines d where d.group_id = room) then
    raise exception 'Someone in this room chose Not this time, so it is not recorded.';
  end if;
  if exists (select 1 from public.room_recordings x where x.group_id = room and x.stopped_at is null) then
    raise exception 'Someone in this room is already recording it.';
  end if;
  insert into public.room_recordings (cohort_id, session_id, group_id, created_by)
  values (g.cohort_id, g.session_id, room, auth.uid()) returning id into r;
  return r;
end $$;
revoke all on function public.start_room_recording(uuid) from public, anon;
grant execute on function public.start_room_recording(uuid) to authenticated;

-- Stopped, and later its Drive link: only the person who recorded it, and
-- the link only ever the recorder's own Drive file. A room that has ended
-- still takes its link, since the upload comes after the call.
create function public.finish_room_recording(recording uuid, link text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.not_an_agent() then raise exception 'Only the person who recorded it can do this.'; end if;
  update public.room_recordings
     set stopped_at = coalesce(stopped_at, now()), drive_url = coalesce(link, drive_url)
   where id = recording and created_by = auth.uid();
  if not found then raise exception 'Only the person who recorded it can do this.'; end if;
end $$;
revoke all on function public.finish_room_recording(uuid, text) from public, anon;
grant execute on function public.finish_room_recording(uuid, text) to authenticated;

-- Whom the recorder shares the file with in Drive besides meet@: the cohort's
-- leaders' addresses, given only to the person who recorded it.
create function public.room_recording_leaders(recording uuid) returns setof text
language sql stable security definer set search_path = '' as $$
  select u.email from public.room_recordings r
    join public.cohort_teachers t on t.cohort_id = r.cohort_id
    join auth.users u on u.id = t.user_id
   where r.id = recording and r.created_by = auth.uid() and private.not_an_agent() and u.email is not null;
$$;
revoke all on function public.room_recording_leaders(uuid) from public, anon;
grant execute on function public.room_recording_leaders(uuid) to authenticated;

-- The video relay plays a room's recording too. It still answers only yes or
-- no; who may see the link stays with room_recordings_read.
create or replace function public.exchange_video_known(drive_file_id text)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.exchange_posts p where p.drive_file_id = exchange_video_known.drive_file_id)
      or exists (select 1 from public.sessions s
                  where substring(s.recording_url from '^https://drive\.google\.com/file/d/([A-Za-z0-9_-]{10,200})') = exchange_video_known.drive_file_id)
      or exists (select 1 from public.room_recordings r
                  where substring(r.drive_url from '^https://drive\.google\.com/file/d/([A-Za-z0-9_-]{10,200})') = exchange_video_known.drive_file_id);
$$;
revoke execute on function public.exchange_video_known(text) from public;
grant execute on function public.exchange_video_known(text) to anon, authenticated;

-- Every panel in the room hears a start, a stop, or a Not this time at once.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.room_recordings;
    alter publication supabase_realtime add table public.room_recording_declines;
  end if;
end $$;
