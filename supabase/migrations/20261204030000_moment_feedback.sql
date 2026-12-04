-- Feedback on a learner's moment, not only on a second of the recording
-- (research/sessions-loop/R1-forum-parity.md, B4; SESSION-DESIGN.md,
-- "Feedback on a moment").
--
-- moment_feedback.moment       what the note is on: one of the learner's own
--                              answers ('answer:<live_checks.id>'), a build
--                              they showed ('shown:<live_queue.id>'), or a
--                              model they saved ('model:<slug>'); null for a
--                              second of the recording alone (at_s)
-- moment_feedback_replies      the learner's one reply to a shared note, in
--                              their own words; read by them and the
--                              cohort's leaders, never changed
--
-- A moment is checked once, when the note is written: live answers and the
-- queue are emptied when a cohort finishes, and a note keeps its words.

alter table public.moment_feedback add column moment text
  check (moment is null or moment ~ '^(answer|shown|model):[A-Za-z0-9-]{1,140}$');
-- A note is on something. Older rows all carry a second, so only new rows are held to it.
alter table public.moment_feedback add constraint moment_feedback_on_something
  check (at_s is not null or moment is not null) not valid;
create index moment_feedback_moment on public.moment_feedback (session_id, learner_id, moment) where moment is not null;

-- Whether a moment is this learner's, in this session. Definer, so a
-- leader's check does not hang on which rows of the learner's they may read.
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
  end if;
  return false;
end;
$$;
revoke all on function private.learners_moment(uuid, uuid, text) from public, anon;
grant execute on function private.learners_moment(uuid, uuid, text) to authenticated;

create or replace function private.moment_feedback_moment() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'UPDATE' then
    if new.moment is distinct from old.moment then raise exception 'Feedback stays with its moment.'; end if;
    return new;
  end if;
  if new.moment is not null and not private.learners_moment(new.session_id, new.learner_id, new.moment) then
    raise exception 'That moment is not theirs in this session.';
  end if;
  return new;
end;
$$;
create trigger moment_feedback_moment before insert or update on public.moment_feedback
  for each row execute function private.moment_feedback_moment();

create table public.moment_feedback_replies (
  feedback_id uuid primary key references public.moment_feedback (id) on delete cascade,
  body        text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at  timestamptz not null default now()
);
alter table public.moment_feedback_replies enable row level security;
grant select, insert on public.moment_feedback_replies to authenticated;
-- moment_feedback's own rules decide which notes the reader sees.
create policy moment_feedback_replies_read on public.moment_feedback_replies for select to authenticated
  using (exists (select 1 from public.moment_feedback f where f.id = feedback_id
                 and (f.learner_id = auth.uid() or private.teaches(f.cohort_id))));
create policy moment_feedback_replies_add on public.moment_feedback_replies for insert to authenticated
  with check (private.not_an_agent()
              and exists (select 1 from public.moment_feedback f where f.id = feedback_id
                          and f.learner_id = auth.uid() and f.shared_at is not null));

-- A reply's time is the database's.
create or replace function private.moment_feedback_reply_time() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.created_at := now();
  return new;
end;
$$;
create trigger moment_feedback_reply_time before insert on public.moment_feedback_replies
  for each row execute function private.moment_feedback_reply_time();
