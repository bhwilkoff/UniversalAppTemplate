// What the session relay decides, kept apart from Cloudflare so it can be
// tested (tools/test/session-relay.test.mjs). The relay passes messages
// between the people editing one Drive session file and stores nothing
// (research/drive-content-type/PLAN.md, "Editing together").

export const LIMITS = { sockets: 20, bytes: 65536, burst: 100, burstMs: 10000, staleMs: 150000 };
export const FILE = /^[A-Za-z0-9_-]{10,80}$/;

// A message from an admitted editor, checked before it is passed on. Edits
// travel encrypted (`box`: the sealed text, readable only with the key kept
// in the Drive file), so the relay sees only their size and kind.
export function relayable(raw) {
  if (typeof raw !== 'string' || raw.length > LIMITS.bytes) return null;
  let m; try { m = JSON.parse(raw); } catch (e) { return null; }
  if (!m || typeof m !== 'object') return null;
  if (m.t === 'edit' && typeof m.box === 'string') return { t: 'edit', box: m.box };
  if (m.t === 'where' && (m.part == null || (typeof m.part === 'string' && m.part.length <= 40))) return { t: 'where', part: m.part || null };
  if (m.t === 'saved' && typeof m.rev === 'string' && m.rev.length <= 120) return { t: 'saved', rev: m.rev };
  if (m.t === 'want') return { t: 'want' };
  if (m.t === 'beat') return { t: 'beat' };
  if (m.t === 'state' && typeof m.box === 'string' && typeof m.to === 'string') return { t: 'state', box: m.box, to: m.to };
  return null;
}

// Who is here, in the order they came; the first of them keeps the file
// (saves to Drive for everyone), so one person writes and the rest do not.
// Someone not heard from in LIMITS.staleMs (a page closed without saying
// so) is not here: on December 2 such a ghost was the keeper, and no one
// saved. `now` defaults to the present.
export function roster(people, now) {
  const t = now || Date.now();
  const here = people.filter((p) => p && p.id && p.ok && (!p.seen || t - p.seen < LIMITS.staleMs)).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
  return here.map((p, i) => ({ id: p.id, name: p.name, part: p.part || null, keeper: i === 0 }));
}

// Drive's answer about one token and one file, in the relay's terms.
export function admit(file, about) {
  if (!file || !file.capabilities) return { ok: false, why: 'This file is not one you can open.' };
  if (!file.capabilities.canEdit) return { ok: false, why: 'You can look at this session, not edit it.' };
  const name = (about && about.user && about.user.displayName) || 'Someone';
  return { ok: true, name: String(name).slice(0, 60) };
}

// The token the browser offered as a WebSocket subprotocol, after 'hs1'
// (a header, never the address, so it stays out of request logs).
export function offered(header) {
  const parts = String(header || '').split(',').map((x) => x.trim());
  if (parts[0] !== 'hs1' || !parts[1]) return null;
  return /^[A-Za-z0-9._~-]{20,4096}$/.test(parts[1]) ? parts[1] : null;
}

// A brake on any one connection: more than LIMITS.burst messages within
// LIMITS.burstMs closes it. Counted in the socket's attachment (memory, not
// storage). On December 2 a client bug made two pages echo who-is-here at
// each other and sent 196,098 messages in under a minute.
export function brake(me, now) {
  if (!me.since || now - me.since > LIMITS.burstMs) { me.since = now; me.n = 0; }
  me.n = (me.n || 0) + 1;
  return me.n > LIMITS.burst;
}
