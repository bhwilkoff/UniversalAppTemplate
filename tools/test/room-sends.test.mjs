// Sending content into the rooms, in the panels and on a room's stage
// (ADDON-DESIGN.md, "Sending content into the rooms (B5, December 9,
// 2026)"). Ben, December 5, 2026: "I'd really like to be able to launch any
// kind of content into a breakout, including workbooks, boards, or other
// question types."
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
globalThis.LiveLib = require('../../assets/live-lib.js');
globalThis.SlidesLib = require('../../assets/slides-lib.js');
const RS = require('../../assets/room-sends-lib.js');
const A = require('../../assets/addon-lib.js');
const R = require('../../assets/room-lib.js');

const G = '11111111-1111-4111-8111-111111111111', K = '33333333-3333-4333-8333-333333333333';
const W = '44444444-4444-4444-8444-444444444444', P = '22222222-2222-4222-8222-222222222222';
const cohort = { slug: 'demo' }, session = { number: 3 };
const rooms = [{ id: G, name: 'Pricing' }, { id: 'x', name: 'Room 2' }];

test('six kinds, named for the session’s parts, each with an icon from the sprite', () => {
  assert.deepEqual(RS.KINDS, ['question', 'board', 'workbook', 'slide', 'site', 'model']);
  assert.deepEqual(RS.KINDS.map((k) => RS.NAMES[k]), ['Question', 'Board', 'Workbook', 'Slide', 'Website', 'Interactive model']);
  const sprite = readFileSync(new URL('../../assets/icons.svg', import.meta.url), 'utf8');
  RS.KINDS.forEach((k) => assert.ok(sprite.includes('id="' + RS.ICONS[k] + '"'), k + ' has an icon in icons.svg'));
});

test('the button says where it sends: every room, or one room by name', () => {
  assert.equal(RS.sendButton(null, rooms), 'Send to breakouts');
  assert.equal(RS.sendButton(G, rooms), 'Send to Pricing');
  assert.equal(RS.sendButton('gone', rooms), 'Send to breakouts');
});

test('what a room was sent reads as a row: the kind’s icon, its name, and what it is', () => {
  assert.deepEqual(RS.cardRow({ kind: 'question', q: { prompt: 'Which price first?' } }), { icon: 'chats-circle', title: 'Question', sub: 'Which price first?' });
  assert.deepEqual(RS.cardRow({ kind: 'site', url: 'https://www.example.org/plan', name: '' }), { icon: 'globe-simple', title: 'Website', sub: 'example.org' });
  assert.deepEqual(RS.cardRow({ kind: 'slide', title: '', text: '# Price' }), { icon: 'presentation', title: 'Slide', sub: 'Price' });
  assert.equal(RS.cardRow(null), null);
  assert.equal(RS.leaderLine({ kind: 'model', title: 'Base rates', every: true }), 'Sent: Interactive model, Base rates');
  assert.equal(RS.leaderLine(null), '');
});

test('the room card’s one button names what goes on the stage', () => {
  assert.equal(RS.stageButton('board'), 'Put our board on the stage');
  assert.equal(RS.stageButton('question'), 'Put the question on the stage');
  assert.equal(RS.stageButton('site'), 'Put the website on the stage');
  assert.equal(RS.onStage('board'), 'Our board is on the stage.');
  assert.equal(RS.onStage('model'), 'The model is on the stage.');
  assert.deepEqual(A.roomStageOffer({ inRoom: true, phase: 'running', sent: 'slide' }), { button: 'Put the slide on the stage', line: null });
  assert.deepEqual(A.roomStageOffer({ inRoom: true, phase: 'running', sent: 'slide', stageOn: true }), { button: null, line: 'The slide is on the stage.' });
  assert.deepEqual(A.roomStageOffer({ inRoom: true, phase: 'running' }), { button: 'Put our board on the stage', line: null }, 'nothing sent keeps the board');
});

test('what the panel sends is checked before it goes, the same limits as the database and the relay', () => {
  assert.deepEqual(RS.cohortWhat('question', { check: K, by: 'room' }), { kind: 'question', check: K, by: 'room' });
  assert.match(RS.cohortWhat('question', { check: K, by: 'all' }).error, /each person or of the room/);
  assert.deepEqual(RS.cohortWhat('board', { template: 'moves', name: 'Write, play, publish' }), { kind: 'board', template: 'moves', part: null, name: 'Write, play, publish' });
  assert.deepEqual(RS.cohortWhat('board', { part: P, name: 'From Pricing' }), { kind: 'board', template: null, part: P, name: 'From Pricing' });
  assert.deepEqual(RS.cohortWhat('workbook', { workbook: W, title: 'Our plan' }), { kind: 'workbook', workbook: W, title: 'Our plan' });
  assert.match(RS.cohortWhat('slide', { text: ' ' }).error, /empty/);
  assert.equal(RS.cohortWhat('slide', { title: 'One', text: 'x'.repeat(5000) }).text.length, RS.LIMITS.slide);
  assert.match(RS.cohortWhat('site', { url: 'http://example.org' }).error, /cannot be shown/);
  assert.match(RS.cohortWhat('site', { url: 'https://github.com/a/b' }).error, /cannot be shown/);
  assert.deepEqual(RS.cohortWhat('site', { url: 'https://example.org/plan' }), { kind: 'site', url: 'https://example.org/plan', name: 'example.org' });
  assert.match(RS.cohortWhat('model', { url: 'https://example.org' }).error, /Ideas at Play/);
  assert.deepEqual(RS.cohortWhat('model', { url: 'https://ideasatplay.org/play/base-rates?v=3', name: 'Base rates', use: 'together' }),
    { kind: 'model', url: 'https://ideasatplay.org/play/base-rates?v=3', name: 'Base rates', use: 'together' });
  assert.match(RS.cohortWhat('nope', {}).error, /cannot be sent/);
  // An open room's relay takes the question and the workbook themselves.
  assert.deepEqual(RS.relayWhat('question', { by: 'each', q: { kind: 'words', prompt: 'One word?' } }), { kind: 'question', by: 'each', q: { kind: 'words', prompt: 'One word?', choices: null, points: null } });
  assert.deepEqual(RS.relayWhat('board', { name: 'Two columns', board: { shape: 'columns' } }), { kind: 'board', name: 'Two columns', board: { shape: 'columns' } });
});

test('a deck becomes a list of slides to send, each with its own words and no speaker notes', () => {
  const list = RS.slideChoices('# Why price\n\n> say this\n\nA line\n\n---\n\nNo heading here\n\n---\n\n', globalThis.SlidesLib);
  assert.deepEqual(list.map((s) => s.label), ['Slide 1: Why price', 'Slide 2: No heading here']);
  assert.equal(list[0].text.includes('say this'), false);
});

test('a cohort room’s sends: the newest one for this room is what it shows', () => {
  const rows = [
    { id: '1', group_id: G, kind: 'site', ref: { url: 'https://example.org/', name: 'example.org' }, every: true, created_at: '2026-12-09T10:00:00Z' },
    { id: '2', group_id: G, kind: 'slide', ref: { title: 'Price', text: '# Price' }, every: false, created_at: '2026-12-09T10:05:00Z' }
  ];
  const s = RS.latest(rows, G);
  assert.equal(s.kind, 'slide'); assert.equal(s.title, 'Price'); assert.equal(s.every, false); assert.equal(s.at, Date.parse('2026-12-09T10:05:00Z'));
  assert.equal(RS.latest(rows, 'other'), null);
  assert.equal(RS.latest([], G), null);
});

test('a room’s stage shows what it was sent, with the rooms’ clock', () => {
  const ends = 900000, clock = { key: 'clock', name: '', endsAt: ends };
  const site = A.sentView({ kind: 'site', url: 'https://example.org/plan', name: 'example.org' }, { endsAt: ends });
  assert.deepEqual(site, { mode: 'page', part: clock, page: { url: 'https://example.org/plan', v: 0, name: 'example.org' }, mstate: null, html: null });
  const model = A.sentView({ kind: 'model', url: 'https://ideasatplay.org/play/base-rates?v=3', name: 'Base rates', use: 'together' }, { endsAt: ends, mstate: { state: '{}', seq: 2 } });
  assert.equal(model.page.use, 'together'); assert.equal(model.page.together, true); assert.equal(model.page.lead, false); assert.deepEqual(model.mstate, { state: '{}', seq: 2 });
  assert.equal(A.sentView({ kind: 'model', url: 'https://ideasatplay.org/play/base-rates?v=3', use: 'own' }, {}).mstate, null);
  const slide = A.sentView({ kind: 'slide', title: 'Price', text: '# Price\n\nOne price?' }, { endsAt: ends });
  assert.equal(slide.mode, 'slides'); assert.equal(slide.slides.at, 0); assert.match(slide.slides.text, /# Price/);
  const q = A.sentView({ kind: 'question', id: 's4', q: { kind: 'choice', prompt: 'Which price first?', choices: ['Per seat', 'Flat'], by: 'room' } }, { endsAt: ends });
  assert.equal(q.mode, 'check'); assert.equal(q.prompt, 'Which price first?'); assert.deepEqual(q.choices, ['Per seat', 'Flat']); assert.equal(q.answerable, false);
  const wb = A.sentView({ kind: 'workbook', title: 'Our plan' }, { endsAt: ends });
  assert.deepEqual(wb, { mode: 'card', part: null, card: { body: 'Answer “Our plan” in the panel.', endsAt: ends } });
  const link = A.boardLinks(cohort, session, G, 'moves', null).stage;
  assert.equal(A.sentView({ kind: 'board', name: 'Write, play, publish' }, { board: link }).scene.board, link);
  assert.deepEqual(A.sentView({ kind: 'board' }, { roomCall: true, endsAt: ends }), { mode: 'roomdraw', part: clock });
  assert.equal(A.sentView({ kind: 'site', url: 'https://github.com/a/b' }, {}), null, 'a site refusing frames is never sent to a stage');
  assert.equal(A.sentView(null, {}), null);
});

test('a cohort room’s stage: what it was sent comes before its board, and the call back before both', () => {
  const link = A.boardLinks(cohort, session, G, null, null).stage;
  const sent = { kind: 'site', url: 'https://example.org/', name: 'example.org' };
  assert.equal(A.roomStage({ inRoom: true, phase: 'running', board: link, groupOpen: true, sent }).mode, 'page');
  assert.equal(A.roomStage({ inRoom: true, phase: 'running', board: link, groupOpen: true, sent: { kind: 'board', name: 'Blank' } }).scene.board, link);
  assert.equal(A.roomStage({ inRoom: true, phase: 'back', board: link, sent }).scene.title, 'Come back to the main call');
  assert.equal(A.roomStage({ inRoom: true, phase: 'running', board: link, groupOpen: false, sent }), null, 'an ended room shows nothing it was sent');
});

test('an open room’s own call: a sent slide fills the stage; a sent board waits for its drawing', () => {
  const b = { phase: 'running', endsAt: 900000, name: 'Pricing', prompt: '', ask: '', sent: { kind: 'slide', title: 'Price', text: '# Price' } };
  assert.equal(R.roomCallView({ on: false, show: 'welcome' }, b, A).mode, 'slides');
  const board = Object.assign({}, b, { sent: { kind: 'board', name: 'Two columns', board: { shape: 'columns' } } });
  assert.equal(R.roomCallView({ on: false, show: 'welcome' }, board, A).mode, 'scene');
  assert.equal(R.roomCallView({ on: false, show: 'draw' }, board, A).mode, 'roomdraw');
  const model = Object.assign({}, b, { sent: { kind: 'model', url: 'https://ideasatplay.org/play/base-rates?v=3', name: 'Base rates', use: 'together' } });
  assert.deepEqual(R.roomCallView({ on: false, show: 'welcome', mstate: { state: '{"n":1}', seq: 3 } }, model, A).mstate, { state: '{"n":1}', seq: 3 });
  assert.equal(R.roomCallView({ on: false, show: 'welcome' }, Object.assign({}, b, { phase: 'back' }), A).card.body, 'Come back to the main call');
});

test('the frame message from the panel carries what the room was sent', () => {
  const sent = { kind: 'site', url: 'https://example.org/', name: 'example.org' };
  const f = R.readFrame(R.frameMessage('room', { phase: 'running', endsAt: 1, sent }));
  assert.deepEqual(f.sent, sent);
  assert.equal(R.readFrame(R.frameMessage('room', { phase: 'running', sent: 'x' })), null, 'a sent that is not an object is refused');
});

test('a Drive session’s leader reads, on each room’s row, what it was sent and its workbook answers', () => {
  const L1 = 'https://meet.google.com/abc-defg-hij', L2 = 'https://meet.google.com/klm-nopq-rst';
  const bk = { at: 0, endsAt: 600000, called: null, ended: null, back: true, phase: 'running', up: null, shown: {}, notes: { all: null, each: {} }, question: null,
    rooms: [{ name: 'Pricing', prompt: '', link: L1, members: ['a'], names: ['Ana'], mark: null, sent: { kind: 'workbook', title: 'Our plan', every: true, at: 5 } },
      { name: 'Room 2', prompt: '', link: L2, members: ['b'], names: ['Bo'], mark: null, sent: null }] };
  const h = { here: [['a'], []], back: [[], []], help: [], seen: {}, threads: [[], []], answered: [[], []], answerBy: [null, null], wb: [{ id: 's1', a: { b1: 'Talk to five people', b2: [] }, at: 9 }, null] };
  const rows = R.runRows(bk, h, null, 10, {});
  assert.deepEqual(rows[0].sent, { kind: 'workbook', title: 'Our plan', every: true, at: 5 });
  assert.equal(rows[0].work, '1 answer in their workbook');
  assert.equal(rows[1].sent, null);
  assert.equal(rows[1].work, null);
});

test('each answer a cohort room sends up sits under the question it answers, after a second question', () => {
  const RP = require('../../assets/room-posts-lib.js');
  const rows = [
    { id: 'a1', kind: 'answer', check_id: 'k1', body: 'Per seat', updated_at: '2026-12-09T10:00:00Z' },
    { id: 'a2', kind: 'answer', check_id: 'k2', body: 'fair', updated_at: '2026-12-09T10:05:00Z' }
  ];
  const prompts = { k1: 'Which price first?', k2: 'One word for it?' };
  const out = RP.fromCohort(rows, { room: 'Pricing', question: 'One word for it?', questionOf: (id) => prompts[id], textOf: (r) => r.body });
  assert.deepEqual(out.map((p) => p.question), ['Which price first?', 'One word for it?']);
});

// Rooms only (Ben, December 9, 2026, multiple choice: "Rooms only"): a
// question written to send into the rooms is never the main call's.
test('rooms only: a question written for the rooms is kept as rooms-only', () => {
  const row = RS.roomsOnly({ cohort_id: 'c', session_id: 's', prompt: 'Which first?' });
  assert.equal(row.rooms_only, true);
  assert.equal(row.prompt, 'Which first?');
  const src = readFileSync(new URL('../../assets/breakouts.js', import.meta.url), 'utf8');
  const ask = src.slice(src.indexOf('function askForRooms'), src.indexOf('function sendNow'));
  assert.match(ask, /RoomSendsLib\.roomsOnly\(/, 'the question builder writes a rooms-only row');
});

test('rooms only: the main call’s questions leave it out', () => {
  const all = [{ id: 'a', state: 'open' }, { id: 'b', state: 'open', rooms_only: true }, { id: 'c', state: 'closed', rooms_only: false }];
  assert.deepEqual(RS.mainChecks(all).map((k) => k.id), ['a', 'c']);
  assert.deepEqual(RS.mainChecks(null), []);
  const src = readFileSync(new URL('../../assets/addon.js', import.meta.url), 'utf8');
  const live = src.slice(src.indexOf('function refreshLive'), src.indexOf('function render('));
  assert.match(live, /S\.allChecks = res\[1\]\.data/, 'every question the panel may read is kept');
  assert.match(live, /S\.checks = RS0\.mainChecks\(S\.allChecks\)/, 'the main call reads only its own');
  // The room's own question and the leader's control center read every question.
  const rq = src.slice(src.indexOf('function roomQuestion'), src.indexOf('function roomAnswerBox'));
  assert.match(rq, /S\.allChecks/);
  const rv = src.slice(src.indexOf('function roomView'), src.indexOf('function roomView') + 1200);
  assert.match(rv, /S\.allChecks/);
  assert.match(src, /checks: function \(\) \{ return S\.allChecks \|\| \[\]; \}/);
  assert.match(src, /checkOf: function \(id\) \{ return \(S\.allChecks \|\| \[\]\)/);
});
