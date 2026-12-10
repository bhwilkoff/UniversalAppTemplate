// The Session tab: one card, one button (ADDON-DESIGN.md; Ben chose "A: One
// card, one button" on December 9, 2026). The frame's second line, the bar's
// Next and the line under it, when Everyone folds to one line, and the
// board part's controls following the stage. Both panels ask PartCardLib.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const K = require('../../assets/part-card-lib.js');
const read = (f) => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');

test('the frame’s second line: where the session is, in a few words', () => {
  assert.equal(K.stepWords(0, 6), '1 of 6');
  assert.equal(K.stepWords(5, 6), '6 of 6');
  assert.equal(K.stepWords(-1, 6), '6 parts');
  assert.equal(K.stepWords(-1, 1), '1 part');
  assert.equal(K.stepWords(-1, 0), '');
});

test('the stage line names what is up, in the lexicon’s words', () => {
  assert.equal(K.stageWords({ closed: true }), 'Stage: closed');
  assert.equal(K.stageWords({ slide: { at: 1, count: 3 }, says: 'This part’s slides' }), 'Stage: slide 2 of 3');
  assert.equal(K.stageWords({ says: 'This part’s slides' }), 'Stage: slides');
  assert.equal(K.stageWords({ says: 'This part’s slide' }), 'Stage: the slide');
  assert.equal(K.stageWords({ says: 'This part’s title' }), 'Stage: the title');
  assert.equal(K.stageWords({ says: 'The question' }), 'Stage: the question');
  assert.equal(K.stageWords({ says: 'A card' }), 'Stage: a card');
  assert.equal(K.stageWords({ says: 'Ada Lovelace’s app' }), 'Stage: Ada Lovelace’s app');
  assert.equal(K.stageWords({ panels: true, says: 'The question' }), 'In panels: the question');
  // A slide count wins only while the stage holds the slides.
  assert.equal(K.stageWords({ slide: { at: 0, count: 3 }, says: 'The question' }), 'Stage: the question');
  for (const w of ['This part', 'Stage, in their panel']) assert.doesNotMatch(K.stageWords({ says: 'This part’s slides' }), new RegExp(w));
});

const STOPS = [{ slide: 0, shown: 0 }, { slide: 1, shown: 1 }, { slide: 1, shown: 2 }, { slide: 1, shown: 3 }, { slide: 2, shown: 0 }];
test('Next always reads Next, and the line under it says what the press does', () => {
  assert.deepEqual(K.nextButton({ label: 'Next slide' }, { stops: STOPS, at: 0 }), { label: 'Next', sub: 'Slide 2 of 3', aria: 'Next: Slide 2 of 3', disabled: false });
  assert.equal(K.nextButton({ label: 'Next point' }, { stops: STOPS, at: 1 }).sub, 'Point 2 of 3');
  assert.equal(K.nextButton({ label: 'Next point' }, { stops: STOPS, at: 2 }).sub, 'Point 3 of 3');
  assert.equal(K.nextButton({ label: 'Next slide' }, { stops: STOPS, at: 3 }).sub, 'Slide 3 of 3');
  assert.deepEqual(K.nextButton({ label: 'Next: Who would you build for?' }), { label: 'Next', sub: 'Who would you build for?', aria: 'Next: Who would you build for?', disabled: false });
  assert.equal(K.nextButton({ label: 'Open the main stage' }).sub, 'Open the main stage');
  assert.equal(K.nextButton({ label: 'Open the main stage' }).label, 'Next');
  assert.equal(K.nextButton({ label: 'Start the session' }).sub, 'Start the session');
  assert.equal(K.nextButton({ label: 'Start the slides' }).sub, 'Start the slides');
  assert.equal(K.nextButton({ label: 'Show: Your plans' }).sub, 'Your plans');
  assert.deepEqual(K.nextButton({ label: 'Last part', disabled: true }), { label: 'Next', sub: 'Last part', aria: 'Next: Last part', disabled: true });
  assert.equal(K.nextButton({ label: 'Last slide', disabled: true }).sub, 'Last slide');
  // Without the stops, the words still say what comes.
  assert.equal(K.nextButton({ label: 'Next slide' }).sub, 'The next slide');
  assert.equal(K.nextButton({ label: 'Next point' }).sub, 'The next point');
});

test('a part’s own action keeps its own exact words, with no line under it', () => {
  assert.deepEqual(K.nextButton({ label: 'Close the question' }), { label: 'Close the question', sub: '', aria: 'Close the question', disabled: false });
  assert.equal(K.nextButton({ label: 'Write your slides' }).label, 'Write your slides');
  assert.equal(K.nextButton(null), null);
});

test('Everyone opens only when it has something; otherwise one line says who is here', () => {
  const open = K.roomLines({ open: 2, total: 9, missing: ['Ana', 'Bo'] });
  assert.deepEqual(K.everyone(open), { full: false, line: '2 of 9 here' });
  assert.deepEqual(K.everyone(K.roomLines({ open: 2, total: 9, guests: 1 })), { full: false, line: '2 of 9 here, 1 guest' });
  assert.deepEqual(K.everyone([]), { full: false, line: '' });
  assert.equal(K.everyone(K.roomLines({ open: 4, total: 9, asking: true, here: 4, answered: 1 })).full, true, 'answers coming');
  assert.equal(K.everyone(K.roomLines({ open: 4, total: 9, ready: 1 })).full, true, 'someone ready to show');
  assert.equal(K.everyone(K.roomLines({ open: 4, total: 9, help: 2 })).full, true, 'someone asking for help');
  assert.equal(K.everyone(open, { more: true }).full, true, 'something of its own below (a queue, a request)');
});

test('the board part’s controls follow what the stage shows', () => {
  assert.equal(K.boardOn({ mode: 'scene', scene: { board: 'https://x/board' } }), true);
  assert.equal(K.boardOn({ mode: 'scene', scene: { title: 'Draw the first screen' } }), false, 'the part’s title is up, not the board');
  assert.equal(K.boardOn({ mode: 'slides' }), false, 'the part’s slides are up');
  assert.equal(K.boardOn(null), false);
  assert.deepEqual(K.actions('board', { boardUp: K.boardOn({ mode: 'slides' }) }).map((a) => a.id), ['board-up']);
  const src = read('assets/addon.js');
  const at = src.indexOf("if (kind === 'board') st.boardUp");
  assert.ok(at > 0);
  assert.match(src.slice(at, at + 200), /PK\.boardOn\(currentView\(\)\)/, 'the cohort panel asks what the stage shows, not only its pin');
  // Opening the board puts the board up, even over a part that has slides.
  assert.match(src, /id === 'board-up'\) return withStage\(function \(\) \{ setPin\(\{ kind: 'board' \}\); \}\)/);
});

test('slides step from the bar’s Next and the thumbnails, with no Previous and Next slide of their own', () => {
  assert.deepEqual(K.actions('slides', { slide: { at: 0, count: 4 } }), []);
  assert.doesNotMatch(read('assets/part-card.js'), /'Previous slide'/);
});

// Rule 6 (H4, December 9, 2026): a rooms part keeps one heading while the
// rooms run or come back; their state is a line, never a second heading, and
// the frame has no chip repeating it.
test('rooms states are lines under the one heading, with no repeating chip', () => {
  const read = (f) => readFileSync(new URL('../../assets/' + f, import.meta.url), 'utf8');
  for (const f of ['breakouts.js', 'open-room.js']) {
    assert.ok(!/el\('h3', null, [^)]*'(In breakouts|Coming back)'/.test(read(f)), f + ' draws a rooms state as a heading');
  }
  assert.ok(!/text: 'In breakouts'|text: 'Coming back'/.test(read('addon.js')), 'the frame still has a rooms chip');
});

// Rule 9 (H5, December 9, 2026): while the board covers a part's slides, Next
// reads Back to the slides and takes the board down, before any slide step.
test('Next over the board reads Back to the slides and comes before slide steps', () => {
  const PK = require('../../assets/part-card-lib.js');
  const b = PK.nextButton({ label: 'Back to the slides' }, {});
  assert.equal(b.label, 'Next');
  assert.equal(b.sub, 'Back to the slides');
  const src = read('assets/addon.js');
  const board = src.indexOf("S.onStage.kind === 'board' && info) return { label: 'Back to the slides', go: 'unpin' }");
  const step = src.indexOf("if (info && info.next !== 'Next part') return { label: info.next, go: 'step' };");
  assert.ok(board > 0 && step > board, 'the board check must come before the slide step');
  assert.ok(src.includes("if (n.go === 'unpin') return setPin(null);"), 'the press takes the board down');
});

// Rule 3 (H5, December 9, 2026): the leader's card had "What you heard in
// week 1's checks shows here once you write it in Sessions" under Everyone.
test('no empty-state caption for what the leader heard', () => {
  assert.ok(!read('assets/addon.js').includes('checks shows here once you write it'));
});

// A learner's Take it back is a delete, which realtime cannot filter by
// cohort; the panel must hear deletes on its queue and requests unfiltered
// (H5, December 9, 2026: "Ready to show" stayed after the learner took it back).
test('the leader panel hears deletes on live_queue and live_requests without a filter', () => {
  const src = read('assets/addon.js');
  assert.ok(/event: 'DELETE', schema: 'public', table: t \}/.test(src), 'no unfiltered DELETE listener');
  assert.ok(/live_queue: function \(\) \{ return S\.items; \}, live_requests: function \(\) \{ return S\.requests; \}/.test(src));
});
