-- A leader can take a learner out of the cohort, and what that does is what
-- the learner's own Leave does (Ben, December 14, 2026: "I don't see the
-- ability for a leader to remove a learner from a cohort nor the ability
-- for a learner to remove themselves from a cohort."). The cleanup lives
-- once, in private.forget_member, and both entry points call it.
-- Their answers, poll answers, and survey answers stay: they are the
-- person's and the cohort's record, and they cannot read the cohort again
-- until they join with the invitation link.

create function private.forget_member(c uuid, u uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  n_shares int; n_workbook int; n_groups int; n_models int;
begin
  delete from public.shares where cohort_id = c and user_id = u;
  get diagnostics n_shares = row_count;
  delete from public.share_confirmations where cohort_id = c and user_id = u;
  delete from public.live_queue where cohort_id = c and user_id = u;
  delete from public.live_answers where cohort_id = c and user_id = u;
  delete from public.workbook_answers where cohort_id = c and user_id = u;
  get diagnostics n_workbook = row_count;
  delete from public.model_copies where cohort_id = c and user_id = u;
  get diagnostics n_models = row_count;
  update public.workbook_answers set updated_by = null where cohort_id = c and updated_by = u;
  delete from public.live_signals where cohort_id = c and kind = 'stage' and u = any (people);
  delete from public.group_members gm using public.groups g
    where gm.group_id = g.id and g.cohort_id = c and gm.user_id = u;
  get diagnostics n_groups = row_count;
  delete from public.calendar_contacts where cohort_id = c and user_id = u;
  delete from public.app_hides where cohort_id = c and user_id = u;
  update public.enrollments set status = 'left', app_name = null, app_repo = null, app_url = null
    where cohort_id = c and user_id = u;
  return jsonb_build_object('shares', n_shares, 'workbook_answers', n_workbook,
                            'groups', n_groups, 'saved_models', n_models);
end;
$$;
revoke all on function private.forget_member(uuid, uuid) from public, anon, authenticated;

create or replace function public.leave_cohort(c uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not private.not_an_agent() then
    raise exception 'Leaving a cohort is done by the person, on humanshaped.org.';
  end if;
  perform private.forget_member(c, auth.uid());
end;
$$;

create function public.remove_member(c uuid, u uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  counts jsonb;
begin
  if auth.uid() is null then
    raise exception 'Sign in first.';
  end if;
  if not private.not_an_agent() then
    raise exception 'Removing someone from a cohort is done by a leader, on humanshaped.org.';
  end if;
  if not private.teaches(c) then
    raise exception 'Only a leader of this cohort can remove someone from it.';
  end if;
  if u = auth.uid() then
    raise exception 'To leave a cohort yourself, use Leave this cohort.';
  end if;
  if exists (select 1 from public.cohort_teachers where cohort_id = c and user_id = u) then
    raise exception 'A leader is removed as a leader first, in People.';
  end if;
  if not exists (select 1 from public.enrollments where cohort_id = c and user_id = u and status <> 'left') then
    raise exception 'That person is not in this cohort.';
  end if;
  counts := private.forget_member(c, u);
  -- someone who came in by the call's link would otherwise still read the cohort
  delete from public.call_guests where cohort_id = c and user_id = u;
  return counts;
end;
$$;
revoke all on function public.remove_member(uuid, uuid) from public, anon;
grant execute on function public.remove_member(uuid, uuid) to authenticated;
