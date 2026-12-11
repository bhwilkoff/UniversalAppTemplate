// Z15b, December 10, 2026: the hand-off from a person's browser to their Zoom
// app (tools/zoom-host/worker.js; ADDON-DESIGN.md, "In Zoom", rule 13).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handoff } from '../zoom-host/worker.js';

function kv() {
  const m = new Map();
  return { get: async (k) => (m.has(k) ? m.get(k) : null), put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); }, m };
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

test('a sign-in pairing hands one session over, once, and takes no Google token in its place', async () => {
  const env = { HANDOFF: kv() };
  const p = (await call(env, 'POST', '/handoff', { body: { kind: 'signin' } })).body;
  assert.equal(p.kind, 'signin');
  const site = { origin: 'https://humanshaped.org' };
  assert.equal((await call(env, 'POST', `/handoff/${p.id}`, { ...site, body: { google: { token: 'ya29.x' } } })).status, 400, 'a Drive token is not a sign-in');
  const session = { access_token: 'eyJ.test', refresh_token: 'rt-test', user: { id: 'u' } };
  assert.equal((await call(env, 'POST', `/handoff/${p.id}`, { ...site, body: { session } })).status, 200);
  const got = await call(env, 'GET', `/handoff/${p.id}?s=${p.secret}`);
  assert.deepEqual(got.body, { session: { access_token: 'eyJ.test', refresh_token: 'rt-test' } }, 'only the two tokens travel');
  assert.equal((await call(env, 'GET', `/handoff/${p.id}?s=${p.secret}`)).status, 410);
  assert.ok(![...env.HANDOFF.m.values()].some((v) => v.includes('rt-test')), 'the session is gone after it is taken');
  const d = (await call(env, 'POST', '/handoff')).body;
  assert.equal(d.kind, 'drive', 'a pairing is for Drive unless it asks to sign in');
  assert.equal((await call(env, 'POST', `/handoff/${d.id}`, { ...site, body: { session } })).status, 400, 'a Drive pairing takes no session');
});

test('in Zoom, pages name the Worker\'s copy of a CDN script, never the CDN', async () => {
  const { localScripts, VENDOR } = await import('../zoom-host/worker.js');
  const cdn = Object.values(VENDOR)[0], local = Object.keys(VENDOR)[0];
  const html = `<script src="${cdn}" defer></script><script src="/assets/a.js"></script>`;
  const out = localScripts(html);
  assert.ok(!out.includes(cdn) && out.includes(local) && out.includes('/assets/a.js'));
  const fs = await import('node:fs');
  for (const page of ['addon/index.html']) assert.ok(fs.readFileSync(new URL('../../' + page, import.meta.url), 'utf8').includes(cdn), page + ' still names the exact CDN address the Worker replaces');
});

test('in Zoom, Meet\'s add-on script is left out of pages', async () => {
  const { localScripts } = await import('../zoom-host/worker.js');
  const html = '<script src="https://www.gstatic.com/meetjs/addons/1.2.0/meet.addons.js" defer></script>\n<script src="/assets/x.js"></script>';
  const out = localScripts(html);
  assert.ok(!out.includes('meetjs') && out.includes('/assets/x.js'));
});

test('a launch pairing takes a session from the planning page by its typed code, once, from humanshaped.org only', async () => {
  const env = { HANDOFF: kv() };
  const site = { origin: 'https://humanshaped.org' };
  const p = (await call(env, 'POST', '/handoff', { body: { kind: 'launch' } })).body;
  assert.equal(p.kind, 'launch');
  const g = { token: 'ya29.plan', expires_in: 3000, scope: 'https://www.googleapis.com/auth/drive.file', email: 'a@example.com' };
  const file = { id: '1AbCdEfGhIjKlMnOp', name: 'Week 1.humanshaped' };
  const typed = p.code.toLowerCase().replace('-', ' ');
  assert.equal((await call(env, 'POST', `/handoff/code/${encodeURIComponent(typed)}`, { origin: 'https://evil.example', body: { google: g, file } })).status, 403, 'another site cannot deliver');
  assert.equal((await call(env, 'POST', `/handoff/code/${encodeURIComponent(typed)}`, { ...site, body: { google: g } })).status, 400, 'a launch without a session is refused');
  assert.equal((await call(env, 'POST', `/handoff/code/${encodeURIComponent(typed)}`, { ...site, body: { google: g, file: { id: 'bad id!' } } })).status, 400, 'a malformed file id is refused');
  assert.equal((await call(env, 'POST', '/handoff/code/ZZZ-ZZZ', { ...site, body: { google: g, file } })).status, 404, 'a code nobody is showing');
  assert.equal((await call(env, 'POST', '/handoff/code/12', { ...site, body: { google: g, file } })).status, 400, 'a code that is the wrong shape');
  assert.equal((await call(env, 'POST', `/handoff/code/${encodeURIComponent(typed)}`, { ...site, body: { google: g, file } })).status, 200, 'typed lower case with a space still finds it');
  assert.equal((await call(env, 'POST', `/handoff/code/${p.code}`, { ...site, body: { google: g, file } })).status, 404, 'the code stops working once used');
  const got = await call(env, 'GET', `/handoff/${p.id}?s=${p.secret}`);
  assert.equal(got.body.google.token, 'ya29.plan');
  assert.deepEqual(got.body.file, file);
  assert.equal((await call(env, 'GET', `/handoff/${p.id}?s=${p.secret}`)).status, 410, 'taken only once');
  assert.ok(![...env.HANDOFF.m.values()].some((v) => v.includes('ya29.plan')), 'the token is gone after it is taken');
  const d = (await call(env, 'POST', '/handoff')).body;
  assert.equal((await call(env, 'POST', `/handoff/code/${d.code}`, { ...site, body: { google: g, file } })).status, 404, 'a Drive pairing is not reachable by code');
});

