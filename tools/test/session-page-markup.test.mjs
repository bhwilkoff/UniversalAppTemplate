// The session page's markup and stylesheet guards (research/cohorts/
// SESSION-PAGE-DESIGN.md). The first one is the class-collision guard: on
// December 8 (commit 5d285405d) three `.plan-board` rules were merged into
// one, so the session's list of parts became /plan/'s white, 16:10 whiteboard.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const css = readFileSync(join(ROOT, 'assets/site.css'), 'utf8');

// Every top-level rule: its selectors and its declarations.
function rules(source) {
  const out = [];
  const re = /(?<=^|\})\s*([^{}@][^{}]*)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(source))) out.push({ selectors: m[1].split(',').map((s) => s.trim()), body: m[2] });
  return out;
}

// What is wrong with a stylesheet's `.plan-board` rules, or an empty list.
function collisions(source) {
  const bad = [];
  const mine = rules(source).filter((r) => r.selectors.includes('.plan-board'));
  if (mine.length !== 1) bad.push('`.plan-board` has ' + mine.length + ' rules, not one');
  mine.forEach((r) => {
    if (/background\s*:\s*var\(--white\)/.test(r.body)) bad.push('`.plan-board` has a white background');
    if (/aspect-ratio\s*:\s*16\s*\/\s*10/.test(r.body)) bad.push('`.plan-board` is 16:10');
    if (/(^|[;\s])height\s*:/.test(r.body)) bad.push('`.plan-board` has a fixed height');
    if (/overflow\s*:\s*hidden/.test(r.body)) bad.push('`.plan-board` hides its overflow');
  });
  return bad;
}

test('the session list and the drawing frame no longer share a class', () => {
  assert.deepEqual(collisions(css), []);
  const drawing = rules(css).filter((r) => r.selectors.includes('.plan-drawing'));
  assert.equal(drawing.length, 1, '/plan/’s Draw together frame has its own rule');
  assert.match(drawing[0].body, /background\s*:\s*var\(--white\)/);
  assert.match(drawing[0].body, /overflow\s*:\s*hidden/);
});

test('only the drawing frame and stage pictures put a white surface on a page', () => {
  const white = rules(css).filter((r) => /background\s*:\s*var\(--white\)/.test(r.body) && r.selectors.some((s) => /plan-(board|drawing)|session|part-|run-/.test(s)));
  white.forEach((r) => assert.ok(r.selectors.every((s) => /plan-drawing/.test(s)), 'a white surface on ' + r.selectors.join(', ')));
});

test('the guard fails on the merged rule from 5d285405d (negative control)', () => {
  const merged = '.plan-board { display: grid; margin: 0; padding: 0; list-style: none; height: max(32rem, 100vh); position: relative; aspect-ratio: 16 / 10; overflow: hidden; background: var(--white); }';
  assert.ok(collisions(merged).length >= 3);
  assert.ok(collisions(merged + '\n.plan-board { display: block; }').length >= 4);
});

test('plan.js draws Draw together in the drawing frame', () => {
  const plan = readFileSync(join(ROOT, 'assets/plan.js'), 'utf8');
  assert.match(plan, /el\('div', 'plan-drawing'\)/);
  assert.doesNotMatch(plan, /'plan-board'\)/);
});

const page = readFileSync(join(ROOT, 'session/index.html'), 'utf8');
const sessionJs = readFileSync(join(ROOT, 'assets/session.js'), 'utf8');

test('the session page has no Save to my Drive, no separate next-session form, and one change dialog', () => {
  assert.doesNotMatch(page, /Save to my Drive|data-next-form|Before the next session/);
  assert.equal((page.match(/<dialog[^>]*data-change/g) || []).length, 1);
  assert.match(page, /Run it/);
});

test('no label puts who sees it inside its hint', () => {
  for (const m of page.matchAll(/<label[\s\S]*?<\/label>/g)) assert.doesNotMatch(m[0], /class="hint"[^>]*>\s*<span data-vis/);
});

test('session.js puts nothing after the title and adds a survey only on After', () => {
  assert.doesNotMatch(sessionJs, /head\.after\(|\$\('\[data-title\]'\)\.after/);
  assert.match(sessionJs, /function drawSurveyRow/);
  assert.doesNotMatch(sessionJs.slice(sessionJs.indexOf('function draw('), sessionJs.indexOf('function drawWhen')), /Add a survey/);
});
