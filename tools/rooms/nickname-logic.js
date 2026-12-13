// Nicknames for a Live presentation's quiz (research/inroom/QUIZ-DESIGN.md, section 5 and
// phase 3). Pure functions over the room's state. Nicknames live in room.quiz.nick (saved with
// the room, so a room woken from storage keeps them, and erased when the room ends); a nickname
// is separate from the real name the leader alone sees, and reaches anyone but the leader only
// on the nickname board the leader switches on (nickBoard), never beside a real name, never
// with a person's id. Nothing here reads the time.
export const NICK = { min: 2, max: 20, tries: 3, top: 5, lines: 8, people: 300, guest: 'A guest' };
// Every refusal, whatever the cause, reads the same, so a refusal never says whose name or
// whose nickname a try collided with.
export const REFUSED = 'Try another';

const ADJECTIVES = ['Quiet', 'Bright', 'Gentle', 'Curious', 'Swift', 'Calm', 'Clever', 'Merry', 'Steady', 'Sunny', 'Brave', 'Cozy', 'Lively', 'Mellow', 'Nimble', 'Patient', 'Plucky', 'Snowy', 'Witty', 'Golden', 'Hasty', 'Kind', 'Misty', 'Jolly'];
const ANIMALS = ['Otter', 'Heron', 'Fox', 'Finch', 'Badger', 'Wren', 'Panda', 'Robin', 'Lynx', 'Ibis', 'Koala', 'Marmot', 'Newt', 'Owl', 'Puffin', 'Quail', 'Seal', 'Tern', 'Vole', 'Whale', 'Yak', 'Beaver', 'Falcon', 'Gecko'];
export const FRIENDLY = { adjectives: ADJECTIVES, animals: ANIMALS };

// The word filter: a short list kept here, in the repo. A long word is refused anywhere in a
// nickname; a short one only as a whole word, so ordinary names that contain it still pass.
const BANNED_ANYWHERE = ['fuck', 'shit', 'bitch', 'cunt', 'cock', 'pussy', 'asshole', 'bastard', 'whore', 'slut', 'nigger', 'nigga', 'faggot', 'retard', 'rapist', 'nazi', 'hitler', 'penis', 'vagina', 'porn', 'twat', 'wank', 'dildo', 'blowjob', 'jizz', 'boner'];
const BANNED_WHOLE = ['sex', 'cum', 'fag', 'ass', 'dick', 'tit', 'tits', 'rape', 'kkk', 'anal'];
const SWAPS = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b' };

function plain(s) { return String(s == null ? '' : s).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
// Letters only, common digit swaps undone; the 1 reads as i and, in the second form, as l.
function lettered(s, one) { return plain(s).replace(/[0-9]/g, (d) => (d === '1' ? one : SWAPS[d] || '')).replace(/[^a-z]/g, ''); }
function collapse(s) { return s.replace(/(.)\1+/g, '$1'); }

export function filtered(raw) {
  const words = plain(raw).split(/[^a-z0-9]+/).filter(Boolean);
  for (const one of ['i', 'l']) {
    const all = lettered(raw, one), flat = collapse(all);
    if (BANNED_ANYWHERE.some((w) => all.includes(w) || flat.includes(collapse(w)))) return true;
    const tokens = words.map((w) => lettered(w, one)).concat([all]);
    if (tokens.some((t) => BANNED_WHOLE.includes(t) || BANNED_WHOLE.includes(collapse(t)))) return true;
  }
  return false;
}

// What two nicknames, or a nickname and a name, are compared by: lower case, with spaces and
// the marks a name may hold left out.
export function same(s) { return plain(s).replace(/[\s'’.\-]+/g, ''); }
export function nickClean(v) { return String(v == null ? '' : v).replace(/\u0000/g, '').replace(/\s+/g, ' ').trim().slice(0, 200); }
const CHARS = /^[\p{L}\p{N} '’.\-]+$/u;

// Every real name the room keeps, other than this person's own: the people here, the leader's,
// and the names on notes and groups.
function realKeys(room, who) {
  const keys = new Set();
  const add = (n) => { const k = same(n); if (k) keys.add(k); };
  ((who && who.present) || []).forEach((p) => { if (p && p.id !== who.pid) add(p.name); });
  if (!who || room.host !== who.pid) add(room.hostName);
  (room.notes || []).forEach((n) => { if (n && n.by !== (who && who.pid)) add(n.name); });
  (room.groups || []).forEach((g) => ((g && g.names) || []).forEach(add));
  return keys;
}

// A nickname a person typed: { nick } to keep, or { refused: true }. The same refusal for a
// length, a mark, a taken nickname, a real name, and a filtered word.
export function nickOk(room, who, raw) {
  const nick = nickClean(raw);
  if (nick.length < NICK.min || nick.length > NICK.max || !CHARS.test(nick)) return { refused: true };
  const key = same(nick);
  if (key.length < NICK.min) return { refused: true };
  if (filtered(nick)) return { refused: true };
  const nicks = (room.quiz && room.quiz.nick) || {};
  for (const pid of Object.keys(nicks)) {
    const r = nicks[pid];
    if (!r || !r.n) continue;
    if (pid === who.pid && !r.hidden) continue;
    if (same(r.n) === key) return { refused: true };
  }
  if (realKeys(room, who).has(key)) return { refused: true };
  return { nick };
}

// A friendly pair nobody has, for Pick one for me. rnd gives a number from 0 up to 1.
export function pickNick(room, who, rnd) {
  rnd = typeof rnd === 'function' ? rnd : Math.random;
  for (let i = 0; i < 40; i++) {
    const a = ADJECTIVES[Math.floor(rnd() * ADJECTIVES.length)], b = ANIMALS[Math.floor(rnd() * ANIMALS.length)];
    const r = nickOk(room, who, a + ' ' + b);
    if (r.nick) return r.nick;
  }
  // Every random try was taken: look through all of them for a free one.
  for (const a of ADJECTIVES) for (const b of ANIMALS) { const r = nickOk(room, who, a + ' ' + b); if (r.nick) return r.nick; }
  return null;
}

// What a person is shown as: their nickname, or a guest when the leader hid it.
function shownAs(r) { return r.hidden ? NICK.guest : r.n; }

// The nickname board: people with a nickname and a point or more, by points, ties sharing a
// place, only the top places, never zeros, people who skipped, or the bottom. A fifth place
// that is tied shows every tied nickname, up to a line cap, then how many more.
export function nickBoard(room) {
  const qz = room.quiz;
  if (!qz || !qz.nicks) return null;
  const rows = [];
  Object.keys(qz.nick || {}).forEach((pid) => {
    const r = qz.nick[pid], pts = (qz.pts && qz.pts[pid]) || 0;
    if (r && r.n && pts > 0) rows.push({ pid, nick: shownAs(r), pts });
  });
  rows.sort((a, b) => b.pts - a.pts || (a.nick < b.nick ? -1 : a.nick > b.nick ? 1 : a.pid < b.pid ? -1 : 1));
  rows.forEach((r, i) => { r.place = i && rows[i - 1].pts === r.pts ? rows[i - 1].place : i + 1; });
  const top = rows.filter((r) => r.place <= NICK.top);
  return { rows: top.slice(0, NICK.lines), more: Math.max(0, top.length - NICK.lines) };
}

// What the projector is sent while the leader has the nickname board up: nickname, points,
// and place, never a person's id.
export function nickBoardPublic(room) {
  const qz = room.quiz;
  if (!qz || qz.board !== 'nicks' || !qz.nicks) return null;
  const b = nickBoard(room);
  return { nicks: b.rows.map((r) => ({ nick: r.nick, pts: r.pts, place: r.place })), more: b.more };
}

// What one phone is told about itself, and nothing about anyone else: whether to ask for a
// nickname now, the nickname it has, and whether it is on the board that is up.
export function nickMineOf(room, pid) {
  const qz = room.quiz;
  if (!qz || !qz.nicks) return { ask: false, nick: null, onBoard: false };
  const r = qz.nick && qz.nick[pid];
  const ask = !r || r.hidden === true;
  const on = qz.board === 'nicks' && !!r && !r.hidden ? !!nickBoard(room).rows.find((x) => x.pid === pid) : false;
  return { ask, nick: r && r.n && !r.hidden ? r.n : null, onBoard: on };
}

// The leader's own list: each nickname beside the name the person gave, and their points.
// names: { pid: name } for the people here.
export function hostNicks(room, names) {
  const qz = room.quiz;
  if (!qz || !qz.nicks) return null;
  names = names || {};
  return Object.keys(qz.nick || {}).filter((pid) => qz.nick[pid] && qz.nick[pid].n)
    .map((pid) => ({ pid, nick: qz.nick[pid].n, name: names[pid] || '', pts: (qz.pts && qz.pts[pid]) || 0, hidden: qz.nick[pid].hidden === true }))
    .sort((a, b) => (a.nick < b.nick ? -1 : a.nick > b.nick ? 1 : 0));
}
