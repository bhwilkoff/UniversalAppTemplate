// A breakout room's own call gets the room's board on its stage (ADDON-DESIGN.md,
// The rooms, rule 8): the room card's button, the view the room's stage shows,
// and, for an open room's breakouts, the room's call letting anyone put the
// drawing up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { apply, blank } from '../rooms/room-logic.js';
const require = createRequire(import.meta.url);
globalThis.LiveLib = require('../../assets/live-lib.js');
const A = require('../../assets/addon-lib.js');
const R = require('../../assets/room-lib.js');

const G = '11111111-1111-4111-8111-111111111111', P = '22222222-2222-4222-8222-222222222222';
const cohort = { slug: 'demo' }, session = { number: 3 };

test('the button shows only in a room’s own call while the rooms run', () => {
  assert.deepEqual(A.roomStageOffer({ inRoom: true, phase: 'running' }), { button: 'Put our board on the stage', line: null });
  assert.equal(A.roomStageOffer({ inRoom: false, phase: 'running' }), null, 'never in the main call');
  assert.equal(A.roomStageOffer({ inRoom: true, phase: 'back' }), null, 'gone after the call back');
  assert.equal(A.roomStageOffer({ inRoom: true, phase: null }), null, 'nothing when no rooms run');
  assert.equal(A.roomStageOffer({}), null);
});

test('once the stage is open there is no second start, only a line', () => {
  assert.deepEqual(A.roomStageOffer({ inRoom: true, phase: 'running', stageOn: true }), { button: null, line: 'Our board is on the stage.' });
  const others = A.roomStageOffer({ inRoom: true, phase: 'running', othersOn: true });
  assert.equal(others.button, null);
  assert.match(others.line, /already open in this call/);
  const refused = A.roomStageOffer({ inRoom: true, phase: 'running', said: A.roomStageError(new Error('Operation cannot be performed while an activity is ongoing')) });
  assert.equal(refused.button, 'Put our board on the stage');
  assert.match(refused.line, /^The stage is already open in this call\. To see it, press Join activity/);
  assert.match(A.roomStageError({ errorType: 'MeetingPolicyPreventsStartingActivity' }), /host controls/);
});

test('a room’s stage shows the room’s own board, with its part, and the rooms’ clock as the pill', () => {
  const links = A.boardLinks(cohort, session, G, null, P);
  const ends = Date.UTC(2026, 11, 4, 18, 30);
  const v = A.roomStage({ inRoom: true, phase: 'running', board: links.stage, endsAt: ends, name: 'Pricing' });
  assert.equal(v.mode, 'scene');
  assert.equal(v.scene.board, '/board/?c=demo&s=week-3&g=' + G + '&view=stage&p=' + P);
  assert.deepEqual(v.part, { key: 'clock', name: '', endsAt: ends });
  // It reaches the stage whole: the board and the clock survive the message.
  const back = A.readStageMessage(A.stageMessage(v));
  assert.equal(back.scene.board, v.scene.board);
  assert.equal(back.part.key, 'clock');
  assert.equal(back.part.endsAt, ends);
});

test('the room’s stage never shows another board, and nothing outside a room’s call', () => {
  const session3 = A.boardLinks(cohort, session, null).stage;
  assert.equal(A.roomStage({ inRoom: true, phase: 'running', board: session3 }), null, 'the session’s board is not the room’s');
  assert.equal(A.roomStage({ inRoom: true, phase: 'running', board: 'https://evil.example/board?g=' + G }), null);
  assert.equal(A.roomStage({ inRoom: false, phase: 'running', board: A.boardLinks(cohort, session, G).stage }), null);
  assert.equal(A.roomStage({ inRoom: true, phase: null, board: A.boardLinks(cohort, session, G).stage }), null);
});

test('after the call back, the room’s stage says to come back', () => {
  const v = A.roomStage({ inRoom: true, phase: 'back', because: 'called', board: A.boardLinks(cohort, session, G).stage });
  assert.equal(v.scene.title, 'Come back to the main room');
  assert.equal(v.scene.board, undefined);
  assert.deepEqual(v.scene.lines, ['Your leader is calling everyone back.']);
  assert.deepEqual(A.roomStage({ inRoom: true, phase: 'back', because: 'time' }).scene.lines, ['The time in the rooms is up.']);
  assert.equal(A.readStageMessage(A.stageMessage(v)).scene.title, 'Come back to the main room');
});

const unstarted = (o) => Object.assign({ on: false, host: null, show: 'welcome', notes: [], people: [], clock: null }, o);

test('an open room’s breakout call shows its drawing with the rooms’ clock, then the way back', () => {
  const ends = 1800000000000;
  assert.deepEqual(R.toView(unstarted({ show: 'draw' }), { breakout: { phase: 'running', endsAt: ends } }), { mode: 'roomdraw', part: { key: 'clock', name: '', endsAt: ends } });
  assert.equal(R.toView(unstarted({ show: 'draw' }), {}).mode, 'roomwelcome', 'no panel word, no drawing');
  assert.equal(R.toView(unstarted(), { breakout: { phase: 'running', endsAt: ends } }).mode, 'roomwelcome', 'nobody put it up yet');
  assert.deepEqual(R.toView(unstarted({ show: 'draw' }), { breakout: { phase: 'back', endsAt: ends } }).card.body, 'Come back to the main room');
  assert.equal(R.roomCallView({ on: true, show: 'draw' }, { phase: 'running' }), null, 'a room with its own session runs as before');
  const f = R.readFrame(R.frameMessage('room', { phase: 'running', endsAt: ends }));
  assert.equal(f.phase, 'running');
  assert.equal(R.readFrame(R.frameMessage('room', { phase: 'later' })), null);
});

test('in a breakout room’s own call, anyone puts the drawing up and adds to it, and nobody clears it', () => {
  const B = { pid: 'b', name: 'Bo', isHere: () => true }, C = { pid: 'c', name: 'Cy', isHere: () => true };
  const el = (id, v) => ({ id, version: v, versionNonce: 1, type: 'rectangle', x: 0 });
  const free = blank();
  assert.match(apply(free, B, { t: 'draw' }, 1).error, /Only the host/, 'a room the main call did not link');
  const r = blank();
  assert.deepEqual(apply(r, B, { t: 'draw' }, 1, { linked: true }), { room: true, drawing: false });
  assert.equal(r.show, 'draw');
  assert.deepEqual(apply(r, C, { t: 'strokes', elements: [el('e1', 1)] }, 2, { linked: true }), { strokes: [el('e1', 1)] });
  assert.deepEqual(apply(r, C, { t: 'draw', clear: true }, 3, { linked: true }), { room: true, drawing: false });
  assert.equal(Object.keys(r.drawing).length, 1);
  assert.match(apply(r, C, { t: 'strokes', elements: [el('e2', 1)] }, 4).error, /Nothing is being drawn/, 'once the link is gone');
  assert.match(apply(r, B, { t: 'show', show: 'blank' }, 5, { linked: true }).error, /Only the host/, 'nothing else opens up');
});

test('a refusal from Meet means the stage is open elsewhere, unless the call forbids it or the person cancelled', () => {
  assert.equal(A.roomStageElsewhere(new Error('Operation cannot be performed while an activity is ongoing')), true);
  assert.equal(A.roomStageElsewhere({ errorType: 'MeetingPolicyPreventsStartingActivity' }), false);
  assert.equal(A.roomStageElsewhere({ name: 'UserCancelled' }), false);
});

// The real call of December 4, 2026: End breakouts, then a new launch onto the
// same saved link (a new room, a new board), and the panel in that room's call
// kept the old card while its stage kept the ended room's board (The rooms,
// rule 11).
test('a panel in a room’s call follows the launch now on that call', () => {
  const room = { code: 'cit-vxty-ywa', cohortId: 'c1', groupId: 'old', room: 'group' };
  const groups = [
    { id: 'old', cohort_id: 'c1', meet_url: null, ended_at: '2026-12-04T21:44:00Z' },
    { id: 'other', cohort_id: 'c1', meet_url: 'https://meet.google.com/aaa-bbbb-ccc', ended_at: null },
    { id: 'new', cohort_id: 'c1', meet_url: 'https://meet.google.com/cit-vxty-ywa', ended_at: null }
  ];
  assert.equal(A.roomNow(room, groups), 'new');
  assert.equal(A.roomNow(room, groups.slice(0, 2)), 'old', 'with no open room on this call it stays');
  assert.equal(A.roomNow(room, [{ id: 'x', cohort_id: 'c2', meet_url: 'https://meet.google.com/cit-vxty-ywa', ended_at: null }]), 'old', 'never another cohort’s room');
  assert.equal(A.roomNow({ code: 'abc-defg-hij', cohortId: 'c1', groupId: null, room: 'main' }, groups), null, 'the main call has no room');
  assert.equal(A.roomNow(null, groups), null);
  const src = readFileSync(new URL('../../assets/addon.js', import.meta.url), 'utf8');
  assert.match(src, /function reloadGroups\(\)[\s\S]{0,700}A\.roomNow\(S\.room, r\.data\)/, 'the panel asks again whenever it reads the rooms, which the launch signal makes it do');
});

test('the stage drops an ended room’s board', () => {
  const links = A.boardLinks(cohort, session, G);
  assert.ok(A.roomStage({ inRoom: true, phase: 'running', board: links.stage, groupOpen: true }));
  assert.equal(A.roomStage({ inRoom: true, phase: 'running', board: links.stage, groupOpen: false }), null);
  assert.equal(A.roomStage({ inRoom: true, phase: 'back', board: links.stage, groupOpen: false }).scene.title, 'Come back to the main room');
  const src = readFileSync(new URL('../../assets/addon.js', import.meta.url), 'utf8');
  assert.match(src, /name: g && g\.name, prompt: g && g\.prompt, groupOpen: !!g \}\)/);
});

test('a room’s own stage carries its question under its name, so the room sees what it was asked (Ben, December 9, 2026)', () => {
  const links = A.boardLinks(cohort, session, G, null, P);
  const v = A.roomStage({ inRoom: true, phase: 'running', board: links.stage, name: 'Pricing', prompt: 'What would you charge, and why?' });
  assert.deepEqual(v.scene.lines, ['What would you charge, and why?']);
  assert.deepEqual(A.roomStage({ inRoom: true, phase: 'running', board: links.stage, name: 'Pricing' }).scene.lines, []);
});
