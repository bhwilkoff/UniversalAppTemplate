import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const src = readFileSync(new URL('../../assets/open-room.js', import.meta.url), 'utf8');

test('in Zoom the start screen folds the rarer ways to open into one row', () => {
  assert.match(src, /if \(IN_ZOOM\) \{\s*var more = el\('details', 'open-more'\);/);
  assert.match(src, /More ways to open/);
  for (const t of ['Open the session from', 'Sessions I lead', 'Find a session shared']) assert.ok(src.includes(t), t);
});

test('a learner with a question live sees it first, with an open workbook folded under it', () => {
  assert.match(src, /if \(has\('question'\)\) \{ wbFold = el\('details', 'open-tool-fold'\)/);
  assert.match(src, /if \(has\('question'\)\) \{ answer\(pane\); if \(wbFold\) pane\.appendChild\(wbFold\); return; \}/);
});

test('a leader sees a workbook from an earlier part as one folded row', () => {
  assert.match(src, /if \(pnow && pnow\.kind !== 'workbook'\) \{\s*var stillOpen = el\('details', 'open-tool-fold'\)/);
});

test('the leader panel goes back to the top when the part changes', () => {
  assert.match(src, /newPart = partAt !== lastPartAt/);
  assert.match(src, /if \(newPart\) \{ var scroller = pane\.closest && pane\.closest\('\.p2-body'\); if \(scroller\) scroller\.scrollTop = 0; \}/);
});

test('a leader sees a video left up from an earlier part as one folded row', () => {
  assert.match(src, /if \(!vpart && room\.video && pnow && pnow\.kind !== 'video'\) \{\s*var vFold = el\('details', 'open-tool-fold'\)/);
});

test('in Zoom the header and learner panel are slimmed (audit L6, L7, L8, S3, S4)', () => {
  assert.match(src, /if \(tabs && !IN_ZOOM\) chips\.push/);
  assert.match(src, /IN_ZOOM \? 'Record in Drive'/);
  assert.match(src, /zoomBar\.insertBefore\(lab/);
  assert.match(src, /\(IN_ZOOM && before\.every\(function \(r\) \{ return r\.on; \}\)\) \? 'part' : 'before'/);
  assert.match(src, /el\('details', 'open-react-fold'\)/);
  assert.match(src, /el\('summary', null, 'Answers kept by the leader'\)/);
  assert.match(src, /pane\.appendChild\(IN_ZOOM \? keepsFold\(W\.keepsLine\)/);
});

test('in Zoom a finished clock stops saying Time is up after twenty seconds; elsewhere it stays', () => {
  const lib = readFileSync(new URL('../../assets/addon-lib.js', import.meta.url), 'utf8');
  const make = (search) => { const ctx = { location: { search }, window: {}, Math, Number, Date, JSON, Object, Array, String, RegExp, Promise, setTimeout, clearTimeout, console }; ctx.globalThis = ctx; vm.runInNewContext(lib, ctx); return ctx.window.AddonLib || ctx.AddonLib; };
  const Z = make('?in=zoom'), M = make('?c=abc');
  assert.equal(Z.timeLeft(1000, 1000 + 5000), 0);
  assert.equal(Z.timeLeft(1000, 1000 + 21000), null);
  assert.equal(M.timeLeft(1000, 1000 + 21000), 0);
  assert.equal(Z.timeLeft(10000, 4000), 6);
});

test('the People tab and start screen in Zoom (audit L11, L12, L13)', () => {
  assert.match(src, /var returning = IN_ZOOM && !joining && !ended && !!get\(DRIVE\)/);
  assert.match(src, /if \(IN_ZOOM && !saved\) \{\s*s\.hidden = true;/);
  assert.match(src, /if \(!IN_ZOOM\) g\.appendChild\(el\('p', 'small open-link', url\)\)/);
  assert.match(src, /A\.timeLeft\(room\.clock\.endsAt, Date\.now\(\)\) != null\) part\.appendChild\(btn\('Stop the clock'/);
});

test('the slide editor offers the text view only from a menu, never as a peer of the slide (Ben, December 11)', () => {
  const studio = readFileSync(new URL('../../assets/slide-studio.js', import.meta.url), 'utf8');
  assert.ok(!/\[\['Slide', false\], \['Text', true\]\]/.test(studio), 'no Slide/Text segmented control');
  assert.match(studio, /Edit as text \(advanced\)/);
  assert.match(studio, /Back to the slide/);
});

test('on a tablet in Zoom a dot or mark picture is capped by the height there is (iPad, December 11)', () => {
  const css = readFileSync(new URL('../../assets/site.css', import.meta.url), 'utf8');
  assert.match(css, /\.in-zoom\.zoom-mobile \.dot-field \.dot-pic \{ width: min\(100%, calc\(\(58dvh - 140px\) \* var\(--ar\)\)\); \}/);
});

test('a pile name in the narrow results table does not break mid-word (leader panel, December 11)', () => {
  const css = readFileSync(new URL('../../assets/site.css', import.meta.url), 'utf8');
  assert.match(css, /\.sort-results-pile \{ overflow-wrap: normal; word-break: normal;/);
});
