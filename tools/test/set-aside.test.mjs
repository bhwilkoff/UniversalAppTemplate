import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const home = readFileSync(new URL('../../assets/home.js', import.meta.url), 'utf8');
const sql = readFileSync(new URL('../../supabase/migrations/20261223010000_waiting_items_you_can_set_aside.sql', import.meta.url), 'utf8');

test('only an undated row offers Set aside, never a duty to another person', () => {
  assert.match(home, /aside: i\.kind === 'undated'/);
  assert.doesNotMatch(home, /i\.kind === '(poll|survey|exchange|choose)'[^;]*aside/);
});

test('Set aside calls the database and Undo brings the row back', () => {
  assert.match(home, /rpc\('set_aside_item'/);
  assert.match(home, /rpc\('bring_back_item'/);
  assert.match(home, /'Set aside'/);
  assert.match(home, /'Undo'/);
  assert.match(home, /minHeight = '44px'/);
});

test('the database refuses any kind but undated, to agents, and to other people', () => {
  assert.match(sql, /kind is distinct from 'undated'/);
  assert.match(sql, /not private\.not_an_agent\(\)/);
  assert.match(sql, /user_id = auth\.uid\(\)/);
  assert.match(sql, /d\.kind = 'undated' and d\.ref = s\.id::text/);
  assert.match(sql, /min\(s2\.number\)/);
});
