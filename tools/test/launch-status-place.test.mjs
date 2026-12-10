// The rooms form says what a launch is doing right under Send to breakouts,
// never below More options where a leader cannot see it (H4, December 9, 2026:
// a timed-out Google sign-in looked like a button that did nothing).
import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';

export function statusBeforeMore(src) {
  const start = src.indexOf("button('Send to breakouts'");
  const end = src.indexOf('d.appendChild(more);', start);
  if (start < 0 || end < 0) return false;
  return src.slice(start, end).includes('d.appendChild(statusLine());');
}

test('the launch status sits between Send to breakouts and More options', () => {
  assert.ok(statusBeforeMore(readFileSync(new URL('../../assets/breakouts.js', import.meta.url), 'utf8')));
});

test('negative control: a status line after More options fails', () => {
  const bad = "button('Send to breakouts', 'primary'); d.appendChild(acts); d.appendChild(more); d.appendChild(statusLine());";
  assert.equal(statusBeforeMore(bad), false);
});
