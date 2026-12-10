// Controls in the panel (ADDON-DESIGN.md, December 4, 2026). Ben: "I still
// think that we need better design for all of these buttons that are just
// text with a round circle around them. Why aren't we leveraging icons with
// short text or other design patterns for interface design that are
// literally used by every app in existence?"
//
// Every control in a panel in Meet is made by PanelControls, so the rules
// hold in one place: a filled, tonal, outlined, or red button carries an icon
// with its words; an icon alone always has words for its tooltip and its
// aria-label; and no heading or label names the code's own sections.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const C = require('../../assets/panel-controls.js');
const K = require('../../assets/part-card-lib.js');
const PW = require('../../assets/panel-words.js');
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

// The files that draw a panel in Meet: the cohort's, the open room's, and the
// parts both use.
const PANEL = ['assets/addon.js', 'assets/open-room.js', 'assets/part-card.js', 'assets/panel-frame.js', 'assets/breakouts.js', 'assets/signals.js',
  'assets/signals-lib.js', 'assets/cohort-room.js', 'assets/video-part.js', 'assets/rooms.js', 'assets/question-view.js', 'assets/show-view.js',
  'assets/model-picker.js', 'assets/chat-view.js', 'assets/pick-list.js'];
const SPRITE = new Set([...read('assets/icons.svg').matchAll(/<symbol id="([^"]+)"/g)].map((m) => m[1]));

// A class string that makes a button by hand: 'btn-secondary small', or
// class="btn-primary" in markup. A selector (".btn-primary") is not one.
const HAND = /(?<![.\w-])(btn-primary|btn-secondary|btn-danger|link-button)\b/;
const PILL = /'(primary|tonal|outline|danger)(?: [^']*)?'/;

test('no panel renders a text-only pill: every button comes from PanelControls, never a hand-made btn- class', () => {
  const found = [];
  for (const f of PANEL) read(f).split('\n').forEach((line, i) => {
    if (/^\s*\/\//.test(line)) return;
    if (HAND.test(line)) found.push(f + ':' + (i + 1) + ' ' + line.trim().slice(0, 100));
  });
  assert.deepEqual(found, []);
});

// The words a pill is given on a line, before its weight: the quoted strings
// that read as words (a capital first, or a known verb), not keys or classes.
function labelsBefore(line) {
  const m = PILL.exec(line);
  if (!m) return null;
  const head = line.slice(0, m.index);
  return [...head.matchAll(/'([^'\\]*(?:\\.[^'\\]*)*)'/g)].map((x) => x[1])
    .filter((s) => /^[A-Z−+0-9]/.test(s) && !/^(INPUT|A|BUTTON|SELECT)$/.test(s) && !/[{}=;]/.test(s));
}

test('a filled, tonal, outlined, or red button always carries an icon with its words', () => {
  const missing = [];
  for (const f of PANEL) read(f).split('\n').forEach((line, i) => {
    if (/^\s*\/\//.test(line) || !PILL.test(line)) return;
    if (/\bicon: '/.test(line)) return;
    const words = labelsBefore(line) || [];
    words.forEach((w) => {
      // A label built from a name ('Next: ' + name) is read by how it begins.
      const probe = /: $|\s$/.test(w) ? w + 'X' : w;
      if (!C.iconFor(probe)) missing.push(f + ':' + (i + 1) + ' "' + w + '"');
    });
  });
  assert.deepEqual(missing, []);
});

test('the words that come from elsewhere have their icons too', () => {
  const pairs = [];
  for (const kind of ['cohort', 'open']) {
    const w = PW.words(kind);
    ['workLink', 'workScreen', 'workOffer', 'workChange', 'askWorkButton', 'takeOver', 'makeLeader'].forEach((k) => { if (w[k]) pairs.push(w[k]); });
  }
  const st = [{}, { asked: true }, { asked: true, open: true }, { asked: true, open: true, revealed: true }];
  for (const kind of ['question', 'writing', 'board']) st.forEach((s) => K.actions(kind, s).forEach((a) => pairs.push(a.label)));
  K.actions('board', { boardUp: true }).forEach((a) => pairs.push(a.label));
  K.beforeRows({ canRecord: true }).concat(K.beforeRows({ canRecord: true, recording: true })).forEach((r) => { if (r.act) pairs.push(r.act); });
  ['Our answer to “Who pays first?”', 'Our whole workbook', 'Our board', 'Grace Hopper’s app', 'Next: Pricing', 'Put up Pricing', 'Join your room', 'Visit Pricing', 'Rooms from Week 2', 'Put the rooms on the main stage', 'Take the rooms off the main stage', 'Put the path on the main stage', 'Take it off the main stage', 'Put the welcome on the main stage', 'Take the welcome off the main stage', 'Close it for everyone', 'Turn off', 'Close it'].forEach((x) => pairs.push(x));
  assert.deepEqual(pairs.filter((x) => !C.iconFor(x)), []);
});

test('every icon the controls name is in the sprite', () => {
  const named = new Set([...Object.values(C.ICONS), ...C.PATTERNS.map((p) => p[1])]);
  for (const k of ['slides', 'writing', 'question', 'board', 'rooms', 'show', 'break', 'video', 'vote', 'page', 'card', 'clock', 'workbook', null]) named.add(K.kindHead(k).icon);
  K.beforeRows({ canRecord: true }).forEach((r) => named.add(r.icon));
  for (const f of PANEL) for (const m of read(f).matchAll(/icon: '([a-z-]+)'/g)) named.add(m[1]);
  assert.deepEqual([...named].filter((n) => !SPRITE.has(n)), []);
});

test('a pill drawn as markup carries its icon, and a pill with no icon is marked so it shows', () => {
  const html = C.html({ label: 'Reveal answers', variant: 'tonal' });
  assert.match(html, /<svg[^>]*><use href="[^"]+#eye"\/><\/svg><span class="ctl-label">Reveal answers<\/span>/);
  assert.match(C.spec({ label: 'Something new', variant: 'tonal' }).cls, /ctl-noicon/);
  assert.doesNotMatch(C.spec({ label: 'Not now', variant: 'text' }).cls, /ctl-noicon/);
  // The leader's cues on /card/ and in the panel are one piece of markup.
  const cues = require('../../assets/signals-lib.js').controlsHtml();
  const buttons = cues.match(/<button[\s\S]*?<\/button>/g) || [];
  assert.ok(buttons.length > 10);
  assert.deepEqual(buttons.filter((b) => !/<svg/.test(b)), []);
});

test('an icon alone always has words: an aria-label and a tooltip', () => {
  const s = C.spec({ label: 'Show me around', variant: 'icon' });
  assert.equal(s.aria, 'Show me around');
  assert.equal(s.title, 'Show me around');
  assert.equal(s.icon, 'question');
  assert.throws(() => C.spec({ variant: 'icon', icon: 'x' }));
  assert.throws(() => C.spec({ label: 'Something with no icon', variant: 'icon' }));
  const html = C.html({ label: 'Back', variant: 'icon', icon: 'caret-left' });
  assert.match(html, /aria-label="Back"/);
  assert.match(html, /title="Back"/);
  assert.doesNotMatch(html, /ctl-label/);
  // No panel draws an icon-only button by hand: a glyph or an empty label
  // ('?', '×', '✓', '') on a button made outside PanelControls.
  const hand = [];
  for (const f of PANEL) read(f).split('\n').forEach((line, i) => {
    if (/el\('button', '[^']*', '(\?|×|✓|−30|\+30)?'\)/.test(line) && !/ctl/.test(line)) hand.push(f + ':' + (i + 1) + ' ' + line.trim().slice(0, 90));
    if (/\b(button|btn)\('', /.test(line)) hand.push(f + ':' + (i + 1) + ' ' + line.trim().slice(0, 90));
  });
  assert.deepEqual(hand, []);
  // Each icon-only control a panel makes names itself: its first argument is words.
  const nameless = [];
  for (const f of PANEL) read(f).split('\n').forEach((line, i) => {
    for (const m of line.matchAll(/\b(?:button|btn|PC\.b|C\.b|PC\.submit|C\.submit)\(([^,]*), '(icon)\b/g)) if (!/^'[^']+'$|^[\w.()]+$/.test(m[1].trim())) nameless.push(f + ':' + (i + 1));
  });
  assert.deepEqual(nameless, []);
});

test('"This part" and "Adjust" never label anything in a panel', () => {
  const found = [];
  for (const f of PANEL) read(f).split('\n').forEach((line, i) => {
    if (/^\s*\/\//.test(line)) return;
    if (/'(This part|Adjust)'/.test(line) || />(This part|Adjust)</.test(line)) found.push(f + ':' + (i + 1) + ' ' + line.trim().slice(0, 100));
  });
  assert.deepEqual(found, []);
  // The part's own heading is what the leader sees on now.
  assert.deepEqual(K.kindHead('question'), { text: 'Question', icon: 'question' });
  assert.deepEqual(K.kindHead('slides'), { text: 'Slides', icon: 'presentation' });
  assert.equal(K.kindHead('page', { kind: 'model' }).text, 'Interactive model');
  for (const k of ['slides', 'writing', 'question', 'board', 'rooms', 'show', 'break', 'video', 'vote', 'page', 'card', 'clock', 'workbook', 'other', null]) {
    assert.doesNotMatch(K.kindHead(k).text, /^(This part|Adjust)$/);
  }
});

// Ben, December 4, 2026: the part's name truncated in the header ("Who would
// you build…", "Talk it through …"). It has the title row to itself and
// wraps; no CSS cuts it to an ellipsis (ADDON-DESIGN.md, Rules 12).
test('the part title is never cut to an ellipsis in the header', () => {
  const css = read('assets/site.css');
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => /\.p2-title\b/.test(m[1]));
  assert.ok(rules.length > 0);
  const cut = rules.filter((m) => /line-clamp|text-overflow:\s*ellipsis|white-space:\s*nowrap/.test(m[2])).map((m) => m[1].trim());
  assert.deepEqual(cut, []);
  // One card, one button (Ben chose it December 9, 2026): the title row is
  // the title, the clock's pill with its stepper, Bookmark, help, and the
  // panel's menu; the title still wraps rather than being cut.
  const frame = read('assets/panel-frame.js');
  const top = frame.slice(frame.indexOf("el('div', 'p2-top-row')"), frame.indexOf('top.appendChild(row)'));
  const into = [...top.matchAll(/row\.appendChild\((\w+)\)/g)].map((m) => m[1]);
  assert.deepEqual(into, ['title', 'clockBox', 'markSlot', 'help', 'menuEl']);
});

// The header's clock nudges were bare "−30" and "+30" (Ben, December 4,
// 2026). They are icon buttons from PanelControls, minus and plus, with their
// words in a tooltip and an aria-label (Controls in the panel, rule 10).
test('the clock nudges are icon buttons with aria-labels', () => {
  for (const [label, icon] of [['Take 30 seconds off the clock', 'minus'], ['Add 30 seconds to the clock', 'plus']]) {
    const s = C.spec({ label, variant: 'icon' });
    assert.equal(s.icon, icon);
    assert.equal(s.aria, label);
    assert.equal(s.title, label);
    assert.match(C.html({ label, variant: 'icon' }), new RegExp('aria-label="' + label + '"'));
  }
  const frame = read('assets/panel-frame.js');
  assert.match(frame, /C\.b\('Take 30 seconds off the clock', 'icon[ ']/);
  assert.match(frame, /C\.b\('Add 30 seconds to the clock', 'icon[ ']/);
  assert.doesNotMatch(frame, /'[−+]30'/);
});

// The real call of December 4, 2026 (Controls in the panel, rules 16 to 21).
test('the header’s clock shows the rooms’ time while they run, and counts up in red once a part runs over', () => {
  const src = read('assets/addon.js');
  assert.match(src, /clockLabel = 'Time left in the rooms'/);
  assert.match(src, /clockText = '\+' \+ window\.LiveLib\.clock\(/);
  assert.match(src, /nudge: !!\(S\.teaching && left && !roomsRun\)/);
});

test('no bare disclosure triangle in a panel: each section that opens in place is PanelControls.disclosure', () => {
  const found = [];
  for (const f of PANEL) read(f).split('\n').forEach((line, i) => {
    if (/^\s*\/\//.test(line)) return;
    for (const words of ['Change the question', 'Read the answers', 'Each room’s work', 'Recognize someone', 'Who is here', 'Keep these rooms as the cohort’s groups']) {
      if (line.includes("el('summary'") && line.includes(words)) found.push(f + ':' + (i + 1) + ' ' + words);
    }
  });
  assert.deepEqual(found, []);
  // A learner's Show your work folds as a row, with its icon and a chevron.
  assert.match(read('assets/addon.js'), /PC\.disclosure\(\{ title: W\(\)\.work/);
  // Who is here is the People tab's heading in the panel, not a fold.
  assert.match(read('assets/addon.js'), /roster-head/);
  // Keep these rooms as the cohort's groups is a row under Launch breakouts
  // (final real-call recheck, December 4, 2026: a bare ▸).
  assert.match(read('assets/breakouts.js'), /PC\.disclosure\(\{ title: saved\(\)\.length \? 'Change the cohort’s groups' : 'Keep these rooms as the cohort’s groups'/);
  // The Rooms report's earlier launches are the same rows on the session page
  // (SESSION-DESIGN.md, The rooms afterward).
  const session = read('assets/session.js');
  assert.doesNotMatch(session, /el\('summary', null, window\.RoomsReportLib\.launchLine/);
  assert.match(session, /PanelControls\.disclosure\(\{ title: window\.RoomsReportLib\.launchLine\(l, clock\)/);
});

// Final real-call recheck, December 4, 2026: a guest's Who is this? opened
// under the panel's fold, its members out of sight.
test('a menu opens under its icon when there is room, above it when there is not, and scrolls into view otherwise', () => {
  // anchor: the icon's box; card: the menu's height; clip: what the panel shows.
  const clip = { top: 100, bottom: 700 };
  assert.equal(C.menuSide({ top: 200, bottom: 236 }, 180, clip), 'down');
  assert.equal(C.menuSide({ top: 600, bottom: 636 }, 180, clip), 'up', 'near the fold, the card opens upward');
  assert.equal(C.menuSide({ top: 150, bottom: 186 }, 560, clip), 'scroll', 'no room either way: scroll it into view');
  assert.equal(C.menuSide({ top: 500, bottom: 536 }, 300, clip), 'up', 'more room above than below');
  const src = read('assets/panel-controls.js');
  assert.match(src, /menuSide\(/);
  assert.match(src, /'ctl-up'/);
  assert.match(read('assets/site.css'), /\.ctl-menu\.ctl-up > \.ctl-pop \{[^}]*bottom: calc\(100% \+ 4px\)/);
});

test('a choice of one is radio rows, and a guest is a row with a trailing menu', () => {
  const src = read('assets/addon.js');
  assert.match(src, /PC\.radio\(\{ label: c\.label/);
  assert.match(src, /role', 'radiogroup'/);
  const guests = src.slice(src.indexOf('function drawGuestRows'), src.indexOf('function drawGuest()'));
  assert.match(guests, /PC\.menu\(/);
  assert.match(guests, /roster-avatar/);
  assert.doesNotMatch(guests, /el\('select'\)/);
});

test('the stage shows one selected choice while a question is up, and no two tools share an icon', () => {
  const src = read('assets/addon.js');
  assert.match(src, /pressed: !on \|\| on === 'check'/);
  const icons = /var TOOL_ICONS = \{([^}]*)\}/.exec(src)[1];
  const pairs = [...icons.matchAll(/'([^']+)': '([a-z-]+)'/g)].map((m) => [m[1], m[2]]);
  const by = {};
  pairs.forEach(([name, icon]) => { (by[icon] = by[icon] || []).push(name); });
  assert.deepEqual(Object.entries(by).filter(([, names]) => names.length > 1), []);
  assert.ok(SPRITE.has('thumbs-up'));
});
