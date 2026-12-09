import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const D = createRequire(import.meta.url)('../../assets/my-drive.js').MyDrive;

function fakeFetch(calls) {
  return async (url, init) => {
    calls.push({ url, init });
    return { ok: true, text: async () => JSON.stringify({ id: 'f1' }) };
  };
}
function metaOf(body) { return JSON.parse(body.split('\r\n\r\n')[1].split('\r\n--')[0]); }

test('a new session file is the session type, named .humanshaped, in the folder Drive gave', async () => {
  const calls = []; globalThis.fetch = fakeFetch(calls);
  const id = await D.put('t', { kind: 'human-shaped-session', version: 1, title: 'Leaves', parts: [{ kind: 'card', title: 'Pair', body: 'Pair up' }] }, null, 'folder9');
  assert.equal(id, 'f1');
  assert.equal(calls.length, 1, 'no sessions-folder lookup when Drive names the folder');
  const meta = metaOf(calls[0].init.body);
  assert.equal(meta.mimeType, D.TYPE);
  assert.equal(D.TYPE, 'application/vnd.humanshaped.session+json');
  assert.equal(meta.name, 'Leaves.humanshaped');
  assert.deepEqual(meta.parents, ['folder9']);
  assert.match(meta.contentHints.indexableText.text, /Pair up/);
});

test('saving an old .json session again makes it the session type', async () => {
  const calls = []; globalThis.fetch = fakeFetch(calls);
  await D.put('t', { title: 'Old', parts: [] }, 'old1');
  assert.equal(calls[0].init.method, 'PATCH');
  const meta = metaOf(calls[0].init.body);
  assert.equal(meta.mimeType, D.TYPE);
  assert.equal(meta.name, 'Old.humanshaped');
});

test('the list finds both kinds of session file', async () => {
  const calls = []; globalThis.fetch = fakeFetch(calls);
  await D.list('t');
  const q = decodeURIComponent(calls[0].url.split('q=')[1]);
  assert.match(q, /mimeType = 'application\/vnd\.humanshaped\.session\+json'/);
  assert.match(q, /appProperties has/);
});

test('title drops either extension', () => {
  assert.equal(D.title({ name: 'A.json' }), 'A');
  assert.equal(D.title({ name: 'B.humanshaped' }), 'B');
  assert.equal(D.title({ name: 'C' }), 'C');
});

test('a session marked to run in the last six hours lists first; an old mark does not count', () => {
  const now = Date.now();
  const files = D.ranked([
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B', appProperties: { humanshapedRun: String(now - 7 * 3600e3) } },
    { id: 'c', name: 'C', appProperties: { humanshapedRun: String(now - 60e3) } },
    { id: 'd', name: 'D', ownedByMe: false }
  ], now);
  assert.deepEqual(files.map(f => f.id), ['c', 'a', 'b', 'd']);
  assert.equal(D.where(files[0]), 'Ready to run');
  assert.equal(D.where(files[1]), 'In your Drive');
  assert.equal(D.where(files[3]), 'Shared with you');
});

test('a Drive link gives its file id; other text does not', () => {
  assert.equal(D.idFromLink('https://drive.google.com/file/d/1HbzQMb2Snd_AjDgxNdL7w3shOYLAwD1C/view?usp=sharing'), '1HbzQMb2Snd_AjDgxNdL7w3shOYLAwD1C');
  assert.equal(D.idFromLink('https://drive.google.com/open?id=1HbzQMb2Snd_AjDgxNdL7w3shOYLAwD1C'), '1HbzQMb2Snd_AjDgxNdL7w3shOYLAwD1C');
  assert.equal(D.idFromLink('https://example.org/'), null);
  assert.equal(D.idFromLink(''), null);
});

test('endCall finds the call by its code, then ends it by the space name; a call already over counts as ended', async () => {
  // Measured December 9, 2026: ending by the code was refused ("Permission
  // denied on resource MeetingSpace (or it might not exist)").
  const calls = [];
  globalThis.fetch = async (url, init) => { calls.push({ url, init }); return { ok: true, text: async () => (/:endActive/.test(url) ? '{}' : JSON.stringify({ name: 'spaces/XyZ12' })) }; };
  assert.deepEqual(await D.endCall('t', 'abc-defg-hij'), { ended: true });
  assert.equal(calls[0].url, 'https://meet.googleapis.com/v2/spaces/abc-defg-hij');
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[1].url, 'https://meet.googleapis.com/v2/spaces/XyZ12:endActiveConference');
  assert.equal(calls[1].init.method, 'POST');
  assert.equal(calls[1].init.headers.Authorization, 'Bearer t');
  for (const status of [404, 400]) {
    globalThis.fetch = async (url) => (/:endActive/.test(url) ? { ok: false, status, text: async () => JSON.stringify({ error: { message: 'gone' } }) } : { ok: true, text: async () => JSON.stringify({ name: 'spaces/XyZ12' }) });
    assert.deepEqual(await D.endCall('t', 'abc-defg-hij'), { ended: true, already: true });
  }
  globalThis.fetch = async () => ({ ok: false, status: 403, text: async () => JSON.stringify({ error: { message: 'The caller does not have permission' } }) });
  await assert.rejects(D.endCall('t', 'abc-defg-hij'), (e) => e.status === 403);
  await assert.rejects(D.endCall('t', 'https://meet.google.com/abc-defg-hij'), /Not a Meet call/);
});
