// The rooms Worker itself (tools/rooms/worker.js) in node: its Room class and
// its router, with Cloudflare's Durable Object runtime stood in for (storage
// in a Map, sockets as objects that keep what they were sent). Written for
// running Human Shaped in a room (research/inroom): the projector role, the
// host key, and the six digits are the Worker's own rules, so they are tested
// where they live, not in a copy.
import { readFileSync } from 'node:fs';

const at = (p) => new URL('../../' + p, import.meta.url);

function storage() {
  const map = new Map();
  let alarm = null;
  return {
    map,
    async get(k) { return map.has(k) ? structuredClone(map.get(k)) : undefined; },
    async put(k, v) { if (typeof k === 'object') { for (const [a, b] of Object.entries(k)) map.set(a, structuredClone(b)); } else map.set(k, structuredClone(v)); },
    async delete(k) { (Array.isArray(k) ? k : [k]).forEach((x) => map.delete(x)); },
    async deleteAll() { map.clear(); alarm = null; },
    async list(o) { o = o || {}; return new Map([...map].filter(([k]) => (!o.prefix || k.startsWith(o.prefix)) && (!o.start || k >= o.start) && (!o.end || k < o.end)).sort().slice(0, o.limit || Infinity)); },
    async getAlarm() { return alarm; },
    async setAlarm(t) { alarm = t; },
    alarmAt: () => alarm
  };
}

export async function roomsWorker() {
  let src = readFileSync(at('rooms/worker.js'), 'utf8');
  src = src.replace("import { DurableObject } from 'cloudflare:workers';", 'class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }');
  src = src.replace("from './room-logic.js'", "from '" + at('rooms/room-logic.js').href + "'");
  globalThis.WebSocketRequestResponsePair = globalThis.WebSocketRequestResponsePair || class { constructor(a, b) { this.a = a; this.b = b; } };
  const mod = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));

  const objects = new Map();
  const env = { ORIGINS: 'https://humanshaped.org', BLOCKED_REPOS: '' };
  function object(name) {
    if (objects.has(name)) return objects.get(name);
    const sockets = [];
    const st = storage();
    let ready = Promise.resolve();
    const ctx = {
      storage: st,
      blockConcurrencyWhile(f) { ready = f(); return ready; },
      getWebSockets: () => sockets.slice(),
      acceptWebSocket: (ws) => sockets.push(ws),
      setWebSocketAutoResponse() {}
    };
    const room = new mod.Room(ctx, env);
    const o = { name, room, ctx, sockets, storage: st, ready: () => ready };
    objects.set(name, o);
    return o;
  }
  env.ROOM = {
    idFromName: (n) => n,
    get: (n) => ({ fetch: async (req) => { const o = object(n); await o.ready(); return o.room.fetch(req); } })
  };

  // One connection, as the Room's fetch makes it, without the 101 response
  // node cannot build: what it was sent is kept in order.
  function connect(code) {
    const o = object(code);
    let att = { pid: null, name: '', role: 'panel', code };
    const ws = {
      got: [], closed: false,
      serializeAttachment(a) { att = structuredClone(a); },
      deserializeAttachment() { return structuredClone(att); },
      send(s) { if (this.closed) throw new Error('closed'); this.got.push(JSON.parse(s)); },
      close() { this.closed = true; },
      last(t) { return [...this.got].reverse().find((m) => m.t === t) || null; },
      all(t) { return this.got.filter((m) => m.t === t); }
    };
    o.sockets.push(ws);
    return ws;
  }
  async function hello(code, h) {
    const o = object(code);
    await o.ready();
    const ws = connect(code);
    await o.room.webSocketMessage(ws, JSON.stringify(Object.assign({ t: 'hello' }, h)));
    return ws;
  }
  async function say(code, ws, m) { const o = object(code); await o.room.webSocketMessage(ws, JSON.stringify(m)); }
  async function leave(code, ws) {
    const o = object(code);
    const i = o.sockets.indexOf(ws);
    if (i >= 0) o.sockets.splice(i, 1);
    ws.closed = true;
    await o.room.webSocketClose(ws, 1000);
  }
  // Sends what the room has waiting now, as its 150 ms timer would.
  function flush(code) { const r = object(code).room; if (r.timer) { clearTimeout(r.timer); r.timer = null; } r.flush(); }
  // The room's own timers, stopped so nothing holds the test open.
  function stop() {
    for (const o of objects.values()) ['timer', 'saveTimer', 'watchTimer', 'floatTimer', 'pulseTimer', 'gbTimer'].forEach((k) => { if (o.room[k]) { clearTimeout(o.room[k]); o.room[k] = null; } });
  }
  async function fetchWorker(path, init) {
    const req = new Request('https://rooms.test' + path, init);
    return mod.default.fetch(req, env);
  }
  async function readyPost(code, body) {
    return fetchWorker('/room/' + code + '/ready', { method: 'POST', headers: { origin: 'https://humanshaped.org', 'content-type': 'application/json' }, body: JSON.stringify(body) });
  }
  async function join(digits, origin, ip) {
    const headers = { origin: origin === undefined ? 'https://humanshaped.org' : origin };
    if (ip) headers['cf-connecting-ip'] = ip;
    return fetchWorker('/join/' + digits, { headers });
  }
  return { mod, env, object, objects, connect, hello, say, leave, flush, stop, fetchWorker, readyPost, join };
}

export const SESSION = { kind: 'humanshaped-session', version: 1, title: 'A room session', parts: [{ kind: 'talk', title: 'Hello', slides: '# Hello\n' }] };

export async function keyPair() {
  const key = [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join('');
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return { key, keyHash: [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('') };
}
