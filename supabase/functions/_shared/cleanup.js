// Doing what the database wrote down in cleanup_jobs (migration
// 20261226020000): take GitHub access from people who left or deleted
// their account, archive a deleted cohort's repository, and remove its
// files. The reminders function runs it every ten minutes. Each job records
// how it went, waits longer after each failure, and stops after TRIES,
// keeping the reason. Tested in tools/test/cleanup.test.mjs.

export const TRIES = 8;
const ORG = 'humanshaped';
const enc = encodeURIComponent;

export function nextWait(tries) {
  return 10 * 60 * 1000 * Math.pow(2, tries - 1); // ten minutes, doubling: about a day by the eighth
}

const gone = (r) => r.status === 204 || r.status === 404;
const refused = (what, r) => new Error(`${what}: GitHub answered ${r.status} ${String(r.body?.message || '').slice(0, 200)}`.trim());
const must = (r) => { if (r.error) throw new Error(r.error.message); return r.data || []; };

// Whether this login still belongs in the team: they rejoined, lead a cohort
// with it, or (after an account merge) live on under another profile.
async function entitled(db, p) {
  const profiles = must(await db.from('profiles').select('id').eq('github_login', p.login));
  if (!profiles.length) return false;
  if (!p.team) return true;
  const ids = profiles.map((x) => x.id);
  const cohorts = must(await db.from('cohorts').select('id').eq('github_team', p.team)).map((c) => c.id);
  if (!cohorts.length) return false;
  const [enrolled, leading] = await Promise.all([
    db.from('enrollments').select('user_id').in('cohort_id', cohorts).in('user_id', ids).neq('status', 'left'),
    db.from('cohort_teachers').select('user_id').in('cohort_id', cohorts).in('user_id', ids),
  ]);
  return must(enrolled).length > 0 || must(leading).length > 0;
}

async function removeAccess({ db, gh }, p) {
  if (await entitled(db, p)) return;
  if (p.team) {
    const r = await gh('DELETE', `/orgs/${ORG}/teams/${enc(p.team)}/memberships/${enc(p.login)}`);
    if (!gone(r)) throw refused('team', r);
  }
  if (p.repo) {
    const r = await gh('DELETE', `/repos/${ORG}/${enc(String(p.repo).replace(/^humanshaped\//, ''))}/collaborators/${enc(p.login)}`);
    if (!gone(r)) throw refused('repository', r);
  }
  if (p.cohort_id) {
    const who = must(await db.from('profiles').select('id').eq('github_login', p.login)).map((x) => x.id);
    if (who.length) {
      must(await db.from('github_access').update({ state: 'removed', repo_role: null, detail: null })
        .eq('cohort_id', p.cohort_id).in('user_id', who));
    }
  }
}

async function archive({ gh }, p) {
  const r = await gh('PATCH', `/repos/${ORG}/${enc(String(p.repo).replace(/^humanshaped\//, ''))}`, { archived: true });
  // 403 with "archived" is GitHub's answer for one that already is.
  if (r.status === 200 || r.status === 404 || (r.status === 403 && /archived/i.test(r.body?.message || ''))) return;
  throw refused('archive', r);
}

// Storage lists one folder at a time, a page at a time; a row with no id is
// a folder.
const PAGE = 1000;
async function filesUnder(store, prefix) {
  const out = [];
  for (let offset = 0; ; offset += PAGE) {
    const page = must(await store.list(prefix, { limit: PAGE, offset }));
    for (const f of page) {
      const path = `${prefix}/${f.name}`;
      if (f.id) out.push(path);
      else out.push(...await filesUnder(store, path));
    }
    if (page.length < PAGE) return out;
  }
}

async function removeFiles({ db }, p) {
  if (!p.prefix || !p.bucket) throw new Error('no folder named');
  const store = db.storage.from(p.bucket);
  const paths = await filesUnder(store, p.prefix);
  for (let i = 0; i < paths.length; i += 500) must(await store.remove(paths.slice(i, i + 500)));
}

const HOW = { 'github-access': removeAccess, 'github-archive': archive, files: removeFiles };

export async function runCleanup({ db, gh, now = new Date(), limit = 20 }) {
  const due = must(await db.from('cleanup_jobs').select('id, kind, payload, tries')
    .is('done_at', null).lt('tries', TRIES).lte('next_at', now.toISOString()).order('id').limit(limit));
  const out = { done: 0, failed: [], givenUp: [] };
  for (const job of due) {
    try {
      await HOW[job.kind]({ db, gh }, job.payload);
      must(await db.from('cleanup_jobs').update({ done_at: now.toISOString(), last_error: null }).eq('id', job.id));
      out.done += 1;
    } catch (err) {
      const tries = job.tries + 1;
      const reason = String(err?.message || err).slice(0, 500);
      must(await db.from('cleanup_jobs').update({ tries, last_error: reason, next_at: new Date(now.getTime() + nextWait(tries)).toISOString() }).eq('id', job.id));
      (tries >= TRIES ? out.givenUp : out.failed).push(`${job.kind} ${job.id}: ${reason}`);
    }
  }
  return out;
}
