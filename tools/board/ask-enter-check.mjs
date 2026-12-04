// Return in the leader's Ask a question form (ADDON-DESIGN.md, "Return in
// Ask a question"), in real Chrome: QuestionView.fields in a form built the
// way the panel builds it (addon/index.html, [data-ask]; assets/addon.js). Chrome sends a form
// when Return is pressed on a closed menu, which is how a real call on
// December 4, 2026 asked a question while the leader was typing the start of
// an answer type's name. Uses this folder's stand-in only to serve the site.
//
//   cd tools/board && npm ci && node ask-enter-check.mjs
import { browser, server, origin, check, results } from './stand-in.mjs';

const page = await (await browser.newContext({ viewport: { width: 420, height: 900 } })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.route(origin + '/__ask', (route) => route.fulfill({ contentType: 'text/html', body: `<!doctype html><meta charset="utf-8">
<form data-ask><div data-ask-fields></div>
<label><input type="checkbox" data-ask-tally> Show everyone the results as answers come in</label>
<label><input type="checkbox" data-ask-after> Each person sees the answers after answering</label>
<button type="submit">Ask everyone</button></form>
<script src="/assets/live-lib.js"></script><script src="/assets/question-view.js"></script>
<script>
  window.sent = 0;
  var f = QuestionView.fields({ bank: [{ id: 'b1', kind: 'short', prompt: 'A banked question' }] });
  document.querySelector('[data-ask-fields]').appendChild(f.el);
  QuestionView.noEnterSend(document.querySelector('[data-ask]'));
  document.querySelector('[data-ask]').addEventListener('submit', function (ev) { ev.preventDefault(); window.sent++; });
</script>` }));
await page.goto(origin + '/__ask');
const sent = () => page.evaluate(() => window.sent);

await page.fill('textarea[name="prompt"]', 'Which feature stays?');
await page.focus('select[name="kind"]');
await page.keyboard.type('Pu');
await page.keyboard.press('Enter');
await page.waitForTimeout(200);
check('Return on the answer type, after typing the start of a name, does not ask', await sent() === 0);
check('the typed letters still choose the type', await page.$eval('select[name="kind"]', (s) => s.value) === 'rank');

for (const sel of ['select[name="dots"]', 'select:not([name])', '[data-ask-tally]']) {
  const was = await sent();
  await page.evaluate((s) => { const e = document.querySelector(s); e.closest('label').hidden = false; let p = e.parentElement; while (p) { p.hidden = false; p = p.parentElement; } }, sel);
  await page.focus(sel);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  check('Return on ' + sel + ' does not ask', await sent() === was);
}

let was = await sent();
await page.focus('textarea[name="prompt"]');
await page.keyboard.press('Enter');
check('Return in the question’s words is a new line, not a send', await sent() === was && /\n/.test(await page.inputValue('textarea[name="prompt"]')));

was = await sent();
await page.click('button[type="submit"]');
check('Ask everyone still asks', await sent() === was + 1);

check('no page threw an error', !errors.length || (console.log(errors), false));
await browser.close(); server.close();
const failed = results.filter((r) => !r[1]);
console.log(`\n${results.length - failed.length} of ${results.length} passed`);
process.exit(failed.length ? 1 : 0);
