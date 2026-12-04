-- A breakout room's board is for anyone in that room's call (ADDON-DESIGN.md,
-- The rooms, rule 8), and that includes a call guest: someone in the call by
-- its link, with no enrollment (call_guests, 20261104030000). The real call on
-- December 4, 2026 found a guest placed in a room by launch_breakouts reading
-- "Only people in this cohort can open this" on the room's stage, and unable
-- to draw, because a group's board admitted only people enrolled in the
-- cohort.
--
-- The body is the October 3 one (20261003150000) with one more branch: a
-- call guest of this cohort who is in this breakout room's group_members sees
-- and draws on that room's board only. A guest in another room, and anyone
-- outside the cohort, still cannot. boards_read, boards_draw, the board's
-- Realtime channel, and its files all read this one function.

create or replace function private.can_see_board(c uuid, g uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select private.teaches(c) or (
    case when g is null then private.in_cohort(c)
    else exists (
      select 1 from public.group_members gm
      join public.groups gr on gr.id = gm.group_id
      join public.enrollments e on e.cohort_id = gr.cohort_id and e.user_id = gm.user_id
      where gm.group_id = g and gr.cohort_id = c and gm.user_id = auth.uid() and e.status <> 'left')
    or exists (
      select 1 from public.group_members gm
      join public.groups gr on gr.id = gm.group_id
      join public.call_guests k on k.cohort_id = gr.cohort_id and k.user_id = gm.user_id
      where gm.group_id = g and gr.cohort_id = c and gr.breakout and gm.user_id = auth.uid())
    end);
$$;
grant execute on function private.can_see_board(uuid, uuid) to authenticated;
