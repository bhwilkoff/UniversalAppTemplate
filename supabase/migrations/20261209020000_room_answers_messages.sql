-- What travels between the rooms and the main call (ADDON-DESIGN.md, "What
-- travels between the rooms and the main call (B2 to B4, December 9, 2026)";
-- research/sessions-loop/BREAKOUT-MESSAGES.md, M2 to M4). Ben, December 5,
-- 2026: "Rooms should be able to send as many messages back as they want. The
-- session question should be answered in the way that it has been asked."
--
-- 1. groups.room_check and groups.answer_by: the session question a launch's
--    rooms answer (a live_checks row of the same session), and how it was
--    asked: 'each' (everyone in the room answers, as live_answers, as in the
--    main call) or 'room' (the room gives one answer). Set by a leader through
--    ask_rooms() right after launch_breakouts, as back_on_own is set; a
--    trigger keeps the question in the room's own cohort and session.
-- 2. room_posts: what a room sends up and what its leader sends back.
--      'answer' the room's one answer: to its question when it was asked of
--               the room, or, with no question, its own words (up to 400
--               characters, "Our answer"). One a room a question, changeable
--               until the call back. It replaces the old free-text mark.
--      'say'    a message up from anyone in the room, up to 200 characters.
--      'reply'  a leader's message to that room alone, up to 200 characters.
--    At most 50 messages a room. Every write goes through room_answer(),
--    room_say(), and room_reply(); only the cohort's leaders and that room
--    read them. They stay with the room after it ends, for the Rooms report.
-- 3. on_stage(): each room's question, its one answer, and, when each person
--    answered, their answers with no names, for the debrief beside the
--    class's. The body is on_stage() as 20261204110000 left it, with three
--    more fields on 'room' and on each of 'rooms'.

-- ---------------------------------------------------------------------
-- 1. The question a launch's rooms answer
-- ---------------------------------------------------------------------

alter table public.groups
  add column room_check uuid references public.live_checks (id) on delete set null,
  add column answer_by text check (answer_by is null or answer_by in ('each', 'room'));
alter table public.groups
  add constraint groups_room_check_by check ((room_check is null) = (answer_by is null));

create function private.group_room_check() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if new.room_check is not null and new.room_check is distinct from old.room_check and not exists (
    select 1 from public.live_checks k
     where k.id = new.room_check and k.cohort_id = new.cohort_id
       and (new.session_id is null or k.session_id = new.session_id)) then
    raise exception 'A room answers a question from its own session.';
  end if;
  return new;
end $$;
revoke all on function private.group_room_check() from public, anon, authenticated;
create trigger groups_room_check before update of room_check on public.groups
  for each row execute function private.group_room_check();

-- A leader gives every open room of the session the question, asked of each
-- person or of the room, or takes it away (q null).
create function public.ask_rooms(session uuid, q uuid default null, by_whom text default 'each') returns integer
language plpgsql security definer set search_path to '' as $$
declare
  c uuid;
  n integer;
begin
  select s.cohort_id into c from public.sessions s where s.id = session;
  if c is null or not private.teaches(c) or not private.not_an_agent() then
    raise exception 'Only a leader of this cohort can do this.';
  end if;
  if q is not null and by_whom not in ('each', 'room') then raise exception 'A question is asked of each person or of the room.'; end if;
  if q is not null and not exists (select 1 from public.live_checks k where k.id = q and k.session_id = session) then
    raise exception 'A room answers a question from its own session.';
  end if;
  update public.groups set room_check = q, answer_by = case when q is null then null else by_whom end
   where cohort_id = c and breakout and ended_at is null and session_id = session;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.ask_rooms(uuid, uuid, text) from public, anon;
grant execute on function public.ask_rooms(uuid, uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 2. What a room sends up, and what comes back
-- ---------------------------------------------------------------------

create table public.room_posts (
  id          uuid primary key default gen_random_uuid(),
  cohort_id   uuid not null references public.cohorts (id) on delete cascade,
  session_id  uuid references public.sessions (id) on delete cascade,
  group_id    uuid not null references public.groups (id) on delete cascade,
  kind        text not null check (kind in ('answer', 'say', 'reply')),
  -- Who wrote it. Deleting their account forgets who; the room keeps its words.
  user_id     uuid references public.profiles (id) on delete set null,
  check_id    uuid references public.live_checks (id) on delete cascade,
  body        text check (body is null or char_length(body) <= 1000),
  choice      smallint,
  value       jsonb check (value is null or pg_column_size(value) <= 20000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint room_posts_message check (kind = 'answer' or (
    check_id is null and choice is null and value is null and body is not null and char_length(btrim(body)) between 1 and 200)),
  constraint room_posts_words check (kind <> 'answer' or check_id is not null or (
    choice is null and value is null and body is not null and char_length(btrim(body)) between 1 and 400))
);
create index room_posts_group on public.room_posts (group_id, created_at);
create index room_posts_session on public.room_posts (session_id);
create index room_posts_cohort on public.room_posts (cohort_id);
create unique index room_posts_one_answer on public.room_posts (group_id, coalesce(check_id, '00000000-0000-0000-0000-000000000000'::uuid)) where kind = 'answer';

alter table public.room_posts enable row level security;
revoke all on public.room_posts from anon, authenticated;
grant select on public.room_posts to authenticated;
create policy room_posts_read on public.room_posts for select to authenticated
  using (private.teaches(cohort_id) or private.member_of_group(group_id));

-- The room, when it is an open breakout room; otherwise it says why not.
create function private.open_room(room uuid) returns public.groups
language plpgsql security definer set search_path to '' as $$
declare g public.groups;
begin
  if auth.uid() is null or not private.not_an_agent() then raise exception 'Only the person can do this, on humanshaped.org.'; end if;
  select * into g from public.groups where id = room;
  if g.id is null or not g.breakout or g.ended_at is not null then raise exception 'This room has closed.'; end if;
  return g;
end $$;
revoke all on function private.open_room(uuid) from public, anon, authenticated;

-- A thread holds at most 50 messages, both ways.
create function private.room_thread_has_room(room uuid) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if (select count(*) from public.room_posts p where p.group_id = room and p.kind in ('say', 'reply')) >= 50 then
    raise exception 'This room has sent 50 messages, the most a room keeps.';
  end if;
end $$;
revoke all on function private.room_thread_has_room(uuid) from public, anon, authenticated;

create function private.room_message(body text) returns text
language plpgsql immutable set search_path to '' as $$
declare t text := btrim(regexp_replace(coalesce(body, ''), '\s+', ' ', 'g'));
begin
  if t = '' then raise exception 'Write the message first.'; end if;
  if char_length(t) > 200 then raise exception 'At most 200 characters.'; end if;
  return t;
end $$;
revoke all on function private.room_message(text) from public, anon, authenticated;

-- The room's one answer: anyone in the room, until the call back (the newest
-- rooms-or-together signal is still the rooms, and their clock has not run
-- out, as pick_room_show() reads it). answer null takes it back.
-- answer: { body } for words; { choice } / { body } / { value } for the
-- room's question, the shape live_answers takes.
create function public.room_answer(room uuid, answer jsonb default null) returns uuid
language plpgsql security definer set search_path to '' as $$
declare
  g public.groups := private.open_room(room);
  live public.live_signals;
  b text;
  ch smallint;
  v jsonb;
  out uuid;
begin
  if not private.member_of_group(room) then raise exception 'Only someone in this room can answer for it.'; end if;
  select * into live from public.live_signals s
   where s.cohort_id = g.cohort_id and s.kind in ('rooms', 'together')
   order by s.created_at desc, s.kind = 'rooms' desc limit 1;
  if live.id is null or live.kind <> 'rooms' or live.cleared_at is not null or (live.ends_at is not null and live.ends_at <= now()) then
    raise exception 'Everyone has been called back, so your room''s answer is set.';
  end if;
  if answer is null or jsonb_typeof(answer) = 'null' then
    delete from public.room_posts p where p.group_id = room and p.kind = 'answer' and p.check_id is not distinct from g.room_check;
    return null;
  end if;
  if jsonb_typeof(answer) <> 'object' then raise exception 'That is not an answer.'; end if;
  if g.answer_by = 'each' then raise exception 'Each person answers this question.'; end if;
  b := answer->>'body';
  ch := case when jsonb_typeof(answer->'choice') = 'number' then (answer->>'choice')::smallint end;
  v := case when jsonb_typeof(answer->'value') in ('array', 'object') then answer->'value' end;
  if g.room_check is null then
    b := btrim(regexp_replace(coalesce(b, ''), '[ \t]+', ' ', 'g'));
    if b = '' then raise exception 'Write your room''s answer first.'; end if;
    if char_length(b) > 400 then raise exception 'At most 400 characters.'; end if;
    ch := null; v := null;
  elsif not private.answer_fits(g.room_check, g.cohort_id, ch, b, v) then
    raise exception 'That answer does not fit the question, or it has closed.';
  end if;
  insert into public.room_posts (cohort_id, session_id, group_id, kind, user_id, check_id, body, choice, value)
  values (g.cohort_id, g.session_id, room, 'answer', auth.uid(), g.room_check, b, ch, v)
  on conflict (group_id, coalesce(check_id, '00000000-0000-0000-0000-000000000000'::uuid)) where kind = 'answer'
  do update set user_id = excluded.user_id, body = excluded.body, choice = excluded.choice, value = excluded.value, updated_at = now()
  returning id into out;
  return out;
end $$;
revoke all on function public.room_answer(uuid, jsonb) from public, anon;
grant execute on function public.room_answer(uuid, jsonb) to authenticated;

-- Message your leader: anyone in the room, as many as they want, while it is open.
create function public.room_say(room uuid, body text) returns uuid
language plpgsql security definer set search_path to '' as $$
declare
  g public.groups := private.open_room(room);
  t text := private.room_message(body);
  out uuid;
begin
  if not private.member_of_group(room) then raise exception 'Only someone in this room can message its leader.'; end if;
  perform private.room_thread_has_room(room);
  insert into public.room_posts (cohort_id, session_id, group_id, kind, user_id, body)
  values (g.cohort_id, g.session_id, room, 'say', auth.uid(), t) returning id into out;
  return out;
end $$;
revoke all on function public.room_say(uuid, text) from public, anon;
grant execute on function public.room_say(uuid, text) to authenticated;

-- Reply: a leader of the cohort, to that room alone.
create function public.room_reply(room uuid, body text) returns uuid
language plpgsql security definer set search_path to '' as $$
declare
  g public.groups := private.open_room(room);
  t text := private.room_message(body);
  out uuid;
begin
  if not private.teaches(g.cohort_id) then raise exception 'Only a leader of this cohort can reply.'; end if;
  perform private.room_thread_has_room(room);
  insert into public.room_posts (cohort_id, session_id, group_id, kind, user_id, body)
  values (g.cohort_id, g.session_id, room, 'reply', auth.uid(), t) returning id into out;
  return out;
end $$;
revoke all on function public.room_reply(uuid, text) from public, anon;
grant execute on function public.room_reply(uuid, text) to authenticated;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.room_posts;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 3. The debrief reads each room's question and answers
-- ---------------------------------------------------------------------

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
