-- Tie ideas together, a twelfth kind of question (ADDON-DESIGN.md, "Weight and
-- touch"; DECISIONS.md, December 24, 2026). choices are three to twelve ideas,
-- and points is null. An answer is one to twelve ties, each the numbers of two
-- ideas with the smaller first, and no pair twice.
--
-- check_results gives how many people tied each pair, under the rule it already
-- keeps: a learner reads it only once the leader shows it, or after answering
-- when the question allows that.
--
-- Each function starts from the latest migration to define it; only the lines
-- for the new kind are new.

alter table public.live_checks drop constraint live_checks_kind;
alter table public.live_checks add constraint live_checks_kind
  check (kind in ('choice', 'multi', 'short', 'scale', 'words', 'rank', 'dot', 'mark', 'sort', 'weigh', 'spend', 'tie'));

alter table public.questions drop constraint questions_kind_check;
alter table public.questions add constraint questions_kind_check
  check (kind in ('choice', 'multi', 'short', 'scale', 'words', 'rank', 'dot', 'mark', 'sort', 'weigh', 'spend', 'tie'));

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
    when k = 'sort' then
      points between 2 and 4 and choices is not null
      and cardinality(choices) between points + 2 and points + 12
      and array_position(choices, null) is null
      and not exists (select 1 from unnest(choices) with ordinality as c(w, i)
                      where char_length(btrim(c.w)) not between 1 and (case when c.i <= points then 60 else 120 end))
      and (select count(distinct btrim(p)) from unnest(choices[1:points]) p) = points
    when k = 'weigh' then
      points = 2 and choices is not null and cardinality(choices) between 4 and 10
      and array_position(choices, null) is null
      and not exists (select 1 from unnest(choices) with ordinality as c(w, i)
                      where char_length(btrim(c.w)) not between 1 and (case when c.i <= 2 then 60 else 120 end))
      and btrim(choices[1]) <> btrim(choices[2])
    when k = 'spend' then
      points between 3 and 10 and choices is not null and cardinality(choices) between 2 and 6
      and array_position(choices, null) is null
      and not exists (select 1 from unnest(choices) c where char_length(btrim(c)) not between 1 and 120)
      and (select count(distinct btrim(c)) from unnest(choices) c) = cardinality(choices)
    when k = 'tie' then
      points is null and choices is not null and cardinality(choices) between 3 and 12
      and array_position(choices, null) is null
      and not exists (select 1 from unnest(choices) c where char_length(btrim(c)) not between 1 and 120)
      and (select count(distinct btrim(c)) from unnest(choices) c) = cardinality(choices)
    else false
  end, false);
$$;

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
  if k.kind = 'sort' then
    if jsonb_array_length(val) <> n - coalesce(k.points, 0) then return false; end if;
    return not exists (
      select 1 from jsonb_array_elements(val) e
      where case
        when jsonb_typeof(e) <> 'number' then true
        when (e #>> '{}') !~ '^[0-9]+$' then true
        else (e #>> '{}')::int not between 1 and k.points
      end);
  end if;
  if k.kind = 'weigh' then
    if jsonb_array_length(val) <> n - 2 then return false; end if;
    return not exists (select 1 from jsonb_array_elements(val) e
                       where jsonb_typeof(e) <> 'number' or (e #>> '{}') !~ '^(0|-?[1-3])$')
      and exists (select 1 from jsonb_array_elements(val) e where (e #>> '{}') <> '0');
  end if;
  if k.kind = 'spend' then
    if jsonb_array_length(val) <> n
       or exists (select 1 from jsonb_array_elements(val) e
                  where jsonb_typeof(e) <> 'number' or (e #>> '{}') !~ '^([0-9]|10)$') then return false; end if;
    return (select sum((e #>> '{}')::int) from jsonb_array_elements(val) e) = k.points;
  end if;
  if k.kind = 'tie' then
    if jsonb_array_length(val) not between 1 and 12 then return false; end if;
    if exists (
      select 1 from jsonb_array_elements(val) t
      where case
        when jsonb_typeof(t) <> 'array' then true
        when jsonb_array_length(t) <> 2 then true
        when jsonb_typeof(t->0) <> 'number' or jsonb_typeof(t->1) <> 'number' then true
        when (t->>0) !~ '^[0-9]{1,2}$' or (t->>1) !~ '^[0-9]{1,2}$' then true
        else not ((t->>0)::int >= 1 and (t->>0)::int < (t->>1)::int and (t->>1)::int <= n)
      end) then return false; end if;
    return (select count(distinct t) from jsonb_array_elements(val) t) = jsonb_array_length(val);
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

create or replace function public.check_results(c uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  k public.live_checks;
  total int;
  out jsonb;
begin
  select * into k from public.live_checks where id = c;
  if not found or not (private.teaches(k.cohort_id)
      or (k.show_tally and private.in_cohort(k.cohort_id))
      or (k.see_after and k.kind <> 'short' and private.in_cohort(k.cohort_id)
          and exists (select 1 from public.live_answers a
                      where a.check_id = c and (a.user_id = auth.uid() or a.via_guest = auth.uid())))) then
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
  elsif k.kind = 'sort' then
    out := out || jsonb_build_object('piles', (
      select coalesce(jsonb_agg((
        select jsonb_agg((
          select count(*) from public.live_answers a
          where a.check_id = c and jsonb_typeof(a.value) = 'array' and (a.value ->> (card - 1))::int = pile) order by pile)
        from generate_series(1, k.points) pile) order by card), '[]'::jsonb)
      from generate_series(1, cardinality(k.choices) - k.points) card));
  elsif k.kind = 'weigh' then
    out := out || jsonb_build_object('weights', (
      select coalesce(jsonb_agg((
        select jsonb_build_array(
          count(*) filter (where v < 0), coalesce(-sum(v) filter (where v < 0), 0),
          count(*) filter (where v > 0), coalesce(sum(v) filter (where v > 0), 0))
        from (select (a.value ->> (r - 1))::int v from public.live_answers a
              where a.check_id = c and jsonb_typeof(a.value) = 'array') x) order by r), '[]'::jsonb)
      from generate_series(1, cardinality(k.choices) - 2) r));
  elsif k.kind = 'spend' then
    out := out || jsonb_build_object('stones', (
      select coalesce(jsonb_agg((
        select jsonb_build_array(count(*) filter (where (a.value ->> (r - 1))::int > 0), coalesce(sum((a.value ->> (r - 1))::int), 0))
        from public.live_answers a
        where a.check_id = c and jsonb_typeof(a.value) = 'array') order by r), '[]'::jsonb)
      from generate_series(1, cardinality(k.choices)) r));
  elsif k.kind = 'tie' then
    out := out || jsonb_build_object('ties', (
      select coalesce(jsonb_agg(jsonb_build_array(i, j, n) order by i, j), '[]'::jsonb)
      from (select (t->>0)::int i, (t->>1)::int j, count(*) n
            from public.live_answers a, jsonb_array_elements(a.value) t
            where a.check_id = c and jsonb_typeof(a.value) = 'array' group by 1, 2) x));
  end if;
  return out;
end;
$$;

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
  weighing boolean := c is not null and jsonb_typeof(c) = 'object' and c->>'kind' = 'weigh';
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
  if c ? 'kind' and (jsonb_typeof(c->'kind') <> 'string' or not (c->>'kind') in ('choice', 'multi', 'short', 'scale', 'words', 'rank', 'dot', 'mark', 'sort', 'weigh', 'spend', 'tie')) then return false; end if;
  if c ? 'points' and (jsonb_typeof(c->'points') <> 'number'
       or (c->>'points') !~ (case when c->>'kind' in ('dot', 'mark') then '^[1-3]$' when sorting then '^[2-4]$' when c->>'kind' = 'weigh' then '^2$' else '^([3-9]|10)$' end)) then return false; end if;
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
  -- Weigh it up may be planned with its two sides alone: the leader chooses the
  -- reasons in the call from what people wrote.
  if sorting and not (c ? 'points' and c ? 'options') then return false; end if;
  if weighing and not (c ? 'points' and c ? 'options') then return false; end if;
  -- Place your stones needs how many each person gets, and may be planned with
  -- no choices yet, for the same reason.
  if coalesce(c->>'kind', '') = 'spend' and not (c ? 'points' and c ? 'options') then return false; end if;
  -- Tie ideas together may be planned with no ideas yet, too, and has no points.
  if coalesce(c->>'kind', '') = 'tie' and (c ? 'points' or not c ? 'options') then return false; end if;
  if c ? 'options' then
    if jsonb_typeof(c->'options') <> 'array' then return false; end if;
    if sorting then
      if jsonb_array_length(c->'options') not between (c->>'points')::int + 2 and (c->>'points')::int + 12 then return false; end if;
    elsif weighing then
      if jsonb_array_length(c->'options') not between 2 and 10 then return false; end if;
    elsif coalesce(c->>'kind', '') = 'spend' then
      if jsonb_array_length(c->'options') > 6 then return false; end if;
    elsif coalesce(c->>'kind', '') = 'tie' then
      if jsonb_array_length(c->'options') > 12 then return false; end if;
    elsif jsonb_array_length(c->'options') not between 2 and 8 then return false; end if;
    i := 0;
    for item in select jsonb_array_elements(c->'options') loop
      i := i + 1;
      if jsonb_typeof(item) <> 'string' or char_length(item #>> '{}') not between 1 and
         (case when (sorting or weighing) and i <= (c->>'points')::int then 60 else 120 end) then return false; end if;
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
