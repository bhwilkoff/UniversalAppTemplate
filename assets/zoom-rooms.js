// Zoom's own breakout rooms, for the host (ADDON-DESIGN.md, "In Zoom", rules
// 10 and 11): the open room's Send to breakouts (room-page.js) and a cohort's
// Breakouts tool in the add-on (zoom-side.js) both use these. Each room's
// code comes from Zoom's room id (HSPlatform.zoomBreakoutCode).
(function (root) {
  root.HSZoomRooms = function (Z) {
    return {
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
              // By the participant id the person's own copy reported, else by name.
              var who = (pr.uuid && people.filter(function (x) { return x.participantUUID === pr.uuid; })[0]) || people.filter(function (x) { return norm(x.screenName) === norm(pr.name) && x.role !== 'host'; })[0];
              if (!who) { missed.push(pr.name); return; }
              return Z.assignParticipantToBreakoutRoom({ uuid: pr.room, participantUUID: who.participantUUID }).catch(function () { missed.push(pr.name); });
            });
          }, Promise.resolve()).then(function () { return missed; });
        });
      },
      open: function () { return Z.openBreakoutRooms(); },
      close: function () { return Z.closeBreakoutRooms(); }
    };
  };
})(typeof window !== 'undefined' ? window : this);
