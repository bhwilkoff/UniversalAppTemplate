// An open room's breakouts in the panel and on the stage (ADDON-DESIGN.md,
// Open rooms, rules 12 to 15): the shared views get the cohort's shapes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const R = require('../../assets/room-lib.js');
const RV = require('../../assets/rooms-view-lib.js');
const BL = require('../../assets/breakouts-lib.js');

const L1 = 'https://meet.google.com/abc-defg-hij', L2 = 'https://meet.google.com/klm-nopq-rst';
function bk(o) {
  return Object.assign({ at: 0, endsAt: 600000, called: null, ended: null, back: true, phase: 'running', up: null, shown: {}, notes: { all: null, each: {} },
    rooms: [{ name: 'Pricing', prompt: 'Agree on one price', link: L1, members: ['a', 'c'], names: ['Ana Ruiz', 'Cy'], mark: null }, { name: 'Room 2', prompt: '', link: L2, members: ['b'], names: ['Bo'], mark: null }] }, o || {});
}

test('the rooms run until their clock or the host brings everyone back, then end', () => {
  assert.deepEqual(R.roomsPhase(bk(), 1000), { phase: 'running', because: null });
  assert.deepEqual(R.roomsPhase(bk(), 600000), { phase: 'back', because: 'time' });
  assert.deepEqual(R.roomsPhase(bk({ called: 5 }), 1000), { phase: 'back', because: 'called' });
  assert.deepEqual(R.roomsPhase(bk({ ended: 9 }), 1000), { phase: 'ended', because: null });
  assert.deepEqual(R.roomsPhase(bk({ endsAt: null }), 9e12), { phase: 'running', because: null });
  assert.equal(R.roomsPhase(null, 1), null);
});

test('a mark that is a web address is a link; anything else is words', () => {
  assert.equal(R.markLink(' https://ana.github.io/app/ '), 'https://ana.github.io/app/');
  assert.equal(R.markLink('see https://x.org'), null);
  assert.equal(R.markLink('http://x.org'), null);
  assert.equal(R.markWords({ text: 'https://www.example.org/a' }), 'example.org');
  assert.equal(R.markWords({ text: 'One price for all' }), 'One price for all');
  assert.equal(R.markWords(null), null);
});

test('Meet\'s names tie to the names people typed: whole, or a first name only one person has', () => {
  const t = R.meetTies({ 0: [{ googleId: '1', name: 'Ana Ruiz', kind: 'signedin' }, { googleId: '2', name: 'cy smith', kind: 'signedin' }, { googleId: null, name: 'Guest 7', kind: 'anonymous' }] }, bk());
  assert.deepEqual(t.readings[0].map((p) => p.googleId), ['room:a', 'room:c', null]);
  assert.deepEqual(t.google, { 'room:a': 'a', 'room:c': 'c' });
  const two = bk({ rooms: [{ name: 'R', link: L1, members: ['a', 'c'], names: ['Ana Ruiz', 'Ana Li'] }] });
  assert.equal(R.meetTies({ 0: [{ googleId: '1', name: 'Ana', kind: 'signedin' }] }, two).readings[0][0].googleId, null, 'two Anas: no guess');
  const p = RV.presenceOf(R.roomsAsGroups(bk())[0], {}, t.readings[0], t.google);
  assert.deepEqual([p.inCall, p.others], [['a', 'c'], ['Guest 7']]);
});

test('the host\'s list says who is there, who came back, what the room sent up as rows, and who asks', () => {
  const RP = require('../../assets/room-posts-lib.js');
  const b = bk({ rooms: bk().rooms.map((r, i) => i === 0 ? Object.assign({}, r, { answer: { body: 'One price https://ana.github.io/p', at: 3000 } }) : r) });
  const h = { here: [['c'], []], back: [['a'], []], help: [{ room: 0, by: 'c', name: 'Cy', at: 2000, going: null }], seen: { '0:a': 1000, '0:c': 1500 },
    threads: [[{ from: 'room', name: 'Cy', body: 'Five more minutes?', at: 3500 }], []], answerBy: ['Ana Ruiz', null] };
  const rows = R.runRows(b, h, null, 4000, { view: RV, breakouts: BL, hostName: 'Ben', posts: RP });
  assert.equal(rows[0].name, 'Pricing');
  assert.equal(rows[0].line, '1 of 2 there');
  assert.deepEqual(rows[0].back, ['Ana Ruiz']);
  assert.equal(rows[0].work, null, 'never the bare text of what the room sent');
  assert.deepEqual(rows[0].posts.map((p) => [p.kind, p.who, p.words, p.action]), [['say', 'Cy', 'Five more minutes?', 'reply'], ['answer', 'Ana Ruiz', 'One price', 'stage']]);
  assert.equal(rows[0].posts[1].site.host, 'ana.github.io');
  assert.deepEqual(rows[0].help, { who: 'Cy', going: null });
  assert.match(rows[0].activity.text, /^Sent a message/);
  assert.equal(rows[0].visit, L1);
  assert.equal(rows[1].activity.quiet, false);
  const later = bk({ rooms: bk().rooms.map((r, i) => i === 0 ? Object.assign({}, r, { answer: { body: 'One price', at: 4 * 60000 } }) : r) });
  assert.deepEqual(R.runRows(later, h, null, 6 * 60000, { view: RV, breakouts: BL }).map((r) => r.activity.quiet), [false, true], 'Room 2 did nothing for five minutes');
  h.help[0].going = 'Ben';
  assert.equal(R.runRows(b, h, null, 4000, { view: RV, breakouts: BL, hostName: 'Ben' })[0].help.going, 'You are going');
  assert.equal(R.runRows(bk({ ended: 9 }), h, null, 4000, { view: RV, breakouts: BL })[0].visit, null);
});

test('the stage shows every room while they run, presence only on the host\'s stage, then the debrief', () => {
  const room = { on: true, show: 'rooms', breakout: bk({ endsAt: Date.now() + 600000 }) };
  const host = R.toView(room, { rooms: { here: [['a'], []], help: [{ room: 1 }] }, roomsView: RV });
  assert.equal(host.mode, 'rooms');
  assert.equal(host.rooms.phase, 'running');
  assert.deepEqual(host.rooms.rooms[0].people.map((p) => p.state), ['in', 'missing']);
  assert.equal(host.rooms.rooms[1].asking, true);
  const guest = R.toView(room, { roomsView: RV });
  assert.deepEqual(guest.rooms.rooms[0].people.map((p) => p.state), [null, null]);
  const marked = bk({ called: 5, rooms: bk().rooms.map((r, i) => i === 1 ? Object.assign({}, r, { answer: { body: 'https://bo.github.io/', at: 1 } }) : r) });
  const d = R.toView({ on: true, show: 'rooms', breakout: marked }, { roomsView: RV });
  assert.equal(d.rooms.phase, 'debrief');
  assert.deepEqual(d.rooms.rooms.map((c) => c.pick || null), [null, 'Their link']);
  assert.deepEqual(d.rooms.rooms[1].answers, [{ q: '', a: 'bo.github.io' }]);
  const up = R.toView({ on: true, show: 'rooms', breakout: Object.assign(marked, { up: 0 }) }, { roomsView: RV });
  assert.deepEqual(up.room, { name: 'Pricing', people: ['Ana Ruiz', 'Cy'], shows: 'No answer yet', items: [] });
  const each = bk({ called: 5, question: { kind: 'words', prompt: 'One word?', by: 'each' }, rooms: bk().rooms.map((r, i) => i === 0 ? Object.assign({}, r, { each: [{ body: 'Flat' }, { body: 'Seat' }] }) : r) });
  globalThis.LiveLib = require('../../assets/live-lib.js'); globalThis.RoomPostsLib = require('../../assets/room-posts-lib.js');
  const e = R.toView({ on: true, show: 'rooms', breakout: each }, { roomsView: RV });
  delete globalThis.LiveLib; delete globalThis.RoomPostsLib;
  assert.deepEqual(e.rooms.rooms[0].answers.map((x) => x.a), ['Flat', 'Seat'], 'each person’s answer at the debrief, with no names');
});

test('an empty deck is one slide named for the session, never ready-made slides (Ben, December 9, 2026)', () => {
  assert.equal(R.STARTER, '');
  assert.equal(R.blank('  Base   rates '), '# Base rates\n');
  assert.equal(R.blank(''), '# Slide 1\n');
  assert.doesNotMatch(R.blank('x'), /What are we building|Try it/);
});

test('a breakout room’s own stage shows the room, its prompt, and its question before the board is up, never “not started” (found live, December 9, 2026)', () => {
  const v = R.toView({ on: false }, { breakout: { phase: 'running', endsAt: 1000, name: 'Room 1', prompt: 'Agree on one problem', ask: 'What problem is worth solving?' } });
  assert.equal(v.mode, 'scene');
  assert.equal(v.scene.title, 'Room 1');
  assert.deepEqual(v.scene.lines, ['Agree on one problem', 'What problem is worth solving?']);
  assert.notEqual(v.waiting, true);
  assert.equal(R.toView({ on: false, show: 'draw' }, { breakout: { phase: 'running', endsAt: 1000 } }).mode, 'roomdraw');
});
