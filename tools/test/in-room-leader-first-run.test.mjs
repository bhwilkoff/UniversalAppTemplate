// The leader's first run and the end of a Live presentation (research/inroom, PLAN.md,
// "Vision completion" 6): the before-you-start checklist, the one-press end, and the recap.
// The real leader panel (assets/open-room.js) is drawn in node against the real room logic.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { openRoomHost } from './fixtures/open-room-harness.mjs';
const require = createRequire(import.meta.url);
const RR = require('../../assets/run-record.js');
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

async function leader(opts) {
  const h = openRoomHost(Object.assign({ inperson: true }, opts || {}));
  await h.advance(100);
  const say = (m) => h.relay.sockets[0].send(JSON.stringify(m));
  say({ t: 'start', title: 'A live session' });
  await h.advance(100);
  return { h, say };
}
const items = (h) => h.root.querySelectorAll('.open-before-row');
const states = (h) => items(h).map((li) => li.querySelector('.ctl-row-title').textContent + ' ' + li.querySelector('.open-before-state').textContent.trim() + ':' + (li.querySelector('.open-before-state').classList.contains('is-done') ? 'done' : 'todo'));
// The last step is reached from the frame's menu (End early) when no session of parts is in hand.
const menu = async (h, label) => { h.root.querySelector('.p2-more').open = true; await h.advance(0); await h.press(label); };
const wrapUp = (h) => menu(h, 'End early');

test('before the first moment the controls show a checklist of live states, and it never blocks starting', async () => {
  const { h, say } = await leader();
  assert.deepEqual(states(h), ['Projector Not connected:todo', 'Phones None yet:todo', 'Screen awake Not yet:todo']);
  assert.ok(h.root.querySelector('.open-before'), 'the card is there');
  // No caption sentences: only three short names, each with an icon.
  assert.ok(items(h).every((li) => li.querySelectorAll('svg').length === 2 && li.textContent.trim().split(/\s+/).length <= 4));
  // Starting is never held back: the controls to ask a question are all here and enabled.
  assert.equal(h.root.querySelectorAll('.open-before button').filter((b) => b.disabled).length, 0, 'nothing in the checklist is disabled');
  assert.ok(h.root.querySelector('.p2-next') && !h.root.querySelector('.p2-next').disabled, 'the bar beside it is enabled');
  // A projector joins and a phone joins: each item turns done by itself, with the phone count.
  h.relay.projectors = 1; h.relay.phones = 3;
  say({ t: 'title', title: 'A live session' });
  await h.advance(2500);
  assert.deepEqual(states(h), ['Projector Connected:done', 'Phones 3 joined:done', 'Screen awake Not yet:todo']);
  assert.match(items(h)[1].getAttribute('aria-label'), /Phones, 3 joined/);
  assert.match(items(h)[2].getAttribute('aria-label'), /Screen awake, Not yet/);
  // The leader moves to the first moment: the checklist is gone.
  say({ t: 'ask', kind: 'choice', prompt: 'Which one?', choices: ['A', 'B'] });
  await h.advance(200);
  assert.equal(h.root.querySelector('.open-before'), null);
  assert.equal(items(h).length, 0);
});

test('the checklist is for a Live presentation alone: a Meet room never shows it', async () => {
  const { h } = await leader({ inperson: false });
  assert.equal(h.root.querySelector('.open-before'), null, 'negative control: not in person, no checklist');
  assert.ok(!/Projector|Screen awake/.test(h.text()));
});

test('the screen-awake item follows the Wake Lock', async () => {
  const { h } = await leader();
  assert.match(states(h).join('|'), /Screen awake Not yet:todo/);
  // The lock is requested once by the controls, and the item turns done when it is held.
  assert.match(read('assets/open-room.js'), /if \(awake && !awakeAsked\) \{ awakeAsked = true; awake\.start\(\); \}/);
  assert.match(read('assets/open-room.js'), /aw = !!\(awake && awake\.held\(\)\)/);
});

test('End Live presentation: the first press arms it, the second ends it, and it disarms by itself', async () => {
  const { h } = await leader();
  const sent = () => h.relay.sent.filter((m) => m.t === 'end').length;
  await wrapUp(h);
  const first = h.button('End Live presentation: Ends it for everyone');
  assert.equal(h.root.querySelectorAll('.ctl-primary, .p2-next').length, 1, 'one filled button');
  first.click(); await h.advance(0);
  assert.equal(sent(), 0, 'one press ends nothing');
  assert.ok(h.buttons().some((b) => (b.getAttribute('aria-label') || '').startsWith('End now')), 'the second press is named');
  assert.ok(h.root.querySelector('.p2-next').classList.contains('is-danger'), 'the bar takes the danger color');
  await h.advance(7000);
  assert.ok(h.buttons().some((b) => (b.getAttribute('aria-label') || '').startsWith('End Live presentation')), 'it disarms after a few seconds');
  assert.equal(sent(), 0);
  h.button('End Live presentation: Ends it for everyone').click(); await h.advance(1000);
  assert.equal(sent(), 0);
  h.button('End now: Press again to end for everyone').click(); await h.advance(0);
  assert.equal(sent(), 1, 'the second press ends it');
  assert.ok(!h.buttons().some((b) => /dialog/i.test(b.textContent)));
});

test('the end shows the leader a recap with counts and no names, and the file has the same counts', async () => {
  const { h, say } = await leader();
  h.relay.phones = 3;
  say({ t: 'ask', kind: 'choice', prompt: 'Which one?', choices: ['Red', 'Blue'] });
  await h.advance(100);
  const q = h.relay.room.question;
  h.relay.answer('g1', { id: q.id, choice: 1 }); h.relay.answer('g2', { id: q.id, choice: 2 });
  say({ t: 'again' });
  await h.advance(100);
  const q2 = h.relay.room.question;
  h.relay.answer('g1', { id: q2.id, choice: 2 }); h.relay.answer('g2', { id: q2.id, choice: 2 });
  await h.advance(200);
  await menu(h, 'Recap so far');
  const card = h.root.querySelector('.open-recap');
  assert.ok(card, 'the recap opens from the controls');
  const t = card.textContent.replace(/\s+/g, ' ');
  assert.match(t, /Which one\?/);
  assert.match(t, /Red/); assert.match(t, /Blue/);
  assert.equal(card.querySelectorAll('.open-recap-bar.is-r2').length, 2, 'round two sits beside round one');
  assert.ok(!/Ana|Bo\b/.test(t), 'negative control: no name in the recap');
  // The end.
  await wrapUp(h);
  await h.press('End Live presentation: Ends it for everyone'); await h.press('End now: Press again to end for everyone');
  await h.advance(500);
  assert.match(h.text(), /The session has ended\./);
  const after = h.root.querySelector('.open-recap');
  assert.ok(after, 'the recap stays for the leader after the end');
  assert.match(after.textContent, /Which one\?/);
  assert.ok(h.buttons().some((b) => b.textContent.trim() === 'Download the recap'));
});

test('the recap counts per choice and round, the pulse per moment, and writes a file with no name', () => {
  const rec = RR.start({ title: 'Day one', at: Date.UTC(2026, 11, 13, 15) });
  const room = (q, summary) => ({ on: true, title: 'Day one', people: [{ id: 'x', name: 'Ana' }], question: q, summary });
  const pulse = { whole: { a: 3, d: 1, u: 0, e: { clap: 4, smile: 1 } }, moments: [{ k: 'q:q1', label: 'Which one?', a: 3, d: 1, u: 0, e: { clap: 4 } }, { k: 's:2', label: 'Slide 3', a: 0, d: 2, u: 0, e: { ponder: 1 } }] };
  RR.observe(rec, { room: room({ id: 'q1', kind: 'choice', prompt: 'Which one?', choices: ['Red', 'Blue'] }, { total: 4, counts: [1, 3] }), pulse, extra: { phones: 12, notes: 5, photos: 2 } }, Date.UTC(2026, 11, 13, 15, 5));
  RR.observe(rec, { room: room({ id: 'q2', kind: 'choice', prompt: 'Which one?', choices: ['Red', 'Blue'], round: 2, of: 'q1' }, { total: 4, counts: [0, 4] }), pulse, extra: { phones: 14, notes: 5, photos: 2 } }, Date.UTC(2026, 11, 13, 15, 8));
  const r = RR.recap(rec);
  assert.equal(r.joined, 14); assert.equal(r.tableNotes, 5); assert.equal(r.photos, 2);
  assert.equal(r.questions.length, 1, 'round two is the same question, not a second one');
  assert.deepEqual(r.questions[0].rounds, [{ total: 4, counts: [1, 3] }, { total: 4, counts: [0, 4] }]);
  assert.deepEqual(r.questions[0].feel, { net: 2, agree: 3, disagree: 1, unsure: 0, top: 'clap', n: 8 });
  assert.equal(r.moments.length, 1); assert.equal(r.moments[0].label, 'Slide 3'); assert.equal(r.moments[0].feel.net, -2);
  const md = RR.recapMarkdown(r, '2026-12-13', (id) => ({ clap: 'Clap' }[id] || id));
  assert.match(md, /Phones joined: 14/); assert.match(md, /Round 1: 4 answers/); assert.match(md, /Round 2: 4 answers/);
  assert.match(md, /Blue: 3/); assert.match(md, /net lean \+2, most used Clap/); assert.match(md, /Slide 3: net lean -2/);
  assert.ok(!md.includes('Ana'), 'no name in the file');
  // The Drive record carries the same summary; ids are not written.
  const written = RR.out(rec);
  assert.deepEqual(written.recap, r);
  assert.ok(written.asks.every((a) => a.id === undefined && a.of === undefined));
  // Negative control: a record of a call (no counts from a room in person) has no recap.
  const call = RR.start({ title: 'Call', at: 0 });
  RR.observe(call, { room: { on: true, people: [] } }, 1000);
  assert.equal(RR.out(call).recap, undefined, 'Meet and Zoom records are written as they were');
});

test('the recap is built from counts only: no name reaches it, whatever the room holds', () => {
  const rec = RR.start({ title: 'T', at: 0 });
  RR.observe(rec, { room: { on: true, people: [{ id: 'a', name: 'Ana' }], question: { id: 'q1', kind: 'short', prompt: 'Say' }, summary: { total: 2 } }, words: { id: 'q1', words: ['Ana said hi'] }, extra: { phones: 2, notes: 0, photos: 0 } }, 1000);
  const md = RR.recapMarkdown(RR.recap(rec));
  assert.ok(!/Ana|said hi/.test(md));
  assert.match(md, /Say/);
  assert.match(md, /2 answers/);
});
