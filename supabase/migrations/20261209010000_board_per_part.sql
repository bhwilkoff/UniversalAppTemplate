-- Each part its own board (Ben, December 5, 2026; research/sessions-loop/
-- README.md, "Decided by Ben, December 5, 2026"; ADDON-DESIGN.md, Board
-- templates, rule 5). A session had one board, so a second On the board part
-- opened on the first part's drawing. Now the session's board is kept per
-- part: part_key is the On the board part's id (a scene of the session), and
-- a board with no part key is the session's own board, opened by the Board
-- tool on any other part and by every link made before this rule.
--
-- A room's board (group_id set) is already one per room and launch, so it
-- never takes a part key; open_board ignores one given with a group.
--
-- The boards made before this rule: a session board in a session with an On
-- the board part becomes the board of its first such part (by position);
-- the rest stay as their session's own board.
--
-- part_key has no foreign key, so editing a session's parts never deletes a
-- drawing; it is checked against the session's parts when the board is made.
--
-- board_keep is 20261124020000's version, copied exactly, with part_key added
-- to what a board keeps. open_board is 20261003150000's version with the part
-- key added to its lookup and its insert; it is replaced (dropped and made
-- again) because a new argument is a new signature, and an older page that
-- calls it with three arguments still opens the session's own board.

alter table public.boards add column part_key uuid;

alter table public.boards drop constraint boards_session_id_group_id_key;
alter table public.boards add constraint boards_session_group_part_key
  unique nulls not distinct (session_id, group_id, part_key);
alter table public.boards add constraint boards_part_or_group
  check (group_id is null or part_key is null);

create function private.part_in_session(p uuid, s uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.scenes where id = p and session_id = s);
$$;
grant execute on function private.part_in_session(uuid, uuid) to authenticated;

alter table public.boards disable trigger boards_keep;
update public.boards b
   set part_key = (select sc.id from public.scenes sc
                    where sc.session_id = b.session_id and sc.kind = 'design'
                    order by sc.position, sc.id limit 1)
 where b.group_id is null and b.part_key is null
   and exists (select 1 from public.scenes sc where sc.session_id = b.session_id and sc.kind = 'design');
alter table public.boards enable trigger boards_keep;

create or replace function private.board_keep() returns trigger
language plpgsql set search_path = '' as $$
begin
  if private.only_forgets(to_jsonb(old), to_jsonb(new)) then return new; end if;
  if new.cohort_id <> old.cohort_id or new.session_id <> old.session_id
     or new.group_id is distinct from old.group_id or new.part_key is distinct from old.part_key
     or new.created_by is distinct from old.created_by
     or new.created_at <> old.created_at then
    raise exception 'A board stays with its session, part, and group.';
  end if;
  if (new.locked <> old.locked or new.generation <> old.generation) and not private.teaches(old.cohort_id) then
    raise exception 'Only a teacher of this cohort can lock or clear the board.';
  end if;
  if new.generation <> old.generation then
    if new.generation <> old.generation + 1 or jsonb_array_length(new.scene -> 'elements') <> 0 then
      raise exception 'Clearing a board empties it and starts the next generation.';
    end if;
  end if;
  new.scene := jsonb_set(new.scene, '{elements}', private.board_without(new.scene -> 'elements'));
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;
revoke all on function private.board_keep() from public, anon, authenticated;

drop policy boards_open on public.boards;
create policy boards_open on public.boards for insert to authenticated
  with check (created_by = auth.uid() and updated_by is null and generation = 0 and not locked
              and jsonb_array_length(scene -> 'elements') = 0
              and private.session_in_cohort(session_id, cohort_id)
              and (part_key is null or private.part_in_session(part_key, session_id))
              and case when group_id is null then private.in_cohort(cohort_id)
                       else private.teaches(cohort_id) and private.group_in_cohort(group_id, cohort_id) end);

drop function public.open_board(uuid, uuid, uuid);
create function public.open_board(c uuid, s uuid, g uuid default null, p uuid default null)
returns setof public.boards
language plpgsql security invoker set search_path = public as $$
declare
  k uuid := case when g is null then p end;
begin
  if not exists (select 1 from public.boards where session_id = s and group_id is not distinct from g and part_key is not distinct from k) then
    begin
      insert into public.boards (cohort_id, session_id, group_id, part_key, created_by)
      values (c, s, g, k, auth.uid())
      on conflict do nothing;
    exception when insufficient_privilege then
      null;  -- not theirs to make (a group's board, before a teacher makes it), or a part not in this session
    end;
  end if;
  return query select * from public.boards where session_id = s and group_id is not distinct from g and part_key is not distinct from k and cohort_id = c;
end;
$$;
revoke all on function public.open_board(uuid, uuid, uuid, uuid) from public, anon;
grant execute on function public.open_board(uuid, uuid, uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
