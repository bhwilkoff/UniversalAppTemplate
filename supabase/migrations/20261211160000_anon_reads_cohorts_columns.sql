-- December 11, 2026 (Z14b, verified): a signed-out visitor needs only the public
-- /cohorts/ listing (12 columns of open cohorts). Everything else reads cohorts
-- and cohort_teachers after sign-in (anonymous guests of the add-on count as
-- authenticated). Leader ids of draft cohorts and github_repo, github_team,
-- calendar_owner were readable by anyone.
revoke all on public.cohort_teachers from anon;
alter policy cohort_teachers_read on public.cohort_teachers to authenticated;
revoke all on public.cohorts from anon;
grant select (slug, title, description, status, starts_on, weeks, schedule, capacity, session_weekday, session_time, session_minutes, time_zone)
  on public.cohorts to anon;
