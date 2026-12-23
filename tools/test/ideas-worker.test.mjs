import { test } from 'node:test';
import assert from 'node:assert/strict';
import { refresh } from '../ideas-at-play/worker/worker.js';

test('models that keep failing give way to the rest', async () => {
  const slugs = Array.from({ length: 30 }, (_, i) => `m${i}-${String(i).padStart(6, '0')}`);
  const bad = new Set(slugs.slice(0, 15));
  let state = null;
  const env = { IDEAS: { get: async () => state && structuredClone(state), put: async (k, v) => { state = JSON.parse(v); } } };
  const asked = [];
  const real = globalThis.fetch, log = console.log;
  globalThis.fetch = async (url) => {
    if (url === 'https://ideasatplay.org/') return new Response(slugs.map((s) => `/artifacts/${s}`).join(' '));
    const slug = url.split('/artifacts/')[1];
    asked.push(slug);
    return bad.has(slug) ? new Response('', { status: 500 }) : new Response('nothing');
  };
  console.log = () => {};
  try {
    await refresh(env);
    asked.length = 0;
    await refresh(env);
  } finally { globalThis.fetch = real; console.log = log; }
  assert.deepEqual(asked, slugs.slice(15));
});
