// Session relay: one Durable Object per Drive session file, passing edits
// between the people who have it open in /plan/ so they see each other's
// changes as they make them (research/drive-content-type/PLAN.md). Drive
// stays the only store: the relay never writes storage and sets no alarms,
// its sockets hibernate, and edits arrive sealed with a key kept in the Drive
// file. A socket opens only after Drive says that person's token can edit
// that file: the browser offers the subprotocols ['hs1', token], and the
// Worker asks Drive before it lets the socket open at all.
import { DurableObject } from 'cloudflare:workers';
import { LIMITS, FILE, relayable, roster, admit, offered, brake } from './relay-logic.js';

const DRIVE = 'https://www.googleapis.com/drive/v3';

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/') return new Response('Human Shaped session relay', { headers: { 'content-type': 'text/plain' } });
    const m = /^\/s\/([A-Za-z0-9_-]+)$/.exec(url.pathname);
    if (!m || !FILE.test(m[1])) return new Response('Not found', { status: 404 });
    if (req.headers.get('upgrade') !== 'websocket') return new Response('A session is a WebSocket', { status: 426 });
    const origin = req.headers.get('origin');
    if (!origin || !String(env.ORIGINS || '').split(' ').includes(origin)) return new Response('Not from here', { status: 403 });
    const token = offered(req.headers.get('sec-websocket-protocol'));
    if (!token) return new Response('Who are you?', { status: 401 });
    const h = { headers: { authorization: 'Bearer ' + token } };
    let file = null, about = null;
    try {
      const [f, a] = await Promise.all([
        fetch(DRIVE + '/files/' + m[1] + '?supportsAllDrives=true&fields=capabilities(canEdit)', h),
        fetch(DRIVE + '/about?fields=user(displayName)', h)
      ]);
      file = f.ok ? await f.json() : null; about = a.ok ? await a.json() : null;
    } catch (e) { file = null; }
    const r = admit(file, about);
    if (!r.ok) return new Response(r.why, { status: 403 });
    const inner = new Request(req, { headers: new Headers(req.headers) });
    inner.headers.set('x-hs-name', encodeURIComponent(r.name));
    return env.SESSION.get(env.SESSION.idFromName(m[1])).fetch(inner);
  }
};

export class Session extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(req) {
    if (this.ctx.getWebSockets().length >= LIMITS.sockets) return new Response('This session is full', { status: 503 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    const name = decodeURIComponent(req.headers.get('x-hs-name') || 'Someone').slice(0, 60);
    pair[1].serializeAttachment({ id: crypto.randomUUID().slice(0, 8), ok: true, at: Date.now(), seen: Date.now(), name, part: null });
    this.tellRoster();
    return new Response(null, { status: 101, webSocket: pair[0], headers: { 'sec-websocket-protocol': 'hs1' } });
  }

  who(ws) { try { return ws.deserializeAttachment(); } catch (e) { return null; } }
  people() { return this.ctx.getWebSockets().map((ws) => ({ ws, me: this.who(ws) || {} })); }
  send(ws, m) { try { ws.send(JSON.stringify(m)); } catch (e) {} }
  tellRoster() {
    const list = roster(this.people().map((p) => p.me));
    this.people().forEach((p) => { if (p.me.ok) this.send(p.ws, { t: 'here', you: p.me.id, people: list }); });
  }

  async webSocketMessage(ws, data) {
    const me = this.who(ws);
    if (!me || !me.ok) return;
    if (brake(me, Date.now())) { try { ws.close(4008, 'Too fast'); } catch (e) {} return; }
    me.seen = Date.now();
    ws.serializeAttachment(me);
    const m = relayable(data);
    if (!m) return;
    // A page's check-in (once a minute): close anyone gone quiet, and tell the
    // rest only if someone left.
    if (m.t === 'beat') {
      let gone = false;
      this.people().forEach((p) => { if (p.me.ok && p.me.seen && Date.now() - p.me.seen >= LIMITS.staleMs) { gone = true; try { p.ws.close(4000, 'Gone quiet'); } catch (e) {} } });
      if (gone) this.tellRoster();
      return;
    }
    // A roster goes out only when someone's part really changes: a client
    // that answered every roster with a where once made two pages echo forever.
    if (m.t === 'where') { if (me.part === m.part) return; me.part = m.part; ws.serializeAttachment(me); return this.tellRoster(); }
    if (m.t === 'state') {
      const to = this.people().find((p) => p.me.ok && p.me.id === m.to);
      if (to) this.send(to.ws, { t: 'state', box: m.box, from: me.id });
      return;
    }
    // A newcomer asks the keeper for the session as it is on screen now.
    if (m.t === 'want') {
      const keeper = roster(this.people().map((p) => p.me)).find((p) => p.keeper && p.id !== me.id);
      const k = keeper && this.people().find((p) => p.me.id === keeper.id);
      if (k) this.send(k.ws, { t: 'want', from: me.id });
      return;
    }
    this.people().forEach((p) => { if (p.me.ok && p.me.id !== me.id) this.send(p.ws, Object.assign({ from: me.id }, m)); });
  }

  async webSocketClose(ws) { try { ws.close(); } catch (e) {} this.tellRoster(); }
  async webSocketError() { this.tellRoster(); }
}
