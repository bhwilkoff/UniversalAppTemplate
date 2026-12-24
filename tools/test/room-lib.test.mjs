import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const R = require('../../assets/room-lib.js');
globalThis.LiveLib = require('../../assets/live-lib.js');
const A = require('../../assets/addon-lib.js');

const room = (o) => Object.assign({ on: true, host: 'h', hostName: 'Hana', title: 'T', show: 'welcome', at: 0, shown: 0, notes: [], people: [], question: null, summary: null, page: null, card: '', clock: null }, o);

test('a room is reached only by a Meet code', () => {
  assert.equal(R.code(' ABC-defg-hij '), 'abc-defg-hij');
  assert.equal(R.code('abc-defg'), null);
  assert.equal(R.codeOfSearch('?abc-defg-hij'), 'abc-defg-hij');
  assert.equal(R.codeOfSearch('?dark&room=abc-defg-hij'), 'abc-defg-hij');
  assert.equal(R.codeOfSearch('?<script>'), null);
  assert.equal(R.link('https://humanshaped.org', 'abc-defg-hij'), 'https://humanshaped.org/room/?abc-defg-hij');
  assert.equal(R.socket('https://x.dev/', 'abc-defg-hij'), 'wss://x.dev/room/abc-defg-hij');
});

test('a repository comes from the pair or any address on GitHub', () => {
  assert.equal(R.repoOf('me/talk').name, 'me/talk');
  assert.equal(R.repoOf('https://github.com/me/talk.git').name, 'me/talk');
  assert.equal(R.repoOf('https://github.com/me/talk/blob/main/talk.md').name, 'me/talk');
  assert.equal(R.repoOf('me'), null);
  assert.equal(R.repoOf('me/..'), null);
  assert.equal(R.repoOf('https://example.org/me/talk'), null);
});

test('a page loads its own files from one commit, and base comes first', () => {
  const b = R.assetBase({ owner: 'me', repo: 'talk' }, 'abc');
  assert.equal(b, 'https://cdn.jsdelivr.net/gh/me/talk@abc/');
  assert.equal(R.withBase('<html><head lang="en"><title>x</title></head></html>', b), '<html><head lang="en"><base href="' + b + '"><title>x</title></head></html>');
  assert.ok(R.withBase('<p>Hi</p>', b).startsWith('<base'));
});

test('the title is the first heading', () => {
  assert.equal(R.titleOf('> note\n\n# One thing {.build}\n\n---\n\n# Two'), 'One thing');
  assert.equal(R.titleOf('nothing'), '');
  assert.equal(R.titleOf('## :lightbulb: What questions do you still have?'), 'What questions do you still have?');
});

test('the host\'s one button names the next step', () => {
  const list = R.stops([{ slide: 0, shown: Infinity }, { slide: 1, shown: 1 }, { slide: 1, shown: Infinity }]);
  assert.deepEqual(list[2], { slide: 1, shown: 0 });
  assert.equal(R.nextStep(room(), {}).act, 'stage');
  assert.equal(R.nextStep(room({ show: 'question' }), { stageOn: true, stops: list }).act, 'close');
  assert.equal(R.nextStep(room(), { stageOn: true, stops: [] }).act, 'talk');
  assert.equal(R.nextStep(room(), { stageOn: true, stops: list }).label, 'Start the slides');
  assert.equal(R.nextStep(room({ show: 'board', at: 1 }), { stageOn: true, stops: list }).label, 'Back to the slides');
  assert.deepEqual(R.nextStep(room({ show: 'slides' }), { stageOn: true, stops: list }).to, { slide: 1, shown: 1 });
  assert.ok(R.nextStep(room({ show: 'slides', at: 1, shown: 0 }), { stageOn: true, stops: list }).disabled);
  assert.equal(R.nextStep(room({ show: 'slides' }), { stageOn: true, stops: list }).label, 'Next slide');
  assert.equal(R.nextStep(room({ show: 'slides', at: 1, shown: 1 }), { stageOn: true, stops: list }).label, 'Next point');
});

const q = { id: 'q1', kind: 'choice', prompt: 'Which?', choices: ['One', 'Two'], reveal: true, open: true };
const summary = { total: 2, counts: [0, 2] };

test('nobody sees the count until they have answered, and the host always does', () => {
  const r = room({ show: 'question', question: q, summary });
  const before = R.toView(r, { addon: A, you: 'p' });
  assert.equal(before.mode, 'check'); assert.equal(before.count, null); assert.equal(before.answerable, true);
  const after = R.toView(r, { addon: A, you: 'p', mine: { choice: 2 } });
  assert.equal(after.count.total, 2); assert.deepEqual(after.mine, { choice: 2 });
  const host = R.toView(r, { addon: A, you: 'h' });
  assert.equal(host.count.total, 2); assert.equal(host.answerable, false);
});

test('results stay off the stage until the host shows them', () => {
  const v = R.toView(room({ show: 'question', question: { ...q, reveal: false }, summary }), { addon: A, you: 'h' });
  assert.equal(v.count, null);
});

test('each thing a host shows becomes its own view', () => {
  assert.equal(R.toView(room({ on: false }), {}).waiting, true);
  assert.equal(R.toView(room(), {}).mode, 'roomwelcome');
  assert.deepEqual(R.toView(room({ show: 'slides', at: 2 }), { talk: '# x' }).slides, { text: '# x', at: 2, shown: 0 });
  assert.equal(R.toView(room({ show: 'slides' }), {}).mode, 'roomwelcome');
  assert.equal(R.toView(room({ show: 'board' }), { you: 'h' }).host, true);
  assert.equal(R.toView(room({ show: 'page', page: { htmlV: 1 } }), { html: '<p>' }).html, '<p>');
  assert.equal(R.toView(room({ show: 'page', page: { owner: 'a', repo: 'b', sha: 'c' } }), { html: 'old' }).html, null);
  assert.equal(R.toView(room({ show: 'blank' }), {}).mode, 'blank');
  const c = R.toView(room({ show: 'card', card: 'Talk', clock: { endsAt: 9, label: '' } }), {});
  assert.deepEqual(c.card, { body: 'Talk', endsAt: 9 });
  assert.equal(c.part, null, 'the card carries the clock, so it shows once');
});

test('a deck the room holds reads back as the talk, so a new host moves through the same slides', () => {
  const SL = require('../../assets/slides-lib.js');
  const talk = '# One\n\n> mine\n\n---\n\n# Two';
  const deck = SL.deck(SL.withoutNotes(talk));
  assert.equal(SL.count(R.deckBody(deck)), 2);
  assert.equal(R.deckBody('# no head'), '# no head');
});

test('a clock on a clear stage is the whole stage, and rides along with a page or a board', () => {
  const base = { on: true, host: 'a', at: 0, shown: 0, notes: [], board: 'Ideas?', clock: { endsAt: 9e12, label: 'Pair up' } };
  const alone = R.toView({ ...base, show: 'blank' }, { you: 'b' });
  assert.equal(alone.mode, 'part'); assert.equal(alone.roomClock, true); assert.equal(alone.part.name, 'Pair up');
  assert.equal(R.toView({ ...base, show: 'blank', clock: null }, {}).mode, 'blank');
  assert.equal(R.toView({ ...base, show: 'page', page: { url: 'https://a.github.io/' } }, {}).part.endsAt, 9e12);
  const board = R.toView({ ...base, show: 'board' }, { you: 'b' });
  assert.equal(board.prompt, 'Ideas?'); assert.equal(board.part.endsAt, 9e12);
});

test('whatever is pasted to show is read the way it was meant', () => {
  assert.deepEqual(R.siteOf('ana/app'), { kind: 'repo', owner: 'ana', repo: 'app', path: '' });
  assert.deepEqual(R.siteOf('ana'), { kind: 'user', owner: 'ana' });
  assert.deepEqual(R.siteOf('https://github.com/ana'), { kind: 'user', owner: 'ana' });
  assert.deepEqual(R.siteOf('github.com/ana/app'), { kind: 'repo', owner: 'ana', repo: 'app', path: '' });
  assert.deepEqual(R.siteOf('https://github.com/ana/app/blob/main/game/index.html'), { kind: 'repo', owner: 'ana', repo: 'app', path: 'game/index.html' });
  assert.deepEqual(R.siteOf('https://github.com/ana/app/tree/main/game'), { kind: 'repo', owner: 'ana', repo: 'app', path: 'game' });
  assert.deepEqual(R.siteOf('https://raw.githubusercontent.com/ana/app/main/a.html'), { kind: 'repo', owner: 'ana', repo: 'app', path: 'a.html' });
  assert.deepEqual(R.siteOf('ana.github.io/app'), { kind: 'url', url: 'https://ana.github.io/app' });
  assert.deepEqual(R.siteOf('http://example.com/x?y=1'), { kind: 'url', url: 'https://example.com/x?y=1' });
  [' ', 'javascript:alert(1)', 'ana/app/extra', 'not a thing'].forEach((t) => assert.equal(R.siteOf(t), null, t));
});

test('a repository with a site is shown at its site, and one without at its page', () => {
  assert.equal(R.pagesUrl({ owner: 'Ana', repo: 'app' }), 'https://ana.github.io/app/');
  assert.equal(R.pagesUrl({ owner: 'Ana', repo: 'ana.github.io' }), 'https://ana.github.io/');
  assert.equal(R.pagesUrl({ owner: 'ana', repo: 'app', homepage: 'https://app.example' }, 'game/index.html'), 'https://app.example/game/');
  assert.equal(R.pageFile(''), 'index.html');
  assert.equal(R.pageFile('game'), 'game/index.html');
  assert.equal(R.pageFile('game/play.html'), 'game/play.html');
  assert.equal(R.assetBase({ owner: 'a', repo: 'b' }, 'f'.repeat(40), 'game/play.html'), 'https://cdn.jsdelivr.net/gh/a/b@' + 'f'.repeat(40) + '/game/');
});

test('a panel and its own stage talk only in their own messages', () => {
  const s = 'a'.repeat(32);
  assert.deepEqual(R.readFrame(R.frameMessage('you', { secret: s, edit: true, text: '# Hi' })), { type: 'hs-room-frame', k: 'you', secret: s, edit: true, text: '# Hi' });
  assert.equal(R.readFrame(R.frameMessage('you', { secret: 'short' })), null);
  assert.equal(R.readFrame(R.frameMessage('deck', { text: 3 })), null);
  assert.equal(R.readFrame(R.frameMessage('nope')), null);
  assert.equal(R.readFrame(JSON.stringify({ type: 'hs-stage-hello' })), null);
  assert.equal(R.readFrame('not json'), null);
  assert.equal(R.readFrame(R.frameMessage('hello')).k, 'hello');
});

// A room that answers and then drops (a failing Durable Object, November 23,
// 2026) must not be asked again every few hundred milliseconds by every panel
// and stage in a call: the whole Cloudflare account shares one daily budget.
test('reconnecting waits at least a second, grows to a minute, and forgets failures only after thirty steady seconds', () => {
  for (let tries = 0; tries < 30; tries++) for (const r of [0, 0.5, 0.999]) {
    const d = R.retryDelay(tries, r);
    assert.ok(d >= 1000 && d <= 60000, `tries ${tries}, r ${r}: ${d}`);
  }
  assert.ok(R.retryDelay(1, 0.5) < R.retryDelay(4, 0.5));
  assert.equal(R.retryDelay(20, 0.5), 60000);
  assert.equal(R.steady(2000), false);
  assert.equal(R.steady(29999), false);
  assert.equal(R.steady(30000), true);
});

test('only a copy of the site on this computer stops asking the live rooms, after five tries', () => {
  const live = 'https://humanshaped-rooms.benwilkoff.workers.dev';
  assert.equal(R.refusedHere(5, 'localhost', live), true);
  assert.equal(R.refusedHere(4, 'localhost', live), false);
  assert.equal(R.refusedHere(500, 'humanshaped.org', live), false);
  assert.equal(R.refusedHere(500, 'localhost', 'http://localhost:8787'), false);
});

test('a code typed on the room page, however it is written', () => {
  assert.equal(R.typed('abc-defg-hij'), 'abc-defg-hij');
  assert.equal(R.typed(' ABC DEFG HIJ '), 'abc-defg-hij');
  assert.equal(R.typed('abcdefghij'), 'abc-defg-hij');
  assert.equal(R.typed('https://meet.google.com/abc-defg-hij?authuser=0'), 'abc-defg-hij');
  assert.equal(R.typed('meet.google.com/abc-defg-hij'), 'abc-defg-hij');
  assert.equal(R.typed('abc-defg-hi'), null);
  assert.equal(R.typed('abc-defg-hijk'), null);
  assert.equal(R.typed(''), null);
  assert.equal(R.typed('123-4567-890'), null);
  // Ten letters in some other shape are words, not a code.
  assert.equal(R.typed('hello there'), null);
});

test('a workbook on the room page’s own stage points to the panel there', () => {
  const r = room({ show: 'workbook', workbook: { id: 'w1', title: 'Notes', blocks: [], open: true } });
  assert.match(R.toView(r, {}).card.body, /beside the call/);
  assert.equal(R.toView(r, { here: true }).card.body, 'Answer “Notes” in the panel.');
});

test('a planned session’s next part waits until the slides here are done', () => {
  const stops = [{ slide: 0, shown: 0 }, { slide: 1, shown: 0 }];
  const planNext = { title: 'Your guess', part: 1 };
  assert.equal(R.nextStep(room({ show: 'slides', at: 0 }), { stageOn: true, stops, planNext }).act, 'next');
  const last = R.nextStep(room({ show: 'slides', at: 1 }), { stageOn: true, stops, planNext });
  assert.deepEqual([last.label, last.act, last.part], ['Next: Your guess', 'part', 1]);
  assert.equal(R.nextStep(room({ show: 'page' }), { stageOn: true, stops, planNext }).label, 'Next: Your guess');
  assert.equal(R.nextStep(room({ show: 'question' }), { stageOn: true, stops, planNext }).act, 'close');
  assert.equal(R.nextStep(room({ show: 'slides' }), { stageOn: false, stops, planNext }).act, 'stage');
  assert.equal(R.nextStep(room({ show: 'slides', at: 1 }), { stageOn: true, stops }).label, 'Last slide');
});

test('a panel can send a stage only to one of the two stage pages', () => {
  assert.equal(R.readFrame(R.frameMessage('go', { url: '/addon/stage/' })).url, '/addon/stage/');
  assert.equal(R.readFrame(R.frameMessage('go', { url: '/addon/stage/?room=abc-defg-hij' })).k, 'go');
  for (const url of ['https://evil.example/', '/addon/stage/?room=x', '//evil.example/addon/stage/', '/addon/stage/?room=abc-defg-hij&x=1', '']) assert.equal(R.readFrame(R.frameMessage('go', { url })), null);
});

test('a dot question is answered on the room’s slide, and its dots reach the stage only once revealed', () => {
  const dq = { id: 'q2', kind: 'dot', prompt: 'Where do you stand?', choices: null, points: 2, reveal: false, open: true };
  const talk = '## Where do you stand\n\nCare, then speed';
  const before = R.toView(room({ show: 'question', question: dq, summary: { total: 1 }, at: 0, shown: 0 }), { addon: A, you: 'p', talk, mine: { dots: [{ x: 0.2, y: 0.4 }] } });
  assert.equal(before.kind, 'dot'); assert.equal(before.points, 2); assert.equal(before.answerable, true);
  assert.equal(before.slide.text, talk);
  assert.equal(before.choices, null); assert.equal(before.count, null);
  assert.deepEqual(before.mine.dots, [{ x: 0.2, y: 0.4 }]);
  assert.equal(A.checkKicker(before), 'Put up to 2 dots on it');
  const shown = R.toView(room({ show: 'question', question: { ...dq, reveal: true }, summary: { total: 2, dots: [{ x: 0.2, y: 0.4 }, { x: 0.8, y: 0.1 }] } }), { addon: A, you: 'p', talk, mine: { dots: [{ x: 0.2, y: 0.4 }] } });
  assert.deepEqual(shown.count.dots, [{ x: 0.2, y: 0.4 }, { x: 0.8, y: 0.1 }]);
  assert.deepEqual(shown.count.rows, []);
  const passed = A.readStageMessage(A.stageMessage(shown));
  assert.deepEqual(passed.count.dots, shown.count.dots);
  assert.equal(passed.points, 2);
  const odd = Object.assign({}, shown, { count: Object.assign({}, shown.count, { dots: [{ x: 2, y: 0 }, { x: 0.5, y: 0.5, who: 'Ana' }] }) });
  assert.deepEqual(A.readStageMessage(A.stageMessage(odd)).count.dots, [{ x: 0.5, y: 0.5 }]);
});

test('Questions for everyone: no names on the stage, and the stage knows it is questions', () => {
  const room = { on: true, show: 'board', board: R.QUESTIONS, notes: [{ id: 'n1', text: 'Why a desk?', name: 'Ada', by: 'p1', votes: [] }], host: 'h' };
  const v = R.toView(room, { you: 'p2' });
  assert.equal(v.questions, true);
  assert.equal(v.notes[0].name, '');
  assert.equal(room.notes[0].name, 'Ada', 'the room itself is not changed');
  const ideas = R.toView(Object.assign({}, room, { board: 'What should we try next?' }), { you: 'p2' });
  assert.equal(ideas.questions, false);
  assert.equal(ideas.notes[0].name, 'Ada', 'Propose and vote keeps names');
});

test('a mark question is answered on the room’s slide, and its marks reach the stage only once revealed, at most 200 of them', () => {
  const mq = { id: 'q3', kind: 'mark', prompt: 'Circle what you would cut', choices: null, points: 2, reveal: false, open: true };
  const talk = '## The plan\n\nCut the intro';
  const line = (x) => ({ pts: [[x, 0.4], [x, 0.5]] });
  const before = R.toView(room({ show: 'question', question: mq, summary: { total: 1 }, at: 0, shown: 0 }), { addon: A, you: 'p', talk, mine: { marks: [line(0.2)] } });
  assert.equal(before.kind, 'mark'); assert.equal(before.points, 2); assert.equal(before.answerable, true);
  assert.equal(before.slide.text, talk);
  assert.equal(before.count, null);
  assert.deepEqual(before.mine.marks, [line(0.2)]);
  assert.equal(A.checkKicker(before), 'Draw up to 2 marks on it');
  assert.equal(A.checkKicker(Object.assign({}, before, { points: 1 })), 'Draw your mark on it');
  const shown = R.toView(room({ show: 'question', question: { ...mq, reveal: true }, summary: { total: 2, marks: [line(0.2), line(0.8)] } }), { addon: A, you: 'p', talk, mine: { marks: [line(0.2)] } });
  assert.deepEqual(shown.count.marks, [line(0.2), line(0.8)]);
  assert.equal(shown.count.more, undefined);
  const passed = A.readStageMessage(A.stageMessage(shown));
  assert.deepEqual(passed.count.marks, shown.count.marks);
  assert.deepEqual(passed.mine.marks, [line(0.2)]);
  assert.equal(passed.points, 2);
  const odd = Object.assign({}, shown, { count: Object.assign({}, shown.count, { marks: [{ pts: [[2, 0], [0, 0]] }, { pts: [[0.5, 0.5]] }, { pts: [[0.5, 0.5], [0.6, 0.6]], who: 'Ana' }] }) });
  assert.deepEqual(A.readStageMessage(A.stageMessage(odd)).count.marks, [{ pts: [[0.5, 0.5], [0.6, 0.6]] }]);
  const many = Array.from({ length: 250 }, (_, i) => line(i / 250));
  const crowded = R.toView(room({ show: 'question', question: { ...mq, reveal: true }, summary: { total: 125, marks: many } }), { addon: A, you: 'p', talk, mine: { marks: [line(0.2)] } });
  assert.equal(crowded.count.marks.length, 200);
  assert.equal(crowded.count.more, 50);
  const again = A.readStageMessage(A.stageMessage(crowded));
  assert.equal(again.count.marks.length, 200);
  assert.equal(again.count.more, 50);
});
