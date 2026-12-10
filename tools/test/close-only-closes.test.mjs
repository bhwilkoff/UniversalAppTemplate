// Close the question only ends answering (Ben, December 9, 2026, choosing
// "Close only; Next stays separate"). In a real call the bar's Close the
// question also replaced the answer on the stage and moved the session on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { apply, blank, publicRoom } from '../rooms/room-logic.js';
const require = createRequire(import.meta.url);
globalThis.LiveLib = require('../../assets/live-lib.js');
const R = require('../../assets/room-lib.js');
const A = require('../../assets/addon-lib.js');
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

const H = { pid: 'h', name: 'Hana', isHere: () => true }, B = { pid: 'b', name: 'Bo', isHere: () => true };
function asked() {
  const r = blank();
  apply(r, H, { t: 'start', title: 'Hello' }, 1);
  apply(r, H, { t: 'talk', text: '# One', show: true }, 2);
  apply(r, H, { t: 'ask', kind: 'short', prompt: 'Why?' }, 3);
  apply(r, B, { t: 'answer', id: r.question.id, body: 'Because' }, 4);
  return r;
}

test('closing leaves an answer that is up on the stage', () => {
  const r = asked();
  assert.equal(apply(r, H, { t: 'pin', id: r.aids.b }, 5).error, undefined);
  assert.equal(r.show, 'answer');
  apply(r, H, { t: 'close' }, 6);
  assert.equal(r.question.open, false, 'answering ends');
  assert.equal(r.show, 'answer', 'the answer stays up');
  assert.equal(r.pin, 'a1');
});

test('closing leaves the question and its answers on the stage', () => {
  const r = asked();
  apply(r, H, { t: 'close' }, 6);
  assert.equal(r.question.open, false);
  assert.equal(r.show, 'question', 'not back to the slides');
  const v = R.toView(publicRoom(r, null, 6), { addon: A, you: 'h' });
  assert.equal(v.mode, 'check', 'the stage still shows the question');
  assert.equal(v.answerable, false);
  const l = R.toView(publicRoom(r, null, 6), { addon: A, you: 'b', mine: { body: 'Because' } });
  assert.equal(l.mode, 'check');
  assert.equal(l.answerable, false, 'nobody answers a closed question');
});

test('after Close the bar offers the next part, and never closes again', () => {
  const r = asked();
  apply(r, H, { t: 'close' }, 6);
  const room = publicRoom(r, null, 6);
  const planNext = { title: 'In groups', part: 2 };
  const step = R.nextStep(room, { stageOn: true, stops: [{ slide: 0, shown: 0 }], planNext, planned: true, partKind: 'talk' });
  assert.deepEqual([step.label, step.act], ['Next: In groups', 'part']);
  const open = R.nextStep(publicRoom(asked(), null, 6), { stageOn: true, stops: [], planNext, planned: true, partKind: 'talk' });
  assert.equal(open.act, 'close', 'while answering is open, Close the question');
});

test('a cohort’s Close keeps the question’s answers on the stage', () => {
  const s = read('assets/addon.js');
  const closes = s.split('\n').filter((l) => /id === 'close'|offLabel: 'Close it'|button\('Close it', 'outline'/.test(l));
  assert.equal(closes.length, 3, 'the part card, the Tools tile, and the question’s own card');
  closes.forEach((l) => {
    assert.doesNotMatch(l, /setPin\(null\)/, 'Close never clears the stage');
    assert.match(l, /results: true \}\)/, 'the closed question stays up with its answers');
  });
});
