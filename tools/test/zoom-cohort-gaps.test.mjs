// Cohort-session paths that assumed Meet (audit, December 11, 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

test('in Zoom, Send to breakouts for a leader who is not the host says so and never reaches for Meet calls', () => {
  const b = read('assets/breakouts.js');
  const guard = b.indexOf('if (o.inZoom && !Zr) {');
  assert.ok(guard > 0);
  assert.ok(guard < b.indexOf('freshCalls(rooms.length)'));
  assert.match(b.slice(guard, guard + 260), /status\('Zoom’s host must also be the one who sends people to breakout rooms/);
  assert.match(b.slice(guard, guard + 400), /return; \}/);
  const a = read('assets/addon.js');
  assert.match(a, /inZoom: ZOOM,/);
});
