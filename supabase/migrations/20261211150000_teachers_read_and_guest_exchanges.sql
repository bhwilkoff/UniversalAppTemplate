-- December 11, 2026 (Z14b triage, verified by SELECT against the live project):
-- 1. public.teachers was readable by every signed-in user, guests included,
--    exposing who holds can_admin, can_sign and can_approve. Every client read
--    of it is the person's own row, except the leaders list on a cohort's
--    teach page, which only a teacher opens.
-- 2. public.start_exchange let an anonymous guest start a public-by-link
--    exchange with an unvalidated Drive file id; exchanges are for people who
--    signed in.

drop policy if exists teachers_read on public.teachers;
create policy teachers_read on public.teachers
  for select to authenticated
  using (user_id = (select auth.uid()) or private.is_hub_teacher());

create or replace function public.start_exchange(title text, cohort uuid, drive_file_id text, mime text default null::text, kind text default 'camera'::text, seconds integer default null::integer, note text default null::text, members boolean default false)
 returns text
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  e public.exchanges;
begin
  if auth.uid() is null or not private.not_an_agent() or not private.not_a_guest() then
    raise exception 'Sign in to start an exchange.';
  end if;
  if nullif(btrim(start_exchange.title), '') is null then
    raise exception 'Give the exchange a name people will recognize.';
  end if;
  if start_exchange.drive_file_id is null then
    raise exception 'An exchange opens with a video.';
  end if;
  if cohort is not null and coalesce(members, false) then
    raise exception 'An exchange is for a cohort or for Human Shaped members, not both.';
  end if;
  if cohort is not null and not private.in_cohort(cohort) then
    raise exception 'Only the people in a cohort can start an exchange inside it.';
  end if;
  if coalesce(members, false) and not private.is_member() then
    raise exception 'Only Human Shaped members can start an exchange for members.';
  end if;
  if (select count(*) from public.exchanges x where x.created_by = auth.uid() and x.created_at > now() - interval '1 day') >= 30 then
    raise exception 'That is a lot of exchanges for one day. Try again tomorrow.';
  end if;
  insert into public.exchanges (created_by, cohort_id, members_only, title)
  values (auth.uid(), cohort, coalesce(members, false), btrim(start_exchange.title))
  returning * into e;
  insert into public.exchange_posts (exchange_id, author_id, drive_file_id, mime, kind, seconds, note)
  values (e.id, auth.uid(), start_exchange.drive_file_id, start_exchange.mime, coalesce(start_exchange.kind, 'camera'),
          start_exchange.seconds, nullif(btrim(start_exchange.note), ''));
  return e.token;
end;
$function$;
