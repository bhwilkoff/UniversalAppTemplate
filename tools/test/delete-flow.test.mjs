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
function setup({ may = true, repo = null, deleteFails = false, confirmYes = true } = {}) {
  const calls = [];
  const win = { DeleteLib: L, UI: { confirm: (w) => { calls.push(['confirm', w.title, w.body]); return Promise.resolve(confirmYes); } },
    HS: { forgetRoles: () => calls.push(['roles']) } };
  const db = {
    rpc(fn, args) {
      calls.push(['rpc', fn, args]);
      if (fn === 'deletion_preview') return Promise.resolve(may ? { data: { kind: args.kind, sessions: 1, people: 2 } } : { error: { message: 'You cannot delete that.' } });
      return Promise.resolve(deleteFails ? { error: { message: 'The network dropped.' } } : { data: { kind: 'x' } });
    },
    from() {
      const q = { select() { return q; }, eq() { return q; }, maybeSingle() { return Promise.resolve({ data: { github_repo: repo } }); } };
      return q;
    }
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

test('someone who may not delete it is refused before anything is asked', async () => {
  const { F, db, calls } = setup({ may: false, repo: 'humanshaped/x' });
  await assert.rejects(F.ask(db, 'cohort', 'c1', 'X'), (e) => e.message === 'You cannot delete that.');
  assert.deepEqual(calls.map((x) => x[0] + ':' + (x[1] || '')), ['rpc:deletion_preview']);
});

test('a deletion that fails has removed, finished, and archived nothing', async () => {
  const { F, db, calls } = setup({ repo: 'humanshaped/x', deleteFails: true });
  await assert.rejects(F.run(db, 'cohort', 'c1'), (e) => e.message === 'The network dropped.');
  assert.deepEqual(calls.map((x) => x[0] + ':' + (x[1] || '')), ['rpc:delete_cohort']);
});

test('deleting is one call, and the server does the rest', async () => {
  const { F, db, calls } = setup({ repo: 'humanshaped/x' });
  await F.run(db, 'cohort', 'c1');
  assert.deepEqual(plain(calls), [['rpc', 'delete_cohort', { c: 'c1' }], ['roles']]);
});

test('each kind calls its own function with its own argument', async () => {
  for (const [kind, fn, arg] of [['survey', 'delete_survey', 's'], ['poll', 'delete_time_poll', 'p'], ['exchange', 'delete_exchange', 'e']]) {
    const { F, db, calls } = setup();
    await F.run(db, kind, 'id1');
    assert.deepEqual(plain(calls.find((x) => x[1] === fn)[2]), { [arg]: 'id1' }, kind);
  }
});
