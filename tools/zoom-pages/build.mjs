// Builds tools/zoom-pages/dist from tools/zoom-host (December 14, 2026):
// the Worker's code runs as the Pages project's _worker.js (advanced mode),
// and the pinned libraries in public/ are served as static files with the
// same headers (_headers), never run through the code (_routes.json).
// Run: node tools/zoom-pages/build.mjs
import { rmSync, mkdirSync, cpSync, copyFileSync, writeFileSync } from 'node:fs';
const here = (p) => new URL(p, import.meta.url);
const host = (p) => new URL('../zoom-host/' + p, import.meta.url);
rmSync(here('./dist'), { recursive: true, force: true });
mkdirSync(here('./dist/_worker.js'), { recursive: true });
cpSync(host('public'), here('./dist'), { recursive: true });
copyFileSync(host('worker.js'), here('./dist/_worker.js/worker.js'));
// Pages treats every named export of the entry as a handler, and the Worker
// also exports its policies and tables for the tests, so the entry passes on
// only the default (found running it under wrangler pages dev).
writeFileSync(here('./dist/_worker.js/index.js'), "import worker from './worker.js';\nexport default worker;\n");
copyFileSync(host('docs-page.js'), here('./dist/_worker.js/docs-page.js'));
writeFileSync(here('./dist/_routes.json'), JSON.stringify({ version: 1, include: ['/*'], exclude: ['/vendor/*'] }, null, 2) + '\n');
console.log('built tools/zoom-pages/dist');
