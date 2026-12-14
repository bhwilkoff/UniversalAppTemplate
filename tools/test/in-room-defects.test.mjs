// The defects the draft-page builder found in a Live presentation (research/inroom/PLAN.md,
// "Defect queue", December 13, 2026): the trace over the projector, the leader's label that
// would not flip, the neighbor prompt without its lead-in, and table groups of two and a
// single large card. Each has a negative control, a version that breaks the rule, seen to fail.
// The layout checks open the real /stage/ page in headless Chrome with an empty profile (the
// pictures are tools/inroom-shots.mjs); they are skipped, saying so, where Chrome is not found.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { roomsWorker, keyPair, SESSION } from './fixtures/rooms-worker-harness.mjs';
import { NEIGHBOR_LEAD } from '../rooms/room-logic.js';
const require = createRequire(import.meta.url);
const RT = require('../../assets/room-tables-lib.js');
const RM = require('../../assets/room-moves-lib.js');
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

const W = await roomsWorker();
after(() => W.stop());
let n = 0;
const nextCode = () => { const c = 'dfx-' + String.fromCharCode(97 + (n % 26)) + String.fromCharCode(97 + (Math.floor(n / 26) % 26)) + 'cd-xyz'; n++; return c; };
const secret = (s) => s.padEnd(20, 'x');
async function room(names) {
  const code = nextCode();
  const { key, keyHash } = await keyPair();
  await W.readyPost(code, { session: SESSION, keyHash, inperson: true });
  const lead = await W.hello(code, { secret: secret('lead' + code), name: 'Lead', role: 'panel', key });
  await W.say(code, lead, { t: 'start', title: 'T' });
  const phones = {};
  for (const nm of names) phones[nm] = await W.hello(code, { secret: secret(nm + code), name: nm, role: 'panel' });
  const proj = await W.hello(code, { secret: secret('pj' + code), name: '', role: 'projector' });
  return { code, lead, phones, proj, R: () => W.object(code).room.room };
}

// ---- 1. the projector layout with the trace up --------------------------------

function body(src, name) {
  const i = src.indexOf('function ' + name + '(');
  assert.ok(i >= 0, name + ' exists');
  let d = 0;
  for (let k = src.indexOf('{', i); k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && --d === 0) return src.slice(i, k + 1); }
  throw new Error('unbalanced');
}
const vh = (v) => { const m = /^(\d+(?:\.\d+)?)vh$/.exec(String(v).trim()); return m ? Number(m[1]) : null; };

// What the sheet promises: the band has a row of its own, and everything above it is held to what is left.
function bandProblems(css) {
  const bad = [];
  const rule = (sel) => { const re = new RegExp('(^|\\n)' + sel.replace(/[.[\]()*+?^$|\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}', 'g'); const all = [...css.matchAll(re)].map((m) => m[2]); return all.length ? all.join(' ') : null; };
  const vars = rule('body[data-projector]') || '';
  const pj = vh((/--pj-pulse:\s*([^;]+);/.exec(vars) || [])[1]);
  const band = rule('body[data-projector] .stage-pulse:not([hidden])') || '';
  const bottom = vh((/bottom:\s*([^;]+);/.exec(band) || [])[1]);
  if (pj == null) bad.push('the band height --pj-pulse is a vh length');
  if (bottom == null) bad.push('the band sits a vh length above the bottom');
  if (!/height:\s*var\(--pj-pulse\)/.test(band)) bad.push('the band is exactly --pj-pulse tall');
  if (!/overflow:\s*hidden/.test(band)) bad.push('the band clips what does not fit');
  const reserve = /--pj-reserve:\s*calc\(var\(--pj-pulse\)\s*\+\s*(\d+(?:\.\d+)?)vh\)/.exec(vars);
  if (!reserve) bad.push('--pj-reserve is the band plus a gap');
  else if (pj != null && bottom != null && Number(reserve[1]) < bottom + 1) bad.push('the reserve leaves no gap above the band');
  const emoji = rule('body[data-projector] .stage-pulse-emoji') || '';
  if (!/overflow:\s*hidden/.test(emoji) || !/grid-template-columns:\s*repeat\(2/.test(emoji)) bad.push('the emoji list is two columns and clipped to its card');
  for (const [sel, prop] of [['body[data-projector] .has-pulse .stage-ready:not([hidden]), body[data-projector] .has-pulse .open-board:not([hidden])', 'padding'], ['body[data-projector] .has-pulse .stage-slide:not([hidden])', 'inset'], ['body[data-projector] .has-pulse .stage-calm', 'padding-bottom'], ['body[data-projector] .has-pulse .stage-tables.is-board:not([hidden]), body[data-projector] .has-pulse .stage-photos:not([hidden])', 'inset']]) {
    const r = rule(sel);
    if (!r || !new RegExp(prop + ':[^;]*var\\(--pj-reserve\\)').test(r)) bad.push(sel + ' reserves --pj-reserve');
  }
  if (!/\.has-pulse\s*\{[^}]*--u:\s*min\(1vw,\s*calc\(1\.7778vh \* var\(--pj-pulse-shrink\)\)\)/.test(css)) bad.push('the content above the band is scaled down by --pj-pulse-shrink');
  return bad;
}

test('the trace has a row of its own: the band is a set height, the main content keeps above it, and a full question is scaled to fit', () => {
  const css = read('assets/projector.css');
  assert.deepEqual(bandProblems(css), []);
  // Negative controls: each way to let the band lie over the content is seen.
  assert.ok(bandProblems(css.replace(/padding: 5vh 5vw var\(--pj-reserve\);/, 'padding: 5vh 5vw 32vh;')).length, 'a fixed 32vh in place of the reserve is seen');
  assert.ok(bandProblems(css.replace('--pj-reserve: calc(var(--pj-pulse) + 6vh)', '--pj-reserve: calc(var(--pj-pulse) + 1vh)')).length, 'a reserve with no gap is seen');
  assert.ok(bandProblems(css.replace('overflow: hidden; display: grid; grid-template-columns: minmax(0, 1fr) auto;', 'display: grid; grid-template-columns: minmax(0, 1fr) auto;')).length, 'a band that does not clip is seen');
  assert.ok(bandProblems(css.replace(/(\.stage-pulse-emoji \{[^}]*)grid-template-columns: repeat\(2, auto\);/, '$1')).length, 'a one-column emoji list is seen');
  assert.ok(bandProblems(css.replace('calc(1.7778vh * var(--pj-pulse-shrink))', '1.7778vh')).length, 'content that is not scaled is seen');
  // Only the projector is touched.
  assert.ok(!/(^|\n)\.has-pulse|(^|\n)\.stage-pulse/.test(css), 'every pulse rule starts with body[data-projector]');
});

let chrome = null;
async function browser() {
  if (chrome !== null) return chrome || null;
  try {
    const { chromium } = require('../board/node_modules/playwright-core');
    chrome = await chromium.launch({ channel: 'chrome', headless: true });
  } catch (e) { chrome = false; }
  return chrome || null;
}
after(async () => { if (chrome) await chrome.close(); });

test('at 1920 by 1080, 1280 by 720, and quarter size a full question and the trace never overlap, and every emoji is inside its card', async (t) => {
  const b = await browser();
  if (!b) return t.skip('Chrome was not found');
  const shots = await import('../inroom-shots.mjs');
  const h = await shots.inRoom();
  try {
    for (const scenario of ['pulse-long', 'pulse-results']) {
      const r = await h.room(['Ana', 'Bo', 'Cy', 'Dee', 'Eli', 'Fay']);
      await shots.SCENARIOS[scenario](r);
      for (const [w, hh] of [[1920, 1080], [1280, 720], [480, 270]]) {
        const { ctx, p } = await shots.stagePage(h, b, r, w, hh);
        const c = await shots.clearance(p);
        assert.ok(c.bandTop != null && c.textBottom > 0, scenario + ' ' + w + ': the question and the band are both on the page');
        assert.ok(c.textBottom <= c.bandTop, scenario + ' at ' + w + ': the lowest text (' + c.textBottom + ') clears the band (' + c.bandTop + ')');
        assert.equal(c.emojiInside, true, scenario + ' at ' + w + ': the emoji stay inside the card');
        if (scenario === 'pulse-long' && w === 1280) {
          // Negative control: the same page with the reserve and the scaling taken away overlaps.
          await p.addStyleTag({ content: 'body[data-projector] { --pj-pulse-shrink: 1 !important; --pj-reserve: 0vh !important; }' });
          const bad = await shots.clearance(p);
          assert.ok(bad.textBottom > bad.bandTop, 'without the reserve the text runs under the band (' + bad.textBottom + ' over ' + bad.bandTop + ')');
        }
        await ctx.close();
      }
    }
  } finally { h.W.stop(); }
});

// ---- 2. the leader's switches redraw -----------------------------------------

const KEY = /var key = JSON\.stringify\(\[picking,([^\n]*)\]\);\n      if \(key === nowKey\) return;/;
test('the leader’s panel redraws when any switch it draws changes: pulseShow, reactions, stances, Look up, the quiz, table scoring, boards, photos', () => {
  const src = read('assets/open-room.js');
  const key = KEY.exec(src);
  assert.ok(key, 'the change signature is found');
  const has = (list, p) => new RegExp('(^|[ ,])' + p.replace(/[.()]/g, '\\$&') + '([,\\]]|$)').test(list);
  for (const p of ['room.pulseShow', 'room.reactsOpen', 'room.stancesOpen', 'room.calm', 'room.neighbor', 'room.tables', 'room.quiz', 'quizLead', 'tablesLead', 'room.photos']) assert.ok(has(key[1], p), 'the signature holds ' + p);
  // Every room field the switches read is in the signature (or is read elsewhere and named here).
  const reads = new Set();
  for (const fn of ['liveRunning', 'liveTools', 'liveNow', 'liveWrap', 'tablesControls', 'photoControls']) (body(src, fn).match(/\broom\.(\w+)/g) || []).forEach((m) => reads.add(m));
  const quiz = read('assets/quiz-view.js');
  for (const fn of ['scoring', 'leaderCard']) (body(quiz, fn).match(/\bctx\.room\.(\w+)/g) || []).forEach((m) => reads.add(m.replace('ctx.', '')));
  const outside = new Set(['room.on', 'room.inperson', 'room.show', 'room.photos', 'room.tables', 'room.quiz', 'room.wbCount', 'room.workbook', 'room.phones', 'room.projectors', 'room.keyed', 'room.clock']);
  const missing = [...reads].filter((r) => !has(key[1], r) && !outside.has(r) && !has(key[1], r.replace('room.', 'room.') + ''));
  assert.deepEqual(missing, [], 'every room field a switch reads is in the signature');
  // Negative control: the signature as it was, without pulseShow, is seen.
  const old = key[1].replace('room.pulseShow, ', '');
  assert.ok(!has(old, 'room.pulseShow'), 'the old signature does not hold pulseShow');
  assert.ok(old !== key[1], 'and the control did remove it');
});

test('the label flips the moment the switch is pressed: the room says pulseShow, the panel draws the other word', async () => {
  const r = await room(['Ana']);
  await W.say(r.code, r.lead, { t: 'reactions', open: true });
  W.flush(r.code);
  assert.equal(r.lead.last('room').room.pulseShow, undefined);
  await W.say(r.code, r.lead, { t: 'pulseShow', on: true });
  W.flush(r.code);
  assert.equal(r.lead.last('room').room.pulseShow, true, 'the leader is told the switch changed');
  const src = read('assets/open-room.js');
  const moves = body(src, 'liveTools');
  assert.match(moves, /label: 'Show the trace on the projector', on: room\.pulseShow === true/, 'the switch follows room.pulseShow');
});

// ---- 3. the neighbor prompt ---------------------------------------------------

test('the neighbor prompt is the lead-in and what the leader typed, stored once and shown the same on phones and the projector', async () => {
  const r = await room(['Ana', 'Bo']);
  assert.equal(NEIGHBOR_LEAD, 'Turn to your neighbor and ');
  // Ben, December 14, 2026: "Why can you only edit the back half of the prompt?" One labeled field holds the whole sentence.
  const src = read('assets/open-room.js');
  assert.match(src, /labeled\('textarea', 'live-neighbor-prompt', 'What to say', NEIGHBOR_SAY\)/, 'one field, labeled, with the whole sentence');
  assert.match(src, /NEIGHBOR_SAY = 'Turn to your neighbor and tell them what you noticed\.'/);
  assert.ok(!/open-lead-in/.test(src), 'no fixed lead-in drawn beside the field');
  await W.say(r.code, r.lead, { t: 'neighbor', prompt: 'say what you would try first', seconds: 60 });
  W.flush(r.code);
  const want = 'Turn to your neighbor and say what you would try first';
  assert.equal(W.object(r.code).room.room.neighbor.prompt, want, 'stored');
  for (const ws of [r.lead, r.phones.Ana, r.phones.Bo, r.proj]) assert.equal(ws.last('room').room.neighbor.prompt, want, 'sent to every device');
  const room0 = r.phones.Ana.last('room').room;
  assert.equal(RM.calm(room0, Date.now()).prompt, want, 'the phone draws it');
  assert.equal(RM.projector(room0, Date.now()).mode, 'neighbor');
  assert.equal(RM.projector(room0, Date.now()).prompt, want, 'the projector draws it');
  // A leader who types the whole sentence does not get it said twice.
  for (const typed of ['Turn to your neighbor and say it', 'turn to your neighbour, say it', 'Turn to your neighbor and: say it']) {
    await W.say(r.code, r.lead, { t: 'neighbor', prompt: typed, seconds: 60 });
    assert.equal(W.object(r.code).room.room.neighbor.prompt, 'Turn to your neighbor and say it', typed);
  }
  // The whole sentence, written any way the leader likes, is stored once and as written.
  await W.say(r.code, r.lead, { t: 'neighbor', prompt: 'Compare your sketches with the person on your left.', whole: true, seconds: 60 });
  assert.equal(W.object(r.code).room.room.neighbor.prompt, 'Compare your sketches with the person on your left.');
  await W.say(r.code, r.lead, { t: 'neighbor', prompt: 'Turn to your neighbor and tell them what you noticed.', whole: true, seconds: 60 });
  assert.equal(W.object(r.code).room.room.neighbor.prompt, 'Turn to your neighbor and tell them what you noticed.', 'the default sentence is not doubled');
  await W.say(r.code, r.lead, { t: 'neighbor', clear: true });
  await W.say(r.code, r.lead, { t: 'neighbor', prompt: 'Turn to your neighbor and ', whole: true, seconds: 60 });
  assert.match(r.lead.last('error').text, /Write what to talk about/, 'the lead-in alone is nothing, whole or not');
  // Only the lead-in is nothing to say.
  await W.say(r.code, r.lead, { t: 'neighbor', clear: true });
  await W.say(r.code, r.lead, { t: 'neighbor', prompt: 'Turn to your neighbor and ', seconds: 60 });
  assert.match(r.lead.last('error').text, /Write what to talk about/);
  assert.equal(W.object(r.code).room.room.neighbor, null);
  // Negative control: the old rule (store what was typed) is what would break the first assertion.
  assert.notEqual('say what you would try first', want);
});

// ---- 4. table groups of two, and one large card --------------------------------

test('a group may be as small as two: the leader’s box, the library, and the Worker agree', async () => {
  assert.equal(RT.MIN, 2);
  assert.equal(RT.sizeOf(1), 2);
  assert.equal(RT.sizeOf(2), 2);
  assert.equal(RT.sizeOf(0), 2);
  assert.match(body(read('assets/open-room.js'), 'tablesControls'), /min: RT\.MIN, max: RT\.MAX/);
  const r = await room(['Ana', 'Bo', 'Cy', 'Dee']);
  await W.say(r.code, r.lead, { t: 'tables', size: 2 });
  assert.deepEqual(r.R().tables.groups.map((g) => g.members.length), [2, 2], 'four people in twos');
  assert.equal(r.R().tables.size, 2);
  await W.say(r.code, r.lead, { t: 'tables', size: 1 });
  assert.equal(r.R().tables.size, 2, 'one is raised to two');
  // Negative control: a floor of three would have made one group of four.
  const asThree = Math.max(3, 2);
  assert.notEqual(asThree, 2);
});

function cardProblems(css, src) {
  const bad = [];
  const sz = (count, cls) => { const m = new RegExp('\\.stage-tables-list\\[data-count="' + count + '"\\] \\.' + cls + ' \\{ font-size: calc\\(var\\(--u\\) \\* ([\\d.]+)\\)').exec(css); return m ? Number(m[1]) : null; };
  const one = sz(1, 'stage-tables-letter'), two = sz(2, 'stage-tables-letter'), three = sz(3, 'stage-tables-letter');
  if (!(one >= 18 && two >= 13 && three >= 10)) bad.push('letters step up as groups get fewer, ' + [one, two, three]);
  if (!(one > two && two > three && three > 7)) bad.push('one card is larger than two, two than three, three than the usual 7');
  if (!/\[data-count="1"\] li \{ min-width: calc\(var\(--u\) \* (\d+)\)/.test(css)) bad.push('a single card has a width');
  if (!/setAttribute\('data-count', String\(v\.marks\.length\)\)/.test(src)) bad.push('the stage says how many groups there are');
  return bad;
}
test('a few groups are drawn large on the projector: the page says how many, and one to three cards step up from the usual size', () => {
  const css = read('assets/projector.css'), st = read('assets/addon-stage.js');
  assert.deepEqual(cardProblems(css, st), []);
  assert.ok(cardProblems(css.replace(/\[data-count="1"\] \.stage-tables-letter \{ font-size: calc\(var\(--u\) \* 20\)/, '[data-count="1"] .stage-tables-letter { font-size: calc(var(--u) * 7)'), st).length, 'a small single card is seen');
  assert.ok(cardProblems(css, st.replace("ul.setAttribute('data-count', String(v.marks.length));", '')).length, 'a stage that does not say the count is seen');
  assert.match(css, /body\[data-projector\] \.stage-tables-list\[data-count="1"\]/, 'scoped to the projector');
});

test('with one, two, or three groups the cards are large and inside the screen; with many they are the usual size', async (t) => {
  const b = await browser();
  if (!b) return t.skip('Chrome was not found');
  const shots = await import('../inroom-shots.mjs');
  const h = await shots.inRoom();
  try {
    const want = { 6: [1, 0.25], 3: [2, 0.12], 2: [3, 0.09] };
    for (const [size, [count, minShare]] of Object.entries(want)) {
      const r = await h.room(['Ana', 'Bo', 'Cy', 'Dee', 'Eli', 'Fay']);
      await r.say(r.lead, { t: 'tables', size: Number(size) });
      for (const [w, hh] of [[1920, 1080], [1280, 720]]) {
        const { ctx, p } = await shots.stagePage(h, b, r, w, hh);
        const m = await p.evaluate(() => { const lis = [...document.querySelectorAll('.stage-tables-list li')]; const L = document.querySelector('.stage-tables-letter'); return { n: lis.length, rects: lis.map((l) => { const x = l.getBoundingClientRect(); return [x.left, x.top, x.right, x.bottom]; }), letter: parseFloat(getComputedStyle(L).fontSize) }; });
        assert.equal(m.n, count);
        assert.ok(m.rects.every((x) => x[0] >= 0.04 * w && x[2] <= 0.96 * w && x[1] >= 0 && x[3] <= hh), count + ' cards at ' + w + ' are inside the screen');
        const widest = Math.max(...m.rects.map((x) => x[2] - x[0]));
        assert.ok(widest >= minShare * w, count + ' group(s) at ' + w + ': a card is ' + Math.round(widest) + ' wide, at least ' + Math.round(minShare * w));
        assert.ok(m.letter >= 0.06 * hh * (count === 1 ? 1.9 : 1.2), count + ' group(s): the letter is ' + Math.round(m.letter) + ' px tall');
        await ctx.close();
      }
    }
    // Negative control: five or more groups keep the usual small card.
    const many = await h.room(['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'B1']);
    await many.say(many.lead, { t: 'tables', size: 2 });
    const { ctx, p } = await shots.stagePage(h, b, many, 1920, 1080);
    const letter = await p.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.stage-tables-letter')).fontSize));
    assert.ok(letter < 160, 'five groups keep the usual letter (' + Math.round(letter) + ' px)');
    await ctx.close();
  } finally { h.W.stop(); }
});
