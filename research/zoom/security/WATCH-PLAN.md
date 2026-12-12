# The watch: weekly scans, backups, and incident alerts (plan, December 12, 2026)

Ben's decisions: one administrator, so the system must make that workable;
free Supabase plan, so a weekly export to Drive; scans weekly on the `site`
branch; alerts and the schedule run from a Cloudflare Worker on a timer ($0).

Found today: CodeQL (site) has run only on pushes, never on its cron line,
because GitHub starts scheduled workflows only from the default branch
(`main`, the shared template). `gh run list` shows push events only. So a
Worker on a timer, not a workflow `schedule:`, is the weekly clock.

## Built December 12, 2026 (changed from the plan: a Supabase Edge Function and Supabase Cron, not a Cloudflare Worker, because Cron and the GitHub App credentials already exist there, so no new token is needed)

Function `watch`, deployed with `tools/deploy-watch.sh`; migration `20261212160000_watch.sql` makes the private `backups` bucket and the Monday 9:00 AM Pacific Cron job; alerts open issues in the private repository humanshaped/watch-log. Logic and tests: `assets/watch-lib.js`, `tools/test/watch-lib.test.mjs`. Read back live: alert test opened and closed issue 1; scan checked 315 packages, none with a known vulnerability; export wrote 79 tables (431 KB) to `db-2026-12-12.json.gz`. Not built: the Drive copy.

## Original parts

1. **Worker `humanshaped-watch`** (`tools/watch/`), cron Monday 9:00 AM Pacific.
2. **Scan**: reads `tools/credential/package-lock.json` and
   `tools/board/package-lock.json` from the `site` branch and asks OSV
   (api.osv.dev, free) about each pinned package; also starts the CodeQL
   workflow on `site` through GitHub's dispatch API.
3. **Backup**: calls a new Edge Function `backup` (guarded by a shared secret;
   the service-role key never leaves Supabase) that returns every table as
   JSON; the Worker saves a dated file to a private Drive folder and keeps the
   last 8.
4. **Alert**: on any finding or failure, opens a GitHub issue titled
   "Watch: ..." in the repository (GitHub emails Ben; the issue is the incident
   record A3 asks for), and writes the run's result to a KV key the support
   page can't see.
5. **Runbook**: A3 gets one paragraph naming this system as the backup for
   "if Ben cannot be reached": the alert waits as an issue, and the backup is
   already in Drive.

## What needs Ben's own hands (passkey or consent)

- A GitHub fine-grained token, repository-only, Issues write and Actions
  write, made in his signed-in GitHub.
- Google consent for the Drive folder (drive.file), once.
- Deploy of the Edge Function and Worker: Claude does it with tools/cf.sh and
  tools/deploy-mcp.sh once the two items above are in the Keychain.
