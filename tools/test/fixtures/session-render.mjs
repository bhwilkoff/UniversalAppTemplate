#!/usr/bin/env node
// /session/ as a picture, offline: the real page and scripts in headless
// Chrome, with fake-hub.js (?fake=session) in place of Supabase, at 390 and
// 1280 wide, light and dark, for a leader and a learner
// (research/cohorts/SESSION-PAGE-DESIGN.md, Tests). Nothing leaves the machine.
//
//   node tools/test/fixtures/session-render.mjs --out /tmp/session-shots
//   node tools/test/fixtures/session-render.mjs --out /tmp/x --only leader-poll3-parts5-390-dark
//
// Thirty-two pictures (role x poll x parts x width x theme), and the checks the
// design names, inside `.session-page`: nothing lighter than the page in the
// dark theme (stage pictures excepted), text at 4.5 to 1, controls at 44 by
// 44, one filled button in view, and no sideways scroll. Exits 1 on a failure.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
const OUT = opt('--out', join(tmpdir(), 'hs-session-render'));
const ONLY = opt('--only', '');
const EXTRA = opt('--extra', '') === '1';
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2', '.webp': 'image/webp' };

function sessionPage() {
  let html = readFileSync(join(ROOT, 'session/index.html'), 'utf8');
  html = html.replace(/<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase[^>]*><\/script>/, '<script src="/tools/test/fixtures/fake-hub.js"></script>');
  html = html.replace(/<script src="\/assets\/hub-config\.js[^"]*"[^>]*><\/script>/, '');
  html = html.replace(/<link href="https:\/\/fonts[^>]*>/g, '');
  return html;
}
function serve() {
  const srv = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/session/' || u.pathname === '/session/index.html') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(sessionPage()); }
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

// What the design says a picture must not do, asked of the page itself.
const CHECK = `(${function () {
  var root = document.querySelector('.session-page'), out = [], dark = document.documentElement.getAttribute('data-theme') === 'dark';
  var cv = document.createElement('canvas'); cv.width = cv.height = 1; var cx = cv.getContext('2d', { willReadFrequently: true });
  function rgba(c) { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); var d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; }
  function lum(c) { var f = function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); }
  function bg(el) {
    var layers = [];
    for (var e = el; e; e = e.parentElement) { var c = rgba(getComputedStyle(e).backgroundColor); if (c[3] > 0) layers.push(c); if (c[3] >= 0.99) break; }
    var base = [255, 255, 255];
    if (!layers.length || layers[layers.length - 1][3] < 0.99) { var b = rgba(getComputedStyle(document.body).backgroundColor); base = b[3] > 0 ? b.slice(0, 3) : (dark ? [19, 25, 22] : [255, 255, 255]); }
    for (var i = layers.length - 1; i >= 0; i--) { var l = layers[i]; base = [0, 1, 2].map(function (k) { return l[k] * l[3] + base[k] * (1 - l[3]); }); }
    return base;
  }
  function ratio(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  function name(e) { return e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).join('.') : '') + (e.textContent ? ' "' + e.textContent.trim().slice(0, 30) + '"' : ''); }
  function visible(e) { var r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false; for (var n = e; n && n !== document.body; n = n.parentElement) { var s = getComputedStyle(n); if (s.display === 'none' || s.visibility === 'hidden') return false; } return true; }
  var page = bg(document.body), pageLum = lum(page);
  var stage = '.part-pic, .stage-preview, .slide-thumb, .slide-stage, .stage-slide, .studio, .slide-studio, dialog:not([open])';
  root.querySelectorAll('*').forEach(function (e) {
    if (!visible(e)) return;
    var r = e.getBoundingClientRect();
    if (dark && r.width > 40 && r.height > 40 && !e.closest(stage)) {
      var c = rgba(getComputedStyle(e).backgroundColor);
      if (c[3] > 0.5 && lum(c) - pageLum > 0.4 && !e.closest('.btn-primary')) out.push('light surface in the dark theme: ' + name(e));
    }
    var own = Array.prototype.some.call(e.childNodes, function (n) { return n.nodeType === 3 && n.textContent.trim(); });
    if (own && !e.closest('dialog:not([open])')) {
      var cs = getComputedStyle(e), fg = rgba(cs.color), back = bg(e);
      if (fg[3] < 1) fg = [0, 1, 2].map(function (k) { return fg[k] * fg[3] + back[k] * (1 - fg[3]); });
      var size = parseFloat(cs.fontSize), big = size >= 24 || (size >= 18.66 && parseInt(cs.fontWeight, 10) >= 700);
      var rt = ratio(fg, back);
      if (rt < (big ? 3 : 4.5) && !e.closest(stage)) out.push('contrast ' + rt.toFixed(2) + ' (' + e.tagName.toLowerCase() + '): ' + name(e));
    }
  });
  root.querySelectorAll('button, a.btn-primary, a.btn-secondary, a.btn-danger, summary, select, .run-link').forEach(function (e) {
    if (!visible(e) || e.closest('dialog:not([open])')) return;
    var r = e.getBoundingClientRect();
    if (r.width < 43.5 || r.height < 43.5) out.push('small target ' + Math.round(r.width) + 'x' + Math.round(r.height) + ': ' + name(e));
  });
  var prim = Array.prototype.filter.call(root.querySelectorAll('.btn-primary'), function (e) { var r = e.getBoundingClientRect(); return visible(e) && r.bottom > 0 && r.top < innerHeight && !e.closest('dialog:not([open])'); });
  if (prim.length > 1) out.push(prim.length + ' filled buttons in view: ' + prim.map(name).join(' | '));
  if (document.documentElement.scrollWidth > innerWidth + 1) out.push('sideways scroll: ' + document.documentElement.scrollWidth + ' > ' + innerWidth);
  return JSON.stringify(out);
}})()`;

function specs() {
  const list = [];
  for (const role of ['leader', 'learner']) for (const poll of ['poll0', 'poll3']) for (const parts of ['parts0', 'parts5']) for (const w of [390, 1280]) for (const theme of ['light', 'dark']) list.push({ role, poll, parts, w, theme });
  if (EXTRA) {
    for (const role of ['leader', 'learner']) for (const w of [390, 1280]) for (const theme of ['light', 'dark']) { list.push({ role, poll: 'nopoll', parts: 'parts5', w, theme }); list.push({ role, poll: 'dated', parts: 'parts5', w, theme }); }
  }
  list.forEach((s) => { s.name = [s.role, s.poll, s.parts, s.w, s.theme].join('-'); });
  return ONLY ? list.filter((s) => s.name === ONLY || s.name.startsWith(ONLY)) : list;
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const srv = await serve(), port = srv.address().port;
  const c = await chrome(), b = await cdp(c.ws);
  let failed = 0;
  for (const sp of specs()) {
    const { targetId } = await b.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await b.send('Target.attachToTarget', { targetId, flatten: true });
    const s = (m, p) => b.send(m, p, sessionId);
    const logs = [];
    b.on((m) => {
      if (m.sessionId !== sessionId) return;
      if (m.method === 'Runtime.exceptionThrown') logs.push('exception: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
    });
    await s('Runtime.enable'); await s('Page.enable'); await s('Network.enable');
    await s('Network.setBlockedURLs', { urls: ['https://*', 'wss://*'] });
    await s('Emulation.setDeviceMetricsOverride', { width: sp.w, height: 900, deviceScaleFactor: 1, mobile: false });
    const poll = sp.poll === 'poll0' ? '0' : sp.poll === 'poll3' ? '3' : 'none';
    const q = `c=nosilos-minerva-university&s=1&fake=session&role=${sp.role}&poll=${poll}&parts=${sp.parts === 'parts5' ? 5 : 0}${sp.poll === 'dated' ? '&dated=1' : ''}&${sp.theme}`;
    await s('Page.navigate', { url: `http://127.0.0.1:${port}/session/?${q}` });
    let ready = false;
    for (let i = 0; i < 60 && !ready; i++) {
      await sleep(250);
      const r = await s('Runtime.evaluate', { expression: "(function(){var r=document.querySelector('[data-state=\"ready\"]');return !!r&&!r.hidden})()", returnByValue: true });
      ready = r.result && r.result.value === true;
    }
    await sleep(700);
    const tab = process.env.TAB || '';
    if (tab) { await s('Runtime.evaluate', { expression: `(function(){var t=[].slice.call(document.querySelectorAll('[data-views] button, [data-views] a')).filter(function(x){return x.textContent.trim().toLowerCase().indexOf(${JSON.stringify(tab)})===0})[0];if(t)t.click()})()` }); await sleep(500); }
    const click = process.env.CLICK || '';
    if (click) { await s('Runtime.evaluate', { expression: `(function(){var b=document.querySelector(${JSON.stringify(click)});if(b)b.click()})()` }); await sleep(500); }
    const h = (await s('Runtime.evaluate', { expression: 'Math.max(document.documentElement.scrollHeight, 400)', returnByValue: true })).result.value;
    await s('Emulation.setDeviceMetricsOverride', { width: sp.w, height: Math.min(h, 4000), deviceScaleFactor: 1, mobile: false });
    await sleep(300);
    const found = JSON.parse((await s('Runtime.evaluate', { expression: CHECK, returnByValue: true })).result.value || '[]');
    const shot = await s('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(OUT, sp.name + (tab ? '-' + tab : '') + (click ? '-clicked' : '') + '.png'), Buffer.from(shot.data, 'base64'));
    console.log(sp.name + (ready ? '' : ' (not ready)') + (found.length || logs.length ? '  ' + (found.length + logs.length) + ' problems' : '  ok'));
    found.concat(logs).slice(0, 12).forEach((l) => console.log('    ' + l));
    if (found.length || logs.length || !ready) failed++;
    await b.send('Target.closeTarget', { targetId });
  }
  b.close(); await c.close(); srv.close();
  if (failed) { console.log(failed + ' pictures had problems'); process.exit(1); }
}
main().catch((e) => { console.error(e); process.exit(1); });
