// Ending breakouts, and where the rooms are, read one way by every panel and
// stage (ADDON-DESIGN.md, The rooms, rules 2 and 12 to 16), from the real Meet
// call recheck of December 4, 2026.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.LiveLib = require('../../assets/live-lib.js');
const BL = require('../../assets/breakouts-lib.js');
const K = require('../../assets/signals-lib.js');
const RV = require('../../assets/rooms-view-lib.js');
const A = require('../../assets/addon-lib.js');
const src = (p) => readFileSync(new URL('../../assets/' + p, import.meta.url), 'utf8');

const NOW = Date.UTC(2026, 11, 4, 21, 30);
const iso = (ms) => new Date(ms).toISOString();
const sig = (id, kind, extra) => Object.assign({ id, session_id: 's1', kind, created_at: iso(NOW - 10 * 60000), cleared_at: null, ends_at: null }, extra || {});

// A stand-in for the database's update: records the filters, then applies them.
function fakeDb(rows) {
  const calls = [];
  return {
    calls,
    from(table) {
      const f = { table, filters: [] };
      calls.push(f);
      const q = {
        update(v) { f.update = v; return q; },
        eq(c, v) { f.filters.push((r) => r[c] === v); f.eq = [c, v]; return q; },
        in(c, v) { f.filters.push((r) => v.includes(r[c])); f.in = [c, v]; return q; },
        is(c, v) { f.filters.push((r) => r[c] === v); f.is = [c, v]; return q; },
        then(res) { rows.filter((r) => f.filters.every((p) => p(r))).forEach((r) => Object.assign(r, f.update)); return Promise.resolve({ error: null }).then(res); }
      };
      return q;
    }
  };
}

test('End breakouts clears every breakouts signal still up, even after the clock ran out', async () => {
  const rows = [
    sig('r1', 'rooms', { ends_at: iso(NOW - 70000) }),          // the clock reached 0:00 a minute ago
    sig('n1', 'note'),
    sig('c1', 'card'),
    sig('old', 'rooms', { cleared_at: iso(NOW - 3600000) }),
    sig('x1', 'rooms', { session_id: 's2' })
  ];
  assert.equal(BL.phase(K.state(rows, NOW), NOW), 'back', 'before: the time-up rooms keep the leader in breakouts');
  const db = fakeDb(rows);
  await BL.clearOnEnd(db, 's1');
  assert.equal(db.calls.length, 1);
  assert.equal(db.calls[0].table, 'live_signals');
  assert.deepEqual(db.calls[0].is, ['cleared_at', null], 'a cleared signal stays cleared, so it is never touched');
  assert.deepEqual(db.calls[0].in, ['kind', ['rooms', 'together', 'note']]);
  const st = K.state(rows, NOW);
  assert.equal(st.rooms, null);
  assert.equal(st.together, null);
  assert.equal(BL.phase(st, NOW), null, 'after: no rooms, no call back');
  assert.ok(st.card, 'a card on the stage is not a breakouts signal');
  assert.equal(rows[3].cleared_at, iso(NOW - 3600000));
  assert.equal(rows[4].cleared_at, null, 'never another session’s rooms');
});

test('the same with a call back up', async () => {
  const rows = [sig('r1', 'rooms', { ends_at: iso(NOW + 60000), created_at: iso(NOW - 120000) }), sig('t1', 'together', { created_at: iso(NOW - 60000) })];
  assert.equal(BL.phase(K.state(rows, NOW), NOW), 'back');
  await BL.clearOnEnd(fakeDb(rows), 's1');
  assert.equal(BL.phase(K.state(rows, NOW), NOW), null);
});

test('finish() in the breakout tool clears through clearOnEnd, whatever the clock did', () => {
  const s = src('breakouts.js');
  const fin = /function finish\(\) \{([\s\S]*?)\n    \}/.exec(s)[1];
  assert.match(fin, /L\.clearOnEnd\(o\.db, o\.session\.id\)/);
  assert.doesNotMatch(fin, /st\.together \?/, 'never only the call back');
});

test('where the rooms are: running, back when the clock runs out or on a call back, else nothing', () => {
  assert.equal(BL.phase({ rooms: sig('r', 'rooms', { ends_at: iso(NOW + 1000) }) }, NOW), 'running');
  assert.equal(BL.phase({ rooms: sig('r', 'rooms') }, NOW), 'running', 'rooms with no clock run until called back');
  assert.equal(BL.phase({ rooms: sig('r', 'rooms', { ends_at: iso(NOW) }) }, NOW), 'back');
  assert.equal(BL.phase({ together: sig('t', 'together') }, NOW), 'back');
  assert.equal(BL.phase({}, NOW), null);
  assert.equal(BL.phase(null, NOW), null);
});

test('a relaunch changes what a learner’s stage says, though rooms were up before and after', () => {
  // The last launch's rooms ran out and were never cleared; then the leader launched again.
  const before = K.state([sig('old', 'rooms', { ends_at: iso(NOW - 60000), created_at: iso(NOW - 11 * 60000) })], NOW);
  const after = K.state([sig('old', 'rooms', { ends_at: iso(NOW - 60000), created_at: iso(NOW - 11 * 60000) }), sig('new', 'rooms', { ends_at: iso(NOW + 600000), created_at: iso(NOW - 5000) })], NOW);
  assert.ok(before.rooms && after.rooms, 'rooms were up both times, so a check on rooms alone never resent the stage');
  assert.notEqual(BL.phaseKey(before, NOW), BL.phaseKey(after, NOW));
  assert.equal(BL.phaseKey(after, NOW), 'new:running');
  assert.equal(BL.phaseKey(after, NOW + 600000), 'new:back', 'and again when the clock runs out');
  assert.equal(BL.phaseKey({}, NOW), '');
});

test('every panel draws the rooms’ stage from that one phase', () => {
  const s = src('addon.js');
  assert.match(s, /function roomsPhase\(\) \{[\s\S]{0,200}BL\.phase\(st, Date\.now\(\)\)/);
  assert.match(s, /function roomsRunning\(\) \{ return roomsPhase\(\) === 'running'; \}/);
  assert.match(s, /BL\.phaseKey\(st, Date\.now\(\)\)[\s\S]{0,120}if \(pk !== \(S\.roomsSent \|\| ''\)\) \{ S\.roomsSent = pk; sendStage\(\);/, 'a learner’s stage is sent again on every change of phase');
  assert.doesNotMatch(s, /!!\(st && st\.rooms\) !== !!S\.roomsSent/);
});

test('a leader’s Each room’s work is drawn again when the rooms end', () => {
  const s = src('addon.js');
  assert.match(s, /function reloadGroups\(\)[\s\S]{0,1400}roomsWorkChanged\(\);/, 'End breakouts reads the rooms again, and that redraws the list');
  assert.match(s, /function roomsWorkKey\(\) \{[\s\S]{0,260}x\.ended_at \? ':ended' : ''/);
  assert.match(s, /function drawPartTools\(\) \{[\s\S]{0,120}S\.roomsWorkKey = roomsWorkKey\(\);/);
  // Once redrawn, the line has no "yet": the database refuses a mark after the call back.
  assert.equal(RV.workLine(2, null, true), '2 people, nothing marked');
});

test('a panel that follows a relaunch onto the same call says its new room to the leader at once', () => {
  const s = src('addon.js');
  assert.match(s, /S\.room\.groupId = now;[\s\S]{0,400}S\.classChannel\.setPresence\(\{ room: now \|\| null \}\)/);
  const g = { id: 'new', group_members: [{ user_id: 'a' }, { user_id: 'b' }] };
  assert.deepEqual(BL.arrived(g, { a: [{ room: 'old' }], b: [{ room: 'old' }] }).here, [], 'presence still naming the ended room counts no one');
  assert.deepEqual(BL.arrived(g, { a: [{ room: 'new' }], b: [{ room: 'new' }] }).here, ['a', 'b']);
});

test('a panel in an ended room’s call reads the rooms for its stage, names included', () => {
  const s = src('addon.js');
  assert.match(s, /if \(!S\.teaching && S\.room && S\.room\.groupId && roomView\(\)\) \{ S\.roomsDetailTimer = setTimeout\(readRoomsDetail, 15000\); return; \}/);
});

test('a room’s board counts as saved work while the rooms run', () => {
  const rooms = [{ id: 'g1', name: 'Room 1', members: ['a'], items: [], boardAt: iso(NOW - 30000) }, { id: 'g2', name: 'Room 2', members: ['b'], items: [] }];
  const running = RV.cards({ phase: 'running', rooms });
  assert.equal(running.rooms[0].drawn, true);
  assert.equal(running.rooms[1].drawn, undefined);
  assert.equal(RV.cards({ phase: 'debrief', rooms }).rooms[0].drawn, undefined, 'at the debrief the card shows what the room marked');
  assert.equal(A.roomsOf(running).rooms[0].drawn, true, 'and it reaches the stage');
  assert.equal(A.roomsOf({ rooms: [{ name: 'x', drawn: 'yes' }] }).rooms[0].drawn, false);
  assert.match(src('addon-stage.js'), /!debrief && r\.drawn\) li\.appendChild\(el\('p', 'rv-drawn', 'Work on their board'\)\)/);
  assert.match(src('breakouts.js'), /'Worked on their board'/, 'and in the leader’s last activity, so a drawing room is not quiet');
});
