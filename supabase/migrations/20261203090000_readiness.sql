-- The readiness check before the first session (COHORT-DESIGN.md, rule 7).
-- Ben, December 3, 2026: "They would have to have the add-on installed in
-- order to access the breakout. This shouldn't be a problem." Google does not
-- tell anyone who installed an add-on, so the site keeps the one thing it can
-- see that proves it: this person opened the Human Shaped panel inside a Meet
-- call, signed in. One row a person, with the first and latest time.
-- The person reads their own row, and the leaders of a cohort they are in read
-- it to help them before the first session. A fact, never a score.

create table public.addon_opens (
  user_id   uuid primary key references public.profiles (id) on delete cascade,
  first_at  timestamptz not null default now(),
  last_at   timestamptz not null default now()
);
alter table public.addon_opens enable row level security;
grant select on public.addon_opens to authenticated;

create policy addon_opens_read on public.addon_opens for select to authenticated
  using (user_id = auth.uid()
         or exists (select 1 from public.enrollments e
                    where e.user_id = addon_opens.user_id and private.teaches(e.cohort_id)));

-- Written only through this function, so the clock is the database's and a
-- person can mark only themselves. A guest (an anonymous sign-in) or an agent
-- signed in for someone writes nothing.
create function public.note_addon_opened() returns void
language plpgsql security definer set search_path to '' as $$
begin
  if auth.uid() is null or not private.not_a_guest() or not private.not_an_agent() then
    return;
  end if;
  insert into public.addon_opens (user_id) values (auth.uid())
  on conflict (user_id) do update set last_at = now();
end $$;
revoke all on function public.note_addon_opened() from public, anon;
grant execute on function public.note_addon_opened() to authenticated;

-- Everyone whose panel already kept a minute in a session has opened it.
insert into public.addon_opens (user_id, first_at, last_at)
select e.user_id, min(e.at), max(e.at)
from public.session_events e
join public.profiles p on p.id = e.user_id
where e.kind = 'here' and e.user_id is not null
group by e.user_id
on conflict (user_id) do nothing;
