-- A session chosen to run in a call starts at its beginning. Ben, November
-- 30, 2026: "it was at the very end of the session and I had to press back
-- about 100 times." A session's place (show_state) is kept so a panel that
-- opens again mid-run finds it; choosing the session to run is the one moment
-- that place is cleared, here on the server, whatever page asked.
create or replace function public.run_in_call(code text, session uuid)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  k text := lower(trim(code));
  c uuid;
  other uuid;
begin
  if auth.uid() is null or k !~ '^[a-z]{3}-[a-z]{4}-[a-z]{3}$' then raise exception 'That is not a Meet call.'; end if;
  select s.cohort_id into c from public.sessions s where s.id = session;
  if c is null then raise exception 'That session does not exist.'; end if;
  if not private.teaches(c) then raise exception 'Only a leader of this cohort can do this.'; end if;
  -- A run this leader set earlier in the call can be replaced by any cohort they lead.
  delete from public.call_runs r where r.code = k and r.set_by = auth.uid() and r.cohort_id <> c;
  select r.cohort_id into other from public.call_runs r where r.code = k and r.ends_at > now();
  if other is null then other := private.call_cohort(k); end if;
  if other is not null and other <> c then raise exception 'This call belongs to another cohort.'; end if;
  insert into public.call_runs (code, cohort_id, session_id, set_by)
  values (k, c, session, auth.uid())
  on conflict on constraint call_runs_pkey do update
    set cohort_id = excluded.cohort_id, session_id = excluded.session_id, set_by = excluded.set_by,
        set_at = now(), ends_at = now() + interval '3 hours';
  -- From its beginning: the place the last run left is cleared.
  delete from public.show_state st where st.session_id = session;
  return c;
end;
$function$;
