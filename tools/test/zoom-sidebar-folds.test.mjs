import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../../assets/open-room.js', import.meta.url), 'utf8');

test('in Zoom the start screen folds the rarer ways to open into one row', () => {
  assert.match(src, /if \(IN_ZOOM\) \{\s*var more = el\('details', 'open-more'\);/);
  assert.match(src, /More ways to open/);
  for (const t of ['Open the session from', 'Sessions I lead', 'Find a session shared']) assert.ok(src.includes(t), t);
});

test('a learner with a question live sees it first, with an open workbook folded under it', () => {
  assert.match(src, /if \(has\('question'\)\) \{ wbFold = el\('details', 'open-tool-fold'\)/);
  assert.match(src, /if \(has\('question'\)\) \{ answer\(pane\); if \(wbFold\) pane\.appendChild\(wbFold\); return; \}/);
});

test('a leader sees a workbook from an earlier part as one folded row', () => {
  assert.match(src, /if \(pnow && pnow\.kind !== 'workbook'\) \{\s*var stillOpen = el\('details', 'open-tool-fold'\)/);
});

test('the leader panel goes back to the top when the part changes', () => {
  assert.match(src, /newPart = partAt !== lastPartAt/);
  assert.match(src, /if \(newPart\) \{ var scroller = pane\.closest && pane\.closest\('\.p2-body'\); if \(scroller\) scroller\.scrollTop = 0; \}/);
});

test('a leader sees a video left up from an earlier part as one folded row', () => {
  assert.match(src, /if \(!vpart && room\.video && pnow && pnow\.kind !== 'video'\) \{\s*var vFold = el\('details', 'open-tool-fold'\)/);
});
