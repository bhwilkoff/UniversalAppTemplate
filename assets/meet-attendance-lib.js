// Who came, from Meet's own records, for calls this app made (ADDON-DESIGN.md,
// "Who came, from Meet's own records"; E3 and C4). Pure: the leader's panel
// reads through MyDrive.meetGet and hands the bodies here. Each participant's
// joins (participantSessions) are read again only when its first join or last
// leave changed, so a quiet call costs no more than before. Never talk time,
// never a microphone or camera, never a call this app did not make.
(function (root) {
  var API = 'https://meet.googleapis.com/v2/';
  var RECORD = /^conferenceRecords\/[A-Za-z0-9_-]{1,200}$/;
  var PART = /^conferenceRecords\/[A-Za-z0-9_-]{1,200}\/participants\/[A-Za-z0-9_-]{1,200}$/;
  var MIN = 60000, LATE_MS = 2 * MIN, RECENT_MS = 10 * MIN;
  var QUIET = 'Meet shares who came only for calls Human Shaped made.';

  function cut(t, n) { t = String(t == null ? '' : t).replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; }
  function ms(t) { var v = Date.parse(t || ''); return isFinite(v) ? v : null; }

  function allParticipantsUrl(record) { return RECORD.test(record || '') ? API + record + '/participants?pageSize=100' : null; }
  function sessionsUrl(participant) { return PART.test(participant || '') ? API + participant + '/participantSessions?pageSize=100' : null; }
  function recordsForCodeUrl(code) {
    if (!/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(code || '')) return null;
    return API + 'conferenceRecords?pageSize=10&filter=' + encodeURIComponent('space.meeting_code = "' + code + '"');
  }
  // A call this app did not make, or an account that cannot read: stop, quietly.
  function afterError(status) { return status === 401 || status === 403 || status === 404 ? 'stop' : 'later'; }

  function list(body) { return body && Array.isArray(body.participants) ? body.participants.filter(function (p) { return p && PART.test(p.name || ''); }) : []; }
  function sig(p) { return (p.earliestStartTime || '') + '|' + (p.latestEndTime || ''); }
  function needSessions(body, cache) {
    return list(body).filter(function (p) { var c = cache[p.name]; return !c || c.sig !== sig(p); }).map(function (p) { return p.name; });
  }
  function spansOf(body) {
    var l = body && Array.isArray(body.participantSessions) ? body.participantSessions : [];
    return l.map(function (s) { return [ms(s && s.startTime), ms(s && s.endTime)]; }).filter(function (s) { return s[0] != null; }).sort(function (a, b) { return a[0] - b[0]; });
  }
  function keepSessions(cache, body, name, sessions) {
    var p = list(body).filter(function (x) { return x.name === name; })[0];
    if (p) cache[name] = { sig: sig(p), spans: spansOf(sessions) };
  }

  // Meet's participants as people, each with every join as [start, end|null].
  function people(body, cache) {
    var out = [], byG = {};
    list(body).forEach(function (p) {
      var u = p.signedinUser, who = u || p.anonymousUser || p.phoneUser || {};
      var m = u && /^users\/([A-Za-z0-9_-]{1,100})$/.exec(u.user || '');
      var gid = m ? m[1] : null, c = cache && cache[p.name];
      var spans = c && c.spans.length ? c.spans.map(function (s) { return s.slice(); }) : [[ms(p.earliestStartTime), ms(p.latestEndTime)]].filter(function (s) { return s[0] != null; });
      if (gid && byG[gid]) { byG[gid].spans = byG[gid].spans.concat(spans).sort(function (a, b) { return a[0] - b[0]; }); return; }
      var person = { googleId: gid, name: cut(who.displayName || (p.phoneUser ? 'Someone on a phone' : 'Someone'), 60), kind: u ? 'signedin' : p.phoneUser ? 'phone' : 'anonymous', spans: spans };
      if (gid) byG[gid] = person;
      out.push(person);
    });
    return out;
  }

  // The conferences of one call that ran during a run that began at startedAt.
  function recordsDuring(body, startedAt) {
    var l = body && Array.isArray(body.conferenceRecords) ? body.conferenceRecords : [];
    return l.filter(function (r) { if (!r || !RECORD.test(r.name || '')) return false; var e = ms(r.endTime); return e == null || e >= startedAt; }).map(function (r) { return r.name; });
  }

  function ago(t, now) { var m = Math.floor(Math.max(0, now - t) / MIN); return m < 1 ? 'just now' : m + ' min ago'; }

  // An open room's people are tied by the name they typed: the whole name,
  // matched once across every breakout, or a first name only one person in
  // this breakout has. rooms: [{ id, members: [{ id, name }] }].
  function nameTie(rooms) {
    function norm(t) { return String(t || '').toLowerCase().replace(/\s+/g, ' ').trim(); }
    function first(t) { return norm(t).split(' ')[0] || ''; }
    var all = [];
    (rooms || []).forEach(function (r) { (r.members || []).forEach(function (m) { if (m && m.name) all.push({ id: m.id, name: m.name, room: r.id }); }); });
    return function (p, roomId) {
      var n = norm(p && p.name);
      if (!n) return null;
      var whole = all.filter(function (x) { return norm(x.name) === n; });
      if (whole.length === 1) return whole[0].id;
      if (whole.length > 1) return null;
      var firsts = all.filter(function (x) { return x.room === roomId && first(x.name) === first(n); });
      return firsts.length === 1 ? firsts[0].id : null;
    };
  }

  // Each room's lines for the leader: arrivals that came late or after a
  // drop (for ten minutes), people placed here whose joins have all ended,
  // and people placed elsewhere who are in this call.
  // o: { rooms: [{ id, name, members: [id] }], people: { roomId: people() },
  //      tie(person, roomId) -> memberId | null, nameOf(id), launchedAt, now }
  function roomNotes(o) {
    var rooms = o.rooms || [], now = o.now, out = {};
    function placed(id) { return rooms.filter(function (r) { return (r.members || []).indexOf(id) >= 0; })[0] || null; }
    rooms.forEach(function (r) {
      var arrived = [], left = [], wrong = [], wrongIds = [];
      ((o.people || {})[r.id] || []).forEach(function (p) {
        var spans = p.spans || [], last = spans[spans.length - 1];
        if (!last) return;
        var id = o.tie ? o.tie(p, r.id) : null, home = id ? placed(id) : null;
        var name = id && o.nameOf ? o.nameOf(id) : p.name, open = last[1] == null;
        if (open && home && home.id !== r.id) {
          if (wrongIds.indexOf(id) < 0) { wrongIds.push(id); wrong.push({ kind: 'wrong', text: name + ' is here, placed in ' + home.name }); }
          return;
        }
        if (open && (spans.length > 1 || last[0] - o.launchedAt > LATE_MS) && now - last[0] < RECENT_MS) arrived.push({ kind: 'arrived', text: name + ' arrived ' + ago(last[0], now), at: last[0] });
        if (!open && home && home.id === r.id) left.push({ kind: 'left', text: name + ' left ' + ago(last[1], now), at: last[1] });
      });
      function strip(n) { return { kind: n.kind, text: n.text }; }
      out[r.id] = { notes: arrived.map(strip).concat(left.map(strip), wrong), wrong: wrongIds };
    });
    return out;
  }

  // A run's next read of Meet (rule 3): once a minute, slower after a
  // failure (two, then four minutes); none once refused, and none when no
  // record has come ten minutes into the run (a call this app did not make).
  function runNext(s) {
    s = s || {};
    if (s.stopped) return null;
    if (!s.found && s.now - s.startedAt > RECENT_MS) return null;
    return MIN * Math.pow(2, Math.min(2, Math.max(0, s.failures | 0)));
  }

  var lib = { runNext: runNext, API: API, QUIET: QUIET, allParticipantsUrl: allParticipantsUrl, sessionsUrl: sessionsUrl, recordsForCodeUrl: recordsForCodeUrl, afterError: afterError,
    needSessions: needSessions, keepSessions: keepSessions, spansOf: spansOf, people: people, recordsDuring: recordsDuring, nameTie: nameTie, roomNotes: roomNotes, ago: ago };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.MeetAttendance = lib;
})(typeof globalThis !== 'undefined' ? globalThis : this);
