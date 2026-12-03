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
  assert.equal(r.text, '## A chart\n\n![Sales by month](https://drive.google.com/thumbnail?id=x&sz=w2000)');
  assert.equal(r.count, 1);
});

test('a picture sits beside a few plain points, but gets its own slide next to a table', () => {
  const r = L.slide({ texts: [title('Team'), body(['Carlos', 'Diane'])], picture: '', pictureUrl: 'https://x/y.png' });
  assert.equal(r.text, '## Team\n\n- Carlos\n- Diane\n\n![](https://x/y.png)');
  const t = L.slide({ texts: [title('Data')], tables: [[['A', 'B'], ['1', '2']]], picture: 'Logo', pictureUrl: 'https://x/y.png' });
  assert.equal(t.count, 2);
  assert.match(t.text, /^## Data\n\n!\[Logo\]\(https:\/\/x\/y\.png\)\n\n---\n\n## Data\n\n```sheet/);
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

test('a paragraph-length point goes to the spoken words, word for word', () => {
  const para = Array.from({ length: 30 }, (_, i) => 'w' + i).join(' ');
  const r = L.slide({ texts: [title('Thanks'), body(['Short point', para])] });
  assert.match(r.text, /- Short point\n\n> w0 w1/);
  assert.ok(r.look.includes('long'));
});

test('a picture description that is only a file name or path is left empty', () => {
  assert.equal(L.alt('E:\\Point of View Sculpture\\f0391100 corrected.jpg'), '');
  assert.equal(L.alt('Picture 3.png'), '');
  assert.equal(L.alt('/Users/someone/chart.png'), '');
  assert.equal(L.alt('A chart of sales by month'), 'A chart of sales by month');
});

test('a chart comes in as a chart slide drawn from its own numbers', () => {
  const r = L.slide({ texts: [title('Enrollment')], charts: [{ kind: 'bar', names: ['2010', '2011'], series: [{ name: 'Fall', values: [120, 135.5] }, { name: 'Spring', values: [100, null] }] }] });
  assert.match(r.text, /```sheet\n---\nchart: bar\n---\nName \| Fall:number \| Spring:number\n--- \| --- \| ---\n2010 \| 120 \| 100\n2011 \| 135\.5 \| \n```/);
  const g = M.grid('---\nchart: bar\n---\nName | Fall:number\n--- | ---\n2010 | 120\n');
  assert.equal(g.chart, 'bar');
});

test('two text boxes side by side become Two columns', () => {
  const left = { ph: 'body', x: 100, y: 200, paras: [{ text: 'Pros', lvl: 0 }, { text: 'Cheap', lvl: 0 }] };
  const right = { ph: 'body', x: 5000, y: 200, paras: [{ text: 'Cons', lvl: 0 }, { text: 'Slow', lvl: 0 }] };
  const r = L.slide({ texts: [title('Trade-offs'), left, right] });
  assert.equal(r.text, '## Trade-offs {.two}\n\n- Pros\n- Cheap\n\n|\n\n- Cons\n- Slow');
});

test('a numbered list of five or more becomes a path, stop by stop', () => {
  const b = body(['a', 'b', 'c', 'd', 'e']); b.numbered = true;
  assert.match(L.slide({ texts: [title('Steps'), b] }).text, /kind: path/);
});

test('a link keeps its address in the spoken words', () => {
  const r = L.slide({ texts: [title('Read more'), body([{ text: 'The report', lvl: 0, links: ['https://example.org/r'] }])] });
  assert.match(r.text, /- The report\n\n> The report: https:\/\/example\.org\/r/);
});

test('a table built with merged cells closes up: its banner row becomes the title, empty columns go', () => {
  const N = null;
  const t = [['Which car would you buy?', N, N, N], ['Sedan', '', 'Hatch', ''], ['13', '', '6', ''], ['Sedan was preferred.', N, N, N]];
  const r = L.slide({ texts: [], tables: [t] });
  assert.equal(r.text, '## Which car would you buy?\n\n```sheet\nSedan | Hatch\n--- | ---\n13 | 6\n```\n\n> Sedan was preferred.');
});

test('a slide with a chart and a table keeps the chart and says so', () => {
  const r = L.slide({ texts: [title('Cars')], tables: [[['Sedan', 'Hatch'], ['13', '6']]], charts: [{ kind: 'pie', names: ['Sedan', 'Hatch'], series: [{ name: 'Votes', values: [13, 6] }] }] });
  assert.match(r.text, /chart: pie/);
  assert.ok(!/Sedan \| Hatch\n/.test(r.text));
  assert.ok(r.look.includes('table'));
});

test('a slide with words that ends on its picture gets a notes line after it, so the next slide is kept', () => {
  const S = createRequire(import.meta.url)('../../assets/slides-lib.js');
  const out = S.deck('## A\n\n- x\n\n![p](https://x/y.png)\n\n---\n\n## B\n\n- z\n\n---\n\n## C\n\n![p](https://x/y.png)');
  assert.match(out, /!\[p\]\(https:\/\/x\/y\.png\)\n\n> \.\n\n---\n\n## B/);
  assert.match(out, /## C\n\n!\[p\]\(https:\/\/x\/y\.png\)$/, 'a picture-only slide is left alone');
});

test('a lead-in line over its sub-points keeps the sub-points on the slide', () => {
  const r = L.slide({ texts: [title('The problem'), body(['Under-used because of', { text: 'the research', lvl: 1 }, { text: 'its style', lvl: 1 }, { text: 'a detail', lvl: 2 }])] });
  assert.equal(r.text, '## The problem\n\n- Under-used because of\n- the research\n- its style\n\n> a detail');
});

test('a PDF page is a picture slide described by its own words, cut near 300 letters', () => {
  assert.equal(L.pageSlide('  Week 3 [draft]  ', 'https://x/p1.jpg'), '![Week 3 draft](https://x/p1.jpg)');
  const long = L.pageSlide(Array.from({ length: 100 }, () => 'word').join(' '), 'https://x/p.jpg');
  assert.ok(long.length < 330 && long.includes('…'));
});

test('a PDF counts a run of build steps as one slide for its minutes', () => {
  assert.equal(L.pdfSlides(['Motivation', 'Motivation one', 'Motivation one two', 'Results', 'Thanks']), 3);
  assert.equal(L.pdfSlides(['A b', 'C d', 'E f']), 3);
});
