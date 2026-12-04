-- Two of Ben's choices, December 3, 2026 (research/sessions-loop/README.md,
-- "Decided by Ben, December 3, 2026"; ADDON-DESIGN.md).
--
-- 1. "Yes, like workbooks": a cohort's leaders read each learner's saved
--    model copy, as they read workbook answers. model_copies_read already
--    asks this switch (20261203060000_model_copies.sql); only the learner
--    writes, changes, or removes their own copy, so nothing here lets a
--    leader change one.
create or replace function private.leaders_read_model_copies() returns boolean
language sql immutable set search_path = '' as $$ select true $$;
revoke all on function private.leaders_read_model_copies() from public, anon;
grant execute on function private.leaders_read_model_copies() to authenticated;

-- 2. "Always, leader can hide it": a learner in a breakout room sees Back to
--    the main room the whole time rooms run, unless the leader unchecked
--    Learners can come back early when launching. The choice is kept on each
--    launched room and written by the leader's panel right after
--    launch_breakouts, through groups_write (leaders only), so
--    launch_breakouts is unchanged.
alter table public.groups
  add column back_on_own boolean not null default true;
