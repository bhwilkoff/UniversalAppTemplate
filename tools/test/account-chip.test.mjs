import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const C = require('../../assets/account-chip-lib.js');

test('a suggested account marks an address elsewhere and never anything else', () => {
  assert.equal(C.mark('ana@minerva.edu', 'minerva.edu'), '');
  assert.equal(C.mark('ana@uni.minerva.edu', 'minerva.edu'), '');
  assert.equal(C.mark('ana@gmail.com', 'minerva.edu'), 'Not minerva.edu');
  assert.equal(C.mark('ana@notminerva.edu', 'minerva.edu'), 'Not minerva.edu');
  assert.equal(C.mark('ana@gmail.com', ''), '');
  assert.equal(C.mark('', 'minerva.edu'), '');
  assert.equal(C.mark('ANA@Minerva.EDU', '@Minerva.edu'), '');
});

test('the suggestion is a plain domain, or nothing', () => {
  assert.equal(C.normalizeSuggest(' @Minerva.edu '), 'minerva.edu');
  assert.equal(C.normalizeSuggest('minerva edu'), '');
  assert.equal(C.normalizeSuggest('a@b.edu'), '');
  assert.equal(C.normalizeSuggest('localhost'), '');
  assert.equal(C.suggestLine('minerva.edu'), 'Most people here use a minerva.edu account.');
  assert.equal(C.suggestLine(''), '');
});

test('the chip shows the Google account, its picture, name, and address', () => {
  const user = { email: 'ana@gmail.com', identities: [
    { provider: 'github', identity_data: { user_name: 'ana' } },
    { provider: 'google', last_sign_in_at: '2026-12-01', identity_data: { email: 'old@gmail.com' } },
    { provider: 'google', last_sign_in_at: '2026-12-10', identity_data: { email: 'ana.ruiz@uni.edu', name: 'Ana Ruiz', picture: 'https://lh3.example/a.png' } }] };
  const f = C.facts(user, { github_login: 'ana', display_name: null, avatar_url: null });
  assert.deepEqual(f, { provider: 'google', name: 'Ana Ruiz', address: 'ana.ruiz@uni.edu', email: 'ana.ruiz@uni.edu', picture: 'https://lh3.example/a.png' });
});

test('a GitHub-only account shows GitHub, and a picture that is not https is dropped', () => {
  const f = C.facts({ email: null, identities: [{ provider: 'github', identity_data: { user_name: 'bea' } }] }, { github_login: 'bea', display_name: 'Bea', avatar_url: 'http://x/y.png' });
  assert.equal(f.provider, 'github');
  assert.equal(f.address, '@bea');
  assert.equal(f.picture, '');
  assert.equal(f.name, 'Bea');
});

test('a Google account with nothing else falls back to its address for a name', () => {
  const f = C.facts({ user_metadata: { email: 'kim@gmail.com' }, identities: [{ provider: 'google', identity_data: { email: 'kim@gmail.com' } }] }, { github_login: null });
  assert.equal(f.name, 'kim');
  assert.equal(f.provider, 'google');
});

test('the choice row is for an account with nothing in it', () => {
  assert.equal(C.offersMerge({ github: false, leads: false, enrollments: 0 }), true);
  assert.equal(C.offersMerge({ github: true, enrollments: 0 }), false);
  assert.equal(C.offersMerge({ github: false, enrollments: 1 }), false);
  assert.equal(C.offersMerge({ github: false, leads: true, enrollments: 0 }), false);
});

test('the database words that turn a merge around, and the one that says use the other account', () => {
  assert.equal(C.wrongSide({ message: 'This account joined after the other. Start from this one, and finish in the account that joined first.' }), true);
  assert.equal(C.wrongSide({ message: 'That request has expired.' }), false);
  assert.equal(C.sameAccount({ message: 'Sign in with your other account to finish this.' }), true);
});

test('an invitation link carries the cohort and a token that must look like one', () => {
  const t = '3f2b8c1e-5d4a-4e9b-8a7c-1234567890ab';
  const url = C.inviteUrl('https://humanshaped.org/', 'no-silos', t);
  assert.equal(url, 'https://humanshaped.org/account/?join=no-silos&k=' + t);
  assert.equal(C.inviteKey(new URL(url).search), t);
  assert.equal(C.inviteKey('?join=a&k=not-a-token'), null);
  assert.equal(C.inviteKey('?join=a'), null);
});

test('a survey is Confidential and a poll is Named, one badge with two states', () => {
  assert.equal(C.privacy('confidential').label, 'Confidential');
  assert.equal(C.privacy('named').label, 'Named');
  assert.equal(C.privacy('confidential').icon, 'lock-simple');
  assert.equal(C.privacy('other'), null);
  assert.match(C.privacy('named').means, /name/);
});

test('an invitation page speaks only about its cohort', () => {
  const ACL = createRequire(import.meta.url)('../../assets/account-chip-lib.js');
  const c = { title: '#NoSilos', description: 'Working across teams.', schedule: 'custom', starts_on: null };
  const h = ACL.inviteHead(c, () => 'never used for an undated custom course');
  assert.equal(h.title, '#NoSilos');
  assert.equal(h.lead, 'Working across teams.');
  assert.match(h.when, /choose the first session.s time together in a short poll/);
  for (const w of ['GitHub', 'Meet', 'app']) assert.ok(!new RegExp('\\b' + w + '\\b', 'i').test(h.when + h.lead + h.title), 'no ' + w);
  const dated = ACL.inviteHead({ title: 'T', description: '', schedule: 'weekly', starts_on: '2027-01-05' }, () => 'Tuesday at 5:00 PM MST, for 60 minutes');
  assert.equal(dated.when, 'Tuesday at 5:00 PM MST, for 60 minutes');
  const hub = readFileSync(new URL('../../assets/hub.js', import.meta.url), 'utf8');
  assert.ok(!/Join this cohort[\s\S]{0,40}GitHub/.test(hub), 'negative control: the join button names no GitHub');
});

test('a signed-in invitation page shows only the join card, and the merge choice is tucked away', () => {
  const hub = readFileSync(new URL('../../assets/hub.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../../assets/site.css', import.meta.url), 'utf8');
  assert.match(hub, /classList\.add\('is-joining'\)/);
  assert.match(css, /\.account-state\.is-joining > \*:not\(\[data-open-section\]\) \{ display: none; \}/);
  assert.match(hub, /el\('details', 'join-already'\)/);
  assert.ok(!/Your invitation/.test(hub), 'negative control: no extra heading above the card');
});
