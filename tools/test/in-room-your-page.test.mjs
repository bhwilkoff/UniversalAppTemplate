// Your page from today, and the end moment on a phone (research/inroom, PLAN.md, "Vision
// completion" 4): the file holds what this person did, built on their phone and sent nowhere,
// and it is offered in the end moment and while waiting if one is already saved.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { openRoomHost } from './fixtures/open-room-harness.mjs';
const require = createRequire(import.meta.url);
const MP = require('../../assets/my-page-lib.js');
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const NAMED = { 'hs-room-name': 'Test learner' };

function filled() {
  const rec = MP.blank('abc-defg-hij');
  MP.noteTitle(rec, 'A live session');
  const q = { id: 'q1', kind: 'choice', prompt: 'Which one?', choices: ['Red', 'Blue'] };
  MP.noteAnswer(rec, q, { choice: 2 }, 1);
  MP.noteAnswer(rec, { id: 'q2', of: 'q1', round: 2, kind: 'choice', prompt: 'Which one?', choices: ['Red', 'Blue'] }, { choice: 1 }, 2);
  MP.noteAnswer(rec, { id: 'q3', kind: 'short', prompt: 'What stays with you?' }, { body: 'The garden' });
  MP.noteReact(rec, 's:1', 'Why we build', 'e', 'clap');
  MP.noteReact(rec, 's:1', 'Why we build', 'e', 'clap');
  MP.noteReact(rec, 's:1', 'Why we build', 's', 'agree');
  MP.noteGroup(rec, 'n1', 'Start with the question');
  MP.noteGroup(rec, 'n2', 'Try it on a friend');
  MP.noteIdea(rec, 'Ideas for next time', 'A garden');
  MP.noteWorkbook(rec, { id: 'w1', title: 'My plan', blocks: [{ type: 'free', key: 'a', text: 'First step' }] }, { a: 'Write it down' });
  return rec;
}

test('the page holds answers per question and round, reactions beside the slide title, group notes, ideas, the workbook, and a Revisit list', () => {
  const md = MP.toMarkdown(filled(), '2026-12-13');
  assert.match(md, /^# Your page from today/);
  assert.match(md, /### Which one\?\n\n- First answer: Blue\n- Second answer: Red/, 'both rounds under one question');
  assert.match(md, /### What stays with you\?\n\n- The garden/);
  assert.match(md, /- Why we build: Agree, clap 2 times/, 'the reaction sits beside the slide’s title');
  assert.match(md, /## Notes you wrote for your group\n\n- Start with the question\n- Try it on a friend/);
  assert.match(md, /## Ideas you proposed\n\n- A garden/);
  assert.match(md, /## My plan[\s\S]*Write it down/);
  const revisit = md.split('## Revisit')[1];
  assert.ok(revisit, 'a Revisit section');
  assert.match(revisit, /- \[ \] Which one\?/); assert.match(revisit, /- \[ \] What stays with you\?/);
  assert.equal((revisit.match(/- \[ \]/g) || []).length, 2, 'each question once, not once per round');
  assert.ok(md.indexOf('## Revisit') > md.indexOf('## My plan'), 'last, to come back to');
});

test('a note taken back leaves the page, only the person’s own notes are kept, and nothing is invented', () => {
  const rec = filled();
  assert.equal(MP.noteGroup(rec, 'n1', 'again'), false, 'the same note is not kept twice');
  assert.equal(MP.forgetGroup(rec, 'n2'), true);
  assert.doesNotMatch(MP.toMarkdown(rec, 'd'), /Try it on a friend/);
  assert.equal(MP.forgetGroup(rec, 'nope'), false);
  // Negative controls: a person with no group notes and no answers has neither section.
  const bare = MP.blank('x'); MP.noteIdea(bare, 'b', 'An idea');
  const md = MP.toMarkdown(bare, 'd');
  assert.doesNotMatch(md, /group|Revisit/);
  assert.equal(MP.isEmpty(MP.blank('x')), true);
  const onlyNote = MP.blank('x'); MP.noteGroup(onlyNote, 'n', 'hi');
  assert.equal(MP.isEmpty(onlyNote), false, 'a group note alone makes a page');
  // An older saved page, with no notes, still loads.
  const st = new Map([['hs-page:old', JSON.stringify({ v: 1, code: 'old', title: 't', questions: [], ideas: [], workbooks: [] })]]);
  const old = MP.load({ getItem: (k) => st.get(k) || null, setItem() {} }, 'old');
  assert.deepEqual(old.notes, []); assert.deepEqual(old.reacts, []);
});

// SOURCE RULE: privacy: what a learner keeps never leaves the phone.
test('the page is built on the phone and goes nowhere: no network, no address field', () => {
  const lib = read('assets/my-page-lib.js');
  assert.doesNotMatch(lib, /\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|mailto:|\bemail\b|type="email"/i);
  const src = read('assets/open-room.js');
  const body = (name) => { const i = src.indexOf('function ' + name + '('); let d = 0, j = src.indexOf('{', i); const st = j; for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) break; } return src.slice(st, j + 1); };
  const mine = body('keepGroupNotes') + body('forgetGroupNote');
  assert.doesNotMatch(mine, /\bsend\(|client\.|fetch\(/, 'nothing leaves the phone');
  assert.match(mine, /n\.mine &&/, 'only notes this person wrote');
  assert.match(mine, /!room\.inperson \|\| isHost\(\)/, 'the leader’s own page is not made from the room');
  for (const f of ['room/index.html', 'addon/index.html']) assert.doesNotMatch(read(f), /type="email"|name="email"/, f);
});

async function phone(storage) {
  const h = openRoomHost({ guest: true, inRoom: true, inperson: true, storage: Object.assign({}, NAMED, storage || {}) });
  await h.advance(100);
  return h;
}
const deliver = (h, m) => h.relay.sockets.forEach((s) => s.onmessage({ data: JSON.stringify(m) }));

test('the phone keeps the notes its person wrote for the group, and drops one they take back', async () => {
  const h = await phone();
  h.relay.lead({ t: 'start', title: 'Demo', inperson: true });
  await h.advance(100);
  h.relay.lead({ t: 'tables', size: 3 });
  deliver(h, { t: 'table', table: { mark: 'B', size: 3, prompt: 'Compare', notes: [{ id: 'n1', text: 'Mine to keep', mine: true }, { id: 'n2', text: 'Someone else’s', mine: false }] } });
  await h.advance(100);
  const saved = () => JSON.parse(h.store.get('hs-page:abc-defg-hij'));
  assert.deepEqual(saved().notes.map((n) => n.text), ['Mine to keep'], 'only the note this person wrote');
  assert.ok(!h.store.get('hs-page:abc-defg-hij').includes('Someone else'), 'negative control: nobody else’s words');
  await h.advance(1000);
  const remove = h.root.querySelectorAll('.room-table-notes button').find((b) => /Remove/.test(b.textContent));
  assert.ok(remove, 'their own note can be taken back');
  remove.click(); await h.advance(0);
  assert.deepEqual(saved().notes, [], 'taken back, it leaves the page');
});

test('the end moment is the brand, one line, and the page, and nothing else', async () => {
  const h = await phone();
  h.relay.lead({ t: 'start', title: 'Demo', inperson: true });
  await h.advance(100);
  h.relay.lead({ t: 'ask', kind: 'short', prompt: 'Say more' });
  await h.advance(100);
  h.relay.sockets[0].send(JSON.stringify({ t: 'end' }));
  await h.advance(200);
  const text = h.text();
  assert.match(text, /The session has ended\./);
  assert.ok(h.buttons().some((b) => b.textContent.trim() === 'Your page from today'));
  assert.equal(h.buttons().filter((b) => b.textContent.trim() !== 'Your page from today').length, 0, 'no other control');
  assert.deepEqual(h.root.querySelectorAll('h1').map((x) => x.textContent), ['The session has ended.']);
  assert.ok(!/Say more|Start a session|Run your own|Sign in|Reconnecting|workbook/i.test(text), 'nothing left of the session, and no pitch');
  assert.ok(h.root.querySelector('.moment-brand'), 'the brand mark');
  assert.equal(h.root.querySelectorAll('input, textarea').length, 0, 'no field, so no address is asked');
});

test('while waiting, a saved page keeps its button; with none saved there is no button', async () => {
  const rec = filled();
  const saved = await phone({ 'hs-page:abc-defg-hij': JSON.stringify(rec) });
  assert.match(saved.text(), /You have joined the room\./);
  assert.ok(saved.buttons().some((b) => b.textContent.trim() === 'Your page from today'), 'a saved page can be got while waiting');
  const none = await phone();
  assert.ok(!none.buttons().some((b) => b.textContent.trim() === 'Your page from today'), 'negative control: nothing saved, no button');
});
