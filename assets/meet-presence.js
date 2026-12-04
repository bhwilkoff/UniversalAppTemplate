// Who is in each breakout room's Meet call, read from Meet's own list in the
// leader's panel while rooms run (ADDON-DESIGN.md, breakouts rule 16; Ben,
// December 4, 2026: "As long as it doesn't cost us anything, knowing who is
// in the call but hasn't opened the add-on yet is valuable information").
// The token is the one the panel already holds for making the rooms' calls
// (meetings.space.created), which reads only calls this app made. No server,
// no Pub/Sub: two free reads per room every twenty seconds. Any failure, or
// no token, leaves the room's reading empty, and the panel falls back to who
// has Human Shaped open, without a word.
//
//   MeetPresence.start({ db, cohort, groups(), running(), token(), onChange() })
//     -> { wake(), readings(), google() }
//   readings(): { roomId: [{ googleId, name, kind }] } for rooms read, or null
//   google():   { googleId: memberId | null }, from google_people()
(function () {
  var R = window.RoomsViewLib;
  if (!R) return;

  function get(url, token) {
    return fetch(url, { headers: { Authorization: 'Bearer ' + token } }).then(function (r) {
      if (!r.ok) { var e = new Error('Meet answered ' + r.status); e.status = r.status; throw e; }
      return r.json();
    });
  }

  function start(o) {
    var timer = null, failures = 0, stopped = false, readings = null, google = {}, launch = null, busy = false;
    function rooms() { return (o.groups() || []).filter(function (g) { return g.breakout && !g.ended_at && R.meetCode(g.meet_url); }); }
    function readRoom(g, token) {
      return get(R.recordsUrl(R.meetCode(g.meet_url)), token).then(function (b) {
        var rec = R.liveRecord(b);
        // No record is not "nobody here": Meet shows only calls this app
        // created, so a saved link's room (or one not yet joined) has no
        // reading and the panel keeps the add-on's own presence (real call,
        // December 4, 2026: a guest in a saved-link room read as absent).
        return rec ? get(R.participantsUrl(rec), token).then(R.inCall) : undefined;
      });
    }
    // Google accounts tied to members of this cohort, asked once each.
    function match(next) {
      var ask = R.unknownIds(next, google).slice(0, 300);
      if (!ask.length || !o.db) return Promise.resolve();
      return o.db.rpc('google_people', { c: o.cohort.id, ids: ask }).then(function (r) {
        ask.forEach(function (id) { google[id] = null; });
        if (!r.error) (r.data || []).forEach(function (row) { if (row && row.google_id) google[row.google_id] = row.user_id || null; });
      }, function () { ask.forEach(function (id) { google[id] = null; }); });
    }
    function schedule() {
      clearTimeout(timer); timer = null;
      var ms = R.nextPoll({ running: o.running(), token: o.token(), stopped: stopped, failures: failures });
      if (ms == null) {
        if (readings) { readings = null; o.onChange(); }
        // A token that arrives later (Google's window answered after the
        // launch) is noticed on the next beat; looking costs no request.
        if (o.running() && !stopped) timer = setTimeout(tick, R.POLL_MS);
        return;
      }
      timer = setTimeout(tick, ms);
    }
    function tick() {
      timer = null;
      var token = o.token(), list = rooms();
      if (!o.running() || !token || stopped || busy || !list.length) { schedule(); return; }
      busy = true;
      var next = {}, failed = false;
      Promise.all(list.map(function (g) {
        return readRoom(g, token).then(function (people) { if (people !== undefined) next[g.id] = people; else if (readings) delete readings[g.id]; }, function (e) {
          failed = true;
          if (R.afterError(e && e.status) === 'stop') stopped = true;
        });
      })).then(function () {
        failures = failed ? failures + 1 : 0;
        if (stopped) { readings = null; return; }
        // A room that could not be read this time keeps its last reading.
        Object.keys(readings || {}).forEach(function (k) { if (!(k in next) && list.some(function (g) { return g.id === k; })) next[k] = readings[k]; });
        return match(next).then(function () { readings = next; });
      }).then(function () { busy = false; o.onChange(); schedule(); }, function () { busy = false; schedule(); });
    }
    // Called whenever the rooms change: a new launch starts fresh, so one
    // refusal never outlives the rooms it was about.
    function wake(key) {
      if (key !== undefined && key !== launch) { launch = key; stopped = false; failures = 0; readings = null; }
      // Rooms that arrive after the signal (read a moment later) are read at
      // once rather than on the next beat, unless reads are failing.
      if (timer && readings == null && !failures) { clearTimeout(timer); timer = null; }
      if (!timer && !busy) { if (o.running() && o.token() && !stopped) tick(); else schedule(); }
    }
    return { wake: wake, readings: function () { return readings; }, google: function () { return google; } };
  }
  window.MeetPresence = { start: start };
})();
