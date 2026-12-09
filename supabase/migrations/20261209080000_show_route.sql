-- Showing a learner's app (ADDON-DESIGN.md, "Showing a learner's app"; Ben
-- chose it December 9, 2026, after a review of every cohort recording). A
-- learner's app failed to show in a different way every week from Week 2 to
-- Week 5. One Show my work now says which route fits before the learner
-- tries: on everyone's stage, everyone opens it in their own tab, or share my
-- screen. The rooms worker's /frame check is asked when a link is added, and
-- its answer is kept with the link, so every panel reads the route without
-- asking again.

-- 1. Everyone opens it in their own tab: a queue row of its own kind. The
--    stage draws its name, its address, and a code to scan, and frames nothing.
alter table public.live_queue drop constraint live_queue_kind_check;
alter table public.live_queue add constraint live_queue_kind_check
  check (kind in ('app', 'commit', 'issue', 'pull', 'discussion', 'repo', 'share', 'link', 'screen', 'tab'));

-- 2. The check, kept with the link: 'ok', or why the page will not open
--    inside another (AddonLib.checkWord). A new address forgets the old
--    check unless the same change brings a new one. The words are advice the
--    learner may override, so a learner keeps their own, as they keep the
--    address.
alter table public.enrollments add column app_check text
  check (app_check is null or app_check in ('ok', 'refuses', 'signin', 'download', 'unreachable', 'slow'));
alter table public.call_guests add column app_check text
  check (app_check is null or app_check in ('ok', 'refuses', 'signin', 'download', 'unreachable', 'slow'));

create function private.forget_app_check() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.app_url is distinct from old.app_url and new.app_check is not distinct from old.app_check then
    new.app_check := null;
  end if;
  return new;
end;
$$;
revoke all on function private.forget_app_check() from public, anon, authenticated;

create trigger enrollments_forget_app_check before update of app_url on public.enrollments
  for each row execute function private.forget_app_check();
create trigger call_guests_forget_app_check before update of app_url on public.call_guests
  for each row execute function private.forget_app_check();

-- A guest keeps the check with their address through one function, as
-- set_call_guest_app keeps the address: only for the address they hold now.
create function public.set_call_guest_app_check(c uuid, url text, v text) returns boolean
language plpgsql security definer set search_path to 'public' as $$
declare n integer;
begin
  if v is not null and v not in ('ok', 'refuses', 'signin', 'download', 'unreachable', 'slow') then
    raise exception 'That is not a check.';
  end if;
  update public.call_guests set app_check = v
   where cohort_id = c and user_id = auth.uid() and app_url = url;
  get diagnostics n = row_count;
  return n > 0;
end;
$$;
revoke all on function public.set_call_guest_app_check(uuid, text, text) from public, anon;
grant execute on function public.set_call_guest_app_check(uuid, text, text) to authenticated;

-- 3. A leader's Bring up of a learner's app follows the kept check: a page
--    that will not open inside another goes up for everyone's own tab.
--    The body is 20261106020000's, with the kind chosen.
create or replace function public.queue_member_app(s uuid, member uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  c uuid;
  link text;
  checked text;
  found uuid;
begin
  select cohort_id into c from public.sessions where id = s;
  if c is null or not private.teaches(c) then raise exception 'Only this cohort''s leaders can do this.'; end if;
  select app_url, app_check into link, checked from public.enrollments where cohort_id = c and user_id = member and status <> 'left';
  if link is null or link !~ '^https://' then raise exception 'This person has no app to show.'; end if;
  select id into found from public.live_queue where session_id = s and user_id = member and url = link and state = 'waiting';
  if found is not null then return found; end if;
  insert into public.live_queue (cohort_id, session_id, user_id, kind, url)
    values (c, s, member, case when checked in ('refuses', 'signin', 'download') then 'tab' else 'app' end, link) returning id into found;
  return found;
end $$;
revoke all on function public.queue_member_app(uuid, uuid) from public, anon;
grant execute on function public.queue_member_app(uuid, uuid) to authenticated;

-- 4. A waiting app or link may become one for everyone's own tab (a leader's
--    Show it on a page the check says will not open inside another), and
--    nothing else about a queue row changes. The body is 20261124020000's.
create or replace function private.live_keep_identity() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if private.only_forgets(to_jsonb(old), to_jsonb(new)) then return new; end if;
  end if;
  if tg_table_name = 'live_queue' then
    if new.cohort_id <> old.cohort_id or new.session_id <> old.session_id or new.user_id <> old.user_id
       or new.url <> old.url or new.share_id is distinct from old.share_id
       or (new.kind <> old.kind and not (old.kind in ('app', 'link') and new.kind = 'tab' and old.state = 'waiting')) then
      raise exception 'Only the note and whether it has been shown can change.';
    end if;
    if new.state = 'shown' and old.state <> 'shown' then new.shown_at := now(); end if;
    if new.state = 'waiting' then new.shown_at := null; end if;
  elsif tg_table_name = 'live_checks' then
    if new.cohort_id <> old.cohort_id or new.session_id <> old.session_id
       or new.created_by is distinct from old.created_by
       or (new.question_id is distinct from old.question_id and new.question_id is not null) then
      raise exception 'A question stays in the session it was asked in.';
    end if;
    if (new.prompt <> old.prompt or new.choices is distinct from old.choices
        or new.kind <> old.kind or new.points is distinct from old.points)
       and private.check_has_answers(old.id) then
      raise exception 'Someone has answered this question, so it cannot change. Close it and ask another.';
    end if;
    if new.state = 'closed' and old.state <> 'closed' then new.closed_at := now(); end if;
    if new.state = 'open' then new.closed_at := null; end if;
  elsif tg_table_name = 'live_answers' then
    if new.check_id <> old.check_id or new.cohort_id <> old.cohort_id or new.user_id <> old.user_id then
      raise exception 'An answer can only change what it says.';
    end if;
    new.updated_at := now();
  end if;
  return new;
end;
$$;
