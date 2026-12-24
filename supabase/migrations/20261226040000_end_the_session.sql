-- A cohort's leader ends a session (ADDON-DESIGN.md, "A leader ends the
-- session"; JOURNEYS.md recorded it as open: the session page turned
-- Finished only 45 minutes after the last move). ended_at is when a leader
-- pressed End the session, from the database's own time. Moving the show
-- again takes it back. The show_state rules already let only the cohort's
-- leaders write it, and never an agent.
alter table public.show_state add column ended_at timestamptz;

create function private.show_state_ended() returns trigger
language plpgsql set search_path = '' as $$
declare was timestamptz;
begin
  if tg_op = 'UPDATE' then
    was := old.ended_at;
    if new.ended_at is not distinct from was
       and (new.current_scene is distinct from old.current_scene or new.slide is distinct from old.slide) then
      new.ended_at := null;
    end if;
  end if;
  if new.ended_at is not null and new.ended_at is distinct from was then
    new.ended_at := now();
  end if;
  return new;
end;
$$;
revoke all on function private.show_state_ended() from public, anon, authenticated;

create trigger show_state_ended before insert or update on public.show_state
  for each row execute function private.show_state_ended();
