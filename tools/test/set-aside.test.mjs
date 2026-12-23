// Set aside on the home's "What waits for you" (assets/home.js), drawn in node
// (fixtures/mini-dom.mjs) with a stand-in database that records each call.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeWindow } from './fixtures/mini-dom.mjs';

const sql = readFileSync(new URL('../../supabase/migrations/20261223010000_waiting_items_you_can_set_aside.sql', import.meta.url), 'utf8');
const at = (p) => new URL('../../' + p, import.meta.url).pathname;
// Waits on a real timer each turn: the page's script tags "load" on one.
const settle = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 2)); };

async function home(open) {
  const w = makeWindow(), d = w.document, calls = [];
  d.documentElement = d.querySelector('html');
  d.documentElement.setAttribute('data-member', '');
  const make = (tag, attr, val) => { const n = d.createElement(tag); n.setAttribute(attr, val || ''); return n; };
  const root = d.body.appendChild(make('div', 'data-member-home'));
  root.appendChild(make('p', 'data-home-status'));
  ['next', 'waiting', 'learning', 'leading', 'work'].forEach((k) => root.appendChild(make('section', 'data-home', k)).appendChild(make('div', 'data-home-' + k)));
  w.URL = URL; w.Intl = Intl; w.encodeURIComponent = encodeURIComponent;
  ['assets/ui.js', 'assets/teach-lib.js', 'assets/path-lib.js', 'assets/home-lib.js', 'assets/cohort-lib.js', 'assets/exchange-lib.js', 'assets/reminders-lib.js'].forEach((f) => w.load(at(f)));
  // The page's own script tags load nothing here: the libraries are in above.
  const append = d.body.appendChild.bind(d.body);
  d.body.appendChild = (n) => { if (n.localName === 'script') { w.setTimeout(() => n.onload(), 0); return n; } return append(n); };
  const table = () => {
    let one = false;
    const q = new Proxy({}, { get: (_, k) => (k === 'then' ? (res) => res({ data: one ? null : [] }) : () => { if (k === 'maybeSingle') one = true; return q; }) });
    return q;
  };
  const db = {
    auth: { getSession: () => Promise.resolve({ data: { session: { user: { id: 'u1' } } } }) },
    from: () => table(),
    rpc: (name, args) => { calls.push([name, args]); return Promise.resolve({ data: name === 'my_open_items' ? open : [] }); }
  };
  w.HUB = { client: () => db };
  w.fetch = () => Promise.resolve({ ok: false });
  w.load(at('assets/home.js'));
  const box = root.querySelector('[data-home-waiting]');
  for (let i = 0; i < 100 && !box.firstChild; i++) await settle();
  const button = (t) => box.querySelectorAll('button').find((b) => b.textContent === t);
  return { box, button, calls, said: () => root.querySelector('[data-home-status]').textContent };
}
const UNDATED = { kind: 'undated', token: 's-1', slug: 'demo', session_number: 2 };
const SURVEY = { kind: 'survey', token: 'sv', slug: 'demo', label: 'How was it' };

// MEASURES (feature): only a row about a session with no date offers Set aside, never a duty to another person
// IF RED (2): hold the merge; someone could hide a survey or a reply another person waits for
// SEEN RED: assets/home.js: `aside: i.kind === 'undated' ?` -> `aside: i.kind ?`
test('only an undated row offers Set aside, never a duty to another person', async () => {
  const h = await home([UNDATED, SURVEY]);
  const rows = h.box.querySelectorAll('li');
  assert.equal(rows.length, 2, h.said() + h.box.textContent);
  const has = (re) => rows.find((r) => re.test(r.textContent)).querySelectorAll('button').map((b) => b.textContent);
  assert.deepEqual(has(/Poll for a time/), ['Set aside']);
  assert.deepEqual(has(/Answer the survey/), []);
});

// MEASURES (feature): Set aside saves and Undo brings the same row back
// IF RED (2): hold the merge; a row would be lost, or come back on the next visit
// SEEN RED: assets/home.js: `note.replaceWith(li);` -> `note.remove();`
test('Set aside calls the database and Undo brings the row back', async () => {
  const h = await home([UNDATED]);
  const row = h.box.querySelector('li');
  h.button('Set aside').click();
  await settle();
  assert.deepEqual(JSON.parse(JSON.stringify(h.calls.at(-1))), ['set_aside_item', { kind: 'undated', ref: 's-1' }]);
  assert.match(h.box.textContent, /Set aside\.Undo/);
  h.button('Undo').click();
  await settle();
  assert.deepEqual(JSON.parse(JSON.stringify(h.calls.at(-1))), ['bring_back_item', { kind: 'undated', ref: 's-1' }]);
  assert.ok(h.box.querySelector('li') === row, 'the same row is back');
});

// SOURCE RULE: security: no database runs in CI, and these guards keep other people and agents out.
test('the database refuses any kind but undated, to agents, and to other people', () => {
  assert.match(sql, /kind is distinct from 'undated'/);
  assert.match(sql, /not private\.not_an_agent\(\)/);
  assert.match(sql, /user_id = auth\.uid\(\)/);
  assert.match(sql, /d\.kind = 'undated' and d\.ref = s\.id::text/);
  assert.match(sql, /min\(s2\.number\)/);
});
