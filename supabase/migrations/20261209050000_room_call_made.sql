-- Countdown, then end room calls (Ben, December 9, 2026, choosing among
-- options after two measurements: "Countdown, then end room calls";
-- ADDON-DESIGN.md, The rooms, rule 16; research/sessions-loop/
-- BREAKOUT-CONNECTIONS.md, "Measured, December 9").
--
-- At the call back the rooms get the thirty-second countdown, and at zero the
-- leader's panel ends each room's call that the app made (Meet REST
-- spaces.endActiveConference, scope meetings.space.created). A room's call
-- the app did not make is never ended.
--
-- 1. groups.app_made: launch_breakouts marks a room whose call is a fresh one
--    the leader's panel made and passed in `links` (the fresh branch). A pool link, a
--    pool link passed as fresh, and a cohort's standing room stay false. The
--    body is 20261204020000's otherwise (diffed against the live prosrc on
--    December 9, 2026: the same).
-- 2. groups.ends_at: a room's own end, once a leader answers its Ask for more
--    time with Add 5 minutes. Null: the room keeps the rooms' shared clock. A
--    room whose own end is later than the shared one is not ended until its
--    own zero. Written by a leader through groups_write, as back_on_own is.
-- 3. live_requests kind 'time': a room's Ask for more time, a request to the
--    leader like Ask your leader to come ('help').

alter table public.groups
  add column app_made boolean not null default false,
  add column ends_at timestamptz;

alter table public.live_requests drop constraint live_requests_kind_check;
alter table public.live_requests add constraint live_requests_kind_check
  check (kind in ('question', 'card', 'board', 'breakouts', 'other', 'help', 'time'));

create or replace function public.launch_breakouts(session uuid, rooms jsonb, names jsonb default null, prompts jsonb default null, links jsonb default null) returns integer
language plpgsql security definer set search_path to 'public' as $$
declare
  c uuid;
  n integer := jsonb_array_length(rooms);
  i integer;
  u text;
  g uuid;
  nm text;
  pr text;
  fl text;
  made boolean;
begin
  select s.cohort_id into c from public.sessions s where s.id = session;
  if c is null or not private.teaches(c) or not private.not_an_agent() then
    raise exception 'Only a leader of this cohort can do this.';
  end if;
  if n < 1 or n > 40 then raise exception 'Choose from 1 to 40 rooms.'; end if;
  if links is not null and (jsonb_typeof(links) <> 'array' or jsonb_array_length(links) <> n) then
    raise exception 'Give one call for each room.';
  end if;
  perform public.end_breakouts(c);
  for i in 0 .. n - 1 loop
    u := null;
    made := false;
    fl := links ->> i;
    if fl ~ '^https://meet\.google\.com/[a-z]{3}-[a-z]{4}-[a-z]{3}$'
       and not exists (select 1 from public.breakout_rooms b where b.url = fl) then
      u := fl;
      made := true;
    else
      select b.url into u from public.breakout_rooms b
       where b.leased_until is null or b.leased_until < now()
       order by b.leased_until nulls first, b.url limit 1 for update skip locked;
      if u is null then raise exception 'Only % rooms are free right now.', i; end if;
      update public.breakout_rooms set cohort_id = c, leased_until = now() + interval '4 hours' where url = u;
    end if;
    -- A room another cohort used before keeps its work; only its link moves.
    update public.groups set ended_at = coalesce(ended_at, now()), meet_url = null where breakout and meet_url = u;
    nm := nullif(btrim(left(coalesce(names ->> i, ''), 60)), '');
    pr := nullif(btrim(left(regexp_replace(coalesce(prompts ->> i, ''), '\s+', ' ', 'g'), 300)), '');
    insert into public.groups (cohort_id, name, meet_url, breakout, session_id, prompt, app_made)
    values (c, coalesce(nm, 'Room ' || (i + 1)), u, true, session, pr, made) returning id into g;
    insert into public.group_members (group_id, user_id)
    select g, m.id from (select (x)::uuid as id from jsonb_array_elements_text(rooms -> i) x) m
     where exists (select 1 from public.enrollments e where e.cohort_id = c and e.user_id = m.id and e.status <> 'left')
        or exists (select 1 from public.call_guests k where k.cohort_id = c and k.user_id = m.id);
  end loop;
  return n;
end;
$$;
revoke all on function public.launch_breakouts(uuid, jsonb, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.launch_breakouts(uuid, jsonb, jsonb, jsonb, jsonb) to authenticated;
