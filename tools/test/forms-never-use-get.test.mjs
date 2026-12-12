// December 12, 2026: ZAP's passive scan of the Zoom Worker spider-submitted
// the account page's email forms by GET and put an email address in the URL.
// Zoom's security guidance: sensitive data never in URL parameters. A page's
// script handles each form; with no script, a form must not fall back to GET.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('../../', import.meta.url).pathname;
function pages(dir, out = []) {
  for (const n of readdirSync(dir)) {
    if (n === 'node_modules' || n === '.git') continue;
    const p = join(dir, n);
    if (statSync(p).isDirectory()) pages(p, out); else if (n === 'index.html') out.push(p);
  }
  return out;
}
const bare = (html) => (html.match(/<form(?![^>]*\bmethod=)[^>]*>/g) || []);

test('no page has a form that would submit by GET', () => {
  const bad = [];
  for (const p of pages(root)) for (const f of bare(readFileSync(p, 'utf8'))) bad.push(p.replace(root, '') + ' ' + f.slice(0, 60));
  assert.deepEqual(bad, []);
});
test('the check sees a bare form (negative control)', () => {
  assert.equal(bare('<form class="a"><input name="email"></form>').length, 1);
  assert.equal(bare('<form method="post" class="a"></form>').length, 0);
});
