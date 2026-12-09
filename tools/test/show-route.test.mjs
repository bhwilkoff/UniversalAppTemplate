// Showing a learner's app (ADDON-DESIGN.md, "Showing a learner's app"; Ben
// chose it December 9, 2026): the /frame check reads a page's own headers,
// and one Show my work says which route fits before anyone tries.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { frameVerdict, apply, blank, publicRoom, hostWorks } from '../rooms/room-logic.js';
const require = createRequire(import.meta.url);
const lib = require('../../assets/addon-lib.js');
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

test('the frame check reads X-Frame-Options and frame-ancestors, and says why a page will not frame', () => {
  const at = 'https://a.example/';
  assert.deepEqual(frameVerdict({ status: 200, url: at }), { ok: true, why: null, url: at, xfo: '', frameAncestors: null });
  // The Week 5 app on Render, its headers as measured December 9, 2026.
  const render = frameVerdict({ status: 200, url: at, xfo: 'DENY', csp: "default-src 'self'; script-src 'self'; frame-ancestors 'none'; object-src 'none'" });
  assert.deepEqual([render.ok, render.why, render.xfo, render.frameAncestors], [false, 'refuses', 'DENY', "'none'"]);
  assert.equal(frameVerdict({ status: 200, url: at, xfo: 'SAMEORIGIN' }).why, 'refuses');
  // frame-ancestors outranks X-Frame-Options, and only "anywhere" passes,
  // because Meet is an ancestor too.
  assert.equal(frameVerdict({ status: 200, url: at, xfo: 'DENY', csp: 'frame-ancestors *' }).ok, true);
  assert.equal(frameVerdict({ status: 200, url: at, csp: "default-src 'self'; frame-ancestors https:" }).ok, true);
  assert.equal(frameVerdict({ status: 200, url: at, csp: "frame-ancestors 'self' https://humanshaped.org" }).why, 'refuses');
  // Two policies in one header: the stricter holds.
  assert.equal(frameVerdict({ status: 200, url: at, csp: "frame-ancestors *, frame-ancestors 'self'" }).why, 'refuses');
  // A page that sends people to sign in, a download, a missing page, a slow start.
  assert.equal(frameVerdict({ status: 200, url: 'https://accounts.google.com/v3/signin/identifier?x=1' }).why, 'signin');
  assert.equal(frameVerdict({ status: 200, url: 'https://login.microsoftonline.com/common/oauth2' }).why, 'signin');
  assert.equal(frameVerdict({ status: 200, url: at, disposition: 'attachment; filename="app.zip"' }).why, 'download');
  assert.equal(frameVerdict({ status: 200, url: at, type: 'application/zip' }).why, 'download');
  assert.equal(frameVerdict({ status: 200, url: at, type: 'text/html; charset=utf-8' }).ok, true);
  assert.equal(frameVerdict({ status: 404, url: at }).why, 'unreachable');
  assert.equal(frameVerdict({ failed: true, url: at }).why, 'unreachable');
  assert.equal(frameVerdict({ timedOut: true, url: at }).why, 'slow');
});

test('show my work: the route fits the link, from its check or its kind', () => {
  const R = lib.showRoute;
  assert.deepEqual(R('https://ana.github.io/pantry/', { ok: true }), { route: 'stage', stage: true, tab: true });
  // Week 5: a Render app that refuses to be framed opens in everyone's own tab.
  assert.deepEqual(R('https://minerva-parent-hub.onrender.com/', { ok: false, why: 'refuses' }), { route: 'tab', stage: false, tab: true });
  // A check kept with the link is its one word.
  assert.deepEqual(R('https://minerva-parent-hub.onrender.com/', 'refuses'), { route: 'tab', stage: false, tab: true });
  assert.deepEqual(R('https://a.example/', 'ok'), { route: 'stage', stage: true, tab: true });
  assert.equal(R('https://a.example/', 'signin').route, 'tab');
  assert.equal(R('https://a.example/', 'signin').stage, false);
  assert.equal(R('https://a.example/', 'download').stage, false);
  // A slow start or a page that did not answer opens in a tab; the stage stays a choice.
  assert.deepEqual(R('https://a.onrender.com/', 'slow'), { route: 'tab', stage: true, tab: true });
  assert.deepEqual(R('https://a.example/', 'unreachable'), { route: 'tab', stage: true, tab: true });
  // Not checked yet: the stage, as before.
  assert.deepEqual(R('https://a.example/', null), { route: 'stage', stage: true, tab: true });
  // Known kinds need no check: an extension, a store listing, a download, GitHub.
  assert.deepEqual(R('https://chromewebstore.google.com/detail/sourced/abc', null), { route: 'tab', stage: false, tab: true });
  assert.equal(R('https://chrome.google.com/webstore/detail/x/abc', null).route, 'tab');
  assert.equal(R('https://apps.apple.com/us/app/ear-drama/id1', null).route, 'tab');
  assert.equal(R('https://play.google.com/store/apps/details?id=x', null).route, 'tab');
  assert.equal(R('https://example.com/builds/app.zip', null).route, 'tab');
  assert.equal(R('https://github.com/ana/pantry', null).route, 'tab');
  assert.equal(R('https://accounts.google.com/o/oauth2/auth', { ok: true }).route, 'tab');
  // No link, or one only this computer can open: the screen.
  assert.deepEqual(R('', null), { route: 'screen', stage: false, tab: false });
  assert.deepEqual(R('http://localhost:5000/', null), { route: 'screen', stage: false, tab: false });
});

test('show my work: the check kept with a link is one word', () => {
  assert.equal(lib.checkWord({ ok: true, url: 'https://a.b/' }), 'ok');
  assert.equal(lib.checkWord({ ok: false, why: 'refuses' }), 'refuses');
  assert.equal(lib.checkWord({ ok: false, why: 'slow' }), 'slow');
  assert.equal(lib.checkWord({ ok: false, why: 'signin' }), 'signin');
  assert.equal(lib.checkWord({ ok: false, why: 'nonsense' }), 'refuses');
  assert.equal(lib.checkWord({ ok: false, why: 'address' }), null);
  assert.equal(lib.checkWord(null), null);
});

test('everyone opens it in their own tab: the stage draws a card, and frames nothing', () => {
  const v = lib.stageView({ onStage: { kind: 'item', id: 'q1' }, items: [{ id: 'q1', kind: 'tab', url: 'https://minerva-parent-hub.onrender.com/', user_id: 'u1' }], names: { u1: 'Amira' } });
  assert.equal(v.mode, 'tab');
  assert.equal(v.who, 'Amira');
  assert.equal(v.url, 'https://minerva-parent-hub.onrender.com/');
  assert.equal(v.name, 'minerva-parent-hub.onrender.com');
  assert.deepEqual(lib.readStageMessage(lib.stageMessage(v)), v);
  assert.equal(lib.stageSays(v), 'Amira’s link, for everyone to open');
  assert.equal(lib.readStageMessage(lib.stageMessage({ mode: 'tab', who: 'X', url: 'javascript:alert(1)', name: 'x' })), null);
});

test('an open room: a link offered for everyone’s own tab goes up as a card', () => {
  const host = { pid: 'h', name: 'Hal', isHere: () => true }, ana = { pid: 'a', name: 'Ana', isHere: () => true };
  const r = blank();
  apply(r, host, { t: 'start', title: 'Demo' }, 1);
  apply(r, host, { t: 'works', open: true }, 2);
  apply(r, ana, { t: 'work', url: 'https://minerva-parent-hub.onrender.com/', tab: true }, 3);
  assert.equal(hostWorks(r).works[0].tab, true);
  apply(r, host, { t: 'feature', id: 'a' }, 4);
  assert.equal(publicRoom(r).page.tab, true);
  apply(r, host, { t: 'site', url: 'https://example.com/', name: 'Example', tab: true }, 5);
  assert.equal(publicRoom(r).page.tab, true);
  apply(r, host, { t: 'site', url: 'https://example.com/', name: 'Example' }, 6);
  assert.ok(!publicRoom(r).page.tab);
  const RL = require('../../assets/room-lib.js');
  apply(r, host, { t: 'site', url: 'https://example.com/', name: 'Example', tab: true }, 7);
  const view = RL.toView(publicRoom(r), { you: 'a' });
  assert.deepEqual([view.mode, view.url, view.who], ['tab', 'https://example.com/', 'Example']);
});

test('every panel offers to open what is on the stage, and both panels decide the route in AddonLib', () => {
  for (const f of ['assets/addon.js', 'assets/open-room.js']) {
    const src = read(f);
    assert.ok(/showRoute\(/.test(src), f + ' asks AddonLib.showRoute for the route');
    assert.ok(!/chromewebstore|onrender\.com/.test(src), f + ' keeps no list of kinds of its own');
    assert.ok(/routeTab/.test(src), f + ' offers everyone’s own tab');
  }
  assert.ok(/data-view="tab"/.test(read('addon/stage/index.html')), 'the stage has a card for everyone’s own tab');
});
