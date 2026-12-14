-- A survey for one session, only when a leader adds it (research/cohorts/
-- GOOGLE-COHORT-DESIGN.md, B1 and build step 8). Ben, December 14, 2026:
-- "We would do a survey at the end of each cohort. We could have surveys that
-- are tied to individual sessions, but if we are doing a cohort, we should not
-- do a survey at the end of each session. That would be a huge burden on our
-- participants."
--
-- surveys.session_id is null for the cohort's own survey, the end-of-cohort
-- one, which stays the default. A session's survey is made from that session's
-- own page, in its own cohort, and nothing adds one automatically: no trigger
-- or function here makes a survey. Its answers, confidentiality, and
-- three-answer threshold are the same as any survey's (20261209070000).

alter table public.surveys add column session_id uuid references public.sessions (id) on delete cascade;
create index surveys_session on public.surveys (session_id) where session_id is not null;

-- A session's survey names a session of its own cohort, and never changes it.
create function private.survey_session_rules() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if private.only_forgets(to_jsonb(old), to_jsonb(new)) then return new; end if;
    if new.session_id is distinct from old.session_id then
      raise exception 'A survey stays with its session.';
    end if;
    return new;
  end if;
  if new.session_id is not null and not exists (
       select 1 from public.sessions s where s.id = new.session_id and s.cohort_id = new.cohort_id) then
    raise exception 'A session''s survey is made from that session''s own cohort.';
  end if;
  return new;
end;
$$;
revoke all on function private.survey_session_rules() from public, anon, authenticated;
create trigger survey_session_rules before insert or update on public.surveys
  for each row execute function private.survey_session_rules();
