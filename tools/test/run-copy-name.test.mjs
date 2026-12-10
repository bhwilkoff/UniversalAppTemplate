// H8, December 9, 2026: Make a copy to keep saving left two files with one
// name in Drive, and its status showed at the panel's foot. The copy is named
// as Drive names its own copies, and its progress sits under the button.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../../assets/open-room.js', import.meta.url), 'utf8');

test('the copy is named "Copy of" the file', () => {
  assert.ok(src.includes("var name = 'Copy of ' +"));
  assert.ok(/t\.copy\(RR\.out\(rk\.rec\), name\)/.test(src));
});

test('its progress shows under the button, not through the panel-wide say()', () => {
  const at = src.indexOf("btn('Make a copy to keep saving'");
  const block = src.slice(at, src.indexOf('box.appendChild(copying);', at));
  assert.ok(block.includes("copying.textContent = 'Making a copy…'"));
  assert.ok(!/say\('Making a copy/.test(block));
});
