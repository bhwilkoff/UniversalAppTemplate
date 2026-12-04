-- A fresh Google Meet call for each breakout room (Ben, December 3, 2026:
-- "Build, keep pool as fallback: fresh calls per room, tested in a real
-- call; the eight-link pool stays as a fallback until it passes";
-- ADDON-DESIGN.md, breakouts rule 15).
--
-- The leader's panel makes the calls in the leader's own Google account
-- (Meet REST spaces.create, scope meetings.space.created) and passes their
-- addresses here as `links`, one per room. A room with a fresh link takes no
-- pool link; with no links, or a link that is not a Meet address, the room
-- leases from breakout_rooms exactly as before. A pool link passed as a
-- fresh one still goes through the lease, so the pool cannot be taken
-- around it. The body is the December 3 one (20261203070000) otherwise.

drop function if exists public.launch_breakouts(uuid, jsonb, jsonb, jsonb);
create function public.launch_breakouts(session uuid, rooms jsonb, names jsonb default null, prompts jsonb default null, links jsonb default null) returns integer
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
    fl := links ->> i;
    if fl ~ '^https://meet\.google\.com/[a-z]{3}-[a-z]{4}-[a-z]{3}$'
       and not exists (select 1 from public.breakout_rooms b where b.url = fl) then
      u := fl;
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
revoke all on function public.launch_breakouts(uuid, jsonb, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.launch_breakouts(uuid, jsonb, jsonb, jsonb, jsonb) to authenticated;
