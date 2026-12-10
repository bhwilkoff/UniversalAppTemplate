// Speaker notes send the leader only to places the panel has (Ben chose
// "Rewrite stale speaker notes", December 9, 2026). The Now, Plan, and Mine
// tabs are gone, and a part's own actions sit on the part (ADDON-DESIGN.md,
// The leader's Session tab is the part on now, rule 2), so a note never says
// "in Now", and never sends the leader to Tools for one of them. The same
// check runs on the template's own file (tools/test_runs_of_show.py there).
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const K = require('../../assets/curriculum-lib.js');

const GONE_TAB = /\b(?:in|under|from|at the foot of|foot of|your|the) (?:Now|Mine)\b|\bNow tab\b|\b(?:in|under|from) Plan\b(?! your next week)|\bPlan tab\b/;
const PART_ACTIONS = ['Open the question', 'Reveal answers', 'Close the question', 'Open the board', 'Put up the board',
  'Take the board down', 'Send to breakouts', 'Call everyone back', 'End breakouts', 'Record the session',
  'Read the answers', 'Feature someone', 'Who is ready to show', 'Show it'];
const TOOLS = /\b(?:in|open|from|under) Tools\b|\bTools and press\b/;

export function stalePlace(text) {
  for (const sentence of String(text || '').split(/(?<=[.!?])\s+/)) {
    if (GONE_TAB.test(sentence)) return sentence;
    if (TOOLS.test(sentence) && PART_ACTIONS.some((a) => sentence.includes(a))) return sentence;
  }
  return null;
}

function notes(o, out = []) {
  if (Array.isArray(o)) o.forEach((v) => notes(v, out));
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { if (k === 'note' && typeof v === 'string') out.push(v); else notes(v, out); }
  return out;
}

test('the check catches the lines the December 9 audit found, and passes what is true', () => {
  for (const bad of [
    'While people arrive, press Open the main stage in Now, so everyone sees the welcome.',
    'Once most have answered, open Tools and press Ask where people stand. Then Read the answers in Tools.',
    'Open Send to breakouts in Tools.',
    'Each person puts their app on the stage from Mine in the panel.',
  ]) assert.ok(stalePlace(bad), bad);
  assert.equal(stalePlace('In Plan your next week, everyone writes. Turn on Ask where people stand. Press Open the board on this part.'), null);
  assert.equal(stalePlace('Now discuss the answers, starting from Essay 1.'), null);
});

test('no note in the published plan sends the leader to a tab that is gone, or to Tools for a part’s own action', () => {
  const published = JSON.parse(readFileSync(new URL('./fixtures-runs-of-show-main.json', import.meta.url), 'utf8'));
  const stale = notes(published.weeks).map(stalePlace).filter(Boolean);
  assert.deepEqual(stale, []);
});

test('nor does any leader’s note in the fallback plan', () => {
  const stale = Object.values(K.WEEKS).map((w) => stalePlace(w.watch)).filter(Boolean);
  assert.deepEqual(stale, []);
});
