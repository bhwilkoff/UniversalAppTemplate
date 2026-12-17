-- A leader can reopen a survey that has closed, or give an open one more days
-- (Ben, December 17, 2026: "only one of the participants in the AI research
-- team cohort filled out the survey, but there doesn't seem to be any way to
-- re-open it to allow for more responses"). Until now a sent survey's close
-- date could never change. Its questions still cannot, and what people
-- already answered stays. The confidentiality rule is unchanged: results show
-- only once three have answered.
create function public.reopen_survey(s uuid, days int default 7) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v public.surveys;
  closes timestamptz;
begin
  select * into v from public.surveys where id = s for update;
  if v.id is null or not private.teaches(v.cohort_id) or not private.not_an_agent() then
    raise exception 'Only a leader of this cohort can reopen this survey.';
  end if;
  if v.sent_at is null then raise exception 'This survey has not been sent yet.'; end if;
  if days is null or days < 1 or days > 30 then raise exception 'A survey stays open for 1 to 30 days.'; end if;
  update public.surveys set closes_at = now() + make_interval(days => days)
   where id = s returning closes_at into closes;
  return closes;
end;
$$;
revoke all on function public.reopen_survey(uuid, int) from public, anon;
grant execute on function public.reopen_survey(uuid, int) to authenticated;
