import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const T = require('../../assets/board-templates-lib.js');
const B = require('../../assets/board-lib.js');

test('a board starts blank, two columns, a timeline, a map, or four parts, and blank keeps nothing', () => {
  assert.deepEqual(T.SHAPES.map((s) => s.key), ['blank', 'columns', 'timeline', 'map', 'parts']);
  assert.equal(T.clean(null), null);
  assert.equal(T.clean({ shape: 'blank', labels: ['x'] }), null);
  assert.equal(T.clean({ shape: 'spiral' }), null);
  assert.deepEqual(T.clean({ shape: 'columns', labels: ['  Human  shaped ', 'Computer shaped', 'extra'] }), { shape: 'columns', labels: ['Human shaped', 'Computer shaped'] });
  assert.deepEqual(T.clean({ shape: 'columns', labels: ['', ''] }), { shape: 'columns' }, 'empty labels are not kept');
  assert.deepEqual(T.clean({ shape: 'timeline', marks: 40 }), { shape: 'timeline', marks: 5 }, 'marks out of range fall back');
  assert.deepEqual(T.clean({ shape: 'timeline', marks: '7', prompt: ' When did it break? ' }), { shape: 'timeline', marks: 7, prompt: 'When did it break?' });
  assert.equal(T.clean({ shape: 'map', labels: ['x'.repeat(90)] }).labels[0].length, 60);
  assert.equal(T.clean({ shape: 'map', marks: 4 }).marks, undefined, 'only a timeline has marks');
});

test('a setting that cannot be kept says why, in a sentence', () => {
  assert.equal(T.problem(null), null);
  assert.equal(T.problem({ shape: 'columns', labels: ['a', 'b'] }), null);
  assert.match(T.problem({ shape: 'circle' }), /Choose how/);
  assert.match(T.problem({ shape: 'map', labels: ['a', 'b', 'c', 'd', 'e'] }), /four labels/);
  assert.match(T.problem({ shape: 'map', labels: ['x'.repeat(61)] }), /60 characters/);
  assert.match(T.problem({ shape: 'timeline', marks: 13 }), /2 to 12/);
  assert.match(T.problem({ shape: 'timeline', marks: 1.5 }), /2 to 12/);
  assert.match(T.problem({ shape: 'parts', prompt: 'x'.repeat(301) }), /300/);
});

test('four parts take the plan’s other four parts, or else the leader names them', () => {
  assert.deepEqual(T.routineHeadings(['Plans', 'Apps', 'Next round', 'Questions']), ['Plans', 'Apps', 'Next round', 'Questions']);
  assert.equal(T.routineHeadings(['Only', 'three', 'parts']), null);
  assert.equal(T.routineHeadings([]), null);
  assert.equal(T.ROUTINE, undefined, 'no fixed list of four stands in for the five-part hour');
});

test('a part’s board takes its own prompt, or what its rooms are for', () => {
  assert.equal(T.fromScene({ kind: 'design', config: {} }), null);
  assert.deepEqual(T.fromScene({ kind: 'design', config: { board: { shape: 'columns', prompt: 'Sort these' } } }), { shape: 'columns', prompt: 'Sort these' });
  assert.equal(T.fromScene({ kind: 'rooms', config: { prompt: 'Compare and agree', board: { shape: 'parts' } } }).prompt, 'Compare and agree');
  assert.equal(T.fromScene({ kind: 'rooms', config: { prompt: 'Compare', board: { shape: 'parts', prompt: 'Own' } } }).prompt, 'Own');
  assert.equal(T.fromScene({ kind: 'design', config: { prompt: 'ignored', board: { shape: 'map' } } }).prompt, undefined, 'a board part’s heading is its own');
});

const all = (els) => els.every((e) => e.locked === true && /^tpl-/.test(e.id) && T.isTemplate(e));
const rects = (els) => els.filter((e) => e.type === 'rectangle');
const texts = (els) => els.filter((e) => e.type === 'text').map((e) => e.text.replace(/\n/g, ' '));

test('each template is locked elements with fixed ids, laid the same every time', () => {
  for (const s of ['columns', 'timeline', 'map', 'parts']) {
    const a = T.elements({ shape: s, labels: ['A', 'B', 'C', 'D'], prompt: 'The prompt' }, 5);
    const b = T.elements({ shape: s, labels: ['A', 'B', 'C', 'D'], prompt: 'The prompt' }, 99);
    assert.ok(a.length > 1, s);
    assert.ok(all(a), s + ': every element locked, every id tpl-');
    assert.deepEqual(a.map((e) => e.id), b.map((e) => e.id), s + ': the same ids every time');
    assert.equal(new Set(a.map((e) => e.id)).size, a.length, s + ': no id twice');
    assert.equal(new Set(a.map((e) => e.index)).size, a.length, s + ': each its own place in the order');
    assert.equal(a[0].type, 'text');
    assert.equal(a[0].text, 'The prompt', s + ': the prompt is the heading');
    assert.ok(a.slice(1).every((e) => e.y >= a[0].y + a[0].height), s + ': everything else sits under the heading');
  }
  assert.deepEqual(T.elements(null), []);
  assert.deepEqual(T.elements({ shape: 'blank' }), []);
  const bare = T.elements({ shape: 'map' });
  assert.equal(texts(bare).length, 0, 'no prompt and no labels draws no words');
});

test('two columns are two frames with the labels the leader typed', () => {
  const els = T.elements({ shape: 'columns', labels: ['Human shaped', 'Computer shaped'] });
  const r = rects(els);
  assert.equal(r.length, 2);
  assert.ok(r[0].x + r[0].width < r[1].x, 'side by side, apart');
  assert.equal(r[0].width, r[1].width);
  assert.deepEqual(texts(els), ['Human shaped', 'Computer shaped']);
});

test('a timeline is one line with the number of marks asked for, and its two ends', () => {
  for (const n of [2, 5, 12]) {
    const els = T.elements({ shape: 'timeline', marks: n, labels: ['Monday', 'Friday'] });
    const lines = els.filter((e) => e.type === 'arrow' || e.type === 'line');
    const axis = lines.filter((e) => e.points[1][1] === 0), ticks = lines.filter((e) => e.points[1][0] === 0);
    assert.equal(axis.length, 1);
    assert.equal(axis[0].endArrowhead, 'arrow');
    assert.equal(ticks.length, n, n + ' marks');
    const xs = ticks.map((t) => t.x);
    const steps = xs.slice(1).map((x, i) => x - xs[i]);
    assert.ok(steps.every((d) => Math.abs(d - steps[0]) < 0.01 && d > 0), 'evenly apart, left to right');
    assert.ok(ticks.every((t) => t.y < axis[0].y && t.y + t.points[1][1] > axis[0].y), 'each mark crosses the line');
    assert.deepEqual(texts(els), ['Monday', 'Friday']);
  }
});

test('a map is two crossing axes with a label at each end', () => {
  const els = T.elements({ shape: 'map', labels: ['Slow', 'Fast', 'Cheap', 'Costly'] });
  const ax = els.filter((e) => e.type === 'arrow');
  assert.equal(ax.length, 2);
  assert.ok(ax.every((a) => a.startArrowhead === 'arrow' && a.endArrowhead === 'arrow'));
  const [h, v] = ax;
  assert.ok(v.x > h.x && v.x < h.x + h.points[1][0] && h.y > v.y && h.y < v.y + v.points[1][1], 'they cross in the middle');
  const t = Object.fromEntries(els.filter((e) => e.type === 'text').map((e) => [e.text, e]));
  assert.ok(t.Slow.x < v.x && t.Fast.x + t.Fast.width <= h.x + h.points[1][0] + 1 && t.Fast.x > v.x, 'left and right ends');
  assert.ok(t.Costly.y < h.y && t.Cheap.y > h.y, 'top and bottom ends');
});

test('four parts are four frames in two rows, and a note starts in the first', () => {
  const four = ['Your plans from last week', 'One lesson from the method', 'Plan your next week', 'Your questions'];
  const els = T.elements({ shape: 'parts', labels: four, prompt: 'This week' });
  const r = rects(els);
  assert.equal(r.length, 4);
  assert.equal(new Set(r.map((e) => e.y)).size, 2);
  assert.deepEqual(texts(els).slice(1), four);
  const spot = B.noteSpot(els, null);
  assert.ok(spot.x >= r[0].x && spot.x + spot.w <= r[0].x + r[0].width && spot.y >= r[0].y && spot.y + spot.h <= r[0].y + r[0].height, 'BoardLib places a note inside the first part');
});

test('the whole template fits Meet’s stage beside a tile at 60 percent, so notes stay readable', () => {
  // The board on a 765 by 430 stage leaves 725 by 258 between its toolbars
  // (board.js fit: canvasOffsets 76, 20, 96, 20), shrinks by 0.96, and
  // Excalidraw rounds a fit down to its tenth (measured: 0.29 drew at 20%).
  const zoom = (w, h) => Math.floor(Math.min(725 / w, 258 / h) * 0.96 * 10 + 1e-9) / 10;
  for (const s of ['columns', 'timeline', 'map', 'parts']) {
    const els = T.elements({ shape: s, labels: ['A label', 'Another', 'Third', 'Fourth'], prompt: 'Where do these go, and why?' });
    const w = Math.max(...els.map((e) => e.x + e.width)) - Math.min(...els.map((e) => e.x));
    const h = Math.max(...els.map((e) => e.y + e.height)) - Math.min(...els.map((e) => e.y));
    assert.ok(zoom(w, h) >= 0.6, s + ': drawn at ' + zoom(w, h) + ' (' + w + ' by ' + Math.round(h) + ')');
  }
});

test('a note starts under a frame’s label, inside the frame, in every framed template', () => {
  for (const s of ['columns', 'parts']) {
    const els = T.elements({ shape: s, labels: ['First', 'Second', 'Third', 'Fourth'] });
    const f = rects(els)[0], label = els.find((e) => e.type === 'text');
    const spot = B.noteSpot(els, null);
    assert.ok(spot.y >= label.y + label.height && spot.y + spot.h <= f.y + f.height && spot.x >= f.x && spot.x + spot.w <= f.x + f.width, s);
  }
});

test('a board starts from its template only when nothing was ever on it', () => {
  const laid = T.elements({ shape: 'columns' });
  assert.equal(T.needed([], laid), true);
  assert.equal(T.needed(undefined, laid), true);
  assert.equal(T.needed([{ id: 'x', isDeleted: true }], laid), false, 'erased work still counts');
  assert.equal(T.needed([{ id: 'note' }], laid), false);
  assert.equal(T.needed([], []), false, 'a blank board lays nothing');
});

test('the editors’ picture draws every frame, line, and word, escaped', () => {
  const els = T.elements({ shape: 'timeline', marks: 4, labels: ['<b>Then</b>', 'Now'], prompt: 'A & B' });
  const svg = T.svg(els, 'How the board starts');
  assert.match(svg, /^<svg [^>]*viewBox="/);
  assert.equal((svg.match(/<line /g) || []).length, 5);
  assert.match(svg, /marker-end="url\(#bt-arrow\)"/);
  assert.match(svg, /&lt;b&gt;Then&lt;\/b&gt;/);
  assert.match(svg, /A &amp; B/);
  assert.doesNotMatch(svg, /<b>/);
  assert.equal((T.svg(T.elements({ shape: 'parts' })).match(/<rect /g) || []).length, 4);
});

test('a part’s setting in a few words', () => {
  assert.equal(T.says(null), null);
  assert.equal(T.says({ shape: 'columns', labels: ['Keep', 'Cut'] }), 'Two columns: Keep, Cut');
  assert.equal(T.says({ shape: 'timeline', marks: 6, labels: ['Monday', 'Friday'] }), 'Timeline, 6 marks: Monday to Friday');
  assert.equal(T.says({ shape: 'map' }), 'Map (2×2)');
});
