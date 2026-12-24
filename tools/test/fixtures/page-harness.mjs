// The site's real pages in one headless Chrome, served from this checkout,
// with fake-site.js in place of Supabase. Nothing leaves the machine except
// the two public libraries from cdnjs and the fonts. open(root) -> a page
// with go(path, { scene, width, height, fail, keep, wait }), js(), click(),
// key(), shot(), and close().
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname, dirname } from 'node:path';
const H = dirname(new URL(import.meta.url).pathname);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webp': 'image/webp' };
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
export async function open(ROOT, { docs = {} } = {}) {
  const srv = createServer((req, res) => {
    const u = new URL(req.url, 'http://x'); let p = join(ROOT, decodeURIComponent(u.pathname));
    if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
    if (!existsSync(p)) { res.writeHead(404); return res.end('no'); }
    res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }); res.end(readFileSync(p));
  });
  await new Promise((r) => srv.listen(0, r));
  const base = 'http://localhost:' + srv.address().port;
  const dir = mkdtempSync(join(tmpdir(), 'hs-chrome-'));
  const proc = spawn(CHROME, [...(process.env.CI ? ['--no-sandbox'] : []), '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const wsUrl = await new Promise((res, rej) => { let b = ''; const t = setTimeout(() => rej(new Error('no chrome')), 30000); proc.stderr.on('data', (d) => { b += d; const m = /DevTools listening on (ws:\S+)/.exec(b); if (m) { clearTimeout(t); res(m[1]); } }); });
  const sock = new WebSocket(wsUrl); await new Promise((r) => sock.onopen = r);
  let id = 0; const wait = new Map(); let sid, loaded; const errors = [];
  const send = (method, params = {}, s = sid) => { const n = ++id; sock.send(JSON.stringify({ id: n, method, params, sessionId: s })); return new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('timeout ' + method)), 20000); wait.set(n, { res: (v) => { clearTimeout(t); res(v); }, rej: (e) => { clearTimeout(t); rej(e); } }); }); };
  sock.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && wait.has(m.id)) { const w = wait.get(m.id); wait.delete(m.id); m.error ? w.rej(new Error(m.error.message)) : w.res(m.result); return; }
    if (m.method === 'Page.loadEventFired' && loaded) loaded();
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Fetch.requestPaused') route(m.params).catch(() => {});
  };
  async function route(p) {
    const url = p.request.url, id = p.requestId;
    const give = (body, type) => send('Fetch.fulfillRequest', { requestId: id, responseCode: 200, responseHeaders: [{ name: 'content-type', value: type }, { name: 'access-control-allow-origin', value: '*' }], body: Buffer.from(body).toString('base64') });
    if (url.startsWith(base) || url.startsWith('https://cdnjs.cloudflare.com/') || url.startsWith('https://fonts.')) return send('Fetch.continueRequest', { requestId: id });
    if (url.includes('supabase-js')) return give(readFileSync(join(H, 'fake-site.js')), 'text/javascript');
    if (url.startsWith('https://accounts.google.com/gsi/client')) return give("window.google={accounts:{id:{initialize(o){window.__gcb=o.callback},prompt(){},renderButton(el){window.__gcbEl=el;el.innerHTML='<button class=\"btn-secondary\" type=\"button\">Sign in with Google</button>'}}}}", 'text/javascript');
    const raw = /raw\.githubusercontent\.com\/bhwilkoff\/UniversalAppTemplate\/main\/([^?]+)/.exec(url);
    if (raw && docs[raw[1]] != null) return give(docs[raw[1]], 'text/plain');
    return send('Fetch.failRequest', { requestId: id, errorReason: 'BlockedByClient' });
  }
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' }, undefined);
  sid = (await send('Target.attachToTarget', { targetId, flatten: true }, undefined)).sessionId;
  await send('Page.enable'); await send('Runtime.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  let script = null;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const api = {
    errors, sleep,
    async go(path, { scene = 'out', width = 375, height = 812, fail = false, keep = false, init = '', wait: w = 1500 } = {}) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await send('Page.navigate', { url: 'about:blank' });
      if (script) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: script });
      script = (await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__SCENE=${JSON.stringify(scene)};window.__FAIL=${fail};try{if(location.protocol==='http:'){if(!${keep})sessionStorage.clear();localStorage.clear();}}catch(e){};${init}
try{if(location.protocol==='http:'){if(window.__SCENE!=='out')localStorage.setItem('sb-bifrieqzkihuxfzttgvd-auth-token',JSON.stringify({user:{id:'u-me',user_metadata:{full_name:'Sam Rivera'}},expires_at:Math.floor(Date.now()/1000)+3600}));}}catch(e){}` })).identifier;
      const p = new Promise((r) => loaded = r);
      await send('Page.navigate', { url: base + path }); await Promise.race([p, sleep(10000)]); await sleep(w);
    },
    async js(expr) { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; },
    async key(key, code, vk) { await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk }); },
    async click(x, y) { for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); },
    async shot(file, full = false) { mkdirSync(dirname(file), { recursive: true }); const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: full }); writeFileSync(file, Buffer.from(r.data, 'base64')); },
    async close() { sock.close(); const gone = new Promise((r) => proc.once('exit', r)); proc.kill(); const hard = setTimeout(() => proc.kill('SIGKILL'), 5000); await gone; clearTimeout(hard); rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); srv.close(); srv.closeAllConnections(); }
  };
  return api;
}
