-- A cohort's confirm said "1 poll made for it stays" for a session's date
-- poll, which is deleted with its session (found deleting a test cohort on
-- December 14, 2026). Only a weekly poll made for a cohort is kept (detached).
do $do$
declare d text; was text;
begin
  d := pg_get_functiondef('private.deletion_counts(text, uuid)'::regprocedure); was := d;
  d := replace(d, '''polls_kept'', (select count(*) from public.time_polls where cohort_id = thing)',
                  '''polls_kept'', (select count(*) from public.time_polls where cohort_id = thing and kind = ''weekly'')');
  if d = was then raise exception 'deletion_counts did not change'; end if;
  execute d;
end $do$;
