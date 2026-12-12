-- The weekly watch (research/zoom/security/WATCH-PLAN.md): a private bucket
-- for database exports that only the service role can reach (no policies),
-- and a Monday 9:00 AM Pacific (17:00 UTC) Cron call to the watch function.
insert into storage.buckets (id, name, public) values ('backups', 'backups', false) on conflict (id) do nothing;

select cron.schedule('watch-weekly', '0 17 * * 1', $$
  select net.http_post(
    url := 'https://bifrieqzkihuxfzttgvd.supabase.co/functions/v1/watch',
    headers := jsonb_build_object('Content-Type','application/json','x-reminders-key',(select decrypted_secret from vault.decrypted_secrets where name='reminders_key')),
    body := '{}'::jsonb, timeout_milliseconds := 120000)
$$);
