-- A copy for each person (ADDON-DESIGN.md, "Interactive models"; Ben,
-- December 3, 2026: "allowing it to be used as an individual artifact"). When
-- a model is used as a copy for each person, each learner's own state in it
-- is saved as their work, one row per person per model in a cohort, and comes
-- back the next time that model is up. The value is
-- { slug, v, state, updated } (ModelModes.record), at most 20,000 bytes.
--
-- Whether a cohort's leaders may read a learner's saved model is Ben's to
-- decide (Waiting on Ben, item 7). Until then only the learner reads their
-- own, and a leader sees only how many are saved, in the call. The one switch
-- is private.leaders_read_model_copies(): make it return true and leaders
-- read every copy in the cohorts they teach.

create table public.model_copies (
  cohort_id   uuid not null references public.cohorts (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  slug        text not null check (slug ~ '^[a-z0-9-]{1,140}$'),
  v           smallint not null check (v between 0 and 9999),
  session_id  uuid references public.sessions (id) on delete set null,
  value       jsonb not null check (jsonb_typeof(value) = 'object' and pg_column_size(value) <= 20000),
  updated_at  timestamptz not null default now(),
  primary key (cohort_id, user_id, slug)
);
alter table public.model_copies enable row level security;

create function private.leaders_read_model_copies() returns boolean
language sql immutable set search_path = '' as $$ select false $$;
revoke all on function private.leaders_read_model_copies() from public, anon;
grant execute on function private.leaders_read_model_copies() to authenticated;

create function private.model_copy_rules() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.session_id is not null and not exists (select 1 from public.sessions s where s.id = new.session_id and s.cohort_id = new.cohort_id) then
    raise exception 'That session is not in that cohort.';
  end if;
  if new.value ->> 'slug' is distinct from new.slug or (new.value ->> 'v') is distinct from new.v::text then
    raise exception 'A saved model names the model it belongs to.';
  end if;
  if tg_op = 'UPDATE' and (new.cohort_id <> old.cohort_id or new.user_id <> old.user_id or new.slug <> old.slug) then
    raise exception 'A saved model stays with its person and its model.';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger model_copy_rules before insert or update on public.model_copies
  for each row execute function private.model_copy_rules();

create policy model_copies_read on public.model_copies for select to authenticated
  using (user_id = auth.uid() or user_id = private.claimed_member(cohort_id)
         or (private.leaders_read_model_copies() and private.teaches(cohort_id)));
create policy model_copies_write on public.model_copies for insert to authenticated
  with check (private.in_cohort(cohort_id) and (user_id = auth.uid() or user_id = private.claimed_member(cohort_id)));
create policy model_copies_change on public.model_copies for update to authenticated
  using (user_id = auth.uid() or user_id = private.claimed_member(cohort_id))
  with check (private.in_cohort(cohort_id) and (user_id = auth.uid() or user_id = private.claimed_member(cohort_id)));
create policy model_copies_remove on public.model_copies for delete to authenticated
  using (user_id = auth.uid() or user_id = private.claimed_member(cohort_id));
create policy agents_cannot_insert on public.model_copies as restrictive for insert to authenticated with check (private.not_an_agent());
create policy agents_cannot_update on public.model_copies as restrictive for update to authenticated using (private.not_an_agent());
grant select, insert, update, delete on public.model_copies to authenticated;

-- Leaving a cohort takes a person's saved models with their other answers
-- (privacy page, "When you leave a cohort"). The body is
-- 20261111120000_leave_takes_workbook_answers.sql's with one line added.
create or replace function public.leave_cohort(c uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not private.not_an_agent() then
    raise exception 'Leaving a cohort is done by the person, on humanshaped.org.';
  end if;
  delete from public.shares where cohort_id = c and user_id = auth.uid();
  delete from public.share_confirmations where cohort_id = c and user_id = auth.uid();
  delete from public.live_queue where cohort_id = c and user_id = auth.uid();
  delete from public.live_answers where cohort_id = c and user_id = auth.uid();
  delete from public.workbook_answers where cohort_id = c and user_id = auth.uid();
  delete from public.model_copies where cohort_id = c and user_id = auth.uid();
  update public.workbook_answers set updated_by = null where cohort_id = c and updated_by = auth.uid();
  delete from public.live_signals where cohort_id = c and kind = 'stage' and auth.uid() = any (people);
  delete from public.group_members gm using public.groups g
    where gm.group_id = g.id and g.cohort_id = c and gm.user_id = auth.uid();
  delete from public.calendar_contacts where cohort_id = c and user_id = auth.uid();
  delete from public.app_hides where cohort_id = c and user_id = auth.uid();
  update public.enrollments set status = 'left', app_name = null, app_repo = null, app_url = null
    where cohort_id = c and user_id = auth.uid();
end;
$$;
