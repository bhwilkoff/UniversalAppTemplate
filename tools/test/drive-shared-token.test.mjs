// A7 (Ben, December 9): the Drive token a leader connected on /plan/ is
// shared with the Meet panel through humanshaped.org's own storage, so the
// panel does not ask again. What may be shared, and what serves.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const D = createRequire(import.meta.url)('../../assets/my-drive.js').MyDrive;

const G = 'https://www.googleapis.com/auth/';
const FILE = G + 'drive.file', INSTALL = G + 'drive.install';
const MEET = G + 'meetings.space.created', CAL = G + 'calendar.events.owned';
const NOW = 1_800_000_000_000;
const tok = (scope, o = {}) => ({ token: 'ya29.x', expires: NOW + 50 * 60000, scope, ...o });

function store(v) {
  const m = new Map(v ? [['hs-drive-shared', JSON.stringify(v)]] : []);
  return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, x) => m.set(k, x), removeItem: k => m.delete(k), m };
}

test('only drive.file, drive.install, meet, and calendar are ever shared', () => {
  const s = D.shareable(tok([FILE, INSTALL, MEET, CAL].join(' '), { hint: 'u1' }));
  assert.deepEqual(s, { token: 'ya29.x', expires: NOW + 50 * 60000, scope: [FILE, INSTALL, MEET, CAL].join(' '),
    install: true, meet: true, calendar: true, hint: 'u1' });
  assert.equal(D.shareable(tok(FILE + ' ' + G + 'calendar.freebusy')), null);
  // Google's basic identity rides along from Google sign-in; Ben allowed it (December 9, 2026).
  assert.ok(D.shareable(tok(FILE + ' openid email profile ' + G + 'userinfo.email ' + G + 'userinfo.profile')));
  assert.equal(D.shareable(tok(MEET)), null, 'not without drive.file');
  assert.equal(D.shareable(tok('')), null);
  assert.equal(D.shareable({ expires: NOW, scope: FILE }), null, 'no token');
});

test('grants come from the scopes, never from the record', () => {
  const s = D.shareable(tok(FILE, { meet: true, calendar: true, install: true, extra: 'x' }));
  assert.equal(s.meet, false); assert.equal(s.calendar, false); assert.equal(s.install, false);
  assert.equal('extra' in s, false);
});

test('a shared token serves only with five minutes left', () => {
  assert.ok(D.borrowable(tok(FILE), {}, NOW));
  assert.equal(D.borrowable(tok(FILE, { expires: NOW + 4 * 60000 }), {}, NOW), null);
  assert.equal(D.borrowable(tok(FILE, { expires: NOW - 1 }), {}, NOW), null);
});

test('a shared token serves only with the grants asked for', () => {
  assert.equal(D.borrowable(tok(FILE), { meet: true }, NOW), null);
  assert.ok(D.borrowable(tok(FILE + ' ' + MEET), { meet: true }, NOW));
  assert.equal(D.borrowable(tok(FILE + ' ' + MEET), { calendar: true }, NOW), null);
  assert.equal(D.borrowable(tok(FILE), { install: true }, NOW), null);
});

test('a shared token serves only the same Google account when one is named', () => {
  assert.ok(D.borrowable(tok(FILE, { hint: 'Ben@Example.org' }), { hint: 'ben@example.org' }, NOW));
  assert.equal(D.borrowable(tok(FILE, { hint: 'a@example.org' }), { hint: 'b@example.org' }, NOW), null);
  assert.equal(D.borrowable(tok(FILE), { hint: 'b@example.org' }, NOW), null, 'no hint kept: not a match');
  assert.ok(D.borrowable(tok(FILE, { hint: 'a@example.org' }), {}, NOW), 'no hint asked');
});

test('adopt takes a usable token from the lent storage', () => {
  const st = store(tok(FILE + ' ' + MEET, { expires: Date.now() + 50 * 60000 }));
  assert.equal(D.adopt(st, { meet: true }), 'ya29.x');
  assert.equal(D.held({ meet: true }), 'ya29.x');
});

test('adopt removes an expired or unshareable token from the lent storage', () => {
  const old = store(tok(FILE, { expires: Date.now() - 1000 }));
  assert.equal(D.adopt(old, {}), null);
  assert.equal(old.m.has('hs-drive-shared'), false);
  const wide = store(tok(FILE + ' ' + G + 'drive', { expires: Date.now() + 50 * 60000 }));
  assert.equal(D.adopt(wide, {}), null);
  assert.equal(wide.m.has('hs-drive-shared'), false);
});

test('adopt leaves a token that serves other requests in place', () => {
  const st = store(tok(FILE, { expires: Date.now() + 50 * 60000 }));
  assert.equal(D.adopt(st, { calendar: true }), null);
  assert.equal(st.m.has('hs-drive-shared'), true);
  assert.equal(D.adopt(null, {}), null);
});

// SOURCE RULE: privacy: a Drive token must never be written to a path that leaves the browser.
test('no token travels anywhere but the browser: MyDrive sends it only to Google', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../../assets/my-drive.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /hs-drive-shared[\s\S]{0,200}(supabase|relay|\.rpc\(|\.from\()/);
  for (const f of ['addon.js', 'open-room.js', 'breakouts-lib.js']) {
    const s = (await import('node:fs')).readFileSync(new URL('../../assets/' + f, import.meta.url), 'utf8');
    assert.doesNotMatch(s, /hs-drive-shared/, f + ' reads the shared token only through MyDrive');
  }
});
