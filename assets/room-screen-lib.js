// A breakout room shows its screen on the main stage at the debrief
// (ADDON-DESIGN.md, "A room shows its screen (C5, Ben chose it December 9,
// 2026)"). The room card opens /share/ in a window, as the main call's
// Share my screen does (assets/screen-share.js), and the stream's id becomes
// the room's pick, "Our screen". Only the leader's press puts it up: the
// stage shows a room's screen only while the screen the leader put up is
// the one the room is sharing now. A cohort keeps the pick in groups.show_pick
// and the press in groups.screen_up (migration 20261209060000); a Drive
// session's open rooms keep both in the relay (room-logic.js roomsScreen).
// The logic has no DOM and no network: tools/test/room-screen.test.mjs.
(function (root) {
  var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  var MESSAGE = 'hs-room-screen';
  function id(x) { return typeof x === 'string' && UUID.test(x) ? x : null; }

  // The room's pick while it shares, and the screen in a pick.
  function pick(screen) { return id(screen) ? { kind: 'screen', screen: screen } : null; }
  function screenOf(p) { return p && p.kind === 'screen' ? id(p.screen) : null; }

  // The leader's button for a room: its screen while it shares, else the room.
  function upLabel(name, sharing, next) {
    var n = String(name || 'the room');
    return (next ? 'Next: ' : 'Put up ') + n + (id(sharing) ? '’s screen' : '');
  }
  // What the leader's press records: the screen the room shares now, or none.
  function press(sharing) { return id(sharing); }

  // What the main stage shows for a room put up. sharing: the room's screen
  // now; putUp: the screen the leader put up. Only the same screen goes up;
  // a screen that stopped, or a new one nobody pressed for, does not.
  // -> { url } to show, { stopped: words } when it stopped, or null.
  function stageFor(name, sharing, putUp, origin) {
    var up = id(putUp);
    if (!up) return null;
    if (id(sharing) === up) return { url: String(origin || 'https://humanshaped.org') + '/share/?screen=' + up };
    return { stopped: stopped(name) };
  }
  function stopped(name) { return String(name || 'The room') + ' stopped sharing'; }

  // The window's address. Cohort: c, s, g (the room); open rooms: code (the
  // main call's), so the window can clear the screen when it closes.
  function shareUrl(origin, o) {
    var q = new URLSearchParams();
    q.set('screen', o.screen);
    q.set('room', String(o.name || '').slice(0, 60));
    if (o.cohort) { q.set('c', o.cohort); q.set('s', String(o.session)); q.set('g', o.group); }
    if (o.code) q.set('code', o.code);
    if (o.key && /^[0-9a-f]{32}$/.test(o.key)) q.set('key', o.key);
    return String(origin) + '/share/?' + q.toString();
  }
  // Between the window and the room card that opened it.
  function message(screen, on) { return { type: MESSAGE, screen: screen, on: !!on }; }
  function readMessage(d) {
    if (!d || d.type !== MESSAGE || !id(d.screen)) return null;
    return { screen: d.screen, on: d.on === true, stop: d.stop === true };
  }

  // The room card's part: Share our screen, or Our screen with Stop sharing.
  // o: { sharing, canShare, set(id) -> Promise, clear(id) -> Promise,
  // url(id), redraw() }. One window at a time, kept so Stop can reach it.
  var win = null, winScreen = null, watch = null;
  function closedWatch(o) {
    clearInterval(watch);
    watch = setInterval(function () {
      if (win && !win.closed) return;
      clearInterval(watch); watch = null;
      var s = winScreen; win = null; winScreen = null;
      if (s) Promise.resolve(o.clear(s)).then(o.redraw, o.redraw);
    }, 1000);
  }
  var heard = null;
  function listen(o) {
    if (heard) root.removeEventListener('message', heard);
    heard = function (e) {
      if (e.origin !== root.location.origin || (win && e.source !== win)) return;
      var m = readMessage(e.data);
      if (!m || m.screen !== winScreen) return;
      Promise.resolve(m.on ? o.set(m.screen) : o.clear(m.screen)).then(o.redraw, o.redraw);
    };
    root.addEventListener('message', heard);
  }
  function newKey() {
    if (!root.crypto || !root.crypto.getRandomValues) return null;
    var b = new Uint8Array(16); root.crypto.getRandomValues(b);
    return Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
  }
  function box(o) {
    var PC = root.PanelControls, wrap = document.createElement('div');
    wrap.className = 'room-screen';
    var said = document.createElement('p');
    said.className = 'small'; said.setAttribute('role', 'status');
    var acts = document.createElement('div'); acts.className = 'actions';
    var sharing = id(o.sharing);
    if (sharing) {
      var on = document.createElement('p'); on.className = 'p2-label'; on.textContent = 'Our screen';
      wrap.appendChild(on);
      acts.appendChild(PC.b('Stop sharing', 'outline', function () {
        if (win && !win.closed) { try { win.postMessage({ type: MESSAGE, screen: sharing, stop: true }, root.location.origin); } catch (e) {} }
        Promise.resolve(o.clear(sharing)).then(o.redraw, o.redraw);
      }));
    } else if (o.inZoom && !o.offer) {
      var z = document.createElement('p'); z.className = 'small';
      z.textContent = 'Use Zoom’s Share at the foot of the window to show your screen in the room.';
      wrap.appendChild(z);
      return wrap;
    } else if (o.canShare) {
      acts.appendChild(PC.b('Share our screen', 'outline', function () {
        var s = root.crypto && root.crypto.randomUUID ? root.crypto.randomUUID() : null;
        if (!s) return;
        var key = null;
        // Zoom opens the page in the person's own browser, with no opener to
        // tell the room. The room is told the screen and a key first; the page
        // proves it holds the key (room-logic.js claimScreen).
        if (o.inZoom) { key = newKey(); if (!key) return; o.offer(s, key); }
        listen(o);
        win = root.open(o.url(s, key), 'hs-share-room', 'popup,width=480,height=760');
        winScreen = win ? s : null;
        said.textContent = win ? '' : 'Your browser blocked the sharing window.';
        if (win) closedWatch(o);
      }));
    } else return null;
    wrap.appendChild(acts); wrap.appendChild(said);
    return wrap;
  }

  var lib = { pick: pick, screenOf: screenOf, upLabel: upLabel, press: press, stageFor: stageFor, stopped: stopped, shareUrl: shareUrl, newKey: newKey, message: message, readMessage: readMessage, box: box, MESSAGE: MESSAGE };
  root.RoomScreenLib = lib;
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
})(typeof window !== 'undefined' ? window : globalThis);
