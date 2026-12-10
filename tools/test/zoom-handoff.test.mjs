// Z15b, December 10, 2026: the hand-off from a person's browser to their Zoom
// app (tools/zoom-host/worker.js; ADDON-DESIGN.md, "In Zoom", rule 13).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handoff } from '../zoom-host/worker.js';

function kv() {
  const m = new Map();
  return { get: async (k) => (m.has(k) ? m.get(k) : null), put: async (k, v) => { m.set(k, v); }, m };
}
const Z = 'https://humanshaped-zoom.example';
async function call(env, method, path, { origin, body } = {}) {
  const url = new URL(Z + path);
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (origin) headers.set('Origin', origin);
  const r = await handoff(new Request(url, { method, headers, body: body ? JSON.stringify(body) : undefined }), env, url);
  return { status: r.status, body: r.status === 204 ? null : await r.json() };
}

test('a pairing hands one Drive token from humanshaped.org to the app holding the secret, once', async () => {
  const env = { HANDOFF: kv() };
  const p = (await call(env, 'POST', '/handoff')).body;
  assert.match(p.code, /^[A-Z2-9]{3}-[A-Z2-9]{3}$/);
  assert.ok(p.id && p.secret);
  assert.deepEqual((await call(env, 'GET', `/handoff/${p.id}?s=${p.secret}`)).body, { waiting: true, code: p.code });
  const g = { token: 'ya29.test', expires_in: 3599, scope: 'https://www.googleapis.com/auth/drive.file', email: 'a@example.com' };
  assert.equal((await call(env, 'POST', `/handoff/${p.id}`, { origin: 'https://humanshaped.org', body: { google: g } })).status, 200);
  const got = await call(env, 'GET', `/handoff/${p.id}?s=${p.secret}`);
  assert.equal(got.body.google.token, 'ya29.test');
  assert.equal((await call(env, 'GET', `/handoff/${p.id}?s=${p.secret}`)).status, 410, 'taken only once');
  assert.ok(![...env.HANDOFF.m.values()].some((v) => v.includes('ya29.test')), 'the token is gone after it is taken');
});

test('the wrong secret, another site, a second delivery, or no pairing are all refused', async () => {
  const env = { HANDOFF: kv() };
  const p = (await call(env, 'POST', '/handoff')).body;
  assert.equal((await call(env, 'GET', `/handoff/${p.id}?s=wrong`)).status, 404);
  const g = { token: 'ya29.x' };
  assert.equal((await call(env, 'POST', `/handoff/${p.id}`, { origin: 'https://evil.example', body: { google: g } })).status, 403);
  assert.equal((await call(env, 'POST', `/handoff/${p.id}`, { origin: 'https://humanshaped.org', body: { google: g } })).status, 200);
  assert.equal((await call(env, 'POST', `/handoff/${p.id}`, { origin: 'https://humanshaped.org', body: { google: { token: 'ya29.other' } } })).status, 409);
  assert.equal((await call(env, 'POST', '/handoff/AAAAAAAAAAAAAAAAAAAAAA', { origin: 'https://humanshaped.org', body: { google: g } })).status, 404);
  assert.equal((await call(env, 'GET', '/handoff/bad!id?s=x')).status, 404);
});
