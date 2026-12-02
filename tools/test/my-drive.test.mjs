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
  const id = await D.save('t', { kind: 'human-shaped-session', version: 1, title: 'Leaves', parts: [{ kind: 'card', title: 'Pair', body: 'Pair up' }] }, null, 'folder9');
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
  await D.save('t', { title: 'Old', parts: [] }, 'old1');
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
