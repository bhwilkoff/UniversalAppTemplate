import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const L = require('../../assets/delete-lib.js');
const plain = (x) => JSON.parse(JSON.stringify(x));
const src = readFileSync(new URL('../../assets/delete-flow.js', import.meta.url), 'utf8');

// A database that records every call and answers as the migration does:
// deletion_preview refuses anyone who may not delete.
function setup({ may = true, repo = null, status = 'running', archiveFails = false, confirmYes = true } = {}) {
  const calls = [];
  const win = { DeleteLib: L, UI: { confirm: (w) => { calls.push(['confirm', w.title, w.body]); return Promise.resolve(confirmYes); } },
    DeckPictures: { forgetCohort: () => { calls.push(['pictures']); return Promise.resolve(0); } }, HS: { forgetRoles: () => calls.push(['roles']) } };
  const db = {
    rpc(fn, args) {
      calls.push(['rpc', fn, args]);
      if (fn === 'deletion_preview') return Promise.resolve(may ? { data: { kind: args.kind, sessions: 1, people: 2 } } : { error: { message: 'You cannot delete that.' } });
      return Promise.resolve({ data: { kind: 'x' } });
    },
    from(t) {
      const q = {
        select() { return q; }, eq() { return q; },
        maybeSingle() { return Promise.resolve({ data: t === 'cohorts' ? { github_repo: repo, status } : null }); },
        update(v) { calls.push(['update', t, v]); return { eq: () => Promise.resolve({}) }; },
        then(f) { return Promise.resolve({ data: [] }).then(f); }
      };
      return q;
    },
    storage: { from: () => ({ list: () => Promise.resolve({ data: [] }), remove: () => Promise.resolve({}) }) },
    functions: { invoke: (n, o) => { calls.push(['invoke', n, o.body.action]); return Promise.resolve(archiveFails ? { error: {} } : {}); } }
  };
  vm.runInNewContext(src, { window: win, Promise, setTimeout });
  return { F: win.DeleteFlow, db, calls };
}

test('the confirm is built from the database counts, and nothing runs when it is declined', async () => {
  const { F, db, calls } = setup({ confirmYes: false });
  assert.equal(await F.ask(db, 'cohort', 'c1', '(delete me) Test'), false);
  assert.equal(calls[0][0], 'rpc'); assert.equal(calls[0][1], 'deletion_preview');
  const c = calls.find((x) => x[0] === 'confirm');
  assert.equal(c[1], 'Delete (delete me) Test?');
  assert.match(c[2], /Includes the work of 2 people\./);
  assert.ok(!calls.some((x) => x[0] === 'rpc' && /^delete_/.test(x[1])));
});

test('someone who may not delete it is refused before anything is touched', async () => {
  const { F, db, calls } = setup({ may: false, repo: 'humanshaped/x' });
  await assert.rejects(F.run(db, 'cohort', 'c1'), (e) => e.message === 'You cannot delete that.');
  assert.deepEqual(calls.map((x) => x[0] + ':' + (x[1] || '')), ['rpc:deletion_preview']);
});

test('a cohort with a repository is archived, never deleted, before its rows go', async () => {
  const { F, db, calls } = setup({ repo: 'humanshaped/x' });
  const r = await F.run(db, 'cohort', 'c1');
  const names = calls.map((x) => x[0] + ':' + (x[1] || ''));
  assert.ok(names.indexOf('invoke:cohort-access') > -1 && names.indexOf('invoke:cohort-access') < names.indexOf('rpc:delete_cohort'));
  assert.deepEqual(plain(calls.find((x) => x[0] === 'invoke')), ['invoke', 'cohort-access', 'archive']);
  assert.deepEqual(plain(calls.find((x) => x[0] === 'update')), ['update', 'cohorts', { status: 'finished' }]);
  assert.deepEqual(plain(calls.find((x) => x[1] === 'delete_cohort')[2]), { c: 'c1' });
  assert.ok(names.includes('pictures:'));
  assert.equal(r.note, null);
});

test('when GitHub does not archive it the cohort still goes, and the leader is told', async () => {
  const { F, db } = setup({ repo: 'humanshaped/x', archiveFails: true });
  const r = await F.run(db, 'cohort', 'c1');
  assert.equal(r.note, 'The repository was not archived.');
});

test('a cohort with no repository is not archived, and a session never is', async () => {
  const a = setup();
  await a.F.run(a.db, 'cohort', 'c1');
  assert.ok(!a.calls.some((x) => x[0] === 'invoke'));
  const b = setup({ repo: 'humanshaped/x' });
  await b.F.run(b.db, 'session', 's1');
  assert.ok(!b.calls.some((x) => x[0] === 'invoke' || x[0] === 'update'));
  assert.deepEqual(plain(b.calls.find((x) => x[1] === 'delete_session')[2]), { s: 's1' });
});

test('each kind calls its own function with its own argument', async () => {
  for (const [kind, fn, arg] of [['survey', 'delete_survey', 's'], ['poll', 'delete_time_poll', 'p'], ['exchange', 'delete_exchange', 'e']]) {
    const { F, db, calls } = setup();
    await F.run(db, kind, 'id1');
    assert.deepEqual(plain(calls.find((x) => x[1] === fn)[2]), { [arg]: 'id1' }, kind);
  }
});
