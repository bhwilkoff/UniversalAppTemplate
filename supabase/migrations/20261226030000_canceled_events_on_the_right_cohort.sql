-- A deleted cohort's calendar events are listed with the cohorts whose
-- calendar their leader keeps. They were also counted as calendar work on
-- cohorts whose calendar meet@ keeps, where the page has no button that
-- would clear them.
create or replace function private.leader_calendar_rows(c uuid)
returns table (session_id uuid, slug text, cohort_title text, number int, title text, starts_at timestamptz,
               minutes int, time_zone text, event_id text, guests text[], want text, meet_url text)
language sql stable security definer set search_path = '' as $$
  select * from private.leader_calendar_live(c)
  union all
  select k.session_id, k.slug, k.cohort_title, k.number, k.title, k.starts_at, k.minutes, k.time_zone,
         k.event_id, '{}'::text[], 'cancel', null::text
    from public.calendar_cancellations k
   where k.calendar_by = 'leader' and k.starts_at > now()
     and exists (select 1 from public.cohorts h where h.id = c and h.calendar_by = 'leader')
     and (k.cohort_id = c or (k.owner = auth.uid() and not exists (select 1 from public.cohorts x where x.id = k.cohort_id)));
$$;
