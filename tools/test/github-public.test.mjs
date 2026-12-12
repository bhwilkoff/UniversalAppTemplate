import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const SL = require('../../assets/slides-lib.js');
globalThis.SlidesLib = SL;
const G = require('../../assets/github-public.js');

const json = (body, status = 200) => Promise.resolve({ status, json: () => Promise.resolve(body), text: () => Promise.resolve(String(body)) });
function stub(routes) {
  globalThis.fetch = (url) => {
    const path = String(url).replace('https://api.github.com', '');
    for (const k of Object.keys(routes)) if (path.startsWith(k)) return json(routes[k]);
    return json(null, 404);
  };
}

test('a public repository\'s commits become the same rows the cohort function gives', async () => {
  stub({
    '/repos/a/b/commits': [{ html_url: 'u1', commit: { message: 'First line\nmore', author: { name: 'N' } }, author: { login: 'ann' } }],
    '/repos/a/b': { full_name: 'a/b', private: false, description: 'd', stargazers_count: 3, open_issues_count: 1 },
  });
  const d = await G.read({ repo: 'a/b', show: 'commits' });
  assert.deepEqual(d, { rows: [{ title: 'First line', by: 'ann', url: 'u1' }] });
});

test('a private or missing repository says so and shows nothing', async () => {
  stub({ '/repos/a/p': { private: true, full_name: 'a/p' } });
  assert.match((await G.read({ repo: 'a/p', show: 'commits' })).error, /public/);
  assert.match((await G.read({ repo: 'a/none', show: 'commits' })).error, /not be found/);
  assert.match((await G.read({ repo: 'bad', show: 'commits' })).error, /owner\/name/);
});

test('preload holds what it read where the deck draws it, and reports that something arrived once', async () => {
  stub({
    '/repos/a/b/commits': [{ html_url: 'u', commit: { message: 'Fixed it', author: {} }, author: { login: 'ann' } }],
    '/repos/a/b': { full_name: 'a/b', private: false },
  });
  const text = '## From GitHub\n\n```github\nrepo: a/b\nshow: commits\n```\n';
  assert.match(SL.deck(text), /Reading a\/b/);
  assert.equal(await G.preload(text), true);
  assert.match(SL.deck(text), /Fixed it, ann/);
  assert.equal(await G.preload(text), false);
});
