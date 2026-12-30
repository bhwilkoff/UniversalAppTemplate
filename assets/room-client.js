// One connection to an open room, shared in shape by the panel and the stage.
// RoomClient.connect({ code, role, name, from, key, on: { room, talk, html, mine, words,
// floats, ended, error, status, time, breakout, rooms, pairing, paired, table, tablesHost } }). role 'breakout' with
// from (this call's code) joins the main call's room from a breakout room's call; key is
// a room's host key (RoomLib.leadOf), checked by the room once per connection. It reconnects by itself, with a pause that
// grows, because the first connections to a sleeping room can fail (measured
// November 7, 2026: 41 of the first 100).
(function () {
  var KEY = 'hs-room-secret', NAME = 'hs-room-name', QUIET = 70000;
  // Read once per page, so this copy stays the same person for its whole life.
  var held = null;
  function secret() {
    if (held) return held;
    var s = null;
    try { s = localStorage.getItem(KEY); } catch (e) {}
    if (s) return (held = s);
    var b = new Uint8Array(16); crypto.getRandomValues(b);
    s = Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    try { localStorage.setItem(KEY, s); } catch (e) {}
    return (held = s);
  }
  // Another copy of this app on the same computer hands over who it is (Zoom's
  // side panel, beside the leader's shared copy): this one becomes that person.
  function adopt(s) {
    if (typeof s !== 'string' || s.length < 16 || s.length > 128) return;
    held = s;
    try { localStorage.setItem(KEY, s); } catch (e) {}
  }
  function savedName() { try { return localStorage.getItem(NAME) || ''; } catch (e) { return ''; } }
  function saveName(n) { try { localStorage.setItem(NAME, n); } catch (e) {} }

  function connect(o) {
    var on = o.on || {}, ws = null, closed = false, swapping = false, tries = 0, openedAt = 0, ping = null, queue = [], you = null, name = o.name || savedName(), retry = null, heard = 0;
    var mySecret = secret();
    // Answers sent and not yet heard back. On a slow line a person changes their
    // answer again before the last one returns, so the page is told what they
    // last chose, never an earlier one on its way back.
    var waiting = [], asked = 0, told = null, STALE = 60000;
    function latest() {
      var w = waiting[waiting.length - 1];
      return Object.assign({}, told && told.id === w.id ? told : {}, { id: w.id, answer: w.answer });
    }
    function sending(m) {
      var answer = JSON.parse(JSON.stringify(m));
      delete answer.t; delete answer.id;
      m = Object.assign({}, m, { n: ++asked });
      waiting.push({ n: asked, id: m.id, answer: answer, at: Date.now() });
      // After the press that sent it has finished with what was there before.
      Promise.resolve().then(function () { if (waiting.length && on.mine) on.mine(latest()); });
      return m;
    }
    function status(s) { if (on.status) on.status(s); }
    function send(m) {
      if (m.t === 'answer') m = sending(m);
      var s = JSON.stringify(m);
      if (ws && ws.readyState === 1 && you) ws.send(s); else queue.push(s);
    }
    function open() {
      ws = new WebSocket(window.RoomLib.socket(window.MEET_ADDON.rooms, o.code));
      ws.onopen = function () { openedAt = Date.now(); ws.send(JSON.stringify({ t: 'hello', secret: mySecret, name: name, role: o.role, from: o.from || undefined, key: o.key || undefined })); };
      ws.onmessage = function (e) {
        heard = Date.now();
        if (e.data === 'pong') return;
        var m;
        try { m = JSON.parse(e.data); } catch (x) { return; }
        if (m.t === 'welcome') {
          you = m.you; status('on');
          // What went out before a dropped line is in this welcome or lost;
          // what is still queued is about to go.
          var q = queue; queue = [];
          var queued = q.map(function (s) { return JSON.parse(s).n; });
          var lost = waiting.filter(function (w) { return queued.indexOf(w.n) < 0; }), last = lost[lost.length - 1];
          waiting = waiting.filter(function (w) { return queued.indexOf(w.n) >= 0; });
          // The newest one goes again, unless a newer one is about to, or the
          // room holds something this connection never sent: another device's.
          // Words are compared as the room keeps them, trimmed.
          var held = function (x, id) { return JSON.stringify(x && x.id === id ? x.answer : null, function (k, v) { return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : v; }); };
          // Only into the question still up, and only soon: a later session
          // in the same call numbers its questions from the start again.
          if (!waiting.length && last && m.asking === last.id && Date.now() - last.at < STALE && [told].concat(lost).some(function (x) { return held(x, last.id) === held(m.mine, last.id); })) {
            waiting = [last];
            q.push(JSON.stringify(Object.assign({ t: 'answer', id: last.id, n: last.n }, last.answer)));
          }
          told = m.mine;
          if (waiting.length) m.mine = latest();
          if (on.welcome) on.welcome(m);
          q.forEach(function (s) { ws.send(s); });
        } else if (m.t === 'room' && on.room) on.room(m.room);
        else if (m.t === 'talk' && on.talk) on.talk(m.text, m.v);
        else if (m.t === 'html' && on.html) on.html(m.html, m.v);
        else if (m.t === 'mine') {
          if (m.ack) waiting = waiting.filter(function (w) { return w.n > m.ack; });
          told = m.mine;
          if (on.mine) on.mine(waiting.length ? latest() : m.mine);
        }
        else if (m.t === 'words' && on.words) on.words(m);
        else if (m.t === 'works' && on.works) on.works(m.works);
        else if (m.t === 'places' && on.places) on.places(m.places);
        else if (m.t === 'strokes' && on.strokes) on.strokes(m.elements);
        else if (m.t === 'pointer' && on.pointer) on.pointer(m);
        else if (m.t === 'wbMine' && on.wbMine) on.wbMine(m.mine);
        else if (m.t === 'wbAll' && on.wbAll) on.wbAll(m);
        else if (m.t === 'drawing' && on.drawing) on.drawing(m.elements, typeof m.key === 'string' ? m.key : null);
        else if (m.t === 'myWork' && on.myWork) on.myWork(m.url);
        else if (m.t === 'floats' && on.floats) on.floats(m.floats);
        else if (m.t === 'ready' && on.ready) on.ready(m.session, m.file);
        else if (m.t === 'time' && on.time) on.time(m);
        else if (m.t === 'breakout' && on.breakout) on.breakout(m.b);
        else if (m.t === 'rooms' && on.rooms) on.rooms(m.rooms);
        else if (m.t === 'pulse' && on.pulse) on.pulse(m.pulse);
        else if (m.t === 'table' && on.table) on.table(m.table);
        else if (m.t === 'tablesHost' && on.tablesHost) on.tablesHost(m.tables);
        else if (m.t === 'quizHost' && on.quizHost) on.quizHost(m.quiz);
        else if (m.t === 'quizMine' && on.quizMine) on.quizMine(m.mine);
        else if (m.t === 'quizBoard' && on.quizBoard) on.quizBoard(m.board);
        else if (m.t === 'nickMine' && on.nickMine) on.nickMine(m.mine);
        else if (m.t === 'nickResult' && on.nickResult) on.nickResult(m);
        else if (m.t === 'sureMine' && on.sureMine) on.sureMine(m.mine);
        else if (m.t === 'gboard' && on.gboard) on.gboard(m.board);
        else if (m.t === 'gboardsHost' && on.gboardsHost) on.gboardsHost(m.boards);
        else if (m.t === 'gboardShown' && on.gboardShown) on.gboardShown(m.board);
        else if (m.t === 'photo' && on.photo) on.photo(m.item);
        else if (m.t === 'photoGone' && on.photoGone) on.photoGone(m.id);
        else if (m.t === 'photoShown' && on.photoShown) on.photoShown(m.photos);
        else if (m.t === 'photoOk' && on.photoOk) on.photoOk(m.n);
        else if (m.t === 'pairing' && on.pairing) on.pairing(m);
        else if (m.t === 'paired' && on.paired) on.paired();
        else if (m.t === 'ended' && on.ended) on.ended(m);
        else if (m.t === 'error' && on.error) on.error(m.text);
      };
      ws.onclose = function () {
        you = null;
        if (closed) return;
        if (swapping) { swapping = false; return open(); }
        status('off');
        if (openedAt && window.RoomLib.steady(Date.now() - openedAt)) tries = 0;
        openedAt = 0;
        if (window.RoomLib.refusedHere && window.RoomLib.refusedHere(tries, location.hostname, window.MEET_ADDON.rooms)) return;
        retry = setTimeout(again, window.RoomLib.retryDelay(tries));
        tries += 1;
      };
      ws.onerror = function () { try { ws.close(); } catch (e) {} };
    }
    // A tab nobody is looking at waits to reconnect until it is seen again.
    function again() {
      retry = null;
      if (closed) return;
      if (typeof document === 'undefined' || !document.hidden) return open();
      document.addEventListener('visibilitychange', function seen() {
        if (document.hidden) return;
        document.removeEventListener('visibilitychange', seen);
        if (!closed) open();
      });
    }
    // A phone that was locked or lost its signal comes back to the room as soon as it
    // is seen again: a connection that has gone quiet is replaced at once, and one
    // waiting out a pause does not wait any longer. What it was in (its answers, its
    // table, the moment) is sent to it by the room when it says hello.
    if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', function () {
      if (document.hidden || closed) return;
      if (retry) { clearTimeout(retry); retry = null; tries = 0; return open(); }
      if (ws && ws.readyState === 1 && you && heard && Date.now() - heard > QUIET) {
        var old = ws; swapping = true;
        try { old.close(); } catch (e) { /* already gone */ }
        // A dead connection may not report its close for a long time: do not wait for it.
        setTimeout(function () { if (swapping && ws === old && !closed) { swapping = false; old.onclose = old.onmessage = old.onerror = null; you = null; open(); } }, 3000);
      }
    });
    open();
    ping = setInterval(function () { if (ws && ws.readyState === 1) ws.send('ping'); }, 50000);
    return {
      send: send,
      you: function () { return you; },
      name: function () { return name; },
      setName: function (n) { name = String(n || '').trim().slice(0, 60); saveName(name); send({ t: 'name', name: name }); },
      secret: function () { return mySecret; },
      // A stage takes on its own panel's identity, so the room sees one person.
      adopt: function (s) {
        if (!/^[0-9a-f]{32}$/.test(s) || s === mySecret) return false;
        mySecret = s;
        try { localStorage.setItem(KEY, s); } catch (e) {}
        you = null; tries = 0;
        if (ws && ws.readyState < 2) { swapping = true; ws.close(); }
        return true;
      },
      close: function () { closed = true; clearInterval(ping); if (ws) ws.close(); }
    };
  }
  window.RoomClient = { connect: connect, savedName: savedName, saveName: saveName, secret: secret, adopt: adopt };
})();
