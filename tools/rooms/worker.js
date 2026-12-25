// Open rooms: one Durable Object per Meet call, holding that call's slides,
// question, board, and page while it runs (ADDON-DESIGN.md, "Open rooms").
// It keeps no accounts, and a room is erased when its host ends it or a day
// after its last change. Sockets hibernate, so an idle room costs nothing.
import { DurableObject } from 'cloudflare:workers';
import { hostQuiz, boardPublic, quizMineOf, nickMineOf, sureOf, apply, blank, publicRoom, hostAnswers, hostWorks, siteOk, frameVerdict, watchCounts, REACTIONS, LIMITS, breakoutView, hostRooms, hostPlaces, roomOfCode, breakoutCodes, noteSeen, stopScreen, claimScreen, hereOf, roleOf, PROJECTOR_MAY, shortOk, newShort, keyHashOk, anonymous, slim, mineOf, missCount, missNote, JOIN_MISSES, JOIN_WINDOW, pairTokenOk, pairsLive, pairTake, PAIR_MS, PAIR_MAX, LEADERS_MAX, tableOf, hostTables, gboardOf, hostGboards, gboardShown, seesAnswers, withoutAnswers, photoItem, photosShown, notePulse, pulsePublic, pulseOn, shardRoom, unshardRoom, gbRestore } from './room-logic.js';

const CODE = /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/;
const DAY = 86400000, MAX_SOCKETS = 600, READY_MS = 6 * 3600000, READY_BYTES = 600000;

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/') return new Response('Human Shaped rooms', { headers: { 'content-type': 'text/plain' } });
    if (url.pathname === '/frame') return frameCheck(req, env, url);
    const dg = /^\/diag\/([a-z-]+)$/.exec(url.pathname);
    if (dg) return diag(req, env, url, dg[1]);
    const rd = /^\/room\/([a-z-]+)\/ready$/.exec(url.pathname);
    if (rd) return ready(req, env, rd[1]);
    const sc = /^\/room\/([a-z-]+)\/screen$/.exec(url.pathname);
    if (sc) return screenStop(req, env, sc[1]);
    const jn = /^\/join\/([A-Za-z0-9]{4,12})$/.exec(url.pathname);
    if (jn) return join(req, env, jn[1]);
    const m = /^\/room\/([a-z-]+)$/.exec(url.pathname);
    if (!m || !CODE.test(m[1])) return new Response('Not found', { status: 404 });
    if (req.headers.get('upgrade') !== 'websocket') return new Response('A room is a WebSocket', { status: 426 });
    const origin = req.headers.get('origin');
    if (origin && !String(env.ORIGINS || '').split(' ').includes(origin)) return new Response('Not from here', { status: 403 });
    return env.ROOM.get(env.ROOM.idFromName(m[1])).fetch(req);
  }
};

// A session made ready for a call before anyone opens Human Shaped in it
// (Ben, December 3, 2026: Run in Meet "has to just work"). The session editor
// hands the call's room the session it is about to run (POST), and asks
// whether it has started (GET). The first panel to open in that call takes it
// and starts it. The room keeps it only until then, and at most six hours.
async function ready(req, env, code) {
  if (!CODE.test(code)) return new Response('Not found', { status: 404 });
  const origin = req.headers.get('origin') || '';
  const ok = String(env.ORIGINS || '').split(' ').includes(origin);
  const head = { 'content-type': 'application/json', 'access-control-allow-origin': ok ? origin : 'null', 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'content-type', vary: 'origin' };
  if (req.method === 'OPTIONS') return new Response(null, { status: ok ? 204 : 403, headers: head });
  if (!ok || !['GET', 'POST'].includes(req.method)) return new Response('{"ok":false}', { status: 403, headers: head });
  const res = await env.ROOM.get(env.ROOM.idFromName(code)).fetch(new Request('https://room/ready?code=' + code, { method: req.method, body: req.method === 'POST' ? await req.text() : undefined }));
  return new Response(res.body, { status: res.status, headers: head });
}

// A room in a room (no call) is joined by four characters (research/inroom,
// ROOM-CODE.md; six digits made before that still work until they expire): each
// is a small object of its own ('join:' and the code, the Room class with no
// sockets) holding the room's code for at most a day. The room itself says
// whether the digits are still its own, so digits outliving their room are
// refused, and erased.
async function join(req, env, typed) {
  const origin = req.headers.get('origin') || '';
  const ok = String(env.ORIGINS || '').split(' ').includes(origin);
  const head = { 'content-type': 'application/json', 'access-control-allow-origin': ok ? origin : 'null', vary: 'origin' };
  if (!ok || req.method !== 'GET') return new Response('{"ok":false}', { status: 403, headers: head });
  const digits = shortOk(typed);
  if (!digits) return new Response('{"ok":false}', { status: 404, headers: head });
  // A network address that keeps missing is refused for the rest of the
  // minute: the miss count lives in a small object named for a hash of the
  // address, so no address is kept.
  const ip = req.headers.get('cf-connecting-ip') || 'none';
  const misses = env.ROOM.get(env.ROOM.idFromName('miss:' + (await sha256(ip)).slice(0, 16)));
  const asked = await (await misses.fetch(new Request('https://room/miss'))).json();
  if (asked && asked.blocked) return new Response('{"ok":false,"why":"slow"}', { status: 429, headers: Object.assign({ 'retry-after': '60' }, head) });
  const miss = async () => { await misses.fetch(new Request('https://room/miss', { method: 'POST' })); return new Response('{"ok":false}', { status: 404, headers: head }); };
  const alias = env.ROOM.get(env.ROOM.idFromName('join:' + digits));
  const a = await (await alias.fetch(new Request('https://room/alias'))).json();
  if (!a || !CODE.test(a.code || '')) return miss();
  const r = await (await env.ROOM.get(env.ROOM.idFromName(a.code)).fetch(new Request('https://room/short'))).json();
  if (!r || r.short !== digits) {
    await alias.fetch(new Request('https://room/alias', { method: 'DELETE', body: JSON.stringify({ code: a.code }) }));
    return miss();
  }
  return new Response(JSON.stringify({ ok: true, code: a.code }), { headers: head });
}

// A room's /share/ window stopping (ADDON-DESIGN.md, "A room shows its
// screen (C5)"): it may outlive the panel that opened it, so it clears its
// own screen here, by the screen's id, as it closes (sendBeacon, text/plain).
async function screenStop(req, env, code) {
  if (!CODE.test(code)) return new Response('Not found', { status: 404 });
  const origin = req.headers.get('origin') || '';
  const ok = String(env.ORIGINS || '').split(' ').includes(origin);
  const head = { 'content-type': 'application/json', 'access-control-allow-origin': ok ? origin : 'null', vary: 'origin' };
  if (!ok || req.method !== 'POST') return new Response('{"ok":false}', { status: 403, headers: head });
  const body = (await req.text()).slice(0, 200);
  const res = await env.ROOM.get(env.ROOM.idFromName(code)).fetch(new Request('https://room/screen', { method: 'POST', body }));
  return new Response(res.body, { status: res.status, headers: head });
}

// Whether a website lets itself be shown inside another page, asked when a
// link is added and before anything goes on everyone's stage. A browser cannot
// read these headers across sites, so the room asks for them, and says what it
// heard (frameVerdict, room-logic.js). A host known for slow first starts
// (a free Render app took 33 seconds, December 9, 2026) is given longer, and
// a start slower still is "slow", never "not found".
const SLOW_HOSTS = /(^|\.)(onrender\.com|herokuapp\.com|glitch\.me|replit\.app|repl\.co|railway\.app|fly\.dev)$/i;
async function frameCheck(req, env, url) {
  const origin = req.headers.get('origin') || '';
  const ok = String(env.ORIGINS || '').split(' ').includes(origin);
  const head = { 'content-type': 'application/json', 'access-control-allow-origin': ok ? origin : 'null', vary: 'origin' };
  if (!ok) return new Response('{"ok":false}', { status: 403, headers: head });
  const href = siteOk(url.searchParams.get('url'));
  if (!href) return new Response('{"ok":false,"why":"address"}', { headers: head });
  const wait = SLOW_HOSTS.test(new URL(href).hostname) ? 45000 : 8000;
  let heard;
  try {
    const res = await fetch(href, { redirect: 'follow', headers: { 'user-agent': 'HumanShapedRooms/1 (frame check)' }, signal: AbortSignal.timeout(wait) });
    try { res.body && res.body.cancel(); } catch (e) {}
    const h = (k) => res.headers.get(k) || '';
    heard = frameVerdict({ status: res.status, url: res.url || href, xfo: h('x-frame-options'), csp: h('content-security-policy'), type: h('content-type'), disposition: h('content-disposition') });
  } catch (e) {
    const late = !!e && (e.name === 'TimeoutError' || e.name === 'AbortError');
    heard = frameVerdict({ url: href, timedOut: late, failed: true });
  }
  const body = { ok: heard.ok, why: heard.why, url: heard.ok ? siteOk(heard.url) || href : href, xfo: heard.xfo, frameAncestors: heard.frameAncestors };
  return new Response(JSON.stringify(body), { headers: head });
}

// Diagnostics for building and testing the add-on (ADDON-DESIGN.md, "Seeing
// inside the add-on"): off for every call until the holder of DIAG_KEY
// switches one call on, for at most two hours. A leader's panel asks whether
// it is on; while it is, the add-on's frames send what they log, their errors,
// and on request a snapshot of what they show. Only DIAG_KEY reads it, and it
// is erased an hour after it switches off.
async function diag(req, env, url, code) {
  if (!CODE.test(code)) return new Response('Not found', { status: 404 });
  const origin = req.headers.get('origin') || '';
  const ok = String(env.ORIGINS || '').split(' ').includes(origin);
  const head = { 'content-type': 'application/json', 'access-control-allow-origin': ok ? origin : 'null', vary: 'origin' };
  const op = url.searchParams.get('op') || '';
  const keyed = !!env.DIAG_KEY && req.headers.get('authorization') === 'Bearer ' + env.DIAG_KEY;
  if (['switch', 'read', 'ask'].includes(op) ? !keyed : !(ok && ['state', 'log'].includes(op))) return new Response('{"ok":false}', { status: 403, headers: head });
  const res = await env.DIAG.get(env.DIAG.idFromName(code)).fetch(req);
  return new Response(res.body, { status: res.status, headers: head });
}

export class Diag extends DurableObject {
  async fetch(req) {
    const url = new URL(req.url), op = url.searchParams.get('op'), st = this.ctx.storage, now = Date.now();
    const until = (await st.get('until')) || 0, on = until > now;
    const json = (o) => new Response(JSON.stringify(o));
    if (op === 'state') return json({ on, until, ask: on ? (await st.get('ask')) || null : null });
    if (op === 'switch') {
      const min = Math.max(0, Math.min(120, Number(url.searchParams.get('minutes')) || 0));
      if (!min) { await st.put('until', 0); await st.setAlarm(now + 3600000); return json({ on: false }); }
      await st.put('until', now + min * 60000); await st.setAlarm(now + min * 60000 + 3600000);
      return json({ on: true, until: now + min * 60000 });
    }
    if (op === 'ask') { const ask = { id: crypto.randomUUID().slice(0, 8), what: 'snapshot', at: now }; await st.put('ask', ask); return json(ask); }
    if (op === 'log') {
      if (!on) return json({ ok: false, on: false });
      let list;
      try { list = JSON.parse((await req.text()).slice(0, 300000)); } catch (e) { return json({ ok: false }); }
      let seq = (await st.get('seq')) || 0;
      const put = {};
      (Array.isArray(list) ? list : []).slice(0, 400).forEach((e) => {
        seq += 1;
        const big = e && e.k === 'snap';
        put['e:' + String(seq).padStart(9, '0')] = { n: seq, at: now, t: Number(e && e.t) || now, f: String(e && e.f || '').slice(0, 12), id: String(e && e.id || '').slice(0, 12), k: String(e && e.k || '').slice(0, 12), m: String(e && e.m || '').slice(0, big ? 120000 : 4000) };
      });
      put.seq = seq;
      await st.put(put);
      if (seq > 4000) { const old = await st.list({ prefix: 'e:', end: 'e:' + String(seq - 4000).padStart(9, '0') }); if (old.size) await st.delete([...old.keys()]); }
      return json({ ok: true });
    }
    if (op === 'read') {
      const since = Number(url.searchParams.get('since')) || 0;
      const got = await st.list({ prefix: 'e:', start: 'e:' + String(since + 1).padStart(9, '0'), limit: 1000 });
      return json({ on, until, seq: (await st.get('seq')) || 0, entries: [...got.values()] });
    }
    return new Response('{"ok":false}', { status: 400 });
  }
  async alarm() { await this.ctx.storage.deleteAll(); }
}

async function sha256(text) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
async function pidOf(secret) { return (await sha256(secret)).slice(0, 16); }

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.room = blank();
    this.timer = null; this.saveTimer = null; this.floats = []; this.floatTimer = null; this.dirty = false; this.alarmAt = 0;
    this.photoSent = new WeakMap(); this.roomSent = new WeakMap(); this.shownSent = new WeakMap(); this.photosDirty = false; this.rates = new WeakMap(); this.strokeRates = new WeakMap(); this.drawingDirty = false; this.drawnDirty = false; this.watchTimer = null; this.seal = null;
    // A room lasts one call, so storage only carries it across a restart. When
    // storage refuses (seen November 23, 2026: every room with saved state threw
    // 1101 on waking, and the whole call lost its room), the room goes on from
    // memory instead of failing.
    ctx.blockConcurrencyWhile(async () => {
      try {
        const kept = await ctx.storage.get('room');
        const parts = {};
        for (const [k, v] of await ctx.storage.list({ prefix: 'rp:' })) parts[k] = v;
        if (kept) this.room = Object.assign(blank(), unshardRoom(kept, parts));
        this.saved = new Map(); this.shardKeys = new Set(Object.keys(parts));
        if (kept) { this.saved.set('room', JSON.stringify(shardRoom(kept).main)); for (const [k, v] of Object.entries(parts)) this.saved.set(k, JSON.stringify(v)); }
        // Group boards, one key a group (room.gb), so no value outgrows what storage takes.
        const gbs = await ctx.storage.list({ prefix: 'gb:' });
        if (gbs.size) { this.room.gb = { g: {} }; for (const [k, v] of gbs) { this.room.gb.g[k.slice(3)] = v; this.saved.set(k, JSON.stringify(v)); } gbRestore(this.room); }
        this.room.html = (await ctx.storage.get('html')) || '';
        this.room.drawing = (await ctx.storage.get('drawing')) || {};
        this.room.drawingBytes = Object.values(this.room.drawing).reduce((n, d) => n + (d.n || 0), 0);
        this.room.drawn = {};
        for (const [k, v] of await ctx.storage.list({ prefix: 'drawn:' })) this.room.drawn[k.slice(6)] = v;
        this.room.drawOrder = (this.room.drawOrder || []).filter((k) => this.room.drawn['k:' + k]);
        this.room.photoData = {};
        for (const [k, v] of await ctx.storage.list({ prefix: 'photo:' })) this.room.photoData[k.slice(6)] = v;
        this.alarmAt = (await ctx.storage.getAlarm()) || 0;
        this.link = (await ctx.storage.get('link')) || null;
        // A room in a room: its host key's hash, its short code, and that it
        // is in person. Kept from its first ready session until it ends.
        this.seal = (await ctx.storage.get('seal')) || null;
        this.resync();
      } catch (e) {
        console.log('[room] storage unreadable, starting from memory: ' + (e && e.message));
        this.room = blank();
      }
    });
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  // Woken from storage: every note of what a device was last sent is gone, so a device that was
  // sent a view before the sleep is marked as sent something else, and the next broadcast
  // sends it its current view (or tells it the view ended). Only in a room in person; Meet and
  // Zoom rooms keep nothing of this.
  resync() {
    if (!(this.seal && this.seal.inperson)) return;
    const r = this.room, socks = this.sockets(), W = 'woke';
    this.pulseSent = new WeakMap(); this.gbSent = new WeakMap(); this.quizSent = new WeakMap(); this.nickSent = new WeakMap(); this.shownSent = new WeakMap();
    socks.forEach((s) => {
      if (r.pulse) this.pulseSent.set(s.ws, W);
      if (r.gb) this.gbSent.set(s.ws, W);
      if (r.quiz) this.quizSent.set(s.ws, W);
      if (r.quiz && r.quiz.nicks) this.nickSent.set(s.ws, W);
      if (r.photos) this.shownSent.set(s.ws, W);
    });
    this.quizSeen = !!r.quiz;
    this.nickSeen = !!(r.quiz && r.quiz.nicks);
    this.hadTables = !!r.tables;
    this.tableSent = new Map();
    if (r.tables) socks.forEach((s) => { if (!['breakout', 'projector', 'watch'].includes(s.who.role)) this.tableSent.set(s.who.pid + '|' + (s.who.role || ''), W); });
  }
  // A save at most every five seconds, with no broadcast: for state that changes without one
  // (a reaction, a stroke, a photo). A pending timer keeps the object awake until it has run.
  saveSoon() {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => { this.saveTimer = null; this.save(); }, 5000);
  }

  async fetch(req) {
    const path = new URL(req.url).pathname;
    if (path === '/ready') return this.readyCall(req);
    if (path === '/link') return this.linkCall(req);
    if (path === '/screen') return this.screenCall(req);
    if (path === '/alias') return this.aliasCall(req);
    if (path === '/miss') return this.missCall(req);
    if (path === '/short') return new Response(JSON.stringify({ short: (this.seal && this.seal.short) || null }));
    if (this.ctx.getWebSockets().length >= MAX_SOCKETS) return new Response('This room is full', { status: 503 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    // Each socket carries the call's code, since a room cannot read its own
    // name and a woken room has only its sockets.
    const code = (/^\/room\/([a-z-]+)$/.exec(path) || [])[1] || '';
    pair[1].serializeAttachment({ pid: null, name: '', role: 'panel', code: CODE.test(code) ? code : '' });
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async readyCall(req) {
    const json = (o, status) => new Response(JSON.stringify(o), { status: status || 200 });
    const st = this.ctx.storage;
    const code = new URL(req.url).searchParams.get('code') || '';
    if (req.method === 'GET') {
      const r = await st.get('ready');
      return json({ on: this.room.on, title: this.room.on ? this.room.title : '', here: this.here().count, ready: !!(r && Date.now() - r.at < READY_MS), short: (this.seal && this.seal.short) || null });
    }
    if (this.room.on) return json({ ok: false, why: 'running' }, 409);
    const raw = await req.text();
    if (raw.length > READY_BYTES) return json({ ok: false, why: 'large' }, 413);
    let b; try { b = JSON.parse(raw); } catch (e) { return json({ ok: false }, 400); }
    if (!b || typeof b.session !== 'object' || !b.session || !Array.isArray(b.session.parts)) return json({ ok: false }, 400);
    // A host key's hash makes the room its leader's (research/inroom, the
    // protected host); a keyed room takes a session only with the same hash.
    const keyHash = b.keyHash == null ? null : keyHashOk(b.keyHash);
    if (b.keyHash != null && !keyHash) return json({ ok: false }, 400);
    if (this.seal && this.seal.keyHash && keyHash !== this.seal.keyHash) return json({ ok: false, why: 'kept' }, 403);
    const file = b.file && typeof b.file === 'object' ? { id: String(b.file.id || '').slice(0, 200), name: String(b.file.name || '').slice(0, LIMITS.title) } : { id: '', name: '' };
    await st.put('ready', { session: b.session, file, at: Date.now() });
    const now = Date.now();
    if (!this.alarmAt || this.alarmAt > now + READY_MS) { this.alarmAt = now + READY_MS; await st.setAlarm(this.alarmAt); }
    if (keyHash || b.inperson === true) {
      const seal = Object.assign({}, this.seal || {}, keyHash ? { keyHash } : {}, b.inperson === true ? { inperson: true } : {});
      if (CODE.test(code)) seal.code = code;
      if (seal.inperson && !seal.short && seal.code) seal.short = await this.makeShort(seal.code);
      this.seal = seal;
      await st.put('seal', seal);
    }
    return json({ ok: true, short: (this.seal && this.seal.short) || null });
  }
  // Four characters for this room that no other live room holds (a live alias
  // answers 409 and another is drawn), tried a few times.
  async makeShort(code) {
    for (let i = 0; i < 12; i++) {
      const d = newShort(this.rand);
      const res = await this.env.ROOM.get(this.env.ROOM.idFromName('join:' + d)).fetch(new Request('https://room/alias', { method: 'POST', body: JSON.stringify({ code }) }));
      if (res.status === 200) return d;
    }
    return null;
  }
  // This room's digits let go, as the room ends.
  async unseal() {
    const s = this.seal, code = (s && s.code) || this.myCode();
    this.seal = null;
    if (!s || !s.short || !code) return;
    try { await this.env.ROOM.get(this.env.ROOM.idFromName('join:' + s.short)).fetch(new Request('https://room/alias', { method: 'DELETE', body: JSON.stringify({ code }) })); } catch (e) { console.log('[room] digits not let go: ' + (e && e.message)); }
  }
  // When this object is a network address's misses ('miss:'), not a room: how
  // many /join lookups from it found nothing in the last minute.
  async missCall(req) {
    const st = this.ctx.storage, now = Date.now(), json = (o) => new Response(JSON.stringify(o));
    const kept = await st.get('miss'), n = missCount(kept, now);
    if (req.method === 'POST') {
      await st.put('miss', missNote(kept, now));
      await st.setAlarm(now + JOIN_WINDOW * 3);
      return json({ ok: true });
    }
    return json({ blocked: n >= JOIN_MISSES });
  }
  // When this object is a room's short code ('join:'), not a room: which room it opens.
  async aliasCall(req) {
    const st = this.ctx.storage, now = Date.now(), json = (o, status) => new Response(JSON.stringify(o), { status: status || 200 });
    const a = await st.get('alias'), live = a && a.until > now ? a : null;
    if (req.method === 'GET') return json({ code: live ? live.code : null });
    let b; try { b = JSON.parse(await req.text()); } catch (e) { return json({ ok: false }, 400); }
    const code = b && CODE.test(b.code || '') ? b.code : null;
    if (!code) return json({ ok: false }, 400);
    if (req.method === 'DELETE') { if (a && a.code === code) await st.deleteAll(); return json({ ok: true }); }
    if (live && live.code !== code) return json({ ok: false }, 409);
    await st.put('alias', { code, until: now + DAY });
    await st.setAlarm(now + DAY);
    return json({ ok: true });
  }
  // A pairing token for a second device: random, good for 90 seconds, used
  // once, kept only as its hash. A paired device may mint more (it is a leader
  // already, with the key's powers), an attendee never; an unkeyed room, which
  // is Meet's or Zoom's, has no pairing at all.
  async pairMint(ws, me) {
    if (!(this.seal && this.seal.keyHash) || me.lead !== true) return this.send(ws, { t: 'error', text: 'Only this room’s leader can do that.' });
    const st = this.ctx.storage, now = Date.now(), live = pairsLive(await st.get('pairs'), now);
    if (live.length >= PAIR_MAX) return this.send(ws, { t: 'error', text: 'Too many links are open. Wait a minute.' });
    const token = [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join('');
    live.push({ h: await sha256(token), until: now + PAIR_MS });
    await st.put('pairs', live);
    if (!this.alarmAt || this.alarmAt > now + READY_MS) { this.alarmAt = now + READY_MS; try { await st.setAlarm(this.alarmAt); } catch (e) { /* storage refused */ } }
    this.send(ws, { t: 'pairing', token, until: now + PAIR_MS });
  }
  async pairRedeem(ws, me, raw) {
    const token = pairTokenOk(raw), st = this.ctx.storage, now = Date.now();
    const refuse = () => this.send(ws, { t: 'error', text: 'That link has run out. Ask for a new one.' });
    if (!token || !(this.seal && this.seal.keyHash)) return refuse();
    const got = pairTake(await st.get('pairs'), await sha256(token), now);
    await st.put('pairs', got.list);
    if (!got.ok) return refuse();
    const leaders = (this.seal.leaders || []).filter((p) => p !== me.pid);
    leaders.push(me.pid);
    this.seal = Object.assign({}, this.seal, { leaders: leaders.slice(-LEADERS_MAX) });
    await st.put('seal', this.seal);
    this.sockets().forEach((s) => { if (s.who.pid === me.pid && s.who.role !== 'projector') { s.who.lead = true; s.ws.serializeAttachment(s.who); } });
    this.send(ws, { t: 'paired' });
    await this.handReady(ws, Object.assign({}, me, { lead: true }));
    this.soonQuiet();
  }
  // The session made ready for this call, to the first panel that opens in it;
  // in a keyed room, only to a panel that brought the key.
  async handReady(ws, me) {
    if (this.room.on || me.role !== 'panel') return;
    if (this.seal && this.seal.keyHash && !me.lead) return;
    const r = await this.ctx.storage.get('ready');
    if (!r || Date.now() - r.at > READY_MS) return;
    this.send(ws, { t: 'ready', session: r.session, file: r.file });
  }

  // A breakout room's call learns which call it came from (ADDON-DESIGN.md,
  // Open rooms, rule 12): the main call's room tells each room's own room when
  // the host sends everyone, and lets it go when the rooms end. Only another
  // room reaches this, never the Worker's own address. A link lasts at most
  // six hours.
  async linkCall(req) {
    let b; try { b = JSON.parse(await req.text()); } catch (e) { return new Response('{"ok":false}', { status: 400 }); }
    const parent = b && CODE.test(b.parent || '') ? b.parent : null;
    if (!parent) return new Response('{"ok":false}', { status: 400 });
    const st = this.ctx.storage;
    if (req.method === 'DELETE') {
      if (this.link && this.link.parent === parent) { this.link = null; try { await st.delete('link'); } catch (e) { /* storage refused */ } }
    } else {
      this.link = { parent, at: Date.now() };
      try {
        await st.put('link', this.link);
        if (!this.alarmAt) { this.alarmAt = Date.now() + READY_MS; await st.setAlarm(this.alarmAt); }
      } catch (e) { /* storage refused; the link lives in memory */ }
    }
    this.soonQuiet();
    return new Response('{"ok":true}');
  }
  async screenCall(req) {
    let b; try { b = JSON.parse(await req.text()); } catch (e) { return new Response('{"ok":false}', { status: 400 }); }
    if (b && b.key) {
      const c = claimScreen(this.room, b, Date.now());
      if (c.changed) this.soon();
      return new Response(JSON.stringify({ ok: c.ok }));
    }
    const done = stopScreen(this.room, b && b.screen);
    if (done) this.soon();
    return new Response(JSON.stringify({ ok: done }));
  }
  liveLink() { return this.link && Date.now() - this.link.at < READY_MS ? { parent: this.link.parent, url: 'https://meet.google.com/' + this.link.parent } : null; }
  myCode() { const s = this.ctx.getWebSockets().map((ws) => ws.deserializeAttachment() || {}).find((a) => a.code); return s ? s.code : ''; }
  // Tells each room's call it belongs to this one, or no longer does.
  async relink(before, after) {
    const me = this.myCode();
    if (!me) return;
    const gone = before.filter((c) => !after.includes(c)), added = after.filter((c) => !before.includes(c) && c !== me);
    const call = (code, method) => this.env.ROOM.get(this.env.ROOM.idFromName(code)).fetch(new Request('https://room/link', { method, body: JSON.stringify({ parent: me }) })).catch((e) => console.log('[room] link failed: ' + (e && e.message)));
    await Promise.all(gone.map((c) => call(c, 'DELETE')).concat(added.map((c) => call(c, 'POST'))));
  }
  pub(here) {
    const h = here || this.here(), s = this.seal || {};
    const out = Object.assign(publicRoom(this.room, h), { link: this.liveLink(), short: s.short || null, keyed: !!s.keyHash, inperson: !!s.inperson, projectors: h.projectors || 0 });
    // In a keyed room only the key takes the host back (claim).
    if (s.keyHash) out.canTakeOver = false;
    // A room in person tells its leader how many phones are in it: a count of panels
    // that are neither the leader's own nor a leader's second device.
    if (s.inperson) out.phones = new Set(this.sockets().filter((x) => x.who.role === 'panel' && x.who.lead !== true && !this.isHostSocket(x.who)).map((x) => x.who.pid)).size;
    return out;
  }
  // The host's own panel and stage hear everything; a projector, even on the
  // host's computer, is everyone's view.
  isHostSocket(who) { return who.pid === this.room.host && who.role !== 'projector'; }
  // The leader's views (groups, the quiz, the boards, the trace) go to every device that leads
  // the room: the one holding the controls, and a second device paired to it or holding the key.
  isLeadSocket(who) { return this.isHostSocket(who) || (who.lead === true && who.role !== 'projector' && who.role !== 'breakout' && who.role !== 'watch' && who.role !== 'stage'); }
  pubFor(who, full) {
    full = full || this.pub();
    if (!this.isLeadSocket(who) && !seesAnswers(this.room, who.pid)) full = withoutAnswers(full);
    if (!(this.seal && this.seal.inperson) || this.isHostSocket(who)) return full;
    return this.isAttendeePhone(who) ? this.slimOf(anonymous(full), who.pid) : anonymous(full);
  }
  // An attendee's phone in a room in person: a panel that is not a leader's
  // device. Stages, projectors, watchers, breakouts, and leaders keep the full
  // anonymous view; Meet and Zoom rooms are never in person, so never slim.
  isAttendeePhone(who) { return !!(this.seal && this.seal.inperson) && who.role === 'panel' && who.lead !== true && !this.isHostSocket(who); }
  // The slim view for one phone: its stage pid is added so it can tell it is up.
  slimOf(anon, pid) {
    const v = slim(anon), st = anon.stages || [];
    if (pid && st.includes(pid) && st[0] !== pid) v.stages = [st[0], pid];
    return v;
  }
  // Who has Human Shaped open in each room's call, and in this one.
  presence() {
    const rooms = {}, main = [];
    this.sockets().forEach((s) => {
      if (s.who.role === 'breakout') { const i = roomOfCode(this.room, s.who.from); if (i >= 0) (rooms[i] = rooms[i] || []).push(s.who.pid); }
      else if (s.who.role !== 'watch' && s.who.role !== 'projector') main.push(s.who.pid);
    });
    return { rooms, main };
  }

  sockets() { return this.ctx.getWebSockets().map((ws) => ({ ws, who: ws.deserializeAttachment() || {} })).filter((s) => s.who.pid); }

  // A cohort stage's own connection for a video (role 'watch'), a breakout
  // room's panel, and a projector are not people (hereOf, room-logic.js).
  here() { return hereOf(this.sockets().map((s) => s.who), this.room.host); }

  send(ws, m) { try { ws.send(JSON.stringify(m)); } catch (e) { /* it has gone */ } }

  // Many answers at once reach everyone as one message.
  soon() {
    this.dirty = true;
    if (this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; this.flush(); }, 150);
  }
  flush() {
    const full = this.pub(), out = JSON.stringify({ t: 'room', room: full });
    const anonRoom = this.seal && this.seal.inperson ? anonymous(full) : null;
    const stagesOn = anonRoom ? anonRoom.stages || [] : [];
    // Everyone else's view, with the answers and without, each made once.
    const made = {}, make = (k, f) => made[k] || (made[k] = f());
    const view = (sees) => make('view' + sees, () => (sees ? anonRoom || full : withoutAnswers(anonRoom || full)));
    const anon = (sees) => make('anon' + sees, () => (sees && !anonRoom ? out : JSON.stringify({ t: 'room', room: view(sees) })));
    const slimBody = (sees) => make('slim' + sees, () => JSON.stringify({ t: 'room', room: this.slimOf(view(sees), null) }));
    const words = hostAnswers(this.room), works = hostWorks(this.room), now = Date.now();
    const rooms = this.room.breakout ? hostRooms(this.room, this.presence()) : null;
    const places = hostPlaces(this.room, this.presence());
    const tablesHost = hostTables(this.room), tablesGone = !tablesHost && this.hadTables === true;
    this.hadTables = !!tablesHost;
    this.sendTables();
    this.sendGboards();
    this.sendPhotos();
    this.sendPulse();
    this.sendQuiz();
    this.sendNicks();
    this.sockets().forEach((s) => {
      // A panel in a breakout room's call gets its room's part alone.
      if (s.who.role === 'breakout') { this.send(s.ws, { t: 'breakout', b: breakoutView(this.room, s.who.from, s.who.pid, now) }); return; }
      const host = this.isHostSocket(s.who), lead = this.isLeadSocket(s.who), sees = lead || seesAnswers(this.room, s.who.pid);
      if (!host && anonRoom && this.isAttendeePhone(s.who)) {
        const body = stagesOn.includes(s.who.pid) && stagesOn[0] !== s.who.pid ? JSON.stringify({ t: 'room', room: this.slimOf(view(sees), s.who.pid) }) : slimBody(sees);
        // A phone is sent nothing when its view has not changed; every flush
        // is at least 150 ms after the last, so a burst is one message.
        if (this.roomSent.get(s.ws) !== body) { this.roomSent.set(s.ws, body); try { s.ws.send(body); } catch (e) { /* it has gone */ } }
      } else try { s.ws.send(host ? out : anon(sees)); } catch (e) { /* it has gone */ }
      if (rooms && host) this.send(s.ws, { t: 'rooms', rooms });
      if (words && host) this.send(s.ws, Object.assign({ t: 'words' }, words));
      if (works && host) this.send(s.ws, Object.assign({ t: 'works' }, works));
      if (places && host) this.send(s.ws, Object.assign({ t: 'places' }, places));
      if ((tablesHost || tablesGone) && this.isLeadSocket(s.who)) this.send(s.ws, { t: 'tablesHost', tables: tablesHost });
    });
    // One row is written per save, so a busy room saves at most every five
    // seconds. A pending timer keeps the object awake, so nothing is lost to
    // hibernation; a crash or a deploy loses at most those five seconds.
    if (this.dirty && !this.saveTimer) this.saveTimer = setTimeout(() => { this.saveTimer = null; this.save(); }, 5000);
    this.dirty = false;
  }
  // Each phone's own group (table groups, room in person): its mark, size, and
  // its group's notes with no names. Sent when it changes, and once more as
  // nothing when the groups end.
  sendTables() {
    if (!this.tableSent) this.tableSent = new Map();
    const on = !!this.room.tables;
    if (!on && !this.tableSent.size) return;
    const live = new Set();
    this.sockets().forEach((s) => {
      if (s.who.role === 'breakout' || s.who.role === 'projector' || s.who.role === 'watch') return;
      const k = s.who.pid + '|' + (s.who.role || '');
      live.add(k);
      const body = JSON.stringify({ t: 'table', table: on ? tableOf(this.room, s.who.pid) : null });
      if (this.tableSent.get(k) === body || (!on && !this.tableSent.has(k))) return;
      this.tableSent.set(k, body);
      try { s.ws.send(body); } catch (e) { /* it has gone */ }
    });
    for (const k of [...this.tableSent.keys()]) if (!live.has(k) || !on) this.tableSent.delete(k);
  }
  // Group boards (room in person): a phone is sent its own group's drawing and
  // no other; the leader's devices are sent every group's with its mark; the
  // projector is sent only the group the leader chose. Each is sent only when
  // its board changed, and once as nothing when the boards end.
  sendGboards() {
    if (!(this.seal && this.seal.inperson)) return;
    const boards = hostGboards(this.room), shown = gboardShown(this.room);
    if (!boards && !this.gbSent) return;
    if (!this.gbSent) this.gbSent = new WeakMap();
    const hostKey = boards ? boards.map((b) => b.index + ':' + b.v).join(',') + '|' + (this.room.tables.board == null ? '' : this.room.tables.board) : 'none';
    this.sockets().forEach((s) => {
      const w = s.who;
      if (w.role === 'breakout' || w.role === 'watch' || w.role === 'stage') return;
      let key, out;
      if (w.role === 'projector') { key = shown ? shown.mark + ':' + shown.v : 'none'; out = { t: 'gboardShown', board: shown ? { mark: shown.mark, strokes: shown.strokes } : null }; }
      else if (this.isLeadSocket(w)) { key = hostKey; out = { t: 'gboardsHost', boards: boards ? boards.map((b) => ({ index: b.index, mark: b.mark, strokes: b.strokes })) : null }; }
      else { const mine = gboardOf(this.room, w.pid); key = mine ? mine.mark + ':' + mine.v + ':' + mine.you : 'none'; out = { t: 'gboard', board: mine ? { mark: mine.mark, you: mine.you, strokes: mine.strokes } : null }; }
      if (this.gbSent.get(s.ws) === key || (key === 'none' && !this.gbSent.has(s.ws))) return;
      this.gbSent.set(s.ws, key);
      try { s.ws.send(JSON.stringify(out)); } catch (e) { /* it has gone */ }
    });
  }
  gboardsSoon() {
    if (this.gbTimer) return;
    this.gbTimer = setTimeout(() => { this.gbTimer = null; this.sendGboards(); }, 200);
  }
  // The pulse (room in person): counts only, to the leader's devices and, when the
  // leader has turned it on, to the projector. Sent when it changes; a projector
  // told to hide it is sent nothing once.
  sendPulse() {
    if (!(this.seal && this.seal.inperson)) return;
    if (!this.pulseSent) this.pulseSent = new WeakMap();
    const pub = pulsePublic(this.room, Date.now());
    const body = pub ? JSON.stringify({ t: 'pulse', pulse: pub }) : null, none = JSON.stringify({ t: 'pulse', pulse: null });
    this.sockets().forEach((s) => {
      const proj = s.who.role === 'projector';
      if (!proj && !this.isLeadSocket(s.who)) return;
      const out = proj && this.room.pulseShow !== true ? null : body;
      const key = out ? String(pub.v) + '|' + pub.cur : 'none';
      if (this.pulseSent.get(s.ws) === key || (!out && !this.pulseSent.has(s.ws))) return;
      this.pulseSent.set(s.ws, key);
      try { s.ws.send(out || none); } catch (e) { /* it has gone */ }
    });
  }
  // Quiz mode (room in person): the leader's own devices are sent the key, the live count right, and
  // every table's points; the projector is sent table standings only while the leader has them up.
  // A phone's own result is sent once, when the answer is shown (sendMyQuiz), and nothing else.
  sendQuiz() {
    if (!(this.seal && this.seal.inperson)) return;
    if (!this.quizSent) this.quizSent = new WeakMap();
    const names = {};
    this.here().people.forEach((p) => { if (p.name) names[p.id] = p.name; });
    const host = hostQuiz(this.room, names), board = boardPublic(this.room);
    if (!host && !this.quizSeen) return;
    this.quizSeen = !!host;
    const hostBody = JSON.stringify({ t: 'quizHost', quiz: host }), boardBody = JSON.stringify({ t: 'quizBoard', board });
    this.sockets().forEach((s) => {
      const w = s.who;
      let body = null;
      if (w.role === 'projector') body = boardBody;
      else if (this.isLeadSocket(w)) body = hostBody;
      if (!body || this.quizSent.get(s.ws) === body || (!this.quizSent.has(s.ws) && (body === boardBody ? !board : !host))) return;
      this.quizSent.set(s.ws, body);
      try { s.ws.send(body); } catch (e) { /* it has gone */ }
    });
  }
  // Nicknames (room in person, only while the leader has them on): each attendee phone is sent
  // whether to ask it for a nickname, its own nickname, and whether it is on the board that is up.
  // Never another person's nickname or points; the projector gets the board in sendQuiz.
  sendNicks(only) {
    if (!(this.seal && this.seal.inperson)) return;
    if (!this.nickSent) this.nickSent = new WeakMap();
    const on = !!(this.room.quiz && this.room.quiz.nicks);
    if (!on && !this.nickSeen) return;
    this.nickSeen = on;
    this.sockets().forEach((s) => {
      if (!this.isAttendeePhone(s.who) || (only && s.ws !== only)) return;
      const body = JSON.stringify({ t: 'nickMine', mine: nickMineOf(this.room, s.who.pid) });
      if (this.nickSent.get(s.ws) === body || (!this.nickSent.has(s.ws) && !on)) return;
      this.nickSent.set(s.ws, body);
      try { s.ws.send(body); } catch (e) { /* it has gone */ }
    });
  }
  sendMySure(pid) {
    const mine = sureOf(this.room, pid);
    this.sockets().forEach((s) => { if (s.who.pid === pid && this.isAttendeePhone(s.who)) this.send(s.ws, { t: 'sureMine', mine }); });
  }
  sendMyQuiz(only) {
    if (!(this.seal && this.seal.inperson)) return;
    this.sockets().forEach((s) => {
      if (!this.isAttendeePhone(s.who) || (only && s.ws !== only)) return;
      const mine = quizMineOf(this.room, s.who.pid);
      if (mine) this.send(s.ws, { t: 'quizMine', mine });
    });
  }
  pulseSoon() {
    if (this.pulseTimer) return;
    this.pulseTimer = setTimeout(() => { this.pulseTimer = null; this.sendPulse(); }, 1000);
  }
  // Photo to the board (room in person): each new photo goes to the leader's
  // devices alone, with the sender's name; the projector is sent only the
  // pictures the leader put up, with no names; no one else is sent a picture.
  sendPhotos() {
    const p = this.room.photos, items = p ? p.items : [], shown = photosShown(this.room), key = shown ? shown.map((x) => x.id).join(',') : '';
    this.sockets().forEach((s) => {
      if (s.who.role === 'projector') {
        if (this.shownSent.get(s.ws) === key || (!shown && !this.shownSent.has(s.ws))) return;
        this.shownSent.set(s.ws, key);
        try { s.ws.send(JSON.stringify({ t: 'photoShown', photos: shown || [] })); } catch (e) { /* it has gone */ }
        return;
      }
      if (!(this.isHostSocket(s.who) || s.who.lead === true) || s.who.role === 'breakout' || s.who.role === 'watch') return;
      const had = this.photoSent.get(s.ws) || new Set();
      items.forEach((it) => {
        if (had.has(it.id)) return;
        const out = photoItem(this.room, it.id);
        if (!out) return;
        had.add(it.id);
        try { s.ws.send(JSON.stringify({ t: 'photo', item: out })); } catch (e) { /* it has gone */ }
      });
      [...had].forEach((id) => { if (!items.some((it) => it.id === id)) { had.delete(id); try { s.ws.send(JSON.stringify({ t: 'photoGone', id })); } catch (e) { /* it has gone */ } } });
      this.photoSent.set(s.ws, had);
    });
  }
  // Each photo under its own key, so no one value outgrows what storage takes;
  // all of them go when the room does (storage.deleteAll at its end).
  async savePhotoData(data) {
    const had = await this.ctx.storage.list({ prefix: 'photo:' });
    const gone = [...had.keys()].filter((k) => !data[k.slice(6)]);
    if (gone.length) await this.ctx.storage.delete(gone);
    for (const k of Object.keys(data)) if (!had.has('photo:' + k)) await this.ctx.storage.put('photo:' + k, data[k]);
  }
  // What a sleeping room wakes with. Everything but the page, the drawings, the photos, the group
  // boards, and Meet's video reports goes under 'room' (a field past 90 KB is split into 'rp:'
  // keys); the photos and boards are a key each. Only what changed since the last save is written,
  // so a burst of answers is one write. Not kept, on purpose: the floating emoji, the pointers,
  // the notes of what each device was last sent (resync()), and Meet's watch counts.
  save() {
    // A breakout room's call keeps its drawing too, while the main call links it.
    if (!this.room.on && !this.liveLink()) return;
    const { html, drawing, drawn, vreports, watch, photoData, gb, ...kept } = this.room;
    const quiet = (e) => console.log('[room] storage refused a save: ' + (e && e.message));
    const { main, parts } = shardRoom(kept);
    const out = {}, saved = this.saved || (this.saved = new Map());
    const put = (k, v) => { const j = JSON.stringify(v); if (saved.get(k) !== j) { out[k] = v; saved.set(k, j); } };
    put('room', main);
    for (const [k, v] of Object.entries(parts)) put(k, v);
    const gone = [...(this.shardKeys || [])].filter((k) => !(k in parts));
    this.shardKeys = new Set(Object.keys(parts));
    if (gb) for (const [i, g] of Object.entries(gb.g)) put('gb:' + i, g);
    const goneGb = [...saved.keys()].filter((k) => k.startsWith('gb:') && !(gb && gb.g[k.slice(3)]));
    gone.concat(goneGb).forEach((k) => saved.delete(k));
    try { this.ctx.storage.put(out).catch(quiet); } catch (e) { quiet(e); }
    if (gone.length || goneGb.length) { try { this.ctx.storage.delete(gone.concat(goneGb)).catch(quiet); } catch (e) { quiet(e); } }
    if (this.drawingDirty) { this.drawingDirty = false; try { this.ctx.storage.put('drawing', drawing || {}).catch(quiet); } catch (e) { quiet(e); } }
    if (this.drawnDirty) { this.drawnDirty = false; this.saveDrawn(drawn || {}).catch(quiet); }
    if (this.photosDirty) { this.photosDirty = false; this.savePhotoData(photoData || {}).catch(quiet); }
    const now = Date.now();
    if (this.alarmAt < now + DAY - 3600000) { this.alarmAt = now + DAY; try { this.ctx.storage.setAlarm(this.alarmAt).catch(quiet); } catch (e) { quiet(e); } }
  }
  async alarm() {
    if (this.saveTimer) { clearTimeout(this.saveTimer); this.saveTimer = null; }
    await this.relink(breakoutCodes(this.room), []);
    await this.unseal();
    for (const s of this.sockets()) this.send(s.ws, { t: 'ended' });
    this.room = blank(); this.link = null; this.saved = new Map(); this.shardKeys = new Set();
    try { await this.ctx.storage.deleteAll(); } catch (e) { /* storage refused; the room is blank in memory */ }
  }

  allowed(ws, host, stroke) {
    const map = stroke ? this.strokeRates : this.rates;
    const now = Date.now(), r = (map.get(ws) || []).filter((t) => now - t < 10000);
    if (r.length >= (stroke ? 300 : host ? 200 : 40)) return false;
    r.push(now); map.set(ws, r);
    return true;
  }
  // The other parts' drawings, each under its own key, so no one value
  // outgrows what storage takes.
  async saveDrawn(drawn) {
    const had = await this.ctx.storage.list({ prefix: 'drawn:' });
    const gone = [...had.keys()].filter((k) => !drawn[k.slice(6)]);
    if (gone.length) await this.ctx.storage.delete(gone);
    for (const k of Object.keys(drawn)) await this.ctx.storage.put('drawn:' + k, drawn[k]);
  }
  // The drawing is saved on its own, at most every five seconds.
  drawingSoon() {
    this.drawingDirty = true;
    if (!this.saveTimer) this.saveTimer = setTimeout(() => { this.saveTimer = null; this.save(); }, 5000);
  }
  toStages(m, except) {
    const out = JSON.stringify(m);
    this.sockets().forEach((s) => { if (s.ws !== except && (s.who.role === 'stage' || s.who.role === 'projector')) { try { s.ws.send(out); } catch (e) { /* gone */ } } });
  }

  async webSocketMessage(ws, data) {
    // A photo from a phone is a few hundred kilobytes of text, more than any other message.
    const photoMax = Math.ceil(LIMITS.photoBytes * 4 / 3) + 100;
    if (typeof data !== 'string' || data.length > (data.startsWith('{"t":"photo"') ? photoMax : LIMITS.html + LIMITS.talk)) return;
    let m;
    try { m = JSON.parse(data); } catch (e) { return; }
    if (!m || typeof m !== 'object') return;
    const me = ws.deserializeAttachment() || {};

    if (m.t === 'hello') {
      if (typeof m.secret !== 'string' || m.secret.length < 16 || m.secret.length > 128) return this.send(ws, { t: 'error', text: 'This device could not be recognized.' });
      me.pid = await pidOf(m.secret);
      me.name = String(m.name || '').replace(/\s+/g, ' ').trim().slice(0, LIMITS.name);
      me.role = roleOf(m.role);
      // The room's host key, checked against its hash once per connection.
      me.lead = !!(this.seal && this.seal.keyHash && ((typeof m.key === 'string' && m.key.length >= 16 && m.key.length <= 128 && (await sha256(m.key)) === this.seal.keyHash) || (this.seal.leaders || []).includes(me.pid)));
      // A panel in a breakout room's call, naming its own call: it is not in
      // this call, and gets only its room's part (breakoutView).
      if (me.role === 'breakout') {
        me.from = CODE.test(m.from || '') ? m.from : '';
        ws.serializeAttachment(me);
        this.send(ws, { t: 'welcome', you: me.pid, mine: null });
        this.send(ws, { t: 'breakout', b: breakoutView(this.room, me.from, me.pid, Date.now()) });
        noteSeen(this.room, roomOfCode(this.room, me.from), me.pid, Date.now());
        this.soonQuiet();
        return;
      }
      ws.serializeAttachment(me);
      if (me.pid === this.room.host && me.role !== 'projector') this.room.hostLeft = null;
      const a = this.room.answers[me.pid], q = this.room.question;
      this.send(ws, { t: 'welcome', you: me.pid, mine: q && a ? { id: q.id, answer: a } : null, asking: q && q.open ? q.id : null, lead: me.lead === true });
      const own = this.seal && this.seal.inperson ? mineOf(this.room, me.pid) : null;
      if (own && own.first) this.send(ws, { t: 'mine', mine: own });
      if (this.room.tables && me.role !== 'projector') { const tb = tableOf(this.room, me.pid); if (tb) this.send(ws, { t: 'table', table: tb }); }
      if (this.room.tables && this.isLeadSocket(me)) this.send(ws, { t: 'tablesHost', tables: hostTables(this.room) });
      if (this.room.talk) this.send(ws, { t: 'talk', v: this.room.talkV, text: this.room.talk });
      if (this.room.html) this.send(ws, { t: 'html', v: this.room.htmlV, html: this.room.html });
      { const body = JSON.stringify({ t: 'room', room: this.pubFor(me) }); this.roomSent.delete(ws); if (this.isAttendeePhone(me)) this.roomSent.set(ws, body); try { ws.send(body); } catch (e) { /* it has gone */ } }
      this.photoSent.delete(ws); this.shownSent.delete(ws); this.sendPhotos();
      if (this.quizSent) this.quizSent.delete(ws);
      this.sendMyQuiz(ws);
      if (this.nickSent) this.nickSent.delete(ws);
      this.sendNicks(ws);
      if (this.isAttendeePhone(me)) { const sm = sureOf(this.room, me.pid); if (sm) this.send(ws, { t: 'sureMine', mine: sm }); }
      if (this.gbSent) this.gbSent.delete(ws);
      this.sendGboards();
      const isHost = this.isHostSocket(me);
      const words = hostAnswers(this.room);
      if (words && isHost) this.send(ws, Object.assign({ t: 'words' }, words));
      const works = hostWorks(this.room);
      if (works && isHost) this.send(ws, Object.assign({ t: 'works' }, works));
      if (this.room.breakout && isHost) this.send(ws, { t: 'rooms', rooms: hostRooms(this.room, this.presence()) });
      const places = isHost ? hostPlaces(this.room, this.presence()) : null;
      if (places) this.send(ws, Object.assign({ t: 'places' }, places));
      if ((me.role === 'stage' || me.role === 'projector') && this.room.drawing && Object.keys(this.room.drawing).length) this.send(ws, { t: 'drawing', key: this.room.drawKey || '', elements: Object.values(this.room.drawing).map((d) => d.e) });
      const wa = this.room.workbook && this.room.wbAnswers && this.room.wbAnswers[me.pid];
      if (wa) this.send(ws, { t: 'wbMine', mine: { id: this.room.workbook.id, a: wa.a } });
      const mw = this.room.worksOpen && this.room.works && this.room.works[me.pid];
      if (mw) this.send(ws, { t: 'myWork', url: mw.url });
      await this.handReady(ws, me);
      this.soonQuiet();
      return;
    }
    if (!me.pid) return;
    if (me.role === 'breakout' && !['roomsHelp', 'roomsTime', 'roomsMark', 'roomsAnswer', 'roomsSay', 'roomsScreen', 'name'].includes(m.t)) return;
    if (me.role === 'projector' && !PROJECTOR_MAY.includes(m.t)) return;
    // A second device for the leader: a leader (the key, or a device paired
    // before) asks for a one-time token; the second device presents it.
    if (m.t === 'pairmint') return this.pairMint(ws, me);
    if (m.t === 'pair') return this.pairRedeem(ws, me, m.token);
    // An answer the client numbered is always heard back, taken or not, with
    // that number: until then its screen shows what the person last chose.
    const ack = m.t === 'answer' && Number.isInteger(m.n) ? m.n : null;
    const heard = () => { if (ack != null) this.send(ws, { t: 'mine', mine: mineOf(this.room, me.pid), ack }); };
    if (!this.allowed(ws, me.pid === this.room.host, m.t === 'strokes' || m.t === 'pointer' || m.t === 'tableStroke')) return heard();
    // Where someone's pointer is on the drawing: passed to the other stages
    // and never kept.
    if (m.t === 'pointer') {
      if ((!this.room.on && !this.liveLink()) || this.room.show !== 'draw') return;
      const x = Number(m.x), y = Number(m.y);
      if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 1e6 || Math.abs(y) > 1e6) return;
      // A stage connects without a name; the same person's panel has it.
      const named = this.seal && this.seal.inperson ? '' : me.name || ((this.sockets().find((x) => x.who.pid === me.pid && x.who.name) || {}).who || {}).name || '';
      this.toStages({ t: 'pointer', id: me.pid.slice(0, 8), name: named.slice(0, 40), x: Math.round(x), y: Math.round(y), down: m.down === true }, ws);
      return;
    }

    if (m.t === 'name') {
      const name = String(m.name || '').replace(/\s+/g, ' ').trim().slice(0, LIMITS.name);
      this.sockets().forEach((s) => { if (s.who.pid === me.pid) { s.who.name = name; s.ws.serializeAttachment(s.who); } });
      if (this.room.host === me.pid) { this.room.hostName = name; this.soon(); } else this.soonQuiet();
      return;
    }
    if (m.t === 'react') {
      if (!REACTIONS.includes(m.r)) return;
      if (this.seal && this.seal.inperson && this.room.reactsOpen !== true) return;
      if (pulseOn(this.room, { inperson: !!(this.seal && this.seal.inperson) })) { notePulse(this.room, 'e', m.r, Date.now()); this.pulseSoon(); this.saveSoon(); }
      this.floats.push({ r: m.r, n: me.name && !(this.seal && this.seal.inperson) ? me.name.split(' ')[0].slice(0, 24) : null });
      if (!this.floatTimer) this.floatTimer = setTimeout(() => {
        this.floatTimer = null;
        const out = JSON.stringify({ t: 'floats', floats: this.floats.slice(-12) });
        this.floats = [];
        this.sockets().forEach((s) => { try { s.ws.send(out); } catch (e) { /* it has gone */ } });
      }, 250);
      return;
    }
    if (m.t === 'end') {
      if (me.pid !== this.room.host) return;
      await this.relink(breakoutCodes(this.room), []);
      const out = this.sockets();
      if (this.saveTimer) { clearTimeout(this.saveTimer); this.saveTimer = null; }
      // A Live presentation that ends for good tells every screen so, with its title for
      // the projector's closing view; Meet, Zoom, and Next session send the plain message.
      const closing = !!(this.seal && this.seal.inperson) && m.next !== true ? { t: 'ended', done: true, title: String(this.room.title || '').slice(0, LIMITS.title) } : { t: 'ended' };
      for (const k of ['pulseTimer', 'gbTimer', 'floatTimer', 'watchTimer']) if (this[k]) { clearTimeout(this[k]); this[k] = null; }
      this.floats = [];
      this.photoSent = new WeakMap(); this.shownSent = new WeakMap(); this.gbSent = new WeakMap(); this.pulseSent = new WeakMap(); this.quizSent = new WeakMap(); this.quizSeen = false; this.nickSent = new WeakMap(); this.nickSeen = false; this.hadTables = false;
      this.room = blank(); this.saved = new Map(); this.shardKeys = new Set();
      // Switching sessions (next) keeps a room in a room its key and digits;
      // ending it lets them go.
      const kept = m.next === true ? this.seal : null;
      if (!kept) await this.unseal();
      try { await this.ctx.storage.deleteAll(); } catch (e) { /* storage refused; the room is blank in memory */ }
      this.alarmAt = 0; this.dirty = false;
      if (kept) {
        try { await this.ctx.storage.put('seal', kept); this.alarmAt = Date.now() + READY_MS; await this.ctx.storage.setAlarm(this.alarmAt); } catch (e) { /* storage refused; the seal lives in memory */ }
      }
      out.forEach((s) => this.send(s.ws, closing));
      this.soonQuiet();
      return;
    }

    const here = this.here();
    const pids = new Set(here.people.map((p) => p.id));
    const codes = breakoutCodes(this.room);
    const room = me.role === 'breakout' ? roomOfCode(this.room, me.from) : null;
    const did = apply(this.room, { pid: me.pid, name: me.name, lead: me.lead === true, leaders: this.sockets().filter((x) => x.who.lead === true).map((x) => x.who.pid), hostHere: here.hostHere, isHere: (id) => pids.has(id), present: here.people, room }, m, Date.now(), { blocked: String(this.env.BLOCKED_REPOS || '').toLowerCase().split(' ').filter(Boolean), linked: !!this.liveLink(), keyed: !!(this.seal && this.seal.keyHash), inperson: !!(this.seal && this.seal.inperson) });
    if (did.error) { this.send(ws, { t: 'error', text: did.error }); return heard(); }
    if (this.seal && this.seal.inperson) this.saveSoon();
    if (m.t === 'groups') await this.relink(codes, breakoutCodes(this.room));
    if (m.t === 'start') { try { await this.ctx.storage.delete('ready'); } catch (e) { /* storage refused */ } }
    if (did.talk) { const out = JSON.stringify({ t: 'talk', v: this.room.talkV, text: this.room.talk }); this.sockets().forEach((s) => { try { s.ws.send(out); } catch (e) { /* gone */ } }); }
    if (did.html) {
      try { await this.ctx.storage.put('html', this.room.html); } catch (e) { console.log('[room] storage refused the page: ' + (e && e.message)); }
      const out = JSON.stringify({ t: 'html', v: this.room.htmlV, html: this.room.html });
      this.sockets().forEach((s) => { try { s.ws.send(out); } catch (e) { /* gone */ } });
    }
    if (did.reply) this.send(ws, did.reply);
    if (did.wbMine) this.sockets().forEach((s) => { if (s.who.pid === me.pid) this.send(s.ws, { t: 'wbMine', mine: did.wbMine }); });
    if (did.strokes) { this.toStages({ t: 'strokes', elements: did.strokes }, ws); this.drawingSoon(); }
    if (did.drawing) { this.toStages({ t: 'drawing', key: this.room.drawKey || '', elements: Object.values(this.room.drawing || {}).map((d) => d.e) }); this.drawnDirty = true; this.drawingSoon(); }
    if (did.myWork !== undefined) this.sockets().forEach((s) => { if (s.who.pid === me.pid) this.send(s.ws, { t: 'myWork', url: did.myWork }); });
    if (did.quizMine) this.sendMyQuiz();
    if (did.sureMine) this.sendMySure(me.pid);
    if (did.mine) this.sockets().forEach((s) => { if (s.who.pid === me.pid && !(ack != null && s.ws === ws)) this.send(s.ws, { t: 'mine', mine: did.mine }); });
    heard();
    if (did.places) {
      const places = hostPlaces(this.room, this.presence());
      this.sockets().forEach((s) => { if (places && s.who.pid === this.room.host && s.who.role !== 'breakout') this.send(s.ws, Object.assign({ t: 'places' }, places)); });
    }
    if (did.watch) this.watchSoon();
    if (did.photos) this.photosDirty = true;
    if (did.gboards) this.gboardsSoon();
    if (did.room) this.soon();
  }

  // The leader's Watching line: counted from the stages' reports at most every
  // two seconds, and sent only when a count changed.
  watchSoon() {
    if (this.watchTimer) return;
    this.watchTimer = setTimeout(() => {
      this.watchTimer = null;
      const live = new Set(this.sockets().map((s) => s.who.pid));
      const c = watchCounts(this.room, Date.now(), live);
      if (JSON.stringify(c) === JSON.stringify(this.room.watch)) return;
      this.room.watch = c;
      this.soonQuiet();
    }, 2000);
  }

  // Who is here changed, and the room did not.
  soonQuiet() {
    if (this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; this.flush(); }, 150);
  }

  async webSocketClose(ws, code) {
    try { ws.close(code === 1005 || code === 1006 ? 1000 : code, 'bye'); } catch (e) { /* closed */ }
    this.left(ws);
  }
  async webSocketError(ws) { this.left(ws); }
  left(ws) {
    const me = ws.deserializeAttachment() || {};
    if (!me.pid) return;
    if (me.pid === this.room.host && me.role !== 'breakout' && me.role !== 'projector' && !this.sockets().some((s) => s.ws !== ws && s.who.pid === me.pid && s.who.role !== 'breakout' && s.who.role !== 'projector')) { this.room.hostLeft = Date.now(); this.soon(); return; }
    this.soonQuiet();
  }
}
