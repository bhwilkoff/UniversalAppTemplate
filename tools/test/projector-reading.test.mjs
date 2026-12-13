// The projector page is read from the back row (research/inroom, the projector
// reading pass): large type that scales with the screen, heavy weights,
// contrast near the AAA line, a bare 5 percent margin, a cap on long lists, and
// a shape beside every color. A rule analysis of assets/projector.css (as
// touch-targets.test.mjs does for phones); the screenshots at 1920 by 1080 and
// at quarter size are the second look. Nothing here may touch the Meet or Zoom
// stage, so every rule must start with body[data-projector].
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const css = read('assets/projector.css');
const PL = require('../../assets/projector-lib.js');

function rulesOf(text) {
  const src = text.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  let k = 0;
  while (k < src.length) {
    const open = src.indexOf('{', k);
    if (open < 0) break;
    const head = src.slice(k, open).trim();
    const end = src.indexOf('}', open);
    const decls = {};
    src.slice(open + 1, end).split(';').forEach((d) => { const c = d.indexOf(':'); if (c > 0) decls[d.slice(0, c).trim()] = d.slice(c + 1).trim(); });
    out.push({ sel: head, decls, raw: src.slice(open + 1, end) });
    k = end + 1;
  }
  return out;
}

// The tokens the sheet declares on the page body (and the dark overrides).
function tokens(rules, dark) {
  const t = {};
  rules.forEach((r) => {
    const base = /^body\[data-projector\]$/.test(r.sel), over = /data-theme="dark"\]\s+body\[data-projector\]$/.test(r.sel);
    if (base || (dark && over)) Object.entries(r.decls).forEach(([k, v]) => { if (k.startsWith('--')) t[k] = v; });
  });
  return t;
}

// A length in CSS px on a screen of w by h: px, vw, vh, vmin, var(), calc, min, max, clamp. Null when it is none of those.
function px(v, vars, w, h) {
  let s = String(v == null ? '' : v).trim();
  for (let n = 0; n < 8 && /var\(/.test(s); n++) s = s.replace(/var\((--[\w-]+)\)/g, (_, name) => (vars[name] != null ? '(' + vars[name] + ')' : 'NaN'));
  s = s.replace(/(-?[\d.]+)vw/g, (_, n) => '(' + Number(n) * w / 100 + ')')
    .replace(/(-?[\d.]+)vh/g, (_, n) => '(' + Number(n) * h / 100 + ')')
    .replace(/(-?[\d.]+)vmin/g, (_, n) => '(' + Number(n) * Math.min(w, h) / 100 + ')')
    .replace(/(-?[\d.]+)rem/g, (_, n) => '(' + Number(n) * 16 + ')')
    .replace(/(-?[\d.]+)px/g, '($1)')
    .replace(/\bclamp\(/g, 'Math.CL(').replace(/\bmin\(/g, 'Math.min(').replace(/\bmax\(/g, 'Math.max(').replace(/\bcalc\(/g, '(');
  if (/[a-z]/i.test(s.replace(/Math\.(CL|min|max)/g, ''))) return null;
  try {
    const CL = (a, b, c) => Math.min(Math.max(a, b), c);
    const n = Function('Math', '"use strict"; return (' + s + ');')({ CL, min: Math.min, max: Math.max });
    return Number.isFinite(n) ? n : null;
  } catch (e) { return null; }
}

function luminance(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const c = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function contrast(a, b) {
  const x = luminance(a), y = luminance(b);
  if (x == null || y == null) return null;
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

const OKABE_ITO = ['#000000', '#E69F00', '#56B4E9', '#009E73', '#F0E442', '#0072B2', '#D55E00', '#CC79A7'];
// What a long list may not do and what must always be declared, by selector.
const MUST_SIZE = ['.stage-title', '.stage-what', '.stage-note', '.stage-quiet', '.kicker', '.stage-choices', '.stage-choices .count', '.stage-words', '.stage-tables-letter', '.stage-tables-size', '.stage-tables-notes', '.stage-calm-word', '.stage-calm-prompt', '.stage-calm-clock', '.room-note-text', '.room-vote', '.room-phone p', '.room-phone-digits', '.rw-goals ul', '.stage-rounds-key', '.stage-clock', '.stage-clock-big', '.stage-more'];

// Every way a stylesheet can fall short of the projector rules.
export function problems(sheet) {
  const bad = [];
  const rules = rulesOf(sheet);
  const W = 1920, H = 1080;
  const light = tokens(rules, false), dark = tokens(rules, true);
  rules.forEach((r) => {
    if (!/^(body\[data-projector\]|html:root:has\(body\[data-projector\]\)|html:root\[data-theme="dark"\] body\[data-projector\])/.test(r.sel)) bad.push('not gated by the projector: ' + r.sel);
    const fs = r.decls['font-size'];
    if (fs != null) {
      const a = px(fs, light, W, H), half = px(fs, light, W / 2, H / 2);
      if (a == null) bad.push(r.sel + ' { font-size: ' + fs + ' } is not a length the test can read');
      else {
        if (a < 28) bad.push(r.sel + ' { font-size: ' + fs + ' } is ' + Math.round(a * 10) / 10 + ' px at 1920 by 1080, under 28');
        if (half == null || Math.abs(half - a / 2) > 0.02 * a) bad.push(r.sel + ' { font-size: ' + fs + ' } does not scale with the screen');
      }
    }
    const fw = r.decls['font-weight'];
    if (fw != null && !/^(600|680)$/.test(fw)) bad.push(r.sel + ' { font-weight: ' + fw + ' } is thin, not 600 or 680');
    if (/\b(transform|animation|animation-name|translate|rotate|scale)\s*:/.test(r.raw.replace(/-webkit-line-clamp/g, ''))) bad.push(r.sel + ' moves; the projector only fades');
    const tp = r.decls['transition-property'];
    if (tp != null && tp !== 'opacity') bad.push(r.sel + ' { transition-property: ' + tp + ' } is more than a fade');
    if (r.decls.transition != null && !/^opacity\b/.test(r.decls.transition)) bad.push(r.sel + ' has a transition other than opacity');
  });
  if (/@keyframes/.test(sheet)) bad.push('a keyframe animation (the projector only fades)');
  // The base rule: 28 px body text, heavy weight, and the margin.
  const base = rules.find((r) => r.sel === 'body[data-projector]');
  if (!base) bad.push('no body[data-projector] base rule');
  else {
    const b = px(base.decls['font-size'], light, W, H);
    if (b == null || b < 28) bad.push('the base text is ' + b + ' px at 1920 by 1080, under 28');
    if (!/^(600|680)$/.test(base.decls['font-weight'] || '')) bad.push('the base weight is not 600 or 680');
  }
  const pad = rules.filter((r) => /\.stage-ready/.test(r.sel) && r.decls.padding != null);
  if (!pad.length) bad.push('no safe margin on the stage');
  pad.forEach((r) => {
    const parts = r.decls.padding.split(/\s+/);
    const vert = px(parts[0], light, W, H), horiz = px(parts[1] || parts[0], light, W, H);
    if (vert == null || vert < H * 0.05 - 0.5 || horiz == null || horiz < W * 0.05 - 0.5) bad.push(r.sel + ' { padding: ' + r.decls.padding + ' } leaves less than 5 percent bare');
  });
  // Headings are large.
  const title = rules.filter((r) => /\.stage-title$/.test(r.sel) && !/\[data-view/.test(r.sel))[0];
  if (!title || px(title.decls['font-size'], light, W, H) < 56) bad.push('the heading is under twice the body size');
  // Contrast, light and dark: text pairs reach 7 to 1 (AAA), bars and outlines 3 to 1.
  [['light', light], ['dark', Object.assign({}, light, dark)]].forEach(([name, t]) => {
    [['--ink', '--paper'], ['--ink', '--card'], ['--muted', '--paper'], ['--muted', '--card'], ['--accent', '--paper'], ['--accent', '--card']].forEach(([f, g]) => {
      const c = contrast(t[f] || '', t[g] || '');
      if (c == null || c < 7) bad.push(name + ': ' + f + ' on ' + g + ' is ' + (c == null ? 'not a color' : c.toFixed(2)) + ' to 1, under 7');
    });
  });
  const first = light['--pj-first'], second = light['--pj-second'];
  [['--pj-first', first], ['--pj-second', second]].forEach(([n, c]) => {
    if (!OKABE_ITO.includes(String(c || '').toUpperCase())) bad.push(n + ' is not an Okabe and Ito color');
    const a = contrast(c || '', light['--paper'] || ''), b = contrast(c || '', light['--pj-track'] || '');
    if (a == null || a < 3 || b == null || b < 3) bad.push(n + ' is under 3 to 1 against the page or the bar track');
  });
  if (!first || !second || first.toUpperCase() === second.toUpperCase()) bad.push('the first and second round are the same color');
  const seen = new Set();
  for (let i = 0; i < 6; i++) {
    const c = String(light['--pj-g' + i] || '').toUpperCase();
    if (!OKABE_ITO.includes(c)) bad.push('--pj-g' + i + ' is not an Okabe and Ito color');
    if (seen.has(c)) bad.push('--pj-g' + i + ' repeats a group color');
    seen.add(c);
  }
  // Color is never alone: the rounds differ in pattern and carry names, bars carry numerals' swatches.
  const one = rules.filter((r) => /stage-rounds-key \.is-first::before/.test(r.sel))[0], two = rules.filter((r) => /stage-rounds-key \.is-second::before/.test(r.sel))[0];
  if (!one || !two || !/repeating-linear-gradient/.test(one.decls.background || '') || /repeating-linear-gradient/.test(two.decls.background || '')) bad.push('the first round is not hatched while the second is solid');
  // Every text part of the projector has a size of its own.
  MUST_SIZE.forEach((s) => { if (!rules.some((r) => r.sel.split(',').some((x) => x.trim().endsWith(s) || x.includes(' ' + s)) && r.decls['font-size'] != null)) bad.push('no projector size for ' + s); });
  return bad;
}

test('the projector sheet meets the reading rules: sizes, scale, weights, contrast, margin, fade, color pairs', () => {
  assert.deepEqual(problems(css), []);
});

test('negative controls: each way to fall short is seen', () => {
  const n = (extra) => problems(css + '\n' + extra).length;
  assert.ok(n('body[data-projector] .stage-note { font-size: 18px; }') >= 2, 'an 18 px caption, and one that does not scale');
  assert.ok(n('body[data-projector] .stage-note { font-size: 28px; }') >= 1, 'a fixed 28 px does not scale');
  assert.ok(n('body[data-projector] .stage-note { font-size: calc(var(--u) * 1.2); }') >= 1, 'a caption under 28 px');
  assert.ok(n('body[data-projector] .stage-note { font-weight: 400; }') >= 1, 'a thin weight');
  assert.ok(n('.stage-note { font-size: calc(var(--u) * 2); }') >= 1, 'a rule that would also reach the Meet stage');
  assert.ok(n('body[data-projector] .stage-note { transform: translateY(4px); }') >= 1, 'a slide');
  assert.ok(n('body[data-projector] .stage-note { transition-property: transform; }') >= 1, 'a transition that is not a fade');
  assert.ok(n('@keyframes x { from { opacity: 0 } to { opacity: 1 } }') >= 1, 'a keyframe animation');
  assert.ok(problems(css.replace('--muted: #26302B;', '--muted: #8A9791;')).length >= 1, 'a pale muted text');
  assert.ok(problems(css.replace('--pj-second: #D55E00;', '--pj-second: #0072B2;')).length >= 1, 'the same color for both rounds');
  assert.ok(problems(css.replace('--pj-g3: #CC79A7;', '--pj-g3: #0072B2;')).length >= 1, 'a repeated group color');
  assert.ok(problems(css.replace('--pj-first: #0072B2;', '--pj-first: #FF00FF;')).length >= 1, 'a color outside the safe set');
  assert.ok(problems(css.replace('padding: 5vh 5vw; gap: calc(var(--u) * 1.2); }\nbody[data-projector] .open-board', 'padding: 1vh 1vw; gap: calc(var(--u) * 1.2); }\nbody[data-projector] .open-board')).length >= 1, 'no safe margin');
  assert.ok(problems(css.replace('repeating-linear-gradient(135deg', 'linear-gradient(135deg')).length >= 1, 'a first round that is not hatched');
  assert.ok(problems(css.replace(/body\[data-projector\] \.room-note-text \{[^}]*font-size:[^;]*;/, 'body[data-projector] .room-note-text {')).length >= 1, 'a text part with no size of its own');
  assert.equal(n('body[data-projector] .stage-note { font-size: calc(var(--u) * 2); }'), 0, 'and a good rule passes');
});

test('the dark ground, asked for with ?dark, is as readable', () => {
  assert.match(css, /html:root\[data-theme="dark"\] body\[data-projector\]/);
});

test('long lists are capped, newest first, with a count of the rest', () => {
  const list = Array.from({ length: 40 }, (_, i) => 'idea ' + (i + 1));
  const r = PL.recent(list, PL.CAPS.notes);
  assert.equal(r.shown.length, 12);
  assert.equal(r.more, 28);
  assert.equal(r.shown[r.shown.length - 1], 'idea 40', 'the newest is last');
  assert.equal(r.shown[0], 'idea 29');
  assert.deepEqual(PL.recent(list.slice(0, 5), PL.CAPS.notes), { shown: list.slice(0, 5), more: 0 }, 'a short list is whole');
  const w = PL.top(list, PL.CAPS.words);
  assert.equal(w.shown.length, 24);
  assert.equal(w.more, 16);
  assert.equal(w.shown[0], 'idea 1');
  assert.equal(PL.moreText(28), 'and 28 more');
  assert.deepEqual(PL.recent(null, 5), { shown: [], more: 0 });
  assert.ok(PL.CAPS.notes <= 12 && PL.CAPS.debrief <= 6, 'caps small enough for the grid the sheet draws');
  // Negative control: a cap that is not applied would show all 40.
  assert.notEqual(PL.recent(list, 40).shown.length, 12);
});

test('the stage script applies the caps and the shapes on the projector only', () => {
  const js = read('assets/addon-stage.js');
  assert.match(js, /projector && window\.ProjectorLib \? window\.ProjectorLib\.recent\(view\.notes/);
  assert.match(js, /projector && window\.ProjectorLib \? window\.ProjectorLib\.top\(count\.words/);
  assert.match(js, /projector && window\.ProjectorLib \? window\.ProjectorLib\.recent\(v\.notes/);
  assert.match(js, /if \(!projector \|\| !PL\) return document\.createDocumentFragment\(\)/, 'no shape outside the projector');
  assert.match(js, /var floor = projector \? 0\.86 : 0\.4/, 'the fit never shrinks projector text under 24 px');
  assert.ok(28 * 0.86 >= 24, 'the shrink floor keeps 28 px text at 24 or more');
});

test('each table group has its own shape, and the shapes are six different outlines', () => {
  assert.equal(PL.SHAPES.length, 6);
  assert.equal(new Set(PL.SHAPES).size, 6);
  assert.deepEqual(['A', 'B', 'C', 'D', 'E', 'F'].map(PL.groupIndex), [0, 1, 2, 3, 4, 5]);
  assert.equal(PL.groupIndex('G'), 0, 'the seventh group starts again');
  assert.equal(PL.groupIndex('7'), 0);
  assert.equal(PL.groupIndex('b'), 1);
  assert.equal(PL.groupIndex(''), 0);
  assert.notEqual(PL.groupIndex('A'), PL.groupIndex('B'), 'negative control: two neighbors differ');
});

test('only the projector page loads the sheet and the library; the Meet and Zoom stage stays as it was', () => {
  const p = read('stage/index.html'), a = read('addon/stage/index.html');
  assert.match(p, /<body[^>]*data-projector/);
  assert.match(p, /\/assets\/projector\.css/);
  assert.match(p, /\/assets\/projector-lib\.js/);
  assert.doesNotMatch(a, /projector\.css|projector-lib/);
  assert.doesNotMatch(a, /data-projector/);
  assert.ok(!/projector\.css|\[data-projector\]/.test(read('assets/site.css').replace(/\.is-projector[^\n]*/g, '')), 'site.css has no projector sheet rule beyond the ones already there');
});
