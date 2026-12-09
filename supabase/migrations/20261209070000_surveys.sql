-- The end-of-cohort survey (DECISIONS.md, "The end-of-cohort survey (G2,
-- December 9, 2026)"). Ben, December 9, 2026: "we need to build a survey
-- tool within Human Shaped for the end of the cohort like we built a
-- scheduling tool for the beginning of the cohort." He chose
-- "Confidential" and "Cohort notice + 2 reminders".
--
-- 1. surveys: a cohort's leaders make one, change its questions until it
--    is sent, and send it with send_survey(), which opens it for a number
--    of days. Its members read it once it is sent. After it closes, a
--    leader writes what will change with set_survey_change_note(), and
--    members read that on the survey.
-- 2. survey_answers: each member's own answers, one row each, which they
--    alone read and change until the survey closes. Leaders read them only
--    through survey_results(): without names, only once three or more have
--    answered, and with a name only where its member chose a follow-up.
-- 3. survey_notices: the last notice each member was sent (0 at sending,
--    1 on day 2, 2 on day 5), written only by the reminders function, which
--    sends only to members who have not answered.
-- 4. my_open_items(): an open survey a member has not answered, so it is
--    in their Waiting for you. The body is 20261104020000's with one more
--    branch (diffed against the live prosrc on December 9, 2026: the same).

-- A question is { id, kind, prompt, choices?, more? }: named choices (one
-- pick, with an optional "say more" box named by `more`), open, or a
-- before-and-now pair (the same choices, answered twice). The same rules
-- are in assets/survey-lib.js.
create function private.survey_questions_ok(q jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  x jsonb;
  c jsonb;
  ids text[] := '{}';
begin
  if q is null or jsonb_typeof(q) <> 'array' then return false; end if;
  if jsonb_array_length(q) < 1 or jsonb_array_length(q) > 20 then return false; end if;
  for x in select * from jsonb_array_elements(q) loop
    if jsonb_typeof(x) <> 'object' then return false; end if;
    if exists (select 1 from jsonb_object_keys(x) k where k not in ('id', 'kind', 'prompt', 'choices', 'more')) then return false; end if;
    if jsonb_typeof(x->'id') is distinct from 'string' or (x->>'id') !~ '^[a-z0-9-]{1,40}$' then return false; end if;
    if (x->>'id') = any (ids) then return false; end if;
    ids := ids || (x->>'id');
    if jsonb_typeof(x->'prompt') is distinct from 'string' or char_length(btrim(x->>'prompt')) not between 1 and 300 then return false; end if;
    if (x->>'kind') is null or (x->>'kind') not in ('choice', 'open', 'pair') then return false; end if;
    if x->>'kind' = 'open' then
      if x ? 'choices' or x ? 'more' then return false; end if;
      continue;
    end if;
    if x->>'kind' = 'pair' and x ? 'more' then return false; end if;
    if x ? 'more' and (jsonb_typeof(x->'more') <> 'string' or char_length(btrim(x->>'more')) not between 1 and 120) then return false; end if;
    if jsonb_typeof(x->'choices') is distinct from 'array' then return false; end if;
    if jsonb_array_length(x->'choices') < 2 or jsonb_array_length(x->'choices') > 8 then return false; end if;
    for c in select * from jsonb_array_elements(x->'choices') loop
      if jsonb_typeof(c) <> 'string' or char_length(btrim(c #>> '{}')) not between 1 and 120 then return false; end if;
    end loop;
    if (select count(distinct v) from jsonb_array_elements_text(x->'choices') v) <> jsonb_array_length(x->'choices') then return false; end if;
  end loop;
  return true;
end;
$$;

-- Answers are { <question id>: { pick, more } | { text } | { before, now } },
-- each question at most once, at least one answered.
create function private.survey_answers_ok(q jsonb, a jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  k text;
  v jsonb;
  x jsonb;
begin
  if a is null or jsonb_typeof(a) <> 'object' then return false; end if;
  if not exists (select 1 from jsonb_object_keys(a)) then return false; end if;
  for k, v in select * from jsonb_each(a) loop
    select e into x from jsonb_array_elements(q) e where e->>'id' = k;
    if x is null or jsonb_typeof(v) <> 'object' then return false; end if;
    if x->>'kind' = 'open' then
      if exists (select 1 from jsonb_object_keys(v) j where j <> 'text') then return false; end if;
      if jsonb_typeof(v->'text') is distinct from 'string' or char_length(btrim(v->>'text')) not between 1 and 4000 then return false; end if;
    elsif x->>'kind' = 'choice' then
      if exists (select 1 from jsonb_object_keys(v) j where j not in ('pick', 'more')) then return false; end if;
      if jsonb_typeof(v->'pick') is distinct from 'string' or not (x->'choices' ? (v->>'pick')) then return false; end if;
      if v ? 'more' and (not x ? 'more' or jsonb_typeof(v->'more') <> 'string' or char_length(btrim(v->>'more')) not between 1 and 2000) then return false; end if;
    elsif x->>'kind' = 'pair' then
      if exists (select 1 from jsonb_object_keys(v) j where j not in ('before', 'now')) then return false; end if;
      if not (v ? 'before' or v ? 'now') then return false; end if;
      if v ? 'before' and (jsonb_typeof(v->'before') <> 'string' or not (x->'choices' ? (v->>'before'))) then return false; end if;
      if v ? 'now' and (jsonb_typeof(v->'now') <> 'string' or not (x->'choices' ? (v->>'now'))) then return false; end if;
    else
      return false;
    end if;
  end loop;
  return true;
end;
$$;

create table public.surveys (
  id          uuid primary key default gen_random_uuid(),
  cohort_id   uuid not null references public.cohorts (id) on delete cascade,
  title       text not null check (char_length(btrim(title)) between 1 and 120),
  questions   jsonb not null check (private.survey_questions_ok(questions)),
  created_by  uuid default auth.uid() references public.profiles (id) on delete set null,
  sent_at     timestamptz,
  closes_at   timestamptz,
  change_note text check (change_note is null or char_length(change_note) between 1 and 4000),
  created_at  timestamptz not null default now(),
  check ((sent_at is null) = (closes_at is null))
);
create index surveys_cohort on public.surveys (cohort_id);
create index surveys_open on public.surveys (closes_at) where sent_at is not null;
alter table public.surveys enable row level security;

create table public.survey_answers (
  survey_id  uuid not null references public.surveys (id) on delete cascade,
  user_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  answers    jsonb not null,
  follow_up  boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (survey_id, user_id)
);
alter table public.survey_answers enable row level security;

create table public.survey_notices (
  survey_id uuid not null references public.surveys (id) on delete cascade,
  user_id   uuid not null references public.profiles (id) on delete cascade,
  stage     int not null check (stage between 0 and 2),
  sent_at   timestamptz not null default now(),
  primary key (survey_id, user_id)
);
alter table public.survey_notices enable row level security;

revoke all on public.surveys, public.survey_answers, public.survey_notices from anon;
revoke all on public.survey_notices from authenticated;
grant select, insert, update, delete on public.surveys to authenticated;
grant select, insert, update on public.survey_answers to authenticated;

-- A member is enrolled as a learner, not a leader of the cohort.
create function private.survey_member(c uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.enrollments e
     where e.cohort_id = c and e.user_id = auth.uid() and e.status::text <> 'left' and e.role::text <> 'teacher'
  ) and not private.teaches(c);
$$;
revoke all on function private.survey_member(uuid) from public, anon;
grant execute on function private.survey_member(uuid) to authenticated;

create function private.survey_open_to_me(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.surveys v
     where v.id = s and v.sent_at is not null and v.closes_at > now() and private.survey_member(v.cohort_id)
  );
$$;
revoke all on function private.survey_open_to_me(uuid) from public, anon;
grant execute on function private.survey_open_to_me(uuid) to authenticated;

create policy surveys_read on public.surveys for select to authenticated
  using (private.teaches(cohort_id) or (sent_at is not null and private.survey_member(cohort_id)));
create policy surveys_add on public.surveys for insert to authenticated
  with check (created_by = auth.uid() and private.teaches(cohort_id) and private.not_an_agent());
create policy surveys_edit on public.surveys for update to authenticated
  using (private.teaches(cohort_id)) with check (private.teaches(cohort_id) and private.not_an_agent());
create policy surveys_drop on public.surveys for delete to authenticated
  using (private.teaches(cohort_id) and sent_at is null and private.not_an_agent());

create policy survey_answers_read on public.survey_answers for select to authenticated
  using (user_id = auth.uid());
create policy survey_answers_add on public.survey_answers for insert to authenticated
  with check (user_id = auth.uid() and private.not_an_agent() and private.survey_open_to_me(survey_id));
create policy survey_answers_edit on public.survey_answers for update to authenticated
  using (user_id = auth.uid() and private.survey_open_to_me(survey_id))
  with check (user_id = auth.uid() and private.not_an_agent() and private.survey_open_to_me(survey_id));

-- A person writing directly (the authenticated role) makes a draft and
-- changes its title and questions until it is sent. Sending and what will
-- change go through their own functions, which run as the owner. Deleting
-- an account only forgets who made it (private.only_forgets).
create function private.survey_rules() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if private.only_forgets(to_jsonb(old), to_jsonb(new)) then return new; end if;
  end if;
  if current_user <> 'authenticated' then return new; end if;
  if tg_op = 'INSERT' then
    if new.sent_at is not null or new.closes_at is not null or new.change_note is not null then
      raise exception 'A survey starts as a draft.';
    end if;
    new.created_at := now();
    return new;
  end if;
  if new.cohort_id <> old.cohort_id or new.created_by is distinct from old.created_by or new.created_at <> old.created_at then
    raise exception 'A survey stays with its cohort.';
  end if;
  if new.sent_at is distinct from old.sent_at or new.closes_at is distinct from old.closes_at or new.change_note is distinct from old.change_note then
    raise exception 'A survey is sent with Send, and what will change is saved on its own.';
  end if;
  if old.sent_at is not null and (new.questions <> old.questions or new.title <> old.title) then
    raise exception 'A sent survey keeps its questions.';
  end if;
  return new;
end;
$$;
create trigger survey_rules before insert or update on public.surveys
  for each row execute function private.survey_rules();

create function private.survey_answer_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  q jsonb;
begin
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
revoke all on function private.survey_answer_rules() from public, anon, authenticated;
create trigger survey_answer_rules before insert or update on public.survey_answers
  for each row execute function private.survey_answer_rules();

-- Send: open it now for `days` days (seven unless the leader says).
create function public.send_survey(s uuid, days int default 7) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v public.surveys;
  closes timestamptz;
begin
  select * into v from public.surveys where id = s for update;
  if v.id is null or not private.teaches(v.cohort_id) or not private.not_an_agent() then
    raise exception 'Only a leader of this cohort can send this survey.';
  end if;
  if v.sent_at is not null then raise exception 'This survey was sent already.'; end if;
  if days is null or days < 1 or days > 30 then raise exception 'A survey stays open for 1 to 30 days.'; end if;
  update public.surveys set sent_at = now(), closes_at = now() + make_interval(days => days)
   where id = s returning closes_at into closes;
  return closes;
end;
$$;
revoke all on function public.send_survey(uuid, int) from public, anon;
grant execute on function public.send_survey(uuid, int) to authenticated;

-- What will change, written once the survey has closed.
create function public.set_survey_change_note(s uuid, note text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.surveys;
begin
  select * into v from public.surveys where id = s;
  if v.id is null or not private.teaches(v.cohort_id) or not private.not_an_agent() then
    raise exception 'Only a leader of this cohort can write what will change.';
  end if;
  if v.sent_at is null or v.closes_at > now() then
    raise exception 'What will change is written once the survey has closed.';
  end if;
  if char_length(coalesce(note, '')) > 4000 then raise exception 'What will change must be 4000 characters or fewer.'; end if;
  update public.surveys set change_note = nullif(btrim(coalesce(note, '')), '') where id = s;
end;
$$;
revoke all on function public.set_survey_change_note(uuid, text) from public, anon;
grant execute on function public.set_survey_change_note(uuid, text) to authenticated;

-- The answers, for the cohort's leaders: how many answered of how many
-- members, and, once three or more have, every answer without a name, in
-- an order that says nothing about who answered when. A name comes only
-- with the answers of someone who chose a follow-up.
create function public.survey_results(s uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v public.surveys;
  n int;
  m int;
begin
  select * into v from public.surveys where id = s;
  if v.id is null or not private.teaches(v.cohort_id) or not private.not_an_agent() then return null; end if;
  select count(*) into n from public.survey_answers a where a.survey_id = s;
  select count(*) into m from public.enrollments e
   where e.cohort_id = v.cohort_id and e.status::text <> 'left' and e.role::text <> 'teacher'
     and not exists (select 1 from public.cohort_teachers t where t.cohort_id = e.cohort_id and t.user_id = e.user_id);
  return jsonb_build_object(
    'answered', n,
    'members', m,
    'shown', n >= 3,
    'answers', case when n < 3 then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object(
               'answers', a.answers,
               'follow_up', a.follow_up,
               'name', case when a.follow_up then private.person_name(p) end)
             order by md5(a.user_id::text || s::text))
        from public.survey_answers a
        left join public.profiles p on p.id = a.user_id
       where a.survey_id = s), '[]'::jsonb) end);
end;
$$;
revoke all on function public.survey_results(uuid) from public, anon;
grant execute on function public.survey_results(uuid) to authenticated;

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
     and not exists (select 1 from public.survey_answers a where a.survey_id = v.id and a.user_id = auth.uid());
$$;
