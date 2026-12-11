-- Z14b, December 11, 2026: Supabase's security advisor listed 17 owner-run
-- functions callable without signing in. Five of them (the exchange's list
-- for a cohort, and posting, reacting, removing, and starting an exchange)
-- are only ever called after the page has found a session, and each refuses
-- or returns nothing for anyone not in the cohort. Taking away the
-- anonymous door changes no signed-in behavior. To undo: grant execute on
-- each to anon.
revoke execute on function public.cohort_exchanges(uuid) from public, anon;
revoke execute on function public.add_exchange_post(text, text, text, text, integer, text, uuid) from public, anon;
revoke execute on function public.react_to_exchange_post(uuid, text, boolean) from public, anon;
revoke execute on function public.remove_exchange_post(uuid) from public, anon;
revoke execute on function public.start_exchange(text, uuid, text, text, text, integer, text, boolean) from public, anon;
grant execute on function public.cohort_exchanges(uuid) to authenticated;
grant execute on function public.add_exchange_post(text, text, text, text, integer, text, uuid) to authenticated;
grant execute on function public.react_to_exchange_post(uuid, text, boolean) to authenticated;
grant execute on function public.remove_exchange_post(uuid) to authenticated;
grant execute on function public.start_exchange(text, uuid, text, text, text, integer, text, boolean) to authenticated;
