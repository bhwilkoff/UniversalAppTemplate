// An open room's own page, /room/?abc-defg-hij (ADDON-DESIGN.md, "Open rooms").
// Meet's phone apps run no web add-on (measured November 28, 2026: Android
// runs only add-ons built as Android apps, iOS none), so a person on a phone
// opens this beside the call: the main stage in a frame and the side panel
// under it, one person in the room. With no code, it asks for the call's.
// In a room with no call (research/inroom), /room/?<short code> opens the
// room they stand for with the panel alone (&in=room): one connection per
// phone, the stage on the projector, and See the stage here as a choice.
(function () {
  var R = window.RoomLib;
  var code = R.codeOfSearch(location.search);
  var ask = document.querySelector('[data-room-ask]');
  var page = document.querySelector('[data-room-page]');

  if (!code) {
    var form = document.querySelector('[data-room-ask-form]'), err = document.querySelector('[data-room-ask-error]'), gone = document.querySelector('[data-room-ask-gone]');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var d = R.shortOf(form.code.value), c = d ? null : R.typed(form.code.value);
      err.hidden = !!(c || d);
      if (gone) gone.hidden = true;
      if (d) location.assign('/room/?' + d);
      else if (c) location.assign('/room/?' + c);
    });
    var short = R.shortOfSearch(location.search);
    if (!short) { ask.hidden = false; return; }
    R.resolveShort(function (u) { return fetch(u); }, window.MEET_ADDON.rooms, short).then(function (c) {
      if (c) return location.replace(R.roomLink('', c) + location.hash);
      ask.hidden = false;
      if (gone) gone.hidden = false;
      var call = document.querySelector('[data-room-ask-call]');
      if (call) call.hidden = true;
    });
    return;
  }

  // Zoom's sidecar (the leader's panel beside a shared copy) opened in a room
  // of its own (measured December 10, 2026: it showed an unstarted room). The
  // leader's shared copy writes its room every 20 seconds while Collaborate
  // runs; another copy on this computer that starts in a different main
  // meeting room within a minute (by the meeting's UUID or, where Zoom
  // refuses that, its number) is that sidecar, and moves to the leader's.
  // Zoom's copies on one computer can also each read a different saved
  // identity (measured December 30, 2026: the side panel joined as a
  // participant, with no host controls), so the leader's copy hands over who
  // it is with the room, and these copies become that person.
  var me = null;
  if (/[?&]in=zoom(&|$)/.test(location.search) && code.charAt(0) === 'z' && code.slice(0, 2) !== 'zz') {
    try {
      var lead = JSON.parse(localStorage.getItem('hs-zoom-sidecar') || 'null');
      if (lead && lead.code && Date.now() - lead.at < 60000) {
        window.RoomClient.adopt(lead.me);
        if (lead.code !== code) { location.replace('/room/?' + lead.code + '&in=zoom'); return; }
      }
    } catch (e) {}
    try { me = window.RoomClient.secret(); } catch (e) {}
  }
  // What the leader's shared copy writes for Zoom's other copies.
  var named = function () { return JSON.stringify({ code: code, me: me, at: Date.now() }); };

  page.hidden = false;
  // The room's host key, from the controller's link (#lead=<key>), kept in
  // this browser for this room and taken out of the address bar.
  // A second device's one-time link (#pair=<token>) is presented once and,
  // like the key, taken out of the address bar at once.
  var pair = R.pairOf(location.hash);
  var LEAD = 'hs-room-lead:' + code, lead = R.leadOf(location.hash);
  try {
    if (lead) { localStorage.setItem(LEAD, lead); history.replaceState(null, '', location.pathname + location.search); }
    else lead = R.leadOf('#lead=' + (localStorage.getItem(LEAD) || ''));
  } catch (e) {}
  if (pair) { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} }
  // In a Zoom meeting's app (ADDON-DESIGN.md, "In Zoom"): the side panel is
  // the panel alone, as in Meet; the stage goes on the meeting's main screen
  // (rule 14), and what only Zoom needs lives where Meet keeps the same verb
  // (People: Invite everyone, Copy link for browser guests; rule 5, rule 9).
  var inZoom = /[?&]in=zoom(&|$)/.test(location.search), zoomHost = false, zoomReady = null, zoomOff = [], collaborating = false;
  var inRoom = !inZoom && R.inRoom(location.search);
  if (inRoom) document.body.classList.add('in-room');
  if (inZoom) {
    document.body.classList.add('in-zoom');
    // Diagnostics for this meeting's room, when switched on (tools/diag.sh),
    // loaded only in Zoom so the room page elsewhere is unchanged.
    var dg = document.createElement('script');
    dg.src = '/assets/diag.js?v=20261130j';
    dg.onload = function () { if (window.HSDiag) window.HSDiag.code(code); };
    try { if (code.slice(0, 2) === 'zy') localStorage.setItem('hs-zoom-diag-code', code); } catch (e) {}
    document.head.appendChild(dg);
    var readyZ, failZ;
    zoomReady = new Promise(function (y, n) { readyZ = y; failZ = n; });
    zoomReady.catch(function () {});
    window.HSZoomRoom = {
      isHost: function () { return zoomHost; },
      invite: function () { return zoomReady.then(function (w) { var Z = w.sdk; return Z.sendAppInvitationToAllParticipants(); }); },
      // Zoom's in-meeting browser refuses navigator.clipboard (measured
      // December 10, 2026), so the older copy command is tried next, and if
      // that fails too the link sits selected in a box for Cmd+C.
      copyLink: function (button) {
        var url = 'https://humanshaped.org/room/?' + code + '&from=zoom';
        var done = function () { window.UI.copied(button); };
        var legacy = function () {
          var box = document.createElement('input');
          box.value = url; box.readOnly = true; box.className = 'room-share-box'; box.setAttribute('aria-label', 'Link for browser guests');
          button.insertAdjacentElement('afterend', box);
          box.select();
          var ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
          if (ok) { box.remove(); done(); } else { button.hidden = true; box.focus(); box.select(); }
        };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, legacy);
        else legacy();
      }
    };
    var sdk = document.createElement('script');
    sdk.src = 'https://appssdk.zoom.us/sdk.min.js';
    sdk.onload = function () {
      var Z = window.zoomSdk;
      if (!Z) return;
      Z.config({ version: '0.16', capabilities: ['getUserContext', 'sendAppInvitationToAllParticipants', 'onBreakoutRoomChange', 'createBreakoutRooms', 'configureBreakoutRooms', 'openBreakoutRooms', 'closeBreakoutRooms', 'getBreakoutRoomList', 'getMeetingUUID', 'getMeetingParticipants', 'assignParticipantToBreakoutRoom', 'openUrl', 'startCollaborate', 'endCollaborate', 'onCollaborateChange', 'expandApp', 'getRunningContext', 'getCollaborateContext', 'startCollaborateSidecar'] }).then(function (cfg) {
        // Zoom's mobile app closes the app whenever it moves someone between
        // rooms (measured December 10, 2026, iPad, Zoom 7.2.6); desktop keeps
        // it open. The breakout lines then say how to open it again.
        if (cfg && /mobile/i.test(String(cfg.product || ''))) { window.HSZoomMobile = true; document.body.classList.add('zoom-mobile'); }
        // What Zoom does not allow this app yet (config's unsupportedApis), so a
        // refusal can say which, rather than wait without a word.
        zoomOff = (cfg && cfg.unsupportedApis) || [];
        // A wrapper, never the SDK itself: Zoom's SDK answers any property as an
        // API, so resolving with it made the promise call Zoom's "then", which
        // never came back (measured in diagnostics, December 10, 2026).
        readyZ({ sdk: Z });
        // Collaborate keeps everyone's copy in the same session (ADDON-DESIGN.md,
        // "In Zoom", model rules 2 and 3): a copy that joins opens wide, so its
        // stage is large beside its panel; the panel's Main stage row reads it.
        var wide = function () { if (!window.HSZoomMobile) Z.expandApp({ action: 'expand' }).catch(function (e) { console.log('[room-page] expand refused: ' + (e && e.message)); }); };
        var stageChanged = function (on) { collaborating = on; window.dispatchEvent(new Event('hs-zoom-stage')); };
        // While Collaborate shares the leader's copy, learners outside it see
        // that copy; the leader's panel moves to Zoom's sidecar (a second copy
        // in the right panel) and the shared copy shows the stage alone (Ben,
        // December 10, 2026: "Stage only while shared"). Only once the sidecar
        // opens: without it the leader would lose their panel.
        // The copy that starts Collaborate is still the narrow right panel
        // when it starts, and Zoom then widens that same copy into the
        // meeting tab (measured December 10, 2026), so a copy that turns wide
        // while Collaborate runs asks then; the sidecar copy stays narrow.
        var asked = false, beating = 0;
        window.addEventListener('resize', function () { if (collaborating && !asked && window.innerWidth >= 640) shared(); });
        shared = function () {
          if (!zoomHost || window.HSZoomMobile || window.innerWidth < 640 || asked) return;
          asked = true;
          console.log('[room-page] asking for the sidecar');
          try { localStorage.setItem('hs-zoom-sidecar', named()); } catch (e) {}
          Promise.resolve().then(function () { return Z.startCollaborateSidecar(); }).then(function (r) {
            console.log('[room-page] sidecar: ' + JSON.stringify(r));
            document.body.classList.add('zoom-shared');
            var beat = function () { try { if (collaborating) localStorage.setItem('hs-zoom-sidecar', named()); else localStorage.removeItem('hs-zoom-sidecar'); } catch (e) {} };
            beat(); clearInterval(beating); beating = setInterval(beat, 20000);
          }, function (e) { asked = false; console.log('[room-page] sidecar refused: ' + (e && e.message)); });
        };
        try {
          Z.addEventListener('onCollaborateChange', function (e) {
            var a = e && e.action;
            console.log('[room-page] collaborate: ' + a);
            if (a === 'start' || a === 'join') { stageChanged(true); wide(); }
            else if (a === 'end' || a === 'leave') { stageChanged(false); document.body.classList.remove('zoom-shared'); asked = false; }
            else if (a === 'end-sidecar') document.body.classList.remove('zoom-shared');
          });
        } catch (e) {}
        if (cfg && cfg.runningContext === 'inCollaborate') { stageChanged(true); wide(); setTimeout(function () { shared(); }, 0); }
        // The copy Collaborate opens as the leader's meeting tab doesn't learn
        // from runningContext that Collaborate runs (measured December 10,
        // 2026: it said Stage: closed, and a second start timed out), so it asks.
        Promise.resolve().then(function () { return Z.getRunningContext(); }).then(function (r) { console.log('[room-page] running context: ' + JSON.stringify(r)); }, function (e) { console.log('[room-page] running context refused: ' + (e && e.message)); });
        Promise.resolve().then(function () { return Z.callZoomApi('getCollaborateContext'); }).then(function (c) {
          console.log('[room-page] collaborate context: ' + JSON.stringify(c));
          if (c && (c.isActiveCollaboration || c.collaborateId)) { stageChanged(true); shared(); }
        }, function (e) { console.log('[room-page] collaborate context refused: ' + JSON.stringify({ code: e && e.code, message: e && e.message })); });
        // Each person's app follows them into Zoom's breakout rooms
        // (ADDON-DESIGN.md, "In Zoom", rule 10): a room's own code from
        // Zoom's room id, and the meeting's code again on the way back.
        try {
          if (code.slice(0, 2) !== 'zz') sessionStorage.setItem('hs-zoom-main', code);
          Z.addEventListener('onBreakoutRoomChange', function (e) {
            var P = window.HSPlatform;
            var go = function (to) { if (to && to !== code) location.replace('/room/?' + to + '&in=zoom'); };
            // The event's breakoutRoomUUID is the room's meeting UUID, not the
            // breakoutRoomId the host's room list gives (measured December 10,
            // 2026); getMeetingUUID inside the room gives that same id.
            if (e && e.action === 'join' && P) Z.getMeetingUUID().then(function (u) { go(P.zoomBreakoutCode((u && u.breakoutRoomId) || e.breakoutRoomUUID)); }, function () { go(P.zoomBreakoutCode(e.breakoutRoomUUID)); });
            else if (e && e.action === 'leave') go(sessionStorage.getItem('hs-zoom-main'));
          });
        } catch (e) {}
        // When a leader makes this meeting a cohort's (Sessions I lead), every
        // copy opens into the cohort's panel, as the add-on's open room does
        // in Meet (a 15-second check).
        if (window.HUB) {
          var cohortCheck = function () {
            fetch(HUB.url + '/rest/v1/rpc/is_cohort_call', { method: 'POST', headers: { apikey: HUB.key, Authorization: 'Bearer ' + HUB.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ code: code }) })
              .then(function (r) { return r.ok ? r.json() : null; })
              .then(function (yes) { if (yes === true) location.replace('/addon/?in=zoom'); }, function () {});
          };
          cohortCheck(); setInterval(cohortCheck, 15000);
        }
        return Z.getUserContext();
      }).then(function (u) {
        if (!u || (u.role !== 'host' && u.role !== 'coHost')) return;
        zoomHost = true;
        if (collaborating) shared();
        // The leader's wide copy names its room while Collaborate runs, so
        // Zoom's sidecar (a new, narrow copy) finds it (see the top).
        setInterval(function () { try { if (collaborating && window.innerWidth >= 640) localStorage.setItem('hs-zoom-sidecar', named()); } catch (e) {} }, 15000);
        // Zoom's own breakout rooms for the host's Send to breakouts and End
        // breakouts (ADDON-DESIGN.md, "In Zoom", rule 10): each room's code
        // comes from Zoom's room id, as the following above makes it.
        window.HSZoom = Object.assign({ host: true }, window.HSZoomRooms(Z));
      }).catch(function (e) { failZ(e); });
    };
    sdk.onerror = function () { failZ(new Error('Zoom could not be reached')); };
    document.head.appendChild(sdk);
  }
  var root = document.querySelector('[data-addon]');
  // The panel first: it makes this browser's room key, which the stage in
  // the frame then reads, so the room counts one person and not two.
  root.querySelector('[data-state="open"]').hidden = false;
  // In a breakout room's call, the panel's word on the rooms' clock and the
  // call back reaches the stage in the frame through this page, since there
  // is no Meet here to carry it; a stage that loads later hears the last one.
  var f = document.createElement('iframe'), lastRoom = null;
  function toFrame() { if (lastRoom && f.contentWindow) try { f.contentWindow.postMessage(lastRoom, location.origin); } catch (e) {} }
  // In Zoom the leader's Main stage starts Collaborate, Zoom's way of bringing
  // every participant's copy into the same session (ADDON-DESIGN.md, "In
  // Zoom", model rule 2), and opens the leader's own copy wide; Close ends it.
  var shared = function () {};
  var zoomSide = inZoom ? {
    zoom: true, hostOnly: true, canDownload: true, collaborate: true,
    stageState: function () { return collaborating; },
    startActivity: function () {
      return zoomReady.then(function (w) { var Z = w.sdk;
        if (!zoomHost) throw new Error('In Zoom, the leader brings everyone in');
        if (collaborating) return { already: true };
        if (zoomOff.indexOf('startCollaborate') >= 0) throw new Error('Zoom does not allow this app to use Collaborate yet');
        return Promise.race([Z.startCollaborate({ shareScreen: true }), new Promise(function (_, no) { setTimeout(function () { no(new Error('Zoom gave no answer')); }, 15000); })])
          .then(function (r) {
            console.log('[room-page] collaborate started: ' + JSON.stringify(r));
            collaborating = true; window.dispatchEvent(new Event('hs-zoom-stage'));
            if (!window.HSZoomMobile) Z.expandApp({ action: 'expand' }).catch(function () {});
            shared();
            return r;
          }, function (e) {
            console.log('[room-page] collaborate refused: ' + JSON.stringify({ code: e && e.code, message: e && e.message }));
            // Already running (a copy that missed it): that is the stage up.
            return Promise.resolve(Z.callZoomApi('getCollaborateContext')).then(function (c) {
              // Zoom answers this with no stage up too (the host has not allowed it yet, or said no).
              if (!c || !(c.isActiveCollaboration || c.collaborateId)) throw e;
              collaborating = true; window.dispatchEvent(new Event('hs-zoom-stage')); shared(); return { already: true };
            }, function () { throw e; });
          });
      });
    },
    notifyMainStage: function () { return Promise.resolve(); },
    endActivity: function () { return zoomReady.then(function (w) { var Z = w.sdk; return Z.endCollaborate(); }).then(function () { collaborating = false; window.dispatchEvent(new Event('hs-zoom-stage')); }); }
  } : null;
  // In person, the attendee's page is one moment at a time (research/inroom
  // TOUCH-DESIGN.md; Ben, December 12, 2026): the stage takes the whole screen
  // for Draw together and is never a corner button, so the buttons that
  // moved it are not on this page at all.
  var momentNow = '';
  function moment(kind) {
    if (kind === momentNow) return;
    momentNow = kind;
    if (!stageMoment) return;
    stageMoment(kind === 'draw' || kind === 'model');
  }
  var stageMoment = null;
  if (inRoom) {
    ['[data-room-see]', '[data-room-size]'].forEach(function (q) { var n = document.querySelector(q); if (n) n.remove(); });
  }
  window.OpenRoom.mount({ root: root, code: code, side: zoomSide, stageHere: !inZoom, inRoom: inRoom, onMoment: inRoom ? moment : null, key: lead || undefined, pair: pair || undefined, name: '', toStage: function (k, data) {
    var m = R.toRoomPage(k, data);
    if (m) { lastRoom = m; toFrame(); }
  } });

  // In Zoom each copy holds its stage too: the CSS shows it beside the panel
  // when the copy is wide, and the panel alone in the narrow right panel.

  var box = document.querySelector('[data-room-stage]');
  f.addEventListener('load', toFrame);
  f.className = 'room-stage-frame';
  f.title = 'The main stage';
  // The stage's own stamp, bumped with addon-stage.js, so a browser that
  // kept an older stage page (Pages lets it for ten minutes) loads this one.
  f.src = '/addon/stage/?room=' + code + '&v=20261212t1';
  f.allow = 'fullscreen; clipboard-write';
  // In a room the stage is the projector's, so a phone holds none (one
  // connection each) until its person asks to see it here.
  var see = inRoom ? null : document.querySelector('[data-room-see]');
  function seeHere(on) {
    if (on) box.insertBefore(f, box.firstChild); else if (f.parentNode) f.parentNode.removeChild(f);
    page.classList.toggle('has-stage', on);
    if (see) { see.setAttribute('aria-pressed', String(on)); see.textContent = on ? 'Hide the stage' : 'See the stage here'; }
  }
  if (!inRoom) box.insertBefore(f, box.firstChild);
  else if (!see) {
    stageMoment = function (on) { page.classList.toggle('is-moment-stage', on); seeHere(on); };
    stageMoment(momentNow === 'draw' || momentNow === 'model');
  } else if (see) {
    see.hidden = false;
    seeHere(false);
    see.addEventListener('click', function () { seeHere(!f.parentNode); });
  }

  // A stage narrower than a laptop's is drawn at a small laptop's size and
  // scaled down whole, so a question and its choices keep their layout (at
  // a phone's own size the choices ran off the stage). Larger stage gives
  // it most of the screen at its own size.
  var W = 640, H = 360;
  function scale() {
    var w = box.clientWidth, small = w < W && !page.classList.contains('is-big') && !page.classList.contains('is-moment-stage');
    f.style.width = small ? W + 'px' : '';
    f.style.height = small ? H + 'px' : '';
    f.style.transform = small ? 'scale(' + (w / W) + ')' : '';
  }
  if (window.ResizeObserver) new ResizeObserver(scale).observe(box);
  scale();
  var size = document.querySelector('[data-room-size]');
  function setBig(big) {
    page.classList.toggle('is-big', big);
    if (size) { size.setAttribute('aria-pressed', String(big)); size.textContent = big ? 'Smaller stage' : 'Larger stage'; }
    scale();
  }
  // Drawing together or a website on the stage is used with one's hands, and a
  // video is watched (Video together), so
  // the stage grows for it on its own; a person's own choice wins until the
  // stage shows something else.
  var HANDS = ['roomdraw', 'page', 'video'], mode = '', grew = false, chose = false;
  if (size) size.addEventListener('click', function () { chose = true; grew = false; setBig(!page.classList.contains('is-big')); });
  window.addEventListener('message', function (e) {
    var d = e.data;
    if (e.source !== f.contentWindow || e.origin !== location.origin || !d || d.hsRoomPage !== 'mode') return;
    toFrame();
    if (inRoom) return;
    if (d.mode === mode) return;
    mode = d.mode;
    if (box.clientWidth >= W && !page.classList.contains('is-big')) return;
    var hands = HANDS.indexOf(mode) >= 0;
    if (hands && !chose && !page.classList.contains('is-big')) { grew = true; setBig(true); }
    else if (!hands && grew) { grew = false; setBig(false); }
    if (!hands) chose = false;
  });
})();
