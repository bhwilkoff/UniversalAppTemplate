// The panel folds what is not for this moment, in a call and in Zoom's narrow
// sidebar. Driven on the drawn panel (fixtures/open-room-harness.mjs), so a
// renamed variable stays green and a broken fold goes red.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { openRoomHost } from './fixtures/open-room-harness.mjs';

const WB = [{ type: 'free', text: 'What did you notice?' }];
const folds = (h) => h.root.querySelectorAll('details.open-tool-fold').map((d) => d.querySelector('summary').textContent);

async function leader(parts) {
  const h = openRoomHost({ storage: { 'hs-room-plan': JSON.stringify({ title: 'Drive session', goals: [], parts, at: null }), 'hs-room-talk': '' } });
  await h.advance(100);
  await h.press('Start a session');
  await h.advance(100);
  return h;
}
function lead(h, m) {
  const did = h.RL.apply(h.relay.room, { pid: h.relay.room.host, name: 'Host', hostHere: true, isHere: () => true, present: [] }, m, h.clock.t, { shuffle: (x) => x });
  assert.ok(!did.error, did.error);
  h.relay.flush();
}
const CARDS = [{ kind: 'card', title: 'Read', body: 'Read one page.' }, { kind: 'card', title: 'Talk', body: 'Say one line.' }];

// MEASURES (feature): the leader's panel starts at the top of each new part, and stays put while the same part redraws
// IF RED (2): hold the merge; a leader would be left mid-panel, or thrown to the top while working
// SEEN RED: assets/open-room.js: `if (newPart) { var scroller` -> `if (false) { var scroller`
test('the leader panel goes back to the top when the part changes', async () => {
  const h = await leader(CARDS);
  await h.press('Next: Read');
  const scroller = h.root.querySelector('.p2-body');
  assert.ok(scroller, 'the panel has a scrolling body');
  scroller.scrollTop = 200;
  lead(h, { t: 'card', body: 'Read two pages.' });
  await h.advance(100);
  assert.equal(scroller.scrollTop, 200, 'the same part redrawn keeps the place');
  await h.press('Next: Talk');
  assert.equal(scroller.scrollTop, 0);
});

// MEASURES (feature): a video or workbook left up from an earlier part is one folded row, so this part's controls are in view
// IF RED (2): hold the merge; old controls would push the current part's off the screen
// SEEN RED: assets/open-room.js: `vFold.appendChild(vb); part.appendChild(vFold);` -> `vFold.open = true; vFold.appendChild(vb); part.appendChild(vFold);`
test('a leader sees a video or workbook from an earlier part as one folded row', async () => {
  const h = await leader(CARDS);
  await h.press('Next: Read');
  lead(h, { t: 'video', src: { kind: 'youtube', id: 'dQw4w9WgXcQ' } });
  lead(h, { t: 'workbook', title: 'Notes', blocks: WB });
  await h.advance(100);
  await h.press('Next: Talk');
  await h.advance(100);
  assert.deepEqual(folds(h).sort(), ['Still open: Notes', 'Still open: the video']);
  assert.ok(h.root.querySelectorAll('details.open-tool-fold').every((d) => !d.open), 'closed until asked for');
});

// MEASURES (feature): a learner with a question live sees the question first, the open workbook folded under it
// IF RED (2): hold the merge; learners would miss the question under a workbook
// SEEN RED: assets/open-room.js: `if (has('question')) { wbFold =` -> `if (false) { wbFold =`
test('a learner with a question live sees it first, with an open workbook folded under it', async () => {
  const h = openRoomHost({ guest: true, storage: { 'hs-room-name': 'Test learner' } });
  await h.advance(100);
  h.relay.lead({ t: 'start', title: 'Demo' });
  h.relay.lead({ t: 'workbook', title: 'Notes', blocks: WB });
  h.relay.lead({ t: 'ask', kind: 'choice', prompt: 'Which one?', choices: ['A', 'B'] });
  await h.advance(100);
  assert.deepEqual(folds(h), ['Workbook, still open: Notes']);
  const said = h.text();
  assert.ok(said.indexOf('Which one?') >= 0 && said.indexOf('Which one?') < said.indexOf('Workbook, still open'), said);
});

// MEASURES (function): a finished clock in Zoom stops saying Time is up after twenty seconds, and stays elsewhere
// IF RED (1): fix when next in the clock
// SEEN RED: assets/addon-lib.js: `var Z = /[?&](in|from)=zoom(&|$)|` -> `var Z = /[?&](in|from)=never(&|$)|`
test('in Zoom a finished clock stops saying Time is up after twenty seconds; elsewhere it stays', () => {
  const lib = readFileSync(new URL('../../assets/addon-lib.js', import.meta.url), 'utf8');
  const make = (search) => { const ctx = { location: { search }, window: {}, Math, Number, Date, JSON, Object, Array, String, RegExp, Promise, setTimeout, clearTimeout, console }; ctx.globalThis = ctx; vm.runInNewContext(lib, ctx); return ctx.window.AddonLib || ctx.AddonLib; };
  const Z = make('?in=zoom'), M = make('?c=abc');
  assert.equal(Z.timeLeft(1000, 1000 + 5000), 0);
  assert.equal(Z.timeLeft(1000, 1000 + 21000), null);
  assert.equal(M.timeLeft(1000, 1000 + 21000), 0);
  assert.equal(Z.timeLeft(10000, 4000), 6);
});

// MEASURES (feature): in Zoom the start screen folds the rarer ways to open into one row; a call in Meet has no such row
// IF RED (2): hold the merge; the narrow sidebar fills with buttons
// SEEN RED: assets/open-room.js: `if (more.children.length > 1) wrap.appendChild(more);` -> ``
test('in Zoom the start screen folds the rarer ways to open into one row', async () => {
  const more = async (search) => {
    const h = openRoomHost({ search });
    await h.advance(100);
    return h.root.querySelectorAll('details.open-more').filter((d) => d.querySelector('summary')).map((d) => d.querySelector('summary').textContent);
  };
  assert.deepEqual(await more('?in=zoom'), ['More ways to open']);
  assert.deepEqual(await more(''), []);
});
