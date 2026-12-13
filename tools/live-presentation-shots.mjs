// Pictures for /live-presentation/ (PAGES.md): the real projector page, the
// real attendee page, and the real leader controls, drawn in headless Chrome
// against a local copy of the rooms Worker, so every picture is the page
// itself and not a drawing of it. Nothing leaves this computer, and no browser
// of anyone's is used: it starts its own Chrome with an empty profile.
//
//   cd tools/rooms && sed 's/2026-10-01/2026-04-01/' wrangler.toml > wrangler.local-shots.toml
//   wrangler dev --local --config wrangler.local-shots.toml --port 8787   (leave it running;
//   the older date is for a local workerd that predates the real one; delete the file after)
//   node tools/live-presentation-shots.mjs                           (from the site folder)
//
// It serves the site folder under https://humanshaped.org inside the browser
// only, and sends the pages' calls and sockets for the rooms Worker to the local
// copy. Four phones answer, talk, answer again, join table groups, look up, and
// react. Pictures land in assets/live/. The leader's trace is not shot on the
// projector: it overlaps the results there (reported, not drawn around).
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { webcrypto } from 'node:crypto';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = createRequire(import.meta.url)(join(ROOT, 'tools/board/node_modules/playwright-core'));
const OUT = join(ROOT, 'assets/live');
const WORKER = 'http://localhost:8787', REMOTE = 'humanshaped-rooms.benwilkoff.workers.dev', ORIGIN = 'https://humanshaped.org';
const SITE = ORIGIN;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.woff2': 'font/woff2' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hex = (n) => [...webcrypto.getRandomValues(new Uint8Array(n))].map((x) => x.toString(16).padStart(2, '0')).join('');
const sha = async (t) => [...new Uint8Array(await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map((x) => x.toString(16).padStart(2, '0')).join('');

// The site's own pages are served from this folder under its real address, so
// every address the pages show is the real one; only the rooms Worker's calls
// and sockets go to the local copy.
const MIME_OF = (f) => MIME[extname(f)] || 'application/octet-stream';
export const bridge = async (ctx) => {
  await ctx.route((u) => u.origin === ORIGIN, (route) => {
    let f = join(ROOT, decodeURIComponent(new URL(route.request().url()).pathname));
    if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
    if (!f.startsWith(ROOT) || !existsSync(f)) return route.fulfill({ status: 404, body: 'no' });
    route.fulfill({ status: 200, contentType: MIME_OF(f), body: readFileSync(f) });
  });
  await ctx.route((u) => !['humanshaped.org', REMOTE, 'fonts.googleapis.com', 'fonts.gstatic.com', 'cdn.jsdelivr.net'].includes(u.hostname), (route) => route.abort());
  await ctx.route((u) => u.hostname === REMOTE, async (route) => {
    const rq = route.request();
    const u = new URL(rq.url());
    const r = await fetch(WORKER + u.pathname + u.search, { method: rq.method(), headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: rq.method() === 'POST' ? rq.postData() : undefined });
    route.fulfill({ status: r.status, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, body: await r.text() });
  });
  await ctx.routeWebSocket((u) => u.hostname === REMOTE, (page) => {
    const u = new URL(page.url());
    const up = new WebSocket('ws://localhost:8787' + u.pathname + u.search, { headers: { Origin: ORIGIN } });
    const q = [];
    up.onopen = () => q.splice(0).forEach((m) => up.send(m));
    up.onmessage = (e) => { if (process.env.WS_DEBUG && /"t":"(error|welcome|room)"/.test(String(e.data))) console.log('  <- ' + String(e.data).slice(0, 700)); page.send(String(e.data)); };
    up.onclose = () => page.close();
    page.onMessage((m) => (process.env.WS_DEBUG && /"t":"(ask|start|claim|hello)"/.test(String(m)) && console.log('  -> ' + String(m).replace(/"(key|secret)":"[^"]*"/g, '"$1":".."').slice(0, 160)), up.readyState === 1 ? up.send(m) : q.push(m)));
    page.onClose(() => up.close());
  });
};


const step = (m) => console.log('  ' + m);
async function shot(page, name, opts) {
  mkdirSync(OUT, { recursive: true });
  await page.screenshot(Object.assign({ path: join(OUT, name + '.png') }, opts || {}));
  step(name + '.png');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const rl = createRequire(import.meta.url)(join(ROOT, 'assets/room-lib.js'));
  const code = rl.newRoomCode(), key = rl.hostKey();
  const session = { kind: 'humanshaped-session', version: 1, title: 'Feedback that helps', parts: [{ kind: 'talk', title: 'Welcome', slides: '# Feedback that helps\n\nWhat made the last feedback you got worth having?\n' }] };
  const ready = await (await fetch(WORKER + '/room/' + code + '/ready', { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: rl.inRoomBody(session, { id: '', name: 'Feedback that helps' }, await rl.keyHash(key)) })).json();
  const short = ready.short;
  if (!short) throw new Error('The local rooms Worker gave no short code. Is it running on port 8787?');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const open = async (w, h, scale) => {
    const c = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: scale, hasTouch: w < 500, isMobile: w < 500, colorScheme: 'light' });
    await bridge(c);
    const p = await c.newPage();
    p.setDefaultTimeout(8000);
    p.on('pageerror', (e) => console.log('  page error: ' + e.message));
    return p;
  };
  try {
    const lead = await open(390, 844, 2);
    await lead.goto(SITE + '/room/?' + code + '&in=room#lead=' + key);
    await sleep(2500);
    const projector = await open(1920, 1080, 0.5);
    projector.on('console', (m) => process.env.WS_DEBUG && console.log('  projector console: ' + m.text().slice(0, 160)));
    await projector.goto(SITE + '/stage/?' + code);
    await sleep(2500);
    // The first stage is the part the leader opens on.
    await lead.getByRole('button', { name: /Next/ }).click();
    await sleep(1500);
    await projector.waitForFunction(() => { const e = document.querySelector('[data-rw-digits]'); return e && e.textContent.trim().length >= 4; });
    await sleep(800);
    await shot(projector, 'projector-welcome');

    const names = ['Ana', 'Ben', 'Cleo', 'Dev'];
    const phones = [];
    for (const n of names) {
      const p = await open(390, 844, 2);
      await p.goto(SITE + '/room/?' + short);
      await sleep(1200);
      const skip = p.getByRole('button', { name: /Skip/ });
      if (await skip.count()) await skip.click();
      phones.push(p);
    }
    await sleep(1000);

    await lead.getByRole('tab', { name: 'Tools' }).click();
    await lead.getByRole('button', { name: 'Ask a question' }).click();
    await lead.getByPlaceholder('Your question').fill('What helped most the last time someone gave you feedback?');
    await lead.getByPlaceholder('Choices, one on each line').fill('They were specific\nThey asked me first\nThey told me soon after\nThey said what to try next');
    await sleep(800); await lead.getByRole('button', { name: 'Ask everyone' }).click(); await sleep(300); if (await lead.getByRole('button', { name: 'Ask everyone' }).count()) { console.log('  second click'); await lead.getByRole('button', { name: 'Ask everyone' }).evaluate((b) => b.click()); }
    await sleep(3000);
    await shot(phones[0], 'phone-question');
    const picks = ['They were specific', 'They were specific', 'They asked me first', 'They said what to try next'];
    for (let i = 0; i < phones.length; i++) {
      await phones[i].getByText(picks[i], { exact: true }).first().click();
      const send = phones[i].getByRole('button', { name: /^(Send|Answer|Submit)/ });
      if (await send.count()) await send.first().click();
      await sleep(400);
    }
    await sleep(800);
    const tab = async (n) => { await lead.getByRole('tab', { name: n }).click(); await sleep(400); };
    const press = async (name) => { await lead.getByRole('button', { name }).first().click(); await sleep(900); };
    await tab('Session');
    await press(/Reveal answers/);
    await shot(projector, 'projector-results');
    await shot(lead, 'controls-phone');

    // Answer, talk, answer again: the second round sits beside the first.
    await press(/Ask again/);
    const second = ['They told me soon after', 'They were specific', 'They told me soon after', 'They said what to try next'];
    for (let i = 0; i < phones.length; i++) {
      await phones[i].getByText(second[i], { exact: true }).first().click();
      await sleep(300);
    }
    await press(/Reveal answers/);
    await shot(projector, 'projector-two-rounds');
    await shot(phones[1], 'phone-two-rounds');

    // Turn to your neighbor.
    await tab('Session');
    await lead.getByPlaceholder('Turn to your neighbor and').fill('Tell your neighbor one thing that made feedback worth having');
    await press('Turn to your neighbor');
    await shot(phones[0], 'phone-neighbor');
    await press(/^End /);

    // Table groups.
    await lead.locator('input[type=number]').nth(1).fill('3');
    await press('Make table groups');
    await shot(phones[0], 'phone-table');
    await shot(projector, 'projector-tables');

    await press('End table groups');

    // Look up.
    await press('Look up');
    await shot(phones[0], 'phone-lookup');
    await press(/Phones back/);

    // A photo to the board.
    await lead.getByPlaceholder('What to photograph').fill('Your notes from the table');
    await press('Photo to the board');
    await shot(phones[0], 'phone-photo');
    await press('Stop taking photos');

    // Reactions become a live trace.
    await tab('Session');
    await press('Turn on reactions');
    await press('Turn on Agree and Disagree');
    await press('Show the trace on the projector');
    await phones[0].getByRole('button', { name: 'React' }).click();
    await sleep(500);
    await shot(phones[0], 'phone-react');
    const stances = ['Clap', 'Smile', 'Pondering', 'Love', 'Clap', 'Mind blown', 'Hooray', 'Clap'];
    for (let r = 0; r < stances.length; r++) {
      const p = phones[r % phones.length];
      const open = p.getByRole('button', { name: stances[r], exact: true });
      if (!(await open.isVisible())) await p.getByRole('button', { name: 'React' }).click();
      await open.click();
      await sleep(2200);
    }
    await shot(lead, 'controls-pulse');
  } catch (e) {
    console.log('  failed: ' + e.message.split('\n')[0]);
  } finally {
    await browser.close();
    process.exit(0);
  }
}

export { SITE, WORKER, ORIGIN, OUT, sleep, hex, sha, chromium };
