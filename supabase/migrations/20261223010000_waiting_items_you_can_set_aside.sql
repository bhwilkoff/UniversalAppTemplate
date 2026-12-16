-- Waiting for you, rows a person can set aside.
--
-- Ben, December 16, 2026: "Why does it show these polls for cohorts that have
-- already completed? (and sessions that already had session times figured
-- out)? There doesn't seem to be a way to delete them (other than the
-- #NoSilos poll, which needs to stay)".
--
-- * open_item_dismissals: what a person set aside, by the row's kind and its
--   token (an undated row's token is the session's id). Theirs alone.
-- * set_aside_item / bring_back_item: set one aside, and undo it.
-- * my_open_items(): the body of 20261218010000's (the newest version; no later
--   migration changes it), except that the undated branch gives only the
--   lowest-numbered undated session of each cohort that has no open poll,
--   and leaves out what the person set aside. Every other branch is as it was.

create table public.open_item_dismissals (
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (char_length(kind) between 1 and 40),
  ref text not null check (char_length(ref) between 1 and 200),
  created_at timestamptz not null default now(),
  primary key (user_id, kind, ref)
);
alter table public.open_item_dismissals enable row level security;
create policy open_item_dismissals_read on public.open_item_dismissals
  for select to authenticated using (user_id = auth.uid() and private.not_an_agent());
create policy open_item_dismissals_add on public.open_item_dismissals
  for insert to authenticated with check (user_id = auth.uid() and private.not_an_agent());
create policy open_item_dismissals_remove on public.open_item_dismissals
  for delete to authenticated using (user_id = auth.uid() and private.not_an_agent());
grant select, insert, delete on public.open_item_dismissals to authenticated;

create or replace function public.set_aside_item(kind text, ref text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.not_an_agent() then
    raise exception 'Sign in to set this aside.';
  end if;
  if kind is distinct from 'undated' then
    raise exception 'That cannot be set aside.';
  end if;
  insert into public.open_item_dismissals (user_id, kind, ref) values (auth.uid(), kind, ref)
  on conflict do nothing;
end;
$$;
revoke all on function public.set_aside_item(text, text) from public, anon;
grant execute on function public.set_aside_item(text, text) to authenticated;

create or replace function public.bring_back_item(kind text, ref text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.not_an_agent() then
    raise exception 'Sign in to bring this back.';
  end if;
  delete from public.open_item_dismissals d
   where d.user_id = auth.uid() and d.kind = bring_back_item.kind and d.ref = bring_back_item.ref;
end;
$$;
revoke all on function public.bring_back_item(text, text) from public, anon;
grant execute on function public.bring_back_item(text, text) to authenticated;

create or replace function public.my_open_items()
returns table (cohort_id uuid, slug text, kind text, session_number int, starts_at timestamptz, amount int, token text, label text)
language sql stable security definer set search_path = '' as $$
  select o.cohort_id, o.slug, o.kind, o.session_number, o.starts_at, o.amount, o.token, o.label
    from private.open_items(auth.uid()) o
   where auth.uid() is not null and private.not_an_agent()
  union all
  select co.id, co.slug, 'calendar', null, null, w.due, null, null
    from public.cohorts co
    join public.cohort_teachers t on t.cohort_id = co.id and t.user_id = auth.uid()
    cross join lateral (select count(*)::int as due from private.leader_calendar_rows(co.id)) w
   where w.due > 0 and private.not_an_agent() and (co.calendar_owner is null or co.calendar_owner = auth.uid())
  union all
  select co.id, co.slug, 'survey', null, null, 1, v.id::text, v.title
    from public.surveys v
    join public.cohorts co on co.id = v.cohort_id
   where v.sent_at is not null and v.closes_at > now() and auth.uid() is not null and private.not_an_agent()
     and private.survey_member(v.cohort_id)
     and not exists (select 1 from public.survey_answers a where a.survey_id = v.id and a.user_id = auth.uid())
  union all
  select co.id, co.slug, 'poll', s.number::int, null, 1, p.token, p.title
    from public.time_polls p
    join public.sessions s on s.id = p.session_id
    join public.cohorts co on co.id = p.cohort_id
   where p.kind = 'dates' and p.open and co.status in ('open', 'running')
     and auth.uid() is not null and private.not_an_agent()
     and private.survey_member(co.id)
     and not exists (select 1 from public.time_poll_answers a where a.poll_id = p.id and a.user_id = auth.uid())
  union all
  select co.id, co.slug, 'undated', s.number::int, null, 1, s.id::text, s.title
    from public.sessions s
    join public.cohorts co on co.id = s.cohort_id
   where s.starts_at is null and co.schedule = 'custom' and co.status in ('open', 'running')
     and auth.uid() is not null and private.not_an_agent() and private.teaches(co.id)
     and not exists (select 1 from public.time_polls p where p.session_id = s.id and p.open)
     and s.number = (select min(s2.number) from public.sessions s2
                      where s2.cohort_id = s.cohort_id and s2.starts_at is null
                        and not exists (select 1 from public.time_polls p2 where p2.session_id = s2.id and p2.open))
     and not exists (select 1 from public.open_item_dismissals d
                      where d.user_id = auth.uid() and d.kind = 'undated' and d.ref = s.id::text)
  union all
  select co.id, co.slug, 'choose', s.number::int, null, n.answered, p.id::text, p.title
    from public.time_polls p
    join public.sessions s on s.id = p.session_id
    join public.cohorts co on co.id = p.cohort_id
    cross join lateral (select count(*)::int as answered from public.time_poll_answers a where a.poll_id = p.id and not a.host) n
   where p.kind = 'dates' and p.open and n.answered > 0 and co.status in ('open', 'running')
     and auth.uid() is not null and private.not_an_agent() and private.teaches(co.id);
$$;
