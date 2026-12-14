// The moves only a room in person allows (research/inroom): Answer, talk,
// answer again; Turn to your neighbor; Look up; Your page from today. The
// rooms Worker's own rules run in node, and a room that is not in person
// reads exactly as before.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { roomsWorker, keyPair, SESSION } from './fixtures/rooms-worker-harness.mjs';
import { apply, blank, publicRoom } from '../rooms/room-logic.js';
const require = createRequire(import.meta.url);
const RL = require('../../assets/room-lib.js');
const RM = require('../../assets/room-moves-lib.js');
const MP = require('../../assets/my-page-lib.js');
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

const W = await roomsWorker();
after(() => W.stop());
let n = 0;
const nextCode = () => { const c = 'rmb-' + String.fromCharCode(97 + (n % 26)) + String.fromCharCode(97 + (Math.floor(n / 26) % 26)) + 'cd-xyz'; n++; return c; };
const secret = (s) => s.padEnd(20, 'x');
const ask = { t: 'ask', kind: 'choice', prompt: 'Which is it?', choices: ['One', 'Two', 'Three'] };

// A room in person with its leader, and phones that have joined.
async function room(names) {
  const code = nextCode();
  const { key, keyHash } = await keyPair();
  await W.readyPost(code, { session: SESSION, keyHash, inperson: true });
  const lead = await W.hello(code, { secret: secret('lead' + code), name: 'Lead', role: 'panel', key });
  await W.say(code, lead, { t: 'start', title: 'T' });
  const phones = {};
  for (const nm of names) phones[nm] = await W.hello(code, { secret: secret(nm + code), name: nm, role: 'panel' });
  return { code, lead, phones };
}
async function plainRoom(names) {
  const code = nextCode();
  const lead = await W.hello(code, { secret: secret('pl' + code), name: 'Lead', role: 'panel' });
  await W.say(code, lead, { t: 'start', title: 'T' });
  const phones = {};
  for (const nm of names) phones[nm] = await W.hello(code, { secret: secret(nm + code), name: nm, role: 'panel' });
  return { code, lead, phones };
}
const roomOf = (ws) => ws.last('room').room;

test('Answer, talk, answer again: round one is kept, round two is the same question', async () => {
  const { code, lead, phones } = await room(['Ana', 'Ben']);
  await W.say(code, lead, ask);
  W.flush(code);
  const q1 = roomOf(phones.Ana).question;
  await W.say(code, phones.Ana, { t: 'answer', id: q1.id, choice: 1 });
  await W.say(code, phones.Ben, { t: 'answer', id: q1.id, choice: 2 });
  await W.say(code, lead, { t: 'again' });
  W.flush(code);
  const r = roomOf(phones.Ana);
  assert.equal(r.question.round, 2);
  assert.equal(r.question.of, q1.id);
  assert.notEqual(r.question.id, q1.id, 'a new id, so every panel treats it as a fresh question');
  assert.equal(r.question.prompt, 'Which is it?');
  assert.equal(r.summary.total, 0, 'round two starts empty');
  assert.equal(r.first, undefined, 'round one stays hidden until round two is revealed');
  assert.equal(W.object(code).room.room.round1.id, q1.id, 'round one is kept');
  await W.say(code, phones.Ana, { t: 'answer', id: r.question.id, choice: 2 });
  await W.say(code, phones.Ben, { t: 'answer', id: r.question.id, choice: 2 });
  const mineA = phones.Ana.last('mine').mine;
  assert.deepEqual(mineA.answer, { choice: 2 });
  assert.deepEqual(mineA.first, { choice: 1 }, 'a phone is told its own first answer');
  assert.deepEqual(phones.Ben.last('mine').mine.first, { choice: 2 }, 'and only its own');
  await W.say(code, lead, { t: 'close' });
  await W.say(code, lead, { t: 'reveal', on: true });
  W.flush(code);
  const shown = roomOf(phones.Ben);
  assert.deepEqual(shown.first.summary.counts, [1, 1, 0], 'round one beside round two');
  assert.deepEqual(shown.summary.counts, [0, 2, 0]);
  const wire = JSON.stringify(phones.Ben.all('room').map((m) => m.room));
  assert.ok(!wire.includes('Ana'), 'no names in the room');
  assert.ok(!JSON.stringify(shown.first).includes('"pid"') && !/a\d/.test(JSON.stringify(shown.first)), 'counts only, no one’s answer');
});

test('Ask again refuses what it must', async () => {
  const { code, lead, phones } = await room(['Ana']);
  await W.say(code, phones.Ana, { t: 'again' });
  assert.equal(phones.Ana.last('error').text, 'Only the host can do that.', 'a phone cannot ask again');
  await W.say(code, lead, { t: 'again' });
  assert.ok(lead.last('error'), 'with no question there is nothing to ask again');
  await W.say(code, lead, ask);
  await W.say(code, lead, { t: 'again' });
  const before = lead.all('error').length;
  await W.say(code, lead, { t: 'again' });
  assert.equal(lead.all('error').length, before + 1, 'round two cannot be asked a third time');
  await W.say(code, lead, { t: 'ask', kind: 'short', prompt: 'Say it' });
  await W.say(code, lead, { t: 'again' });
  assert.match(lead.last('error').text, /no second round/, 'only questions that read as bars');
  await W.say(code, lead, ask);
  W.flush(code);
  assert.equal(roomOf(lead).question.round, undefined, 'a new question is round one again');
  assert.equal(roomOf(lead).first, undefined);
});

test('a reconnecting phone is told its first answer again', async () => {
  const { code, lead, phones } = await room(['Ana']);
  await W.say(code, lead, ask);
  W.flush(code);
  await W.say(code, phones.Ana, { t: 'answer', id: roomOf(phones.Ana).question.id, choice: 3 });
  await W.say(code, lead, { t: 'again' });
  const back = await W.hello(code, { secret: secret('Ana' + code), name: 'Ana', role: 'panel' });
  assert.deepEqual(back.last('mine').mine, { id: roomOf(back).question.id, answer: null, first: { choice: 3 } });
});

test('Look up and Turn to your neighbor: the leader’s, in a room in person', async () => {
  const { code, lead, phones } = await room(['Ana']);
  await W.say(code, lead, { t: 'lookup', on: true });
  W.flush(code);
  assert.equal(roomOf(phones.Ana).calm, true);
  assert.equal(roomOf(lead).calm, true);
  await W.say(code, lead, { t: 'lookup', on: false });
  W.flush(code);
  assert.equal(roomOf(phones.Ana).calm, undefined, 'the leader clears it');
  await W.say(code, phones.Ana, { t: 'lookup', on: true });
  assert.equal(phones.Ana.last('error').text, 'Only the host can do that.');
  await W.say(code, lead, { t: 'neighbor', prompt: 'Tell them what surprised you.', seconds: 90 });
  W.flush(code);
  const nb = roomOf(phones.Ana).neighbor;
  assert.equal(nb.prompt, 'Turn to your neighbor and Tell them what surprised you.', 'the lead-in and what the leader typed');
  const left = nb.endsAt - Date.now();
  assert.ok(left > 85000 && left <= 90000, 'a clock from the leader, here 90 seconds');
  await W.say(code, lead, { t: 'neighbor', clear: true });
  W.flush(code);
  assert.equal(roomOf(phones.Ana).neighbor, undefined);
  await W.say(code, lead, { t: 'neighbor', prompt: 'Talk.' });
  W.flush(code);
  const dflt = roomOf(phones.Ana).neighbor.endsAt - Date.now();
  assert.ok(dflt > 115000 && dflt <= 120000, 'two minutes by default');
  await W.say(code, lead, { t: 'neighbor', prompt: '   ' });
  assert.match(lead.last('error').text, /talk about/);
});

test('the same moves do nothing in a Meet or Zoom room', async () => {
  const { code, lead, phones } = await plainRoom(['Ana']);
  for (const m of [{ t: 'lookup', on: true }, { t: 'neighbor', prompt: 'Talk', seconds: 60 }, { t: 'again' }]) {
    await W.say(code, lead, ask);
    await W.say(code, lead, m);
    assert.equal(lead.last('error').text, 'That is only for a room in person.', m.t);
  }
  W.flush(code);
  const r = roomOf(phones.Ana);
  assert.equal(r.calm, undefined);
  assert.equal(r.neighbor, undefined);
  assert.equal(r.first, undefined);
  assert.equal(r.question.round, undefined);
  assert.equal(r.inperson, false);
  // The answer a phone is sent back keeps its old shape.
  await W.say(code, phones.Ana, { t: 'answer', id: r.question.id, choice: 1 });
  assert.deepEqual(phones.Ana.last('mine').mine, { id: r.question.id, answer: { choice: 1 } });
  // Negative control: the opts are what gate it, not the message.
  const rm = blank(); rm.on = true; rm.host = 'h';
  assert.ok(apply(rm, { pid: 'h' }, { t: 'lookup', on: true }, 1, {}).error);
  assert.equal(apply(rm, { pid: 'h' }, { t: 'lookup', on: true }, 1, { inperson: true }).error, undefined);
  assert.equal(publicRoom(blank(), null, 1).calm, undefined);
});

test('what a phone and the projector draw, from the room', () => {
  const base = { on: true, inperson: true, show: 'question', question: { id: 'q2', of: 'q1', round: 2, kind: 'choice', prompt: 'P', choices: ['A', 'B'], open: false, reveal: true }, summary: { total: 4, counts: [1, 3] }, first: { id: 'q1', summary: { total: 4, counts: [3, 1] } } };
  const r = RM.rounds(base);
  assert.deepEqual(r.rows.map((x) => [x.one, x.two]), [[75, 25], [25, 75]]);
  assert.equal(RM.rounds(Object.assign({}, base, { inperson: false })), null, 'not in person');
  assert.equal(RM.rounds(Object.assign({}, base, { question: Object.assign({}, base.question, { reveal: false }) })), null, 'not before reveal');
  assert.equal(RL.toView(base, { projector: true }).mode, 'rounds');
  assert.notEqual(RL.toView(Object.assign({}, base, { inperson: false }), { projector: true, addon: { stageView: () => ({ mode: 'check' }) } }).mode, 'rounds');
  const now = Date.now();
  assert.equal(RM.calm({ on: true, inperson: true, calm: true }, now).word, 'Look up');
  assert.equal(RM.calm({ on: true, inperson: false, calm: true }, now), null, 'negative control');
  const nbr = { on: true, inperson: true, neighbor: { prompt: 'Talk', endsAt: now + 125000, seconds: 120 } };
  assert.equal(RM.calm(nbr, now).text, '2:05');
  assert.equal(RM.calm(nbr, now, nbr.neighbor.endsAt), null, 'a person can leave it');
  assert.equal(RM.calm(nbr, now + 126000), null, 'it ends at zero');
  assert.equal(RM.projector(Object.assign({ calm: true }, nbr), now).mode, 'calm', 'Look up wins');
  assert.equal(RL.toView(nbr, { projector: true }).mode, 'neighbor');
  assert.equal(RM.clockText(120), '2:00');
  assert.equal(RM.clockText(-5), '0:00');
  const own = RM.ownRounds(base, { id: 'q2', answer: { choice: 2 }, first: { choice: 1 } });
  assert.deepEqual(own, [{ label: 'First answer', text: 'A' }, { label: 'Second answer', text: 'B' }]);
  assert.deepEqual(RM.ownRounds(base, { id: 'q1', answer: { choice: 1 } }), [{ label: 'First answer', text: 'A' }], 'before answering again, the first answer is still there');
});

// What a function does, read from its source, so a rule about it can fail.
function body(src, name) {
  const i = src.indexOf('function ' + name + '(');
  assert.ok(i >= 0, name + ' exists');
  let d = 0, j = src.indexOf('{', i);
  for (let k = j; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && --d === 0) return src.slice(i, k + 1); }
  throw new Error('unbalanced');
}
const QUIET = /\bsend\(|client\.|fetch\(|XMLHttpRequest|sendBeacon|WebSocket|vibrate|animation|@keyframes|navigator\./;

test('a calm phone says nothing, never vibrates, never flashes', () => {
  const src = read('assets/open-room.js');
  assert.doesNotMatch(body(src, 'drawCalm'), QUIET);
  assert.doesNotMatch(read('assets/room-moves-lib.js'), QUIET);
  const css = read('assets/site.css'), from = css.indexOf('The moves only a room in person allows');
  assert.ok(from > 0);
  assert.doesNotMatch(css.slice(from), /animation|transition|@keyframes/, 'nothing moves');
  assert.match(body(src, 'drawCalm'), /setTimeout/, 'its clock runs on this device');
  assert.match(QUIET.source, /vibrate/);
  assert.match('x.send(1)', QUIET, 'negative control: the lint sees a send');
  assert.match('navigator.vibrate(5)', QUIET, 'and a vibrate');
});

test('the leader’s controls: Ask again only in a room in person', () => {
  const src = read('assets/open-room.js');
  assert.match(src, /kind === 'question' && q && room\.inperson && q\.round !== 2/);
  assert.match(src, /send\(\{ t: 'again' \}\)/);
  assert.match(src, /if \(liveLead\(\)\) return hostLive\(pane\)/);
  assert.match(read('assets/part-card-lib.js'), /label: 'Look up'/, 'Look up is an action of the Now card');
  assert.match(body(src, 'liveTools'), /label: 'Minutes', value: 2/, 'two minutes to start with');
});

test('Your page from today: both rounds, ideas, and a workbook, as markdown', () => {
  const rec = MP.blank('abc-defg-hij');
  MP.noteTitle(rec, 'A day');
  const q1 = { id: 'q1', kind: 'choice', prompt: 'Which is it?', choices: ['One', 'Two'] };
  const q2 = { id: 'q2', of: 'q1', round: 2, kind: 'choice', prompt: 'Which is it?', choices: ['One', 'Two'] };
  assert.equal(MP.noteAnswer(rec, q1, { choice: 1 }), true);
  assert.equal(MP.noteAnswer(rec, q1, { choice: 1 }), false, 'nothing new, nothing saved');
  MP.noteAnswer(rec, q2, { choice: 2 });
  MP.noteAnswer(rec, { id: 'q3', kind: 'short', prompt: 'Why?' }, { body: 'Because it\nhelped' });
  MP.noteIdea(rec, 'What next?', 'A garden');
  MP.noteWorkbook(rec, { id: 'w1', title: 'Plan', blocks: [{ key: 'b1', type: 'text', text: 'Read this' }, { key: 'b2', type: 'free', text: 'Your goal' }, { key: 'b3', type: 'choice', text: 'Pick', choices: ['x', 'y'], multiple: false }] }, { b2: 'Learn', b3: [1] });
  const md = MP.toMarkdown(rec, '2026-12-12');
  assert.match(md, /^# Your page from today/);
  assert.match(md, /### Which is it\?\n\n- First answer: One\n- Second answer: Two/);
  assert.match(md, /### Why\?\n\n- Because it\nhelped/);
  assert.match(md, /- A garden/);
  assert.match(md, /\*\*Your goal\*\*\n\n> Learn/);
  assert.match(md, /> y/);
  assert.equal(MP.toMarkdown(MP.blank('x'), 'd').includes('Nothing was recorded on this device.'), true);
  assert.equal(MP.isEmpty(MP.blank('x')), true);
  assert.equal(MP.isEmpty(rec), false);
  const store = new Map();
  const st = { getItem: (k) => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, v) };
  MP.save(st, rec);
  assert.equal(MP.load(st, 'abc-defg-hij').ideas[0].text, 'A garden');
  assert.equal(MP.load(st, 'other-room').questions.length, 0, 'one room’s page holds nothing of another’s');
});

test('Your page keeps only what this person did, and sends nothing', () => {
  const src = read('assets/open-room.js'), keep = body(src, 'keepPage') + body(src, 'keepIdea') + body(src, 'giveMyPage') + body(src, 'pageRow');
  assert.doesNotMatch(keep, /room\.(notes|people|answers|groups)|words\b|works\b|hostR\b/, 'nothing that is anyone else’s');
  assert.doesNotMatch(keep, /\bsend\(|client\.|fetch\(|XMLHttpRequest|sendBeacon|WebSocket|mailto:/);
  assert.match(keep, /mine\.first/);
  const lib = read('assets/my-page-lib.js');
  assert.doesNotMatch(lib, /\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|mailto:|\bemail\b|type="email"/i);
  for (const f of ['room/index.html', 'addon/index.html']) assert.doesNotMatch(read(f), /type="email"|name="email"/, f);
  assert.match('fetch(url)', /\bfetch\(/, 'negative control');
  assert.match(body(src, 'keepPage'), /isHost\(\)\) return/, 'the leader’s own page is not made from the room');
});

test('Your page from today is handed over by a download, or opened to share', () => {
  const made = [];
  function env(canDownload, opens) {
    const log = { clicks: 0, opened: null, revoked: 0 };
    const a = { style: {}, click() { log.clicks++; } };
    if (canDownload) a.download = '';
    return {
      log,
      env: {
        document: { createElement: () => a, body: { appendChild() {}, removeChild() {} } },
        URL: { createObjectURL: (b) => { made.push(b); return 'blob:x' + made.length; }, revokeObjectURL() { log.revoked++; } },
        Blob: class { constructor(parts, o) { this.text = parts.join(''); this.type = o.type; } },
        open: (u) => { log.opened = u; return opens ? {} : null; },
        later: (f) => f()
      },
      a
    };
  }
  const d = env(true, true);
  assert.deepEqual(MP.give(d.env, '# hi', 'my-page-2026-12-12.md'), { how: 'download' });
  assert.equal(d.a.download, 'my-page-2026-12-12.md');
  assert.equal(d.a.href, 'blob:x1');
  assert.equal(d.log.clicks, 1);
  assert.match(made[0].type, /^text\/markdown/);
  assert.equal(d.log.revoked, 1);
  const t = env(false, true);
  assert.equal(MP.give(t.env, '# hi', 'f.md').how, 'tab', 'where an anchor cannot download, the text opens in a tab');
  assert.match(made[1].type, /^text\/plain/);
  assert.equal(t.log.clicks, 0);
  assert.equal(MP.give(env(false, false).env, '# hi', 'f.md').how, 'blocked');
  assert.equal(MP.fileName('2026-12-12'), 'my-page-2026-12-12.md');
});

test('the pages load the new libraries, ahead of what uses them', () => {
  for (const [f, uses] of [['room/index.html', 'open-room.js'], ['addon/index.html', 'open-room.js'], ['stage/index.html', 'room-lib.js'], ['addon/stage/index.html', 'room-lib.js']]) {
    const h = read(f), at = (x) => h.indexOf('/assets/' + x);
    assert.ok(at('room-moves-lib.js') > 0 && at('room-moves-lib.js') < at(uses), f);
  }
  for (const f of ['room/index.html', 'addon/index.html']) assert.ok(read(f).indexOf('my-page-lib.js') > 0, f);
  for (const f of ['stage/index.html', 'addon/stage/index.html']) for (const m of ['rounds', 'calm', 'neighbor']) assert.match(read(f), new RegExp('data-view="' + m + '"'), f + ' ' + m);
});
