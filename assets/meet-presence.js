// Who is in each breakout room's Meet call, read from Meet's own list in the
// leader's panel while rooms run (ADDON-DESIGN.md, breakouts rule 16; Ben,
// December 4, 2026: "As long as it doesn't cost us anything, knowing who is
// in the call but hasn't opened the add-on yet is valuable information").
// The token is the one the panel already holds for making the rooms' calls
// (meetings.space.created), which reads only calls this app made, and every
// read goes through MyDrive.meetGet. No server, no Pub/Sub: two free reads
// per room every twenty seconds, plus each participant's joins only when its
// first join or last leave changed (Who came, from Meet's own records; E3, C4).
// A room whose call ended is read every two minutes; 401, 403, or 404 stops
// every read for that launch, and refused() says so for the panel's one line.
//
//   MeetPresence.start({ db, cohort, groups(), running(), token(), launchedAt()?, onChange() })
//     -> { wake(), readings(), google(), attendance(), refused() }
//   readings():   { roomId: [{ googleId, name, kind }] } for rooms read, or null
//   google():     { googleId: memberId | null }, from google_people()
//   attendance(): { roomId: MeetAttendance.people() } for rooms read, or null
(function () {
  var R = window.RoomsViewLib;
  if (!R) return;

  var MA = window.MeetAttendance;
  function get(url, token) { return window.MyDrive.meetGet(token, url); }

  function start(o) {
    var timer = null, failures = 0, stopped = false, readings = null, google = {}, launch = null, busy = false;
    var attendance = null, joins = {}, ended = {}, readAt = {}, launchAt = Date.now();
    function rooms() {
      var now = Date.now();
      return (o.groups() || []).filter(function (g) { return g.breakout && !g.ended_at && R.meetCode(g.meet_url) && !(ended[g.id] && now - (readAt[g.id] || 0) < R.MOST_MS); });
    }
    function since() { var t = o.launchedAt ? Number(o.launchedAt()) : NaN; return (isFinite(t) && t > 0 ? t : launchAt) - 60000; }
    // The room's conferences since the launch: the live one gives who is in
    // the call; all of them give each person's joins.
    function readRoom(g, token) {
      readAt[g.id] = Date.now();
      return get(MA ? MA.recordsForCodeUrl(R.meetCode(g.meet_url)) : R.recordsUrl(R.meetCode(g.meet_url)), token).then(function (b) {
        var live = R.liveRecord(b), recs = MA ? MA.recordsDuring(b, since()).slice(0, 3) : live ? [live] : [];
        // No record is not "nobody here": Meet shows only calls this app
        // created, so a saved link's room (or one not yet joined) has no
        // reading and the panel keeps the add-on's own presence (real call,
        // December 4, 2026: a guest in a saved-link room read as absent).
        if (!recs.length) return undefined;
        ended[g.id] = !live;
        return Promise.all(recs.map(function (rec) { return get(MA ? MA.allParticipantsUrl(rec) : R.participantsUrl(rec), token).then(function (body) { return { rec: rec, body: body }; }); })).then(function (bodies) {
          var all = { participants: [] }, inNow = [];
          bodies.forEach(function (x) {
            all.participants = all.participants.concat((x.body && x.body.participants) || []);
            if (x.rec === live) inNow = R.inCall(x.body);
          });
          if (!MA) return { people: inNow, came: null };
          var need = MA.needSessions(all, joins).slice(0, 30);
          return Promise.all(need.map(function (name) { return get(MA.sessionsUrl(name), token).then(function (sb) { MA.keepSessions(joins, all, name, sb); }); })).then(function () {
            return { people: inNow, came: MA.people(all, joins) };
          });
        });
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
        if (readings) { readings = null; attendance = null; o.onChange(); }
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
      var next = {}, came = {}, failed = false;
      Promise.all(list.map(function (g) {
        return readRoom(g, token).then(function (r) {
          if (r !== undefined) { next[g.id] = r.people; if (r.came) came[g.id] = r.came; }
          else if (readings) delete readings[g.id];
        }, function (e) {
          failed = true;
          if ((MA ? MA.afterError(e && e.status) : R.afterError(e && e.status)) === 'stop') stopped = true;
        });
      })).then(function () {
        failures = failed ? failures + 1 : 0;
        if (stopped) { readings = null; attendance = null; return; }
        // A room that could not be read this time keeps its last reading.
        Object.keys(readings || {}).forEach(function (k) { if (!(k in next) && (list.some(function (g) { return g.id === k; }) || ended[k])) next[k] = readings[k]; });
        Object.keys(attendance || {}).forEach(function (k) { if (!(k in came) && (list.some(function (g) { return g.id === k; }) || ended[k])) came[k] = attendance[k]; });
        // Everyone who came is tied, not only who is in the call now.
        return match(Object.assign({}, next, came)).then(function () { readings = next; attendance = came; });
      }).then(function () { busy = false; o.onChange(); schedule(); }, function () { busy = false; schedule(); });
    }
    // Called whenever the rooms change: a new launch starts fresh, so one
    // refusal never outlives the rooms it was about.
    function wake(key) {
      if (key !== undefined && key !== launch) { launch = key; stopped = false; failures = 0; readings = null; attendance = null; joins = {}; ended = {}; readAt = {}; launchAt = Date.now(); }
      // Rooms that arrive after the signal (read a moment later) are read at
      // once rather than on the next beat, unless reads are failing.
      if (timer && readings == null && !failures) { clearTimeout(timer); timer = null; }
      if (!timer && !busy) { if (o.running() && o.token() && !stopped) tick(); else schedule(); }
    }
    return { wake: wake, readings: function () { return readings; }, google: function () { return google; }, attendance: function () { return attendance; }, refused: function () { return stopped; } };
  }
  window.MeetPresence = { start: start };
})();
