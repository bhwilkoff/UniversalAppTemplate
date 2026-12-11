// The add-on's panel in a Zoom meeting (ADDON-DESIGN.md, "In Zoom", model).
// addon.js asks Meet's side panel client for five things; in Zoom this gives
// them: the meeting's room code (getMeetingInfo), Collaborate in place of
// Meet's activity (startActivity, endActivity: Zoom's way of bringing every
// participant's copy into the same session), and no main stage to message,
// because each copy holds its own stage (the add-on's stage in the panel,
// laid out large beside the panel when the copy is wide). Anywhere without
// in=zoom in the address this does nothing, so Meet's add-on is untouched.
(function (root) {
  if (!/[?&]in=zoom(&|$)/.test(location.search)) return;
  var ready = null, collaborating = false, mobile = false, participant = null;
  function load() {
    if (ready) return ready;
    ready = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = 'https://appssdk.zoom.us/sdk.min.js';
      s.onerror = function () { reject(new Error('Zoom could not be reached')); };
      s.onload = function () {
        var Z = root.zoomSdk;
        if (!Z) return reject(new Error('Open this inside Zoom'));
        Z.config({ version: '0.16', capabilities: ['getRunningContext', 'getMeetingUUID', 'getMeetingContext', 'getUserContext', 'startCollaborate', 'joinCollaborate', 'endCollaborate', 'leaveCollaborate', 'onCollaborateChange', 'expandApp', 'openUrl', 'sendAppInvitationToAllParticipants', 'onBreakoutRoomChange', 'createBreakoutRooms', 'configureBreakoutRooms', 'getBreakoutRoomList', 'getMeetingParticipants', 'assignParticipantToBreakoutRoom', 'openBreakoutRooms', 'closeBreakoutRooms', 'getCollaborateContext', 'startCollaborateSidecar', 'endCollaborateSidecar'] }).then(function (cfg) {
          mobile = /mobile/i.test(String((cfg && cfg.product) || ''));
          if (mobile) { root.HSZoomMobile = true; document.documentElement.classList.add('zoom-mobile'); }
          document.documentElement.classList.add('in-zoom');
          // The page's title is Zoom's tab name for this copy; it names Meet elsewhere.
          document.title = 'Human Shaped';
          var wide = function () { if (!mobile) Z.expandApp({ action: 'expand' }).catch(function () {}); };
          var changed = function (on) { collaborating = on; if (!on) document.documentElement.classList.remove('zoom-shared'); root.dispatchEvent(new Event('hs-zoom-stage')); };
          // Shared, the leader's copy shows the stage alone and the panel moves
          // to Zoom's sidecar (Ben, December 10, 2026: "Stage only while
          // shared"); only once the sidecar opens, or the leader loses the panel.
          var host = false;
          var asked = false;
          // The copy that starts Collaborate turns wide afterward (Zoom moves it
          // into the meeting tab), so it asks for the sidecar when it does.
          root.addEventListener('resize', function () { if (collaborating && !asked && root.innerWidth >= 640) shared(); });
          var shared = function () {
            if (!host || mobile || root.innerWidth < 640 || asked) return;
            asked = true;
            var beat = function () { try { if (collaborating && myCode && root.innerWidth >= 640) localStorage.setItem('hs-zoom-sidecar', JSON.stringify({ code: myCode, at: Date.now() })); } catch (e) {} };
            beat(); setInterval(beat, 15000);
            Promise.resolve().then(function () { return Z.startCollaborateSidecar(); }).then(function () {
              document.documentElement.classList.add('zoom-shared');
            }, function (e) { asked = false; console.log('[zoom-side] sidecar refused: ' + (e && e.message)); });
          };
          try {
            Z.addEventListener('onCollaborateChange', function (e) {
              var a = e && e.action;
              if (a === 'start' || a === 'join') { changed(true); wide(); } else if (a === 'end' || a === 'leave') changed(false);
              else if (a === 'end-sidecar') document.documentElement.classList.remove('zoom-shared');
            });
          } catch (e) {}
          if (cfg && cfg.runningContext === 'inCollaborate') { changed(true); wide(); }
          // Zoom's own breakout rooms: in a room the copy is that room's card
          // (the room page under the room's code, ADDON-DESIGN.md, breakouts
          // rule 13), and back in the meeting the cohort's panel again.
          try {
            var P = root.HSPlatform;
            Z.addEventListener('onBreakoutRoomChange', function (e) {
              if (!P || !e) return;
              if (e.action === 'join') Z.getMeetingUUID().then(function (u) { return (u && u.breakoutRoomId) || e.breakoutRoomUUID; }, function () { return e.breakoutRoomUUID; })
                .then(function (id) { var c = P.zoomBreakoutCode(id); if (c) location.replace('/room/?' + c + '&in=zoom'); });
            });
          } catch (e) {}
          // The host's (or co-host's) Zoom rooms, for the cohort's Breakouts.
          Promise.resolve(Z.getUserContext()).then(function (u) {
            // This person's Zoom participant id, which the leader's Breakouts
            // move them by (a name in the cohort and a name in Zoom differ:
            // measured December 10, 2026, "A guest" vs "iPad learner").
            if (u && u.participantUUID) { participant = u.participantUUID; root.dispatchEvent(new Event('hs-zoom-participant')); }
            if (u && (u.role === 'host' || u.role === 'coHost')) { host = true; if (root.HSZoomRooms) root.HSZoom = Object.assign({ host: true }, root.HSZoomRooms(Z)); }
            // runningContext doesn't say Collaborate runs in the copy it opens
            // (measured December 10, 2026), so the copy asks.
            return Z.callZoomApi('getCollaborateContext').then(function (c) { if (c && (c.isActiveCollaboration || c.collaborateId)) { changed(true); shared(); } });
          }).catch(function () {});
          // A wrapper, never the SDK itself: resolving with zoomSdk makes the
          // promise call Zoom's "then", which never returns (tick 39).
          resolve({ sdk: Z, cfg: cfg, wide: wide, changed: changed, shared: function () { shared(); } });
        }, reject);
      };
      document.head.appendChild(s);
    });
    return ready;
  }
  // The leader's room as the leader's wide copy names it while Collaborate
  // runs (room-page.js does the same): Zoom's sidecar is refused the
  // meeting's UUID, so it would otherwise name another room.
  function leadersRoom() {
    try { var l = JSON.parse(localStorage.getItem('hs-zoom-sidecar') || 'null'); return l && l.code && Date.now() - l.at < 60000 ? l.code : null; } catch (e) { return null; }
  }
  var myCode = null;
  function code(Z) {
    var P = root.HSPlatform;
    return Promise.resolve(Z.getMeetingUUID()).then(function (u) {
      if (u && u.breakoutRoomId) return P.zoomBreakoutCode(u.breakoutRoomId);
      return P.zoomMeetingCode(u && (u.parentUUID || u.meetingUUID)) || leadersRoom();
    }, function () { return leadersRoom(); }).then(function (c) { myCode = c; return c; });
  }
  function diag(c) {
    if (!c) return;
    // The add-on page may load diag.js itself; it still needs this copy's room
    // (measured December 10, 2026: a guest's copy never logged).
    if (root.HSDiag) { root.HSDiag.code(c); return; }
    var d = document.createElement('script'); d.src = '/assets/diag.js?v=20261130j';
    d.onload = function () { if (root.HSDiag) root.HSDiag.code(c); };
    document.head.appendChild(d);
  }
  root.HSZoomSide = {
    active: true,
    collaborating: function () { return collaborating; },
    participant: function () { return participant; },
    // The side client addon.js uses, in place of Meet's createSidePanelClient.
    create: function () {
      return load().then(function (w) {
        var Z = w.sdk;
        return {
          zoom: true,
          getMeetingInfo: function () { return code(Z).then(function (c) { diag(c); return { meetingCode: c }; }); },
          on: function () {},
          notifyMainStage: function () { return Promise.resolve(); },
          // Zoom's own invitation to open this app, sent to everyone in the meeting (host).
          invite: function () { return Z.sendAppInvitationToAllParticipants(); },
          startActivity: function () {
            if (collaborating) return Promise.resolve({ already: true });
            return Z.startCollaborate({ shareScreen: true }).then(function (r) { w.changed(true); w.wide(); w.shared(); return r; }, function (e) {
              // Already running, in a copy that missed it: that is the stage up.
              return Promise.resolve(Z.callZoomApi('getCollaborateContext')).then(function (c) { if (!c) throw e; w.changed(true); w.shared(); return { already: true }; }, function () { throw e; });
            });
          },
          endActivity: function () { return Z.endCollaborate().then(function () { w.changed(false); }); }
        };
      });
    }
  };
})(typeof window !== 'undefined' ? window : this);
