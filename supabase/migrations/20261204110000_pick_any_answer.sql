-- Pick for discussion, for every kind of answer (ADDON-DESIGN.md, Pick for
-- discussion, rules 1 and 3). A leader can put one person's dots, marks,
-- sort, or choice on every stage, alone and unnamed, as the one written answer
-- has gone up since 20261111070000. Learners cannot read each other's answers,
-- so every panel reads the answer up through on_stage(), which until now gave
-- only its words.
--
-- The body is on_stage() as 20261204100000 left it, with more fields on
-- 'answer': the question's id, kind, choices, and points, and the answer's
-- choice and value, beside its words (text) as before. The name is still given
-- only once the leader shows it (show_state.named). show_state already takes
-- any answer given in the session, so nothing else changes.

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
