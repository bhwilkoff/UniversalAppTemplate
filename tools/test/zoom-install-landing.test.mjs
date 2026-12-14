// December 14, 2026: after someone adds the app, Zoom sends their browser to
// /zoom/?code=…, where the Apps SDK's config never answers, so the page showed
// "Opening your session…" forever (Ben, adding the Production app). In a
// browser the page now says the app is added and offers to open Zoom.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../../zoom/index.html', import.meta.url), 'utf8');
const js = page.slice(page.lastIndexOf('<script>') + 8, page.lastIndexOf('</script>'));

test('a browser arriving with ?code= is told the app is added, before any SDK call', () => {
  const codeAt = js.indexOf("/[?&]code=/.test(location.search)");
  assert.ok(codeAt > 0, 'the page checks for the redirect code');
  assert.ok(codeAt < js.indexOf('zoomSdk.config('), 'and does so before waiting on Zoom');
  assert.match(page, /Human Shaped is added to your Zoom account\./);
  assert.match(page, /href="zoommtg:\/\/zoom\.us\/"/);
});

test('the code leaves the address bar and is never sent anywhere', () => {
  assert.match(js, /history\.replaceState\(null, '', location\.pathname\)/);
  assert.doesNotMatch(js, /searchParams\.get\(['"]code['"]\)|code=\(/);
});

test('a page still waiting on Zoom says where the app opens, without giving up on Zoom', () => {
  assert.match(js, /setTimeout\(function \(\) \{ if \(!\/\[\?&\]diag\\b\/\.test\(location\.search\)\) added\(/);
  assert.match(js, /clearTimeout\(slow\);\s*document\.documentElement\.classList\.remove\('is-added'\);/);
  assert.doesNotMatch(js, /Promise\.race\(\[zoomSdk\.config/);
  new Function(js);
});
