// An open room's own page, /room/?abc-defg-hij (ADDON-DESIGN.md, "Open rooms").
// Meet's phone apps run no web add-on (measured November 28, 2026: Android
// runs only add-ons built as Android apps, iOS none), so a person on a phone
// opens this beside the call: the main stage in a frame and the side panel
// under it, one person in the room. With no code, it asks for the call's.
(function () {
  var R = window.RoomLib;
  var code = R.codeOfSearch(location.search);
  var ask = document.querySelector('[data-room-ask]');
  var page = document.querySelector('[data-room-page]');

  if (!code) {
    ask.hidden = false;
    var form = document.querySelector('[data-room-ask-form]'), err = document.querySelector('[data-room-ask-error]');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var c = R.typed(form.code.value);
      err.hidden = !!c;
      if (c) location.assign('/room/?' + c);
    });
    return;
  }

  page.hidden = false;
  // In a Zoom meeting's app (ADDON-DESIGN.md, "In Zoom"): browser guests have
  // no Zoom Apps, so whoever is in the app can copy the room's own address
  // to share in the meeting's chat.
  var inZoom = /[?&]in=zoom(&|$)/.test(location.search), bar = null;
  if (inZoom) {
    document.body.classList.add('in-zoom');
    // The bar sits at the top of the panel at every width: as loose children
    // of the page's two-column grid the buttons took cells of their own and
    // squashed the stage (measured December 10, 2026, popped out wide).
    bar = document.createElement('div');
    bar.className = 'room-zoom-bar';
    var share = document.createElement('button');
    share.type = 'button'; share.className = 'room-stage-size room-share-link';
    share.textContent = 'Copy link for browser guests';
    share.addEventListener('click', function () {
      var url = 'https://humanshaped.org/room/?' + code + '&from=zoom';
      var done = function () { share.textContent = 'Link copied'; setTimeout(function () { share.textContent = 'Copy link for browser guests'; }, 2500); };
      // Zoom's in-meeting browser refuses navigator.clipboard (measured
      // December 10, 2026), so the older copy command is tried next, and if
      // that fails too the link sits selected in a box for Cmd+C.
      var legacy = function () {
        var box = document.createElement('input');
        box.value = url; box.readOnly = true; box.className = 'room-share-box'; box.setAttribute('aria-label', 'Link for browser guests');
        share.insertAdjacentElement('afterend', box);
        box.select();
        var ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
        if (ok) { box.remove(); done(); } else { share.hidden = true; box.focus(); box.select(); }
      };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, legacy);
      else legacy();
    });
    bar.appendChild(share);
    // The host invites everyone in the meeting to open the app (Zoom's own
    // invitation; ADDON-DESIGN.md, "In Zoom", rule 9). Only Zoom's SDK can
    // send it, so this page asks Zoom itself.
    var sdk = document.createElement('script');
    sdk.src = 'https://appssdk.zoom.us/sdk.min.js';
    sdk.onload = function () {
      var Z = window.zoomSdk;
      if (!Z) return;
      Z.config({ version: '0.16', capabilities: ['getUserContext', 'sendAppInvitationToAllParticipants', 'onBreakoutRoomChange', 'createBreakoutRooms', 'configureBreakoutRooms', 'openBreakoutRooms', 'closeBreakoutRooms', 'getBreakoutRoomList', 'getMeetingUUID', 'getMeetingParticipants', 'assignParticipantToBreakoutRoom', 'openUrl', 'runRenderingContext', 'closeRenderingContext', 'drawParticipant', 'clearParticipant', 'drawWebView', 'clearWebView', 'connect', 'postMessage', 'onMessage', 'onConnect', 'onRenderedAppOpened'] }).then(function (cfg) {
        // Zoom's mobile app closes the app whenever it moves someone between
        // rooms (measured December 10, 2026, iPad, Zoom 7.2.6); desktop keeps
        // it open. The breakout lines then say how to open it again.
        if (cfg && /mobile/i.test(String(cfg.product || ''))) { window.HSZoomMobile = true; document.body.classList.add('zoom-mobile'); }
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
        return Z.getUserContext();
      }).then(function (u) {
        if (!u || (u.role !== 'host' && u.role !== 'coHost')) return;
        // Zoom's own breakout rooms for the host's Send to breakouts and End
        // breakouts (ADDON-DESIGN.md, "In Zoom", rule 10): each room's code
        // comes from Zoom's room id, as the following above makes it.
        window.HSZoom = {
          host: true,
          // Make the rooms, assigned by hand, not yet open: the panel assigns
          // each group's people by name, then opens them (ADDON-DESIGN.md,
          // "In Zoom", rule 11).
          breakouts: function (n) {
            var P = window.HSPlatform;
            return Z.createBreakoutRooms({ numberOfRooms: Math.max(1, Math.min(50, n || 1)), assign: 'manually' })
              .then(function () { return Z.configureBreakoutRooms({ automaticallyMoveParticipantsIntoRooms: true, allowParticipantsReturnToMainSession: true, countDown: 60 }).catch(function () {}); })
              .then(function () { return Z.getBreakoutRoomList(); })
              .then(function (r) { var rooms = (r && r.rooms) || []; return { ids: rooms.map(function (x) { return x.breakoutRoomId; }), codes: rooms.map(function (x) { return P.zoomBreakoutCode(x.breakoutRoomId); }).filter(Boolean) }; });
          },
          // pairs: [{ room: breakoutRoomId, name }]; a name matches Zoom's
          // screen name, ignoring case and spaces at the ends. Returns the
          // names Zoom had no one for.
          assign: function (pairs) {
            var norm = function (x) { return String(x || '').trim().toLowerCase(); };
            return Z.getMeetingParticipants().then(function (r) {
              var people = (r && r.participants) || [], missed = [];
              return pairs.reduce(function (p, pr) {
                return p.then(function () {
                  var who = people.filter(function (x) { return norm(x.screenName) === norm(pr.name) && x.role !== 'host'; })[0];
                  if (!who) { missed.push(pr.name); return; }
                  return Z.assignParticipantToBreakoutRoom({ uuid: pr.room, participantUUID: who.participantUUID }).catch(function () { missed.push(pr.name); });
                });
              }, Promise.resolve()).then(function () { return missed; });
            });
          },
          open: function () { return Z.openBreakoutRooms(); },
          close: function () { return Z.closeBreakoutRooms(); }
        };
        var invite = document.createElement('button');
        invite.type = 'button'; invite.className = 'room-stage-size room-share-link';
        invite.textContent = 'Invite everyone to open this';
        invite.addEventListener('click', function () {
          invite.disabled = true;
          Z.sendAppInvitationToAllParticipants().then(function () { invite.textContent = 'Invitation sent'; }, function (e) {
            invite.textContent = 'Zoom did not send it: ' + ((e && e.message) || 'refused');
          }).then(function () { setTimeout(function () { invite.disabled = false; invite.textContent = 'Invite everyone to open this'; }, 4000); });
        });
        bar.insertBefore(invite, share);
        // The stage on everyone's screen (Z15c; ADDON-DESIGN.md, "In Zoom",
        // rule 14): Zoom's Immersive mode makes the app the meeting's canvas,
        // the nearest thing to Meet's main stage. Only the host can start it.
        var big = document.createElement('button');
        big.type = 'button'; big.className = 'room-stage-size room-share-link';
        big.textContent = 'Put the stage on everyone’s screen';
        big.addEventListener('click', function () {
          big.disabled = true;
          Z.runRenderingContext({ view: 'immersive' }).then(function () { big.textContent = 'The stage is on everyone’s screen'; }, function (e) {
            big.disabled = false;
            big.textContent = 'Zoom did not put it up: ' + ((e && e.message) || 'refused');
            console.log('[room-page] immersive refused: ' + (e && (e.code || '') + ' ' + (e.message || '')));
          });
        });
        bar.insertBefore(big, invite);
      }).catch(function () {});
    };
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
  window.OpenRoom.mount({ root: root, code: code, side: null, stageHere: true, name: '', toStage: function (k, data) {
    var m = R.toRoomPage(k, data);
    if (m) { lastRoom = m; toFrame(); }
  } });

  if (bar) root.insertBefore(bar, root.firstChild);

  var box = document.querySelector('[data-room-stage]');
  f.addEventListener('load', toFrame);
  f.className = 'room-stage-frame';
  f.title = 'The main stage';
  // The stage's own stamp, bumped with addon-stage.js, so a browser that
  // kept an older stage page (Pages lets it for ten minutes) loads this one.
  f.src = '/addon/stage/?room=' + code + '&v=20261204so';
  f.allow = 'fullscreen; clipboard-write';
  box.insertBefore(f, box.firstChild);

  // A stage narrower than a laptop's is drawn at a small laptop's size and
  // scaled down whole, so a question and its choices keep their layout (at
  // a phone's own size the choices ran off the stage). Larger stage gives
  // it most of the screen at its own size.
  var W = 640, H = 360;
  function scale() {
    var w = box.clientWidth, small = w < W && !page.classList.contains('is-big');
    f.style.width = small ? W + 'px' : '';
    f.style.height = small ? H + 'px' : '';
    f.style.transform = small ? 'scale(' + (w / W) + ')' : '';
  }
  if (window.ResizeObserver) new ResizeObserver(scale).observe(box);
  scale();
  var size = document.querySelector('[data-room-size]');
  function setBig(big) {
    page.classList.toggle('is-big', big);
    size.setAttribute('aria-pressed', String(big));
    size.textContent = big ? 'Smaller stage' : 'Larger stage';
    scale();
  }
  // Drawing together or a website on the stage is used with one's hands, and a
  // video is watched (Video together), so
  // the stage grows for it on its own; a person's own choice wins until the
  // stage shows something else.
  var HANDS = ['roomdraw', 'page', 'video'], mode = '', grew = false, chose = false;
  size.addEventListener('click', function () { chose = true; grew = false; setBig(!page.classList.contains('is-big')); });
  window.addEventListener('message', function (e) {
    var d = e.data;
    if (e.source !== f.contentWindow || e.origin !== location.origin || !d || d.hsRoomPage !== 'mode') return;
    toFrame();
    if (d.mode === mode) return;
    mode = d.mode;
    if (box.clientWidth >= W && !page.classList.contains('is-big')) return;
    var hands = HANDS.indexOf(mode) >= 0;
    if (hands && !chose && !page.classList.contains('is-big')) { grew = true; setBig(true); }
    else if (!hands && grew) { grew = false; setBig(false); }
    if (!hands) chose = false;
  });
})();
