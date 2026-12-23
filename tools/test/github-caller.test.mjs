// Reminders claim a message before posting it, so a request that dies must
// come back as a failure to undo, not as an error that ends the run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { githubCaller } from '../../supabase/functions/_shared/github.js';

test('a dropped connection is a failed answer with its reason, never a throw', async () => {
  const gh = githubCaller('t', 'a', async () => { throw new TypeError('connection reset'); });
  const r = await gh('POST', '/repos/x/y/issues', { title: 'Hi' });
  assert.ok(r.status >= 300);
  assert.equal(r.body.message, 'connection reset');
});

test('an answer comes back with its status and body', async () => {
  let sent;
  const gh = githubCaller('t', 'a', async (url, o) => { sent = { url, ...o }; return new Response('{"number":4}', { status: 201 }); });
  assert.deepEqual(await gh('POST', '/x', { title: 'Hi' }), { status: 201, body: { number: 4 } });
  assert.equal(sent.url, 'https://api.github.com/x');
  assert.equal(sent.body, '{"title":"Hi"}');
});
