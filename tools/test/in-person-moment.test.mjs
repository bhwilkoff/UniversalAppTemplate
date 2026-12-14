// The in-person attendee page shows only the current moment (DESIGN-KIT.md,
// "The attendee screen shows only the current moment"; Ben, December 12,
// 2026: "There is no reason to add additional things that are outside of the
// presentation you are attending right now"). The real open-room.js runs in
// the mini DOM, as an attendee on /room/?<code>&in=room, in every state; the
// Meet and Zoom panels are checked to be the frame they were.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openRoomHost } from './fixtures/open-room-harness.mjs';

const at = (p) => new URL('../../' + p, import.meta.url).pathname;
const read = (p) => readFileSync(at(p), 'utf8');
const NAMED = { 'hs-room-name': 'Test learner' };
const SKIPPED = { 'hs-room-nameskip': '1' };

// What may stay on screen from moment to moment: the brand, and a quiet word only while disconnected.
const ALLOWED = ['moment-brand', 'moment-offline'];
const HEADERS = /\bp2-top\b|\bp2-title\b|\bp2-tabs\b|\bp2-chips\b|\bp2-bar\b|\bp2-stage\b/;
const GONE = /See the stage here|Larger stage|Smaller stage|Start one myself|Start a session|Drive sessions|Show my Drive|Find a session|Your sessions|in the call|after the call|Sign in|Open in a new tab|Your name\b/;

function persistent(h) {
  // Anything drawn outside the moment's own pane that is not the brand or the offline word.
  const bad = [];
  h.root.querySelectorAll('header, .p2-top, .p2-tabs, .p2-bar, .p2-title, .room-stage-see, .room-stage-size, [data-room-see], [data-room-size]').forEach((n) => bad.push(n.className || n.localName));
  const shell = h.root.querySelector('.moment') || h.root.querySelector('.open-lobby');
  if (shell) shell.childNodes.filter((n) => n.nodeType === 1).forEach((n) => {
    const cls = String(n.className || '');
    if (/moment-body|p2-low|moment-name|open-waiting|open-mypage|actions/.test(cls) || /^(h1|section|form|p)$/.test(n.localName) && !/moment-brand|moment-offline/.test(cls)) return;
    if (!ALLOWED.some((a) => cls.includes(a))) bad.push(cls || n.localName);
  });
  return bad;
}
function inputs(h) { return h.root.querySelectorAll('input, textarea').filter(h.visible); }

async function attendee(storage) {
  const h = openRoomHost({ guest: true, inRoom: true, storage: storage || NAMED });
  await h.advance(100);
  return h;
}
async function running(storage) {
  const h = await attendee(storage);
  h.relay.lead({ t: 'start', title: 'Demo', inperson: true });
  await h.advance(100);
  return h;
}

test('waiting: joined, the leader has not opened it, and nothing to start or open', async () => {
  const h = await attendee();
  const t = h.text();
  assert.match(t, /You have joined the room\./);
  assert.match(t, /Waiting for the leader to open the room\./);
  assert.doesNotMatch(t, GONE);
  assert.doesNotMatch(t, /Your page from today/, 'no page before anything happened');
  assert.deepEqual(persistent(h), []);
  assert.equal(inputs(h).length, 0, 'no name field once the name moment is past');
  assert.equal(h.root.querySelectorAll('a').length, 0, 'nothing links away');
  assert.equal(h.buttons().length, 0, 'no buttons while waiting');
});

test('the first moment asks a name once, with a Skip, and is never shown again', async () => {
  const h = await attendee({});
  assert.equal(inputs(h).length, 1, 'one field');
  assert.deepEqual(h.buttons().map((b) => b.textContent.trim()).sort(), ['Continue', 'Skip']);
  assert.doesNotMatch(h.text(), /See the stage here|Larger stage|Start one myself|Drive|in the call/, 'only the question');
  await h.press('Skip');
  assert.equal(inputs(h).length, 0);
  assert.match(h.text(), /You have joined the room\./);
  assert.equal(h.store.get('hs-room-nameskip'), '1', 'kept on this device');
  // A second visit on the same device never asks.
  const again = await attendee({ 'hs-room-nameskip': '1' });
  assert.equal(inputs(again).length, 0);
  // A name is the other way past it.
  const named = await attendee({ 'hs-room-name': 'Ana' });
  assert.equal(inputs(named).length, 0);
});

test('running: a slide, a question, and Look up each leave only the moment on screen', async () => {
  const h = await running();
  assert.deepEqual(persistent(h), []);
  assert.equal(h.root.querySelectorAll('.p2-top, .p2-tabs, .p2-title').length, 0, 'no header, tabs, or title');
  assert.doesNotMatch(h.text(), GONE);
  assert.equal(inputs(h).length, 0, 'no name field on the live screen');
  assert.doesNotMatch(h.text(), /Your page from today/, 'not before the end');
  assert.equal(h.root.querySelectorAll('.open-reacts, .open-stances, .moment-react').length, 0, 'no reactions while they are off');
  h.relay.lead({ t: 'ask', kind: 'choice', prompt: 'Which?', choices: ['One', 'Two', 'Three'] });
  await h.advance(100);
  assert.match(h.text(), /Which\?/);
  assert.deepEqual(persistent(h), []);
  assert.doesNotMatch(h.text(), GONE);
  assert.doesNotMatch(h.text(), /Your page from today/);
  assert.equal(h.root.querySelectorAll('.open-reacts, .open-stances, .moment-react').length, 0);
  h.relay.lead({ t: 'ask', kind: 'short', prompt: 'Say more' });
  await h.advance(100);
  assert.equal(inputs(h).length, 1, 'the answer field is the moment, not a name field');
  assert.doesNotMatch(h.text(), /Your name/);
});

test('reactions and stances show only when the leader turns them on, as one control', async () => {
  const h = await running();
  assert.equal(h.root.querySelectorAll('.moment-react').length, 0);
  h.relay.lead({ t: 'reactions', open: true });
  await h.advance(100);
  assert.equal(h.root.querySelectorAll('.moment-react').length, 1, 'one control');
  assert.ok(h.root.querySelectorAll('.moment-emoji').length === 1 && h.root.querySelectorAll('.moment-stances').length === 0, 'the emoji row alone');
  h.relay.lead({ t: 'stances', open: true });
  await h.advance(100);
  assert.equal(h.root.querySelectorAll('.moment-react').length, 1, 'still one control, not two rows');
  assert.equal(h.root.querySelectorAll('.moment-stances').length, 1);
  h.relay.lead({ t: 'reactions', open: false });
  h.relay.lead({ t: 'stances', open: false });
  await h.advance(100);
  assert.equal(h.root.querySelectorAll('.moment-react').length, 0, 'gone when off again');
  assert.equal(h.root.querySelectorAll('.open-reacts, .open-stances').length, 0, 'and the call-era rows never drawn');
});

test('Your page from today appears only after the leader ends the session', async () => {
  const h = await running();
  h.relay.lead({ t: 'ask', kind: 'short', prompt: 'Say more' });
  await h.advance(100);
  assert.doesNotMatch(h.text(), /Your page from today/);
  h.relay.sockets[0].send(JSON.stringify({ t: 'end' }));
  await h.advance(100);
  assert.match(h.text(), /The session has ended\./);
  assert.match(h.text(), /Your page from today/);
  assert.doesNotMatch(h.text(), GONE);
  assert.deepEqual(persistent(h), []);
});

test('Draw together is a moment of its own, told to the page, never a corner button', async () => {
  const h = await running();
  assert.equal(h.moments.filter(Boolean).length, 0);
  h.relay.lead({ t: 'draw' });
  await h.advance(100);
  assert.equal(h.moments[h.moments.length - 1], 'draw');
  assert.doesNotMatch(h.text(), /See the stage here|Larger stage/);
  h.relay.lead({ t: 'show', show: 'welcome' });
  await h.advance(100);
  assert.equal(h.moments[h.moments.length - 1], '');
});

test('a quiet word shows only while disconnected', async () => {
  const h = await running();
  const off = h.root.querySelector('.moment-offline');
  assert.ok(off && off.hidden, 'hidden while connected');
  assert.equal(off.textContent, 'Reconnecting');
});

test('negative control: a leader’s own panel, and the call’s, keep the header and the lobby', async () => {
  const meet = openRoomHost({ guest: true, storage: NAMED });
  await meet.advance(100);
  assert.match(meet.text(), /Start one myself/, 'a guest on the call’s room page still sees the lobby');
  const lead = openRoomHost({});
  await lead.advance(100);
  lead.relay.lead({ t: 'start', title: 'Demo', inperson: true });
  await lead.advance(100);
  assert.ok(lead.root.querySelectorAll('.p2-top').length > 0, 'the leader’s panel keeps its header');
  assert.equal(lead.root.querySelectorAll('.moment').length, 0);
});

test('the persistence check flags a header, so it is not vacuous', () => {
  const fake = { root: { querySelectorAll: (sel) => (/p2-top/.test(sel) ? [{ className: 'p2-top' }] : []), querySelector: () => null } };
  assert.deepEqual(persistent(fake), ['p2-top']);
});

test('Meet and Zoom stay as they were: the frame, the markup, and no in-person word in their pages', () => {
  const src = read('assets/open-room.js');
  assert.match(src, /F = mine_ \? momentFrame\(\) : window\.PanelFrame\.mount\(/, 'every other role mounts the same frame');
  assert.match(src, /function attendee\(\) \{ return inPerson\(\) && !isHost\(\); \}/);
  assert.match(src, /function inPerson\(\) \{ return !IN_ZOOM &&/, 'never in Zoom');
  for (const page of ['addon/index.html', 'zoom/index.html']) {
    const html = read(page);
    assert.doesNotMatch(html, /in-room|moment-|touch-targets/, page);
  }
  assert.doesNotMatch(read('assets/panel-frame.js'), /in-room|moment-/, 'the frame itself is untouched');
  assert.doesNotMatch(read('assets/addon.js'), /in-room|touchy/, 'Meet’s add-on page is untouched');
  // Every added rule is scoped to the in-person page.
  const css = read('assets/site.css'), from = css.indexOf('BEGIN touch-first in-person audience'), to = css.indexOf('END touch-first in-person audience');
  assert.ok(from > 0 && to > from);
  const block = css.slice(from, to).replace(/^[\s\S]*?\*\//, '').replace(/\/\*[\s\S]*?\*\//g, '');
  const sels = [...block.matchAll(/(?:^|\})\s*([^{}@]+)\{/g)].map((m) => m[1].trim()).filter((s) => !/^\d|^from|^to/.test(s));
  const loose = sels.filter((s) => s.split(',').some((x) => !/(^|\s)(html:has\(body\.in-room\)|\.in-room)(\s|$|\.)/.test(x.trim()) && !/^\.in-room/.test(x.trim()) && !/^html:has\(body\.in-room\)/.test(x.trim())));
  assert.deepEqual(loose.filter((s) => !/^(0%|40%|80%)/.test(s)), []);
});

test('in person, reactions and stances are off until the leader turns them on, on a paired phone too, and the leader’s move says so', async () => {
  for (const key of [undefined, 'a'.repeat(32)]) {
    const h = openRoomHost({ guest: true, inRoom: true, storage: NAMED, key });
    await h.advance(100);
    h.relay.lead({ t: 'start', title: 'Demo', inperson: true });
    h.relay.lead({ t: 'ask', kind: 'choice', prompt: 'Which?', choices: ['One', 'Two'] });
    await h.advance(100);
    assert.equal(h.root.querySelectorAll('.open-reacts, .open-stances, .moment-react, .react-btn').length, 0, 'nothing to react with, key ' + key);
    assert.doesNotMatch(h.text(), /Agree|Disagree|Not sure|React/);
  }
  const lead = openRoomHost({});
  await lead.advance(100);
  lead.relay.lead({ t: 'start', title: 'Demo', inperson: true });
  await lead.advance(100);
  const src = read('assets/open-room.js');
  assert.match(src, /label: 'Agree and disagree', on: sOn/);
  assert.equal(lead.relay.room.stancesOpen, undefined, 'off by default in the room itself');
  assert.equal(lead.RL.publicRoom(lead.relay.room, { people: [], count: 0, hostHere: true, stages: [] }, 0).stancesOpen, false);
});

test('Put in order is one row for each item and its Send waits in the flow above the foot', async () => {
  const h = await running();
  h.relay.lead({ t: 'ask', kind: 'rank', prompt: 'Order these', choices: ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo'] });
  await h.advance(100);
  const items = h.root.querySelectorAll('.question-rank > li');
  assert.equal(items.length, 5);
  items.forEach((li) => {
    const kids = li.childNodes.filter((n) => n.nodeType === 1).map((n) => String(n.className).split(' ')[0] + '|' + n.localName);
    assert.equal(h.root.querySelectorAll('.question-rank-moves').length, 0, 'no second row of arrows');
    assert.equal(kids.length, 5, 'number, words, handle, up, down: ' + kids.join(' '));
    assert.match(kids[2], /rank-grip/);
  });
  const send = h.root.querySelector('.moment-send');
  assert.ok(send, 'Send sits in a bar of its own in the flow');
  assert.match(send.textContent, /Send my order/);
  assert.ok(send.closest('.moment-body'), 'in the content, not in the foot');
  assert.equal(send.closest('.p2-low'), null);
  assert.equal(h.root.querySelector('.p2-low').querySelectorAll('.moment-send').length, 0);
});
