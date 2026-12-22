/**
 * The web app's rules, tested without a browser. Run: node js/api.test.js
 * What a person sees is tested in tools/test_web_screen.py. The card above
 * each test is explained in docs/TESTING.md.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const vm = require('node:vm');

/** The shipped file, loaded into a page that records what it was asked to do. */
function load({ reply = { ok: true, json: async () => ({}) }, share } = {}) {
  const page = { calls: [], copied: [], URL };
  page.window = { location: { href: 'https://app.example/' } };
  page.fetch = async (url, options) => { page.calls.push({ url: String(url), ...options }); return reply; };
  page.navigator = { share, clipboard: { writeText: async (text) => { page.copied.push(text); } } };
  vm.createContext(page);
  vm.runInContext(fs.readFileSync(`${__dirname}/api.js`, 'utf-8') + '\nthis.API = API; this.shareTarget = shareTarget;', page);
  return page;
}

// MEASURES (function): when the server refuses, a person is told so instead of seeing an empty screen
// IF RED (2): hold the merge; every failure would look like "nothing here"
// SEEN RED: js/api.js: `await fetch(url, { headers: getAuthHeaders() })` -> `{ ...await fetch(url), ok: true }`
test('a refused request is an error, not an empty answer', async () => {
  const { API } = load({ reply: { ok: false, status: 503, statusText: 'Service Unavailable', json: async () => ({}) } });
  await assert.rejects(API.get('/shows'), /503/);
});

// MEASURES (function): when signing in or saving is refused, a person is told so instead of believing it worked
// IF RED (3): stop the release; people would lose work they think is saved
// SEEN RED: js/api.js: `await fetch(BASE_URL + endpoint, { method: 'POST', headers, body: fetchBody })` -> `{ json: async () => ({}), ok: true }`
test('a refused save is an error, not a success', async () => {
  const { API } = load({ reply: { ok: false, status: 401, statusText: 'Unauthorized', json: async () => ({}) } });
  await assert.rejects(API.post('/notes', { text: 'hello' }), /401/);
});

// MEASURES (function): a search with no filter chosen returns everything, not things filed under "undefined"
// IF RED (2): hold the merge; lists would come back empty for no visible reason
// SEEN RED: js/api.js: `v !== undefined && v !== null` -> `true`
test('a choice nobody made is left out of the request', async () => {
  const page = load();
  await page.API.get('/shows', { query: 'radio', decade: undefined, page: null });
  assert.strictEqual(page.calls[0].url, 'https://app.example/shows?query=radio');
});

// MEASURES (feature): Share still works where the browser has no share sheet: the link is copied
// IF RED (2): hold the merge; Share would do nothing on most computers
// SEEN RED: js/api.js: `await navigator.clipboard.writeText(url)` -> `await null`
test('Share copies the link when there is no share sheet', async () => {
  const page = load();
  await page.shareTarget({ title: 'A show', url: 'https://app.example/?item=42' });
  assert.deepStrictEqual(page.copied, ['https://app.example/?item=42']);
});

// MEASURES (feature): closing the share sheet leaves the clipboard alone, so what a person copied is not lost
// IF RED (2): hold the merge; canceling would replace what they had copied
// SEEN RED: js/api.js: `e.name === 'AbortError'` -> `false`
test('closing the share sheet does not copy anything', async () => {
  const canceled = Object.assign(new Error('canceled'), { name: 'AbortError' });
  const page = load({ share: async () => { throw canceled; } });
  await page.shareTarget({ title: 'A show', url: 'https://app.example/?item=42' });
  assert.deepStrictEqual(page.copied, []);
});
