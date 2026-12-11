// Serves humanshaped.org to Zoom's in-meeting app frame. Zoom refuses a Zoom
// App home page without four security headers (Strict-Transport-Security,
// X-Content-Type-Options, Content-Security-Policy, Referrer-Policy), and
// GitHub Pages can't send headers, so this Worker fetches each page from the
// site and adds them. research/zoom/Z2-zoom-platform.md, section 2.
const CSP = [
  "default-src 'self' https://humanshaped.org",
  "script-src 'self' 'unsafe-inline' https://humanshaped.org https://appssdk.zoom.us https://accounts.google.com https://apis.google.com https://cdn.jsdelivr.net https://unpkg.com https://cdnjs.cloudflare.com https://www.youtube.com https://s.ytimg.com",
  "style-src 'self' 'unsafe-inline' https://humanshaped.org https://fonts.googleapis.com https://cdn.jsdelivr.net https://unpkg.com",
  "font-src 'self' data: https://humanshaped.org https://fonts.gstatic.com https://cdn.jsdelivr.net https://unpkg.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "connect-src 'self' https: wss:",
  "frame-src https:",
  "worker-src 'self' blob:",
].join('; ');

export function withZoomHeaders(res) {
  const h = new Headers(res.headers);
  h.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('Content-Security-Policy', CSP);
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
    const kind = asked && asked.kind === 'signin' ? 'signin' : 'drive';
    await kv.put('p:' + pid, JSON.stringify({ s: await sha(secret), code, kind }), { expirationTtl: 600 });
    return json({ id: pid, secret, code, kind });
  }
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
    const g = body && body.google;
    if (!g || typeof g.token !== 'string' || g.token.length > 4096) return json({ error: 'Nothing to hand over.' }, 400, cors);
    const google = { token: g.token, expires_in: Math.min(Number(g.expires_in) || 3600, 3600), scope: String(g.scope || '').slice(0, 1000), email: String(g.email || '').slice(0, 200) };
    await kv.put('p:' + id, JSON.stringify({ ...rec, done: true, google }), { expirationTtl: 300 });
    return json({ ok: true }, 200, cors);
  }
  // The app asks with its secret: waiting, or the delivery, once.
  if (request.method === 'GET') {
    if (!rec || rec.s !== await sha(url.searchParams.get('s') || '')) return json({ error: 'no such pairing' }, 404);
    if (!rec.done) return json({ waiting: true, code: rec.code });
    if (rec.taken) return json({ error: 'already taken' }, 410);
    await kv.put('p:' + id, JSON.stringify({ s: rec.s, code: rec.code, done: true, taken: true }), { expirationTtl: 120 });
    return json(rec.kind === 'signin' ? { session: rec.session } : { google: rec.google });
  }
  return json({ error: 'method' }, 405);
}

// Scripts the site loads from a CDN that Zoom's app frame can't reach (the
// app's domain allow list holds this Worker, not the CDN; measured December
// 10, 2026: the add-on said "could not load all of its parts"). In Zoom the
// pages name this Worker's copy instead, fetched from the CDN here; Meet and
// the site keep loading the CDN's.
export const VENDOR = {
  '/vendor/supabase-js@2.117.2.min.js': 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.2/dist/umd/supabase.min.js',
};
export function localScripts(html) {
  let out = html;
  for (const [local, cdn] of Object.entries(VENDOR)) out = out.split(cdn).join(local);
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
    if (VENDOR[url.pathname]) {
      const v = await fetch(VENDOR[url.pathname], { cf: { cacheTtl: 86400 } });
      const h = new Headers(withZoomHeaders(v).headers);
      h.set('Content-Type', 'application/javascript; charset=utf-8');
      h.set('Cache-Control', 'public, max-age=86400');
      return new Response(v.body, { status: v.status, headers: h });
    }
    const path = url.pathname === '/' ? '/zoom/' : url.pathname;
    const res = await fetch(new URL(path + url.search, env.ORIGIN), { headers: { 'User-Agent': 'humanshaped-zoom' }, cf: { cacheTtl: 60 } });
    if ((res.headers.get('Content-Type') || '').includes('text/html') && res.ok) {
      const body = localScripts(await res.text());
      return withZoomHeaders(new Response(body, { status: res.status, headers: res.headers }));
    }
    return withZoomHeaders(res);
  },
};
