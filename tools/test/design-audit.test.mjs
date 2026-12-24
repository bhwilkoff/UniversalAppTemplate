// What a person meets on the real pages: signing in, a learner with no
// GitHub, a leader's first steps, failures, forms, and a phone's menus. The
// pages run in headless Chrome against a stand-in for Supabase
// (fixtures/page-harness.mjs). IF RED: hold the merge.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { open } from './fixtures/page-harness.mjs';

const require = createRequire(import.meta.url);
const { safeNext } = require('../../assets/account-chip-lib.js');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const docs = {
  'docs/stuck/README.md': '# When you are stuck\n\n*See [the note](../research/note.md).*\n\nGenerated from data.json by a tool.\n\nBody.\n\n*Written by Claude, awaiting review.*\n'
};
let p;
before(async () => { p = await open(ROOT, { docs }); }, { timeout: 60000 });
after(async () => { if (p) await p.close(); });
const T = { timeout: 90000 };
const calls = () => p.js('window.__calls');
const seen = (sel) => `[...document.querySelectorAll(${JSON.stringify(sel)})].filter((n) => n.getClientRects().length)`;

test('the next address is a path on this site and nothing else', () => {
  const at = 'https://humanshaped.org';
  assert.equal(safeNext('/session/?c=x&s=2', at), '/session/?c=x&s=2');
  assert.equal(safeNext('/exchange/#abc', at), '/exchange/#abc');
  for (const bad of ['//evil.example', 'https://evil.example', '/\\evil.example', '/.//evil.example', '/\t/evil.example', 'session', '/account/', '/account', '/account/?sign-out', '']) assert.equal(safeNext(bad, at), null, bad);
});

test('signing in from a closed page comes back to it', T, async () => {
  await p.go('/session/?c=x&s=2');
  const want = '/account/?next=' + encodeURIComponent('/session/?c=x&s=2');
  assert.equal(await p.js(`document.querySelector('.ui-gate a').getAttribute('href')`), want);
  assert.equal(await p.js(`document.querySelector('.header-actions a.btn-primary').getAttribute('href')`), want);
  await p.go(want);
  await p.js(`document.querySelector('[data-sign-in]').click()`);
  assert.deepEqual((await calls()).find((c) => c[0] === 'oauth').slice(1).map((x) => x.replace(/^http:\/\/localhost:\d+/, '')), ['github', '/account/?welcome']);
  // Back from GitHub, in the same tab.
  await p.go('/account/?welcome', { scene: 'google', keep: true, wait: 2500 });
  assert.equal(await p.js('location.pathname + location.search'), '/session/?c=x&s=2');
});

test('connecting an agent offers Google first and stays on the request', T, async () => {
  await p.go('/oauth/consent/?authorization_id=abc');
  assert.deepEqual(await p.js(`${seen('[data-state="signed-out"] button')}.map((b) => b.textContent.trim())`), ['Sign in with Google', 'Sign in with GitHub']);
  await p.js(`window.__gcb({ credential: 'x' })`);
  await p.sleep(500);
  assert.equal(await p.js(`${seen('[data-state="ask"]')}.length`), 1);
  assert.deepEqual((await calls()).filter((c) => c[0] === 'authorization').pop(), ['authorization', 'abc']);
});

test('a learner with no GitHub has no reminder switch and one way to add GitHub', T, async () => {
  await p.go('/account/', { scene: 'google', wait: 2500 });
  assert.equal(await p.js(`${seen('[data-reminders]')}.length`), 0);
  assert.equal(await p.js(`document.querySelector('[data-reminders]').checked`), false);
  const words = await p.js(`${seen('[data-state="signed-in"] button')}.map((b) => b.textContent.trim())`);
  assert.equal(words.filter((w) => w === 'Add GitHub').length, 1);
  assert.equal(words.filter((w) => w === 'Sign in with GitHub').length, 0);
});

test('the open step opens the cohort where it is, and appears once', T, async () => {
  await p.go('/cohort/?c=draft', { scene: 'leader' });
  assert.equal(await p.js(`${seen('button')}.filter((b) => b.textContent === 'Open the cohort').length`), 1);
  assert.equal(await p.js(`document.querySelectorAll('.setup-steps li:first-child svg').length`), 1);
  await p.js(`${seen('.setup-steps button')}.find((b) => b.textContent === 'Open the cohort').click()`);
  await p.sleep(800);
  assert.deepEqual((await calls()).filter((c) => c[0] === 'update' && c[1] === 'cohorts').map((c) => c[2]), [{ status: 'open' }]);
  assert.equal(await p.js('location.pathname'), '/cohort/');
});

test('a page that cannot load offers Try again, without the database’s words', T, async () => {
  for (const path of ['/', '/cohort/?c=spring', '/session/?c=spring&s=1', '/account/']) {
    await p.go(path, { scene: 'google', fail: true, wait: 2500 });
    assert.equal(await p.js(`${seen('main button')}.filter((b) => b.textContent === 'Try again').length`), 1, path);
    assert.doesNotMatch(await p.js(`document.querySelector('main').innerText`), /statement timeout/, path);
  }
  assert.equal(await p.js(`document.querySelector('[data-account-title]').textContent`), 'Your account');
});

test('an empty form marks and shows the first field that is wrong', T, async () => {
  const forms = [['/teach/new/', '.builder-actions button[type=submit]'], ['/teach/surveys/new/', '[data-survey-form] button[type=submit]'],
    ['/teach/times/new/', '[data-poll-form] button[type=submit]'], ['/apps/mine/', '[data-own-app-form] button[type=submit]'], ['/exchange/new/', '[data-x-form] button[type=submit]']];
  for (const [path, button] of forms) {
    await p.go(path, { scene: path.startsWith('/teach') ? 'leader' : 'google' });
    await p.js(`document.querySelector(${JSON.stringify(button)}).click()`);
    await p.sleep(400);
    const at = await p.js(`(() => { const a = document.activeElement, r = a.getBoundingClientRect(), m = document.getElementById((a.getAttribute('aria-describedby') || '').split(' ').pop());
      return { invalid: a.getAttribute('aria-invalid'), onScreen: r.top >= 0 && r.bottom <= innerHeight, message: !!m && m.textContent.length > 0 }; })()`);
    assert.deepEqual(at, { invalid: 'true', onScreen: true, message: true }, path);
  }
});

test('any choice in a group clears its error, and a field asked twice names it once', T, async () => {
  await p.go('/teach/times/new/', { scene: 'leader' });
  const got = await p.js(`(() => {
    const days = [...document.querySelectorAll('input[name="days"]')];
    days.forEach((d) => { d.checked = false; });
    UI.fieldError(days[0], 'Choose one day');
    const shown = !!document.getElementById('error-days');
    days[3].click();
    const title = document.querySelector('[data-poll-form] [name="title"]');
    UI.fieldError(title, 'Enter a name'); UI.fieldError(title, 'Enter a name');
    const ids = title.getAttribute('aria-describedby').split(' ').filter((x) => x.startsWith('error-')).length;
    title.dispatchEvent(new Event('input', { bubbles: true }));
    return { shown, cleared: !document.getElementById('error-days') && !days[0].hasAttribute('aria-invalid'), ids, left: /error-/.test(title.getAttribute('aria-describedby') || '') };
  })()`);
  assert.deepEqual(got, { shown: true, cleared: true, ids: 1, left: false });
});

test('the Join button for an open cohort is near the top of a phone', T, async () => {
  await p.go('/cohorts/');
  const top = await p.js(`[...document.querySelectorAll('a')].find((a) => a.textContent === 'Join this cohort').getBoundingClientRect().top + scrollY`);
  assert.ok(top < 1000, 'Join is at ' + top);
});

test('the phone menu closes on a tap outside, and More closes on Escape', T, async () => {
  await p.go('/about/', { scene: 'google' });
  await p.js(`document.querySelector('.app-menu-button').click()`);
  assert.deepEqual(await p.js(`[document.querySelector('main').inert, document.querySelector('.app-menu-button').textContent]`), [true, 'Close']);
  await p.click(350, 650);
  assert.deepEqual(await p.js(`[document.documentElement.classList.contains('app-nav-open'), document.querySelector('main').inert]`), [false, false]);
  await p.go('/cohort/?c=spring', { scene: 'google' });
  await p.js(`(() => { const m = document.querySelector('.ui-tabs-more-button'); m.focus(); m.click(); })()`);
  await p.key('Escape', 'Escape', 27);
  assert.deepEqual(await p.js(`[document.querySelector('.ui-tabs-more-button').getAttribute('aria-expanded'), document.activeElement.textContent]`), ['false', 'More']);
});

test('an icon shares its words’ center', T, async () => {
  await p.go('/account/', { scene: 'google', wait: 2500 });
  const off = await p.js(`${seen('.ui-visibility-button')}.map((b) => { const r = document.createRange(), t = [...b.childNodes].find((n) => n.nodeType === 3 || n.tagName === 'SPAN');
    r.selectNodeContents(t); const i = b.querySelector('svg').getBoundingClientRect(), w = r.getBoundingClientRect(); return Math.abs(i.top + i.height / 2 - (w.top + w.height / 2)); })`);
  assert.ok(off.length > 0 && off.every((d) => d <= 1.5), JSON.stringify(off));
});

test('a reading page shows no team notes, and its opening links resolve', T, async () => {
  await p.go('/stuck/', { wait: 2500 });
  assert.doesNotMatch(await p.js(`document.querySelector('main').innerText`), /Written by Claude|Generated from/);
  assert.match(await p.js(`document.querySelector('[data-doc-meta] a').href`), /github\.com\/.+\/blob\/main\/docs\/research\/note\.md/);
});

test('a waiting room shows the code it was given and a way to change it', T, async () => {
  const RL = await import('../rooms/room-logic.js');
  const room = RL.publicRoom(RL.blank(), { people: [], count: 0, hostHere: false, stages: [] }, Date.now());
  // A relay that answers with a room nobody has started.
  const init = `window.WebSocket = function () { const s = this; s.readyState = 1; s.send = () => {}; s.close = () => {};
    setTimeout(() => { if (s.onopen) s.onopen({}); if (s.onmessage) s.onmessage({ data: ${JSON.stringify(JSON.stringify({ t: 'room', room }))} }); }, 100); };`;
  await p.go('/room/?abc-defg-hij', { init, wait: 3000 });
  assert.equal(await p.js(`${seen('.room-code-line')}.map((n) => n.textContent)[0]`), 'Code abc-defg-hij Change the code');
  assert.equal(await p.js(`document.querySelector('.room-code-line a').getAttribute('href')`), '/room/');
  assert.ok(await p.js(`document.querySelector('[data-room-size]').offsetHeight`) >= 44 || await p.js(`document.querySelector('[data-room-size]').offsetHeight`) === 0);
});
