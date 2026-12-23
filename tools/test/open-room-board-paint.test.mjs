// An open room's board flashed white for about 0.4 s on "Put our board on the
// stage" (filming the breakout demo, December 4, 2026): /board/room/ painted
// #fff before Excalidraw drew, and the stage's frame box behind it was #fff.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');


test('the drawing follows the page\'s theme, and the stage asks for its own', () => {
  assert.match(read('assets/board-room.js'), /getAttribute\('data-theme'\)/);
  assert.match(read('assets/addon-stage.js'), /drawFrame\.src = '\/board\/room\/' \+/);
});

