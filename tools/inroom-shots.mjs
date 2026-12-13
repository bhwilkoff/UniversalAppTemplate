// Pictures of the projector page (and the pages that share its rules), drawn in
// headless Chrome with an empty profile against the rooms Worker running in
// node (the same harness the tests use), so no wrangler, no network, and no
// browser of anyone's. Each scenario asks the room for a state, opens /stage/ at
// a size, waits for it to draw, saves a picture, and prints the boxes it
// measured, so a layout claim comes with numbers.
//
//   node tools/inroom-shots.mjs                    (all scenarios, three sizes)
//   node tools/inroom-shots.mjs pulse-results      (one scenario)
//   OUT=/some/folder node tools/inroom-shots.mjs
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { roomsWorker, keyPair, SESSION } from './test/fixtures/rooms-worker-harness.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = createRequire(import.meta.url)(join(ROOT, 'tools/board/node_modules/playwright-core'));
const OUT = process.env.OUT || join(process.env.TMPDIR || '/tmp', 'inroom-shots');
const ORIGIN = 'https://humanshaped.org', REMOTE = 'humanshaped-rooms.benwilkoff.workers.dev';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.woff2': 'font/woff2' };
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const secret = (s) => s.padEnd(20, 'x');

export async function inRoom() {
  const W = await roomsWorker();
  let n = 0;
  const code = () => { const c = 'shw-' + String.fromCharCode(97 + (n % 26)) + String.fromCharCode(97 + (Math.floor(n / 26) % 26)) + 'cd-xyz'; n++; return c; };
  async function room(names, session) {
    const c = code();
    const { key, keyHash } = await keyPair();
    await W.readyPost(c, { session: session || SESSION, keyHash, inperson: true });
    const lead = await W.hello(c, { secret: secret('lead' + c), name: 'Lead', role: 'panel', key });
    await W.say(c, lead, { t: 'start', title: 'Feedback that helps' });
    const phones = {};
    for (const nm of names) phones[nm] = await W.hello(c, { secret: secret(nm + c), name: nm, role: 'panel' });
    const short = (await (await W.fetchWorker('/room/' + c + '/ready', { method: 'GET', headers: { origin: ORIGIN } })).json()).short || null;
    return { code: c, short, key, lead, phones, say: (ws, m) => W.say(c, ws, m), flush: () => W.flush(c), R: () => W.object(c).room.room };
  }
  async function bridge(ctx) {
    await ctx.route((u) => u.origin === ORIGIN, (route) => {
      let f = join(ROOT, decodeURIComponent(new URL(route.request().url()).pathname));
      if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
      if (!f.startsWith(ROOT) || !existsSync(f)) return route.fulfill({ status: 404, body: 'no' });
      route.fulfill({ status: 200, contentType: MIME[extname(f)] || 'application/octet-stream', body: readFileSync(f) });
    });
    await ctx.route((u) => ![ORIGIN.replace('https://', ''), REMOTE].includes(u.hostname), (route) => route.abort());
    await ctx.route((u) => u.hostname === REMOTE, async (route) => {
      const rq = route.request(), u = new URL(rq.url());
      const r = await W.fetchWorker(u.pathname + u.search, { method: rq.method(), headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: rq.method() === 'POST' ? rq.postData() : undefined });
      route.fulfill({ status: r.status, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, body: await r.text() });
    });
    await ctx.routeWebSocket((u) => u.hostname === REMOTE, (page) => {
      const c = new URL(page.url()).pathname.split('/')[2];
      const ws = W.connect(c);
      const real = ws.send.bind(ws);
      ws.send = (s) => { real(s); try { page.send(s); } catch (e) { /* the page has gone */ } };
      page.onMessage((m) => { W.object(c).room.webSocketMessage(ws, String(m)).catch((e) => console.log('  worker: ' + e.message)); });
      page.onClose(() => { W.leave(c, ws).catch(() => {}); });
    });
  }
  return { W, room, bridge };
}

const SIZES = [['1920x1080', 1920, 1080], ['1280x720', 1280, 720], ['quarter', 480, 270]];

export { chromium };
// The projector page of a room, open in a new empty-profile window of w by h and drawn.
export async function stagePage(h, browser, r, w, hh) {
  const ctx = await browser.newContext({ viewport: { width: w, height: hh }, colorScheme: 'light' });
  await h.bridge(ctx);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('  page error: ' + e.message));
  await p.goto(ORIGIN + '/stage/?' + (r.short || r.code));
  await sleep(1800);
  r.flush();
  await sleep(900);
  return { ctx, p };
}

async function projectorShots(h, browser, name, setup, check) {
  mkdirSync(OUT, { recursive: true });
  const r = await h.room(['Ana', 'Bo', 'Cy', 'Dee', 'Eli', 'Fay']);
  await setup(r, h.W);
  for (const [label, w, hh] of SIZES) {
    const { ctx, p } = await stagePage(h, browser, r, w, hh);
    const file = join(OUT, name + '-' + label + '.png');
    await p.screenshot({ path: file });
    const boxes = check ? await check(p, { w, h: hh }) : null;
    console.log(name + ' ' + label + ' -> ' + file + (boxes ? '\n  ' + JSON.stringify(boxes) : ''));
    await ctx.close();
  }
}

// The lowest text on the page above the reactions band, and where the band starts.
export const clearance = (p) => p.evaluate(() => { const band = document.querySelector('.stage-pulse'); const bt = band && !band.hidden ? band.getBoundingClientRect().top : null; let low = 0; document.querySelectorAll('.stage-ready:not([hidden]) *, .open-board:not([hidden]) *').forEach((e) => { if (e.closest('.stage-pulse') || !(e.childNodes.length && [...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()))) return; const b = e.getBoundingClientRect(); if (b.height && b.bottom > low) low = b.bottom; }); const bb = band && !band.hidden ? band.getBoundingClientRect() : null; const items = [...document.querySelectorAll('.stage-pulse-emoji li')]; return { textBottom: Math.round(low), bandTop: bt == null ? null : Math.round(bt), emoji: items.length, emojiInside: bb ? items.every((li) => { const r = li.getBoundingClientRect(); return r.bottom <= bb.bottom - 1 && r.top >= bb.top && r.right <= bb.right; }) : null }; });

// Where things sit, in CSS pixels, so a reading of the picture has numbers behind it.
const boxesOf = (sels) => (p) => p.evaluate((s) => Object.assign({ lowest: (() => { const band = document.querySelector('.stage-pulse'); const bt = band && !band.hidden ? band.getBoundingClientRect().top : null; let low = 0; document.querySelectorAll('.stage-ready:not([hidden]) *, .open-board:not([hidden]) *').forEach((e) => { if (e.closest('.stage-pulse') || !(e.childNodes.length && [...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()))) return; const b = e.getBoundingClientRect(); if (b.height && b.bottom > low) low = b.bottom; }); return { textBottom: Math.round(low), bandTop: bt == null ? null : Math.round(bt), clear: bt == null ? null : low <= bt }; })() }, Object.fromEntries(s.map((q) => { const e = document.querySelector(q); if (!e) return [q, null]; const b = e.getBoundingClientRect(); const vis = !e.hidden && getComputedStyle(e).display !== 'none'; return [q, vis ? { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right) } : null]; }))), sels);

export const SCENARIOS = {
  'pulse-results': async (r) => {
    await r.say(r.lead, { t: 'ask', kind: 'choice', prompt: 'What helped most the last time someone gave you feedback?', choices: ['They were specific', 'They asked me first', 'They told me soon after', 'They said what to try next'] });
    const pick = [0, 0, 1, 3, 2, 0];
    for (const [i, ws] of Object.values(r.phones).entries()) await r.say(ws, { t: 'answer', id: 'q1', choice: pick[i] });
    await r.say(r.lead, { t: 'close' });
    await r.say(r.lead, { t: 'reveal' });
    await r.say(r.lead, { t: 'reactions', open: true });
    await r.say(r.lead, { t: 'stances', open: true });
    await r.say(r.lead, { t: 'pulseShow', on: true });
    const emoji = ['clap', 'smile', 'love', 'clap', 'snaps', 'ponder'];
    for (const [i, ws] of Object.values(r.phones).entries()) { await r.say(ws, { t: 'react', r: emoji[i] }); await r.say(ws, { t: 'stance', stance: i % 3 ? 'agree' : 'disagree' }); }
  },
  'pulse-long': async (r) => {
    await r.say(r.lead, { t: 'ask', kind: 'choice', prompt: 'Thinking about the last time someone gave you feedback that you were glad to have, and the way they gave it, what made it worth having over the weeks after?', choices: ['They were specific about what I did', 'They asked me first whether I wanted it', 'They told me soon after it happened', 'They said what to try next time', 'They also named what was already working', 'They checked in again later'] });
    for (const [i, ws] of Object.values(r.phones).entries()) await r.say(ws, { t: 'answer', id: 'q1', choice: i % 6 });
    await r.say(r.lead, { t: 'close' });
    await r.say(r.lead, { t: 'reveal' });
    await r.say(r.lead, { t: 'reactions', open: true });
    await r.say(r.lead, { t: 'pulseShow', on: true });
    await r.say(Object.values(r.phones)[0], { t: 'react', r: 'clap' });
  },
  'pulse-welcome': async (r) => {
    await r.say(r.lead, { t: 'reactions', open: true });
    await r.say(r.lead, { t: 'pulseShow', on: true });
    await r.say(Object.values(r.phones)[0], { t: 'react', r: 'clap' });
  },
  'groups-one': async (r) => { await r.say(r.lead, { t: 'tables', size: 6 }); },
  'groups-two': async (r) => { await r.say(r.lead, { t: 'tables', size: 3 }); },
  'groups-three': async (r) => { await r.say(r.lead, { t: 'tables', size: 2 }); }
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const only = process.argv[2];
  const h = await inRoom();
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const stage = ['.stage-pulse', '.stage-choices', '.stage-ready:not([hidden])', '.stage-pulse-emoji', '.stage-pulse-trace', '.stage-tables-list', '.stage-tables-list li'];
  try {
    for (const [name, setup] of Object.entries(SCENARIOS)) {
      if (only && only !== name) continue;
      await projectorShots(h, browser, name, setup, boxesOf(stage));
    }
  } finally { await browser.close(); h.W.stop(); process.exit(0); }
}
