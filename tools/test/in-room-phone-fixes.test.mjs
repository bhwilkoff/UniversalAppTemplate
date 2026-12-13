// Small fixes found on a real iPhone 12 (research/inroom/README.md, December 12,
// 2026), and the attendee's reaction control: a table group is the moment, not a
// card above the last question; its field and button can be read and pressed;
// Mark it up starts with drawing on and says so; the captions say Tap; the
// group's mark has the projector's shape. The real open-room.js runs in the
// mini DOM as an attendee on /room/?<code>&in=room.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { openRoomHost } from './fixtures/open-room-harness.mjs';
import { rulesOf, px } from './touch-targets.test.mjs';

const require = createRequire(import.meta.url);
const PL = require('../../assets/projector-lib.js');
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const NAMED = { 'hs-room-name': 'Test learner' };

async function running() {
  const h = openRoomHost({ guest: true, inRoom: true, inperson: true, storage: NAMED });
  await h.advance(100);
  h.relay.lead({ t: 'start', title: 'Demo', inperson: true });
  await h.advance(100);
  return h;
}
const deliver = (h, m) => h.relay.sockets.forEach((s) => s.onmessage({ data: JSON.stringify(m) }));
const GROUP = { mark: 'C', size: 3, prompt: 'Compare notes', notes: [] };

test('a table group replaces the question on the phone, and the question returns when the groups end', async () => {
  const h = await running();
  h.relay.lead({ t: 'ask', kind: 'choice', prompt: 'Which one?', choices: ['One', 'Two'] });
  await h.advance(100);
  assert.match(h.text(), /Which one\?/);
  h.relay.lead({ t: 'tables', size: 3 });
  deliver(h, { t: 'table', table: GROUP });
  await h.advance(100);
  assert.ok(h.root.querySelector('.room-table'), 'the group is on screen');
  assert.doesNotMatch(h.text(), /Which one\?/, 'the question is not stacked under it');
  assert.equal(h.root.querySelectorAll('.open-picks').length, 0, 'nor are its choices');
  deliver(h, { t: 'table', table: null });
  h.relay.lead({ t: 'tables', open: false });
  await h.advance(100);
  assert.equal(h.root.querySelector('.room-table'), null);
  assert.match(h.text(), /Which one\?/, 'the question is the moment again');
});

test('the group card has a full-width 48-point field at 16 px, and a button with an icon and the word Add', async () => {
  const h = await running();
  h.relay.lead({ t: 'tables', size: 3 });
  deliver(h, { t: 'table', table: GROUP });
  await h.advance(100);
  const form = h.root.querySelector('.room-table form');
  const input = form.querySelector('input'), add = form.querySelector('button');
  assert.equal(input.getAttribute('aria-label'), 'Add a note for your group');
  assert.equal(add.textContent.trim(), 'Add', 'the button says what it does');
  assert.ok(add.querySelector('svg'), 'with an icon');
  const css = read('assets/site.css'), rules = rulesOf(css).filter((r) => /\.in-room \.room-table/.test(r.sel));
  const rule = (re) => rules.find((r) => re.test(r.sel));
  const f = rule(/\.room-table \.open-add input/);
  assert.equal(f.decls.width, '100%', 'the field is as wide as the card');
  assert.equal(px(f.decls['min-height'], { '--tap': '48px' }), 48);
  assert.equal(px(f.decls['font-size'], { '--field-font': '16px' }), 16);
  const b = rule(/\.room-table \.open-add \.ctl/);
  assert.equal(px(b.decls['min-height'], { '--tap': '48px' }), 48);
  assert.equal(b.decls.width, '100%');
  assert.notEqual(b.decls.color, b.decls.background, 'the button is not the card’s own color');
  assert.equal(rule(/\.room-table \.open-add$/).decls['grid-template-columns'], 'minmax(0, 1fr)', 'one column, so nothing truncates');
  // Negative control: the old rules gave the card no width and the button the card's own color.
  assert.equal(rulesOf('.room-table { background: var(--accent); }').filter((r) => /\.open-add input/.test(r.sel)).length, 0);
});

test('a group’s mark carries the shape the projector draws for it, so color is never the only cue', async () => {
  const h = await running();
  h.relay.lead({ t: 'tables', size: 3 });
  for (const [mark, want] of [['A', 0], ['B', 1], ['C', 2], ['F', 5]]) {
    deliver(h, { t: 'table', table: Object.assign({}, GROUP, { mark }) });
    await h.advance(100);
    const path = h.root.querySelector('.room-table-shape path');
    assert.ok(path, 'a shape for ' + mark);
    assert.equal(path.getAttribute('d'), PL.SHAPES[want], mark + ' has the projector’s shape number ' + want);
  }
  assert.notEqual(PL.SHAPES[0], PL.SHAPES[1], 'negative control: two groups differ');
  assert.match(read('assets/open-room.js'), /PL\.groupIndex\(t\.mark\)/, 'the same function the projector uses');
});

test('Mark it up starts with drawing on and the button says Done; Done turns it off and it reads Draw', async () => {
  const h = await running();
  h.relay.lead({ t: 'ask', kind: 'mark', prompt: 'Circle it', points: 1 });
  await h.advance(100);
  const field = h.root.querySelector('.mark-field');
  assert.ok(field, 'the mark question is up');
  assert.match(field.className, /is-drawing-on/, 'drawing is on from the start');
  const toggle = h.root.querySelector('.mark-tools button');
  assert.equal(toggle.textContent.trim(), 'Done');
  assert.equal(toggle.getAttribute('aria-pressed'), 'true');
  await h.press('Done');
  assert.doesNotMatch(h.root.querySelector('.mark-field').className, /is-drawing-on/, 'Done puts the finger back to scrolling');
  const again = h.root.querySelector('.mark-tools button');
  assert.equal(again.textContent.trim(), 'Draw');
  assert.equal(again.getAttribute('aria-pressed'), 'false');
});

test('the dot caption says Tap on the in-person page, and keeps Press on a call’s panel', async () => {
  const h = await running();
  h.relay.lead({ t: 'ask', kind: 'dot', prompt: 'Where?', points: 1 });
  await h.advance(100);
  assert.match(h.text(), /Tap the slide to place your dot\. Tap again to move it\./);
  assert.doesNotMatch(h.text(), /Press the slide/);
  const src = read('assets/open-room.js');
  assert.match(src, /\(inPerson\(\) \? 'Tap' : 'Press'\)/, 'chosen by the page, so Meet and Zoom keep Press');
  const qv = read('assets/question-view.js');
  assert.match(qv, /\(touchy\(\) \? 'Tap' : 'Press'\) \+ \(max > 1/, 'the shared dot field too, only where there is a finger');
});

test('reactions: one icon with no words, quiet until opened; the sizes hold; a tap is kept on this phone only', async () => {
  const h = await running();
  assert.equal(h.root.querySelectorAll('.moment-react').length, 0, 'nothing while the leader has them off');
  h.relay.lead({ t: 'reactions', open: true });
  h.relay.lead({ t: 'stances', open: true });
  await h.advance(100);
  const sum = h.root.querySelector('.moment-react > summary');
  assert.ok(sum, 'one control');
  assert.equal(sum.textContent.trim(), '', 'an icon, no words');
  assert.equal(sum.getAttribute('aria-label'), 'React', 'but it has a name for a screen reader');
  assert.ok(sum.querySelectorAll('svg').length === 2, 'a face when closed, a cross when open');
  assert.equal(h.root.querySelector('.moment-react').getAttribute('open'), null, 'closed, so quiet');
  const css = rulesOf(read('assets/site.css')).filter((r) => /\.in-room \.moment-react > summary\.moment-react-icon/.test(r.sel))[0];
  const vars = { '--tap': '48px' };
  assert.equal(px(css.decls.width, vars), 48); assert.equal(px(css.decls.height, vars), 48);
  assert.match(read('assets/icons.svg'), /<symbol id="smiley"/);
  // A tap sends the reaction and keeps it, per moment, on this device.
  const sent = [];
  h.relay.sockets.forEach((s) => { const send = s.send.bind(s); s.send = (d) => { sent.push(d); send(d); }; });
  h.root.querySelectorAll('.moment-emoji button')[3].click();
  await h.advance(100);
  assert.ok(sent.some((d) => /"t":"react","r":"clap"/.test(d)), 'sent to the room');
  const kept = JSON.parse(h.store.get('hs-page:abc-defg-hij'));
  assert.equal(kept.reacts.length, 1);
  assert.equal(kept.reacts[0].e.clap, 1);
  assert.ok(!JSON.stringify(kept.reacts).match(/pid|people|everyone/i), 'only this person’s own');
  // Agree is kept as where this person stands.
  h.root.querySelectorAll('.moment-stances button')[0].click();
  await h.advance(100);
  assert.equal(JSON.parse(h.store.get('hs-page:abc-defg-hij')).reacts[0].stance, 'agree');
});
