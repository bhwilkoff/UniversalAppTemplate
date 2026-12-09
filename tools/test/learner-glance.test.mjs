// Learners see (ADDON-DESIGN.md): the leader's miniature and the learner's
// own panel come from the same answers in AddonLib.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const lib = createRequire(import.meta.url)('../../assets/addon-lib.js');
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

test('a learner’s heading says what to do now, and nothing when there is nothing to do', () => {
  assert.equal(lib.learnerHead({ waiting: true }), 'Answer the question');
  assert.equal(lib.learnerHead({ waiting: true, reflection: true }), '');
  assert.equal(lib.learnerHead({ waiting: true, showing: 'board' }), 'Answer the question');
  assert.equal(lib.learnerHead({ showing: 'board' }), 'Propose an idea, and vote');
  assert.equal(lib.learnerHead({ showing: 'page' }), 'Try the website on your screen');
  assert.equal(lib.learnerHead({}), '');
  assert.equal(lib.learnerHead(), '');
});

test('a model up is never called a website: nothing to try while the leader shows it, and the model to try otherwise', () => {
  assert.equal(lib.learnerHead({ showing: 'page', model: 'lead' }), '');
  assert.equal(lib.learnerHead({ showing: 'page', model: 'own' }), 'Try the model on your screen');
  assert.equal(lib.learnerHead({ showing: 'page', model: 'together' }), 'Move the model together on your screen');
  assert.equal(lib.learnerHead({ waiting: true, showing: 'page', model: 'lead' }), 'Answer the question');
  assert.equal(lib.learnerSees({ showing: 'page', model: 'lead', stage: { on: true, view: null } }).head, '');
  const url = 'https://ideasatplay.org/play/praise-or-yell-5ad08e?v=4';
  assert.equal(lib.stageSays({ mode: 'page', page: { url, name: 'Praise or Yell?' } }), 'A model: “Praise or Yell?”');
  assert.equal(lib.stageSays({ mode: 'page', page: { url, name: '' } }), 'A model');
  assert.equal(lib.stageSays({ mode: 'page', page: { url: 'https://example.org/', name: 'Mine' } }), 'A website');
});

test('a learner’s first words: the first part before the session, a part’s words only when it has no slides', () => {
  assert.equal(lib.learnerWhat(null, { name: 'Welcome back' }), 'First: Welcome back');
  assert.equal(lib.learnerWhat(null, null), '');
  assert.equal(lib.learnerWhat({ slides: 'x', what: 'Hidden' }), '');
  assert.equal(lib.learnerWhat({ what: 'Build it.\n\nThen show it.' }), 'Build it.');
});

test('an open question leads what learners see, with its choices, and Ask your leader waits below', () => {
  const g = lib.learnerSees({ title: 'Check in', question: { prompt: 'Ready?', kind: 'choice', labels: ['Yes', 'No'] }, stage: { on: true, view: { mode: 'check', kind: 'choice', prompt: 'Ready?' } } });
  assert.equal(g.head, 'Answer the question');
  assert.deepEqual(g.sections.map((s) => [s.kind, s.full]), [['question', true], ['work', false], ['ask', false]]);
  assert.deepEqual(g.sections[0].choices, ['Yes', 'No']);
  assert.deepEqual(g.stage, { where: 'main', says: 'The question “Ready?”, with buttons to answer' });
});

test('a written question shows a box, on the stage and in the panel', () => {
  const g = lib.learnerSees({ question: { prompt: 'Your next prompt', kind: 'short' }, stage: { on: true, view: { mode: 'check', kind: 'short', prompt: 'Your next prompt' } } });
  assert.equal(g.sections[0].writes, true);
  assert.equal(g.sections[0].choices, null);
  assert.match(g.stage.says, /a box to write in$/);
});

test('on a showing part, Show your work leads with its three routes, and the stage is the one chosen', () => {
  const g = lib.learnerSees({ presenter: true, custom: true, stage: { on: true, view: { mode: 'scene', scene: {} } } });
  assert.equal(g.sections[0].kind, 'work');
  assert.equal(g.sections[0].full, true);
  // A cohort of its own shape is any course, so its link is to work, not an app (PanelWords).
  assert.deepEqual(g.sections[0].choices, [{ label: 'On everyone’s stage', filled: true }, { label: 'Everyone opens it in their own tab', filled: false }, { label: 'Share my screen', filled: false }]);
  assert.equal(g.sections.filter((s) => s.kind === 'work').length, 1);
  const weekly = lib.learnerSees({ presenter: true, stage: { on: true, view: { mode: 'scene', scene: {} } } });
  assert.deepEqual(weekly.sections[0].choices.map((c) => c.label), ['On everyone’s stage', 'Everyone opens it in their own tab', 'Share my screen']);
});

test('with nothing asked, the top section is drawn whole: Show your work, or Ask your leader without an app section', () => {
  const g = lib.learnerSees({ stage: {} });
  assert.deepEqual(g.sections.map((s) => [s.kind, s.full]), [['work', true], ['ask', false]]);
  const c = lib.learnerSees({ custom: true, stage: {} });
  assert.deepEqual(c.sections.map((s) => [s.kind, s.full]), [['ask', true]]);
});

test('rooms come first, then the question, then Propose and vote', () => {
  const g = lib.learnerSees({ rooms: true, showing: 'board', question: { prompt: 'Q', kind: 'choice', labels: ['a'] }, stage: {} });
  assert.deepEqual(g.sections.filter((s) => s.full).map((s) => s.kind), ['room', 'question', 'board']);
});

test('with no main stage, the stage is in each learner’s panel, and a leader’s slide editor is never what learners see', () => {
  const g = lib.learnerSees({ stage: { on: false, view: { mode: 'studio', part: { name: 'Intro' } } } });
  assert.deepEqual(g.stage, { where: 'panel', says: 'This part’s slide' });
  assert.equal(lib.learnerStageSays({ mode: 'check', kind: 'choice', prompt: 'Q', shown: { text: 'x' } }), 'One answer, under the open question');
  assert.equal(lib.learnerStageSays(null), 'Nothing yet');
});

test('which Show your work each person has comes only from what is recorded', () => {
  const verdicts = { 'https://a.github.io/': { ok: true }, 'https://b.example/': { ok: false, why: 'refuses' }, 'https://c.example/': { ok: false, why: 'unreachable' } };
  const people = [
    { id: '1', name: 'Ada', app: 'https://a.github.io/' },
    { id: '2', name: 'Bo', app: 'https://b.example/' },
    { id: '3', name: 'Cy', app: 'https://c.example/' },
    { id: '4', name: 'Dee', app: null },
    { id: '5', name: 'Eve', app: null },
    { id: '6', name: 'Fay', app: 'https://unchecked.example/' }
  ];
  assert.deepEqual(lib.workVariants(people, { 5: true }, (u) => verdicts[u] || null), [
    { label: 'Everyone opens it in their own tab', names: ['Bo', 'Cy'] },
    { label: 'Asked for their app’s address', names: ['Dee'] }
  ]);
  assert.deepEqual(lib.workVariants([], {}, () => null), []);
  assert.deepEqual(lib.workVariants([{ id: '1', name: 'Ada', app: 'https://x/' }], null, null), []);
});

test('an open room’s view for everyone else follows the order guestNow draws', () => {
  assert.deepEqual(lib.guestParts({}), ['follow']);
  assert.deepEqual(lib.guestParts({ groups: [{}], workbook: { open: true }, worksOpen: true, show: 'question', question: { open: true } }), ['groups', 'workbook', 'works', 'question']);
  assert.deepEqual(lib.guestParts({ show: 'question', question: { open: false } }), ['follow']);
  assert.deepEqual(lib.guestParts({ show: 'board', workbook: { open: false } }), ['board']);
});

test('the host sees what everyone else sees, from the same parts and the stage’s own view', () => {
  const room = { title: 'Demo', hostName: 'Ben', worksOpen: true, show: 'question', question: { prompt: 'Which?', kind: 'scale', choices: [], open: true } };
  const g = lib.guestSees(room, { stageOn: true, view: { mode: 'check', kind: 'scale', prompt: 'Which?' }, labels: ['1', '2', '3'] });
  assert.equal(g.title, 'Demo');
  assert.deepEqual(g.sections.map((s) => s.kind), ['work', 'question']);
  assert.deepEqual(g.sections[1].choices, ['1', '2', '3']);
  assert.equal(g.stage.where, 'main');
  const quiet = lib.guestSees({ hostName: 'Ben' }, { stageOn: false });
  assert.deepEqual(quiet.sections, [{ kind: 'follow', title: 'With Ben, on the main stage.', full: true }]);
  assert.deepEqual(quiet.stage, { where: 'none', says: 'No main stage is open' });
  assert.equal(lib.followLine({}), 'Follow along on the main stage.');
});

test('a room’s stage words cover drawing together and a clock', () => {
  assert.equal(lib.stageSays({ mode: 'roomdraw' }), 'Drawing together');
  assert.equal(lib.stageSays({ mode: 'part', roomClock: true, part: { name: 'Build' } }), 'A clock: “Build”');
  assert.equal(lib.stageSays({ mode: 'part', part: { name: 'Build' } }), 'This part’s title');
  assert.equal(lib.stageSays({ mode: 'part' }), 'Nothing yet');
});

test('the people whose stage is not open are named, never the host', () => {
  const room = { host: 'h', people: [{ id: 'h', name: 'Ben' }, { id: 'a', name: 'Ada' }, { id: 'b', name: '' }], stages: ['h'] };
  assert.deepEqual(lib.stagesNotOpen(room), ['Ada', 'A guest']);
  assert.deepEqual(lib.stagesNotOpen({ host: 'h', people: [{ id: 'a', name: 'Ada' }], stages: ['a'] }), []);
  assert.deepEqual(lib.stagesNotOpen(null), []);
});

// The learner's own panel and the leader's card share one decision, so neither
// panel may decide it again by itself.
test('both panels draw what learners see from AddonLib, never from their own copy', () => {
  const addon = read('assets/addon.js'), room = read('assets/open-room.js');
  assert.match(addon, /A\.learnerHead\(/);
  assert.match(addon, /A\.learnerWhat\(/);
  assert.match(addon, /A\.learnerSees\(/);
  assert.doesNotMatch(addon, /'Answer the question'/);
  assert.doesNotMatch(addon, /What learners see now'\)\)/);
  assert.match(room, /A\.guestParts\(room\)/);
  assert.match(room, /A\.guestSees\(/);
  for (const page of ['addon/index.html', 'room/index.html']) {
    const html = read(page);
    assert.ok(html.indexOf('/assets/learner-glance.js') > 0 && html.indexOf('/assets/learner-glance.js') < html.indexOf('/assets/open-room.js'), page);
  }
});

test('Questions for everyone: the learner is asked for a question, not an idea', () => {
  assert.equal(lib.learnerHead({ showing: 'board', questions: true }), 'Ask a question, and vote');
  assert.equal(lib.learnerHead({ showing: 'board' }), 'Propose an idea, and vote');
  const board = lib.learnerSees({ showing: 'board', questions: true, custom: true }).sections.filter((x) => x.kind === 'board')[0];
  assert.deepEqual([board.title, board.button], ['Ask a question', 'Ask']);
});
