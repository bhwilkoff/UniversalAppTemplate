// A .humanshaped file may carry keys the editor does not own (`runs`,
// PLAN-DESIGN.md, The file); every writer keeps them. These run the real
// save code of assets/plan.js (the file and live sections, cut from the
// page's script) and of the add-on's Save to my Drive against a fake Drive.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
const M = req('../../assets/session-merge.js');
const src = readFileSync(new URL('../../assets/plan.js', import.meta.url), 'utf8');

const KIND = 'human-shaped-session';
const card = (id, body) => ({ id, kind: 'card', title: 'Card', body });
const run = (id, updatedAt, extra = {}) => ({ id, startedAt: '2026-12-04T10:00:00Z', updatedAt, ...extra });
const file = (title, parts, more = {}) => ({ kind: KIND, version: 1, title, length: 60, about: { outcomes: [], before: '', notes: '' }, parts, ...more });
const tick = () => new Promise(r => setImmediate(r));
async function settle() { for (let i = 0; i < 20; i++) await tick(); }

// A Drive holding one file: each save is a new revision.
function fakeDrive(start, who = { displayName: 'Ada' }) {
  const d = { file: structuredClone(start), rev: 1, saves: [], who };
  Object.assign(d, {
    connected: () => true,
    connect: () => Promise.resolve('tok'),
    meta: () => Promise.resolve({ headRevisionId: 'r' + d.rev, lastModifyingUser: d.who }),
    open: () => Promise.resolve(structuredClone(d.file)),
    save: (t, s, id) => { d.file = structuredClone(s); d.rev += 1; d.saves.push(structuredClone(s)); return Promise.resolve(id || 'new'); },
    // Someone else (the add-on's panel, or a co-editor) writes the file.
    write: (f, by) => { d.file = structuredClone(f); d.rev += 1; d.who = by || { displayName: 'Ada' }; }
  });
  return d;
}

// The editor's file and live sections, with the page around them stubbed.
function editor(D, { live = false } = {}) {
  const from = src.indexOf('  // The kinds of part');
  const to = src.indexOf('  // ---- what a part still needs');
  assert.ok(from > 0 && to > from, 'the cut points are still in plan.js');
  const said = [];
  let joined = null;
  const node = () => ({ replaceChildren() {}, appendChild() {}, focus() {}, hidden: false, value: '', querySelectorAll: () => [] });
  const env = {
    window: { SessionMerge: M, SessionLive: live ? { key: () => Promise.resolve('k'), join: o => { joined = o; return { up: () => true, saved() {}, send() {}, want() {}, state() {} }; } } : undefined, addEventListener() {}, crypto: { subtle: {} } },
    crypto: { subtle: {} },
    document: { querySelector: node, activeElement: null },
    location: { search: '?file=abcdefghijklmnop', pathname: '/plan/' },
    history: { replaceState() {} },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    fetch: () => Promise.resolve({ json: () => ({}) }),
    setTimeout: () => 0, clearTimeout() {},
    P: { KIND }, D, U: { say: (b, t) => { if (t) said.push(t); }, status() { return {}; }, button() { return {}; }, el: node },
    el: node, root: node(), draw() {}, tour() {}, refresh() {}, readyCall() {}
  };
  const body = src.slice(from, to) + '\n;var callAfterOpen = false;\nreturn { fromDrive: fromDrive, saveNow: saveNow, whole: whole, plan: function () { return plan; }, busy: function () { return saving; } };';
  const api = new Function(...Object.keys(env), body)(...Object.values(env));
  return Object.assign(api, { said, live: () => joined });
}

test('a run survives a plan save', async () => {
  const D = fakeDrive(file('A', [card('a', 'one')], { runs: [run('r1', '2026-12-04T10:05:00Z')] }));
  const ed = editor(D);
  ed.fromDrive(); await settle();
  ed.plan().parts[0].body = 'ONE';
  ed.saveNow(); await settle();
  assert.equal(D.saves.length, 1);
  assert.equal(D.file.parts[0].body, 'ONE');
  assert.deepEqual(D.file.runs, [run('r1', '2026-12-04T10:05:00Z')]);
});

test('a run survives a merge with a co-editor\'s save', async () => {
  const D = fakeDrive(file('A', [card('a', 'one'), card('b', 'two')]));
  const ed = editor(D);
  ed.fromDrive(); await settle();
  // The panel adds a run and a co-editor changes another part, in one write.
  D.write(file('A', [card('a', 'one'), card('b', 'TWO')], { runs: [run('r1', '2026-12-04T10:05:00Z')] }), { displayName: 'Ada' });
  ed.plan().parts[0].body = 'ONE';
  ed.saveNow(); await settle();
  assert.deepEqual(D.file.parts.map(p => p.body), ['ONE', 'TWO']);
  assert.deepEqual(D.file.runs, [run('r1', '2026-12-04T10:05:00Z')]);
  assert.match(ed.said.join(' '), /Ada saved too/);
});

test('a runs-only change does not trigger the conflict notice', async () => {
  const D = fakeDrive(file('A', [card('a', 'one')], { runs: [run('r1', '2026-12-04T10:05:00Z')] }));
  const ed = editor(D);
  ed.fromDrive(); await settle();
  D.write(file('A', [card('a', 'one')], { runs: [run('r1', '2026-12-04T10:06:00Z', { endedAt: '2026-12-04T10:06:00Z' })] }), { displayName: 'Ada' });
  ed.plan().parts[0].body = 'ONE';
  ed.saveNow(); await settle();
  assert.doesNotMatch(ed.said.join(' '), /saved too|another window/);
  assert.equal(D.file.parts[0].body, 'ONE');
  assert.equal(D.file.runs[0].endedAt, '2026-12-04T10:06:00Z');
});

test('after a co-editor\'s relay save, this tab\'s save still keeps runs written since it read the file', async () => {
  const D = fakeDrive(file('A', [card('a', 'one')]));
  const ed = editor(D, { live: true });
  ed.fromDrive(); await settle();
  // The panel writes a run; then the keeper saves it with the plan and tells us.
  D.write(file('A', [card('a', 'one')], { runs: [run('r1', '2026-12-04T10:05:00Z')] }));
  ed.live().onSaved('r' + D.rev);
  ed.plan().parts[0].body = 'ONE';
  ed.saveNow(); await settle();
  assert.equal(D.file.parts[0].body, 'ONE');
  assert.deepEqual(D.file.runs, [run('r1', '2026-12-04T10:05:00Z')]);
  assert.doesNotMatch(ed.said.join(' '), /saved too|another window/);
});

test('Save to my Drive keeps runs', async () => {
  const D = fakeDrive(file('A', [card('a', 'one')], { runs: [run('r1', '2026-12-04T10:05:00Z')], notes2: 'x' }));
  const id = await M.saveOver(D, 'tok', { kind: KIND, version: 1, title: 'A', parts: [card('a', 'fresh')] }, 'held');
  assert.equal(id, 'held');
  assert.equal(D.file.parts[0].body, 'fresh');
  assert.deepEqual(D.file.runs, [run('r1', '2026-12-04T10:05:00Z')]);
  assert.equal(D.file.notes2, 'x');
  // The add-on's button saves through it.
  const room = readFileSync(new URL('../../assets/open-room.js', import.meta.url), 'utf8');
  assert.match(room, /btn\('Save to my Drive'[\s\S]{0,700}SessionMerge\.saveOver\(D, token, body, held && held\.id\)/);
  for (const page of ['room/index.html', 'addon/index.html']) {
    const html = readFileSync(new URL('../../' + page, import.meta.url), 'utf8');
    assert.ok(html.indexOf('/assets/session-merge.js') > 0 && html.indexOf('/assets/session-merge.js') < html.indexOf('/assets/open-room.js'), page + ' loads SessionMerge before open-room.js');
  }
});

test('Save to my Drive leaves a file it cannot read alone and saves anew', async () => {
  const D = fakeDrive(file('A', [], { runs: [run('r1', '2026-12-04T10:05:00Z')] }));
  D.open = () => Promise.reject(new Error('offline'));
  const id = await M.saveOver(D, 'tok', { kind: KIND, version: 1, title: 'A', parts: [] }, 'held');
  assert.equal(id, 'new');
});
