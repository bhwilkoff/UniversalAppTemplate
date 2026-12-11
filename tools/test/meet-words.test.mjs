// December 10, 2026 (tick 71): the panel and stage said "Meet" in many places
// that Zoom users see. Each string naming Meet in the files a Zoom meeting loads
// is listed in meet-words.allow.json once someone has checked it is gated for
// Zoom (or is only reachable in Meet). A new one fails here until reviewed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../../', import.meta.url);
const FILES = ['addon.js', 'addon-lib.js', 'addon-stage.js', 'cohort-room.js', 'signals.js', 'breakouts.js', 'panel-words.js',
  'coach-lib.js', 'open-room.js', 'room-page.js', 'show-view.js', 'rooms-view-lib.js', 'panel-keeps.js', 'panel-frame.js'];
const ALLOW = new URL('meet-words.allow.json', import.meta.url);

function found() {
  const out = [];
  for (const f of FILES) {
    let src; try { src = readFileSync(new URL('assets/' + f, root), 'utf8'); } catch (e) { continue; }
    for (const line of src.split('\n')) {
      if (/^\s*\/\//.test(line)) continue;
      for (const m of line.matchAll(/'((?:[^'\\]|\\.)*\bMeet\b(?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*\bMeet\b(?:[^"\\]|\\.)*)"/g)) {
        const text = (m[1] || m[2]).trim();
        if (/^(https?:|\/)/.test(text) || /console|meet\.google|meet\.addons|\[addon\]/.test(text)) continue;
        out.push(f + ' :: ' + text);
      }
    }
  }
  return [...new Set(out)].sort();
}

test('every string naming Meet in the panel and stage code has been reviewed for Zoom', () => {
  const now = found();
  if (process.env.UPDATE_MEET_WORDS) { writeFileSync(ALLOW, JSON.stringify(now, null, 1) + '\n'); return; }
  const allowed = new Set(JSON.parse(readFileSync(ALLOW, 'utf8')));
  const fresh = now.filter((x) => !allowed.has(x));
  assert.deepEqual(fresh, [], 'New text names Meet. If Zoom users can reach it, gate it for Zoom (ZOOM, IN_ZOOM, or HSZoomSide.active); then run UPDATE_MEET_WORDS=1 node --test tools/test/meet-words.test.mjs');
});
