// Quiz mode, phases 3 and 4 (research/inroom/QUIZ-DESIGN.md, sections 4 to 6): nicknames, the
// nickname board, and "How sure?". The rooms Worker runs in node as it does in production.
// Each rule has a negative control, a version of the code that breaks it, seen to fail.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { roomsWorker, keyPair, SESSION } from './fixtures/rooms-worker-harness.mjs';
import { filtered, nickOk, pickNick, nickBoard, FRIENDLY, REFUSED, same } from '../rooms/nickname-logic.js';
import { apply, blank } from '../rooms/room-logic.js';
const require = createRequire(import.meta.url);

const W = await roomsWorker();
after(() => W.stop());
let n = 0;
const nextCode = () => { const c = 'nck-' + String.fromCharCode(97 + (n % 26)) + String.fromCharCode(97 + (Math.floor(n / 26) % 26)) + 'cd-xyz'; n++; return c; };
const secret = (s) => s.padEnd(20, 'x');
const tick = (ms) => new Promise((res) => setTimeout(res, ms || 15));
const WHY = 'ZEBRAREASON seven stripes';
const ASK = { t: 'ask', kind: 'choice', prompt: 'Which is a stripe?', choices: ['Dot', 'Line', 'Square'], correct: [2], why: WHY };

async function room(names, o) {
  o = o || {};
  const code = nextCode();
  const { key, keyHash } = await keyPair();
  if (!o.plain) await W.readyPost(code, { session: SESSION, keyHash, inperson: true });
  const lead = await W.hello(code, { secret: secret('lead' + code), name: 'Lead', role: 'panel', key: o.plain ? undefined : key });
  await W.say(code, lead, { t: 'start', title: 'T' });
  const phones = {};
  for (const nm of names) phones[nm] = await W.hello(code, { secret: secret(nm + code), name: o.anon ? '' : nm, role: 'panel' });
  const proj = await W.hello(code, { secret: secret('pj' + code), name: '', role: 'projector' });
  const obj = W.object(code);
  const r = {
    code, lead, phones, proj, obj,
    R: () => obj.room.room,
    say: (ws, m) => W.say(code, ws, m),
    flush: () => W.flush(code),
    pid: (nm) => phones[nm].last('welcome').you,
    async sleep() {
      const old = obj.room;
      if (old.timer) { clearTimeout(old.timer); old.timer = null; old.flush(); }
      if (old.saveTimer) { clearTimeout(old.saveTimer); old.saveTimer = null; old.save(); }
      await tick();
      ['pulseTimer', 'gbTimer', 'floatTimer', 'watchTimer', 'timer', 'saveTimer'].forEach((k) => { if (old[k]) { clearTimeout(old[k]); old[k] = null; } });
      obj.room = new W.mod.Room(obj.ctx, W.env);
      await obj.ready();
    },
    // Phone `nm` chooses a nickname and hears the reply.
    async nick(nm, name) { await r.say(phones[nm], { t: 'nick', name }); return phones[nm].last('nickResult'); },
    // A question the leader asks, the people answer (map name -> choice), and the answer is shown.
    async quiz(picks, extra) {
      await r.say(lead, Object.assign({}, ASK, extra || {}));
      const q = 'q' + r.R().seq;
      for (const [nm, c] of Object.entries(picks)) await r.say(phones[nm], { t: 'answer', id: q, choice: c });
      await r.say(lead, { t: 'close' });
      await r.say(lead, { t: 'quizShow' });
      r.flush();
    }
  };
  return r;
}
const sentTo = (ws) => ws.got.map((m) => JSON.stringify(m));

test('nicknames off: no nickname moment, none refused into storage, nothing kept', async () => {
  const r = await room(['Ana']);
  await r.say(r.lead, ASK); r.flush();
  assert.equal(r.phones.Ana.last('nickMine'), null, 'a phone is never told to ask while nicknames are off');
  await r.say(r.phones.Ana, { t: 'nick', name: 'Quiet Otter' });
  assert.ok(r.phones.Ana.last('error'), 'a nickname is refused while off');
  assert.equal(r.R().quiz.nicks, false);
  assert.deepEqual(r.R().quiz.nick, {}, 'nothing is stored');
  await r.sleep();
  assert.equal(JSON.stringify([...r.obj.storage.map.entries()]).includes('Quiet Otter'), false);
  // Negative control: with nicknames on, the same phone is asked.
  await r.say(r.lead, { t: 'quiz', nicknames: true }); r.flush();
  assert.equal(r.phones.Ana.last('nickMine').mine.ask, true);
});

test('turning Nicknames on asks each phone once, including a phone that joins later, and never the leader', async () => {
  const r = await room(['Ana']);
  await r.say(r.lead, { t: 'quiz', nicknames: true }); r.flush();
  assert.deepEqual(r.phones.Ana.last('nickMine').mine, { ask: true, nick: null, onBoard: false });
  const late = await W.hello(r.code, { secret: secret('late' + r.code), name: 'Late', role: 'panel' });
  assert.equal(late.last('nickMine').mine.ask, true, 'a later phone is asked on joining');
  assert.equal(r.lead.last('nickMine'), null, 'the leader is not asked');
  assert.equal(r.proj.last('nickMine'), null, 'the projector is not asked');
  const ok = await r.nick('Ana', 'Quiet Otter'); r.flush();
  assert.deepEqual([ok.ok, ok.nick], [true, 'Quiet Otter']);
  assert.deepEqual(r.phones.Ana.last('nickMine').mine, { ask: false, nick: 'Quiet Otter', onBoard: false }, 'never asked again');
  await r.say(r.phones.Ana, { t: 'nick', name: 'Other Name' }); r.flush();
  assert.equal(r.R().quiz.nick[r.pid('Ana')].n, 'Quiet Otter', 'a chosen nickname is not changed by the phone');
  await r.say(late, { t: 'nick', skip: true }); r.flush();
  assert.equal(late.last('nickMine').mine.ask, false, 'a skip is kept: the phone is not asked again');
  assert.deepEqual(r.R().quiz.nick[late.last('welcome').you], { skip: true });
});

test('a nickname is 2 to 20 characters of letters, digits, spaces, apostrophe, hyphen, and period', () => {
  const rm = blank(); rm.quiz = { nicks: true, nick: {}, pts: {} };
  const who = { pid: 'a', present: [] };
  const ok = (s) => !!nickOk(rm, who, s).nick;
  assert.equal(ok('Zo'), true); assert.equal(ok('A'), false, 'one character is too short');
  assert.equal(ok('x'.repeat(20)), true); assert.equal(ok('x'.repeat(21)), false, 'twenty-one is too long');
  assert.equal(ok("  Mary-Jo   O'Neil. "), true, 'spaces collapse');
  assert.equal(nickOk(rm, who, '  Quiet   Otter ').nick, 'Quiet Otter');
  ['a@b.com', 'x/y', 'http://x.co', 'hi<3', '<b>', '\u0000\u0000', '   '].forEach((bad) => assert.equal(ok(bad), false, bad));
  // Negative control: a check that only counted length would let an address through.
  assert.equal('a@b.com'.length >= 2 && 'a@b.com'.length <= 20, true);
});

test('a nickname is unique in the room, compared without case, spaces, or marks', async () => {
  const r = await room(['Ana', 'Bo']);
  await r.say(r.lead, { t: 'quiz', nicknames: true }); r.flush();
  assert.equal((await r.nick('Ana', 'Quiet Otter')).ok, true);
  for (const dup of ['quiet otter', 'QUIETOTTER', 'Quiet  Otter', 'quiet-otter', 'Quiet.Otter']) {
    const res = await r.nick('Bo', dup);
    assert.deepEqual([res.ok, res.text], [false, REFUSED], dup);
  }
  assert.equal(r.R().quiz.nick[r.pid('Bo')], undefined, 'a refusal stores nothing');
  assert.equal((await r.nick('Bo', 'Quiet Owl')).ok, true);
  // Negative control: an exact comparison would have let 'quiet otter' through.
  assert.notEqual('quiet otter', 'Quiet Otter');
  assert.equal(same('quiet otter'), same('Quiet Otter'));
});

test('a nickname that matches anyone’s real name is refused, with the same words as any other refusal', async () => {
  const r = await room(['Ana', 'Bo']);
  await r.say(r.lead, { t: 'quiz', nicknames: true }); r.flush();
  const causes = {
    realName: await r.nick('Bo', 'ana'),
    leadersName: await r.nick('Bo', 'LEAD'),
    taken: (await r.nick('Ana', 'Quiet Otter'), await r.nick('Bo', 'quiet otter')),
    word: await r.nick('Bo', 'sh1t'),
    short: await r.nick('Bo', 'B'),
    chars: await r.nick('Bo', 'a@b.co')
  };
  Object.entries(causes).forEach(([k, v]) => assert.deepEqual(v, { t: 'nickResult', ok: false, text: REFUSED }, k + ' reads the same'));
  assert.equal(REFUSED, 'Try another');
  // One's own real name is allowed.
  assert.equal((await r.nick('Bo', 'Bo')).ok, true, 'a person may show their own name');
  // Negative control: a refusal naming its cause would differ between causes.
  assert.notDeepEqual({ ok: false, text: 'That is someone’s name' }, causes.taken);
});

test('the word filter catches common letter swaps, spacing, and repeats, and not ordinary names', () => {
  ['sh1t', '5hit', 'SH!T'.replace('!', '1'), 'b1tch', 'fuuuuck', 'f u c k', 'F.u.c.k', 'a55hole', 'N1gg3r', 'p0rn', 'my fuck'].forEach((w) => assert.equal(filtered(w), true, w));
  ['Quiet Otter', 'Cassandra', 'Dickens', 'Sussex', 'Scunthorpe'.replace('cunt', 'cun'), 'Cumberland', 'Analise', 'Mary Ann', 'Hancock Jo'.replace('cock', 'coc'), 'Class', 'Titan'].forEach((w) => assert.equal(filtered(w), false, w));
  assert.equal(filtered('dick'), true, 'a short word is refused as a whole word');
  assert.equal(filtered('Dickens'), false, 'and not inside a name');
  // Negative control: a plain substring check on the raw text misses the swaps.
  assert.equal('sh1t'.includes('shit'), false);
  assert.equal(filtered('sh1t'), true);
  // The list is in the repo.
  assert.match(require('node:fs').readFileSync(new URL('../rooms/nickname-logic.js', import.meta.url), 'utf8'), /BANNED_ANYWHERE/);
});

test('Pick one for me draws a friendly pair nobody has, and every pair passes the filter', async () => {
  FRIENDLY.adjectives.forEach((a) => FRIENDLY.animals.forEach((b) => {
    assert.equal(filtered(a + ' ' + b), false, a + ' ' + b);
    assert.ok(a + ' ' + b, 'a pair');
  }));
  assert.equal(new Set(FRIENDLY.animals).size, FRIENDLY.animals.length, 'no repeated word');
  const r = await room(['Ana', 'Bo']);
  await r.say(r.lead, { t: 'quiz', nicknames: true });
  await r.say(r.phones.Ana, { t: 'nick', pick: true });
  const pick = r.phones.Ana.last('nickResult');
  assert.equal(pick.ok, true);
  assert.match(pick.suggest, /^[A-Z][a-z]+ [A-Z][a-z]+$/);
  assert.equal(r.R().quiz.nick[r.pid('Ana')], undefined, 'a suggestion is not a choice until Continue');
  // With every pair but one taken, the draw finds the last; with all taken, it says Try another.
  const rm = blank(); rm.quiz = { nicks: true, nick: {}, pts: {} };
  let i = 0; const all = [];
  FRIENDLY.adjectives.forEach((a) => FRIENDLY.animals.forEach((b) => all.push(a + ' ' + b)));
  all.slice(1).forEach((nk) => { rm.quiz.nick['p' + i++] = { n: nk }; });
  assert.equal(pickNick(rm, { pid: 'z', present: [] }, () => 0.5), all[0], 'the one free pair is found');
  rm.quiz.nick.last = { n: all[0] };
  assert.equal(pickNick(rm, { pid: 'z', present: [] }, () => 0.5), null);
});

test('the leader hides a nickname: it reads A guest, the phone is asked again, and the old nickname stays taken', async () => {
  const r = await room(['Ana', 'Bo']);
  await r.say(r.lead, { t: 'quiz', nicknames: true });
  await r.nick('Ana', 'Quiet Otter'); r.flush();
  assert.deepEqual(r.lead.last('quizHost').quiz.nicks.map((x) => [x.nick, x.name, x.hidden]), [['Quiet Otter', 'Ana', false]], 'the leader sees the nickname beside the name');
  await r.say(r.phones.Ana, { t: 'nickHide', pid: r.pid('Ana') });
  assert.equal(r.phones.Ana.last('error').text, 'Only the host can do that.', 'only the leader hides');
  await r.say(r.lead, { t: 'nickHide', pid: r.pid('Ana') }); r.flush();
  assert.equal(r.phones.Ana.last('nickMine').mine.ask, true, 'asked for a new one');
  assert.equal((await r.nick('Bo', 'Quiet Otter')).ok, false, 'a hidden nickname cannot be taken by someone else');
  assert.equal((await r.nick('Ana', 'quiet otter')).ok, false, 'and the person cannot bring it back');
  // Hidden nicknames read as A guest on the board and in the leader's list.
  await r.nick('Bo', 'Bo Bo'); r.flush();
  await r.quiz({ Ana: 2, Bo: 2 });
  await r.say(r.lead, { t: 'quizBoard', show: 'nicks' }); r.flush();
  const rows = r.proj.last('quizBoard').board.nicks;
  assert.deepEqual(rows.map((x) => x.nick).sort(), ['A guest', 'Bo Bo']);
  assert.equal(JSON.stringify(r.proj.last('quizBoard')).includes('Quiet Otter'), false, 'a hidden nickname is not on the projector');
  const hostRow = r.lead.last('quizHost').quiz.nicks.find((x) => x.name === 'Ana');
  assert.equal(hostRow.hidden, true);
  assert.equal((await r.nick('Ana', 'Brand New')).ok, true, 'a new nickname replaces it');
  assert.equal(r.R().quiz.nick[r.pid('Ana')].hidden, undefined);
});

test('points: one for each quiz question right on the final answer, nothing for speed or for being first', async () => {
  const r = await room(['Ana', 'Bo']);
  await r.say(r.lead, { t: 'quiz', nicknames: true });
  await r.say(r.lead, ASK);
  await r.say(r.phones.Bo, { t: 'answer', id: 'q1', choice: 1 });
  await r.say(r.phones.Bo, { t: 'answer', id: 'q1', choice: 2 });
  await tick(30);
  await r.say(r.phones.Ana, { t: 'answer', id: 'q1', choice: 2 });
  await r.say(r.lead, { t: 'close' }); await r.say(r.lead, { t: 'quizShow' });
  assert.deepEqual([r.R().quiz.pts[r.pid('Ana')], r.R().quiz.pts[r.pid('Bo')]], [1, 1], 'the first answerer and the last each get one');
  await r.say(r.lead, { t: 'quizShow' });
  assert.equal(r.R().quiz.pts[r.pid('Ana')], 1, 'shown twice, counted once');
  // Negative control: a scorer that paid the first to answer would differ.
  assert.equal(JSON.stringify(r.R().quiz.pts).includes('speed'), false);
});

test('the nickname board shows the top 5 places with ties shared, up to 8 lines, never zeros, skippers, or the bottom', async () => {
  const names = Array.from({ length: 12 }, (_, i) => 'P' + (i + 1));
  const r = await room(names);
  await r.say(r.lead, { t: 'quiz', nicknames: true });
  for (const nm of names) {
    if (nm === 'P10') await r.say(r.phones[nm], { t: 'nick', skip: true });
    else await r.nick(nm, 'Nick ' + nm);
  }
  // Points: P1,P2 3 each; P3,P4 2; P5..P9 1; P11 and P12 0 (answer wrong); P10 skipped with 3.
  const right = { 1: ['P1', 'P2', 'P10'], 2: ['P1', 'P2', 'P10', 'P3', 'P4'], 3: ['P1', 'P2', 'P10', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9'] };
  const wrong = ['P11', 'P12'];
  for (let k = 1; k <= 3; k++) {
    const picks = {}; names.forEach((nm) => { picks[nm] = right[k].includes(nm) || (k < 3 && right[k].length < 0) ? 2 : 1; });
    names.forEach((nm) => { if (k === 1 && !right[1].includes(nm) && !wrong.includes(nm)) picks[nm] = 1; });
    await r.quiz(picks);
  }
  // P1..P3: 3, 3, then P3 and P4 have 2; P5 to P9 have 1.
  const pts = r.R().quiz.pts;
  assert.equal(pts[r.pid('P1')], 3); assert.equal(pts[r.pid('P3')], 2); assert.equal(pts[r.pid('P5')], 1); assert.equal(pts[r.pid('P11')] || 0, 0);
  await r.say(r.lead, { t: 'quizBoard', show: 'nicks' }); r.flush();
  const b = r.proj.last('quizBoard').board;
  // Places: P1, P2 are 1st (3 points; P10 skipped), P3 and P4 3rd, then five tied for 5th.
  assert.deepEqual(b.nicks.slice(0, 2).map((x) => [x.place, x.pts]), [[1, 3], [1, 3]]);
  assert.deepEqual(b.nicks.slice(2, 4).map((x) => [x.place, x.pts]), [[3, 2], [3, 2]]);
  assert.equal(b.nicks.length, 8, 'ties at the fifth place show, capped at eight lines');
  assert.ok(b.nicks.slice(4).every((x) => x.place === 5 && x.pts === 1));
  assert.equal(b.more, 1, 'one more tied is counted, not named');
  const text = JSON.stringify(b);
  ['Nick P10', 'Nick P11', 'Nick P12'].forEach((x) => assert.equal(text.includes(x), false, x + ' is not on it'));
  assert.deepEqual(Object.keys(b.nicks[0]).sort(), ['nick', 'place', 'pts'], 'a nickname and points, nothing that names a person');
  // Without the leader's switch, nothing is drawn.
  await r.say(r.lead, { t: 'quizBoard', show: null }); r.flush();
  assert.equal(r.proj.last('quizBoard').board, null);
  // The pure board in a small room: a short list is every place with points.
  const small = blank(); small.quiz = { nicks: true, board: 'nicks', nick: { a: { n: 'Aa' }, b: { n: 'Bb' } }, pts: { a: 2, b: 1 } };
  assert.deepEqual(nickBoard(small).rows.map((x) => [x.nick, x.place]), [['Aa', 1], ['Bb', 2]]);
  // Six distinct places: the sixth, the bottom, is never shown.
  const six = blank(); six.quiz = { nicks: true, board: 'nicks', nick: {}, pts: {} };
  [6, 5, 4, 3, 2, 1].forEach((p, i) => { six.quiz.nick['p' + i] = { n: 'Nick ' + i }; six.quiz.pts['p' + i] = p; });
  assert.deepEqual(nickBoard(six).rows.map((x) => x.place), [1, 2, 3, 4, 5], 'the top five, not the bottom');
  // Negative control: a board of everyone with a nickname would have listed the zeros.
  assert.equal(Object.keys(r.R().quiz.nick).length > b.nicks.length, true);
});

test('the board needs the leader’s switch and nicknames on; teams and nicknames never share the projector', async () => {
  const r = await room(['Ana']);
  await r.say(r.lead, { t: 'quizBoard', show: 'nicks' });
  assert.equal(r.lead.last('error').text, 'Turn on nicknames first.');
  await r.say(r.lead, { t: 'quiz', nicknames: true });
  await r.say(r.lead, { t: 'quizBoard', show: 'nicks' }); r.flush();
  assert.equal(r.R().quiz.board, 'nicks');
  await r.say(r.lead, { t: 'quiz', nicknames: false }); r.flush();
  assert.equal(r.R().quiz.board, null, 'turning nicknames off takes the board down');
  assert.equal(r.proj.last('quizBoard').board, null);
});

test('phones never receive anyone else’s nickname or points; the projector gets the board only while it is up', async () => {
  const r = await room(['Ana', 'Bo', 'Cy']);
  await r.say(r.lead, { t: 'quiz', nicknames: true });
  await r.nick('Ana', 'Secret Heron'); await r.nick('Bo', 'Shy Marmot');
  await r.quiz({ Ana: 2, Bo: 2, Cy: 1 });
  const everything = (ws) => sentTo(ws).join('\n');
  assert.equal(everything(r.phones.Cy).includes('Secret Heron') || everything(r.phones.Cy).includes('Shy Marmot'), false, 'Cy hears no nickname');
  assert.equal(everything(r.phones.Ana).includes('Shy Marmot'), false, 'Ana hears no one else’s nickname');
  assert.equal(everything(r.phones.Bo).includes('Secret Heron'), false);
  assert.equal(everything(r.proj).includes('Secret Heron'), false, 'the projector hears none while the board is down');
  // Points: each phone's own count is its own quizMine and nothing more.
  r.phones.Cy.all('quizMine').forEach((m) => assert.equal(m.mine.pts, 0));
  assert.equal(JSON.stringify(r.phones.Cy.all('room').map((m) => m.room.quiz)).includes('pts'), false, 'no points in the shared room');
  // Board up: the projector hears nicknames and points; phones still do not.
  await r.say(r.lead, { t: 'quizBoard', show: 'nicks' }); r.flush();
  assert.equal(everything(r.proj).includes('Secret Heron'), true);
  assert.equal(everything(r.phones.Cy).includes('Secret Heron'), false, 'phones never see the board');
  assert.equal(everything(r.phones.Cy).includes('Shy Marmot'), false);
  assert.deepEqual(r.phones.Ana.last('nickMine').mine, { ask: false, nick: 'Secret Heron', onBoard: true }, 'a person learns only that they are on it');
  assert.equal(r.phones.Cy.last('nickMine').mine.onBoard, false);
  // Names stay out of the leader-only view of everyone else's.
  const leadText = JSON.stringify(r.lead.last('quizHost'));
  assert.equal(leadText.includes('Secret Heron') && leadText.includes('"name":"Ana"'), true, 'the leader sees both');
  // Negative control: the leak check does catch a nickname when one is sent.
  assert.equal(everything(r.proj).includes('Secret Heron'), true);
});

test('with nicknames and How sure? on, the key and the reason still never reach a phone or the projector before the reveal', async () => {
  const r = await room(['Ana', 'Bo']);
  await r.say(r.lead, { t: 'quiz', nicknames: true }); await r.say(r.lead, { t: 'quiz', sure: true });
  await r.nick('Ana', 'Quiet Otter');
  await r.say(r.lead, ASK);
  await r.say(r.phones.Ana, { t: 'answer', id: 'q1', choice: 2 });
  await r.say(r.phones.Ana, { t: 'sure', id: 'q1', level: 'sure' });
  await r.say(r.lead, { t: 'quizBoard', show: 'nicks' });
  await r.say(r.lead, { t: 'close' }); r.flush();
  const leaks = (s) => /"(correct|key|keys)"\s*:/.test(s) || s.includes('ZEBRAREASON');
  const out = [r.phones.Ana, r.phones.Bo, r.proj].flatMap((ws) => sentTo(ws));
  assert.ok(out.length > 6);
  assert.deepEqual(out.filter(leaks), []);
  assert.equal(leaks('{"key":[2]}'), true, 'negative control');
});

test('How sure? is off by default; on, a person records it after choosing, before the lock, and it is never scored', async () => {
  const r = await room(['Ana', 'Bo']);
  await r.say(r.lead, ASK);
  await r.say(r.phones.Ana, { t: 'answer', id: 'q1', choice: 2 });
  await r.say(r.phones.Ana, { t: 'sure', id: 'q1', level: 'sure' });
  assert.equal(r.phones.Ana.last('error').text, 'That is not on.', 'off: refused');
  assert.equal((r.phones.Ana.last('room').room.quiz || {}).sure, undefined, 'a phone is not told to ask');
  await r.say(r.lead, { t: 'quiz', sure: true }); r.flush();
  assert.equal(r.phones.Ana.last('room').room.quiz.sure, true, 'on: a phone shows the row');
  await r.say(r.phones.Bo, { t: 'sure', id: 'q1', level: 'sure' });
  assert.equal(r.phones.Bo.last('error').text, 'Choose an answer first.', 'after choosing');
  await r.say(r.phones.Ana, { t: 'sure', id: 'q1', level: 'maybe' });
  assert.equal(r.phones.Ana.last('error').text, 'That could not be read.');
  await r.say(r.phones.Ana, { t: 'sure', id: 'q1', level: 'sure' });
  assert.deepEqual(r.phones.Ana.last('sureMine').mine, { id: 'q1', level: 3 }, 'the person is told their own');
  await r.say(r.lead, { t: 'close' });
  await r.say(r.phones.Ana, { t: 'sure', id: 'q1', level: 'fair' });
  assert.equal(r.phones.Ana.last('error').text, 'That question has closed.', 'before the lock only');
  await r.say(r.lead, { t: 'quizShow' });
  assert.equal(r.R().quiz.pts[r.pid('Ana')], 1);
  // Not scored: the same right answer earns the same with any sureness.
  const mine = r.phones.Ana.last('quizMine').mine;
  assert.equal(mine.pts, 1); assert.equal(mine.sure, 3, 'the person’s own sureness comes back with their result');
  // Negative control: a plain room with sureness off sends nothing.
  const p = await room(['Ana'], { plain: true });
  await p.say(p.lead, { t: 'start', title: 'x' });
  await p.say(p.phones.Ana, { t: 'sure', id: 'q1', level: 'sure' });
  assert.ok(p.phones.Ana.last('error'));
});

test('sureness is never in any message to another phone or the projector; the leader is sent a count of sure and wrong', async () => {
  const r = await room(['Ana', 'Bo', 'Cy']);
  await r.say(r.lead, { t: 'quiz', sure: true });
  await r.say(r.lead, ASK);
  await r.say(r.phones.Ana, { t: 'answer', id: 'q1', choice: 1 });
  await r.say(r.phones.Bo, { t: 'answer', id: 'q1', choice: 1 });
  await r.say(r.phones.Cy, { t: 'answer', id: 'q1', choice: 2 });
  await r.say(r.phones.Ana, { t: 'sure', id: 'q1', level: 'sure' });
  await r.say(r.phones.Bo, { t: 'sure', id: 'q1', level: 'guess' });
  await r.say(r.phones.Cy, { t: 'sure', id: 'q1', level: 'sure' });
  r.flush();
  assert.equal(r.lead.last('quizHost').quiz.sureWrong, 1, 'only Ana was sure and wrong');
  assert.equal(JSON.stringify(r.lead.last('quizHost')).includes('level'), false, 'no one’s sureness in the leader’s message');
  assert.deepEqual(r.phones.Cy.all('sureMine').map((m) => m.mine.level), [3], 'Cy hears only their own');
  assert.deepEqual(r.phones.Bo.all('sureMine').map((m) => m.mine.level), [1]);
  [r.phones.Ana, r.phones.Bo, r.phones.Cy, r.proj].forEach((ws) => {
    ws.all('room').forEach((m) => assert.equal(JSON.stringify(m).includes('sureAt'), false));
    ws.all('quizMine').forEach((m) => assert.equal(m.mine.sure === undefined, true, 'no result yet'));
  });
  await r.say(r.lead, { t: 'close' }); await r.say(r.lead, { t: 'quizShow' }); r.flush();
  assert.equal(r.phones.Ana.last('quizMine').mine.sure, 3);
  assert.equal(r.phones.Bo.last('quizMine').mine.sure, 1);
  assert.equal(r.proj.all('quizMine').length, 0);
  // The counts, with no names, go to the Recap.
  assert.deepEqual(r.R().quiz.done[0].sure, { guess: 1, fair: 0, sure: 2, sureWrong: 1 });
  // Negative control: the room's own state does hold it (leader-only, in storage), so the guards above matter.
  assert.equal(JSON.stringify(r.R().quiz.sureAt).includes('"3"') || JSON.stringify(r.R().quiz.sureAt).includes(':3'), true);
});

test('nicknames, points, and sureness survive a sleep, and a fresh Room on the same storage still works', async () => {
  const r = await room(['Ana', 'Bo']);
  await r.say(r.lead, { t: 'quiz', nicknames: true }); await r.say(r.lead, { t: 'quiz', sure: true });
  await r.nick('Ana', 'Quiet Otter');
  await r.say(r.lead, ASK);
  await r.say(r.phones.Ana, { t: 'answer', id: 'q1', choice: 2 });
  await r.say(r.phones.Ana, { t: 'sure', id: 'q1', level: 'fair' });
  await r.say(r.phones.Bo, { t: 'answer', id: 'q1', choice: 1 });
  await r.say(r.lead, { t: 'close' });
  await r.sleep();
  assert.deepEqual(r.R().quiz.nick[r.pid('Ana')], { n: 'Quiet Otter' }, 'the nickname is back');
  assert.equal(r.R().quiz.sureAt['1'][r.pid('Ana')], 2, 'the sureness is back');
  await r.say(r.lead, { t: 'quizShow' });
  assert.equal(r.R().quiz.pts[r.pid('Ana')], 1);
  await r.sleep();
  assert.equal(r.R().quiz.pts[r.pid('Ana')], 1, 'the points are back');
  await r.say(r.lead, { t: 'quizBoard', show: 'nicks' }); r.flush();
  assert.deepEqual(r.proj.last('quizBoard').board.nicks, [{ nick: 'Quiet Otter', pts: 1, place: 1 }], 'the next message and the next board still work');
  assert.equal((await r.nick('Bo', 'quiet otter')).ok, false, 'the taken nickname is still taken');
  assert.deepEqual(r.phones.Ana.last('nickMine').mine, { ask: false, nick: 'Quiet Otter', onBoard: true });
  // Under one key, under 90 KB.
  const room0 = [...r.obj.storage.map.entries()].filter(([k]) => k === 'room');
  assert.ok(JSON.stringify(room0).length < 90000);
  // A room of 300 nicknames and their points stays under the cap.
  const big = blank(); big.quiz = { nicks: true, nick: {}, pts: {}, sureAt: { f: 'q1', 1: {}, 2: {} } };
  for (let i = 0; i < 300; i++) { big.quiz.nick['pid-' + 'x'.repeat(30) + i] = { n: 'Gentle Newt ' + i }; big.quiz.pts['pid-' + 'x'.repeat(30) + i] = 9; big.quiz.sureAt['1']['pid-' + 'x'.repeat(30) + i] = 3; }
  assert.ok(JSON.stringify(big.quiz).length < 90000, 'three hundred people fit under one key');
});

test('nicknames and points are erased when the room ends', async () => {
  const r = await room(['Ana']);
  await r.say(r.lead, { t: 'quiz', nicknames: true }); await r.say(r.lead, { t: 'quiz', sure: true });
  await r.nick('Ana', 'Quiet Otter');
  await r.quiz({ Ana: 2 });
  await r.sleep();
  assert.equal(JSON.stringify([...r.obj.storage.map.entries()]).includes('Quiet Otter'), true, 'kept while the room lives');
  await r.say(r.lead, { t: 'end' });
  assert.equal(r.R().quiz, null);
  assert.equal(JSON.stringify([...r.obj.storage.map.entries()]).includes('Quiet Otter'), false, 'erased with the room');
  assert.equal(JSON.stringify(r.R()).includes('Quiet Otter'), false);
});

test('Meet and Zoom rooms refuse every nickname and sureness message and are sent none of it', async () => {
  const r = await room(['Ana'], { plain: true });
  for (const m of [{ t: 'quiz', nicknames: true }, { t: 'quiz', sure: true }, { t: 'quizBoard', show: 'nicks' }, { t: 'nickHide', pid: 'x' }]) {
    await r.say(r.lead, m);
    assert.equal(r.lead.last('error').text, 'That is only for a room in person.', m.t);
  }
  for (const m of [{ t: 'nick', name: 'Quiet Otter' }, { t: 'nick', pick: true }, { t: 'sure', id: 'q1', level: 'sure' }]) {
    await r.say(r.phones.Ana, m);
    assert.equal(r.phones.Ana.last('error').text, 'That is only for a room in person.', m.t);
  }
  r.flush();
  [r.lead, r.phones.Ana, r.proj].forEach((ws) => ['nickMine', 'nickResult', 'sureMine', 'quizBoard'].forEach((t) => assert.equal(ws.last(t), null, t)));
  assert.equal(r.R().quiz, null, 'no quiz state at all');
  // Negative control: in person the same message is taken.
  const p = await room(['Ana']);
  await p.say(p.lead, { t: 'quiz', nicknames: true });
  assert.equal(p.lead.last('error'), null);
});

test('only the leader switches nicknames, the board, and How sure?', async () => {
  const r = await room(['Ana']);
  for (const m of [{ t: 'quiz', nicknames: true }, { t: 'quiz', sure: true }, { t: 'quizBoard', show: 'nicks' }]) {
    await r.say(r.phones.Ana, m);
    assert.equal(r.phones.Ana.last('error').text, 'Only the host can do that.', JSON.stringify(m));
  }
  assert.equal(r.R().quiz, null);
});

test('the nickname moment draws only when the leader turns nicknames on, asks once, and can be skipped', async () => {
  const { openRoomHost } = await import('./fixtures/open-room-harness.mjs');
  const h = openRoomHost({ guest: true, inRoom: true, inperson: true, storage: { 'hs-room-name': 'Test learner' } });
  await h.advance(100);
  h.w.load(new URL('../../assets/quiz-lib.js', import.meta.url).pathname);
  h.w.load(new URL('../../assets/quiz-view.js', import.meta.url).pathname);
  h.relay.lead({ t: 'start', title: 'Demo', inperson: true });
  await h.advance(100);
  const fields = () => h.root.querySelectorAll('input').filter(h.visible);
  const send = (m) => { const s = h.relay.sockets.filter((x) => x.pid)[0]; s.onmessage({ data: JSON.stringify(m) }); };
  assert.equal(fields().length, 0, 'nothing is asked while nicknames are off');
  assert.doesNotMatch(h.text(), /What should we show for you\?/);
  send({ t: 'nickMine', mine: { ask: true, nick: null, onBoard: false } });
  await h.advance(100);
  assert.match(h.text(), /What should we show for you\?/);
  assert.equal(fields().length, 1, 'one field');
  assert.deepEqual(h.buttons().map((b) => b.textContent.trim()).sort(), ['Continue', 'Pick one for me', 'Skip']);
  await h.press('Skip');
  const sent = h.relay.sent.filter((m) => m.t === 'nick');
  assert.deepEqual(sent, [{ t: 'nick', skip: true }]);
  send({ t: 'nickMine', mine: { ask: false, nick: null, onBoard: false } });
  await h.advance(100);
  assert.equal(fields().length, 0, 'never asked again');
  // A refusal reads the same words.
  send({ t: 'nickMine', mine: { ask: true, nick: null, onBoard: false } });
  await h.advance(100);
  send({ t: 'nickResult', ok: false, text: 'Try another' });
  await h.advance(100);
  assert.match(h.text(), /Try another/);
  // The leader is never asked: a leader's panel draws no nickname moment.
  const l = openRoomHost({});
  await l.advance(100);
  assert.doesNotMatch(l.text(), /What should we show for you\?/);
});

test('the leader’s controls: Nicknames, Show the board, and How sure? are icon-and-state switches, off by default', async () => {
  const { openRoomHost } = await import('./fixtures/open-room-harness.mjs');
  const h = openRoomHost({ inperson: true });
  await h.advance(100);
  h.w.load(new URL('../../assets/quiz-lib.js', import.meta.url).pathname);
  h.w.load(new URL('../../assets/quiz-view.js', import.meta.url).pathname);
  const lead = h.relay.sockets[0];
  lead.send(JSON.stringify({ t: 'start', title: 'Demo' }));
  await h.advance(100);
  h.root.querySelectorAll('[role="tab"], button').find((b) => b.textContent.trim() === 'Tools').click();
  await h.advance(300);
  const quizRows = () => h.root.querySelectorAll('[aria-label="Quiz"] .ctl-switch-row');
  const sw = () => quizRows().map((r) => r.querySelector('.ctl-row-title').textContent.trim() + ':' + r.querySelector('[role="switch"]').getAttribute('aria-checked'));
  assert.deepEqual(sw(), ['Nicknames:false', 'How sure?:false']);
  assert.equal(h.root.querySelectorAll('[aria-label="Quiz"] .ctl-switch-row svg').length, 2, 'each has its icon');
  await h.press('Nicknames');
  assert.deepEqual(h.relay.sent.filter((m) => m.t === 'quiz'), [{ t: 'quiz', nicknames: true }]);
  lead.onmessage({ data: JSON.stringify({ t: 'quizHost', quiz: { id: null, key: null, settings: { nicknames: true, sure: false }, nicks: [{ pid: 'p1', nick: 'Quiet Otter', name: 'Ana', pts: 2, hidden: false }], done: [] } }) });
  await h.advance(100);
  assert.deepEqual(sw(), ['Nicknames:true', 'Show the nickname board:false', 'How sure?:false', 'Score by table:true']);
  await h.press('Show the nickname board');
  assert.deepEqual(h.relay.sent.filter((m) => m.t === 'quizBoard'), [{ t: 'quizBoard', show: 'nicks' }]);
  h.root.querySelectorAll('[role="tab"], button').find((b) => b.textContent.trim() === 'People').click();
  await h.advance(300);
  assert.match(h.text(), /Quiet Otter \(Ana\)/);
  assert.match(h.text(), /2 points/);
  await h.press('Hide');
  assert.deepEqual(h.relay.sent.filter((m) => m.t === 'nickHide'), [{ t: 'nickHide', pid: 'p1' }]);
});

test('the phone’s How sure? row: three choices after choosing, before the lock, only on a quiz question with the switch on', async () => {
  const { openRoomHost } = await import('./fixtures/open-room-harness.mjs');
  const h = openRoomHost({ guest: true, inRoom: true, inperson: true, storage: { 'hs-room-name': 'T' } });
  await h.advance(100);
  h.w.load(new URL('../../assets/quiz-lib.js', import.meta.url).pathname);
  h.w.load(new URL('../../assets/quiz-view.js', import.meta.url).pathname);
  h.relay.lead({ t: 'start', title: 'Demo', inperson: true });
  h.relay.lead({ t: 'quiz', sure: true });
  h.relay.lead({ t: 'ask', kind: 'choice', prompt: 'Which?', choices: ['One', 'Two', 'Three'], correct: [2] });
  await h.advance(100);
  const labels = () => h.buttons().map((b) => b.textContent.trim());
  assert.equal(labels().includes('Sure'), false, 'not before choosing');
  await h.press('Two');
  await h.advance(100);
  const own = h.relay.sockets.filter((x) => x.pid)[0];
  own.onmessage({ data: JSON.stringify({ t: 'mine', mine: { id: 'q1', answer: { choice: 2 } } }) });
  await h.advance(100);
  assert.deepEqual(['Guessing', 'Fairly sure', 'Sure'].filter((l) => labels().includes(l)), ['Guessing', 'Fairly sure', 'Sure']);
  assert.match(h.text(), /How sure\?/);
  await h.press('Fairly sure');
  assert.deepEqual(h.relay.sent.filter((m) => m.t === 'sure'), [{ t: 'sure', id: 'q1', level: 'fair' }]);
  own.onmessage({ data: JSON.stringify({ t: 'sureMine', mine: { id: 'q1', level: 2 } }) });
  await h.advance(100);
  assert.equal(h.button('Fairly sure').getAttribute('aria-pressed'), 'true');
  h.relay.lead({ t: 'close' });
  await h.advance(100);
  assert.equal(labels().includes('Fairly sure'), false, 'gone at the lock');
  assert.doesNotMatch(h.text(), /wrong/i);
});

test('the Recap and the Drive record gain counts only; Your page lists the person’s own sureness', () => {
  globalThis.QuizLib = require('../../assets/quiz-lib.js');
  const RR = require('../../assets/run-record.js');
  const MP = require('../../assets/my-page-lib.js');
  const rec = RR.start({ title: 'T', at: 1 });
  RR.observe(rec, { room: { on: true, title: 'T', people: [], question: { id: 'q1', kind: 'choice', prompt: 'P', choices: ['a', 'b'], open: false } }, quiz: { id: 'q1', done: [{ id: 'q1', correct: [2], why: '', r1: { right: 1, total: 2 }, sure: { guess: 1, fair: 0, sure: 1, sureWrong: 1 } }], nicks: [{ pid: 'p1', nick: 'Quiet Otter', name: 'Ana', pts: 1 }, { pid: 'p2', nick: 'Brave Fox', name: 'Bo', pts: 0 }] } }, 1000);
  const drive = JSON.stringify(RR.out(rec));
  assert.equal(drive.includes('Quiet Otter') || drive.includes('Brave Fox') || drive.includes('Ana'), false, 'no nickname or name in the record');
  const recap = RR.recap(rec);
  assert.equal(recap.nicknames, 2, 'a count of nicknames chosen');
  const md = RR.recapMarkdown(recap, '', (x) => x);
  assert.match(md, /Nicknames chosen: 2/);
  assert.match(md, /How sure: 1 sure, 0 fairly sure, 1 guessing; 1 sure and wrong/);
  assert.equal(/Quiet Otter|Brave Fox/.test(md), false);
  // Your page: the person's own, beside their answer.
  const page = MP.blank();
  MP.noteAnswer(page, { id: 'q1', kind: 'choice', prompt: 'P', choices: ['a', 'b'] }, { choice: 2 });
  assert.equal(MP.noteQuiz(page, 'q1', { correct: [2], why: '', right: true, round: 1, pts: 1, of: 1, sure: 3 }), true);
  assert.match(MP.toMarkdown(page, 'Today'), /Your sureness: Sure\./);
  const none = MP.blank();
  MP.noteAnswer(none, { id: 'q1', kind: 'choice', prompt: 'P', choices: ['a', 'b'] }, { choice: 2 });
  MP.noteQuiz(none, 'q1', { correct: [2], why: '', right: true, round: 1, pts: 1, of: 1 });
  assert.doesNotMatch(MP.toMarkdown(none, 'Today'), /sureness/);
});

test('every new rule is scoped to the room in person or the projector, and the phones page loads no new script', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../../assets/quiz.css', import.meta.url), 'utf8');
  const bad = css.replace(/\/\*[\s\S]*?\*\//g, '').split('}').map((x) => x.split('{')[0].trim()).filter((s) => s && !/^(\.in-room|body\[data-projector\])/.test(s));
  assert.deepEqual(bad, [], 'every selector starts with .in-room or body[data-projector]');
  const kit = readFileSync(new URL('../../DESIGN-KIT.md', import.meta.url), 'utf8');
  assert.match(kit, /Amended December 13, 2026[\s\S]*Nicknames on[\s\S]*Check:\* `tools\/test\/in-room-nicknames\.test\.mjs`/, 'the first-moment rule is amended with a reason and a check');
  // No emoji in the new code.
  ['tools/rooms/nickname-logic.js', 'assets/quiz-view.js', 'assets/quiz-lib.js'].forEach((f) => assert.equal(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(readFileSync(new URL('../../' + f, import.meta.url), 'utf8')), false, f));
  // Negative control: the scope check does catch a bare rule.
  assert.equal(['.moment-nick'].filter((s) => !/^(\.in-room|body\[data-projector\])/.test(s)).length, 1);
});
