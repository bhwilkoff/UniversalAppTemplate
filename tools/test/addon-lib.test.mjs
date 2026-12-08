import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const lib = createRequire(import.meta.url)('../../assets/addon-lib.js');
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

test('a room put up at the debrief shows what it marked: its app, its board, or its answers', () => {
  const app = lib.stageView({ onStage: { kind: 'room', id: 'r1' }, onStageDetail: { kind: 'room', name: 'Room 1', people: [], items: [], app: { who: 'Ana’s app', url: 'https://ana.github.io/pantry/' } } });
  assert.equal(app.mode, 'app');
  assert.equal(app.who, 'Room 1: Ana’s app');
  const link = '/board/?c=demo&s=week-1&g=11111111-1111-4111-8111-111111111111&view=stage';
  const board = lib.stageView({ onStage: { kind: 'room', id: 'r1' }, onStageDetail: { kind: 'room', name: 'Room 1', people: [], items: [], board: link } });
  assert.equal(board.mode, 'scene');
  assert.equal(board.scene.board, link);
  const elsewhere = lib.stageView({ onStage: { kind: 'room', id: 'r1' }, onStageDetail: { kind: 'room', name: 'Room 1', people: [], items: [{ q: 'Price?', a: 'Per seat' }], board: 'https://evil.example/board' } });
  assert.equal(elsewhere.mode, 'room');
  const one = lib.stageView({ onStage: { kind: 'room', id: 'r1' }, onStageDetail: { kind: 'room', name: 'Room 1', people: ['Ana'], items: [{ q: 'Price?', a: 'Per seat' }], shows: 'Their answer to “Price?”' } });
  assert.equal(one.room.shows, 'Their answer to “Price?”');
  assert.deepEqual(lib.readStageMessage(lib.stageMessage(one)).room, one.room);
});

test('a meeting code reads the same however it was pasted', () => {
  const want = 'abc-defg-hij';
  for (const s of [
    'https://meet.google.com/abc-defg-hij',
    'https://meet.google.com/abc-defg-hij?authuser=1',
    'https://meet.google.com/abc-defg-hij/',
    'http://meet.google.com/ABC-DEFG-HIJ?pli=1#x',
    'meet.google.com/abc-defg-hij',
    '  abc-defg-hij ',
    'ABCDEFGHIJ'
  ]) assert.equal(lib.meetingCode(s), want, s);
});

test('anything that is not a Meet code is refused', () => {
  for (const s of [
    '', null, undefined, 'abc-def-hij', 'abc-defg-hijk', 'abc-defg-hi1',
    'https://example.org/abc-defg-hij', 'https://meet.google.com.evil.example/abc-defg-hij',
    'https://meet.google.com/lookup/abcdefghij', 'https://meet.google.com/', 'not a link'
  ]) assert.equal(lib.meetingCode(s), null, String(s));
});

const rows = {
  sessions: [
    { cohort_id: 'c1', number: 1, meet_url: 'https://meet.google.com/aaa-bbbb-ccc' },
    { cohort_id: 'c1', number: 2, meet_url: 'https://meet.google.com/aaa-bbbb-ccc?authuser=0' },
    { cohort_id: 'c2', number: 1, meet_url: 'https://meet.google.com/zzz-yyyy-xxx' },
    { cohort_id: 'c3', number: 1, meet_url: null }
  ],
  groups: [
    { id: 'g1', cohort_id: 'c1', name: 'Trio A', meet_url: 'https://meet.google.com/ggg-hhhh-iii' },
    { id: 'g2', cohort_id: 'c1', name: 'Trio B', meet_url: null }
  ],
  teaching: ['c1', 'c2']
};

test('the main room is found from any session of the cohort', () => {
  assert.deepEqual(lib.findRoom('aaa-bbbb-ccc', rows), { code: 'aaa-bbbb-ccc', cohortId: 'c1', groupId: null, room: 'main', ambiguous: false });
  assert.equal(lib.findRoom('ZZZYYYYXXX', rows).cohortId, 'c2');
});

test("a group's room is found as that group, in its cohort", () => {
  assert.deepEqual(lib.findRoom('ggg-hhhh-iii', rows), { code: 'ggg-hhhh-iii', cohortId: 'c1', groupId: 'g1', room: 'group', ambiguous: false });
});

test('a code nobody has, or no code at all, finds nothing', () => {
  assert.equal(lib.findRoom('qqq-wwww-eee', rows), null);
  assert.equal(lib.findRoom('', rows), null);
  assert.equal(lib.findRoom('aaa-bbbb-ccc', {}), null);
});

test("a sample cohort opens in any call, only for the people who lead it", () => {
  const sample = { sessions: [], groups: [], teaching: ['s1'], anyCall: ['s1', 'notmine'] };
  assert.deepEqual(lib.findRoom('qqq-wwww-eee', sample), { code: 'qqq-wwww-eee', cohortId: 's1', groupId: null, room: 'main', ambiguous: false, sample: true });
  assert.equal(lib.findRoom('qqq-wwww-eee', { ...sample, teaching: [] }), null);
  assert.equal(lib.findRoom('aaa-bbbb-ccc', { ...rows, teaching: ['s1'], anyCall: ['s1'] }).cohortId, 'c1');
});

test('when two cohorts share a code, the one this person teaches wins, and it says so', () => {
  const shared = {
    sessions: [
      { cohort_id: 'other', meet_url: 'https://meet.google.com/aaa-bbbb-ccc' },
      { cohort_id: 'mine', meet_url: 'https://meet.google.com/aaa-bbbb-ccc' }
    ],
    groups: [], teaching: ['mine']
  };
  const r = lib.findRoom('aaa-bbbb-ccc', shared);
  assert.equal(r.cohortId, 'mine');
  assert.equal(r.ambiguous, true);
});

test('the panel opens the activity each part of the session needs', () => {
  assert.deepEqual(lib.panelPlan('arrive', 'main'), { open: 'now', lead: 'heard', closingFirst: false });
  assert.deepEqual(lib.panelPlan('show', 'main', 'rooms'), { open: 'now', lead: 'groups', closingFirst: false });
  assert.deepEqual(lib.panelPlan('show', 'main'), { open: 'now', lead: 'groups', closingFirst: false });
  // Try each app as the whole call opens the queue, with no groups' order.
  assert.deepEqual(lib.panelPlan('show', 'main', 'presenter'), { open: 'queue', lead: null, closingFirst: false });
  assert.deepEqual(lib.panelPlan('check', 'main'), { open: 'checks', lead: null, closingFirst: true });
  assert.equal(lib.panelPlan('move', 'main').open, 'queue');
  assert.equal(lib.panelPlan('start', 'main').open, 'queue');
  assert.equal(lib.panelPlan(null, 'main').open, 'queue');
  // In a group's room, the group's order leads whatever the clock says.
  assert.deepEqual(lib.panelPlan('move', 'group'), { open: 'now', lead: 'groups', closingFirst: false });
  assert.deepEqual(lib.panelPlan('show', 'group', 'presenter'), { open: 'now', lead: 'groups', closingFirst: false });
});

test('a timer counts down to zero, and no timer is null', () => {
  assert.equal(lib.timeLeft(10_000, 4_000), 6);
  assert.equal(lib.timeLeft(10_000, 20_000), 0);
  assert.equal(lib.timeLeft(null, 0), null);
});

const check = { id: 'k1', state: 'open', prompt: 'Which stage are you on?', choices: ['One', 'Two'], show_tally: false };
const words = { id: 'k2', state: 'open', prompt: 'What is still unclear?', choices: null, show_tally: false };
const closed = { id: 'k3', state: 'closed', prompt: 'Old', choices: null, show_tally: false };
const tallies = { k1: [{ choice: 1, answers: 3 }, { choice: 2, answers: 1 }] };
const part = { key: 'move', name: 'One lesson from the method', endsAt: 1000 };

test('a part with no timer running has no end, never a timer that already ran out', () => {
  const v = lib.stageView({ part: { key: 'show', name: 'Show', endsAt: null } });
  assert.equal(v.part.endsAt, null);
  assert.equal(lib.readStageMessage(lib.stageMessage(v)).part.endsAt, null);
  assert.equal(lib.timeLeft(undefined, 0), null);
});

test('the stage shows the part and its timer when nothing is on it', () => {
  assert.deepEqual(lib.stageView({ part }), { mode: 'part', part });
  assert.deepEqual(lib.stageView({}), { mode: 'part', part: null });
});

test('a check on the stage shows its question, and its count only when the teacher shows it', () => {
  const hidden = lib.stageView({ part, onStage: { kind: 'check', id: 'k1' }, checks: [check], tallies });
  assert.equal(hidden.mode, 'check');
  assert.equal(hidden.prompt, 'Which stage are you on?');
  assert.deepEqual(hidden.choices, ['One', 'Two']);
  assert.equal(hidden.count, null);
  const shown = lib.stageView({ part, onStage: { kind: 'check', id: 'k1' }, checks: [{ ...check, show_tally: true }], tallies });
  assert.equal(shown.count.total, 4);
  assert.deepEqual(shown.count.rows.map(r => r.count), [3, 1]);
  assert.deepEqual(shown.count.rows.map(r => r.share), [75, 25]);
});

test('the stage never carries an answer or a name on an answer', () => {
  const v = lib.stageView({ onStage: { kind: 'check', id: 'k2' }, checks: [words], tallies: {}, answers: [{ user_id: 'u1', body: 'secret' }], names: { u1: 'Bea' } });
  const text = JSON.stringify(v);
  assert.ok(!text.includes('secret'));
  assert.ok(!text.includes('Bea'));
  assert.equal(v.count, null);
});

test('a closed check, or one that is gone, falls back to the part', () => {
  assert.equal(lib.stageView({ onStage: { kind: 'check', id: 'k3' }, checks: [closed] }).mode, 'part');
  assert.equal(lib.stageView({ onStage: { kind: 'check', id: 'nope' }, checks: [check] }).mode, 'part');
  assert.equal(lib.stageView({ onStage: { kind: 'item', id: 'nope' }, items: [] }).mode, 'part');
});

test('an item from the queue shows who, what, and their note', () => {
  const items = [{ id: 'i1', user_id: 'u1', kind: 'commit', url: 'https://github.com/bea/garden-swap/commit/a1b2c3d4', note: 'The new filter' }];
  const v = lib.stageView({ onStage: { kind: 'item', id: 'i1' }, items, names: { u1: 'Bea' } });
  assert.deepEqual(v, { mode: 'item', part: null, who: 'Bea', what: 'Commit a1b2c3d in bea/garden-swap', note: 'The new filter' });
});

test('a stage message survives the trip, and anything else is refused', () => {
  const view = lib.stageView({ part, onStage: { kind: 'check', id: 'k1' }, checks: [{ ...check, show_tally: true }], tallies });
  assert.deepEqual(lib.readStageMessage(lib.stageMessage(view)), view);
  assert.equal(lib.readStageMessage('not json'), null);
  assert.equal(lib.readStageMessage(JSON.stringify({ type: 'other', v: 1, view })), null);
  assert.equal(lib.readStageMessage(JSON.stringify({ type: 'hs-stage', v: 1, view: { mode: 'html', html: '<b>' } })), null);
  assert.ok(lib.isHello(lib.HELLO));
  assert.ok(!lib.isHello(lib.stageMessage(view)));
});

test('the sign-in window hands back only the two tokens, to the window that opened it, from this origin', () => {
  const opened = {};
  const msg = lib.handoff({ access_token: 'a.b.c', refresh_token: 'r1', provider_token: 'gho_secret', user: { id: 'u' } });
  assert.deepEqual(msg, { type: 'hs-session', access_token: 'a.b.c', refresh_token: 'r1' });
  const origin = 'https://humanshaped.org';
  assert.deepEqual(lib.acceptHandoff({ origin, source: opened, data: msg }, origin, opened), { access_token: 'a.b.c', refresh_token: 'r1' });
  assert.equal(lib.acceptHandoff({ origin: 'https://evil.example', source: opened, data: msg }, origin, opened), null);
  assert.equal(lib.acceptHandoff({ origin, source: {}, data: msg }, origin, opened), null);
  assert.equal(lib.acceptHandoff({ origin, source: opened, data: msg }, origin, null), null);
  assert.equal(lib.acceptHandoff({ origin, source: opened, data: { type: 'hs-session', access_token: 'a' } }, origin, opened), null);
  assert.equal(lib.handoff(null), null);
});

test('the board activity links to the session board, or a group room’s own board', () => {
  const cohort = { slug: 'Cohort One' }, session = { number: 3 };
  const g = '6F1E2D3C-1111-4222-8333-944455556666';
  assert.deepEqual(lib.boardLinks(cohort, session, null), {
    board: '/board/?c=Cohort%20One&s=week-3', stage: '/board/?c=Cohort%20One&s=week-3&view=stage', group: false
  });
  const gl = lib.boardLinks(cohort, session, g);
  assert.equal(gl.board, '/board/?c=Cohort%20One&s=week-3&g=' + g.toLowerCase());
  assert.equal(gl.stage, gl.board + '&view=stage');
  assert.equal(gl.group, true);
  // Anything but a group id is left out rather than passed along.
  assert.equal(lib.boardLinks(cohort, session, 'g-1&x=1').group, false);
  assert.equal(lib.boardLinks(null, session, null), null);
  assert.equal(lib.boardLinks(cohort, {}, null), null);
});

test('every kind of question goes on the stage with its results and no names (R4)', () => {
  const words = { id: 'w', state: 'open', kind: 'words', prompt: 'One word', choices: null, show_tally: true };
  const v = lib.stageView({ onStage: { kind: 'check', id: 'w' }, checks: [words], results: { w: { kind: 'words', total: 3, words: [{ word: 'calm', count: 2 }, { word: 'tired', count: 1 }] } }, names: { u1: 'Bea' } });
  assert.equal(v.kind, 'words');
  assert.equal(v.choices, null);
  assert.deepEqual(v.count.words, [{ word: 'calm', size: 5 }, { word: 'tired', size: 3 }]);
  assert.deepEqual(lib.readStageMessage(lib.stageMessage(v)), v);
  const rank = { id: 'r', state: 'open', kind: 'rank', prompt: 'Order', choices: ['Speed', 'Care'], show_tally: true };
  const rv = lib.stageView({ onStage: { kind: 'check', id: 'r' }, checks: [rank], results: { r: { total: 2, places: [2, 1] } } });
  assert.deepEqual(rv.count.rows.map((r) => r.label), ['Care', 'Speed']);
  assert.match(rv.count.note, /order/);
  const scale = { id: 's', state: 'open', kind: 'scale', prompt: 'Sure?', choices: ['No', 'Yes'], points: 3, show_tally: false };
  const sv = lib.stageView({ onStage: { kind: 'check', id: 's' }, checks: [scale] });
  assert.deepEqual(sv.choices, ['1 (No)', '2', '3 (Yes)']);
  assert.equal(sv.count, null);
  const short = { id: 'q', state: 'open', kind: 'short', prompt: 'Why?', choices: null, show_tally: true };
  assert.equal(lib.stageView({ onStage: { kind: 'check', id: 'q' }, checks: [short], results: { q: { total: 4 } } }).count, null);
  assert.equal(lib.readStageMessage(JSON.stringify({ type: 'hs-stage', v: 1, view: { mode: 'check', prompt: 'x', kind: 'essay' } })).kind, 'choice');
});

test('a design scene puts its own board on the main stage, and nothing else gets through (R5)', () => {
  const cohort = { slug: 'fall-2026' }, session = { number: 2 };
  const links = lib.boardLinks(cohort, session, null, 'prompt');
  assert.equal(links.stage, '/board/?c=fall-2026&s=week-2&view=stage&t=prompt');
  assert.equal(lib.boardLinks(cohort, session, null, 'blank').stage, '/board/?c=fall-2026&s=week-2&view=stage');
  assert.equal(lib.boardLinks(cohort, session, null, 'x&y=1').stage, '/board/?c=fall-2026&s=week-2&view=stage');
  const view = lib.stageView({ part: { key: 's', name: 'Design', endsAt: null }, scene: { eyebrow: 'Design stage', title: 'Read one real prompt', lines: [], items: [], board: links.stage } });
  assert.equal(view.scene.board, links.stage);
  assert.deepEqual(lib.readStageMessage(lib.stageMessage(view)), view);
  for (const bad of ['https://evil.example/board/?c=x&s=week-1&view=stage', '/board/?c=x&s=week-1', 'javascript:alert(1)', '/board/?c=x&s=week-1&view=stage&t=a"b', '/account/']) {
    const v = lib.readStageMessage(JSON.stringify({ type: 'hs-stage', v: 1, view: { mode: 'scene', scene: { title: 'x', board: bad } } }));
    assert.equal(v.scene.board, undefined, bad);
  }
});

test('a part’s board setting rides along as the part’s id, and reaches the stage', () => {
  const cohort = { slug: 'fall-2026' }, session = { number: 2 }, part = '3F2B8C1E-0A4D-4E9B-8F6A-1C2D3E4F5A6B', g = '11111111-2222-4333-8444-555555555555';
  const links = lib.boardLinks(cohort, session, g, null, part);
  assert.equal(links.board, `/board/?c=fall-2026&s=week-2&g=${g}&p=${part.toLowerCase()}`);
  assert.equal(links.stage, `/board/?c=fall-2026&s=week-2&g=${g}&view=stage&p=${part.toLowerCase()}`);
  assert.equal(lib.boardLinks(cohort, session, null, 'moves', 'not-an-id').stage, '/board/?c=fall-2026&s=week-2&view=stage&t=moves');
  const v = lib.readStageMessage(JSON.stringify({ type: 'hs-stage', v: 1, view: { mode: 'scene', scene: { title: 'x', board: links.stage } } }));
  assert.equal(v.scene.board, links.stage);
  const bad = lib.readStageMessage(JSON.stringify({ type: 'hs-stage', v: 1, view: { mode: 'scene', scene: { title: 'x', board: links.stage + '&x=1' } } }));
  assert.equal(bad.scene.board, undefined);
});

test('a presenter on the main stage carries the audience’s part (R7)', () => {
  const items = [{ id: 'i1', user_id: 'u1', kind: 'app', url: 'https://bea.github.io/swap', note: null }];
  const v = lib.stageView({ onStage: { kind: 'item', id: 'i1' }, items, names: { u1: 'Bea' }, audience: 'Try it as the person it is for.' });
  assert.equal(v.audience, 'Try it as the person it is for.');
  assert.deepEqual(lib.readStageMessage(lib.stageMessage(v)), v);
  assert.equal(lib.stageView({ onStage: { kind: 'item', id: 'i1' }, items, names: { u1: 'Bea' } }).audience, undefined);
});

test('the path view goes on the stage as counts only, in a checked shape', () => {
  const path = { rows: [{ stage: '01', label: '01 Prototype', count: 3, share: 100, names: ['Bea'] }, { label: 7 }], sharing: 3 };
  const v = lib.stageView({ onStage: { kind: 'path' }, path });
  assert.equal(v.mode, 'path');
  assert.deepEqual(v.path, { rows: [{ label: '01 Prototype', count: 3, share: 100 }], sharing: 3 });
  const back = lib.readStageMessage(lib.stageMessage(v));
  assert.deepEqual(back.path, v.path);
  assert.equal(JSON.stringify(back).includes('Bea'), false);
});

test('an older panel’s rehearsal rooms become the rooms’ cards', () => {
  const rooms = [{ name: 'Group 1', text: 'Bea is presenting. Step 2 of 4.', endsAt: 1700000000000, asking: true, done: false, secret: 'x' }, { nope: 1 }];
  const v = lib.stageView({ onStage: { kind: 'rooms' }, rooms });
  assert.equal(v.mode, 'rooms');
  assert.deepEqual(v.rooms.rooms, [{ id: '', name: 'Group 1', prompt: '', people: [], answers: [], more: 0, board: 'Bea is presenting. Step 2 of 4.', asking: true, pick: null, shown: false, drawn: false }]);
  assert.deepEqual(lib.readStageMessage(lib.stageMessage(v)).rooms, v.rooms);
});

test('the rooms go on the stage in a checked shape: people’s states, answers, the marked thing, the footer', () => {
  const rooms = { phase: 'debrief', endsAt: 1700000000000, secret: 'x', questions: [{ label: 'Q1', q: 'Price?', n: 2, of: 3, x: 1 }],
    rooms: [{ id: 'r1', name: 'Room 1', prompt: 'Price it', people: [{ name: 'Ana', state: 'notopen' }, { name: 'Kofi', state: 'talking' }, { nope: 1 }],
      answers: [{ q: 'Price?', a: 'Per seat' }, { q: 'Empty', a: '' }], more: 2, pick: 'Their board', shown: true, mic: 'loud' }] };
  const v = lib.stageView({ onStage: { kind: 'rooms' }, rooms });
  assert.deepEqual(v.rooms, { phase: 'debrief', endsAt: 1700000000000, questions: [{ label: 'Q1', q: 'Price?', n: 2, of: 3 }],
    rooms: [{ id: 'r1', name: 'Room 1', prompt: 'Price it', people: [{ name: 'Ana', state: 'notopen' }, { name: 'Kofi', state: null }], answers: [{ q: 'Price?', a: 'Per seat' }], more: 2, board: null, asking: false, pick: 'Their board', shown: true, drawn: false }] });
  assert.deepEqual(lib.readStageMessage(lib.stageMessage(v)).rooms, v.rooms);
  assert.equal(lib.stageView({ onStage: { kind: 'rooms' }, rooms: { rooms: Array.from({ length: 50 }, (_, i) => ({ name: 'G' + i })) } }).rooms.rooms.length, 40);
  assert.equal(lib.stageSays(v), 'The rooms');
});

test('a question asked again shows the first time beside each bar, by label', () => {
  const first = { id: 'k1', kind: 'choice', prompt: 'Which?', choices: ['A', 'B'], state: 'closed', show_tally: true };
  const again = { id: 'k2', kind: 'choice', prompt: 'Which?', choices: ['A', 'B'], state: 'open', show_tally: true, rerun_of: 'k1' };
  const v = lib.stageView({ onStage: { kind: 'check', id: 'k2' }, checks: [first, again],
    results: { k1: { total: 4, counts: [3, 1] }, k2: { total: 4, counts: [1, 3] } } });
  assert.equal(v.rerun, true);
  assert.deepEqual(v.count.rows.map(r => [r.label, r.share, r.before]), [['A', 25, 75], ['B', 75, 25]]);
  const back = lib.readStageMessage(lib.stageMessage(v));
  assert.equal(back.rerun, true);
  assert.deepEqual(back.count.rows.map(r => r.before), [75, 25]);
});

test('a leader card goes on the main stage over the part, and gives way to a pin', () => {
  const part = { key: 'p', name: 'Arrive', endsAt: null };
  const v = lib.stageView({ part, card: { body: 'Write one line.', endsAt: 1000 } });
  assert.equal(v.mode, 'card');
  assert.equal(v.card.body, 'Write one line.');
  assert.deepEqual(lib.readStageMessage(lib.stageMessage(v)).card, { body: 'Write one line.', endsAt: 1000 });
  assert.notEqual(lib.stageView({ part, card: { body: 'x' }, onStage: { kind: 'blank' } }).mode, 'card');
  assert.notEqual(lib.stageView({ part, card: { body: '' } }).mode, 'card');
});

test('recording rides with every stage message, and only when on', () => {
  const v = lib.stageView({ part: { key: 'p', name: 'Arrive', endsAt: null }, scene: { eyebrow: 'Talk', title: 'Arrive', lines: [], items: [] } });
  assert.equal(lib.readStageMessage(lib.stageMessage(v, true)).recording, true);
  assert.equal(lib.readStageMessage(lib.stageMessage(v)).recording, undefined);
});

test('a part with slides fills the stage, and a pin still outranks it', () => {
  const slides = { text: '## One', at: 1, shown: 2 };
  const v = lib.stageView({ part, slides, scene: { title: 'Words', eyebrow: 'Talk', lines: [], items: [] } });
  assert.equal(v.mode, 'slides');
  assert.deepEqual(lib.readStageMessage(lib.stageMessage(v)).slides, slides);
  assert.equal(lib.stageView({ part, slides, onStage: { kind: 'blank' } }).mode, 'blank');
  assert.equal(lib.stageView({ part, slides, card: { body: 'A card' } }).mode, 'card');
});

test('a stage that will not open says why, in words a leader can act on', () => {
  assert.match(lib.stageError({ errorType: 'MeetingPolicyPreventsStartingActivity' }), /host controls/);
  assert.equal(lib.stageError({ errorType: 'UserCancelled' }), 'The main stage did not open.');
  assert.match(lib.stageError(new Error('boom')), /boom/);
});

test('only keys that mean something leave the stage, and they arrive whole', () => {
  assert.equal(lib.keyMessage({ key: 'x', code: 'KeyX' }), null);
  assert.equal(lib.keyMessage({ key: '1', metaKey: true }), null);
  const m = lib.keyMessage({ key: '!', code: 'Digit1', shiftKey: true });
  assert.deepEqual(lib.readKey(m), { key: '!', code: 'Digit1', shiftKey: true, target: {} });
  assert.equal(lib.readKey('{"type":"other"}'), null);
  assert.equal(lib.readKey('not json'), null);
});

test('a live page opens on the stage, and GitHub stays as words', () => {
  assert.equal(lib.frameable('https://bea.github.io/app/'), 'https://bea.github.io/app/');
  assert.equal(lib.frameable('https://github.com/bea/app'), null);
  assert.equal(lib.frameable('http://bea.example/'), null);
  assert.equal(lib.frameable('javascript:alert(1)'), null);
  const v = lib.stageView({ onStage: { kind: 'item', id: 'i' }, items: [{ id: 'i', user_id: 'u', url: 'https://bea.github.io/app/' }], names: { u: 'Bea' } });
  assert.equal(v.mode, 'app');
  const back = lib.readStageMessage(lib.stageMessage(v));
  assert.equal(back.url, 'https://bea.github.io/app/');
  assert.equal(lib.readStageMessage(JSON.stringify({ type: JSON.parse(lib.stageMessage(v)).type, v: 1, view: { mode: 'app', url: 'http://x.test/' } })), null);
});

test('a stage asks its panel to act, in one shape only', () => {
  assert.deepEqual(lib.readAct(lib.actMessage({ a: 'answer', id: 'k', choice: 2 })), { a: 'answer', id: 'k', choice: 2 });
  assert.equal(lib.readAct('{"type":"other"}'), null);
  assert.equal(lib.readAct('not json'), null);
});

test('a stage only offers GitHub links, and a learner flag rides the message', () => {
  const v = lib.readStageMessage(lib.stageMessage({ mode: 'slides', part: null, slides: { text: 'x', at: 0, shown: 0, links: [{ label: 'One', url: 'https://github.com/a/b/issues/1' }, { label: 'Bad', url: 'https://evil.example/' }] } }, false, true));
  assert.deepEqual(v.slides.links, [{ label: 'One', url: 'https://github.com/a/b/issues/1' }]);
  assert.equal(v.learner, true);
});

test('the board can be called up whatever the part', () => {
  const v = lib.stageView({ onStage: { kind: 'board' }, boardStage: '/board/?c=a&s=week-1&view=stage' });
  assert.equal(v.mode, 'scene');
  assert.equal(v.scene.board, '/board/?c=a&s=week-1&view=stage');
});

test('typing on the stage is never read as a shortcut', () => {
  assert.equal(lib.keyMessage({ key: 'a', code: 'KeyA', target: { tagName: 'INPUT' } }), null);
  assert.equal(lib.keyMessage({ key: 'k', code: 'KeyK', target: { tagName: 'TEXTAREA' } }), null);
  assert.ok(lib.keyMessage({ key: 'a', code: 'KeyA', target: { tagName: 'DIV' } }));
});

test('the slide editor goes only to the stage of the panel that asked', () => {
  const v = lib.stageView({ studio: { key: 'k', text: '## A', gh: {} } });
  assert.equal(v.mode, 'studio');
  assert.deepEqual(lib.readStageMessage(lib.stageMessage(v)).studio, { key: 'k', text: '## A', gh: {} });
  assert.notEqual(lib.stageView({}).mode, 'studio');
});

test('a session a leader chose for a call wins over the call\'s own links', () => {
  const rows = { sessions: [{ id: 's1', cohort_id: 'c1', meet_url: 'https://meet.google.com/aaa-bbbb-ccc' }], groups: [], teaching: [] };
  assert.deepEqual(lib.findRoom('aaa-bbbb-ccc', Object.assign({ run: { cohort_id: 'c1', session_id: 's0' } }, rows)),
    { code: 'aaa-bbbb-ccc', cohortId: 'c1', sessionId: 's0', groupId: null, room: 'main', ambiguous: false, run: true });
  assert.equal(lib.findRoom('qqq-wwww-eee', { run: { cohort_id: 'c9', session_id: 's9' } }).cohortId, 'c9');
  assert.equal(lib.findRoom('qqq-wwww-eee', { run: null }), null);
  assert.equal(lib.findRoom('qqq-wwww-eee', Object.assign({ run: null }, rows)), null);
});

test('a part\'s document fills the stage when it has no slides, or when a leader puts it up', () => {
  const doc = { url: 'https://docs.google.com/document/d/1ape0dejHzHuU7WVcmrgkFfS/edit', name: 'Group notes' };
  const v = lib.stageView({ part: { key: 'p', name: 'P' }, doc });
  assert.equal(v.mode, 'doc');
  assert.equal(v.doc.url, 'https://docs.google.com/document/d/1ape0dejHzHuU7WVcmrgkFfS/preview');
  const slides = { text: '## A', at: 0 };
  assert.notEqual(lib.stageView({ part: { key: 'p', name: 'P' }, doc, slides }).mode, 'doc');
  assert.equal(lib.stageView({ part: { key: 'p', name: 'P' }, doc, slides, onStage: { kind: 'doc' } }).mode, 'doc');
  assert.equal(lib.docUrl('https://github.com/a/b'), null);
  assert.equal(lib.docUrl('https://course-resources.minerva.edu/x.pdf'), 'https://course-resources.minerva.edu/x.pdf');
  const back = lib.readStageMessage(lib.stageMessage(v));
  assert.equal(back.mode, 'doc');
  assert.equal(back.doc.name, 'Group notes');
});

test('someone featured by name, with what the audience is asked', () => {
  const v = lib.stageView({ part: { key: 'p', name: 'P' }, onStage: { kind: 'person', id: 'u1' }, names: { u1: 'Ana' }, audience: 'Ask one question.' });
  assert.deepEqual(v, { mode: 'person', part: { key: 'p', name: 'P', endsAt: null }, who: 'Ana', audience: 'Ask one question.' });
  assert.equal(lib.readStageMessage(lib.stageMessage(v)).who, 'Ana');
});

test('an earlier question\'s answers show closed, with counts, and cannot be answered there', () => {
  const k = { id: 'k1', state: 'closed', show_tally: false, prompt: 'Pick', choices: ['A', 'B'], kind: 'choice' };
  const results = { k1: { total: 2, counts: [1, 1] } };
  const v = lib.stageView({ part: { key: 'p', name: 'P' }, onStage: { kind: 'check', id: 'k1', results: true }, checks: [k], results, answerable: true });
  assert.equal(v.mode, 'check');
  assert.equal(v.answerable, false);
  assert.equal(v.count.total, 2);
  assert.notEqual(lib.stageView({ part: { key: 'p', name: 'P' }, onStage: { kind: 'check', id: 'k1' }, checks: [k], results }).mode, 'check');
});

test('several featured, a room\'s work, and one answer reach the stage as sent', () => {
  const people = lib.stageView({ part: { key: 'p', name: 'P' }, onStage: { kind: 'people', ids: ['a', 'b'] }, names: { a: 'Ana', b: 'Bo' } });
  assert.deepEqual(lib.readStageMessage(lib.stageMessage(people)).who, ['Ana', 'Bo']);
  const room = lib.stageView({ part: null, onStage: { kind: 'room', id: 'g' }, onStageDetail: { kind: 'room', name: 'Room 2', people: ['Ana'], items: [{ q: 'Why?', a: 'Because' }, { q: 'Empty', a: '' }] } });
  assert.deepEqual(lib.readStageMessage(lib.stageMessage(room)).room, { name: 'Room 2', people: ['Ana'], items: [{ q: 'Why?', a: 'Because' }] });
  const ans = lib.stageView({ part: null, onStage: { kind: 'answer', id: 'x' }, onStageDetail: { kind: 'answer', prompt: 'Why?', text: 'Because', who: null } });
  assert.deepEqual(lib.readStageMessage(lib.stageMessage(ans)).answer, { prompt: 'Why?', text: 'Because', who: null });
  // Without what on_stage gave, a room or an answer shows nothing of anyone's.
  assert.notEqual(lib.stageView({ part: null, onStage: { kind: 'answer', id: 'x' } }).mode, 'answer');
  const work = lib.stageView({ part: null, onStage: { kind: 'work', id: 'w' }, onStageDetail: { kind: 'work', prompt: 'Before class: why?', text: 'Mine', who: 'Bea' } });
  assert.deepEqual([work.mode, work.answer.text, work.answer.who], ['answer', 'Mine', 'Bea']);
  assert.notEqual(lib.stageView({ part: null, onStage: { kind: 'work', id: 'w' }, onStageDetail: { kind: 'answer', text: 'x' } }).mode, 'answer');
});

test('a cohort panel can send its stage a website and Propose and vote, and the stance counts', () => {
  const page = lib.readStageMessage(lib.stageMessage({ mode: 'page', part: null, page: { url: 'https://example.com/app/', v: 2, name: 'App' } }, false, true, { agree: 2, unsure: 1, disagree: 0, total: 3 }));
  assert.equal(page.mode, 'page');
  assert.equal(page.page.url, 'https://example.com/app/');
  assert.deepEqual(page.stance, { agree: 2, unsure: 1, disagree: 0, total: 3 });
  assert.equal(lib.readStageMessage(lib.stageMessage({ mode: 'page', part: null, page: { url: 'javascript:alert(1)' } })), null);
  assert.equal(lib.readStageMessage(lib.stageMessage({ mode: 'page', part: null, page: { url: 'https://github.com/x/y' } })), null);
  const board = lib.readStageMessage(lib.stageMessage({ mode: 'roomboard', part: null, prompt: 'What next?', host: false, notes: [{ id: 'n1', text: 'An idea', name: 'Bea', votes: 3, mine: true, by: false }] }));
  assert.equal(board.mode, 'roomboard');
  assert.equal(board.cohort, true);
  assert.deepEqual(board.notes[0], { id: 'n1', text: 'An idea', name: 'Bea', votes: 3, mine: true, by: false });
  assert.equal(lib.readStageMessage(lib.stageMessage({ mode: 'part', part: null }, false, false, { total: 0 })).stance, undefined);
});

test('the leader reads what the stage shows in a few words', () => {
  assert.equal(lib.stageSays({ mode: 'card', card: { body: 'Five minutes left' } }), 'A card: “Five minutes left”');
  assert.equal(lib.stageSays({ mode: 'check', prompt: 'Where is your app?' }), 'The question “Where is your app?”');
  assert.equal(lib.stageSays({ mode: 'check', prompt: 'Where is your app?', count: { total: 2 } }), 'Answers to “Where is your app?”');
  // Before anything is shown to everyone, answers coming in are not answers on the stage (a real call, December 4, 2026).
  assert.equal(lib.stageSays({ mode: 'check', prompt: 'Which first?', count: { total: 2, early: true } }), 'The question “Which first?”');
  assert.equal(lib.stageSays({ mode: 'app', who: 'Ada' }), 'Ada’s app');
  assert.equal(lib.stageSays({ mode: 'scene', scene: { board: 'x' } }), 'The board');
  assert.equal(lib.stageSays({ mode: 'part', part: { name: 'Arrive' } }), 'This part’s title');
  assert.ok(lib.stageSays({ mode: 'check', prompt: 'x'.repeat(100) }).length < 80);
});

test('one answer on the stage sits beside its open question, which still takes answers', () => {
  const checks = [{ id: 'k1', state: 'open', kind: 'short', prompt: 'What questions do you still have?' }];
  const v = lib.stageView({ part: { key: 'p', name: 'Q' }, answerable: true, onStage: { kind: 'answer', id: 'a1' }, beside: { kind: 'check', id: 'k1' }, checks, onStageDetail: { kind: 'answer', prompt: 'What questions do you still have?', text: 'Should I build one aspect at a time?' } });
  assert.equal(v.mode, 'check');
  assert.equal(v.answerable, true);
  assert.equal(v.shown.text, 'Should I build one aspect at a time?');
  const sent = lib.readStageMessage(lib.stageMessage(v, false, true, null));
  assert.equal(sent.shown.text, 'Should I build one aspect at a time?');
  const closed = lib.stageView({ part: { key: 'p', name: 'Q' }, onStage: { kind: 'answer', id: 'a1' }, beside: { kind: 'check', id: 'k1' }, checks: [Object.assign({}, checks[0], { state: 'closed' })], onStageDetail: { kind: 'answer', prompt: 'x', text: 'y' } });
  assert.equal(closed.mode, 'answer');
});

test('the leader reads that one answer sits under the open question', () => {
  assert.equal(lib.stageSays({ mode: 'check', prompt: 'Q', shown: { text: 'A' } }), 'One answer, under the open question');
});

test('people featured during a part with slides keep the slide, with their names over it', () => {
  const part = { key: 'p', name: 'Discussion', endsAt: null };
  const names = { a: 'Ana', b: 'Bo' };
  const slides = { text: '## One', at: 0, shown: 0 };
  const v = lib.stageView({ part, slides, names, onStage: { kind: 'people', ids: ['a', 'b'] } });
  assert.equal(v.mode, 'slides');
  assert.deepEqual(v.slides.who, ['Ana', 'Bo']);
  const one = lib.stageView({ part, slides, names, onStage: { kind: 'person', id: 'a' } });
  assert.deepEqual(one.slides.who, ['Ana']);
  // The names survive the trip to the stage, and only as plain names.
  const back = lib.readStageMessage(lib.stageMessage(v, false, true));
  assert.deepEqual(back.slides.who, ['Ana', 'Bo']);
  // Without slides, featuring still shows the people.
  assert.equal(lib.stageView({ part, names, onStage: { kind: 'people', ids: ['a'] } }).mode, 'people');
});

test('a shared model keeps its shared state on the way to a cohort call\'s stage, and nothing else does', () => {
  const url = 'https://ideasatplay.org/play/do-random-events-cluster-9f6544?v=4';
  const v = lib.readStageMessage(lib.stageMessage({ mode: 'page', part: null, page: { url, v: 0, name: 'M', together: true }, mstate: { state: '{"a":1}', seq: 3 } }));
  assert.equal(v.page.together, true);
  assert.deepEqual(v.mstate, { state: '{"a":1}', seq: 3 });
  const solo = lib.readStageMessage(lib.stageMessage({ mode: 'page', part: null, page: { url: 'https://example.com/app/', together: true }, mstate: { state: '{}', seq: 1 } }));
  assert.equal(solo.page.together, false);
  assert.equal(solo.mstate, null);
});

test('a model reaches a cohort call\'s stage with how it is used, who leads it, and this person\'s saved copy', () => {
  const url = 'https://ideasatplay.org/play/praise-or-yell-5ad08e?v=4';
  const led = lib.readStageMessage(lib.stageMessage({ mode: 'page', part: null, page: { url, use: 'lead', lead: false }, mstate: { state: '{"step":2}', seq: 4 }, copy: { slug: 'praise-or-yell-5ad08e', v: 4, state: {} } }));
  assert.equal(led.page.use, 'lead');
  assert.equal(led.page.lead, false);
  assert.deepEqual(led.mstate, { state: '{"step":2}', seq: 4 });
  assert.equal('copy' in led, false);
  const copy = { slug: 'praise-or-yell-5ad08e', v: 4, state: { step: 3 } };
  const own = lib.readStageMessage(lib.stageMessage({ mode: 'page', part: null, page: { url, use: 'own' }, mstate: { state: '{"step":2}', seq: 4 }, copy }));
  assert.equal(own.mstate, null);
  assert.deepEqual(own.copy, copy);
  const none = lib.readStageMessage(lib.stageMessage({ mode: 'page', part: null, page: { url, use: 'own' }, copy: null }));
  assert.equal(none.copy, null);
  const loading = lib.readStageMessage(lib.stageMessage({ mode: 'page', part: null, page: { url, use: 'own' } }));
  assert.equal('copy' in loading, false);
  const site = lib.readStageMessage(lib.stageMessage({ mode: 'page', part: null, page: { url: 'https://example.com/', use: 'lead', lead: true } }));
  assert.equal(site.page.use, null);
});

test('a learner\'s copy a leader opens reaches only a copy-each model, named, and never too large', () => {
  const url = 'https://ideasatplay.org/play/praise-or-yell-5ad08e?v=4';
  const copy = { slug: 'praise-or-yell-5ad08e', v: 4, state: { step: 3 } };
  const own = lib.readStageMessage(lib.stageMessage({ mode: 'page', part: null, page: { url, use: 'own', lead: true }, copy: null, peek: { who: 'Ana', copy } }));
  assert.deepEqual(own.peek, { who: 'Ana', copy });
  const led = lib.readStageMessage(lib.stageMessage({ mode: 'page', part: null, page: { url, use: 'lead', lead: true }, peek: { who: 'Ana', copy } }));
  assert.equal('peek' in led, false);
  const big = lib.readStageMessage(lib.stageMessage({ mode: 'page', part: null, page: { url, use: 'own' }, peek: { who: 'Ana', copy: { slug: 'x', v: 1, state: { s: 'y'.repeat(20001) } } } }));
  assert.equal('peek' in big, false);
  const nameless = lib.readStageMessage(lib.stageMessage({ mode: 'page', part: null, page: { url, use: 'own' }, peek: { copy } }));
  assert.equal(nameless.peek.who, 'Someone');
});

test('show your work: only a page the stage would frame is checked', () => {
  assert.equal(lib.needsSiteCheck('https://amira.github.io/app/'), true);
  assert.equal(lib.needsSiteCheck('https://github.com/amira/app/pull/3'), false);
  assert.equal(lib.needsSiteCheck('http://example.com/'), false);
  assert.equal(lib.needsSiteCheck(''), false);
});

test('show your work: a refusing site is a no, an unclear check lets it up', () => {
  assert.deepEqual(lib.siteVerdict({ ok: false, why: 'refuses' }), { ok: false, why: 'refuses' });
  assert.deepEqual(lib.siteVerdict({ ok: false, why: 'unreachable' }), { ok: false, why: 'unreachable' });
  assert.deepEqual(lib.siteVerdict({ ok: false }), { ok: false, why: 'refuses' });
  assert.deepEqual(lib.siteVerdict({ ok: true, url: 'https://a.b/' }), { ok: true });
  assert.deepEqual(lib.siteVerdict({ ok: false, why: 'address' }), { ok: true });
  assert.deepEqual(lib.siteVerdict(null), { ok: true });
});

test('show your work: a refusal tells the learner to share their screen, and the leader why', () => {
  assert.equal(lib.siteWords({ ok: true }), '');
  assert.equal(lib.siteWords({ ok: false, why: 'refuses' }), 'Your app will not open inside another page, so share your screen instead.');
  assert.match(lib.siteWords({ ok: false, why: 'unreachable' }), /not found.*share your screen/);
  assert.match(lib.siteWords({ ok: false, why: 'refuses' }, 'Amira'), /^Amira’s app will not open inside another page/);
});

test('a blocked window is noticed', () => {
  assert.equal(lib.windowBlocked(null), true);
  assert.equal(lib.windowBlocked(undefined), true);
  assert.equal(lib.windowBlocked({ closed: true }), true);
  assert.equal(lib.windowBlocked({ closed: false }), false);
});

test('beside a slide, the question half says it is the question', () => {
  const slide = { text: '# x', at: 0 };
  assert.equal(lib.checkKicker({ kind: 'short', answerable: true, slide }), 'Write here or in your panel');
  assert.equal(lib.checkKicker({ kind: 'words', answerable: true, slide }), 'Write here or in your panel');
  assert.equal(lib.checkKicker({ kind: 'short', answerable: false, slide }), 'The question');
  assert.equal(lib.checkKicker({ kind: 'choice', answerable: true, slide }), 'Choose your answer');
  assert.equal(lib.checkKicker({ kind: 'multi', answerable: true }), 'Choose any that fit');
  assert.equal(lib.checkKicker({ kind: 'short', answerable: true }), '');
  assert.equal(lib.checkKicker({ kind: 'short', answerable: true, slide, doc: { url: 'https://a.b/' } }), '');
  assert.equal(lib.checkKicker({ kind: 'choice', rerun: true, answerable: true }), 'Asked again: how have the answers moved?');
});

// The header's stage line was cut to "The question “(te…" in the real call of
// December 4, 2026 (ADDON-DESIGN.md, Controls in the panel, rule 20): its
// short words name what is up and fit, never with an ellipsis.
test('the header’s short stage words name what is up, never cut', () => {
  const long = 'What did you notice first about the way the film tells children to protect themselves?';
  assert.equal(lib.stageSays({ mode: 'check', prompt: long }, true), 'The question');
  assert.equal(lib.stageSays({ mode: 'check', prompt: long, count: { total: 2 } }, true), 'The answers');
  assert.equal(lib.stageSays({ mode: 'card', card: { body: long } }, true), 'A card');
  assert.equal(lib.stageSays({ mode: 'video', video: { name: long } }, true), 'A video');
  assert.equal(lib.stageSays({ mode: 'rooms' }, true), 'The rooms');
  for (const v of [{ mode: 'check', prompt: long }, { mode: 'card', card: { body: long } }, { mode: 'video', video: { name: long } }]) assert.doesNotMatch(lib.stageSays(v, true), /…/);
  assert.match(read('assets/addon.js'), /what: A\.stageSays\(view, true\), full: A\.stageSays\(view\)/);
});

// Final real-call recheck, December 4, 2026: after Show in order every stage
// showed the part's title for one to four seconds before the answer.
test('a stage keeps what it showed until the answer put up has been read, never the part’s title in between', () => {
  const on = { kind: 'answer', id: 'a1', named: false };
  assert.equal(lib.detailKey(on), 'answer:a1:false');
  assert.equal(lib.stageWaits(on, null), true, 'nothing read yet: keep the stage as it was');
  assert.equal(lib.stageWaits(on, 'answer:a2:false'), true, 'the answer before it: still waiting for this one');
  assert.equal(lib.stageWaits(on, 'answer:a1:false'), false);
  assert.equal(lib.stageWaits({ kind: 'answer', id: 'a1', named: true }, 'answer:a1:false'), true, 'Show the name waits for the name');
  for (const k of ['work', 'room']) assert.equal(lib.stageWaits({ kind: k, id: 'x' }, null), true, k + ' is read through on_stage() too');
  for (const o of [null, { kind: 'check', id: 'k1' }, { kind: 'board' }, { kind: 'rooms' }]) assert.equal(lib.stageWaits(o, null), false, 'nothing to read: send at once');
  const src = read('assets/addon.js');
  const send = src.slice(src.indexOf('  function sendStage() {'), src.indexOf('  function stageThere()'));
  assert.match(send, /A\.stageWaits\(S\.onStage, S\.onStageDetailFor\)/, 'sendStage holds the stage while the answer is read');
  const load = src.slice(src.indexOf('  function loadStageDetail() {'), src.indexOf('  function answerItems('));
  assert.match(load, /S\.onStageDetailFor = /, 'reading the answer says which pin it was read for');
});
