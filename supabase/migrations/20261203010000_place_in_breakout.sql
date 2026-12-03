-- A leader puts one person in one breakout room: a late joiner who has no
-- room yet, or someone in the wrong room. Meet cannot move anyone, so this
-- only changes which room the person's panel shows (and its Join your room
-- button); they still press it. Ben, December 3, 2026: "We need to both
-- make it as robust as the APIs and other integrations will allow for".
create function public.place_in_breakout(room uuid, member uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare c uuid;
begin
  select g.cohort_id into c from public.groups g where g.id = room and g.breakout and g.ended_at is null;
  if c is null or not private.teaches(c) or not private.not_an_agent() then
    raise exception 'Only a leader of this cohort can do this.';
  end if;
  if not exists (select 1 from public.enrollments e where e.cohort_id = c and e.user_id = member)
     and not exists (select 1 from public.group_members m join public.groups g on g.id = m.group_id
                     where m.user_id = member and g.cohort_id = c and g.breakout and g.ended_at is null) then
    raise exception 'That person is not in this cohort.';
  end if;
  delete from public.group_members m using public.groups g
   where m.group_id = g.id and m.user_id = member and g.cohort_id = c and g.breakout and g.ended_at is null and g.id <> room;
  insert into public.group_members (group_id, user_id) values (room, member) on conflict do nothing;
end $$;
revoke all on function public.place_in_breakout(uuid, uuid) from public, anon;
grant execute on function public.place_in_breakout(uuid, uuid) to authenticated;
