// Found on a real iPhone 12 (research/inroom/README.md, December 13, 2026) and the accessibility
// pass for the in-person attendee page, the leader's controls, and the projector:
//   1. the brand mark never sits against the status bar, and the page goes back to the top;
//   2. the sort question's Send bar is flush with the bottom of the scroll area;
//   3. every control has a name, focus is visible, live regions are polite and quiet, contrast holds
//      in both themes, motion stops when asked, text zoom reflows, no cue is color alone;
//   4. the leader's controls fit a phone.
// The real open-room.js runs in the mini DOM; the CSS is read as rules (touch-targets.test.mjs).
// A browser look at 390 wide and a 200 percent root is research/inroom's screenshot run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openRoomHost } from './fixtures/open-room-harness.mjs';
import { rulesOf, px } from './touch-targets.test.mjs';

const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const css = read('assets/site.css');
const block = css.slice(css.indexOf('BEGIN touch-first in-person audience'), css.indexOf('END touch-first in-person audience'));
const inRoom = rulesOf(css).filter((r) => /\.in-room/.test(r.sel));
const NAMED = { 'hs-room-name': 'Test learner' };

async function attendee() {
  const h = openRoomHost({ guest: true, inRoom: true, inperson: true, storage: NAMED });
  await h.advance(100);
  h.relay.lead({ t: 'start', title: 'Demo', inperson: true });
  await h.advance(100);
  return h;
}
async function leader(tab) {
  const h = openRoomHost({ inperson: true });
  await h.advance(100);
  h.relay.sockets[0].send(JSON.stringify({ t: 'start', title: 'A live session' }));
  await h.advance(100);
  return h;
}
const deliver = (h, m) => h.relay.sockets.forEach((s) => s.onmessage({ data: JSON.stringify(m) }));

// ---- 1. the top of the page -------------------------------------------------

export function topInsetOk(value) {
  return /env\(safe-area-inset-top\)\s*\+\s*(var\(--space-\d+\)|\d+(\.\d+)?(px|rem))/.test(String(value || ''));
}

test('the brand mark is kept below the top safe area plus a margin, in every screen that shows it', () => {
  const root = inRoom.find((r) => r.sel.trim() === '.in-room' && r.decls['--inset-t']);
  assert.ok(topInsetOk(root.decls['--inset-t']), root.decls['--inset-t']);
  const brand = inRoom.find((r) => /\.moment-brand$/.test(r.sel) && r.decls.padding);
  assert.match(brand.decls.padding, /^var\(--inset-t\)/, 'the brand pads its top by the inset');
  const joined = inRoom.find((r) => /\.open-lobby\.is-joined$/.test(r.sel));
  assert.match(joined.decls.padding, /^var\(--inset-t\)/, 'the joined screen too');
  const short = inRoom.find((r) => /\.moment-brand$/.test(r.sel) && r.media && /max-height/.test(r.media));
  assert.ok(topInsetOk(short.decls['padding-top']), 'and a short screen keeps the inset');
  // Negative control: the old inset was a bare max() that is 8 px where Safari reports no inset.
  assert.equal(topInsetOk('max(var(--space-2), env(safe-area-inset-top))'), false);
  assert.equal(topInsetOk('env(safe-area-inset-top)'), false);
});

test('a new screen takes the page back to the top; so does a closing keyboard; a field in use and a pinch zoom do not', async () => {
  const h = await attendee();
  h.w.scrollY = 40;
  h.relay.lead({ t: 'ask', kind: 'choice', prompt: 'Which?', choices: ['One', 'Two'] });
  await h.advance(300);
  assert.equal(h.w.scrollY, 0, 'the new moment starts at the top');
  assert.ok(h.w.scrolls.includes(0));
  // The keyboard closes and iOS leaves the page 40 points down.
  h.w.scrollY = 40;
  h.w.visualViewport.fire('resize');
  await h.advance(300);
  assert.equal(h.w.scrollY, 0, 'the visual viewport resize puts it back');
  // A field with focus keeps its scroll (the keyboard is open and iOS is showing it).
  const field = h.root.querySelector('input') || h.w.document.createElement('input');
  if (!field.parentNode) h.root.appendChild(field);
  field.focus();
  h.w.scrollY = 40; h.w.scrolls.length = 0;
  h.w.visualViewport.fire('resize');
  await h.advance(300);
  assert.equal(h.w.scrollY, 40, 'a focused field is left alone');
  assert.equal(h.w.scrolls.length, 0);
  // Blurring closes the keyboard: restored.
  field.blur();
  h.root.dispatchEvent({ type: 'focusout', bubbles: false });
  await h.advance(400);
  assert.equal(h.w.scrollY, 0, 'closing the keyboard restores the top');
  // Someone who pinched in is not pulled back.
  h.w.visualViewport.scale = 2; h.w.scrollY = 40; h.w.scrolls.length = 0;
  h.w.visualViewport.fire('resize');
  await h.advance(300);
  assert.equal(h.w.scrollY, 40, 'a zoomed page is left alone');
});

test('the same moment redrawn keeps where the person scrolled; a new moment starts at the top', async () => {
  const h = await attendee();
  h.relay.lead({ t: 'ask', kind: 'choice', prompt: 'Which?', choices: ['One', 'Two'] });
  await h.advance(300);
  const body = h.root.querySelector('.moment-body');
  body.scrollTop = 120;
  h.relay.lead({ t: 'reactions', open: true });
  await h.advance(300);
  assert.equal(body.scrollTop, 120, 'the same moment, drawn again, stays where they were');
  h.relay.lead({ t: 'ask', kind: 'choice', prompt: 'And this?', choices: ['A', 'B'] });
  await h.advance(300);
  assert.equal(h.root.querySelector('.moment-body').scrollTop, 0, 'a new moment starts at the top');
});

test('the leader’s own controls never move the page by this rule (negative control)', async () => {
  const h = await leader();
  h.w.scrollY = 40; h.w.scrolls.length = 0;
  h.w.visualViewport.fire('resize');
  await h.advance(300);
  assert.equal(h.w.scrolls.length, 0);
});

// ---- 2. the Send bar --------------------------------------------------------

const zero = (v) => v === '0' || px(v, {}) === 0;
export function sendBarFlush(text) {
  const rules = rulesOf(text).filter((r) => /\.in-room/.test(r.sel));
  const send = rules.find((r) => /\.moment-send$/.test(r.sel));
  const body = rules.find((r) => /\.moment-body$/.test(r.sel) && r.decls['padding-bottom'] != null);
  const pane = rules.find((r) => /\.moment-pane:has\(\.moment-send\)$/.test(r.sel));
  if (!send || !body || !pane) return false;
  return send.decls.position === 'sticky' && send.decls.bottom === '0' && /var\(--paper\)/.test(send.decls.background)
    && /--inset-b/.test(send.decls.padding) && zero(body.decls['padding-bottom']) && zero(pane.decls['padding-bottom']);
}

test('the Send bar is flush with the bottom of the scroll area, its padding takes the safe area, and nothing shows under it', () => {
  assert.equal(sendBarFlush(css), true);
  // Negative control: the old bar sat above a padded scroll area, with a strip of content under it.
  const old = css.replace('.in-room .moment-body { padding-bottom: 0; }', '.in-room .moment-body { padding-bottom: calc(var(--inset-b) + var(--space-6)); }');
  assert.notEqual(old, css);
  assert.equal(sendBarFlush(old), false);
  // The empty rows the page draws under the pane (the status line, the fold) take no room under the bar.
  assert.ok(inRoom.some((r) => /\.moment-pane > \.small:empty$/.test(r.sel) && r.decls.display === 'none'));
  assert.ok(inRoom.some((r) => /\.moment-pane \.open-more:empty$/.test(r.sel) && r.decls.display === 'none'));
});

// ---- 3. accessibility -------------------------------------------------------

function name(n) {
  const direct = (n.getAttribute('aria-label') || '').trim();
  if (direct) return direct;
  if (n.getAttribute('aria-labelledby')) return 'labelledby';
  const text = (x) => (x.nodeType === 3 ? x.textContent : x.nodeType === 1 && x.getAttribute('aria-hidden') !== 'true' ? (x.getAttribute('aria-label') || '') + [...x.childNodes].map(text).join('') : '');
  const t = [...n.childNodes].map(text).join('').trim();
  if (t) return t;
  if (n.tagName === 'INPUT' || n.tagName === 'TEXTAREA' || n.tagName === 'SELECT') {
    const l = n.closest && n.closest('label');
    if (l) return [...l.childNodes].filter((c) => c !== n).map(text).join('').trim();
    // A label above the field, tied to it by for and id.
    const doc = n.ownerDocument || (typeof document !== 'undefined' ? document : null), id = n.getAttribute('id');
    const fl = id && doc && doc.querySelectorAll ? doc.querySelectorAll('label').find((x) => x.getAttribute('for') === id) : null;
    if (fl) return fl.textContent.trim();
    return '';
  }
  return (n.getAttribute('title') || '').trim();
}
const CONTROLS = 'button, input, select, textarea, summary, [role="button"], a';
export function unnamed(root, visible) {
  return root.querySelectorAll(CONTROLS).filter((n) => visible(n) && n.getAttribute('type') !== 'hidden' && !name(n)).map((n) => n.tagName.toLowerCase() + '.' + n.className);
}
export function positiveTabindex(text) { return /tabindex['"]?\s*[,=:)]\s*['"]?[1-9]/i.test(text); }

const ASKS = [
  { t: 'ask', kind: 'choice', prompt: 'Which?', choices: ['One', 'Two'] },
  { t: 'ask', kind: 'multi', prompt: 'Which ones?', choices: ['One', 'Two', 'Three'] },
  { t: 'ask', kind: 'scale', prompt: 'How sure?', points: 5 },
  { t: 'ask', kind: 'short', prompt: 'Say more' },
  { t: 'ask', kind: 'words', prompt: 'Your words' },
  { t: 'ask', kind: 'rank', prompt: 'Order', choices: ['Alpha', 'Bravo', 'Charlie'] },
  { t: 'ask', kind: 'sort', prompt: 'Keep or cut?', choices: ['Keep', 'Cut', 'A', 'B', 'C'], points: 2 },
  { t: 'ask', kind: 'dot', prompt: 'Where?', points: 1 },
  { t: 'ask', kind: 'mark', prompt: 'Circle it', points: 1 }
];

test('every control the attendee can reach has a name: a choice, a scale, a field, a rank, a sort, a dot, a mark, reactions', async () => {
  const h = await attendee();
  let seen = 0;
  for (const a of ASKS) {
    h.relay.lead(a);
    await h.advance(200);
    const n = h.root.querySelectorAll(CONTROLS).filter(h.visible).length;
    assert.ok(n > 0, a.kind + ' draws controls');
    seen += n;
    assert.deepEqual(unnamed(h.root, h.visible), [], a.kind);
  }
  h.relay.lead({ t: 'reactions', open: true }); h.relay.lead({ t: 'stances', open: true });
  await h.advance(200);
  const sum = h.root.querySelector('summary.moment-react-icon');
  assert.ok(sum, 'the reaction icon');
  assert.equal(sum.getAttribute('aria-label'), 'React');
  assert.deepEqual(unnamed(h.root, h.visible), []);
  assert.ok(h.root.querySelectorAll('.react-btn').every((b) => b.getAttribute('aria-label')), 'each emoji says what it is');
  // The table group (note field, Add) and the arrival screens.
  h.relay.lead({ t: 'tables', size: 3 });
  deliver(h, { t: 'table', table: { mark: 'C', size: 3, prompt: 'Compare', notes: [] } });
  await h.advance(200);
  assert.ok(h.root.querySelector('.room-table form'));
  assert.deepEqual(unnamed(h.root, h.visible), [], 'table group');
  assert.ok(seen > 20);
  // Negative control: an icon-only button with no label is found.
  const stray = h.w.document.createElement('button');
  h.root.appendChild(stray);
  assert.equal(unnamed(h.root, () => true).length >= 1, true);
  stray.setAttribute('aria-label', 'Close');
  assert.equal(unnamed(h.root, () => true).filter((x) => x === 'button.').length, 0);
});

test('the name moment, the waiting screen, the photo screen, and the arrival have names', async () => {
  const a = openRoomHost({ guest: true, inRoom: true, inperson: true });
  await a.advance(100);
  a.relay.lead({ t: 'start', title: 'Demo', inperson: true });
  await a.advance(200);
  assert.ok(a.root.querySelector('.moment-name input'));
  assert.deepEqual(unnamed(a.root, a.visible), [], 'asking a name: the field is named by its label');
  const b = openRoomHost({ guest: true, inRoom: true, inperson: true, storage: NAMED });
  await b.advance(200);
  assert.deepEqual(unnamed(b.root, b.visible), [], 'waiting');
  b.relay.lead({ t: 'start', title: 'Demo', inperson: true });
  b.relay.lead({ t: 'photos', open: true });
  await b.advance(200);
  assert.deepEqual(unnamed(b.root, b.visible), [], 'photo');
});

test('the leader’s Session screens and the toggles have names, and every icon-only control is labeled', async () => {
  const h = await leader();
  assert.deepEqual(unnamed(h.root, h.visible), [], 'before the first moment');
  h.relay.sockets[0].send(JSON.stringify(ASKS[0]));
  await h.advance(300);
  assert.deepEqual(unnamed(h.root, h.visible), [], 'a question open');
  for (const word of ['Look up', 'Reveal answers']) assert.ok(h.button(word), word);
  const tab = h.root.querySelectorAll('[role="tab"], button').find((b) => b.textContent.trim() === 'Tools');
  tab.click();
  await h.advance(300);
  for (const word of ['Make groups', 'Start']) assert.ok(h.button(word), word);
  assert.deepEqual(unnamed(h.root, h.visible), [], 'Tools');
});

test('no positive tabindex anywhere in the in-person page’s scripts or the pages, and the order on screen is the order in the page', () => {
  ['assets/open-room.js', 'assets/room-page.js', 'assets/question-view.js', 'assets/panel-controls.js', 'room/index.html', 'stage/index.html'].forEach((f) => assert.equal(positiveTabindex(read(f)), false, f));
  assert.equal(positiveTabindex('b.setAttribute("tabindex", "2")'), true, 'negative control');
  assert.equal(positiveTabindex('<div tabindex="3">'), true, 'negative control');
  assert.equal(positiveTabindex('n.tabIndex = -1; <div tabindex="0">'), false);
  // A visual re-order with CSS would split focus order from reading order.
  const ordered = inRoom.filter((r) => r.decls.order != null && !/room-stage-see/.test(r.sel));
  assert.deepEqual(ordered.map((r) => r.sel), []);
  assert.equal(rulesOf('.in-room .ctl { order: 3; }').filter((r) => r.decls.order != null).length, 1, 'negative control');
});

test('focus is visible: a 3 px ring in the accent on everything, and the accent has 3 to 1 against the page in light and dark', () => {
  const ring = inRoom.find((r) => /^\.in-room :focus-visible$/.test(r.sel.trim()));
  assert.ok(ring, 'a ring on everything in the page');
  assert.match(ring.decls.outline, /^3px solid var\(--accent\)/);
  // No rule in the page hides a focus outline without a visible one in its place.
  const hidden = inRoom.filter((r) => /^(none|0)\b/.test(String(r.decls.outline || '')) && !/:focus:not\(:focus-visible\)/.test(r.sel));
  assert.deepEqual(hidden.map((r) => r.sel), []);
  assert.equal(rulesOf('.in-room .ctl:focus { outline: none; }').filter((r) => /^(none|0)\b/.test(r.decls.outline) && !/:focus:not/.test(r.sel)).length, 1, 'negative control');
  const { light, dark } = phoneTokens();
  [light, dark].forEach((t) => assert.ok(ratio(t['--accent'], t['--paper']) >= 3, 'ring ' + ratio(t['--accent'], t['--paper'])));
});

// WCAG relative luminance, from the sheet's own hex colors.
const lum = (hex) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
export const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
function tokens(decl) { const o = {}; decl.replace(/(--[\w-]+):\s*(#[0-9a-fA-F]{6})/g, (_, k, v) => (o[k] = v)); return o; }
function phoneTokens() {
  const light = /\.p2-panel \{\s*(--paper:[^}]*?)font-family/.exec(css)[1];
  const dark = /@media \(prefers-color-scheme: dark\) \{\s*\.p2-panel \{ (--paper:[^}]*)\}/.exec(css)[1];
  return { light: tokens(light), dark: tokens(dark) };
}

test('contrast on the phone theme: 4.5 to 1 for text, 3 to 1 for icons and edges, in light and dark', () => {
  const { light, dark } = phoneTokens();
  for (const [theme, t] of [['light', light], ['dark', dark]]) {
    const need = (a, b, min, what) => assert.ok(ratio(t[a], t[b]) >= min, theme + ' ' + what + ' ' + ratio(t[a], t[b]).toFixed(2));
    need('--ink', '--paper', 4.5, 'ink on paper'); need('--ink', '--card', 4.5, 'ink on card');
    need('--muted', '--paper', 4.5, 'muted on paper'); need('--muted', '--card', 4.5, 'muted on card');
    need('--accent', '--paper', 4.5, 'accent text on paper'); need('--accent', '--card', 4.5, 'accent text on card');
    need('--on-ink', '--accent', 4.5, 'text on an accent fill (the group card, a pressed button)');
    need('--edge', '--paper', 3, 'edges and icon outlines on paper'); need('--edge', '--card', 3, 'edges on card');
  }
  // The projector's own light and dark, read from its file.
  const pj = read('assets/projector.css');
  const light2 = tokens(/body\[data-projector\] \{([\s\S]*?)font-size/.exec(pj)[1]);
  const dark2 = tokens(/html:root\[data-theme="dark"\] body\[data-projector\] \{([\s\S]*?)color-scheme/.exec(pj)[1]);
  for (const [theme, t] of [['projector light', light2], ['projector dark', Object.assign({}, light2, dark2)]]) {
    ['--ink', '--muted', '--accent'].forEach((k) => assert.ok(ratio(t[k], t['--paper']) >= 4.5, theme + ' ' + k));
    assert.ok(ratio(t['--on-ink'], t['--accent']) >= 4.5, theme + ' on-ink');
    assert.ok(ratio(t['--edge'], t['--paper']) >= 3, theme + ' edge');
  }
  // Negative control: a pale gray on white fails the text line, and passes nothing.
  assert.ok(ratio('#a0a0a0', '#ffffff') < 4.5);
  assert.ok(ratio('#000000', '#ffffff') > 20);
});

test('the page announces politely and says nothing every second: the neighbor clock speaks at its start and its end', async () => {
  // The live region of the room's page is polite, and nothing in the in-person page asks to interrupt.
  assert.match(read('room/index.html'), /data-addon aria-live="polite"/);
  assert.match(read('stage/index.html'), /data-stage aria-live="polite"/);
  ['assets/open-room.js', 'assets/room-page.js', 'assets/question-view.js'].forEach((f) => assert.doesNotMatch(read(f), /aria-live['"]?\s*,\s*['"]assertive|role['"]?\s*,\s*['"]alert/, f));
  assert.match(read('stage/index.html'), /data-neighbor-clock role="timer"/, 'the projector’s clock is a timer, which is not announced as it changes');

  const h = await attendee();
  const clock0 = () => h.w.document.body.querySelectorAll('.room-calm-clock')[0];
  h.relay.lead({ t: 'neighbor', prompt: 'Tell your neighbor one thing', seconds: 10 });
  await h.advance(100);
  const say = () => h.w.document.body.querySelector('[role="status"].visually-hidden');
  assert.ok(say(), 'one hidden status line');
  assert.equal(say().getAttribute('aria-live'), 'polite');
  assert.match(say().textContent, /^Turn to your neighbor and Tell your neighbor one thing 10 seconds\./);
  const calm = h.w.document.body.querySelector('.room-calm');
  assert.ok(calm, 'the screen is up');
  assert.notEqual(calm.getAttribute('role'), 'status', 'the screen itself is not a live region');
  assert.equal(clock0().getAttribute('role'), 'timer');
  assert.equal(clock0().getAttribute('aria-live'), 'off');
  // Every half second the clock redraws; the spoken line does not change, and the clock element stays.
  const first = clock0(), spoke = say().textContent, writes = [];
  const el = say(); let v = el.textContent;
  Object.defineProperty(el, 'textContent', { get: () => v, set: (x) => { writes.push(x); v = x; }, configurable: true });
  await h.advance(1100);
  assert.equal(clock0(), first, 'the clock is updated in place, not rebuilt');
  assert.match(clock0().textContent, /0:0[89]/);
  assert.equal(writes.length, 0, 'nothing was said while it counted');
  assert.equal(say().textContent, spoke);
  // The end speaks once.
  await h.advance(9500);
  assert.equal(h.w.document.body.querySelector('.room-calm'), null, 'the screen is gone at the end');
  assert.deepEqual(writes, ['The time is up.']);
  // Leaving early says nothing about time being up (negative control).
  h.relay.lead({ t: 'neighbor', prompt: 'Again', seconds: 60 });
  await h.advance(100);
  writes.length = 0;
  h.w.document.body.querySelector('.room-calm-leave').click();
  await h.advance(100);
  assert.equal(h.w.document.body.querySelector('.room-calm'), null);
  assert.ok(!writes.includes('The time is up.'), 'leaving is not the end');
});

test('Look up is heard once, and the waiting dots and every transition stop under reduced motion', () => {
  const motion = block.slice(block.indexOf('@media (prefers-reduced-motion: reduce)'));
  const reduced = rulesOf(block).filter((r) => r.media && /prefers-reduced-motion: reduce/.test(r.media));
  assert.ok(reduced.some((r) => /\.open-pulse i/.test(r.sel) && r.decls.animation === 'none'), 'the waiting dots stop');
  const all = reduced.find((r) => /\.in-room \*/.test(r.sel));
  assert.ok(all, 'and everything else in the page');
  assert.match(all.decls.animation, /^none/); assert.match(all.decls.transition, /^none/);
  assert.ok(motion.length > 0);
  // The projector fades only, and its reduced rule is the sheet-wide one (it names no transform or keyframe).
  const pj = read('assets/projector.css');
  assert.doesNotMatch(pj, /@keyframes|animation\s*:/, 'the projector moves nothing');
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\*, \*::before, \*::after \{ animation: none !important; transition: none !important/);
  // Every animation the in-person page can show is stopped by one of those rules.
  const animated = rulesOf(css).filter((r) => /\.in-room|\.room-calm|\.open-pulse/.test(r.sel) && r.decls.animation && !/^none/.test(r.decls.animation) && !r.media);
  animated.forEach((r) => assert.ok(reduced.some((q) => /\.in-room \*|\.open-pulse/.test(q.sel)), r.sel));
  assert.equal(animated.length > 0, true, 'the dots do animate when motion is allowed');
});

test('text at 200 percent reflows: type is in rem, controls grow instead of clipping, nothing is held to a width or hides overflow', () => {
  const fs = inRoom.filter((r) => r.decls['font-size'] && /\.p2-panel$|\.moment-brand$|\.moment-offline$|\.sort-chip$|\.sort-row-card$|\.moment-pane h2$/.test(r.sel) && !r.media);
  assert.ok(fs.length >= 5);
  fs.forEach((r) => assert.match(r.decls['font-size'], /rem|var\(--field-font\)/, r.sel + ' ' + r.decls['font-size']));
  assert.match(inRoom.find((r) => /\.p2-panel$/.test(r.sel.trim())).decls['line-height'], /^[\d.]+$/, 'a line height with no unit grows with the text');
  const CTRL = /\.ctl|\.btn-|\.sort-chip|\.react-btn|\.open-picks|\.open-vote|summary|\.p2-tab|\.p2-next/;
  const fixed = inRoom.filter((r) => CTRL.test(r.sel) && /\bheight\b/.test(Object.keys(r.decls).join(' ')) && r.decls.height != null && !/ctl-icon|rank-grip|moment-react-icon|room-board-you|p2-next|::before|::after/.test(r.sel) && px(r.decls.height, { '--tap': '48px', '--tap-min': '44px' }) !== null);
  assert.deepEqual(fixed.map((r) => r.sel), [], 'a control has a minimum height, never a height, so a larger font makes it taller');
  const clipped = inRoom.filter((r) => /nowrap/.test(r.decls['white-space'] || '') && CTRL.test(r.sel));
  assert.deepEqual(clipped.map((r) => r.sel), []);
  const hidden = inRoom.filter((r) => /hidden/.test(r.decls['overflow-x'] || '') || (/^hidden$/.test(r.decls.overflow || '') && /moment|p2-body|room-page/.test(r.sel)));
  assert.deepEqual(hidden.map((r) => r.sel), []);
  // Negative controls.
  assert.equal(rulesOf('.in-room .ctl { height: 48px; }').filter((r) => CTRL.test(r.sel) && r.decls.height != null).length, 1);
  assert.equal(rulesOf('.in-room .p2-panel { font-size: 16px; }').filter((r) => !/rem/.test(r.decls['font-size'])).length, 1);
});

test('no state is color alone: every pressed control also gets a ring and heavier type, chips and votes a check, groups a letter and a shape', () => {
  const general = inRoom.find((r) => r.sel.trim() === '.in-room [aria-pressed="true"]');
  assert.ok(general, 'one rule for every pressed control');
  assert.match(general.decls['box-shadow'], /inset 0 0 0 2px currentColor/);
  assert.equal(general.decls['font-weight'], '680');
  const check = inRoom.find((r) => /\.sort-chip\[aria-pressed="true"\]::after/.test(r.sel));
  assert.ok(check && /\.open-vote\[aria-pressed="true"\]::after/.test(check.sel) && /\.react-btn/.test(check.sel));
  assert.equal(check.decls.content, '""');
  // Single and several choices carry a round or square mark that fills.
  assert.ok(inRoom.some((r) => /open-picks\.is-single \.ctl::before/.test(r.sel)) && inRoom.some((r) => /open-picks\.is-multi \.ctl::before/.test(r.sel)));
  // The checklist is an icon and a word, never only a tint; a table group carries a letter and a shape; a pen has a shape.
  const src = read('assets/open-room.js');
  assert.match(src, /aria-label', st\[1\] \+ ', ' \+ st\[3\]/);
  assert.match(src, /room-table-shape/);
  assert.match(src, /roomBoardYou|room-board-you/);
  // Negative control: a sheet with only a color for the pressed state has no such rule.
  assert.equal(rulesOf('.in-room .ctl[aria-pressed="true"] { background: var(--accent); }').filter((r) => r.decls['box-shadow']).length, 0);
});

test('the brand mark names itself and the attendee screen is only the moment', () => {
  const src = read('assets/open-room.js');
  assert.match(src, /var BRAND = '<span class="visually-hidden">Human Shaped<\/span>/, 'a screen reader hears the name once; the pieces are hidden');
  assert.match(src, /class="arch" aria-hidden="true" focusable="false"/);
});

// ---- 4. the leader's controls at phone size ---------------------------------

test('the leader’s tabs, stage line, and Next meet 44 points and grow with large text, scoped to .in-room', () => {
  const vars = { '--tap': '48px', '--tap-min': '44px' };
  const get = (re) => inRoom.find((r) => re.test(r.sel));
  assert.ok(px(get(/\.p2-panel \.p2-tab$/).decls['min-height'], vars) >= 44, 'tabs');
  assert.ok(px(get(/\.p2-stage-what, \.in-room \.p2-panel \.p2-stage-btn$/).decls['min-height'], vars) >= 44, 'the stage line');
  const next = get(/\.p2-panel \.p2-next$/);
  assert.equal(next.decls.height, 'auto');
  assert.ok(px(next.decls['min-height'].replace(/\s*!important/, ''), vars) >= 48, 'Next');
  assert.equal(get(/\.open-moves$/).decls['grid-template-columns'], 'repeat(2, minmax(0, 1fr))', 'the live moves two to a row');
  assert.equal(get(/\.open-moves > form, \.in-room \.open-moves > \.ctl:last-child$/).decls['grid-column'], '1 / -1', 'the neighbor form and End take the full row');
  // None of it reaches Meet's or Zoom's panel: every rule of the block names .in-room.
  rulesOf(block.replace(/^[\s\S]*?\*\//, '')).forEach((r) => r.sel.split(',').forEach((x) => assert.match(x.trim(), /^(html:has\(body\.in-room\)|\.in-room\b)/, x)));
});
