// The layout check compares a page dragged to a width with the same page
// loaded at that width. These run the real check (headless Chrome) on small
// made-up pages: a difference that is only timing must not be reported, and
// layout fixed by script at load still must be.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const CHECK = fileURLToPath(new URL('../responsive/check.mjs', import.meta.url));
const PICTURE = readFileSync(new URL('../../assets/apps/ear-drama-1.webp', import.meta.url));

async function check(body) {
  const server = createServer((req, res) => {
    if (req.url === '/picture.webp') { res.writeHead(200, { 'Content-Type': 'image/webp' }); return res.end(PICTURE); }
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(`<!doctype html><meta name="viewport" content="width=device-width"><body style="margin:0">${body}`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const args = [CHECK, '--base', `http://127.0.0.1:${server.address().port}`, '--only', '/terms/', '--wait', '900'];
  if (process.env.CHROME) args.push('--chrome', process.env.CHROME);
  try {
    return await new Promise((res) => execFile(process.execPath, args, { timeout: 120000 },
      (err, stdout, stderr) => res({ code: err ? err.code : 0, out: stdout + stderr })));
  } finally { server.closeAllConnections(); server.close(); }
}

// On a phone the picture is far below the screen, so a fresh load has not
// fetched it yet, while a window dragged narrower already has.
test('a lazy picture that has not loaded yet is not a layout difference', async () => {
  const r = await check(`<style>@media (max-width: 400px) { #gap { height: 9000px } }</style>
    <div id="gap"></div>
    <div style="aspect-ratio:2/1;overflow:hidden"><img loading="lazy" alt="" src="/picture.webp" style="width:30%;height:auto"></div>`);
  assert.equal(r.code, 0, r.out);
});

// "5 minutes ago" becomes "6 minutes ago" between one load and the next, and
// the column beside it gives up the room.
test('words that follow the clock are not a layout difference', async () => {
  const r = await check(`<div style="display:grid;grid-template-columns:1fr auto"><span>A line of work</span><span id="when"></span></div>
    <script>document.getElementById('when').textContent = 'x'.repeat(1 + Math.floor(Date.now() / 1000) % 20);</script>`);
  assert.equal(r.code, 0, r.out);
});

test('a width fixed by script at load is still reported', async () => {
  const r = await check(`<div id="box">fixed</div>
    <script>document.getElementById('box').style.width = Math.round(innerWidth / 2) + (Date() && 'px');</script>`);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /resized differs from fresh/);
});
