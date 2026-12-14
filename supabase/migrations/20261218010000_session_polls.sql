-- Each session's date comes from a time poll (research/cohorts/
-- GOOGLE-COHORT-DESIGN.md, B1, B2, B6, B7, and build step 6). Ben, December
-- 14, 2026: "SURVEYS ARE DIFFERENT THAN POLLS. Polls are asking for times.
-- Surveys are questions you ask when you need feedback. The date should be
-- 'Not Decided' and it should be decided by a poll."
--
-- * time_polls.kind: 'weekly' (the poll of weekly times, as before) or
--   'dates' (one session's poll). A dates poll belongs to one session
--   (session_id), starts on a date (starts_on), and offers up to fourteen
--   days from it: `days` are day offsets 0 to 13, so a time is still
--   day * 1440 + minute and the grid, tally, and answer functions keep
--   their shape. One open poll per session.
-- * time_poll_answers.user_id: filled when a signed-in person answers, so
--   Waiting for you knows who has answered. Signed-out answering stays.
-- * settle_session_poll(poll, slot): the poll's leaders choose a time; the
--   session's starts_at is that date and minute in the poll's zone, and the
--   poll closes. The leader's page then makes the calendar event.
-- * my_open_items(): three more branches (poll, undated, choose).
-- * private.move_member_rows is replaced with time_poll_answers.user_id
--   added to its list, so a merge moves a person's poll answers.

alter table public.time_polls
  add column kind text not null default 'weekly' check (kind in ('weekly', 'dates')),
  add column session_id uuid references public.sessions (id) on delete cascade;
alter table public.time_polls drop constraint time_polls_days_check;
alter table public.time_polls add constraint time_polls_days_shape check (
  case kind
    when 'weekly' then session_id is null and cardinality(days) between 1 and 7
                       and days <@ array[0,1,2,3,4,5,6]::smallint[]
    else session_id is not null and starts_on is not null and cardinality(days) between 1 and 14
         and days <@ array[0,1,2,3,4,5,6,7,8,9,10,11,12,13]::smallint[]
  end);
create unique index time_polls_one_open_per_session on public.time_polls (session_id) where open and session_id is not null;

alter table public.time_poll_answers
  add column user_id uuid references public.profiles (id) on delete set null,
  add constraint time_poll_answers_one_per_person unique (poll_id, user_id);

-- A session's poll is made from the session's own cohort, and its kind and
-- session never change (deleting an account may still empty who made it).
create or replace function private.time_poll_rules() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.kind = 'dates' and not exists (
         select 1 from public.sessions s where s.id = new.session_id and s.cohort_id = new.cohort_id) then
      raise exception 'A session''s poll is made from that session''s own cohort.';
    end if;
    return new;
  end if;
  if private.only_forgets(to_jsonb(old), to_jsonb(new)) then return new; end if;
  if new.token is distinct from old.token or new.created_by is distinct from old.created_by then
    raise exception 'A poll keeps its link and its maker.';
  end if;
  if new.kind is distinct from old.kind or new.session_id is distinct from old.session_id then
    raise exception 'A poll keeps its kind and its session.';
  end if;
  return new;
end;
$$;
drop trigger time_polls_rules on public.time_polls;
create trigger time_polls_rules before insert or update on public.time_polls
  for each row execute function private.time_poll_rules();

-- A poll for a session sets that session's date; it never becomes a weekly cohort.
do $do$
declare d text; was text;
begin
  d := pg_get_functiondef('public.time_poll_to_cohort(uuid, integer, uuid[], text, text, date, integer, public.cohort_status, uuid)'::regprocedure); was := d;
  d := replace(d, 'if slot is null or not private.time_poll_slots_ok', E'if p.kind = ''dates'' then\n    raise exception ''A session poll sets that session''''s date, not a weekly time.'';\n  end if;\n  if slot is null or not private.time_poll_slots_ok');
  if d = was then raise exception 'time_poll_to_cohort did not change'; end if;
  execute d;
end $do$;

-- What anyone with the link reads, now with the poll's kind.
create or replace function public.time_poll(t text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'title', p.title, 'note', p.note, 'time_zone', p.time_zone, 'days', p.days,
    'first_minute', p.first_minute, 'last_minute', p.last_minute, 'step_minutes', p.step_minutes,
    'minutes', p.minutes,
    'session_minutes', p.session_minutes, 'starts_on', p.starts_on, 'open', p.open,
    'teacher', coalesce(nullif(btrim(p.host_name), ''), nullif(btrim(pr.display_name), ''), pr.github_login, 'A leader'),
    'host_works', (select a.works from public.time_poll_answers a where a.poll_id = p.id and a.host),
    'host_if_need_be', (select a.if_need_be from public.time_poll_answers a where a.poll_id = p.id and a.host),
    'kind', p.kind,
    'session_number', (select s.number from public.sessions s where s.id = p.session_id),
    'cohort_title', (select c.title from public.cohorts c where c.id = p.cohort_id and p.kind = 'dates')
  )
  from private.time_poll_by_token(t) p
  left join public.profiles pr on pr.id = p.created_by
  where p.id is not null;
$$;

-- Answer, or change an answer. A signed-in person has one answer a poll,
-- found by who they are, so no secret is needed to change it; a person
-- not signed in keeps the id and secret in their browser, as before.
create or replace function public.answer_time_poll(
  t text, name text, works integer[], if_need_be integer[] default '{}',
  contact text default null, comment text default null,
  answer uuid default null, secret uuid default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.time_polls;
  me uuid := auth.uid();
  mine uuid;
  who text := btrim(coalesce(name, ''));
  saved uuid;
  kept uuid;
  w integer[] := coalesce((select array_agg(distinct s order by s) from unnest(works) s), '{}');
  m integer[] := coalesce((select array_agg(distinct s order by s) from unnest(if_need_be) s where not s = any (coalesce(works, '{}'))), '{}');
begin
  if not private.not_an_agent() then
    raise exception 'An agent cannot answer for a person.';
  end if;
  p := private.time_poll_by_token(t);
  if p.id is null then
    raise exception 'There is no poll at this link.';
  end if;
  if not p.open then
    raise exception 'This poll has closed.';
  end if;
  if me is not null and not exists (select 1 from public.profiles x where x.id = me) then me := null; end if;
  if who = '' and me is not null then
    select btrim(coalesce(private.person_name(x), '')) into who from public.profiles x where x.id = me;
  end if;
  if who = '' then
    raise exception 'Add your name, so the teacher knows who can come.';
  end if;
  if cardinality(w) + cardinality(m) > 700 or not private.time_poll_slots_ok(p, w) or not private.time_poll_slots_ok(p, m) then
    raise exception 'One of those times is not in this poll.';
  end if;
  if me is not null then
    select a.id into mine from public.time_poll_answers a where a.poll_id = p.id and a.user_id = me;
    if mine is not null then
      answer := mine;
      secret := (select k.secret from private.time_poll_secrets k where k.answer_id = mine);
    end if;
  end if;
  if answer is null then
    if (select count(*) from public.time_poll_answers where poll_id = p.id) >= 300 then
      raise exception 'This poll already has as many answers as it can take.';
    end if;
    insert into public.time_poll_answers (poll_id, name, contact, comment, works, if_need_be, user_id)
    values (p.id, who, nullif(btrim(contact), ''), nullif(btrim(comment), ''), w, m, me)
    returning id into saved;
    insert into private.time_poll_secrets (answer_id) values (saved) returning time_poll_secrets.secret into kept;
  else
    update public.time_poll_answers a
    set name = who, contact = nullif(btrim(answer_time_poll.contact), ''),
        comment = nullif(btrim(answer_time_poll.comment), ''), works = w, if_need_be = m, updated_at = now()
    where a.id = answer and a.poll_id = p.id
      and exists (select 1 from private.time_poll_secrets k where k.answer_id = a.id and k.secret = answer_time_poll.secret)
    returning a.id into saved;
    if saved is null then
      raise exception 'That answer could not be found to change.';
    end if;
    kept := secret;
  end if;
  return jsonb_build_object('id', saved, 'secret', kept);
end;
$$;

-- A signed-in person's own answer to a poll, found by who they are, with
-- the id and secret the page then uses like any other.
create function public.my_time_poll_answer_signed_in(t text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', a.id, 'secret', k.secret, 'name', a.name, 'contact', a.contact, 'comment', a.comment,
    'works', a.works, 'if_need_be', a.if_need_be, 'tally', private.time_poll_tally(p.id))
  from private.time_poll_by_token(t) p
  join public.time_poll_answers a on a.poll_id = p.id
  join private.time_poll_secrets k on k.answer_id = a.id
  where auth.uid() is not null and a.user_id = auth.uid() and private.not_an_agent();
$$;
revoke all on function public.my_time_poll_answer_signed_in(text) from public, anon;
grant execute on function public.my_time_poll_answer_signed_in(text) to authenticated;

-- The leaders choose a time: the session's date is set, and the poll closes.
create function public.settle_session_poll(poll uuid, slot integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.time_polls;
  at timestamptz;
begin
  if auth.uid() is null or not private.not_an_agent() then
    raise exception 'Only a leader of this cohort can choose the time.';
  end if;
  select * into p from public.time_polls where id = poll for update;
  if p.id is null or p.kind <> 'dates' or p.cohort_id is null or not private.owns_time_poll(poll) then
    raise exception 'Only a leader of this cohort can choose the time.';
  end if;
  if not p.open then raise exception 'This poll has closed.'; end if;
  if slot is null or not private.time_poll_slots_ok(p, array[slot]) then
    raise exception 'That time is not in this poll.';
  end if;
  at := (p.starts_on + (slot / 1440) * interval '1 day' + (slot % 1440) * interval '1 minute') at time zone p.time_zone;
  update public.sessions set starts_at = at where id = p.session_id;
  update public.time_polls set open = false where id = poll;
  return jsonb_build_object('session_id', p.session_id, 'starts_at', at);
end;
$$;
revoke all on function public.settle_session_poll(uuid, integer) from public, anon;
grant execute on function public.settle_session_poll(uuid, integer) to authenticated;

-- Waiting for you: the body of 20261209070000's, with three more branches.
-- poll: a session's poll a member has not answered (token opens /times/).
-- undated: a session with no date and no open poll, for its leaders (token
-- is the session's id).
-- choose: a session's poll with answers waiting; token is the poll's id,
-- amount how many have answered.
create or replace function public.my_open_items()
returns table (cohort_id uuid, slug text, kind text, session_number int, starts_at timestamptz, amount int, token text, label text)
language sql stable security definer set search_path = '' as $$
  select o.cohort_id, o.slug, o.kind, o.session_number, o.starts_at, o.amount, o.token, o.label
    from private.open_items(auth.uid()) o
   where auth.uid() is not null and private.not_an_agent()
  union all
  select co.id, co.slug, 'calendar', null, null, w.due, null, null
    from public.cohorts co
    join public.cohort_teachers t on t.cohort_id = co.id and t.user_id = auth.uid()
    cross join lateral (select count(*)::int as due from private.leader_calendar_rows(co.id)) w
   where w.due > 0 and private.not_an_agent() and (co.calendar_owner is null or co.calendar_owner = auth.uid())
  union all
  select co.id, co.slug, 'survey', null, null, 1, v.id::text, v.title
    from public.surveys v
    join public.cohorts co on co.id = v.cohort_id
   where v.sent_at is not null and v.closes_at > now() and auth.uid() is not null and private.not_an_agent()
     and private.survey_member(v.cohort_id)
     and not exists (select 1 from public.survey_answers a where a.survey_id = v.id and a.user_id = auth.uid())
  union all
  select co.id, co.slug, 'poll', s.number::int, null, 1, p.token, p.title
    from public.time_polls p
    join public.sessions s on s.id = p.session_id
    join public.cohorts co on co.id = p.cohort_id
   where p.kind = 'dates' and p.open and co.status in ('open', 'running')
     and auth.uid() is not null and private.not_an_agent()
     and private.survey_member(co.id)
     and not exists (select 1 from public.time_poll_answers a where a.poll_id = p.id and a.user_id = auth.uid())
  union all
  select co.id, co.slug, 'undated', s.number::int, null, 1, s.id::text, s.title
    from public.sessions s
    join public.cohorts co on co.id = s.cohort_id
   where s.starts_at is null and co.schedule = 'custom' and co.status in ('open', 'running')
     and auth.uid() is not null and private.not_an_agent() and private.teaches(co.id)
     and not exists (select 1 from public.time_polls p where p.session_id = s.id and p.open)
  union all
  select co.id, co.slug, 'choose', s.number::int, null, n.answered, p.id::text, p.title
    from public.time_polls p
    join public.sessions s on s.id = p.session_id
    join public.cohorts co on co.id = p.cohort_id
    cross join lateral (select count(*)::int as answered from public.time_poll_answers a where a.poll_id = p.id and not a.host) n
   where p.kind = 'dates' and p.open and n.answered > 0 and co.status in ('open', 'running')
     and auth.uid() is not null and private.not_an_agent() and private.teaches(co.id);
$$;

-- What a member owns: table, then the column that names the person.
create or replace function private.move_member_rows(src uuid, dst uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  pairs text[][] := array[
    ['enrollments', 'user_id'], ['calendar_contacts', 'user_id'], ['group_members', 'user_id'],
    ['shares', 'user_id'], ['feedback', 'author_id'], ['share_confirmations', 'user_id'],
    ['live_queue', 'user_id'], ['live_answers', 'user_id'], ['live_answers', 'via_guest'],
    ['live_requests', 'user_id'], ['session_events', 'user_id'], ['session_events', 'via_guest'],
    ['session_talk', 'user_id'], ['talk_names', 'user_id'], ['session_words', 'user_id'],
    ['session_marks', 'user_id'], ['workbook_answers', 'user_id'], ['prep_answers', 'user_id'],
    ['survey_answers', 'user_id'], ['survey_notices', 'user_id'],
    ['exchange_posts', 'author_id'], ['exchange_reactions', 'user_id'],
    ['moment_feedback', 'author_id'], ['moment_feedback', 'learner_id'],
    ['card_presets', 'user_id'], ['stage_marks', 'user_id'], ['reach_choices', 'user_id'],
    ['builder_apps', 'user_id'], ['reminder_choices', 'user_id'], ['reminder_threads', 'user_id'],
    ['calendar_preferences', 'user_id'], ['board_libraries', 'user_id'], ['model_copies', 'user_id'],
    ['addon_opens', 'user_id'], ['panel_places', 'user_id'], ['teacher_notes', 'student_id'],
    ['call_guests', 'user_id'], ['call_guests', 'member_id'], ['time_poll_answers', 'user_id']];
  i int;
  tbl text;
  col text;
  idx record;
  others text[];
  matches text;
  has_updated boolean;
begin
  if src = dst then return; end if;
  perform set_config('hs.merging', 'on', true);
  -- Someone who left yields to the same cohort entered again.
  delete from public.enrollments s using public.enrollments d
   where s.user_id = src and d.user_id = dst and s.cohort_id = d.cohort_id and s.status = 'left' and d.status <> 'left';
  delete from public.enrollments d using public.enrollments s
   where s.user_id = src and d.user_id = dst and s.cohort_id = d.cohort_id and d.status = 'left' and s.status <> 'left';
  update public.enrollments d set joined_at = least(d.joined_at, s.joined_at)
    from public.enrollments s where s.user_id = src and d.user_id = dst and s.cohort_id = d.cohort_id;

  for i in 1 .. array_length(pairs, 1) loop
    tbl := pairs[i][1]; col := pairs[i][2];
    select exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = tbl and column_name = 'updated_at') into has_updated;
    -- Every plain unique key that names the person: the other columns of
    -- the key say what counts as the same row.
    for idx in
      select i2.indexrelid, i2.indkey::int2[] as cols
        from pg_index i2
       where i2.indrelid = format('public.%I', tbl)::regclass and i2.indisunique
         and i2.indexprs is null and i2.indpred is null
         and (select a.attnum from pg_attribute a where a.attrelid = i2.indrelid and a.attname = col) = any (i2.indkey::int2[])
    loop
      select coalesce(array_agg(format('s.%I is not distinct from d.%I', a.attname, a.attname)), array[]::text[]) into others
        from pg_attribute a
       where a.attrelid = format('public.%I', tbl)::regclass and a.attnum = any (idx.cols) and a.attname <> col;
      matches := array_to_string(array['true'] || others, ' and ');
      if has_updated then
        execute format('delete from public.%I d using public.%I s where d.%I = $2 and s.%I = $1 and %s and s.updated_at > d.updated_at',
                       tbl, tbl, col, col, matches) using src, dst;
      end if;
      execute format('delete from public.%I s using public.%I d where s.%I = $1 and d.%I = $2 and %s',
                     tbl, tbl, col, col, matches) using src, dst;
    end loop;
    execute format('update public.%I set %I = $2 where %I = $1', tbl, col, col) using src, dst;
  end loop;
  -- A guest tied to the very person they are now cannot be tied to themselves.
  update public.call_guests set member_id = null where user_id = dst and member_id = dst;
  update public.profiles d set display_name = coalesce(d.display_name, s.display_name), avatar_url = coalesce(d.avatar_url, s.avatar_url)
    from public.profiles s where s.id = src and d.id = dst;
  perform set_config('hs.merging', 'off', true);
end;
$$;
revoke all on function private.move_member_rows(uuid, uuid) from public, anon, authenticated;
