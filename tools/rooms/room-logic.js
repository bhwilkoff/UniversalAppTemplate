// What a room is and what each message does to it, with no network in it, so
// every rule is tested (tools/test/room-logic.test.mjs). worker.js carries the
// messages. A room is one Meet call's slides, question, board, and page, and
// it is erased when it ends.

import { cleanKey, keyOf, newQuiz, lockSnapshot, score, quizPublic, noteSure, sureLevel, sureOf } from './quiz-logic.js';
import { nickOk, pickNick, NICK, REFUSED } from './nickname-logic.js';
export { hostQuiz, boardPublic, quizMineOf, standings, QUIZ, sureOf, nickMineOf, nickBoard } from './quiz-logic.js';
export const LIMITS = { talk: 42000, html: 100000, title: 120, name: 60, prompt: 500, choice: 120, choices: 8, piles: 4, pile: 60, cards: 12, reasons: 8, heaviest: 3, places: 6, stones: [3, 10], ideas: 12, ties: 12, note: 280, notes: 200, notesEach: 20, answer: 1000, card: 400, people: 300, clock: 7200, url: 2000, mstate: 20000, strokes: 200, marksShown: 200, markPointsShown: 8000, element: 60000, drawing: 4000, drawingBytes: 1500000, drawParts: 8, workbook: 40000, wbValue: 4000, wbPerson: 30000, videoAt: 86400, reportMs: 15000, openItems: 6, openType: 120, tableNotes: 40, tableNote: 160, tablePrompt: 200, gStrokes: 150, gPoints: 300, gBytes: 60000, gTotalBytes: 600000, photos: 40, photosEach: 3, photoBytes: 150000, photoGrid: 9, photoPrompt: 200 };

export const REACTIONS = ['smile', 'laugh', 'love', 'clap', 'snaps', 'ponder', 'mind', 'frown'];
export const STANCES = ['agree', 'unsure', 'disagree'];
const SHOWS = ['welcome', 'slides', 'question', 'board', 'page', 'card', 'blank', 'draw', 'workbook', 'video'];
const KINDS = ['choice', 'multi', 'scale', 'words', 'short', 'rank', 'dot', 'mark', 'sort', 'weigh', 'spend', 'tie'];
export const TAKE_OVER_MS = 60000;

// Who a connection is (worker.js, hello). A projector (/stage/?<code>, in a
// room with no call) shows the stage to everyone, and like a cohort stage's
// video link ('watch') and a breakout room's panel it is never a person: not
// in people, the open tabs, an answer count, or a group.
export const ROLES = ['panel', 'stage', 'watch', 'breakout', 'projector'];
export function roleOf(r) { return ROLES.includes(r) ? r : 'panel'; }
const NOT_PEOPLE = ['watch', 'breakout', 'projector'];
// What a projector may send: how its video is following, and the clock.
export const PROJECTOR_MAY = ['vreport', 'time'];
// Who is here, from the room's connections ({ pid, name, role } each): one
// person per room key, named by their panel, and whether the host is here.
export function hereOf(list, host) {
  const all = (list || []).filter((w) => w && w.pid), people = {};
  all.forEach((w) => {
    if (NOT_PEOPLE.includes(w.role)) return;
    if (w.role !== 'stage' || !people[w.pid]) people[w.pid] = { id: w.pid, name: w.name || (people[w.pid] || {}).name || '' };
  });
  return {
    people: Object.values(people), count: Object.keys(people).length,
    hostHere: !!host && all.some((w) => w.pid === host && !NOT_PEOPLE.includes(w.role)),
    stages: [...new Set(all.filter((w) => w.role === 'stage').map((w) => w.pid))],
    projectors: all.filter((w) => w.role === 'projector').length
  };
}

// A room in a room (no call): its six digits to join by, mapped to the room
// by the rooms Worker, and its host key. The key is made in the leader's
// browser and only its SHA-256 reaches the room; in a keyed room, starting,
// taking over, and handing the host need the key (apply, opts.keyed).
// Four characters from 26: the consonants B C D F G H J K M N P R S T V W X Z
// and the digits 2 to 9 (research/inroom/ROOM-CODE.md). No vowels, so no word;
// no 0, 1, L, O, I, Q, or Y, so nothing reads as another. Typed in any case,
// kept upper case. A full room code has dashes and ten letters, so the two
// never parse as each other. Six digits made before this stay good until
// their room ends (a day at most), then no more are made.
export const SHORT_ALPHABET = 'BCDFGHJKMNPRSTVWXZ23456789';
export const SHORT = /^[BCDFGHJKMNPRSTVWXZ2-9]{4}$/;
export const SHORT_LEGACY = /^\d{6}$/;
export function shortNorm(s) { return typeof s === 'string' ? s.replace(/[\s-]/g, '').toUpperCase() : ''; }
export function shortOk(s) { const d = shortNorm(s); return SHORT.test(d) || SHORT_LEGACY.test(d) ? d : null; }
export function newShort(rand) {
  let out = '';
  if (rand) { for (let i = 0; i < 4; i++) out += SHORT_ALPHABET[Math.floor(rand() * 26) % 26]; return out; }
  // Fair draws: bytes past the last whole multiple of 26 are thrown away.
  while (out.length < 4) { const b = crypto.getRandomValues(new Uint8Array(8)); for (const x of b) if (x < 234 && out.length < 4) out += SHORT_ALPHABET[x % 26]; }
  return out;
}
// Misses a network address may make at /join in a minute before it is
// refused; the count is kept by a small object named for a hash of the
// address, and let go a few minutes after the last miss.
export const JOIN_MISSES = 20, JOIN_WINDOW = 60000;
export function missCount(st, now) {
  const s = st && typeof st === 'object' ? st : { n: 0, at: 0 };
  return now - s.at < JOIN_WINDOW ? s.n : 0;
}
export function missNote(st, now) { return { n: missCount(st, now) + 1, at: missCount(st, now) ? st.at : now }; }
// A pairing token: a second device becomes a leader of a keyed room by one
// short-lived, single-use token (research/inroom/PLAN.md, Queue 1). The room
// keeps only its hash.
export const PAIR_MS = 90000, PAIR_MAX = 4, LEADERS_MAX = 8;
export const PAIR_TOKEN = /^[0-9a-f]{32}$/;
export function pairTokenOk(t) { return typeof t === 'string' && PAIR_TOKEN.test(t) ? t : null; }
// The tokens still good, after dropping the lapsed; a new one is refused when
// too many are out.
export function pairsLive(list, now) { return (Array.isArray(list) ? list : []).filter((p) => p && p.until > now); }
export function pairTake(list, hash, now) {
  const live = pairsLive(list, now), i = live.findIndex((p) => p.h === hash);
  if (i < 0) return { ok: false, list: live };
  live.splice(i, 1);
  return { ok: true, list: live };
}
export const KEY_HASH = /^[0-9a-f]{64}$/;
export function keyHashOk(h) { return typeof h === 'string' && KEY_HASH.test(h) ? h : null; }
export const KEPT = 'Only this room’s leader can do that.';
const IN_PERSON = 'That is only for a room in person.';

// What everyone but the host reads in a room in a room: no one's name (Ben,
// December 12, 2026: names are anonymous to the room and seen by the leader
// only). The leader's own name stays on the welcome.
export function anonymous(pub) {
  const out = Object.assign({}, pub);
  out.people = (pub.people || []).map((p) => ({ id: p.id, name: '' }));
  out.notes = (pub.notes || []).map((n) => Object.assign({}, n, { name: '' }));
  if (pub.groups) out.groups = pub.groups.map((g) => Object.assign({}, g, { names: (g.names || []).map(() => '') }));
  if (pub.breakout && pub.breakout.rooms) out.breakout = Object.assign({}, pub.breakout, { rooms: pub.breakout.rooms.map((r) => Object.assign({}, r, { names: (r.names || []).map(() => '') })) });
  return out;
}

// Who is sent what the answers add up to: everyone once it is revealed, and,
// where people see the answers after answering, a person whose own is in. The
// worker sends the leader's devices everything.
export function seesAnswers(room, pid) {
  const q = room.question;
  const a = room.answers[pid];
  // Every pick taken off again is no answer.
  return !q || !!q.reveal || (!!q.seeAfter && !!a && !(a.picks && !a.picks.length));
}
// A view for everyone else: how many have answered, and nothing they answered.
export function withoutAnswers(view) {
  return view.summary ? Object.assign({}, view, { summary: { total: view.summary.total } }) : view;
}

// What an attendee's phone is sent in a room in person (research/inroom,
// LIMITS.md): the anonymous view cut to what its screen draws for the moment
// on. No list of people (the count stays in `here`), no ideas or board prompt
// except on the board moment, no session goals, and a model's shared state
// only on the page moment. Keys stay, emptied, so the page reads the same
// shape. `stages` is cut to its first entry; the worker adds the phone's own.
export function slim(pub) {
  const out = Object.assign({}, pub), show = pub.show;
  out.people = [];
  out.goals = []; out.purpose = ''; out.when = '';
  if (show !== 'board') { out.notes = []; out.board = ''; }
  if (show !== 'page') out.mstate = null;
  out.stages = (pub.stages || []).slice(0, 1);
  delete out.link; delete out.short; delete out.projectors; delete out.codeUp;
  return out;
}

function text(v, n) { return String(v == null ? '' : v).replace(/\u0000/g, '').slice(0, n); }
// The session's call time (ADDON-DESIGN.md, E5): an ISO time, or nothing.
function whenOf(v) { const t = Date.parse(typeof v === 'string' ? v.slice(0, 40) : ''); return isFinite(t) ? new Date(t).toISOString() : ''; }
function line(v, n) { return text(v, n * 2).replace(/\s+/g, ' ').trim().slice(0, n); }
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function int(v, lo, hi) { const n = Math.floor(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : lo; }

export function blank() {
  return { on: false, host: null, hostName: '', hostLeft: null, title: '', goals: [], keeps: false, talk: '', talkV: 0, at: 0, shown: 0, show: 'welcome', question: null, answers: {}, notes: [], board: '', page: null, html: '', htmlV: 0, card: '', clock: null, stances: {}, works: {}, worksOpen: false, groups: null, drawing: {}, drawingBytes: 0, drawKey: '', drawn: {}, drawOrder: [], workbook: null, wbAnswers: {}, video: null, vreports: {}, watch: null, seq: 0, photos: null, photoData: {}, gb: null, quiz: null };
}

// A website a host shows by its address: https only, and never this site or the
// room service, whose pages would run with this site's own rights.
// An Ideas at Play model at a pinned version, the only page a call can share.
const MODEL = /^https:\/\/ideasatplay\.org\/play\/[a-z0-9-]{1,140}\?v=\d{1,4}$/;
export const MODEL_USES = ['lead', 'together', 'own'];
// A message names its use; an older one says only together.
function modelUse(m) { return MODEL_USES.includes(m.use) ? m.use : m.together === true ? 'together' : 'own'; }
function setUse(room, use) {
  room.page.use = use;
  room.page.together = use === 'together';
  if (use !== 'own' && !room.mstate) room.mstate = { state: '', seq: 0, by: null };
}
const OURS = /(^|\.)humanshaped\.org$|(^|\.)benwilkoff\.workers\.dev$/i;
export function siteOk(u) {
  let x;
  try { x = new URL(String(u || '')); } catch (e) { return null; }
  if (x.protocol !== 'https:' || x.username || x.password || OURS.test(x.hostname) || x.href.length > LIMITS.url) return null;
  return x.href;
}

// Open during this part (ADDON-DESIGN.md): what the part on now asks people to
// open in their own tab, at most six, each a Drive item or a link
// (assets/prework-lib.js clean(), the same shape). Never framed, so any http
// or https address without a password, as the plan page keeps them.
export function openItems(v) {
  return (Array.isArray(v) ? v : []).map((it) => {
    if (!it || typeof it !== 'object') return null;
    let x;
    try { x = new URL(String(it.url || '')); } catch (e) { return null; }
    if ((x.protocol !== 'https:' && x.protocol !== 'http:') || x.username || x.password || x.href.length > LIMITS.url) return null;
    const out = { kind: it.kind === 'drive' ? 'drive' : 'link', title: line(it.title, LIMITS.title) || x.hostname, url: x.href };
    if (out.kind === 'drive' && it.type) out.type = line(it.type, LIMITS.openType);
    return out;
  }).filter(Boolean).slice(0, LIMITS.openItems);
}

// Whether a page lets itself be shown inside another, from what the /frame
// check heard (ADDON-DESIGN.md, "Showing a learner's app"): its status, the
// address it ended at, and its headers. frame-ancestors outranks
// X-Frame-Options, and only "anywhere" passes, since Meet is an ancestor too.
// A page that ends at a sign-in, or is a download, opens in a tab instead.
const SIGNIN = /^(accounts\.google\.com|login\.microsoftonline\.com|login\.live\.com|appleid\.apple\.com|github\.com\/login)$/;
export function frameAncestors(csp) {
  const all = String(csp || '').split(',').map((p) => /(?:^|;)\s*frame-ancestors\s+([^;]*)/i.exec(p)).filter(Boolean).map((m) => m[1].trim());
  if (!all.length) return null;
  return all.find((v) => !/(^|\s)(\*|https:)(\s|$)/.test(v)) || all[0];
}
export function frameVerdict(h) {
  h = h || {};
  const url = typeof h.url === 'string' ? h.url : '';
  const xfo = String(h.xfo || '').trim(), fa = frameAncestors(h.csp);
  const out = (ok, why) => ({ ok, why, url, xfo, frameAncestors: fa });
  if (h.timedOut) return out(false, 'slow');
  if (h.failed || !(h.status >= 200 && h.status < 300)) return out(false, 'unreachable');
  let host = '';
  try { const u = new URL(url); host = u.hostname + (u.hostname === 'github.com' ? '/' + u.pathname.split('/')[1] : ''); } catch (e) {}
  if (SIGNIN.test(host) || /(^|\.)auth0\.com$/.test(host)) return out(false, 'signin');
  const type = String(h.type || '').toLowerCase();
  if (/^\s*attachment/i.test(String(h.disposition || '')) || (type && !/^(text\/|application\/xhtml)/.test(type))) return out(false, 'download');
  const anywhere = fa === null || /(^|\s)(\*|https:)(\s|$)/.test(fa);
  return (fa !== null || !xfo) && anywhere ? out(true, null) : out(false, 'refuses');
}

// A Meet call's own address, the only place a breakout room can send people.
const MEETLINK = /^(?:https:\/\/)?(?:www\.)?meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})(?:[/?#].*)?$/;
export function meetOk(u) { const x = MEETLINK.exec(String(u || '').trim()); return x ? 'https://meet.google.com/' + x[1] : null; }

// A workbook's blocks as a room carries them (session-plan.js blocks() makes
// the same shape): words, an answer in words, a choice, or a table whose
// empty cells are filled in.
export function workbookBlocks(list) {
  let n = 0;
  const out = (Array.isArray(list) ? list : []).slice(0, 60).map((b) => {
    if (!b || !['text', 'free', 'choice', 'table'].includes(b.type)) return null;
    const t = text(b.text, 3000).trim();
    if (!t) return null;
    const o = { key: 'b' + (n + 1), type: b.type, text: t };
    if (b.type === 'choice') {
      o.multiple = b.multiple === true;
      o.choices = (Array.isArray(b.choices) ? b.choices : []).map((c) => line(c, 200)).filter(Boolean).slice(0, 12);
      if (o.choices.length < 2) return null;
    }
    if (b.type === 'table') {
      o.rows = (Array.isArray(b.rows) ? b.rows : []).slice(0, 20).map((r) => (Array.isArray(r) ? r : []).slice(0, 8).map((c) => { const x = line(c && c.text, 300); return { text: x, fill: !x }; })).filter((r) => r.length);
      if (!o.rows.length) return null;
    }
    n += 1;
    return o;
  }).filter(Boolean);
  return JSON.stringify(out).length > LIMITS.workbook ? [] : out;
}

// One person's answer to one block, or null when it does not fit the block.
function wbValue(b, v) {
  if (b.type === 'free') { const s = text(v, LIMITS.wbValue); return typeof v === 'string' ? s : null; }
  if (b.type === 'choice') {
    if (!Array.isArray(v)) return null;
    const picks = [...new Set(v.map(Number))].filter((c) => Number.isInteger(c) && c >= 0 && c < b.choices.length).sort((x, y) => x - y);
    return b.multiple ? picks : picks.slice(0, 1);
  }
  if (b.type === 'table') {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    const out = {};
    for (const k of Object.keys(v).slice(0, 200)) {
      const m = /^(\d{1,2}),(\d{1,2})$/.exec(k);
      const cell = m && b.rows[+m[1]] && b.rows[+m[1]][+m[2]];
      if (cell && cell.fill) out[k] = text(v[k], 500);
    }
    return out;
  }
  return null;
}

// Everyone's answers, for the host to keep: names and answers, never shown to anyone else.
export function workbookAnswers(room) {
  const w = room.workbook;
  if (!w) return null;
  const all = room.wbAnswers || {};
  return { id: w.id, title: w.title, blocks: w.blocks, people: Object.keys(all).map((id) => ({ name: all[id].name, a: all[id].a, at: all[id].at })).sort((x, y) => x.at - y.at) };
}

// Video together (ADDON-DESIGN.md): a video file at its https address, an
// archive.org item (and the file in it, by its download address), or a
// YouTube video by its id. assets/video-sync-lib.js sourceOk makes the same
// check for the panel (tools/test/video-sync.test.mjs keeps them the same).
const VIDEO_FILE = /\.(mp4|webm|m4v|mov)$/i, ARCHIVE_ID = /^[A-Za-z0-9._-]{1,100}$/, YT_ID = /^[A-Za-z0-9_-]{11}$/;
export function videoSrc(src) {
  if (!src || typeof src !== 'object') return null;
  if (src.kind === 'youtube') return YT_ID.test(src.id || '') ? { kind: 'youtube', id: src.id, url: null } : null;
  if (src.kind === 'archive') {
    if (!ARCHIVE_ID.test(src.id || '')) return null;
    const url = src.url ? String(src.url) : null;
    if (url && (!url.startsWith('https://archive.org/download/' + src.id + '/') || url.length > LIMITS.url)) return null;
    const out = { kind: 'archive', id: src.id, url };
    const file = url ? decodeURIComponent(url.slice(('https://archive.org/download/' + src.id + '/').length)) : '';
    if (file && VIDEO_FILE.test(file)) out.file = file;
    return out;
  }
  if (src.kind === 'file') {
    let x;
    try { x = new URL(String(src.url || '')); } catch (e) { return null; }
    if (x.protocol !== 'https:' || x.username || x.password || !VIDEO_FILE.test(x.pathname) || x.href.length > LIMITS.url) return null;
    return { kind: 'file', id: null, url: x.href };
  }
  return null;
}
function sameSrc(a, b) { return !!a && !!b && a.kind === b.kind && a.id === b.id && a.url === b.url; }
// Where the room's video is at `now`, by the room's own clock.
export function videoAt(v, now) {
  if (!v) return 0;
  return v.playing ? Math.max(0, v.pos + (now - v.at) / 1000 * v.rate) : v.pos;
}
const WATCH = ['press', 'buffer', 'own', 'sync', 'catching', 'ended'];
// The leader's line, counted from each stage's last report: fresh ones only,
// from stages still connected, with no names.
export function watchCounts(room, now, live) {
  const out = { sync: 0, catching: 0, own: 0, press: 0, buffer: 0, ended: 0, total: 0 };
  const all = room.vreports || {};
  Object.keys(all).forEach((pid) => {
    const r = all[pid];
    if (!r || now - r.at > LIMITS.reportMs || (live && !live.has(pid))) return;
    out[r.s] += 1; out.total += 1;
  });
  return out;
}

// A dot question's dots (assets/live-lib.js cleanDots keeps the same rule):
// [{ x, y }], each from 0 to 1 across and down the picture, one to `max` of
// them, or null when any is not a dot.
export function cleanDots(list, max) {
  if (!Array.isArray(list) || !list.length || list.length > max) return null;
  const out = [];
  for (const d of list) {
    if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
    const { x, y } = d;
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) return null;
    out.push({ x: Math.round(x * 10000) / 10000, y: Math.round(y * 10000) / 10000 });
  }
  return out;
}
// Every dot placed, with nothing about who placed it or when: sorted across
// the picture, so even the order they came in is gone.
function allDots(answers) {
  const out = [];
  answers.forEach((a) => (a.dots || []).forEach((d) => out.push({ x: d.x, y: d.y })));
  return out.sort((p, q) => p.x - q.x || p.y - q.y);
}

// A Mark it up question's marks (assets/live-lib.js cleanMarks keeps the same
// rule): [{ pts: [[x, y], ...] }], one to `max` strokes of 2 to 200 points,
// each x and y from 0 to 1 across and down the picture, or null when any is
// not a mark.
export function cleanMarks(list, max) {
  if (!Array.isArray(list) || !list.length || list.length > max) return null;
  const inside = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
  const out = [];
  for (const m of list) {
    if (!m || typeof m !== 'object' || Array.isArray(m) || Object.keys(m).some((k) => k !== 'pts')) return null;
    if (!Array.isArray(m.pts) || m.pts.length < 2 || m.pts.length > 200) return null;
    const pts = [];
    for (const p of m.pts) {
      if (!Array.isArray(p) || p.length !== 2 || !inside(p[0]) || !inside(p[1])) return null;
      pts.push([Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000]);
    }
    out.push({ pts });
  }
  return out;
}
// Every stroke drawn, with nothing about who drew it or when: sorted by where
// each starts, so even the order they came in is gone. A message carries at
// most marksShown strokes and markPointsShown points; more says how many were
// left out.
function allMarks(answers) {
  const every = [];
  answers.forEach((a) => (a.marks || []).forEach((m) => every.push({ pts: m.pts.map((p) => [p[0], p[1]]) })));
  every.sort((a, b) => a.pts[0][0] - b.pts[0][0] || a.pts[0][1] - b.pts[0][1]);
  const marks = [];
  let points = 0;
  for (const m of every) {
    if (marks.length >= LIMITS.marksShown || points + m.pts.length > LIMITS.markPointsShown) break;
    marks.push(m); points += m.pts.length;
  }
  return every.length > marks.length ? { marks, more: every.length - marks.length } : { marks };
}

// A Sort into groups answer (assets/live-lib.js cleanSort keeps the same
// rule): the pile (from one) each card went in, every card sorted, or null.
export function cleanSort(list, piles, cards) {
  if (!Array.isArray(list) || list.length !== cards || !(piles >= 2)) return null;
  return list.every((v) => Number.isInteger(v) && v >= 1 && v <= piles) ? list.slice() : null;
}
// A sort's question from what the host typed: the piles, then the cards, as
// its choices, with points saying how many are piles; null when it is not one.
function sortQuestion(m) {
  const piles = int(m.points, 0, LIMITS.piles);
  const all = Array.isArray(m.choices) ? m.choices : [];
  if (piles < 2 || all.length < piles + 2) return null;
  const names = all.slice(0, piles).map((c) => line(c, LIMITS.pile));
  const cards = all.slice(piles, piles + LIMITS.cards).map((c) => line(c, LIMITS.choice));
  if (names.some((n) => !n) || new Set(names).size !== names.length || cards.some((c) => !c)) return null;
  return { choices: names.concat(cards), points: piles };
}

// Weigh it up (assets/live-lib.js cleanWeigh keeps the same rule): one whole
// number for each reason, below zero on the first side, above on the second,
// 0 for left off, at least one on.
export function cleanWeigh(list, reasons) {
  if (!Array.isArray(list) || list.length !== reasons) return null;
  if (!list.every((v) => Number.isInteger(v) && Math.abs(v) <= LIMITS.heaviest) || !list.some(Boolean)) return null;
  return list.map((v) => v || 0);
}
// Its question: two sides of their own names, then two to eight reasons.
function weighQuestion(m) {
  const all = Array.isArray(m.choices) ? m.choices : [];
  if (all.length < 4 || all.length > 2 + LIMITS.reasons) return null;
  const sides = all.slice(0, 2).map((c) => line(c, LIMITS.pile)), reasons = all.slice(2).map((c) => line(c, LIMITS.choice));
  if (!sides[0] || !sides[1] || sides[0] === sides[1] || reasons.some((c) => !c)) return null;
  return { choices: sides.concat(reasons), points: 2 };
}

// Place your stones (assets/live-lib.js cleanSpend keeps the same rule): how
// many of a person's stones went to each place, with every one of them placed.
export function cleanSpend(list, places, each) {
  if (!Array.isArray(list) || list.length !== places) return null;
  if (!list.every((v) => Number.isInteger(v) && v >= 0) || list.reduce((a, b) => a + b, 0) !== each) return null;
  return list.slice();
}
// Tie ideas together (assets/live-lib.js cleanTies keeps the same rule): one to
// twelve pairs of ideas, the smaller number first, and no pair twice.
export function cleanTies(list, n) {
  if (!Array.isArray(list) || !list.length || list.length > LIMITS.ties) return null;
  const seen = new Set();
  for (const t of list) {
    if (!Array.isArray(t) || t.length !== 2 || !Number.isInteger(t[0]) || !Number.isInteger(t[1]) || t[0] < 1 || t[1] > n || t[0] >= t[1] || seen.has(t.join('-'))) return null;
    seen.add(t.join('-'));
  }
  return list.map((t) => [t[0], t[1]]);
}
// How many people tied each pair: [smaller, larger, people].
function tiesOf(all) {
  const by = new Map();
  all.forEach((a) => (Array.isArray(a.tied) ? a.tied : []).forEach((t) => { const k = t.join('-'); by.set(k, [t[0], t[1], (by.get(k) || [0, 0, 0])[2] + 1]); }));
  return [...by.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}
// For each place, how many people put stones there and how many they put.
function stonesOf(q, all) {
  const out = q.choices.map(() => [0, 0]);
  all.forEach((a) => { if (Array.isArray(a.spent) && a.spent.length === out.length) a.spent.forEach((v, i) => { if (v) { out[i][0] += 1; out[i][1] += v; } }); });
  return out;
}

export function repoOk(owner, repo) { return /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(owner || '') && /^[A-Za-z0-9._-]{1,100}$/.test(repo || '') && !/^\.+$/.test(repo); }

// What everyone may see. Who answered what never leaves the room.
export function summary(room) {
  const q = room.question;
  if (!q) return null;
  const all = Object.values(room.answers);
  return summaryOf(q, all);
}
function summaryOf(q, all) {
  const out = { total: all.length };
  if (q.kind === 'choice' || q.kind === 'multi' || q.kind === 'scale') {
    const n = q.kind === 'scale' ? q.points : q.choices.length;
    const counts = new Array(n).fill(0);
    all.forEach((a) => (a.picks || (a.choice ? [a.choice] : [])).forEach((c) => { if (c >= 1 && c <= n) counts[c - 1] += 1; }));
    out.counts = counts;
  }
  // A ranking: each choice's average place, first being 1.
  if (q.kind === 'rank') {
    const n = q.choices.length, sum = new Array(n).fill(0);
    let count = 0;
    all.forEach((a) => { if (Array.isArray(a.order) && a.order.length === n) { count += 1; a.order.forEach((c, at) => { sum[c - 1] += at + 1; }); } });
    out.places = sum.map((s) => (count ? Math.round((s / count) * 100) / 100 : null));
  }
  // Sort into groups: for each card, how many put it in each pile.
  if (q.kind === 'sort') {
    const piles = q.points, cards = q.choices.length - piles;
    out.piles = Array.from({ length: cards }, () => new Array(piles).fill(0));
    all.forEach((a) => { if (Array.isArray(a.sorted) && a.sorted.length === cards) a.sorted.forEach((p, i) => { if (p >= 1 && p <= piles) out.piles[i][p - 1] += 1; }); });
  }
  // Weigh it up: for each reason, how many put it on each side and how heavily.
  if (q.kind === 'weigh') {
    const n = q.choices.length - 2;
    out.weights = Array.from({ length: n }, () => [0, 0, 0, 0]);
    all.forEach((a) => { if (Array.isArray(a.weighed) && a.weighed.length === n) a.weighed.forEach((v, i) => { if (v) { const j = v < 0 ? 0 : 2; out.weights[i][j] += 1; out.weights[i][j + 1] += Math.abs(v); } }); });
  }
  // Where the stones went leaves the room the way dots do: once the host reveals
  // them, or for a person who has answered when seeing after answering is on.
  if (q.kind === 'spend' && (q.reveal || q.seeAfter)) out.stones = stonesOf(q, all);
  // What people tied, by the same rule.
  if (q.kind === 'tie' && (q.reveal || q.seeAfter)) out.ties = tiesOf(all);
  // The dots go to everyone only once the host reveals them, or, when each
  // person sees the answers after answering, from the start (their own page
  // shows them only once they have answered); before, the count alone.
  if (q.kind === 'dot' && (q.reveal || q.seeAfter)) out.dots = allDots(all);
  // The same for marks.
  if (q.kind === 'mark' && (q.reveal || q.seeAfter)) Object.assign(out, allMarks(all));
  if (q.kind === 'words') {
    const by = {};
    all.forEach((a) => { const w = line(a.body, 60).toLowerCase(); if (w) by[w] = (by[w] || 0) + 1; });
    out.words = Object.keys(by).map((w) => ({ word: w, count: by[w] })).sort((a, b) => b.count - a.count).slice(0, 30);
  }
  return out;
}


// Answer, talk, answer again (research/inroom; Mazur's peer instruction), in a
// room in person only. Round one's answers are kept when the leader asks
// again; round two is the same question under an id of its own, so every
// panel treats it as a fresh question while each person's own first answer
// stays theirs. Only questions that read as bars, or stones, take a second round.
export const AGAIN_KINDS = ['choice', 'multi', 'scale', 'spend'];
export function firstOf(room, pid) {
  const r = room.round1;
  return r && room.question && room.question.of === r.id && r.answers[pid] ? r.answers[pid] : null;
}
// Round one beside round two, counts only, once the leader reveals round two.
function firstPublic(room) {
  const q = room.question, r = room.round1;
  if (!q || !r || q.of !== r.id || !q.reveal) return null;
  const s = summaryOf(q, Object.values(r.answers));
  return { id: r.id, summary: Object.assign({ total: s.total, counts: s.counts || null }, q.kind === 'spend' ? { stones: stonesOf(q, Object.values(r.answers)) } : {}) };
}
// Table groups in a room in person (research/inroom, "Table groups"): the
// people here dealt into small groups with no call. A group's mark is a letter
// (a number past 26 groups). The room hears marks and sizes alone; a person
// hears their own group's mark and notes; the leader alone hears names.
export const TABLE_SIZES = [2, 6];
// The leader types the end of the sentence; the lead-in is the room's own, and is not said twice.
export const NEIGHBOR_LEAD = 'Turn to your neighbor and ';
const NEIGHBOR_LEAD_IN = /^\s*turn to your neighbou?r\b(\s+and\b)?[\s,:;-]*/i;
export function tableMark(i, count) { return count <= 26 ? String.fromCharCode(65 + i) : String(i + 1); }
function tableGroupOf(room, pid) {
  const t = room.tables;
  if (!t) return -1;
  return t.groups.findIndex((g) => g.members.includes(pid));
}
// What one phone is sent: its own group's mark, size, the leader's prompt, and
// its group's notes with no names (its own are marked so they can be taken back).
export function tableOf(room, pid) {
  const i = tableGroupOf(room, pid);
  if (i < 0) return null;
  const g = room.tables.groups[i];
  return { mark: g.mark, size: g.members.length, prompt: room.tables.prompt || '', notes: g.notes.map((n) => ({ id: n.id, text: n.text, mine: n.pid === pid })) };
}
// What the leader alone is sent: every group's names and notes, with names.
export function hostTables(room) {
  const t = room.tables;
  if (!t) return null;
  return { size: t.size, prompt: t.prompt || '', debrief: t.debrief == null ? null : t.debrief, ...(t.boards === true ? { boards: true, board: t.board == null ? null : t.board } : {}), groups: t.groups.map((g) => ({ mark: g.mark, names: g.names.slice(), notes: g.notes.map((n) => ({ id: n.id, name: n.name, text: n.text })) })) };
}
function tablesPublic(room) {
  const t = room.tables;
  if (!t) return null;
  const d = t.debrief != null && t.groups[t.debrief] ? t.groups[t.debrief] : null;
  const b = t.boards === true && t.board != null && t.groups[t.board] ? t.groups[t.board].mark : null;
  return { size: t.size, prompt: t.prompt || '', marks: t.groups.map((g) => ({ mark: g.mark, size: g.members.length })), debrief: d ? { mark: d.mark, notes: d.notes.map((n) => n.text) } : null, ...(t.boards === true ? { boards: true, board: b } : {}) };
}
// A board for each table group in a room in person (research/inroom, "Table
// groups"): a drawing only its own members are sent, kept in the room's memory
// (room.gb, saved by the worker one key a group so a sleeping room wakes with its boards, and never inside what is published). A
// stroke is a member's slot (0 to 5, which sets a color and a shape), a flat
// list of points in a 1000 by 750 board, and nothing that names a person.
export const GBOARD = { w: 1000, h: 750 };
let GBCLOCK = 0;
function gbGroup(room, i, make) {
  if (!room.gb) { if (!make) return null; room.gb = { g: {} }; }
  if (!room.gb.g[i]) { if (!make) return null; room.gb.g[i] = { v: 0, bytes: 0, seq: 0, strokes: [] }; }
  return room.gb.g[i];
}
// A room woken from storage: the stroke counter goes on past the highest version kept, so a
// board that changes after the wake never repeats a version a device was already sent.
export function gbRestore(room) {
  if (room.gb) for (const g of Object.values(room.gb.g)) GBCLOCK = Math.max(GBCLOCK, g.v || 0);
}
function gbTotal(room) { return room.gb ? Object.values(room.gb.g).reduce((n, g) => n + g.bytes, 0) : 0; }
function gbPoints(pts) {
  if (!Array.isArray(pts) || pts.length < 2 || pts.length > LIMITS.gPoints * 2 || pts.length % 2) return null;
  const out = [];
  for (let k = 0; k < pts.length; k++) {
    const n = Number(pts[k]);
    if (!Number.isFinite(n)) return null;
    out.push(Math.max(0, Math.min(k % 2 ? GBOARD.h : GBOARD.w, Math.round(n))));
  }
  return out;
}
function gbView(g) { return g.strokes.map((x) => ({ id: x.id, k: x.k, p: x.p.slice() })); }
// What one phone is sent: its own group's board and its own slot, no one else's.
export function gboardOf(room, pid) {
  const t = room.tables;
  if (!t || t.boards !== true) return null;
  const i = tableGroupOf(room, pid);
  if (i < 0) return null;
  const g = gbGroup(room, i, false);
  return { mark: t.groups[i].mark, you: t.groups[i].members.indexOf(pid), v: g ? g.v : 0, strokes: g ? gbView(g) : [] };
}
// What the leader alone is sent: every group's board with its mark.
export function hostGboards(room) {
  const t = room.tables;
  if (!t || t.boards !== true) return null;
  return t.groups.map((gr, i) => { const g = gbGroup(room, i, false); return { index: i, mark: gr.mark, v: g ? g.v : 0, strokes: g ? gbView(g) : [] }; });
}
// What the projector is sent: the one board the leader chose, nothing else.
export function gboardShown(room) {
  const t = room.tables;
  if (!t || t.boards !== true || t.board == null || !t.groups[t.board]) return null;
  const g = gbGroup(room, t.board, false);
  return { mark: t.groups[t.board].mark, v: g ? g.v : 0, strokes: g ? gbView(g) : [] };
}
// Photo to the board (research/inroom): a photo goes to the leader alone. The
// room is told only that the moment is open and how many have come; the
// projector is sent a photo only once the leader puts it up; no one but the
// leader ever has a name beside a photo. The pictures live in room.photoData,
// beside the room and never inside what is published.
export function photosPublic(room) {
  const p = room.photos;
  if (!p) return null;
  return { open: p.open === true, prompt: p.prompt || '', count: p.items.length, shown: p.shown ? p.shown.length : 0 };
}
// What the leader is sent for one photo: the picture, who sent it, and when.
export function photoItem(room, id) {
  const it = room.photos && room.photos.items.find((x) => x.id === id);
  return it && room.photoData[id] ? { id, name: it.name, at: it.at, data: room.photoData[id] } : null;
}
// What the projector is sent: only the pictures the leader put up, with no names.
export function photosShown(room) {
  const p = room.photos;
  if (!p || !p.shown) return null;
  const out = p.shown.filter((id) => room.photoData[id]).map((id) => ({ id, data: room.photoData[id] }));
  return out.length ? out : null;
}
// A JPEG a phone made: a data address of base64 that begins as a JPEG does, and fits.
export function photoOk(data) {
  if (typeof data !== 'string' || !data.startsWith('data:image/jpeg;base64,')) return false;
  const b = data.slice(23);
  if (!/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(b)) return false;
  const bytes = Math.floor(b.length * 3 / 4) - (b.endsWith('==') ? 2 : b.endsWith('=') ? 1 : 0);
  return bytes > 0 && bytes <= LIMITS.photoBytes;
}
// What a person is sent about their own two answers; null when they have none.
export function mineOf(room, pid) {
  const q = room.question, a = room.answers[pid];
  if (!q) return null;
  const first = firstOf(room, pid);
  if (!a && !first) return null;
  return Object.assign({ id: q.id, answer: a || null }, first ? { first } : {});
}
// The leader's calm moves: Look up and Turn to your neighbor.
function neighborPublic(room, now) {
  const n = room.neighbor;
  return n && n.endsAt > now ? { prompt: n.prompt, endsAt: n.endsAt, seconds: n.seconds } : null;
}

// A saved room is one value under one key, and a value must stay under 100 KB, so a field that
// outgrows MAX_KEY (answers from 150 phones, many notes) is cut into parts of its own, each under
// the cap, and put back whole on waking. A small room is one value, exactly as it always was.
export const MAX_KEY = 90000;
const bytesOf = (v) => new TextEncoder().encode(JSON.stringify(v)).length;
export function shardRoom(kept) {
  const main = {}, parts = {};
  for (const [f, v] of Object.entries(kept)) {
    const isArr = Array.isArray(v), isObj = v && typeof v === 'object' && !isArr;
    if (!(isArr || isObj) || bytesOf(v) <= MAX_KEY) { main[f] = v; continue; }
    const entries = isArr ? v.map((x, i) => [i, x]) : Object.entries(v);
    let cur = isArr ? [] : {}, size = 2, k = 0;
    const flush = () => { parts['rp:' + f + ':' + String(k++).padStart(3, '0')] = cur; cur = isArr ? [] : {}; size = 2; };
    for (const [key, x] of entries) {
      const add = bytesOf(x) + (isArr ? 1 : bytesOf(key) + 2);
      if (size + add > MAX_KEY && size > 2) flush();
      if (isArr) cur.push(x); else cur[key] = x;
      size += add;
    }
    if (size > 2) flush();
    main[f] = isArr ? [] : {};
  }
  return { main, parts };
}
export function unshardRoom(main, parts) {
  const out = Object.assign({}, main);
  for (const k of Object.keys(parts).sort()) {
    const f = k.split(':')[1], v = parts[k];
    if (Array.isArray(v)) out[f] = (Array.isArray(out[f]) ? out[f] : []).concat(v); else out[f] = Object.assign({}, out[f], v);
  }
  return out;
}

// The pulse (research/inroom, PLAN.md 0c): what a room in person feels about
// each moment, as counts only. A reaction or a stance is added to the moment
// on now and to a five-second bucket, and no person is named or counted twice
// by anything kept here. It is kept only while the leader has reactions or
// Agree and Disagree on, only in a room in person, and within these caps.
export const PULSE = { bucketMs: 5000, buckets: 400, moments: 80 };
// The moment a room is on: a question, a slide, or whatever else the stage shows.
export function momentOf(room) {
  const q = room.question;
  if (room.show === 'question' && q) return { k: 'q:' + (q.of || q.id), label: line(q.prompt, 80) || 'Question' };
  if (room.show === 'slides') return { k: 's:' + room.shown, label: 'Slide ' + (Number(room.shown) + 1) };
  return { k: 'm:' + room.show, label: String(room.show || 'welcome').replace(/^./, (c) => c.toUpperCase()) };
}
export function pulseOn(room, opts) { return !!(opts && opts.inperson === true && (room.reactsOpen === true || room.stancesOpen === true)); }
// kind: 'a' agree, 'd' disagree, 'u' not sure, 'e' an emoji (id in what).
export function notePulse(room, kind, what, now) {
  if (!(kind === 'a' || kind === 'd' || kind === 'u' || (kind === 'e' && REACTIONS.includes(what)))) return;
  const p = room.pulse = room.pulse || { v: 0, moments: [], buckets: [] };
  const mo = momentOf(room);
  let i = p.moments.findIndex((x) => x.k === mo.k);
  if (i < 0) {
    p.moments.push({ k: mo.k, label: mo.label, a: 0, d: 0, u: 0, e: {} });
    if (p.moments.length > PULSE.moments) { p.moments.shift(); p.buckets = p.buckets.filter((b) => b.m > 0).map((b) => Object.assign({}, b, { m: b.m - 1 })); }
    i = p.moments.length - 1;
  }
  const m = p.moments[i], bi = Math.floor(now / PULSE.bucketMs);
  let b = p.buckets[p.buckets.length - 1];
  if (!b || b.b !== bi || b.m !== i) { b = { b: bi, m: i, a: 0, d: 0, e: {} }; p.buckets.push(b); if (p.buckets.length > PULSE.buckets) p.buckets.shift(); }
  if (kind === 'e') { if (!REACTIONS.includes(what)) return; m.e[what] = (m.e[what] || 0) + 1; b.e[what] = (b.e[what] || 0) + 1; }
  else if (kind === 'a' || kind === 'd') { m[kind] += 1; b[kind] += 1; }
  else if (kind === 'u') m.u += 1;
  p.v += 1;
}
// What the leader (and, when asked, the projector) is sent: counts and the moment on now.
export function pulsePublic(room, now) {
  const p = room.pulse;
  if (!p || !p.moments.length) return null;
  return { v: p.v, now: Math.floor(now / PULSE.bucketMs), cur: momentOf(room).k, bucketMs: PULSE.bucketMs, moments: p.moments.map((x) => ({ k: x.k, label: x.label, a: x.a, d: x.d, u: x.u, e: Object.assign({}, x.e) })), buckets: p.buckets.map((x) => ({ b: x.b, m: x.m, a: x.a, d: x.d, e: Object.assign({}, x.e) })) };
}

export function stanceCounts(room) {
  const out = { agree: 0, unsure: 0, disagree: 0, total: 0 };
  Object.values(room.stances).forEach((s) => { if (STANCES.includes(s)) { out[s] += 1; out.total += 1; } });
  return out;
}

function goalsOf(v) { return (Array.isArray(v) ? v : []).map((g) => line(g, 200)).filter(Boolean).slice(0, 8); }

// The one answer up on every stage (Pick for discussion): what it says, never who.
function publicPin(room) {
  const a = room.show === 'answer' && room.pin ? answerOfId(room, room.pin) : null;
  return a ? { id: room.pin, answer: Object.assign({}, a) } : null;
}

export function publicRoom(room, here, now) {
  here = here || { people: [], count: 0, hostHere: false, stages: [] };
  const q = room.question;
  const page = room.page ? { owner: room.page.owner || null, repo: room.page.repo || null, sha: room.page.sha || null, htmlV: room.page.owner || room.page.url ? 0 : room.htmlV, url: room.page.url || null, path: room.page.path || null, v: room.page.v || 0, name: room.page.name || null, together: room.page.together === true, use: room.page.use || null, ...(room.page.tab ? { tab: true } : {}) } : null;
  const use = room.page && room.page.use;
  return {
    on: room.on, host: room.host, hostName: room.hostName, title: room.title, purpose: room.purpose || '', when: room.when || '', goals: room.goals || [], keeps: room.keeps === true, talkV: room.talkV, at: room.at, shown: room.shown, show: room.show,
    question: q ? Object.assign({ id: q.id, kind: q.kind, prompt: q.prompt, choices: q.choices, points: q.points || null, reveal: q.reveal, open: q.open }, q.seeAfter ? { seeAfter: true } : {}, q.lifted && q.lifted.length ? { lifted: q.lifted } : {}, q.round === 2 ? { round: 2, of: q.of } : {}) : null,
    summary: summary(room),
    ...(firstPublic(room) ? { first: firstPublic(room) } : {}),
    ...(room.calm === true ? { calm: true } : {}),
    ...(room.codeUp === true ? { codeUp: true } : {}),
    ...(room.pulseShow === true ? { pulseShow: true } : {}),
    ...(room.reactsOpen === true || room.stancesOpen === true ? { moment: momentOf(room) } : {}),
    ...(room.tables ? { tables: tablesPublic(room) } : {}),
    ...(room.quiz ? quizPublic(room) : {}),
    ...(room.photos ? { photos: photosPublic(room) } : {}),
    ...(neighborPublic(room, now == null ? Date.now() : now) ? { neighbor: neighborPublic(room, now == null ? Date.now() : now) } : {}),
    pin: publicPin(room),
    notes: room.notes, board: room.board, page, mstate: (use === 'together' || use === 'lead' || !room.on) && room.mstate ? room.mstate : null, mcopies: use === 'own' ? Object.keys(room.mcopies || {}).length : null, card: room.card, clock: room.clock, stance: stanceCounts(room), stancesOpen: room.stancesOpen === true, reactsOpen: room.reactsOpen === true,
    people: here.people.slice(0, LIMITS.people), here: here.count, hostHere: here.hostHere, stages: here.stages,
    canTakeOver: room.on && !here.hostHere && room.hostLeft != null, worksOpen: room.worksOpen === true,
    workbook: room.workbook ? { id: room.workbook.id, title: room.workbook.title, blocks: room.workbook.blocks, open: room.workbook.open } : null,
    wbCount: room.workbook ? Object.keys(room.wbAnswers || {}).length : 0,
    groups: room.groups ? room.groups.map((g) => ({ link: g.link, members: g.members.slice(), names: (g.names || []).slice() })) : null,
    video: room.video ? Object.assign({}, room.video, { src: Object.assign({}, room.video.src), watch: room.watch || null }) : null,
    breakout: publicBreakout(room, now == null ? Date.now() : now),
    open: room.open && room.open.length ? room.open.map((it) => Object.assign({}, it)) : []
  };
}

// What people offered to show, for the host only: each person's name and
// address. Offers are erased when the host stops asking or the room ends.
export function hostWorks(room) {
  if (!room.worksOpen) return null;
  const w = room.works || {};
  return { works: Object.keys(w).map((id) => ({ id, name: w[id].name, url: w[id].url, at: w[id].at, ...(w[id].tab ? { tab: true } : {}) })).sort((a, b) => a.at - b.at) };
}

// Where each panel here is and what its person chose to show, for the host
// alone: a panel in a breakout room's call is in that room, whatever it sent;
// anyone who has left is not listed.
export function hostPlaces(room, presence) {
  if (!room.on) return null;
  const p = room.places || {}, b = room.breakout, out = [], seen = new Set([room.host]);
  const rooms = (presence && presence.rooms) || {};
  ((presence && presence.main) || []).forEach((id) => {
    if (seen.has(id)) return;
    seen.add(id);
    out.push({ id, at: p[id] ? p[id].at : 'session', showing: p[id] ? p[id].showing : null });
  });
  Object.keys(rooms).forEach((i) => {
    const r = b && b.rooms && b.rooms[i];
    if (!r) return;
    rooms[i].forEach((id) => {
      if (seen.has(id)) { const x = out.find((y) => y.id === id); if (x) { x.at = 'room:' + i; x.room = r.name; } return; }
      seen.add(id);
      out.push({ id, at: 'room:' + i, room: r.name, showing: p[id] ? p[id].showing : null });
    });
  });
  return { places: out };
}

// The words behind a question's count, for the host, with no names; for a dot
// or mark question, the dots or marks, so the host sees them before revealing them.
export function hostWords(room) {
  const q = room.question;
  if (q && q.kind === 'dot') return { id: q.id, words: [], dots: allDots(Object.values(room.answers)) };
  if (q && q.kind === 'mark') return Object.assign({ id: q.id, words: [] }, allMarks(Object.values(room.answers)));
  if (q && q.kind === 'tie') return { id: q.id, words: [], ties: tiesOf(Object.values(room.answers)) };
  if (q && q.kind === 'spend') return { id: q.id, words: [], stones: stonesOf(q, Object.values(room.answers)) };
  if (!q || (q.kind !== 'short' && q.kind !== 'words')) return null;
  return { id: q.id, words: Object.values(room.answers).map((a) => a.body).filter(Boolean) };
}

// Pick for discussion (ADDON-DESIGN.md, rule 4): each answer to the question
// has an id of its own, never the person's device id, kept while the question
// is up; the host's picks and the answer up are held only for the call.
function answerId(room, pid) {
  room.aids = room.aids || {};
  if (!room.aids[pid]) { room.aseq = (room.aseq || 0) + 1; room.aids[pid] = 'a' + room.aseq; }
  return room.aids[pid];
}
function answerOfId(room, id) {
  const aids = room.aids || {};
  const pid = Object.keys(aids).find((p) => aids[p] === id);
  return pid && room.answers[pid] ? room.answers[pid] : null;
}
function clearPicks(room) { room.picks = []; room.pin = null; room.aids = {}; }

// Every answer to the question up, for the host to read and pick from: its id
// and what it says, in the order people first answered, with no names. The
// words and dots the host already reads come with it (hostWords). A mark
// question's strokes stop at the stage's limit, and say how many more.
export function hostAnswers(room) {
  const q = room.question;
  if (!q) return null;
  const answers = [];
  let points = 0, more = 0;
  Object.keys(room.answers).forEach((pid) => {
    const a = room.answers[pid], id = room.aids && room.aids[pid];
    if (!id) return;
    if (a.marks) {
      const n = a.marks.reduce((s, m) => s + m.pts.length, 0);
      if (points + n > LIMITS.markPointsShown) { more += 1; return; }
      points += n;
    }
    answers.push(Object.assign({ id }, a));
  });
  const ids = answers.map((a) => a.id);
  const out = Object.assign({ id: q.id, words: [] }, hostWords(room) || {}, { answers, picks: (room.picks || []).filter((id) => ids.includes(id)) });
  if (more) out.answersMore = more;
  return out;
}

function cleanAnswer(q, m) {
  if (q.kind === 'choice' || q.kind === 'scale') {
    const max = q.kind === 'scale' ? q.points : q.choices.length;
    const c = Number(m.choice);
    return Number.isInteger(c) && c >= 1 && c <= max ? { choice: c } : null;
  }
  if (q.kind === 'rank') {
    const n = q.choices.length;
    if (!Array.isArray(m.order) || m.order.length !== n) return null;
    const order = m.order.map(Number);
    const ok = order.every((c) => Number.isInteger(c) && c >= 1 && c <= n) && new Set(order).size === n;
    return ok ? { order } : null;
  }
  if (q.kind === 'dot') {
    const dots = cleanDots(m.dots, q.points || 1);
    return dots ? { dots } : null;
  }
  if (q.kind === 'mark') {
    const marks = cleanMarks(m.marks, q.points || 1);
    return marks ? { marks } : null;
  }
  if (q.kind === 'sort') {
    const sorted = cleanSort(m.sorted, q.points, q.choices.length - q.points);
    return sorted ? { sorted } : null;
  }
  if (q.kind === 'weigh') {
    const weighed = cleanWeigh(m.weighed, q.choices.length - 2);
    return weighed ? { weighed } : null;
  }
  if (q.kind === 'tie') {
    const tied = cleanTies(m.tied, q.choices.length);
    return tied ? { tied } : null;
  }
  if (q.kind === 'spend') {
    const spent = cleanSpend(m.spent, q.choices.length, q.points);
    return spent ? { spent } : null;
  }
  if (q.kind === 'multi') {
    if (!Array.isArray(m.picks)) return null;
    const picks = [...new Set(m.picks.map(Number))].filter((c) => Number.isInteger(c) && c >= 1 && c <= q.choices.length);
    return { picks };
  }
  const body = text(m.body, q.kind === 'words' ? 60 : LIMITS.answer).trim();
  return body ? { body } : null;
}

// Each part its own drawing (ADDON-DESIGN.md, Board templates, rules 5 and 7):
// the drawing up is room.drawing, under room.drawKey; the others wait in
// room.drawn (as 'k:' + key), at most drawParts in all, the one used longest
// ago dropped past that.
const PART_KEY = /^[A-Za-z0-9_-]{1,64}$/;
function partKey(v) { const k = String(v == null ? '' : v); return PART_KEY.test(k) ? k : ''; }
function switchDrawing(room, key) {
  const was = room.drawKey || '';
  if (key === was) return false;
  room.drawn = room.drawn || {};
  room.drawOrder = (room.drawOrder || []).filter((k) => k !== was && k !== key);
  if (room.drawing && Object.keys(room.drawing).length) { room.drawn['k:' + was] = room.drawing; room.drawOrder.push(was); }
  else delete room.drawn['k:' + was];
  room.drawing = room.drawn['k:' + key] || {};
  delete room.drawn['k:' + key];
  room.drawKey = key;
  while (room.drawOrder.length > LIMITS.drawParts - 1) delete room.drawn['k:' + room.drawOrder.shift()];
  room.drawingBytes = Object.values(room.drawing).reduce((n, d) => n + (d.n || 0), 0);
  return true;
}

// A question as asked (Ask a question, and a question sent into the rooms):
// its kind, prompt, choices, and points, cut to the room's limits.
function cleanQuestion(m) {
  const kind = KINDS.includes(m && m.kind) ? m.kind : null;
  const prompt = line(m && m.prompt, LIMITS.prompt);
  if (!kind || !prompt) return { error: 'Write the question first.' };
  const choices = Array.isArray(m.choices) ? m.choices.map((c) => line(c, LIMITS.choice)).filter(Boolean).slice(0, kind === 'tie' ? LIMITS.ideas : LIMITS.choices) : [];
  if (kind === 'tie' && (choices.length < 3 || new Set(choices).size !== choices.length || m.choices.length > LIMITS.ideas)) return { error: 'Give three to twelve ideas, each written once.' };
  if ((kind === 'choice' || kind === 'multi' || kind === 'rank') && choices.length < 2) return { error: 'Give at least two choices, one on each line.' };
  if (kind === 'spend' && (choices.length < 2 || choices.length > LIMITS.places || new Set(choices).size !== choices.length || (Array.isArray(m.choices) && m.choices.length > LIMITS.places))) return { error: 'Give two to six choices, each with its own name.' };
  const sort = kind === 'sort' ? sortQuestion(m) : kind === 'weigh' ? weighQuestion(m) : null;
  if (kind === 'weigh' && !sort) return { error: 'Name both sides, and give two to eight reasons.' };
  if (kind === 'sort' && !sort) return { error: 'Give two to four piles and at least two cards.' };
  const out = {
    kind, prompt, choices: sort ? sort.choices : kind === 'words' || kind === 'short' || kind === 'dot' || kind === 'mark' ? null : choices,
    points: sort ? sort.points : kind === 'scale' ? int(m.points, 2, 10) : kind === 'dot' || kind === 'mark' ? int(m.points, 1, 3) : kind === 'spend' ? int(m.points, LIMITS.stones[0], LIMITS.stones[1]) : null
  };
  if (m.seeAfter === true && kind !== 'short') out.seeAfter = true;
  return out;
}

const HOST_ONLY = new Set(['stances', 'reactions', 'pulseShow', 'talk', 'go', 'show', 'ask', 'reveal', 'lift', 'close', 'pick', 'pin','clear', 'unnoteAny', 'page', 'site', 'board', 'pasted', 'card', 'clock', 'clockAdd', 'hand', 'title', 'goals', 'keeps', 'works', 'feature', 'groups', 'draw', 'lay', 'workbook', 'wbCollect', 'video', 'muse', 'open', 'again', 'lookup', 'code', 'neighbor', 'tables', 'tablesPrompt', 'tableDebrief', 'tableBoards', 'photos', 'photoShow', 'photoRemove', 'photosClear', 'quiz', 'quizShow', 'quizBoard', 'nickHide']);

// who: { pid, name, here(pid) }. Returns what changed: { room?, talk?, html?,
// to?, error?, ended? }; no result means nothing did.
export function apply(room, who, m, now, opts) {
  opts = opts || {};
  const t = m && m.t;
  if (!who || !who.pid || typeof t !== 'string') return { error: 'That message was not understood.' };
  const isHost = room.on && room.host === who.pid;
  // A breakout room's own call, linked by the main call and with no session of
  // its own: anyone in it puts the room's drawing on its stage (ADDON-DESIGN.md,
  // The rooms, rule 8), and nobody can clear it.
  const roomCall = opts.linked === true && !room.on;
  if (HOST_ONLY.has(t) && !isHost && !((t === 'draw' || t === 'lay') && roomCall)) return { error: 'Only the host can do that.' };

  switch (t) {
    case 'start': {
      if (room.on) return isHost ? {} : { error: 'Someone has already started this room.' };
      if (opts.keyed === true && who.lead !== true) return { error: KEPT };
      room.on = true; room.host = who.pid; room.hostName = who.name || ''; room.hostLeft = null;
      room.title = line(m.title, LIMITS.title);
      room.goals = goalsOf(m.goals);
      room.purpose = line(m.purpose, 300);
      room.when = whenOf(m.when);
      room.keeps = m.keeps === true;
      // The session file's own choice: attendees react only when it says so.
      if (opts.inperson === true) room.reactsOpen = m.reactions === true;
      return { room: true };
    }
    case 'claim': {
      if (!room.on) return {};
      // A keyed room's leader takes it back from any device with the key,
      // at once; nobody else ever does.
      if (opts.keyed === true) {
        if (who.lead !== true) return { error: KEPT };
        if (room.host === who.pid) return {};
        room.host = who.pid; room.hostName = who.name || ''; room.hostLeft = null;
        return { room: true };
      }
      if (who.hostHere || room.hostLeft == null || now - room.hostLeft < TAKE_OVER_MS) return { error: 'The host is still here.' };
      room.host = who.pid; room.hostName = who.name || ''; room.hostLeft = null;
      return { room: true };
    }
    case 'hand': {
      if (opts.keyed === true && who.lead !== true) return { error: KEPT };
      const to = line(m.to, 40);
      if (!to || !who.isHere(to)) return { error: 'That person has left.' };
      room.host = to; room.hostName = line(m.name, LIMITS.name);
      return { room: true };
    }
    case 'title': room.title = line(m.title, LIMITS.title); return { room: true };
    // What people will be able to do, from a planned session: on the welcome.
    case 'goals': room.goals = goalsOf(m.goals); if (typeof m.purpose === 'string') room.purpose = line(m.purpose, 300); return { room: true };
    // The host keeps this run's record in their session's Drive file
    // (ADDON-DESIGN.md, Open rooms, rule 16): everyone is told while it is on.
    case 'keeps': room.keeps = m.on === true; return { room: true };
    // The part on now's items to open; the host sends none when the part changes.
    case 'open': room.open = openItems(m.items); return { room: true };
    case 'talk': {
      room.talk = text(m.text, LIMITS.talk); room.talkV += 1;
      if (m.title != null) room.title = line(m.title, LIMITS.title);
      room.at = int(m.at, 0, 999); room.shown = int(m.shown, 0, 999);
      if (m.show) room.show = 'slides';
      return { room: true, talk: true };
    }
    case 'go':
      room.at = int(m.at, 0, 999); room.shown = int(m.shown, 0, 999); room.show = 'slides'; room.stances = {};
      return { room: true };
    case 'show': {
      if (!SHOWS.includes(m.show)) return { error: 'There is nothing like that to show.' };
      if (m.show === 'question' && !room.question) return { error: 'Ask a question first.' };
      if (m.show === 'page' && !room.page) return { error: 'Choose a page first.' };
      if (m.show === 'board' && !room.board) return { error: 'Say what everyone should add first.' };
      if (m.show === 'video' && !room.video) return { error: 'Put a video up first.' };
      room.show = m.show;
      return { room: true };
    }
    case 'ask': {
      const q = cleanQuestion(m);
      if (q.error) return q;
      // A correct answer makes a quiz question, in a room in person alone; it is kept in the quiz, never in the question.
      if (m.correct != null && opts.inperson !== true) return { error: IN_PERSON };
      const key = cleanKey(m, q, room);
      if (key && key.error) return key;
      room.seq += 1;
      room.question = { id: 'q' + room.seq, kind: q.kind, prompt: q.prompt, choices: q.choices, points: q.points, reveal: m.reveal === true, open: true };
      if (key) { room.quiz = room.quiz || newQuiz(); room.quiz.keys['q' + room.seq] = key; }
      if (room.quiz) room.quiz.sureAt = null;
      // See the answers after answering: each person's page shows the results once they have answered.
      if (q.seeAfter) room.question.seeAfter = true;
      room.answers = {}; room.round1 = null; room.show = 'question'; clearPicks(room);
      return { room: true };
    }
    // Ask the same question again as round two, keeping round one's answers.
    case 'again': {
      if (opts.inperson !== true) return { error: IN_PERSON };
      const q = room.question;
      if (!q || q.round === 2) return { error: 'There is no question to ask again.' };
      if (room.quiz && room.quiz.shown[q.id]) return { error: 'The answer is already up.' };
      if (!AGAIN_KINDS.includes(q.kind)) return { error: 'That kind of question has no second round.' };
      room.round1 = { id: q.id, answers: room.answers };
      room.seq += 1;
      room.question = { id: 'q' + room.seq, kind: q.kind, prompt: q.prompt, choices: q.choices, points: q.points, reveal: false, open: true, round: 2, of: q.id };
      room.answers = {}; room.show = 'question'; clearPicks(room);
      return { room: true };
    }
    // Look up: every phone turns calm until the leader clears it.
    case 'lookup':
      if (opts.inperson !== true) return { error: IN_PERSON };
      if (m.on === true) room.calm = true; else delete room.calm;
      return { room: true };
    // Show the code: the projector puts the join code and QR over whatever is up.
    case 'code':
      if (opts.inperson !== true) return { error: IN_PERSON };
      if (m.on === true) room.codeUp = true; else delete room.codeUp;
      return { room: true };
    // Turn to your neighbor: a prompt and a quiet clock on every phone.
    case 'neighbor': {
      if (opts.inperson !== true) return { error: IN_PERSON };
      if (m.clear === true) { room.neighbor = null; return { room: true }; }
      // The leader's whole sentence stands as written (whole); a bare tail still gets the lead-in.
      const said = line(m.prompt, 200), whole = m.whole === true && said.replace(NEIGHBOR_LEAD_IN, '') ? said : '';
      const typed = whole || said.replace(NEIGHBOR_LEAD_IN, '');
      if (!typed) return { error: 'Write what to talk about first.' };
      const prompt = whole || NEIGHBOR_LEAD + typed;
      const seconds = m.seconds == null ? 120 : int(m.seconds, 10, 1800);
      room.neighbor = { prompt, seconds, endsAt: now + seconds * 1000 };
      return { room: true };
    }
    // Table groups: deal only the people here, never the host, a paired
    // leader, or a projector, into small groups, one mark each.
    case 'tables': {
      if (opts.inperson !== true) return { error: IN_PERSON };
      if (m.open === false) { room.tables = null; room.gb = null; if (room.quiz) { room.quiz.tbl = {}; room.quiz.board = null; } return { room: true, gboards: true }; }
      const size = m.size == null ? 4 : int(m.size, TABLE_SIZES[0], TABLE_SIZES[1]);
      const skip = new Set([room.host].concat(who.leaders || []));
      const present = (who.present || []).map((p) => (typeof p === 'string' ? { id: p, name: '' } : p)).filter((p) => p && p.id && !skip.has(p.id));
      if (!present.length) return { error: 'No one is here to put in groups yet.' };
      const named = {}; present.forEach((p) => { named[p.id] = line(p.name, LIMITS.name); });
      const order = (opts.shuffle || shuffle)(present.map((p) => p.id));
      const count = Math.ceil(order.length / size);
      const groups = [];
      for (let i = 0; i < count; i++) groups.push({ mark: tableMark(i, count), members: [], names: [], notes: [] });
      order.forEach((id, i) => { const g = groups[i % count]; g.members.push(id); g.names.push(named[id] || ''); });
      room.tables = { size, prompt: '', debrief: null, seq: 0, groups };
      room.gb = null;
      if (room.quiz) { room.quiz.tbl = {}; room.quiz.board = null; }
      return { room: true, gboards: true };
    }
    case 'tablesPrompt': {
      if (opts.inperson !== true) return { error: IN_PERSON };
      if (!room.tables) return { error: 'Make table groups first.' };
      room.tables.prompt = line(m.text, LIMITS.tablePrompt);
      return { room: true };
    }
    // The leader shows one group's notes on the projector, or goes back to the marks.
    case 'tableDebrief': {
      if (opts.inperson !== true) return { error: IN_PERSON };
      if (!room.tables) return { error: 'Make table groups first.' };
      const i = m.group == null ? null : Math.floor(Number(m.group));
      if (i != null && !room.tables.groups[i]) return { error: 'There is no such group.' };
      room.tables.debrief = i;
      return { room: true };
    }
    // Group boards: the leader turns one shared drawing per group on or off and
    // picks the group the projector shows. Ending them erases every drawing.
    case 'tableBoards': {
      if (opts.inperson !== true) return { error: IN_PERSON };
      const t = room.tables;
      if (!t) return { error: 'Make table groups first.' };
      if (m.on === false) { t.boards = false; t.board = null; room.gb = null; return { room: true, gboards: true }; }
      if (m.on === true) { t.boards = true; if (t.board === undefined) t.board = null; }
      if (t.boards !== true) return { error: 'Turn on group boards first.' };
      if ('show' in m) {
        const i = m.show == null ? null : Math.floor(Number(m.show));
        if (i != null && !t.groups[i]) return { error: 'There is no such group.' };
        t.board = i;
      }
      return { room: true, gboards: true };
    }
    // A stroke on one's own group's board, or taking back one's last or all of one's strokes.
    case 'tableStroke': {
      if (opts.inperson !== true) return { error: IN_PERSON };
      const t = room.tables;
      if (!t || t.boards !== true) return { error: 'The leader has not turned on group boards.' };
      const i = tableGroupOf(room, who.pid);
      if (i < 0) return { error: 'You are not in a group.' };
      const g = gbGroup(room, i, true), slot = t.groups[i].members.indexOf(who.pid);
      const drop = (list) => { g.strokes = g.strokes.filter((x) => !list.includes(x)); g.bytes = g.strokes.reduce((n, x) => n + x.n, 0); g.v = ++GBCLOCK; };
      if (m.clear === true) { drop(g.strokes.filter((x) => x.pid === who.pid)); return { gboards: true }; }
      if (m.undo === true) { const mine = g.strokes.filter((x) => x.pid === who.pid); if (mine.length) drop([mine[mine.length - 1]]); return { gboards: true }; }
      const p = gbPoints(m.p);
      if (!p) return { error: 'That drawing could not be used.' };
      const n = p.length * 5;
      if (g.strokes.length >= LIMITS.gStrokes || g.bytes + n > LIMITS.gBytes || gbTotal(room) + n > LIMITS.gTotalBytes) return { error: 'This board is full.' };
      g.seq += 1;
      g.strokes.push({ id: 's' + g.seq, k: slot, pid: who.pid, p, n });
      g.bytes += n; g.v = ++GBCLOCK;
      return { gboards: true };
    }
    // A note on one's own group's list: shared with the group, with no name to the room.
    case 'tableNote': {
      if (opts.inperson !== true) return { error: IN_PERSON };
      const i = tableGroupOf(room, who.pid);
      if (i < 0) return { error: 'You are not in a group.' };
      const g = room.tables.groups[i];
      if (m.remove != null) { g.notes = g.notes.filter((n) => !(n.id === m.remove && n.pid === who.pid)); return { room: true }; }
      const body = line(m.text, LIMITS.tableNote);
      if (!body) return {};
      if (g.notes.length >= LIMITS.tableNotes) return { error: 'This group has as many notes as fit.' };
      room.tables.seq += 1;
      g.notes.push({ id: 'n' + room.tables.seq, pid: who.pid, name: line(who.name, LIMITS.name), text: body });
      return { room: true };
    }
    // Photo to the board: the leader opens it, each phone may send a few
    // pictures to the leader alone, the leader puts some up, and ending clears them.
    case 'photos': {
      if (opts.inperson !== true) return { error: IN_PERSON };
      if (m.open === false) { if (room.photos) room.photos.open = false; return { room: true }; }
      if (!room.photos) room.photos = { open: true, prompt: '', seq: 0, items: [], shown: null };
      room.photos.open = true;
      room.photos.prompt = line(m.prompt, LIMITS.photoPrompt);
      return { room: true };
    }
    case 'photo': {
      if (opts.inperson !== true) return { error: IN_PERSON };
      const p = room.photos;
      if (!room.on || !p || !p.open) return { error: 'The leader has not asked for photos.' };
      if (who.pid === room.host) return { error: 'The leader sees photos; they do not send them.' };
      if (!photoOk(m.data)) return { error: 'That photo could not be used.' };
      if (p.items.length >= LIMITS.photos) return { error: 'The board has as many photos as fit.' };
      if (p.items.filter((x) => x.pid === who.pid).length >= LIMITS.photosEach) return { error: 'You have sent as many photos as fit.' };
      p.seq += 1;
      const id = 'p' + p.seq;
      p.items.push({ id, pid: who.pid, name: line(who.name, LIMITS.name), at: now });
      room.photoData[id] = m.data;
      return { room: true, photos: true, reply: { t: 'photoOk', n: p.items.filter((x) => x.pid === who.pid).length } };
    }
    case 'photoShow': {
      if (opts.inperson !== true) return { error: IN_PERSON };
      const p = room.photos;
      if (!p) return { error: 'No photos have been asked for.' };
      const ids = (Array.isArray(m.ids) ? m.ids : []).filter((id) => typeof id === 'string' && p.items.some((x) => x.id === id));
      p.shown = ids.length ? Array.from(new Set(ids)).slice(0, LIMITS.photoGrid) : null;
      return { room: true };
    }
    case 'photoRemove': {
      if (opts.inperson !== true) return { error: IN_PERSON };
      const p = room.photos;
      if (!p) return {};
      p.items = p.items.filter((x) => x.id !== m.id);
      delete room.photoData[m.id];
      if (p.shown) { p.shown = p.shown.filter((id) => id !== m.id); if (!p.shown.length) p.shown = null; }
      return { room: true, photos: true };
    }
    case 'photosClear': {
      if (opts.inperson !== true) return { error: IN_PERSON };
      room.photos = null; room.photoData = {};
      return { room: true, photos: true };
    }
    case 'reveal':
      if (!room.question) return {};
      room.question.reveal = m.on === true;
      return { room: true };
    // Weigh it up: the host takes a reason off everyone's balance, or puts it back.
    case 'lift': {
      const q = room.question, n = Number(m.n);
      if (!q || q.kind !== 'weigh' || !Number.isInteger(n) || n < 1 || n > q.choices.length - 2) return { error: 'That reason is not on the balance.' };
      const off = (q.lifted || []).filter((x) => x !== n);
      q.lifted = (m.on === true ? off.concat([n]) : off).sort((a, b) => a - b);
      return { room: true };
    }
    case 'close':
      if (!room.question) return {};
      // Close only ends answering: the stage keeps what it shows, and the
      // host's Next moves on (Ben, December 9, 2026).
      room.question.open = false;
      if (room.quiz && keyOf(room)) room.quiz.lock[room.question.id] = lockSnapshot(room, who.isHere);
      return { room: true };
    // Show the answer: the correct choices and the leader's reason go up, each phone is sent its own
    // result, and the points are counted, once. Only after answering has closed.
    case 'quizShow': {
      if (opts.inperson !== true) return { error: IN_PERSON };
      const q = room.question, key = keyOf(room);
      if (!q || !key) return { error: 'Ask a question with a correct answer first.' };
      if (q.open) return { error: 'Lock answers first.' };
      const qz = room.quiz;
      if (!qz.shown[q.id]) { qz.shown[q.id] = true; q.reveal = true; score(room, q, key); }
      return { room: true, quizMine: true };
    }
    // Table standings on the projector, only when the leader asks for them.
    case 'quizBoard': {
      if (opts.inperson !== true) return { error: IN_PERSON };
      const qz = room.quiz;
      if (m.show == null || m.show === false) { if (qz) qz.board = null; return { room: true, nicks: true }; }
      if (m.show !== 'teams' && m.show !== 'nicks') return { error: 'That list is not here yet.' };
      if (m.show === 'nicks') {
        if (!qz || !qz.nicks) return { error: 'Turn on nicknames first.' };
        qz.board = 'nicks';
        return { room: true, nicks: true };
      }
      if (!qz || !qz.done.length) return { error: 'Show an answer first.' };
      if (!room.tables) return { error: 'Make table groups first.' };
      qz.board = 'teams';
      return { room: true, nicks: true };
    }
    // Quiz settings: whether tables score, or taking the quiz down.
    case 'quiz': {
      if (opts.inperson !== true) return { error: IN_PERSON };
      if (m.off === true) { room.quiz = null; return { room: true }; }
      if (!room.quiz && (typeof m.nicknames === 'boolean' || typeof m.sure === 'boolean')) room.quiz = newQuiz();
      if (!room.quiz) return { error: 'Ask a question with a correct answer first.' };
      const qz = room.quiz;
      if (typeof m.teams === 'boolean') qz.teams = m.teams;
      if (typeof m.nicknames === 'boolean') { qz.nicks = m.nicknames; if (!m.nicknames && qz.board === 'nicks') qz.board = null; }
      if (typeof m.sure === 'boolean') qz.sureOn = m.sure;
      return { room: true, nicks: true };
    }
    // A nickname, for a person who has none (the leader switched Nicknames on). One skippable
    // moment: a nickname typed, a friendly one drawn, or a skip. The reply goes to that phone alone.
    case 'nick': {
      if (opts.inperson !== true) return { error: IN_PERSON };
      const qz = room.quiz;
      if (isHost || !qz || !qz.nicks) return { error: 'That is not on.' };
      const cur = qz.nick[who.pid];
      if (cur && !cur.hidden) return { nicks: true };
      if (m.pick === true) {
        const s = pickNick(room, who);
        return { reply: s ? { t: 'nickResult', ok: true, suggest: s } : { t: 'nickResult', ok: false, text: REFUSED } };
      }
      if (m.skip === true) { qz.nick[who.pid] = { skip: true }; return { room: true, nicks: true }; }
      const r = nickOk(room, who, m.name);
      if (r.refused || (!cur && Object.keys(qz.nick).length >= NICK.people)) return { reply: { t: 'nickResult', ok: false, text: REFUSED } };
      qz.nick[who.pid] = { n: r.nick };
      return { room: true, nicks: true, reply: { t: 'nickResult', ok: true, nick: r.nick } };
    }
    // The leader hides a nickname: it reads "A guest" everywhere, and that phone is asked for another.
    case 'nickHide': {
      if (opts.inperson !== true) return { error: IN_PERSON };
      const qz = room.quiz, r = qz && qz.nick[m.pid];
      if (!r || !r.n) return { error: 'That nickname is not here.' };
      r.hidden = true;
      return { room: true, nicks: true };
    }
    // How sure a person is of the answer they chose, before the lock: private, never scored, and sent
    // to no one else; the leader is told only how many were sure and wrong.
    case 'sure': {
      if (opts.inperson !== true) return { error: IN_PERSON };
      const qz = room.quiz, q = room.question;
      if (!qz || !qz.sureOn || !q || !keyOf(room)) return { error: 'That is not on.' };
      if (!q.open || q.id !== m.id) return { error: 'That question has closed.' };
      const level = sureLevel(m.level);
      if (!level) return { error: 'That could not be read.' };
      if (!room.answers[who.pid]) return { error: 'Choose an answer first.' };
      noteSure(room, q, who.pid, level);
      return { room: true, sureMine: { id: q.id, level } };
    }
    case 'answer': {
      const q = room.question;
      if (!q || !q.open || q.id !== m.id) return { error: 'That question has closed.' };
      const a = cleanAnswer(q, m);
      if (!a) return { error: 'That answer could not be read.' };
      room.answers[who.pid] = a;
      answerId(room, who.pid);
      return { room: true, mine: mineOf(room, who.pid) };
    }
    // Pick for discussion: the host's own list, in the order picked.
    case 'pick': {
      if (!room.question || !answerOfId(room, m.id)) return { error: 'That answer is no longer there.' };
      const picks = (room.picks || []).filter((id) => id !== m.id);
      room.picks = m.on === true ? picks.concat([m.id]) : picks;
      return { room: true };
    }
    // One answer alone on every stage, with no name; null takes it down.
    case 'pin': {
      const q = room.question;
      if (m.id == null) {
        if (room.show === 'answer') room.show = q && q.open ? 'question' : room.talk ? 'slides' : 'welcome';
        room.pin = null;
        return { room: true };
      }
      if (!q || !answerOfId(room, m.id)) return { error: 'That answer is no longer there.' };
      room.pin = m.id; room.show = 'answer';
      return { room: true };
    }
    case 'note': {
      const body = line(m.text, LIMITS.note);
      if (!body) return {};
      if (room.notes.length >= LIMITS.notes) return { error: 'The board is full.' };
      if (room.notes.filter((n) => n.by === who.pid).length >= LIMITS.notesEach) return { error: 'That is as many notes as one person can add.' };
      room.seq += 1;
      room.notes.push({ id: 'n' + room.seq, by: who.pid, name: who.name || '', text: body, votes: [] });
      return { room: true };
    }
    case 'vote': {
      const n = room.notes.find((x) => x.id === m.id);
      if (!n) return {};
      const at = n.votes.indexOf(who.pid);
      if (at >= 0) n.votes.splice(at, 1); else n.votes.push(who.pid);
      return { room: true };
    }
    case 'unnote': {
      const n = room.notes.find((x) => x.id === m.id);
      if (!n) return {};
      if (n.by !== who.pid && !isHost) return { error: 'Only its writer or the host can take a note down.' };
      room.notes = room.notes.filter((x) => x !== n);
      return { room: true };
    }
    case 'clear': room.notes = []; return { room: true };
    case 'board': {
      const prompt = line(m.prompt, LIMITS.prompt);
      if (!prompt) return { error: 'Say what everyone should add first.' };
      if (prompt !== room.board) room.notes = [];
      room.board = prompt; room.show = 'board';
      return { room: true };
    }
    case 'site': {
      const href = siteOk(m.url);
      if (!href) return { error: 'That address cannot be shown here.' };
      const again = room.page && room.page.url === href ? (room.page.v || 0) + 1 : 0;
      room.page = { url: href, v: again, name: line(m.name, 80) || new URL(href).hostname };
      // A page that refuses to be framed goes up as a card everyone opens in
      // their own tab (ADDON-DESIGN.md, "Showing a learner's app").
      if (m.tab === true && !MODEL.test(href)) room.page.tab = true;
      // A model is used one of three ways (ADDON-DESIGN.md, "Interactive
      // models"): the host shows it and everyone follows, one model everyone
      // shares, or a copy for each person. Its state starts empty each time
      // it goes up, and so does the count of saved copies.
      delete room.mstate; delete room.mcopies;
      if (MODEL.test(href)) setUse(room, modelUse(m));
      room.html = ''; room.show = 'page';
      return { room: true };
    }
    // The host changes how the model that is up is used, and nobody's model
    // reloads: everyone continues from the state it was in.
    case 'muse': {
      if (!room.page || !MODEL.test(room.page.url || '')) return { error: 'No model is up.' };
      if (!MODEL_USES.includes(m.use)) return { error: 'That is not a way to use a model.' };
      if (room.page.use === m.use) return {};
      setUse(room, m.use);
      return { room: true };
    }
    // Someone has their own copy of the model saved; the host sees how many,
    // never who.
    case 'mcopy': {
      if (!room.on || room.show !== 'page' || !room.page || room.page.use !== 'own') return {};
      room.mcopies = room.mcopies || {};
      if (room.mcopies[who.pid] || Object.keys(room.mcopies).length >= LIMITS.people) return {};
      room.mcopies[who.pid] = true;
      return { room: true };
    }
    case 'mstate': {
      // A breakout room's own call keeps the state of a model sent to it as
      // One model everyone shares; anyone in that call moves it (Sending
      // content into the rooms, rule 2).
      if (roomCall) {
        const st = text(m.state, LIMITS.mstate + 1);
        if (st.length > LIMITS.mstate) return { error: 'That is too much to share.' };
        try { JSON.parse(st); } catch (e) { return { error: 'That could not be shared.' }; }
        if (room.mstate && room.mstate.state === st) return {};
        room.mstate = { state: st, seq: ((room.mstate && room.mstate.seq) || 0) + 1, by: who.pid };
        return { room: true };
      }
      const use = room.page && room.page.use;
      if (!room.on || room.show !== 'page' || (use !== 'together' && use !== 'lead')) return { error: 'No shared model is up.' };
      if (use === 'lead' && !isHost) return { error: 'Only the host moves this model.' };
      const state = text(m.state, LIMITS.mstate + 1);
      if (state.length > LIMITS.mstate) return { error: 'That is too much to share.' };
      try { JSON.parse(state); } catch (e) { return { error: 'That could not be shared.' }; }
      if (room.mstate && room.mstate.state === state) return {};
      room.mstate = { state, seq: ((room.mstate && room.mstate.seq) || 0) + 1, by: who.pid };
      return { room: true };
    }
    case 'page': {
      if (!repoOk(m.owner, m.repo) || !/^[0-9a-f]{40}$/.test(m.sha || '')) return { error: 'That repository could not be read.' };
      if ((opts.blocked || []).includes((m.owner + '/' + m.repo).toLowerCase())) return { error: 'That repository cannot be shown here.' };
      const path = m.path == null || m.path === '' ? 'index.html' : String(m.path);
      if (path.length > 200 || !/^[A-Za-z0-9._/-]+\.html?$/.test(path) || path.split('/').some((x) => x === '..' || x === '')) return { error: 'That page could not be read.' };
      room.page = { owner: m.owner, repo: m.repo, sha: m.sha, path, name: m.owner + '/' + m.repo };
      room.html = ''; room.show = 'page';
      return { room: true };
    }
    case 'pasted': {
      const html = text(m.html, LIMITS.html + 1);
      if (!html.trim()) return { error: 'Paste a page first.' };
      if (html.length > LIMITS.html) return { error: 'That page is too long to show here.' };
      room.html = html; room.htmlV += 1; room.page = { name: line(m.name, 80) || null }; room.show = 'page';
      return { room: true, html: true };
    }
    case 'card':
      room.card = line(m.body, LIMITS.card); room.show = room.card ? 'card' : (room.talk ? 'slides' : 'welcome');
      return { room: true };
    case 'clock': {
      const s = int(m.seconds, 0, LIMITS.clock);
      room.clock = s ? { endsAt: now + s * 1000, label: line(m.label, 80) } : null;
      return { room: true };
    }
    // A running clock moves by up to five minutes either way, never into the past.
    case 'clockAdd': {
      if (!room.clock) return { error: 'There is no clock running.' };
      const d = Number.isFinite(Number(m.seconds)) ? int(m.seconds, -300, 300) : 0;
      room.clock = { ...room.clock, endsAt: Math.max(now, room.clock.endsAt + d * 1000) };
      return { room: true };
    }
    case 'stance':
      if (opts.inperson === true && room.stancesOpen !== true) return {};
      if (m.stance == null) delete room.stances[who.pid];
      else if (STANCES.includes(m.stance)) {
        if (room.stances[who.pid] === m.stance) delete room.stances[who.pid];
        else { room.stances[who.pid] = m.stance; if (pulseOn(room, opts)) { notePulse(room, m.stance === 'agree' ? 'a' : m.stance === 'disagree' ? 'd' : 'u', null, now); return { room: true, pulse: true }; } }
      }
      return { room: true };
    // A cohort's leader opens and closes stances, and each opening starts at zero.
    case 'stances':
      room.stances = {}; room.stancesOpen = m.open === true;
      return { room: true };
    // The emoji row is the leader's to turn on; it starts off (Ben, December 12, 2026).
    case 'reactions':
      room.reactsOpen = m.open === true;
      return { room: true };
    // The leader chooses whether the projector shows the pulse; the leader always sees it.
    case 'pulseShow':
      room.pulseShow = m.on === true;
      return { room: true };
    // Show your work: the host asks, each person offers one address (again
    // to change it, empty to take it back), and the host puts one on the stage.
    case 'works':
      room.works = {}; room.worksOpen = m.open === true;
      return { room: true };
    case 'work': {
      if (!room.on || !room.worksOpen) return { error: 'The host is not asking for work right now.' };
      room.works = room.works || {};
      if (m.url == null || m.url === '') { delete room.works[who.pid]; return { room: true, myWork: null }; }
      const href = siteOk(m.url);
      if (!href) return { error: 'That address cannot be shown here. Use a page that starts with https://.' };
      if (!room.works[who.pid] && Object.keys(room.works).length >= LIMITS.people) return { error: 'The list is full.' };
      room.works[who.pid] = { url: href, name: line(who.name, LIMITS.name), at: now };
      if (m.tab === true) room.works[who.pid].tab = true;
      return { room: true, myWork: href };
    }
    // See what each learner sees (ADDON-DESIGN.md): where this panel is and
    // what its person chose to show, kept for the host alone (hostPlaces) and
    // erased with the room. A breakout room is known from the call itself.
    case 'place': {
      if (!room.on) return {};
      if (m.at !== 'session' && m.at !== 'tools') return { error: 'That message was not understood.' };
      const s = m.showing, routes = ['stage', 'tab', 'screen'];
      const showing = s && typeof s === 'object' && routes.includes(s.route) ? { route: s.route, name: line(s.name, 80), asking: s.asking === true } : null;
      room.places = room.places || {};
      if (!room.places[who.pid] && Object.keys(room.places).length >= LIMITS.people) return {};
      room.places[who.pid] = { at: m.at, showing };
      return { places: true };
    }
    case 'feature': {
      const w = room.works && room.works[m.id];
      if (!w) return { error: 'That offer was taken back.' };
      const again = room.page && room.page.url === w.url ? (room.page.v || 0) + 1 : 0;
      room.page = { url: w.url, v: again, name: w.name ? w.name + '’s work' : 'Someone’s work' };
      if (w.tab) room.page.tab = true;
      delete room.mstate; delete room.mcopies; room.html = ''; room.show = 'page';
      return { room: true };
    }
    // Breakout rooms: the host brings Meet links (each made with meet.new),
    // and everyone here but the host is dealt into them in a shuffled order.
    // Who is in which room is shown to everyone, as Meet's own breakouts do.
    case 'groups': {
      if (m.open === false) { room.groups = null; endBreakout(room, now); return { room: true }; }
      const links = [...new Set((Array.isArray(m.links) ? m.links : []).map(meetOk).filter(Boolean))].slice(0, 20);
      if (!links.length) return { error: 'Add a Meet link for each room.' };
      // Names are kept from this moment: once people leave for their rooms
      // they are no longer here to be named (found in a real call).
      const present = (who.present || []).map((p) => (typeof p === 'string' ? { id: p, name: '' } : p)).filter((p) => p && p.id && p.id !== room.host);
      const named = {}; present.forEach((p) => { named[p.id] = line(p.name, LIMITS.name); });
      const order = (opts.shuffle || shuffle)(present.map((p) => p.id));
      room.groups = links.map((link) => ({ link, members: [], names: [] }));
      order.forEach((id, i) => { const g = room.groups[i % links.length]; g.members.push(id); g.names.push(named[id] || ''); });
      startBreakout(room, m, now);
      return { room: true };
    }
    // Drawing together: a drawing on every stage that anyone in the call can
    // add to, one for each part that names itself. Elements merge the way Excalidraw's own collaboration merges
    // them: a higher version wins, and of two equal versions the lower
    // versionNonce. The drawing lives only in the room and goes when it ends.
    case 'draw': {
      const switched = m.part != null && !roomCall ? switchDrawing(room, partKey(m.part)) : false;
      const clear = m.clear === true && !roomCall;
      if (clear || !room.drawing) { room.drawing = {}; room.drawingBytes = 0; }
      room.show = 'draw';
      return { room: true, drawing: clear || switched };
    }
    // A board template (ADDON-DESIGN.md, Board templates, rules 3 and 7): its
    // pieces alone, laid only on a drawing nothing was ever on, erased pieces
    // included, so nothing anyone drew is ever drawn over. It puts the
    // drawing up either way, as draw does.
    case 'lay': {
      const list = Array.isArray(m.elements) ? m.elements.slice(0, LIMITS.strokes) : [];
      if (!list.length || list.some((e) => !e || typeof e !== 'object' || typeof e.id !== 'string' || !TEMPLATE_PIECE.test(e.id))) return { error: 'Only a board template can be laid.' };
      room.drawing = room.drawing || {};
      room.show = 'draw';
      if (Object.keys(room.drawing).length) return { room: true };
      const laid = apply(room, who, { t: 'strokes', elements: list }, now, opts);
      return laid.strokes ? { room: true, strokes: laid.strokes } : { room: true };
    }
    case 'strokes': {
      if ((!room.on && !roomCall) || room.show !== 'draw') return { error: 'Nothing is being drawn right now.' };
      const list = Array.isArray(m.elements) ? m.elements.slice(0, LIMITS.strokes) : [];
      room.drawing = room.drawing || {};
      const took = [];
      for (const e of list) {
        if (!e || typeof e !== 'object' || typeof e.id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(e.id)) continue;
        if (!Number.isInteger(e.version) || !Number.isInteger(e.versionNonce)) continue;
        const json = JSON.stringify(e);
        if (json.length > LIMITS.element) continue;
        const had = room.drawing[e.id];
        if (had && (had.e.version > e.version || (had.e.version === e.version && had.e.versionNonce <= e.versionNonce))) continue;
        if (!had && Object.keys(room.drawing).length >= LIMITS.drawing) return took.length ? { strokes: took } : { error: 'The drawing is full.' };
        const bytes = (room.drawingBytes || 0) - (had ? had.n : 0) + json.length;
        if (bytes > LIMITS.drawingBytes) return took.length ? { strokes: took } : { error: 'The drawing is full.' };
        room.drawing[e.id] = { e, n: json.length };
        room.drawingBytes = bytes;
        took.push(e);
      }
      return took.length ? { strokes: took } : {};
    }
    // A workbook: each person answers in their own panel, block by block,
    // and sees only their own answers; the host collects everyone's to keep.
    case 'workbook': {
      if (m.close === true) { if (room.workbook) room.workbook.open = false; if (room.show === 'workbook') room.show = room.talk ? 'slides' : 'welcome'; return { room: true }; }
      if (m.open === true && room.workbook) { room.workbook.open = true; room.show = 'workbook'; return { room: true }; }
      const blocks = workbookBlocks(m.blocks);
      if (!blocks.length) return { error: 'That workbook has nothing to answer.' };
      room.seq += 1;
      room.workbook = { id: 'w' + room.seq, title: line(m.title, LIMITS.title) || 'A workbook', blocks, open: true };
      room.wbAnswers = {}; room.show = 'workbook';
      return { room: true };
    }
    case 'wbAnswer': {
      const w = room.workbook;
      if (!room.on || !w || !w.open || w.id !== m.id) return { error: 'That workbook has closed.' };
      const b = w.blocks.find((x) => x.key === m.key);
      if (!b || b.type === 'text') return { error: 'That answer could not be read.' };
      const v = wbValue(b, m.value);
      if (v == null) return { error: 'That answer could not be read.' };
      room.wbAnswers = room.wbAnswers || {};
      const had = room.wbAnswers[who.pid] || { name: '', a: {}, at: now };
      const next = { name: line(who.name, LIMITS.name), a: { ...had.a, [b.key]: v }, at: had.at };
      if (JSON.stringify(next.a).length > LIMITS.wbPerson) return { error: 'That is more than a workbook can hold.' };
      room.wbAnswers[who.pid] = next;
      return { room: true, wbMine: { id: w.id, a: next.a } };
    }
    // Video together: the leader's panel says play, pause, a jump, or a new
    // video; the room stamps when, by its own clock, so no device's clock
    // matters, and every stage steers its own copy toward it.
    case 'video': {
      if (m.off === true) {
        room.video = null; room.vreports = {}; room.watch = null;
        if (room.show === 'video') room.show = room.talk ? 'slides' : 'welcome';
        return { room: true };
      }
      const v = room.video;
      const fin = (x) => x != null && x !== '' && Number.isFinite(Number(x));
      const clampAt = (x) => Math.max(0, Math.min(LIMITS.videoAt, Math.round(Number(x) * 100) / 100));
      const rate = fin(m.rate) ? Math.max(0.25, Math.min(2, Number(m.rate))) : null;
      if (m.src != null) {
        const src = videoSrc(m.src);
        if (!src) return { error: 'That video cannot be played here.' };
        if (!v || !sameSrc(v.src, src)) {
          room.vreports = {}; room.watch = null;
          room.video = { src, name: line(m.name, LIMITS.title), playing: m.playing === true, pos: fin(m.pos) ? clampAt(m.pos) : 0, rate: rate || 1, at: now, seq: ((v && v.seq) || 0) + 1 };
          room.show = 'video';
          return { room: true };
        }
      }
      if (!v) return { error: 'Put a video up first.' };
      let pos = videoAt(v, now);
      if (fin(m.pos)) pos = Number(m.pos);
      if (fin(m.by)) pos += Number(m.by);
      v.pos = clampAt(pos);
      if (typeof m.playing === 'boolean') v.playing = m.playing;
      if (rate) v.rate = rate;
      if (m.name != null) v.name = line(m.name, LIMITS.title);
      v.at = now; v.seq += 1;
      if (m.src != null || m.show === true) room.show = 'video';
      return { room: true };
    }
    // Each stage's state and how far off it is, every few seconds: kept in
    // memory for the leader's counts, never saved, never named.
    case 'vreport': {
      if (!room.video || !WATCH.includes(m.s) || m.lead === true) return {};
      const off = Number(m.off);
      room.vreports = room.vreports || {};
      room.vreports[who.pid] = { s: m.s, off: Number.isFinite(off) ? Math.max(-LIMITS.videoAt, Math.min(LIMITS.videoAt, Math.round(off * 100) / 100)) : 0, at: now };
      return { watch: true };
    }
    // A timed ping: the room's clock, for each stage to estimate it.
    case 'time': {
      const c = Number(m.c);
      return { reply: { t: 'time', c: Number.isFinite(c) ? c : null, s: now } };
    }
    case 'wbCollect': {
      const all = workbookAnswers(room);
      return all ? { reply: Object.assign({ t: 'wbAll' }, all) } : { error: 'There is no workbook to collect.' };
    }
    case 'roomsBack': case 'roomsMore': case 'roomsNote': case 'roomsGoing': case 'roomsDone': case 'roomsUp': case 'roomsHelp': case 'roomsMark': case 'roomsTime': case 'roomsTimeNo':
    case 'roomsAnswer': case 'roomsSay': case 'roomsReply': case 'roomsSend': case 'roomsWb': case 'roomsScreen': case 'roomsScreenOffer':
      return applyBreakout(room, who, m, now, isHost);
    default:
      return { error: 'That message was not understood.' };
  }
}

// ----------------------------------------------------------------------
// An open room's breakouts (ADDON-DESIGN.md, Open rooms, rule 11 and after).
// Every room is its own Meet call with its own room here; the main call's
// room keeps what the rooms share (their clock, the host's messages, calls
// for the host, and what each room marks to show) and hands each room's
// panels their part. The link from a room's call back to the main call is
// worker.js's: each panel in a room's call joins the main call's room as
// role 'breakout', naming its own call, and gets breakoutView() alone.
// ----------------------------------------------------------------------

// A launch's board template (assets/board-templates-lib.js clean(), the same
// shapes and limits): what every room's drawing starts from, or null for a
// blank board.
const BOARD_SHAPES = { columns: 2, timeline: 2, map: 4, parts: 4 };
const TEMPLATE_PIECE = /^tpl-[A-Za-z0-9_-]{1,60}$/;
export function breakoutBoard(v) {
  if (!v || typeof v !== 'object' || typeof v.shape !== 'string' || !Object.prototype.hasOwnProperty.call(BOARD_SHAPES, v.shape)) return null;
  const given = Array.isArray(v.labels) ? v.labels : [];
  const labels = Array.from({ length: BOARD_SHAPES[v.shape] }, (_, i) => line(given[i], 60));
  const out = { shape: v.shape };
  if (labels.some(Boolean)) out.labels = labels;
  if (v.shape === 'timeline') { const n = Math.round(Number(v.marks)); out.marks = n >= 2 && n <= 12 ? n : 5; }
  const p = line(v.prompt, 300);
  if (p) out.prompt = p;
  return out;
}

export const BREAKOUT = { minutes: 120, note: 200, mark: 400, say: 200, thread: 50, callBackMs: 30000, nowMs: 31000, moreS: 300, name: 60, prompt: 300 };
const CODE_OF = /^https:\/\/meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})$/;

// A launch: the rooms as dealt (room.groups), each with its name and prompt,
// the rooms' clock, and whether people may come back early. The main stage
// shows the rooms (ADDON-DESIGN.md, The rooms, rule 1).
export function startBreakout(room, m, now) {
  const names = Array.isArray(m.names) ? m.names : [], prompts = Array.isArray(m.prompts) ? m.prompts : [];
  const min = int(m.minutes, 0, BREAKOUT.minutes);
  room.breakout = {
    at: now, endsAt: min ? now + min * 60000 : null, called: null, ended: null, back: m.back !== false,
    // appMade: the host's panel made these calls (Meet REST), so it ends each
    // at its room's zero (Open rooms, rule 21); pasted calls are never ended.
    // endsAt: a room's own end, once the host gives it more time.
    rooms: (room.groups || []).map((g, i) => ({ code: CODE_OF.exec(g.link)[1], link: g.link, name: line(names[i], BREAKOUT.name) || 'Room ' + (i + 1), prompt: line(prompts[i], BREAKOUT.prompt), members: g.members.slice(), names: (g.names || []).slice(), appMade: m.made === true, endsAt: null })),
    notes: { all: null, each: {} }, help: {}, time: {}, marks: {}, seen: {}, up: null, shown: {}, board: breakoutBoard(m.board),
    question: roomsQuestion(room.question, m.ask), answers: {}, each: {}, thread: {}
  };
  room.show = 'rooms';
}
// The question the rooms answer: the main call's open question at the launch,
// asked of each person or of the room (Ben, December 5, 2026: "answered in the
// way that it has been asked"), with its kind and settings unchanged.
function roomsQuestion(q, ask) {
  if (!q || !q.open || (ask !== 'each' && ask !== 'room')) return null;
  const out = { id: q.id, kind: q.kind, prompt: q.prompt, choices: q.choices ? q.choices.slice() : null, points: q.points == null ? null : q.points, by: ask };
  if (q.seeAfter) out.seeAfter = true;
  return out;
}
// End breakouts: the rooms' calls are let go, and what the rooms marked stays
// for the debrief until the next launch or the end of the call.
export function endBreakout(room, now) {
  const b = room.breakout;
  if (!b || b.ended) return;
  b.ended = now; b.help = {};
}
// Where the rooms are: running, coming back (the clock reached zero, or the
// host called everyone back with thirty seconds or less left), or ended.
export function breakoutPhase(b, now) {
  if (!b) return null;
  if (b.ended) return { phase: 'ended', because: null };
  if (b.called) return { phase: 'back', because: 'called' };
  if (b.endsAt != null && b.endsAt <= now) return { phase: 'back', because: 'time' };
  return { phase: 'running', because: null };
}
// One room's phase (Open rooms, rule 21): a room the host gave more time
// keeps its own end once it is later than the rooms' clock, and a call back
// does not touch it; otherwise the rooms' phase.
function ownEnd(b, r) { return r && r.endsAt != null && (b.endsAt == null || r.endsAt > b.endsAt) ? r.endsAt : null; }
export function roomPhase(b, i, now) {
  const p = breakoutPhase(b, now), own = b && ownEnd(b, b.rooms[i]);
  if (!p || p.phase === 'ended' || own == null) return p;
  return own > now ? { phase: 'running', because: null } : { phase: 'back', because: 'time' };
}
// A room's end: its own, or the rooms' clock.
export function roomEndsAt(b, i) { const own = ownEnd(b, b.rooms[i]); return own != null ? own : b.endsAt; }
// Which room a call is, by its Meet code, while the rooms have not ended.
export function roomOfCode(room, code) {
  const b = room.breakout;
  if (!b || b.ended || typeof code !== 'string') return -1;
  return b.rooms.findIndex((r) => r.code === code);
}
// The calls a launch made, for linking each call's own room to this one.
export function breakoutCodes(room) {
  const b = room && room.breakout;
  return b && !b.ended ? b.rooms.map((r) => r.code) : [];
}
// A panel in a room's call was seen there: kept until the rooms end, so the
// host can tell someone who came back from someone who never went.
export function noteSeen(room, at, pid, now) {
  const b = room.breakout;
  if (!b || at < 0 || !pid) return false;
  const k = at + ':' + pid;
  if (b.seen[k]) return false;
  if (Object.keys(b.seen).length >= LIMITS.people * 2) return false;
  b.seen[k] = now;
  return true;
}

// ----------------------------------------------------------------------
// Sending content into the rooms (ADDON-DESIGN.md, "Sending content into the
// rooms (B5, December 9, 2026)"). Ben, December 5, 2026: "I'd really like to
// be able to launch any kind of content into a breakout, including
// workbooks, boards, or other question types." The host sends one thing to
// every room or to one room; what is sent is kept once (b.sends, by id) and
// each room points at the newest it was sent (b.sent), the question it
// answers (b.asked), and the workbook it fills in together (b.wb).
// ----------------------------------------------------------------------
export const SEND = { kinds: ['question', 'board', 'workbook', 'slide', 'site', 'model'], slide: 4000, name: 80, kept: 8, wbRoom: 6000 };
export function cleanSend(w) {
  if (!w || typeof w !== 'object' || !SEND.kinds.includes(w.kind)) return { error: 'That cannot be sent to the rooms.' };
  if (w.kind === 'question') {
    if (w.by !== 'each' && w.by !== 'room') return { error: 'A question is asked of each person or of the room.' };
    const q = cleanQuestion(w.q);
    return q.error ? q : { kind: 'question', q: Object.assign(q, { by: w.by }) };
  }
  if (w.kind === 'board') {
    const shape = breakoutBoard(w.board);
    return { kind: 'board', board: shape, name: line(w.name, SEND.name) || 'Blank' };
  }
  if (w.kind === 'workbook') {
    const blocks = workbookBlocks(w.blocks);
    if (!blocks.length) return { error: 'That workbook has nothing to answer.' };
    return { kind: 'workbook', title: line(w.title, LIMITS.title) || 'A workbook', blocks };
  }
  if (w.kind === 'slide') {
    const t = text(w.text, SEND.slide).trim();
    if (!t) return { error: 'That slide is empty.' };
    return { kind: 'slide', title: line(w.title, LIMITS.title), text: t };
  }
  const href = siteOk(w.url);
  if (w.kind === 'site') {
    if (!href || MODEL.test(href)) return { error: 'That address cannot be shown here.' };
    return { kind: 'site', url: href, name: line(w.name, SEND.name) || new URL(href).hostname };
  }
  if (!href || !MODEL.test(href)) return { error: 'Choose a model from Ideas at Play.' };
  // No leader is in a room to lead a model, so it is shared or each person's own.
  return { kind: 'model', url: href, name: line(w.name, SEND.name), use: w.use === 'together' ? 'together' : 'own' };
}
function sendsOf(b) { b.sends = b.sends || {}; b.sent = b.sent || {}; b.asked = b.asked || {}; b.wb = b.wb || {}; b.kept = b.kept || {}; return b; }
// The question a room answers: the one it was sent, else the launch's.
export function questionOf(b, i) {
  const id = b.asked && b.asked[i], s = id && b.sends && b.sends[id];
  return s ? Object.assign({ id }, s.q) : b.question;
}
function workbookOf(b, i) {
  const w = b.wb && b.wb[i], s = w && b.sends && b.sends[w.id];
  return s ? { id: w.id, title: s.title, blocks: s.blocks, a: Object.assign({}, w.a) } : null;
}
function sentOut(b, i) {
  const x = b.sent && b.sent[i], s = x && b.sends && b.sends[x.id];
  return s ? Object.assign({ id: x.id, every: x.every, at: x.at }, JSON.parse(JSON.stringify(s))) : null;
}
// What every panel in the main call may know of what a room was sent: its kind and name.
function sentBrief(b, i) {
  const s = sentOut(b, i);
  if (!s) return null;
  const title = s.kind === 'question' ? s.q.prompt : s.kind === 'site' || s.kind === 'model' || s.kind === 'board' ? s.name : s.title;
  return { kind: s.kind, title: title || '', every: s.every, at: s.at };
}
// What a room answered before it was sent something new, for the host.
function keepOld(b, i, now) {
  const q = questionOf(b, i), list = b.kept[i] = b.kept[i] || [];
  if (q && (b.answers[i] || (b.each[i] && Object.keys(b.each[i]).length))) list.push({ question: questionOut(q), answer: answerOut(b, i, true), each: eachOut(b, i), at: now });
  delete b.answers[i]; delete b.each[i];
  while (list.length > SEND.kept) list.shift();
}
function keepOldWb(b, i, now) {
  const w = workbookOf(b, i), list = b.kept[i] = b.kept[i] || [];
  if (w && Object.keys(w.a).length) list.push({ workbook: w, at: now });
  while (list.length > SEND.kept) list.shift();
}
// Content no room points at any more is let go.
function dropUnsent(b) {
  const used = new Set();
  Object.values(b.sent).forEach((x) => used.add(x.id));
  Object.values(b.asked).forEach((id) => used.add(id));
  Object.values(b.wb).forEach((w) => used.add(w.id));
  Object.values(b.kept).forEach((list) => list.forEach((k) => { if (k.workbook) used.add(k.workbook.id); }));
  Object.keys(b.sends).forEach((id) => { if (!used.has(id)) delete b.sends[id]; });
}

function noteOut(n) { return n ? { body: n.body, at: n.at } : null; }
function markOut(k) { return k ? { text: k.text, at: k.at } : null; }
// A room's one answer: its words when it was asked nothing, else its answer
// to the question asked of the room. named adds who gave it, for the room.
function answerOut(b, i, named) {
  const q = questionOf(b, i);
  const k = q ? (q.by === 'room' ? b.answers && b.answers[i] : null) : b.marks[i];
  if (!k) return null;
  const out = q ? { a: Object.assign({}, k.a) } : { body: k.text };
  if (named) out.name = k.name || '';
  out.at = k.at;
  return out;
}
// Each person's answer in a room, with no names, in the order first given.
function eachOut(b, i) {
  const q = questionOf(b, i);
  if (!q || q.by !== 'each') return null;
  return Object.values((b.each && b.each[i]) || {}).map((x) => Object.assign({}, x.a));
}
function questionOut(q) { return q ? Object.assign({}, q, { choices: q.choices ? q.choices.slice() : null }) : null; }
function threadOut(b, i) { return ((b.thread && b.thread[i]) || []).map((x) => Object.assign({}, x)); }

// What everyone in the main call reads: the rooms, their clock, the
// messages, what each room marked, and which room is up. Who asked for help
// and who is where are the host's alone (hostRooms).
export function publicBreakout(room, now) {
  const b = room.breakout;
  if (!b) return null;
  const p = breakoutPhase(b, now);
  return {
    at: b.at, endsAt: b.endsAt, called: b.called, ended: b.ended, back: b.back, phase: p.phase, because: p.because, up: b.up, shown: Object.assign({}, b.shown),
    upScreen: b.upScreen || null,
    notes: { all: noteOut(b.notes.all), each: Object.fromEntries(Object.keys(b.notes.each).map((k) => [k, noteOut(b.notes.each[k])])) },
    question: questionOut(b.question),
    rooms: b.rooms.map((r, i) => {
      const wb = workbookOf(b, i);
      return {
        name: r.name, prompt: r.prompt, link: r.link, members: r.members.slice(), names: r.names.slice(), mark: markOut(b.marks[i]), answer: answerOut(b, i, false), each: eachOut(b, i),
        asked: b.asked && b.asked[i] ? questionOut(questionOf(b, i)) : null, sent: sentBrief(b, i), wb: wb ? { title: wb.title, answered: Object.keys(wb.a).length } : null,
        appMade: !!r.appMade, ownEnds: ownEnd(b, r), screen: (b.screens || {})[i] || null
      };
    })
  };
}

// One room's panels' view, from the main call's room: the room's card
// (ADDON-DESIGN.md, breakouts rules 10 to 12), the call for the host, the
// way back, and what the room marked. who: { pid }; host: the host's pid and
// name, so a room can say the host is on the way.
export function breakoutView(room, code, pid, now) {
  const b = room.breakout, at = roomOfCode(room, code);
  if (!b || at < 0) return { on: false };
  const r = b.rooms[at], p = roomPhase(b, at, now), h = b.help[at] || null, tm = (b.time || {})[at] || null;
  const notes = [b.notes.each[at] ? { to: 'room', body: b.notes.each[at].body, at: b.notes.each[at].at } : null, b.notes.all ? { to: 'all', body: b.notes.all.body, at: b.notes.all.at } : null]
    .filter(Boolean).sort((x, y) => y.at - x.at);
  const i = r.members.indexOf(pid), q = questionOf(b, at), mineNow = q && q.by === 'each' && b.each && b.each[at] && b.each[at][pid];
  return {
    on: true, at, name: r.name, prompt: r.prompt, endsAt: roomEndsAt(b, at), phase: p.phase, because: p.because, back: b.back, appMade: !!r.appMade,
    with: r.names.filter((n, k) => r.members[k] !== pid && n), mine: i >= 0, host: room.hostName || '', title: room.title || '',
    notes, help: h ? { mine: h.by === pid, going: h.going ? h.going.name || 'Your leader' : null } : null,
    time: tm ? { mine: tm.by === pid } : null,
    mark: markOut(b.marks[at]), canMark: p.phase === 'running', board: b.board || null,
    question: questionOut(q), answer: answerOut(b, at, true), canAnswer: p.phase === 'running',
    myAnswer: mineNow ? Object.assign({}, mineNow.a) : null,
    thread: threadOut(b, at), sent: sentOut(b, at), wb: workbookOf(b, at), screen: (b.screens || {})[at] || null
  };
}

// The host's running list: who has Human Shaped open in each room's call,
// who came back to the main call after being in a room, and the calls for
// the host, oldest first. presence: { rooms: { index: [pid] }, main: [pid] }.
export function hostRooms(room, presence) {
  const b = room.breakout;
  if (!b) return null;
  const inRooms = (presence && presence.rooms) || {}, main = new Set((presence && presence.main) || []);
  const here = b.rooms.map((r, i) => [...new Set(inRooms[i] || [])]);
  const back = b.ended ? b.rooms.map(() => []) : b.rooms.map((r, i) => r.members.filter((id) => b.seen[i + ':' + id] && here[i].indexOf(id) < 0 && main.has(id)));
  const help = Object.keys(b.help).map(Number).filter((i) => b.rooms[i]).map((i) => ({ room: i, by: b.help[i].by, name: b.help[i].name, at: b.help[i].at, going: b.help[i].going ? b.help[i].going.name : null }))
    .sort((x, y) => x.at - y.at);
  // Rooms asking for more time (Open rooms, rule 21), oldest first.
  const time = Object.keys(b.time || {}).map(Number).filter((i) => b.rooms[i]).map((i) => ({ room: i, by: b.time[i].by, name: b.time[i].name, at: b.time[i].at }))
    .sort((x, y) => x.at - y.at);
  // Each room's thread, and who has answered, for the host alone.
  const threads = b.rooms.map((r, i) => threadOut(b, i));
  const answered = b.rooms.map((r, i) => Object.values((b.each && b.each[i]) || {}).map((x) => x.name || 'Someone'));
  const answerBy = b.rooms.map((r, i) => { const a = answerOut(b, i, true); return a ? a.name || null : null; });
  // What each room answered before it was sent something new.
  const kept = b.rooms.map((r, i) => ((b.kept && b.kept[i]) || []).map((k) => JSON.parse(JSON.stringify(k))));
  // Each room's workbook answers, and each workbook sent once, by its id.
  const wb = b.rooms.map((r, i) => (b.wb && b.wb[i] ? { id: b.wb[i].id, a: Object.assign({}, b.wb[i].a), at: b.wb[i].at } : null));
  const wbSends = {};
  wb.forEach((w) => { const s = w && b.sends && b.sends[w.id]; if (s) wbSends[w.id] = { title: s.title, blocks: s.blocks }; });
  return { here, back, help, time, seen: Object.assign({}, b.seen), threads, answered, answerBy, kept, wb, wbSends };
}

function applyBreakout(room, who, m, now, isHost) {
  const b = room.breakout, t = m.t, p = breakoutPhase(b, now);
  const hostOnly = ['roomsBack', 'roomsMore', 'roomsNote', 'roomsGoing', 'roomsDone', 'roomsUp', 'roomsReply', 'roomsSend', 'roomsTimeNo'];
  if (hostOnly.includes(t) && !isHost) return { error: 'Only the host can do that.' };
  if (!b) return { error: 'There are no breakout rooms.' };
  // A launch kept from before answers and threads existed starts them empty.
  b.answers = b.answers || {}; b.each = b.each || {}; b.thread = b.thread || {}; b.time = b.time || {}; b.screens = b.screens || {}; sendsOf(b);
  const at =(v) => { const n = Number(v); return Number.isInteger(n) && n >= 0 && n < b.rooms.length ? n : -1; };
  // What a room's own panels do follows that room's clock (Open rooms, rule 21).
  const mineOpen = (i) => roomPhase(b, i, now).phase === 'running';
  switch (t) {
    // Call everyone back gives the rooms thirty seconds to finish, as Meet's
    // own breakouts do; with thirty seconds or less left, it is at once.
    case 'roomsBack': {
      if (p.phase !== 'running') return {};
      if (b.endsAt == null || b.endsAt - now > BREAKOUT.nowMs) b.endsAt = now + BREAKOUT.callBackMs;
      else b.called = now;
      return { room: true };
    }
    // Add 5 minutes: to every room, or (room given) to one room that asked
    // for more time, which then keeps its own clock and is not ended at this
    // call back (Open rooms, rule 21).
    case 'roomsMore': {
      if (m.room != null) {
        const i = at(m.room);
        if (i < 0 || !mineOpen(i)) return { error: 'That room has closed.' };
        b.rooms[i].endsAt = Math.max(roomEndsAt(b, i) || 0, now) + BREAKOUT.moreS * 1000;
        delete b.time[i];
        return { room: true };
      }
      if (p.phase !== 'running') return { error: 'The rooms are coming back.' };
      b.endsAt = Math.max(b.endsAt || 0, now) + BREAKOUT.moreS * 1000;
      b.rooms.forEach((r) => { if (r.endsAt != null && r.endsAt <= b.endsAt) r.endsAt = null; });
      return { room: true };
    }
    // Ask for more time: one ask a room; only who asked takes it back, and
    // the host answers with Add 5 minutes for that room or Not now.
    case 'roomsTime': {
      const i = who.room == null ? -1 : at(who.room);
      if (i < 0 || !mineOpen(i)) return { error: 'Your room is not open.' };
      const k = b.time[i];
      if (m.on === false) { if (k && k.by === who.pid) delete b.time[i]; return { room: true }; }
      if (!k) b.time[i] = { by: who.pid, name: line(who.name, LIMITS.name), at: now };
      return { room: true };
    }
    case 'roomsTimeNo': {
      const i = at(m.room);
      if (i >= 0) delete b.time[i];
      return { room: true };
    }
    // A message to every room, or to one room; the newest of each stays.
    case 'roomsNote': {
      if (p.phase !== 'running') return { error: 'The rooms are coming back.' };
      const body = line(m.body, BREAKOUT.note);
      if (!body) return { error: 'Write the message first.' };
      if (m.to == null || m.to === '') b.notes.all = { body, at: now };
      else { const i = at(m.to); if (i < 0) return { error: 'That room has closed.' }; b.notes.each[i] = { body, at: now }; }
      return { room: true };
    }
    // Ask your leader to come: one call per room; only who asked takes it back.
    case 'roomsHelp': {
      const i = who.room == null ? -1 : at(who.room);
      if (i < 0 || !mineOpen(i)) return { error: 'Your room is not open.' };
      const h = b.help[i];
      if (m.on === false) { if (h && h.by === who.pid) delete b.help[i]; return { room: true }; }
      if (!h) b.help[i] = { by: who.pid, name: line(who.name, LIMITS.name), at: now, going: null };
      return { room: true };
    }
    // Go to the room says the host is going; the first press wins.
    case 'roomsGoing': {
      const i = at(m.room), h = i >= 0 ? b.help[i] : null;
      if (!h) return { error: 'That room is no longer asking.' };
      if (!h.going) h.going = { by: who.pid, name: line(room.hostName || who.name, LIMITS.name), at: now };
      return { room: true };
    }
    case 'roomsDone': {
      const i = at(m.room);
      if (i >= 0) delete b.help[i];
      return { room: true };
    }
    // What a room shows when everyone is back: anyone in the room can change
    // it until the call back, and empty takes it back.
    case 'roomsMark': {
      const i = who.room == null ? -1 : at(who.room);
      if (i < 0) return { error: 'Your room is not open.' };
      if (!mineOpen(i)) return { error: 'The rooms have been called back.' };
      const text = text_(m.text);
      if (!text) delete b.marks[i]; else b.marks[i] = { text, by: who.pid, name: line(who.name, LIMITS.name), at: now };
      return { room: true };
    }
    // The room's answer (B2): its words when it was asked nothing (the mark,
    // as roomsMark keeps it), one answer of the question's kind when asked of
    // the room, or each person's own when asked of each person. Anyone in the
    // room changes the room's answer until the call back; empty takes it back.
    case 'roomsAnswer': {
      const i = who.room == null ? -1 : at(who.room);
      if (i < 0) return { error: 'Your room is not open.' };
      if (!mineOpen(i)) return { error: 'The rooms have been called back.' };
      const q = questionOf(b, i);
      if (!q) {
        const words = text_(m.body);
        if (!words) delete b.marks[i]; else b.marks[i] = { text: words, by: who.pid, name: line(who.name, LIMITS.name), at: now };
        return { room: true };
      }
      if (m.clear === true) {
        if (q.by === 'room') delete b.answers[i]; else if (b.each[i]) delete b.each[i][who.pid];
        return { room: true };
      }
      const a = cleanAnswer(q, m);
      if (!a) return { error: 'That answer does not fit the question.' };
      if (q.by === 'room') b.answers[i] = { a, by: who.pid, name: line(who.name, LIMITS.name), at: now };
      else {
        b.each[i] = b.each[i] || {};
        if (!b.each[i][who.pid] && Object.keys(b.each[i]).length >= LIMITS.people) return { error: 'This room has too many answers.' };
        b.each[i][who.pid] = { a, name: line(who.name, LIMITS.name), at: now };
      }
      return { room: true };
    }
    // Message your leader (B4): as many as a room wants, up to the thread's 50.
    case 'roomsSay': {
      const i = who.room == null ? -1 : at(who.room);
      if (i < 0 || b.ended) return { error: 'Your room is not open.' };
      return threadAdd(b, i, { from: 'room', name: line(who.name, LIMITS.name), body: line(m.body, BREAKOUT.say), at: now });
    }
    // Reply: the host's message to that room alone.
    case 'roomsReply': {
      const i = at(m.room);
      if (i < 0 || b.ended) return { error: 'That room has closed.' };
      return threadAdd(b, i, { from: 'leader', name: line(room.hostName || who.name, LIMITS.name), body: line(m.body, BREAKOUT.say), at: now });
    }
    // Send to breakouts (B5): one thing to every room (to null) or to one.
    // A question becomes the room's to answer and a workbook the room's to
    // fill in; what the room answered before is kept for the host.
    case 'roomsSend': {
      if (p.phase !== 'running') return { error: 'The rooms are coming back.' };
      const s = cleanSend(m.what);
      if (s.error) return s;
      const every = m.to == null || m.to === '';
      const list = every ? b.rooms.map((r, k) => k) : [at(m.to)];
      if (list[0] < 0) return { error: 'That room has closed.' };
      room.seq = (room.seq || 0) + 1;
      const id = 's' + room.seq;
      b.sends[id] = s;
      list.forEach((i) => {
        if (s.kind === 'question') { keepOld(b, i, now); b.asked[i] = id; }
        if (s.kind === 'workbook') { keepOldWb(b, i, now); b.wb[i] = { id, a: {}, at: now }; }
        b.sent[i] = { id, every, at: now };
      });
      dropUnsent(b);
      return { room: true };
    }
    // The room's workbook, filled in together by anyone in it until the call back.
    case 'roomsWb': {
      const i = who.room == null ? -1 : at(who.room), w = i >= 0 ? workbookOf(b, i) : null;
      if (!w) return { error: 'Your room has no workbook.' };
      if (!mineOpen(i)) return { error: 'The rooms have been called back.' };
      const blk = w.blocks.find((x) => x.key === m.key);
      const v = blk && blk.type !== 'text' ? wbValue(blk, m.value) : null;
      if (v == null) return { error: 'That answer could not be read.' };
      const next = Object.assign({}, w.a, { [blk.key]: v });
      if (JSON.stringify(next).length > SEND.wbRoom) return { error: 'That is more than a room’s workbook can hold.' };
      b.wb[i].a = next; b.wb[i].at = now; b.wb[i].by = line(who.name, LIMITS.name);
      return { room: true };
    }
    // The main stage: every room's card (room null), or one room's at the
    // debrief; screen: true puts up the screen the room shares now (C5), and
    // nothing else ever puts a screen up.
    case 'roomsUp': {
      if (m.room == null) { b.up = null; b.upScreen = null; room.show = 'rooms'; return { room: true }; }
      const i = at(m.room);
      if (i < 0) return { error: 'That room has closed.' };
      if (m.screen === true && !b.screens[i]) return { error: b.rooms[i].name + ' is not sharing its screen.' };
      b.upScreen = m.screen === true ? b.screens[i] : null;
      b.up = i; b.shown[i] = true; room.show = 'rooms';
      return { room: true };
    }
    // A room shows its screen (C5): someone in the room shares from /share/
    // while the room runs; stopping it, from any panel in the room, takes
    // back only that screen, at any time.
    case 'roomsScreen': {
      const i = who.room == null ? -1 : at(who.room);
      if (i < 0) return { error: 'Your room is not open.' };
      if (!SCREEN.test(m.screen || '')) return { error: 'That screen could not be read.' };
      if (m.on === false) { if (b.screens[i] === m.screen) delete b.screens[i]; return { room: true }; }
      if (!mineOpen(i)) return { error: 'The rooms have been called back.' };
      b.screens[i] = m.screen;
      return { room: true };
    }
    // In Zoom the /share/ page opens in the person's own browser with no
    // opener, so the panel offers the screen with a key first and the page
    // claims it with that key (claimScreen). The key is never broadcast.
    case 'roomsScreenOffer': {
      const i = who.room == null ? -1 : at(who.room);
      if (i < 0) return { error: 'Your room is not open.' };
      if (!SCREEN.test(m.screen || '') || !/^[0-9a-f]{32}$/.test(m.key || '')) return { error: 'That screen could not be read.' };
      b.offers = b.offers || {};
      b.offers[i] = { screen: m.screen, key: m.key };
      return {};
    }
  }
  return {};
}
const SCREEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// The /share/ window closing clears its screen by its id, which only the
// room's panels and the stages know (worker.js, /room/<code>/screen).
// The /share/ page's own claim, with the key its panel offered: on true puts
// the screen up for its room while the room runs, on false takes it back, and
// check asks only whether it is still the room's screen (the page stops when
// the panel's Stop sharing cleared it). -> { ok, changed }.
export function claimScreen(room, m, now) {
  const b = room && room.breakout, o = m || {};
  if (!b || !b.offers || !SCREEN.test(o.screen || '') || !/^[0-9a-f]{32}$/.test(o.key || '')) return { ok: false, changed: false };
  b.screens = b.screens || {};
  const i = Object.keys(b.offers).find((k) => b.offers[k].screen === o.screen);
  if (i == null) return { ok: false, changed: false };
  const want = b.offers[i].key; let diff = want.length ^ o.key.length;
  for (let n = 0; n < want.length; n++) diff |= want.charCodeAt(n) ^ (o.key.charCodeAt(n) || 0);
  if (diff) return { ok: false, changed: false };
  if (o.check === true) return { ok: b.screens[i] === o.screen, changed: false };
  if (o.on === false) { const had = b.screens[i] === o.screen; if (had) delete b.screens[i]; return { ok: true, changed: had }; }
  if (roomPhase(b, Number(i), now).phase !== 'running') return { ok: false, changed: false };
  const was = b.screens[i] === o.screen; b.screens[i] = o.screen;
  return { ok: true, changed: !was };
}
export function stopScreen(room, id) {
  const b = room && room.breakout;
  if (!b || !b.screens || !SCREEN.test(id || '')) return false;
  const i = Object.keys(b.screens).find((k) => b.screens[k] === id);
  if (i == null) return false;
  delete b.screens[i];
  return true;
}
function threadAdd(b, i, msg) {
  if (!msg.body) return { error: 'Write the message first.' };
  b.thread[i] = b.thread[i] || [];
  if (b.thread[i].length >= BREAKOUT.thread) return { error: 'This room has sent 50 messages, the most a room keeps.' };
  b.thread[i].push(msg);
  return { room: true };
}
function text_(v) { return text(v, BREAKOUT.mark * 2).replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, BREAKOUT.mark); }
