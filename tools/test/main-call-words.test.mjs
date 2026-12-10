// Room calls are separate Meet calls (Countdown, then end room calls; Ben,
// December 9, 2026), so the way back says the main call, never the main
// room: the room card after the countdown, the stages, and the pictures'
// words on /meet/.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

// The fallback plan is copied from the template's own (curriculum-lib.js,
// tools/sync_curriculum_fallback.py), so its words change there.
const COPIED = new Set(['curriculum-lib.js']);

export function mainRoomWords(text) {
  return text.split('\n').filter((line) => !/^\s*(\/\/|\*)/.test(line))
    .map((line) => line.replace(/\/\/.*$/, ''))
    .filter((line) => /['"“][^'"”]*main room/i.test(line));
}

test('no string shown on screen says the main room', () => {
  const scripts = readdirSync(new URL('assets/', root)).filter((f) => f.endsWith('.js') && !COPIED.has(f));
  const found = scripts.flatMap((f) => mainRoomWords(read('assets/' + f)).map((l) => f + ': ' + l.trim().slice(0, 80)));
  assert.deepEqual(found, []);
  assert.doesNotMatch(read('meet/index.html'), /main room/i);
});

test('the check finds the words it looks for (negative control)', () => {
  assert.equal(mainRoomWords("box.appendChild(el('p', 'signal-title', 'Come back to the main room'));").length, 1);
  assert.equal(mainRoomWords('  // the main room is every session’s call').length, 0);
});

test('after the countdown the room card and both stages say Come back to the main call', () => {
  assert.match(read('assets/signals.js'), /'signal-title', 'Come back to the main call'/);
  assert.match(read('assets/addon-lib.js'), /title: 'Come back to the main call'/);
  assert.match(read('assets/room-lib.js'), /body: 'Come back to the main call'/);
});
