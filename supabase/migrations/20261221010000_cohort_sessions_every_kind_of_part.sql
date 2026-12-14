-- Every kind of part, in a cohort session (Ben, December 14, 2026: "I don't
-- know why we would have different components available for Drive sessions
-- vs. Cohort sessions. They may be saved in different places (Drive vs.
-- GitHub), but there should be no fewer parts that you have access to or a
-- worse experience for building the sessions if you are using the sessions
-- from your cohort or from drive.").
--
-- A Drive session (/plan/) makes eleven kinds of part. A cohort session kept
-- eight, five of them under other names. This adds the six it lacked, each
-- stored in the columns and keys a part already has, so nothing that reads
-- scenes needs a new table:
--
--   vote      Propose and vote. config.prompt.
--   site      Website. config.show { url, name }, the key any part may carry.
--   model     Interactive model. config.show { url, name } and config.use,
--             one of lead, together, own (how the model is used).
--   card      Instructions. scenes.body is the words everyone sees.
--   clock     Timer. scenes.minutes is its length.
--   workbook  Workbook. config.workbooks holds the one individual workbook
--             (public.workbooks) the part names, which copy_scenes already
--             copies with any part that names one.
--
-- A deck may be 42,000 characters, as a Drive part's may (it was 40,000).
--
-- The function below is migration 20261204080000's version, the latest to
-- define it, copied exactly; only the six kinds, `use`, and the one-workbook
-- rule are new. A plain session of the eight old kinds is checked as before.
--
-- Not applied by whoever wrote it: review it, then apply it before the site
-- that adds these parts is live (the table refuses a kind it does not know).

alter table public.scenes drop constraint scenes_kind_check;
alter table public.scenes add constraint scenes_kind_check
  check (kind = any (array['talk', 'presenter', 'question', 'design', 'rooms', 'break', 'reflection', 'video',
                           'vote', 'site', 'model', 'card', 'clock', 'workbook']));

do $$
declare
  c record;
begin
  for c in
    select con.conname from pg_constraint con
     where con.conrelid = 'public.scenes'::regclass and con.contype = 'c'
       and pg_get_constraintdef(con.oid) ~ 'char_length\(slides\)'
  loop
    execute format('alter table public.scenes drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.scenes add constraint scenes_slides_fit check (char_length(slides) <= 42000);

CREATE OR REPLACE FUNCTION private.scene_config_ok(k text, c jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare
  allowed text[];
  key text;
  item jsonb;
  uuid_re constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  sorting boolean := c is not null and jsonb_typeof(c) = 'object' and c->>'kind' = 'sort';
  i int;
begin
  if c is null or jsonb_typeof(c) <> 'object' then return false; end if;
  if pg_column_size(c) > 12000 then return false; end if;
  allowed := case k
    when 'talk' then array[]::text[]
    when 'break' then array[]::text[]
    when 'presenter' then array['prompt']
    when 'question' then array['prompt', 'options', 'kind', 'points', 'question_id', 'show_tally', 'see_after', 'rerun_of']
    when 'design' then array['template', 'board']
    when 'rooms' then array['prompt', 'room_scenes', 'groups', 'group_size', 'sorting', 'group_docs', 'workbooks', 'board']
    when 'reflection' then array['prompt']
    when 'video' then array['video']
    when 'vote' then array['prompt']
    when 'site' then array[]::text[]
    when 'model' then array['use']
    when 'card' then array[]::text[]
    when 'clock' then array[]::text[]
    when 'workbook' then array['workbooks']
    else null end;
  if allowed is null then return false; end if;
  allowed := allowed || array['show', 'results_of', 'feature', 'feature_count'];
  for key in select jsonb_object_keys(c) loop
    if not key = any (allowed) then return false; end if;
  end loop;
  if c ? 'prompt' and (jsonb_typeof(c->'prompt') <> 'string' or char_length(c->>'prompt') > 500) then return false; end if;
  if c ? 'use' and (jsonb_typeof(c->'use') <> 'string' or not (c->>'use') in ('lead', 'together', 'own')) then return false; end if;
  if k = 'workbook' and c ? 'workbooks' and jsonb_array_length(c->'workbooks') > 1 then return false; end if;
  if c ? 'video' and (jsonb_typeof(c->'video') <> 'string' or (c->>'video') !~ '^https://' or char_length(c->>'video') > 2000) then return false; end if;
  if c ? 'template' and (jsonb_typeof(c->'template') <> 'string' or char_length(c->>'template') > 60) then return false; end if;
  if c ? 'kind' and (jsonb_typeof(c->'kind') <> 'string' or not (c->>'kind') in ('choice', 'multi', 'short', 'scale', 'words', 'rank', 'dot', 'mark', 'sort')) then return false; end if;
  if c ? 'points' and (jsonb_typeof(c->'points') <> 'number'
       or (c->>'points') !~ (case when c->>'kind' in ('dot', 'mark') then '^[1-3]$' when sorting then '^[2-4]$' else '^([3-9]|10)$' end)) then return false; end if;
  if c ? 'question_id' and (jsonb_typeof(c->'question_id') <> 'string' or (c->>'question_id') !~ uuid_re) then return false; end if;
  if c ? 'results_of' and (jsonb_typeof(c->'results_of') <> 'string' or (c->>'results_of') !~ uuid_re) then return false; end if;
  if c ? 'rerun_of' and (jsonb_typeof(c->'rerun_of') <> 'string' or (c->>'rerun_of') !~ uuid_re) then return false; end if;
  if c ? 'feature_count' and (jsonb_typeof(c->'feature_count') <> 'number' or (c->>'feature_count') !~ '^[1-8]$') then return false; end if;
  if c ? 'show_tally' and jsonb_typeof(c->'show_tally') <> 'boolean' then return false; end if;
  if c ? 'see_after' and jsonb_typeof(c->'see_after') <> 'boolean' then return false; end if;
  if c ? 'feature' and (jsonb_typeof(c->'feature') <> 'string' or not (c->>'feature') in ('teacher', 'random', 'quiet', 'group')) then return false; end if;
  if c ? 'sorting' and (jsonb_typeof(c->'sorting') <> 'string' or not (c->>'sorting') in ('random', 'roster')) then return false; end if;
  if c ? 'groups' and (jsonb_typeof(c->'groups') <> 'number' or (c->>'groups') !~ '^([1-9]|[1-3][0-9]|40)$') then return false; end if;
  if c ? 'group_size' and (jsonb_typeof(c->'group_size') <> 'number' or (c->>'group_size') !~ '^([1-9]|[1-3][0-9]|40)$') then return false; end if;
  if c ? 'workbooks' then
    if jsonb_typeof(c->'workbooks') <> 'array' or jsonb_array_length(c->'workbooks') > 40 then return false; end if;
    for item in select jsonb_array_elements(c->'workbooks') loop
      if jsonb_typeof(item) <> 'string' or (item #>> '{}') !~ uuid_re then return false; end if;
    end loop;
  end if;
  if c ? 'show' then
    if jsonb_typeof(c->'show') <> 'object'
       or coalesce(jsonb_typeof(c->'show'->'url'), '') <> 'string'
       or (c->'show'->>'url') !~ '^https://' or char_length(c->'show'->>'url') > 2000
       or (c->'show' ? 'name' and (jsonb_typeof(c->'show'->'name') <> 'string' or char_length(c->'show'->>'name') > 200))
       or exists (select 1 from jsonb_object_keys(c->'show') x where x not in ('url', 'name')) then
      return false;
    end if;
  end if;
  if c ? 'group_docs' then
    if jsonb_typeof(c->'group_docs') <> 'array' or jsonb_array_length(c->'group_docs') > 40 then return false; end if;
    for item in select jsonb_array_elements(c->'group_docs') loop
      if jsonb_typeof(item) <> 'object'
         or coalesce(jsonb_typeof(item->'url'), '') <> 'string' or (item->>'url') !~ '^https://' or char_length(item->>'url') > 2000
         or coalesce(jsonb_typeof(item->'name'), '') <> 'string' or char_length(item->>'name') not between 1 and 120
         or exists (select 1 from jsonb_object_keys(item) x where x not in ('name', 'url')) then
        return false;
      end if;
    end loop;
  end if;
  -- A sort needs its piles (points of them, up to 60 characters each) and
  -- two to twelve cards after them; every other question, two to eight.
  if sorting and not (c ? 'points' and c ? 'options') then return false; end if;
  if c ? 'options' then
    if jsonb_typeof(c->'options') <> 'array' then return false; end if;
    if sorting then
      if jsonb_array_length(c->'options') not between (c->>'points')::int + 2 and (c->>'points')::int + 12 then return false; end if;
    elsif jsonb_array_length(c->'options') not between 2 and 8 then return false; end if;
    i := 0;
    for item in select jsonb_array_elements(c->'options') loop
      i := i + 1;
      if jsonb_typeof(item) <> 'string' or char_length(item #>> '{}') not between 1 and
         (case when sorting and i <= (c->>'points')::int then 60 else 120 end) then return false; end if;
    end loop;
  end if;
  -- How the part's board starts: one shape, up to four labels of up to 60
  -- characters, a timeline's marks (2 to 12), and the board's own prompt.
  if c ? 'board' then
    if jsonb_typeof(c->'board') <> 'object'
       or exists (select 1 from jsonb_object_keys(c->'board') x where x not in ('shape', 'labels', 'marks', 'prompt'))
       or coalesce(jsonb_typeof(c->'board'->'shape'), '') <> 'string'
       or not (c->'board'->>'shape') in ('columns', 'timeline', 'map', 'parts')
       or (c->'board' ? 'marks' and (jsonb_typeof(c->'board'->'marks') <> 'number' or (c->'board'->>'marks') !~ '^([2-9]|1[0-2])$'))
       or (c->'board' ? 'prompt' and (jsonb_typeof(c->'board'->'prompt') <> 'string' or char_length(c->'board'->>'prompt') > 300)) then
      return false;
    end if;
    if c->'board' ? 'labels' then
      if jsonb_typeof(c->'board'->'labels') <> 'array' or jsonb_array_length(c->'board'->'labels') > 4 then return false; end if;
      for item in select jsonb_array_elements(c->'board'->'labels') loop
        if jsonb_typeof(item) <> 'string' or char_length(item #>> '{}') > 60 then return false; end if;
      end loop;
    end if;
  end if;
  if c ? 'room_scenes' then
    if jsonb_typeof(c->'room_scenes') <> 'array' or jsonb_array_length(c->'room_scenes') > 12 then return false; end if;
    for item in select jsonb_array_elements(c->'room_scenes') loop
      if jsonb_typeof(item) <> 'object'
         or coalesce(jsonb_typeof(item->'title'), '') <> 'string'
         or coalesce(jsonb_typeof(item->'minutes'), '') <> 'number'
         or char_length(item->>'title') not between 1 and 120
         or (item->>'minutes')::numeric not between 1 and 120
         or exists (select 1 from jsonb_object_keys(item) x where x not in ('title', 'minutes')) then
        return false;
      end if;
    end loop;
  end if;
  return true;
end;
$function$;
