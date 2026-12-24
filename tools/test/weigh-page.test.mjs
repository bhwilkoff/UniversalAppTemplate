// The weighing page as a person meets it, at a Meet side panel's size (320 by
// 500) and framed by another origin, as Meet frames it: a mouse, a finger, the
// keyboard alone, less motion, and no WebGL. The physics has its own test
// (weigh.test.mjs). Uses the board's playwright-core and Chrome.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';
import { createRequire } from 'node:module';
import { closeChrome } from './close-chrome.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const { chromium } = createRequire(import.meta.url)('../board/node_modules/playwright-core');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
let server, browser, port;
const WAIT = { timeout: 20000 };

before(async () => {
  server = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/outer') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<!doctype html><body style="margin:0"><iframe src="http://localhost:' + port + '/practice/weigh/?light" style="border:0;width:320px;height:500px;display:block"></iframe>'); }
    let p = normalize(decodeURIComponent(u.pathname)); if (p.endsWith('/')) p += 'index.html';
    try { const b = await readFile(join(ROOT, p)); res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }); res.end(b); } catch { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, r)); port = server.address().port;
  // A CI computer has no GPU; Chrome then draws WebGL in software when told it may.
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader', ...(process.env.CI || process.env.WEIGH_SOFTWARE ? ['--disable-gpu'] : [])] });
});
after(async () => { server.close(); await closeChrome(browser); });

// Opens the page in a frame of another origin. Nothing but this server and the
// fonts may be asked for; every other address is kept for the test to refuse.
async function open(context = {}, init) {
  // The window is larger than the panel, as a call's is. In a window the exact
  // size of the frame, headless Chrome drops presses on the frame's last 90px.
  const c = await browser.newContext({ viewport: { width: 800, height: 700 }, ...context });
  if (init) await c.addInitScript(init);
  const page = await c.newPage(), wrong = [], refused = [], out = [];
  page.on('pageerror', (e) => wrong.push(e.message));
  page.on('console', (m) => { if (/^Permissions policy violation: The Clipboard API/.test(m.text())) refused.push(m.text()); else if (m.type() === 'error' || /Unknown|\[weigh\]/.test(m.text())) wrong.push(m.text()); });
  await page.route((u) => !['127.0.0.1', 'localhost'].includes(u.hostname), (r) => { const h = new URL(r.request().url()).hostname; if (!/^fonts\.(googleapis|gstatic)\.com$/.test(h)) out.push(r.request().url()); return r.fulfill({ status: 200, contentType: 'text/css', body: '' }); });
  await page.goto('http://127.0.0.1:' + port + '/outer');
  const f = await (await page.waitForSelector('iframe')).contentFrame();
  await f.waitForSelector('[data-add] button', WAIT);
  return { c, page, f, refused, done: async () => { assert.deepEqual(wrong, [], 'nothing went wrong'); assert.deepEqual(out, [], 'nothing was sent'); await c.close(); } };
}
const drawn = (f) => f.waitForSelector('.is-ready', { ...WAIT, state: 'attached' });
const rest = (f) => f.waitForFunction(() => window.__weigh.sim.resting() && !window.__weigh.state.running, null, WAIT);
// The kit ignores a press on a button that the last press drew, for a moment
// (panel-controls.js, rule 14), so a person's pace is kept here.
const settle = (f) => f.waitForTimeout(900);
// The block has reached the hand, however slowly this computer draws.
const there = (f, id, p) => f.waitForFunction(([i, q]) => { const b = window.__weigh.at(i); return Math.hypot(b.x - q.x, b.y - q.y) < 30; }, [id, p], WAIT);
const add = async (f, words) => { await f.fill('[data-reason]', words); await f.press('[data-reason]', 'Enter'); await settle(f); };
const at = (f) => f.$$eval('.weigh-at', (n) => n.map((x) => x.textContent));
const lean = (f) => f.textContent('[data-lean]');

test('a mouse carries a reason onto the scale and off it, and the list says so', async () => {
  const { page, f, done } = await open(); await drawn(f);
  await add(f, 'Two people asked for it'); await rest(f);
  assert.deepEqual(await at(f), ['Medium, off the scale']);
  const carry = async (from, to) => { await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps: 25 }); await there(f, 'r1', to); await page.mouse.up(); await rest(f); };
  const spot = (id) => f.evaluate((i) => window.__weigh.at(i), id);
  await f.evaluate(() => scrollTo(0, 0));
  const pan = await spot('pan-leave');
  await carry(await spot('r1'), { x: pan.x, y: pan.y - 45 });
  assert.deepEqual(await at(f), ['Medium, on Leave it out']); assert.equal(await lean(f), 'The scale leans toward Leave it out');
  await carry(await spot('r1'), { x: pan.x, y: (await spot('pan-leave')).y + 85 });
  assert.deepEqual(await at(f), ['Medium, off the scale']);
  await done();
});

test('a finger on a reason moves it, and a finger beside the scale scrolls the panel', async () => {
  const { page, f, c, done } = await open({ hasTouch: true, isMobile: true }); await drawn(f);
  for (const w of ['Two people asked for it', 'Everyone can already call']) await add(f, w);
  await rest(f); await f.evaluate(() => { document.activeElement.blur(); scrollTo(0, 0); });
  const cdp = await c.newCDPSession(page);
  const swipe = async (a, b, id) => {
    const send = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y }] : [] });
    await send('touchStart', a);
    for (let i = 1; i <= 20; i += 1) { await send('touchMove', { x: a.x + (b.x - a.x) * i / 20, y: a.y + (b.y - a.y) * i / 20 }); await page.waitForTimeout(16); }
    if (id) await there(f, id, b); await send('touchEnd'); await page.waitForTimeout(100);
  };
  const [r, pan] = await f.evaluate(() => [window.__weigh.at('r1'), window.__weigh.at('pan-build')]);
  await swipe(r, { x: pan.x, y: pan.y - 45 }, 'r1'); await rest(f);
  assert.equal((await at(f))[0], 'Medium, on Build it'); assert.equal(await f.evaluate(() => scrollY), 0, 'the panel held still');
  const top = await f.evaluate(() => { const b = document.querySelector('.weigh-canvas').getBoundingClientRect(); return { x: b.left + b.width / 2 + 90, y: b.top + 16 }; });
  await swipe({ x: top.x, y: top.y + 100 }, { x: top.x, y: top.y - 40 });
  assert.ok(await f.evaluate(() => scrollY) > 40, 'the panel scrolled');
  await done();
});

test('the keyboard alone does all of it, and each change is said', async () => {
  const { page, f, refused, done } = await open(); await drawn(f);
  const name = () => f.evaluate(() => { const a = document.activeElement; return a.getAttribute('aria-label') || a.textContent.trim() || a.id; });
  const tabTo = async (want) => { for (let i = 0; i < 40; i += 1) { if ((await name()).startsWith(want)) return; await page.keyboard.press('Tab'); } assert.fail('never reached ' + want); };
  await f.focus('[data-reason]'); await page.keyboard.type('Two people asked for it'); await page.keyboard.press('Enter');
  assert.equal(await f.evaluate(() => document.activeElement.id), 'weigh-reason', 'ready for the next one');
  await page.keyboard.type('Everyone can already call'); await page.keyboard.press('Enter'); await settle(f);
  await tabTo('Everyone'); await tabTo('Leave it out'); await page.keyboard.press('Space');
  await tabTo('Light'); await page.keyboard.press('Enter');
  assert.equal(await f.textContent('[data-said]'), 'Everyone can already call: Light, on Leave it out. The scale leans toward Leave it out');
  await f.focus('.weigh-reason summary'); await page.keyboard.press('Enter'); await tabTo('Build it'); await page.keyboard.press('Space');
  assert.equal(await f.textContent('[data-said]'), 'Two people asked for it: Medium, on Build it. The scale leans toward Build it');
  // What a keyboard is on is never under the balance that stays in view.
  await f.focus('#weigh-tips'); await page.waitForTimeout(100);
  assert.ok(await f.evaluate(() => document.activeElement.getBoundingClientRect().top >= document.querySelector('.weigh-scene').getBoundingClientRect().bottom - 1), 'the field is clear of the balance');
  await page.keyboard.type('The first one.');
  assert.equal(await f.getAttribute('.weigh-canvas', 'aria-hidden'), 'true');
  // The frame is refused the clipboard here, as a panel may be: the words are shown to take.
  await f.focus('[data-copy] button'); await page.keyboard.press('Enter'); await f.waitForSelector('[data-words]', { state: 'visible' });
  assert.match(await f.inputValue('[data-words]'), /Build it\n- Two people asked for it \(medium\)[\s\S]*What tips it: The first one\./);
  assert.ok(refused.length, 'the browser really refused');
  await f.waitForSelector('text=Not copied: copy the words below', WAIT);
  assert.equal(await f.evaluate(() => getSelection().toString().length > 20 || document.activeElement.selectionEnd > 20), true, 'and selected');
  await f.focus('#weigh-tips'); await page.keyboard.type(' Still.');
  assert.match(await f.inputValue('[data-words]'), /The first one\. Still\./, 'and they keep up with the page');
  // Clearing can be taken back.
  await f.focus('[data-clear] button'); await page.keyboard.press('Enter'); assert.deepEqual(await at(f), []); await settle(f);
  assert.equal(await name(), 'Put it back as it was'); await page.keyboard.press('Enter');
  assert.deepEqual(await at(f), ['Medium, on Build it', 'Light, on Leave it out']);
  assert.ok(!(await f.textContent('[data-copy]')).includes('below'), 'no line points at words that are gone');
  // Closing the panel loses nothing: it is all there when it opens again.
  await page.reload(); const again = await (await page.waitForSelector('iframe')).contentFrame(); await drawn(again); await rest(again);
  assert.deepEqual(await at(again), ['Medium, on Build it', 'Light, on Leave it out']); assert.equal(await again.inputValue('#weigh-tips'), 'The first one. Still.');
  await done();
});

test('one filled button in view, controls a finger can hit, and nothing sideways', async () => {
  const { page, f, done } = await open(); await drawn(f);
  const filled = () => f.$$eval('.btn-primary', (n) => n.filter((x) => x.offsetParent).map((x) => x.textContent));
  assert.deepEqual(await filled(), ['Add']);
  await add(f, 'Two people asked for it'); await f.click('text="Build it"'); await add(f, 'Everyone can already call'); await f.click('.weigh-reason[open] >> text="Leave it out"');
  await f.waitForSelector('[data-after]', { ...WAIT, state: 'visible' });
  assert.deepEqual(await filled(), ['Copy your words']);
  const small = await f.$$eval('main button, main summary, main input:not([type="checkbox"]), main textarea, .weigh-sound', (n) => n.filter((x) => x.offsetParent && x.getBoundingClientRect().height < 36).map((x) => x.textContent + ' ' + x.getBoundingClientRect().height));
  assert.deepEqual(small, []);
  assert.equal(await f.evaluate(() => document.documentElement.scrollWidth), 320);
  // The widest panel is still short: the balance leaves half of it for the list.
  await page.evaluate(() => { document.querySelector('iframe').style.width = '480px'; }); await f.waitForFunction(() => innerWidth === 480);
  assert.ok(await f.evaluate(() => document.querySelector('.weigh-scene').offsetHeight <= innerHeight / 2 + 1));
  await done();
});

test('with less motion a reason is simply there: placed at rest, no frames run', async () => {
  const { f, done } = await open({ reducedMotion: 'reduce' }); await drawn(f);
  await add(f, 'Two people asked for it'); await f.click('text="Build it"');
  const s = await f.evaluate(() => ({ running: window.__weigh.state.running, rest: window.__weigh.sim.resting(), angle: window.__weigh.sim.angle }));
  assert.equal(s.running, false); assert.equal(s.rest, true); assert.ok(s.angle > 0.05, 'already leaning at ' + s.angle);
  await done();
});

test('with no WebGL the list still weighs, and the lean is written out', async () => {
  const { f, done } = await open({}, () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return /webgl/.test(k) ? null : g.call(this, k, ...a); }; });
  await add(f, 'Two people asked for it'); await f.click('text="Build it"');
  await f.waitForSelector('[data-scene]', { state: 'hidden' });
  assert.ok(await f.isVisible('[data-lean]')); assert.equal(await lean(f), 'The scale leans toward Build it');
  assert.ok(await f.$eval('[data-lean]', (x) => x.getBoundingClientRect().width > 100), 'shown, not only for a screen reader');
  await done();
});

test('it is quiet until asked, then a landing sounds; and at rest nothing runs', async () => {
  const { f, done } = await open({}, () => { window.made = 0; const o = AudioContext.prototype.createOscillator; AudioContext.prototype.createOscillator = function () { window.made += 1; return o.call(this); }; });
  await drawn(f); await add(f, 'Two people asked for it'); await f.click('text="Build it"'); await rest(f);
  assert.equal(await f.evaluate(() => window.made), 0, 'silent by default');
  await f.check('[data-sound]'); await f.click('text="Off"'); await rest(f); await f.click('text="Build it"'); await rest(f);
  assert.ok(await f.evaluate(() => window.made) > 0, 'heard it land');
  await f.uncheck('[data-sound]'); const n = await f.evaluate(() => window.made); await f.click('text="Off"'); await rest(f);
  assert.equal(await f.evaluate(() => window.made), n);
  await done();
});
