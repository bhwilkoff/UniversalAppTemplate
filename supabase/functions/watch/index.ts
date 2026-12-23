// watch: what Supabase Cron asks for every Monday. Three jobs, each reported
// on its own: scan the site's dependencies against OSV, export the database
// to a private bucket (keeping the newest eight), and, when anything fails
// or is found, open an issue in humanshaped/watch-log (GitHub emails Ben; the
// issue is the incident record research/zoom/security/A3 asks for).
// Plan: research/zoom/security/WATCH-PLAN.md.
// Who may call: x-reminders-key, the same key Cron already holds.
// Secrets: REMINDERS_KEY, GITHUB_APP_*, SUPABASE_DB_URL (Supabase sets it).
// Deploy with tools/deploy-watch.sh.
import { createClient } from 'npm:@supabase/supabase-js@2.121.0';
import { createAppAuth } from 'npm:@octokit/auth-app@7.2.2';
import postgres from 'npm:postgres@3.4.11';
import './watch-lib.js';

// deno-lint-ignore no-explicit-any
const W = (globalThis as any).WatchLib;
const SITE = 'https://raw.githubusercontent.com/bhwilkoff/UniversalAppTemplate/site/';
const REPO = 'humanshaped/watch-log';
const json = { 'Content-Type': 'application/json' };
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: json });

function sameKey(a: string, b: string) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

async function openIssue(issue: { title: string; body: string }): Promise<string> {
  const auth = createAppAuth({ appId: Deno.env.get('GITHUB_APP_ID')!, privateKey: Deno.env.get('GITHUB_APP_PRIVATE_KEY')!, installationId: Number(Deno.env.get('GITHUB_APP_INSTALLATION_ID')) });
  const token = (await auth({ type: 'installation' })).token;
  const res = await fetch(`https://api.github.com/repos/${REPO}/issues`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'humanshaped-watch', 'Content-Type': 'application/json' },
    body: JSON.stringify(issue),
  });
  if (res.status !== 201) throw new Error('GitHub refused the alert: ' + res.status);
  return (await res.json()).html_url;
}

async function scan(): Promise<{ checked: number; alerts: string[] }> {
  const alerts: string[] = [];
  let checked = 0;
  const lists: [string, unknown[]][] = Object.keys(W.LOOSE).map((set) => [set, W.looseQueries(set)]);
  for (const file of W.LOCKFILES) {
    const res = await fetch(SITE + file);
    if (!res.ok) throw new Error(`${file}: GitHub answered ${res.status}`);
    lists.push([file, W.queriesFromLock(await res.text())]);
  }
  for (const [file, queries] of lists) {
    checked += queries.length;
    for (let i = 0; i < queries.length; i += 500) {
      const part = queries.slice(i, i + 500);
      const osv = await fetch('https://api.osv.dev/v1/querybatch', { method: 'POST', headers: json, body: JSON.stringify({ queries: part }) });
      if (!osv.ok) throw new Error('OSV answered ' + osv.status);
      const found = W.findingsFromOsv(part, (await osv.json()).results);
      if (found.length) alerts.push(await openIssue(W.scanIssue(file, found, new Date().toISOString())));
    }
  }
  return { checked, alerts };
}

async function backup(): Promise<{ file: string; tables: number; bytes: number; removed: number }> {
  const url = Deno.env.get('SUPABASE_DB_URL');
  if (!url) throw new Error('no database address');
  const sql = postgres(url, { max: 1, prepare: false });
  try {
    const tables = await sql`select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by 1`;
    const dump: Record<string, unknown> = { taken: new Date().toISOString() };
    for (const t of tables) dump[t.table_name] = await sql.unsafe(`select * from public."${t.table_name}"`);
    dump['auth.users'] = await sql`select id, email, created_at from auth.users`;
    const gz = new Response(new Blob([JSON.stringify(dump)]).stream().pipeThrough(new CompressionStream('gzip')));
    const bytes = new Uint8Array(await gz.arrayBuffer());
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const name = W.backupName(new Date());
    const up = await db.storage.from('backups').upload(name, bytes, { contentType: 'application/gzip', upsert: true });
    if (up.error) throw new Error(up.error.message);
    const list = await db.storage.from('backups').list('', { limit: 200 });
    const old = W.backupsToDelete((list.data || []).map((f: { name: string }) => f.name));
    if (old.length) await db.storage.from('backups').remove(old);
    return { file: name, tables: tables.length, bytes: bytes.length, removed: old.length };
  } finally { await sql.end(); }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply(405, { message: 'Use POST.' });
  const key = Deno.env.get('REMINDERS_KEY') || '';
  if (!key || !sameKey(req.headers.get('x-reminders-key') || '', key)) return reply(401, { message: 'No.' });
  const body = await req.json().catch(() => ({}));
  const only = body && body.only; // 'scan' | 'backup' | 'alert-test'
  const out: Record<string, unknown> = {};
  const when = new Date().toISOString();
  for (const [task, run] of [['scan', scan], ['backup', backup]] as const) {
    if (only && only !== task) continue;
    try { out[task] = await run(); }
    catch (err) {
      const message = (err as Error).message;
      console.error('watch:', task, message);
      try { out[task] = { failed: message, alert: await openIssue(W.failureIssue(task, message, when)) }; }
      catch (e2) { out[task] = { failed: message, alertFailed: (e2 as Error).message }; }
    }
  }
  if (only === 'alert-test') out.alert = await openIssue({ title: 'Watch: alert test (close me)', body: when + '\n\nThe watch can reach this repository and open an issue.' });
  // A task that failed is a failed request, so the schedule's record shows it.
  const broke = Object.values(out).some((v) => !!v && typeof v === 'object' && 'failed' in v);
  return reply(broke ? 500 : 200, out);
});
