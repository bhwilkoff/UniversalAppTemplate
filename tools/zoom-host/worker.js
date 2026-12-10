// Serves humanshaped.org to Zoom's in-meeting app frame. Zoom refuses a Zoom
// App home page without four security headers (Strict-Transport-Security,
// X-Content-Type-Options, Content-Security-Policy, Referrer-Policy), and
// GitHub Pages can't send headers, so this Worker fetches each page from the
// site and adds them. research/zoom/Z2-zoom-platform.md, section 2.
const CSP = [
  "default-src 'self' https://humanshaped.org",
  "script-src 'self' 'unsafe-inline' https://humanshaped.org https://appssdk.zoom.us https://accounts.google.com https://apis.google.com https://cdn.jsdelivr.net https://unpkg.com",
  "style-src 'self' 'unsafe-inline' https://humanshaped.org https://fonts.googleapis.com",
  "font-src 'self' data: https://humanshaped.org https://fonts.gstatic.com",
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
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('GET only', { status: 405 });
    const path = url.pathname === '/' ? '/zoom/' : url.pathname;
    const res = await fetch(new URL(path + url.search, env.ORIGIN), { headers: { 'User-Agent': 'humanshaped-zoom' }, cf: { cacheTtl: 60 } });
    return withZoomHeaders(res);
  },
};
