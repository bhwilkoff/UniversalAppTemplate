// One clock everywhere (real call, December 4, 2026: on the room page the
// "Go to your room" card said 9:40 while the stage beside it said 9:39). Every
// countdown says its seconds left with one function, AddonLib.timeLeft, which
// rounds up (a clock reads 0 only when its time is up), and the panel and
// the stage both redraw their clocks on the wall clock's second, so two
// frames reading the same end time at the same moment say the same thing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
const A = req('../../assets/addon-lib.js');
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

test('timeLeft rounds up, so the clock reads 0 only when time is up', () => {
  assert.equal(A.timeLeft(10_000, 4_600), 6);
  assert.equal(A.timeLeft(10_000, 9_999), 1);
  assert.equal(A.timeLeft(10_000, 10_000), 0);
  assert.equal(A.timeLeft(600_000, 100), 600);
});

test('two frames ticking just after the same wall-clock second say the same time', () => {
  const ends = 1_733_300_583_400;
  for (let t = 1_733_300_000_000; t < 1_733_300_010_000; t += 1000) {
    const card = A.timeLeft(ends, t + 2), stage = A.timeLeft(ends, t + 60);
    assert.equal(card, stage, 'at ' + t);
  }
  assert.equal(A.msToNextSecond(12_345), 655);
  assert.equal(A.msToNextSecond(12_000), 1000);
});

test('everySecond calls back just after each wall-clock second, and stops', () => {
  let now = 5_250, calls = [], pending = null;
  const timers = { now: () => now, setTimeout: (f, ms) => { pending = { f, at: now + ms }; return 1; }, clearTimeout: () => { pending = null; } };
  const stop = A.everySecond(() => calls.push(now), timers);
  for (let i = 0; i < 3; i++) { now = pending.at; pending.f(); }
  assert.deepEqual(calls.map((t) => t % 1000), [0, 0, 0]);
  assert.deepEqual(calls, [6_000, 7_000, 8_000]);
  stop();
  assert.equal(pending, null);
});

test('the open room panel and the stage use the one clock, ticking on the second', () => {
  for (const f of ['assets/open-room.js', 'assets/addon-stage.js']) {
    const src = read(f);
    assert.match(src, /A\.everySecond\(/, f + ' ticks on the wall clock’s second');
    assert.doesNotMatch(src, /Math\.(round|floor|ceil)\(\([^)]*(endsAt|ends|Ends)[^)]*\)\s*\/\s*1000\)/, f + ' counts seconds left only with A.timeLeft');
  }
  assert.doesNotMatch(read('assets/addon.js'), /Math\.(round|floor|ceil)\(\(Date\.parse\([^)]*ends_at\)\s*-\s*Date\.now\(\)\)\s*\/\s*1000\)/, 'the cohort panel’s rooms clock uses A.timeLeft');
});
