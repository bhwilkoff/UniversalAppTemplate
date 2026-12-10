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

const { MyDrive } = req('../../assets/my-drive.js');
const { fakeDrive: drive } = await import('./fixtures/fake-drive.mjs');
const KIND = 'human-shaped-session';
const card = (id, body) => ({ id, kind: 'card', title: 'Card', body });
const run = (id, updatedAt, extra = {}) => ({ id, startedAt: '2026-12-04T10:00:00Z', updatedAt, ...extra });
const file = (title, parts, more = {}) => ({ kind: KIND, version: 1, title, length: 60, about: { outcomes: [], before: '', notes: '' }, parts, ...more });
const tick = () => new Promise(r => setImmediate(r));
async function settle() { for (let i = 0; i < 300; i++) await tick(); }

// A Drive holding one file behind fetch (fixtures/fake-drive.mjs), reached
// through the real MyDrive: each save is a new revision.
function fakeDrive(start, who = { displayName: 'Ada' }) {
  const d = drive(start);
  d.revs[0].by = who;
  globalThis.fetch = d.fetch;
  d.api = Object.assign(Object.create(MyDrive), { connected: () => true, connect: () => Promise.resolve('tok') });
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
    P: { KIND }, D: D.api, U: { say: (b, t) => { if (t) said.push(t); }, status() { return {}; }, button() { return {}; }, el: node },
    el: node, root: node(), draw() {}, tour() {}, refresh() {}, readyCall() {}
  };
  const body = src.slice(from, to) + '\n;var callAfterOpen = false, eventAfterOpen = false;\nreturn { fromDrive: fromDrive, saveNow: saveNow, whole: whole, plan: function () { return plan; }, busy: function () { return saving; }, forgetCall: typeof forgetCall === "function" ? forgetCall : null, call: function () { return extra.call; } };';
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
  ed.live().onSaved(D.head.id);
  ed.plan().parts[0].body = 'ONE';
  ed.saveNow(); await settle();
  assert.equal(D.file.parts[0].body, 'ONE');
  assert.deepEqual(D.file.runs, [run('r1', '2026-12-04T10:05:00Z')]);
  assert.doesNotMatch(ed.said.join(' '), /saved too|another window/);
});

// Real call, December 9, 2026 (tick L2-60): after "The event is canceled.",
// Cancel the event still showed. A save that met a newer copy of the file
// took the canceled call back from it.
test('a canceled event stays forgotten through a merge with a newer copy', async () => {
  const call = { event: 'ev1', meet: 'https://meet.google.com/abc-defg-hij', link: 'https://calendar.google.com/e' };
  const D = fakeDrive(file('A', [card('a', 'one')], { call }));
  const ed = editor(D);
  ed.fromDrive(); await settle();
  assert.equal(typeof ed.forgetCall, 'function', 'plan.js forgets a call in one place');
  D.write(file('A', [card('a', 'ONE')], { call, runs: [run('r1', '2026-12-09T10:05:00Z')] }), { displayName: 'Ada' });
  ed.forgetCall(); await settle();
  assert.equal(ed.call() || null, null, 'the page holds no call');
  assert.equal(D.file.call || null, null, 'and Drive holds none');
  assert.deepEqual(D.file.runs, [run('r1', '2026-12-09T10:05:00Z')]);
});

test('Cancel and a deleted event repaint the invitation on screen now', () => {
  const at = src.indexOf("var stop = U.button(");
  const cancel = src.slice(at, src.indexOf('acts.appendChild(cal)', at));
  assert.match(cancel, /forgetCall\(\);[^\n]*paintInviteIf\(\)/, 'the invitation drawn now, not one drawn before the press');
  assert.match(src, /e\.gone\) \{ forgetCall\(\);/);
});

test('Save to my Drive keeps runs', async () => {
  const D = fakeDrive(file('A', [card('a', 'one')], { runs: [run('r1', '2026-12-04T10:05:00Z')], notes2: 'x' }));
  const id = await M.saveOver(D.api, 'tok', { kind: KIND, version: 1, title: 'A', parts: [card('a', 'fresh')] }, 'held');
  assert.equal(id, 'held');
  assert.equal(D.file.parts[0].body, 'fresh');
  assert.deepEqual(D.file.runs, [run('r1', '2026-12-04T10:05:00Z')]);
  assert.equal(D.file.notes2, 'x');
  // The add-on's button saves through it.
  const room = readFileSync(new URL('../../assets/open-room.js', import.meta.url), 'utf8');
  assert.match(room, /label: 'Save to my Drive'[\s\S]{0,1600}SessionMerge\.saveOver\(D, token, body, held && held\.id\)/);
  for (const page of ['room/index.html', 'addon/index.html']) {
    const html = readFileSync(new URL('../../' + page, import.meta.url), 'utf8');
    assert.ok(html.indexOf('/assets/session-merge.js') > 0 && html.indexOf('/assets/session-merge.js') < html.indexOf('/assets/open-room.js'), page + ' loads SessionMerge before open-room.js');
  }
});

test('Save to my Drive leaves a file it cannot read alone and saves anew', async () => {
  const D = fakeDrive(file('A', [], { runs: [run('r1', '2026-12-04T10:05:00Z')] }));
  D.failRead = true;
  const id = await M.saveOver(D.api, 'tok', { kind: KIND, version: 1, title: 'A', parts: [] }, 'held');
  assert.equal(id, 'new');
  assert.equal(D.saves.length, 0, 'the file it could not read is left alone');
  assert.equal(D.created.length, 1);
});

test('a run written between the editor\'s check and its write survives, quietly', async () => {
  const Runs = req('../../assets/session-runs.js'); Runs.forget();
  const D = fakeDrive(file('A', [card('a', 'one')]));
  const ed = editor(D);
  ed.fromDrive(); await settle();
  D.beforeWrite = async n => { if (n === 1) await Runs.write('tok', D.id, { id: 'run1', startedAt: '2026-12-04T10:00:00Z' }); };
  ed.plan().parts[0].body = 'ONE';
  ed.saveNow(); await settle();
  assert.equal(D.file.parts[0].body, 'ONE');
  assert.deepEqual(D.file.runs.map(r => r.id), ['run1']);
  assert.doesNotMatch(ed.said.join(' '), /saved too|another window|did not save/);
  // A co-editor's plan change that slips in is named by who made it.
  const was = D.patches;
  D.beforeWrite = async n => { if (n === was + 1) { const f = D.file; f.title = 'B'; D.write(f, { displayName: 'Ada' }); } };
  ed.plan().parts[0].body = 'ONE!';
  ed.saveNow(); await settle();
  assert.match(ed.said.join(' '), /Ada saved too/);
  assert.equal(D.file.title, 'B');
  assert.equal(D.file.parts[0].body, 'ONE!');
  // The editor now knows the file as it stands: a save of nothing new is skipped.
  const n = D.patches;
  ed.saveNow(); await settle();
  assert.equal(D.patches, n);
});

test('a conflict tells the editor, keeps every change on the page, and the next save has them all', async () => {
  const D = fakeDrive(file('A', [card('a', 'one')]));
  const ed = editor(D);
  ed.fromDrive(); await settle();
  let k = 0;
  D.beforeWrite = async () => { k += 1; const f = D.file; f.parts.push(card('x' + k, 'theirs ' + k)); D.write(f, { displayName: 'Ada' }); };
  ed.plan().parts[0].body = 'ONE';
  ed.saveNow(); await settle();
  assert.equal(D.patches, 3);
  assert.match(ed.said.join(' '), /did not save\. Your changes are kept/);
  assert.doesNotMatch(ed.said.join(' '), /saved too/);
  assert.deepEqual(ed.plan().parts.map(p => p.body), ['ONE', 'theirs 1', 'theirs 2', 'theirs 3']);
  D.beforeWrite = null;
  ed.saveNow(); await settle();
  assert.deepEqual(D.file.parts.map(p => p.body), ['ONE', 'theirs 1', 'theirs 2', 'theirs 3']);
});
