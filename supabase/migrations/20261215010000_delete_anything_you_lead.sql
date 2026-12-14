-- A leader can delete what they lead (research/cohorts/GOOGLE-COHORT-DESIGN.md,
-- Part C and build step 1). Ben, December 14, 2026: "there are still A LOT of
-- 'delete me' components throughout my account with almost no way to actually
-- delete them through the interface. Can you allow for that so that I can
-- clean up my account?" And: a cohort's maker may delete it, after a confirm
-- that counts what goes, including other people's work, and says it cannot
-- be undone.
--
-- Before this, a cohort could be deleted only while a draft, a survey only
-- before it was sent, and a session only while no one's work was in it. The
-- table policies for those stay exactly as they are; these functions are the
-- one way past them, each checking who is asking first.
--
-- 1. private.session_keeps_work() lets a session go while the flag
--    hs.deleting names the session or its cohort. Row triggers fire on
--    cascades, so without the flag a cohort holding work could never be
--    deleted. The flag is set with set_config(..., true) inside the delete
--    functions below and cleared before they return; set_config is not
--    reachable through the API, and a plain DELETE still refuses.
-- 2. deletion_preview(kind, thing) counts what a deletion takes, never
--    names. things_i_can_delete() lists what the caller may delete, with
--    those counts, for /teach/clean-up/.
-- 3. delete_cohort, delete_session, delete_survey, delete_time_poll, and
--    delete_exchange check the caller, count, delete, and return the counts.
--
-- Every foreign key to cohorts, sessions, surveys, time_polls, and exchanges
-- was listed on December 14, 2026 (tests/test_policies.py keeps the list and
-- fails when a new one appears): all are `on delete cascade` or `set null`,
-- none refuses. The only trigger that refused a cascade was
-- session_keeps_work. The others on delete (cohort_teachers_keep_one,
-- group_members_forget_presenter, recognitions_follow) already let a cascade
-- through. What stays when a cohort goes: members' accounts and their apps,
-- credentials, recognitions (cohort set to null), and a weekly time poll
-- made for it (detached). When a session goes, its shares, groups, teacher
-- notes, and model copies stay, with no session.

create or replace function private.session_keeps_work() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  going text := nullif(current_setting('hs.deleting', true), '');
begin
  if going is not null and going in (old.id::text, old.cohort_id::text) then
    return old;
  end if;
  if exists (select 1 from public.live_checks k join public.live_answers a on a.check_id = k.id where k.session_id = old.id)
     or exists (select 1 from public.prep_answers p where p.session_id = old.id)
     or exists (select 1 from public.shares sh where sh.session_id = old.id)
     or exists (select 1 from public.session_talk t where t.session_id = old.id)
     or exists (select 1 from public.workbooks w join public.workbook_answers a on a.workbook_id = w.id where w.session_id = old.id) then
    raise exception 'This session has people''s work in it, so it stays.';
  end if;
  return old;
end;
$$;

-- Who may delete what. A cohort: the person who made it, or an admin (a
-- co-leader cannot). A session or survey: any leader of its cohort. A poll:
-- its maker or the leaders of its cohort (private.owns_time_poll). An
-- exchange: its maker. Never an agent, never anyone signed out.
create function private.may_delete(kind text, thing uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and private.not_an_agent() and case kind
    when 'cohort' then exists (select 1 from public.cohorts c
      where c.id = thing and (c.created_by = auth.uid() or private.is_admin()))
    when 'session' then exists (select 1 from public.sessions s
      where s.id = thing and private.teaches(s.cohort_id))
    when 'survey' then exists (select 1 from public.surveys v
      where v.id = thing and private.teaches(v.cohort_id))
    when 'poll' then private.owns_time_poll(thing)
    when 'exchange' then exists (select 1 from public.exchanges x
      where x.id = thing and x.created_by = auth.uid())
    else false end;
$$;
revoke all on function private.may_delete(text, uuid) from public, anon, authenticated;

-- What a deletion takes, as numbers only. "people" counts the distinct
-- people other than the cohort's leaders who wrote something in it.
create function private.deletion_counts(kind text, thing uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  n jsonb;
begin
  if kind = 'cohort' then
    select jsonb_build_object(
      'kind', 'cohort',
      'sessions', (select count(*) from public.sessions where cohort_id = thing),
      'members', (select count(*) from public.enrollments e where e.cohort_id = thing
                    and not exists (select 1 from public.cohort_teachers t where t.cohort_id = thing and t.user_id = e.user_id)),
      'guests', (select count(*) from public.call_guests where cohort_id = thing),
      'answers', (select count(*) from public.live_answers where cohort_id = thing)
                 + (select count(*) from public.prep_answers where cohort_id = thing)
                 + (select count(*) from public.workbook_answers where cohort_id = thing),
      'shares', (select count(*) from public.shares where cohort_id = thing),
      'surveys', (select count(*) from public.surveys where cohort_id = thing),
      'survey_answers', (select count(*) from public.survey_answers a join public.surveys v on v.id = a.survey_id where v.cohort_id = thing),
      'exchanges', (select count(*) from public.exchanges where cohort_id = thing),
      'videos', (select count(*) from public.exchange_posts p join public.exchanges x on x.id = p.exchange_id where x.cohort_id = thing),
      'boards', (select count(*) from public.boards where cohort_id = thing),
      'polls_kept', (select count(*) from public.time_polls where cohort_id = thing),
      'people', (select count(distinct u) from (
          select user_id u from public.live_answers where cohort_id = thing
          union select user_id from public.prep_answers where cohort_id = thing
          union select user_id from public.workbook_answers where cohort_id = thing
          union select user_id from public.shares where cohort_id = thing
          union select user_id from public.session_talk where cohort_id = thing
          union select a.user_id from public.survey_answers a join public.surveys v on v.id = a.survey_id where v.cohort_id = thing
          union select p.author_id from public.exchange_posts p join public.exchanges x on x.id = p.exchange_id where x.cohort_id = thing
        ) w where u is not null
          and not exists (select 1 from public.cohort_teachers t where t.cohort_id = thing and t.user_id = w.u))
    ) into n;
  elsif kind = 'session' then
    select jsonb_build_object(
      'kind', 'session',
      'parts', (select count(*) from public.scenes where session_id = thing),
      'answers', (select count(*) from public.live_answers a join public.live_checks k on k.id = a.check_id where k.session_id = thing)
                 + (select count(*) from public.prep_answers where session_id = thing)
                 + (select count(*) from public.workbook_answers a join public.workbooks w on w.id = a.workbook_id where w.session_id = thing),
      'talk', (select count(*) from public.session_talk where session_id = thing)
              + (select count(*) from public.session_words where session_id = thing),
      'boards', (select count(*) from public.boards where session_id = thing),
      'shares_kept', (select count(*) from public.shares where session_id = thing),
      'people', (select count(distinct u) from (
          select a.user_id u from public.live_answers a join public.live_checks k on k.id = a.check_id where k.session_id = thing
          union select user_id from public.prep_answers where session_id = thing
          union select a.user_id from public.workbook_answers a join public.workbooks w on w.id = a.workbook_id where w.session_id = thing
          union select user_id from public.session_talk where session_id = thing
        ) w where u is not null
          and not exists (select 1 from public.sessions s join public.cohort_teachers t on t.cohort_id = s.cohort_id
                           where s.id = thing and t.user_id = w.u))
    ) into n;
  elsif kind = 'survey' then
    select jsonb_build_object(
      'kind', 'survey',
      'sent', (select sent_at is not null from public.surveys where id = thing),
      'answers', (select count(*) from public.survey_answers where survey_id = thing),
      'people', (select count(*) from public.survey_answers where survey_id = thing)
    ) into n;
  elsif kind = 'poll' then
    select jsonb_build_object(
      'kind', 'poll',
      'answers', (select count(*) from public.time_poll_answers where poll_id = thing)
    ) into n;
  elsif kind = 'exchange' then
    select jsonb_build_object(
      'kind', 'exchange',
      'videos', (select count(*) from public.exchange_posts where exchange_id = thing),
      'people', (select count(distinct author_id) from public.exchange_posts where exchange_id = thing)
    ) into n;
  end if;
  return n;
end;
$$;
revoke all on function private.deletion_counts(text, uuid) from public, anon, authenticated;

-- The counts a confirm is built from. Refused for anyone who could not
-- delete the thing, so it never shows a stranger how much a cohort holds.
create function public.deletion_preview(kind text, thing uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.may_delete(kind, thing) then
    raise exception 'You cannot delete that.' using errcode = '42501';
  end if;
  return private.deletion_counts(kind, thing);
end;
$$;

create function public.delete_cohort(c uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  n jsonb;
begin
  if not private.may_delete('cohort', c) then
    raise exception 'Only the person who made a cohort can delete it.' using errcode = '42501';
  end if;
  n := private.deletion_counts('cohort', c);
  perform set_config('hs.deleting', c::text, true);
  delete from public.cohorts where id = c;
  perform set_config('hs.deleting', '', true);
  return n;
end;
$$;

create function public.delete_session(s uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  n jsonb;
begin
  if not private.may_delete('session', s) then
    raise exception 'Only a leader of this cohort can delete its session.' using errcode = '42501';
  end if;
  n := private.deletion_counts('session', s);
  perform set_config('hs.deleting', s::text, true);
  delete from public.sessions where id = s;
  perform set_config('hs.deleting', '', true);
  return n;
end;
$$;

create function public.delete_survey(s uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  n jsonb;
begin
  if not private.may_delete('survey', s) then
    raise exception 'Only a leader of this cohort can delete its survey.' using errcode = '42501';
  end if;
  n := private.deletion_counts('survey', s);
  delete from public.surveys where id = s;
  return n;
end;
$$;

create function public.delete_time_poll(p uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  n jsonb;
begin
  if not private.may_delete('poll', p) then
    raise exception 'Only a poll''s maker or its cohort''s leaders can delete it.' using errcode = '42501';
  end if;
  n := private.deletion_counts('poll', p);
  delete from public.time_polls where id = p;
  return n;
end;
$$;

create function public.delete_exchange(e uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  n jsonb;
begin
  if not private.may_delete('exchange', e) then
    raise exception 'Only an exchange''s maker can delete it.' using errcode = '42501';
  end if;
  n := private.deletion_counts('exchange', e);
  delete from public.exchanges where id = e;
  return n;
end;
$$;

-- Everything the caller may delete, for /teach/clean-up/. Sessions are
-- listed for a custom cohort or when marked "(delete me)": a weekly
-- cohort's own sessions are its curriculum. slug, number, and token are
-- what each row's own page needs to open.
create function public.things_i_can_delete()
returns table (kind text, id uuid, title text, cohort_id uuid, cohort_title text, slug text, number int, token text, status text, at timestamptz, facts jsonb)
language sql stable security definer set search_path = '' as $$
  select 'cohort'::text, c.id, c.title, c.id, c.title, c.slug, null::int, null::text, c.status::text, c.created_at, private.deletion_counts('cohort', c.id)
    from public.cohorts c where private.may_delete('cohort', c.id)
  union all
  select 'session', s.id, coalesce(nullif(btrim(s.title), ''), 'Session ' || s.number), c.id, c.title, c.slug, s.number::int, null, null, s.starts_at, private.deletion_counts('session', s.id)
    from public.sessions s join public.cohorts c on c.id = s.cohort_id
    where private.may_delete('session', s.id)
      and (c.schedule = 'custom' or s.title ilike '%(delete me)%')
  union all
  select 'survey', v.id, v.title, c.id, c.title, c.slug, null, null, case when v.sent_at is null then 'draft' when v.closes_at > now() then 'open' else 'closed' end, v.created_at, private.deletion_counts('survey', v.id)
    from public.surveys v join public.cohorts c on c.id = v.cohort_id
    where private.may_delete('survey', v.id)
  union all
  select 'poll', p.id, p.title, c.id, c.title, c.slug, null, null, case when p.open then 'open' else 'closed' end, p.created_at, private.deletion_counts('poll', p.id)
    from public.time_polls p left join public.cohorts c on c.id = p.cohort_id
    where private.may_delete('poll', p.id)
  union all
  select 'exchange', x.id, x.title, c.id, c.title, c.slug, null, x.token, null, x.created_at, private.deletion_counts('exchange', x.id)
    from public.exchanges x left join public.cohorts c on c.id = x.cohort_id
    where private.may_delete('exchange', x.id)
$$;

revoke all on function public.deletion_preview(text, uuid), public.delete_cohort(uuid), public.delete_session(uuid),
  public.delete_survey(uuid), public.delete_time_poll(uuid), public.delete_exchange(uuid), public.things_i_can_delete()
  from public, anon;
grant execute on function public.deletion_preview(text, uuid), public.delete_cohort(uuid), public.delete_session(uuid),
  public.delete_survey(uuid), public.delete_time_poll(uuid), public.delete_exchange(uuid), public.things_i_can_delete()
  to authenticated;
