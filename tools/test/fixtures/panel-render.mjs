#!/usr/bin/env node
// The leader's panel as a picture, offline, at Meet's panel size (360 by
// 640): the real scripts in headless Chrome, with nothing leaving the
// machine. Two panels:
//
//   room:<scene>    an open room's host (panel-render.html, a stand-in relay
//                   on the real tools/rooms/room-logic.js)
//   cohort:<scene>  a cohort's leader (the real addon/index.html, framed by
//                   another origin as Meet frames it, with fake-hub.js in
//                   place of Supabase and Meet's SDK)
//
//   node tools/test/fixtures/panel-render.mjs --out research/sessions-loop/H-after \
//     cohort:slides cohort:question cohort:rooms cohort:closed room:slides
//
// Each scene writes <panel>-<scene>.png (and -full.png, the whole Session
// tab scrolled), and prints what the page logged.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
const OUT = opt('--out', join(tmpdir(), 'hs-panel-render'));
const PROBE_FILE = opt('--probe', '');
const PROBE = PROBE_FILE ? readFileSync(PROBE_FILE, 'utf8') : '';
const DARK =(() => { const i = args.indexOf('--dark'); if (i < 0) return false; args.splice(i, 1); return true; })();
const SCENES = args.length ? args : ['room:slides'];
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2', '.webp': 'image/webp' };

// addon/index.html, with Supabase and Meet's SDK swapped for the stand-in.
function addonPage() {
  let html = readFileSync(join(ROOT, 'addon/index.html'), 'utf8');
  html = html.replace(/<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase[^>]*><\/script>/, '<script src="/tools/test/fixtures/fake-hub.js"></script>');
  html = html.replace(/<script src="https:\/\/www\.gstatic\.com\/meetjs[^>]*><\/script>/, '');
  html = html.replace(/<script src="\/assets\/addon-config\.js"[^>]*><\/script>/, '');
  html = html.replace(/<script src="\/assets\/hub-config\.js[^"]*"[^>]*><\/script>/, '');
  html = html.replace(/<link href="https:\/\/fonts[^>]*>/g, '');
  return html;
}
function serve() {
  const srv = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/outer') {
      const inner = 'http://localhost:' + srv.address().port + '/addon/' + u.search;
      res.writeHead(200, { 'content-type': 'text/html' });
      return res.end('<!doctype html><html' + (DARK ? ' style="color-scheme:dark"' : '') + '><body style="margin:0"><iframe src="' + inner.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;') + '" style="border:0;width:360px;height:640px;display:block"></iframe></body></html>');
    }
    if (u.pathname === '/addon/' || u.pathname === '/addon/index.html') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(addonPage()); }
    let p = join(ROOT, decodeURIComponent(u.pathname));
    if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
    if (!p.startsWith(ROOT) || !existsSync(p)) { res.writeHead(404); return res.end('no'); }
    res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(readFileSync(p));
  });
  return new Promise((r) => srv.listen(0, () => r(srv)));
}
async function chrome() {
  const dir = mkdtempSync(join(tmpdir(), 'hs-chrome-'));
  const proc = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const ws = await new Promise((res, rej) => {
    let buf = '';
    proc.stderr.on('data', (d) => { buf += d; const m = /DevTools listening on (ws:\S+)/.exec(buf); if (m) res(m[1]); });
    proc.on('exit', () => rej(new Error('Chrome exited before it was ready.')));
  });
  return { ws, async close() { const gone = new Promise((r) => proc.once('exit', r)); proc.kill(); await gone; rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); } };
}
function cdp(url) {
  const sock = new WebSocket(url);
  let id = 0; const wait = new Map(); const listeners = [];
  sock.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && wait.has(m.id)) { const w = wait.get(m.id); wait.delete(m.id); m.error ? w.rej(new Error(m.error.message)) : w.res(m.result); }
    else listeners.forEach((l) => l(m));
  };
  return new Promise((res) => sock.onopen = () => res({
    send(method, params = {}, sessionId) { const n = ++id; sock.send(JSON.stringify({ id: n, method, params, sessionId })); return new Promise((r, j) => wait.set(n, { res: r, rej: j })); },
    on(fn) { listeners.push(fn); }, close() { sock.close(); }
  }));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  mkdirSync(OUT, { recursive: true });
  const srv = await serve(), port = srv.address().port;
  const c = await chrome(), b = await cdp(c.ws);
  for (const spec of SCENES) {
    // cohort:question:learner draws the learner's panel of the same moment.
    const [panel, scene, role] = spec.split(':');
    const { targetId } = await b.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await b.send('Target.attachToTarget', { targetId, flatten: true });
    const s = (m, p) => b.send(m, p, sessionId);
    const logs = [];
    b.on((m) => {
      if (m.method === 'Runtime.consoleAPICalled') logs.push(m.params.type + ': ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
      if (m.method === 'Runtime.exceptionThrown') logs.push('exception: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
    });
    await s('Runtime.enable'); await s('Page.enable'); await s('Network.enable');
    // Nothing leaves the machine: every address but this server's is refused.
    await s('Network.setBlockedURLs', { urls: ['https://*', 'wss://*'] });
    await s('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
    // The cohort's panel is another origin's frame, so its own target.
    let inner = null;
    b.on((m) => { if (m.method === 'Target.attachedToTarget') { if (m.params.targetInfo.type === 'iframe') inner = m.params.sessionId; b.send('Runtime.enable', {}, m.params.sessionId).catch(() => {}); } });
    const inPanel = (expression) => (panel === 'room' ? s('Runtime.evaluate', { expression, returnByValue: true }) : inner ? b.send('Runtime.evaluate', { expression, returnByValue: true }, inner) : Promise.resolve({ result: {} }));
    await s('Emulation.setDeviceMetricsOverride', { width: 360, height: 640, deviceScaleFactor: 2, mobile: false });
    if (DARK) await s('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
    const url = panel === 'room' ? `http://127.0.0.1:${port}/tools/test/fixtures/panel-render.html?scene=${scene}`
      : `http://127.0.0.1:${port}/outer?scene=${scene}${role === 'see' ? '&see=1' : role ? '&role=' + role : ''}`;
    await s('Page.navigate', { url });
    // Wait for the scene to say it is ready (the cohort's is inside the frame).
    let ready = false;
    for (let i = 0; i < 80 && !ready; i++) {
      await sleep(250);
      const r = await inPanel("document.documentElement.getAttribute('data-ready')");
      ready = r.result && r.result.value === '1';
    }
    await sleep(500);
    // --probe file.js: what an expression finds in the panel, printed.
    if (PROBE) {
      const v = await inPanel(PROBE);
      console.log('probe:', JSON.stringify(v.result.value ?? v.result.description));
    }
    const name = `${panel}-${scene}${role ? '-' + role : ''}${DARK ? '-dark' : ''}`;
    const shot = await s('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(OUT, name + '.png'), Buffer.from(shot.data, 'base64'));
    // The whole Session tab, unscrolled: the panel made as tall as its body.
    const H = 2400;
    await s('Emulation.setDeviceMetricsOverride', { width: 360, height: H, deviceScaleFactor: 1, mobile: false });
    if (panel !== 'room') await s('Runtime.evaluate', { expression: `document.querySelector('iframe').style.height='${H}px'` });
    await sleep(600);
    const tall = await s('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(OUT, name + '-full.png'), Buffer.from(tall.data, 'base64'));
    console.log(name + (ready ? '' : ' (not ready)'));
    logs.filter((l) => !/^(log|debug): \[/.test(l)).slice(0, 25).forEach((l) => console.log('  ' + l));
    await b.send('Target.closeTarget', { targetId });
  }
  b.close(); await c.close(); srv.close();
}
main().catch((e) => { console.error(e); process.exit(1); });
