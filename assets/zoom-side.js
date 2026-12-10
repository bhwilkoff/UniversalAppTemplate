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
  var ready = null, collaborating = false, mobile = false;
  function load() {
    if (ready) return ready;
    ready = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = 'https://appssdk.zoom.us/sdk.min.js';
      s.onerror = function () { reject(new Error('Zoom could not be reached')); };
      s.onload = function () {
        var Z = root.zoomSdk;
        if (!Z) return reject(new Error('Open this inside Zoom'));
        Z.config({ version: '0.16', capabilities: ['getRunningContext', 'getMeetingUUID', 'getMeetingContext', 'getUserContext', 'startCollaborate', 'joinCollaborate', 'endCollaborate', 'leaveCollaborate', 'onCollaborateChange', 'expandApp', 'openUrl', 'sendAppInvitationToAllParticipants', 'onBreakoutRoomChange', 'createBreakoutRooms', 'configureBreakoutRooms', 'getBreakoutRoomList', 'getMeetingParticipants', 'assignParticipantToBreakoutRoom', 'openBreakoutRooms', 'closeBreakoutRooms'] }).then(function (cfg) {
          mobile = /mobile/i.test(String((cfg && cfg.product) || ''));
          if (mobile) { root.HSZoomMobile = true; document.documentElement.classList.add('zoom-mobile'); }
          document.documentElement.classList.add('in-zoom');
          var wide = function () { if (!mobile) Z.expandApp({ action: 'expand' }).catch(function () {}); };
          var changed = function (on) { collaborating = on; root.dispatchEvent(new Event('hs-zoom-stage')); };
          try {
            Z.addEventListener('onCollaborateChange', function (e) {
              var a = e && e.action;
              if (a === 'start' || a === 'join') { changed(true); wide(); } else if (a === 'end' || a === 'leave') changed(false);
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
            if (u && (u.role === 'host' || u.role === 'coHost') && root.HSZoomRooms) root.HSZoom = Object.assign({ host: true }, root.HSZoomRooms(Z));
          }).catch(function () {});
          // A wrapper, never the SDK itself: resolving with zoomSdk makes the
          // promise call Zoom's "then", which never returns (tick 39).
          resolve({ sdk: Z, cfg: cfg, wide: wide, changed: changed });
        }, reject);
      };
      document.head.appendChild(s);
    });
    return ready;
  }
  function code(Z) {
    var P = root.HSPlatform;
    return Promise.resolve(Z.getMeetingUUID()).then(function (u) {
      if (u && u.breakoutRoomId) return P.zoomBreakoutCode(u.breakoutRoomId);
      return P.zoomMeetingCode(u && (u.parentUUID || u.meetingUUID));
    });
  }
  root.HSZoomSide = {
    active: true,
    collaborating: function () { return collaborating; },
    // The side client addon.js uses, in place of Meet's createSidePanelClient.
    create: function () {
      return load().then(function (w) {
        var Z = w.sdk;
        return {
          zoom: true,
          getMeetingInfo: function () { return code(Z).then(function (c) { return { meetingCode: c }; }); },
          on: function () {},
          notifyMainStage: function () { return Promise.resolve(); },
          startActivity: function () {
            return Z.startCollaborate({ shareScreen: true }).then(function (r) { w.changed(true); w.wide(); return r; });
          },
          endActivity: function () { return Z.endCollaborate().then(function () { w.changed(false); }); }
        };
      });
    }
  };
})(typeof window !== 'undefined' ? window : this);
