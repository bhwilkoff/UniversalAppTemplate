// See the answers after answering, rule 7 (ADDON-DESIGN.md): changing a sent
// answer hides everyone's again until the change is sent. Commit first, then
// compare, every time; there is no Take back, and a reveal never hides.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { makeWindow } from './fixtures/mini-dom.mjs';
const require = createRequire(import.meta.url);
const L = require('../../assets/live-lib.js');
globalThis.LiveLib = L;
const A = require('../../assets/addon-lib.js');
const at = (p) => new URL('../../' + p, import.meta.url).pathname;
const read = (p) => readFileSync(at(p), 'utf8');

const choice = { id: 'k1', state: 'open', kind: 'choice', prompt: 'Which?', choices: ['A', 'B', 'C'], show_tally: false, see_after: true };

test('an unsent change to a sent answer is a change; the same answer, or no answer yet, is not', () => {
  const sent = { choice: 2, body: null, value: null };
  assert.equal(L.changing(choice, sent, null), false, 'nothing touched');
  assert.equal(L.changing(choice, sent, { choice: 2 }), false, 'back where it started');
  assert.equal(L.changing(choice, sent, { choice: 3 }), true);
  assert.equal(L.changing(choice, null, { choice: 3 }), false, 'a first answer is not a change');
  const words = { kind: 'words', prompt: 'One word', choices: null, see_after: true };
  assert.equal(L.changing(words, { body: 'calm' }, { body: 'calm ' }), false, 'spaces are not a change');
  assert.equal(L.changing(words, { body: 'calm' }, { body: 'calmer' }), true);
  assert.equal(L.changing(words, { body: 'calm' }, { body: '' }), true, 'words cleared are a change');
  const multi = { kind: 'multi', choices: ['A', 'B', 'C'] };
  assert.equal(L.changing(multi, { value: [1, 2] }, { picks: [1, 2] }), false, 'a saved row and a draft compare by what they say');
  assert.equal(L.changing(multi, { value: [1, 2] }, { picks: [1] }), true);
  assert.equal(L.changing(multi, { picks: [1, 2] }, { picks: [2] }), true, 'an open room’s answer shape');
  const dot = { kind: 'dot', points: 1 };
  assert.equal(L.changing(dot, { value: [{ x: 0.5, y: 0.5 }] }, { dots: [{ x: 0.5, y: 0.5 }] }), false);
  assert.equal(L.changing(dot, { value: [{ x: 0.5, y: 0.5 }] }, { dots: [{ x: 0.2, y: 0.5 }] }), true);
  const rank = { kind: 'rank', choices: ['A', 'B', 'C'] };
  assert.equal(L.changing(rank, { order: [1, 2, 3] }, { order: [2, 1, 3] }), true);
});

test('while an answer is being changed, the results it saw after answering hide; a reveal never does', () => {
  const sent = { choice: 2 };
  assert.equal(L.seesResults(choice, sent), true);
  assert.equal(L.seesResults(choice, sent, false, true), false, 'changing hides them');
  assert.equal(L.seesResults(Object.assign({}, choice, { show_tally: true }), sent, false, true), true, 'revealed to everyone');
  assert.equal(L.seesResults(choice, sent, true, true), true, 'a part that shows the results');
});

test('their own stage hides the results too while their panel holds a change', () => {
  const state = (changing) => ({
    onStage: { kind: 'check', id: 'k1' }, checks: [choice], answerable: true,
    mineOf: () => ({ choice: 2 }), changingOf: () => changing,
    results: { k1: { total: 3, counts: [1, 2, 0] } }
  });
  assert.ok(A.stageView(state(false)).count, 'answered: the results show');
  assert.equal(A.stageView(state(true)).count, null, 'changing: no results');
});

// The panel's answer form, as the learner's panel draws it.
function form(check, given, opts) {
  const w = makeWindow();
  ['assets/panel-controls.js', 'assets/live-lib.js', 'assets/question-view.js'].forEach((f) => w.load(at(f)));
  const flips = [];
  const f = w.QuestionView.answer(check, given, Object.assign({ onSend: () => null, onChanging: (c) => flips.push(c) }, opts || {}));
  w.document.body.appendChild(f);
  return { w, f, flips };
}

test('the answer form says when a sent answer starts and stops being changed, and Change my answer stays the one control', () => {
  const words = { id: 'k3', state: 'open', kind: 'words', prompt: 'One word', choices: null, see_after: true, show_tally: false };
  const { w, f, flips } = form(words, { choice: null, body: 'calm', value: null });
  const input = f.querySelector('input');
  const type = (v) => { input.value = v; input.dispatchEvent(new w.Event('input', { bubbles: true })); };
  type('calmer');
  assert.deepEqual(flips, [true]);
  type('calmest');
  assert.deepEqual(flips, [true], 'still changing: no second flip');
  type('calm');
  assert.deepEqual(flips, [true, false], 'back where it started');
  const buttons = f.querySelectorAll('button').map((b) => b.textContent.trim());
  assert.ok(buttons.includes('Change my answer'));
  assert.equal(buttons.some((t) => /take back/i.test(t)), false, 'no Take back my answer');
});

test('a dot question’s other dots leave the field while a placed dot is being moved', () => {
  const dot = { id: 'k2', state: 'open', kind: 'dot', prompt: 'Where?', points: 1, see_after: true, show_tally: false };
  const all = [{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.9 }];
  const { f, flips } = form(dot, { value: [{ x: 0.5, y: 0.5 }] }, { all, hideWhileChanging: true, draft: { dots: [{ x: 0.3, y: 0.3 }] } });
  const others = () => f.querySelectorAll('.dot').filter((d) => !d.classList.contains('is-mine')).length;
  assert.equal(others(), 0, 'a held change starts with the others hidden');
  assert.equal(f.querySelectorAll('.dot.is-mine').length, 1, 'their own dot stays');
  assert.deepEqual(flips, [], 'nothing flips at the start');
  const back = form(dot, { value: [{ x: 0.5, y: 0.5 }] }, { all, hideWhileChanging: true });
  assert.equal(back.f.querySelectorAll('.dot').filter((d) => !d.classList.contains('is-mine')).length, 2, 'with nothing changed, everyone’s show');
});

test('the learner’s panel and stage both follow the change', () => {
  const src = read('assets/addon.js');
  assert.match(src, /changingOf: function \(k\) \{ return L\.changing\(k, myAnswer\(k\), drafts\[k\.id\]\); \}/, 'the stage hears of a change');
  assert.match(src, /onChanging: function/, 'the panel hides its results while changing');
  const room = read('assets/open-room.js');
  assert.match(room, /L\.changing\(/, 'an open room’s panel hides them too');
});

// Real call, December 4, 2026: undoing a change back to the sent answer
// left Change my answer filled. The button weighs the change itself
// (L.changing), not whether anything was ever touched.
test('Change my answer fills only while the answer differs from the one sent', () => {
  const words = { id: 'k4', state: 'open', kind: 'words', prompt: 'One word', choices: null, see_after: true, show_tally: false };
  const { w, f } = form(words, { choice: null, body: 'calm', value: null });
  const input = f.querySelector('input');
  const send = f.querySelectorAll('button').find((b) => b.textContent.trim() === 'Change my answer');
  const filled = () => send.classList.contains('ctl-primary') || send.classList.contains('ctl-yield');
  const type = (v) => { input.value = v; input.dispatchEvent(new w.Event('input', { bubbles: true })); };
  assert.equal(filled(), false, 'nothing changed yet');
  type('calmer');
  assert.equal(filled(), true, 'a change to send');
  type('calm');
  assert.equal(filled(), false, 'back to the sent answer: outlined again');
});
