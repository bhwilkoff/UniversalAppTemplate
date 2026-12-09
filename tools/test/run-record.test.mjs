// A Drive session's run record (ADDON-DESIGN.md, Open rooms, rule 16;
// PLAN-DESIGN.md, The file): what the host's panel folds out of the room, how
// often it writes it into the .humanshaped file, the final keep, the choice,
// the near-limit warning, the copy, and Past runs in the plan editor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fakeDrive } from './fixtures/fake-drive.mjs';
const req = createRequire(import.meta.url);
const RR = req('../../assets/run-record.js');
const { MyDrive: D } = req('../../assets/my-drive.js');
const Runs = req('../../assets/session-runs.js');
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

const T0 = Date.parse('2026-12-04T15:00:00Z');
const MIN = 60000;
const KIND = 'human-shaped-session';
const file = (more = {}) => ({ kind: KIND, version: 1, title: 'A', length: 60, about: { outcomes: [], before: '', notes: '' }, parts: [{ id: 'a', kind: 'card', title: 'Card', body: 'x' }], ...more });
function drive(start = file()) { const d = fakeDrive(start); globalThis.fetch = d.fetch; Runs.forget(); return d; }
const people = (n) => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'Person ' + i }));
const room = (o = {}) => ({ on: true, title: 'Fractions', people: people(3), question: null, summary: null, notes: [], board: '', breakout: null, ...o });

test('the record keeps each room’s answer, the question it answers, and every message both ways (B2 to B4)', () => {
  const rec = RR.start({ title: 'Fractions', at: T0 });
  const bk = { at: T0 + MIN, endsAt: T0 + 11 * MIN, question: { prompt: 'Which price first?', kind: 'choice', by: 'room' },
    rooms: [{ name: 'Room 1', names: ['Ada'], answer: { a: { choice: 2 }, at: T0 + 3 * MIN } }, { name: 'Room 2', names: ['Ben'], each: [{ choice: 1 }] }] };
  const hostR = { help: [], threads: [[{ from: 'room', name: 'Ada', body: 'Five more?', at: T0 + 2 * MIN }, { from: 'leader', name: 'Lee', body: 'Yes', at: T0 + 3 * MIN }], []] };
  RR.observe(rec, { room: room({ people: [], breakout: bk }), rooms: hostR }, T0 + 4 * MIN);
  const run = RR.out(rec);
  assert.deepEqual(run.rooms[0].question, { prompt: 'Which price first?', kind: 'choice', by: 'room' });
  assert.deepEqual(run.rooms[0].rooms[0].answer, { choice: 2 });
  assert.deepEqual(run.rooms[0].rooms[1].each, [{ choice: 1 }]);
  assert.deepEqual(run.rooms[0].rooms[0].messages, [{ m: 2, from: 'room', text: 'Five more?', by: 0 }, { m: 3, from: 'leader', text: 'Yes', by: run.names.indexOf('Lee') }]);
});

test('the record: names once, presence as minute ranges, parts, questions, votes, breakouts, help, and work', () => {
  const rec = RR.start({ title: 'Fractions', at: T0 });
  const r1 = room({ people: [{ id: 'a', name: 'Ada' }, { id: 'b', name: 'Ben' }, { id: 'c', name: '' }] });
  for (let m = 0; m < 5; m++) RR.observe(rec, { room: r1, part: { i: 0, title: 'Welcome', kind: 'talk' } }, T0 + m * MIN + 5000);
  // Ben leaves for minutes 5 to 9 and comes back.
  for (let m = 5; m < 10; m++) RR.observe(rec, { room: room({ people: [{ id: 'a', name: 'Ada' }] }), part: { i: 1, title: 'Ask', kind: 'question' } }, T0 + m * MIN);
  const q = { id: 'q1', kind: 'choice', prompt: 'Which is bigger?', choices: ['1/2', '1/3'], reveal: false, open: true };
  RR.observe(rec, { room: room({ people: [{ id: 'a', name: 'Ada' }, { id: 'b2', name: 'Ben' }], question: q, summary: { total: 2, counts: [2, 0] } }) }, T0 + 10 * MIN);
  const q2 = { id: 'q2', kind: 'short', prompt: 'Why?', choices: null };
  RR.observe(rec, { room: room({ people: [], question: q2, summary: { total: 2 } }), words: { id: 'q2', words: ['Halves are bigger', 'More pieces'] } }, T0 + 11 * MIN);
  RR.observe(rec, { room: room({ people: [], board: 'Ideas for the fair', notes: [{ id: 'n1', name: 'Ada', text: 'A bake sale', votes: ['b', 'c'] }, { id: 'n2', name: '', text: 'Raffle', votes: [] }] }) }, T0 + 12 * MIN);
  const bk = { at: T0 + 13 * MIN, endsAt: T0 + 23 * MIN, rooms: [{ name: 'Room 1', prompt: 'Plan it', names: ['Ada'], mark: { text: 'https://example.com/plan' } }, { name: 'Room 2', names: ['Ben'], mark: null }] };
  RR.observe(rec, { room: room({ people: [], breakout: bk }), rooms: { help: [{ room: 1, name: 'Ben', at: T0 + 15 * MIN }] }, works: { works: [{ id: 'w', name: 'Ada', url: 'https://ada.example' }] } }, T0 + 16 * MIN);

  const run = RR.out(rec);
  assert.deepEqual(run.names, ['Ada', 'Ben'], 'typed names, once each; no name is not a person');
  assert.deepEqual(run.here[0], [[0, 10]]);
  assert.deepEqual(run.here[1], [[0, 4], [10, 10]]);
  assert.deepEqual(run.parts.map((p) => [p.m, p.i, p.title]), [[0, 0, 'Welcome'], [5, 1, 'Ask']]);
  assert.deepEqual(run.asks[0], { m: 10, kind: 'choice', prompt: 'Which is bigger?', choices: ['1/2', '1/3'], total: 2, counts: [2, 0] });
  assert.deepEqual(run.asks[1].answers, ['Halves are bigger', 'More pieces'], 'answers as the room showed them, with no names');
  assert.deepEqual(run.boards, [{ m: 12, prompt: 'Ideas for the fair', ideas: [{ text: 'A bake sale', votes: 2, by: 0 }, { text: 'Raffle', votes: 0 }] }]);
  assert.equal(run.rooms[0].minutes, 3, 'the rooms so far');
  assert.deepEqual(run.rooms[0].rooms, [{ name: 'Room 1', prompt: 'Plan it', people: [0], mark: 'https://example.com/plan' }, { name: 'Room 2', people: [1] }]);
  assert.deepEqual(run.rooms[0].help, [{ room: 1, m: 15, by: 1 }]);
  assert.deepEqual(run.works, [{ m: 16, url: 'https://ada.example', by: 0 }]);
  const s = JSON.stringify(run);
  assert.doesNotMatch(s, /audio|transcript|talk_?time|spoke/i, 'no audio, words spoken, or talk time');
  assert.equal('id' in run.asks[0], false, 'the panel\'s own keys stay out of the file');
});

test('a full hour with thirty people stays under 100 KB, and an extreme one is cut to fit', () => {
  const rec = RR.start({ title: 'Big', at: T0 });
  const crowd = people(30);
  for (let m = 0; m < 60; m++) {
    const here = crowd.filter((p, i) => (m + i) % 7 !== 0);
    const k = Math.floor(m / 3);
    const q = { id: 'q' + k, kind: k % 2 ? 'short' : 'choice', prompt: 'Question ' + k + ' about something worth a full sentence?', choices: k % 2 ? null : ['One', 'Two', 'Three', 'Four'] };
    const words = k % 2 ? { id: q.id, words: here.map((p) => 'An answer of a sentence or two from ' + p.name + ', which says a little more than a word.') } : null;
    RR.observe(rec, { room: room({ people: here, question: q, summary: { total: here.length, counts: k % 2 ? undefined : [9, 8, 7, 6] }, board: 'Board ' + Math.floor(m / 20), notes: crowd.slice(0, 20).map((p, i) => ({ id: 'n' + i, name: p.name, text: 'An idea from ' + p.name, votes: ['a', 'b'] })) }), words, part: { i: Math.floor(m / 6), title: 'Part ' + Math.floor(m / 6), kind: 'talk' } }, T0 + m * MIN);
  }
  RR.finish(rec, T0 + 60 * MIN);
  const size = JSON.stringify(RR.out(rec)).length;
  assert.ok(size < 100000, 'a full hour is ' + size + ' bytes');
  assert.equal(RR.out(rec).asks.length, 20);

  // Marks and long answers past the limit are cut, marks first.
  const big = RR.start({ title: 'Huge', at: T0 });
  const stroke = Array.from({ length: 200 }, (_, i) => [i / 200, 0.5]);
  for (let k = 0; k < 6; k++) RR.observe(big, { room: room({ question: { id: 'm' + k, kind: 'mark', prompt: 'Mark it' }, summary: { total: 30 } }), words: { id: 'm' + k, marks: Array.from({ length: 40 }, () => ({ pts: stroke })) } }, T0 + k * MIN);
  assert.ok(JSON.stringify(big).length > 100000, 'the test run really is over the limit');
  const cut = RR.out(big);
  assert.ok(JSON.stringify(cut).length <= RR.LIMIT);
  assert.equal(cut.asks[0].marksLeft, 40);
});

test('writes about once a minute, only when something changed', async () => {
  const writes = [];
  const k = RR.keeper({ write: async (run, opts) => { writes.push({ run, opts }); } });
  const rec = RR.start({ title: 'A', at: T0 });
  RR.observe(rec, { room: room({ people: [{ id: 'a', name: 'Ada' }] }) }, T0 + 1000);
  assert.equal(k.tick(rec, T0 + 30000), null, 'not before a minute');
  await k.tick(rec, T0 + MIN);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].opts.keep, false);
  rec.parts.push({ m: 1, i: 0, title: 'x', kind: 'talk' });
  assert.equal(k.tick(rec, T0 + MIN + 40000), null, 'changed, but too soon');
  await k.tick(rec, T0 + 2 * MIN);
  assert.equal(writes.length, 2, 'changed, a minute on: written');
  assert.equal(k.tick(rec, T0 + 3 * MIN), null, 'unchanged a minute later: no write');
  assert.equal(k.tick(rec, T0 + 10 * MIN), null);
  assert.equal(writes.length, 2);
});

test('the end writes once more and keeps that revision forever', async () => {
  const d = drive();
  const rec = RR.start({ title: 'A', at: T0 });
  const t = RR.target({ drive: D, runs: Runs, token: () => 'tok', file: 'f1' });
  const k = RR.keeper({ write: t.write });
  RR.observe(rec, { room: room() }, T0 + 1000);
  await k.tick(rec, T0 + MIN);
  assert.equal(d.head.keep, false, 'an ordinary save is not kept');
  await k.finish(rec, T0 + 45 * MIN);
  assert.equal(d.head.keep, true, 'the final save is kept forever');
  assert.equal(d.file.runs.length, 1);
  assert.equal(d.file.runs[0].endedAt, '2026-12-04T15:45:00.000Z');
  assert.deepEqual(d.file.runs[0].names, ['Person 0', 'Person 1', 'Person 2']);
  assert.equal(d.file.parts[0].body, 'x', 'the plan is untouched');
  assert.equal(t.kept, 1, 'the kept revisions are counted after the final save');
});

test('with the choice off, nothing is written and the lobby line is hidden', async () => {
  const d = drive();
  const rec = RR.start({ title: 'A', at: T0 });
  const t = RR.target({ drive: D, runs: Runs, token: () => 'tok', file: 'f1' });
  const k = RR.keeper({ write: t.write, on: false });
  RR.observe(rec, { room: room() }, T0 + 1000);
  assert.equal(k.tick(rec, T0 + 5 * MIN), null);
  assert.equal(k.finish(rec, T0 + 10 * MIN), null);
  k.set(true);
  assert.ok(k.tick(rec, T0 + 11 * MIN), 'on again, it writes');
  await new Promise((r) => setTimeout(r, 0));
  // The relay tells everyone only while it is on.
  const L = await import('../rooms/room-logic.js');
  const rm = L.blank(), host = { pid: 'h', name: 'Host', isHere: () => true };
  L.apply(rm, host, { t: 'start', title: 'A', keeps: true }, T0);
  assert.equal(L.publicRoom(rm).keeps, true);
  L.apply(rm, host, { t: 'keeps', on: false }, T0);
  assert.equal(L.publicRoom(rm).keeps, false);
  assert.ok(L.apply(rm, { pid: 'g', name: 'Guest' }, { t: 'keeps', on: true }, T0).error, 'only the host says so');
  const panel = read('assets/open-room.js');
  assert.match(panel, /if \(room\.keeps\)[^\n]*W\.keepsLine/, 'the guest\'s line shows only while keeps is on');
  assert.match(read('assets/addon-stage.js'), /\[data-rw-keeps\]'\)\.hidden = !view\.keeps/);
  assert.equal(req('../../assets/panel-words.js').WORDS.open.keepsLine, 'The leader keeps this session’s answers in their Google Drive.');
  assert.ok(d.saves.length >= 0);
});

// Real check, December 4, 2026 (screenshot 05): the host turned the record
// off, and a guest's panel kept the line, because a guest's redraw key held
// only the host's keeper state (null for a guest), never room.keeps.
test('turning the record off redraws guests\' panels and the stage welcome', () => {
  const src = read('assets/open-room.js');
  const key = src.match(/function drawNow\(\)[\s\S]*?var key = JSON\.stringify\(\[([^\n]*)\]\);/);
  assert.ok(key, 'drawNow has a redraw key');
  assert.match(key[1], /(^|[ ,])room\.keeps([,\]]|$)/, 'the redraw key follows room.keeps');
  // The stage draws its welcome again from every room message.
  const R = req('../../assets/room-lib.js');
  const st = (keeps) => ({ on: true, title: 'A', hostName: 'Host', show: null, keeps });
  assert.equal(R.toView(st(true), {}).keeps, true);
  assert.equal(R.toView(st(false), {}).keeps, false);
  const stage = read('assets/addon-stage.js');
  assert.match(stage, /function roomDraw\(\) \{\s*if \(!roomState\) return;[\s\S]{0,600}RL\.toView\(roomState[\s\S]{0,200}show\('ready'\); draw\(\);/, 'every room state draws the stage again, with no key to skip it');
});

// Real check, December 4, 2026: with the record on, the end said "Yes, end it
// and erase everything", which is false: the record stays in the file.
test('the end says what is kept: the record in the Drive file, or nothing', () => {
  const PW = req('../../assets/panel-words.js').words('open');
  const PC = req('../../assets/panel-controls.js');
  assert.equal(PW.endKeep, 'Yes, end it and keep the record');
  assert.match(PW.endKeepLine, /record stays in your Drive file/);
  assert.equal(PW.endErase, 'Yes, end it and erase everything');
  assert.match(PW.endEraseLine, /nothing from it is kept/);
  for (const w of [PW.endKeep, PW.endErase]) assert.ok(PC.iconFor(w), w + ' has its icon');
  const src = read('assets/open-room.js');
  assert.doesNotMatch(src, /'Yes, end it and erase everything'/, 'the words come from PanelWords');
  // Kept only while the choice is on and Drive is connected: without a
  // token the record waits in the panel and is lost at the end.
  assert.match(src, /function keepsRecord\(\) \{ return !!\(rk && rk\.keeper\.on\(\) && window\.MyDrive\.held\(\)\); \}/);
  assert.match(src, /var kept = keepsRecord\(\);[\s\S]{0,300}W\.endKeepLine : W\.endEraseLine[\s\S]{0,200}btn\(confirmEnd \? \(kept \? W\.endKeep : W\.endErase\) : 'End the session', 'outline'/);
  // The People pane is drawn again when the choice changes, so the words follow it.
  assert.match(src, /function setKeep\(on\) \{[\s\S]{0,300}if \(confirmEnd\) drawPeople\(\);/);
});

test('from 180 kept revisions the panel warns', async () => {
  assert.equal(RR.nearLimit(179), false);
  assert.equal(RR.nearLimit(180), true);
  assert.equal(RR.nearLimit(null), false);
  const d = drive();
  for (let i = 0; i < 180; i++) { d.write(file()); d.head.keep = true; }
  const t = RR.target({ drive: D, runs: Runs, token: () => 'tok', file: 'f1' });
  await t.count();
  assert.equal(t.kept, 180);
  assert.equal(RR.nearLimit(t.kept), true);
  assert.match(read('assets/open-room.js'), /RR\.nearLimit\(t\.kept\)[\s\S]{0,400}Make a copy to keep saving/);
});

test('Make a copy to keep saving switches the run to the copy', async () => {
  const d = drive();
  const rec = RR.start({ title: 'A', at: T0 });
  RR.observe(rec, { room: room() }, T0 + 1000);
  const t = RR.target({ drive: D, runs: Runs, token: () => 'tok', file: 'f1' });
  await t.write(RR.out(rec), { keep: false });
  t.kept = 190;
  const f = await t.copy(RR.out(rec));
  assert.equal(f.id, 'copy1');
  assert.equal(d.copies[0].from, 'f1');
  assert.equal(t.file, 'copy1');
  assert.equal(t.kept, 0);
  const patches = d.calls.filter((c) => c.method === 'PATCH' && /upload/.test(c.path));
  assert.match(patches.at(-1).path, /\/copy1$/, 'the next write goes to the copy');
  await t.write(RR.out(rec), { keep: true });
  assert.match(d.calls.filter((c) => c.method === 'PATCH' && /upload/.test(c.path)).at(-1).path, /\/copy1$/);
});

test('no token: nothing is written and the host is asked to connect', async () => {
  drive();
  const t = RR.target({ drive: D, runs: Runs, token: () => null, file: 'f1' });
  const e = await t.write({ id: 'r' }, {}).then(() => null, (x) => x);
  assert.ok(e && e.noToken);
  assert.equal(t.error, null, 'not shown as an error; the panel offers Connect');
});

test('Past runs: newest first, with date, length, people, and a summary', () => {
  const runs = [
    { id: 'a', startedAt: '2026-12-01T15:00:00Z', endedAt: '2026-12-01T15:52:00Z', names: ['Ada', 'Ben'], asks: [{}, {}], boards: [{ ideas: [{}, {}] }, { ideas: [] }], rooms: [{ rooms: [{}, {}, {}] }] },
    { id: 'b', startedAt: '2026-12-03T15:00:00Z', updatedAt: '2026-12-03T15:10:00Z', names: ['Ada'], asks: [{}] },
    { nope: true }
  ];
  const rows = RR.pastRuns(runs);
  assert.deepEqual(rows.map((r) => r.id), ['b', 'a']);
  assert.equal(rows[1].minutes, 52);
  assert.equal(rows[1].people, 2);
  assert.equal(rows[1].line, '2 questions, 2 ideas proposed, 3 breakout rooms');
  assert.equal(rows[0].ended, false);
  assert.equal(rows[0].minutes, 10);
  assert.match(rows[1].date, /Dec 1, 2026/);
  const plan = read('assets/plan.js');
  assert.match(plan, /RR\.pastRuns\(extra\.runs\)/, 'the editor lists the file\'s runs');
  assert.match(plan, /'Past runs'/);
  assert.match(read('plan/index.html'), /run-record\.js\?v=\w+/);
});

// Real check, December 4, 2026 (screenshot 04): a run still going looked
// finished, and its row said "1 question" where rule 16 says what was asked.
test('Past runs: a run with no end is running now, or says no end was saved', () => {
  const now = Date.parse('2026-12-04T15:20:00Z');
  const rows = RR.pastRuns([
    { id: 'live', startedAt: '2026-12-04T15:00:00Z', updatedAt: '2026-12-04T15:10:00Z', names: ['Ada'] },
    { id: 'old', startedAt: '2026-12-01T15:00:00Z', updatedAt: '2026-12-01T15:30:00Z', names: ['Ada'] },
    { id: 'done', startedAt: '2026-11-30T15:00:00Z', endedAt: '2026-11-30T15:40:00Z', names: ['Ada'] }
  ], now);
  assert.deepEqual(rows.map((r) => [r.id, r.state]), [['live', 'running'], ['old', 'unfinished'], ['done', 'ended']]);
  assert.equal(rows[0].status, 'Running now');
  assert.equal(rows[1].status, 'No end saved');
  assert.equal(rows[2].status, '');
  const plan = read('assets/plan.js');
  assert.match(plan, /r\.status/, 'the editor shows a run\'s state');
});

test('Past runs: the row shows what was asked, the first one or two in their words', () => {
  const one = RR.summary({ id: 'a', startedAt: '2026-12-04T15:00:00Z', endedAt: '2026-12-04T15:30:00Z', asks: [{ prompt: 'Which is bigger?' }] });
  assert.equal(one.asked, '“Which is bigger?”');
  assert.doesNotMatch(one.line, /question/);
  const two = RR.summary({ id: 'b', startedAt: '2026-12-04T15:00:00Z', asks: [{ prompt: 'Which is bigger?' }, { prompt: 'Why?' }] });
  assert.equal(two.asked, '“Which is bigger?” and “Why?”');
  const long = 'What would you change first if you had to build this whole thing again from the very start?';
  const four = RR.summary({ id: 'c', startedAt: '2026-12-04T15:00:00Z', asks: [{ prompt: long }, { prompt: 'Why?' }, { prompt: 'How?' }, { prompt: 'When?' }], boards: [{ ideas: [{}] }] });
  assert.match(four.asked, /^“What would you change first[^”]*…”, “Why\?”, and 2 more$/);
  assert.ok(four.asked.length < 100, 'shortened');
  assert.equal(four.line, '1 idea proposed');
  const plan = read('assets/plan.js');
  assert.match(plan, /r\.asked/, 'the editor shows what was asked');
});
