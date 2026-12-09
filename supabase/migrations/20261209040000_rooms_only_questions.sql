-- A question sent into the rooms is rooms only (ADDON-DESIGN.md, "Sending
-- content into the rooms (B5, December 9, 2026)", the amendment). Ben,
-- December 9, 2026, multiple choice: "Rooms only". A question sent into
-- breakout rooms shows only in the rooms it was sent to, and never as an
-- open question in the main call: not on the main stage, not in the main
-- call's panels, and not in its list of questions or their answers.
--
-- 1. live_checks.rooms_only: a question the leader wrote to send into the
--    rooms (Breakouts.sendForm's question builder). It is read only by the
--    cohort's leaders and by the people of a room it was sent to (the
--    room's room_check, or a room_sends row naming it); everyone else in
--    the cohort never receives it. Its answers still come back as the
--    room's B3 rows and in the debrief, under the room.
-- 2. live_checks_read: as 20261003080000 left it, plus that rule.
-- 3. on_stage(): an answer put on the main stage is never one to a
--    rooms-only question. The body is on_stage() as 20261209020000 left
--    it, with one more condition on 'answer'.

alter table public.live_checks
  add column rooms_only boolean not null default false;

-- Who may read a rooms-only question: the cohort's leaders, and the
-- people of a room it was sent to.
create function private.reads_rooms_check(k uuid, c uuid) returns boolean
language sql stable security definer set search_path to '' as $$
  select private.teaches(c)
      or exists (select 1 from public.groups g
                  where g.room_check = k and private.member_of_group(g.id))
      or exists (select 1 from public.room_sends rs
                  where rs.kind = 'question' and rs.ref->>'check' = k::text
                    and private.member_of_group(rs.group_id));
$$;
revoke all on function private.reads_rooms_check(uuid, uuid) from public, anon;
grant execute on function private.reads_rooms_check(uuid, uuid) to authenticated;

drop policy live_checks_read on public.live_checks;
create policy live_checks_read on public.live_checks for select to authenticated
  using (private.in_cohort(cohort_id)
         and (not rooms_only or private.reads_rooms_check(id, cohort_id)));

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
