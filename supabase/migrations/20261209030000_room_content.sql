-- Sending content into the rooms (ADDON-DESIGN.md, "Sending content into the
-- rooms (B5, December 9, 2026)"; research/sessions-loop/BREAKOUT-MESSAGES.md,
-- M5). Ben, December 5, 2026: "I'd really like to be able to launch any kind
-- of content into a breakout, including workbooks, boards, or other question
-- types."
--
-- 1. room_sends: what a leader sent into a breakout room, one row a room.
--    Sending to Every room writes a row for each open room of the session
--    (every = true), so a room reads only what was sent to it or to every
--    room, and never another room's. Kinds and what each keeps (ref):
--      question  { check, by, prompt }  a live_checks row of the session,
--                asked of each person or of the room; the room's
--                groups.room_check and answer_by are set to it, so B2's
--                room_answer() and on_stage() carry its answers unchanged
--      board     { template, part, name }  the room's own board, laid from a
--                board template (BoardLib) or a part's board setting
--      workbook  { workbook, title }  one of the session's workbooks, which
--                the room fills in as its group answers
--      slide     { title, text }  one slide's own words, at most 4000
--      site      { url, name }  a website, https, never this site or GitHub
--      model     { url, name, use }  an Ideas at Play model, 'own' or 'together'
--    Only send_to_rooms() writes; the cohort's leaders and that room read.
-- 2. send_to_rooms(session, what, room): a leader of the cohort sends to every
--    open breakout room of the session (room null) or to one.
-- 3. 'room-model:<group id>': the private Realtime channel a room's panels
--    share a model's state on, for One model everyone shares. Only that
--    room's people and the cohort's leaders join it.
--
-- No existing function changes: ask_rooms(), room_answer(), and on_stage()
-- stay as 20261209020000 left them.

create table public.room_sends (
  id          uuid primary key default gen_random_uuid(),
  cohort_id   uuid not null references public.cohorts (id) on delete cascade,
  session_id  uuid not null references public.sessions (id) on delete cascade,
  group_id    uuid not null references public.groups (id) on delete cascade,
  kind        text not null check (kind in ('question', 'board', 'workbook', 'slide', 'site', 'model')),
  ref         jsonb not null check (jsonb_typeof(ref) = 'object' and pg_column_size(ref) <= 20000),
  every       boolean not null default false,
  -- Who sent it. Deleting their account forgets who; the room keeps what it got.
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index room_sends_group on public.room_sends (group_id, created_at);
create index room_sends_session on public.room_sends (session_id);
create index room_sends_cohort on public.room_sends (cohort_id);

alter table public.room_sends enable row level security;
revoke all on public.room_sends from anon, authenticated;
grant select on public.room_sends to authenticated;
create policy room_sends_read on public.room_sends for select to authenticated
  using (private.teaches(cohort_id) or private.member_of_group(group_id));

-- What is kept for one send, checked against the session it goes to; it says
-- why when something does not fit.
create function private.room_send_ref(s uuid, what jsonb) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare
  k text := what->>'kind';
  t text;
  u text;
  rid uuid;
  p text;
begin
  if jsonb_typeof(what) <> 'object' then raise exception 'That cannot be sent to the rooms.'; end if;
  if k = 'question' then
    if coalesce(what->>'by', '') not in ('each', 'room') then raise exception 'A question is asked of each person or of the room.'; end if;
    begin rid := (what->>'check')::uuid; exception when others then rid := null; end;
    select c.prompt into p from public.live_checks c where c.id = rid and c.session_id = s;
    if p is null then raise exception 'A room answers a question from its own session.'; end if;
    return jsonb_build_object('check', rid, 'by', what->>'by', 'prompt', left(p, 500));
  elsif k = 'board' then
    t := nullif(what->>'template', '');
    if t is not null and (t = 'blank' or t !~ '^[a-z][a-z-]{0,39}$') then raise exception 'That board template is not one of ours.'; end if;
    begin rid := (nullif(what->>'part', ''))::uuid; exception when others then raise exception 'That part is not in this session.'; end;
    if rid is not null and (t is not null or not private.part_in_session(rid, s)) then raise exception 'That part is not in this session.'; end if;
    return jsonb_build_object('template', t, 'part', rid, 'name', left(btrim(coalesce(what->>'name', '')), 80));
  elsif k = 'workbook' then
    begin rid := (what->>'workbook')::uuid; exception when others then rid := null; end;
    select w.title into t from public.workbooks w where w.id = rid and w.session_id = s;
    if t is null then raise exception 'That workbook is not in this session.'; end if;
    return jsonb_build_object('workbook', rid, 'title', t);
  elsif k = 'slide' then
    t := btrim(coalesce(what->>'text', ''));
    if t = '' then raise exception 'That slide is empty.'; end if;
    return jsonb_build_object('title', left(btrim(regexp_replace(coalesce(what->>'title', ''), '\s+', ' ', 'g')), 120), 'text', left(t, 4000));
  elsif k = 'site' or k = 'model' then
    u := coalesce(what->>'url', '');
    if char_length(u) > 500 or u !~ '^https://[^\s/@:]+(:\d+)?(/\S*)?$' then raise exception 'That address cannot be shown here.'; end if;
    p := lower(substring(u from '^https://([^/:?#]+)'));
    if p ~ '(^|\.)(humanshaped\.org|github\.com)$' then raise exception 'That address cannot be shown here.'; end if;
    t := left(btrim(regexp_replace(coalesce(what->>'name', ''), '\s+', ' ', 'g')), 80);
    if k = 'site' then
      if u ~ '^https://ideasatplay\.org/play/' then raise exception 'That address cannot be shown here.'; end if;
      return jsonb_build_object('url', u, 'name', t);
    end if;
    if u !~ '^https://ideasatplay\.org/play/[a-z0-9-]{1,140}\?v=\d{1,4}$' then raise exception 'Choose a model from Ideas at Play.'; end if;
    return jsonb_build_object('url', u, 'name', t, 'use', case when what->>'use' = 'together' then 'together' else 'own' end);
  end if;
  raise exception 'That cannot be sent to the rooms.';
end $$;
revoke all on function private.room_send_ref(uuid, jsonb) from public, anon, authenticated;

-- Send to breakouts: a leader of this cohort, to every open breakout room of
-- the session (room null) or to one of them. A question becomes each room's
-- question, as ask_rooms() sets it. Returns how many rooms it reached.
create function public.send_to_rooms(session uuid, what jsonb, room uuid default null) returns integer
language plpgsql security definer set search_path to '' as $$
declare
  c uuid;
  r jsonb;
  n integer;
begin
  select s.cohort_id into c from public.sessions s where s.id = session;
  if c is null or not private.teaches(c) or not private.not_an_agent() then
    raise exception 'Only a leader of this cohort can do this.';
  end if;
  r := private.room_send_ref(session, what);
  if room is not null and not exists (select 1 from public.groups g
       where g.id = room and g.cohort_id = c and g.breakout and g.ended_at is null and g.session_id = session) then
    raise exception 'That room has closed.';
  end if;
  if what->>'kind' = 'question' then
    update public.groups set room_check = (r->>'check')::uuid, answer_by = r->>'by'
     where cohort_id = c and breakout and ended_at is null and session_id = session and (room is null or id = room);
  end if;
  insert into public.room_sends (cohort_id, session_id, group_id, kind, ref, every, created_by)
  select c, session, g.id, what->>'kind', r, room is null, auth.uid()
    from public.groups g
   where g.cohort_id = c and g.breakout and g.ended_at is null and g.session_id = session and (room is null or g.id = room);
  get diagnostics n = row_count;
  if n = 0 then raise exception 'No breakout rooms are open.'; end if;
  return n;
end $$;
revoke all on function public.send_to_rooms(uuid, jsonb, uuid) from public, anon;
grant execute on function public.send_to_rooms(uuid, jsonb, uuid) to authenticated;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.room_sends;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 3. A shared model's state, between one room's panels
-- ---------------------------------------------------------------------

create function private.group_from_topic(t text) returns uuid
language plpgsql immutable set search_path to '' as $$
begin
  if t is null or t not like 'room-model:%' then return null; end if;
  return substring(t from 12)::uuid;
exception when others then
  return null;
end $$;
grant execute on function private.group_from_topic(text) to authenticated;

create function private.in_room_or_leads(g uuid) returns boolean
language sql stable security definer set search_path to '' as $$
  select g is not null and (private.member_of_group(g)
    or exists (select 1 from public.groups gr where gr.id = g and private.teaches(gr.cohort_id)));
$$;
revoke all on function private.in_room_or_leads(uuid) from public, anon;
grant execute on function private.in_room_or_leads(uuid) to authenticated;

do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'realtime' and table_name = 'messages') then
    execute $p$
      create policy room_model_listen on realtime.messages for select to authenticated
        using (extension = 'broadcast'
               and (select realtime.topic()) like 'room-model:%'
               and private.in_room_or_leads(private.group_from_topic((select realtime.topic()))))
    $p$;
    execute $p$
      create policy room_model_send on realtime.messages for insert to authenticated
        with check ((select realtime.topic()) like 'room-model:%'
                    and extension = 'broadcast'
                    and private.not_an_agent()
                    and private.in_room_or_leads(private.group_from_topic((select realtime.topic()))))
    $p$;
  end if;
end $$;
