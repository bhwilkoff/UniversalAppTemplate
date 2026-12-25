// An open room's host panel (assets/open-room.js) driven in node against a
// stand-in relay built on the real tools/rooms/room-logic.js, with a clock
// the test moves by hand. Written for the real call of December 4, 2026
// (open-room-relaunch.test.mjs): what the panel draws after a launch, the
// end, and a second launch depends on redraws a second or fifteen apart.
import { makeWindow } from './mini-dom.mjs';
import * as RL from '../../rooms/room-logic.js';

const at = (p) => new URL('../../../' + p, import.meta.url).pathname;
// The room page's own scripts (room/index.html), less the page itself.
const SCRIPTS = ['assets/ui.js', 'assets/panel-controls.js', 'assets/live-lib.js', 'assets/heft-lib.js', 'assets/heft.js', 'assets/stones-lib.js', 'assets/stones.js', 'assets/ties-lib.js', 'assets/ties.js', 'assets/question-view.js', 'assets/panel-words.js', 'assets/addon-lib.js',
  'assets/react-lib.js', 'assets/slides-lib.js', 'assets/panel-frame.js', 'assets/room-screen-lib.js', 'assets/projector-lib.js', 'assets/photo-lib.js', 'assets/group-board-lib.js', 'assets/quiz-lib.js', 'assets/quiz-view.js', 'assets/pulse-lib.js', 'assets/room-tables-lib.js', 'assets/room-moves-lib.js', 'assets/my-page-lib.js', 'assets/room-lib.js', 'assets/room-client.js', 'assets/run-record.js',
  'assets/video-sync-lib.js', 'assets/video-part.js', 'assets/model-modes.js', 'assets/model-picker.js', 'assets/board-templates-lib.js', 'assets/prework-lib.js', 'assets/session-plan.js',
  'assets/learner-glance.js', 'assets/part-card-lib.js', 'assets/part-card.js', 'assets/signals-lib.js', 'assets/signals.js', 'assets/rooms-view-lib.js', 'assets/pick-list.js',
  'assets/breakouts-lib.js', 'assets/room-posts-lib.js', 'assets/open-room.js', 'assets/breakouts.js'];

// Every hash on its way, for settle() below.
const hashing = new Set(), subtle = globalThis.crypto.subtle, digest = subtle.digest;
Object.defineProperty(subtle, 'digest', { configurable: true, writable: true, value: function (...a) {
  const p = digest.apply(subtle, a), done = p.then(() => {}, () => {}).then(() => { hashing.delete(done); });
  hashing.add(done); return p;
} });

export function openRoomHost(o) {
  o = o || {};
  const w = makeWindow();
  // The clock and every timer, moved only by advance().
  const clock = { t: Date.UTC(2026, 11, 4, 20, 0, 0) };
  let timers = [], seq = 0;
  const RealDate = Date;
  class FakeDate extends RealDate {
    constructor(...a) { if (a.length) super(...a); else super(clock.t); }
    static now() { return clock.t; }
  }
  w.Date = FakeDate;
  w.setTimeout = (f, ms) => { const id = ++seq; timers.push({ id, at: clock.t + Math.max(0, ms || 0), f }); return id; };
  w.setInterval = (f, ms) => { const id = ++seq; timers.push({ id, at: clock.t + Math.max(1, ms || 0), f, every: Math.max(1, ms || 0) }); return id; };
  w.clearTimeout = w.clearInterval = (id) => { timers = timers.filter((x) => x.id !== id); };
  w.requestAnimationFrame = (f) => w.setTimeout(f, 0);
  const store = new Map(Object.entries(o.storage || {}));
  w.localStorage = w.sessionStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  w.crypto = globalThis.crypto;
  w.URL = URL; w.URLSearchParams = URLSearchParams;
  w.addEventListener = () => {}; w.removeEventListener = () => {};
  // The page's own scroll and the visual viewport, for the tests of a phone's keyboard (in-room-a11y-and-top.test.mjs).
  w.scrollY = 0; w.scrolls = [];
  w.scrollTo = (x, y) => { w.scrollY = y; w.scrolls.push(y); };
  const vvl = {};
  w.visualViewport = { scale: 1, offsetTop: 0, addEventListener: (t, f) => { (vvl[t] = vvl[t] || []).push(f); }, fire: (t) => (vvl[t] || []).forEach((f) => f()) };
  w.location = Object.assign(w.location, { hostname: 'humanshaped.org', pathname: '/addon/', hash: '' });
  // o.search: the page's query, read once as each script loads (?in=zoom).
  if (o.search) w.location.search = o.search;
  w.history = { replaceState() {} };
  w.fetch = () => Promise.reject(new Error('no network in the test'));
  w.document.hidden = false;
  // A canvas draws nothing here, but a board can be asked to paint on it.
  const makeEl = w.document.createElement.bind(w.document);
  w.document.createElement = (t) => {
    const n = makeEl(t);
    if (String(t).toLowerCase() === 'canvas') n.getContext = () => new Proxy(function () {}, { get: () => () => {}, set: () => true });
    return n;
  };
  w.MEET_ADDON = { rooms: 'rooms.test' };
  w.HUB = {};

  // The stand-in relay: the Worker's routing (tools/rooms/worker.js) over the
  // real room logic. Two learners are here with no panel of their own.
  const relay = { room: RL.blank(), sockets: [], guests: [{ id: 'g1', name: 'Ana' }, { id: 'g2', name: 'Bo' }], sent: [] };
  function here() {
    const people = relay.sockets.filter((s) => s.pid).map((s) => ({ id: s.pid, name: s.name })).concat(relay.guests);
    // Every stage is open, so the host's panel never waits on Meet.
    return { people, count: people.length, hostHere: relay.sockets.some((s) => s.pid === relay.room.host), stages: o.noStages ? [] : people.map((p) => p.id) };
  }
  const pub = () => Object.assign(RL.publicRoom(relay.room, here(), clock.t), { link: null }, o.inperson ? { inperson: true, phones: relay.phones || 0, projectors: relay.projectors || 0 } : {});
  function deliver(s, m) { w.setTimeout(() => { if (s.onmessage) s.onmessage({ data: JSON.stringify(m) }); }, 0); }
  function flush() {
    const rooms = relay.room.breakout ? RL.hostRooms(relay.room, { rooms: {}, main: relay.sockets.map((s) => s.pid) }) : null;
    // The answers behind the counts go to the host alone, as the Worker's flush sends them.
    const words = RL.hostAnswers(relay.room);
    relay.sockets.forEach((s) => {
      deliver(s, { t: 'room', room: pub() });
      if (rooms && s.pid === relay.room.host) deliver(s, { t: 'rooms', rooms });
      if (words && s.pid === relay.room.host) deliver(s, Object.assign({ t: 'words' }, words));
    });
  }
  relay.flush = flush;
  // A leader with no panel here (o.guest): what their panel would send.
  relay.leader = { id: 'h1', name: 'Ben' };
  relay.lead = (m) => {
    const h = here();
    const did = RL.apply(relay.room, { pid: 'h1', name: 'Ben', hostHere: true, isHere: (id) => h.people.some((p) => p.id === id), present: h.people }, m, clock.t, { shuffle: (x) => x, inperson: !!o.inperson });
    if (did.error) throw new Error(did.error);
    if (did.talk) relay.sockets.forEach((x) => deliver(x, { t: 'talk', v: relay.room.talkV, text: relay.room.talk }));
    flush();
  };
  if (o.guest) relay.guests.unshift(relay.leader);
  // A learner here with no panel (relay.guests) answers from their stage.
  relay.answer = (pid, m) => {
    const did = RL.apply(relay.room, { pid, name: '', hostHere: true, isHere: () => true, present: here().people }, Object.assign({ t: 'answer' }, m), clock.t, { shuffle: (x) => x });
    if (did.error) throw new Error(did.error);
    flush();
  };
  function onMessage(s, data) {
    const m = JSON.parse(data);
    relay.sent.push(m);
    if (m.t === 'hello') {
      s.pid = 'p-' + m.secret.slice(0, 8); s.name = m.name || '';
      deliver(s, { t: 'welcome', you: s.pid, mine: null });
      if (relay.room.talk) deliver(s, { t: 'talk', v: relay.room.talkV, text: relay.room.talk });
      deliver(s, { t: 'room', room: pub() });
      if (o.ready) deliver(s, { t: 'ready', session: o.ready, file: { id: '', name: '' } });
      return;
    }
    if (m.t === 'end') { const title = relay.room.title; relay.room = RL.blank(); relay.sockets.forEach((x) => deliver(x, o.inperson && m.next !== true ? { t: 'ended', done: true, title } : { t: 'ended' })); flush(); return; }
    if (m.t === 'name' || m.t === 'react') return;
    const h = here();
    const did = RL.apply(relay.room, { pid: s.pid, name: s.name, hostHere: h.hostHere, isHere: (id) => h.people.some((p) => p.id === id), present: h.people }, m, clock.t, { shuffle: (x) => x, inperson: !!o.inperson });
    if (did.error) return deliver(s, { t: 'error', text: did.error });
    if (did.talk) relay.sockets.forEach((x) => deliver(x, { t: 'talk', v: relay.room.talkV, text: relay.room.talk }));
    if (did.room) flush();
  }
  w.WebSocket = class {
    constructor(url) { this.url = url; this.readyState = 0; relay.sockets.push(this); w.setTimeout(() => { this.readyState = 1; if (this.onopen) this.onopen(); }, 0); }
    send(d) { if (d === 'ping') return; onMessage(this, d); }
    close() { this.readyState = 3; relay.sockets = relay.sockets.filter((x) => x !== this); }
  };

  // o.worker = { W, code }: this panel's socket is a real connection to the rooms Worker in node
  // (rooms-worker-harness.mjs), so the room's state, its broadcasts, and every other socket are the Worker's own.
  if (o.worker) {
    const { W, code } = o.worker;
    clock.t = RealDate.now();
    w.WebSocket = class {
      constructor() {
        this.readyState = 0; this.ws = null; this.tail = Promise.resolve();
        w.setTimeout(() => { this.readyState = 1; if (this.onopen) this.onopen(); }, 0);
      }
      send(d) {
        if (d === 'ping') return;
        const m = JSON.parse(d);
        this.tail = this.tail.then(async () => {
          if (m.t === 'hello') {
            const ws = W.connect(code), self = this, orig = ws.send;
            ws.send = function (s) { orig.call(this, s); w.setTimeout(() => { if (self.onmessage) self.onmessage({ data: s }); }, 0); };
            this.ws = ws; relay.ws = ws;
            await W.object(code).room.webSocketMessage(ws, d);
          } else if (this.ws) { relay.sent.push(m); await W.say(code, this.ws, m); }
          W.flush(code);
        });
      }
      close() { this.readyState = 3; }
    };
  }
  SCRIPTS.forEach((f) => w.load(at(f)));
  // Google's chooser, as the test answers it: each connect() takes the next
  // answer ('closed' rejects at once; 'pending' never answers until settled).
  const google = { asked: 0, answers: (o.google || []).slice(), pending: [] };
  w.MyDrive = {
    prepare: () => Promise.resolve(),
    held: () => null,
    connected: () => false,
    connect: (opt) => {
      google.asked += 1;
      // Google's window opens (MyDrive tells the caller: C1-a).
      if (opt && opt.asking) opt.asking();
      const a = google.answers.shift() || 'closed';
      if (a === 'pending') return new Promise((res, rej) => google.pending.push({ res, rej }));
      return Promise.reject(new Error('The Google window closed before Drive was connected.'));
    },
    space: () => Promise.reject(new Error('no calls in the test')),
    talkOf: (sess) => { const p = ((sess && sess.parts) || []).filter((x) => typeof x.slides === 'string')[0]; return p ? p.slides : ''; },
    callOf: () => null, nextStart: () => ''
  };

  const root = w.document.createElement('div');
  const box = w.document.createElement('div'); box.setAttribute('data-state', 'open');
  root.appendChild(box); w.document.body.appendChild(root);
  // The leader's panel in Meet, or (o.guest) a learner on the room's own
  // page, /room/?<code> (room-page.js), where there is no call.
  // o.inRoom: the in-person page (/room/?<code>&in=room), whose body room-page.js marks.
  if (o.inRoom) w.document.body.classList.add('in-room');
  const moments = [];
  if (o.guest) w.OpenRoom.mount({ root, code: o.code || 'abc-defg-hij', side: null, stageHere: true, inRoom: !!o.inRoom, key: o.key || undefined, onMoment: (k) => moments.push(k), name: '', toStage() {} });
  else w.OpenRoom.mount({ root, code: 'abc-defg-hij', side: { startActivity: () => Promise.resolve() }, name: 'Host', member: false });

  // The relay's hashing is real work on another thread, so a busy computer can
  // take longer than any fixed number of turns: wait for each one that is on its way.
  const settle = async () => {
    for (let i = 0; i < (o.worker ? 14 : 6); i++) await new Promise((r) => setImmediate(r));
    for (let n = 0; o.worker && hashing.size && n < 200; n++) { await Promise.all(hashing); for (let i = 0; i < 14; i++) await new Promise((r) => setImmediate(r)); }
  };
  // Moves the clock, running each timer as its moment comes, with the
  // promises it starts settled before the next.
  async function advance(ms) {
    const end = clock.t + (ms || 0);
    await settle();
    for (let guard = 0; guard < 100000; guard++) {
      timers.sort((a, b) => a.at - b.at || a.id - b.id);
      const next = timers[0];
      if (!next || next.at > end) break;
      clock.t = Math.max(clock.t, next.at);
      if (next.every) next.at += next.every; else timers.shift();
      next.f();
      await settle();
    }
    clock.t = end;
    await settle();
  }
  const visible = (n) => n.getClientRects().length > 0;
  const buttons = () => root.querySelectorAll('button').filter(visible);
  function button(text) {
    const b = buttons().find((x) => x.textContent.trim() === text || (x.getAttribute('aria-label') || '') === text);
    if (!b) throw new Error('No button "' + text + '" in: ' + buttons().map((x) => x.textContent.trim()).filter(Boolean).join(' | '));
    return b;
  }
  // A person's press, a moment after the last (PanelControls holds a press
  // on a button drawn within its settle time).
  async function press(text) { await advance(1000); const b = button(text); b.focus(); b.click(); await advance(0); return b; }
  const text = () => root.textContent.replace(/\s+/g, ' ');
  return { moments, w, root, relay, clock, google, advance, press, button, buttons, text, visible, store, RL };
}
