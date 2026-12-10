// The rooms, on the main call's stage (ADDON-DESIGN.md, "The rooms";
// research/sessions-loop/K7-breakout-control-center.md), without the page
// around it: who Meet says is in each room's call, who has Human Shaped open,
// the cards the stage draws while rooms run and at the debrief, and the one
// thing each room marks to show. The panel (assets/meet-presence.js,
// assets/addon.js) does the reading and the drawing.
(function (root) {
  var CODE = /^https:\/\/meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})(?:[/?#].*)?$/;
  var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  function cut(t, n) { t = String(t == null ? '' : t).replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; }
  function uniq(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); }

  // A room's call, by its meeting code, which Meet's conference records can
  // be filtered by, so no space name needs keeping.
  function meetCode(url) { var m = CODE.exec(String(url || '').trim()); return m ? m[1] : null; }

  var API = 'https://meet.googleapis.com/v2/';
  // The call's conference going on now: Meet makes a record when the first
  // person joins and ends it when the last leaves.
  function recordsUrl(code) {
    if (!/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(code || '')) return null;
    return API + 'conferenceRecords?pageSize=5&filter=' + encodeURIComponent('space.meeting_code = "' + code + '" AND end_time IS NULL');
  }
  // Who is in that conference right now (no end time yet).
  function participantsUrl(record) {
    if (!/^conferenceRecords\/[A-Za-z0-9_-]{1,200}$/.test(record || '')) return null;
    return API + record + '/participants?pageSize=100&filter=' + encodeURIComponent('latest_end_time IS NULL');
  }
  function liveRecord(body) {
    var list = body && Array.isArray(body.conferenceRecords) ? body.conferenceRecords : [];
    var r = list.filter(function (x) { return x && !x.endTime && typeof x.name === 'string'; })[0];
    return r ? r.name : null;
  }

  // Meet's participants, as people: a Google account's ID (users/123 -> 123),
  // or none for someone joined without one, and the name Meet shows.
  function inCall(body) {
    var list = body && Array.isArray(body.participants) ? body.participants : [], seen = {}, out = [];
    list.forEach(function (p) {
      if (!p || p.latestEndTime) return;
      var u = p.signedinUser, who = u || p.anonymousUser || p.phoneUser || {};
      var id = u && /^users\/([A-Za-z0-9_-]{1,100})$/.exec(u.user || '');
      var gid = id ? id[1] : null;
      var key = gid ? 'g:' + gid : 'n:' + (p.name || Math.random());
      if (seen[key]) return;
      seen[key] = true;
      out.push({ googleId: gid, name: cut(who.displayName || (p.phoneUser ? 'Someone on a phone' : 'Someone'), 60), kind: u ? 'signedin' : p.phoneUser ? 'phone' : 'anonymous' });
    });
    return out;
  }

  // Reading Meet: every twenty seconds while rooms run, from the leader's
  // panel only, slower after each failure, and never again once Google says
  // the token cannot read (a missing scope, or a call not ours).
  var POLL_MS = 20000, MOST_MS = 120000;
  function nextPoll(s) {
    s = s || {};
    if (!s.running || !s.token || s.stopped) return null;
    return Math.min(MOST_MS, POLL_MS * Math.pow(2, Math.min(3, Math.max(0, s.failures | 0))));
  }
  function afterError(status) { return status === 401 || status === 403 ? 'stop' : 'later'; }
  // Google IDs nobody has asked about yet; a miss is kept as null, so the
  // same unknown account is never asked about twice.
  function unknownIds(readings, known) {
    var out = [];
    Object.keys(readings || {}).forEach(function (k) {
      (readings[k] || []).forEach(function (p) { if (p.googleId && !(p.googleId in (known || {})) && out.indexOf(p.googleId) < 0) out.push(p.googleId); });
    });
    return out;
  }

  function opened(presence, id, groupId) {
    return [].concat((presence || {})[id] || []).some(function (p) { return p && p.room === groupId; });
  }
  // Who of a room is where. With Meet's list (meet, an array): in the call,
  // which a panel open in the room's call also proves; in it without Human
  // Shaped open; not in the call; someone else's member visiting (a leader,
  // or someone from another room), by id; and anyone Meet names who is tied
  // to nobody here, by Meet's name. Without it (null: no token, a failed
  // read), the panel's own presence alone, as before.
  function presenceOf(group, presence, meet, google) {
    var ids = uniq(((group && group.group_members) || []).map(function (m) { return m.user_id; }).filter(Boolean));
    var open = ids.filter(function (id) { return opened(presence, id, group.id); });
    if (!Array.isArray(meet)) return { source: 'addon', inCall: open, open: open, notOpened: [], missing: ids.filter(function (id) { return open.indexOf(id) < 0; }), visiting: [], others: [], total: ids.length };
    var there = {}, visiting = [], others = [];
    meet.forEach(function (p) {
      var uid = p.googleId && google ? google[p.googleId] : null;
      if (uid && ids.indexOf(uid) >= 0) there[uid] = true;
      else if (uid) { if (visiting.indexOf(uid) < 0) visiting.push(uid); }
      else others.push(p.name);
    });
    var inCallIds = ids.filter(function (id) { return there[id] || open.indexOf(id) >= 0; });
    return {
      source: 'meet', inCall: inCallIds, open: open,
      notOpened: inCallIds.filter(function (id) { return open.indexOf(id) < 0; }),
      missing: ids.filter(function (id) { return inCallIds.indexOf(id) < 0; }),
      visiting: visiting, others: others, total: ids.length
    };
  }
  function list(names) { return names.length < 2 ? names.join('') : names.length === 2 ? names.join(' and ') : names.slice(0, -1).join(', ') + ', and ' + names[names.length - 1]; }
  // The leader's running list, in words: one count, then who is not where
  // they should be.
  // "You" takes the plural verb ("You are visiting"), like two names do.
  function verb(names, one, many) { return names.length === 1 && names[0] !== 'You' ? one : many; }
  function presenceWords(p, nameOf) {
    var n = nameOf || function (x) { return x; }, notes = [];
    if (p.source === 'addon') return { line: p.inCall.length + ' of ' + p.total + ' there', notes: [] };
    if (p.notOpened.length) notes.push({ kind: 'notopen', text: list(p.notOpened.map(n)) + ' ' + verb(p.notOpened.map(n), 'has', 'have') + ' not opened Human Shaped' });
    if (p.missing.length) notes.push({ kind: 'missing', text: list(p.missing.map(n)) + ' ' + verb(p.missing.map(n), 'is', 'are') + ' not in the call yet' });
    if (p.visiting.length) notes.push({ kind: 'visiting', text: list(p.visiting.map(n)) + ' ' + verb(p.visiting.map(n), 'is', 'are') + ' visiting' });
    if (p.others.length) notes.push({ kind: 'other', text: 'Also in the call: ' + list(p.others) });
    return { line: p.inCall.length + ' of ' + p.total + ' in the call', notes: notes };
  }

  // The one thing a room shows at the debrief: one answer, the whole
  // workbook, the room's board, or a member's app. The database checks the
  // same shape (private.room_pick_ok, migration 20261204050000).
  function pickOk(p) {
    if (!p || typeof p !== 'object') return false;
    var keys = Object.keys(p).sort().join(',');
    if (p.kind === 'answer') return keys === 'block,kind,workbook' && UUID.test(p.workbook) && /^[A-Za-z0-9_-]{1,40}$/.test(p.block);
    if (p.kind === 'workbook') return keys === 'kind,workbook' && UUID.test(p.workbook);
    if (p.kind === 'board') return keys === 'kind';
    if (p.kind === 'app') return keys === 'kind,user' && UUID.test(p.user);
    // The room's screen, shared from /share/ (C5, migration 20261209060000).
    if (p.kind === 'screen') return keys === 'kind,screen' && UUID.test(p.screen);
    return false;
  }
  function samePick(a, b) { return !!a && !!b && a.kind === b.kind && a.workbook === b.workbook && a.block === b.block && a.user === b.user && a.screen === b.screen; }

  // What a room can mark, from what it has made: each answer saved, the
  // whole workbook once it has two, its board, and each member's app.
  // items: [{ workbook, block, q, a }]; apps: { userId: url }; you: this
  // person's id, so their own app reads My app.
  function pickChoices(o) {
    var out = [], items = (o.items || []).filter(function (x) { return x && x.a; });
    items.forEach(function (x) { out.push({ pick: { kind: 'answer', workbook: x.workbook, block: x.block }, label: x.q ? 'Our answer to “' + cut(x.q, 70) + '”' : 'Our answer' }); });
    var wbs = uniq(items.map(function (x) { return x.workbook; }));
    if (items.length > 1 && wbs.length === 1) out.push({ pick: { kind: 'workbook', workbook: wbs[0] }, label: 'Our whole workbook' });
    if (o.board) out.push({ pick: { kind: 'board' }, label: 'Our board' });
    (o.members || []).forEach(function (id) {
      if (!o.apps || !o.apps[id]) return;
      out.push({ pick: { kind: 'app', user: id }, label: id === o.you ? 'My app' : (o.nameOf ? o.nameOf(id) : 'Someone') + '’s app' });
    });
    return out;
  }
  // The marked thing in the leader's and the stage's words.
  function pickLabel(p, items, nameOf) {
    if (!p) return null;
    if (p.kind === 'answer') {
      var x = (items || []).filter(function (i) { return i.workbook === p.workbook && i.block === p.block; })[0];
      return x && x.q ? 'Their answer to “' + cut(x.q, 70) + '”' : 'One of their answers';
    }
    if (p.kind === 'workbook') return 'Their whole workbook';
    if (p.kind === 'board') return 'Their board';
    if (p.kind === 'app') return (nameOf ? nameOf(p.user) : 'Someone') + '’s app';
    if (p.kind === 'screen') return 'Their screen';
    return null;
  }

  // A room's line in the leader's Each room's work (The rooms, rule 6): how
  // many are in it, and what it marked to show, in words, so a line never
  // reads only "Room 1 (2)" (real call, December 4, 2026). label: pickLabel's
  // answer or null; debrief: the rooms are back, so a mark can no longer come.
  function workLine(count, label, debrief) {
    var n = Math.max(0, Number(count) || 0);
    var people = n === 1 ? '1 person' : n + ' people';
    return people + ', ' + (label ? 'shows ' + (/^(Their|One) /.test(label) ? label.charAt(0).toLowerCase() + label.slice(1) : label) : debrief ? 'nothing marked' : 'nothing marked yet');
  }

  // A room's answer to what it was asked (B2), as the card's lines: its one
  // answer, or each person's, with no names. r.reply: { q, a, each: [words] }.
  function said(r) {
    var x = r && r.reply;
    if (!x) return [];
    if (x.a) return [{ q: cut(x.q || '', 90), a: cut(x.a, 220) }];
    return (x.each || []).filter(Boolean).map(function (a) { return { q: cut(x.q || '', 90), a: cut(a, 220) }; });
  }
  function byName(a, b) { return String(a.name || '').localeCompare(String(b.name || ''), undefined, { numeric: true }); }
  // The debrief's order: rooms that marked something first, then the rest,
  // each in room order.
  function debriefOrder(rooms) {
    var all = (rooms || []).slice().sort(byName);
    function shows(r) { return !!(r.pick || said(r).length); }
    return all.filter(shows).concat(all.filter(function (r) { return !shows(r); })).map(function (r) { return r.id; });
  }
  // The room to put up next: the next in order after the one up now that
  // has not been up yet, else the first not yet up, else none.
  function nextRoom(order, shown, current) {
    var s = shown || {}, at = order.indexOf(current);
    for (var i = at + 1; i < order.length; i++) if (!s[order[i]] && order[i] !== current) return order[i];
    for (var j = 0; j < order.length; j++) if (!s[order[j]] && order[j] !== current) return order[j];
    return null;
  }

  // How many rooms have answered each question. questions: [{ workbook,
  // block, q }] in order; a room counts toward a question when it was given
  // that workbook (rooms[i].workbook, or any when unknown).
  function answerCounts(rooms, questions) {
    var many = uniq((questions || []).map(function (q) { return q.workbook; })).length > 1, n = {};
    return (questions || []).map(function (q) {
      n[q.workbook] = (n[q.workbook] || 0) + 1;
      var given = (rooms || []).filter(function (r) { return !r.workbook || r.workbook === q.workbook; });
      var done = given.filter(function (r) { return (r.items || []).some(function (x) { return x.workbook === q.workbook && x.block === q.block && x.a; }); });
      return { label: (many && q.title ? cut(q.title, 24) + ' ' : '') + 'Q' + n[q.workbook], q: cut(q.q || '', 120), n: done.length, of: given.length };
    });
  }

  // The stage's cards. phase: 'running' while rooms run, 'debrief' after the
  // call back. rooms: [{ id, name, prompt, members, people, items, pick,
  // workbook }]. Presence, help, and the room board come only from the
  // leader's panel (who: { roomId: presenceOf(...) }); another person's
  // stage draws the work alone. During rooms a card shows the newest
  // answers; at the debrief, the marked thing. A room given more time (r.own,
  // read through o.breakouts.roomClock with o.clock: { ends, called }) is
  // still running at the debrief, with its own end (The rooms, rule 16).
  function ownClock(o, r) {
    var B = o.breakouts;
    if (!B || !o.clock || r.own == null) return null;
    var c = B.roomClock(o.clock.ends, !!o.clock.called, r.own, o.now == null ? Date.now() : o.now);
    return c.own && c.running ? c.ends : null;
  }
  var SHARING = 'Sharing its screen';
  function cards(o) {
    var nameOf = o.nameOf || function () { return 'Someone'; };
    var rooms = (o.rooms || []).slice().sort(byName).slice(0, 40).map(function (r) {
      var ownEnds = ownClock(o, r), debrief = o.phase === 'debrief' && ownEnds == null;
      // At the debrief everyone is back, so who was in which call no longer matters.
      var p = o.who && !debrief ? o.who[r.id] : null, people;
      if (p) {
        people = (r.members || []).map(function (id) {
          return { name: cut(nameOf(id), 40), state: p.missing.indexOf(id) >= 0 ? 'missing' : p.notOpened.indexOf(id) >= 0 ? 'notopen' : 'in' };
        }).concat(p.visiting.map(function (id) { return { name: cut(nameOf(id), 40), state: 'visiting' }; }))
          .concat(p.others.map(function (nm) { return { name: cut(nm, 40), state: 'other' }; }));
      } else people = (r.people || (r.members || []).map(nameOf)).map(function (nm) { return { name: cut(nm, 40), state: null }; });
      var items = (r.items || []).filter(function (x) { return x && x.a; }), pk = debrief ? r.pick : null;
      // At the debrief a card shows what the room marked: that one answer,
      // its workbook, or only the label for its board or an app.
      if (pk && pk.kind === 'answer') items = items.filter(function (x) { return x.workbook === pk.workbook && x.block === pk.block; });
      else if (pk && pk.kind !== 'workbook') items = [];
      var place = o.places ? o.places[r.id] : null;
      var own = said(r), lines = own.concat(items.map(function (x) { return { q: cut(x.q || '', 90), a: cut(x.a, 220) }; }));
      var card = { id: r.id, name: cut(r.name || 'A room', 60), prompt: cut(r.prompt || '', 160), people: people.slice(0, 14), answers: lines.slice(0, Math.min(14, Math.max(3, own.length))), more: Math.max(0, lines.length - Math.min(14, Math.max(3, own.length))) };
      if (place && place.text && !debrief) card.board = cut(place.text, 80);
      // Something drawn or written on the room's own board is saved work too.
      if (!debrief && r.boardAt) card.drawn = true;
      if (!debrief && o.help && o.help[r.id]) card.asking = true;
      if (ownEnds != null) { card.endsAt = ownEnds; if (o.phase === 'debrief') card.running = true; }
      // A room sharing its screen has something to show (C5); its card says so.
      var sharing = !!(r.pick && r.pick.kind === 'screen');
      if (sharing) card.sharing = true;
      if (debrief && sharing) { card.pick = SHARING; card.shown = !!(o.shown && o.shown[r.id]); }
      else if (debrief) {
        card.pick = pickLabel(r.pick, items, nameOf) || (own.length ? (r.reply.q ? 'Their answer to “' + cut(r.reply.q, 70) + '”' : 'Their answer') : null);
        card.shown = !!(o.shown && o.shown[r.id]);
      }
      return card;
    });
    return { phase: o.phase === 'debrief' ? 'debrief' : 'running', endsAt: isFinite(o.endsAt) ? Number(o.endsAt) : null, rooms: rooms, questions: answerCounts(o.rooms, o.questions).slice(0, 8) };
  }

  var lib = { meetCode: meetCode, recordsUrl: recordsUrl, participantsUrl: participantsUrl, liveRecord: liveRecord, inCall: inCall, POLL_MS: POLL_MS, MOST_MS: MOST_MS,
    nextPoll: nextPoll, afterError: afterError, unknownIds: unknownIds, presenceOf: presenceOf, presenceWords: presenceWords,
    pickOk: pickOk, samePick: samePick, pickChoices: pickChoices, pickLabel: pickLabel, workLine: workLine, debriefOrder: debriefOrder, nextRoom: nextRoom, answerCounts: answerCounts, cards: cards };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.RoomsViewLib = lib;
})(typeof globalThis !== 'undefined' ? globalThis : this);
