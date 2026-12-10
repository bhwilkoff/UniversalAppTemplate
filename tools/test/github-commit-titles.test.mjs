// H6, December 9, 2026: the repository slide cut commit titles mid-word
// ("never 'your own pho") on a real call's stage. Titles are shown whole;
// long titles mean fewer commits, newest first, never a cut one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const L = require('../../assets/slides-lib.js');

const long = 'Teaching: the Prep move is device-neutral (open it on another device), never your own phone, in every week of the course';
const fence = '```github\nrepo: someone/somewhere\nshow: commits\n```';

test('each commit title is whole, and long titles mean fewer rows', () => {
  L.ghHold('someone/somewhere|commits', { rows: Array.from({ length: 6 }, (_, i) => ({ title: long + ' ' + i, by: 'someone' })) });
  const out = L.ghExpand(fence).split('\n');
  assert.ok(out.length >= 1 && out.length < 6, 'six long titles should not all fit: ' + out.length);
  out.forEach((l, i) => assert.equal(l, '- ' + long + ' ' + i + ', someone'));
});

test('short titles all show', () => {
  L.ghHold('someone/somewhere|commits', { rows: Array.from({ length: 6 }, (_, i) => ({ title: 'Fix ' + i, by: 'a' })) });
  assert.equal(L.ghExpand(fence).split('\n').length, 6);
});

test('the github-read function no longer cuts titles at 90 characters', () => {
  const src = readFileSync(new URL('../../supabase/functions/github-read/index.ts', import.meta.url), 'utf8');
  assert.ok(!src.includes('.slice(0, 90)'));
});
