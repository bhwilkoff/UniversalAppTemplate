// The leader's Session tab is the part on now (ADDON-DESIGN.md, December 3,
// 2026): what the card holds is decided once, in PartCardLib, for the cohort's
// panel and the open room's alike.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const K = createRequire(import.meta.url)('../../assets/part-card-lib.js');
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

test('a part’s kind decides its card, for a cohort’s scenes and an open room’s parts', () => {
  assert.equal(K.cardKind({ kind: 'talk' }), 'slides');
  assert.equal(K.cardKind({ kind: 'question' }), 'question');
  assert.equal(K.cardKind({ kind: 'reflection' }), 'writing');
  assert.equal(K.cardKind({ kind: 'design' }), 'board');
  assert.equal(K.cardKind({ kind: 'draw' }), 'board');
  assert.equal(K.cardKind({ kind: 'rooms' }), 'rooms');
  assert.equal(K.cardKind({ kind: 'video' }), 'video');
  assert.equal(K.cardKind({ kind: 'mystery', slides: '# A' }), 'slides');
  assert.equal(K.cardKind({ kind: 'mystery' }), 'other');
  assert.equal(K.cardKind(null), null);
});

test('a question opens, then reveals and closes, then opens again', () => {
  assert.deepEqual(K.actions('question', { asked: false }).map((a) => a.id), ['open']);
  assert.deepEqual(K.actions('question', { asked: true, open: true }).map((a) => a.label), ['Reveal answers', 'Close']);
  assert.deepEqual(K.actions('question', { asked: true, open: true, revealed: true }).map((a) => a.label), ['Hide answers', 'Close']);
  assert.deepEqual(K.actions('question', { asked: true, open: true, short: true }).map((a) => a.id), ['close']);
  assert.deepEqual(K.actions('question', { asked: true, open: false }).map((a) => a.id), ['reopen']);
  // Writing has no counts to reveal.
  assert.deepEqual(K.actions('writing', { asked: true, open: true }).map((a) => a.id), ['close']);
});

test('slides step back and forward inside the part, and never past either end', () => {
  assert.deepEqual(K.actions('slides', { slide: { at: 0, count: 4 } }).map((a) => [a.id, !!a.disabled]), [['back', true], ['forward', false]]);
  assert.deepEqual(K.actions('slides', { slide: { at: 3, count: 4, last: true } }).map((a) => [a.id, !!a.disabled]), [['back', false], ['forward', true]]);
  assert.deepEqual(K.actions('slides', { slide: { at: 0, count: 1 } }), []);
  assert.deepEqual(K.actions('slides', {}), []);
});

test('the board opens and comes down; rooms, video, and the rest bring their own', () => {
  assert.equal(K.actions('board', { boardUp: false })[0].label, 'Open the board');
  assert.equal(K.actions('board', { boardUp: true })[0].id, 'board-down');
  for (const k of ['rooms', 'video', 'show', 'break', 'other', null]) assert.deepEqual(K.actions(k, {}), []);
});

test('the run of show is one line a part: number, kind, title, minutes, and where it stands', () => {
  const parts = [{ key: 'a', name: 'Arrive', kind: 'talk', minutes: 5 }, { key: 'b', name: 'Who would you build for', kind: 'question', minutes: 4 }, { key: 'c', name: 'Talk', kind: 'talk' }];
  assert.deepEqual(K.runOfShow(parts, 1), [
    { key: 'a', n: 1, kind: 'Slides', title: 'Arrive', minutes: '5 min', state: 'done' },
    { key: 'b', n: 2, kind: 'Question', title: 'Who would you build for', minutes: '4 min', state: 'now' },
    { key: 'c', n: 3, kind: 'Slides', title: 'Talk', minutes: '', state: 'next' }
  ]);
  assert.deepEqual(K.runOfShow(parts, -1).map((r) => r.state), ['next', 'later', 'later']);
  // An open room's parts carry title, not name.
  assert.equal(K.runOfShow([{ key: '0', title: 'Vote', kind: 'vote' }], 0)[0].title, 'Vote');
});

test('leaving a part asks first only while its question still has answers coming', () => {
  assert.equal(K.answersComing({ open: true, here: 9, answered: 4 }), true);
  assert.equal(K.answersComing({ open: true, here: 9, answered: 9 }), false);
  assert.equal(K.answersComing({ open: false, here: 9, answered: 0 }), false);
  assert.equal(K.answersComing({ open: true, here: 0, answered: 0 }), false);
  assert.equal(K.leaveWords({ here: 9, answered: 4 }, 'Talk'), '4 of 9 answered. Go to Talk?');
});

test('no count of who has the panel open until someone does (D1: “0 of 0”)', () => {
  assert.equal(K.openLine({ here: 0, total: 0 }), '');
  assert.equal(K.openLine({ here: 0, total: 12 }), '');
  assert.equal(K.openLine({ here: 3, total: 12 }), '3 of 12 have Human Shaped open');
  assert.equal(K.openLine({ here: 3, total: 12, answered: 2 }, true), '3 of 12 have Human Shaped open, 2 answered');
});

test('the room says answers, who is ready to show, and help asked, and nothing it does not know', () => {
  assert.deepEqual(K.roomLines({ asking: true, answered: 9, here: 12, ready: 2, help: 1 }).map((x) => x.text), ['9 of 12 answered', 'Ready to show: 2', 'Asking for help: 1']);
  assert.deepEqual(K.roomLines({ asking: true, answered: 0, here: 0 }), []);
  assert.deepEqual(K.roomLines({}), []);
  assert.deepEqual(K.roomLines({ asking: true, answered: 3, here: 5, dots: true }).map((x) => x.text), ['3 of 5 placed dots']);
  assert.deepEqual(K.roomLines({ asking: true, answered: 2, here: 3, marks: true }).map((x) => x.text), ['2 of 3 marked']);
});

// Ben, December 4, 2026: Everyone was sentences ("2 of 3 answered / Ready to
// show: 1", "3 of 4 have Human Shaped open"). Each count is a meter (its
// share for a bar), who has not opened it is names for faces, and ready and
// help are badges (ADDON-DESIGN.md, Controls in the panel, rule 11).
test('Everyone is a status: meters, faces, and badges, each with its icon', () => {
  const lines = K.roomLines({ open: 3, total: 4, missing: ['Mae Jemison'], asking: true, answered: 2, here: 3, ready: 1, help: 1 });
  assert.deepEqual(lines.map((x) => [x.key, x.as, x.icon]), [['open', 'meter', 'sidebar-simple'], ['answers', 'meter', 'check-circle'], ['missing', 'faces', null], ['ready', 'badge', 'hand-palm'], ['help', 'badge', 'hand-waving']]);
  assert.deepEqual(lines.map((x) => x.text), ['3 of 4 have Human Shaped open', '2 of 3 answered', 'Not open yet', 'Ready to show: 1', 'Asking for help: 1']);
  assert.deepEqual([lines[0].n, lines[0].of, lines[1].n, lines[1].of], [3, 4, 2, 3]);
  assert.deepEqual(lines[2].names, ['Mae Jemison']);
  assert.deepEqual([lines[3].n, lines[4].n], [1, 1]);
  // Nobody has it open yet: no meter for it (D1), and no faces either.
  assert.deepEqual(K.roomLines({ open: 0, total: 4, missing: [] }), []);
});

test('before you start: the stage and recording, each on or off', () => {
  assert.deepEqual(K.beforeRows({ stageOn: false, recording: false, canRecord: true }), [
    { id: 'stage', label: 'Main stage', icon: 'projector-screen', on: false, act: 'Open' },
    { id: 'record', label: 'Recording', icon: 'record', on: false, act: 'Start' }
  ]);
  assert.deepEqual(K.beforeRows({ stageOn: true, canRecord: false }), [{ id: 'stage', label: 'Main stage', icon: 'projector-screen', on: true, act: null }]);
  assert.deepEqual(K.beforeRows({ canStage: false }), []);
});

test('Adjust links to the part on the Plan page, or the session’s plan for a part it does not own', () => {
  assert.equal(K.planHref('demo', 1, { own: true, id: 'abc' }), '/session/?c=demo&s=1&t=plan&part=abc');
  assert.equal(K.planHref('demo', 1, { own: false, key: 'arrive' }), '/session/?c=demo&s=1&t=plan');
  assert.equal(K.planHref('a b', 2, null), '/session/?c=a%20b&s=2&t=plan');
});

test('Tools are grouped Stage, Any time, Session, in that order, empty groups left out', () => {
  const g = K.groupTools([{ name: 'Ask a question' }, { name: 'Recording' }, { name: 'Main stage' }, { name: 'The board' }, { name: 'A card for everyone' }]);
  assert.deepEqual(g.map((x) => [x.title, x.items.map((i) => i.name)]), [
    ['Stage', ['Main stage', 'A card for everyone']],
    ['Any time', ['Ask a question', 'The board']],
    ['Session', ['Recording']]
  ]);
  assert.deepEqual(K.groupTools([{ name: 'Question' }]).map((x) => x.key), ['unplanned']);
  assert.deepEqual(K.groupTools([{ name: 'Instructions' }, { name: 'Clear stage' }]).map((x) => x.key), ['stage']);
});

test('both panels that lead draw the Session tab with the one card, and the panel writes no parts', () => {
  for (const f of ['assets/addon.js', 'assets/open-room.js']) assert.match(read(f), /PartCard\.mount\(/, f);
  for (const page of ['addon/index.html', 'room/index.html']) {
    const html = read(page);
    assert.ok(html.indexOf('part-card-lib.js') < html.indexOf('part-card.js?'), page);
    assert.ok(html.indexOf('part-card.js?') < html.indexOf('open-room.js'), page);
  }
  // No authoring in the new panel (rule 4): its plan list offers no editor.
  assert.match(read('assets/addon.js'), /canEdit: S\.newPanel \? null :/);
});

test('a model part is called a model in the run of show, a website a website', () => {
  assert.equal(K.kindWord({ kind: 'model' }), 'Model');
  assert.equal(K.kindWord({ kind: 'site' }), 'Website');
});

// The real call of December 4, 2026: rooms launched from Tools before Start the
// session, and the running list (Call everyone back, Add 5 minutes, Visit) went
// into This part, which is hidden until the session starts (The rooms, rule 10).
test('running rooms are always on the card, before the session starts as after', () => {
  assert.equal(K.roomsHome({ running: true, started: false }), 'before', 'under Before you start');
  assert.equal(K.roomsHome({ running: true, started: true }), 'part');
  assert.equal(K.roomsHome({ running: true, started: true, roomsPart: true }), 'part');
  assert.equal(K.roomsHome({ roomsPart: true, started: true }), 'part', 'a rooms part holds the tool ready to launch');
  assert.equal(K.roomsHome({ started: true }), null, 'otherwise it stays in Tools');
  assert.equal(K.roomsHome({ started: false }), null);
  const src = read('assets/addon.js');
  assert.match(src, /PK\.roomsHome\(\{ running: running, started: begun\(part\)/, 'the cohort panel asks PartCardLib');
  assert.match(src, /home === 'before' \? S\.pc\.before/, 'and puts the rooms under Before you start before the session');
});

// Final real-call recheck, December 4, 2026: "1 of 1 have Human Shaped open,
// 1 answered, 1 guest." while the guest had it open too.
test('who has Human Shaped open counts a call guest in the same words, apart from the members', () => {
  assert.equal(K.openLine({ here: 1, total: 1, answered: 1 }, true, 1), '1 of 1 members and 1 guest have Human Shaped open, 1 answered');
  assert.equal(K.openLine({ here: 3, total: 12 }, false, 2), '3 of 12 members and 2 guests have Human Shaped open');
  assert.equal(K.openLine({ here: 0, total: 3 }, false, 1), '1 guest has Human Shaped open');
  assert.equal(K.openLine({ here: 0, total: 3 }, false, 2), '2 guests have Human Shaped open');
  assert.equal(K.openLine({ here: 3, total: 12 }, false, 0), '3 of 12 have Human Shaped open', 'no guests: as before');
  const src = read('assets/addon.js');
  const roster = src.slice(src.indexOf('  function drawRoster() {'), src.indexOf('  function drawCounts() {'));
  assert.match(roster, /PK\.openLine\(r\.counts, asking, guests\)/, 'the People tab’s heading counts the guests with it open');
  assert.doesNotMatch(roster, /guestWords/, 'never a separate “, 1 guest” after the members');
});

// Real call, December 4, 2026 (late): Next: In groups after a closed question
// left the card headed "Question" (open-room-card-heading.test.mjs).
test('the card is headed by the part on now, not what an earlier part left on the stage', () => {
  const groups = { kind: 'groups', title: 'In groups', minutes: 10 };
  assert.equal(K.nowKind('question', groups, { closed: true }), 'rooms', 'a closed answer up during In groups');
  assert.equal(K.nowKind('card', groups, {}), 'rooms', 'In groups’ own instructions on the stage');
  assert.equal(K.nowKind(null, null, { rooms: true }), 'rooms', 'rooms running with no plan');
  assert.equal(K.nowKind('question', { kind: 'question' }, { closed: true }), 'question', 'its own part keeps the closed question');
  assert.equal(K.nowKind('question', { kind: 'talk', slides: 'x' }, { closed: true }), 'slides');
  assert.equal(K.nowKind('question', { kind: 'talk', slides: 'x' }, { closed: false }), 'question', 'an open question asked during slides heads the card');
  assert.equal(K.nowKind('vote', null, {}), 'vote');
  assert.equal(K.nowKind(null, null, {}), null);
});
