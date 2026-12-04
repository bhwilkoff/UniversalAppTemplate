-- Feedback on a moment, the rest of Ben's December 4, 2026 choices
-- (research/sessions-loop/README.md, "Decided by Ben"; SESSION-DESIGN.md,
-- "Feedback on a moment"):
--
--   "A learner's reply reaches the leader beside the note, on What waits
--    for you, and through GitHub."
--   "Each workbook answer is a moment."
--
-- moment_feedback.moment          gains 'workbook:<workbook_answers.id>', one
--                                 learner's own answer in one of the session's
--                                 individual workbooks; a room's answer is no
--                                 one learner's, so it is not a moment
-- moment_feedback_replies.read_at when the note's author opened the reply on
--                                 the session page; null while it waits for
--                                 them on their home and their GitHub notice
-- my_unread_replies()             the replies waiting for the leader who wrote
--                                 the note, for their home
-- read_moment_reply(f)            the author marks a reply read
-- reminder_events                 gains 'moment_reply' and the session's number,
--                                 so the leader's own reminders thread links to
--                                 the note; the reply's words are never sent

-- The moment check, with workbook added.
alter table public.moment_feedback drop constraint moment_feedback_moment_check;
alter table public.moment_feedback add constraint moment_feedback_moment_check
  check (moment is null or moment ~ '^(answer|shown|model|workbook):[A-Za-z0-9-]{1,140}$');

-- As in 20261204030000, with the workbook kind added.
create or replace function private.learners_moment(s uuid, learner uuid, m text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  kind text := split_part(m, ':', 1);
  ref  text := substr(m, length(split_part(m, ':', 1)) + 2);
begin
  if kind = 'answer' then
    return exists (select 1 from public.live_answers a join public.live_checks k on k.id = a.check_id
                   where k.id::text = ref and k.session_id = s and a.user_id = learner);
  elsif kind = 'shown' then
    return exists (select 1 from public.live_queue q where q.id::text = ref and q.session_id = s and q.user_id = learner);
  elsif kind = 'model' then
    return exists (select 1 from public.model_copies c join public.sessions x on x.id = s
                   where c.cohort_id = x.cohort_id and c.user_id = learner and c.slug = ref and c.session_id = s);
  elsif kind = 'workbook' then
    return exists (select 1 from public.workbook_answers a join public.workbooks w on w.id = a.workbook_id
                   where a.id::text = ref and w.session_id = s and w.kind = 'individual' and a.user_id = learner);
  end if;
  return false;
end;
$$;
revoke all on function private.learners_moment(uuid, uuid, text) from public, anon;
grant execute on function private.learners_moment(uuid, uuid, text) to authenticated;

alter table public.moment_feedback_replies add column read_at timestamptz;

-- A reply's time is the database's, and it arrives unread.
create or replace function private.moment_feedback_reply_time() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.created_at := now();
  new.read_at := null;
  return new;
end;
$$;

-- Only the note's author, while they lead the cohort, marks its reply read.
create function public.read_moment_reply(f uuid) returns boolean
language sql volatile security definer set search_path = '' as $$
  with done as (
    update public.moment_feedback_replies r set read_at = now()
      from public.moment_feedback m
     where r.feedback_id = f and m.id = f and r.read_at is null
       and m.author_id = auth.uid() and private.teaches(m.cohort_id) and private.not_an_agent()
    returning 1)
  select exists (select 1 from done);
$$;
revoke all on function public.read_moment_reply(uuid) from public, anon;
grant execute on function public.read_moment_reply(uuid) to authenticated;

-- The replies waiting for this leader, one row each: who, on what, where.
-- Invoker, so the tables' own rules decide what it reads.
create function public.my_unread_replies()
returns table (feedback_id uuid, slug text, schedule text, session_number int, learner_name text, moment text, question text, at timestamptz)
language sql stable security invoker set search_path = '' as $$
  select f.id, c.slug, c.schedule, x.number,
         coalesce(nullif(btrim(p.display_name), ''), p.github_login),
         f.moment,
         case split_part(f.moment, ':', 1)
           when 'answer' then (select k.prompt from public.live_checks k where k.id::text = substr(f.moment, 8))
           when 'workbook' then (select b ->> 'text' from public.workbook_answers a
                                   join public.workbooks w on w.id = a.workbook_id
                                   cross join lateral jsonb_array_elements(w.blocks) b
                                  where a.id::text = substr(f.moment, 10) and b ->> 'key' = a.block limit 1)
         end,
         r.created_at
    from public.moment_feedback_replies r
    join public.moment_feedback f on f.id = r.feedback_id
    join public.sessions x on x.id = f.session_id
    join public.cohorts c on c.id = f.cohort_id
    left join public.profiles p on p.id = f.learner_id
   where r.read_at is null and f.author_id = auth.uid() and private.teaches(f.cohort_id)
   order by r.created_at;
$$;
revoke all on function public.my_unread_replies() from public, anon;
grant execute on function public.my_unread_replies() to authenticated;

-- As live (20261104010000 with 20261124030000's two changes), with a
-- session_number column and the reply to a leader's note, while unread.
drop function public.reminder_events(timestamptz);
create function public.reminder_events(since timestamptz)
returns table (user_id uuid, cohort_id uuid, kind text, at timestamptz, token text, session_number int)
language sql stable security definer set search_path = '' as $$
  select n.student_id, n.cohort_id, 'note', n.created_at, null, null::int from public.teacher_notes n
   where n.created_at > since and n.author_id is distinct from n.student_id
  union all
  select s.user_id, s.cohort_id, 'feedback', f.created_at, null, null::int
    from public.feedback f join public.shares s on s.id = f.share_id
   where f.created_at > since and f.author_id <> s.user_id
  union all
  select x.created_by, x.cohort_id, 'video', p.created_at, x.token, null::int
    from public.exchange_posts p join public.exchanges x on x.id = p.exchange_id
   where p.created_at > since and p.author_id <> x.created_by and x.cohort_id is not null
  union all
  select mine.author_id, x.cohort_id, 'reply', p.created_at, x.token, null::int
    from public.exchange_posts p
    join public.exchange_posts mine on mine.id = p.reply_to
    join public.exchanges x on x.id = p.exchange_id
   where p.created_at > since and p.author_id <> mine.author_id
     and mine.author_id is distinct from x.created_by and x.cohort_id is not null
  union all
  select f.author_id, f.cohort_id, 'moment_reply', r.created_at, f.id::text, x.number
    from public.moment_feedback_replies r
    join public.moment_feedback f on f.id = r.feedback_id
    join public.sessions x on x.id = f.session_id
   where r.created_at > since and r.read_at is null and f.author_id is distinct from f.learner_id;
$$;
revoke all on function public.reminder_events(timestamptz) from public, anon, authenticated;
grant execute on function public.reminder_events(timestamptz) to service_role;
