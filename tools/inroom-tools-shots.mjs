// Pictures of the leader's tools in a Live presentation, on real pages in headless Chrome against the
// rooms Worker in node: the controls at 390 by 844, a phone, and the projector, for Turn to your neighbor,
// Table groups (refused with nobody here, then made, before the start), and Photo to the board.
//   node tools/inroom-tools-shots.mjs            (writes to $OUT or $TMPDIR/inroom-tools)
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { inRoom, chromium, sleep } from './inroom-shots.mjs';
import { keyPair } from './test/fixtures/rooms-worker-harness.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const Merge = require(join(ROOT, 'assets/session-merge.js'));
const OUT = process.env.OUT || join(process.env.TMPDIR || '/tmp', 'inroom-tools');
const ORIGIN = 'https://humanshaped.org';
const SESSION = Merge.planOf(JSON.parse(readFileSync(join(ROOT, 'tools/test/fixtures/all-parts-plan.json'), 'utf8')));
mkdirSync(OUT, { recursive: true });

const h = await inRoom();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const code = 'tls-aacd-xyz';
const { key, keyHash } = await keyPair();
const ready = await (await h.W.readyPost(code, { session: SESSION, keyHash, inperson: true })).json();
const short = ready.short;
const log = (m) => console.log(m);
async function page(w, hh, url, init, arg) {
  const ctx = await browser.newContext({ viewport: { width: w, height: hh }, deviceScaleFactor: 1, hasTouch: w < 500, isMobile: w < 500, colorScheme: 'light' });
  await h.bridge(ctx);
  if (init) await ctx.addInitScript(init, arg);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => log('  page error: ' + e.message));
  await p.goto(ORIGIN + url);
  return p;
}
const lead = await page(390, 844, '/room/?' + short + '&in=room#lead=' + key);
const proj = await page(1920, 1080, '/stage/?' + short);
await sleep(2500);
const tab = async (n) => { await lead.click('.p2-tab:has-text("' + n + '")'); await sleep(500); };
const shot = async (p, name) => { h.W.flush(code); await sleep(600); await p.screenshot({ path: join(OUT, name + '.png') }); log('wrote ' + name); };
const press = async (n) => { await lead.getByRole('button', { name: n, exact: true }).first().click(); await sleep(700); };

await tab('Tools');
await shot(lead, '1-tools-neighbor-one-field');
await press('Make groups');
await shot(lead, '2-groups-refused-with-nobody-here');
const phones = [];
for (const n of ['Ana', 'Bo', 'Cy']) phones.push(await page(390, 844, '/room/?' + short + '&in=room', (nm) => { try { localStorage.setItem('hs-room-name', nm); } catch (e) {} }, n));
await sleep(2500);
await press('Make groups');
await shot(lead, '3-tools-groups-running-with-end');
await tab('Session');
await shot(lead, '4-session-before-start-groups-row');
await shot(phones[0], '5-phone-group');
await shot(proj, '6-projector-groups');
await lead.click('.p2-next'); await sleep(800);
await lead.click('.p2-next'); await sleep(800);
await shot(lead, '7-session-next-did-not-change-projector');
await tab('Tools');
await press('End table groups');
await lead.fill('#live-photo-prompt', 'Your table poster');
await press('Ask for photos');
await shot(lead, '8-tools-photos-running');
await shot(phones[0], '9-phone-take-a-photo');
const jpg = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64');
await phones[0].setInputFiles('.room-photo-pick input', { name: 'p.jpg', mimeType: 'image/jpeg', buffer: jpg });
await sleep(1500);
await tab('Session');
await shot(lead, '10-session-photos-grid');
await browser.close();
log('done: ' + OUT);
process.exit(0);
