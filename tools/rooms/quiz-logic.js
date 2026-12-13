// Quiz mode for a Live presentation (research/inroom/QUIZ-DESIGN.md, phases 1
// and 2): a question the leader gave a correct choice, the answer shown after
// the room has talked, each person's result sent to their own phone alone, and
// table points. Pure functions over the room's state, saved with the room
// (room.quiz, so a room woken from storage keeps its key, and erased when the
// room ends), never sent to a Meet or Zoom
// room. Nothing here reads the time: a point never depends on when an answer
// arrived (Q2), and only the final answer is scored (Q3).
import { nickBoardPublic, hostNicks } from './nickname-logic.js';
export { nickBoard, nickBoardPublic, nickMineOf, hostNicks, nickOk, pickNick, NICK, REFUSED } from './nickname-logic.js';
export const QUIZ = { why: 280, quizzes: 60, tablePoints: 10, kinds: ['choice', 'multi'] };

function line(v, n) { return String(v == null ? '' : v).replace(/\u0000/g, '').replace(/\s+/g, ' ').trim().slice(0, n); }

export function newQuiz() {
  return { keys: {}, shown: {}, lock: {}, scored: {}, pts: {}, tbl: {}, done: [], board: null, teams: true, nicks: false, nick: {}, sureOn: false, sureAt: null };
}

// The question a round belongs to: the first round's id.
export function firstId(q) { return q ? q.of || q.id : null; }

// A leader's correct answer, from an ask. null when the ask has none; an error
// the leader can read when it cannot be used.
export function cleanKey(m, q, room) {
  if (!m || m.correct == null) return null;
  const list = Array.isArray(m.correct) ? m.correct : [m.correct];
  if (!list.length) return null;
  if (!QUIZ.kinds.includes(q.kind)) return { error: 'That kind of question has no correct answer here.' };
  const n = q.choices.length;
  const key = [...new Set(list.map(Number))];
  if (!key.every((c) => Number.isInteger(c) && c >= 1 && c <= n)) return { error: 'Mark a choice that is on the list.' };
  if (room.quiz && Object.keys(room.quiz.keys).length >= QUIZ.quizzes) return { error: 'That is as many quiz questions as one room holds.' };
  return { key: key.sort((a, b) => a - b), why: line(m.why, QUIZ.why) };
}

export function keyOf(room, q) {
  q = q || room.question;
  return room.quiz && q ? room.quiz.keys[firstId(q)] || null : null;
}

// One answer against the key: a one-choice answer is right on any marked
// choice; a several-choice answer is right only on exactly the marked set.
export function isRight(kind, key, a) {
  if (!a || !key) return false;
  if (kind === 'choice') return Number.isInteger(a.choice) && key.includes(a.choice);
  if (kind === 'multi') {
    const picks = [...new Set(a.picks || [])];
    return picks.length === key.length && key.every((c) => picks.includes(c));
  }
  return false;
}

// The answers of each round, by person.
function rounds(room) {
  const q = room.question;
  if (q && q.round === 2) return { r1: (room.round1 && room.round1.answers) || {}, r2: room.answers || {} };
  return { r1: room.answers || {}, r2: {} };
}
// A person's final answer: round two's, or round one's when they gave no second.
function finalOf(rd, pid) {
  if (rd.r2[pid]) return { a: rd.r2[pid], round: 2 };
  if (rd.r1[pid]) return { a: rd.r1[pid], round: 1 };
  return null;
}
// How sure each person was of the answer they gave in a round (1 guessing, 2 fairly sure,
// 3 sure), for the question on now alone; never scored, never sent to another phone.
export const SURE = { guess: 1, fair: 2, sure: 3 };
export function sureLevel(word) { return SURE[word] || 0; }
export function noteSure(room, q, pid, level) {
  const qz = room.quiz, f = firstId(q), r = q.round === 2 ? '2' : '1';
  if (!qz.sureAt || qz.sureAt.f !== f) qz.sureAt = { f, 1: {}, 2: {} };
  qz.sureAt[r][pid] = level;
}
function sureIn(qz, q, round, pid) {
  const at = qz && qz.sureAt;
  return at && at.f === firstId(q) && at[String(round)] ? at[String(round)][pid] || 0 : 0;
}
// This person's own sureness for the question on now, to send to their own phone.
export function sureOf(room, pid) {
  const q = room.question, qz = room.quiz;
  if (!q || !qz || !qz.sureOn) return null;
  const level = sureIn(qz, q, q.round === 2 ? 2 : 1, pid);
  return level ? { id: q.id, level } : null;
}
function tallies(kind, key, answers) {
  const list = Object.values(answers || {});
  return { right: list.filter((a) => isRight(kind, key, a)).length, total: list.length };
}

// The people of each table group who are here when answering locks, kept so
// a table's points divide by the people there, not by the answers it gave.
export function lockSnapshot(room, isHere) {
  if (!room.tables) return null;
  return room.tables.groups.map((g) => ({ mark: g.mark, members: g.members.filter((id) => (typeof isHere === 'function' ? isHere(id) : true)) }));
}

// Points, once, when the answer is shown: each person's one point for a final
// answer that is right, and each table's round(10 x members right / members at the lock).
export function score(room, q, key) {
  const qz = room.quiz, id = firstId(q);
  if (qz.scored[id]) return;
  qz.scored[id] = true;
  const rd = rounds(room);
  const pids = new Set(Object.keys(rd.r1).concat(Object.keys(rd.r2)));
  const rightBy = {};
  pids.forEach((pid) => {
    const f = finalOf(rd, pid);
    rightBy[pid] = !!f && isRight(q.kind, key.key, f.a);
    if (rightBy[pid]) qz.pts[pid] = (qz.pts[pid] || 0) + 1;
  });
  const entry = { id, correct: key.key.slice(), why: key.why, r1: tallies(q.kind, key.key, rd.r1) };
  if (q.round === 2) entry.r2 = tallies(q.kind, key.key, rd.r2);
  if (qz.sureOn) {
    const c = { guess: 0, fair: 0, sure: 0, sureWrong: 0 };
    pids.forEach((pid) => {
      const f = finalOf(rd, pid), lv = f ? sureIn(qz, q, f.round, pid) : 0;
      if (lv === 1) c.guess += 1; else if (lv === 2) c.fair += 1; else if (lv === 3) { c.sure += 1; if (!rightBy[pid]) c.sureWrong += 1; }
    });
    entry.sure = c;
  }
  const snap = qz.teams !== false ? qz.lock[q.id] || lockSnapshot(room, null) : null;
  if (snap) {
    entry.tables = snap.map((g) => {
      const pts = g.members.length ? Math.round(QUIZ.tablePoints * g.members.filter((p) => rightBy[p]).length / g.members.length) : 0;
      qz.tbl[g.mark] = (qz.tbl[g.mark] || 0) + pts;
      return { mark: g.mark, pts };
    });
  }
  qz.done.push(entry);
}

// Places for table standings: points high to low, a tie shares its place and
// is listed by letter.
export function standings(room) {
  const qz = room.quiz, t = room.tables;
  if (!qz || !t) return null;
  const rows = t.groups.map((g) => ({ mark: g.mark, size: g.members.length, pts: qz.tbl[g.mark] || 0 }));
  rows.sort((a, b) => b.pts - a.pts || (a.mark < b.mark ? -1 : a.mark > b.mark ? 1 : 0));
  rows.forEach((r, i) => { r.place = i && rows[i - 1].pts === r.pts ? rows[i - 1].place : i + 1; });
  return rows;
}

// What the room is sent about a quiz: whether one is on and whether the
// standings are up, and, once the leader shows it, the answer. Never the key.
export function quizPublic(room) {
  const qz = room.quiz, q = room.question;
  if (!qz) return null;
  const key = keyOf(room, q);
  const out = { quiz: Object.assign({ on: true, current: !!key, board: qz.board === 'teams' && room.tables ? 'teams' : null }, qz.sureOn ? { sure: true } : {}) };
  if (key && qz.shown[q.id]) out.answer = { id: q.id, correct: key.key.slice(), why: key.why };
  return out;
}

// The projector's table standings, only while the leader has them up.
export function boardPublic(room) {
  const qz = room.quiz;
  if (qz && qz.board === 'nicks') return nickBoardPublic(room);
  if (!qz || qz.board !== 'teams') return null;
  const rows = standings(room);
  return rows ? { teams: rows } : null;
}

// What the leader's own devices are sent: the key, how many have answered and
// how many of those are right, every table's points, and the questions scored
// (counts and table letters, no names).
export function hostQuiz(room, names) {
  const qz = room.quiz;
  if (!qz) return null;
  const q = room.question, key = keyOf(room, q);
  const out = { id: q ? q.id : null, key: key ? key.key.slice() : null, why: key ? key.why : '', shown: !!(q && qz.shown[q.id]), board: qz.board || null, teams: qz.teams !== false, done: qz.done.map((d) => JSON.parse(JSON.stringify(d))) };
  out.settings = { nicknames: qz.nicks === true, sure: qz.sureOn === true };
  const nicks = hostNicks(room, names);
  if (nicks) out.nicks = nicks;
  if (key) {
    const list = Object.values(room.answers || {});
    out.live = { answered: list.length, right: list.filter((a) => isRight(q.kind, key.key, a)).length };
    if (qz.sureOn) {
      const round = q.round === 2 ? 2 : 1;
      out.sureWrong = Object.keys(room.answers || {}).filter((pid) => sureIn(qz, q, round, pid) === 3 && !isRight(q.kind, key.key, room.answers[pid])).length;
    }
  }
  const st = standings(room);
  if (st) out.tables = st;
  return out;
}

// What one phone is sent once the answer is shown: its own result and its own
// table's points, and nothing about anyone else.
export function quizMineOf(room, pid) {
  const qz = room.quiz, q = room.question, key = keyOf(room, q);
  if (!qz || !q || !key || !qz.shown[q.id]) return null;
  const rd = rounds(room), f = finalOf(rd, pid);
  const out = { id: q.id, first: firstId(q), correct: key.key.slice(), why: key.why, right: f ? isRight(q.kind, key.key, f.a) : null, answer: f ? f.a : null, round: f ? f.round : null, pts: qz.pts[pid] || 0, of: qz.done.length };
  const a1 = rd.r1[pid], a2 = rd.r2[pid];
  if (a1 && a2) {
    const w1 = isRight(q.kind, key.key, a1), w2 = isRight(q.kind, key.key, a2);
    if (w2 && !w1) out.changed = 'right'; else if (w1 && w2) out.changed = 'both';
  }
  if (qz.sureOn && f) { const lv = sureIn(qz, q, f.round, pid); if (lv) out.sure = lv; }
  const g = room.tables && room.tables.groups.find((x) => x.members.includes(pid));
  if (g) out.table = { mark: g.mark, pts: qz.tbl[g.mark] || 0 };
  return out;
}
