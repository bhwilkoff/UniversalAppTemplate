// Hibernation (research/inroom/PLAN.md "Hibernation audit"): a Durable Object with hibernating
// sockets is dropped from memory between messages and woken from storage, so anything a Live
// presentation room keeps only in memory resets in the middle of a session. Every test here
// drives one feature through the real worker, then builds a fresh Room on the same storage and
// sockets (a sleep and a wake), and asserts the next message and the next broadcast still work
// and carry what the room held. A sleep only saves what the room would have saved by itself: a
// pending timer is what keeps a real object awake, so a state that never set one is lost here too.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { roomsWorker, keyPair, SESSION } from './fixtures/rooms-worker-harness.mjs';
import { shardRoom, unshardRoom } from '../rooms/room-logic.js';

const W = await roomsWorker();
after(() => W.stop());
let n = 0;
const nextCode = () => { const c = 'hib-' + String.fromCharCode(97 + (n % 26)) + String.fromCharCode(97 + (Math.floor(n / 26) % 26)) + 'cd-xyz'; n++; return c; };
const secret = (s) => s.padEnd(20, 'x');
const tick = (ms) => new Promise((res) => setTimeout(res, ms || 15));
const JPEG = 'data:image/jpeg;base64,/9j/' + 'A'.repeat(400);

async function room(names, o) {
  o = o || {};
  const code = nextCode();
  const { key, keyHash } = await keyPair();
  if (!o.plain) await W.readyPost(code, { session: SESSION, keyHash, inperson: true });
  const lead = await W.hello(code, { secret: secret('lead' + code), name: 'Lead', role: 'panel', key: o.plain ? undefined : key });
  await W.say(code, lead, { t: 'start', title: 'T' });
  const phones = {};
  for (const nm of names) phones[nm] = await W.hello(code, { secret: secret(nm + code), name: nm, role: 'panel' });
  const proj = await W.hello(code, { secret: secret('pj' + code), name: '', role: 'projector' });
  const obj = W.object(code);
  const r = {
    code, key, lead, phones, proj, obj,
    R: () => obj.room.room,
    say: (ws, m) => W.say(code, ws, m),
    flush: () => W.flush(code),
    // What the room would have written before it could sleep, then a fresh Room on the same storage.
    async sleep() {
      const old = obj.room;
      if (old.timer) { clearTimeout(old.timer); old.timer = null; old.flush(); }
      if (old.saveTimer) { clearTimeout(old.saveTimer); old.saveTimer = null; old.save(); }
      await tick();
      ['pulseTimer', 'gbTimer', 'floatTimer', 'watchTimer', 'timer', 'saveTimer'].forEach((k) => { if (old[k]) { clearTimeout(old[k]); old[k] = null; } });
      obj.room = new W.mod.Room(obj.ctx, W.env);
      await obj.ready();
      r.sent = (ws) => ws.got.length;
    },
    mark(...ws) { r._m = new Map(ws.map((w) => [w, w.got.length])); },
    since(w) { return w.got.slice((r._m && r._m.get(w)) || 0); }
  };
  return r;
}
const ask = { t: 'ask', kind: 'choice', prompt: 'Pick one', choices: ['a', 'b', 'c'] };

test('pulse buckets and per-moment counts, from reactions and stances, survive a sleep', async () => {
  const r = await room(['Ana', 'Bo']);
  await r.say(r.lead, { t: 'reactions', open: true });
  await r.say(r.lead, { t: 'stances', open: true });
  await r.say(r.lead, { t: 'pulseShow', on: true });
  await r.say(r.lead, ask);
  await r.say(r.phones.Ana, { t: 'react', r: 'clap' });
  await r.say(r.phones.Ana, { t: 'stance', stance: 'agree' });
  await r.say(r.phones.Bo, { t: 'stance', stance: 'disagree' });
  r.flush();
  const before = r.lead.last('pulse').pulse;
  assert.ok(before.moments[0].a === 1 && before.moments[0].d === 1, 'two stances counted');
  await r.sleep();
  const p = r.R().pulse;
  assert.ok(p && p.moments.length === 1, 'the moments came back');
  assert.equal(p.moments[0].a, 1); assert.equal(p.moments[0].d, 1);
  assert.deepEqual(p.moments[0].e, { 'clap': 1 }, 'the emoji count came back');
  assert.ok(p.buckets.length >= 1, 'the buckets came back');
  assert.equal(r.R().reactsOpen, true); assert.equal(r.R().stancesOpen, true); assert.equal(r.R().pulseShow, true);
  r.mark(r.lead, r.proj);
  await r.say(r.phones.Bo, { t: 'react', r: 'clap' });
  await tick(1100); r.flush();
  const next = r.since(r.lead).find((m) => m.t === 'pulse');
  assert.equal(next.pulse.moments[0].e['clap'], 2, 'the next reaction adds to what was kept');
  assert.equal(next.pulse.moments[0].a, 1);
  assert.ok(r.since(r.proj).some((m) => m.t === 'pulse' && m.pulse), 'the projector is sent it');
  // the reactions alone (no other message) are saved: a second sleep keeps the last one
  await r.sleep();
  assert.equal(r.R().pulse.moments[0].e['clap'], 2, 'a reaction that set no other flag was still saved');
});

test('table groups, their notes, the debrief, and the table prompt survive a sleep', async () => {
  const r = await room(['Ana', 'Bo', 'Cy', 'Di']);
  await r.say(r.lead, { t: 'tables', size: 2 });
  await r.say(r.lead, { t: 'tablesPrompt', text: 'Talk about it' });
  await r.say(r.phones.Ana, { t: 'tableNote', text: 'ZEBRA note' });
  await r.say(r.lead, { t: 'tableDebrief', group: 0 });
  r.flush();
  const was = JSON.stringify(r.lead.last('tablesHost').tables);
  await r.sleep();
  assert.equal(r.R().tables.groups.reduce((t, g) => t + g.notes.length, 0), 1, 'the note came back');
  r.mark(r.lead, r.phones.Ana, r.phones.Bo, r.proj);
  await r.say(r.phones.Bo, { t: 'tableNote', text: 'second note' });
  r.flush();
  const host = r.since(r.lead).find((m) => m.t === 'tablesHost');
  assert.ok(host, 'the leader is sent the groups after waking');
  assert.equal(host.tables.groups.reduce((s, g) => s + g.notes.length, 0), 2, 'the old note and the new one');
  assert.equal(host.tables.debrief, 0, 'the debrief state came back');
  assert.equal(host.tables.prompt, 'Talk about it');
  assert.ok(was.includes('ZEBRA'));
  assert.equal(r.since(r.proj).filter((m) => m.t === 'room').pop().room.tables.debrief.notes.length >= 0, true);
  // Ending the groups tells every phone, even one woken from storage.
  r.mark(r.phones.Ana);
  await r.say(r.lead, { t: 'tables', open: false });
  r.flush();
  assert.equal(r.since(r.phones.Ana).filter((m) => m.t === 'table').pop().table, null, 'the phone is told the groups ended');
});

test('group boards (room.gb) survive a sleep and keep drawing', async () => {
  const r = await room(['Ana', 'Bo']);
  await r.say(r.lead, { t: 'tables', size: 2 });
  await r.say(r.lead, { t: 'tableBoards', on: true });
  await r.say(r.phones.Ana, { t: 'tableStroke', p: [10, 10, 50, 50, 90, 20] });
  await r.say(r.phones.Bo, { t: 'tableStroke', p: [100, 100, 150, 150] });
  await r.say(r.lead, { t: 'tableBoards', show: 0 });
  await tick(250); r.flush();
  const strokes = (ws) => (ws.last('gboard') || { board: { strokes: [] } }).board.strokes.length;
  assert.equal(strokes(r.phones.Ana), 2);
  await r.sleep();
  assert.equal(Object.values(r.R().gb.g)[0].strokes.length, 2, 'both strokes came back');
  r.mark(r.phones.Ana, r.lead, r.proj);
  await r.say(r.phones.Ana, { t: 'tableStroke', p: [200, 200, 220, 220] });
  await tick(250); r.flush();
  const mine = r.since(r.phones.Ana).filter((m) => m.t === 'gboard').pop();
  assert.equal(mine.board.strokes.length, 3, 'the next stroke is added to the old ones');
  const lead = r.since(r.lead).filter((m) => m.t === 'gboardsHost').pop();
  assert.equal(lead.boards[0].strokes.length, 3, 'the leader is sent the whole board');
  assert.equal(r.since(r.proj).filter((m) => m.t === 'gboardShown').pop().board.strokes.length, 3, 'the projector too');
  // Undo and the stroke ids keep working past the wake.
  await r.say(r.phones.Ana, { t: 'tableStroke', undo: true });
  await tick(250); r.flush();
  assert.equal(r.since(r.phones.Ana).filter((m) => m.t === 'gboard').pop().board.strokes.length, 2);
  // Ending the boards tells a phone woken from storage.
  await r.sleep();
  r.mark(r.phones.Ana);
  await r.say(r.lead, { t: 'tableBoards', on: false });
  await tick(250); r.flush();
  assert.equal(r.since(r.phones.Ana).filter((m) => m.t === 'gboard').pop().board, null);
  await r.sleep();
  assert.equal(r.R().gb, null, 'the boards stay gone after another sleep');
  assert.equal([...r.obj.storage.map.keys()].some((k) => k.startsWith('gb:')), false, 'the board is erased from storage');
});

test('photos and which are shown survive a sleep', async () => {
  const r = await room(['Ana']);
  await r.say(r.lead, { t: 'photos', open: true, prompt: 'Your table' });
  await r.say(r.phones.Ana, { t: 'photo', data: JPEG });
  r.flush();
  const id = r.lead.last('photo').item.id;
  await r.say(r.lead, { t: 'photoShow', ids: [id] });
  await r.sleep();
  r.mark(r.lead, r.proj);
  await r.say(r.phones.Ana, { t: 'photo', data: JPEG });
  r.flush();
  assert.equal(r.since(r.lead).filter((m) => m.t === 'photo').length >= 1, true, 'the leader is sent the new photo');
  assert.equal(r.R().photos.items.length, 2);
  assert.equal(Object.keys(r.R().photoData).length, 2, 'both pictures are in the room');
  assert.deepEqual(r.R().photos.shown, [id], 'the one on the projector is still the one');
  const shown = r.proj.last('photoShown');
  assert.equal(shown.photos.length, 1);
});

test('reactions, stances, and whether each is open survive a sleep', async () => {
  const r = await room(['Ana', 'Bo']);
  await r.say(r.lead, { t: 'stances', open: true });
  await r.say(r.lead, { t: 'reactions', open: true });
  await r.say(r.phones.Ana, { t: 'stance', stance: 'unsure' });
  await r.sleep();
  assert.equal(r.R().stancesOpen, true); assert.equal(r.R().reactsOpen, true);
  assert.equal(r.R().stances[Object.keys(r.R().stances)[0]], 'unsure');
  await r.say(r.phones.Bo, { t: 'stance', stance: 'agree' });
  r.flush();
  const seen = r.phones.Ana.last('room').room;
  assert.equal(seen.stance.total, 2); assert.equal(seen.stance.agree, 1); assert.equal(seen.stance.unsure, 1);
  assert.equal(seen.reactsOpen, true);
});

test('Look up and the neighbor clock survive a sleep', async () => {
  const r = await room(['Ana']);
  await r.say(r.lead, { t: 'lookup', on: true });
  await r.say(r.lead, { t: 'neighbor', prompt: 'say hello', seconds: 600 });
  r.flush();
  const was = r.phones.Ana.last('room').room;
  assert.equal(was.calm, true);
  await r.sleep();
  r.mark(r.phones.Ana);
  const again = await W.hello(r.code, { secret: secret('Ana' + r.code), name: 'Ana', role: 'panel' });
  const seen = again.last('room').room;
  assert.equal(seen.calm, true, 'still calm');
  assert.equal(seen.neighbor.prompt, was.neighbor.prompt);
  assert.equal(seen.neighbor.endsAt, was.neighbor.endsAt, 'the same end time, not a new clock');
  await r.say(r.lead, { t: 'lookup', on: false });
  r.flush();
  assert.equal(r.phones.Ana.last('room').room.calm, undefined, 'clearing it is told to the phone');
});

test('answer rounds, first answers, and what each person said survive a sleep', async () => {
  const r = await room(['Ana', 'Bo']);
  await r.say(r.lead, ask);
  await r.say(r.phones.Ana, { t: 'answer', id: 'q1', choice: 1 });
  await r.say(r.phones.Bo, { t: 'answer', id: 'q1', choice: 2 });
  await r.say(r.lead, { t: 'close' });
  await r.say(r.lead, { t: 'again' });
  await r.sleep();
  assert.equal(r.R().question.round, 2);
  await r.say(r.phones.Ana, { t: 'answer', id: 'q2', choice: 2 });
  assert.equal(r.phones.Ana.last('mine') && r.phones.Ana.last('mine').mine.first.choice, 1, 'her first answer is still hers');
  await r.say(r.lead, { t: 'close' });
  await r.say(r.lead, { t: 'reveal', on: true });
  r.flush();
  const pub = r.phones.Bo.last('room').room;
  assert.equal(pub.first.summary.total, 2, 'round one beside round two');
  assert.equal(pub.summary.total, 1);
});

test('the leader checklist counts (phones, projectors), paired leaders, and pairing tokens survive a sleep', async () => {
  const r = await room(['Ana', 'Bo']);
  const second = await W.hello(r.code, { secret: secret('second' + r.code), name: 'Second', role: 'panel' });
  await r.say(r.lead, { t: 'pairmint' });
  const token = r.lead.last('pairing').token;
  await r.sleep();
  r.flush();
  const was = r.lead.last('room').room;
  assert.equal(was.phones, 3, 'two phones and the second device, none of them the leader');
  assert.equal(was.projectors, 1);
  await r.say(second, { t: 'pair', token });
  assert.ok(second.last('paired'), 'a token minted before the sleep still pairs');
  await r.sleep();
  const again = await W.hello(r.code, { secret: secret('second' + r.code), name: 'Second', role: 'panel' });
  assert.equal(again.last('welcome').lead, true, 'the paired leader is still a leader after waking');
  r.flush();
  assert.equal(r.lead.last('room').room.phones, 2, 'a paired device is no longer a phone');
  assert.equal(r.lead.last('room').room.projectors, 1);
  await r.say(second, { t: 'pair', token });
  assert.equal(second.last('error').text.includes('run out'), true, 'one use only, still, after a sleep');
});

test('a short code answers after the alias and the room sleep', async () => {
  const r = await room([]);
  const short = r.obj.room.seal.short;
  assert.ok(short, 'the room has a short code');
  await r.sleep();
  const a = W.object('join:' + short);
  a.room = new W.mod.Room(a.ctx, W.env);
  await a.ready();
  const res = await W.join(short);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).code, r.code);
  assert.equal(r.obj.room.seal.short, short);
});

test('quiz state still survives (the first fix) and the quiz key never reaches a phone from storage', async () => {
  const r = await room(['Ana']);
  await r.say(r.lead, { t: 'ask', kind: 'choice', prompt: 'P', choices: ['a', 'b'], correct: [2], why: 'SECRETWHY' });
  await r.sleep();
  assert.equal(r.R().quiz.keys.q1.key[0], 2);
  await r.sleep();
  r.flush();
  const sent = JSON.stringify(r.phones.Ana.got.concat(r.proj.got));
  assert.equal(sent.includes('SECRETWHY'), false);
});

test('ending the room erases every key, and a woken ended room is blank', async () => {
  const r = await room(['Ana', 'Bo']);
  await r.say(r.lead, { t: 'reactions', open: true });
  await r.say(r.lead, { t: 'tables', size: 2 });
  await r.say(r.lead, { t: 'tableBoards', on: true });
  await r.say(r.phones.Ana, { t: 'tableStroke', p: [1, 1, 5, 5] });
  await r.say(r.lead, { t: 'photos', open: true, prompt: 'p' });
  await r.say(r.phones.Bo, { t: 'photo', data: JPEG });
  await r.say(r.phones.Ana, { t: 'react', r: 'clap' });
  await r.sleep();
  const keys = [...r.obj.storage.map.keys()];
  assert.ok(keys.includes('gb:0') && keys.some((k) => k.startsWith('photo:')), 'the room kept its boards and photos');
  await r.say(r.lead, { t: 'end' });
  const left = [...r.obj.storage.map.keys()];
  assert.deepEqual(left.filter((k) => k !== 'seal'), [], 'nothing of the session is left: ' + left.join(','));
  await r.sleep();
  assert.equal(r.R().on, false); assert.equal(r.R().gb, null); assert.equal(r.R().pulse, undefined);
  assert.equal(r.obj.room.seal, null);
});

test('state that is too big for one key is split under 100 KB and put back whole', async () => {
  const kept = { title: 'T', answers: {}, notes: [], pulse: { v: 1 } };
  for (let i = 0; i < 300; i++) kept.answers['p' + String(i).padStart(14, '0')] = { text: 'x'.repeat(1000), at: i };
  for (let i = 0; i < 200; i++) kept.notes.push({ id: 'n' + i, text: 'é'.repeat(280) });
  const { main, parts } = shardRoom(kept);
  const size = (s) => new TextEncoder().encode(s).length;
  assert.ok(size(JSON.stringify(main)) < 20000, 'the main key stays small');
  assert.ok(Object.keys(parts).length > 3, 'the big fields became several keys');
  for (const [k, v] of Object.entries(parts)) assert.ok(size(JSON.stringify(v)) < 100000, k + ' is under 100 KB');
  assert.deepEqual(unshardRoom(main, parts), kept, 'put back whole');
  // A small room is one key, as before, so a Meet or Zoom room is saved exactly as it was.
  const small = { title: 'T', answers: { a: { text: 'x' } } };
  const s = shardRoom(small);
  assert.deepEqual(s.main, small); assert.deepEqual(s.parts, {});
});

test('150 phones answering at once are one write, and the room stays under the key size', async () => {
  const names = Array.from({ length: 150 }, (_, i) => 'P' + i);
  const r = await room(names);
  await r.say(r.lead, ask);
  const puts = [];
  const put = r.obj.ctx.storage.put;
  r.obj.ctx.storage.put = async (k, v) => { puts.push(typeof k === 'object' ? Object.keys(k).join('+') : k); return put.call(r.obj.ctx.storage, k, v); };
  r.obj.room.saveTimer && (clearTimeout(r.obj.room.saveTimer), r.obj.room.saveTimer = null);
  for (const nm of names) await r.say(r.phones[nm], { t: 'answer', id: 'q1', choice: 1 + (nm.length % 3), text: 'x' });
  r.flush();
  assert.equal(puts.length, 0, 'no write while the burst is going');
  await r.sleep();
  assert.ok(puts.length >= 1 && puts.length <= 3, 'the burst was written once (' + puts.length + ' puts)');
  for (const [k, v] of r.obj.storage.map) if (k !== 'html') assert.ok(JSON.stringify(v).length < 100000, k + ' under 100 KB');
  assert.equal(Object.keys(r.R().answers).length, 150, 'all 150 answers came back');
  r.obj.ctx.storage.put = put;
});

test('a Meet or Zoom room is saved as before: one room key, nothing new', async () => {
  const r = await room(['Ana'], { plain: true });
  await r.say(r.lead, { t: 'reactions', open: true });
  await r.say(r.lead, ask);
  await r.say(r.phones.Ana, { t: 'answer', id: 'q1', choice: 1 });
  await r.sleep();
  const keys = [...r.obj.storage.map.keys()].sort();
  assert.ok(!keys.some((k) => k.startsWith('gb:') || k.startsWith('rp:')), 'no new keys: ' + keys.join(','));
  assert.equal(Object.keys(r.R().answers).length, 1);
});

// What each device was last sent is a note in memory; a room woken from storage has none, so a
// view that ends right after the wake (no broadcast in between) must still reach the device.
test('a view that ends right after a wake is still taken down on every device', async () => {
  const r = await room(['Ana', 'Bo']);
  await r.say(r.lead, { t: 'reactions', open: true });
  await r.say(r.lead, { t: 'pulseShow', on: true });
  await r.say(r.phones.Ana, { t: 'react', r: 'clap' });
  await r.say(r.lead, { t: 'tables', size: 2 });
  await r.say(r.lead, { t: 'tableBoards', on: true });
  await r.say(r.phones.Ana, { t: 'tableStroke', p: [1, 1, 9, 9] });
  await r.say(r.lead, { t: 'tableBoards', show: 0 });
  await r.say(r.lead, { t: 'photos', open: true, prompt: 'p' });
  await r.say(r.phones.Bo, { t: 'photo', data: JPEG });
  r.flush(); await tick(1100); await tick(250); r.flush();
  const id = r.lead.last('photo').item.id;
  await r.say(r.lead, { t: 'photoShow', ids: [id] });
  r.flush();
  assert.ok(r.proj.last('pulse').pulse && r.proj.last('gboardShown').board && r.proj.last('photoShown').photos.length, 'the projector was showing all three');
  await r.sleep();
  r.mark(r.phones.Ana, r.proj);
  await r.say(r.lead, { t: 'pulseShow', on: false });
  await r.say(r.lead, { t: 'photoShow', ids: [] });
  await r.say(r.lead, { t: 'tables', open: false });
  await tick(1100); await tick(250); r.flush();
  const last = (w, t) => r.since(w).filter((m) => m.t === t).pop();
  assert.equal(last(r.proj, 'pulse').pulse, null, 'the projector is told the pulse is off');
  assert.equal(last(r.proj, 'photoShown').photos.length, 0, 'the projector is told the photo is down');
  assert.equal(last(r.proj, 'gboardShown').board, null, 'the projector is told the board is down');
  assert.equal(last(r.phones.Ana, 'table').table, null, 'the phone is told its group ended');
  assert.equal(last(r.phones.Ana, 'gboard').board, null, 'the phone is told its board ended');
});

test('Show the code survives a sleep, is not told to a phone, and ends with the room', async () => {
  const r = await room(['Ana']);
  await r.say(r.lead, { t: 'code', on: true });
  r.flush();
  assert.equal(r.R().codeUp, true);
  assert.equal(r.proj.last('room').room.codeUp, true, 'the projector is told');
  assert.equal(r.lead.last('room').room.codeUp, true, 'the leader is told');
  assert.equal(r.phones.Ana.last('room').room.codeUp, undefined, 'a phone is never told');
  await r.sleep();
  assert.equal(r.R().codeUp, true, 'the room wakes with the code still up');
  await r.say(r.lead, { t: 'code', on: false });
  assert.equal(r.R().codeUp, undefined);
  await r.say(r.lead, { t: 'code', on: true });
  await r.say(r.lead, { t: 'end' });
  assert.equal(r.R().codeUp, undefined, 'the end clears it');
});
