// Pictures of a Live presentation stepping through a whole session (the 24-part
// "Every Part and Slide" fixture): the leader's real controls in headless Chrome
// press Next, and after each part a phone (390 by 844) and the projector (1920 by
// 1080) are drawn, all against the rooms Worker in node (no wrangler, no network,
// nobody's browser). Two contact sheets are written, one for the phones and one for
// the projector, and single pictures for any part named.
//
//   node tools/inroom-parts-shots.mjs                (every part, two sheets)
//   OUT=/some/folder node tools/inroom-parts-shots.mjs
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { inRoom, chromium, sleep } from './inroom-shots.mjs';
import { keyPair } from './test/fixtures/rooms-worker-harness.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const Merge = require(join(ROOT, 'assets/session-merge.js'));
const OUT = process.env.OUT || join(process.env.TMPDIR || '/tmp', 'inroom-parts');
const ORIGIN = 'https://humanshaped.org';
const SESSION = Merge.planOf(JSON.parse(readFileSync(join(ROOT, 'tools/test/fixtures/all-parts-plan.json'), 'utf8')));
const PARTS = SESSION.parts;
mkdirSync(OUT, { recursive: true });

const h = await inRoom();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const code = 'prt-aacd-xyz';
const { key, keyHash } = await keyPair();
const ready = await (await h.W.readyPost(code, { session: SESSION, keyHash, inperson: true })).json();
const short = ready.short;
const log = (m) => console.log(m);

async function page(w, hh, url, init) {
  const ctx = await browser.newContext({ viewport: { width: w, height: hh }, deviceScaleFactor: 1, hasTouch: w < 500, isMobile: w < 500, colorScheme: 'light' });
  await h.bridge(ctx);
  if (init) await ctx.addInitScript(init);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => log('  page error (' + url.slice(0, 30) + '): ' + e.message));
  await p.goto(ORIGIN + url);
  return p;
}
const lead = await page(390, 844, '/room/?' + short + '&in=room#lead=' + key);
await sleep(2500);
const phone = await page(390, 844, '/room/?' + short + '&in=room', () => { try { localStorage.setItem('hs-room-nameskip', '1'); } catch (e) {} });
const proj = await page(1920, 1080, '/stage/?' + short);
await sleep(2500);
const label = () => lead.evaluate(() => { const b = document.querySelector('.p2-next'); return b ? (b.getAttribute('aria-label') || b.textContent) + (b.disabled ? ' [disabled]' : '') : null; });
const files = [];
const shots = [];
async function snap(tag) {
  h.W.flush(code);
  await sleep(700);
  const a = join(OUT, tag + '-phone.png'), b = join(OUT, tag + '-projector.png');
  await phone.screenshot({ path: a }); await proj.screenshot({ path: b });
  shots.push({ tag, a, b });
}
log('leader bar before: ' + await label());
await lead.screenshot({ path: join(OUT, 'leader-before.png') });
let part = -1;
for (let i = 0; i < 500; i++) {
  const lab = await label();
  if (!lab || /\[disabled\]/.test(lab)) { log('end: ' + lab); break; }
  await lead.click('.p2-next');
  await sleep(450);
  const m = /^(?:Start|Next): (.+)$/.exec(lab), at = m ? PARTS.findIndex((p) => p.title === m[1]) : -1;
  if (at >= 0) {
    part = at;
    await snap(String(at + 1).padStart(2, '0') + '-' + PARTS[at].kind + (PARTS[at].ask ? '-' + PARTS[at].ask : ''));
    log((at + 1) + ' ' + PARTS[at].title + '  (bar was: ' + lab + ')');
    if (at === 8) { await lead.screenshot({ path: join(OUT, 'leader-mid.png') }); const run = lead.locator('.pc-run-list').first(); await run.scrollIntoViewIfNeeded(); await run.screenshot({ path: join(OUT, 'leader-run-of-show.png') }); }
  }
}
await lead.screenshot({ path: join(OUT, 'leader-end.png') });

// Contact sheets.
async function sheet(name, field, w, hh, cols, scale) {
  const html = '<body style="margin:0;background:#888;display:grid;grid-template-columns:repeat(' + cols + ',' + Math.round(w * scale) + 'px);gap:4px">' +
    shots.map((s) => '<figure style="margin:0;position:relative"><img style="width:' + Math.round(w * scale) + 'px;display:block" src="data:image/png;base64,' + readFileSync(s[field]).toString('base64') + '"><figcaption style="position:absolute;left:0;top:0;background:#000c;color:#fff;font:11px sans-serif;padding:1px 3px">' + s.tag + '</figcaption></figure>').join('') + '</body>';
  const p = await browser.newPage({ viewport: { width: Math.round((w * scale + 4) * cols), height: 400 } });
  await p.setContent(html);
  await p.screenshot({ path: join(OUT, name + '.png'), fullPage: true });
  await p.close();
}
await sheet('sheet-phones-a', 'a', 390, 844, 8, 0.5);
await sheet('sheet-projector', 'b', 1920, 1080, 4, 0.25);
log('written to ' + OUT);
await browser.close(); h.W.stop(); process.exit(0);
