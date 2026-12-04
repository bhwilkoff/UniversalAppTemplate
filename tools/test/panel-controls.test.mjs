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
  'assets/model-picker.js', 'assets/chat-view.js'];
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
  const html = C.html({ label: 'Previous part', variant: 'icon', icon: 'caret-left' });
  assert.match(html, /aria-label="Previous part"/);
  assert.match(html, /title="Previous part"/);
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
