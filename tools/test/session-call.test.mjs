// The session's own call, wherever the session is (ADDON-DESIGN.md, E5):
// "Your call: <time>" in Show my Drive sessions, "This call" first when the
// panel is open in it, and the time on a Drive session's welcome stage.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
const { MyDrive: D } = req('../../assets/my-drive.js');
const R = req('../../assets/room-lib.js');
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

const NOW = Date.parse('2026-12-09T15:00:00Z');
const call = (code, start) => ({ meet: 'https://meet.google.com/' + code, code, event: 'e1', link: null, start });

test('a session file’s call is read from the file, and only a well-formed one counts', () => {
  assert.deepEqual(D.callOf({ call: call('abc-defg-hij', '2026-12-30T20:00:00Z') }), call('abc-defg-hij', '2026-12-30T20:00:00Z'));
  assert.equal(D.callOf({ call: { code: 'nope' } }), null);
  assert.equal(D.callOf({}), null);
  assert.equal(D.callOf(null), null);
});

test('the row says Your call with its time, This call in that very call, and nothing for an old call', () => {
  assert.equal(D.callWhere(call('abc-defg-hij', '2026-12-30T20:00:00Z'), 'zzz-zzzz-zzz', NOW, 'en-US', 'UTC'), 'Your call: Wed, Dec 30, 8:00 PM');
  assert.equal(D.callWhere(call('abc-defg-hij', '2026-12-30T20:00:00Z'), 'abc-defg-hij', NOW, 'en-US', 'UTC'), 'This call');
  assert.equal(D.callWhere(call('abc-defg-hij', '2026-12-01T20:00:00Z'), 'abc-defg-hij', NOW, 'en-US', 'UTC'), 'This call', 'This call whatever its time');
  assert.equal(D.callWhere(call('abc-defg-hij', '2026-12-01T20:00:00Z'), 'zzz-zzzz-zzz', NOW, 'en-US', 'UTC'), null);
  assert.equal(D.callWhere(call('abc-defg-hij', '2026-12-09T10:00:00Z'), null, NOW, 'en-US', 'UTC'), 'Your call: Wed, Dec 9, 10:00 AM', 'six hours back still shows');
  assert.equal(D.callWhere(null, 'abc-defg-hij', NOW), null);
});

test('the session whose call this is comes first; the rest keep their order', () => {
  const files = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const calls = { b: call('abc-defg-hij', null), c: call('xyz-wxyz-xyz', null) };
  assert.deepEqual(D.callFirst(files, calls, 'xyz-wxyz-xyz').map((f) => f.id), ['c', 'a', 'b']);
  assert.deepEqual(D.callFirst(files, calls, 'qqq-qqqq-qqq').map((f) => f.id), ['a', 'b', 'c']);
  assert.deepEqual(D.callFirst(files, {}, null).map((f) => f.id), ['a', 'b', 'c']);
});

test('the welcome stage carries the session’s time, and only when it has one', async () => {
  const { apply, blank, publicRoom } = await import('../rooms/room-logic.js');
  const A = { pid: 'a', name: 'Ana', isHere: () => true };
  const r = blank();
  apply(r, A, { t: 'start', title: 'Leaves', when: '2026-12-30T20:00:00Z' }, 1);
  const pub = publicRoom(r, null, 1);
  assert.equal(pub.when, '2026-12-30T20:00:00.000Z');
  assert.equal(R.toView(Object.assign({}, pub, { show: 'welcome' }), {}).when, '2026-12-30T20:00:00.000Z');
  const bad = blank();
  apply(bad, A, { t: 'start', title: 'Leaves', when: '<script>' }, 1);
  assert.equal(publicRoom(bad, null, 1).when, '');
  assert.equal(R.toView(Object.assign({}, publicRoom(bad, null, 1), { show: 'welcome' }), {}).when, '');
  assert.match(read('assets/addon-stage.js'), /data-rw-when/);
  assert.match(read('addon/stage/index.html'), /data-rw-when/);
  assert.match(read('assets/open-room.js'), /when: \(plan && plan\.when\) \|\| ''/);
});

test('the add-on reads each listed file’s call through MyDrive.open, and the pages load fresh stamps', () => {
  const src = read('assets/open-room.js');
  assert.match(src, /MyDrive\.open\(d\.token, f\.id\)\.then\(function \(s\) \{ calls\[f\.id\] = window\.MyDrive\.callOf\(s\)/);
  assert.match(src, /callWhere\(/);
  assert.match(src, /callFirst\(/);
});

// A calendar series (PLAN-DESIGN.md, Repeats): the line and the welcome
// use the next session that has not ended, not the first.
test('a series’ line names the next session that has not ended', () => {
  const series = (start, every, count) => Object.assign(call('abc-defg-hij', start), { repeat: { every, count }, minutes: 60 });
  const weekly = series('2026-12-02T20:00:00Z', 1, 6);
  assert.equal(D.nextStart(weekly, NOW), '2026-12-09T20:00:00.000Z');
  assert.equal(D.callWhere(weekly, 'zzz-zzzz-zzz', NOW, 'en-US', 'UTC'), 'Your call: Wed, Dec 9, 8:00 PM');
  const during = Date.parse('2026-12-09T20:30:00Z'), after = Date.parse('2026-12-09T21:01:00Z');
  assert.equal(D.nextStart(weekly, during), '2026-12-09T20:00:00.000Z', 'a session still going is the next');
  assert.equal(D.nextStart(weekly, after), '2026-12-16T20:00:00.000Z');
  assert.equal(D.nextStart(series('2026-11-25T20:00:00Z', 2, 6), NOW), '2026-12-09T20:00:00.000Z', 'every two weeks');
  const done = series('2026-11-25T20:00:00Z', 1, 2);
  assert.equal(D.nextStart(done, NOW), '2026-12-02T20:00:00.000Z', 'past the count, the last one');
  assert.equal(D.callWhere(done, 'zzz-zzzz-zzz', NOW, 'en-US', 'UTC'), null);
  const once = call('abc-defg-hij', '2026-12-02T20:00:00Z');
  assert.equal(D.nextStart(once, NOW), '2026-12-02T20:00:00Z', 'no repeat keeps the start');
  assert.equal(D.callOf({ length: 90, call: weekly }).minutes, 90, 'the file’s length is the session’s');
  assert.match(read('assets/open-room.js'), /when: \(call && window\.MyDrive\.nextStart\(call, Date\.now\(\)\)\) \|\| ''/);
});
