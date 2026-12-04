-- Mark it up (December 3, 2026; research/sessions-loop/R3-platforms.md,
-- "Mark the source together"; ADDON-DESIGN.md, "Mark it up"): an eighth kind
-- of question, answered by drawing on the part's slide or picture: circle
-- what you would cut, underline the claim you doubt, draw the path a user
-- takes. Each person draws one mark, or up to three when the leader allows
-- it, on their own copy of the picture; nobody sees anyone else's marks
-- until the leader shows the results, and then every mark appears at once,
-- with no names and in no order.
--
--   mark  points is how many marks each person may draw, one to three;
--         there are no choices. An answer is value = [{ pts: [[x, y], ...] }],
--         one to points strokes of 2 to 200 points each, every x and y from
--         0 to 1 across and down the picture (assets/live-lib.js cleanMarks
--         keeps the same rule).
--
-- check_results gains marks: every stroke drawn, sorted by where it starts,
-- so neither who drew a mark nor the order the marks came in is in it.
--
-- Each function below starts from migration 20261203040000's version (Put a
-- dot on it), so nothing from that migration is lost; only the mark lines
-- are new.

-- ---------------------------------------------------------------------
-- The kind, on the questions asked and in the bank
-- ---------------------------------------------------------------------

alter table public.live_checks drop constraint live_checks_kind;
alter table public.live_checks add constraint live_checks_kind
  check (kind in ('choice', 'multi', 'short', 'scale', 'words', 'rank', 'dot', 'mark'));

alter table public.questions drop constraint questions_kind_check;
alter table public.questions add constraint questions_kind_check
  check (kind in ('choice', 'multi', 'short', 'scale', 'words', 'rank', 'dot', 'mark'));

create or replace function private.question_shape_ok(k text, choices text[], points smallint) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(case
    when k in ('choice', 'multi', 'rank') then
      points is null and choices is not null and cardinality(choices) between 2 and 8
      and array_position(choices, null) is null
      and not exists (select 1 from unnest(choices) c where char_length(btrim(c)) not between 1 and 120)
    when k in ('short', 'words') then choices is null and points is null
    when k = 'scale' then
      points between 3 and 10
      and (choices is null or (cardinality(choices) = 2 and array_position(choices, null) is null
           and not exists (select 1 from unnest(choices) c where char_length(btrim(c)) not between 1 and 60)))
    when k in ('dot', 'mark') then choices is null and points between 1 and 3
    else false
  end, false);
$$;

-- ---------------------------------------------------------------------
-- An answer must fit its question, kind by kind, as before, and now:
--   mark  one to points strokes, as a list of { pts }, each pts a list of
--         2 to 200 points, each point two numbers from 0 to 1, and nothing
--         else in them
-- Each test is its own case branch, since Postgres does not promise to
-- check the two sides of an or in order, and jsonb_array_length fails on
-- anything that is not an array.
-- ---------------------------------------------------------------------

create or replace function private.answer_fits(c uuid, cohort uuid, pick smallint, words text, val jsonb) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  k public.live_checks;
  n int;
  picked int[];
begin
  select * into k from public.live_checks where id = c and cohort_id = cohort and state = 'open';
  if not found then return false; end if;
  n := coalesce(cardinality(k.choices), 0);
  if k.kind in ('choice', 'scale') then
    return words is null and val is null and pick between 1 and (case when k.kind = 'scale' then k.points else n end);
  end if;
  if k.kind in ('short', 'words') then
    return pick is null and val is null
      and char_length(btrim(coalesce(words, ''))) between 1 and (case when k.kind = 'words' then 60 else 1000 end);
  end if;
  if pick is not null or words is not null or val is null or jsonb_typeof(val) <> 'array' then return false; end if;
  if k.kind = 'dot' then
    if jsonb_array_length(val) not between 1 and coalesce(k.points, 1) then return false; end if;
    return not exists (
      select 1 from jsonb_array_elements(val) e
      where case
        when jsonb_typeof(e) <> 'object' then true
        when exists (select 1 from jsonb_object_keys(e) x where x not in ('x', 'y')) then true
        when coalesce(jsonb_typeof(e->'x'), '') <> 'number' or coalesce(jsonb_typeof(e->'y'), '') <> 'number' then true
        else (e->>'x')::numeric not between 0 and 1 or (e->>'y')::numeric not between 0 and 1
      end);
  end if;
  if k.kind = 'mark' then
    if jsonb_array_length(val) not between 1 and coalesce(k.points, 1) then return false; end if;
    return not exists (
      select 1 from jsonb_array_elements(val) m
      where case
        when jsonb_typeof(m) <> 'object' then true
        when exists (select 1 from jsonb_object_keys(m) x where x <> 'pts') then true
        when coalesce(jsonb_typeof(m->'pts'), '') <> 'array' then true
        when jsonb_array_length(m->'pts') not between 2 and 200 then true
        else exists (
          select 1 from jsonb_array_elements(m->'pts') p
          where case
            when jsonb_typeof(p) <> 'array' then true
            when jsonb_array_length(p) <> 2 then true
            when jsonb_typeof(p->0) <> 'number' or jsonb_typeof(p->1) <> 'number' then true
            else (p->>0)::numeric not between 0 and 1 or (p->>1)::numeric not between 0 and 1
          end)
      end);
  end if;
  if exists (select 1 from jsonb_array_elements(val) e where jsonb_typeof(e) <> 'number' or (e #>> '{}') !~ '^[0-9]+$') then
    return false;
  end if;
  select array_agg((e #>> '{}')::int) into picked from jsonb_array_elements(val) e;
  if picked is null or exists (select 1 from unnest(picked) p where p not between 1 and n) then return false; end if;
  if (select count(distinct p) from unnest(picked) p) <> cardinality(picked) then return false; end if;
  if k.kind = 'multi' then return cardinality(picked) between 1 and n; end if;
  if k.kind = 'rank' then return cardinality(picked) = n; end if;
  return false;
end;
$$;

-- ---------------------------------------------------------------------
-- The results, with no names, as before (who may read them is unchanged:
-- the cohort's teachers always, people in the cohort only once the teacher
-- shows them), and now:
--     marks: every stroke drawn, as { pts }, sorted by its first point (mark)
-- ---------------------------------------------------------------------

create or replace function public.check_results(c uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  k public.live_checks;
  total int;
  out jsonb;
begin
  select * into k from public.live_checks where id = c;
  if not found or not (private.teaches(k.cohort_id) or (k.show_tally and private.in_cohort(k.cohort_id))) then
    return null;
  end if;
  select count(*) into total from public.live_answers where check_id = c;
  out := jsonb_build_object('kind', k.kind, 'total', total);
  if k.kind in ('choice', 'scale') then
    out := out || jsonb_build_object('counts', (
      select coalesce(jsonb_agg((select count(*) from public.live_answers a where a.check_id = c and a.choice = i) order by i), '[]'::jsonb)
      from generate_series(1, case when k.kind = 'scale' then k.points else cardinality(k.choices) end) i));
  elsif k.kind = 'multi' then
    out := out || jsonb_build_object('counts', (
      select coalesce(jsonb_agg((select count(*) from public.live_answers a where a.check_id = c and a.value @> to_jsonb(i)) order by i), '[]'::jsonb)
      from generate_series(1, cardinality(k.choices)) i));
  elsif k.kind = 'rank' then
    out := out || jsonb_build_object('places', (
      select coalesce(jsonb_agg((
        select round(avg(p.place)::numeric, 2)
        from public.live_answers a, jsonb_array_elements(a.value) with ordinality as p(choice, place)
        where a.check_id = c and (p.choice #>> '{}')::int = i) order by i), '[]'::jsonb)
      from generate_series(1, cardinality(k.choices)) i));
  elsif k.kind = 'words' then
    out := out || jsonb_build_object('words', (
      select coalesce(jsonb_agg(jsonb_build_object('word', w, 'count', n) order by n desc, w), '[]'::jsonb)
      from (select lower(btrim(body)) w, count(*) n from public.live_answers
            where check_id = c and body is not null group by 1 order by 2 desc, 1 limit 30) x));
  elsif k.kind = 'dot' then
    out := out || jsonb_build_object('dots', (
      select coalesce(jsonb_agg(jsonb_build_object('x', (d->>'x')::numeric, 'y', (d->>'y')::numeric)
                                order by (d->>'x')::numeric, (d->>'y')::numeric), '[]'::jsonb)
      from public.live_answers a, jsonb_array_elements(a.value) d
      where a.check_id = c and jsonb_typeof(a.value) = 'array'));
  elsif k.kind = 'mark' then
    out := out || jsonb_build_object('marks', (
      select coalesce(jsonb_agg(jsonb_build_object('pts', m->'pts')
                                order by (m #>> '{pts,0,0}')::numeric, (m #>> '{pts,0,1}')::numeric), '[]'::jsonb)
      from public.live_answers a, jsonb_array_elements(a.value) m
      where a.check_id = c and jsonb_typeof(a.value) = 'array'));
  end if;
  return out;
end;
$$;

-- ---------------------------------------------------------------------
-- A question scene may name the mark kind, with one to three marks; every
-- other kind keeps its rules (migration 20261203040000's function, video
-- parts and all, with only the kind list and the points rule changed).
-- ---------------------------------------------------------------------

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
begin
  if c is null or jsonb_typeof(c) <> 'object' then return false; end if;
  if pg_column_size(c) > 12000 then return false; end if;
  allowed := case k
    when 'talk' then array[]::text[]
    when 'break' then array[]::text[]
    when 'presenter' then array['prompt']
    when 'question' then array['prompt', 'options', 'kind', 'points', 'question_id', 'show_tally', 'rerun_of']
    when 'design' then array['template']
    when 'rooms' then array['prompt', 'room_scenes', 'groups', 'group_size', 'sorting', 'group_docs', 'workbooks']
    when 'reflection' then array['prompt']
    when 'video' then array['video']
    else null end;
  if allowed is null then return false; end if;
  allowed := allowed || array['show', 'results_of', 'feature', 'feature_count'];
  for key in select jsonb_object_keys(c) loop
    if not key = any (allowed) then return false; end if;
  end loop;
  if c ? 'prompt' and (jsonb_typeof(c->'prompt') <> 'string' or char_length(c->>'prompt') > 500) then return false; end if;
  if c ? 'video' and (jsonb_typeof(c->'video') <> 'string' or (c->>'video') !~ '^https://' or char_length(c->>'video') > 2000) then return false; end if;
  if c ? 'template' and (jsonb_typeof(c->'template') <> 'string' or char_length(c->>'template') > 60) then return false; end if;
  if c ? 'kind' and (jsonb_typeof(c->'kind') <> 'string' or not (c->>'kind') in ('choice', 'multi', 'short', 'scale', 'words', 'rank', 'dot', 'mark')) then return false; end if;
  if c ? 'points' and (jsonb_typeof(c->'points') <> 'number'
       or (c->>'points') !~ (case when c->>'kind' in ('dot', 'mark') then '^[1-3]$' else '^([3-9]|10)$' end)) then return false; end if;
  if c ? 'question_id' and (jsonb_typeof(c->'question_id') <> 'string' or (c->>'question_id') !~ uuid_re) then return false; end if;
  if c ? 'results_of' and (jsonb_typeof(c->'results_of') <> 'string' or (c->>'results_of') !~ uuid_re) then return false; end if;
  if c ? 'rerun_of' and (jsonb_typeof(c->'rerun_of') <> 'string' or (c->>'rerun_of') !~ uuid_re) then return false; end if;
  if c ? 'feature_count' and (jsonb_typeof(c->'feature_count') <> 'number' or (c->>'feature_count') !~ '^[1-8]$') then return false; end if;
  if c ? 'show_tally' and jsonb_typeof(c->'show_tally') <> 'boolean' then return false; end if;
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
  if c ? 'options' then
    if jsonb_typeof(c->'options') <> 'array' or jsonb_array_length(c->'options') not between 2 and 8 then return false; end if;
    for item in select jsonb_array_elements(c->'options') loop
      if jsonb_typeof(item) <> 'string' or char_length(item #>> '{}') not between 1 and 120 then return false; end if;
    end loop;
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
