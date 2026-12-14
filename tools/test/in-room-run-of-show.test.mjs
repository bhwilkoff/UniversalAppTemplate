// Stepping a Live presentation through a real session, part by part (research/inroom, PLAN.md,
// "Vision completion" 1): the leader's panel (assets/open-room.js) drawn in node, the Next
// button pressed until the session ends, and what it sent replayed into the real rooms Worker
// with a projector and two phones. The plan is the checked-in "Every Part and Slide" session
// (24 parts), read as the plan page reads it (SessionMerge.planOf). Evidence for the fix: on a
// real run (December 13, 2026, 9:25 AM) the bar read "Open the main stage" and pressing it did
// nothing, because a Live presentation's projector is not a stage that opens.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { openRoomHost } from './fixtures/open-room-harness.mjs';
import { roomsWorker, keyPair } from './fixtures/rooms-worker-harness.mjs';
const require = createRequire(import.meta.url);
const Merge = require('../../assets/session-merge.js');
const K = require('../../assets/part-card-lib.js');
const R = require('../../assets/room-lib.js');
const FILE = JSON.parse(readFileSync(new URL('./fixtures/all-parts-plan.json', import.meta.url), 'utf8'));
const SESSION = Merge.planOf(FILE);
const PARTS = SESSION.parts;
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const W = await roomsWorker();
after(() => W.stop());
const secret = (s) => s.padEnd(20, 'x');
const LEAK = /"(correct|keys)"\s*:|ZEBRAREASON/;

const SKIP = new Set(['hello', 'time', 'place', 'ping', 'name', 'vreport']);
const nextBtn = (h) => h.root.querySelector('.p2-next');
const labelOf = (h) => { const b = nextBtn(h); return b ? (b.getAttribute('aria-label') || b.textContent.trim()) : ''; };
async function leaderOn(opts) {
  const h = openRoomHost(Object.assign({ inperson: true, noStages: true, guest: true, inRoom: true, key: 'k'.repeat(32), ready: SESSION }, opts || {}));
  await h.advance(500);
  return h;
}
// Presses the bar's button until it is disabled, nothing moves for three presses, or max; each step is what was pressed and what the panel sent.
async function drive(h, max) {
  const steps = [];
  let still = 0;
  for (let i = 0; i < max; i++) {
    const b = nextBtn(h);
    if (!b || b.disabled) break;
    const label = labelOf(h), mark = h.relay.sent.length;
    await h.press(label);
    await h.advance(200);
    const sent = h.relay.sent.slice(mark).filter((m) => !SKIP.has(m.t));
    steps.push({ label, sent });
    still = sent.length ? 0 : still + 1;
    if (still >= 3) break;
  }
  return steps;
}
// The part a step's label names: Start: and Next: followed by a part's own title.
// A Live presentation's second line says the kind first ("Slides: Plain slides") unless the title is the kind word.
const partOf = (label) => {
  const m = /^(?:Start|Next): (.+)$/.exec(label);
  if (!m) return -1;
  let i = PARTS.findIndex((p) => p.title === m[1]);
  if (i < 0) i = PARTS.findIndex((p) => m[1] === K.kindWord(p) + ': ' + p.title);
  return i;
};
const WRAP = /^(Wrap up|End Live presentation|End now|End and erase)/;

test('the session is the 24 parts of the checked-in file, read as the plan page reads it', () => {
  assert.equal(PARTS.length, 24);
  assert.equal(new Set(PARTS.map((p) => p.title)).size, 24, 'titles name parts without a doubt');
});

test('before the first part the bar says Start with the first part and its kind, and the stage line is the projector', async () => {
  const h = await leaderOn();
  assert.equal(labelOf(h), 'Start: Instructions');
  assert.equal(h.root.querySelector('.p2-step').textContent, '24 parts \u00b7 Not started');
  const b = nextBtn(h);
  assert.equal(b.querySelector('.ctl-label').firstChild.textContent, 'Start');
  assert.ok(b.querySelector('.p2-next-sub svg'), 'the kind’s icon is beside the part’s name');
  assert.ok(!/Open the main stage|Stage: closed/.test(h.text()), 'no call-era words');
  assert.ok(h.root.querySelector('.p2-stage').hidden, 'the projector is a fact in the Now card, not a line in the header');
  const fact = () => h.root.querySelector('.pc-before, .pc-now') && h.text();
  assert.match(h.text(), /Projector/);
  assert.match(h.text(), /Not connected/);
  h.relay.projectors = 1; h.relay.flush(); await h.advance(2200);
  assert.match(h.text(), /Connected/);
  assert.ok(!nextBtn(h).disabled, 'a missing projector never blocks stepping');
});

test('Next steps through all 24 parts, then stops at the last; the label names each next part', async () => {
  const h = await leaderOn();
  const steps = await drive(h, 400);
  const reached = steps.map((s) => partOf(s.label)).filter((i) => i >= 0);
  assert.deepEqual(reached, PARTS.map((_, i) => i), 'every part, once, in order');
  assert.deepEqual(steps.filter((s) => s.sent.length === 0).map((s) => s.label.split(':')[0]), ['Wrap up', 'End Live presentation'], 'only the last two presses are the controls alone');
  assert.ok(steps.every((s) => !/Open the main stage/.test(s.label)));
  const last = steps[steps.length - 1];
  assert.match(last.label, /^End now/);
  assert.ok(last.sent.some((m) => m.t === 'end'), 'the second press ends it for everyone');
});

test('negative control: the call-era button reaches no part', async () => {
  const h = await leaderOn();
  const real = R.nextStep;
  h.w.RoomLib.nextStep = (room, s) => real(room, Object.assign({}, s, { inperson: false }));
  const steps = await drive(h, 12);
  assert.ok(steps.length >= 3 && steps.every((s) => s.sent.length === 0), 'pressing it sends the room nothing');
  assert.equal(h.relay.room.show, 'welcome', 'and the room never leaves the welcome');
});

// What each kind of part must put in the room, as every device reads it.
const EXPECT = {
  card: (p, r) => r.show === 'card' && r.card === p.body,
  clock: (p, r) => !!r.clock && r.clock.label === p.title,
  question: (p, r) => r.show === 'question' && !!r.question && r.question.kind === p.ask && r.question.prompt === p.prompt,
  model: (p, r) => r.show === 'page' && !!r.page && r.page.url === p.url && r.page.use === p.use,
  site: (p, r) => r.show === 'page' && !!r.page && r.page.url === p.url,
  workbook: (p, r) => r.show === 'workbook' && !!r.workbook && r.workbook.title === p.title,
  vote: (p, r) => r.show === 'board' && r.board === p.prompt,
  draw: (p, r) => r.show === 'draw',
  video: (p, r) => r.show === 'video' && !!r.video,
  groups: (p, r) => r.show === 'card' && r.card === p.prompt.slice(0, 400)
};

test('replayed in the real Worker: the projector and two phones get each part, nothing leaks the key, no step is silent', async () => {
  const h = await leaderOn();
  const steps = await drive(h, 400);
  const code = 'rsw-aacd-xyz';
  const { key, keyHash } = await keyPair();
  await W.readyPost(code, { session: SESSION, keyHash, inperson: true });
  const lead = await W.hello(code, { secret: secret('lead'), name: 'Lead', role: 'panel', key });
  await W.say(code, lead, { t: 'start', title: SESSION.title });
  const ana = await W.hello(code, { secret: secret('ana'), name: 'Ana', role: 'panel' });
  const bo = await W.hello(code, { secret: secret('bo'), name: 'Bo', role: 'panel' });
  const proj = await W.hello(code, { secret: secret('pj'), name: '', role: 'projector' });
  W.flush(code);
  const rooms = (ws, from) => ws.got.slice(from).filter((m) => m.t === 'room').map((m) => m.room);
  let part = -1, partSeen = [];
  for (const s of steps) {
    const marks = [proj, ana, bo].map((ws) => ws.got.length);
    for (const m of s.sent) { if (m.t === 'start' || m.t === 'end' || m.t === 'keeps') continue; await W.say(code, lead, m); }
    W.flush(code);
    const at = partOf(s.label);
    if (at >= 0) part = at;
    const p = PARTS[part];
    // Every device is told something on every step, and the projector's view is the part's.
    if (WRAP.test(s.label)) continue;
    [proj, ana, bo].forEach((ws, i) => assert.ok(ws.got.length > marks[i], 'a silent step: ' + s.label + ' for device ' + i));
    const view = (ws, i) => rooms(ws, marks[i]).pop();
    const pv = view(proj, 0), av = view(ana, 1), bv = view(bo, 2);
    const stepIsPart = at >= 0;
    if (stepIsPart && p.kind !== 'talk') {
      assert.ok(EXPECT[p.kind](p, pv), 'the projector got the ' + p.kind + ' part "' + p.title + '"');
      for (const v of [av, bv]) assert.ok(v && EXPECT[p.kind](p, v), 'a phone got a moment of the right kind for "' + p.title + '"');
      partSeen.push(p.kind === 'question' ? p.kind + ':' + p.ask : p.kind);
    }
    if (p.kind === 'talk') {
      assert.equal(pv.show, 'slides', 'the projector shows the slides of "' + p.title + '"');
      assert.equal(av.show, 'slides'); assert.equal(bv.show, 'slides');
      assert.equal(av.at, pv.at); assert.equal(bv.shown, pv.shown, 'the phones follow the same point as the projector');
      if (stepIsPart) {
        const talk = proj.got.slice(marks[0]).filter((m) => m.t === 'talk').pop();
        assert.ok(talk && talk.text.length > 20, 'the projector is sent the part’s slides');
        partSeen.push('talk');
      }
    }
    // Closing a question tells every device it has closed; nothing but the Close changes there.
    if (s.label === 'Close the question') { assert.equal(pv.question.open, false); assert.equal(av.question.open, false); }
  }
  assert.deepEqual([...new Set(partSeen)].sort(), ['card', 'clock', 'draw', 'groups', 'model', 'question:choice', 'question:dot', 'question:mark', 'question:multi', 'question:rank', 'question:scale', 'question:short', 'question:sort', 'question:words', 'site', 'talk', 'video', 'vote', 'workbook'], 'every kind of part reached every device');
  const unseen = [proj, ana, bo].flatMap((ws) => ws.got.map((m) => JSON.stringify(m))).filter((s) => LEAK.test(s));
  assert.deepEqual(unseen, [], 'neither a phone nor the projector was ever sent the answer key or its reason');
  // Negative control: the leader is sent the key, so the check can see a leak.
  assert.ok(lead.got.some((m) => LEAK.test(JSON.stringify(m))), 'the leader holds the key');
});

test('Back returns to the part before, and a row in the run of show goes to its part in one press', async () => {
  const h = await leaderOn();
  await h.press('Start: Instructions');
  await h.press('Next: Timer');
  await h.press('Next: Slides: Plain slides');
  assert.equal(h.root.querySelector('[aria-label="Back"]').hidden, false);
  await h.press('Back');
  assert.ok(h.relay.room.clock && h.relay.room.clock.label === 'Timer', 'Back from the first slide of a part runs the part before');
  assert.equal(labelOf(h), 'Next: Slides: Plain slides');
  // The run of show: one press on a row.
  const row = h.root.querySelectorAll('.pc-row-btn').find((b) => /Put in order/.test(b.getAttribute('aria-label')));
  assert.ok(row, 'the row for Put in order');
  row.click(); await h.advance(300);
  assert.equal(h.relay.room.question.kind, 'rank');
  const rows = h.root.querySelectorAll('.pc-row');
  const now = rows.filter((li) => li.classList.contains('is-now'));
  assert.equal(new Set(now.map((li) => li.querySelector('.pc-row-btn').getAttribute('aria-label'))).size, 1, 'one part is on now (the fold of every part repeats its row)');
  assert.equal(now[0].querySelector('.pc-row-btn').getAttribute('aria-current'), 'step');
  assert.ok(now[0].querySelector('.pc-row-n svg'), 'the current part is marked with a shape, not color alone');
  assert.match(now[0].querySelector('.pc-row-btn').getAttribute('aria-label'), /on now/);
  const done = rows.filter((li) => li.classList.contains('is-done'));
  assert.ok(done.length >= 10 && done.every((li) => li.querySelector('.pc-row-n svg')), 'finished parts carry a check');
  assert.match(read('assets/site.css'), /\.in-room \.pc-row-btn \{ min-height: 44px/, 'rows are 44 points high in a room');
});

test('a Meet room keeps its call-era bar: Open the main stage, no Start, nothing from Live', async () => {
  const h = openRoomHost({ guest: true, ready: SESSION, inperson: false, noStages: true });
  await h.advance(500);
  assert.match(labelOf(h), /Open the main stage/);
  assert.ok(!/Projector: /.test(h.text()));
  assert.equal(R.nextStep({ show: 'welcome' }, { stageOn: false, planNext: { title: 'A', part: 0 }, planned: true, partKind: null }).label, 'Open the main stage');
  assert.equal(K.nextButton({ label: 'Next: A', kind: 'talk' }).icon, 'presentation');
});

async function phone() {
  const h = openRoomHost({ guest: true, inRoom: true, inperson: true, storage: { 'hs-room-name': 'Test learner' } });
  await h.advance(100);
  h.relay.lead({ t: 'start', title: 'Demo' });
  await h.advance(100);
  return h;
}

test('a phone holds the instructions and the timer, and a model each person moves fills it; one the leader drives stays on the projector', async () => {
  const h = await phone();
  h.relay.lead({ t: 'card', body: 'Read the text, then pick one.' });
  await h.advance(100);
  assert.match(h.root.querySelector('.moment-card').textContent, /Read the text/, 'the instructions are on the phone');
  h.relay.lead({ t: 'clock', seconds: 90, label: 'Talk it through' });
  await h.advance(1100);
  assert.match(h.root.querySelector('.moment-clock').textContent, /1:2\d|1:30/, 'the timer counts on the phone');
  assert.match(h.root.querySelector('.moment-clock-label').textContent, /Talk it through/);
  await h.advance(130000);
  assert.equal(h.root.querySelector('.moment-clock').hidden, true, 'a timer that ran out is not the moment any more');
  h.relay.lead({ t: 'clock', seconds: 90, label: 'Talk it through' });
  await h.advance(100);
  const URL_ = 'https://ideasatplay.org/play/the-positive-test?v=1';
  for (const [use, moment] of [['own', 'model'], ['together', 'model'], ['lead', '']]) {
    h.relay.lead({ t: 'site', url: URL_, name: 'M', use });
    await h.advance(100);
    assert.equal(h.moments[h.moments.length - 1], moment, 'a model used "' + use + '" is the phone’s moment "' + moment + '"');
    if (use === 'lead') assert.match(h.text(), /on the main stage/, 'and a timer running never replaces that line');
  }
  h.relay.lead({ t: 'card', body: 'Back to cards' });
  await h.advance(100);
  assert.equal(h.moments[h.moments.length - 1], '', 'and it lets go when the part moves on');
});

test('a page that cannot be framed gives each phone its own link, and a workbook left open is closed when the next part starts', async () => {
  const h = await phone();
  h.relay.lead({ t: 'site', url: 'https://example.org/page', name: 'Example', tab: true });
  await h.advance(100);
  assert.ok(h.root.textContent.includes('Open example.org') || /example\.org/.test(h.text()), 'a link to the page is on the phone');
  const L = await leaderOn();
  const go = async (title) => { const row = L.root.querySelectorAll('.pc-row-btn').find((x) => new RegExp(', ' + title + '\\. Go to it').test(x.getAttribute('aria-label'))); assert.ok(row, 'a row for ' + title); row.click(); await L.advance(300); };
  const at = PARTS.findIndex((p) => p.kind === 'workbook');
  await go('A workbook');
  assert.equal(L.relay.room.workbook.open, true);
  await go('Propose and vote');
  assert.equal(L.relay.room.workbook.open, false, 'the workbook closes with its part');
  assert.equal(L.relay.room.show, 'board');
  assert.ok(at > 0);
  assert.match(R.toView({ on: true, show: 'workbook', workbook: { title: 'W' }, inperson: true, host: 'h' }, { addon: require('../../assets/addon-lib.js') }).card.body, /on your own screen/, 'the projector does not point at a call');
  assert.match(R.toView({ on: true, show: 'workbook', workbook: { title: 'W' }, host: 'h' }, { addon: require('../../assets/addon-lib.js') }).card.body, /beside the call/, 'negative control: a Meet room still does');
});
