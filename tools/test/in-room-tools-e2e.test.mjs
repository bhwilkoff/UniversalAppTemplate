// Every tool in a Live presentation's leader controls, pressed in the real controls (open-room.js) with the
// rooms Worker (tools/rooms) behind them, and read on the projector's and a phone's side.
// Ben, December 14, 2026: "I'm not sure all of the tools have been tested for the leader controls."
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { roomsWorker, keyPair } from './fixtures/rooms-worker-harness.mjs';
import { openRoomHost } from './fixtures/open-room-harness.mjs';

const require = createRequire(import.meta.url);
const RL = require('../../assets/room-lib.js');
const A = require('../../assets/addon-lib.js');
const SESSION = JSON.parse(readFileSync(new URL('./fixtures/all-parts-plan.json', import.meta.url), 'utf8'));
const W = await roomsWorker();
after(() => W.stop());
let n = 0;
const nextCode = () => { const c = 'ete-' + String.fromCharCode(97 + (n % 26)) + String.fromCharCode(97 + (Math.floor(n / 26) % 26)) + 'cd-xyz'; n++; return c; };

// A room as it runs: the leader's real controls, phones as real panels, and a projector socket.
export async function scene(o) {
  o = o || {};
  const code = nextCode();
  const { key, keyHash } = await keyPair();
  const rp = await W.readyPost(code, { session: SESSION, keyHash, inperson: o.inperson !== false });
  assert.equal(rp.status, 200, 'the room is sealed');
  const worker = { W, code };
  const lead = openRoomHost({ inperson: true, noStages: true, guest: true, inRoom: true, key, worker, code, storage: { 'hs-room-name': 'Leader' } });
  const wins = [lead];
  const all = async (ms) => { for (const h of wins) await h.advance(ms || 0); };
  await all(800);
  const phones = [];
  const projector = o.projector === false ? null : await W.hello(code, { secret: 'projector-secret-' + code, name: '', role: 'projector' });
  async function join(name) {
    const h = openRoomHost({ inperson: true, noStages: true, guest: true, inRoom: true, worker, code, storage: { 'hs-room-name': name } });
    wins.push(h); phones.push(h);
    await all(600);
    return h;
  }
  for (let i = 0; i < (o.phones || 0); i++) await join(['Ana', 'Bo', 'Cy', 'Dee', 'Eli', 'Fay'][i]);
  await all(600);
  const R = () => W.object(code).room.room;
  const pub = () => (projector && projector.last('room') ? projector.last('room').room : null);
  const view = () => RL.toView(pub(), { addon: A, talk: '', you: null, mine: null, projector: true });
  return { code, lead, phones, projector, wins, all, join, R, pub, view, W };
}

// ---- reading and pressing the real controls
const paneOf = (h, name) => h.root.querySelector('[aria-label="' + name + '"][role="tabpanel"]');
const words = (n) => (n.nodeType === 3 ? n.textContent : Array.from(n.childNodes || []).map(words).join(' '));
const ptext = (h, name) => words(paneOf(h, name)).replace(/\s+/g, ' ');
const tab = async (h, name) => { h.root.querySelectorAll('[role="tab"]').find((b) => b.textContent.trim() === name).click(); await h.advance(300); };
const live = (h, box, label) => (box || h.root).querySelectorAll('button').filter((b) => b.getClientRects().length && (b.textContent.trim() === label || b.getAttribute('aria-label') === label));
// A press in one tab's pane (or the bar), as a person's: the one button with that name there.
async function pressIn(h, name, label, nth) {
  await h.advance(1000);
  const box = name ? paneOf(h, name) : h.root;
  const found = live(h, box, label);
  if (!found.length) throw new Error('No button "' + label + '" in ' + (name || 'the controls') + ': ' + box.querySelectorAll('button').filter((b) => b.getClientRects().length).map((b) => b.textContent.trim()).filter(Boolean).join(' | '));
  const b = found[nth || 0]; b.focus(); b.click(); await h.advance(0);
  return b;
}
const card = (h, title) => paneOf(h, 'Tools').querySelectorAll('.open-move-card').find((c) => c.querySelector('h3').textContent.trim() === title);
const sent = (h, t) => h.relay.sent.filter((m) => m.t === t);
const barLabel = (h) => h.root.querySelector('.p2-next').getAttribute('aria-label');

test('Table groups with nobody here: the refusal shows in the Table groups card, until the next press or ten seconds', async () => {
  const s = await scene({ phones: 0 });
  await tab(s.lead, 'Tools');
  await pressIn(s.lead, 'Tools', 'Make groups');
  await s.all(300);
  assert.equal(s.R().tables || null, null, 'no groups were made');
  const say = card(s.lead, 'Table groups').textContent;
  assert.match(say, /No one is here to put in groups yet\./, 'the card says why nothing happened');
  assert.ok(card(s.lead, 'Table groups').querySelector('.open-move-error'), 'drawn in the card, not a toast');
  await s.all(10200);
  assert.doesNotMatch(card(s.lead, 'Table groups').textContent, /No one is here/, 'gone after ten seconds');
  await pressIn(s.lead, 'Tools', 'Make groups'); await s.all(300);
  assert.match(card(s.lead, 'Table groups').textContent, /No one is here/);
  await s.join('Ana'); await s.join('Bo');
  await pressIn(s.lead, 'Tools', 'Make groups'); await s.all(300);
  assert.ok(s.R().tables, 'with people here it works');
  assert.doesNotMatch(card(s.lead, 'Table groups').textContent, /No one is here/, 'the next press clears it');
});

const form = (h, id) => h.root.querySelectorAll('input, textarea').find((n) => n.getAttribute('id') === id);
const mode = (s) => { s.W.flush(s.code); return s.view().mode; };
const groupOf = (s, name) => s.R().tables.groups.find((g) => g.names.includes(name));

test('Table groups before the start: running on Session with its End, a prompt, notes, debrief, and every card cleared at the end', async () => {
  const s = await scene({ phones: 6 });
  const [ana] = s.phones;
  await tab(s.lead, 'Tools');
  await pressIn(s.lead, 'Tools', 'Make groups'); await s.all(300);
  const t = s.R().tables;
  assert.ok(t && t.groups.length >= 2, 'groups are made on the real Worker');
  // Before Start the leader can still prompt, debrief, and end the groups from Session.
  await tab(s.lead, 'Session');
  const sess = ptext(s.lead, 'Session');
  assert.match(sess, /Table groups/, 'a running row on Session before the start');
  assert.match(sess, /on the projector/);
  assert.equal(s.R().show, 'welcome', 'the part has not started');
  assert.equal(mode(s), 'tables', 'the projector shows the marks');
  // The Tools card carries its own End.
  await tab(s.lead, 'Tools');
  assert.match(card(s.lead, 'Table groups').textContent, /groups running/);
  assert.equal(live(s.lead, card(s.lead, 'Table groups'), 'End table groups').length, 1);
  await tab(s.lead, 'Session');
  // A phone shows its own group's mark.
  const mine = groupOf(s, 'Ana');
  assert.match(ana.root.textContent, new RegExp(mine.mark), 'the phone draws its mark');
  // A prompt for every table reaches the phone and the projector.
  form(s.lead, 'live-group-prompt').value = 'Sketch the idea';
  await pressIn(s.lead, 'Session', 'Send to groups'); await s.all(300);
  assert.equal(s.R().tables.prompt, 'Sketch the idea');
  assert.match(ana.root.textContent, /Sketch the idea/);
  assert.equal(s.view().prompt, 'Sketch the idea');
  // A phone adds a note to its own group; the leader reads it with the name.
  const noteField = ana.root.querySelectorAll('input').find((i) => i.getAttribute('aria-label') === 'Add a note for your group');
  noteField.value = 'Start with the base rate';
  await pressIn(ana, null, 'Add'); await s.all(400);
  assert.equal(groupOf(s, 'Ana').notes.length, 1);
  assert.match(ptext(s.lead, 'Session'), /Ana: Start with the base rate/);
  // Debrief one group: the projector shows its notes; Back to groups returns the marks.
  await pressIn(s.lead, 'Session', 'Debrief ' + mine.mark); await s.all(300);
  assert.equal(mode(s), 'tablesdebrief');
  assert.match(JSON.stringify(s.view().notes), /Start with the base rate/);
  await pressIn(s.lead, 'Session', 'Back to groups'); await s.all(300);
  assert.equal(mode(s), 'tables');
  // End from Session: the groups, the marks, and the phones are all back.
  await pressIn(s.lead, 'Session', 'End'); await s.all(400);
  assert.equal(s.R().tables || null, null);
  assert.equal(mode(s), 'roomwelcome');
  assert.doesNotMatch(ana.root.textContent, new RegExp('Sketch the idea'));
  assert.doesNotMatch(ptext(s.lead, 'Session'), /Table groups/);
});

const JPEG = 'data:image/jpeg;base64,/9j/' + 'QUJD'.repeat(40);
const photoFrom = async (s, h, n) => { for (let i = 0; i < (n || 1); i++) await W.say(s.code, h.relay.ws, { t: 'photo', data: JPEG }); await s.all(500); W.flush(s.code); await s.all(500); };
const startAt = async (s, label) => { await tab(s.lead, 'Session'); for (let i = 0; i < 300 && !new RegExp('^' + label).test(barLabel(s.lead)); i++) await pressIn(s.lead, null, barLabel(s.lead)); };

test('Group boards: on and off from the controls, the projector shows one group, and phones draw a board', async () => {
  const s = await scene({ phones: 4 });
  const [ana] = s.phones;
  await tab(s.lead, 'Tools'); await pressIn(s.lead, 'Tools', 'Make groups'); await s.all(300);
  await tab(s.lead, 'Session');
  await pressIn(s.lead, 'Session', 'Group boards'); await s.all(400);
  assert.equal(s.R().tables.boards, true);
  assert.ok(ana.root.querySelector('.room-board'), 'the phone draws its group board');
  assert.equal(mode(s), 'tables', 'the marks stay until a group is chosen');
  const mark = groupOf(s, 'Ana').mark;
  await pressIn(s.lead, 'Session', 'Debrief ' + mark); await s.all(300);
  assert.equal(mode(s), 'tablesboard');
  assert.equal(s.view().mark, mark);
  await pressIn(s.lead, 'Session', 'Stop group boards'); await s.all(400);
  assert.equal(s.R().tables.boards, false);
  assert.equal(mode(s), 'tables');
  assert.equal(ana.root.querySelector('.room-board'), null, 'the phone has its notes again');
  await tab(s.lead, 'Tools');
  await pressIn(s.lead, 'Tools', 'End table groups'); await s.all(300);
  assert.equal(s.R().tables || null, null);
});

test('Next does not change the projector while groups are up; the Now card says so; End puts the part back', async () => {
  const s = await scene({ phones: 4 });
  await tab(s.lead, 'Tools'); await pressIn(s.lead, 'Tools', 'Make groups'); await s.all(300);
  await tab(s.lead, 'Session');
  await pressIn(s.lead, null, barLabel(s.lead)); await s.all(400);
  assert.equal(s.R().show, 'card', 'the first part is up');
  assert.equal(mode(s), 'tables', 'groups hold the projector');
  assert.match(ptext(s.lead, 'Session'), /Projector Table groups, until ended/);
  await pressIn(s.lead, null, barLabel(s.lead)); await s.all(400);
  assert.equal(mode(s), 'tables', 'Next did not change it');
  assert.match(ptext(s.lead, 'Session'), /1 group, on the projector/);
  await pressIn(s.lead, 'Session', 'End'); await s.all(400);
  assert.notEqual(mode(s), 'tables');
  assert.doesNotMatch(ptext(s.lead, 'Session'), /until ended/);
});

test('Photo to the board, with slides current and groups up: the phone is asked, the leader sees a count and a grid, shows, removes, saves, and ends it', async () => {
  const s = await scene({ phones: 3 });
  const [ana, bo] = s.phones;
  await tab(s.lead, 'Tools'); await pressIn(s.lead, 'Tools', 'Make groups'); await s.all(300);
  await tab(s.lead, 'Session'); await startAt(s, 'Next: Slides: Plain slides');
  await pressIn(s.lead, null, barLabel(s.lead)); await s.all(400);
  assert.equal(s.R().show, 'slides', 'a Slides part is current');
  await tab(s.lead, 'Tools');
  form(s.lead, 'live-photo-prompt').value = 'Your table poster';
  await pressIn(s.lead, 'Tools', 'Ask for photos'); await s.all(400);
  assert.equal(s.R().photos.open, true);
  assert.match(card(s.lead, 'Photo to the board').textContent, /0 photos/);
  // The phone is asked, over the groups and the slides.
  assert.match(ana.root.textContent, /Take a photo/);
  assert.match(ana.root.textContent, /Your table poster/);
  await tab(s.lead, 'Session');
  assert.match(ptext(s.lead, 'Session'), /Photos 0 photos/);
  assert.match(ptext(s.lead, 'Session'), /Phones \d+ joined, taking photos/);
  await photoFrom(s, ana, 2); await photoFrom(s, bo, 1);
  assert.equal(s.R().photos.items.length, 3);
  assert.match(ptext(s.lead, 'Session'), /3 photos/);
  assert.equal(paneOf(s.lead, 'Session').querySelectorAll('.open-photos-grid li').length, 3, 'a thumbnail for each');
  await pressIn(s.lead, 'Session', 'Show on the board', 0); await s.all(300);
  assert.equal(mode(s), 'photos', 'the projector shows the photo, over the groups and the slides');
  assert.equal(s.view().count, 1);
  await pressIn(s.lead, 'Session', 'Take down'); await s.all(300);
  assert.equal(mode(s), 'tables');
  await pressIn(s.lead, 'Session', 'Remove', 0); await s.all(300);
  assert.equal(s.R().photos.items.length, 2);
  assert.ok(live(s.lead, paneOf(s.lead, 'Session'), 'Save to my Drive').length, 'Save to my Drive is there');
  assert.ok(live(s.lead, paneOf(s.lead, 'Session'), 'Download a zip').length);
  await tab(s.lead, 'Tools');
  await pressIn(s.lead, 'Tools', 'Stop taking photos'); await s.all(300);
  assert.equal(s.R().photos.open, false);
  assert.doesNotMatch(ana.root.textContent, /Take a photo/, 'the phone is not asked any more');
  await pressIn(s.lead, 'Tools', 'Clear the photos'); await s.all(300);
  assert.equal(s.R().photos || null, null);
  assert.deepEqual(Object.keys(s.R().photoData || {}), [], 'nothing is left on the Worker');
});

// What a phone shows: its panel, and the calm screen over it (never the hidden line a screen reader hears).
const phoneSees = (h) => (words(h.root) + ' ' + h.w.document.body.querySelectorAll('.room-calm').map(words).join(' ')).replace(/\s+/g, ' ');

test('Photo to the board with slides current and no groups: asked, sent, seen, and the count is on Session', async () => {
  const s = await scene({ phones: 2 });
  const [ana] = s.phones;
  await startAt(s, 'Next: Slides: Plain slides'); await pressIn(s.lead, null, barLabel(s.lead)); await s.all(300);
  assert.equal(s.R().show, 'slides');
  await tab(s.lead, 'Tools'); await pressIn(s.lead, 'Tools', 'Ask for photos'); await s.all(400);
  assert.match(phoneSees(ana), /Take a photo/);
  await photoFrom(s, ana, 1);
  await tab(s.lead, 'Session');
  assert.match(ptext(s.lead, 'Session'), /Photos 1 photo/);
  assert.equal(paneOf(s.lead, 'Session').querySelectorAll('.open-photos-grid li').length, 1);
  assert.match(phoneSees(ana), /Sent to the leader/);
});

test('Turn to your neighbor: one labeled field with the whole sentence, the same words on phones and projector, a timer, an End, and the refusal', async () => {
  const s = await scene({ phones: 2 });
  const [ana] = s.phones;
  await tab(s.lead, 'Tools');
  const f = form(s.lead, 'live-neighbor-prompt');
  assert.equal(f.value, 'Turn to your neighbor and tell them what you noticed.', 'prefilled with the whole sentence');
  assert.ok(paneOf(s.lead, 'Tools').querySelectorAll('label').some((l) => l.getAttribute('for') === 'live-neighbor-prompt' && l.textContent.trim() === 'What to say'));
  assert.equal(paneOf(s.lead, 'Tools').querySelectorAll('input, textarea').filter((i) => i.getAttribute('id') === 'live-neighbor-prompt').length, 1, 'one field, not a prefix and a tail');
  // Any sentence the leader writes goes out as written, with no lead-in added.
  f.value = 'Compare your sketches with the person on your left.';
  await pressIn(s.lead, 'Tools', 'Start'); await s.all(400);
  assert.equal(s.R().neighbor.prompt, 'Compare your sketches with the person on your left.');
  assert.equal(s.view().prompt, s.R().neighbor.prompt, 'the projector says the same sentence');
  assert.match(phoneSees(ana), /Compare your sketches with the person on your left\./);
  assert.doesNotMatch(phoneSees(ana), /Turn to your neighbor and Compare/);
  // The leader ends it from the card that started it.
  await pressIn(s.lead, 'Tools', 'End'); await s.all(400);
  assert.equal(s.R().neighbor, null);
  assert.equal(mode(s), 'roomwelcome');
  assert.doesNotMatch(phoneSees(ana), /Compare your sketches/);
  // Nothing to say is refused where it was pressed.
  form(s.lead, 'live-neighbor-prompt').value = '   ';
  await pressIn(s.lead, 'Tools', 'Start'); await s.all(300);
  assert.match(card(s.lead, 'Turn to your neighbor').textContent, /Write what to talk about first\./);
  assert.equal(s.R().neighbor, null);
  // The default goes out as it is, said once, with a clock that runs down and ends by itself.
  form(s.lead, 'live-neighbor-prompt').value = 'Turn to your neighbor and tell them what you noticed.';
  await pressIn(s.lead, 'Tools', 'Start'); await s.all(400);
  assert.equal(s.R().neighbor.prompt, 'Turn to your neighbor and tell them what you noticed.');
  assert.match(phoneSees(ana), /Turn to your neighbor and tell them what you noticed\./);
  assert.match(ptext(s.lead, 'Tools'), /Turn to your neighbor and tell them what you noticed\./);
  await tab(s.lead, 'Session');
  assert.match(ptext(s.lead, 'Session'), /Turn to your neighbor \d:\d\d left/);
  await s.all(121000);
  assert.doesNotMatch(ptext(s.lead, 'Session'), /Turn to your neighbor/, 'the row goes when the time is up');
  await tab(s.lead, 'Tools');
  assert.ok(form(s.lead, 'live-neighbor-prompt'), 'and the card is the start form again');
  assert.doesNotMatch(phoneSees(ana), /tell them what you noticed/, 'and the phone is back');
});

const pulseNow = (s) => { W.object(s.code).room.sendPulse(); };
const phoneButtons = (h, cls) => h.root.querySelectorAll(cls);

test('Look up: one press on Session, the projector and every phone go calm, Phones back ends it, and a phone cannot press it', async () => {
  const s = await scene({ phones: 3 });
  const [ana] = s.phones;
  await pressIn(s.lead, null, barLabel(s.lead)); await s.all(300);
  await pressIn(s.lead, 'Session', 'Look up'); await s.all(400);
  assert.equal(s.R().calm, true);
  assert.equal(mode(s), 'calm', 'the projector is calm');
  assert.ok(s.phones.every((p) => p.w.document.body.querySelectorAll('.room-calm').length === 1), 'every phone is calm');
  assert.match(ptext(s.lead, 'Session'), /Look up Phones are calm/);
  assert.match(ptext(s.lead, 'Session'), /Phones 3 joined, calm/);
  await pressIn(s.lead, 'Session', 'Phones back'); await s.all(400);
  assert.equal(s.R().calm, undefined);
  assert.ok(s.phones.every((p) => p.w.document.body.querySelectorAll('.room-calm').length === 0), 'every phone is back');
  assert.notEqual(mode(s), 'calm');
  // Refusal edge: a phone pressing the host-only message is refused and nothing changes.
  await W.say(s.code, ana.relay.ws, { t: 'lookup', on: true }); s.W.flush(s.code);
  assert.equal(s.R().calm, undefined);
  assert.match(ana.relay.ws.last('error').text, /Only the host can do that/);
});

test('React and Agree and disagree: switched on in Tools, phones react, the leader sees the count and trace, off again clears them', async () => {
  const s = await scene({ phones: 3 });
  const [ana, bo] = s.phones;
  await pressIn(s.lead, null, barLabel(s.lead)); await s.all(300);
  assert.equal(ana.root.querySelectorAll('.moment-react').length, 0, 'phones start with no reaction control');
  // A phone cannot switch them on, and a reaction while closed is not counted.
  await W.say(s.code, ana.relay.ws, { t: 'reactions', open: true });
  assert.ok(!s.R().reactsOpen);
  assert.match(ana.relay.ws.last('error').text, /Only the host can do that/);
  await W.say(s.code, ana.relay.ws, { t: 'react', r: 'clap' });
  assert.equal(JSON.stringify(s.R().pulse || {}).includes('clap'), false);
  await tab(s.lead, 'Tools');
  await pressIn(s.lead, 'Tools', 'React'); await s.all(400);
  await pressIn(s.lead, 'Tools', 'Agree and disagree'); await s.all(400);
  assert.equal(s.R().reactsOpen, true); assert.equal(s.R().stancesOpen, true);
  assert.ok(ana.root.querySelectorAll('.moment-react').length === 1, 'the phone has the control');
  // Real presses on the phones.
  ana.root.querySelector('.moment-react-icon').click(); bo.root.querySelector('.moment-react-icon').click(); await s.all(100);
  await pressIn(ana, null, 'Clap'); await pressIn(bo, null, 'Clap'); await pressIn(ana, null, 'Agree'); await s.all(300);
  pulseNow(s); await s.all(500);
  await tab(s.lead, 'Session');
  assert.match(ptext(s.lead, 'Session'), /Reactions and Agree and disagree On/);
  assert.match(ptext(s.lead, 'Session'), /Clap 2|👏 2/, 'the leader sees the count');
  // The trace on the projector is its own switch, off until the leader turns it on.
  await tab(s.lead, 'Tools');
  await pressIn(s.lead, 'Tools', 'Show the trace on the projector'); await s.all(300);
  assert.equal(s.R().pulseShow, true);
  assert.equal(s.pub().pulseShow, true, 'the projector is told');
  await pressIn(s.lead, 'Tools', 'Show the trace on the projector'); await s.all(300);
  assert.ok(!s.R().pulseShow);
  // Off clears them.
  await tab(s.lead, 'Session');
  await pressIn(s.lead, 'Session', 'Turn off'); await s.all(400);
  assert.ok(!s.R().reactsOpen && !s.R().stancesOpen);
  assert.equal(ana.root.querySelectorAll('.moment-react').length, 0);
  assert.doesNotMatch(ptext(s.lead, 'Session'), /Reactions/);
});

test('Show the code: the projector shows it large, phones draw nothing different, Next puts it away, and a phone cannot show it', async () => {
  const s = await scene({ phones: 2 });
  const [ana] = s.phones;
  const before = phoneSees(ana);
  await pressIn(s.lead, null, 'Show the code'); await s.all(400);
  assert.equal(s.R().codeUp, true);
  s.W.flush(s.code);
  const cover = RL.codeCover(s.pub(), 'https://humanshaped.org');
  assert.ok(cover && cover.shown, 'the projector has a code to draw');
  assert.equal(phoneSees(ana), before, 'a phone draws exactly what it did');
  assert.equal(s.lead.root.querySelector('.p2-code').getAttribute('aria-pressed'), 'true');
  await pressIn(s.lead, null, barLabel(s.lead)); await s.all(400);
  assert.equal(s.R().codeUp, undefined, 'Next puts it away');
  assert.equal(RL.codeCover(s.pub(), 'https://humanshaped.org'), null);
  await pressIn(s.lead, null, 'Show the code'); await pressIn(s.lead, null, 'Hide the code'); await s.all(400);
  assert.equal(s.R().codeUp, undefined, 'Hide the code puts it away');
  await W.say(s.code, ana.relay.ws, { t: 'code', on: true });
  assert.equal(s.R().codeUp, undefined, 'a phone is refused');
  assert.match(ana.relay.ws.last('error').text, /Only the host can do that/);
});

test('Take it down: the card leaves the projector and the phones, with the part still current', async () => {
  const s = await scene({ phones: 2 });
  const [ana] = s.phones;
  await pressIn(s.lead, null, barLabel(s.lead)); await s.all(400);
  assert.equal(s.R().show, 'card');
  assert.equal(mode(s), 'card');
  assert.match(phoneSees(ana), /This session has one part of every kind/);
  await pressIn(s.lead, 'Session', 'Take it down'); await s.all(400);
  assert.notEqual(s.R().show, 'card');
  assert.notEqual(mode(s), 'card');
  assert.doesNotMatch(phoneSees(ana), /This session has one part of every kind/);
  await W.say(s.code, ana.relay.ws, { t: 'card', body: 'x' });
  assert.match(ana.relay.ws.last('error').text, /Only the host can do that/);
});

test('The clock: a timer part starts one, the pill adds time, Stop the clock ends it, and a phone cannot touch it', async () => {
  const s = await scene({ phones: 2 });
  const [ana] = s.phones;
  await pressIn(s.lead, null, barLabel(s.lead)); await pressIn(s.lead, null, barLabel(s.lead)); await s.all(400);
  assert.ok(s.R().clock, 'the Timer part set a clock');
  const first = s.R().clock.endsAt;
  assert.equal(mode(s) === 'card' || mode(s) === 'part', true, 'the projector shows the card and the clock');
  await pressIn(s.lead, null, 'Add 30 seconds to the clock'); await s.all(400);
  assert.equal(s.R().clock.endsAt - first, 30000);
  await pressIn(s.lead, null, 'Take 30 seconds off the clock'); await s.all(400);
  assert.equal(s.R().clock.endsAt, first);
  await W.say(s.code, ana.relay.ws, { t: 'clockAdd', seconds: 30 });
  assert.equal(s.R().clock.endsAt, first, 'a phone cannot add time');
  await pressIn(s.lead, 'Session', 'Stop the clock'); await s.all(400);
  assert.equal(s.R().clock, null);
  assert.equal(live(s.lead, paneOf(s.lead, 'Session'), 'Stop the clock').length, 0, 'the button goes with the clock');
  // With no clock, adding time is refused where it is said.
  await W.say(s.code, s.lead.relay.ws, { t: 'clockAdd', seconds: 30 });
  assert.match(s.lead.relay.ws.last('error').text, /no clock running/);
});
// The bar, pressed until it reads label, then once more: the next part is up.
const arrive = async (s, label) => { await startAt(s, 'Next: ' + label); await pressIn(s.lead, null, barLabel(s.lead)); await s.all(600); };
test('Nicknames: switched on in Tools, phones are asked once even with groups up, the board is its own switch, and off clears it', async () => {
  const s = await scene({ phones: 3 });
  const [ana, bo] = s.phones;
  await tab(s.lead, 'Tools');
  await pressIn(s.lead, 'Tools', 'Make groups'); await s.all(300);
  assert.equal(live(s.lead, paneOf(s.lead, 'Tools'), 'Show the nickname board').length, 0, 'the board switch waits for nicknames');
  await W.say(s.code, ana.relay.ws, { t: 'nick', name: 'Early' });
  assert.match(ana.relay.ws.last('error').text, /not on/, 'a phone cannot take a nickname that is not asked for');
  await pressIn(s.lead, 'Tools', 'Nicknames'); await s.all(500);
  assert.equal(s.R().quiz.nicks, true);
  assert.match(phoneSees(ana), /Skip/, 'the phone is asked, over its group');
  await pressIn(ana, null, 'Skip'); await s.all(300);
  const field = bo.root.querySelectorAll('input').find((i) => i.getAttribute('aria-label') === 'What should we show for you?');
  field.value = 'Quick Fox';
  await pressIn(bo, null, 'Continue'); await s.all(500);
  assert.equal(Object.values(s.R().quiz.nick).filter((x) => x.n).length, 1);
  await tab(s.lead, 'People');
  assert.match(ptext(s.lead, 'People'), /Quick Fox/, 'the leader reads it on People');
  await tab(s.lead, 'Tools');
  await pressIn(s.lead, 'Tools', 'Show the nickname board'); await s.all(400);
  assert.equal(s.R().quiz.board, 'nicks');
  await pressIn(s.lead, 'Tools', 'Show the nickname board'); await s.all(400);
  assert.equal(s.R().quiz.board, null);
  await pressIn(s.lead, 'Tools', 'Nicknames'); await s.all(400);
  assert.equal(s.R().quiz.nicks, false);
  assert.doesNotMatch(phoneSees(bo), /Skip/);
});

test('A quiz question end to end: phones answer, Lock answers, Show the answer, standings by table, and the groups are still there', async () => {
  const s = await scene({ phones: 4 });
  const [ana, bo, cy] = s.phones;
  await tab(s.lead, 'Tools');
  await pressIn(s.lead, 'Tools', 'Make groups'); await s.all(300);
  await pressIn(s.lead, 'Tools', 'How sure?'); await s.all(300);
  await arrive(s, 'Question: One choice');
  assert.equal(barLabel(s.lead), 'Lock answers: 0 of 4 answered');
  assert.equal(mode(s), 'check', 'the question takes the projector from the groups');
  assert.match(phoneSees(ana), /Which of these is a color\?/, 'and the phone');
  // Phones answer through their own buttons; the correct one is Run.
  await pressIn(ana, null, 'Run'); await pressIn(bo, null, 'Run'); await pressIn(cy, null, 'Red'); await s.all(500);
  assert.match(barLabel(s.lead), /Lock answers: 3 of 4 answered/);
  // How sure?: a phone says how sure it is, privately; the leader hears only how many were sure and wrong.
  await pressIn(cy, null, 'Sure'); await pressIn(ana, null, 'Fairly sure'); await s.all(500);
  await W.say(s.code, ana.relay.ws, { t: 'quizShow' });
  assert.match(ana.relay.ws.last('error').text, /Only the host can do that/, 'a phone cannot show the answer');
  await pressIn(s.lead, null, barLabel(s.lead)); await s.all(500);
  assert.equal(s.R().question.open, false, 'locked');
  assert.match(ptext(s.lead, 'Session'), /1 sure and wrong/);
  assert.match(barLabel(s.lead), /^(Show the answer|Ask again)/);
  assert.match(ptext(s.lead, 'Session'), /2 of 3 right/);
  assert.equal(barLabel(s.lead).split(':')[0], 'Ask again', 'the room is split, so asking again leads');
  await pressIn(s.lead, null, barLabel(s.lead)); await s.all(500);
  assert.equal(s.R().question.round, 2, 'Ask again opens a second round');
  assert.equal(s.R().question.open, true);
  await pressIn(cy, null, 'Run'); await s.all(400);
  await pressIn(s.lead, null, barLabel(s.lead)); await s.all(500);
  assert.equal(s.R().question.open, false);
  assert.equal(barLabel(s.lead).split(':')[0], 'Show the answer');
  await pressIn(s.lead, null, barLabel(s.lead)); await s.all(500);
  assert.equal(s.R().question.reveal, true, 'the answer is shown');
  assert.match(phoneSees(ana), /ZEBRAREASON|Correct|right/i, 'a phone is told its own result');
  assert.ok(s.R().tables, 'the groups are still up');
  await pressIn(s.lead, 'Session', 'Team standings'); await s.all(500);
  assert.equal(s.R().quiz.board, 'teams');
});

test('Phones are refused every host-only tool, and a photo they send when none was asked for', async () => {
  const s = await scene({ phones: 2 });
  const [ana] = s.phones;
  const before = JSON.stringify(s.R());
  for (const m of [{ t: 'tables', size: 2 }, { t: 'tablesPrompt', text: 'x' }, { t: 'tableBoards', on: true }, { t: 'neighbor', prompt: 'x', whole: true }, { t: 'photos', prompt: 'x' }, { t: 'photoShow', ids: [] }, { t: 'photosClear' }, { t: 'stances', open: true }, { t: 'pulseShow', on: true }, { t: 'quiz', nicknames: true }, { t: 'quizBoard', show: 'teams' }, { t: 'clock', seconds: 10 }]) {
    await W.say(s.code, ana.relay.ws, m);
    assert.match(ana.relay.ws.last('error').text, /Only the host can do that/, m.t);
  }
  assert.equal(JSON.stringify(s.R()), before, 'nothing in the room changed');
  await W.say(s.code, ana.relay.ws, { t: 'photo', data: JPEG });
  assert.match(ana.relay.ws.last('error').text, /has not asked for photos/);
  // The leader's own refusals, said where they were pressed: groups and photos need what they act on.
  await W.say(s.code, s.lead.relay.ws, { t: 'tablesPrompt', text: 'x' });
  assert.match(s.lead.relay.ws.last('error').text, /Make table groups first/);
  await W.say(s.code, s.lead.relay.ws, { t: 'photoShow', ids: ['p1'] });
  assert.match(s.lead.relay.ws.last('error').text, /No photos have been asked for/);
  await W.say(s.code, s.lead.relay.ws, { t: 'quizShow' });
  assert.match(s.lead.relay.ws.last('error').text, /correct answer first/);
});

test('Photos can be asked with nobody here, stopped and cleared from Session, and a refusal never lands on Session', async () => {
  const s = await scene({ phones: 0 });
  await tab(s.lead, 'Tools');
  await pressIn(s.lead, 'Tools', 'Ask for photos'); await s.all(300);
  assert.ok(s.R().photos, 'photos can be asked with nobody here');
  await tab(s.lead, 'Session');
  await pressIn(s.lead, 'Session', 'Stop'); await s.all(300);
  assert.equal(s.R().photos.open, false);
  await pressIn(s.lead, 'Session', 'Clear'); await s.all(300);
  assert.equal(s.R().photos || null, null);
  // Make groups with nobody here, pressed from the card: covered above; here the same press leaves Session clean.
  await tab(s.lead, 'Tools');
  await pressIn(s.lead, 'Tools', 'Make groups'); await s.all(300);
  await tab(s.lead, 'Session');
  assert.doesNotMatch(ptext(s.lead, 'Session'), /No one is here/, 'the refusal is in the Tools card, not scattered');
});

test('The end clears every tool: groups, photos, a neighbor round, calm, reactions, nicknames, and the code', async () => {
  const s = await scene({ phones: 3 });
  const [ana] = s.phones;
  await tab(s.lead, 'Tools');
  await pressIn(s.lead, 'Tools', 'Make groups'); await s.all(300);
  await pressIn(s.lead, 'Tools', 'Ask for photos'); await s.all(300);
  await photoFrom(s, ana, 1);
  await pressIn(s.lead, 'Tools', 'Start'); await s.all(300);
  await pressIn(s.lead, 'Tools', 'React'); await pressIn(s.lead, 'Tools', 'Nicknames'); await s.all(300);
  await pressIn(s.lead, null, 'Show the code'); await s.all(300);
  assert.ok(s.R().tables && s.R().photos && s.R().neighbor && s.R().reactsOpen && s.R().quiz && s.R().codeUp, 'everything is up');
  // End early goes to Wrap up; the end is two presses.
  s.lead.root.querySelector('.p2-more').open = true; await s.all(200);
  await pressIn(s.lead, null, 'End early'); await s.all(300);
  assert.match(barLabel(s.lead), /^End Live presentation/);
  await pressIn(s.lead, null, barLabel(s.lead)); await s.all(300);
  assert.match(barLabel(s.lead), /^End and erase|^End now/);
  await pressIn(s.lead, null, barLabel(s.lead)); await s.all(600);
  const r = s.R();
  assert.ok(!r.on && !r.tables && !r.photos && !r.neighbor && !r.reactsOpen && !r.quiz && !r.codeUp && !r.calm, 'the room is blank');
  assert.deepEqual(Object.keys(r.photoData || {}), [], 'no photo is kept');
  assert.equal(s.W.object(s.code).room.room.on, false);
  assert.equal(mode(s), 'roomwelcome');
});
