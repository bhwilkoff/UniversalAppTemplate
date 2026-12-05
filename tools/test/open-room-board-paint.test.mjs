// An open room's board flashed white for about 0.4 s on "Put our board on the
// stage" (filming the breakout demo, December 4, 2026): /board/room/ painted
// #fff before Excalidraw drew, and the stage's frame box behind it was #fff.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

test('the open room\'s board page paints in its theme from the first frame', () => {
  const html = read('board/room/index.html');
  const head = html.slice(0, html.indexOf('</head>'));
  assert.match(head, /<meta name="color-scheme" content="light dark">/);
  const style = head.indexOf('<style>'), firstSheet = head.indexOf('<link rel="stylesheet"');
  assert.ok(style > 0 && style < firstSheet, 'the background is set before any stylesheet or script loads');
  assert.doesNotMatch(head, /background: #fff;/);
  assert.match(head, /@media \(prefers-color-scheme: dark\) \{ html:not\(\[data-theme="light"\]\) \{ background: #131916; \} \}/);
  assert.match(head, /html\[data-theme="dark"\] \{ background: #131916; \}/);
  assert.match(head, /\[\?&\]dark\\b/, 'the stage\'s own theme, passed as ?dark or ?light, wins');
});

test('the drawing follows the page\'s theme, and the stage asks for its own', () => {
  assert.match(read('assets/board-room.js'), /getAttribute\('data-theme'\)/);
  assert.match(read('assets/addon-stage.js'), /drawFrame\.src = '\/board\/room\/' \+/);
});

test('the stage\'s drawing box behind the frame is never white', () => {
  const css = read('assets/site.css');
  assert.match(css, /\.stage-draw \.stage-app-frame \{[^}]*background: var\(--paper\)/);
  assert.match(css, /\.stage-draw \.stage-app-frame iframe \{[^}]*color-scheme: normal/);
});
