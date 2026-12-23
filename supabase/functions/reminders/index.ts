// reminders: what Supabase Cron asks for every ten minutes. GitHub does
// the sending: the app comments on an issue in each person's own private
// repository, and GitHub emails them (research/notes/notifications-notes.md,
// where the test of that is written down). Comments cannot be private in a
// shared repository, which is why each person has their own.
//
// Each run: put right anyone whose invitation was accepted without the hub
// hearing, then for each person say what is new at once, and what is open
// once a day. Everything is read again here, so finished work is never
// mentioned. Words and timing are in assets/reminders-lib.js.
//
// Who may call: the x-reminders-key header. Send { dry: true } to see every
// message without sending, and { only: '<slug>' } for one cohort.
// Secrets: REMINDERS_KEY, GITHUB_APP_ID, GITHUB_APP_PRIVATE_KEY,
// GITHUB_APP_INSTALLATION_ID. Deploy with tools/deploy-reminders.sh.

import { createClient } from 'npm:@supabase/supabase-js@2.121.0';
import { createAppAuth } from 'npm:@octokit/auth-app@7.2.2';
import './reminders-lib.js';
import { collaboratorRequest, repoName, wantedRole } from './plan.js';
import { failure, givenUp, pick, waiting } from '../_shared/retry.js';
import { runCleanup } from '../_shared/cleanup.js';

// deno-lint-ignore no-explicit-any
const R = (globalThis as any).ReminderLib;
const ORG = 'humanshaped';
const json = { 'Content-Type': 'application/json' };
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: json });
const pause = () => new Promise((f) => setTimeout(f, 1100));

function sameKey(a: string, b: string) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply(405, { message: 'Use POST.' });
  const key = Deno.env.get('REMINDERS_KEY') || '';
  if (!key || !sameKey(req.headers.get('x-reminders-key') || '', key)) return reply(401, { message: 'No.' });
  const input = await req.json().catch(() => ({}));
  const dry = !!input.dry, now = new Date();

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const token = await appToken();
  if (!token) return reply(503, { message: 'The GitHub App is not set up.' });
  const gh = github(token);
  // What leaving and deleting left to do; a failure here never stops the reminders.
  const cleanup = dry ? null : await runCleanup({ db, gh, now }).catch((e) => ({ failed: [(e as Error).message] }));

  let cq = db.from('cohorts').select('id, slug, title, schedule, time_zone, github_repo, details').in('status', ['open', 'running']).not('github_repo', 'is', null);
  if (input.only) cq = cq.eq('slug', input.only);
  const cohorts = (await cq).data || [];
  const ids = cohorts.map((c) => c.id);
  if (!ids.length) {
    // A survey can still be open after its cohort has finished (below).
    const any = await db.from('surveys').select('id', { count: 'exact', head: true }).not('sent_at', 'is', null).gt('closes_at', now.toISOString());
    if (!any.count) return reply(200, { sent: [], note: 'No cohorts.', cleanup });
  }

  const [members, leaders, threads, stops, sessions, access, roles, feedback, calendars] = await Promise.all([
    db.from('enrollments').select('cohort_id, user_id, status, profiles(github_login, display_name)').in('cohort_id', ids).neq('status', 'left'),
    db.from('cohort_teachers').select('cohort_id, user_id, profiles(github_login, display_name)').in('cohort_id', ids),
    db.from('reminder_threads').select('*').in('cohort_id', ids),
    db.from('reminder_choices').select('user_id').eq('stopped', true),
    db.from('sessions').select('cohort_id, number, starts_at').in('cohort_id', ids).gt('starts_at', now.toISOString()).order('starts_at'),
    db.from('github_access').select('cohort_id, user_id').in('cohort_id', ids).eq('state', 'invited'),
    db.from('repo_roles').select('cohort_id, user_id, role').in('cohort_id', ids),
    db.rpc('reminder_leader_items'),
    db.rpc('reminder_calendar_due'),
  ]);
  const bad = [members, leaders, threads, stops, sessions, access, roles, feedback, calendars].find((r) => r.error);
  if (bad) return reply(500, { message: bad.error!.message });

  const problems: string[] = [], repaired: string[] = [], sent: unknown[] = [];
  const login = (p: unknown) => (p as { github_login?: string } | null)?.github_login || '';

  // An item that failed waits, then is given up on and listed (_shared/retry.js).
  const failedRows = await db.from('job_failures').select('*').eq('job', 'reminders');
  if (failedRows.error) return reply(500, { message: failedRows.error.message });
  // deno-lint-ignore no-explicit-any
  const failures = new Map<string, any>(failedRows.data.map((r: { item: string }) => [r.item, r]));
  // Joining the organization reopens a delivery that failed before it.
  const joinedRows = await db.from('github_access').select('user_id, updated_at').in('cohort_id', ids).eq('state', 'member');
  const joined = new Map<string, number>();
  for (const j of joinedRows.data || []) joined.set(j.user_id, Math.max(joined.get(j.user_id) || 0, Date.parse(j.updated_at)));
  const skip = (item: string) => {
    const row = failures.get(item);
    const uid = item.startsWith('deliver:') ? item.split(':')[1] : '';
    if (row && uid && (joined.get(uid) || 0) > Date.parse(row.failed_at)) return false;
    return waiting(row, now);
  };
  const failed = async (item: string, reason: string) => {
    problems.push(`${item}: ${reason}`);
    if (dry) return;
    const row = failure(failures.get(item), 'reminders', item, reason, now);
    failures.set(item, row);
    await db.from('job_failures').upsert(row);
  };
  const cleared = async (prefix: string) => {
    const gone = [...failures.keys()].filter((k) => k === prefix || k.startsWith(prefix + ':'));
    if (!gone.length || dry) return;
    for (const k of gone) failures.delete(k);
    await db.from('job_failures').delete().eq('job', 'reminders').in('item', gone);
  };

  // An invitation accepted without the hub hearing: GitHub is the truth.
  for (const a of access.data!) {
    const roleItem = `role:${a.user_id}:${a.cohort_id}`;
    if (skip(roleItem)) continue;
    const m = members.data!.find((x) => x.user_id === a.user_id && x.cohort_id === a.cohort_id);
    const l = (leaders.data!.find((x) => x.user_id === a.user_id && x.cohort_id === a.cohort_id));
    const who = login((m || l)?.profiles);
    if (!who || !(await isMember(gh, who))) continue;
    repaired.push(who);
    if (dry) continue;
    const cohort = cohorts.find((c) => c.id === a.cohort_id)!;
    const chosen = roles.data!.find((r) => r.user_id === a.user_id && r.cohort_id === a.cohort_id)?.role;
    const want = wantedRole({ teaches: !!l, enrolled: !!m, chosen });
    const q = collaboratorRequest(repoName(cohort), who, want);
    const r = await gh(q.method, q.path, q.body);
    if (r.status >= 300) { await failed(roleItem, `role ${r.status}`); continue; }
    // Joined since: deliveries that failed because they were not a member may go now.
    await cleared(roleItem);
    await cleared(`deliver:${a.user_id}`);
    await db.from('github_access').update({ state: 'member', detail: null, repo_role: want, updated_at: now.toISOString() }).eq('cohort_id', a.cohort_id).eq('user_id', a.user_id);
  }

  // Read after the repair, so a mended invitation is not mentioned.
  const open = await db.rpc('reminder_open_items');
  if (open.error) return reply(500, { message: open.error.message });
  const seen = (threads.data!).map((t) => Date.parse(t.events_seen_at));
  const since = new Date(seen.length ? Math.min(...seen) : now.getTime() - 3600000).toISOString();
  const events = await db.rpc('reminder_events', { since });
  if (events.error) return reply(500, { message: events.error.message });
  const stopped = new Set(stops.data!.map((s) => s.user_id));

  for (const c of cohorts) {
    if (c.details?.reminders === 'off') continue;
    const next = sessions.data!.find((s) => s.cohort_id === c.id) || null;
    const common = { slug: c.slug, schedule: c.schedule, zone: c.time_zone, nextStart: next?.starts_at || null, nextNumber: next?.number ?? null };
    const itemsOf = (uid: string) => open.data.filter((o: { user_id: string; cohort_id: string }) => o.user_id === uid && o.cohort_id === c.id);
    const thread = (uid: string) => threads.data!.find((t) => t.user_id === uid && t.cohort_id === c.id) || null;
    const fresh = (uid: string) => {
      const t = thread(uid);
      const from = t ? Date.parse(t.events_seen_at) : now.getTime();
      return events.data.filter((e: { user_id: string; cohort_id: string; at: string }) => e.user_id === uid && e.cohort_id === c.id && Date.parse(e.at) > from);
    };
    const repoIssues = (await gh('GET', `/repos/${c.github_repo}/issues?state=open&per_page=10`)).body;
    const issues = (Array.isArray(repoIssues) ? repoIssues : []).filter((i: { pull_request?: unknown }) => !i.pull_request);
    const waiting = feedback.data.find((f: { cohort_id: string }) => f.cohort_id === c.id)?.waiting || 0;

    const send = async (uid: string, who: string, due: boolean, body: string | null) => {
      if (!body) return;
      const item = `deliver:${uid}:${c.id}`;
      if (skip(item)) return;
      if (dry) { sent.push({ to: who, cohort: c.slug, digest: due, body }); return; }
      const why = await deliver(db, gh, uid, who, c, thread(uid), body, due, now);
      if (why) await failed(item, why);
      else { sent.push({ to: who, cohort: c.slug, digest: due }); await cleared(item); }
      await pause();
    };

    for (const m of members.data!.filter((x) => x.cohort_id === c.id)) {
      if (stopped.has(m.user_id)) continue;
      const who = login(m.profiles);
      if (!who) continue;
      const items = itemsOf(m.user_id), news = fresh(m.user_id), t = thread(m.user_id);
      const due = R.digestDue({ now, zone: c.time_zone, lastOn: t?.last_digest_on || null, nextStart: common.nextStart, hasItems: items.length > 0 });
      if (!due && !news.length) continue;
      await send(m.user_id, who, due, R.learnerMessage({ ...common, login: who, items: due ? items : [], events: news }));
    }

    const people = members.data!.filter((x) => x.cohort_id === c.id).map((m) => ({
      name: (m.profiles as { display_name?: string } | null)?.display_name || login(m.profiles),
      items: itemsOf(m.user_id),
    })).filter((p) => p.items.length);
    for (const l of leaders.data!.filter((x) => x.cohort_id === c.id)) {
      if (stopped.has(l.user_id)) continue;
      const who = login(l.profiles);
      if (!who) continue;
      const news = fresh(l.user_id), t = thread(l.user_id);
      const cal = calendars.data.find((x: { cohort_id: string; owner: string | null; due: number }) => x.cohort_id === c.id && x.due > 0 && (!x.owner || x.owner === l.user_id));
      const due = R.digestDue({ now, zone: c.time_zone, lastOn: t?.last_digest_on || null, nextStart: common.nextStart, hasItems: people.length > 0 || issues.length > 0 || waiting > 0 || !!cal });
      if (!due && !news.length) continue;
      await send(l.user_id, who, due, R.leaderMessage({ ...common, login: who, events: news, people: due ? people : [], issues: due ? issues : [], feedback: due ? waiting : 0, calendar: due && !!cal }));
    }
  }
  // The people named below: profiles hang off auth.users, so they are read apart.
  const names = new Map<string, { display_name?: string; github_login?: string }>();
  const nameOf = async (list: string[]) => {
    const want = [...new Set(list)].filter((x) => x && !names.has(x));
    if (!want.length) return;
    const got = await db.from('profiles').select('id, display_name, github_login').in('id', want);
    for (const p of got.data || []) names.set(p.id, p);
  };

  // Announcements whose time has come, as issues in the cohort repository,
  // so GitHub carries them to everyone watching it.
  const posted: unknown[] = [];
  const dueRows = await db.from('cohort_announcements').select('*').in('cohort_id', ids).is('sent_at', null).lte('send_at', now.toISOString()).order('send_at');
  const due = pick(dueRows.data, failures, (a: { id: string }) => `announce:${a.id}`, now, 10);
  await nameOf(due.map((a) => a.author_id));
  for (const a of due) {
    const c = cohorts.find((x) => x.id === a.cohort_id)!;
    const ap = names.get(a.author_id);
    const author = ap?.display_name || ap?.github_login || 'A leader';
    const body = R.announcementBody({ body: a.body, author, cohort: c.title, slug: c.slug });
    if (dry) { posted.push({ cohort: c.slug, title: a.title }); continue; }
    // Claimed before posting, so a save that fails afterwards cannot make
    // the next run post it again.
    const claim = await db.from('cohort_announcements').update({ sent_at: now.toISOString() }).eq('id', a.id).is('sent_at', null).select('id');
    if (claim.error || !claim.data?.length) { if (claim.error) problems.push(`announce ${a.id}: ${claim.error.message}`); continue; }
    const made = await gh('POST', `/repos/${c.github_repo}/issues`, { title: a.title, body });
    if (made.status >= 300) {
      const item = `announce:${a.id}`;
      await failed(item, `GitHub said ${made.status}`);
      const row = failures.get(item);
      await db.from('cohort_announcements').update({ sent_at: null, problem: givenUp(row) ? `GitHub said ${made.status}; not tried again after ${row.tries} tries` : `GitHub said ${made.status}; tried ${row.tries} times` }).eq('id', a.id);
      continue;
    }
    // Pinned when GitHub allows it; an unpinned issue still reaches everyone.
    await gh('POST', '/graphql', { query: 'mutation($id:ID!){pinIssue(input:{issueId:$id}){issue{id}}}', variables: { id: made.body.node_id } });
    await db.from('cohort_announcements').update({ issue_url: made.body.html_url, problem: null }).eq('id', a.id);
    posted.push({ cohort: c.slug, title: a.title });
    await pause();
  }

  // Feedback a leader shared, into each learner's own thread. Someone who
  // stopped reminders still reads it on the session page.
  const given: unknown[] = [];
  const fbRows = await db.from('moment_feedback').select('*, sessions(number)').in('cohort_id', ids).not('shared_at', 'is', null).is('delivered_at', null).order('shared_at');
  const fb = (fbRows.data || []).filter((f: { learner_id: string; cohort_id: string }) => !skip(`deliver:${f.learner_id}:${f.cohort_id}`)).slice(0, 50);
  const freshThreads = (await db.from('reminder_threads').select('*').in('cohort_id', ids)).data || [];
  await nameOf(fb.flatMap((f) => [f.author_id, f.learner_id]));
  for (const f of fb) {
    const c = cohorts.find((x) => x.id === f.cohort_id)!;
    const who = names.get(f.learner_id)?.github_login || '';
    const au = names.get(f.author_id);
    if (stopped.has(f.learner_id) || !who) {
      if (!dry && !f.problem) await db.from('moment_feedback').update({ problem: who ? 'Reminders are off, so it is on the session page only.' : 'No GitHub account yet.' }).eq('id', f.id);
      continue;
    }
    const body = R.feedbackMessage({ author: au?.display_name || au?.github_login, number: f.sessions?.number, schedule: c.schedule, at: f.at_s, body: f.body, outcome: f.outcome, slug: c.slug, moment: f.moment });
    if (dry) { given.push({ to: who, cohort: c.slug }); continue; }
    const t = freshThreads.find((x) => x.user_id === f.learner_id && x.cohort_id === c.id) || null;
    const item = `deliver:${f.learner_id}:${c.id}`;
    const claim = await db.from('moment_feedback').update({ delivered_at: now.toISOString() }).eq('id', f.id).is('delivered_at', null).select('id');
    if (claim.error || !claim.data?.length) { if (claim.error) problems.push(`feedback ${f.id}: ${claim.error.message}`); continue; }
    const why = await deliver(db, gh, f.learner_id, who, c, t, body, false, now);
    if (why) {
      await db.from('moment_feedback').update({ delivered_at: null }).eq('id', f.id);
      await failed(item, why);
    } else {
      await cleared(item);
      await db.from('moment_feedback').update({ problem: null }).eq('id', f.id);
      given.push({ to: who, cohort: c.slug });
      if (!t) freshThreads.push(...((await db.from('reminder_threads').select('*').eq('user_id', f.learner_id).eq('cohort_id', c.id)).data || []));
    }
    await pause();
  }
  // The end-of-cohort survey (migration 20261209070000): nothing until a
  // leader presses Send, then a notice, and a reminder on days 2 and 5, each
  // only to a member who has not answered, into their own thread. Its cohort
  // may have finished, so it is read apart from the cohorts above.
  const surveyed: unknown[] = [];
  const openSurveys = await db.from('surveys').select('id, cohort_id, title, sent_at, closes_at, cohorts(id, slug, title, time_zone)')
    .not('sent_at', 'is', null).gt('closes_at', now.toISOString());
  if (openSurveys.error) problems.push(`surveys: ${openSurveys.error.message}`);
  for (const s of openSurveys.data || []) {
    // deno-lint-ignore no-explicit-any
    const c = s.cohorts as any;
    if (!c || (input.only && c.slug !== input.only)) continue;
    const [svMembers, svAnswered, svNotices, svLeaders, svThreads] = await Promise.all([
      db.from('enrollments').select('user_id, role, profiles(github_login)').eq('cohort_id', c.id).neq('status', 'left'),
      db.from('survey_answers').select('user_id').eq('survey_id', s.id),
      db.from('survey_notices').select('user_id, stage').eq('survey_id', s.id),
      db.from('cohort_teachers').select('user_id').eq('cohort_id', c.id),
      db.from('reminder_threads').select('*').eq('cohort_id', c.id),
    ]);
    const svBad = [svMembers, svAnswered, svNotices, svLeaders, svThreads].find((r) => r.error);
    if (svBad) { problems.push(`survey ${s.id}: ${svBad.error!.message}`); continue; }
    const answered = new Set(svAnswered.data!.map((a) => a.user_id));
    const leads = new Set(svLeaders.data!.map((l) => l.user_id));
    const lastOf = new Map(svNotices.data!.map((n) => [n.user_id, n.stage]));
    for (const m of svMembers.data!) {
      if (answered.has(m.user_id) || leads.has(m.user_id) || stopped.has(m.user_id)) continue;
      const who = login(m.profiles);
      const stage = R.surveyDue({ sentAt: s.sent_at, closesAt: s.closes_at, now, last: lastOf.get(m.user_id) ?? null });
      if (!who || stage == null) continue;
      const item = `deliver:${m.user_id}:${c.id}`;
      if (skip(item)) continue;
      const body = R.surveyMessage({ login: who, id: s.id, title: s.title, closesAt: s.closes_at, zone: c.time_zone, stage });
      if (dry) { surveyed.push({ to: who, cohort: c.slug, stage, body }); continue; }
      const t = svThreads.data!.find((x) => x.user_id === m.user_id) || null;
      const claim = await db.from('survey_notices').upsert({ survey_id: s.id, user_id: m.user_id, stage, sent_at: now.toISOString() });
      if (claim.error) { problems.push(`survey ${s.id}: ${claim.error.message}`); continue; }
      const why = await deliver(db, gh, m.user_id, who, c, t, body, false, now);
      if (why) {
        const before = lastOf.get(m.user_id);
        const notice = db.from('survey_notices');
        await (before == null
          ? notice.delete().eq('survey_id', s.id).eq('user_id', m.user_id)
          : notice.update({ stage: before }).eq('survey_id', s.id).eq('user_id', m.user_id));
        await failed(item, why);
        continue;
      }
      await cleared(item);
      surveyed.push({ to: who, cohort: c.slug, stage });
      await pause();
    }
  }

  const stopped_trying = [...failures.values()].filter(givenUp).map((r) => `${r.item}: ${r.reason}`);
  return reply(problems.length ? 207 : 200, { dry, repaired, sent, posted, given, surveyed, problems, stopped_trying, cleanup });
});

// deno-lint-ignore no-explicit-any
type GH = (method: string, path: string, body?: unknown) => Promise<{ status: number; body: any }>;

async function isMember(gh: GH, who: string) {
  return (await gh('GET', `/orgs/${ORG}/members/${encodeURIComponent(who)}`)).status === 204;
}

// One message into the person's own thread, making the repository and
// issue the first time. Only an organization member is added: adding
// anyone else would send them a second invitation. Returns null when it
// went, or why it did not.
// deno-lint-ignore no-explicit-any
async function deliver(db: any, gh: GH, uid: string, who: string, c: { id: string; title: string }, t: any, body: string, due: boolean, now: Date): Promise<string | null> {
  const stamp: Record<string, string> = { events_seen_at: now.toISOString() };
  if (due) stamp.last_digest_on = R.localDay(now, (c as unknown as { time_zone: string }).time_zone);
  if (t) {
    // Stamped before posting: if the database will not take it, nothing is
    // posted, rather than the same message every ten minutes.
    const mine = () => db.from('reminder_threads');
    const claim = await mine().update(stamp).eq('user_id', uid).eq('cohort_id', c.id);
    if (claim.error) return `${who}: ${claim.error.message}`;
    const r = await gh('POST', `/repos/${ORG}/${t.repo}/issues/${t.issue_number}/comments`, { body });
    if (r.status >= 300) {
      await mine().update({ events_seen_at: t.events_seen_at, last_digest_on: t.last_digest_on }).eq('user_id', uid).eq('cohort_id', c.id);
      return `${who}: comment ${r.status}`;
    }
    return null;
  }
  if (!(await isMember(gh, who))) return `${who}: not an organization member`;
  const repo = R.repoFor(who);
  const made = await gh('POST', `/orgs/${ORG}/repos`, { name: repo, private: true, has_issues: true, has_wiki: false, has_projects: false, description: `Reminders for ${who} from Human Shaped. Only you and the organization's owners can see this.` });
  if (made.status >= 300 && made.status !== 422) return `${who}: repository ${made.status}`;
  const add = await gh('PUT', `/repos/${ORG}/${repo}/collaborators/${encodeURIComponent(who)}`, { permission: 'triage' });
  if (add.status >= 300) return `${who}: access ${add.status}`;
  // A thread made before but never saved is used again, not made twice.
  const title = R.issueTitle(c.title);
  const open = await gh('GET', `/repos/${ORG}/${repo}/issues?state=open&per_page=50`);
  const found = Array.isArray(open.body) ? open.body.find((i: { title: string }) => i.title === title) : null;
  const issue = found
    ? { status: (await gh('POST', `/repos/${ORG}/${repo}/issues/${found.number}/comments`, { body })).status, body: found }
    : await gh('POST', `/repos/${ORG}/${repo}/issues`, { title, body });
  if (issue.status >= 300) return `${who}: issue ${issue.status}`;
  const saved = await db.from('reminder_threads').insert({ user_id: uid, cohort_id: c.id, repo, issue_number: issue.body.number, ...stamp });
  if (saved.error) return `${who}: ${saved.error.message}`;
  return null;
}

function github(token: string): GH {
  return async (method, path, body) => {
    const res = await fetch('https://api.github.com' + path, {
      method,
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'humanshaped-reminders', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, body: res.status === 204 ? null : await res.json().catch(() => null) };
  };
}

async function appToken(): Promise<string | null> {
  try {
    const auth = createAppAuth({ appId: Deno.env.get('GITHUB_APP_ID')!, privateKey: Deno.env.get('GITHUB_APP_PRIVATE_KEY')!, installationId: Number(Deno.env.get('GITHUB_APP_INSTALLATION_ID')) });
    return (await auth({ type: 'installation' })).token;
  } catch (err) {
    console.error('reminders: GitHub App auth failed:', (err as Error).message);
    return null;
  }
}
