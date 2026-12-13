// A load test for the rooms Worker (research/inroom/LOADTEST.md): opens N
// phones against a TEST deployment, joins them to one room in person as
// attendees, asks questions, has them answer and react, and reports how long
// the leader's change takes to reach each phone, who failed to connect, and
// the bytes each phone received. It refuses any address that is not a test
// Worker or this computer, so production cannot be loaded by mistake.
//
//   node tools/rooms/loadtest.mjs --url https://humanshaped-rooms-test.<account>.workers.dev
//   node tools/rooms/loadtest.mjs --url http://localhost:8787 --phones 50 --rounds 2
//
// Options: --phones 150 (at most 300), --rounds 3, --code aaa-bbbb-ccc (a new
// one by default), --origin (default below, which the test Worker allows),
// --ramp 20 (milliseconds between phones joining), --wait 10000 (how long to
// wait for a change to reach everyone before counting the rest as missed).
import { webcrypto } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export const TEST_ORIGIN = 'https://loadtest.humanshaped.test';
const CODE = /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/;
const TEST_HOST = /^humanshaped-rooms-test[a-z0-9-]*\.[a-z0-9-]+\.workers\.dev$/;
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])$/;

// Only a test Worker (humanshaped-rooms-test...) or localhost may be loaded.
export function checkTarget(raw) {
  let u;
  try { u = new URL(String(raw)); } catch (e) { throw new Error('Not an address: ' + raw); }
  const host = u.hostname.toLowerCase();
  const local = LOCAL_HOST.test(host), test = TEST_HOST.test(host);
  if (!local && !test) throw new Error('Refused: ' + host + ' is not a test Worker. Only humanshaped-rooms-test*.workers.dev or localhost may be loaded, never production.');
  if (test && u.protocol !== 'https:') throw new Error('Refused: a test Worker is reached over https.');
  if (local && !['http:', 'https:'].includes(u.protocol)) throw new Error('Refused: use http or https.');
  const base = u.protocol + '//' + u.host;
  return { base, ws: (u.protocol === 'https:' ? 'wss:' : 'ws:') + '//' + u.host };
}

export function percentile(list, p) {
  if (!list.length) return null;
  const a = list.slice().sort((x, y) => x - y);
  return a[Math.min(a.length - 1, Math.max(0, Math.ceil(p / 100 * a.length) - 1))];
}
const hex = (n) => [...webcrypto.getRandomValues(new Uint8Array(n))].map((x) => x.toString(16).padStart(2, '0')).join('');
async function sha256(t) { return [...new Uint8Array(await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map((x) => x.toString(16).padStart(2, '0')).join(''); }
function newCode() { const l = (n) => Array.from({ length: n }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join(''); return l(3) + '-' + l(4) + '-' + l(3); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => performance.now();

// One connection: what it received (count and bytes) and a handler per message.
function client(WS, url, origin, label) {
  const c = { label, bytes: 0, count: 0, rooms: 0, floats: 0, open: false, failed: null, welcomed: false, you: null, lead: false, handlers: [], ws: null };
  c.on = (f) => c.handlers.push(f);
  c.send = (m) => { try { c.ws.send(typeof m === 'string' ? m : JSON.stringify(m)); } catch (e) { /* closed */ } };
  c.opened = new Promise((resolve) => {
    try { c.ws = new WS(url, { headers: { Origin: origin } }); } catch (e) { c.failed = String(e && e.message || e); return resolve(false); }
    c.ws.onopen = () => { c.open = true; resolve(true); };
    c.ws.onerror = () => { if (!c.open && !c.failed) c.failed = 'error before open'; resolve(false); };
    c.ws.onclose = () => { if (!c.open && !c.failed) c.failed = 'closed before open'; resolve(c.open); };
    c.ws.onmessage = (ev) => {
      const s = typeof ev.data === 'string' ? ev.data : String(ev.data);
      c.bytes += Buffer.byteLength(s); c.count += 1;
      if (s === 'pong') return;
      let m; try { m = JSON.parse(s); } catch (e) { return; }
      if (m.t === 'welcome') { c.welcomed = true; c.you = m.you; c.lead = m.lead === true; }
      if (m.t === 'room') c.rooms += 1;
      if (m.t === 'floats') c.floats += (m.floats || []).length;
      c.handlers.forEach((f) => f(m, now()));
    };
  });
  return c;
}

// Waits until every one of `list` has been marked in `seen` (a Set) or the time is up.
async function until(list, seen, ms) {
  const end = now() + ms;
  while (seen.size < list.length && now() < end) await sleep(10);
}

export async function run(opts) {
  const target = checkTarget(opts.url);
  const WS = opts.WebSocket || globalThis.WebSocket, doFetch = opts.fetch || globalThis.fetch;
  if (!WS) throw new Error('This version of node has no WebSocket; use node 22 or later.');
  const phones = Math.max(1, Math.min(300, Number(opts.phones) || 150)), rounds = Math.max(1, Number(opts.rounds) || 3);
  const origin = opts.origin || TEST_ORIGIN, ramp = opts.ramp == null ? 20 : Number(opts.ramp), wait = Number(opts.wait) || 10000;
  const code = opts.code || newCode();
  if (!CODE.test(code)) throw new Error('A room code is three letters, four, and three: aaa-bbbb-ccc.');
  const log = opts.log || (() => {});
  const key = hex(16), keyHash = await sha256(key);

  // The room is made ready in person with the leader's key, as /plan/ does.
  const res = await doFetch(target.base + '/room/' + code + '/ready', { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ session: { kind: 'humanshaped-session', version: 1, title: 'Load test', parts: [{ kind: 'talk', title: 'Hello', slides: '# Hello\n' }] }, keyHash, inperson: true }) });
  if (!res.ok) throw new Error('The test Worker would not make the room ready (' + res.status + '). Is the origin ' + origin + ' in its ORIGINS?');
  const wsUrl = target.ws + '/room/' + code;

  const leader = client(WS, wsUrl, origin, 'leader');
  if (!(await leader.opened)) throw new Error('The leader could not connect: ' + leader.failed);
  leader.send({ t: 'hello', secret: hex(16), name: 'Load leader', role: 'panel', key });
  for (let i = 0; i < 200 && !leader.welcomed; i++) await sleep(10);
  if (!leader.lead) throw new Error('The leader was not recognized as the room’s leader.');
  leader.send({ t: 'start', title: 'Load test' });
  leader.send({ t: 'reactions', open: true });

  // The phones walk in.
  const crowd = [];
  const t0 = now();
  for (let i = 0; i < phones; i++) {
    const c = client(WS, wsUrl, origin, 'phone ' + i);
    c.joinStart = now();
    crowd.push(c);
    c.opened.then((ok) => { if (!ok) return; c.send({ t: 'hello', secret: hex(16), name: 'Phone ' + i, role: 'panel' }); });
    if (ramp) await sleep(ramp);
  }
  await Promise.all(crowd.map((c) => c.opened));
  const dl = now() + wait;
  while (now() < dl && crowd.some((c) => c.open && !c.welcomed)) await sleep(10);
  const joined = crowd.filter((c) => c.open && c.welcomed);
  const connectFailures = crowd.filter((c) => !(c.open && c.welcomed));
  log('joined ' + joined.length + ' of ' + phones + ' in ' + Math.round(now() - t0) + ' ms');

  const askLatency = [], settleLatency = [], missed = { ask: 0, settle: 0 };
  let reactionsSent = 0;
  for (let r = 1; r <= rounds; r++) {
    // The leader asks; every phone is timed from the send to the message that carries the question.
    const prompt = 'Load round ' + r + ' of ' + rounds;
    const gotAsk = new Set(), qid = { id: null };
    const t = now();
    joined.forEach((c) => c.on((m, at) => { if (m.t === 'room' && m.room.question && m.room.question.prompt === prompt) { qid.id = m.room.question.id; if (!gotAsk.has(c)) { gotAsk.add(c); askLatency.push(at - t); } } }));
    leader.send({ t: 'ask', kind: 'choice', prompt, choices: ['One', 'Two', 'Three', 'Four', 'Five', 'Six'] });
    await until(joined, gotAsk, wait);
    missed.ask += joined.length - gotAsk.size;

    // Everyone answers across a second and a half; a third also react.
    const gotAll = new Set();
    let lastAnswer = now();
    const answered = [];
    await Promise.all([...gotAsk].map(async (c, i) => {
      await sleep(Math.random() * 1500);
      c.send({ t: 'answer', id: qid.id, choice: 1 + (i % 6) });
      answered.push(c); lastAnswer = Math.max(lastAnswer, now());
      if (i % 3 === 0) { c.send({ t: 'react', r: 'clap' }); reactionsSent += 1; }
    }));
    // Each phone is timed from the last answer to the message whose count includes everyone's.
    const total = answered.length;
    joined.forEach((c) => c.on((m, at) => { if (m.t === 'room' && m.room.question && m.room.question.prompt === prompt && m.room.summary && m.room.summary.total >= total && !gotAll.has(c)) { gotAll.add(c); settleLatency.push(Math.max(0, at - lastAnswer)); } }));
    await until(joined, gotAll, wait);
    missed.settle += joined.length - gotAll.size;
    log('round ' + r + ': ' + gotAsk.size + ' got the question, ' + gotAll.size + ' saw all ' + total + ' answers');
    joined.forEach((c) => { c.handlers.length = 0; });
  }
  await sleep(400);
  const floatsSeen = joined.reduce((n, c) => n + c.floats, 0);
  const bytes = joined.map((c) => c.bytes), counts = joined.map((c) => c.count);
  const report = {
    url: target.base, code, phonesAsked: phones, phonesJoined: joined.length, connectionFailures: connectFailures.length,
    failureReasons: [...new Set(connectFailures.map((c) => c.failed || 'no welcome'))],
    rounds, missedQuestion: missed.ask, missedSettle: missed.settle,
    askLatencyMs: { p50: percentile(askLatency, 50), p95: percentile(askLatency, 95), max: percentile(askLatency, 100), n: askLatency.length },
    settleLatencyMs: { p50: percentile(settleLatency, 50), p95: percentile(settleLatency, 95), max: percentile(settleLatency, 100), n: settleLatency.length },
    bytesPerPhone: { p50: percentile(bytes, 50), p95: percentile(bytes, 95), max: percentile(bytes, 100) },
    messagesPerPhone: { p50: percentile(counts, 50), p95: percentile(counts, 95), max: percentile(counts, 100) },
    reactionsSent, floatsSeen, leaderBytes: leader.bytes
  };
  [leader, ...crowd].forEach((c) => { try { c.ws && c.ws.close(); } catch (e) { /* closed */ } });
  return report;
}

function args(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) { const a = argv[i]; if (a.startsWith('--')) { o[a.slice(2)] = argv[i + 1] != null && !argv[i + 1].startsWith('--') ? argv[++i] : true; } }
  return o;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const o = args(process.argv.slice(2));
  try {
    if (!o.url) throw new Error('Say which test Worker: --url https://humanshaped-rooms-test.<account>.workers.dev');
    checkTarget(o.url);
    const report = await run(Object.assign({}, o, { log: (s) => console.error(s) }));
    console.log(JSON.stringify(report, null, 2));
    process.exit(report.connectionFailures || report.missedQuestion || report.missedSettle ? 2 : 0);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
