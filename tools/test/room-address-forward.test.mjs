// D3, December 9, 2026: humanshaped.org/room/<code> (the stage's address typed
// without its "?") showed "There is no page at this address". The 404 page
// forwards a Meet code under /room/ to the room.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../../404.html', import.meta.url), 'utf8');

test('404.html forwards /room/<code> to /room/?<code>', () => {
  const m = /var rm = \/(.+?)\/i\.exec\(location\.pathname\)/.exec(html);
  assert.ok(m, 'no room forward in 404.html');
  const rx = new RegExp(m[1], 'i');
  assert.ok(rx.test('/room/raq-fpvu-jns'));
  assert.ok(rx.test('/room/RAQ-FPVU-JNS/'));
  assert.ok(!rx.test('/room/'));
  assert.ok(!rx.test('/room/not-a-code'));
  assert.ok(html.includes("location.replace('/room/?' + rm[1].toLowerCase())"));
});
