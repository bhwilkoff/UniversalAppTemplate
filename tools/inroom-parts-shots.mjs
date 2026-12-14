// Pictures of a Live presentation stepping through a whole session (the 24-part
// "Every Part and Slide" fixture): the leader's real controls in headless Chrome
// press Next, and after each part a phone (390 by 844) and the projector (1920 by
// 1080) are drawn, all against the rooms Worker in node (no wrangler, no network,
// nobody's browser). Two contact sheets are written, one for the phones and one for
// the projector, and single pictures for any part named.
//
//   node tools/inroom-parts-shots.mjs                (every part, two sheets)
//   OUT=/some/folder node tools/inroom-parts-shots.mjs
//   LEADER=1 node tools/inroom-parts-shots.mjs       (also the leader's own controls at 390 and 768 wide, and the projector's code view)
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { inRoom, chromium, sleep } from './inroom-shots.mjs';
import { keyPair } from './test/fixtures/rooms-worker-harness.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const Merge = require(join(ROOT, 'assets/session-merge.js'));
const LEADER = process.env.LEADER === '1';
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
// The leader's own controls (LEADER-DESIGN.md): 390 by 844 as a phone, and the same page at 768 by 1024 for a tablet.
const leaderShots = [];
async function lshot(tag, o) {
  o = o || {};
  const a = join(OUT, 'lead-' + tag + '.png');
  await lead.screenshot({ path: a });
  const shot = { tag, a };
  if (o.wide) {
    await lead.setViewportSize({ width: 768, height: 1024 }); await sleep(500);
    shot.b = join(OUT, 'lead-' + tag + '-768.png'); await lead.screenshot({ path: shot.b });
    await lead.setViewportSize({ width: 390, height: 844 }); await sleep(400);
  }
  leaderShots.push(shot);
}
const tabs = async (name) => { await lead.click('.p2-tab:has-text("' + name + '")'); await sleep(500); };
const MARK = new Set(['card', 'clock', 'question', 'workbook', 'vote']);
const seenKinds = new Set();
if (LEADER) { await lshot('A-before', { wide: true }); }
let part = -1;
for (let i = 0; i < 500; i++) {
  const lab = await label();
  if (!lab || /\[disabled\]/.test(lab)) { log('end: ' + lab); break; }
  if (LEADER && /^End Live presentation/.test(lab)) {
    await lshot('J-wrap', { wide: true });
    await lead.click('.p2-next'); await sleep(450);
    await lshot('J-wrap-armed');
    log('stopped before End now'); break;
  }
  await lead.click('.p2-next');
  await sleep(450);
  const m = /^(?:Start|Next): (.+)$/.exec(lab), at = m ? PARTS.findIndex((p) => p.title === m[1] || m[1].endsWith(': ' + p.title)) : -1;
  if (at >= 0) {
    part = at;
    if (LEADER) {
      const k = PARTS[at].kind + (PARTS[at].ask || '');
      if (!seenKinds.has(k) || at === 6) {
        seenKinds.add(k);
        await lshot(String(at + 1).padStart(2, '0') + '-' + PARTS[at].kind + (PARTS[at].ask ? '-' + PARTS[at].ask : ''), { wide: at === 1 || at === 6 });
        if (at === 6) { await tabs('Tools'); await lshot('D-tools', { wide: true }); await tabs('People'); await lshot('E-people'); await tabs('Session'); }
      }
    }
    await snap(String(at + 1).padStart(2, '0') + '-' + PARTS[at].kind + (PARTS[at].ask ? '-' + PARTS[at].ask : ''));
    log((at + 1) + ' ' + PARTS[at].title + '  (bar was: ' + lab + ')');
    if (at === 8) { await lead.screenshot({ path: join(OUT, 'leader-mid.png') }); const run = lead.locator('.pc-run-list').first(); await run.scrollIntoViewIfNeeded(); await run.screenshot({ path: join(OUT, 'leader-run-of-show.png') }); }
  }
}
await lead.screenshot({ path: join(OUT, 'leader-end.png') });
if (LEADER) {
  // Show the code: the button in the header, and what the projector lays over the part.
  await lead.click('.p2-code'); await sleep(500); h.W.flush(code); await sleep(700);
  await lshot('code-on');
  await proj.screenshot({ path: join(OUT, 'proj-code-1920.png') });
  await proj.setViewportSize({ width: 1280, height: 720 }); await sleep(500);
  await proj.screenshot({ path: join(OUT, 'proj-code-1280.png') });
  await proj.setViewportSize({ width: 1920, height: 1080 });
  await phone.screenshot({ path: join(OUT, 'phone-while-code-up.png') });
  await lead.click('.p2-code'); await sleep(400);
  async function leaderSheet(name, field, w, cols, scale) {
    const list = leaderShots.filter((x) => x[field]);
    const html = '<body style="margin:0;background:#888;display:grid;grid-template-columns:repeat(' + cols + ',' + Math.round(w * scale) + 'px);gap:4px">' +
      list.map((x) => '<figure style="margin:0;position:relative"><img style="width:' + Math.round(w * scale) + 'px;display:block" src="data:image/png;base64,' + readFileSync(x[field]).toString('base64') + '"><figcaption style="position:absolute;left:0;top:0;background:#000c;color:#fff;font:11px sans-serif;padding:1px 3px">' + x.tag + '</figcaption></figure>').join('') + '</body>';
    const p = await browser.newPage({ viewport: { width: Math.round((w * scale + 4) * cols), height: 400 } });
    await p.setContent(html); await p.screenshot({ path: join(OUT, name + '.png'), fullPage: true }); await p.close();
  }
  await leaderSheet('sheet-leader-390', 'a', 390, 5, 0.8);
  await leaderSheet('sheet-leader-768', 'b', 768, 3, 0.5);
}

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
