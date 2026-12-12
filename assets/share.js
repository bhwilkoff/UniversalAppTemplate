// The window a learner's panel opens to share their screen onto the stage
// (/share/?c=<slug>&s=<number>). It takes the panel's sign-in by the same
// handoff as /record/, captures the screen the learner picks, puts it in the
// session's show queue as a screen, and streams it to every stage that asks
// (assets/screen-share.js). Stopping, or closing the window, takes it down.
//
// A breakout room's screen (/share/?screen=<id>&room=<name>, ADDON-DESIGN.md,
// "A room shows its screen (C5)"): the room card chose the stream's id and
// records it; this window streams on it, tells the card when it starts and
// stops, and, since it may outlive the card's panel (the room's call ends),
// takes the screen back itself as it stops: a cohort's through
// stop_room_screen(), an open room's through the relay (&code=).
(function () {
  var A = window.AddonLib, X = window.ScreenShare;
  var root = document.querySelector('[data-share]');
  function $(s) { return root.querySelector(s); }
  function show(state) { root.querySelectorAll('[data-state]').forEach(function (s) { s.hidden = s.getAttribute('data-state') !== state; }); }
  var params = new URLSearchParams(location.search);
  var slug = params.get('c') || '', number = Number(params.get('s')), member = params.get('m') || null;
  var db = window.HUB.client ? window.HUB.client() : window.supabase.createClient(window.HUB.url, window.HUB.key);
  var K = { me: null, cohort: null, session: null }, live = null, row = null, stream = null;
  var SL = window.RoomScreenLib, roomScreen = params.get('screen'), roomName = (params.get('room') || '').slice(0, 60);
  var asRoom = !!(SL && roomScreen && SL.pick(roomScreen) && roomName), group = params.get('g'), relayCode = params.get('code');
  // Zoom: no opener, so the page claims its screen with the key its panel
  // offered the room (room-logic.js claimScreen), and asks every few seconds
  // whether the panel's Stop sharing took it back.
  var roomKey = /^[0-9a-f]{32}$/.test(params.get('key') || '') ? params.get('key') : null, keyTimer = null;
  function claim(extra) {
    if (!roomKey || !relayCode || !/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(relayCode) || !window.MEET_ADDON) return Promise.resolve(null);
    var body = Object.assign({ screen: roomScreen, key: roomKey }, extra);
    return fetch(window.MEET_ADDON.rooms + '/room/' + relayCode + '/screen', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); }, function () { return null; });
  }
  function tellCard(on) {
    if (roomKey) {
      clearInterval(keyTimer); keyTimer = null;
      if (on) {
        claim({ on: true }).then(function (r) {
          if (r && r.ok === false) { $('[data-line]').textContent = 'The room could not take this screen. Press Stop sharing and try again from the room.'; return; }
          keyTimer = setInterval(function () {
            claim({ check: true }).then(function (c) { if (c && c.ok === false && live) stop().then(function () { show('done'); }); });
          }, 5000);
        });
      } else claim({ on: false });
    } try { if (window.opener) window.opener.postMessage(SL.message(roomScreen, on), location.origin); } catch (e) {} }
  // Taken back as the window goes: a beacon or a kept-alive request finishes
  // after the page has gone.
  function clearRoom() {
    if (relayCode && /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(relayCode) && window.MEET_ADDON && navigator.sendBeacon) {
      navigator.sendBeacon(window.MEET_ADDON.rooms + '/room/' + relayCode + '/screen', JSON.stringify({ screen: roomScreen }));
    }
    if (group && K.token) {
      fetch(window.HUB.url + '/rest/v1/rpc/stop_room_screen', { method: 'POST', keepalive: true,
        headers: { apikey: window.HUB.key, authorization: 'Bearer ' + K.token, 'content-type': 'application/json' },
        body: JSON.stringify({ room: group, screen: roomScreen }) }).catch(function () {});
    }
  }

  function fromOpener() {
    var opener = window.opener;
    if (!opener || !window.GoogleSignInLib || !A) return Promise.resolve(null);
    return new Promise(function (resolve) {
      var asked = 0, timer = null;
      function onMessage(event) {
        var tokens = A.acceptHandoff(event, location.origin, opener);
        if (!tokens) return;
        done();
        db.auth.setSession(tokens).then(function (r) { resolve(r.data && r.data.session ? r.data.session : null); }, function () { resolve(null); });
      }
      function done() { clearInterval(timer); window.removeEventListener('message', onMessage); }
      window.addEventListener('message', onMessage);
      function ask() {
        if (++asked > 10) { done(); return resolve(null); }
        try { opener.postMessage(window.GoogleSignInLib.wantMessage(), location.origin); } catch (e) { done(); resolve(null); }
      }
      ask(); timer = setInterval(ask, 500);
    });
  }

  function load() {
    return db.auth.getSession().then(function (s) { return s.data && s.data.session ? s.data.session : null; }, function () { return null; })
      .then(function (s) { return s || fromOpener(); }).then(function (s) {
        if (s) K.token = s.access_token;
        if (!s || !slug) return null;
        K.me = s.user;
        return db.from('cohorts').select('id, slug').eq('slug', slug).maybeSingle().then(function (c) {
          if (c.error || !c.data) return null;
          K.cohort = c.data;
          return db.from('sessions').select('id').eq('cohort_id', c.data.id).eq('number', number).maybeSingle().then(function (r) { K.session = r.data || null; return K.session; });
        });
      });
  }

  function testPicture() {
    var c = document.createElement('canvas'); c.width = 1280; c.height = 720;
    var g = c.getContext('2d'), t0 = Date.now();
    function tick() {
      var sec = Math.floor((Date.now() - t0) / 1000);
      g.fillStyle = '#1f3b2d'; g.fillRect(0, 0, 1280, 720);
      g.fillStyle = '#fff'; g.font = 'bold 72px sans-serif'; g.fillText('Test picture from /share/', 120, 300);
      g.font = '48px sans-serif'; g.fillText('Seconds since it started: ' + sec, 120, 420);
      g.fillStyle = '#9fd3b0'; g.fillRect(120 + (sec % 10) * 100, 500, 80, 80);
    }
    tick();
    // The clock lives in a worker: Chrome pauses requestAnimationFrame in a tab
    // that is not in front and slows its timers to once a minute after five
    // minutes there, and a canvas that is not redrawn sends no frames.
    var w = new Worker(URL.createObjectURL(new Blob(['setInterval(function(){postMessage(0)},100)'], { type: 'text/javascript' })));
    w.onmessage = tick;
    return c.captureStream(15);
  }
  function stop() {
    if (asRoom && live) { tellCard(false); clearRoom(); }
    if (live) { live.stop(); live = null; }
    if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
    stream = null;
    if (row) { var id = row; row = null; return db.from('live_queue').update({ state: 'shown' }).eq('id', id).then(function () {}, function () {}); }
    return Promise.resolve();
  }

  $('[data-start]').addEventListener('click', function () {
    var status = $('[data-share-status]');
    if (params.get('test') !== '1' && (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia)) { status.textContent = 'This browser cannot share a screen. Use Chrome on a computer.'; return; }
    status.textContent = '';
    // ?test=1 streams a moving test picture instead of a picked screen, so the
    // whole path (queue, Show it, the handshake, every stage) can be checked
    // without the browser's picker, which no script can press.
    var pick = params.get('test') === '1' ? Promise.resolve(testPicture()) : navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 15 }, audio: false });
    pick.then(function (s) {
      stream = s;
      if (asRoom) {
        $('[data-preview]').srcObject = s;
        live = X.present({ db: db, id: roomScreen, stream: s, onCount: function (n) {
          $('[data-line]').textContent = n ? 'On the main stage.' : 'Your leader puts it on the stage.';
        } });
        tellCard(true);
        s.getVideoTracks()[0].addEventListener('ended', function () { stop().then(function () { show('done'); }); });
        show('sharing');
        return;
      }
      var id = X.uuid();
      return db.from('live_queue').insert({ cohort_id: K.cohort.id, session_id: K.session.id, user_id: member || K.me.id, kind: 'screen', url: X.urlOf(location.origin, id) })
        .select('id').single().then(function (r) {
          if (r.error) { stop(); status.textContent = 'Not shared: ' + r.error.message; return; }
          row = r.data.id;
          $('[data-preview]').srcObject = s;
          live = X.present({ db: db, id: id, stream: s, onCount: function (n) {
            $('[data-line]').textContent = n ? (n === 1 ? 'One stage is showing your screen.' : n + ' stages are showing your screen.') : 'Your leader puts it on the stage.';
          } });
          s.getVideoTracks()[0].addEventListener('ended', function () { stop().then(function () { show('done'); }); });
          show('sharing');
        });
    }, function () { status.textContent = 'Nothing was shared. Press the button again to choose a screen, a window, or a tab.'; });
  });
  $('[data-stop]').addEventListener('click', function () { stop().then(function () { show('done'); }); });
  window.addEventListener('pagehide', function () { stop(); });
  // The room card's Stop sharing reaches this window.
  window.addEventListener('message', function (e) {
    var m = asRoom && e.origin === location.origin && SL.readMessage(e.data);
    if (m && m.stop && m.screen === roomScreen && live) stop().then(function () { show('done'); });
  });

  if (asRoom) {
    $('[data-state="ready"] h1').textContent = 'Share ' + roomName + '’s screen';
    $('[data-state="ready"] h1 + p').textContent = 'Your leader can put it on the main stage when everyone is back.';
    $('[data-state="sharing"] h1').textContent = roomName + '’s screen is ready';
    // A cohort's room takes the panel's sign-in only to take the screen back;
    // sharing needs none.
    (group ? load() : Promise.resolve()).then(function () { show('ready'); }, function () { show('ready'); });
  } else load().then(function (s) { show(s ? 'ready' : 'none'); }, function () { show('none'); });
})();
