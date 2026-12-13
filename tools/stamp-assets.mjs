// Cache-busting guard. Every asset a page references as /path?v=STAMP must change its
// STAMP whenever its bytes change. assets/.stamps.json records {hash, stamp} per asset.
//   node tools/stamp-assets.mjs           restamp changed assets, rewrite every page, rebuild docs-page.js
//   node tools/stamp-assets.mjs --check   exit 1 and list stale or disagreeing assets
//   --root DIR                            work on another tree (used by the test)
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

// A git hook sets GIT_DIR and GIT_INDEX_FILE, which would make git read the
// hook's repository instead of the folder asked about (a temp tree in the test).
function gitEnv() {
  const e = { ...process.env };
  for (const k of ['GIT_DIR', 'GIT_INDEX_FILE', 'GIT_WORK_TREE', 'GIT_PREFIX']) delete e[k];
  return e;
}
import { join, relative, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const REF = /(?:https:\/\/humanshaped\.org)?(\/[A-Za-z0-9_.\/-]+)\?v=([A-Za-z0-9]+)/g;

export function hashOf(buf) { return createHash('sha256').update(buf).digest('hex').slice(0, 12); }

function listHtml(root) {
  try {
    const out = execFileSync('git', ['-C', root, 'ls-files', '*.html'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], env: gitEnv() });
    const files = out.split('\n').filter(Boolean).filter((f) => existsSync(join(root, f)));
    if (files.length) return files;
  } catch (e) { /* not a git tree */ }
  const found = [];
  (function walk(d) {
    for (const n of readdirSync(d)) {
      if (n.startsWith('.') || n === 'node_modules') continue;
      const p = join(d, n);
      if (statSync(p).isDirectory()) walk(p); else if (n.endsWith('.html')) found.push(relative(root, p));
    }
  })(root);
  return found;
}

export function scan(root) {
  const refs = {};
  for (const page of listHtml(root)) {
    const text = readFileSync(join(root, page), 'utf8');
    for (const m of text.matchAll(REF)) {
      const asset = m[1].slice(1);
      const file = join(root, asset);
      if (!existsSync(file) || !statSync(file).isFile()) continue;
      (refs[asset] ||= { stamps: {}, hash: hashOf(readFileSync(file)) });
      (refs[asset].stamps[m[2]] ||= []).push(page);
    }
  }
  return refs;
}

const newest = (stamps) => Object.keys(stamps).sort().pop();
export function newStamp(hash, today) {
  const d = (today || new Date().toISOString().slice(0, 10)).replace(/-/g, '');
  return d + parseInt(hash.slice(0, 8), 16).toString(36).slice(0, 4);
}

function loadRecord(root) {
  const f = join(root, 'assets/.stamps.json');
  return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {};
}

export function check(root) {
  const refs = scan(root), rec = loadRecord(root), problems = [];
  for (const [asset, r] of Object.entries(refs)) {
    const stamps = Object.keys(r.stamps), saved = rec[asset];
    if (!saved) { problems.push(asset + ': not recorded in assets/.stamps.json (run node tools/stamp-assets.mjs)'); continue; }
    if (saved.hash !== r.hash) problems.push(asset + ': content changed (hash ' + saved.hash + ' -> ' + r.hash + ') but stamp is still ' + saved.stamp);
    if (stamps.length > 1) problems.push(asset + ': pages disagree on the stamp: ' + stamps.map((s) => s + ' (' + r.stamps[s].length + ' pages)').join(', '));
    else if (stamps[0] !== saved.stamp) problems.push(asset + ': pages use ' + stamps[0] + ' but the record says ' + saved.stamp);
  }
  return problems;
}

export function update(root, today) {
  const refs = scan(root), rec = loadRecord(root), next = {}, changes = [];
  const rewrite = {};
  for (const [asset, r] of Object.entries(refs)) {
    const saved = rec[asset];
    let stamp;
    if (!saved) stamp = newest(r.stamps);
    else if (saved.hash !== r.hash) { stamp = newStamp(r.hash, today); changes.push(asset + ': content changed, stamp ' + saved.stamp + ' -> ' + stamp); }
    else stamp = Object.keys(r.stamps).length > 1 || !r.stamps[saved.stamp] ? newest(r.stamps) : saved.stamp;
    if (Object.keys(r.stamps).some((s) => s !== stamp)) {
      rewrite[asset] = stamp;
      if (!changes.some((c) => c.startsWith(asset + ':'))) changes.push(asset + ': pages unified on ' + stamp + ' (was ' + Object.keys(r.stamps).join(', ') + ')');
    }
    next[asset] = { hash: r.hash, stamp };
  }
  const touched = new Set();
  for (const page of listHtml(root)) {
    const f = join(root, page), text = readFileSync(f, 'utf8');
    const out = text.replace(REF, (all, path, s) => (rewrite[path.slice(1)] && rewrite[path.slice(1)] !== s ? all.replace('?v=' + s, '?v=' + rewrite[path.slice(1)]) : all));
    if (out !== text) { writeFileSync(f, out); touched.add(page); }
  }
  const sorted = Object.fromEntries(Object.keys(next).sort().map((k) => [k, next[k]]));
  const json = JSON.stringify(sorted, null, 2) + '\n';
  const jf = join(root, 'assets/.stamps.json');
  const recordChanged = !existsSync(jf) || readFileSync(jf, 'utf8') !== json;
  if (recordChanged) writeFileSync(jf, json);
  return { changes, touched: [...touched], recordChanged, docsTouched: touched.has('tools/zoom-host/docs.html') };
}

export function docsPageStale(root) {
  const src = join(root, 'tools/zoom-host/docs.html'), built = join(root, 'tools/zoom-host/docs-page.js');
  if (!existsSync(src) || !existsSync(built)) return false;
  const want = '// Built from docs.html by build-docs.mjs. Do not edit.\nexport default ' + JSON.stringify(readFileSync(src, 'utf8')) + ';\n';
  return readFileSync(built, 'utf8') !== want;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2), i = a.indexOf('--root');
  const root = i >= 0 ? resolve(a[i + 1]) : resolve(dirname(fileURLToPath(import.meta.url)), '..');
  if (a.includes('--check')) {
    const problems = check(root);
    if (docsPageStale(root)) problems.push('tools/zoom-host/docs-page.js is out of date with docs.html (run node tools/zoom-host/build-docs.mjs)');
    if (problems.length) { console.error('Asset stamps out of date. Run: node tools/stamp-assets.mjs\n' + problems.map((p) => '  ' + p).join('\n')); process.exit(1); }
    console.log('asset stamps ok');
  } else {
    const r = update(root);
    if (existsSync(join(root, 'tools/zoom-host/build-docs.mjs')) && (r.docsTouched || docsPageStale(root))) {
      execFileSync('node', [join(root, 'tools/zoom-host/build-docs.mjs')], { stdio: 'inherit' });
      console.log('rebuilt tools/zoom-host/docs-page.js');
    }
    r.changes.forEach((c) => console.log(c));
    if (r.touched.length) console.log('rewrote ' + r.touched.length + ' page(s)');
    console.log(r.recordChanged ? 'recorded assets/.stamps.json' : 'no changes');
  }
}
