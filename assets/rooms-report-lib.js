// The Rooms report on the session page (SESSION-DESIGN.md, "The rooms
// afterward"; research/sessions-loop/K1-breakouts.md row 19), without the
// page around it: each launch of breakout rooms in a session, each room's
// people with the minutes their Human Shaped was open in it, the calls for a
// leader, what the room marked to show, its recording, and what it made.
// Only what was kept: Meet's own list is live-only, and rooms never have talk
// time. No page, no network. Tested in tools/test/rooms-report-lib.test.mjs.
(function (root) {
  function ms(t) { var n = Date.parse(t); return isFinite(n) ? n : null; }
  function filled(v) {
    if (v == null) return false;
    return String(typeof v === 'string' ? v : JSON.stringify(v)).replace(/[\s"\[\]{}:,]|text|picks|cells/g, '') !== '';
  }

  // Minutes a person's Human Shaped was open in each room: one 'here' row a
  // minute, naming the room ('room:<group id>'). -> { groupId: { userId: n } }
  function minutesByRoom(events) {
    var out = {};
    (events || []).forEach(function (e) {
      if (!e || (e.kind && e.kind !== 'here') || !e.user_id) return;
      var m = /^room:(.+)$/.exec(e.detail || '');
      if (!m) return;
      var r = out[m[1]] || (out[m[1]] = {});
      r[e.user_id] = (r[e.user_id] || 0) + 1;
    });
    return out;
  }

  // A session's launches, oldest first. A launch's rooms end together
  // (end_breakouts stamps one ended_at), and the rooms still open are the
  // last launch. Each starts at the newest rooms signal sent after the launch
  // before it ended and before it ended itself.
  function launchesOf(groups, signals) {
    var by = {}, list = [];
    (groups || []).forEach(function (g) {
      if (!g || !g.breakout) return;
      var key = g.ended_at || 'open';
      if (!by[key]) { by[key] = { key: key, endedAt: g.ended_at || null, groups: [] }; list.push(by[key]); }
      by[key].groups.push(g);
    });
    list.sort(function (a, b) { return (a.endedAt ? ms(a.endedAt) : Infinity) - (b.endedAt ? ms(b.endedAt) : Infinity); });
    var sent = (signals || []).filter(function (s) { return s && s.kind === 'rooms' && ms(s.created_at) != null; }).map(function (s) { return ms(s.created_at); });
    var prev = -Infinity;
    list.forEach(function (l) {
      var end = l.endedAt ? ms(l.endedAt) : Infinity;
      var inside = sent.filter(function (t) { return t > prev && t <= end; });
      l.from = prev;
      l.startedAt = inside.length ? new Date(Math.max.apply(null, inside)).toISOString() : null;
      prev = end;
    });
    return list;
  }

  // Which room of which launch a call for the leader came from: the launch
  // running when it was sent, then the room the asker was in, or the room it
  // names.
  function roomOfRequest(r, launches) {
    var t = ms(r.created_at);
    if (t == null) return null;
    var l = (launches || []).filter(function (x) { return t > x.from && t <= (x.endedAt ? ms(x.endedAt) : Infinity); })[0];
    if (!l) return null;
    var g = l.groups.filter(function (x) { return (x.group_members || []).some(function (m) { return m.user_id === r.user_id; }); })[0]
      || l.groups.filter(function (x) { return x.name === r.body; })[0];
    return g ? g.id : null;
  }

  // A room's recording, as its leaders may watch it (rule 14): one that
  // reached Drive opens on Recording; asked and none, Not recorded; anyone's
  // Not this time, Recording declined.
  function recordingOf(g, recordings, declined) {
    var mine = (recordings || []).filter(function (x) { return x.group_id === g.id; })
      .sort(function (a, b) { return (ms(a.started_at) || 0) - (ms(b.started_at) || 0); });
    var watch = mine.filter(function (x) { return x.drive_url; });
    if (watch.length) return { kind: 'recorded', ids: watch.map(function (x) { return x.id; }) };
    if (mine.length) return { kind: 'recorded', ids: [] };
    if ((declined || []).some(function (d) { return d.group_id === g.id; })) return { kind: 'declined', ids: [] };
    return g.record_asked ? { kind: 'asked', ids: [] } : null;
  }

  function byName(nameOf) {
    return function (a, b) { return String(nameOf(a.id) || '').localeCompare(String(nameOf(b.id) || ''), undefined, { numeric: true }); };
  }

  // The report. o: { groups (with group_members), signals (live_signals),
  // events (session_events 'here' rows), requests (live_requests), recordings
  // (room_recordings), declined (room_recording_declines), answers
  // (workbook_answers with group_id), boards ([{ group_id }]), leaders
  // (the cohort's leaders' ids), nameOf }.
  // -> [{ startedAt, endedAt, rooms: [{ id, name, prompt, people: [{ id,
  // minutes }], visits: [{ id, minutes }], help: [{ id, by, at, goingBy, answered }], pick, recording,
  // workbooks, board }] }]
  function report(o) {
    var nameOf = o.nameOf || function () { return ''; }, leaders = {};
    (o.leaders || []).forEach(function (id) { leaders[id] = true; });
    var launches = launchesOf(o.groups, o.signals), minutes = minutesByRoom(o.events), help = {};
    (o.requests || []).forEach(function (r) {
      if (!r || r.kind !== 'help') return;
      var g = roomOfRequest(r, launches);
      if (g) (help[g] = help[g] || []).push(r);
    });
    return launches.map(function (l) {
      var rooms = l.groups.slice().sort(function (a, b) { return String(a.name || '').localeCompare(String(b.name || ''), undefined, { numeric: true }); }).map(function (g) {
        // A leader is never one of a room's people, even one an earlier call
        // dealt in as a guest (real call, December 4, 2026): time there is a visit.
        var mins = minutes[g.id] || {}, ids = (g.group_members || []).map(function (m) { return m.user_id; }).filter(function (id) { return !leaders[id]; }), visits = [];
        // Anyone moved out after time in the room is still among its people;
        // a leader who came by is a visit, not one of them.
        Object.keys(mins).forEach(function (id) {
          if (ids.indexOf(id) >= 0) return;
          if (leaders[id]) visits.push({ id: id, minutes: mins[id] }); else ids.push(id);
        });
        var people = ids.filter(function (id, i) { return id && ids.indexOf(id) === i; }).map(function (id) { return { id: id, minutes: mins[id] || 0 }; }).sort(byName(nameOf));
        var asks = (help[g.id] || []).slice().sort(function (a, b) { return ms(a.created_at) - ms(b.created_at); }).map(function (r) {
          return { id: r.id, by: r.user_id, at: r.created_at, goingBy: r.going_by || null, answered: r.state === 'done' };
        });
        var wbs = [];
        (o.answers || []).forEach(function (a) { if (a && a.group_id === g.id && filled(a.value) && wbs.indexOf(a.workbook_id) < 0) wbs.push(a.workbook_id); });
        // Its answer and every message both ways (room_posts; B2 to B4).
        var mine = (o.posts || []).filter(function (p) { return p && p.group_id === g.id; });
        var messages = mine.filter(function (p) { return p.kind === 'say' || p.kind === 'reply'; })
          .sort(function (a, b) { return (ms(a.created_at) || 0) - (ms(b.created_at) || 0); })
          .map(function (p) { return { kind: p.kind, by: p.user_id || null, body: p.body, at: p.created_at }; });
        var ans = mine.filter(function (p) { return p.kind === 'answer'; }).sort(function (a, b) { return (ms(b.updated_at || b.created_at) || 0) - (ms(a.updated_at || a.created_at) || 0); })[0];
        return { id: g.id, name: g.name || 'A room', prompt: g.prompt || '', people: people, visits: visits.sort(byName(nameOf)), help: asks, pick: g.show_pick || null,
          recording: recordingOf(g, o.recordings, o.declined), workbooks: wbs,
          board: (o.boards || []).some(function (b) { return b && b.group_id === g.id; }),
          answer: ans ? { by: ans.user_id || null, body: ans.body, check: ans.check_id || null, choice: ans.choice == null ? null : ans.choice, value: ans.value == null ? null : ans.value, at: ans.updated_at || ans.created_at } : null,
          messages: messages };
      });
      return { startedAt: l.startedAt, endedAt: l.endedAt, rooms: rooms };
    });
  }

  // What a room marked to show, in the leader's words (as on the debrief's
  // cards). questions: { 'workbookId:block': text }.
  function pickWords(p, questions, nameOf) {
    if (!p || typeof p !== 'object') return null;
    function cut(t, n) { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; }
    if (p.kind === 'answer') { var q = (questions || {})[p.workbook + ':' + p.block]; return q ? 'Their answer to “' + cut(q, 70) + '”' : 'One of their answers'; }
    if (p.kind === 'workbook') return 'Their whole workbook';
    if (p.kind === 'board') return 'Their board';
    if (p.kind === 'app') return (nameOf ? nameOf(p.user) || 'Someone' : 'Someone') + '’s app';
    return null;
  }

  // One call for the leader, in a line: who asked and when, who went, and
  // whether it was answered. clock(iso) gives the time as the reader reads it.
  function helpLine(h, nameOf, clock) {
    var parts = [(nameOf(h.by) || 'Someone') + ' asked' + (clock && h.at ? ' at ' + clock(h.at) : '')];
    if (h.goingBy) parts.push((nameOf(h.goingBy) || 'A leader') + ' went');
    if (h.answered) parts.push('Answered');
    return parts.join(' · ');
  }

  // One message in a room's thread, in a line: who wrote it and when, and its words.
  function messageLine(m, nameOf, clock) {
    var who = (m.by && nameOf(m.by)) || (m.kind === 'reply' ? 'A leader' : 'Someone in the room');
    return who + (clock && m.at ? ' at ' + clock(m.at) : '') + ': ' + m.body;
  }

  // Many launches (a test session had 27): newest first, so the launch a
  // leader just ran is the open one and every earlier one folds to a line.
  function newestFirst(launches) {
    return (launches || []).slice().reverse();
  }
  // A folded launch's line: when it started and how many rooms it had.
  function launchLine(l, clock) {
    var n = (l && l.rooms ? l.rooms.length : 0);
    return (l && l.startedAt && clock ? 'Launched at ' + clock(l.startedAt) : 'Rooms') + ', ' + n + (n === 1 ? ' room' : ' rooms');
  }

  // The heading over a room's minutes, only where that room's own 'here'
  // rows name someone (SESSION-DESIGN.md, The rooms afterward; final real-call
  // recheck, December 4, 2026: every card read "Add-on open" though nobody
  // went into a room's call). Time in the main call names no room.
  function peopleHead(room) {
    return (room && room.people || []).some(function (p) { return p.minutes > 0; }) ? 'Human Shaped open in this room' : null;
  }

  var lib = { peopleHead: peopleHead, newestFirst: newestFirst, launchLine: launchLine, minutesByRoom: minutesByRoom, launchesOf: launchesOf, roomOfRequest: roomOfRequest, recordingOf: recordingOf, report: report, pickWords: pickWords, helpLine: helpLine, messageLine: messageLine };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.RoomsReportLib = lib;
})(typeof globalThis !== 'undefined' ? globalThis : this);
