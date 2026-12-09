// What a room sends up and what comes back, in words (ADDON-DESIGN.md, "What
// travels between the rooms and the main call (B2 to B4, December 9, 2026)").
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const lib = createRequire(import.meta.url)('../../assets/room-posts-lib.js');

const NOW = Date.parse('2026-12-09T15:00:00Z');

test('how long ago, in the words the rows use', () => {
  assert.equal(lib.ago(NOW - 20000, NOW), 'just now');
  assert.equal(lib.ago(NOW - 2 * 60000, NOW), '2 min ago');
  assert.equal(lib.ago(NOW - 3 * 3600000, NOW), '3 h ago');
  assert.equal(lib.ago(NOW + 5000, NOW), 'just now');
});

test('a website in the words becomes a card; the rest stays words', () => {
  assert.deepEqual(lib.site('Our app: https://example.org/app?x=1.'), { url: 'https://example.org/app?x=1', host: 'example.org' });
  assert.deepEqual(lib.site('https://www.ear.drama/x'), { url: 'https://www.ear.drama/x', host: 'ear.drama' });
  assert.equal(lib.site('http://example.org'), null);
  assert.equal(lib.site('no link here'), null);
  assert.equal(lib.words('Our app: https://example.org/app?x=1.'), 'Our app:');
  assert.equal(lib.words('https://example.org'), '');
});

test('every post becomes a row with its icon, room, sender, time, question, words, and one action', () => {
  const rows = lib.rows([
    { kind: 'say', room: 'Pricing', by: 'Ana', at: NOW - 60000, body: 'We need five more minutes' },
    { kind: 'answer', room: 'Pricing', by: null, at: NOW - 120000, body: 'Per seat https://example.org/p', question: 'Which price first?' },
    { kind: 'reply', room: 'Pricing', by: 'Ben', at: NOW - 30000, body: 'Take five more' },
    { kind: 'help', room: 'Pricing', by: 'Cy', at: NOW - 10000, body: '' }
  ], NOW);
  assert.deepEqual(rows.map((r) => r.kind), ['help', 'reply', 'say', 'answer'], 'newest first');
  const say = rows[2], ans = rows[3], rep = rows[1], help = rows[0];
  assert.deepEqual([say.icon, say.title, say.who, say.ago, say.words, say.action], ['chat-circle-text', 'Pricing', 'Ana', '1 min ago', 'We need five more minutes', 'reply']);
  assert.deepEqual([ans.icon, ans.who, ans.question, ans.words, ans.site.host, ans.action], ['check-circle', 'Someone in Pricing', 'Which price first?', 'Per seat', 'example.org', 'stage']);
  assert.deepEqual([rep.icon, rep.who, rep.action], ['paper-plane-right', 'Ben', null]);
  assert.deepEqual([help.icon, help.words, help.action], ['hand-waving', 'Asks you to come', null]);
});

test('a room\'s unread count is its messages since the leader last read the thread', () => {
  const posts = [{ kind: 'say', at: 100 }, { kind: 'say', at: 300 }, { kind: 'reply', at: 400 }, { kind: 'answer', at: 500 }, { kind: 'say', at: 600 }];
  assert.equal(lib.unread(posts, 0), 3);
  assert.equal(lib.unread(posts, 300), 1);
  assert.equal(lib.unread(posts, 600), 0);
  assert.equal(lib.unreadWords(2), '2 new');
  assert.equal(lib.unreadWords(0), '');
});

test('in the room, the leader\'s latest message stays on the card and earlier ones fold away', () => {
  const thread = [
    { from: 'leader', name: 'Ben', body: 'First', at: 100 },
    { from: 'room', name: 'Ana', body: 'A question', at: 150 },
    { from: 'leader', name: 'Ben', body: 'Second', at: 200 },
    { from: 'leader', name: '', body: 'Third', at: 300 }
  ];
  const c = lib.leaderCard(thread, 'Your leader');
  assert.deepEqual([c.latest.from, c.latest.body, c.latest.at], ['From Your leader', 'Third', 300]);
  assert.deepEqual(c.earlier.map((x) => [x.from, x.body]), [['From Ben', 'Second'], ['From Ben', 'First']]);
  assert.equal(lib.leaderCard([{ from: 'room', body: 'x', at: 1 }]), null);
  assert.deepEqual(lib.sent(thread).map((x) => x.body), ['A question']);
});

test('the room card keeps the leader\'s latest on top and folds the rest of the thread, newest first', () => {
  const thread = [
    { from: 'leader', name: 'Ben', body: 'First', at: 100 },
    { from: 'room', name: 'Ana', body: 'A question', at: 150 },
    { from: 'room', name: '', body: 'Another', at: 250 },
    { from: 'leader', name: 'Ben', body: 'Second', at: 200 }
  ];
  const c = lib.roomMessages(thread, 'Your leader');
  assert.deepEqual([c.latest.from, c.latest.body], ['From Ben', 'Second']);
  assert.deepEqual(c.earlier.map((x) => [x.from, x.body, x.icon]), [['Someone in your room', 'Another', 'chat-circle-text'], ['Ana', 'A question', 'chat-circle-text'], ['From Ben', 'First', 'paper-plane-right']]);
  const none = lib.roomMessages([{ from: 'room', name: 'Ana', body: 'Hi', at: 1 }]);
  assert.equal(none.latest, null);
  assert.equal(none.earlier.length, 1);
  assert.equal(lib.clock(Date.parse('2026-12-09T15:05:00'), 'en-US'), '3:05 PM');
});

test('an open room\'s answer and a database answer row turn into each other, for the main call\'s answer form', () => {
  const cases = [['choice', { choice: 2 }, { choice: 2, body: null, value: null }], ['scale', { choice: 4 }, { choice: 4, body: null, value: null }],
    ['multi', { picks: [1, 3] }, { choice: null, body: null, value: [1, 3] }], ['rank', { order: [2, 1] }, { choice: null, body: null, value: [2, 1] }],
    ['dot', { dots: [{ x: 0.5, y: 0.5 }] }, { choice: null, body: null, value: [{ x: 0.5, y: 0.5 }] }], ['sort', { sorted: [1, 2] }, { choice: null, body: null, value: [1, 2] }],
    ['words', { body: 'Flat' }, { choice: null, body: 'Flat', value: null }]];
  cases.forEach(([kind, relay, row]) => {
    assert.deepEqual(lib.toRow(kind, relay), row, kind);
    assert.deepEqual(lib.toRelay(kind, row), relay, kind);
  });
  assert.equal(lib.toRow('choice', null), null);
});

test('a message up is checked the way the database and the relay check it', () => {
  assert.deepEqual(lib.message('  We need   five more minutes '), { body: 'We need five more minutes' });
  assert.equal(lib.message('   ').error, 'Write the message first.');
  assert.equal(lib.message('x'.repeat(201)).error, 'At most 200 characters.');
  assert.equal(lib.answerWords('x'.repeat(401)).error, 'At most 400 characters.');
  assert.deepEqual(lib.answerWords('One price'), { body: 'One price' });
  assert.equal(lib.LIMITS.thread, 50);
  assert.equal(lib.full(new Array(50).fill({ kind: 'say' })), true);
  assert.equal(lib.full([{ kind: 'say' }, { kind: 'answer' }]), false);
});

test('a cohort\'s room_posts become posts, with the asker unnamed when unknown', () => {
  const names = { u1: 'Ana' };
  const posts = lib.fromCohort([
    { id: 'p1', kind: 'say', user_id: 'u1', body: 'Hi', created_at: '2026-12-09T14:59:00Z', updated_at: '2026-12-09T14:59:00Z' },
    { id: 'p2', kind: 'answer', user_id: 'u9', body: 'Per seat', created_at: '2026-12-09T14:50:00Z', updated_at: '2026-12-09T14:58:00Z', check_id: null }
  ], { room: 'Pricing', nameOf: (id) => names[id] || null, question: null });
  assert.deepEqual(posts.map((p) => [p.kind, p.by, p.at]), [['say', 'Ana', Date.parse('2026-12-09T14:59:00Z')], ['answer', null, Date.parse('2026-12-09T14:58:00Z')]]);
});

test('a relay thread and answer become posts the same way', () => {
  const posts = lib.fromRelay({ name: 'Pricing', answer: { body: 'One price', at: 5 }, each: null }, [{ from: 'room', name: 'Ana', body: 'Hi', at: 3 }, { from: 'leader', name: 'Ben', body: 'Yes', at: 4 }], { prompt: null });
  assert.deepEqual(posts.map((p) => [p.kind, p.by, p.body]), [['say', 'Ana', 'Hi'], ['reply', 'Ben', 'Yes'], ['answer', null, 'One price']]);
});
