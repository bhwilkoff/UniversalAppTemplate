import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// Ben, December 3, 2026: "I really don't want to have to update interfaces
// multiple times for different versions of the add-on/app." Every panel in
// Meet (a cohort's, an open room's, a session from Drive) is drawn in the one
// PanelFrame, with its own tabs (ADDON-DESIGN.md "The shape"); no panel brings
// a tab list of its own.
test('every add-on panel uses the shared frame and its tabs', () => {
  const dir = new URL('../../assets/', import.meta.url);
  const own = readdirSync(dir).filter((f) => f.endsWith('.js') && f !== 'panel-frame.js')
    .filter((f) => /PanelFrame\.mount\(\{[^)]*\btabs\s*:/.test(readFileSync(new URL(f, dir), 'utf8')));
  assert.deepEqual(own, []);
});

// ADDON-DESIGN.md, "A small window keeps its room for the part": Bookmark this
// moment is an icon in the frame's title row, not a row of its own.
test('Bookmark this moment lives in the title row', () => {
  const read = (f) => readFileSync(new URL('../../assets/' + f, import.meta.url), 'utf8');
  const frame = read('panel-frame.js');
  const top = frame.slice(frame.indexOf("el('div', 'p2-top-row')"), frame.indexOf('top.appendChild(row)'));
  assert.match(top, /row\.appendChild\(markSlot\)/);
  const mark = read('addon.js');
  const fn = mark.slice(mark.indexOf('function drawMark'), mark.indexOf('function drawMark') + 4000);
  assert.match(fn, /markSlot\(\)/);
  // An icon in the title row (ADDON-DESIGN.md, Controls in the panel), never a button of words.
  assert.match(fn, /button\('Bookmark this moment', 'icon p2-mark-btn'/);
  assert.doesNotMatch(fn, /button\('Bookmark this moment', '(primary|tonal|outline|text)/);
});
