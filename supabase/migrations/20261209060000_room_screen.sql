-- A room shows its screen (ADDON-DESIGN.md, "A room shows its screen (C5,
-- Ben chose it December 9, 2026)"): a breakout room shares its screen from
-- /share/, and the leader's press puts it on the main stage at the debrief.
-- The picture travels peer to peer on the screen's own channel
-- (assets/screen-share.js); the database keeps only the stream's id.
--
-- 1. private.room_pick_ok: a room's pick may be its screen,
--    { kind: 'screen', screen: <uuid> }, "Our screen", set through
--    pick_room_show() as any pick is (until the call back). The body is
--    20261204050000's with one more kind (diffed against the live prosrc on
--    December 9, 2026: the same).
-- 2. groups.screen_up: the screen a leader put up, set only through
--    put_up_room_screen() to the screen the room shares at that moment, or
--    null. The stage shows a room's screen only while its pick's screen is
--    screen_up, so a screen goes up only on a leader's press, and a new
--    share needs a new press.
-- 3. stop_room_screen(): someone in the room (or a tied guest, or a leader)
--    takes back the room's screen at any time, the call back included; the
--    pick is cleared only if it is still that screen.
-- 4. on_stage(): 'room' also gives screen_up. The body is 20261209040000's
--    otherwise (diffed against the live prosrc on December 9, 2026: the same).

create or replace function private.room_pick_ok(p jsonb) returns boolean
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
    when p->>'kind' = 'screen' then
      (select array_agg(k order by k) from jsonb_object_keys(p) k) = array['kind', 'screen']
      and coalesce(p->>'screen', '') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    else false end
$$;

alter table public.groups add column screen_up uuid;

create function public.put_up_room_screen(room uuid, screen uuid default null) returns void
language plpgsql security definer set search_path to '' as $$
declare
  g public.groups;
begin
  if auth.uid() is null or not private.not_an_agent() then raise exception 'Only the person can do this, on humanshaped.org.'; end if;
  select * into g from public.groups where id = room;
  if g.id is null or not private.teaches(g.cohort_id) then raise exception 'Only a leader of this cohort can put a room up.'; end if;
  if screen is not null and (g.show_pick->>'kind' is distinct from 'screen' or g.show_pick->>'screen' <> screen::text) then
    raise exception 'That room is not sharing that screen.';
  end if;
  update public.groups set screen_up = screen where id = g.id;
end;
$$;
revoke all on function public.put_up_room_screen(uuid, uuid) from public, anon;
grant execute on function public.put_up_room_screen(uuid, uuid) to authenticated;

create function public.stop_room_screen(room uuid, screen uuid) returns boolean
language plpgsql security definer set search_path to '' as $$
declare
  me uuid := auth.uid();
  g public.groups;
begin
  if me is null or not private.not_an_agent() then raise exception 'Only the person can do this, on humanshaped.org.'; end if;
  select * into g from public.groups where id = room;
  if g.id is null then raise exception 'Only someone in this room can stop its screen.'; end if;
  if not private.teaches(g.cohort_id) and not exists (select 1 from public.group_members m where m.group_id = g.id and (m.user_id = me
       or m.user_id in (select k.member_id from public.call_guests k where k.user_id = me and k.cohort_id = g.cohort_id and k.member_id is not null))) then
    raise exception 'Only someone in this room can stop its screen.';
  end if;
  if g.show_pick->>'kind' is distinct from 'screen' or g.show_pick->>'screen' <> screen::text then return false; end if;
  update public.groups set show_pick = null where id = g.id;
  return true;
end;
$$;
revoke all on function public.stop_room_screen(uuid, uuid) from public, anon;
grant execute on function public.stop_room_screen(uuid, uuid) to authenticated;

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
             'check', k.id, 'qkind', k.kind, 'choices', k.choices, 'points', k.points,
             'choice', a.choice, 'value', a.value,
             'who', case when st.named then coalesce(nullif(p.display_name, ''), p.github_login, 'Someone') end)
      into out
      from public.live_answers a join public.live_checks k on k.id = a.check_id
      left join public.profiles p on p.id = a.user_id
     where a.id = st.stage_ref and not k.rooms_only;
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
             'screen_up', g.screen_up,
             'asked', (select jsonb_build_object('check', k.id, 'prompt', k.prompt, 'kind', k.kind, 'choices', k.choices, 'points', k.points, 'by', g.answer_by)
                        from public.live_checks k where k.id = g.room_check),
             'answer', (select jsonb_build_object('check', rp.check_id, 'body', rp.body, 'choice', rp.choice, 'value', rp.value, 'at', rp.updated_at)
                          from public.room_posts rp where rp.group_id = g.id and rp.kind = 'answer' and rp.check_id is not distinct from g.room_check
                         order by rp.updated_at desc limit 1),
             'each', case when g.room_check is not null and g.answer_by = 'each' then
                       coalesce((select jsonb_agg(jsonb_build_object('body', la.body, 'choice', la.choice, 'value', la.value) order by la.created_at)
                                   from public.live_answers la
                                  where la.check_id = g.room_check
                                    and exists (select 1 from public.group_members gm where gm.group_id = g.id and gm.user_id in (la.user_id, la.via_guest))), '[]'::jsonb) end,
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
             'asked', (select jsonb_build_object('check', k.id, 'prompt', k.prompt, 'kind', k.kind, 'choices', k.choices, 'points', k.points, 'by', g.answer_by)
                        from public.live_checks k where k.id = g.room_check),
             'answer', (select jsonb_build_object('check', rp.check_id, 'body', rp.body, 'choice', rp.choice, 'value', rp.value, 'at', rp.updated_at)
                          from public.room_posts rp where rp.group_id = g.id and rp.kind = 'answer' and rp.check_id is not distinct from g.room_check
                         order by rp.updated_at desc limit 1),
             'each', case when g.room_check is not null and g.answer_by = 'each' then
                       coalesce((select jsonb_agg(jsonb_build_object('body', la.body, 'choice', la.choice, 'value', la.value) order by la.created_at)
                                   from public.live_answers la
                                  where la.check_id = g.room_check
                                    and exists (select 1 from public.group_members gm where gm.group_id = g.id and gm.user_id in (la.user_id, la.via_guest))), '[]'::jsonb) end,
             'board_at', (select b.updated_at from public.boards b
                           where b.session_id = s and b.group_id = g.id
                             and exists (select 1 from jsonb_array_elements(b.scene -> 'elements') e
                                          where coalesce(e ->> 'isDeleted', 'false') <> 'true'
                                            and coalesce(e ->> 'id', '') not like 'tpl-%')),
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
