// Photo to the board (research/inroom): a phone shrinks its own photo and sends
// it to the leader alone; the leader chooses what goes on the projector; the
// photos live only as long as the room and are kept only by the leader's own
// press (their Drive, or a zip downloaded through the browser). The rooms
// Worker runs in node as it does in production; a Meet or Zoom room (no
// in-person seal) refuses all of it.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { roomsWorker, keyPair, SESSION } from './fixtures/rooms-worker-harness.mjs';
import { apply, blank, publicRoom, photoOk, photosShown, photoItem, LIMITS } from '../rooms/room-logic.js';
const require = createRequire(import.meta.url);
const PL = require('../../assets/photo-lib.js');
const RL = require('../../assets/room-lib.js');
const D = require('../../assets/my-drive.js').MyDrive;
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
function body(src, name) {
  const i = src.indexOf('function ' + name + '(');
  assert.ok(i >= 0, name + ' exists');
  let d = 0;
  for (let k = src.indexOf('{', i); k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && --d === 0) return src.slice(i, k + 1); }
  throw new Error('unbalanced');
}

// A JPEG-shaped data address of a given size in bytes.
function jpeg(bytes, fill) {
  const b = Buffer.alloc(bytes, fill == null ? 7 : fill);
  b[0] = 0xFF; b[1] = 0xD8; b[2] = 0xFF;
  return 'data:image/jpeg;base64,' + b.toString('base64');
}

// ---- on the phone

test('a photo is scaled to 1280 on its long edge and never made larger', () => {
  assert.deepEqual(PL.scale(4000, 3000, 1280), { w: 1280, h: 960 });
  assert.deepEqual(PL.scale(3000, 4000, 1280), { w: 960, h: 1280 });
  assert.deepEqual(PL.scale(800, 600, 1280), { w: 800, h: 600 }, 'a small photo stays');
  assert.equal(PL.scale(0, 10, 1280), null);
  assert.equal(PL.LIMITS.longEdge, 1280);
  assert.equal(PL.LIMITS.quality, 0.7);
  assert.deepEqual(PL.ATTEMPTS[0], [1280, 0.7], 'the first try is 1280 at 0.7');
});

test('a photo is shrunk further until it fits 150 KB; none that fits means none is sent', async () => {
  const tried = [];
  const ok = await PL.fit((edge, q) => { tried.push([edge, q]); return Promise.resolve(edge <= 1024 && q <= 0.6 ? jpeg(120000) : jpeg(300000)); });
  assert.equal(PL.dataBytes(ok), 120000);
  assert.deepEqual(tried, [[1280, 0.7], [1280, 0.6], [1280, 0.5], [1024, 0.6]], 'each try is smaller than the one before');
  const first = await PL.fit(() => Promise.resolve(jpeg(100000)));
  assert.equal(PL.dataBytes(first), 100000, 'a photo that fits at the start is taken as it is');
  // Negative controls: always too big, and not a JPEG, are both refused.
  assert.equal(await PL.fit(() => Promise.resolve(jpeg(300000))), null);
  assert.equal(await PL.fit(() => Promise.resolve('data:image/png;base64,iVBORw0KGgo=')), null);
  assert.equal(PL.dataBytes(jpeg(150000)), 150000);
  assert.ok(PL.LIMITS.bytes === 150000 && PL.LIMITS.photos === 40);
});

test('a zip of the photos is a real zip: every file reads back whole, with the same check sum, named by number', () => {
  const items = [{ data: jpeg(300, 1), name: 'Ana' }, { data: jpeg(2000, 2), name: 'Bo' }, { data: jpeg(11, 3), name: '' }];
  const files = PL.files(items);
  assert.deepEqual(files.map((f) => f.name), ['photo-01.jpg', 'photo-02.jpg', 'photo-03.jpg'], 'no person’s name in a file name');
  const z = PL.zip(files), dv = new DataView(z.buffer, z.byteOffset, z.byteLength);
  const eocd = z.length - 22;
  assert.equal(dv.getUint32(eocd, true), 0x06054b50);
  assert.equal(dv.getUint16(eocd + 10, true), 3);
  let at = dv.getUint32(eocd + 16, true);
  const seen = [];
  for (let i = 0; i < 3; i++) {
    assert.equal(dv.getUint32(at, true), 0x02014b50);
    const crc = dv.getUint32(at + 16, true), size = dv.getUint32(at + 24, true), nlen = dv.getUint16(at + 28, true), off = dv.getUint32(at + 42, true);
    const name = String.fromCharCode(...z.slice(at + 46, at + 46 + nlen));
    assert.equal(dv.getUint32(off, true), 0x04034b50);
    const data = z.slice(off + 30 + dv.getUint16(off + 26, true), off + 30 + nlen + size);
    assert.equal(PL.crc32(data), crc, name + ' check sum');
    assert.deepEqual([...data], [...files[i].bytes], name + ' content');
    seen.push(name);
    at += 46 + nlen;
  }
  assert.deepEqual(seen, ['photo-01.jpg', 'photo-02.jpg', 'photo-03.jpg']);
  // Negative control: the check sum of a changed file differs.
  assert.notEqual(PL.crc32(new Uint8Array([1, 2, 3])), PL.crc32(new Uint8Array([1, 2, 4])));
  assert.equal(PL.crc32(new TextEncoder().encode('123456789')), 0xCBF43926, 'the standard CRC-32 test value');
});

test('the phone page offers one big camera button, to the leader only, and the library never reaches the network', () => {
  const src = read('assets/open-room.js');
  const card = body(src, 'photoCard');
  assert.match(card, /input\.type = 'file'/);
  assert.match(card, /input\.accept = 'image\/\*'/);
  assert.match(card, /setAttribute\('capture', 'environment'\)/);
  assert.match(card, /Only the leader sees your photo\./);
  const gn = body(src, 'guestNow');
  assert.match(gn, /if \(room\.photos && room\.photos\.open\) \{ photoCard\(pane\); return; \}/, 'the one current moment on an attendee phone');
  assert.ok(gn.indexOf('photoCard(pane)') < gn.indexOf('tableCard(pane)'), 'a photo asked for comes before the table groups (Ben, December 14, 2026: Ask for photos did not seem to load)');
  assert.match(body(src, 'sendPhoto'), /PL\.fit\(/, 'shrunk on the phone before it is sent');
  assert.match(body(src, 'sendPhoto'), /send\(\{ t: 'photo', data: data \}\)/);
  const lib = read('assets/photo-lib.js');
  assert.doesNotMatch(lib, /fetch\(|XMLHttpRequest|WebSocket|https?:\/\//, 'the library has no way to reach anyone');
  // The leader's controls are inside the in-person moves, so a Meet or Zoom panel has none.
  assert.match(body(src, 'liveTools'), /photoControls\(c, 'start'\)/);
  assert.match(body(src, 'liveRunning'), /photoControls\(pin, 'running'\)/);
  assert.ok(!/inRoomMoves/.test(src), 'the old stack of moves is gone');
  // Negative control: the card reads where its pieces are.
  assert.doesNotMatch('input.type = "text"', /input\.type = 'file'/);
});

// ---- the room's rules

const present = [{ id: 'a', name: 'Ana' }, { id: 'b', name: 'Bo' }];
const H = { pid: 'h', name: 'Ben', isHost: true };
const person = (pid, name) => ({ pid, name, hostHere: true, isHere: () => true, present });
function room() {
  const r = blank();
  apply(r, H, { t: 'start', title: 'T' }, 1, { inperson: true });
  return r;
}
const P = { inperson: true };

test('only the leader opens, shows, removes, and clears photos; a phone sends them', () => {
  const r = room();
  assert.equal(apply(r, person('a', 'Ana'), { t: 'photos', prompt: 'x' }, 2, P).error, 'Only the host can do that.');
  assert.equal(apply(r, H, { t: 'photos', prompt: 'Your whiteboard' }, 2, P).room, true);
  assert.equal(r.photos.open, true);
  const sent = apply(r, person('a', 'Ana'), { t: 'photo', data: jpeg(1000) }, 3, P);
  assert.equal(sent.room, true);
  assert.deepEqual(sent.reply, { t: 'photoOk', n: 1 });
  for (const m of [{ t: 'photoShow', ids: ['p1'] }, { t: 'photoRemove', id: 'p1' }, { t: 'photosClear' }]) assert.equal(apply(r, person('b', 'Bo'), m, 4, P).error, 'Only the host can do that.', m.t);
  assert.equal(r.photos.items.length, 1, 'a phone changed nothing');
  assert.equal(apply(r, H, { t: 'photoShow', ids: ['p1'] }, 5, P).room, true);
  assert.deepEqual(r.photos.shown, ['p1']);
  assert.equal(apply(r, H, { t: 'photoRemove', id: 'p1' }, 6, P).room, true);
  assert.equal(r.photos.shown, null, 'a removed photo comes down too');
  assert.equal(r.photoData.p1, undefined);
  apply(r, H, { t: 'photosClear' }, 7, P);
  assert.equal(r.photos, null);
  assert.deepEqual(r.photoData, {});
});

test('photos are refused: when not asked for, not a JPEG, over 150 KB, a fourth from one phone, a forty-first, from the leader, in a Meet or Zoom room', () => {
  const r = room();
  assert.match(apply(r, person('a', 'Ana'), { t: 'photo', data: jpeg(1000) }, 2, P).error, /has not asked/);
  apply(r, H, { t: 'photos', prompt: '' }, 3, P);
  assert.match(apply(r, person('a', 'Ana'), { t: 'photo', data: 'data:image/png;base64,iVBORw0KGgo=' }, 4, P).error, /could not be used/);
  assert.match(apply(r, person('a', 'Ana'), { t: 'photo', data: 'data:image/jpeg;base64,AAAA' }, 4, P).error, /could not be used/, 'not a JPEG inside');
  assert.match(apply(r, person('a', 'Ana'), { t: 'photo', data: jpeg(LIMITS.photoBytes + 1) }, 4, P).error, /could not be used/, 'one byte over');
  assert.equal(apply(r, person('a', 'Ana'), { t: 'photo', data: jpeg(LIMITS.photoBytes) }, 4, P).room, true, 'exactly 150 KB is fine');
  assert.equal(photoOk(jpeg(LIMITS.photoBytes)), true);
  assert.equal(photoOk(jpeg(LIMITS.photoBytes + 3)), false);
  apply(r, person('a', 'Ana'), { t: 'photo', data: jpeg(100) }, 5, P);
  apply(r, person('a', 'Ana'), { t: 'photo', data: jpeg(100) }, 5, P);
  assert.match(apply(r, person('a', 'Ana'), { t: 'photo', data: jpeg(100) }, 6, P).error, /as many photos as fit/, 'a fourth from one phone');
  assert.match(apply(r, H, { t: 'photo', data: jpeg(100) }, 6, P).error, /leader sees photos/, 'the leader does not send');
  for (let i = 0; i < 40; i++) { if (r.photos.items.length >= LIMITS.photos) break; apply(r, person('p' + i, 'N' + i), { t: 'photo', data: jpeg(100) }, 7, P); }
  assert.equal(r.photos.items.length, 40);
  assert.match(apply(r, person('zz', 'Zed'), { t: 'photo', data: jpeg(100) }, 8, P).error, /as many photos as fit/, 'a forty-first');
  // Meet and Zoom: no seal, so every one of them is refused.
  const m = blank(); apply(m, H, { t: 'start', title: 'T' }, 1, {});
  for (const x of [{ t: 'photos', prompt: '' }, { t: 'photo', data: jpeg(100) }, { t: 'photoShow', ids: [] }, { t: 'photoRemove', id: 'p1' }, { t: 'photosClear' }]) {
    assert.equal(apply(m, x.t === 'photo' ? person('a', 'Ana') : H, x, 2, {}).error, 'That is only for a room in person.', x.t);
  }
  assert.equal(m.photos, null);
});

test('what the room is told has no picture and no name; the projector gets only what the leader puts up, with no name', () => {
  const r = room();
  apply(r, H, { t: 'photos', prompt: 'Whiteboard' }, 2, P);
  apply(r, person('a', 'Ana'), { t: 'photo', data: jpeg(500, 1) }, 3, P);
  apply(r, person('b', 'Bo'), { t: 'photo', data: jpeg(500, 2) }, 3, P);
  const pub = JSON.stringify(publicRoom(r));
  assert.deepEqual(publicRoom(r).photos, { open: true, prompt: 'Whiteboard', count: 2, shown: 0 });
  assert.ok(!pub.includes('/9j/'), 'no picture in what everyone is sent');
  assert.ok(!pub.includes('Ana') && !pub.includes('Bo"'), 'no name beside a photo');
  assert.equal(photosShown(r), null, 'nothing is shown until the leader presses');
  apply(r, H, { t: 'photoShow', ids: ['p2', 'nope', 'p2'] }, 4, P);
  assert.deepEqual(photosShown(r).map((x) => x.id), ['p2'], 'only a real photo, once');
  assert.deepEqual(Object.keys(photosShown(r)[0]).sort(), ['data', 'id'], 'a picture and an address, never a name');
  assert.equal(photoItem(r, 'p1').name, 'Ana', 'the leader’s copy has the name');
  apply(r, H, { t: 'photoShow', ids: Array.from({ length: 12 }, (_, i) => 'p1') }, 5, P);
  assert.equal(r.photos.shown.length, 1, 'a repeat is one');
  // The projector view takes the stage only when something is up, and only in a room in person.
  const view = (room) => RL.toView(room, { addon: null, projector: true, you: null });
  assert.equal(view(Object.assign({ on: true, inperson: true, photos: { open: false, prompt: '', count: 2, shown: 1 } }, {})).mode, 'photos');
  assert.notEqual(view({ on: true, inperson: true, photos: { open: false, prompt: '', count: 2, shown: 0 } }).mode, 'photos');
  assert.notEqual(view({ on: true, photos: { open: false, prompt: '', count: 2, shown: 1 } }).mode, 'photos', 'a room not in person never draws it');
});

// ---- through the Worker

const W = await roomsWorker();
after(() => W.stop());
let n = 0;
const nextCode = () => { const c = 'pho-' + String.fromCharCode(97 + (n % 26)) + String.fromCharCode(97 + (Math.floor(n / 26) % 26)) + 'cd-xyz'; n++; return c; };
const secret = (s) => s.padEnd(20, 'x');

async function inRoom() {
  const code = nextCode();
  const { key, keyHash } = await keyPair();
  await W.readyPost(code, { session: SESSION, keyHash, inperson: true });
  const lead = await W.hello(code, { secret: secret('lead' + code), name: 'Lead', role: 'panel', key });
  await W.say(code, lead, { t: 'start', title: 'T' });
  const ana = await W.hello(code, { secret: secret('ana' + code), name: 'Ana', role: 'panel' });
  const bo = await W.hello(code, { secret: secret('bo' + code), name: 'Bo', role: 'panel' });
  const proj = await W.hello(code, { secret: secret('pj' + code), name: '', role: 'projector' });
  return { code, key, lead, ana, bo, proj };
}

test('through the Worker: the photo reaches the leader with a name, and no one else, until the leader shows it', async () => {
  const { code, lead, ana, bo, proj } = await inRoom();
  await W.say(code, lead, { t: 'photos', prompt: 'Your page' });
  const data = jpeg(LIMITS.photoBytes, 9);
  assert.ok(data.length > LIMITS.html + LIMITS.talk - 1000, 'bigger than the Worker’s ordinary message limit');
  await W.say(code, ana, { t: 'photo', data });
  W.flush(code);
  assert.equal(lead.all('photo').length, 1);
  assert.equal(lead.last('photo').item.name, 'Ana');
  assert.equal(lead.last('photo').item.data, data);
  assert.deepEqual(ana.last('photoOk'), { t: 'photoOk', n: 1 });
  for (const [who, ws] of [['Bo', bo], ['Ana', ana], ['the projector', proj]]) {
    assert.equal(ws.all('photo').length, 0, who + ' was sent no photo');
    assert.ok(!JSON.stringify(ws.got).includes(data.slice(40, 400)), who + ' never saw the picture');
  }
  assert.deepEqual(bo.last('room').room.photos, { open: true, prompt: 'Your page', count: 1, shown: 0 });
  assert.equal(proj.all('photoShown').length === 0 || proj.last('photoShown').photos.length === 0, true, 'the projector has nothing yet');
  await W.say(code, bo, { t: 'photoShow', ids: ['p1'] });
  assert.equal(proj.all('photoShown').filter((m) => m.photos.length).length, 0, 'a phone cannot put a photo up');
  await W.say(code, lead, { t: 'photoShow', ids: ['p1'] });
  W.flush(code);
  const up = proj.last('photoShown');
  assert.equal(up.photos.length, 1);
  assert.equal(up.photos[0].data, data);
  assert.deepEqual(Object.keys(up.photos[0]).sort(), ['data', 'id'], 'no name on the projector');
  assert.equal(bo.all('photoShown').length, 0, 'a phone is sent no projector message');
  assert.ok(!JSON.stringify(bo.got).includes(data.slice(40, 400)));
  await W.say(code, lead, { t: 'photoShow', ids: [] });
  W.flush(code);
  assert.deepEqual(proj.last('photoShown').photos, [], 'taken down');
});

test('through the Worker: a larger message, an oversize photo, and a phone that is not the leader change nothing', async () => {
  const { code, lead, ana, bo } = await inRoom();
  await W.say(code, lead, { t: 'photos', prompt: '' });
  await W.say(code, ana, { t: 'photo', data: jpeg(LIMITS.photoBytes + 4000) });
  await W.say(code, bo, { t: 'note', text: 'a'.repeat(150000) });
  await W.say(code, ana, { t: 'photosClear' });
  assert.equal(W.object(code).room.room.photos.items.length, 0, 'the oversize photo was never kept');
  assert.equal(W.object(code).room.room.notes.length, 0, 'any other message keeps the old size limit');
  assert.ok(ana.last('error'), 'a phone cannot clear the board');
  assert.equal(lead.all('photo').length, 0);
});

test('through the Worker: a Meet or Zoom room (no seal) refuses the whole move', async () => {
  const code = nextCode();
  const lead = await W.hello(code, { secret: secret('pl' + code), name: 'L', role: 'panel' });
  await W.say(code, lead, { t: 'start', title: 'T' });
  const a = await W.hello(code, { secret: secret('pa' + code), name: 'A', role: 'panel' });
  await W.say(code, lead, { t: 'photos', prompt: '' });
  assert.ok(lead.last('error'));
  await W.say(code, a, { t: 'photo', data: jpeg(100) });
  assert.ok(a.last('error'));
  assert.equal(W.object(code).room.room.photos, null);
});

test('photos are each kept under a key of their own, come back after a restart for the leader, and go with the room', async () => {
  const { code, key, lead, ana } = await inRoom();
  await W.say(code, lead, { t: 'photos', prompt: '' });
  await W.say(code, ana, { t: 'photo', data: jpeg(2000, 4) });
  const o = W.object(code);
  o.room.save(); await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual([...o.storage.map.keys()].filter((k) => k.startsWith('photo:')), ['photo:p1']);
  assert.ok(!JSON.stringify(o.storage.map.get('room')).includes('/9j/'), 'the room’s own row holds no picture');
  // A restart: the same storage, a new Room.
  const again = new W.mod.Room(o.ctx, W.env);
  await o.ready();
  assert.equal(Object.keys(again.room.photoData).length, 1, 'read back from storage');
  // The leader returning gets the photo again.
  const back = await W.hello(code, { secret: secret('lead' + code), name: 'Lead', role: 'panel', key });
  assert.equal(back.all('photo').length, 1);
  // The leader ends the room: every photo goes.
  await W.say(code, back, { t: 'end' });
  assert.deepEqual([...o.storage.map.keys()].filter((k) => k.startsWith('photo:')), [], 'no photo left in storage');
  assert.deepEqual(W.object(code).room.room.photoData, {});
});

// ---- keeping them: the leader's press, never before

test('Save puts the photos in the leader’s own Drive with the drive.file permission, private, in a folder of their own', async () => {
  const calls = [];
  globalThis.fetch = async (url, init) => { calls.push({ url: String(url), init }); return { ok: true, text: async () => JSON.stringify({ id: 'f' + calls.length, files: [] }) }; };
  const list = [{ name: 'photo-01.jpg', blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }) }, { name: 'photo-02.jpg', blob: new Blob([new Uint8Array([4])], { type: 'image/jpeg' }) }];
  const r = await D.photos('tok', list, 'Photo to the board 2026-12-12');
  assert.equal(r.count, 2);
  assert.ok(calls.every((c) => c.init.headers.Authorization === 'Bearer tok'), 'the leader’s own token');
  assert.ok(!calls.some((c) => /\/permissions/.test(c.url)), 'no permission is ever added: each photo stays private to its owner');
  const make = calls.filter((c) => /\/files\?fields=id/.test(c.url) && c.init.method === 'POST');
  const folderMake = make.find((c) => /folder/.test(String(c.init.body)) && /session-photos/.test(String(c.init.body)));
  assert.ok(folderMake, 'a folder of its own');
  const uploads = calls.filter((c) => /upload\/drive\/v3\/files\?uploadType=multipart/.test(c.url));
  assert.equal(uploads.length, 2);
  for (const u of uploads) {
    const text = await new Response(u.init.body).text();
    assert.match(text, /image\/jpeg/);
    assert.match(text, /"parents":\["f\d+"\]/);
  }
  // Negative control: the scope this site asks for is drive.file alone, which can create these files and see no others.
  assert.match(read('assets/my-drive.js'), /var SCOPE = 'https:\/\/www\.googleapis\.com\/auth\/drive\.file'/);
});

test('nothing is kept until the leader presses Save to my Drive or Download a zip', () => {
  const src = read('assets/open-room.js');
  const calls = [...src.matchAll(/\bsavePhotos\b|\bdownloadPhotos\b/g)].length;
  assert.equal(calls, 6, 'each is defined once and used by a button in the photos and by a button on Wrap up');
  assert.match(body(src, 'photoControls'), /btn\('Save to my Drive', 'outline', savePhotos\)/);
  assert.match(body(src, 'photoControls'), /btn\('Download a zip', 'outline', downloadPhotos\)/);
  assert.match(body(src, 'savePhotos'), /D\.connect\(\)/, 'the leader’s own sign-in, asked only when they press');
  assert.doesNotMatch(body(src, 'photoControls') + body(src, 'sendPhoto') + body(src, 'photoCard'), /MyDrive|\.photos\(/, 'nothing else touches Drive');
  assert.match(body(src, 'downloadPhotos'), /a\.download = 'photo-to-the-board\.zip'/);
});
