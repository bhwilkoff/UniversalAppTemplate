// The learner's panel is the class in order, one thing open at a time
// (ADDON-DESIGN.md, December 4, 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const lib = createRequire(import.meta.url)('../../assets/addon-lib.js');
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const at = (order, k) => order.indexOf(k);

test('the footer is always last, and nothing sits under it', () => {
  for (const s of [{}, { begun: true }, { begun: true, work: 'lead' }, { work: 'folded' }]) {
    const o = lib.learnerOrder(s);
    assert.equal(o[o.length - 1], 'foot');
    assert.equal(new Set(o).size, o.length, 'each section once');
  }
});

test('the class’s order: the room before the question, the question before what the stage says, Ask your leader after the part', () => {
  const o = lib.learnerOrder({ begun: true, work: 'folded' });
  assert.ok(at(o, 'where') < at(o, 'questions'));
  assert.ok(at(o, 'questions') < at(o, 'card'));
  assert.ok(at(o, 'slots') < at(o, 'work'));
  assert.ok(at(o, 'work') < at(o, 'ask'));
  assert.ok(at(o, 'ask') < at(o, 'name'), 'a name, mid-session, is a rare job near the foot');
});

test('Show your work leads on its part, and folds below the part otherwise', () => {
  const lead = lib.learnerOrder({ begun: true, work: 'lead' });
  assert.ok(at(lead, 'work') < at(lead, 'card'));
  assert.ok(at(lead, 'questions') < at(lead, 'work'), 'an open question still comes first');
  const folded = lib.learnerOrder({ begun: true, work: 'folded' });
  assert.ok(at(folded, 'work') > at(folded, 'mini-stage'));
});

test('before the session the name box comes near the top', () => {
  const o = lib.learnerOrder({ begun: false, work: 'folded' });
  assert.ok(at(o, 'name') < at(o, 'what'));
});

test('Show your work: lead on its part, while waiting, or while shown; folded unless opened', () => {
  assert.equal(lib.learnerWork({ presenter: true }), 'lead');
  assert.equal(lib.learnerWork({ queued: true }), 'lead');
  assert.equal(lib.learnerWork({ onStage: true }), 'lead');
  assert.equal(lib.learnerWork({}), 'folded');
  assert.equal(lib.learnerWork({ opened: true }), 'open');
});

test('a name is a box before the session, one line during it, and nothing once set in a cohort', () => {
  assert.equal(lib.nameAsk({ name: '', begun: false }).kind, 'form');
  const p = lib.nameAsk({ name: '', login: 'adal', begun: true });
  assert.equal(p.kind, 'prompt');
  assert.equal(p.text, 'The class sees you as adal.');
  assert.equal(p.button, 'Add your name');
  assert.equal(lib.nameAsk({ name: '', begun: true, group: 'room' }).text, 'The room sees no name for you.');
  assert.equal(lib.nameAsk({ name: '', begun: true, opened: true }).kind, 'form');
  assert.equal(lib.nameAsk({ name: 'Ada', begun: true }).kind, 'none');
  assert.deepEqual(lib.nameAsk({ name: 'Ada', changeHere: true }), { kind: 'line', text: 'Ada', button: 'Change' });
  assert.equal(lib.nameAsk({ name: 'Ada', changeHere: true, opened: true }).kind, 'form');
});

test('Ask your leader shows what is waiting and what was answered in this part, never a room’s help', () => {
  const since = '2026-12-04T10:00:00Z';
  const rows = [
    { id: 'old', user_id: 'me', kind: 'other', state: 'done', created_at: '2026-12-04T09:50:00Z' },
    { id: 'help', user_id: 'me', kind: 'help', state: 'done', created_at: '2026-12-04T10:01:00Z' },
    { id: 'helpw', user_id: 'me', kind: 'help', state: 'waiting', created_at: '2026-12-04T10:01:00Z' },
    { id: 'wait', user_id: 'me', kind: 'other', state: 'waiting', created_at: '2026-12-04T09:40:00Z' },
    { id: 'now', user_id: 'me', kind: 'other', state: 'done', created_at: '2026-12-04T10:02:00Z' },
    { id: 'theirs', user_id: 'you', kind: 'other', state: 'waiting', created_at: '2026-12-04T10:03:00Z' }
  ];
  assert.deepEqual(lib.myAsks(rows, 'me', since).map((r) => r.id), ['now', 'wait']);
  assert.deepEqual(lib.myAsks(rows, 'me', null).map((r) => r.id), ['wait'], 'before a part, only what waits');
});

test('the cohort panel places a learner’s sections by learnerOrder, and never fills Save or Send', () => {
  const src = read('assets/addon.js');
  assert.match(src, /A\.learnerOrder\(/);
  assert.match(src, /A\.learnerWork\(/);
  assert.match(src, /A\.nameAsk\(/);
  assert.match(src, /A\.myAsks\(/);
  assert.doesNotMatch(src, /button\('Send', 'btn-primary/);
  assert.doesNotMatch(src, /el\('button', 'btn-primary small', 'Send'\)/);
  assert.doesNotMatch(src, /You asked your leader to come to/);
});

test('an open room’s guest view uses the same name and Show your work decisions', () => {
  const src = read('assets/open-room.js');
  assert.match(src, /A\.nameAsk\(/);
});

// Ben, December 4, 2026 (ADDON-DESIGN.md, the learner's panel, rules 5, 8, and 9).
function videoPart() {
  const win = { VideoSyncLib: createRequire(import.meta.url)('../../assets/video-sync-lib.js') };
  new Function('window', read('assets/video-part.js'))(win);
  return win.VideoPart;
}

test('one bookmark: the header keeps the video and its seconds while the video is on the stage', () => {
  const V = videoPart();
  const video = { src: { kind: 'youtube', id: 'dQw4w9WgXcQ' }, playing: false, pos: 192.34, rate: 1, at: 0 };
  assert.deepEqual(V.markAt({ on: true, show: 'video', video }), { video_src: 'youtube:dQw4w9WgXcQ', video_at: 192.3 });
  assert.equal(V.markAt({ on: true, show: 'slides', video }), null, 'the video off the stage is a plain bookmark');
  assert.equal(V.markAt({ on: false, show: 'video', video }), null);
  assert.equal(V.markAt(null), null);
  const add = read('assets/addon.js');
  const mark = add.slice(add.indexOf('function drawMark('), add.indexOf('function drawMark(') + 2000);
  assert.match(mark, /VideoPart\.markAt\(/);
  assert.match(mark, /insert\(Object\.assign\(\{ cohort_id: S\.cohort\.id, session_id: S\.session\.id \}, vm/);
});

test('Mark this moment leaves every video card, the learner’s, the leader’s, and the open room guest’s', () => {
  for (const f of ['assets/video-part.js', 'assets/addon.js', 'assets/open-room.js']) {
    assert.doesNotMatch(read(f), /'Mark this moment'|learnerActions/, f);
  }
  assert.doesNotMatch(read('assets/addon-lib.js'), /'video-mark'/);
});

test('a room calls its leader one way, and the leader reads both signals', () => {
  assert.doesNotMatch(read('assets/rooms.js'), /We would like the leader/);
  const B = createRequire(import.meta.url)('../../assets/breakouts-lib.js');
  const groups = [
    { id: 'g1', name: 'Room 1', group_members: [{ user_id: 'u1' }] },
    { id: 'g2', name: 'Room 2', group_members: [{ user_id: 'u2' }] },
    { id: 'g3', name: 'Room 3', group_members: [{ user_id: 'u3' }] },
    { id: 'g4', name: 'Room 4', group_members: [{ user_id: 'u4' }] }
  ];
  const requests = [
    { id: 'r1', user_id: 'u1', kind: 'help', state: 'waiting', body: 'Room 1', created_at: '2026-12-04T10:00:00Z' },
    { id: 'r3', user_id: 'u3', kind: 'help', state: 'waiting', body: 'Room 3', created_at: '2026-12-04T10:02:00Z' },
    { id: 'r4', user_id: 'u4', kind: 'help', state: 'done', body: 'Room 4', created_at: '2026-12-04T10:03:00Z' }
  ];
  const places = { g2: { helpAt: '2026-12-04T10:01:00Z' }, g3: { helpAt: '2026-12-04T09:59:00Z' } };
  const asks = B.helpAsks(groups, requests, places);
  assert.deepEqual(asks.map((x) => [x.group.id, x.request && x.request.id]), [['g1', 'r1'], ['g2', null], ['g3', 'r3']], 'a request, a room’s flag alone, and both at once (the request wins); an answered request is not a call');
  assert.equal(asks[1].at, '2026-12-04T10:01:00Z');
  assert.match(read('assets/breakouts.js'), /L\.helpAsks\(/);
  const add = read('assets/addon.js');
  assert.match(add, /function roomFlags\(\)/);
  assert.match(add.slice(add.indexOf('function drawAsks('), add.indexOf('function drawAsks(') + 4000), /roomFlags\(\)\.forEach/);
  assert.match(read('assets/rooms.js'), /clearHelp: clearHelp/);
});

test('a cohort’s name line: nothing once a name is set, since the account page changes it', () => {
  const add = read('assets/addon.js');
  const call = add.slice(add.indexOf('A.nameAsk('), add.indexOf('A.nameAsk(') + 200);
  assert.doesNotMatch(call, /changeHere/, 'only an open room, with no account page, offers Change');
  assert.match(read('assets/open-room.js'), /changeHere: true/);
});
