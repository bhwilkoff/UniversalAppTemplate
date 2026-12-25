// Open rooms (ADDON-DESIGN.md, "Open rooms"): what the panel, the stage, and
// the room's own page need to know, with no page or network in it. Tested in
// tools/test/room-lib.test.mjs. The room's rules are in tools/rooms.
(function (root) {
  var CODE = /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/;
  var TEMPLATE = 'https://github.com/new?template_owner=humanshaped&template_name=stage-template';
  // An empty deck opens as one slide named for the session, never as
  // ready-made slides nobody wrote (Ben, December 9, 2026: "There is no
  // reason for that to show.").
  var STARTER = '';
  function blank(title) { var t = String(title || '').replace(/\s+/g, ' ').trim(); return '# ' + (t || 'Slide 1') + '\n'; }

  function code(s) { s = String(s == null ? '' : s).trim().toLowerCase(); return CODE.test(s) ? s : null; }
  // The room's address carries its code as the whole query: /room/?abc-defg-hij.
  function codeOfSearch(search) {
    var q = String(search || '').replace(/^\?/, '');
    var named = /(?:^|&)room=([a-z-]+)/.exec(q);
    return code(named ? named[1] : q.split('&')[0]);
  }
  // A code as a person types it into the room page: the Meet code with or
  // without its dashes, in any case, with spaces, or the call's whole link.
  function typed(s) {
    s = String(s == null ? '' : s).trim().toLowerCase();
    var m = /meet\.google\.com\/([a-z-]+)/.exec(s);
    var v = m ? m[1] : s;
    // Three, four, and three (dashes or spaces), or the ten letters together.
    // Words such as "hello there" are not a code.
    if (!/^([a-z]{3}[- ][a-z]{4}[- ][a-z]{3}|[a-z]{10})$/.test(v)) return null;
    var letters = v.replace(/[- ]/g, '');
    return code(letters.slice(0, 3) + '-' + letters.slice(3, 7) + '-' + letters.slice(7));
  }
  function link(origin, c) { return origin + '/room/?' + c; }

  // A room in a room, with no call (research/inroom/ROOM-CODE.md): four
  // characters to join by, from 26 (the consonants B C D F G H J K M N P R S T
  // V W X Z and the digits 2 to 9), typed in any case with spaces or a dash, or
  // carried as the whole query, /room/?K7M2. Six digits made before this still
  // open their room until it ends. Neither is ten letters, so neither can be
  // read as a call's code (abc-defg-hij), and the other way round.
  var SHORT = /^[BCDFGHJKMNPRSTVWXZ2-9]{4}$/, SHORT_LEGACY = /^\d{6}$/;
  function shortOf(s) { var d = String(s == null ? '' : s).replace(/[\s-]/g, '').toUpperCase(); return SHORT.test(d) || SHORT_LEGACY.test(d) ? d : null; }
  function shortOfSearch(search) { var m = /^\??([A-Za-z0-9]{4}|\d{6})(?:&|$)/.exec(String(search || '')); return m ? shortOf(m[1]) : null; }
  // Shown as two pairs, large: K7 M2. Six old digits stay as they were.
  function shortShown(s) { var d = shortOf(s); return d && d.length === 4 ? d.slice(0, 2) + ' ' + d.slice(2) : d; }
  // Show the code (LEADER-DESIGN.md, section 4): what the projector lays over whatever is up
  // while the leader holds the code open. Phones never read it.
  function codeCover(room, origin) {
    if (!room || room.on !== true || room.inperson !== true || room.codeUp !== true) return null;
    var via = room.short || room.code || '', shown = room.short ? shortShown(room.short) : via;
    return { short: room.short || '', shown: shown, url: link(origin || '', via), address: String(origin || '').replace(/^https?:\/\//, '') + '/room', phones: room.phones > 0 ? room.phones : 0 };
  }
  // The second device (research/inroom/PLAN.md, Queue 1): the link a phone
  // opens to become a leader's controller, and the token read back out of it.
  function pairOf(hash) { var m = /(?:^#|&)pair=([0-9a-f]{32})(?:&|$)/.exec(String(hash || '')); return m ? m[1] : null; }
  function pairLink(origin, c, token) { return origin + '/room/?' + c + '&in=room#pair=' + token; }
  // Keeps the screen on while a leader's phone runs the room, asked again when
  // the page comes back (the browser lets go of it when the page is hidden).
  // A browser with no Screen Wake Lock does without; nothing is shown.
  function keepAwake(nav, doc) {
    var lock = null, on = false;
    function ask() {
      if (!on || !nav || !nav.wakeLock || typeof nav.wakeLock.request !== 'function' || (lock && !lock.released)) return;
      try { Promise.resolve(nav.wakeLock.request('screen')).then(function (l) { lock = l; }, function () { lock = null; }); } catch (e) { lock = null; }
    }
    if (doc && doc.addEventListener) doc.addEventListener('visibilitychange', function () { if (!doc.hidden) ask(); });
    return { start: function () { on = true; ask(); }, stop: function () { on = false; if (lock && lock.release) { try { lock.release(); } catch (e) {} } lock = null; }, held: function () { return !!lock && !lock.released; } };
  }
  // The room's page in a room: the panel alone, one connection per phone.
  function inRoom(search) { return /(?:^\?|&)in=room(?:&|$)/.test(String(search || '')); }
  function roomLink(origin, c) { return origin + '/room/?' + c + '&in=room'; }
  // The projector's stage (/stage/?<code>): the open room's stage, unframed.
  function projectorUrl(origin, c) { return origin + '/stage/?' + c; }
  // Which room a short code opens, from the rooms Worker; null when they open
  // none (never made, or their room has ended).
  function resolveShort(fetcher, base, digits) {
    digits = shortOf(digits);
    if (!digits) return Promise.resolve(null);
    return Promise.resolve(fetcher(String(base).replace(/\/$/, '') + '/join/' + digits)).then(function (r) { return r && r.ok ? r.json() : null; })
      .then(function (j) { return j && j.ok ? code(j.code) : null; }, function () { return null; });
  }
  // The host key: made in the leader's browser, carried to a controller only
  // after the # (#lead=<key>), which no browser sends to a server; the room
  // holds only its SHA-256 (keyHash, sent with the ready session).
  function leadOf(hash) { var m = /(?:^#|&)lead=([0-9a-f]{32})(?:&|$)/.exec(String(hash || '')); return m ? m[1] : null; }
  function hostKey(c) { var b = new Uint8Array(16); (c || root.crypto).getRandomValues(b); return Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
  function keyHash(key, c) {
    return (c || root.crypto).subtle.digest('SHA-256', new TextEncoder().encode(String(key))).then(function (b) {
      return Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    });
  }
  // A new room's code, in the shape every room takes (three, four, three
  // letters), and the body that makes it ready in a room with no call: the
  // key's hash and the in-person mark, never the key itself.
  function newRoomCode(c) {
    var b = new Uint8Array(10); (c || root.crypto).getRandomValues(b);
    var l = Array.prototype.map.call(b, function (x) { return String.fromCharCode(97 + (x % 26)); }).join('');
    return l.slice(0, 3) + '-' + l.slice(3, 7) + '-' + l.slice(7);
  }
  function inRoomBody(session, file, hash) { return JSON.stringify({ session: session, file: file, keyHash: hash, inperson: true }); }
  function socket(base, c) { return String(base).replace(/^http/, 'ws').replace(/\/$/, '') + '/room/' + c; }

  // owner/name from what a person pasted: the pair, or any GitHub address.
  function repoOf(text) {
    var t = String(text || '').trim().replace(/^https?:\/\/(www\.)?github\.com\//i, '').replace(/\.git$/i, '').replace(/\/+$/, '');
    var m = /^([A-Za-z0-9][A-Za-z0-9-]{0,38})\/([A-Za-z0-9._-]{1,100})(?:\/.*)?$/.exec(t);
    return m && !/^\.+$/.test(m[2]) ? { owner: m[1], repo: m[2], name: m[1] + '/' + m[2] } : null;
  }
  // What a person pasted to show on the stage, read the way they meant it: a
  // GitHub account (its sites), a repository or a file in one, or any website.
  function siteOf(text) {
    var t = String(text || '').trim();
    if (!t) return null;
    if (!/[.:]/.test(t.split('/')[0])) {
      var bare = repoOf(t);
      if (bare && t.split('/').length === 2) return { kind: 'repo', owner: bare.owner, repo: bare.repo, path: '' };
      if (/^@?[A-Za-z0-9][A-Za-z0-9-]{0,38}$/.test(t)) return { kind: 'user', owner: t.replace(/^@/, '') };
      return null;
    }
    var u;
    try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : 'https://' + t); } catch (e) { return null; }
    if (!/^https?:$/.test(u.protocol)) return null;
    var host = u.hostname.toLowerCase(), parts = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    if (host === 'github.com' || host === 'www.github.com') {
      if (parts.length === 1) return { kind: 'user', owner: parts[0] };
      var r = parts.length >= 2 ? repoOf(parts[0] + '/' + parts[1]) : null;
      if (!r) return null;
      var rest = parts.slice(2);
      return { kind: 'repo', owner: r.owner, repo: r.repo, path: (rest[0] === 'blob' || rest[0] === 'tree') ? rest.slice(2).join('/') : '' };
    }
    if (host === 'raw.githubusercontent.com' && parts.length >= 3) {
      var rr = repoOf(parts[0] + '/' + parts[1]);
      return rr ? { kind: 'repo', owner: rr.owner, repo: rr.repo, path: parts.slice(3).join('/') } : null;
    }
    u.protocol = 'https:';
    return { kind: 'url', url: u.href };
  }
  // A repository's GitHub Pages address, from what GitHub says of it.
  function pagesUrl(r, path) {
    var own = r.repo.toLowerCase() === r.owner.toLowerCase() + '.github.io';
    var base = r.homepage && /^https:\/\//.test(r.homepage) ? r.homepage.replace(/\/?$/, '/') : 'https://' + r.owner.toLowerCase() + '.github.io/' + (own ? '' : r.repo + '/');
    return base + String(path || '').replace(/^\/+/, '').replace(/(^|\/)index\.html$/, '$1');
  }
  // The file to show from a repository with no site: a page named, or the
  // index.html of the folder named, or the repository's own.
  function pageFile(path) {
    var p = String(path || '').replace(/^\/+|\/+$/g, '');
    return !p ? 'index.html' : /\.html?$/i.test(p) ? p : p + '/index.html';
  }

  function commitUrl(r) { return 'https://api.github.com/repos/' + r.owner + '/' + r.repo + '/commits/HEAD'; }
  function rawUrl(r, sha, file) { return 'https://raw.githubusercontent.com/' + r.owner + '/' + r.repo + '/' + sha + '/' + file; }
  function editUrl(r, file) { return 'https://github.com/' + r.owner + '/' + r.repo + '/edit/HEAD/' + file; }
  // raw.githubusercontent.com will not serve a script or a style as one, and
  // jsDelivr will, so a page's own files load from there at the same commit.
  function assetBase(r, sha, file) { var dir = String(file || '').replace(/[^/]*$/, ''); return 'https://cdn.jsdelivr.net/gh/' + r.owner + '/' + r.repo + '@' + sha + '/' + dir; }
  function withBase(html, base) {
    var tag = '<base href="' + base + '">';
    var s = String(html || '');
    if (/<head[^>]*>/i.test(s)) return s.replace(/<head[^>]*>/i, function (m) { return m + tag; });
    return tag + s;
  }

  // A deck as the room holds it, without the theme lines the stage adds.
  function deckBody(d) { return String(d || '').replace(/^---\n[\s\S]*?\n---\n/, ''); }

  // The first heading of a talk, for its title.
  function titleOf(text) {
    var m = /^#{1,3}\s+(.+?)\s*(\{.*\})?\s*$/m.exec(String(text || ''));
    return m ? m[1].replace(/^:[a-z0-9-]+:\s*/, '').slice(0, 120) : '';
  }

  // A stop in the talk: { slide, shown }, with shown 0 for the whole slide, the
  // way the stage reads it.
  function stops(frames) {
    return (frames || []).map(function (f) { return { slide: f.slide, shown: isFinite(f.shown) ? f.shown : 0 }; });
  }
  function stopAt(list, at, shown) {
    for (var i = 0; i < list.length; i++) if (list[i].slide === at && list[i].shown === shown) return i;
    return 0;
  }

  // What the host's one button does next.
  // s.planNext ({ title, part }): a planned session's next part, which the
  // button offers once there is no slide left to move to here (found
  // rehearsing a demo: the last slide read "Last slide" and a model on the
  // stage offered "Back to the slides" while the next part waited in the list).
  // s.planned: a session from a file is in hand, and s.partKind is the kind
  // of the part on now. Its button follows the file's parts alone (ADDON-
  // DESIGN.md, Open rooms, rule 17): slides are a step only in a part that
  // is slides, and a last part that is not says Last part.
  // A timer in a room in person that ran out stays up a few seconds, then every device lets it go on its own.
  var CLOCK_GRACE = 5000;
  function clockLive(room, now) {
    if (!room || !room.clock) return null;
    if (room.inperson === true && typeof room.clock.endsAt === 'number' && (now == null ? Date.now() : now) - room.clock.endsAt > CLOCK_GRACE) return null;
    return room.clock;
  }
  function nextStep(room, s) {
    s = s || {};
    if (s.inperson && s.live) return liveStep(room, s);
    // A Live presentation's projector is its stage and joins by itself, so the
    // button never waits on a stage; before the first part it starts the first one.
    if (!s.stageOn && !s.inperson) return { label: 'Open the main stage', act: 'stage' };
    if (room.show === 'question' && !(room.question && room.question.open === false)) return { label: 'Close the question', act: 'close' };
    var nx = s.planNext ? { label: 'Next: ' + s.planNext.title, act: 'part', part: s.planNext.part, kind: s.planNext.kind } : null;
    if (s.inperson && s.planned && s.partKind == null && nx) return { label: 'Start: ' + s.planNext.title, act: 'part', part: s.planNext.part, kind: s.planNext.kind };
    if (s.planned && s.partKind && s.partKind !== 'talk') return nx || { label: 'Last part', act: null, disabled: true };
    var step = slideStep(room, s);
    if (nx && step.act !== 'next') return nx;
    return step;
  }
  // A Live presentation's one button (research/inroom/LEADER-DESIGN.md, section 3). s.live: the session is the path
  // of its parts, so the button is Start, Next, the question's own move, Wrap up, then End.
  // s.wrapping, s.armed, s.risk: the last step and its two presses; s.quizStep: the quiz's primary move { id, label }.
  function liveStep(room, s) {
    if (s.wrapping) {
      return s.armed ? { label: s.risk ? 'End and erase' : 'End now', act: 'end' } : { label: 'End Live presentation', act: 'arm' };
    }
    if (s.quizStep) return { label: s.quizStep.label, act: 'quiz', id: s.quizStep.id };
    if (room.show === 'question' && !(room.question && room.question.open === false)) return { label: 'Close the question', act: 'close' };
    var pn = s.planNext;
    var nx = pn ? { label: (s.partKind == null && s.planned ? 'Start: ' : 'Next: ') + pn.title, act: 'part', part: pn.part, kind: pn.kind, kindWord: pn.kindWord } : null;
    if (!s.planned) {
      var plain = slideStep(room, s);
      return plain;
    }
    if (s.partKind == null) return nx || { label: 'Wrap up', act: 'wrap' };
    if (s.partKind !== 'talk') return nx || { label: 'Wrap up', act: 'wrap' };
    var step = slideStep(room, s);
    if (step.act === 'next') return step;
    return nx || { label: 'Wrap up', act: 'wrap' };
  }
  function slideStep(room, s) {
    var list = s.stops || [];
    if (room.show !== 'slides') {
      if (!list.length) return { label: 'Write your slides', act: 'talk' };
      return { label: room.at > 0 || room.shown ? 'Back to the slides' : 'Start the slides', act: 'slides' };
    }
    if (!list.length) return { label: 'Write your slides', act: 'talk' };
    var i = stopAt(list, room.at, room.shown);
    if (i >= list.length - 1) return { label: 'Last slide', act: null, disabled: true };
    // Within a slide that builds (point by point, or kinetic), the next press
    // brings the next point, as the cohort panel says.
    return { label: list[i + 1].slide === list[i].slide ? 'Next point' : 'Next slide', act: 'next', to: list[i + 1] };
  }

  function people(room) { return (room && room.people) || []; }

  // ------------------------------------------------------------------
  // Breakout rooms (ADDON-DESIGN.md, Open rooms, rule 11 and after). The
  // main call's room keeps room.breakout (tools/rooms/room-logic.js
  // publicBreakout); the host also gets who is where (hostRooms). These turn
  // them into what the cohort's own views draw: Breakouts.roomRow for the
  // host's running list, RoomsViewLib.cards for The rooms on the stage.
  // ------------------------------------------------------------------

  // Where the rooms are, by this device's clock: running, coming back (the
  // clock reached zero, or the host called everyone back), or ended.
  function roomsPhase(b, now) {
    if (!b) return null;
    if (b.ended) return { phase: 'ended', because: null };
    if (b.called) return { phase: 'back', because: 'called' };
    if (b.endsAt != null && b.endsAt <= now) return { phase: 'back', because: 'time' };
    return { phase: 'running', because: null };
  }
  // A mark that is a web address is shown as that page; anything else as words.
  function markLink(text) { var t = String(text || '').trim(); return /^https:\/\/\S+$/.test(t) && t.length <= 2000 ? t : null; }
  function markWords(mark) {
    if (!mark || !mark.text) return null;
    var u = markLink(mark.text);
    if (!u) return mark.text;
    try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return u; }
  }
  // Each room's people by name, as dealt.
  function roomNames(r) { return (r.members || []).map(function (id, k) { return (r.names && r.names[k]) || 'Someone'; }); }
  function nameIn(b, id) {
    var n = null;
    (b && b.rooms || []).some(function (r) { var k = (r.members || []).indexOf(id); if (k >= 0) n = (r.names && r.names[k]) || null; return k >= 0; });
    return n || 'Someone';
  }
  // Who has Human Shaped open in each room's call, in the shape the cohort's
  // presence takes ({ id: [{ room }] }), keyed by the room's place.
  function roomsPresence(h) {
    var out = {};
    ((h && h.here) || []).forEach(function (ids, i) { (ids || []).forEach(function (id) { (out[id] = out[id] || []).push({ room: String(i) }); }); });
    return out;
  }
  // The rooms as the cohort's groups, for the shared views and Meet's reading.
  function roomsAsGroups(b) {
    return ((b && b.rooms) || []).map(function (r, i) { return { id: String(i), name: r.name, prompt: r.prompt, breakout: true, meet_url: r.link, group_members: (r.members || []).map(function (id) { return { user_id: id }; }) }; });
  }
  // Meet's list ties a name to someone here only by the name they typed:
  // open rooms have no accounts. The whole name, or else a first name that
  // only one person in the room has. -> { readings, google } in the shape
  // RoomsViewLib.presenceOf takes.
  function meetTies(readings, b) {
    function norm(t) { return String(t || '').toLowerCase().replace(/\s+/g, ' ').trim(); }
    function first(t) { return norm(t).split(' ')[0] || ''; }
    var out = {}, google = {};
    Object.keys(readings || {}).forEach(function (k) {
      var r = b && b.rooms ? b.rooms[Number(k)] : null;
      var people = r ? (r.members || []).map(function (id, i) { return { id: id, name: (r.names && r.names[i]) || '' }; }).filter(function (p) { return p.name; }) : [];
      out[k] = (readings[k] || []).map(function (p) {
        var whole = people.filter(function (x) { return norm(x.name) === norm(p.name); });
        var firsts = whole.length ? whole : people.filter(function (x) { return first(x.name) && first(x.name) === first(p.name); });
        if (firsts.length !== 1) return { googleId: null, name: p.name, kind: p.kind };
        var key = 'room:' + firsts[0].id;
        google[key] = firsts[0].id;
        return { googleId: key, name: p.name, kind: p.kind };
      });
    });
    return { readings: out, google: google };
  }
  // The host's running list, a row a room, for Breakouts.roomRow. meet: {
  // readings, google } from Meet's own list, or null.
  function runRows(b, h, meet, now, libs) {
    var RV = libs && libs.view, BL = libs && libs.breakouts, quietMs = 5 * 60000;
    var presence = roomsPresence(h), groups = roomsAsGroups(b);
    var nameOf = function (id) { return nameIn(b, id); };
    // Arrivals, drops, and wrong breakouts from Meet's own records (ADDON-DESIGN.md,
    // Who came, from Meet's own records): libs.attendance from MeetPresence,
    // tied by typed names across every breakout.
    var MA = libs && libs.attendanceLib, came = null, tie = null;
    if (MA && libs.attendance) {
      tie = MA.nameTie(groups.map(function (g, i) { var r = b.rooms[i]; return { id: g.id, members: (r.members || []).map(function (id, k) { return { id: id, name: (r.names && r.names[k]) || '' }; }) }; }));
      came = MA.roomNotes({ rooms: groups.map(function (g) { return { id: g.id, name: g.name, members: g.group_members.map(function (m) { return m.user_id; }) }; }),
        people: libs.attendance, tie: tie, nameOf: nameOf, launchedAt: b.at, now: now });
    }
    return groups.map(function (g, i) {
      var r = b.rooms[i], ask = ((h && h.help) || []).filter(function (x) { return x.room === i; })[0] || null;
      var pres = RV ? RV.presenceOf(g, presence, meet && meet.readings ? meet.readings[g.id] : null, meet ? meet.google : null) : null, cn = came && came[g.id];
      if (pres && cn && cn.wrong.length) {
        var away = (libs.attendance[g.id] || []).filter(function (p) { return cn.wrong.indexOf(tie(p, g.id)) >= 0; }).map(function (p) { return p.name; });
        pres.others = pres.others.filter(function (nm) { return away.indexOf(nm) < 0; });
        pres.visiting = pres.visiting.filter(function (id) { return cn.wrong.indexOf(id) < 0; });
      }
      var pw = RV ? RV.presenceWords(pres, nameOf)
        : { line: ((h && h.here && h.here[i]) || []).length + ' of ' + r.members.length + ' there', notes: [] };
      if (cn) pw = { line: pw.line, notes: pw.notes.concat(cn.notes) };
      var ev = [];
      Object.keys((h && h.seen) || {}).forEach(function (k) { if (k.indexOf(i + ':') === 0) ev.push({ what: nameOf(k.slice(String(i).length + 1)) + ' arrived', at: h.seen[k] }); });
      if (ask) ev.push({ what: 'Asked for help', at: ask.at });
      if (r.answer) ev.push({ what: 'Answered', at: r.answer.at });
      var thread = (h && h.threads && h.threads[i]) || [];
      thread.forEach(function (m) { if (m.from === 'room') ev.push({ what: 'Sent a message', at: m.at }); });
      var phase = roomsPhase(b, now).phase, q = r.asked || b.question || null, RP = libs && libs.posts;
      // What the room sent up, as rows (B3): its messages, the host's replies,
      // and its answer, newest first, never bare text.
      var posts = RP ? RP.rows(RP.fromRelay({ name: r.name, answer: r.answer, answerBy: h && h.answerBy ? h.answerBy[i] : null }, thread, q && q.by === 'room' ? q : null, { textOf: libs.textOf }), now) : null;
      var asked = q && q.by === 'each' ? ((h && h.answered && h.answered[i]) || []).length : null;
      // A workbook sent to the room (Sending content into the rooms): how many of its blocks it answered.
      var wb = h && h.wb && h.wb[i], wn = wb ? Object.keys(wb.a || {}).filter(function (k) { var v = wb.a[k]; return v != null && v !== '' && !(Array.isArray(v) && !v.length); }).length : 0;
      if (wb && wb.at && wn) ev.push({ what: 'Saved work', at: wb.at });
      return {
        name: r.name, prompt: r.prompt, sent: r.sent || null, line: pw.line, names: roomNames(r).join(', '), notes: pw.notes,
        back: ((h && h.back && h.back[i]) || []).map(nameOf),
        work: asked != null ? asked + ' of ' + r.members.length + ' answered “' + (q.prompt.length > 60 ? q.prompt.slice(0, 59) + '…' : q.prompt) + '”'
          : wn ? wn + (wn === 1 ? ' answer' : ' answers') + ' in their workbook' : null,
        posts: posts, thread: thread,
        activity: BL && phase === 'running' ? BL.roomActivity(ev, b.at, now, quietMs) : null,
        help: ask ? { who: ask.name || 'Someone', going: ask.going ? (ask.going === (libs && libs.hostName) ? 'You are going' : ask.going + ' is going') : null } : null,
        visit: phase !== 'ended' ? r.link : null
      };
    });
  }
  // The rooms on the main stage (ADDON-DESIGN.md, The rooms): every room's
  // card while they run and at the debrief, or one room put up. h is the
  // host's own reading (who is where, and calls for the host); every other
  // stage draws the rooms' work alone.
  // A room's answer to what it was asked (B2), as words: its own words (the
  // mark, from a relay before answers), its one answer, or each person's,
  // with no names. -> { q, a } or { q, each } or null.
  function roomAnswer(b, r) {
    var q = r.asked || b.question || null, a = r.answer || (r.mark ? { body: r.mark.text, at: r.mark.at } : null);
    var RP = root.RoomPostsLib, LL = root.LiveLib;
    function words(x) { return RP && LL && q ? LL.answerText(q, RP.toRow(q.kind, x)) || '' : ''; }
    if (q && q.by === 'each') return { q: q.prompt, each: (r.each || []).map(words).filter(Boolean) };
    if (!a) return q ? { q: q.prompt } : null;
    return { q: q ? q.prompt : '', a: a.body != null ? a.body : words(a.a) };
  }
  function answered(rep) { return !!(rep && (rep.a || (rep.each && rep.each.length))); }
  // BL: BreakoutsLib, for a room's own end once the host gave it more time.
  function roomsStage(b, h, now, RV, BL) {
    var p = roomsPhase(b, now), debrief = p.phase !== 'running';
    if (b.up != null && b.rooms[b.up]) {
      var r = b.rooms[b.up], rep = roomAnswer(b, r);
      // The room's screen, once the host put it up (C5); when it stops, the
      // room's card says so.
      var SL = root.RoomScreenLib, scr = SL ? SL.stageFor(r.name, r.screen, b.upScreen, root.location && root.location.origin) : null;
      if (scr && scr.url) return { mode: 'app', part: null, who: r.name, url: scr.url, note: null };
      var items = !answered(rep) ? [] : rep.a ? [{ q: rep.q || '', a: rep.a }] : rep.each.map(function (x) { return { q: rep.q || '', a: x }; });
      return { mode: 'room', part: null, room: { name: r.name, people: roomNames(r), shows: scr ? scr.stopped : items.length ? null : 'No answer yet', items: items } };
    }
    if (!RV) return { mode: 'blank', part: null };
    var help = {};
    ((h && h.help) || []).forEach(function (x) { help[String(x.room)] = true; });
    var who = null;
    if (h && !debrief) {
      var presence = roomsPresence(h);
      who = {};
      roomsAsGroups(b).forEach(function (g) { who[g.id] = RV.presenceOf(g, presence, null, null); });
    }
    var v = RV.cards({
      phase: debrief ? 'debrief' : 'running', endsAt: b.endsAt, who: who, help: help, shown: b.shown || {},
      clock: b.ended ? null : { ends: b.endsAt, called: !!b.called }, now: now, breakouts: BL || null,
      nameOf: function (id) { return nameIn(b, id); },
      rooms: b.rooms.map(function (r, i) {
        var rep = roomAnswer(b, r);
        // A website in a room's words shows as its site, not its address.
        if (rep && rep.a && !(r.asked || b.question)) rep = { q: '', a: markWords({ text: rep.a }) };
        return { id: String(i), name: r.name, prompt: r.prompt, members: r.members, people: roomNames(r), items: [], pick: r.screen ? { kind: 'screen', screen: r.screen } : null, reply: answered(rep) ? rep : null, own: r.ownEnds || null };
      })
    });
    // A room's own words are words or a link, not a saved answer.
    v.rooms.forEach(function (c) {
      var r = b.rooms[Number(c.id)], rep = r ? roomAnswer(b, r) : null;
      if (debrief && !c.running && !c.sharing && answered(rep) && !(r.asked || b.question)) c.pick = markLink(rep.a) ? 'Their link' : 'Their words';
    });
    return { mode: 'rooms', part: null, rooms: v };
  }
  // How many have the room open, in words that say what the relay counts
  // (ADDON-DESIGN.md, Open rooms, rule 20). The relay knows a browser
  // by the room key in its storage, and Chrome keeps a Meet panel's storage
  // apart from humanshaped.org's own, so one person with Meet's panel and
  // /room/ open is two keys, under two names (real call, December 4, 2026:
  // "3 here" for two people). A tab is what it can count; a person it cannot.
  // n is the learners' tabs, the host's own left out, as the answer meter
  // counts them ("Open in 2 tabs" beside "1 of 1 tabs answered", same call),
  // and nothing is said until there is one.
  // "2 open", with HERE_TIP as its tooltip: it counts browser tabs, not people
  // (Ben, December 5, 2026).
  var HERE_TIP = 'Counts browser tabs with this session open, not people.';
  function here(n) { return n > 0 ? n + ' open' : ''; }

  // What a stage draws for a room. A person who has not answered sees no count
  // until they have, so nobody answers with the crowd; the host always sees it.
  function toView(room, c) {
    c = c || {};
    var A = c.addon, lc = clockLive(room), part = lc ? { key: 'clock', name: lc.label || '', endsAt: lc.endsAt } : null;
    var rc = roomCallView(room, c.breakout, A);
    if (rc) return rc;
    if (!room.on) return { mode: 'roomwelcome', part: null, waiting: true, title: '', host: '' };
    // A room in person (research/inroom): Look up and Turn to your neighbor
    // take the whole stage, and a second round shows beside the first.
    var moves = root.RoomMoves || (typeof require === 'function' ? require('./room-moves-lib.js') : null);
    var calmed = moves && moves.projector(room, Date.now());
    if (calmed) return Object.assign({ part: null }, calmed);
    // Photo to the board: the leader put pictures up. The pictures themselves reach the projector in a message of their own.
    if (moves && moves.inPerson(room) && room.photos && room.photos.shown > 0) return { mode: 'photos', part: null, count: room.photos.shown };
    var tables = root.RoomTables || (typeof require === 'function' ? require('./room-tables-lib.js') : null);
    var grouped = tables && !(tables.quizUp && tables.quizUp(room)) && tables.projector(room);
    if (grouped) return Object.assign({ part: null }, grouped);
    var both = moves && moves.rounds(room);
    if (both && room.show === 'question') return { mode: 'rounds', part: null, rounds: both };
    if (room.show === 'rooms' && room.breakout) return roomsStage(room.breakout, c.rooms || null, Date.now(), root.RoomsViewLib || c.roomsView || null, root.BreakoutsLib || c.breakouts || null);
    if (room.show === 'slides' && c.talk) return { mode: 'slides', part: part, slides: { text: c.talk, at: room.at, shown: room.shown } };
    // Pick for discussion: one answer the host put up, with no name, on the
    // slide the room is on when it is a dot or a mark. Words or a choice sit
    // above the question while it is open; anything else is alone.
    var pinned = room.show === 'answer' && room.pin && room.question && A && A.pickedAnswer
      ? A.pickedAnswer(room.question, room.pin.answer, { slide: (room.question.kind === 'dot' || room.question.kind === 'mark') && c.talk ? { text: c.talk, at: room.at, shown: room.shown } : null })
      : null;
    if (pinned && (pinned.kind || !room.question.open)) return { mode: 'answer', part: part, answer: pinned };
    // A closed question stays up with its answers until the host moves on.
    if ((room.show === 'question' || pinned) && room.question && (room.question.open || room.show === 'question') && A) {
      var q = room.question, isHost = room.host === c.you;
      // A projector shows what the host reveals, and is never answered on.
      var hide = !isHost && !c.mine && !c.projector;
      // Seeing after answering: until this person's answer has reached the
      // room, it sends how many have answered and no results to draw.
      var results = {}; if (!(q.seeAfter && room.summary && Object.keys(room.summary).length < 2)) results[q.id] = room.summary || { total: 0 };
      // Place your stones, placed again after talking: the first time's stones, as a line.
      var was = q.kind === 'spend' && q.of && room.first && room.first.id === q.of && room.first.summary ? { id: q.of, state: 'closed', kind: q.kind, prompt: q.prompt, choices: q.choices, points: q.points } : null;
      if (was) results[q.of] = room.first.summary;
      var v = A.stageView({
        part: part, onStage: { kind: 'check', id: q.id, results: !q.open }, answerable: !isHost && !c.projector && q.open, results: results,
        mineOf: function () { return c.mine || null; },
        // A dot or mark question is answered on the slide the room is on.
        besideSlides: (q.kind === 'dot' || q.kind === 'mark') && c.talk ? { text: c.talk, at: room.at, shown: room.shown } : null,
        checks: [{ id: q.id, state: q.open ? 'open' : 'closed', kind: q.kind, prompt: q.prompt, choices: q.choices, points: q.points, show_tally: q.reveal && !hide, see_after: q.seeAfter === true, lifted: q.lifted || [], rerun_of: was ? q.of : null }].concat(was || []),
        gatheredOf: function () { return (room.summary || {}).total; }
      });
      v.host = isHost;
      if (pinned && v.mode === 'check') v.shown = pinned;
      return v;
    }
    if (room.show === 'draw') return { mode: 'roomdraw', part: part };
    // A workbook is answered in each person's own panel; the stage says so.
    if (room.show === 'workbook' && room.workbook) return { mode: 'card', part: null, card: { body: 'Answer “' + room.workbook.title + (room.inperson ? '” on your own screen.' : '” in ' + (c.here ? 'the panel.' : 'the Human Shaped panel beside the call.')), endsAt: part ? part.endsAt : null } };
    if (room.show === 'board') return { mode: 'roomboard', part: part, prompt: room.board || '', notes: isQuestions(room.board) ? (room.notes || []).map(function (n) { return Object.assign({}, n, { name: '' }); }) : room.notes || [], you: c.you, host: room.host === c.you, questions: isQuestions(room.board) };
    // Video together: every stage plays its own copy, steered toward the room's.
    if (room.show === 'video' && room.video) return { mode: 'video', part: part, video: room.video, lead: room.host === c.you };
    // A model the leader shows is moved from the host's own stage alone.
    var led = room.page ? Object.assign({}, room.page, { lead: room.host === c.you }) : null;
    // A page for everyone to open in their own tab is a card, never framed
    // (ADDON-DESIGN.md, "Showing a learner's app").
    if (room.show === 'page' && room.page && room.page.tab && /^https:\/\//.test(room.page.url || '')) {
      var th = ''; try { th = new URL(room.page.url).hostname.replace(/^www\./, ''); } catch (e) {}
      return { mode: 'tab', part: part, who: room.page.name || th, url: room.page.url, name: th };
    }
    if (room.show === 'page' && room.page) return { mode: 'page', part: part, page: led, mstate: room.mstate || null, html: room.page.owner || room.page.url ? null : (c.html || '') };
    if (room.show === 'card' && room.card) return { mode: 'card', part: null, card: { body: room.card, endsAt: part ? part.endsAt : null } };
    // A clock on a clear stage is the stage: large, with what it is for.
    if (room.show === 'blank') return part ? { mode: 'part', part: part, roomClock: true } : { mode: 'blank', part: null };
    return { mode: 'roomwelcome', part: part, title: room.title, purpose: room.purpose || '', when: room.when || '', host: room.hostName, goals: Array.isArray(room.goals) ? room.goals.slice(0, 8) : [], keeps: room.keeps === true };
  }

  // A breakout room's own call (ADDON-DESIGN.md, The rooms, rule 8): with no
  // session of its own, its stage shows the room's drawing with the rooms'
  // clock as the pill, and the way back after the call back. b is what this
  // person's panel heard from the main call's room: { phase, endsAt }.
  function roomCallView(room, b, A) {
    if (!b || room.on) return null;
    if (b.phase === 'back') return { mode: 'card', part: null, card: { body: 'Come back to the main call', endsAt: null } };
    if (b.phase !== 'running') return null;
    // What the room was sent fills its stage (Sending content into the rooms,
    // rule 3); a sent board is the room's drawing once someone puts it up.
    var sent = A && A.sentView && b.sent && b.sent.kind !== 'board' ? A.sentView(b.sent, { endsAt: b.endsAt, roomCall: true, mstate: room.mstate || null }) : null;
    if (sent) return sent;
    // A breakout room's own call, before its board is up: the room, what it
    // was asked, and its clock, never "has not started" (found live, December 9, 2026).
    if (room.show !== 'draw') return { mode: 'scene', part: typeof b.endsAt === 'number' ? { key: 'clock', name: '', endsAt: b.endsAt } : null, scene: { eyebrow: 'Your room', title: b.name || 'Your room', lines: [b.prompt, b.ask].filter(Boolean), items: [], note: null, board: null } };
    return { mode: 'roomdraw', part: typeof b.endsAt === 'number' ? { key: 'clock', name: '', endsAt: b.endsAt } : null };
  }

  // Between a person's own panel and their own stage, through Meet's frame
  // messages: the two do not share this browser's storage inside Meet
  // (measured November 6, 2026). Kinds: hello (stage asks), you (the panel's
  // room identity, and whether the slides are being edited), edit, deck, done,
  // and go: the panel sends a stage of the other kind (a cohort's, or an open
  // room's) to the stage this call runs now, after a switch of sessions.
  var FRAME = 'hs-room-frame', KINDS = ['hello', 'you', 'edit', 'deck', 'done', 'go', 'room'];
  var STAGE_PAGE = /^\/addon\/stage\/(\?room=[a-z]{3}-[a-z]{4}-[a-z]{3})?$/;
  function frameMessage(k, data) { return JSON.stringify(Object.assign({}, data || {}, { type: FRAME, k: k })); }
  function readFrame(payload) {
    var m;
    try { m = JSON.parse(payload); } catch (e) { return null; }
    if (!m || m.type !== FRAME || KINDS.indexOf(m.k) < 0) return null;
    if (m.k === 'you' && !(typeof m.secret === 'string' && /^[0-9a-f]{32}$/.test(m.secret))) return null;
    if (m.text != null && typeof m.text !== 'string') return null;
    if (m.k === 'go' && !STAGE_PAGE.test(String(m.url || ''))) return null;
    // room: a breakout room's phase and clock, from this person's panel.
    if (m.k === 'room') {
      if (m.phase !== 'running' && m.phase !== 'back' && m.phase !== null) return null;
      if (m.endsAt != null && !(typeof m.endsAt === 'number' && isFinite(m.endsAt))) return null;
      // What the room was sent; the stage draws it only through sentView.
      if (m.sent != null && (typeof m.sent !== 'object' || Array.isArray(m.sent))) return null;
    }
    return m;
  }

  // How long to wait before reconnecting: at least a second, doubling to a
  // minute, spread at random so a call's sockets do not return together. A
  // socket counts as healthy again only after thirty steady seconds, so a room
  // that answers and then drops cannot pull every client back at once.
  function retryDelay(tries, r) {
    var base = Math.min(60000, 1000 * Math.pow(2, Math.max(0, tries || 0)));
    return Math.round(Math.max(1000, Math.min(60000, base * (0.5 + (r == null ? Math.random() : r)))));
  }
  function steady(openMs) { return openMs >= 30000; }
  // A copy of the site on this computer is refused by the live rooms (their
  // ORIGINS), so it stops asking. One left open asked for hours (November 24, 2026).
  function refusedHere(tries, pageHost, rooms) {
    var local = /^(localhost|127\.0\.0\.1|\[::1\])$/;
    return tries >= 5 && local.test(pageHost || '') && !local.test(new URL(rooms).hostname);
  }

  // Questions for everyone (ADDON-DESIGN.md) is Propose and vote opened with
  // this prompt; with it, nobody's name shows and the words say question.
  var QUESTIONS = 'What would you like to ask?';
  function isQuestions(prompt) { return String(prompt || '').trim() === QUESTIONS; }
  // The room page (/room/) holds its stage in a frame, with no Meet to carry
  // the panel's frame messages, so the page hands one on itself: the rooms'
  // clock and call back ('room') and nothing else (ADDON-DESIGN.md, The
  // rooms, rule 8). toRoomPage makes the page's message, or null for any other
  // kind; fromRoomPage reads it on the stage, or gives null.
  function toRoomPage(k, data) { return k === 'room' ? { hsRoomPage: 'frame', payload: frameMessage(k, data) } : null; }
  function fromRoomPage(d) {
    if (!d || d.hsRoomPage !== 'frame' || typeof d.payload !== 'string') return null;
    var f = readFrame(d.payload);
    return f && f.k === 'room' ? f : null;
  }

  // A question a room in person can ask a second time, once: the relay's AGAIN_KINDS (tools/rooms/room-logic.js).
  var AGAIN_KINDS = ['choice', 'multi', 'scale', 'spend'];
  function goesAgain(q) { return !!q && q.round !== 2 && AGAIN_KINDS.indexOf(q.kind) >= 0; }

  var lib = { AGAIN_KINDS: AGAIN_KINDS, goesAgain: goesAgain, QUESTIONS: QUESTIONS, isQuestions: isQuestions, retryDelay: retryDelay, steady: steady, refusedHere: refusedHere, CODE: CODE, TEMPLATE: TEMPLATE, STARTER: STARTER, blank: blank, code: code, codeOfSearch: codeOfSearch, typed: typed, link: link, socket: socket, repoOf: repoOf, siteOf: siteOf, pagesUrl: pagesUrl, pageFile: pageFile, commitUrl: commitUrl, rawUrl: rawUrl, editUrl: editUrl, assetBase: assetBase, withBase: withBase, titleOf: titleOf, deckBody: deckBody, stops: stops, stopAt: stopAt, nextStep: nextStep, clockLive: clockLive, CLOCK_GRACE: CLOCK_GRACE, people: people, here: here, HERE_TIP: HERE_TIP, toView: toView, roomCallView: roomCallView, frameMessage: frameMessage, readFrame: readFrame, toRoomPage: toRoomPage, fromRoomPage: fromRoomPage,
    shortOf: shortOf, shortOfSearch: shortOfSearch, shortShown: shortShown, codeCover: codeCover, pairOf: pairOf, pairLink: pairLink, keepAwake: keepAwake, inRoom: inRoom, roomLink: roomLink, projectorUrl: projectorUrl, resolveShort: resolveShort, leadOf: leadOf, hostKey: hostKey, keyHash: keyHash, newRoomCode: newRoomCode, inRoomBody: inRoomBody,
    roomsPhase: roomsPhase, markLink: markLink, markWords: markWords, roomNames: roomNames, roomsPresence: roomsPresence, roomsAsGroups: roomsAsGroups, meetTies: meetTies, runRows: runRows, roomsStage: roomsStage, roomAnswer: roomAnswer, answered: answered };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.RoomLib = lib;
})(typeof globalThis !== 'undefined' ? globalThis : this);
