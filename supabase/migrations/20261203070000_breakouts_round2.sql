-- Breakouts, second round (Ben, December 3, 2026: "We need to both make it as
-- robust as the APIs and other integrations will allow for";
-- research/sessions-loop/K1-breakouts.md rows 7 and 16). Two things a
-- breakout room could not carry:
--   a prompt of its own, typed at launch beside its name, which that room's
--     panels show (groups.prompt);
--   a message to that room alone: a 'note' signal naming the room
--     (live_signals.group_id). A note with no room still reaches every room.
-- The words are the leader's to the room, like every signal, and the cohort
-- can read them as it reads the rest.

alter table public.groups
  add column prompt text check (prompt is null or char_length(btrim(prompt)) between 1 and 300);

drop function if exists public.launch_breakouts(uuid, jsonb, jsonb);
create function public.launch_breakouts(session uuid, rooms jsonb, names jsonb default null, prompts jsonb default null) returns integer
language plpgsql security definer set search_path to 'public' as $$
declare
  c uuid;
  n integer := jsonb_array_length(rooms);
  i integer;
  u text;
  g uuid;
  nm text;
  pr text;
begin
  select s.cohort_id into c from public.sessions s where s.id = session;
  if c is null or not private.teaches(c) or not private.not_an_agent() then
    raise exception 'Only a leader of this cohort can do this.';
  end if;
  if n < 1 or n > 40 then raise exception 'Choose from 1 to 40 rooms.'; end if;
  perform public.end_breakouts(c);
  for i in 0 .. n - 1 loop
    select b.url into u from public.breakout_rooms b
     where b.leased_until is null or b.leased_until < now()
     order by b.leased_until nulls first, b.url limit 1 for update skip locked;
    if u is null then raise exception 'Only % rooms are free right now.', i; end if;
    -- A room another cohort used before keeps its work; only its link moves.
    update public.groups set ended_at = coalesce(ended_at, now()), meet_url = null where breakout and meet_url = u;
    update public.breakout_rooms set cohort_id = c, leased_until = now() + interval '4 hours' where url = u;
    nm := nullif(btrim(left(coalesce(names ->> i, ''), 60)), '');
    pr := nullif(btrim(left(regexp_replace(coalesce(prompts ->> i, ''), '\s+', ' ', 'g'), 300)), '');
    insert into public.groups (cohort_id, name, meet_url, breakout, session_id, prompt)
    values (c, coalesce(nm, 'Room ' || (i + 1)), u, true, session, pr) returning id into g;
    insert into public.group_members (group_id, user_id)
    select g, m.id from (select (x)::uuid as id from jsonb_array_elements_text(rooms -> i) x) m
     where exists (select 1 from public.enrollments e where e.cohort_id = c and e.user_id = m.id and e.status <> 'left')
        or exists (select 1 from public.call_guests k where k.cohort_id = c and k.user_id = m.id);
  end loop;
  return n;
end;
$$;
revoke all on function public.launch_breakouts(uuid, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.launch_breakouts(uuid, jsonb, jsonb, jsonb) to authenticated;

-- A note to one room names a breakout room of the same cohort that is still
-- open, and the room it names never changes.
alter table public.live_signals
  add column group_id uuid references public.groups (id) on delete cascade;
alter table public.live_signals
  add constraint live_signals_group check (group_id is null or kind = 'note');

create function private.live_signal_room() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.group_id is distinct from old.group_id then
      raise exception 'A signal can only be cleared, or have its countdown moved. Send a new one instead.';
    end if;
    return new;
  end if;
  if new.group_id is not null and not exists (
    select 1 from public.groups g
     where g.id = new.group_id and g.cohort_id = new.cohort_id and g.breakout and g.ended_at is null) then
    raise exception 'A message to one room goes to an open breakout room of this cohort.';
  end if;
  return new;
end;
$$;
revoke all on function private.live_signal_room() from public, anon, authenticated;

create trigger live_signals_room before insert or update on public.live_signals
  for each row execute function private.live_signal_room();
