// An open room never shows app, GitHub, cohort, or repository words
// (ADDON-DESIGN.md, "Words for the session in the call", December 4, 2026).
// Ben: "I don't know why we continue to use the language of 'show my app' in
// non-cohort sessions that likely have nothing to do with app development."
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
const W = req('../../assets/panel-words.js');
const A = req('../../assets/addon-lib.js');
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const NEVER = /\b(apps?|github|repositor(?:y|ies)|cohorts?)\b/i;

// Every value in a words table, functions called with a sample.
function values(t) {
  return Object.entries(t).map(([k, v]) => [k, typeof v === 'function' ? v('Ada', 'index.html') : v]);
}
// The words a script puts on screen: its string literals that read as words
// (a capital first letter and a lowercase letter), outside comments.
function screenStrings(src) {
  const out = [];
  src.split('\n').forEach((line, i) => {
    if (/^\s*\/\//.test(line)) return;
    const code = line.replace(/\s\/\/ .*$/, '');
    const re = /'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"/g; let m;
    while ((m = re.exec(code))) {
      const s = m[1] ?? m[2];
      if (s && /^[A-Z…]/.test(s) && /[a-z]/.test(s) && /\s/.test(s)) out.push([i + 1, s]);
    }
  });
  return out;
}

test('the open room’s words table names no app, GitHub, cohort, or repository', () => {
  for (const [k, v] of values(W.words('open'))) assert.doesNotMatch(v, NEVER, k + ': ' + v);
  assert.equal(String(W.NEVER_OPEN), String(NEVER), 'the rule and the check are the same words');
});

test('both kinds of session say the same things, so a place never lacks its words', () => {
  const cohort = Object.keys(W.words('cohort'));
  const open = Object.keys(W.words('open'));
  for (const k of cohort) assert.ok(open.includes(k), 'the open room has ' + k);
  assert.equal(W.words('anything else'), W.words('open'), 'a call that is not a cohort’s is an open room');
});

test('a cohort’s session keeps its app words, where learners build an app', () => {
  assert.equal(W.words('cohort').workLink, 'Show my app to everyone');
  assert.equal(A.siteWords({ ok: false, why: 'refuses' }), W.words('cohort').workRefused);
});

test('no words the open room’s panel draws name an app, GitHub, cohort, or repository', () => {
  const bad = screenStrings(read('assets/open-room.js')).filter(([, s]) => NEVER.test(s));
  assert.deepEqual(bad, []);
});

test('what an open room’s guest sees, and the leader’s Everyone else sees, show work, not an app', () => {
  const rooms = [
    { title: 'Ideas at play', worksOpen: true },
    { groups: [{ members: ['a'] }], workbook: { open: true, title: 'Reading notes' }, show: 'question', question: { open: true, prompt: 'Which idea first?', kind: 'choice', choices: ['A', 'B'] } },
    { show: 'board', board: 'What should we try next?' },
    {}
  ];
  for (const r of rooms) {
    const g = A.guestSees(r, { stageOn: true });
    const words = JSON.stringify(g);
    assert.doesNotMatch(words, NEVER, words);
  }
  const work = A.guestSees({ worksOpen: true }, {}).sections.filter((s) => s.kind === 'work')[0];
  assert.deepEqual(work.choices.map((c) => c.label), [W.words('open').routeStage, W.words('open').routeTab, W.words('open').routeScreen]);
});

test('the open room’s main stage, at its welcome and its end, names no app, cohort, or GitHub', () => {
  const html = read('addon/stage/index.html');
  for (const view of ['roomend', 'roomwelcome']) {
    const m = new RegExp('data-view="' + view + '"[\\s\\S]*?\\n      </div>').exec(html);
    assert.ok(m, view + ' is on the stage');
    const text = m[0].replace(/<[^>]+>/g, ' ');
    assert.doesNotMatch(text, NEVER, view);
    assert.doesNotMatch(text, /\bphone\b/i, view + ' never says phone');
  }
  const stage = screenStrings(read('assets/addon-stage.js')).filter(([, s]) => /repositor|host\b/i.test(s));
  assert.deepEqual(stage, [], 'an open room’s page on the stage names no repository or host');
});

test('an open room’s tools are named for what the leader does to the room', () => {
  const src = read('assets/open-room.js');
  const tools = /var TOOLS = (\[.*\]);/.exec(src)[1];
  const names = JSON.parse(tools.replace(/'/g, '"')).map((t) => t[1]);
  assert.ok(!names.includes('Show your work'), 'Show your work is the learner’s verb; the leader asks for work');
  assert.ok(names.includes(W.words('open').askWork) || /askWork/.test(src), 'the leader’s tile asks for work');
});

test('each way to answer has one name, on the Plan page and in the panel', () => {
  const L = req('../../assets/live-lib.js');
  const asks = JSON.parse(/var ASKS = (\[.*?\]);/.exec(read('assets/plan.js'))[1].replace(/'/g, '"'));
  for (const [key, name] of asks) assert.equal(L.questionKind(key).name, name, key);
  assert.match(read('assets/open-room.js'), /L\.questionKind\(k\)\.name/, 'the open room’s Ask a question takes the same names');
});

test('a sort’s piles and cards are named apart in Learners see', () => {
  const g = A.learnerSees({ question: { prompt: 'Sort these', kind: 'sort', points: 3, labels: ['Keep', 'Cut', 'Not sure', 'Sign in', 'Search', 'Share', 'Print', 'Help'] } });
  const q = g.sections.filter((s) => s.kind === 'question')[0];
  assert.deepEqual(q.piles, ['Keep', 'Cut', 'Not sure']);
  assert.deepEqual(q.cards, ['Sign in', 'Search', 'Share', 'Print', 'Help']);
  assert.equal(q.choices, null, 'never one row mixing piles with cards');
});

test('See the answers after answering is chosen for one question at a time', () => {
  const src = read('assets/addon.js');
  assert.match(src, /askFields\.reset\(\); \$\('\[data-ask-after\]'\)\.checked = false;/, 'the box clears once its question is asked');
  assert.doesNotMatch(src, /\$\('\[data-ask-after\]'\)\.checked \|\| !!q\.see_after/, 'a planned question follows its plan, not a box left ticked');
});

// The open room's last words go to the page about the add-on and building a
// session (Ben, December 4, 2026: "Using your own call is the right call to
// action at the end of a session."), from one place, and that page offers
// both ways in.
test('Use it in your own call goes to /meet/ from the stage, the panel, and the room page', () => {
  const W0 = W.words('open');
  assert.equal(W0.endLink, 'Use it in your own call');
  assert.equal(W0.endHref, '/meet/');
  assert.match(read('addon/stage/index.html'), /<a href="\/meet\/"[^>]*data-w="endLink" data-w-href="endHref">/);
  assert.match(read('assets/addon-stage.js'), /data-w-href/);
  assert.match(read('assets/open-room.js'), /out\(W\.endLink, W\.endHref\)/);
  assert.match(read('room/index.html'), /<a href="\/meet\/">Use it in your own call<\/a>/);
});

test('/meet/ offers Build a session and Get the add-on, and keeps the anchors other pages link to', () => {
  const page = read('meet/index.html');
  assert.match(page, /<a class="btn-primary" href="\/plan\/">Build a session<\/a>/);
  assert.match(page, /<a class="btn-secondary" href="https:\/\/workspace\.google\.com\/marketplace\/app\/human_shaped\/1086485459450"[^>]*>Get the add-on<svg class="ext-icon"[^>]*>.*?\(opens in a new tab\)<\/span><\/a>/);
  for (const id of ['add', 'never', 'cohort']) assert.match(page, new RegExp('id="' + id + '"'), '#' + id);
  assert.match(page, /href="\/meet\/before\/"/);
  assert.doesNotMatch(page.replace(/<!--[\s\S]*?-->/g, ''), /share a link|\bhost\b|\bjust\b|\beasy\b|\bquick\b|—/i);
});

// Real call, December 4, 2026: a Drive session with no slides said "The
// welcome is on the stage. Your slides are in Slides." Only what is true.
test('the stage line says what is on the stage and never claims slides', () => {
  assert.equal(W.stageLine('blank', true), 'The stage is clear.');
  assert.equal(W.stageLine('welcome', false), 'The main stage is closed.');
  assert.equal(W.stageLine('welcome', true), 'The welcome is on the stage.');
  assert.doesNotMatch(read('assets/open-room.js'), /Your slides are in Slides/);
});

test('the open room says what is up, so a workbook part does not claim the welcome', () => {
  assert.equal(W.stageLine('workbook', true), 'The workbook is on the stage.');
  assert.equal(W.stageLine('video', true), 'The video is on the stage.');
  assert.equal(W.stageLine('workbook', false), 'The main stage is closed.');
});
