-- The rooms, on the main call's stage (ADDON-DESIGN.md, "The rooms";
-- research/sessions-loop/K7-breakout-control-center.md; Ben, December 4,
-- 2026: it lives on the main call's stage and becomes the debrief, each
-- room's card counts who is in its Meet call from Meet's own list, and at the
-- debrief each room marks one thing to show and the leader puts it up).
--
-- 1. groups.show_pick: the one thing an open breakout room marks to show at
--    the debrief (one answer, its whole workbook, its board, or a member's
--    app), set only through pick_room_show() by someone in the room, and
--    changeable until everyone is called back.
-- 2. google_people(): for a leader's panel, which Google accounts Meet names
--    in a room's call belong to people in this cohort, so a card names a
--    member rather than their Meet name. Only accounts a person has tied to
--    Human Shaped (auth.identities, provider google; "Any Google account
--    merge", migration 20261112060000) are matched; nothing else is learned.
-- 3. on_stage(): 'rooms' gives every room of the session's latest launch,
--    with its people, workbook answers, and marked thing, once a leader has
--    put the rooms on the stage; 'room' also gives the room's marked thing.

create function private.room_pick_ok(p jsonb) returns boolean
language sql immutable set search_path to '' as $$
  select case
    when p is null then true
    when jsonb_typeof(p) <> 'object' then false
    when p->>'kind' = 'answer' then
      (select array_agg(k order by k) from jsonb_object_keys(p) k) = array['block', 'kind', 'workbook']
      and coalesce(p->>'workbook', '') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      and coalesce(p->>'block', '') ~ '^[A-Za-z0-9_-]{1,40}$'
    when p->>'kind' = 'workbook' then
      (select array_agg(k order by k) from jsonb_object_keys(p) k) = array['kind', 'workbook']
      and coalesce(p->>'workbook', '') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    when p->>'kind' = 'board' then (select array_agg(k) from jsonb_object_keys(p) k) = array['kind']
    when p->>'kind' = 'app' then
      (select array_agg(k order by k) from jsonb_object_keys(p) k) = array['kind', 'user']
      and coalesce(p->>'user', '') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    else false end
$$;
revoke all on function private.room_pick_ok(jsonb) from public;
-- The table checks marks with it, so anyone who writes a group needs it.
grant execute on function private.room_pick_ok(jsonb) to authenticated;

alter table public.groups add column show_pick jsonb
  constraint groups_show_pick_ok check (private.room_pick_ok(show_pick));

create function public.pick_room_show(room uuid, pick jsonb default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare
  me uuid := auth.uid();
  g public.groups;
  live public.live_signals;
begin
  if me is null or not private.not_an_agent() then raise exception 'Only the person can do this, on humanshaped.org.'; end if;
  select * into g from public.groups where id = room;
  if g.id is null or not g.breakout or g.ended_at is not null then
    raise exception 'Only an open breakout room can mark what it shows.';
  end if;
  if not exists (select 1 from public.group_members m where m.group_id = g.id and (m.user_id = me
       or m.user_id in (select k.member_id from public.call_guests k where k.user_id = me and k.cohort_id = g.cohort_id and k.member_id is not null))) then
    raise exception 'Only someone in this room can mark what it shows.';
  end if;
  -- Changeable until the call back: the newest rooms-or-together signal is
  -- still the rooms (a tie goes to the rooms, as SignalsLib.state reads it),
  -- and their clock has not run out.
  select * into live from public.live_signals s
   where s.cohort_id = g.cohort_id and s.kind in ('rooms', 'together')
   order by s.created_at desc, s.kind = 'rooms' desc limit 1;
  if live.id is null or live.kind <> 'rooms' or live.cleared_at is not null or (live.ends_at is not null and live.ends_at <= now()) then
    raise exception 'Everyone has been called back, so what your room shows is set.';
  end if;
  if pick is not null and jsonb_typeof(pick) = 'null' then pick := null; end if;
  if pick is not null then
    if not private.room_pick_ok(pick) then raise exception 'That is not something a room can show.'; end if;
    if pick->>'kind' = 'app' and not exists (select 1 from public.group_members m where m.group_id = g.id and m.user_id = (pick->>'user')::uuid) then
      raise exception 'Only the app of someone in this room.';
    end if;
    if pick->>'kind' = 'workbook' and not exists (select 1 from public.workbook_answers a where a.workbook_id = (pick->>'workbook')::uuid and a.group_id = g.id) then
      raise exception 'Save something in the workbook first.';
    end if;
    if pick->>'kind' = 'answer' and not exists (select 1 from public.workbook_answers a where a.workbook_id = (pick->>'workbook')::uuid and a.group_id = g.id and a.block = pick->>'block') then
      raise exception 'Save that answer first.';
    end if;
  end if;
  update public.groups set show_pick = pick where id = g.id;
  return pick;
end;
$$;
revoke all on function public.pick_room_show(uuid, jsonb) from public, anon;
grant execute on function public.pick_room_show(uuid, jsonb) to authenticated;

create function public.google_people(c uuid, ids text[]) returns table (google_id text, user_id uuid)
language plpgsql stable security definer set search_path to '' as $$
begin
  if not private.teaches(c) or not private.not_an_agent() then raise exception 'Only a leader of this cohort can do this.'; end if;
  if coalesce(array_length(ids, 1), 0) > 300 then raise exception 'At most 300 at once.'; end if;
  -- A guest tied to a member is that member (ADDON-DESIGN.md, A tied guest is
  -- that member); anyone else must be in the cohort, a leader included.
  return query
    select distinct i.provider_id::text, coalesce(k.member_id, i.user_id)
      from auth.identities i
      left join public.call_guests k on k.user_id = i.user_id and k.cohort_id = c
     where i.provider = 'google' and i.provider_id = any (ids)
       and private.in_cohort_as(c, i.user_id);
end;
$$;
revoke all on function public.google_people(uuid, text[]) from public, anon;
grant execute on function public.google_people(uuid, text[]) to authenticated;

create or replace function public.on_stage(s uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  st public.show_state;
  out jsonb;
  any_open boolean;
  last_end timestamptz;
begin
  select * into st from public.show_state where session_id = s;
  if st.session_id is null or not private.in_cohort(st.cohort_id) then return null; end if;
  if st.stage = 'answer' then
    select jsonb_build_object('kind', 'answer', 'prompt', k.prompt, 'text', a.body,
             'who', case when st.named then coalesce(nullif(p.display_name, ''), p.github_login, 'Someone') end)
      into out
      from public.live_answers a join public.live_checks k on k.id = a.check_id
      left join public.profiles p on p.id = a.user_id
     where a.id = st.stage_ref;
    return out;
  end if;
  if st.stage = 'work' then
    select jsonb_build_object('kind', 'work', 'title', w.title, 'workbook', w.id,
             'block', (select b from jsonb_array_elements(w.blocks) b where b->>'key' = a.block limit 1),
             'value', a.value,
             'who', case when st.named then coalesce(nullif(p.display_name, ''), p.github_login, cg.name, 'Someone') end)
      into out
      from public.workbook_answers a join public.workbooks w on w.id = a.workbook_id
      left join public.profiles p on p.id = a.user_id
      left join public.call_guests cg on cg.user_id = a.user_id and cg.cohort_id = w.cohort_id
     where a.id = st.stage_ref;
    return out;
  end if;
  if st.stage = 'room' then
    select jsonb_build_object('kind', 'room', 'id', g.id, 'name', g.name, 'prompt', g.prompt, 'pick', g.show_pick,
             'people', coalesce((select jsonb_agg(coalesce(nullif(p.display_name, ''), p.github_login, cg.name, 'A guest') order by 1)
                                   from public.group_members gm
                                   left join public.profiles p on p.id = gm.user_id
                                   left join public.call_guests cg on cg.user_id = gm.user_id and cg.cohort_id = g.cohort_id
                                  where gm.group_id = g.id), '[]'::jsonb),
             'members', coalesce((select jsonb_agg(gm.user_id order by gm.user_id) from public.group_members gm where gm.group_id = g.id), '[]'::jsonb),
             'answers', coalesce((select jsonb_agg(jsonb_build_object('workbook', w.id, 'title', w.title, 'block', wa.block, 'value', wa.value) order by w.position, wa.block)
                                    from public.workbook_answers wa join public.workbooks w on w.id = wa.workbook_id
                                   where wa.group_id = g.id and w.session_id = s), '[]'::jsonb))
      into out
      from public.groups g where g.id = st.stage_ref;
    return out;
  end if;
  -- Every room of the latest launch in this session: the open ones while
  -- rooms run, else the ones that ended together last.
  if st.stage = 'rooms' then
    select bool_or(g.ended_at is null), max(g.ended_at) into any_open, last_end
      from public.groups g where g.cohort_id = st.cohort_id and g.breakout and g.session_id = s;
    select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'prompt', g.prompt, 'pick', g.show_pick, 'ended', g.ended_at is not null,
             'people', coalesce((select jsonb_agg(jsonb_build_object('id', gm.user_id, 'name', coalesce(nullif(p.display_name, ''), p.github_login, cg.name, 'A guest')) order by gm.user_id)
                                   from public.group_members gm
                                   left join public.profiles p on p.id = gm.user_id
                                   left join public.call_guests cg on cg.user_id = gm.user_id and cg.cohort_id = g.cohort_id
                                  where gm.group_id = g.id), '[]'::jsonb),
             'answers', coalesce((select jsonb_agg(jsonb_build_object('workbook', w.id, 'title', w.title, 'block', wa.block, 'value', wa.value) order by w.position, wa.block)
                                    from public.workbook_answers wa join public.workbooks w on w.id = wa.workbook_id
                                   where wa.group_id = g.id and w.session_id = s), '[]'::jsonb)) order by g.name), '[]'::jsonb)
      into out
      from public.groups g
     where g.cohort_id = st.cohort_id and g.breakout and g.session_id = s
       and (case when any_open then g.ended_at is null else g.ended_at = last_end end);
    return jsonb_build_object('kind', 'rooms', 'rooms', out);
  end if;
  return null;
end;
$$;
revoke all on function public.on_stage(uuid) from public, anon;
grant execute on function public.on_stage(uuid) to authenticated;
