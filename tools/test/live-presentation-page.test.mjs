// The draft page for Live presentation (PAGES.md, /live-presentation/): it
// exists, stays out of search and out of every link and the sitemap until the
// owner has read its copy, describes every picture, keeps to one heading
// outline, never says a retired name, and fits a phone. When the owner
// approves it, the unlinked and noindex checks change in the same commit that
// adds the first link.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('../../', import.meta.url).pathname;
const PAGE = 'live-presentation/index.html';
const read = (f) => readFileSync(join(ROOT, f), 'utf8');
const SKIP = /^(research|tools|design|supabase|node_modules|\.git)(\/|$)/;
function walk(dir, ok, out = []) {
  for (const name of readdirSync(join(ROOT, dir))) {
    const rel = dir ? dir + '/' + name : name;
    if (SKIP.test(rel)) continue;
    const st = statSync(join(ROOT, rel));
    if (st.isDirectory()) walk(rel, ok, out); else if (ok(rel)) out.push(rel);
  }
  return out;
}

// Retired names: what the Plan page's button and the room's own words replaced.
const RETIRED = [/run in the room/i];

export const noindex = (html) => /<meta\s+name="robots"\s+content="[^"]*\bnoindex\b[^"]*"/i.test(html);
export const imagesWithoutAlt = (html) => [...html.matchAll(/<img\b[^>]*>/gi)].filter((m) => !/\salt="[^"]+"/i.test(m[0])).map((m) => m[0].slice(0, 80));
export const headingLevels = (html) => [...html.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<h([1-6])\b/gi)].map((m) => Number(m[1]));
export const outlineProblems = (levels) => {
  const out = [];
  if (levels[0] !== 1) out.push('the first heading is not an h1');
  if (levels.filter((l) => l === 1).length !== 1) out.push('there is not exactly one h1');
  levels.forEach((l, i) => { if (i && l > levels[i - 1] + 1) out.push('h' + l + ' follows h' + levels[i - 1]); });
  return out;
};
// A width that could push past the smallest phone (320 px): a fixed width or
// min-width of more than 20 rem, 320 px, or 100 vw. Small fixed sizes (an icon)
// and every max-width are fine.
export const rigidWidths = (html) => {
  const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n') + '\n' + [...html.matchAll(/\sstyle="([^"]*)"/gi)].map((m) => m[1]).join('\n');
  const out = [];
  for (const m of css.matchAll(/(^|[;{\s])(min-width|width)\s*:\s*([^;}]+)/g)) {
    const prop = m[2], v = m[3].trim();
    if (/^(100%|auto|100vw|min\()/.test(v) || /^\d+(\.\d+)?%$/.test(v) && parseFloat(v) <= 100) continue;
    if (prop === 'min-width' && /^0/.test(v)) continue;
    const n = parseFloat(v);
    if ((/^[\d.]+px\b/.test(v) && n > 320) || (/^[\d.]+(rem|em)\b/.test(v) && n > 20) || (/^[\d.]+vw\b/.test(v) && n > 100)) out.push(prop + ': ' + v);
  }
  return out;
};

test('the checks catch what they look for (negative controls)', () => {
  assert.equal(noindex('<meta name="robots" content="index">'), false);
  assert.equal(noindex('<meta name="robots" content="noindex, nofollow">'), true);
  assert.equal(imagesWithoutAlt('<img src="a.png"><img src="b.png" alt=""><img src="c.png" alt="A phone">').length, 2);
  assert.deepEqual(outlineProblems(headingLevels('<h2>x</h2><h1>y</h1>')).length > 0, true);
  assert.deepEqual(outlineProblems([1, 2, 4]), ['h4 follows h2']);
  assert.deepEqual(outlineProblems([1, 2, 3, 2]), []);
  assert.deepEqual(rigidWidths('<style>.a { width: 480px; } .b { max-width: 20rem; width: 100%; }   .c { min-width: 30rem } .d { width: 1.25rem }</style>'), ['width: 480px', 'min-width: 30rem']);
  assert.deepEqual(rigidWidths('<div style="width:120vw"></div>'), ['width: 120vw']);
  assert.ok(RETIRED.some((re) => re.test('Run in the room')));
});

test('the page exists and is a draft: noindex', () => {
  assert.ok(existsSync(join(ROOT, PAGE)), PAGE + ' exists');
  const html = read(PAGE);
  assert.match(html, /<title>Live presentation \| Human Shaped<\/title>/);
  assert.ok(noindex(html), 'the page says noindex');
});

test('PAGES.md has the row, marked a draft awaiting review', () => {
  const pages = read('PAGES.md');
  const row = pages.split('\n').find((l) => l.startsWith('| `/live-presentation/`'));
  assert.ok(row, 'a row for /live-presentation/');
  assert.match(row, /draft, unlisted, awaiting the owner's review/i);
});

test('no other page, script, or the sitemap links to it', () => {
  assert.ok(!/live-presentation/.test(read('sitemap.xml')), 'the sitemap leaves it out');
  const files = walk('', (f) => /\.(html|js|json|xml|txt)$/.test(f) && f !== PAGE && !/^assets\/(live|vendor)\//.test(f) && !/^addon\/stage\//.test(f));
  const linking = files.filter((f) => /live-presentation/.test(read(f)));
  assert.deepEqual(linking, [], 'files that mention the page: ' + linking.join(', '));
});

test('every picture has alt text, exists, is named for what it shows, and is under 250 KB', () => {
  const html = read(PAGE);
  assert.deepEqual(imagesWithoutAlt(html), []);
  const srcs = [...new Set([...html.matchAll(/<img\b[^>]*\ssrc="([^"]+)"/gi)].map((m) => m[1]))];
  assert.ok(srcs.length >= 5, 'the page shows the real pages');
  for (const src of srcs) {
    assert.match(src, /^\/assets\/live\/[a-z]+(-[a-z]+)*\.png$/, src + ' lives in assets/live with a descriptive name');
    const f = join(ROOT, src.slice(1));
    assert.ok(existsSync(f), src + ' exists');
    assert.ok(statSync(f).size < 250 * 1024, src + ' is under 250 KB (' + statSync(f).size + ')');
  }
  for (const m of html.matchAll(/<img\b[^>]*>/gi)) assert.match(m[0], /\swidth="\d+"[^>]*\sheight="\d+"|\sheight="\d+"[^>]*\swidth="\d+"/, 'width and height set: ' + m[0].slice(0, 60));
});

test('it uses no retired name', () => {
  const text = read(PAGE).replace(/<!--[\s\S]*?-->/g, '');
  for (const re of RETIRED) assert.ok(!re.test(text), 'retired: ' + re);
  assert.match(text, /Live presentation/);
});

test('its headings make one outline, from a single h1', () => {
  assert.deepEqual(outlineProblems(headingLevels(read(PAGE))), []);
});

test('it fits a phone: a viewport, and no width that cannot shrink', () => {
  const html = read(PAGE);
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1"/);
  assert.deepEqual(rigidWidths(html), []);
});
