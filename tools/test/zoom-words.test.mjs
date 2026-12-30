// December 12, 2026 (Ben: "no mention of Google Meet in any of the interface
// elements that show up for Zoom"). Every string with Meet's words in the files
// the three Zoom pages load must come out clean through assets/zoom-words.js,
// which rewrites our own sentences, exactly, on pages opened with in=zoom.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const ZW = createRequire(import.meta.url)('../../assets/zoom-words.js');
const MEET = /\bMeet\b|Meet’s|Google Meet|Join activity|activity icon|End activity|\badd-ons?\b|\bAdd-ons?\b|\bmain stage\b|\bMain stage\b/;
const PAGES = ['room/index.html', 'addon/index.html', 'addon/stage/index.html'];

function scripts() {
  const set = new Set();
  for (const p of PAGES) for (const m of read(p).matchAll(/src="\/(assets\/[^"?]+\.js)/g)) if (!/vendor\//.test(m[1])) set.add(m[1]);
  return [...set];
}
function literals(file) {
  const out = [];
  read(file).split('\n').forEach((line, i) => {
    if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
    if (/console\.|\blog\(/.test(line) && !/say\(|textContent/.test(line)) return;
    for (const m of line.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)) {
      const t = (m[1] ?? m[2] ?? m[3] ?? '').replace(/\\'/g, "'");
      if (MEET.test(t) && !/^(https?:|\/|\[)/.test(t) && !/meet\.google\.com\//.test(t.slice(0, 25)) && t.length > 3) out.push(file + ':' + (i + 1) + ': ' + t);
    }
  });
  return out;
}
function pageText(file) {
  const out = [];
  let inComment = false;
  read(file).split('\n').forEach((line, i) => {
    const wasIn = inComment;
    if (line.includes('<!--')) inComment = true;
    if (line.includes('-->')) inComment = false;
    if (wasIn || inComment || line.includes('<!--') || /^\s*(\/\/|\*)/.test(line) || /<script|<link/.test(line)) return;
    const t = line.replace(/<[^>]+>/g, ' ').replace(/&trade;/g, '™').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
    const attrs = [...line.matchAll(/(?:content|title|aria-label|placeholder)="([^"]*)"/g)].map((m) => m[1].replace(/&#39;/g, "'"));
    for (const s of [t, ...attrs]) if (s && MEET.test(s)) out.push(file + ':' + (i + 1) + ': ' + s);
  });
  return out;
}

// SOURCE RULE: copy: Zoom review refuses Meet wording, so every literal a Zoom page can show is rewritten and checked.
test('every Meet-worded string a Zoom page can show is rewritten clean in Zoom', () => {
  const all = [...scripts().flatMap(literals), ...PAGES.flatMap(pageText)];
  assert.ok(all.length > 20, 'the scan found the strings it should');
  const dirty = all.filter((s) => MEET.test(ZW.say(s.replace(/^[^:]+:\d+: /, ''))));
  assert.deepEqual(dirty, [], 'Zoom would still show these; add each, exactly, to assets/zoom-words.js');
});
test('the check can fail: a Meet sentence not in the table stays dirty (negative control)', () => {
  assert.ok(MEET.test(ZW.say('Press Join activity in Meet, then wave.')));
  assert.ok(!MEET.test(ZW.say('Meet would not open the panels: x')));
});
test('a leader\'s own words are never rewritten', () => {
  assert.equal(ZW.say('Meet the team, then call your mom'), 'Meet the team, then call your mom');
  assert.equal(ZW.say('Who played the Main stage in 1969?'), 'Who played the Main stage in 1969?');
  assert.equal(ZW.say('Main stage'), 'Stage');
});
test('the three Zoom pages load the layer, and it does nothing outside Zoom', () => {
  for (const p of PAGES) assert.match(read(p), /\/assets\/zoom-words\.js/);
  assert.equal(ZW.inZoom(), false);
});
test('Zoom\'s end card does not point to the Meet page', () => {
  assert.match(read('assets/panel-words.js'), /endLink: IN_ZOOM_WORDS \? ''/);
});
// SOURCE RULE: copy: Zoom review refuses Meet wording on its documentation page.
test('the Zoom documentation page says nothing about Meet', () => {
  const d = read('tools/zoom-host/docs.html').replace(/meet@humanshaped\.org/g, '');
  assert.doesNotMatch(d, /\bMeet\b|Google Meet|\/meet\//);
});
