import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const M = createRequire(import.meta.url)('../../assets/moment-feedback-lib.js');

const t = (m) => new Date(Date.parse('2026-12-03T18:00:00Z') + m * 60000).toISOString();

test('a moment key names an answer, a build shown, or a saved model, and nothing else', () => {
  assert.equal(M.key('answer', 'b3f1-22'), 'answer:b3f1-22');
  assert.equal(M.key('model', 'praise-or-yell-5ad08e'), 'model:praise-or-yell-5ad08e');
  assert.equal(M.key('grade', 'A'), null);
  assert.equal(M.key('answer', ''), null);
  assert.equal(M.key('answer', 'a b'), null);
  assert.deepEqual(M.parse('shown:q1'), { kind: 'shown', ref: 'q1' });
  assert.equal(M.parse('score:9'), null);
});

test('the same pattern as the database check', async () => {
  const { readFileSync } = await import('node:fs');
  const sql = readFileSync(new URL('../../supabase/migrations/20261204030000_moment_feedback.sql', import.meta.url), 'utf8');
  assert.ok(sql.includes("'" + M.PATTERN.source + "'"), 'the migration checks ' + M.PATTERN.source);
});

test('one learner’s moments, in the order they happened, never another’s', () => {
  const list = M.moments({
    learner: 'ada',
    checks: [{ id: 'k1', prompt: 'Who is it for?' }, { id: 'k2', prompt: 'What changed?' }],
    answers: [
      { check_id: 'k2', user_id: 'ada', body: 'The list', created_at: t(20) },
      { check_id: 'k1', user_id: 'ada', body: 'My sister', created_at: t(5) },
      { check_id: 'k1', user_id: 'grace', body: 'Me', created_at: t(4) },
      { check_id: 'gone', user_id: 'ada', body: 'Orphan', created_at: t(1) }
    ],
    queue: [
      { id: 'q1', user_id: 'ada', note: 'Garden swap', url: 'https://ada.github.io/', shown_at: t(30) },
      { id: 'q2', user_id: 'ada', note: 'Waiting', url: 'https://x.org/', shown_at: null }
    ],
    copies: [{ user_id: 'ada', slug: 'praise-or-yell-5ad08e', v: 4, updated_at: t(40) }, { user_id: 'grace', slug: 'other', v: 1, updated_at: t(2) }]
  });
  assert.deepEqual(list.map((m) => m.key), ['answer:k1', 'answer:k2', 'shown:q1', 'model:praise-or-yell-5ad08e']);
  assert.equal(list[0].title, 'Who is it for?');
  assert.equal(list[0].text, 'My sister');
});

test('notes sit with their moment; a second of the recording, or a moment since gone, stays apart', () => {
  const moments = [{ key: 'answer:k1' }, { key: 'shown:q1' }];
  const notes = [
    { id: 'n2', learner_id: 'ada', moment: 'answer:k1', created_at: t(9), body: 'Second' },
    { id: 'n1', learner_id: 'ada', moment: 'answer:k1', created_at: t(8), body: 'First' },
    { id: 'n3', learner_id: 'ada', moment: null, at_s: 300, created_at: t(7) },
    { id: 'n4', learner_id: 'ada', moment: 'answer:gone', at_s: 60, created_at: t(6) },
    { id: 'n5', learner_id: 'grace', moment: 'shown:q1', created_at: t(6) }
  ];
  const got = M.attach(moments, notes, 'ada');
  assert.deepEqual(got.moments[0].notes.map((n) => n.id), ['n1', 'n2']);
  assert.deepEqual(got.moments[1].notes, []);
  assert.deepEqual(got.loose.map((n) => n.id), ['n4', 'n3']);
});

test('a learner sees only their own notes, once shared; a leader sees every note', () => {
  const notes = [
    { id: 'a', learner_id: 'ada', shared_at: t(1) },
    { id: 'b', learner_id: 'ada', shared_at: null },
    { id: 'c', learner_id: 'grace', shared_at: t(1) }
  ];
  assert.deepEqual(M.seen(notes, 'ada', false).map((n) => n.id), ['a']);
  assert.deepEqual(M.seen(notes, 'lead', true).map((n) => n.id), ['a', 'b', 'c']);
});

test('the learner replies once, to a shared note of their own', () => {
  const [n] = M.withReplies([{ id: 'a', learner_id: 'ada', shared_at: t(1) }], []);
  assert.equal(M.canReply(n, 'ada'), true);
  assert.equal(M.canReply(n, 'grace'), false);
  assert.equal(M.canReply({ id: 'b', learner_id: 'ada', shared_at: null, reply: null }, 'ada'), false);
  const [r] = M.withReplies([{ id: 'a', learner_id: 'ada', shared_at: t(1) }], [{ feedback_id: 'a', body: 'Thanks' }]);
  assert.equal(r.reply.body, 'Thanks');
  assert.equal(M.canReply(r, 'ada'), false);
});

test('a reply and a note need words, within their lengths', () => {
  assert.equal(M.replyProblem('  '), 'Write your reply');
  assert.equal(M.replyProblem('x'.repeat(1001)), 'Reply must be 1,000 characters or fewer');
  assert.equal(M.replyProblem('I will try it.'), null);
  assert.equal(M.noteProblem(''), 'Write your feedback');
  assert.equal(M.noteProblem('Good question.'), null);
});

test('a leader’s row is on a moment, a second, or both, and never on something else', () => {
  assert.deepEqual(M.row({ cohort: 'c', session: 's', learner: 'ada', moment: 'answer:k1', body: ' Yes ' }),
    { cohort_id: 'c', session_id: 's', learner_id: 'ada', body: 'Yes', outcome: null, moment: 'answer:k1' });
  assert.equal(M.row({ cohort: 'c', session: 's', learner: 'ada', at_s: 61.6, body: 'x' }).at_s, 62);
  assert.equal(M.row({ cohort: 'c', session: 's', learner: 'ada', body: 'x' }), null);
  assert.equal(M.row({ cohort: 'c', session: 's', learner: 'ada', moment: 'score:5', at_s: 3, body: 'x' }), null);
});

test('a note’s state is the kit’s feedback status', () => {
  assert.equal(M.state({}), 'draft');
  assert.equal(M.state({ shared_at: t(1) }), 'shared');
  assert.equal(M.state({ shared_at: t(1), delivered_at: t(2) }), 'sent');
});

test('a note says what it is on, to the learner or a leader, and a second alone says nothing', () => {
  const prompts = { k1: 'Who is it for?' };
  assert.equal(M.about({ moment: 'answer:k1' }, prompts, true), 'on your answer to “Who is it for?”');
  assert.equal(M.about({ moment: 'answer:k9' }, prompts, false), 'on their answer');
  assert.equal(M.about({ moment: 'shown:q1' }, prompts, true), 'on the build you showed');
  assert.equal(M.about({ moment: 'model:praise-or-yell-5ad08e' }, prompts, false), 'on their saved model');
  assert.equal(M.about({ moment: null, at_s: 30 }, prompts, true), null);
});
