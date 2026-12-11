// Zoom's large stage beside the panel keeps its reaction strip (December 11, 2026,
// a real Zoom call showed none): the stage page loaded as the Zoom panel loads it
// (?inpanel=1&zoom=1, same-origin parent) must show its emoji row at the foot.
//   cd tools/board && node zoom-strip-check.mjs
import { browser, origin, server } from './stand-in.mjs';
const ctx = await browser.newContext({ viewport: { width: 1000, height: 640 } });
const page = await ctx.newPage();
const errs = []; page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
await page.route('**/*', (r) => { const u = r.request().url(); if (u.startsWith(origin) || u.startsWith('data:')) r.continue(); else r.abort(); });
await page.goto(origin + '/404-none'); await page.evaluate((o) => { document.body.innerHTML = '<iframe id=f src="' + o + '/addon/stage/?inpanel=1&zoom=1" style="width:700px;height:520px;border:0"></iframe>'; }, origin);
await page.waitForTimeout(2500);
const f = page.frames().find((x) => x.url().includes('/addon/stage/'));
const info = await f.evaluate(() => {
  const bar = document.querySelector('[data-stage-reacts]');
  const cs = bar ? getComputedStyle(bar) : null;
  const r = bar ? bar.getBoundingClientRect() : null;
  return { err: (document.querySelector('[data-error-text]')||{}).textContent, vis: [...document.querySelectorAll('.stage-state')].filter(s=>!s.hidden).map(s=>s.dataset.state), cfg: window.MEET_ADDON ? Object.keys(window.MEET_ADDON) : null, html: document.documentElement.className, kids: bar ? bar.childElementCount : -1, display: cs && cs.display, opacity: cs && cs.opacity, rect: r && [r.x, r.y, r.width, r.height].map(Math.round), vh: innerHeight, zoomFlag: /zoom=1/.test(location.search) };
});
console.log(JSON.stringify(info), errs.join(' | '));
await page.screenshot({ path: '/tmp/zoom-strip.png' });
await browser.close(); server.close();
const ok = info.kids >= 8 && info.display !== 'none' && info.rect && info.rect[2] > 100 && info.rect[1] > 300;
console.log(ok ? 'PASS the Zoom stage shows its reaction strip' : 'FAIL the Zoom stage hides its reaction strip');
process.exit(ok ? 0 : 1);

