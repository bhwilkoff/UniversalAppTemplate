// Editing one Drive session together, live (research/drive-content-type/
// PLAN.md, "Editing together"; tools/session-relay/README.md). The relay only
// passes messages between the people Drive says can edit the file; what
// travels is sealed here with AES-GCM and a key kept in the file's
// appProperties, so the relay never reads a session. If the relay cannot be
// reached the page carries on alone, saving with merges (SessionMerge).
//
//   SessionLive.key(token, fileId)  -> Promise<CryptoKey>   (the file's own key, made once)
//   SessionLive.join(o)             -> live
//     o: { fileId, token, key, onEdit(m, from), onHere(people, you), onWant(from), onState(s, from), onSaved(rev), onUp(bool) }
//     live: { send(m), where(partId), state(s, to), want(), saved(rev), close(), up() }
(function (root) {
  var RELAY = 'wss://humanshaped-sessions.benwilkoff.workers.dev/s/';
  var API = 'https://www.googleapis.com/drive/v3/files/';
  var PROP = 'humanshapedKey';

  function b64(buf) { var s = '', a = new Uint8Array(buf); for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s); }
  function unb64(s) { var b = atob(s), a = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; }
  function drive(token, id, method, body) {
    return fetch(API + encodeURIComponent(id) + '?supportsAllDrives=true&fields=appProperties', {
      method: method, headers: Object.assign({ Authorization: 'Bearer ' + token }, body ? { 'Content-Type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined
    }).then(function (r) { if (!r.ok) throw new Error('Drive answered ' + r.status); return r.json(); });
  }
  function imp(raw) { return crypto.subtle.importKey('raw', unb64(raw), 'AES-GCM', false, ['encrypt', 'decrypt']); }

  // The file's key: read it, or make one; if two people make one at once,
  // both end up with whichever Drive kept.
  function key(token, id) {
    return drive(token, id, 'GET').then(function (f) {
      var have = f.appProperties && f.appProperties[PROP];
      if (have) return imp(have);
      var raw = b64(crypto.getRandomValues(new Uint8Array(32)));
      var p = {}; p[PROP] = raw;
      return drive(token, id, 'PATCH', { appProperties: p })
        .then(function () { return drive(token, id, 'GET'); })
        .then(function (g) { return imp((g.appProperties && g.appProperties[PROP]) || raw); });
    });
  }
  function seal(k, obj) {
    var iv = crypto.getRandomValues(new Uint8Array(12));
    return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, k, new TextEncoder().encode(JSON.stringify(obj)))
      .then(function (c) { return b64(iv) + '.' + b64(c); });
  }
  function open(k, box) {
    var p = String(box).split('.');
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(p[0]) }, k, unb64(p[1]))
      .then(function (b) { return JSON.parse(new TextDecoder().decode(b)); });
  }

  function join(o) {
    var ws = null, up = false, closed = false, wait = 2000, ping = null;
    function on(fn) { return typeof fn === 'function' ? fn : function () {}; }
    function connect() {
      if (closed) return;
      try { ws = new WebSocket(RELAY + o.fileId, ['hs1', o.token]); } catch (e) { return later(); }
      // A check-in each minute tells the relay this page is still here (a page
      // closed without a goodbye otherwise stays listed, and could keep the file).
      ws.onopen = function () { up = true; wait = 2000; tries = 0; on(o.onUp)(true); ping = setInterval(function () { try { ws.send(JSON.stringify({ t: 'beat' })); } catch (e) {} }, 60000); };
      ws.onmessage = function (e) {
        if (e.data === 'pong') return;
        var m; try { m = JSON.parse(e.data); } catch (x) { return; }
        if (m.t === 'here') return on(o.onHere)(m.people || [], m.you);
        if (m.t === 'want') return on(o.onWant)(m.from);
        if (m.t === 'saved') return on(o.onSaved)(m.rev, m.from);
        if (m.t === 'where') return;
        if (m.t === 'edit') open(o.key, m.box).then(function (x) { on(o.onEdit)(x, m.from); }, function () {});
        if (m.t === 'state') open(o.key, m.box).then(function (x) { on(o.onState)(x, m.from); }, function () {});
      };
      ws.onclose = function () { clearInterval(ping); if (up) on(o.onUp)(false); up = false; later(); };
      ws.onerror = function () {};
    }
    // Back off when the relay is away (2, 4, 8 ... seconds, at most a minute),
    // and stop after a refusal that a retry cannot change: the page keeps
    // working and saving on its own.
    var tries = 0;
    function later() { if (closed || ++tries > 8) return; setTimeout(connect, wait); wait = Math.min(wait * 2, 60000); }
    function raw(m) { if (up) try { ws.send(JSON.stringify(m)); } catch (e) {} }
    connect();
    return {
      up: function () { return up; },
      send: function (m) { if (up) seal(o.key, m).then(function (box) { raw({ t: 'edit', box: box }); }); },
      state: function (s, to) { if (up) seal(o.key, s).then(function (box) { raw({ t: 'state', box: box, to: to }); }); },
      where: function (part) { raw({ t: 'where', part: part || null }); },
      want: function () { raw({ t: 'want' }); },
      saved: function (rev) { raw({ t: 'saved', rev: String(rev || '') }); },
      close: function () { closed = true; clearInterval(ping); try { ws && ws.close(); } catch (e) {} }
    };
  }

  root.SessionLive = { key: key, join: join };
})(typeof window !== 'undefined' ? window : this);
