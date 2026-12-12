// Static assets skip the Worker, so Zoom's security headers for them come from
// public/_headers, written from the same policy the Worker sends.
// Run after changing the policy in worker.js: node tools/zoom-host/build-headers.mjs
import { writeFileSync } from 'node:fs';
import { withZoomHeaders } from './worker.js';
const h = withZoomHeaders(new Response('', { headers: { 'Content-Type': 'text/html' } })).headers;
const lines = ['Strict-Transport-Security', 'X-Content-Type-Options', 'Content-Security-Policy', 'Referrer-Policy'].map((k) => `  ${k}: ${h.get(k)}`);
writeFileSync(new URL('./public/_headers', import.meta.url), '# Built by build-headers.mjs from worker.js. Do not edit.\n/vendor/*\n' + lines.join('\n') + '\n  Cache-Control: public, max-age=31536000, immutable\n');
