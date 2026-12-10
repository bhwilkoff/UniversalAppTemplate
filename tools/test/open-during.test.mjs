// Open during this part (PLAN-DESIGN.md, "What to open during a part";
// ADDON-DESIGN.md, "Open during this part"): each part of a Drive session
// keeps up to six Drive items and links, the same rows as What to open before,
// and the room carries the part on now's items to everyone's panel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { makeWindow } from './fixtures/mini-dom.mjs';
import { apply, blank, publicRoom, openItems, LIMITS } from '../rooms/room-logic.js';
const req = createRequire(import.meta.url);
const M = req('../../assets/session-merge.js');
const SP = req('../../assets/session-plan.js');
const W = req('../../assets/prework-lib.js');
const { MyDrive } = req('../../assets/my-drive.js');
const { fakeDrive: drive } = await import('./fixtures/fake-drive.mjs');
const src = readFileSync(new URL('../../assets/plan.js', import.meta.url), 'utf8');
const at = (p) => new URL('../../' + p, import.meta.url).pathname;

const KIND = 'human-shaped-session';
const card = (id, body) => ({ id, kind: 'card', title: 'Card', body });
const file = (parts) => ({ kind: KIND, version: 1, title: 'A', length: 60, about: { outcomes: [], before: '', notes: '' }, parts });
const doc = (n) => ({ kind: 'drive', id: 'd' + n, title: 'Doc ' + n, type: n % 2 ? 'application/vnd.google-apps.presentation' : 'application/vnd.google-apps.document', url: 'https://docs.google.com/d/' + n });
const tick = () => new Promise((r) => setImmediate(r));
async function settle() { for (let i = 0; i < 300; i++) await tick(); }

// The editor's rows (openRows and openDuring, cut from plan.js) drawn in a
// small DOM against a part; Google's picker answers with `picks` in turn.
function rows(part, picks) {
  const from = src.indexOf('  // What people open before, and each part');
  const to = src.indexOf('  function paintInviteIf()');
  assert.ok(from > 0 && to > from, 'the editor has one row component for pre-work and parts');
  const w = makeWindow();
  w.URL = URL;
  w.load(at('assets/ui.js')); w.load(at('assets/prework-lib.js'));
  let kept = 0;
  const said = [];
  const env = {
    window: w, U: w.UI, el: w.UI.el, keep: () => { kept += 1; }, said: (t) => said.push(t),
    token: () => Promise.resolve('tok'), D: { pickItems: () => Promise.resolve(picks.shift() || []) }, paintInviteIf() {}
  };
  const make = new Function(...Object.keys(env), src.slice(from, to) + '\nreturn openDuring;')(...Object.values(env));
  const box = make(part);
  w.document.body.appendChild(box);
  const visible = (n) => n.getClientRects().length > 0;
  const find = (text) => box.querySelectorAll('button').filter(visible).find((b) => b.textContent.trim() === text || b.getAttribute('aria-label') === text);
  return {
    box, said, kept: () => kept, w,
    label: () => box.querySelector('.plan-label').textContent,
    names: () => box.querySelectorAll('.open-item-name').map((a) => a.textContent),
    canAdd: () => !!find('Add from Drive'),
    async press(text) { const b = find(text); assert.ok(b, 'no button ' + text); b.click(); await settle(); },
    async link(text) {
      const f = box.querySelector('form'), i = f.querySelector('input');
      i.value = text; f.dispatchEvent(new w.Event('submit', { bubbles: true })); await settle();
    }
  };
}

function fakeDrive(start) {
  const d = drive(start);
  globalThis.fetch = d.fetch;
  d.api = Object.assign(Object.create(MyDrive), { connected: () => true, connect: () => Promise.resolve('tok') });
  return d;
}
// The editor's file section (as plan-keeps-keys.test.mjs runs it).
function editor(D) {
  const from = src.indexOf('  // The kinds of part');
  const to = src.indexOf('  // ---- what a part still needs');
  const said = [];
  const node = () => ({ replaceChildren() {}, appendChild() {}, focus() {}, hidden: false, value: '', querySelectorAll: () => [] });
  const env = {
    window: { SessionMerge: M, addEventListener() {}, crypto: { subtle: {} } }, crypto: { subtle: {} },
    document: { querySelector: node, activeElement: null }, location: { search: '?file=abcdefghijklmnop', pathname: '/plan/' },
    history: { replaceState() {} }, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    fetch: () => Promise.resolve({ json: () => ({}) }), setTimeout: () => 0, clearTimeout() {},
    P: { KIND }, D: D.api, U: { say: (b, t) => { if (t) said.push(t); }, status() { return {}; }, button() { return {}; }, el: node },
    el: node, root: node(), draw() {}, tour() {}, refresh() {}, readyCall() {}
  };
  const body = src.slice(from, to) + '\n;var callAfterOpen = false, eventAfterOpen = false;\nreturn { fromDrive: fromDrive, saveNow: saveNow, plan: function () { return plan; } };';
  return Object.assign(new Function(...Object.keys(env), body)(...Object.values(env)), { said });
}

test('a part’s Open during this part: add from Drive, at most 6, Remove, and a web address, kept through save, merge, and reload', async () => {
  const D = fakeDrive(file([card('a', 'one'), card('b', 'two')]));
  const ed = editor(D);
  ed.fromDrive(); await settle();
  const part = ed.plan().parts[0];
  const r = rows(part, [[doc(1), doc(2), doc(3), doc(4)], [doc(5), doc(6), doc(7)]]);
  assert.equal(r.label(), 'Open during this part');
  assert.deepEqual(r.names(), []);
  assert.equal('open' in part, false, 'a part with nothing to open keeps no key');
  await r.press('Add from Drive');
  assert.deepEqual(r.names(), ['Doc 1', 'Doc 2', 'Doc 3', 'Doc 4']);
  await r.press('Add from Drive');
  assert.equal(part.open.length, 6, 'at most 6 a part');
  assert.deepEqual(r.names(), ['Doc 1', 'Doc 2', 'Doc 3', 'Doc 4', 'Doc 5', 'Doc 6']);
  assert.equal(r.canAdd(), false, 'no Add once there are 6');
  const links = r.box.querySelectorAll('.open-item-name');
  assert.equal(links[0].target, '_blank');
  assert.equal(links[0].href, 'https://docs.google.com/d/1');
  await r.press('Remove Doc 3');
  assert.deepEqual(r.names(), ['Doc 1', 'Doc 2', 'Doc 4', 'Doc 5', 'Doc 6']);
  assert.equal(r.canAdd(), true);
  await r.link('example.org/reading');
  assert.equal(part.open.at(-1).url, 'https://example.org/reading');
  assert.equal(part.open.at(-1).kind, 'link');
  assert.ok(r.kept() >= 4, 'each change saves');
  assert.deepEqual(Object.keys(part.open[0]).sort(), ['id', 'kind', 'title', 'type', 'url'], 'the pre-work item shape');

  // A co-editor changed the other part meanwhile; the save merges.
  D.write(file([card('a', 'one'), card('b', 'TWO')]));
  ed.saveNow(); await settle();
  assert.deepEqual(D.file.parts[0].open.map((x) => x.title), ['Doc 1', 'Doc 2', 'Doc 4', 'Doc 5', 'Doc 6', 'example.org']);
  assert.equal(D.file.parts[1].body, 'TWO');
  assert.equal('open' in D.file.parts[1], false);

  // Reopened, the part has its items; and what a room runs keeps them.
  const again = editor(D);
  again.fromDrive(); await settle();
  assert.deepEqual(again.plan().parts[0].open, D.file.parts[0].open);
  assert.deepEqual(SP.clean(D.file.parts)[0].open, D.file.parts[0].open);

  // Removing them all leaves no key.
  const r2 = rows(again.plan().parts[0], []);
  for (const n of r2.names()) await r2.press('Remove ' + n);
  assert.equal('open' in again.plan().parts[0], false);
});

test('what a room runs keeps a part’s items, at most 6, and none when there are none', () => {
  const parts = SP.clean([
    Object.assign(card('a', 'one'), { open: [1, 2, 3, 4, 5, 6, 7, 8].map(doc).concat([{ kind: 'link', url: 'javascript:alert(1)' }]) }),
    card('b', 'two'),
    Object.assign(card('c', 'three'), { open: [] })
  ]);
  assert.equal(parts[0].open.length, 6);
  assert.equal(parts[0].open[0].title, 'Doc 1');
  assert.equal('open' in parts[1], false);
  assert.equal('open' in parts[2], false);
  assert.equal(W.PART_MAX, 6);
});

test('the room keeps the part on now’s items within its limits, from the host alone', () => {
  const room = blank();
  const host = { pid: 'h', name: 'Ben' }, guest = { pid: 'g', name: 'Ana' };
  apply(room, host, { t: 'start', title: 'S' }, 0);
  assert.deepEqual(publicRoom(room, null, 0).open, [], 'none until a part has some');
  assert.match(apply(room, guest, { t: 'open', items: [doc(1)] }, 0).error, /Only the host/);
  const long = 'x'.repeat(400);
  const items = [
    { kind: 'drive', id: 'd1', title: long, type: 'application/vnd.google-apps.presentation', url: 'https://docs.google.com/d/1' },
    { kind: 'link', title: 'Read', url: 'https://example.org/a', type: 'should go' },
    { kind: 'link', title: 'Bad', url: 'javascript:alert(1)' },
    { kind: 'link', title: 'Secret', url: 'https://me:pw@example.org/' },
    { kind: 'link', title: 'Huge', url: 'https://example.org/' + 'a'.repeat(LIMITS.url) },
    ...[2, 3, 4, 5, 6, 7].map(doc)
  ];
  assert.deepEqual(apply(room, host, { t: 'open', items }, 0), { room: true });
  const open = publicRoom(room, null, 0).open;
  assert.equal(open.length, LIMITS.openItems);
  assert.equal(LIMITS.openItems, 6);
  assert.equal(open[0].title.length, LIMITS.title);
  assert.equal(open[0].type, 'application/vnd.google-apps.presentation');
  assert.deepEqual(open[1], { kind: 'link', title: 'Read', url: 'https://example.org/a' });
  assert.ok(open.every((x) => /^https:/.test(x.url) && !x.url.includes('@')), 'no script, password, or oversized address');
  assert.equal(open.some((x) => 'id' in x), false, 'the room needs no Drive ids');
  apply(room, host, { t: 'open', items: [] }, 0);
  assert.deepEqual(publicRoom(room, null, 0).open, [], 'gone when the part changes');
  assert.deepEqual(openItems('nope'), []);
});

// Found in the real-call check (December 9): the picker opened from a part
// said "Choose what people open before the session".
test('a part\'s picker is titled for the part', () => {
  const plan = readFileSync(new URL('../../assets/plan.js', import.meta.url), 'utf8');
  const drive = readFileSync(new URL('../../assets/my-drive.js', import.meta.url), 'utf8');
  assert.ok(plan.includes("pickTitle: 'Choose what people open during this part'"));
  assert.ok(plan.includes('D.pickItems(t, opt.pickTitle)'));
  assert.ok(drive.includes(".setTitle(title || 'Choose what people open before the session')"));
});
