// Breakouts, without the page around them: who goes where, and who has
// arrived. See assets/breakouts.js.
(function (root) {
  // A sensible number of rooms: about four people each, and at least two.
  function roomCount(people) { return Math.max(2, Math.round((Number(people) || 0) / 4)); }

  // People dealt into rooms in turn, so no room runs more than one ahead.
  function split(ids, rooms) {
    var out = [];
    for (var i = 0; i < rooms; i++) out.push([]);
    (ids || []).forEach(function (id, i) { out[i % rooms].push(id); });
    return out;
  }

  // Who the panel says is in this room, from the class channel. A person is
  // there once they open the add-on in the room's call.
  function isIn(presence, id, groupId) {
    var mine = [].concat((presence || {})[id] || []);
    return mine.some(function (p) { return p && p.room === groupId; });
  }
  function arrived(group, presence) {
    var ids = (group.group_members || []).map(function (m) { return m.user_id; });
    return { here: ids.filter(function (id) { return isIn(presence, id, group.id); }), total: ids.length };
  }

  // People in an order set by chance but fixed by a seed, so the rooms a
  // leader sees before launching are the rooms that launch (a part's
  // random sorting, from Course Builder).
  function shuffle(ids, seed) {
    function h(t) { var x = 2166136261; for (var i = 0; i < t.length; i++) { x ^= t.charCodeAt(i); x = Math.imul(x, 16777619) >>> 0; } return x; }
    return (ids || []).slice().sort(function (a, b) { return h(seed + ':' + a) - h(seed + ':' + b) || (a < b ? -1 : 1); });
  }

  // The cohort's own groups (cohorts.groups), as rooms for the people here:
  // each group keeps its name and whoever of it is here, an empty group
  // stays closed, and anyone in no group joins the smallest room.
  function fromGroups(groups, hereIds) {
    var here = {}, placed = {};
    (hereIds || []).forEach(function (id) { here[id] = true; });
    var rooms = [], names = [];
    (groups || []).forEach(function (g, i) {
      var ids = (g && Array.isArray(g.members) ? g.members : []).filter(function (id) { return here[id] && !placed[id]; });
      ids.forEach(function (id) { placed[id] = true; });
      if (!ids.length) return;
      rooms.push(ids); names.push(String((g && g.name) || ('Group ' + (i + 1))).slice(0, 60));
    });
    (hereIds || []).forEach(function (id) {
      if (placed[id]) return;
      if (!rooms.length) { rooms.push([]); names.push('Group 1'); }
      var small = 0;
      rooms.forEach(function (r, k) { if (r.length < rooms[small].length) small = k; });
      rooms[small].push(id); placed[id] = true;
    });
    return { rooms: rooms, names: names };
  }

  // Rooms as the cohort's groups, ready to keep: named, at most 40.
  function toGroups(rooms, names) {
    return (rooms || []).slice(0, 40).map(function (ids, i) {
      var n = String((names && names[i]) || '').replace(/\s+/g, ' ').trim().slice(0, 60);
      return { name: n || ('Group ' + (i + 1)), members: (ids || []).slice() };
    }).filter(function (g) { return g.members.length; });
  }

  // The cohort's standing groups (the groups a leader keeps on the cohort
  // page: not breakout rooms, not ended), in the shape cohorts.groups keeps,
  // so groups made before class can be launched as rooms.
  function standingGroups(rows) {
    return (rows || []).filter(function (g) { return g && !g.breakout && !g.ended_at; }).map(function (g) {
      return { name: String(g.name || '').slice(0, 60), members: (g.group_members || []).map(function (m) { return m.user_id; }) };
    }).filter(function (g) { return g.members.length; });
  }

  // People here who are in no open room: late joiners, or someone whose
  // room ended. groups are breakout rows with group_members.
  function unplaced(groups, hereIds) {
    var placed = {};
    (groups || []).forEach(function (g) { (g.group_members || []).forEach(function (m) { placed[m.user_id] = true; }); });
    return (hereIds || []).filter(function (id, i, a) { return id && !placed[id] && a.indexOf(id) === i; });
  }

  // Where a late joiner goes: the room with the fewest people, and of
  // those, the one where the fewest have arrived (it needs company most);
  // the first room breaks a tie. Returns the group id, or null.
  function suggestRoom(groups, presence) {
    var best = null, bestKey = null;
    (groups || []).forEach(function (g) {
      var a = arrived(g, presence), key = [a.total, a.here.length];
      if (!best || key[0] < bestKey[0] || (key[0] === bestKey[0] && key[1] < bestKey[1])) { best = g; bestKey = key; }
    });
    return best ? best.id : null;
  }

  // A name and an optional prompt for each of n rooms, as launch_breakouts
  // takes them: a blank name is Room N, and no prompts at all is null.
  function labels(n, names, prompts) {
    function clean(t, most) { return String(t == null ? '' : t).replace(/\s+/g, ' ').trim().slice(0, most); }
    var out = { names: [], prompts: [] };
    for (var i = 0; i < n; i++) {
      out.names.push(clean(names && names[i], 60) || 'Room ' + (i + 1));
      out.prompts.push(clean(prompts && prompts[i], 300));
    }
    if (!out.prompts.some(Boolean)) out.prompts = null;
    return out;
  }

  // Every launch kept in the database, newest first. A launch's rooms end
  // together (end_breakouts stamps one ended_at), so the session and that
  // time name a launch; the rows come from groups with group_members.
  function launches(rows) {
    var byKey = {}, list = [];
    (rows || []).forEach(function (g) {
      if (!g || !g.breakout || !g.ended_at) return;
      var key = (g.session_id || '') + '|' + g.ended_at;
      var l = byKey[key];
      if (!l) { l = byKey[key] = { session: g.session_id || null, endedAt: g.ended_at, rooms: [] }; list.push(l); }
      l.rooms.push({ name: String(g.name || ''), members: (g.group_members || []).map(function (m) { return m.user_id; }) });
    });
    list.forEach(function (l) { l.rooms.sort(function (a, b) { return a.name.localeCompare(b.name, undefined, { numeric: true }); }); });
    return list.sort(function (a, b) { return Date.parse(b.endedAt) - Date.parse(a.endedAt); });
  }

  // Which launches the setup offers again: the newest in this session (Same
  // rooms as last time) and the newest of the latest earlier session that
  // had rooms (Rooms from Week N).
  function toRelaunch(rows, sessionId) {
    var all = launches(rows);
    var last = all.filter(function (l) { return l.session === sessionId; })[0] || null;
    var earlier = all.filter(function (l) { return l.session && l.session !== sessionId; })[0] || null;
    return { last: last, earlier: earlier };
  }

  // A kept launch as rooms for the people here: each room keeps its name and
  // whoever of it is here, and a room nobody here was in stays closed.
  // People who were in none wait to be placed (Put in Room N).
  function again(launch, hereIds) {
    var here = {};
    (hereIds || []).forEach(function (id) { here[id] = true; });
    var rooms = [], names = [];
    ((launch && launch.rooms) || []).forEach(function (r) {
      var ids = r.members.filter(function (id) { return here[id]; });
      if (ids.length) { rooms.push(ids); names.push(r.name); }
    });
    return rooms.length ? { rooms: rooms, names: names } : null;
  }

  // When each person was first seen in each room this launch, from presence,
  // so the leader can tell someone who came back from someone who never went.
  // been is { 'groupId:userId': ms }; returns a new map.
  function noteArrivals(groups, presence, been, now) {
    var out = Object.assign({}, been || {});
    (groups || []).forEach(function (g) {
      arrived(g, presence).here.forEach(function (id) { var k = g.id + ':' + id; if (!out[k]) out[k] = now; });
    });
    return out;
  }

  // Who of a room is there, and who has come back to the main call after
  // being in it (their panel is open in the main call, and not in the room).
  function whereNow(group, presence, been) {
    var a = arrived(group, presence), back = [];
    (group.group_members || []).forEach(function (m) {
      var id = m.user_id;
      if (a.here.indexOf(id) >= 0 || !(been || {})[group.id + ':' + id]) return;
      var mine = [].concat((presence || {})[id] || []);
      if (mine.some(function (p) { return p && !p.room; })) back.push(id);
    });
    return { here: a.here, total: a.total, back: back };
  }

  function minutes(ms) { var m = Math.floor(Math.max(0, ms) / 60000); return m === 1 ? '1 minute' : m + ' minutes'; }
  function agoText(ms) {
    var m = Math.floor(Math.max(0, ms) / 60000);
    return m < 1 ? 'just now' : m === 1 ? '1 minute ago' : m + ' minutes ago';
  }

  // The last thing a room did, from what the panel already reads (saved
  // work, a help request, a turn on the room board, someone arriving), and
  // whether it has been quiet: nothing since launch, or since the last thing,
  // for quietMs. events: [{ what, at }]; since: when the rooms launched.
  function roomActivity(events, since, now, quietMs) {
    var last = null;
    (events || []).forEach(function (e) {
      if (!e || !isFinite(e.at) || e.at < since || e.at > now + 60000) return;
      if (!last || e.at > last.at) last = e;
    });
    var from = last ? last.at : since, idle = now - from;
    var quiet = isFinite(idle) && idle >= quietMs;
    return {
      text: last ? last.what + ', ' + agoText(now - last.at) : null,
      quiet: quiet,
      quietText: quiet ? (last ? 'Nothing new for ' : 'Nothing yet after ') + minutes(idle) : null
    };
  }

  // Who a launch deals, places, or moves: the cohort's members and the
  // call's guests with Human Shaped open who are tied to no member, never a
  // leader of the cohort, even a co-leader an earlier visit left as a guest
  // (ADDON-DESIGN.md, breakouts rule 17; real call, December 4, 2026).
  // -> [{ id, name }]
  function dealable(people, guests, presence, leaderIds, nameOf) {
    var lead = {}, seen = {}, out = [];
    (leaderIds || []).forEach(function (id) { lead[id] = true; });
    (people || []).forEach(function (p) {
      if (!p || !p.user_id || lead[p.user_id] || seen[p.user_id]) return;
      seen[p.user_id] = true; out.push({ id: p.user_id, name: (nameOf && nameOf(p.user_id)) || 'Someone' });
    });
    guestRows(guests, presence, leaderIds).forEach(function (g) {
      if (g.member_id || seen[g.user_id] || !(presence || {})[g.user_id]) return;
      seen[g.user_id] = true; out.push({ id: g.user_id, name: g.name || 'A guest' });
    });
    return out;
  }
  // The Guests list in People: guests tied to no member, and tied guests
  // here now; a leader with a guest row is listed under Leaders instead.
  function guestRows(guests, presence, leaderIds) {
    var lead = {};
    (leaderIds || []).forEach(function (id) { lead[id] = true; });
    return (guests || []).filter(function (g) { return g && g.user_id && !lead[g.user_id] && (!g.member_id || (presence || {})[g.user_id]); });
  }

  // Who has called the leader to which room, read from both signals: a help
  // request (the room card's Ask your leader to come) and a room's older flag,
  // help_at, which a panel loaded before December 4, 2026 can still set. A
  // request wins, since it names who asked. groups: [{ id, name,
  // group_members }]; requests: live_requests rows; places: { groupId: {
  // helpAt } } from the room board. -> [{ group, request, at }]
  function helpAsks(groups, requests, places) {
    var out = [];
    (groups || []).forEach(function (g) {
      var ids = (g.group_members || []).map(function (m) { return m.user_id; });
      var r = (requests || []).filter(function (q) { return q && q.kind === 'help' && q.state === 'waiting' && (ids.indexOf(q.user_id) >= 0 || q.body === g.name); })[0] || null;
      var flag = places && places[g.id] ? places[g.id].helpAt || null : null;
      if (r || flag) out.push({ group: g, request: r, at: r ? r.created_at : flag });
    });
    return out;
  }

  // Two leaders in one call (ADDON-DESIGN.md, breakouts rule 17). Who is
  // going to a room that asked, from live_requests.going_by: nobody yet, this
  // leader, or another. -> { kind: 'open' | 'mine' | 'other', by, at }
  function going(request, meId) {
    var by = request && request.going_by;
    if (!by) return { kind: 'open', by: null, at: null };
    return { kind: meId && by === meId ? 'mine' : 'other', by: by, at: request.going_at || null };
  }
  // The words for it: a leader's panel says who is going; the room's own
  // panel says who is on the way. Nothing when nobody is going.
  function goingWords(g, nameOf, inRoom) {
    if (!g || g.kind === 'open') return null;
    var name = nameOf ? nameOf(g.by) : null;
    if (inRoom) return (name || 'Your leader') + ' is on the way';
    return g.kind === 'mine' ? 'You are going' : (name || 'Another leader') + ' is going';
  }

  // The setup for the next launch, as breakout_setups keeps it for every
  // leader of the session: anything missing or out of range falls back to
  // what a fresh setup shows, so one leader's odd value never breaks
  // another's panel.
  var ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  function setupOf(raw) {
    var s = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    function whole(v, lo, hi) { var n = Number(v); return isFinite(n) && Math.floor(n) === n && n >= lo && n <= hi ? n : null; }
    function texts(v, most) {
      return (Array.isArray(v) ? v : []).slice(0, 40).map(function (t) { return typeof t === 'string' ? t.slice(0, most) : null; });
    }
    var placed = {};
    if (s.placed && typeof s.placed === 'object' && !Array.isArray(s.placed)) {
      Object.keys(s.placed).slice(0, 300).forEach(function (id) { var at = whole(s.placed[id], 0, 39); if (ID.test(id) && at != null) placed[id] = at; });
    }
    return { count: whole(s.count, 1, 40), minutes: whole(s.minutes, 1, 120), placed: placed,
      names: texts(s.names, 60), prompts: texts(s.prompts, 300), back: s.back !== false, record: s.record === true, ask: s.ask === 'room' ? 'room' : 'each' };
  }

  // When each person was first seen in each room this launch, from the 'here'
  // rows every panel keeps a minute apart ('room:<group id>'), so a leader who
  // opened the panel late, or another leader, knows who went.
  // -> { 'groupId:userId': ms }
  function arrivalsFrom(events, groupIds) {
    var out = {}, ok = {};
    (groupIds || []).forEach(function (id) { ok[id] = true; });
    (events || []).forEach(function (e) {
      if (!e || e.kind && e.kind !== 'here' || !e.user_id) return;
      var m = /^room:(.+)$/.exec(e.detail || ''), at = Date.parse(e.at);
      if (!m || !ok[m[1]] || !isFinite(at)) return;
      var k = m[1] + ':' + e.user_id;
      if (!out[k] || at < out[k]) out[k] = at;
    });
    return out;
  }
  // Two maps of first arrivals as one, keeping the earlier time.
  function mergeArrivals(a, b) {
    var out = Object.assign({}, a || {});
    Object.keys(b || {}).forEach(function (k) { if (!out[k] || b[k] < out[k]) out[k] = b[k]; });
    return out;
  }

  // Fresh Meet calls for every room (ADDON-DESIGN.md, breakouts rule 15;
  // open rooms rule 11). A cohort's old details.fresh_rooms is ignored.
  var MEET_LINK = /^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/;
  var SAVED_LINKS = 'The rooms used the saved links.';
  var NO_CALLS = 'Google could not make the calls. Paste a Meet link for each room.';
  // OPEN, so learners and guests from any Google account join without
  // knocking while the leader stays in the main call.
  // Ben, December 9, 2026 (E2): anyone with the room's link joins without
  // knocking, host controls stay Meet's, and Meet makes its attendance report.
  function spaceRequest() { return { config: { accessType: 'OPEN', attendanceReportGenerationType: 'GENERATE_REPORT' } }; }
  function spaceLink(space) {
    var u = space && space.meetingUri;
    return typeof u === 'string' && MEET_LINK.test(u) ? u : null;
  }
  // One distinct call for every room, or null, so a launch never mixes
  // fresh calls and saved links.
  function freshLinks(spaces, n) {
    if (!Array.isArray(spaces) || !n || spaces.length !== n) return null;
    var links = spaces.map(spaceLink);
    if (links.some(function (l) { return !l; })) return null;
    if (links.filter(function (l, i) { return links.indexOf(l) === i; }).length !== n) return null;
    return links;
  }
  function launchArgs(base, links) { return links ? Object.assign({}, base, { links: links }) : base; }
  // One call per room in the signed-in Google account (MyDrive, passed in),
  // resolving the links or null for any failure. connect() must be reached
  // in the same turn as the press, so Google's window may open. Twenty
  // seconds in all: a Google window hidden behind Meet, blocked, or never
  // answered left a real launch waiting with no end (December 4, 2026), so
  // the time limit resolves null and an answer that comes later is ignored.
  // Google's window may need a person to choose an account the first time,
  // so the token waits longer than the calls do; a closed or blocked window
  // rejects at once and falls back without waiting (real call, Dec 4, 2026).
  var CALLS_MS = 20000, TOKEN_MS = 90000;
  function within(p, ms) {
    return new Promise(function (resolve) {
      var t = setTimeout(function () { resolve(null); }, ms);
      p.then(function (v) { clearTimeout(t); resolve(v); }, function () { clearTimeout(t); resolve(null); });
    });
  }
  function makeCalls(drive, n, ms, tokenMs) {
    return callsFor(drive, n, null, ms, tokenMs).then(function (r) { return r.links || null; });
  }
  // C1-a (real call, December 9, 2026): the first Send to breakouts sat on
  // "Making a call for each room…" while Google's account chooser waited,
  // because the Meet token had expired, then quietly fell back to the paste
  // box. So the launch says while Google is asking, and a sign-in that is
  // closed or times out makes no calls: the panel offers Try again.
  // Resolves { links }, { signin: why } (closed, blocked, timeout, refused),
  // or { calls: true } when the sign-in worked and the calls did not.
  // on.asking() runs as Google's window opens; on.making() with a token.
  var MAKING = 'Making a call for each room…';
  var ASKING = 'Google is asking which account to use. Its window may be behind this one.';
  var SIGNIN = {
    closed: 'Google’s sign-in was closed, so the rooms’ calls weren’t made.',
    blocked: 'Google’s sign-in couldn’t open, so the rooms’ calls weren’t made.',
    timeout: 'Google’s sign-in timed out, so the rooms’ calls weren’t made.',
    refused: 'Google didn’t sign you in, so the rooms’ calls weren’t made.'
  };
  function signinWords(why) { return SIGNIN[why] || SIGNIN.refused; }
  function signinWhy(e) {
    var m = String((e && e.message) || e || '');
    if (/closed/i.test(m)) return 'closed';
    if (/could not open|blocked|failed to open/i.test(m)) return 'blocked';
    return 'refused';
  }
  function settle(p, ms) {
    return new Promise(function (resolve) {
      var t = setTimeout(function () { resolve({ timeout: true }); }, ms);
      p.then(function (v) { clearTimeout(t); resolve({ v: v }); },
        function (e) { clearTimeout(t); resolve({ e: e || new Error('refused') }); });
    });
  }
  function callsFor(drive, n, on, ms, tokenMs) {
    on = on || {};
    if (!drive || !drive.connect || !drive.space || !(n >= 1)) return Promise.resolve({ calls: true });
    var opt = { meet: true }, asked;
    if (on.asking) opt.asking = on.asking;
    try { asked = drive.connect(opt); } catch (e) { return Promise.resolve({ signin: signinWhy(e) }); }
    var callsMs = ms > 0 ? ms : CALLS_MS;
    var tokenWait = tokenMs > 0 ? tokenMs : ms > 0 ? ms : TOKEN_MS;
    return settle(Promise.resolve(asked), tokenWait).then(function (got) {
      if (got.timeout) return { signin: 'timeout' };
      if (got.e) return { signin: signinWhy(got.e) };
      if (!got.v) return { signin: 'refused' };
      if (on.making) on.making();
      var all = [];
      for (var i = 0; i < n; i++) all.push(drive.space(got.v, spaceRequest()));
      var made = Promise.all(all).then(function (spaces) { return freshLinks(spaces, n); });
      return within(made, callsMs).then(function (links) { return links ? { links: links } : { calls: true }; });
    });
  }
  // An open room's rooms, the cohort's rule (breakouts.js): the part's or the
  // Rooms field's count, or one for every four people here, at least one, at
  // most twenty, and no more than the people here.
  function openRooms(planned, here) {
    var h = Math.max(0, Math.floor(Number(here) || 0)), p = Math.round(Number(planned));
    var n = p >= 1 && p <= 20 ? p : roomCount(h);
    return Math.max(1, Math.min(20, n, h));
  }
  // What the paste box's links do on the next press (open rooms rule 11):
  // one link for each room launches, extra links go unused, and too few say
  // how many more, so Google is not asked again. null: nothing pasted.
  function pastedRooms(links, n) {
    var list = Array.isArray(links) ? links : [];
    if (!list.length) return null;
    if (list.length >= n) return { links: list.slice(0, n) };
    var more = n - list.length;
    return { line: 'Paste ' + more + ' more Meet link' + (more === 1 ? '' : 's') + ', one for each room.' };
  }
  // A room's name in the setup's room choices, and every choice relabeled as
  // a name is typed, so a renamed room never keeps its old name there.
  function roomChoiceName(names, k) { return String((names || [])[k] || '').trim() || 'Room ' + (k + 1); }
  function relabelRooms(selects, names) {
    Array.prototype.forEach.call(selects || [], function (sel) {
      Array.prototype.forEach.call(sel.options || [], function (op, k) { op.text = roomChoiceName(names, k); });
    });
  }

  // Where the rooms are, read the same way by every panel and every stage
  // (ADDON-DESIGN.md, The rooms, rule 13): 'running' while the rooms signal
  // stands and its clock has not run out, 'back' once the clock runs out or
  // everyone is called back, null when no rooms run. st: SignalsLib.state.
  function phase(st, now) {
    if (st && st.rooms) { var e = Date.parse(st.rooms.ends_at); return isFinite(e) && e <= now ? 'back' : 'running'; }
    return st && st.together ? 'back' : null;
  }
  // The rooms are open for going to: launched, not called back, and their
  // clock still running. A call back by the clock running out sends no
  // together signal, so the rooms signal alone is not enough (real call,
  // December 4, 2026: the room-open notice stayed on learners' stages).
  function roomsOpen(st, now) { return phase(st, now) === 'running'; }
  // Changes whenever what a stage of the rooms says changes: a new launch, a
  // call back, or the clock running out.
  function phaseKey(st, now) {
    var s = st && (st.rooms || st.together);
    return s ? s.id + ':' + phase(st, now) : '';
  }
  // End breakouts clears every breakouts signal of the session, whatever the
  // clock did (The rooms, rule 12): a rooms signal whose clock ran out stays
  // up for ten minutes on its own, and kept the leader in breakouts after the
  // rooms had ended (real call, December 4, 2026). A cleared signal stays
  // cleared, so only those still up are touched.
  var END_CLEARS = ['rooms', 'together', 'note'];
  function clearOnEnd(db, sessionId) {
    return db.from('live_signals').update({ cleared_at: new Date().toISOString() })
      .eq('session_id', sessionId).in('kind', END_CLEARS).is('cleared_at', null);
  }

  // Countdown, then end room calls (ADDON-DESIGN.md, The rooms, rule 16;
  // Ben, December 9, 2026: "Countdown, then end room calls"). At the call
  // back the rooms get thirty seconds, and at zero the leader's panel ends
  // each room's call the app made. A room given more time keeps its own clock.
  var CODE = /^https:\/\/meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})$/;
  function meetCode(url) { var m = CODE.exec(String(url || '')); return m ? m[1] : null; }
  function msOf(v) {
    if (v == null || v === '') return null;
    var t = typeof v === 'number' ? v : Date.parse(v);
    return isFinite(t) ? t : null;
  }
  // One room's clock. shared: the rooms' end (ISO or ms; null for none);
  // called: everyone was called back at once; own: the room's own end, set
  // when a leader gave it more time. The room's own end counts once it is
  // later than the shared one, and then a call back does not touch it.
  // -> { ends (ms or null), own (bool), running (bool), left (seconds) }
  function roomClock(shared, called, own, now) {
    var s = msOf(shared), o = msOf(own);
    var mine = o != null && (s == null || o > s);
    var ends = mine ? o : s;
    var running = mine ? o > now : !called && (s == null || s > now);
    var left = ends == null ? null : running ? Math.ceil((ends - now) / 1000) : 0;
    return { ends: ends, own: mine, running: running, left: left };
  }
  // A room's phase for its own card and stage: the rooms' phase (ph: {
  // phase, because, endsAt }), except that a room given more time runs on to
  // its own end, past the call back. Outside the rooms, ph as it is.
  function ownPhase(ph, shared, called, own, now) {
    if (!ph || (ph.phase !== 'running' && ph.phase !== 'back')) return ph;
    var c = roomClock(shared, called, own, now);
    if (!c.own) return ph;
    if (c.running) return { phase: 'running', because: null, endsAt: c.ends };
    return { phase: 'back', because: 'time', endsAt: null };
  }
  // The room calls to end now: calls the app made whose room's clock has
  // reached zero, each tried once. rooms: [{ id, url, appMade, own }];
  // clock: { ends, called }; tried: { id: true }. all: End breakouts, which
  // ends every one at once (Ben, December 9, 2026). -> [{ id, code }]
  function callsToEnd(rooms, clock, tried, now, all) {
    var c0 = clock || {}, out = [];
    (rooms || []).forEach(function (r) {
      var code = r && r.appMade ? meetCode(r.url) : null;
      if (!code || (tried || {})[r.id]) return;
      if (all || !roomClock(c0.ends, c0.called, r.own, now).running) out.push({ id: r.id, code: code });
    });
    return out;
  }
  // When the next of those calls is due, for a timer; null when none is.
  function nextEnd(rooms, clock, tried, now) {
    var c0 = clock || {}, soon = null;
    (rooms || []).forEach(function (r) {
      if (!r || !r.appMade || !meetCode(r.url) || (tried || {})[r.id]) return;
      var c = roomClock(c0.ends, c0.called, r.own, now);
      if (c.running && c.ends != null && (soon == null || c.ends < soon)) soon = c.ends;
    });
    return soon;
  }
  // Ends each due call once (drive: MyDrive, whose endCall counts a call
  // already over as ended). tried is written before each call, and nothing
  // is asked again whatever Google answers. No token: nothing is asked.
  // -> Promise<[{ id, ended, why }]>
  function endCalls(drive, token, due, tried) {
    return Promise.all((due || []).map(function (d) {
      tried[d.id] = true;
      if (!token || !drive || !drive.endCall) return Promise.resolve({ id: d.id, ended: false, why: NO_PERMISSION });
      return Promise.resolve().then(function () { return drive.endCall(token, d.code); }).then(
        function () { return { id: d.id, ended: true, why: null }; },
        function (e) { return { id: d.id, ended: false, why: (e && e.message) || 'Google did not answer' }; });
    }));
  }
  var NO_PERMISSION = 'this panel has no permission from Google to end it';
  // What the leader's status line says after endings: the rooms whose calls
  // stay open, and why. Nothing when every call ended.
  function endedWords(results, nameOf) {
    var open = (results || []).filter(function (r) { return r && !r.ended; });
    if (!open.length) return '';
    return open.map(function (r) { return (nameOf ? nameOf(r.id) : 'A room') + '’s call is still open: ' + r.why + '.'; }).join(' ');
  }
  // The room card's words in the last thirty seconds: plain and true, so a
  // room whose call the app did not make is not told it ends.
  function countdownTime(left) {
    var s = Math.max(0, Math.ceil(Number(left) || 0));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }
  function countdownWords(left, endsCall) {
    return 'Back to the main call in ' + countdownTime(left) + '.' + (endsCall ? ' This room’s call ends then.' : '');
  }
  // Rooms asking for more time (live_requests kind 'time', the room card's
  // Ask for more time), as helpAsks reads Ask your leader to come.
  // -> [{ group, request, at }]
  function timeAsks(groups, requests) {
    var out = [];
    (groups || []).forEach(function (g) {
      var ids = (g.group_members || []).map(function (m) { return m.user_id; });
      var r = (requests || []).filter(function (q) { return q && q.kind === 'time' && q.state === 'waiting' && (ids.indexOf(q.user_id) >= 0 || q.body === g.name); })[0] || null;
      if (r) out.push({ group: g, request: r, at: r.created_at });
    });
    return out;
  }
  // A room's own end after Add 5 minutes: five minutes past whichever is
  // later of its clock and now.
  function moreFor(shared, own, now, minutes) {
    var c = roomClock(shared, false, own, now), from = Math.max(c.ends == null ? now : c.ends, now);
    return from + (minutes || 5) * 60000;
  }

  var lib = { meetCode: meetCode, roomClock: roomClock, ownPhase: ownPhase, callsToEnd: callsToEnd, nextEnd: nextEnd, endCalls: endCalls, endedWords: endedWords, countdownTime: countdownTime, countdownWords: countdownWords, timeAsks: timeAsks, moreFor: moreFor, NO_PERMISSION: NO_PERMISSION,
    spaceRequest: spaceRequest, spaceLink: spaceLink, freshLinks: freshLinks, launchArgs: launchArgs, makeCalls: makeCalls, callsFor: callsFor, signinWords: signinWords, signinWhy: signinWhy, MAKING: MAKING, ASKING: ASKING, CALLS_MS: CALLS_MS, TOKEN_MS: TOKEN_MS, openRooms: openRooms, pastedRooms: pastedRooms, roomChoiceName: roomChoiceName, relabelRooms: relabelRooms, SAVED_LINKS: SAVED_LINKS, NO_CALLS: NO_CALLS,
    helpAsks: helpAsks, dealable: dealable, guestRows: guestRows, unplaced: unplaced, suggestRoom: suggestRoom, standingGroups: standingGroups, roomCount: roomCount, split: split, shuffle: shuffle, isIn: isIn, arrived: arrived, fromGroups: fromGroups, toGroups: toGroups,
    labels: labels, launches: launches, toRelaunch: toRelaunch, again: again, noteArrivals: noteArrivals, whereNow: whereNow, roomActivity: roomActivity, agoText: agoText,
    going: going, goingWords: goingWords, setupOf: setupOf, arrivalsFrom: arrivalsFrom, mergeArrivals: mergeArrivals,
    phase: phase, phaseKey: phaseKey, roomsOpen: roomsOpen, END_CLEARS: END_CLEARS, clearOnEnd: clearOnEnd, roomsQuestion: roomsQuestion };
  // The question a launch's rooms answer (B2): the newest one still open in
  // this session, asked of each person or of the room (setupOf's ask).
  function roomsQuestion(checks, sessionId) {
    var open = (checks || []).filter(function (k) { return k && k.state === 'open' && k.session_id === sessionId; });
    open.sort(function (a, b) { return (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0); });
    return open[0] || null;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.BreakoutsLib = lib;
})(typeof globalThis !== 'undefined' ? globalThis : this);
