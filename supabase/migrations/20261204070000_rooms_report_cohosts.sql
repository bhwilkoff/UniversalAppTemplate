-- Co-hosts for breakout rooms, and what the session page needs for its Rooms
-- report (research/sessions-loop/K1-breakouts.md rows 17 and 19;
-- ADDON-DESIGN.md, breakouts rule 17; SESSION-DESIGN.md, "The rooms
-- afterward"). The report itself reads rows that already exist (groups,
-- group_members, session_events, live_requests, room_recordings, boards,
-- workbook_answers); nothing new is kept about anyone for it.
--
-- 1. live_requests.going_by: the leader who said they are going to a room
--    that asked for help, so a second leader's panel says "Ana is going" and
--    the room's panel says she is on the way. Set only to yourself, only
--    while nobody else is going (the first press wins), and stamped with the
--    database's clock.
-- 2. breakout_setups: what is being set up for the next launch (room count,
--    minutes, who is moved where, names, prompts, and the two checkboxes),
--    kept with the session rather than in one leader's browser, so every
--    leader of the cohort sees it and any of them can launch it. Leaders
--    only: learners never see a setup.

-- ---------------------------------------------------------------------
-- 1. Who is going to a room that asked
-- ---------------------------------------------------------------------

alter table public.live_requests
  add column going_by uuid references public.profiles (id) on delete set null,
  add column going_at timestamptz;

create function private.live_request_going() returns trigger
language plpgsql set search_path to '' as $$
begin
  if tg_op = 'INSERT' then
    new.going_by := null;
    new.going_at := null;
    return new;
  end if;
  if new.going_by is not distinct from old.going_by then
    new.going_at := old.going_at;
    return new;
  end if;
  -- Letting go, or an account's deletion emptying it, is always allowed.
  if new.going_by is null then return new; end if;
  if old.going_by is not null then
    raise exception 'Another leader is already going to this room.';
  end if;
  if new.going_by is distinct from auth.uid() then
    raise exception 'Only you can say you are going.';
  end if;
  new.going_at := now();
  return new;
end;
$$;
revoke all on function private.live_request_going() from public, anon;
create trigger live_requests_going before insert or update on public.live_requests
  for each row execute function private.live_request_going();

-- ---------------------------------------------------------------------
-- 2. The setup for the next launch, kept with the session
-- ---------------------------------------------------------------------

create table public.breakout_setups (
  session_id  uuid primary key references public.sessions (id) on delete cascade,
  cohort_id   uuid not null references public.cohorts (id) on delete cascade,
  setup       jsonb not null default '{}'::jsonb
                check (jsonb_typeof(setup) = 'object' and octet_length(setup::text) <= 40000),
  updated_by  uuid references public.profiles (id) on delete set null,
  updated_at  timestamptz not null default now()
);
create index breakout_setups_cohort on public.breakout_setups (cohort_id);
alter table public.breakout_setups enable row level security;
revoke all on public.breakout_setups from anon, authenticated;
grant select, insert, update, delete on public.breakout_setups to authenticated;

create policy breakout_setups_read on public.breakout_setups for select to authenticated
  using (private.teaches(cohort_id));
create policy breakout_setups_add on public.breakout_setups for insert to authenticated
  with check (private.teaches(cohort_id) and private.session_in_cohort(session_id, cohort_id));
create policy breakout_setups_change on public.breakout_setups for update to authenticated
  using (private.teaches(cohort_id))
  with check (private.teaches(cohort_id) and private.session_in_cohort(session_id, cohort_id));
create policy breakout_setups_remove on public.breakout_setups for delete to authenticated
  using (private.teaches(cohort_id));
create policy agents_cannot_insert on public.breakout_setups as restrictive for insert to authenticated with check (private.not_an_agent());
create policy agents_cannot_update on public.breakout_setups as restrictive for update to authenticated using (private.not_an_agent());
create policy agents_cannot_delete on public.breakout_setups as restrictive for delete to authenticated using (private.not_an_agent());

-- Who changed it last, and when, from the database.
create function private.breakout_setup_rules() returns trigger
language plpgsql set search_path to '' as $$
begin
  if tg_op = 'UPDATE' then
    if private.only_forgets(to_jsonb(old), to_jsonb(new)) then return new; end if;
  end if;
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function private.breakout_setup_rules() from public, anon;
create trigger breakout_setups_rules before insert or update on public.breakout_setups
  for each row execute function private.breakout_setup_rules();

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.breakout_setups;
  end if;
end $$;
