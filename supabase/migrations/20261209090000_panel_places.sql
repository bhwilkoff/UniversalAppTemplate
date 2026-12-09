-- See what each learner sees (ADDON-DESIGN.md; Ben chose it December 9,
-- 2026, after a review of every cohort recording). His Week 2 debrief: "I
-- should never have to ask the learners what is on their screen."
--
-- One row per person in a cohort's call: where their panel is (`at`:
-- 'session', 'tools', or 'room:<id>') and what they chose to show
-- (`showing`: { route, name, asking }, or null). Only the learner's own
-- choices, never a screen, a video, or typing. The person writes their own
-- row; only that cohort's leaders read anyone else's. It is not on the class
-- channel's presence, which everyone in the cohort can read. Whether the
-- panel is open still comes from presence, so an old row never says someone
-- is here. A new row replaces the old one, and it goes with the account.

create function private.panel_showing_ok(s jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select s is null or (
    jsonb_typeof(s) = 'object'
    and not exists (select 1 from jsonb_object_keys(s) k where k not in ('route', 'name', 'asking'))
    and (s->>'route') in ('stage', 'tab', 'screen')
    and jsonb_typeof(s->'name') = 'string' and char_length(s->>'name') <= 80
    and jsonb_typeof(s->'asking') = 'boolean'
  );
$$;
revoke all on function private.panel_showing_ok(jsonb) from public, anon;
grant execute on function private.panel_showing_ok(jsonb) to authenticated;

create table public.panel_places (
  cohort_id   uuid not null references public.cohorts (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  at          text not null check (at ~ '^(session|tools|room:[A-Za-z0-9-]{1,64})$'),
  showing     jsonb check (private.panel_showing_ok(showing)),
  updated_at  timestamptz not null default now(),
  primary key (cohort_id, user_id)
);

create function private.panel_place_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.cohort_id <> old.cohort_id or new.user_id <> old.user_id then
    raise exception 'A place stays with its person and cohort.';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function private.panel_place_touch() from public, anon, authenticated;
create trigger panel_places_touch before update on public.panel_places
  for each row execute function private.panel_place_touch();

alter table public.panel_places enable row level security;
revoke all on public.panel_places from anon;
grant select, insert, update, delete on public.panel_places to authenticated;

create policy panel_places_read on public.panel_places for select to authenticated
  using (user_id = auth.uid() or private.teaches(cohort_id));
create policy panel_places_write on public.panel_places for insert to authenticated
  with check (user_id = auth.uid() and private.not_an_agent() and private.in_cohort(cohort_id));
create policy panel_places_change on public.panel_places for update to authenticated
  using (user_id = auth.uid() and private.not_an_agent())
  with check (user_id = auth.uid() and private.in_cohort(cohort_id));
create policy panel_places_forget on public.panel_places for delete to authenticated
  using (user_id = auth.uid());
