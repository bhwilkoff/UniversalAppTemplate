// December 12, 2026: the weekly watch's pure logic (assets/watch-lib.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const W = createRequire(import.meta.url)('../../assets/watch-lib.js');

test('a lockfile becomes one npm query per installed package', () => {
  const lock = JSON.stringify({ packages: { '': { name: 'root' }, 'node_modules/a': { version: '1.0.0' }, 'node_modules/x/node_modules/@s/b': { version: '2.1.0' }, 'node_modules/l': { link: true, version: '9' } } });
  assert.deepEqual(W.queriesFromLock(lock), [
    { package: { ecosystem: 'npm', name: 'a' }, version: '1.0.0' },
    { package: { ecosystem: 'npm', name: '@s/b' }, version: '2.1.0' },
  ]);
});
test('OSV answers map back to the package asked about; empty answers are silent', () => {
  const q = [{ package: { name: 'a' }, version: '1' }, { package: { name: 'b' }, version: '2' }];
  assert.deepEqual(W.findingsFromOsv(q, [{}, { vulns: [{ id: 'GHSA-1' }, { id: 'GHSA-2' }] }]), [{ name: 'b', version: '2', ids: ['GHSA-1', 'GHSA-2'] }]);
  assert.deepEqual(W.findingsFromOsv(q, [{}, {}]), []);
});
test('a finding already handled is not raised again, and a new one is', () => {
  const q = [{ package: { name: 'pdfjs-dist' }, version: '3.11.174' }];
  const known = { id: 'GHSA-wgrm-67xf-hhpq' };
  assert.deepEqual(W.findingsFromOsv(q, [{ vulns: [known] }]), []);
  assert.deepEqual(W.findingsFromOsv(q, [{ vulns: [known, { id: 'GHSA-new' }] }])[0].ids, ['GHSA-new']);
  assert.equal(W.findingsFromOsv([{ package: { name: 'pdfjs-dist' }, version: '3.11.173' }], [{ vulns: [known] }]).length, 1);
});
test('alerts say what, where, and what to do', () => {
  const i = W.scanIssue('tools/board/package-lock.json', [{ name: 'b', version: '2', ids: ['GHSA-1'] }], '2026-12-14');
  assert.match(i.title, /1 known vulnerability in tools\/board/);
  assert.match(i.body, /b 2: GHSA-1/);
  assert.match(W.failureIssue('backup', 'no space', 'now').title, /backup failed/);
});
test('backups keep the newest eight and never touch other files', () => {
  const names = []; for (let d = 1; d <= 10; d++) names.push('db-2026-12-' + String(d).padStart(2, '0') + '.json.gz');
  names.push('notes.txt');
  assert.deepEqual(W.backupsToDelete(names), ['db-2026-12-01.json.gz', 'db-2026-12-02.json.gz']);
  assert.equal(W.backupName(new Date('2026-12-14T17:00:00Z')), 'db-2026-12-14.json.gz');
});
