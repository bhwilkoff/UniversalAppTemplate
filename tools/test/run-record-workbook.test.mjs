// December 11, 2026 (Ben): everything a session holds lives in the one
// .humanshaped file, so a workbook's answers go into the run's record, not a
// separate CSV.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const RR = require('../../assets/run-record.js');
const SP = require('../../assets/session-plan.js');

const all = { id: 'wb1', title: 'What I noticed', blocks: [{ type: 'free', key: 'a', text: 'What did counting show?' }, { type: 'choice', key: 'c', text: 'Which model?', choices: ['One', 'Two'] }], people: [{ name: 'PC learner', a: { a: 'the base rate', c: 1 } }] };

test('answersTable and answersCsv agree', () => {
  const t = SP.answersTable(all);
  assert.deepEqual(t.columns, ['What did counting show?', 'Which model?']);
  assert.equal(t.rows[0].name, 'PC learner');
  assert.equal(t.rows[0].cells[0], 'the base rate');
  assert.ok(SP.answersCsv(all).startsWith('Name,"What did counting show?"') || SP.answersCsv(all).startsWith('Name,What did counting show?'));
});

test('a workbook is kept in the record by name, and collecting again replaces it', () => {
  const rec = RR.start({ title: 'T', at: 1_800_000_000_000 });
  RR.workbook(rec, all.id, all.title, SP.answersTable(all), 1_800_000_060_000);
  assert.equal(rec.workbooks.length, 1);
  assert.equal(rec.names[rec.workbooks[0].people[0].by], 'PC learner');
  all.people.push({ name: 'Second', a: { a: 'luck' } });
  RR.workbook(rec, all.id, all.title, SP.answersTable(all), 1_800_000_120_000);
  assert.equal(rec.workbooks.length, 1);
  assert.equal(rec.workbooks[0].people.length, 2);
  assert.equal(RR.out(rec).workbooks[0].title, 'What I noticed');
});
