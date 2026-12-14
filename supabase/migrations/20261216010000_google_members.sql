-- A Google account is enough to be in a cohort (research/cohorts/
-- GOOGLE-COHORT-DESIGN.md, Part A and build step 3). Ben, December 14,
-- 2026: "This cohort should login to their Minerva Google accounts and that
-- should serve as their entry point and identity for the cohort. However, I
-- don't want to make that exclusive if someone wanted to use a personal
-- google account or is signed into multiple google accounts at once. I don't
-- want to create any barriers for them joining a meeting or the cohort in
-- general."
--
-- 1. Joining no longer needs GitHub: the trigger of migration
--    20261004060000 goes, and nothing replaces it. What lives on GitHub
--    (the cohort's conversation and team) checks for itself: cohort-access
--    skips a member with no GitHub and records 'no_github'.
-- 2. The calendar address is the Google address the person joined with,
--    written when the enrollment is made, so no address is ever typed. A
--    person who already chose one keeps it.

drop trigger enrollments_need_github on public.enrollments;
drop function private.enrollment_needs_github();

alter type public.github_access_state add value if not exists 'no_github';

create function private.enrollment_calendar_address() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  addr text;
begin
  select i.identity_data ->> 'email' into addr
    from auth.identities i
   where i.user_id = new.user_id and i.provider = 'google'
     and i.identity_data ->> 'email' ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
     and char_length(i.identity_data ->> 'email') <= 254
   order by i.last_sign_in_at desc nulls last, i.created_at desc nulls last, i.id
   limit 1;
  if addr is not null then
    insert into public.calendar_contacts (cohort_id, user_id, email)
      values (new.cohort_id, new.user_id, addr)
      on conflict (cohort_id, user_id) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function private.enrollment_calendar_address() from public, anon, authenticated;
create trigger enrollment_calendar_address after insert on public.enrollments
  for each row execute function private.enrollment_calendar_address();
