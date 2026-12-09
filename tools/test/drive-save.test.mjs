// MyDrive.save, the one save every writer of a .humanshaped file uses
// (PLAN-DESIGN.md, The file), and SessionRuns.write, the panel's writer for
// its own run. Run against a fake Drive (fixtures/fake-drive.mjs) that lets
// a second writer slip in between a save's check and its write.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fakeDrive } from './fixtures/fake-drive.mjs';
const req = createRequire(import.meta.url);
const { MyDrive: D } = req('../../assets/my-drive.js');
const Runs = req('../../assets/session-runs.js');

const KIND = 'human-shaped-session';
const card = (id, body) => ({ id, kind: 'card', title: 'Card ' + id, body });
const file = (parts, more = {}) => ({ kind: KIND, version: 1, title: 'A', length: 60, about: { outcomes: [], before: '', notes: '' }, parts, ...more });
const bodies = f => f.parts.map(p => p.body);
const downloads = d => d.calls.filter(c => c.method === 'GET' && c.q.get('alt') === 'media' && !/revisions/.test(c.path)).length;
function drive(start) { const d = fakeDrive(start); globalThis.fetch = d.fetch; Runs.forget(); return d; }

test('a co-editor\'s plan save and a run write, interleaved, both survive', async () => {
  const start = file([card('a', 'one'), card('b', 'two')]);
  const d = drive(start);
  // The run lands between the editor's check and its write.
  d.beforeWrite = async n => { if (n === 1) await Runs.write('tok', 'f1', { id: 'run1', startedAt: '2026-12-04T10:00:00Z' }); };
  const mine = file([card('a', 'ONE'), card('b', 'two')]);
  const r = await D.save('tok', 'f1', mine, { knownRevision: 'r1', base: start });
  assert.deepEqual(bodies(d.file), ['ONE', 'two']);
  assert.deepEqual(d.file.runs.map(x => x.id), ['run1']);
  assert.equal(r.revision, d.head.id);
  assert.deepEqual(r.file, d.file);
  assert.equal(d.revs.find(x => x.id === 'r2').keep, false, 'the run\'s revision was pinned only to read it');

  // The other way round: a co-editor's plan save lands inside the run's write.
  d.beforeWrite = async n => { if (n === 4) d.write(file([card('a', 'ONE'), card('b', 'TWO')], { runs: d.file.runs })); };
  await Runs.write('tok', 'f1', { id: 'run1', startedAt: '2026-12-04T10:00:00Z', endedAt: '2026-12-04T11:00:00Z' });
  assert.deepEqual(bodies(d.file), ['ONE', 'TWO']);
  assert.equal(d.file.runs.length, 1);
  assert.equal(d.file.runs[0].endedAt, '2026-12-04T11:00:00Z');
});

test('three failed tries report a conflict and lose nothing', async () => {
  const start = file([card('a', 'one')]);
  const d = drive(start);
  // Someone slips in before every write, each time adding a part of their own.
  let k = 0;
  d.beforeWrite = async () => { k += 1; const f = d.file; f.parts.push(card('x' + k, 'theirs ' + k)); d.write(f); };
  const seen = [];
  const merge = (theirs, info) => { seen.push(info.revision); return req('../../assets/session-merge.js').merge(info.base || theirs, info.mine, theirs).session; };
  const mine = file([card('a', 'ONE')]);
  const e = await D.save('tok', 'f1', mine, { knownRevision: 'r1', base: start, merge }).then(() => null, x => x);
  assert.ok(e && e.conflict, 'a conflict is reported');
  assert.equal(d.patches, 3, 'three tries, no more');
  assert.match(e.message, /did not save/);
  // Every other writer's copy reached the writer's merge and is in e.file.
  assert.equal(seen.length, 3);
  assert.deepEqual(bodies(e.file), ['ONE', 'theirs 1', 'theirs 2', 'theirs 3']);
  // The copy no try merged is kept forever in Drive's history.
  for (const rid of e.kept) assert.equal(d.revs.find(x => x.id === rid).keep, true);
  assert.equal(e.revision, d.head.id);
  // The writer's next save, with no one in the way, puts it all in the file.
  d.beforeWrite = null;
  await D.save('tok', 'f1', e.file, { knownRevision: e.revision, base: e.written, merge });
  assert.deepEqual(bodies(d.file), ['ONE', 'theirs 1', 'theirs 2', 'theirs 3']);
});

test('an unchanged revision skips the download; a changed one downloads once', async () => {
  const start = file([card('a', 'one')], { runs: [{ id: 'old', updatedAt: '2026-12-01T10:00:00Z' }] });
  const d = drive(start);
  await D.save('tok', 'f1', file([card('a', 'ONE')], { runs: start.runs }), { knownRevision: 'r1', base: start });
  assert.equal(downloads(d), 0);
  d.write(file([card('a', 'ONE')], { runs: [...start.runs, { id: 'new', updatedAt: '2026-12-04T10:00:00Z' }] }));
  await D.save('tok', 'f1', file([card('a', 'ONE!')], { runs: start.runs }), { knownRevision: 'r2', base: d.revs[1].file });
  assert.equal(downloads(d), 1);
  assert.deepEqual(d.file.runs.map(r => r.id), ['old', 'new']);

  // The run writer: an unchanged run costs nothing; a changed run on an
  // unchanged file writes without downloading it again.
  const before = d.calls.length;
  await Runs.write('tok', 'f1', { id: 'run1', startedAt: '2026-12-04T10:00:00Z' });
  const one = d.calls.length;
  assert.equal(downloads(d), 2);
  await Runs.write('tok', 'f1', { id: 'run1', startedAt: '2026-12-04T10:00:00Z' });
  assert.equal(d.calls.length, one, 'the same run again makes no call');
  await Runs.write('tok', 'f1', { id: 'run1', startedAt: '2026-12-04T10:00:00Z', parts: 3 });
  assert.equal(downloads(d), 2, 'no download when the file has not changed');
  assert.ok(one > before);
  assert.equal(d.file.runs.find(r => r.id === 'run1').parts, 3);
  assert.equal(d.file.parts[0].body, 'ONE!');
});

test('keepRevisionForever is sent only when asked', async () => {
  const start = file([card('a', 'one')]);
  const d = drive(start);
  const kept = () => d.calls.filter(c => c.method === 'PATCH' && /\/upload\//.test(c.path)).map(c => c.q.get('keepRevisionForever'));
  await D.save('tok', 'f1', file([card('a', 'two')]), { knownRevision: 'r1' });
  await Runs.write('tok', 'f1', { id: 'run1', startedAt: '2026-12-04T10:00:00Z' });
  assert.deepEqual(kept(), [null, null]);
  await Runs.write('tok', 'f1', { id: 'run1', startedAt: '2026-12-04T10:00:00Z', endedAt: '2026-12-04T11:00:00Z' }, { keep: true });
  assert.deepEqual(kept(), [null, null, 'true']);
  assert.equal(d.head.keep, true);
  assert.equal(d.revs.filter(r => r.keep).length, 1);
  // A final save that had to try again keeps only the revision that stands.
  d.beforeWrite = async n => { if (n === 4) d.write(Object.assign(d.file, { title: 'B' })); };
  await D.save('tok', 'f1', Object.assign(d.file, { parts: [card('a', 'three')] }), { knownRevision: d.head.id, base: d.file, keep: true });
  assert.equal(d.file.title, 'B');
  assert.equal(d.file.parts[0].body, 'three');
  assert.deepEqual(d.revs.filter(r => r.keep).map(r => r.id), [d.revs[3].id, d.head.id]);
});

test('every writer saves through MyDrive.save with only drive.file', async () => {
  const fs = await import('node:fs');
  const read = p => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
  assert.match(read('assets/plan.js'), /D\.save\(token, fileId, s, \{/);
  assert.match(read('assets/session-merge.js'), /drive\.save\(token, id, body\)/);
  assert.match(read('assets/session-runs.js'), /drive\(\)\.save\(token, fileId,/);
  const md = read('assets/my-drive.js');
  assert.equal((md.match(/https:\/\/www\.googleapis\.com\/auth\/[\w.]+/g) || []).filter(s => !/drive\.file|drive\.install|meetings\.space\.created|calendar\.events\.owned|userinfo\.email|userinfo\.profile/.test(s)).length, 0);
});
