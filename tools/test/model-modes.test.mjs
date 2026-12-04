import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const M = createRequire(import.meta.url)('../../assets/model-modes.js');

const URL4 = 'https://ideasatplay.org/play/praise-or-yell-5ad08e?v=4';

test('an older part that says only together is read as one of the three uses', () => {
  assert.equal(M.useOf({ together: true }), 'together');
  assert.equal(M.useOf({ together: false }), 'own');
  assert.equal(M.useOf({}), 'own');
  assert.equal(M.useOf(null), 'own');
  assert.equal(M.useOf({ use: 'lead', together: true }), 'lead');
  assert.equal(M.useOf({ use: 'mine', together: true }), 'together');
});

test('when the leader shows it, only the leader sends, and every other stage follows, locked', () => {
  assert.deepEqual(M.roleOf('lead', true), { send: true, follow: false, lock: false, save: false });
  assert.deepEqual(M.roleOf('lead', false), { send: false, follow: true, lock: true, save: false });
  assert.deepEqual(M.roleOf('together', false), { send: true, follow: true, lock: false, save: false });
  assert.deepEqual(M.roleOf('own', true), { send: false, follow: false, lock: false, save: true });
});

test('a follower takes each new state once, without anyone’s text size or typing marks', () => {
  const follower = M.roleOf('lead', false);
  const m = { state: JSON.stringify({ step: 2, scale: 'projector', typing_ab12: 99, luck: 50 }), seq: 3 };
  assert.equal(M.toFollow(follower, m, 2), '{"step":2,"luck":50}');
  assert.equal(M.toFollow(follower, m, 3), null);
  assert.equal(M.toFollow(M.roleOf('lead', true), m, 2), null);
  assert.equal(M.toFollow(M.roleOf('own', false), m, 2), null);
  assert.equal(M.toFollow(follower, { state: 'not json', seq: 4 }, 3), null);
  assert.equal(M.toFollow(follower, { state: '', seq: 0 }, -1), null);
});

test('a stage sends a change only in a role that sends, and never a change that is only its own text size', () => {
  const lead = M.roleOf('lead', true), watch = M.roleOf('lead', false);
  const s = JSON.stringify({ step: 2, scale: 'laptop' });
  assert.equal(M.toSend(lead, s, null), '{"step":2}');
  assert.equal(M.toSend(lead, JSON.stringify({ step: 2, scale: 'projector' }), '{"step":2}'), null);
  assert.equal(M.toSend(watch, s, null), null);
  assert.equal(M.toSend(M.roleOf('own', true), s, null), null);
});

test('a copy is saved with its model and version, keeps its own text size, and drops typing marks', () => {
  const rec = M.record(URL4, JSON.stringify({ step: 3, scale: 'laptop', typing_x: 1, seed: 296 }), Date.UTC(2026, 11, 3, 20));
  assert.deepEqual(rec, { slug: 'praise-or-yell-5ad08e', v: 4, state: { step: 3, scale: 'laptop', seed: 296 }, updated: '2026-12-03T20:00:00.000Z' });
  assert.equal(M.record('https://example.org/', '{}'), null);
  assert.equal(M.record(URL4, '[1,2]'), null);
  assert.equal(M.record(URL4, JSON.stringify({ x: 'y'.repeat(M.MAX) })), null);
});

test('a saved copy goes back only into the same model at the same version', () => {
  const rec = M.record(URL4, JSON.stringify({ step: 3 }));
  assert.equal(M.restorable(rec, URL4), '{"step":3}');
  assert.equal(M.restorable(rec, 'https://ideasatplay.org/play/praise-or-yell-5ad08e?v=5'), null);
  assert.equal(M.restorable(rec, 'https://ideasatplay.org/play/build-a-binomial-4ac1d0?v=4'), null);
  assert.equal(M.restorable(null, URL4), null);
  assert.equal(M.storeKey(URL4), 'hs-model-copy:praise-or-yell-5ad08e@4');
});

test('the leader reads a count of saved copies and one press to let go or take it back', () => {
  assert.equal(M.savedLine(0), 'No copies saved yet');
  assert.equal(M.savedLine(1), '1 has their own copy saved');
  assert.equal(M.savedLine(5), '5 have their own copy saved');
  assert.deepEqual(M.nextUse('lead'), { label: 'Let everyone try it', use: M.LET_GO_TO });
  assert.deepEqual(M.nextUse('own'), { label: 'Take it back', use: 'lead' });
  assert.deepEqual(M.nextUse('together'), { label: 'Take it back', use: 'lead' });
});

test('every credit names the author, the version, and CC BY 4.0 linked to the license, and a changed copy says so', () => {
  const c = M.credit({ title: 'Praise or Yell?', author: 'Alexis Diamond', url: 'https://ideasatplay.org/artifacts/praise-or-yell-5ad08e' }, URL4, true);
  assert.equal(c.by, ' by Alexis Diamond, version 4, Ideas at Play, ');
  assert.equal(c.license, 'CC BY 4.0');
  assert.equal(c.licenseUrl, 'https://creativecommons.org/licenses/by/4.0/');
  assert.equal(c.changed, ', changed');
  assert.equal(M.credit({ title: 'T', url: 'u' }, URL4, false).changed, '');
});

test('the three uses are named only in ModelModes', () => {
  const files = ['assets/model-picker.js', 'assets/addon-stage.js', 'assets/plan.js', 'assets/cohort-room.js', 'assets/open-room.js', 'assets/addon.js'];
  files.forEach((f) => {
    const src = readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
    ['The leader shows it', 'One model everyone shares', 'A copy for each person', 'Let everyone try it'].forEach((w) => assert.ok(!src.includes(w), f + ' names ' + w));
  });
});

test('a saved copy is counted by the room, and told again after a while, so a restarted room still counts it', () => {
  const room = { on: true, show: 'page', page: { url: URL4, v: 0, use: 'own' }, mcopies: 0 };
  const T = Date.UTC(2026, 11, 3, 21, 40);
  const first = M.countDue(room, URL4, true, null, T);
  assert.deepEqual(first, { key: 'praise-or-yell-5ad08e@4#0', at: T });
  assert.equal(M.countDue(room, URL4, true, first, T + 5000), null, 'not every save');
  assert.ok(M.countDue({ ...room, mcopies: 0 }, URL4, true, first, T + M.RECOUNT_MS), 'a room that forgot its count hears again, same model and version');
  assert.ok(M.countDue({ ...room, page: { ...room.page, v: 1 } }, URL4, true, first, T + 1000), 'a model put up again is counted at once');
  assert.equal(M.countDue(room, URL4, false, null, T), null, 'nothing saved, nothing counted');
  assert.equal(M.countDue({ ...room, mcopies: null }, URL4, true, null, T), null);
  assert.equal(M.countDue({ ...room, page: { ...room.page, use: 'lead' } }, URL4, true, null, T), null);
  assert.equal(M.countDue({ ...room, page: { url: 'https://ideasatplay.org/play/praise-or-yell-5ad08e?v=5', v: 0, use: 'own' } }, URL4, true, null, T), null, 'another version is another model');
  assert.equal(M.countDue(null, URL4, true, null, T), null);
});

test('the picker shows how the model up now is used, else the host’s last pick', () => {
  assert.equal(M.pickerUse({ use: 'lead' }, 'own'), 'lead');
  assert.equal(M.pickerUse({ together: true }, 'lead'), 'together');
  assert.equal(M.pickerUse(null, 'lead'), 'lead');
  assert.equal(M.pickerUse(null, null), 'own');
  assert.equal(M.pickerUse(null, 'mine'), 'own');
  ['assets/cohort-room.js', 'assets/open-room.js'].forEach((f) => {
    const src = readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
    assert.match(src, /ModelPicker\.mount\([^)]*use: /, f + ' tells the picker the use');
  });
});

test('a learner’s copy open on a leader’s stage is locked, and nothing from it is sent, followed, or saved', () => {
  ['lead', 'together', 'own'].forEach((use) => {
    [true, false].forEach((leading) => assert.deepEqual(M.roleOf(use, leading, true), { send: false, follow: false, lock: true, save: false }));
  });
  assert.equal(M.toSend(M.roleOf('own', true, true), '{"step":1}', null), null);
  assert.equal(M.toFollow(M.roleOf('lead', false, true), { state: '{"step":1}', seq: 4 }, 3), null);
  assert.equal(M.theirs('Ana'), 'Ana’s copy.');
  assert.equal(M.theirs(''), 'Someone’s copy.');
});

test('the leader lists the copies a stage can open, by name, and the session page lists every copy', () => {
  const names = { u1: 'zoe', u2: 'Ana', u3: 'Bo' };
  const nameOf = (id) => names[id];
  const rec = (v, step) => ({ slug: 'praise-or-yell-5ad08e', v, state: { step }, updated: '2026-12-03T20:00:00.000Z' });
  const rows = [
    { user_id: 'u1', value: rec(4, 1), updated_at: '2026-12-03T20:01:00Z' },
    { user_id: 'u2', value: rec(4, 2), updated_at: '2026-12-03T20:02:00Z' },
    { user_id: 'u3', value: rec(3, 3), updated_at: '2026-12-03T20:03:00Z' },
    { user_id: 'u4', value: { slug: 'build-a-binomial-4ac1d0', v: 2, state: { n: 1 } }, updated_at: '2026-12-03T20:04:00Z' }
  ];
  const open = M.copies(rows, nameOf, URL4);
  assert.deepEqual(open.map((c) => c.name), ['Ana', 'zoe']);
  assert.equal(M.restorable(open[0].copy, URL4), '{"step":2}');
  assert.equal(open[0].updated, '2026-12-03T20:02:00Z');
  const all = M.copies(rows, nameOf);
  assert.deepEqual(all.map((c) => c.name + ':' + c.slug + '@' + c.v), ['Ana:praise-or-yell-5ad08e@4', 'Bo:praise-or-yell-5ad08e@3', 'Someone:build-a-binomial-4ac1d0@2', 'zoe:praise-or-yell-5ad08e@4']);
  assert.deepEqual(M.copies(rows, nameOf, 'https://example.org/'), []);
  assert.deepEqual(M.copies(null, nameOf, URL4), []);
});
