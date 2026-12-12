// Serves humanshaped.org to Zoom's in-meeting app frame. Zoom refuses a Zoom
// App home page without four security headers (Strict-Transport-Security,
// X-Content-Type-Options, Content-Security-Policy, Referrer-Policy), and
// GitHub Pages can't send headers, so this Worker fetches each page from the
// site and adds them. research/zoom/Z2-zoom-platform.md, section 2.
import DOCS from './docs-page.js';

const CSP = [
  "default-src 'self' https://humanshaped.org",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://humanshaped.org https://appssdk.zoom.us https://accounts.google.com https://apis.google.com https://cdn.jsdelivr.net https://unpkg.com https://cdnjs.cloudflare.com https://www.youtube.com https://s.ytimg.com",
  "style-src 'self' 'unsafe-inline' https://humanshaped.org https://fonts.googleapis.com https://cdn.jsdelivr.net https://unpkg.com",
  "font-src 'self' data: https://humanshaped.org https://fonts.gstatic.com https://cdn.jsdelivr.net https://unpkg.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "connect-src 'self' https: wss:",
  "frame-src https:",
  "worker-src 'self' blob:",
].join('; ');

// The model frame (model-frame/): a sandboxed frame with no access to the
// stage's storage, so it may run what Python and R models need.
export const MODEL_CSP = [
  "default-src 'self' https:",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' https: blob:",
  "style-src 'self' 'unsafe-inline' https:",
  "font-src 'self' data: https:",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: data: https:",
  "connect-src 'self' https: wss: data: blob:",
  "frame-src https:",
  "worker-src 'self' blob: https:",
].join('; ');

export function withZoomHeaders(res, csp = CSP) {
  const h = new Headers(res.headers);
  h.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('Content-Security-Policy', csp);
  h.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  h.delete('X-Frame-Options');
  // Zoom's in-meeting browser kept a page about ten minutes (measured), so a
  // fix reached a meeting only after that; pages are fetched fresh each time,
  // and the scripts and styles they name carry their own version stamps.
  if ((h.get('Content-Type') || '').includes('text/html')) h.set('Cache-Control', 'no-store');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

// A hand-off from a person's own browser to their Zoom app (ADDON-DESIGN.md,
// "In Zoom", rule 13). Google's sign-in can't open inside Zoom's frame, so
// the app opens humanshaped.org/zoom/connect/ in the person's browser; the
// page there connects Drive and leaves the token here once, under the
// pairing the app made; the app, holding the pairing's secret, takes it once.
// Nothing here outlives ten minutes, and a pairing takes one delivery.
const SITE = 'https://humanshaped.org';
const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const rand = (n) => crypto.getRandomValues(new Uint8Array(n));
async function sha(text) { return b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))); }
const json = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extra } });
const cors = { 'Access-Control-Allow-Origin': SITE, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Vary': 'Origin' };

// A Drive delivery (and, for a launch, the one session file it opens). Only
// what the app needs travels: the Drive token's fields, and a file's id and name.
async function accept(kv, id, rec, body) {
  const g = body && body.google;
  if (!g || typeof g.token !== 'string' || g.token.length > 4096) return json({ error: 'Nothing to hand over.' }, 400, cors);
  const google = { token: g.token, expires_in: Math.min(Number(g.expires_in) || 3600, 3600), scope: String(g.scope || '').slice(0, 1000), email: String(g.email || '').slice(0, 200) };
  let file;
  if (rec.kind === 'launch') {
    const f = body && body.file;
    if (!f || typeof f.id !== 'string' || !/^[A-Za-z0-9_-]{10,200}$/.test(f.id)) return json({ error: 'Which session? The plan page sent none.' }, 400, cors);
    file = { id: f.id, name: String(f.name || '').slice(0, 200) };
  }
  await kv.put('p:' + id, JSON.stringify({ ...rec, done: true, google, ...(file ? { file } : {}) }), { expirationTtl: 300 });
  if (rec.code && kv.delete) await kv.delete('c:' + rec.code);
  return json({ ok: true }, 200, cors);
}
// The planning page types the code the panel shows: it finds that pairing,
// from humanshaped.org only, and hands the session over once.
async function deliverByCode(request, kv, raw) {
  if (request.method !== 'POST') return json({ error: 'method' }, 405, cors);
  if (request.headers.get('Origin') !== SITE) return json({ error: 'wrong origin' }, 403, cors);
  let text = String(raw); try { text = decodeURIComponent(text); } catch (e) { /* keep it as typed */ }
  const letters = text.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!/^[A-Z2-9]{6}$/.test(letters)) return json({ error: 'That code does not look right. It is three letters or numbers, a dash, and three more.' }, 400, cors);
  const pid = await kv.get('c:' + letters.slice(0, 3) + '-' + letters.slice(3));
  if (!pid) return json({ error: 'Zoom is not showing that code. Check it, or press Open from the planning page in Zoom again.' }, 404, cors);
  const rec = JSON.parse((await kv.get('p:' + pid)) || 'null');
  if (!rec || rec.kind !== 'launch') return json({ error: 'Zoom is not showing that code.' }, 404, cors);
  if (rec.done) return json({ error: 'This code was already used.' }, 409, cors);
  const body = await request.json().catch(() => null);
  return accept(kv, pid, rec, body);
}

export async function handoff(request, env, url) {
  const kv = env.HANDOFF;
  const id = url.pathname.split('/')[2] || '';
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  // The app makes a pairing: an id to put in the browser's link, a secret it
  // keeps, and a short code both screens show so the person can match them.
  if (request.method === 'POST' && !id) {
    const pid = b64url(rand(16)), secret = b64url(rand(24));
    const code = Array.from(rand(6), (b) => CODE_LETTERS[b % CODE_LETTERS.length]).join('').replace(/^(...)/, '$1-');
    // What the browser may hand over: Drive (a Google token), or a sign-in
    // (a humanshaped.org session made for this hand-off alone).
    const asked = await request.json().catch(() => ({}));
    // 'launch': a leader's Drive session sent from the planning page. The panel
    // shows its code and the person types it there (no link to open), so the
    // code also points at the pairing, for ten minutes.
    const kind = asked && asked.kind === 'signin' ? 'signin' : asked && asked.kind === 'launch' ? 'launch' : 'drive';
    await kv.put('p:' + pid, JSON.stringify({ s: await sha(secret), code, kind }), { expirationTtl: 600 });
    if (kind === 'launch') await kv.put('c:' + code, pid, { expirationTtl: 600 });
    return json({ id: pid, secret, code, kind });
  }
  if (id === 'code') return deliverByCode(request, kv, url.pathname.split('/')[3] || '');
  if (!/^[A-Za-z0-9_-]{20,24}$/.test(id)) return json({ error: 'no such pairing' }, 404);
  const rec = JSON.parse((await kv.get('p:' + id)) || 'null');
  // The browser page leaves what it connected, once, only from humanshaped.org.
  if (request.method === 'POST') {
    if (request.headers.get('Origin') !== SITE) return json({ error: 'wrong origin' }, 403, cors);
    if (!rec) return json({ error: 'This link has expired. Start again from Zoom.' }, 404, cors);
    if (rec.done) return json({ error: 'This link was already used.' }, 409, cors);
    const body = await request.json().catch(() => null);
    if (rec.kind === 'signin') {
      const t = body && body.session;
      const ok = (v, n) => typeof v === 'string' && v.length > 0 && v.length <= n;
      if (!t || !ok(t.access_token, 8192) || !ok(t.refresh_token, 512)) return json({ error: 'Nothing to hand over.' }, 400, cors);
      const session = { access_token: t.access_token, refresh_token: t.refresh_token };
      await kv.put('p:' + id, JSON.stringify({ ...rec, done: true, session }), { expirationTtl: 300 });
      return json({ ok: true }, 200, cors);
    }
    return accept(kv, id, rec, body);
  }
  // The app asks with its secret: waiting, or the delivery, once.
  if (request.method === 'GET') {
    if (!rec || rec.s !== await sha(url.searchParams.get('s') || '')) return json({ error: 'no such pairing' }, 404);
    if (!rec.done) return json({ waiting: true, code: rec.code });
    if (rec.taken) return json({ error: 'already taken' }, 410);
    await kv.put('p:' + id, JSON.stringify({ s: rec.s, code: rec.code, done: true, taken: true }), { expirationTtl: 120 });
    return json(rec.kind === 'signin' ? { session: rec.session } : rec.kind === 'launch' ? { google: rec.google, file: rec.file } : { google: rec.google });
  }
  return json({ error: 'method' }, 405);
}

// Scripts the site loads from a CDN that Zoom's app frame can't reach (the
// app's domain allow list holds this Worker, not the CDN; measured December
// 10, 2026: the add-on said "could not load all of its parts"). In Zoom the
// pages name this Worker's copy instead, fetched from the CDN here; Meet and
// the site keep loading the CDN's.
export const VENDOR = {
  '/vendor/supabase-js-2.117.2.min.js': 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.2/dist/umd/supabase.min.js',
};
// Libraries Zoom's domain policy will not allow us to load from a public CDN
// (jsDelivr, unpkg, cdnjs serve any author's files). Their pinned files ship
// with this Worker as static assets (tools/zoom-host/public/vendor, free and
// unlimited), and in Zoom the pages name them here. A trailing-slash entry is
// a folder of files. Meet and the plain site keep their CDN addresses.
export const SELF_HOSTED = {
  'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js': '/vendor/qrcode-generator-1.4.4/qrcode.js',
  'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js': '/vendor/pdfjs-3.11.174/pdf.min.js',
  'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js': '/vendor/pdfjs-3.11.174/pdf.worker.min.js',
  'https://cdn.jsdelivr.net/npm/@excalidraw/excalidraw@0.18.1/dist/prod/': '/vendor/excalidraw-0.18.1/',
  'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/': '/vendor/pyodide-0.26.4/',
};
// The scripts that name those addresses. Anything else passes through untouched,
// so a page's other scripts cost no time here (free plan: 10 ms of CPU a request).
export const REWRITTEN_JS = new Set(['board.js', 'board-room.js', 'board-pages.js', 'pptx-import.js', 'plan.js', 'code-runner.js']);
// A quoted address in a script becomes an address on this host. A script opened
// from a blob (the Python worker) cannot read a relative one, so the origin is
// added where the page runs.
export function localJs(js) {
  let out = js;
  const all = Object.assign({}, SELF_HOSTED, Object.fromEntries(Object.entries(VENDOR).map(([l, c]) => [c, l])));
  for (const [cdn, local] of Object.entries(all)) {
    const q = cdn.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&');
    out = out.replace(new RegExp("(['\"])" + q + "\\1", 'g'), "(location.origin + '" + local + "')");
  }
  return out;
}

export function localScripts(html) {
  let out = html;
  for (const [local, cdn] of Object.entries(VENDOR)) out = out.split(cdn).join(local);
  for (const [cdn, local] of Object.entries(SELF_HOSTED)) out = out.split(cdn).join(local);
  // Meet's add-on script has no use in Zoom, and Zoom refuses it (a CSP
  // error in every page's log); pages run without it there.
  out = out.replace(/<script[^>]+src="https:\/\/www\.gstatic\.com\/meetjs\/[^"]+"[^>]*><\/script>\s*/g, '');
  return out;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/handoff' || url.pathname.startsWith('/handoff/')) return handoff(request, env, url);
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('GET only', { status: 405 });
    // Zoom's documentation page lives only here, not on humanshaped.org, so
    // it is not part of the public site while the app is shared.
    if (url.pathname === '/zoom/docs' || url.pathname === '/zoom/docs/') {
      return withZoomHeaders(new Response(request.method === 'HEAD' ? null : DOCS, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex' } }));
    }
    const path = url.pathname === '/' ? '/zoom/' : url.pathname;
    if (path.startsWith('/model-frame/')) {
      const mf = await fetch(new URL(path + url.search, env.ORIGIN), { headers: { 'User-Agent': 'humanshaped-zoom' }, cf: { cacheTtl: 60 } });
      return withZoomHeaders(mf, MODEL_CSP);
    }
    const res = await fetch(new URL(path + url.search, env.ORIGIN), { headers: { 'User-Agent': 'humanshaped-zoom' }, cf: { cacheTtl: 60 } });
    if ((res.headers.get('Content-Type') || '').includes('text/html') && res.ok) {
      const body = localScripts(await res.text());
      return withZoomHeaders(new Response(body, { status: res.status, headers: res.headers }));
    }
    if (res.ok && /\/assets\/[^/]+\.js$/.test(path) && REWRITTEN_JS.has(path.split('/').pop())) {
      return withZoomHeaders(new Response(localJs(await res.text()), { status: res.status, headers: res.headers }));
    }
    return withZoomHeaders(res);
  },
};
