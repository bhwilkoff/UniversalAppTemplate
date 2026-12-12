import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const P = createRequire(import.meta.url)('../../assets/session-plan.js');

test('clean keeps parts a room can run and drops the rest', () => {
  const parts = P.clean([
    { kind: 'talk', title: 'Open', slides: '# Hi' },
    { kind: 'talk', slides: '   ' },
    { kind: 'question', prompt: 'Which?', ask: 'choice', choices: ['A'] },
    { kind: 'question', prompt: 'Why?', ask: 'bogus' },
    { kind: 'model', url: 'https://ideasatplay.org/play/x-1a2b3c?v=2', together: true },
    { kind: 'model', url: 'https://example.org/' },
    { kind: 'site', url: 'javascript:alert(1)' },
    { kind: 'clock', minutes: 500 },
    { kind: 'card', body: 'Pair up' }
  ]);
  assert.deepEqual(parts.map(p => p.kind), ['talk', 'question', 'model', 'card']);
  assert.equal(parts[1].ask, 'short');
  assert.equal(parts[2].together, true);
  assert.equal(parts[2].use, 'together');
  const led = P.clean([{ kind: 'model', url: 'https://ideasatplay.org/play/x-1a2b3c?v=2', use: 'lead', together: true }, { kind: 'model', url: 'https://ideasatplay.org/play/x-1a2b3c?v=2', use: 'mine' }]);
  assert.deepEqual(led.map((p) => [p.use, p.together]), [['lead', false], ['own', false]]);
});

test('each part becomes the room messages that run it', () => {
  assert.deepEqual(P.messages({ kind: 'clock', title: 'Write', minutes: 5 }), [{ t: 'clock', seconds: 300, label: 'Write' }]);
  assert.deepEqual(P.messages({ kind: 'question', prompt: 'Which?', ask: 'choice', choices: ['A', 'B'] }), [{ t: 'ask', kind: 'choice', prompt: 'Which?', choices: ['A', 'B'] }]);
  assert.deepEqual(P.messages({ kind: 'model', title: 'M', url: 'u', together: false }), [{ t: 'site', url: 'u', name: 'M', use: 'own', together: false }]);
  assert.deepEqual(P.messages({ kind: 'model', title: 'M', url: 'u', use: 'lead' }), [{ t: 'site', url: 'u', name: 'M', use: 'lead', together: false }]);
  assert.deepEqual(P.messages(null), []);
});

test('a cohort session plan becomes a file a room can run', () => {
  const scenes = [
    { id: 's1', kind: 'talk', title: 'Leaves', config: {} },
    { id: 's2', kind: 'question', title: 'Check', config: { prompt: 'Which color?', options: ['Red', 'Green'] } },
    { id: 's3', kind: 'rooms', title: 'In groups', config: { prompt: 'Compare notes' } },
    { id: 's4', kind: 'talk', title: 'Model', config: { show: { url: 'https://ideasatplay.org/play/x-1a2b3c?v=2', name: 'X' } } },
    { id: 's5', kind: 'break', title: 'Break', minutes: 5, config: {} }
  ];
  const parts = P.fromScenes(scenes, { s1: '# Leaves\n> say hi' });
  assert.deepEqual(parts.map(p => p.kind), ['talk', 'question', 'groups', 'model', 'clock']);
  assert.equal(parts[1].ask, 'choice');
  assert.equal(P.session('', parts).title, 'A session');
});

test('a workbook part keeps its blocks in the cohort workbook shape, and runs as one message', () => {
  const p = P.clean([{ kind: 'workbook', title: 'Notice', blocks: [{ type: 'free', text: 'What do you notice?' }, { type: 'file', text: 'Upload' }, { type: 'choice', text: 'Pick', choices: ['A', 'B'], multiple: true }] }, { kind: 'workbook', title: 'Empty', blocks: [{ type: 'free', text: ' ' }] }]);
  assert.equal(p.length, 1);
  assert.deepEqual(p[0].blocks, [{ key: 'b1', type: 'free', text: 'What do you notice?' }, { key: 'b2', type: 'choice', text: 'Pick', multiple: true, choices: ['A', 'B'] }]);
  assert.deepEqual(P.messages(p[0]), [{ t: 'workbook', title: 'Notice', blocks: p[0].blocks }]);
});

test('a workbook’s answers become a CSV for the host and Markdown for each person', () => {
  const blocks = P.clean([{ kind: 'workbook', title: 'W', blocks: [
    { type: 'text', text: 'Read this.' },
    { type: 'free', text: 'Notice?' },
    { type: 'choice', text: 'Pick', choices: ['Left', 'Right'], multiple: true },
    { type: 'table', text: 'Count', rows: [[{ text: 'Stars' }, { text: '' }]] }
  ] }])[0].blocks;
  const csv = P.answersCsv({ blocks, people: [{ name: 'Bo', a: { b2: 'Clumps, mostly', b3: [0, 1], b4: { '0,1': '=12' } } }, { name: '', a: {} }] });
  assert.equal(csv, 'Name,Notice?,Pick,"Count (Stars, column 2)"\r\nBo,"Clumps, mostly",Left; Right,"\'=12"\r\nSomeone,,,\r\n');
  const md = P.myCopy({ title: 'W', blocks }, { b2: 'Clumps', b3: [1], b4: { '0,1': '12' } });
  assert.equal(md, '# W\n\nRead this.\n\n**Notice?**\n\nClumps\n\n**Pick**\n\n- [ ] Left\n- [x] Right\n\n**Count**\n\n| Stars | 12 |\n| --- | --- |\n');
});

test('a cohort session brings its workbooks: a room part’s just after it, the other individual ones at the end, pictures left out', () => {
  const scenes = [
    { id: 's1', kind: 'rooms', title: 'Rooms', config: { prompt: 'Talk it over', workbooks: ['g1'] } },
    { id: 's2', kind: 'question', title: 'Check', config: { prompt: 'Ready?', kind: 'short' } }
  ];
  const workbooks = [
    { id: 'g1', kind: 'group', title: 'Group notes', blocks: [{ key: 'b1', type: 'free', text: 'What did your room decide?' }] },
    { id: 'g2', kind: 'group', title: 'Unused group', blocks: [{ key: 'b1', type: 'free', text: 'x' }] },
    { id: 'i1', kind: 'individual', title: 'Exit ticket', blocks: [{ key: 'b1', type: 'text', text: 'Look:\n![](i1.png)\nthen answer.' }, { key: 'b2', type: 'free', text: 'One thing you learned' }, { key: 'b3', type: 'file', text: 'Upload' }] }
  ];
  const parts = P.fromScenes(scenes, {}, workbooks);
  assert.deepEqual(parts.map((p) => p.kind + ':' + p.title), ['groups:Rooms', 'workbook:Group notes', 'question:Check', 'workbook:Exit ticket']);
  assert.deepEqual(parts[3].blocks, [{ key: 'b1', type: 'text', text: 'Look:\nthen answer.' }, { key: 'b2', type: 'free', text: 'One thing you learned' }]);
});

test('a ranking question keeps its choices in a session file, from a cohort plan too', () => {
  const p = P.clean([{ kind: 'question', title: 'R', prompt: 'Order', ask: 'rank', choices: ['A', 'B', 'C'] }, { kind: 'question', prompt: 'One', ask: 'rank', choices: ['A'] }]);
  assert.deepEqual(p, [{ kind: 'question', title: 'R', prompt: 'Order', ask: 'rank', choices: ['A', 'B', 'C'] }]);
  const f = P.fromScenes([{ id: 's', kind: 'question', title: 'Matters', config: { prompt: 'Rank these', kind: 'rank', options: ['Speed', 'Care'] } }], {});
  assert.deepEqual(f[0], { kind: 'question', title: 'Matters', prompt: 'Rank these', ask: 'rank', choices: ['Speed', 'Care'] });
});

test('a mark question keeps one to three marks in a session file, from a cohort plan too, and asks the room with them', () => {
  const p = P.clean([{ kind: 'question', title: 'Cut', prompt: 'Circle what you would cut', ask: 'mark', choices: ['x', 'y'], marks: 3 }, { kind: 'question', prompt: 'Draw the path', ask: 'mark', marks: 9 }]);
  assert.deepEqual(p, [{ kind: 'question', title: 'Cut', prompt: 'Circle what you would cut', ask: 'mark', choices: [], marks: 3 }, { kind: 'question', title: 'Question', prompt: 'Draw the path', ask: 'mark', choices: [], marks: 1 }]);
  assert.deepEqual(P.messages(p[0]), [{ t: 'ask', kind: 'mark', prompt: 'Circle what you would cut', choices: [], points: 3 }]);
  const f = P.fromScenes([{ id: 's', kind: 'question', title: 'Doubt', config: { prompt: 'Underline the claim you doubt', kind: 'mark', points: 2 } }], {});
  assert.deepEqual(f[0], { kind: 'question', title: 'Doubt', prompt: 'Underline the claim you doubt', ask: 'mark', choices: [], marks: 2 });
});

test('a dot question keeps one to three dots in a session file, from a cohort plan too, and asks the room with them', () => {
  const p = P.clean([{ kind: 'question', title: 'Stand', prompt: 'Where do you stand?', ask: 'dot', choices: ['x', 'y'], dots: 3 }, { kind: 'question', prompt: 'Where?', ask: 'dot', dots: 9 }]);
  assert.deepEqual(p, [{ kind: 'question', title: 'Stand', prompt: 'Where do you stand?', ask: 'dot', choices: [], dots: 3 }, { kind: 'question', title: 'Question', prompt: 'Where?', ask: 'dot', choices: [], dots: 1 }]);
  assert.deepEqual(P.messages(p[0]), [{ t: 'ask', kind: 'dot', prompt: 'Where do you stand?', choices: [], points: 3 }]);
  const f = P.fromScenes([{ id: 's', kind: 'question', title: 'Bug', config: { prompt: 'Where is the bug?', kind: 'dot', points: 2 } }], {});
  assert.deepEqual(f[0], { kind: 'question', title: 'Bug', prompt: 'Where is the bug?', ask: 'dot', choices: [], dots: 2 });
});

test('Propose and vote and Draw together can be planned and run', () => {
  const parts = P.clean([{ kind: 'vote', prompt: 'What should we build next?' }, { kind: 'vote', prompt: '  ' }, { kind: 'draw' }]);
  assert.deepEqual(parts.map(p => p.kind), ['vote', 'draw']);
  assert.deepEqual(P.messages(parts[0]), [{ t: 'board', prompt: 'What should we build next?' }]);
  assert.deepEqual(P.messages(parts[1]), [{ t: 'draw', clear: true }]);
});

test('each part its own drawing: a Draw together part run from a session names its part and never clears another’s', () => {
  const el = { id: 'a', type: 'rectangle', version: 1, versionNonce: 7 };
  const [d] = P.clean([{ kind: 'draw', elements: [el] }]);
  const m = P.messages(d, 3);
  assert.deepEqual(m[0], { t: 'draw', part: '3' });
  assert.equal(m.some((x) => x.clear), false);
  assert.deepEqual(m[1], { t: 'strokes', elements: [el] });
});

test('a board set up ahead keeps its drawn elements, leaves out pictures and deleted ones, and runs in batches the room takes', () => {
  const el = (id, extra) => Object.assign({ id, type: 'rectangle', version: 1, versionNonce: 7 }, extra);
  const els = [el('a'), el('b', { isDeleted: true }), el('c', { type: 'image' }), { id: 'bad id!', version: 1, versionNonce: 1 }];
  for (let i = 0; i < 160; i++) els.push(el('n' + i));
  const [d] = P.clean([{ kind: 'draw', elements: els }]);
  assert.equal(d.elements.length, 161);
  assert.ok(!d.elements.some(e => e.id === 'b' || e.id === 'c'));
  const m = P.messages(d);
  assert.deepEqual(m[0], { t: 'draw', clear: true });
  assert.equal(m.length, 3);
  assert.equal(m[1].t, 'strokes');
  assert.equal(m[1].elements.length, 150);
  assert.deepEqual(P.messages(P.clean([{ kind: 'draw' }])[0]), [{ t: 'draw', clear: true }]);
});

test('Draw together keeps its template, lays it under what was drawn ahead, and a board part with one becomes Draw together', () => {
  const mine = { id: 'mine', type: 'rectangle', version: 3, versionNonce: 9 };
  const stale = { id: 'tpl-columns-1', type: 'rectangle', version: 1, versionNonce: 1, x: 999 };
  const [d] = P.clean([{ kind: 'draw', board: { shape: 'columns', labels: ['Keep', 'Cut'], extra: 1 }, elements: [stale, mine] }]);
  assert.deepEqual(d.board, { shape: 'columns', labels: ['Keep', 'Cut'] });
  assert.deepEqual(d.elements.map((e) => e.id), ['mine'], 'a template element in the file is never kept; the setting draws it');
  const m = P.messages(d);
  const sent = m.slice(1).flatMap((x) => x.elements);
  assert.ok(sent[0].id.startsWith('tpl-columns-') && sent.at(-1).id === 'mine', 'the template first, then what was drawn ahead');
  assert.ok(sent.filter((e) => e.id.startsWith('tpl-')).every((e) => e.locked && /^[A-Za-z0-9_-]{1,64}$/.test(e.id) && Number.isInteger(e.version) && Number.isInteger(e.versionNonce)), 'in the shape the room takes');
  assert.equal(P.clean([{ kind: 'draw', board: { shape: 'blank' } }])[0].board, undefined);
  const parts = P.fromScenes([{ id: 's1', kind: 'design', title: 'Sort them', config: { board: { shape: 'timeline', marks: 4 } } }], {}, []);
  assert.deepEqual(parts, [{ kind: 'draw', title: 'Sort them', board: { shape: 'timeline', marks: 4 } }]);
});

test('a Video part keeps a link the room can play and runs as one paused video message', () => {
  const parts = P.clean([
    { kind: 'video', title: 'Popeye', url: 'https://archive.org/details/Popeye_forPresident' },
    { kind: 'video', url: 'https://youtu.be/dQw4w9WgXcQ' },
    { kind: 'video', url: 'https://example.com/not-a-video' },
    { kind: 'video' }
  ]);
  assert.deepEqual(parts.map((p) => p.title), ['Popeye', 'Video']);
  assert.deepEqual(P.messages(parts[0]), [{ t: 'video', src: { kind: 'archive', id: 'Popeye_forPresident', url: null }, name: 'Popeye', playing: false, pos: 0 }]);
  assert.deepEqual(P.messages(parts[1])[0].src, { kind: 'youtube', id: 'dQw4w9WgXcQ', url: null });
});

test('a cohort’s video part becomes a video part in the plan', () => {
  const out = P.fromScenes([{ id: 'v1', kind: 'video', title: 'Duck and Cover', minutes: 10, config: { video: 'https://archive.org/details/DuckandC1951' } }], {}, []);
  assert.ok(out.some((p) => p.kind === 'video' && p.url === 'https://archive.org/details/DuckandC1951' && p.title === 'Duck and Cover'));
});

test('an In groups part keeps its minutes, what the rooms are for, and only real Meet links', () => {
  const [g] = P.clean([{ kind: 'groups', title: 'Pairs', minutes: 10, prompt: 'Compare drafts', links: ['https://meet.google.com/abc-defg-hij', 'https://meet.google.com/abc-defg-hij?authuser=0', 'https://example.com/x', 'https://meet.google.com/xyz-abcd-efg'] }]);
  assert.deepEqual(g, { kind: 'groups', title: 'Pairs', minutes: 10, prompt: 'Compare drafts', links: ['https://meet.google.com/abc-defg-hij', 'https://meet.google.com/xyz-abcd-efg'] });
  assert.deepEqual(P.clean([{ kind: 'groups', minutes: 0 }]), []);
  assert.deepEqual(P.clean([{ kind: 'groups', minutes: 5 }]), [{ kind: 'groups', title: 'In groups', minutes: 5 }]);
  assert.equal(P.meetLinks(Array.from({ length: 25 }, (_, i) => 'https://meet.google.com/aaa-aaaa-a' + String.fromCharCode(97 + (i % 26)) + String.fromCharCode(97 + Math.floor(i / 26)))).length, 20);
});

test('starting an In groups part shows what the rooms are for; sending people is the host’s press', () => {
  assert.deepEqual(P.messages({ kind: 'groups', minutes: 5, prompt: 'Find one surprise' }), [{ t: 'card', body: 'Find one surprise' }]);
  assert.deepEqual(P.messages({ kind: 'groups', minutes: 5 }), []);
});

test('a cohort’s In groups part exports as an In groups part, not a card', () => {
  const out = P.fromScenes([{ id: 'r', kind: 'rooms', title: 'Trios', minutes: 12, config: { prompt: 'Each shows their app' } }], {}, []);
  assert.deepEqual(out.filter((p) => p.kind === 'groups'), [{ kind: 'groups', title: 'Trios', minutes: 12, prompt: 'Each shows their app' }]);
  assert.equal(out.filter((p) => p.kind === 'card').length, 0);
  const [r] = P.fromScenes([{ id: 'r', kind: 'rooms', title: 'Trios', minutes: 12, config: { groups: 4 } }], {}, []);
  assert.equal(r.rooms, 4);
});

test('an In groups part keeps its number of rooms, two to twenty, and needs no links', () => {
  assert.deepEqual(P.clean([{ kind: 'groups', title: 'Pairs', minutes: 10, rooms: '3' }]), [{ kind: 'groups', title: 'Pairs', minutes: 10, rooms: 3 }]);
  assert.deepEqual(P.clean([{ kind: 'groups', title: 'Pairs', minutes: 10, rooms: 1 }]), [{ kind: 'groups', title: 'Pairs', minutes: 10 }]);
  assert.deepEqual(P.clean([{ kind: 'groups', title: 'Pairs', minutes: 10, rooms: 21 }]), [{ kind: 'groups', title: 'Pairs', minutes: 10 }]);
  assert.deepEqual(P.clean([{ kind: 'groups', title: 'Pairs', minutes: 10, rooms: 'many' }]), [{ kind: 'groups', title: 'Pairs', minutes: 10 }]);
});

// Real call, December 4, 2026: the plan page still said "Your session is
// waiting in the call." after the activity ended and everyone had left.
test('callWaiting keeps the line while the call is ahead or running, and ends it when the session ends or the room empties', () => {
  const ready = { on: false, here: 0, ready: true };
  let w = P.callWaiting(null, ready);
  assert.deepEqual(w, { ran: false, came: false, done: false });
  w = P.callWaiting(w, { on: false, here: 1, ready: true });
  assert.deepEqual(w, { ran: false, came: true, done: false });
  w = P.callWaiting(w, { on: true, here: 3, ready: false });
  assert.deepEqual(w, { ran: true, came: true, done: false });
  assert.equal(P.callWaiting(w, { on: false, here: 3, ready: false }).done, true, 'the activity ended');
  assert.equal(P.callWaiting(w, { on: true, here: 0, ready: false }).done, true, 'everyone left');
  assert.equal(P.callWaiting(null, { on: false, here: 0, ready: false }).done, true, 'the wait ran out before anyone came');
  assert.equal(P.callWaiting(null, null).done, false, 'an unread answer changes nothing');
});

test('a scale keeps its length and end words, and the room asks it with them', () => {
  const s = P.session('t', [
    { kind: 'question', title: 'q', ask: 'scale', prompt: 'How clear?', points: 7, ends: ['Muddy', 'Clear'] },
    { kind: 'question', title: 'q2', ask: 'scale', prompt: 'Plain', points: 99 },
  ]);
  assert.equal(s.parts[0].points, 7);
  assert.deepEqual(s.parts[0].ends, ['Muddy', 'Clear']);
  assert.equal(s.parts[1].points, 5);
  assert.equal(s.parts[1].ends, undefined);
  assert.deepEqual(P.messages(s.parts[0], 'k'), [{ t: 'ask', kind: 'scale', prompt: 'How clear?', choices: ['Muddy', 'Clear'], points: 7 }]);
  assert.equal(P.messages(s.parts[1], 'k')[0].points, 5);
});
