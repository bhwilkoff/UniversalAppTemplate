// One filled button per view, and nothing moves under the pointer
// (ADDON-DESIGN.md, Controls in the panel, rules 12 to 16; the real call of
// December 4, 2026: the leader's Session tab showed four strong fills, and
// after Call everyone back now the panel put Play where the pointer was).
//
// The panel's own drawing code (PanelFrame, PartCard, VideoPart, Breakouts,
// QuestionView, PanelControls) runs here in a small DOM, each view in the
// moments the call went through, and the filled buttons a person would see
// are counted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeWindow } from './fixtures/mini-dom.mjs';

const at = (p) => new URL('../../' + p, import.meta.url).pathname;
const read = (p) => readFileSync(at(p), 'utf8');
const FILES = ['assets/panel-controls.js', 'assets/live-lib.js', 'assets/part-card-lib.js', 'assets/part-card.js', 'assets/panel-frame.js',
  'assets/video-sync-lib.js', 'assets/video-part.js', 'assets/signals-lib.js', 'assets/breakouts-lib.js', 'assets/rooms-view-lib.js', 'assets/breakouts.js',
  'assets/question-view.js', 'assets/pick-list.js'];

function panel() {
  const w = makeWindow();
  FILES.forEach((f) => w.load(at(f)));
  const root = w.document.createElement('div');
  root.className = 'addon-panel';
  const ready = w.document.createElement('div'); ready.setAttribute('data-state', 'ready');
  root.appendChild(ready);
  w.document.body.appendChild(root);
  return { w, root, ready };
}
const vis = (n) => n.getClientRects().length > 0;
// What a person sees filled: every visible primary, after the panel settles.
function filled(w, root) {
  w.PanelControls.settle(root);
  return root.querySelectorAll('.ctl-primary').filter(vis).map((b) => b.textContent.trim());
}
// What site.css leaves filled: a primary that a rule at rest draws with no
// background (the old card rule outlined every .btn-primary on a part card,
// so a view could show no filled button at all) is not filled, whatever its
// class says. Rules for a state (:hover, :active ...) are left out.
const UNFILL = (() => {
  const css = read('assets/site.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!/(?:^|;)\s*background(?:-color)?:\s*(?:transparent|none)\b/.test(m[2])) continue;
    m[1].split(',').map((x) => x.trim()).forEach((sel) => {
      const last = sel.split(/\s+|>/).filter(Boolean).pop() || '';
      if (/(?:btn|ctl)-primary/.test(last) && !/:(?!not\()[\w-]+|::|\[aria-pressed/.test(sel)) out.push(sel);
    });
  }
  return out;
})();
function drawnFilled(w, root) {
  w.PanelControls.settle(root);
  return root.querySelectorAll('.ctl-primary').filter(vis).filter((b) => !UNFILL.some((sel) => b.matches(sel))).map((b) => b.textContent.trim());
}
const chain = () => {
  const p = Promise.resolve({ data: [], error: null });
  const b = new Proxy(function () {}, { get: (t, k) => (k === 'then' ? p.then.bind(p) : k === 'catch' ? p.catch.bind(p) : () => b), apply: () => b });
  return b;
};
const db = { from: () => chain(), rpc: () => Promise.resolve({ data: null, error: null }), channel: () => ({ on() { return this; }, subscribe() { return this; } }) };

// The leader's Session tab, as the cohort's panel draws it (addon.js startFrame, drawCard).
function leader(w, ready) {
  const F = w.PanelFrame.mount({ root: ready.parentNode, into: ready, teaching: true });
  F.draw({ title: 'Duck and Cover, together', step: 'Part 1 of 2', time: '2:00', nudge: false, chips: [], next: { label: 'Next part' }, canBack: true });
  const pc = w.PartCard.mount(F.pane('now'));
  pc.phase('part');
  return { F, pc };
}
function rooms(w, box, st, extra) {
  const groups = (extra && extra.groupList) || [
    { id: 'g1', name: 'Pricing', breakout: true, meet_url: 'https://meet.google.com/aaa-bbbb-ccc', group_members: [{ user_id: 'u1' }, { user_id: 'u2' }] },
    { id: 'g2', name: 'Room 2', breakout: true, meet_url: 'https://meet.google.com/ddd-eeee-fff', group_members: [{ user_id: 'u3' }, { user_id: 'u4' }] }
  ];
  return w.Breakouts.start(Object.assign({
    db, mount: box, cohort: { id: 'c1', groups: [] }, session: { id: 's1' }, meId: 'lead',
    people: () => ['u1', 'u2', 'u3', 'u4'].map((id) => ({ id, name: id })), groups: () => groups, allGroups: () => groups,
    presence: () => ({ u1: [{ room: 'g1' }], u3: [{ room: 'g2' }] }), signals: { state: () => st, send: () => Promise.resolve(), refresh: () => Promise.resolve() },
    reload: () => Promise.resolve(), nameOf: (id) => id, requests: () => [], roomPlaces: () => ({})
  }, extra || {}));
}
const running = () => ({ rooms: { id: 'sig1', ends_at: new Date(Date.now() + 7 * 60000 + 40000).toISOString(), created_at: new Date(Date.now() - 60000).toISOString() } });
const together = () => ({ rooms: null, together: { id: 'sig2', created_at: new Date().toISOString() } });
const video = (playing) => ({ on: true, show: 'video', video: { src: { kind: 'file', url: 'https://example.org/v.mp4' }, playing, pos: 114, at: Date.now() } });

test('the leader’s Session tab, a question asked, Clear in the header: Next is the one filled button, and Clear is words', () => {
  const { w, root, ready } = panel();
  const { F, pc } = leader(w, ready);
  F.stage({ what: 'The question', action: { label: 'Clear', go() {} } });
  pc.kind('question');
  pc.actions(w.PartCardLib.actions('question', { asked: true, open: true }), () => {});
  assert.deepEqual(filled(w, root), ['Next part']);
  const clear = F.stageLine().querySelector('.p2-stage-btn');
  assert.ok(clear.classList.contains('ctl-text'), 'the header’s Clear is a text button, never filled or tonal');
});

test('a video part while the rooms run: Next stays the one filled button, the rooms lead, and the video’s controls fold', () => {
  const { w, root, ready } = panel();
  const { pc } = leader(w, ready);
  pc.kind('video');
  const brk = w.document.createElement('div'); pc.part.appendChild(brk);
  const vbox = w.document.createElement('div'); pc.part.appendChild(vbox);
  rooms(w, brk, running());
  w.VideoPart.panelActions(vbox, { leading: true, part: { title: 'Duck and Cover', url: 'https://example.org/v.mp4' }, room: () => video(false), send() {}, fold: true });
  pc.sync();
  assert.deepEqual(filled(w, root), ['Next part']);
  const play = vbox.querySelectorAll('button').filter((b) => /^Play$/.test(b.textContent.trim()))[0];
  assert.ok(play, 'Play is drawn');
  assert.ok(!vis(play), 'Play is folded away while the rooms run');
  const fold = vbox.querySelector('details.ctl-disc');
  assert.ok(fold && vis(fold.querySelector('summary')), 'the fold is a row the leader can open');
  fold.querySelector('summary').click();
  assert.ok(vis(play), 'opening the row shows Play');
  assert.deepEqual(filled(w, root), ['Next part'], 'Play is tonal, so Next stays the only filled button');
});

test('the breakouts list keeps its actions in one place: under the heading, above the rooms, running and coming back', () => {
  for (const st of [running(), together()]) {
    const { w, root } = panel();
    const box = w.document.createElement('div'); box.className = 'breakouts'; root.appendChild(box);
    rooms(w, box, st);
    const kids = box.children;
    const acts = kids.findIndex((n) => n.classList.contains('breakouts-acts'));
    const list = kids.findIndex((n) => n.classList.contains('breakouts-rooms'));
    assert.ok(acts > 0 && kids[0].classList.contains('breakouts-state'), 'the actions come right after the rooms\' state line');
    assert.ok(list > acts, 'the rooms come after the actions, so a room’s lines never push them');
    const row = kids[acts];
    if (st.rooms) {
      assert.match(row.firstElementChild.textContent, /^Call everyone back/);
    } else {
      // Coming back: where Call everyone back was is words, and End breakouts
      // is at the row's other end, so a second press lands on nothing.
      assert.notEqual(row.firstElementChild.localName, 'button');
      assert.match(row.lastElementChild.textContent, /End breakouts/);
    }
  }
});

test('the rooms’ stepper shows the time left, with minus and plus icons that say what they do', () => {
  const { w, root } = panel();
  const box = w.document.createElement('div'); root.appendChild(box);
  rooms(w, box, running());
  const step = box.querySelector('.ctl-stepper');
  assert.match(step.querySelector('.ctl-step-value').textContent, /^\d+:\d\d left$/);
  const bs = step.querySelectorAll('button');
  assert.deepEqual(bs.map((b) => b.getAttribute('aria-label')), ['Take 1 minute off', 'Add 1 minute', 'Add 5 minutes']);
  bs.forEach((b) => assert.ok(b.querySelector('svg'), 'each step is an icon and its minutes'));
});

test('a rooms part before launch, and the Tools tab: Launch breakouts is the filled button, and Next yields', () => {
  for (const tab of ['now', 'tools']) {
    const { w, root, ready } = panel();
    const { F, pc } = leader(w, ready);
    const box = w.document.createElement('div');
    (tab === 'now' ? pc.part : F.pane('tools')).appendChild(box);
    pc.kind('rooms');
    rooms(w, box, {}, { groupList: [] });
    box.querySelector('details.breakouts-setup').open = true;
    pc.sync();
    F.show(tab);
    assert.deepEqual(filled(w, root), ['Send to breakouts'], tab);
    assert.ok(F.nextButton().classList.contains('ctl-tonal'), 'Next is drawn tonal while Launch breakouts is in view');
  }
});

test('a learner’s Send my answer is outlined until there is an answer to send, then filled', () => {
  const { w, root } = panel();
  const form = w.QuestionView.answer({ id: 'k1', kind: 'short', prompt: 'What did you notice first?' }, null, { onSend: () => null });
  root.appendChild(form);
  const send = () => form.querySelector('button[type="submit"]');
  assert.deepEqual(filled(w, root), []);
  assert.ok(send().classList.contains('ctl-outline'));
  const box = form.querySelector('textarea');
  box.value = 'The siren';
  box.dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.deepEqual(filled(w, root), ['Send my answer']);
  box.value = '';
  box.dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.deepEqual(filled(w, root), []);
});

test('where to be outranks everything a learner sees, and the panel keeps one filled button', () => {
  const { w, root } = panel();
  const PC = w.PanelControls;
  root.appendChild(PC.b('Show my app to everyone', 'primary', null));
  root.appendChild(PC.link('Join your room', 'https://meet.google.com/aaa-bbbb-ccc', 'primary', { rank: 3 }));
  root.appendChild(PC.b('Send my answer', 'primary', null, { rank: 2 }));
  assert.deepEqual(filled(w, root), ['Join your room']);
  // Every source that draws these says how much each matters.
  const sig = read('assets/signals.js');
  assert.ok(/'Join ' \+[^\n]*rank: 3/.test(sig), 'Join your room is where to be (rank 3)');
  assert.ok(/link\('Back to the main call', 'primary', v\.mainUrl, \{ rank: 3 \}\)/.test(sig), 'Back to the main call is where to be (rank 3)');
  assert.ok(/rank: 2/.test(read('assets/question-view.js')), 'Send my answer is an answer to send (rank 2)');
});

test('tonal is a tint in both themes: only the filled button is a strong fill', () => {
  const css = read('assets/site.css');
  const hex = (h) => { h = h.replace('#', ''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); };
  const lum = (h) => { const c = hex(h).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const dark = /@media \(prefers-color-scheme: dark\) \{ \.p2-panel \{ --tonal: (#[0-9a-f]{6}); --on-tonal: (#[0-9a-f]{6});/i.exec(css);
  assert.ok(dark, 'the dark tonal colors are set for the panel');
  const paper = '#131314', accent = '#a8c7fa';
  // A tint sits near the panel; the filled button stands well apart from it.
  // Meet's #004a77 is as dark as a tint but saturated, and read as filled:
  // a tint is close to the panel in lightness and nearly grey.
  const chroma = (h) => { const c = hex(h); return Math.max(...c) - Math.min(...c); };
  assert.ok(ratio(dark[1], paper) < 2 && chroma(dark[1]) < 0.15, 'dark tonal ' + dark[1] + ' is a tint of the panel, not a fill');
  assert.ok(ratio(accent, paper) > 3 * ratio(dark[1], paper), 'the filled button is the strong one');
  assert.ok(ratio(dark[2], dark[1]) >= 4.5, 'its words stay readable');
  assert.doesNotMatch(css, /\.p2-panel \.pc \.ctl-primary\s*\{[^}]*--tonal/, 'no primary is drawn tonal by a CSS override: the variant says what it is');
});

test('a control drawn in answer to a press ignores a click within 0.7 seconds of it, then works', () => {
  const { w, root } = panel();
  const PC = w.PanelControls;
  let played = 0, t = 1000;
  const realNow = Date.now;
  Date.now = () => t;
  try {
    const call = PC.b('Call everyone back now', 'tonal', () => {
      // The press redraws the panel, and Play lands where the pointer is.
      root.replaceChildren(PC.b('Play', 'tonal', () => { played++; }));
    });
    root.appendChild(call);
    call.click();
    t += 200;
    root.querySelector('button').click();
    assert.equal(played, 0, 'the second press of a double press does not play the video for everyone');
    t += 800;
    root.querySelector('button').click();
    assert.equal(played, 1, 'a deliberate press a moment later works');
  } finally { Date.now = realNow; }
});

test('the header keeps its height: the stage line keeps Clear’s room, and a leader’s chips keep theirs', () => {
  const { w, ready } = panel();
  const { F } = leader(w, ready);
  F.stage({ what: 'The question', action: null });
  const btn = F.stageLine().querySelector('.p2-stage-btn');
  assert.ok(!btn.hidden && btn.style.visibility === 'hidden', 'Clear is kept in place, unseen, rather than removed');
  F.draw({ title: 'x', chips: [], next: { label: 'Next part' } });
  const chips = ready.querySelector('.p2-chips');
  assert.ok(!chips.hidden && chips.classList.contains('is-empty'), 'an empty line of chips keeps its height for a leader');
  const css = read('assets/site.css');
  assert.match(css, /\.p2-panel \.p2-stage \{[^}]*min-height: 36px/);
  assert.match(css, /\.p2-panel \.p2-chips\.is-empty \{[^}]*min-height/);
});

// The final real-call recheck, December 4, 2026
// (~/.humanshaped/realcall-2026-12-04-final/): the Tools tab had no filled
// button, Pick for discussion moved its controls under the pointer, and Call
// everyone back became Call everyone back now where it was pressed.

test('the cohort’s Tools tab: Ask everyone is the filled button, and Next yields, with or without a question typed', () => {
  const { w, root, ready } = panel();
  const { F } = leader(w, ready);
  // The form as addon/index.html writes it, upgraded as addon.js upgrades it.
  const variant = /\['\[data-ask\] button\[type="submit"\]', '([^']+)'(?:, (\{[^}]*\}))?\]/.exec(read('assets/addon.js'));
  assert.ok(variant, 'addon.js gives Ask everyone its weight');
  const d = w.document.createElement('details'); d.className = 'addon-ask'; d.open = true;
  const f = w.document.createElement('form'); d.appendChild(f);
  const b = w.document.createElement('button'); b.type = 'submit'; b.textContent = 'Ask everyone'; f.appendChild(b);
  F.pane('tools').appendChild(d);
  w.PanelControls.upgrade(b, variant[1], variant[2] ? { rank: Number(/rank: (\d)/.exec(variant[2])[1]) } : undefined);
  F.show('tools');
  assert.deepEqual(filled(w, root), ['Ask everyone']);
  assert.ok(F.nextButton().classList.contains('ctl-tonal'), 'Next yields while Ask everyone is in view');
  F.show('now');
  assert.deepEqual(filled(w, root), ['Next part'], 'back on the Session tab, Next is filled again');
});

test('an open room’s tools: Ask everyone, Ask for ideas, and Put it on the stage are filled, and Next: Question yields', () => {
  const src = read('assets/open-room.js');
  for (const words of ['Ask everyone', 'Ask for ideas', 'Put it on the stage']) {
    const at = src.indexOf("'" + words + "', '");
    assert.ok(at > 0, words + ' is drawn');
    assert.match(src.slice(at, at + words.length + 14), /', 'primary'/, words + ' is the open tool’s filled button');
  }
  const { w, root, ready } = panel();
  const { F } = leader(w, ready);
  F.draw({ title: 'x', chips: [], next: { label: 'Next: Question' } });
  F.pane('tools').appendChild(w.PanelControls.b('Ask everyone', 'primary', null));
  F.show('tools');
  assert.deepEqual(filled(w, root), ['Ask everyone']);
  assert.ok(F.nextButton().classList.contains('ctl-tonal'));
});

function picks(w, box, o) {
  box.replaceChildren();
  const check = { id: 'k1', kind: 'short', prompt: 'One word for the film?' };
  w.PickList.draw(box, Object.assign({
    check, canName: true, field: null, picks: [], up: null,
    rows: [{ id: 'a1', who: 'Ana', answer: { body: 'Scary' }, pickable: true }, { id: 'a2', who: 'Kofi', answer: { body: 'Calm' }, pickable: true }],
    onPin() {}, onPick() {}
  }, o));
  return box;
}
// Each row's actions, as places: what sits in each, and whether it shows.
const places = (li) => li.querySelector('.pick-acts').children.map((n) => ({ cls: n.className.split(' ').filter((c) => /^pick-/.test(c)).join(' '), seen: n.style.visibility !== 'hidden' && !n.hidden }));

test('Read the answers keeps every row’s actions in fixed places, so putting one answer up moves no other row', () => {
  const { w, root } = panel();
  const box = w.document.createElement('div'); root.appendChild(box);
  picks(w, box, {});
  const before = box.querySelectorAll('.live-answers > li').map(places);
  assert.deepEqual(before[0].map((p) => p.cls), ['pick-pin', 'pick-pick', 'pick-name'], 'Put on stage, Pick, and the place for Show the name');
  assert.equal(before[0][2].seen, false, 'Show the name’s place is kept, unseen, while the answer is not up');
  picks(w, box, { picks: ['a1', 'a2'], up: { id: 'a1', named: false } });
  const lis = box.querySelectorAll('.live-answers > li');
  assert.deepEqual(lis.map(places).map((r) => r.map((p) => p.cls)), before.map((r) => r.map((p) => p.cls)), 'the same places in every row, up or not');
  assert.equal(places(lis[0])[2].seen, true, 'the answer up shows Show the name in its place');
  assert.equal(places(lis[1])[2].seen, false);
  assert.match(lis[0].querySelector('.pick-pin').textContent, /Take it down/);
  assert.match(lis[1].querySelector('.pick-pin').textContent, /Put on stage/);
  // An open room has no names to show, so no place is kept for them.
  picks(w, box, { canName: false });
  assert.deepEqual(places(box.querySelector('.live-answers > li')).map((p) => p.cls), ['pick-pin', 'pick-pick']);
});

test('Show in order is a pager with fixed places, there from the first answer that can be picked', () => {
  const { w, root } = panel();
  const box = w.document.createElement('div'); root.appendChild(box);
  const pager = () => {
    const row = box.querySelector('.addon-picks');
    assert.ok(row, 'the row is there');
    return row.children.map((n) => ({ cls: n.className.split(' ').filter((c) => /^pick-/.test(c)).join(' '), text: n.textContent.trim(), aria: n.getAttribute('aria-label'), off: !!n.disabled }));
  };
  // Before any pick the row keeps its place, so the first Pick moves nothing under it.
  picks(w, box, {});
  let p = pager();
  assert.deepEqual(p.map((x) => x.cls), ['pick-prev', 'pick-mid', 'pick-next']);
  assert.deepEqual(p.map((x) => x.off), [true, true, true], 'nothing to step through, and nothing to show in order yet');
  picks(w, box, { picks: ['a1', 'a2'] });
  p = pager();
  assert.deepEqual(p.map((x) => x.off), [true, false, true]);
  assert.match(p[1].text, /^Show in order \(2\)$/);
  // Stepping: Previous answer and Next answer never trade places.
  picks(w, box, { picks: ['a1', 'a2'], up: { id: 'a1' } });
  p = pager();
  assert.deepEqual(p.map((x) => x.cls), ['pick-prev', 'pick-mid', 'pick-next']);
  assert.deepEqual([p[0].aria, p[1].text, p[2].aria], ['Previous answer', '1 of 2', 'Next answer']);
  assert.deepEqual(p.map((x) => x.off), [true, false, false].map((v, i) => (i === 1 ? p[1].off : v)), 'at 1 of 2, Previous answer is there and disabled');
  assert.equal(p[2].off, false);
  picks(w, box, { picks: ['a1', 'a2'], up: { id: 'a2' } });
  p = pager();
  assert.deepEqual([p[0].aria, p[1].text, p[2].aria], ['Previous answer', '2 of 2', 'Next answer'], 'the same places at 2 of 2');
  assert.deepEqual([p[0].off, p[2].off], [false, true]);
  // No answer that can be picked: no row at all.
  box.replaceChildren();
  w.PickList.draw(box, { check: { id: 'k1', kind: 'short', prompt: 'x' }, rows: [{ id: 'a1', who: 'Ana', answer: { body: 'x' }, pickable: false }], picks: [], up: null, onPin() {}, onPick() {} });
  assert.equal(box.querySelector('.addon-picks'), null);
});

test('at thirty seconds left, Call everyone back now comes on a line of its own, never where Call everyone back was', () => {
  const soon = () => ({ rooms: { id: 'sig1', ends_at: new Date(Date.now() + 20000).toISOString(), created_at: new Date(Date.now() - 60000).toISOString() } });
  const { w, root } = panel();
  const box = w.document.createElement('div'); box.className = 'breakouts'; root.appendChild(box);
  rooms(w, box, running());
  const first = box.querySelector('.breakouts-acts').firstElementChild;
  assert.equal(first.localName, 'button');
  assert.match(first.textContent, /^Call everyone back$/);
  assert.ok(first.classList.contains('breakouts-slot'), 'the button sits in the row’s first place, of a fixed width');
  box.replaceChildren();
  rooms(w, box, soon());
  const acts = box.querySelector('.breakouts-acts');
  const slot = acts.firstElementChild;
  assert.notEqual(slot.localName, 'button', 'where Call everyone back was, words');
  assert.ok(slot.classList.contains('breakouts-slot'), 'the words keep the button’s width, so the stepper beside them stays put');
  assert.match(slot.textContent, /Everyone comes back at zero/);
  assert.ok(!acts.querySelectorAll('button').some((b) => /Call everyone back now/.test(b.textContent)), 'not in the row that was pressed');
  const now = box.children[box.children.indexOf(acts) + 1];
  assert.ok(now && now.classList.contains('breakouts-now'), 'a line of its own, right under the countdown');
  assert.match(now.textContent, /Call everyone back now/);
  for (const f of ['assets/breakouts.js', 'assets/open-room.js']) {
    assert.doesNotMatch(read(f), /leftMs <= 31000 \? 'Call everyone back now'|left <= 31000 \? 'Call everyone back now'/, f + ' never relabels the pressed button');
  }
});

// A ranked primary on a part card keeps its fill (December 4, 2026: an open
// room's In groups card drew Send to breakouts outlined under the old
// card rule, settle drew Last part tonal, and the view had no filled button).
test('an open room’s In groups card: Send to breakouts is the one filled button as drawn, and Last part yields', () => {
  const src = read('assets/open-room.js');
  assert.match(src, /btn\('Send to breakouts', 'primary'/, 'the open room draws it as a primary');
  assert.match(src, /el\('div', 'open-add is-stack open-groups-send'\)/);
  const { w, root, ready } = panel();
  const F = w.PanelFrame.mount({ root: ready.parentNode, into: ready, teaching: true });
  F.draw({ title: 'Duck and Cover, together', step: 'Part 3 of 3', chips: [], next: { label: 'Last part' }, canBack: true });
  const pc = w.PartCard.mount(F.pane('now'));
  pc.phase('part');
  pc.kind('rooms');
  // The card as open-room.js groupsLaunch and roomsSender build it.
  const launch = w.document.createElement('div'); launch.className = 'p2-group open-groups-launch';
  const send = w.document.createElement('div'); send.className = 'open-add is-stack open-groups-send';
  send.appendChild(w.PanelControls.b('Send to breakouts', 'primary', null));
  launch.appendChild(send); pc.part.appendChild(launch);
  pc.sync();
  assert.ok(root.classList.contains('p2-panel'), 'drawn in Meet’s panel, where the card rules apply');
  assert.deepEqual(drawnFilled(w, root), ['Send to breakouts']);
  assert.ok(F.nextButton().classList.contains('ctl-tonal'), 'Last part is tonal while Send to breakouts is in view');
});

test('a cohort’s rooms part before launch: Launch breakouts on the card is filled as drawn, and Next yields', () => {
  const { w, root, ready } = panel();
  const { F, pc } = leader(w, ready);
  const box = w.document.createElement('div'); pc.part.appendChild(box);
  pc.kind('rooms');
  rooms(w, box, {}, { groupList: [] });
  box.querySelector('details.breakouts-setup').open = true;
  pc.sync();
  assert.deepEqual(drawnFilled(w, root), ['Send to breakouts']);
  assert.ok(F.nextButton().classList.contains('ctl-tonal'));
});

test('no card rule outlines a PanelControls primary, so settle alone decides what is filled', () => {
  const { w, root } = panel();
  root.classList.add('p2-panel');
  for (const ctx of ['pc', 'pc room-panel']) {
    const card = w.document.createElement('div'); card.className = ctx;
    const b = w.PanelControls.b('Ask everyone', 'primary', null);
    card.appendChild(b); root.replaceChildren(card);
    assert.ok(!UNFILL.some((sel) => b.matches(sel)), ctx + ': ' + UNFILL.filter((sel) => b.matches(sel)).join(', '));
  }
});
