-- Any two accounts of one person can become one (research/cohorts/
-- GOOGLE-COHORT-DESIGN.md, A5 and build step 5). Ben, December 14, 2026: "I
-- don't want to make that exclusive if someone wanted to use a personal
-- google account or is signed into multiple google accounts at once."
--
-- The proof stays what 20261112060000 set: holding both sign-ins at once.
-- One account (the sender) offers a one-time code; the person signs in with
-- the other account (the receiver) and gives the code. Before, only an empty
-- Google-only account could give itself to a GitHub account. Now:
--
-- * offer_account_merge: any account that holds no GitHub.
-- * accept_account_merge: any account that holds a sign-in. The receiver is
--   the account with GitHub when one has it; between two Google accounts,
--   the one that joined a cohort first (earlier joined_at, then the older
--   account). The database refuses the wrong side, in plain words.
-- * private.move_member_rows(src, dst) moves what a member owns, by a named
--   list, not by every foreign key. On a clash (both enrolled, both answered
--   one survey or one poll) the receiver keeps the row with the later
--   updated_at (a table without one keeps the receiver's), and the other is
--   deleted, so a merge never adds a survey answer. An enrollment that was
--   left yields to one that was not, and keeps the earlier join.
-- * The source's Google sign-ins move; the source account is removed when
--   nothing is left in it (a board note or a role-change log can stay).
--
-- A table that holds a member's own rows goes on the list in
-- private.move_member_rows (time_poll_answers.user_id joins it when session
-- polls add it).

-- Answers stay with their survey and their person, except while a merge
-- moves a person's rows (hs.merging, set only inside move_member_rows).
create or replace function private.survey_answer_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  q jsonb;
begin
  if current_setting('hs.merging', true) = 'on' then return new; end if;
  if tg_op = 'UPDATE' and (new.survey_id <> old.survey_id or new.user_id <> old.user_id) then
    raise exception 'Answers stay with their survey and their person.';
  end if;
  select v.questions into q from public.surveys v where v.id = new.survey_id;
  if not private.survey_answers_ok(q, new.answers) then
    raise exception 'These answers do not fit the survey.';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- Tables whose own rules refuse a row's person changing (a note, an answer,
-- a saved model) let it through while a merge moves a person's rows. Each
-- function is rewritten from its present text, with one line added first.
do $do$
declare
  fn text;
  def text;
begin
  foreach fn in array array['live_keep_identity', 'keep_note_identity', 'keep_builder_app', 'model_copy_rules',
                            'moment_feedback_rules', 'panel_place_touch', 'workbook_answer_rules'] loop
    select pg_get_functiondef(p.oid) into def
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'private' and p.proname = fn;
    if def is null then raise exception 'no function private.%', fn; end if;
    def := regexp_replace(def, '\mbegin\M', E'begin\n  if current_setting(''hs.merging'', true) = ''on'' then return new; end if;', 'i');
    execute def;
  end loop;
end
$do$;

-- Which of two accounts joined a cohort first: the earlier first join, then
-- the older account, then the smaller id (so two accounts never tie).
create function private.merge_rank(uid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select to_char(coalesce((select min(e.joined_at) from public.enrollments e where e.user_id = uid), 'infinity'::timestamptz), 'YYYY-MM-DD HH24:MI:SS.US')
      || '|' || to_char(coalesce((select p.created_at from public.profiles p where p.id = uid), 'infinity'::timestamptz), 'YYYY-MM-DD HH24:MI:SS.US')
      || '|' || uid::text
$$;
revoke all on function private.merge_rank(uuid) from public, anon, authenticated;

-- What a member owns: table, then the column that names the person.
create function private.move_member_rows(src uuid, dst uuid) returns void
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
    ['call_guests', 'user_id'], ['call_guests', 'member_id']];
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

-- Called by the account that gives itself up: a code good for 15 minutes.
create or replace function public.offer_account_merge() returns uuid
language plpgsql security definer set search_path = public, auth, private as $$
declare
  me uuid := auth.uid();
  c uuid;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if not private.not_an_agent() then raise exception 'Only the person can do this, on humanshaped.org.'; end if;
  if not private.google_only(me) then raise exception 'This account already has GitHub.'; end if;
  delete from private.account_merges where from_user = me or created_at < now() - interval '1 day';
  insert into private.account_merges (from_user) values (me) returning code into c;
  return c;
end;
$$;

-- Called by the account that keeps everything, with that code.
create or replace function public.accept_account_merge(merge_code uuid) returns text[]
language plpgsql security definer set search_path = public, auth, private as $$
declare
  me uuid := auth.uid();
  src uuid;
  moved text[];
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if not private.not_an_agent() then raise exception 'Only the person can do this, on humanshaped.org.'; end if;
  if not exists (select 1 from auth.identities where user_id = me)
     and not exists (select 1 from public.profiles where id = me and github_login is not null) then
    raise exception 'Sign in with Google or GitHub to take another account in.';
  end if;
  select from_user into src from private.account_merges
    where code = merge_code and created_at > now() - interval '15 minutes' for update;
  if src is null then raise exception 'That request has expired. Sign in with Google again.'; end if;
  if src = me then raise exception 'Sign in with your other account to finish this.'; end if;
  if not private.google_only(src) then raise exception 'That account has GitHub of its own.'; end if;
  if not exists (select 1 from public.profiles where id = me and github_login is not null)
     and private.merge_rank(me) > private.merge_rank(src) then
    raise exception 'This account joined after the other. Start from this one, and finish in the account that joined first.';
  end if;
  delete from private.account_merges where code = merge_code;
  perform private.move_member_rows(src, me);
  update auth.identities set user_id = me
    where user_id = src and provider = 'google';
  select array_agg(coalesce(identity_data->>'email', provider_id)) into moved
    from auth.identities where user_id = me and provider = 'google';
  if private.rows_owned(src) = 0 then
    delete from auth.users where id = src;
  end if;
  return coalesce(moved, array[]::text[]);
end;
$$;
