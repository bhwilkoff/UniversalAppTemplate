-- 20261220010000 wrote `kind = 'weekly'` inside private.deletion_counts, whose
-- own parameter is named kind, so the Clean up list failed with 'column
-- reference "kind" is ambiguous' (Ben, December 14, 2026). Name the column.
do $do$
declare d text; was text;
begin
  d := pg_get_functiondef('private.deletion_counts(text, uuid)'::regprocedure); was := d;
  d := replace(d, 'where cohort_id = thing and kind = ''weekly''', 'where cohort_id = thing and public.time_polls.kind = ''weekly''');
  if d = was then raise exception 'deletion_counts did not change'; end if;
  execute d;
end $do$;
