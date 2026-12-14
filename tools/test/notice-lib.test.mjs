import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const N = require('../../assets/notice-lib.js');

test('members go in Bcc, once each, in lower case, and nothing else is in the link', () => {
  const m = N.message({ addresses: ['Ana@minerva.edu', 'ana@minerva.edu', 'bo@example.org', 'not an address', ''], subject: '#NoSilos', body: 'Join: https://humanshaped.org/account/?join=x&k=1' });
  assert.deepEqual(m.addresses, ['ana@minerva.edu', 'bo@example.org']);
  assert.equal(m.fits, true);
  assert.ok(m.href.startsWith('mailto:?bcc=ana@minerva.edu,bo@example.org&subject=%23NoSilos&body='));
  assert.ok(!/mailto:[^?]/.test(m.href));
});

test('a list too long for a link is copied instead, and the link carries no addresses', () => {
  const many = Array.from({ length: 200 }, (_, i) => 'member' + i + '@minerva.edu');
  const m = N.message({ addresses: many, subject: 'x', body: 'y' });
  assert.equal(m.fits, false);
  assert.equal(m.addresses.length, 200);
  assert.ok(!m.href.includes('bcc='));
  assert.ok(m.href.startsWith('mailto:?subject=x'));
});

test('no one to write to is not a link that fits', () => {
  assert.equal(N.message({ addresses: [], subject: 'x' }).fits, false);
});

test('the words say what to do and carry the link', () => {
  assert.match(N.inviteBody('#NoSilos', 'https://h/x'), /#NoSilos[\s\S]*https:\/\/h\/x/);
  assert.match(N.pollBody('Session 2', 'https://h/times/#t'), /Session 2[\s\S]*times/);
});

test('a message from Write to everyone is shown, not put in a hidden line', async () => {
  const { readFileSync } = await import('node:fs');
  const js = readFileSync(new URL('../../assets/teach-cohort.js', import.meta.url), 'utf8');
  assert.match(js, /function say\(sel, text\) \{[^}]*data-leader-only[^}]*n\.hidden = !text/);
  const html = readFileSync(new URL('../../cohort/index.html', import.meta.url), 'utf8');
  assert.match(html, /data-detail-message data-leader-only hidden/, 'the line starts hidden, so say() must unhide it');
});
