// A cohort session keeps every kind of part a Drive session makes (Ben,
// December 14, 2026), and each one comes back as the part the rooms run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = new URL('../../', import.meta.url).pathname;
const SP = require('../../assets/session-plan.js');
const SC = require('../../assets/scene-part.js');
const S = require('../../assets/show-lib.js');
const read = (f) => readFileSync(join(ROOT, f), 'utf8');

const MODEL = 'https://ideasatplay.org/play/the-balance-point?v=2';
const BOARD = { shape: 'columns', labels: ['Keep', 'Stop', 'Start'], prompt: 'What now?' };
const PARTS = {
  talk: { kind: 'talk', title: 'Welcome', slides: '# Welcome\n\n- Why we are here', mins: 6 },
  question: { kind: 'question', title: 'Check', prompt: 'What surprised you?', ask: 'choice', choices: ['A lot', 'A little'], seeAfter: true, mins: 4 },
  vote: { kind: 'vote', title: 'Ideas', prompt: 'What should we try next?', mins: 8 },
  draw: { kind: 'draw', title: 'Map it', board: BOARD, mins: 10 },
  site: { kind: 'site', title: 'The site', url: 'https://example.org/page', mins: 5 },
  model: { kind: 'model', title: 'Balance', url: MODEL, use: 'together', mins: 12 },
  card: { kind: 'card', title: 'Pair up', body: 'Compare your first drafts', mins: 3 },
  clock: { kind: 'clock', title: 'Work time', minutes: 7 },
  workbook: { kind: 'workbook', title: 'Notes', blocks: [{ key: 'b1', type: 'free', text: 'What did you notice?' }, { key: 'b2', type: 'choice', text: 'Pick', choices: ['x', 'y'], multiple: false }], mins: 10 },
  video: { kind: 'video', title: 'Watch', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', mins: 5 },
  groups: { kind: 'groups', title: 'Rooms', minutes: 15, prompt: 'Show your partner', rooms: 4, board: BOARD }
};
const driveKinds = [...read('assets/plan.js').matchAll(/\{ key: '([a-z]+)', name: '[^']+', icon: '[^']+', fam: '[a-z]+', what:/g)].map((m) => m[1]);

test('every kind /plan/ makes has a scene kind, a name, and a test part', () => {
  assert.equal(driveKinds.length, 11);
  for (const k of driveKinds) {
    assert.ok(SC.KIND_OF[k], k + ' has a scene kind');
    assert.ok(S.kind(SC.KIND_OF[k]), k + ' is in ShowLib.KINDS');
    assert.ok(PARTS[k], k + ' has a part here');
  }
  assert.deepEqual(Object.keys(SC.KIND_OF).sort(), driveKinds.slice().sort());
});

test('every part comes back from a scene as the part the rooms run', () => {
  for (const k of driveKinds) {
    const part = PARTS[k], made = SC.sceneOf(part);
    assert.ok(made, k);
    const books = made.workbook ? [{ id: 'w1', kind: 'individual', title: made.workbook.title, blocks: made.workbook.blocks }] : [];
    if (made.workbook) made.scene.config.workbooks = ['w1'];
    const scene = Object.assign({ id: 's1' }, made.scene);
    const back = SP.fromScenes([scene], null, books);
    const want = SP.clean([part]);
    const own = back.filter((p) => p.kind !== 'talk' || k === 'talk');
    assert.deepEqual(own, want, k + ' round trips');
    assert.deepEqual(SP.messages(own[0], 'p1'), SP.messages(want[0], 'p1'), k + ' sends the same messages');
  }
});

test('a scene passes the same checks the database makes, for every kind', () => {
  for (const k of driveKinds) {
    const made = SC.sceneOf(PARTS[k]);
    const row = Object.assign({}, made.scene, { config: made.workbook ? { workbooks: ['11111111-1111-1111-1111-111111111111'] } : made.scene.config });
    const keys = S.kind(row.kind).keys.concat(['show', 'see_after', 'show_tally', 'rerun_of', 'groups', 'group_size', 'sorting', 'group_docs', 'workbooks', 'feature', 'feature_count', 'results_of']);
    for (const key of Object.keys(row.config)) assert.ok(keys.includes(key), k + ': ' + key + ' is a key of ' + row.kind);
    const own = Object.fromEntries(Object.entries(row.config).filter(([key]) => S.kind(row.kind).keys.includes(key)));
    assert.equal(S.problem(Object.assign({}, row, { config: own })), null, k);
  }
});

test('the database and the page agree on the kinds of scene', () => {
  const mig = read('supabase/migrations/20261221010000_cohort_sessions_every_kind_of_part.sql'), latest = '20261226070000_tie_ideas_together.sql';
  const listed = [...mig.match(/array\['talk'[^\]]*\]/)[0].matchAll(/'([a-z]+)'/g)].map((m) => m[1]);
  assert.deepEqual(listed.slice().sort(), S.KINDS.map((k) => k.key).sort(), 'scenes_kind_check');
  const config = [...read('supabase/migrations/' + latest).matchAll(/when '([a-z]+)' then/g)].map((m) => m[1]);
  assert.deepEqual(config.slice().sort(), S.KINDS.map((k) => k.key).sort(), 'scene_config_ok');
  for (const k of SC.NEW) assert.ok(S.kind(k), k);
  assert.deepEqual(SC.NEW.slice().sort(), S.KINDS.filter((k) => k.drive).map((k) => k.key).sort());
  const migrations = readdirSync(join(ROOT, 'supabase/migrations')).filter((f) => f > latest && /scene_config_ok/.test(read('supabase/migrations/' + f)));
  assert.deepEqual(migrations, [], 'a later migration that changes scene_config_ok must update this list');
});

test('a plain session of the old eight kinds copies as it did', () => {
  const scenes = [
    { id: 'a', kind: 'talk', title: 'Arrive', minutes: 5, slides: '# Hi', config: {} },
    { id: 'b', kind: 'question', title: 'Check', minutes: 5, config: { prompt: 'Why?', kind: 'short' } },
    { id: 'c', kind: 'rooms', title: 'Rooms', minutes: 10, config: { prompt: 'Compare', groups: 3 } },
    { id: 'd', kind: 'reflection', title: 'Write', minutes: 5, config: { prompt: 'What next?' } },
    { id: 'e', kind: 'break', title: 'Break', minutes: 5, config: {} },
    { id: 'f', kind: 'video', title: 'Watch', minutes: 5, config: { video: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' } },
    { id: 'g', kind: 'presenter', title: 'Show', minutes: 5, config: { prompt: 'Show it' } }
  ];
  assert.deepEqual(SP.fromScenes(scenes, null, []).map((p) => p.kind), ['talk', 'question', 'groups', 'card', 'clock', 'video', 'card']);
});

test('Showing work, Writing, and Break stay the cohort’s own', () => {
  for (const k of ['presenter', 'reflection', 'break']) assert.ok(S.kind(k) && !S.kind(k).drive && !Object.values(SC.KIND_OF).includes(k));
});

test('a scale keeps its points and its two ends in a Drive copy', () => {
  const part = { kind: 'question', title: 'How sure', prompt: 'How sure are you?', ask: 'scale', points: 7, ends: ['Not', 'Very'], choices: [] };
  const made = SC.sceneOf(part);
  assert.deepEqual(made.scene.config, { prompt: 'How sure are you?', kind: 'scale', points: 7, options: ['Not', 'Very'] });
  assert.deepEqual(SP.fromScenes([Object.assign({ id: 'q' }, made.scene)], null, []), SP.clean([part]));
});
