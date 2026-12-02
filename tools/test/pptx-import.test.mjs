import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const L = createRequire(import.meta.url)('../../assets/pptx-import-lib.js');
const M = createRequire(import.meta.url)('../../assets/slide-model.js');

const body = (lines, y = 2) => ({ ph: 'body', x: 1, y, paras: lines.map(t => typeof t === 'string' ? { text: t, lvl: 0 } : t) });
const title = (t) => ({ ph: 'title', x: 1, y: 1, paras: [{ text: t, lvl: 0 }] });

test('a short slide keeps its title word for word and its points, with notes as spoken words', () => {
  const r = L.slide({ texts: [title('Why prototypes matter'), body(['They are cheap', 'They teach fast'])], notes: ['Say this aloud'] });
  assert.equal(r.text, '## Why prototypes matter\n\n- They are cheap\n- They teach fast\n\n> Say this aloud');
  assert.deepEqual(r.look, []);
});

test('five to eight points become a kinetic slide that shows them one at a time', () => {
  const r = L.slide({ texts: [title('Six steps'), body(['a', 'b', 'c', 'd', 'e', 'f'])] });
  assert.match(r.text, /```kinetic\n---\nkind: stack\n---\n- a\n- b\n- c\n- d\n- e\n- f\n```/);
  assert.deepEqual(r.look, ['kinetic']);
  const parsed = M.slides(r.text)[0];
  assert.ok(parsed, 'the slide model reads it');
});

test('past eight points, the rest go to the spoken words; sub-points too; nothing is rewritten', () => {
  const pts = Array.from({ length: 10 }, (_, i) => 'Point ' + (i + 1));
  const r = L.slide({ texts: [title('Ten'), body(pts.concat([{ text: 'A detail', lvl: 1 }]))] });
  assert.match(r.text, /- Point 8\n```/);
  assert.match(r.text, /> Point 9\n> Point 10\n> A detail$/);
  assert.deepEqual(r.look.sort(), ['kinetic', 'long', 'sub']);
});

test('a cover slide uses the Title layout with its subtitle as the line under it', () => {
  const r = L.slide({ texts: [{ ph: 'ctrTitle', x: 1, y: 1, paras: [{ text: 'Week 3', lvl: 0 }] }, { ph: 'subTitle', x: 1, y: 2, paras: [{ text: 'Seeing it work', lvl: 0 }] }] });
  assert.equal(r.text, '## Week 3 {.title}\n\nSeeing it work');
});

test('a slide with no title takes its first line as the title; footers and slide numbers are left out', () => {
  const r = L.slide({ texts: [body(['Only words here', 'And more']), { ph: 'sldNum', x: 9, y: 9, paras: [{ text: '4', lvl: 0 }] }] });
  assert.equal(r.text, '## Only words here\n\n- And more');
});

test('text that would read as deck syntax keeps its words without the marks', () => {
  assert.equal(L.clean('## not a heading'), 'not a heading');
  assert.equal(L.clean('> not a note'), 'not a note');
  assert.equal(L.clean('--- not a break'), 'not a break');
});

test('the deck leaves hidden slides out, counts them, and lists slides to look at', () => {
  const d = L.deck([
    { texts: [title('One'), body(['a'])] },
    { hidden: true, texts: [title('Hidden')] },
    { texts: [title('Two'), body(['a', 'b', 'c', 'd', 'e'])] }
  ]);
  assert.equal(d.slides, 2);
  assert.equal(d.hidden, 1);
  assert.deepEqual(d.looks, [{ n: 2, why: ['kinetic'] }]);
  assert.match(d.text, /^## One[\s\S]*\n\n---\n\n## Two/);
});

test('a picture comes in with its description and its address', () => {
  const r = L.slide({ texts: [title('A chart')], picture: 'Sales by month', pictureUrl: 'https://drive.google.com/thumbnail?id=x&sz=w2000' });
  assert.match(r.text, /!\[Sales by month\]\(https:\/\/drive\.google\.com\/thumbnail\?id=x&sz=w2000\)/);
});

test('a slide that becomes kinetic keeps its picture on a picture slide just before it', () => {
  const r = L.slide({ texts: [title('Six'), body(['a', 'b', 'c', 'd', 'e', 'f'])], picture: 'A chart', pictureUrl: 'https://drive.google.com/thumbnail?id=y&sz=w2000' });
  const parts = r.text.split('\n\n---\n\n');
  assert.equal(parts[0], '## Six\n\n![A chart](https://drive.google.com/thumbnail?id=y&sz=w2000)');
  assert.match(parts[1], /^## Six\n\n```kinetic/);
  assert.ok(r.look.includes('picture'));
});

test('the count and the slides to look at follow the slides the import made', () => {
  const d = L.deck([
    { texts: [title('One')] },
    { texts: [title('Six'), body(['a', 'b', 'c', 'd', 'e', 'f'])], picture: 'A chart', pictureUrl: 'https://x/y.png' },
    { texts: [title('Last'), body(['a', 'b', 'c', 'd', 'e'])] }
  ]);
  assert.equal(d.slides, 4);
  assert.deepEqual(d.looks.map(l => l.n), [3, 4]);
});

test('a table comes in as a table block, and then only four points stay', () => {
  const r = L.slide({ texts: [title('Results'), body(['a', 'b', 'c', 'd', 'e'])], tables: [[['Name', 'Count'], ['First', '3'], ['Second | x', '5']]] });
  assert.match(r.text, /```sheet\nName \| Count\n--- \| ---\nFirst \| 3\nSecond \/ x \| 5\n```/);
  assert.ok(!/kinetic/.test(r.text));
  assert.match(r.text, /> e$/);
});
