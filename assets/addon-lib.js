// Pure helpers for the Meet add-on (/addon/ and /addon/stage/): which
// cohort and room a call belongs to, from its meeting code; what the side
// panel puts first in each part of the session; what the main stage may
// show (it is screen-shared, so nothing with a name or an answer on it);
// and the shape of the messages between the panel, the stage, and the
// sign-in window. Tested in tools/test/addon-lib.test.mjs.
(function (root) {
  // A Meet code is three letters, four, and three (Google: "in the form of
  // aaa-bbbb-ccc"). People paste it many ways: the whole link, the link
  // with ?authuser=1 or ?pli=1, the code alone, upper case, or without its
  // dashes. Every one of them reads as the same code here.
  var CODE = /^([a-z]{3})-?([a-z]{4})-?([a-z]{3})$/;
  function meetingCode(text) {
    var s = String(text || '').trim().toLowerCase();
    if (!s) return null;
    if (/^https?:\/\//.test(s) || /^meet\.google\.com\//.test(s)) {
      var u;
      try { u = new URL(/^https?:\/\//.test(s) ? s : 'https://' + s); } catch (e) { return null; }
      // A Zoom room's address on humanshaped.org (/room/?zzx-xxxx-xxx&in=zoom)
      // is that room's code (research/zoom, Z19d step 3).
      if (u.hostname === 'humanshaped.org' && u.pathname === '/room/') s = (u.search.slice(1).split('&')[0] || '');
      else if (u.hostname !== 'meet.google.com') return null;
      else s = u.pathname.replace(/^\/+|\/+$/g, '');
    }
    var m = s.match(CODE);
    return m ? m[1] + '-' + m[2] + '-' + m[3] : null;
  }

  // Which cohort, and which group's room, a meeting code belongs to. The
  // main room is every session's meet_url (a recurring event keeps one
  // code for every week); a group's room is its own meet_url. A group's
  // room wins, since it is the more particular answer. If two cohorts
  // share a code (they should not), the one this person teaches wins, and
  // the answer says it was ambiguous so the panel can say so.
  // Which room a panel in a room's call is in now (ADDON-DESIGN.md, The rooms,
  // rule 11): the open breakout room whose call is this call, so a relaunch
  // onto the same saved link moves the panel to the new room. room: findRoom's
  // answer; groups: the cohort's groups as read again (with meet_url and
  // ended_at). With no open room on this call it stays where it was.
  function roomNow(room, groups) {
    if (!room || !room.groupId || !room.code) return room ? room.groupId || null : null;
    var c = meetingCode(room.code);
    var open = (groups || []).filter(function (g) { return g && !g.ended_at && g.cohort_id === room.cohortId && meetingCode(g.meet_url) === c; })[0];
    return open ? open.id : room.groupId;
  }

  function findRoom(code, rows) {
    var c = meetingCode(code);
    if (!c) return null;
    rows = rows || {};
    var teaching = rows.teaching || [];
    // A leader chose a session for this call (call_runs): that wins, in any call.
    var run = rows.run;
    if (run && run.cohort_id && run.session_id) return { code: c, cohortId: run.cohort_id, sessionId: run.session_id, groupId: null, room: 'main', ambiguous: false, run: true };
    function same(url) { return meetingCode(url) === c; }
    var groups = (rows.groups || []).filter(function (g) { return same(g.meet_url); });
    var sessions = (rows.sessions || []).filter(function (s) { return same(s.meet_url); });
    var cohorts = [];
    groups.forEach(function (g) { if (cohorts.indexOf(g.cohort_id) < 0) cohorts.push(g.cohort_id); });
    sessions.forEach(function (s) { if (cohorts.indexOf(s.cohort_id) < 0) cohorts.push(s.cohort_id); });
    if (!cohorts.length) {
      // A sample cohort (details.any_call) opens in any call for the
      // people who lead it, so Google's reviewer can try the panel in a
      // call of their own (tools/meet-addon/SCREENCAST.md).
      var sample = (rows.anyCall || []).filter(function (id) { return teaching.indexOf(id) >= 0; })[0];
      return sample ? { code: c, cohortId: sample, groupId: null, room: 'main', ambiguous: false, sample: true } : null;
    }
    var chosen = cohorts.filter(function (id) { return teaching.indexOf(id) >= 0; })[0] || cohorts[0];
    var group = groups.filter(function (g) { return g.cohort_id === chosen; })[0] || null;
    return { code: c, cohortId: chosen, groupId: group ? group.id : null, room: group ? 'group' : 'main', ambiguous: cohorts.length > 1 };
  }

  // The side panel is a small launcher of activities (the session now,
  // the queue, the checks, and room for more later), and this chooses
  // which one opens, by the part of the session (CohortLib.PARTS keys),
  // and what "the session now" leads with. The panel is narrow, so it
  // shows one activity at a time and never hides the others.
  //   arrive  the session now, with the teacher's "what I heard"
  //   show    in groups, the session now, with each group's order; the
  //           whole call trying each app (kind 'presenter'), the queue
  //   check   the checks, with the closing question ready to ask
  //   others  the queue
  // In a group's room, that group's order leads whatever the clock says.
  function panelPlan(partKey, room, kind) {
    if (room === 'group') return { open: 'now', lead: 'groups', closingFirst: false };
    if (partKey === 'arrive') return { open: 'now', lead: 'heard', closingFirst: false };
    if (partKey === 'show' && kind !== 'presenter') return { open: 'now', lead: 'groups', closingFirst: false };
    if (partKey === 'check') return { open: 'checks', lead: null, closingFirst: true };
    return { open: 'queue', lead: null, closingFirst: false };
  }

  // Seconds left on a timer that ends at endsAt (milliseconds), or null
  // when no timer is running. The one clock rule (real call, December 4,
  // 2026: the room page's card said 9:40 beside a stage that said 9:39):
  // rounded up, so a clock reads 0 only when its time is up, and every
  // countdown on the panel and the stage says its seconds with this.
  function timeLeft(endsAt, now) {
    if (num(endsAt) == null) return null;
    // In Zoom's narrow sidebar a finished clock stops saying "Time is up" after twenty seconds
    // (it sat red on the panel and the stage all session; sidebar audit L10).
    if (now - endsAt > 20000 && inZoomHere()) return null;
    return Math.max(0, Math.ceil((endsAt - now) / 1000));
  }
  // The stage frame's own address does not say Zoom; its page (the room page) or its parent does.
  function inZoomHere() {
    var Z = /[?&](in|from)=zoom(&|$)|[?&]zoom=1\b/;
    try { if (typeof location !== 'undefined' && Z.test(location.search)) return true; } catch (e) {}
    try { if (typeof document !== 'undefined' && document.documentElement && /\b(in-zoom|stage-in-zoom)\b/.test(document.documentElement.className + ' ' + (document.body ? document.body.className : ''))) return true; } catch (e) {}
    try { if (typeof window !== 'undefined' && window.parent && window.parent !== window && Z.test(window.parent.location.search)) return true; } catch (e) {}
    return false;
  }
  // Clocks redraw just after each wall-clock second, so the panel and the
  // stage (separate frames, separate timers) read the same end time at the
  // same moment. everySecond returns a function that stops it.
  function msToNextSecond(now) { return 1000 - (now % 1000); }
  function everySecond(fn, timers) {
    var T = timers || { now: function () { return Date.now(); }, setTimeout: function (f, ms) { return setTimeout(f, ms); }, clearTimeout: function (h) { clearTimeout(h); } };
    var h = null, on = true;
    function next() { if (on) h = T.setTimeout(beat, msToNextSecond(T.now())); }
    function beat() { if (!on) return; try { fn(); } finally { next(); } }
    next();
    return function () { on = false; T.clearTimeout(h); };
  }

  // LiveLib is loaded beside this file on the page, and required in node.
  function live() {
    if (root.LiveLib) return root.LiveLib;
    try { return typeof require === 'function' ? require('./live-lib.js') : null; } catch (e) { return null; }
  }

  function num(x) { return typeof x === 'number' && isFinite(x) ? x : null; }

  function cut(s, n) { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

  // What the main stage shows, made from what the teacher's panel knows.
  // The stage is meant to be screen-shared to the whole cohort, so it only
  // ever carries what everyone may see: the part and its timer, a check's
  // question and choices (never an answer, never a name on an answer),
  // the anonymous count only when the teacher chose to show it, and an
  // item from the queue, which the cohort already sees with its owner's
  // name on /live/.
  //   state.part     { key, name, endsAt }   endsAt in ms, or null
  //   state.onStage  { kind: 'check', id } or { kind: 'item', id } or null
  //   state.checks   live_checks rows; state.results { [checkId]: check_results }
  //                  (or, from a page before R4, state.tallies { [checkId]: check_tally rows })
  //   state.items    live_queue rows;  state.names { [userId]: name }
  //   state.welcome  CohortLib.welcome(), shown when the teacher puts it
  //                  on the stage, and before any part has begun
  function studioOf(d) {
    var out = { key: cut(d.key, 60), text: cut(d.text, 60000), gh: d.gh && typeof d.gh === 'object' ? d.gh : {} };
    // Where on the slide the leader pressed, so the editor opens there.
    if (d.at && isFinite(d.at.slide) && isFinite(d.at.x) && isFinite(d.at.y)) out.at = { slide: Number(d.at.slide), x: Number(d.at.x), y: Number(d.at.y), shown: Math.max(0, Math.min(99, Number(d.at.shown) || 0)) };
    return out;
  }
  function frameable(url) {
    var u;
    try { u = new URL(String(url || '')); } catch (e) { return null; }
    if (u.protocol !== 'https:' || /(^|\.)github\.com$/.test(u.hostname)) return null;
    return u.href.length > 500 ? null : u.href;
  }
  // Showing a learner's app (ADDON-DESIGN.md, "Showing a learner's app"; Ben
  // chose it December 9, 2026): which route fits a link, said before anyone
  // tries it. 'stage': on everyone's stage, framed. 'tab': everyone opens it
  // in their own tab. 'screen': the learner shares their screen. check: the
  // /frame check's answer, or the one word kept with the link (checkWord).
  // stage and tab say whether each is a choice the learner may make.
  var TAB_ONLY = [
    /^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore|addons\.mozilla\.org|microsoftedge\.microsoft\.com\/addons)\//,
    /^https:\/\/(apps\.apple\.com|testflight\.apple\.com|play\.google\.com|www\.microsoft\.com\/store)\//,
    /^https:\/\/(accounts\.google\.com|login\.microsoftonline\.com|appleid\.apple\.com)\//,
    /^https:\/\/([a-z0-9-]+\.)*github\.com\//,
    /^https:\/\/[^?#]+\.(zip|dmg|exe|msi|msix|pkg|apk|aab|ipa|crx|xpi|tar|gz)([?#]|$)/i
  ];
  var CHECKS = ['ok', 'refuses', 'signin', 'download', 'unreachable', 'slow'];
  function checkWord(c) {
    if (!c || c.why === 'address') return null;
    if (c.ok) return 'ok';
    return CHECKS.indexOf(c.why) > 0 ? c.why : 'refuses';
  }
  function showRoute(url, check) {
    var u;
    try { u = new URL(String(url || '')); } catch (e) { u = null; }
    if (!u || u.protocol !== 'https:' || /^(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(u.hostname)) return { route: 'screen', stage: false, tab: false };
    if (TAB_ONLY.some(function (re) { return re.test(u.href); })) return { route: 'tab', stage: false, tab: true };
    var w = typeof check === 'string' ? check : checkWord(check);
    if (w === 'refuses' || w === 'signin' || w === 'download') return { route: 'tab', stage: false, tab: true };
    if (w === 'slow' || w === 'unreachable') return { route: 'tab', stage: true, tab: true };
    return { route: 'stage', stage: true, tab: true };
  }
  function hostName(url) { try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return ''; } }
  // The /frame check for a link added outside a call (the cohort page's app
  // address, Try my app), as the one word kept with it, or null.
  function checkLink(url) {
    var cfg = root.MEET_ADDON;
    if (!cfg || !cfg.rooms || typeof fetch !== 'function' || !frameable(url)) return Promise.resolve(null);
    return fetch(cfg.rooms + '/frame?url=' + encodeURIComponent(url)).then(function (r) { return r.json(); })
      .then(checkWord, function () { return null; });
  }
  // See what each learner sees (ADDON-DESIGN.md; Ben chose it December 9,
  // 2026: "I should never have to ask the learners what is on their screen").
  // A learner's panel sends two small fields, only the learner's own choices:
  // at, where the panel is ('session', 'tools', or 'room:<id>'), and showing,
  // what they chose to show ({ route, name, asking }), or null.
  var PLACE_AT = /^(session|tools|room:[A-Za-z0-9-]{1,64})$/, ROUTES = ['stage', 'tab', 'screen'];
  function panelAt(o) {
    o = o || {};
    if (o.roomId) return 'room:' + o.roomId;
    return o.tab === 'tools' ? 'tools' : 'session';
  }
  // o: { item, onStage, name } for a cohort's queue row; { url, tab } for an
  // open room's offer; { route } for a route chosen with nothing queued.
  function showingOf(o) {
    o = o || {};
    var it = o.item, url = it ? it.url : o.url;
    var route = it ? (it.kind === 'screen' ? 'screen' : it.kind === 'tab' ? 'tab' : 'stage') : o.url ? (o.tab ? 'tab' : 'stage') : o.route;
    if (ROUTES.indexOf(route) < 0) return null;
    var name = route === 'screen' ? '' : String(o.name || hostName(url) || '').slice(0, 80);
    return { route: route, name: name, asking: !!(it || o.url) && !o.onStage };
  }
  function cleanPlace(at, showing) {
    if (typeof at !== 'string' || !PLACE_AT.test(at)) return null;
    var s = showing && typeof showing === 'object' && ROUTES.indexOf(showing.route) >= 0
      ? { route: showing.route, name: String(showing.name || '').replace(/\s+/g, ' ').trim().slice(0, 80), asking: showing.asking === true } : null;
    return { at: at, showing: s };
  }
  // The leader's row: states of the kit's registry (UI.STATUS panel and shown),
  // with the room's or the app's name where it has one.
  function placeLine(o) {
    o = o || {};
    if (!o.open) return { at: { state: 'closed' }, shown: null };
    var at = typeof o.at === 'string' && /^room:/.test(o.at) ? { state: 'room', name: o.roomName || 'A breakout room' } : { state: o.at === 'tools' ? 'tools' : 'session' };
    var s = o.showing && ROUTES.indexOf(o.showing.route) >= 0 ? o.showing : null;
    return { at: at, shown: s ? { state: s.asking ? 'asking' : s.route, name: s.name || '' } : null };
  }
  // The route's own words (PanelWords), for the kind of session.
  function routeWords(route, kind) {
    var w = words(kind || 'cohort');
    return route === 'tab' ? w.routeTab : route === 'screen' ? w.routeScreen : w.routeStage;
  }
  function roomOf(d) {
    var r = {
      name: cut(d.name || 'A room', 60),
      people: (Array.isArray(d.people) ? d.people : []).slice(0, 12).map(function (x) { return cut(x, 60); }),
      items: (Array.isArray(d.items) ? d.items : []).slice(0, 12).filter(function (x) { return x && typeof x.a === 'string' && x.a; }).map(function (x) { return { q: cut(x.q || '', 200), a: cut(x.a, 400) }; })
    };
    // What the room marked to show (The rooms, debrief), in a few words.
    if (typeof d.shows === 'string' && d.shows) r.shows = cut(d.shows, 120);
    return r;
  }
  function answerOf(d) {
    var out = { prompt: cut(d.prompt || '', 300), text: cut(d.text || '', 1000), who: typeof d.who === 'string' && d.who ? cut(d.who, 80) : null };
    // Pick for discussion (ADDON-DESIGN.md, rule 3): a choice's typed reason,
    // one person's dots or marks on the question's picture, or their piles.
    if (typeof d.reason === 'string' && d.reason) out.reason = cut(d.reason, 1000);
    if (d.kind === 'dot') { var dots = dotsOf(d.dots, 3); if (dots.length) { out.kind = 'dot'; out.dots = dots; } }
    if (d.kind === 'mark') { var marks = marksOf(d.marks, 3).marks; if (marks.length) { out.kind = 'mark'; out.marks = marks; } }
    if (d.kind === 'sort') {
      var piles = pilesOf(d.piles);
      var cards = (Array.isArray(d.cards) ? d.cards : []).slice(0, 12).filter(function (c) { return typeof c === 'string' && c; }).map(function (c) { return cut(c, 120); });
      var sorted = Array.isArray(d.sorted) && piles && d.sorted.length === cards.length ? d.sorted.map(function (x) { return Number.isInteger(x) && x >= 1 && x <= piles.length ? x : 0; }) : null;
      if (piles && cards.length >= 2 && sorted && sorted.every(Boolean)) { out.kind = 'sort'; out.piles = piles; out.cards = cards; out.sorted = sorted; }
    }
    if (d.kind === 'weigh') {
      var one = weighOf(d.sides, d.reasons), wl = live();
      var on = one && wl ? wl.cleanWeigh(d.weighed, one.reasons.length) : null;
      if (on) { out.kind = 'weigh'; out.sides = one.sides; out.reasons = one.reasons; out.weighed = on; }
    }
    if (d.kind === 'spend') {
      var at = placesOf(d.places), sl2 = live(), each = Number(d.each);
      var put = at && sl2 ? sl2.cleanSpend(d.spent, at.length, sl2.stoneCount(each)) : null;
      if (put) { out.kind = 'spend'; out.places = at; out.each = sl2.stoneCount(each); out.spent = put; }
    }
    if (d.kind === 'tie') {
      var of = ideasOf(d.ideas), tl = live(), tw = of && tl ? tl.cleanTies(d.tied, of.length) : null;
      if (tw) { out.kind = 'tie'; out.ideas = of; out.tied = tw; }
    }
    if (out.kind === 'dot' || out.kind === 'mark') {
      var pic = d.doc ? docOf(d.doc) : null;
      if (pic) out.doc = pic;
      else if (d.slide) { var sl = slidesOf(d.slide); if (sl) out.slide = sl; }
    }
    return out;
  }
  // One answer to a question as the stage shows it alone (LiveLib.pickedView),
  // with extra: { who, doc, slide } (the name only once the leader shows it,
  // and the picture a dot or mark question was answered on).
  function pickedAnswer(check, answer, extra) {
    var L = live(), x = extra || {};
    var p = L && check ? L.pickedView(check, answer) : null;
    return answerOf(Object.assign({ prompt: (check && check.prompt) || '', text: '', who: x.who || null, doc: x.doc || null, slide: x.slide || null }, p || {}));
  }
  // A part's document as the stage frames it: a Google file opens in its
  // preview, which allows being framed; anything else framable as it is.
  function docUrl(url) {
    var f = frameable(url);
    if (!f) return null;
    var g = /^https:\/\/docs\.google\.com\/(document|presentation|spreadsheets)\/d\/([A-Za-z0-9_-]{10,200})/.exec(f);
    if (g) return 'https://docs.google.com/' + g[1] + '/d/' + g[2] + '/preview';
    var d = /^https:\/\/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{10,200})/.exec(f);
    if (d) return 'https://drive.google.com/file/d/' + d[1] + '/preview';
    return f;
  }
  function docOf(d) {
    if (!d || typeof d.url !== 'string') return null;
    var url = docUrl(d.url);
    return url ? { url: url, name: typeof d.name === 'string' && d.name ? cut(d.name, 200) : 'A document' } : null;
  }
  // What this person answered, for their own stage only.
  function mineOf(m) {
    if (!m || typeof m !== 'object') return null;
    var out = {};
    if (typeof m.choice === 'number') out.choice = m.choice;
    if (Array.isArray(m.picks)) out.picks = m.picks.filter(function (x) { return typeof x === 'number'; }).slice(0, 12);
    if (typeof m.body === 'string') out.body = cut(m.body, 1000);
    var dots = dotsOf(m.dots, 3);
    if (dots.length) out.dots = dots;
    var marks = marksOf(m.marks, 3).marks;
    if (marks.length) out.marks = marks;
    if (Array.isArray(m.sorted)) {
      var sorted = m.sorted.slice(0, 12).map(function (x) { return Number.isInteger(x) && x >= 0 && x <= 4 ? x : 0; });
      if (sorted.some(Boolean)) out.sorted = sorted;
    }
    if (Array.isArray(m.weighed)) {
      var weighed = m.weighed.slice(0, 8).map(function (x) { return Number.isInteger(x) && x >= -3 && x <= 3 ? x : 0; });
      if (weighed.some(Boolean)) out.weighed = weighed;
    }
    if (Array.isArray(m.spent)) {
      var spent = m.spent.slice(0, 6).map(function (x) { return Number.isInteger(x) && x >= 0 && x <= 10 ? x : 0; });
      if (spent.some(Boolean)) out.spent = spent;
    }
    if (Array.isArray(m.tied) && live()) { var tied = live().cleanTies(m.tied, 12); if (tied) out.tied = tied; }
    return out;
  }
  // A sort's results as a stage draws them: the piles' names and, for each
  // card, how many put it in each pile, with nothing else in them.
  function sortRowsOf(list, piles) {
    return (Array.isArray(list) ? list : []).slice(0, 12).filter(function (c) { return c && typeof c.label === 'string' && Array.isArray(c.counts); }).map(function (c) {
      var counts = c.counts.slice(0, piles).map(function (n) { return Math.max(0, Math.floor(Number(n) || 0)); });
      while (counts.length < piles) counts.push(0);
      var total = counts.reduce(function (a, b) { return a + b; }, 0);
      return { label: cut(c.label, 120), counts: counts, total: total, split: c.split === true };
    });
  }
  // Weigh it up as a stage draws it: two named sides and two to eight reasons.
  function weighOf(sides, reasons) {
    var words = function (list, most, len) { return (Array.isArray(list) ? list : []).slice(0, most).filter(function (x) { return typeof x === 'string' && x; }).map(function (x) { return cut(x, len); }); };
    var s = words(sides, 2, 60), r = words(reasons, 8, 120);
    return s.length === 2 && r.length >= 2 ? { sides: s, reasons: r } : null;
  }
  // Place your stones: two to six places.
  function placesOf(list) {
    var p = (Array.isArray(list) ? list : []).slice(0, 6).filter(function (x) { return typeof x === 'string' && x; }).map(function (x) { return cut(x, 120); });
    return p.length >= 2 ? p : null;
  }
  // Tie ideas together: three to twelve ideas.
  function ideasOf(list) {
    var p = (Array.isArray(list) ? list : []).slice(0, 12).filter(function (x) { return typeof x === 'string' && x; }).map(function (x) { return cut(x, 120); });
    return p.length >= 3 ? p : null;
  }
  function pilesOf(list) {
    var p = (Array.isArray(list) ? list : []).slice(0, 4).filter(function (x) { return typeof x === 'string' && x; }).map(function (x) { return cut(x, 60); });
    return p.length >= 2 ? p : null;
  }
  // Dots as a stage draws them: each { x, y } from 0 to 1, any other left out.
  function dotsOf(list, most) {
    return (Array.isArray(list) ? list : []).filter(function (d) {
      return d && typeof d.x === 'number' && typeof d.y === 'number' && d.x >= 0 && d.x <= 1 && d.y >= 0 && d.y <= 1;
    }).slice(0, most).map(function (d) { return { x: d.x, y: d.y }; });
  }
  // The most dots a stage message carries: three each from a hundred people,
  // which keeps the message small enough for Meet to pass between frames.
  var DOTS_SHOWN = 300;
  // Marks as a stage draws them: each { pts: [[x, y], ...] } of 2 to 200
  // points from 0 to 1, any other left out, at most `most` strokes and
  // MARK_POINTS_SHOWN points in all; more counts the strokes left out.
  var MARKS_SHOWN = 200, MARK_POINTS_SHOWN = 8000;
  function marksOf(list, most) {
    var inside = function (v) { return typeof v === 'number' && isFinite(v) && v >= 0 && v <= 1; };
    var ok = (Array.isArray(list) ? list : []).filter(function (m) {
      return m && Array.isArray(m.pts) && m.pts.length >= 2 && m.pts.length <= 200 && m.pts.every(function (p) { return Array.isArray(p) && p.length === 2 && inside(p[0]) && inside(p[1]); });
    });
    var marks = [], points = 0;
    for (var i = 0; i < ok.length && marks.length < most; i++) {
      if (points + ok[i].pts.length > MARK_POINTS_SHOWN) break;
      marks.push({ pts: ok[i].pts.map(function (p) { return [p[0], p[1]]; }) });
      points += ok[i].pts.length;
    }
    return { marks: marks, more: ok.length - marks.length };
  }
  // A stage asks its own panel to act: the stage has no sign-in, and the panel does.
  function actMessage(act) { return JSON.stringify({ type: STAGE + '-act', act: act }); }
  function readAct(payload) {
    try {
      var m = JSON.parse(payload);
      return m && m.type === STAGE + '-act' && m.act && typeof m.act === 'object' ? m.act : null;
    } catch (e) { return null; }
  }

  // Whose balance a stage shows (ADDON-DESIGN.md, Weight and touch, rules 3 to
  // 5). was: what this returned last for this stage, or null. see: { id, all:
  // everyone's weights are here, early: only because this person answered,
  // answered, open: they can still answer, lifted }. hand: when they last moved
  // a reason, or now while one is held. -> { id, all, due, ... }; due means
  // everyone's is waiting for the hand to rest.
  var HAND_MS = 5000;
  function heftTurn(was, see, hand, now) {
    var shown = see.all && !see.early, off = JSON.stringify(see.lifted || []);
    var st = was && was.id === see.id ? { id: was.id, all: was.all, due: was.due } : { id: see.id, all: shown || (see.all && see.answered), due: false };
    // The leader showing the answers, or taking a reason off, is for every stage.
    // Results that come because this person has just answered (an open room
    // holds them back until then) are not the leader's doing.
    var theirs = !!was && !was.shown && !was.answered && see.answered;
    if (was && was.id === see.id && see.all && !theirs && ((shown && !was.shown) || was.off !== off)) st.due = true;
    // Hidden again, each person is back on their own.
    if (!shown && was && was.shown) st.all = false;
    if (!see.all) st.due = false;
    if (st.due && now - (hand || 0) >= HAND_MS) { st.all = true; st.due = false; }
    st.shown = shown; st.off = off; st.answered = !!see.answered;
    st.everyone = see.all && (!see.open || st.all);
    return st;
  }
  // A hand on the stage is quicker than the save. held: { id, mine, whole (it is
  // an answer as it stands), at, over: what was saved when the hand moved, said:
  // everything this stage has sent for the question }. saved: what is saved now.
  // -> 'hand' to go on showing the hand's, 'other' when the person has answered
  // somewhere else since, or 'saved'. Something this stage sent, coming back
  // late, is not an answer from somewhere else, and neither is an empty one: nobody can send that.
  function handOr(held, id, saved, now) {
    if (!held || held.id !== id) return 'saved';
    var is = JSON.stringify(saved);
    // All caught up: what was sent before is no longer on its way back.
    // Only what was sent up to this has come back: later sends are still on their way.
    if (is === JSON.stringify(held.mine)) { held.said.splice(0, held.said.indexOf(is) + 1); return 'saved'; }
    if (is !== '[]' && is !== held.over && held.said.indexOf(is) < 0) return 'other';
    return !held.whole || now - held.at < 6000 ? 'hand' : 'saved';
  }
  function stageView(state) {
    state = state || {};
    var part = state.part ? { key: cut(state.part.key, 20), name: cut(state.part.name, 80), endsAt: num(state.part.endsAt) } : null;
    // The leader's own stage, turned into the slide editor. Only their panel sends this.
    if (state.studio && typeof state.studio.text === 'string') return { mode: 'studio', part: part, studio: studioOf(state.studio) };
    var on = state.onStage || null;
    var w = welcomeOf(state.welcome);
    if (w && ((on && on.kind === 'welcome') || (!on && !part))) return { mode: 'welcome', part: part, welcome: w };
    // A leader's card, over the current part until it is cleared or done.
    if (!on && state.card && typeof state.card.body === 'string' && state.card.body) {
      return { mode: 'card', part: part, card: { body: cut(state.card.body, 400), endsAt: num(state.card.endsAt) } };
    }
    if (on && on.kind === 'check') {
      var k = (state.checks || []).filter(function (x) { return x.id === on.id; })[0];
      // A part that shows an earlier question's answers (scenes.config.results_of)
      // shows them closed or open, and nobody answers it there.
      var showing = !!on.results;
      if (k && (k.state === 'open' || showing)) {
        var L = live();
        var kind = L ? L.kindOf(k) : (k.choices ? 'choice' : 'short');
        var labels = kind === 'scale' && L ? L.scaleLabels(k) : kind === 'short' || kind === 'words' ? null : k.choices;
        var view = { mode: 'check', id: k.id, answerable: !!state.answerable && !showing && k.state === 'open', mine: state.mineOf ? state.mineOf(k) : null, part: part, kind: kind, prompt: cut(k.prompt, 500), choices: labels ? labels.map(function (c) { return cut(c, 120); }) : null, count: null };
        if (kind === 'dot') { view.points = L ? L.dotCount(k.points) : 1; view.choices = null; }
        if (kind === 'mark') { view.points = L ? L.markCount(k.points) : 1; view.choices = null; }
        if (kind === 'sort' && L) { view.piles = L.sortPiles(k).map(function (p) { return cut(p, 60); }); view.choices = L.sortCards(k).map(function (c) { return cut(c, 120); }); }
        if (kind === 'weigh' && L) { view.sides = L.weighSides(k).map(function (p) { return cut(p, 60); }); view.choices = L.weighReasons(k).map(function (c) { return cut(c, 120); }); view.lifted = L.cleanLifted(k.lifted, view.choices.length); }
        // Place your stones: how many people have placed theirs, and never where.
        if (kind === 'spend' && L) { view.each = L.stoneCount(k.points); view.gathered = state.gatheredOf ? Math.max(0, Math.floor(Number(state.gatheredOf(k)) || 0)) : 0; }
        // See the answers after answering: each person's own stage shows the
        // results once their answer is in, before the leader shows everyone.
        if (k.see_after) view.seeAfter = true;
        var sees = L ? L.seesResults(k, view.mine, showing, !!(state.changingOf && state.changingOf(k))) : (k.show_tally || showing) && kind !== 'short';
        var summary = (state.results || {})[k.id];
        // Closed before the leader showed it: nothing was handed over, and nothing is not the same as none.
        if (!summary && !state.tallies || kind === 'spend' && !(summary && summary.stones) || kind === 'tie' && !(summary && summary.ties) || kind === 'weigh' && !(summary && summary.weights)) sees = false;
        if (sees && kind !== 'short' && L) {
          if (!summary && state.tallies) {
            var t = L.tally(k, state.tallies[k.id] || []);
            summary = { total: t.total, counts: t.rows.map(function (r) { return r.count; }) };
          }
          var r = L.results(k, summary);
          // A question asked again (R17): each bar carries the first
          // time's share, matched by label, when those results are known.
          var firstShare = null;
          var first = k.rerun_of ? (state.checks || []).filter(function (x) { return x.id === k.rerun_of; })[0] : null;
          if (first && (state.results || {})[first.id]) {
            firstShare = {};
            L.results(first, state.results[first.id]).rows.forEach(function (x) { firstShare[x.label] = x.share; });
          }
          if (k.rerun_of) view.rerun = true;
          view.count = {
            total: r.total,
            rows: r.rows.map(function (x) {
              var row = { label: cut(x.label, 120), count: x.count, share: x.share, text: cut(x.text, 20) };
              if (firstShare && x.label in firstShare) row.before = firstShare[x.label];
              return row;
            }),
            words: r.words.slice(0, 30).map(function (w) { return { word: cut(w.word, 60), size: w.size }; }),
            note: r.note ? cut(r.note, 200) : null
          };
          if (kind === 'dot') view.count.dots = dotsOf(r.dots, DOTS_SHOWN);
          if (kind === 'mark') {
            var shownMarks = marksOf(r.marks, MARKS_SHOWN);
            view.count.marks = shownMarks.marks;
            var moreMarks = shownMarks.more + (r.more || 0);
            if (moreMarks) view.count.more = moreMarks;
          }
          if (kind === 'sort') view.count.cards = sortRowsOf(r.cards, r.piles.length);
          if (kind === 'weigh') { view.count.weights = r.weights; view.count.note = null; }
          if (kind === 'tie') view.count.ties = r.ties;
          if (kind === 'spend') {
            view.count.stones = r.stones;
            // Asked again after talking: how high each place stood the first time.
            if (first && (state.results || {})[first.id]) view.count.before = L.results(first, state.results[first.id]).stones.map(function (x) { return x[1]; });
          }
          // Shown to this person alone, because they have answered.
          if (!k.show_tally && !showing) view.count.early = true;
        }
        // The part's own material goes up beside its question.
        var beside = state.doc ? docOf(state.doc) : null;
        if (beside) view.doc = beside;
        // A Writing part's slide stays beside its question, so the prompt
        // stems on it stay in view while people write (found running the
        // demo session: the question covered the stems).
        else if (state.besideSlides) { var bs = slidesOf(state.besideSlides); if (bs) view.slide = bs; }
        return view;
      }
    }
    if (on && on.kind === 'item') {
      var i = (state.items || []).filter(function (x) { return x.id === on.id; })[0];
      if (i) {
        var label = live() ? live().itemLabel(i) : i.url;
        // Everyone opens it in their own tab: a card with its address and a
        // code to scan, and nothing framed.
        if (i.kind === 'tab' && /^https:\/\//.test(i.url || '')) {
          var tabView = { mode: 'tab', part: part, who: cut((state.names || {})[i.user_id] || 'Someone', 80), url: cut(i.url, 2000), name: cut((state.appNames && state.appNames[i.url]) || hostName(i.url), 200) };
          if (i.note) tabView.note = cut(i.note, 300);
          return tabView;
        }
        // A live page opens on the stage, and everyone uses their own copy.
        // GitHub refuses to be framed, so its links stay as words.
        var frame = frameable(i.url);
        if (frame) {
          var appView = { mode: 'app', part: part, who: cut((state.names || {})[i.user_id] || 'Someone', 80), url: frame, note: i.note ? cut(i.note, 300) : null };
          if (typeof state.audience === 'string' && state.audience) appView.audience = cut(state.audience, 300);
          // The part's slide stays in a corner while an app or a screen fills
          // the stage, so the routine's stems stay in front of everyone.
          if (state.cornerSlides) { var cs0 = slidesOf(state.cornerSlides); if (cs0) appView.slide = cs0; }
          return appView;
        }
        var itemView = { mode: 'item', part: part, who: cut((state.names || {})[i.user_id] || 'Someone', 80), what: cut(label, 200), note: i.note ? cut(i.note, 300) : null };
        // The audience's part, from the current presenter scene (R7).
        if (typeof state.audience === 'string' && state.audience) itemView.audience = cut(state.audience, 300);
        return itemView;
      }
    }
    // The run of show (R3): a stage the teacher cleared, or the current
    // scene as the class builder previews it (ShowLib.stagePreview).
    if (on && on.kind === 'blank') return { mode: 'blank', part: part };
    // The board, called up by a leader whatever the part.
    if (on && on.kind === 'board' && typeof state.boardStage === 'string') return { mode: 'scene', part: part, scene: { eyebrow: 'The board', title: 'The board', lines: [], items: [], note: null, board: state.boardStage } };
    // Where everyone said they are on the path (R11): counts, never names.
    if (on && on.kind === 'path') return { mode: 'path', part: part, path: pathOf(state.path) };
    // Every rehearsal room at a glance (R12): its name, where its turns
    // are, its step's clock, and whether it asked for the teacher.
    if (on && on.kind === 'rooms') return { mode: 'rooms', part: part, rooms: roomsOf(state.rooms) };
    // People featured during a part with slides keep the slides on the stage,
    // with their names over them: the slide is what they are talking about
    // (found running an imported "Discussion with resource" part, where the
    // names took the slide's place). Meet's own pinned tiles show their faces.
    if (on && (on.kind === 'people' || on.kind === 'person') && state.slides) {
      var keep = slidesOf(state.slides);
      var ids = on.kind === 'people' ? (on.ids || []) : [on.id];
      if (keep) {
        keep.who = ids.slice(0, 8).map(function (id) { return cut((state.names || {})[id] || 'Someone', 80); });
        return { mode: 'slides', part: part, slides: keep };
      }
    }
    // Several featured at once, by name.
    if (on && on.kind === 'people') {
      var names = (on.ids || []).slice(0, 8).map(function (id) { return cut((state.names || {})[id] || 'Someone', 80); });
      var gv = { mode: 'people', part: part, who: names };
      if (typeof state.audience === 'string' && state.audience) gv.audience = cut(state.audience, 300);
      return gv;
    }
    // One room's people and workbook answers, for its debrief, and one written
    // answer: both read through on_stage(), which only gives what a leader put up.
    // A room's marked thing at the debrief (The rooms): its app, framed for
    // everyone, or its board, or else its answers.
    if (on && on.kind === 'room' && state.onStageDetail && state.onStageDetail.kind === 'room') {
      var rd = state.onStageDetail, rapp = rd.app && frameable(rd.app.url);
      // The room's screen, put up by the leader's press (C5): the panel gives
      // its address only then (RoomScreenLib.stageFor).
      var rscr = typeof rd.screenUrl === 'string' && frameable(rd.screenUrl);
      if (rscr) return { mode: 'app', part: part, who: cut(rd.name || 'A room', 80), url: rscr, note: null };
      if (rapp) return { mode: 'app', part: part, who: cut((rd.name || 'A room') + ': ' + (rd.app.who || 'Someone'), 80), url: rapp, note: null };
      if (typeof rd.board === 'string' && STAGE_BOARD.test(rd.board)) return { mode: 'scene', part: part, scene: { eyebrow: cut(rd.name || 'A room', 60), title: cut(rd.name || 'A room', 60) + '\u2019s board', lines: [], items: [], note: null, board: rd.board } };
      return { mode: 'room', part: part, room: roomOf(rd) };
    }
    if (on && (on.kind === 'answer' || on.kind === 'work') && state.onStageDetail && state.onStageDetail.kind === on.kind) {
      // An answer of any kind (on_stage() from migration 20261204110000 says
      // its question's kind); an older row carries its words alone.
      var od = state.onStageDetail;
      var one = on.kind === 'answer' && od.qkind
        ? pickedAnswer({ kind: od.qkind, prompt: od.prompt, choices: od.choices, points: od.points }, { choice: od.choice, body: od.text, value: od.value }, { who: od.who, doc: od.doc, slide: od.slide })
        : answerOf(od);
      // Beside a question still open, so everyone else can keep answering
      // (Week 2: one answer on the stage took the question away). A dot, mark,
      // or sort answer needs the whole picture or every pile, so it is alone.
      if (state.beside && state.beside.kind === 'check' && !one.kind) {
        var withQ = stageView(Object.assign({}, state, { onStage: state.beside, card: null, beside: null }));
        if (withQ.mode === 'check') { withQ.shown = one; return withQ; }
      }
      return { mode: 'answer', part: part, answer: one };
    }
    // Two or three people's apps side by side, to compare builds.
    if (on && on.kind === 'apps') {
      var apps = (on.ids || []).slice(0, 3).map(function (id) {
        var u = frameable((state.appUrls || {})[id] || '');
        return u ? { who: cut((state.names || {})[id] || 'Someone', 80), url: u } : null;
      }).filter(Boolean);
      if (apps.length) return { mode: 'apps', part: part, apps: apps };
    }
    // Someone featured by name (a presenter part's config.feature).
    if (on && on.kind === 'person') {
      var pv = { mode: 'person', part: part, who: cut((state.names || {})[on.id] || 'Someone', 80) };
      var say = (state.sayLike || {})[on.id];
      if (typeof say === 'string' && say) pv.say = cut(say, 80);
      if (typeof state.audience === 'string' && state.audience) pv.audience = cut(state.audience, 300);
      return pv;
    }
    // The part's document: when a leader puts it up, or when the part has
    // no slides of its own.
    if (state.doc && ((on && on.kind === 'doc') || (!on && !state.slides))) {
      var dv = docOf(state.doc);
      if (dv) return { mode: 'doc', part: part, doc: dv };
    }
    // A part's own slides fill the stage (DECISIONS.md, "The main stage is
    // built from slides").
    if (!on && state.slides) { var sl = slidesOf(state.slides); if (sl) return { mode: 'slides', part: part, slides: sl }; }
    if (!on && state.scene) { var sc = sceneOf(state.scene); if (sc) return { mode: 'scene', part: part, scene: sc }; }
    return { mode: 'part', part: part };
  }

  // A scene for the stage, read back with every field checked and cut to
  // size: its kind's name, its title, a few lines, a list (a question's
  // choices, a room's own scenes), and a note.
  function sceneOf(p) {
    if (!p || typeof p.title !== 'string' || !p.title) return null;
    function lines(a, n, len) { return Array.isArray(a) ? a.filter(function (x) { return typeof x === 'string' && x; }).slice(0, n).map(function (x) { return cut(x, len); }) : []; }
    var out = {
      eyebrow: typeof p.eyebrow === 'string' ? cut(p.eyebrow, 40) : '', title: cut(p.title, 120),
      lines: lines(p.lines, 4, 700), items: lines(p.items, 8, 120), note: typeof p.note === 'string' && p.note ? cut(p.note, 200) : null
    };
    // The design stage (R5): the board itself, on the main stage.
    if (typeof p.board === 'string' && STAGE_BOARD.test(p.board)) out.board = p.board;
    return out;
  }

  // Why the main stage did not open, in words a leader can act on.
  function stageError(err) {
    var kind = err && (err.errorType || err.name);
    if (kind === 'MeetingPolicyPreventsStartingActivity') return 'This call’s settings stop add-ons here. Turn on Let contributors share add-on activities in host controls.';
    if (kind === 'UserCancelled') return 'The main stage did not open.';
    return 'The main stage did not open: ' + (err && err.message ? err.message : 'no reason given') + '.';
  }

  // A deck and the slide it is on, read back with both checked.
  function slidesOf(d) {
    if (!d || typeof d.text !== 'string' || !d.text) return null;
    var out = { text: cut(d.text, 42000), at: Math.max(0, Math.floor(num(d.at) || 0)), shown: Math.max(0, Math.floor(num(d.shown) || 0)) };
    var links = (Array.isArray(d.links) ? d.links : []).filter(function (l) { return l && typeof l.label === 'string' && /^https:\/\/github\.com\//.test(l.url || ''); })
      .slice(0, 6).map(function (l) { return { label: cut(l.label, 60), url: cut(l.url, 300) }; });
    if (links.length) out.links = links;
    if (Array.isArray(d.who)) out.who = d.who.filter(function (x) { return typeof x === 'string' && x; }).slice(0, 8).map(function (x) { return cut(x, 80); });
    return out;
  }

  // A welcome, read back with every field checked and cut to size.
  function welcomeOf(w) {
    if (!w || typeof w.cohort !== 'string' || !w.cohort) return null;
    var first = w.first && typeof w.first.name === 'string' ? { name: cut(w.first.name, 80), what: w.first.what ? cut(w.first.what, 300) : null } : null;
    return {
      cohort: cut(w.cohort, 120), week: num(w.week), name: typeof w.name === 'string' && w.name ? cut(w.name, 40) : null, title: w.title ? cut(w.title, 120) : null,
      challenge: w.challenge ? cut(w.challenge, 400) : null, first: first
    };
  }

  // Messages from the panel to the stage, through the SDK's
  // notifyMainStage (a string). The stage trusts nothing it cannot read
  // back into one of the views above.
  var STAGE = 'hs-stage';
  // `recording` rides with every view: the stage marks it, because people
  // without the panel open see only the stage.
  // `rooms`: breakout rooms are open and this learner is not in one, so the
  // stage can say so even when Meet has folded their panel away.
  // pics: links to the pictures the view's decks own (DeckPictures), made by
  // this person's signed-in panel because their stage is not signed in.
  function stageMessage(view, recording, learner, stance, rooms, pics) {
    var m = { type: STAGE, v: 1, view: view, learner: learner === true, recording: recording === true };
    if (pics && typeof pics === 'object' && Object.keys(pics).length) m.pics = pics;
    if (rooms === true) m.rooms = true;
    if (stance && stance.open === true) m.stances = true;
    if (stance && num(stance.total)) m.stance = { agree: Number(stance.agree) || 0, unsure: Number(stance.unsure) || 0, disagree: Number(stance.disagree) || 0, total: Number(stance.total) || 0 };
    return JSON.stringify(m);
  }
  function readStageMessage(payload) {
    var v = readStageView(payload);
    if (!v) return null;
    var m;
    try { m = typeof payload === 'string' ? JSON.parse(payload) : payload; } catch (e) { m = null; }
    if (m && m.recording === true) v.recording = true;
    if (m && m.learner === true) v.learner = true;
    // Read as roomsOpen: the view's own `rooms` is the rooms the stage draws,
    // and a learner's notice put over it drew the rooms as the debrief with
    // no clock (The rooms, rule 13; real call, December 4, 2026).
    if (m && m.rooms === true) v.roomsOpen = true;
    if (m && m.pics && typeof m.pics === 'object') {
      var pics = {};
      Object.keys(m.pics).slice(0, 80).forEach(function (k) {
        var u = m.pics[k];
        if (/^[a-z0-9]{6,40}\.(webp|png|jpe?g)$/.test(k) && typeof u === 'string' && /^https:\/\//.test(u) && u.length <= 1500) pics[k] = u;
      });
      if (Object.keys(pics).length) v.pics = pics;
    }
    if (m && m.stances === true) v.stances = true;
    if (m && m.stance && num(m.stance.total)) v.stance = { agree: Number(m.stance.agree) || 0, unsure: Number(m.stance.unsure) || 0, disagree: Number(m.stance.disagree) || 0, total: Number(m.stance.total) || 0 };
    return v;
  }
  function readStageView(payload) {
    var m;
    try { m = typeof payload === 'string' ? JSON.parse(payload) : payload; } catch (e) { return null; }
    if (!m || m.type !== STAGE || m.v !== 1 || !m.view) return null;
    var v = m.view;
    var part = v.part && typeof v.part.name === 'string' ? { key: String(v.part.key || ''), name: cut(v.part.name, 80), endsAt: num(v.part.endsAt) } : null;
    if (v.mode === 'check' && typeof v.prompt === 'string') {
      var choices = Array.isArray(v.choices) ? v.choices.slice(0, v.kind === 'sort' || v.kind === 'tie' ? 12 : v.kind === 'weigh' ? 8 : 10).map(function (c) { return cut(c, 120); }) : null;
      var kinds = ['choice', 'multi', 'short', 'scale', 'words', 'rank', 'dot', 'mark', 'sort', 'weigh', 'spend', 'tie'];
      var weighing = v.kind === 'weigh' ? weighOf(v.sides, v.choices) : null, WL = live();
      var sortPiles = v.kind === 'sort' ? pilesOf(v.piles) : null;
      var count = null;
      if (v.count && num(v.count.total) != null && Array.isArray(v.count.rows)) {
        count = {
          total: Number(v.count.total),
          rows: v.count.rows.slice(0, 10).map(function (r) {
            var row = { label: cut(r.label, 120), count: Number(r.count) || 0, share: Math.max(0, Math.min(100, Number(r.share) || 0)), text: cut(r.text == null ? String(Number(r.count) || 0) : r.text, 20) };
            if (r.before != null && isFinite(Number(r.before))) row.before = Math.max(0, Math.min(100, Number(r.before)));
            return row;
          }),
          words: Array.isArray(v.count.words) ? v.count.words.slice(0, 30).filter(function (w) { return w && typeof w.word === 'string'; }).map(function (w) {
            return { word: cut(w.word, 60), size: Math.max(1, Math.min(5, Math.round(Number(w.size) || 1))) };
          }) : [],
          note: typeof v.count.note === 'string' && v.count.note ? cut(v.count.note, 200) : null
        };
        if (v.kind === 'dot') count.dots = dotsOf(v.count.dots, DOTS_SHOWN);
        if (v.kind === 'mark') {
          var rm = marksOf(v.count.marks, MARKS_SHOWN), more = rm.more + Math.max(0, Math.floor(num(v.count.more) || 0));
          count.marks = rm.marks;
          if (more) count.more = more;
        }
        if (weighing && WL) count.weights = WL.weightRows(v.count.weights, weighing.reasons.length);
        if (v.kind === 'sort' && sortPiles) count.cards = sortRowsOf(v.count.cards, sortPiles.length);
        if (v.kind === 'tie' && WL && choices) count.ties = WL.tieRows(v.count.ties, choices.length);
        if (v.kind === 'spend' && WL && choices) {
          count.stones = WL.stoneRows(v.count.stones, choices.length);
          if (Array.isArray(v.count.before) && v.count.before.length === choices.length) count.before = v.count.before.map(function (x) { return Math.max(0, Math.floor(Number(x) || 0)); });
        }
        if (v.count.early === true) count.early = true;
        if (v.kind === 'spend' && !Array.isArray(v.count.stones) || v.kind === 'tie' && !Array.isArray(v.count.ties)) count = null;
      }
      var cv = { mode: 'check', id: typeof v.id === 'string' ? cut(v.id, 40) : null, answerable: v.answerable === true, mine: mineOf(v.mine), part: part, kind: kinds.indexOf(v.kind) >= 0 ? v.kind : 'choice', prompt: cut(v.prompt, 500), choices: choices, count: count };
      if (v.rerun === true) cv.rerun = true;
      if (cv.kind === 'dot' || cv.kind === 'mark') cv.points = Math.max(1, Math.min(3, Math.floor(num(v.points) || 1)));
      if (cv.kind === 'sort') { if (!sortPiles || !choices || choices.length < 2) return null; cv.piles = sortPiles; }
      if (cv.kind === 'weigh') { if (!weighing || !WL) return null; cv.sides = weighing.sides; cv.choices = weighing.reasons; cv.lifted = WL.cleanLifted(v.lifted, weighing.reasons.length); }
      if (cv.kind === 'tie') { var those = ideasOf(v.choices); if (!those || !WL) return null; cv.choices = those; }
      if (cv.kind === 'spend') { var spots = placesOf(v.choices); if (!spots || !WL) return null; cv.choices = spots; cv.each = WL.stoneCount(v.each); cv.gathered = Math.max(0, Math.min(1000, Math.floor(num(v.gathered) || 0))); }
      if (v.seeAfter === true) cv.seeAfter = true;
      if (v.shown && typeof v.shown.text === 'string') cv.shown = answerOf(v.shown);
      if (v.doc) { var cd = docOf(v.doc); if (cd) cv.doc = cd; }
      else if (v.slide) { var cs = slidesOf(v.slide); if (cs) cv.slide = cs; }
      return cv;
    }
    if (v.mode === 'studio' && v.studio && typeof v.studio.text === 'string') return { mode: 'studio', part: part, studio: studioOf(v.studio) };
    if (v.mode === 'app') {
      var liveUrl = frameable(v.url);
      if (!liveUrl) return null;
      var av = { mode: 'app', part: part, who: cut(v.who || 'Someone', 80), url: liveUrl, note: v.note ? cut(v.note, 300) : null };
      if (typeof v.audience === 'string' && v.audience) av.audience = cut(v.audience, 300);
      if (v.slide) { var as = slidesOf(v.slide); if (as) av.slide = as; }
      return av;
    }
    if (v.mode === 'tab') {
      var tu = null;
      try { tu = new URL(String(v.url || '')); } catch (e) { tu = null; }
      if (!tu || tu.protocol !== 'https:') return null;
      var tv = { mode: 'tab', part: part, who: cut(v.who || 'Someone', 80), url: cut(tu.href, 2000), name: cut(v.name || tu.hostname, 200) };
      if (typeof v.note === 'string' && v.note) tv.note = cut(v.note, 300);
      return tv;
    }
    if (v.mode === 'item' && typeof v.what === 'string') {
      var iv = { mode: 'item', part: part, who: cut(v.who || 'Someone', 80), what: cut(v.what, 200), note: v.note ? cut(v.note, 300) : null };
      if (typeof v.audience === 'string' && v.audience) iv.audience = cut(v.audience, 300);
      return iv;
    }
    if (v.mode === 'welcome') { var w = welcomeOf(v.welcome); return w ? { mode: 'welcome', part: part, welcome: w } : null; }
    if (v.mode === 'card' && v.card && typeof v.card.body === 'string' && v.card.body) return { mode: 'card', part: part, card: { body: cut(v.card.body, 400), endsAt: num(v.card.endsAt) } };
    if (v.mode === 'people' && Array.isArray(v.who)) { var gp = { mode: 'people', part: part, who: v.who.slice(0, 8).map(function (x) { return cut(x, 80); }) }; if (typeof v.audience === 'string' && v.audience) gp.audience = cut(v.audience, 300); return gp; }
    if (v.mode === 'room' && v.room) return { mode: 'room', part: part, room: roomOf(v.room) };
    if (v.mode === 'answer' && v.answer && typeof v.answer.text === 'string') return { mode: 'answer', part: part, answer: answerOf(v.answer) };
    if (v.mode === 'person') { var pr = { mode: 'person', part: part, who: cut(v.who || 'Someone', 80) }; if (typeof v.audience === 'string' && v.audience) pr.audience = cut(v.audience, 300); if (typeof v.say === 'string' && v.say) pr.say = cut(v.say, 80); return pr; }
    if (v.mode === 'doc') { var dd = docOf(v.doc); return dd ? { mode: 'doc', part: part, doc: dd } : null; }
    if (v.mode === 'apps' && Array.isArray(v.apps)) {
      var ap = v.apps.slice(0, 3).map(function (x) { var u = x && frameable(x.url); return u ? { who: cut(x.who || 'Someone', 80), url: u } : null; }).filter(Boolean);
      return ap.length ? { mode: 'apps', part: part, apps: ap } : null;
    }
    // Open rooms' tools in a cohort's call (CohortRoom): a website by its own
    // address, and Propose and vote's ideas with their counts.
    if (v.mode === 'page' && v.page && typeof v.page.url === 'string') {
      var pu = frameable(v.page.url);
      // A model (ModelModes): how it is used, whether this person leads it,
      // the room's newest state for it, and this person's own saved copy.
      var isModel = /^https:\/\/ideasatplay\.org\/play\//.test(pu || '');
      var use = isModel ? (['lead', 'together', 'own'].indexOf(v.page.use) >= 0 ? v.page.use : v.page.together === true ? 'together' : 'own') : null;
      var ms = (use === 'together' || use === 'lead') && v.mstate && typeof v.mstate.state === 'string' && v.mstate.state.length <= 20000 ? { state: v.mstate.state, seq: Math.max(0, Math.floor(num(v.mstate.seq) || 0)) } : null;
      var gp = pu ? { mode: 'page', part: part, page: { url: pu, v: Math.max(0, Math.floor(num(v.page.v) || 0)), name: cut(v.page.name || '', 80), together: use === 'together', use: use, lead: v.page.lead === true }, mstate: ms, html: null } : null;
      if (gp && use === 'own' && 'copy' in v) gp.copy = v.copy && typeof v.copy === 'object' && JSON.stringify(v.copy).length <= 20000 ? v.copy : null;
      if (gp && use === 'own' && v.peek && v.peek.copy && typeof v.peek.copy === 'object' && JSON.stringify(v.peek.copy).length <= 20000) gp.peek = { who: cut(v.peek.who || 'Someone', 80), copy: v.peek.copy };
      return gp;
    }
    // Video together (ADDON-DESIGN.md): the room's video state, and the call's
    // code so the stage can reach the room for its clock and to report.
    if (v.mode === 'video' && v.video) {
      var vs = videoOf(v.video);
      return vs ? { mode: 'video', part: part, video: vs, room: /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(v.room || '') ? v.room : null, lead: v.lead === true } : null;
    }
    if (v.mode === 'roomboard' && Array.isArray(v.notes)) {
      return { mode: 'roomboard', part: part, prompt: cut(v.prompt || '', 500), host: v.host === true, cohort: true, questions: v.questions === true,
        notes: v.notes.slice(0, 200).map(function (n) { return { id: cut(n.id || '', 20), text: cut(n.text || '', 280), name: cut(n.name || '', 60), votes: Math.max(0, Math.floor(num(n.votes) || 0)), mine: n.mine === true, by: n.by === true }; }) };
    }
    if (v.mode === 'part') return { mode: 'part', part: part };
    if (v.mode === 'blank') return { mode: 'blank', part: part };
    if (v.mode === 'path') return { mode: 'path', part: part, path: pathOf(v.path) };
    if (v.mode === 'rooms') return { mode: 'rooms', part: part, rooms: roomsOf(v.rooms) };
    if (v.mode === 'slides') { var sl = slidesOf(v.slides); return sl ? { mode: 'slides', part: part, slides: sl } : null; }
    if (v.mode === 'scene') { var sc = sceneOf(v.scene); return sc ? { mode: 'scene', part: part, scene: sc } : null; }
    return null;
  }
  // A video's state as the room keeps it (tools/rooms/room-logic.js videoSrc).
  function videoOf(x) {
    var s = x && x.src;
    if (!s || ['file', 'archive', 'youtube'].indexOf(s.kind) < 0) return null;
    if (s.kind === 'youtube' && !/^[A-Za-z0-9_-]{11}$/.test(s.id || '')) return null;
    if (s.kind === 'archive' && !/^[A-Za-z0-9._-]{1,100}$/.test(s.id || '')) return null;
    var url = typeof s.url === 'string' && /^https:\/\/\S+$/.test(s.url) && s.url.length <= 2000 ? s.url : null;
    if (s.kind === 'file' && !url) return null;
    var src = { kind: s.kind, id: s.kind === 'file' ? null : s.id, url: s.kind === 'youtube' ? null : url };
    if (s.kind === 'archive' && typeof s.file === 'string') src.file = cut(s.file, 300);
    var w = x.watch && typeof x.watch === 'object' ? x.watch : null;
    return { src: src, name: cut(x.name || '', 120), playing: x.playing === true, pos: Math.max(0, num(x.pos) || 0), rate: Math.max(0.25, Math.min(2, num(x.rate) || 1)), at: num(x.at) || 0, seq: Math.max(0, Math.floor(num(x.seq) || 0)),
      watch: w ? { sync: num(w.sync) || 0, catching: num(w.catching) || 0, own: num(w.own) || 0, press: num(w.press) || 0, buffer: num(w.buffer) || 0, total: num(w.total) || 0 } : null };
  }
  // The path view's rows (RosterLib.pathView): a label, a count, and a
  // share of the longest bar, for each stage, and how many are sharing.
  function pathOf(p) {
    var rows = p && Array.isArray(p.rows) ? p.rows.slice(0, 12).filter(function (r) { return r && typeof r.label === 'string'; }).map(function (r) {
      return { label: cut(r.label, 40), count: Math.max(0, Number(r.count) | 0), share: Math.max(0, Math.min(100, Number(r.share) | 0)) };
    }) : [];
    return { rows: rows, sharing: Math.max(0, Number(p && p.sharing) | 0) };
  }

  // The rooms (ADDON-DESIGN.md, "The rooms"): RoomsViewLib.cards' shape, a
  // card per room with who is where (the leader's stage only), the newest
  // answers while rooms run, the marked thing at the debrief, and how many
  // rooms answered each question. An older panel's list of rehearsal rooms
  // (name, where its turns are, asking) becomes the same cards.
  var PEOPLE_STATES = ['in', 'notopen', 'missing', 'visiting', 'other'];
  function roomsOf(x) {
    if (Array.isArray(x)) x = { phase: 'running', rooms: x.map(function (r) { return r && { name: r.name, board: r.text, asking: r.asking }; }) };
    x = x && typeof x === 'object' ? x : {};
    var rooms = (Array.isArray(x.rooms) ? x.rooms : []).slice(0, 40).filter(function (r) { return r && typeof r.name === 'string'; }).map(function (r) {
      var card = { id: cut(r.id || '', 40), name: cut(r.name, 60), prompt: cut(r.prompt || '', 160),
        people: (Array.isArray(r.people) ? r.people : []).slice(0, 14).filter(function (p) { return p && typeof p.name === 'string'; }).map(function (p) { return { name: cut(p.name, 40), state: PEOPLE_STATES.indexOf(p.state) >= 0 ? p.state : null }; }),
        answers: (Array.isArray(r.answers) ? r.answers : []).slice(0, 3).filter(function (a) { return a && typeof a.a === 'string' && a.a; }).map(function (a) { return { q: cut(a.q || '', 90), a: cut(a.a, 220) }; }),
        more: Math.max(0, Math.min(99, Math.floor(num(r.more) || 0))), board: r.board ? cut(r.board, 80) : null, asking: r.asking === true,
        pick: typeof r.pick === 'string' && r.pick ? cut(r.pick, 120) : null, shown: r.shown === true, drawn: r.drawn === true };
      if (r.sharing === true) card.sharing = true;
      // A room given more time: its own end, and still running at the debrief.
      if (num(r.endsAt) != null) card.endsAt = num(r.endsAt);
      if (r.running === true) card.running = true;
      return card;
    });
    return { phase: x.phase === 'debrief' ? 'debrief' : 'running', endsAt: num(x.endsAt), rooms: rooms,
      questions: (Array.isArray(x.questions) ? x.questions : []).slice(0, 8).filter(function (q) { return q && typeof q.label === 'string'; }).map(function (q) {
        return { label: cut(q.label, 40), q: cut(q.q || '', 120), n: Math.max(0, Math.floor(num(q.n) || 0)), of: Math.max(0, Math.floor(num(q.of) || 0)) };
      }) };
  }

  // The stage asks the panel for what to show when it opens, because a
  // message only reaches a frame that is already listening.
  var HELLO = JSON.stringify({ type: STAGE + '-hello', v: 1 });
  function isHello(payload) {
    try { var m = JSON.parse(payload); return !!m && m.type === STAGE + '-hello'; } catch (e) { return false; }
  }

  // A key pressed while the stage has focus belongs to the panel, where
  // reactions live. Only the keys that mean something leave the stage.
  function keyMessage(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return null;
    // Words typed on the stage are words, not shortcuts.
    var t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''))) return null;
    if (!/^[1-8aukdr]$/i.test(e.key || '') && !(e.shiftKey && /^Digit[1-8]$/.test(e.code || ''))) return null;
    return JSON.stringify({ type: STAGE + '-key', key: e.key, code: e.code, shiftKey: !!e.shiftKey });
  }
  function readKey(payload) {
    try {
      var m = JSON.parse(payload);
      return m && m.type === STAGE + '-key' ? { key: String(m.key), code: String(m.code || ''), shiftKey: !!m.shiftKey, target: {} } : null;
    } catch (e) { return null; }
  }

  // The sign-in window hands the session back with postMessage. The panel
  // takes it only from the window it opened, only from this site's own
  // origin, and only in this exact shape: the two tokens Supabase needs to
  // restore a session, and nothing else (not the GitHub token).
  var HANDOFF = 'hs-session';
  function handoff(session) {
    if (!session || !session.access_token || !session.refresh_token) return null;
    return { type: HANDOFF, access_token: String(session.access_token), refresh_token: String(session.refresh_token) };
  }
  function acceptHandoff(event, origin, opened) {
    if (!event || event.origin !== origin) return null;
    if (!opened || event.source !== opened) return null;
    var d = event.data;
    if (!d || d.type !== HANDOFF || typeof d.access_token !== 'string' || typeof d.refresh_token !== 'string') return null;
    if (!d.access_token || !d.refresh_token || d.access_token.length > 8000 || d.refresh_token.length > 1000) return null;
    return { access_token: d.access_token, refresh_token: d.refresh_token };
  }

  // The drawing board for this call (H4): the group's own board in a
  // group's room, the session's board in the main room, and that board's
  // stage view, the tab a teacher presents. The board opens in its own tab,
  // because it needs the hub's sign-in and Meet keeps the panel's and the
  // stage's storage apart from the site's (board-lib.js reads these links).
  var BOARD_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  // A design scene's template (R5, BoardLib.TEMPLATES) rides along, so
  // the board is laid with it the first time it opens.
  var TEMPLATE_KEY = /^[a-z][a-z-]{0,39}$/;
  // A part with a board setting (BoardTemplates) rides along as its id, so an
  // empty board starts from that part's template.
  function boardLinks(cohort, session, groupId, template, partId) {
    if (!cohort || !cohort.slug || !session || session.number == null) return null;
    var q = '/board/?c=' + encodeURIComponent(cohort.slug) + '&s=week-' + Number(session.number);
    var g = groupId && BOARD_UUID.test(groupId) ? groupId.toLowerCase() : null;
    if (g) q += '&g=' + g;
    var t = template && template !== 'blank' && TEMPLATE_KEY.test(template) ? '&t=' + template : '';
    if (partId && BOARD_UUID.test(partId)) t += '&p=' + partId.toLowerCase();
    return { board: q + t, stage: q + '&view=stage' + t, group: !!g };
  }

  // The part a board link carries: every On the board part, whose board is its
  // own (Board templates, rule 5) and starts from its setting, and an In groups
  // part with a setting, for each room's own board to start from. A part from
  // the method, with no row, carries none.
  function boardPart(p, groupId) {
    if (!p || !p.own || !p.id) return null;
    if (p.kind === 'design') return p.id;
    return p.kind === 'rooms' && groupId && p.config && p.config.board ? p.id : null;
  }

  // The only board a stage message may put on the main stage: a stage
  // view of a board on this site, in exactly the shape boardLinks makes.
  var STAGE_BOARD = /^\/board\/\?c=[A-Za-z0-9%._~-]{1,120}&s=week-\d{1,2}(&g=[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?&view=stage(&t=[a-z][a-z-]{0,39})?(&p=[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?$/;


  // A breakout room's own call gets its board on its stage (ADDON-DESIGN.md,
  // The rooms, rule 8). Nobody in a room's call starts Meet's activity for the
  // others, so the room card offers it to anyone in the room while the rooms
  // run. o: { inRoom, phase: 'running' | 'back' | null, stageOn (this
  // person's), othersOn (someone else in the call has it open), said }.
  // Returns null (nothing on the card), or { button } to press, or { line }
  // when the stage is already open, or both after a refusal.
  var ROOM_STAGE_BUTTON = 'Put our board on the stage';
  var ROOM_STAGE_JOIN = 'The stage is already open in this call. To see it, press Join activity at the top right of Meet.';
  // o.sent: the kind of what the room was sent (Sending content into the
  // rooms, rule 3), which the button names; with nothing sent, the board.
  function sends() {
    if (root.RoomSendsLib) return root.RoomSendsLib;
    try { return typeof require === 'function' ? require('./room-sends-lib.js') : null; } catch (e) { return null; }
  }
  function roomStageOffer(o) {
    o = o || {};
    if (!o.inRoom || o.phase !== 'running') return null;
    var RS = o.sent ? sends() : null;
    if (o.stageOn) return { button: null, line: RS ? RS.onStage(o.sent) : 'Our board is on the stage.' };
    if (o.othersOn) return { button: null, line: ROOM_STAGE_JOIN };
    var said = typeof o.said === 'string' && o.said ? o.said : null;
    return { button: RS ? RS.stageButton(o.sent) : ROOM_STAGE_BUTTON, line: said };
  }
  // Why the room's stage did not open. Meet allows one activity per call, so
  // a refusal most often means someone in the room already opened it.
  function roomStageElsewhere(err) {
    var kind = err && (err.errorType || err.name);
    return kind !== 'MeetingPolicyPreventsStartingActivity' && kind !== 'UserCancelled';
  }
  function roomStageError(err) {
    var kind = err && (err.errorType || err.name);
    if (kind === 'MeetingPolicyPreventsStartingActivity') return stageError(err);
    if (kind === 'UserCancelled') return 'The stage did not open.';
    return ROOM_STAGE_JOIN;
  }
  // What a room's own stage shows. o: { inRoom, phase, because: 'time' |
  // 'called', board (a stage link from boardLinks with the room's id), name,
  // endsAt (ms) }. While the rooms run, the room's board fills it with the
  // rooms' clock as the pill at the top right; after the call back, the way
  // back. Null outside a room's call, or when no rooms run.
  function roomStage(o) {
    o = o || {};
    if (!o.inRoom || (o.phase !== 'running' && o.phase !== 'back')) return null;
    if (o.phase === 'back') {
      return { mode: 'scene', part: null, scene: { eyebrow: '', title: 'Come back to the main call', lines: [o.because === 'time' ? 'The time in the rooms is up.' : 'Your leader is calling everyone back.'], items: [], note: null } };
    }
    var board = typeof o.board === 'string' && STAGE_BOARD.test(o.board) && /&g=/.test(o.board) ? o.board : null;
    // An ended room's board is never the stage: a relaunch onto the same call
    // has a new room and a new board (The rooms, rule 11).
    if (o.groupOpen === false) return null;
    // What the room was sent comes first (Sending content into the rooms, rule 3).
    var sent = o.sent && o.sent.kind !== 'board' ? sentView(o.sent, { endsAt: o.endsAt, check: o.check, mstate: o.mstate }) : null;
    if (sent) return sent;
    if (!board) return null;
    var ends = num(o.endsAt);
    return { mode: 'scene', part: ends ? { key: 'clock', name: '', endsAt: ends } : null, scene: { eyebrow: '', title: cut(o.name || 'Our board', 60), lines: o.prompt ? [cut(o.prompt, 300)] : [], items: [], note: null, board: board } };
  }
  // What a breakout room was sent, as its stage draws it (ADDON-DESIGN.md,
  // Sending content into the rooms, rule 3), with the rooms' clock as the
  // pill. s: a RoomSendsLib send; o: { endsAt, check (a cohort's live_checks
  // row for a question), board (a cohort board's stage link), roomCall (an
  // open room's call, whose board is its drawing), mstate (a shared model's
  // state) }. Null for anything a stage may not show.
  function sentView(s, o) {
    o = o || {};
    if (!s || typeof s !== 'object') return null;
    var ends = num(o.endsAt), part = ends ? { key: 'clock', name: '', endsAt: ends } : null;
    if (s.kind === 'question') {
      var q = s.q || {};
      var k = o.check || { id: 'room-' + cut(s.id || 'q', 30), kind: q.kind, prompt: q.prompt, choices: q.choices, points: q.points, see_after: q.seeAfter === true };
      var v = stageView({ part: part, onStage: { kind: 'check', id: k.id }, answerable: false, checks: [Object.assign({}, k, { state: 'open', show_tally: false })] });
      return v.mode === 'check' ? v : null;
    }
    if (s.kind === 'board') {
      if (o.roomCall) return { mode: 'roomdraw', part: part };
      var b = typeof o.board === 'string' && STAGE_BOARD.test(o.board) ? o.board : null;
      return b ? { mode: 'scene', part: part, scene: { eyebrow: '', title: cut(s.name || 'Our board', 60), lines: [], items: [], note: null, board: b } } : null;
    }
    if (s.kind === 'workbook') return { mode: 'card', part: null, card: { body: 'Answer “' + cut(s.title || 'the workbook', 120) + '” in the panel.', endsAt: ends } };
    if (s.kind === 'slide') {
      var SL = root.SlidesLib, text = typeof s.text === 'string' ? s.text.slice(0, 4000) : '';
      var sl = text ? slidesOf({ text: SL && SL.deck ? SL.deck(text) : text, at: 0, shown: 0 }) : null;
      return sl ? { mode: 'slides', part: part, slides: sl } : null;
    }
    if (s.kind === 'site' || s.kind === 'model') {
      var url = frameable(s.url);
      if (!url) return null;
      var page = { url: url, v: 0, name: cut(s.name || '', 80) };
      if (s.kind === 'site') return { mode: 'page', part: part, page: page, mstate: null, html: null };
      var use = s.use === 'together' ? 'together' : 'own';
      page.use = use; page.together = use === 'together'; page.lead = false;
      var ms = use === 'together' && o.mstate && typeof o.mstate.state === 'string' ? { state: o.mstate.state, seq: Math.max(0, Math.floor(num(o.mstate.seq) || 0)) } : null;
      return { mode: 'page', part: part, page: page, mstate: ms, html: null };
    }
    return null;
  }

  // What a stage view shows, in a few words, for the leader's top frame.
  // short: the few words the panel's header has room for, never cut (ADDON-
  // DESIGN.md, Controls in the panel, rule 20); the full words are its tooltip.
  function stageSays(v, short) {
    if (!v) return 'Nothing yet';
    function q(t) { t = String(t || ''); return '\u201c' + (t.length > 60 ? t.slice(0, 59) + '\u2026' : t) + '\u201d'; }
    if (short) {
      if (v.mode === 'card') return 'A card';
      if (v.mode === 'check') return v.shown ? 'One answer' : v.count && !v.count.early ? 'The answers' : 'The question';
      if (v.mode === 'video') return 'A video';
      if (v.mode === 'page' && v.page && /^https:\/\/ideasatplay\.org\/play\//.test(v.page.url || '')) return 'A model';
      if (v.mode === 'part' && v.roomClock) return 'A clock';
      if (v.mode === 'apps') return 'Apps side by side';
    }
    switch (v.mode) {
      case 'studio': return 'Your slide editor, on your stage only';
      case 'welcome': return 'The welcome';
      case 'card': return 'A card: ' + q(v.card && v.card.body);
      // Answers are on the stage only once they are shown to everyone: counts
      // one person sees after answering (early) leave the stage's question as it was.
      case 'check': return v.shown ? 'One answer, under the open question' : (v.count && !v.count.early ? 'Answers to ' : 'The question ') + q(v.prompt) + (v.doc ? ', beside its document' : '');
      case 'app': return (v.who || 'Someone') + (/\/share\/\?screen=/.test(v.url || '') ? '\u2019s screen' : '\u2019s app');
      case 'apps': return 'Apps side by side: ' + (v.apps || []).map(function (a) { return a.who; }).join(', ');
      case 'item': return (v.who || 'Someone') + '\u2019s link';
      case 'tab': return (v.who || 'Someone') + '\u2019s link, for everyone to open';
      case 'blank': return 'Nothing';
      case 'scene': return v.scene && v.scene.board ? 'The board' : 'This part\u2019s slide';
      case 'slides': return 'This part\u2019s slides';
      case 'doc': return 'This part\u2019s document';
      case 'path': return 'Where everyone is on the path';
      case 'rooms': return 'The rooms';
      case 'people': return (v.who || []).join(', ') || 'People';
      case 'person': return v.who || 'Someone';
      case 'room': return 'A room\u2019s work';
      case 'answer': return 'One answer';
      // A model is named by its title, as a website is named for what it is.
      case 'page': return v.page && /^https:\/\/ideasatplay\.org\/play\//.test(v.page.url || '') ? 'A model' + (v.page.name ? ': ' + q(v.page.name) : '') : 'A website';
      case 'roomboard': return 'Propose and vote';
      case 'roomwelcome': return 'The welcome';
      case 'roomdraw': return 'Drawing together';
      case 'video': return 'A video' + (v.video && v.video.name ? ': ' + q(v.video.name) : '');
      case 'part': return v.roomClock ? 'A clock' + (v.part && v.part.name ? ': ' + q(v.part.name) : '') : v.part && v.part.name ? 'This part’s title' : 'Nothing yet';
      default: return v.part && v.part.name ? 'This part\u2019s title' : 'Nothing yet';
    }
  }

  // Show your work (ADDON-DESIGN.md). Only a page the stage would frame is
  // checked: GitHub's links are drawn as words. A check that could not answer
  // lets the page go up.
  function needsSiteCheck(url) { return !!frameable(url); }
  function siteVerdict(c) {
    if (!c || c.ok || c.why === 'address') return { ok: true };
    return { ok: false, why: ['unreachable', 'slow', 'signin', 'download'].indexOf(c.why) >= 0 ? c.why : 'refuses' };
  }
  // The words for the kind of session (PanelWords): 'cohort', or anything
  // else for an open room.
  function words(kind) {
    var P = root.PanelWords || (typeof require === 'function' ? require('./panel-words.js') : null);
    return P.words(kind);
  }
  // whose: a name, for the leader; none, for the learner's own link.
  function siteWords(v, whose, kind) {
    if (!v || v.ok) return '';
    var w = words(kind || 'cohort');
    if (!whose) return v.why === 'unreachable' ? w.workUnreachable : w.workRefused;
    return v.why === 'unreachable' ? w.theirUnreachable(whose) : w.theirRefused(whose);
  }
  function windowBlocked(w) { return !w || !!w.closed; }
  // The line over a question on the stage. Beside a slide it says which half
  // is the question (Week 4: nobody could tell what the two halves were).
  function checkKicker(v) {
    if (!v) return '';
    if (v.rerun) return 'Asked again: how have the answers moved?';
    if (v.answerable && ['choice', 'scale', 'multi'].indexOf(v.kind) >= 0) return 'Answer in your panel';
    if (v.kind === 'dot') return v.answerable ? (v.points > 1 ? 'Put up to ' + v.points + ' dots on it' : 'Put your dot on it') : '';
    if (v.kind === 'mark') return v.answerable ? (v.points > 1 ? 'Draw up to ' + v.points + ' marks on it' : 'Draw your mark on it') : '';
    if (v.kind === 'sort') return v.answerable && !v.count ? 'Sort each card into a pile' : '';
    if (v.kind === 'weigh') return v.answerable && !v.count ? 'Put your reasons on the balance' : '';
    if (v.kind === 'spend') return v.answerable && !v.count ? 'Place your stones' : '';
    if (v.kind === 'tie') return v.answerable && !v.count ? 'Tie ideas together' : '';
    if (!v.slide || v.doc) return '';
    return v.answerable && (v.kind === 'short' || v.kind === 'words') ? 'Answer in your panel' : 'The question';
  }

  // What a learner sees (ADDON-DESIGN.md, "Learners see", December 3, 2026).
  // The learner's own panel takes its heading and first words from these, and
  // the leader's Learners see card draws its miniature from the same answers,
  // so the two cannot drift apart. The leader is shown what a learner who has
  // not answered yet sees.
  function learnerHead(s) {
    s = s || {};
    if (s.waiting) return s.reflection ? '' : 'Answer the question';
    if (s.showing === 'board') return s.questions ? 'Ask a question, and vote' : 'Propose an idea, and vote';
    // A model (model: how it is used): nothing to try while the leader shows
    // it, and their own stage is the thing to try otherwise.
    if (s.showing === 'page' && s.model) return s.model === 'lead' ? '' : s.model === 'together' ? 'Move the model together on your screen' : 'Try the model on your screen';
    if (s.showing === 'page') return 'Try the website on your screen';
    if (s.showing === 'video') return 'Watch the video together';
    return '';
  }
  function learnerWhat(part, first) {
    if (!part) return first && first.name ? 'First: ' + first.name : '';
    return part.slides ? '' : String(part.what || '').split(/\n{2,}/)[0];
  }
  function writes(kind) { return kind === 'short' || kind === 'words'; }
  function questionSection(q) {
    var w = writes(q.kind), list = w ? null : (q.labels || q.choices || []).map(String);
    // A sort keeps its piles first and its cards after (points: how many are
    // piles); the two are named apart, never one row of buttons.
    if (q.kind === 'sort' && q.points > 0 && list) return { kind: 'question', title: String(q.prompt || ''), choices: null, piles: list.slice(0, q.points), cards: list.slice(q.points), writes: false, full: true };
    if (q.kind === 'weigh' && list) return { kind: 'question', title: String(q.prompt || ''), choices: null, piles: list.slice(0, 2), cards: list.slice(2), weigh: true, writes: false, full: true };
    return { kind: 'question', title: String(q.prompt || ''), choices: list, writes: w, full: true };
  }
  // Show my work's three routes, the fitting one chosen (route: 'stage',
  // 'tab', or 'screen'), as the learner's panel draws them.
  function workSection(full, route, kind) {
    var w = words(kind), r = route || 'stage';
    return { kind: 'work', title: w.work, full: full, choices: [{ label: w.routeStage, filled: r === 'stage' }, { label: w.routeTab, filled: r === 'tab' }, { label: w.routeScreen, filled: r === 'screen' }] };
  }
  // A leader editing slides sees them on their own stage only; everyone else
  // keeps the part's slide.
  function learnerStageSays(v) {
    if (v && v.mode === 'studio') v = { mode: 'scene', part: v.part, scene: {} };
    var t = stageSays(v);
    if (v && v.mode === 'check' && !v.shown) t += writes(v.kind) ? ', with a box to write in' : v.kind === 'dot' ? ', with the picture to put a dot on' : v.kind === 'mark' ? ', with the picture to draw on' : v.kind === 'sort' ? ', with cards to sort into piles' : v.kind === 'weigh' ? ', with a balance to put the reasons on' : v.kind === 'spend' ? ', with stones to place' : v.kind === 'tie' ? ', with ideas to tie together' : ', with buttons to answer';
    return t;
  }
  // s: title, what, question { prompt, kind, labels }, reflection, showing
  // ('board' | 'page'), rooms (breakouts running), presenter, custom (no app
  // section), stage { on, view }.
  function learnerSees(s) {
    s = s || {};
    var q = s.question, sections = [];
    if (s.rooms) sections.push({ kind: 'room', title: 'Go to your room', button: 'Join your room', full: true });
    if (q) sections.push(questionSection(q));
    if (s.showing === 'board') sections.push({ kind: 'board', title: s.questions ? 'Ask a question' : 'Propose an idea', button: s.questions ? 'Ask' : 'Propose', full: true });
    // A cohort of its own shape (custom) is any course, not app building.
    var kind = s.custom ? 'open' : 'cohort';
    if (s.presenter) sections.push(workSection(true, null, kind));
    else if (!s.custom) sections.push(workSection(false, null, kind));
    sections.push({ kind: 'ask', title: 'Ask your leader', full: false });
    if (!sections.some(function (x) { return x.full; })) sections[0].full = true;
    var st = s.stage || {};
    return {
      title: s.title || '', head: learnerHead({ waiting: !!q, reflection: s.reflection, showing: s.showing, model: s.model }), what: s.what || '',
      stage: { where: st.on ? 'main' : 'panel', says: learnerStageSays(st.view || null) }, sections: sections
    };
  }
  // The learner's panel is the class in order, one thing open at a time
  // (ADDON-DESIGN.md, December 4, 2026). s.work: learnerWork's answer;
  // s.begun: the session has a part on.
  function learnerOrder(s) {
    s = s || {};
    var lead = s.work === 'lead', first = !s.begun;
    return ['head', 'back', 'where', 'recording', 'vote', 'questions'].concat(
      lead ? ['work'] : [], first ? ['name'] : [],
      ['card', 'signal-stage', 'what', 'part-tools', 'mini-stage', 'slots'],
      lead ? [] : ['work'], ['ask'], first ? [] : ['name'], ['anytime', 'guest-signin', 'recognize', 'foot']);
  }
  // s: presenter (a part where people show their work), queued (waiting to
  // show), onStage (being shown now), opened (the learner unfolded it).
  function learnerWork(s) {
    s = s || {};
    if (s.presenter || s.queued || s.onStage) return 'lead';
    return s.opened ? 'open' : 'folded';
  }
  // s: name (what the class sees, or empty), login (shown instead), begun,
  // opened (pressed Add your name), changeHere (no account page to do it),
  // group (who sees it: the class, or an open room's room).
  function nameAsk(s) {
    s = s || {};
    if (!s.name) return !s.begun || s.opened ? { kind: 'form' } : { kind: 'prompt', text: 'The ' + (s.group || 'class') + (s.login ? ' sees you as ' + s.login + '.' : ' sees no name for you.'), button: 'Add your name' };
    if (!s.changeHere) return { kind: 'none' };
    return s.opened ? { kind: 'form' } : { kind: 'line', text: s.name, button: 'Change' };
  }
  // A learner's own asks worth showing: those still waiting, and those
  // answered since this part began. Help to a room is the room card's.
  function myAsks(requests, me, since) {
    var t = since ? Date.parse(since) : NaN;
    return (requests || []).filter(function (r) {
      if (!r || r.user_id !== me || r.kind === 'help' || r.kind === 'time') return false;
      if (r.state === 'waiting') return true;
      return isFinite(t) && Date.parse(r.created_at) >= t;
    }).slice(-3).reverse();
  }
  // Each builder's slice of a showing part (ADDON-DESIGN.md, "Each builder's
  // slice of the time"): the part's minutes shared by the people here who
  // are in the queue or have an app, rounded down, never under 2. given
  // holds the slice each builder got when they came up; it stays theirs,
  // and only the minutes left are shared by those still waiting.
  // o: { minutes, people: [{ id, here, queued, app }], given: { id: minutes } }
  // -> null without minutes, or { each, waiting: [ids], of: { id: minutes } }
  function showSlices(o) {
    o = o || {};
    var total = Math.round(Number(o.minutes) || 0);
    if (!(total > 0)) return null;
    var given = o.given || {}, spent = 0, of = {}, waiting = [];
    Object.keys(given).forEach(function (id) {
      var m = Math.round(Number(given[id]) || 0);
      if (m > 0) { spent += m; of[id] = m; }
    });
    (o.people || []).forEach(function (p) {
      if (!p || !p.id || !p.here || !(p.queued || p.app) || of[p.id] || waiting.indexOf(p.id) >= 0) return;
      waiting.push(p.id);
    });
    var each = waiting.length ? Math.max(2, Math.floor((total - spent) / waiting.length)) : null;
    waiting.forEach(function (id) { of[id] = each; });
    return { each: each, waiting: waiting, of: of };
  }
  function sliceWords(s) { return s && s.each ? s.each + ' min each' : ''; }
  // The room's clock for a builder's turn: their name, their minutes.
  function turnClock(name, minutes) {
    var m = Math.round(Number(minutes) || 0);
    return m > 0 ? { t: 'clock', seconds: m * 60, label: String(name || '').slice(0, 80) } : null;
  }
  // Which version of Show your work each person here has, by name, from what
  // is recorded: a link that fits everyone's own tab (showRoute) has that
  // route first, and no address yet puts the address field first. Someone
  // already waiting to show is listed with the leader's Show it, not here.
  // people: [{ id, name, app }]; verdict(url): the check's answer, or null.
  function workVariants(people, queued, verdict, kind) {
    var share = [], address = [];
    (people || []).forEach(function (p) {
      if (queued && queued[p.id]) return;
      if (!p.app) return address.push(p.name);
      var v = verdict ? verdict(p.app) : null;
      if (showRoute(p.app, v).route === 'tab') share.push(p.name);
    });
    var out = [];
    if (share.length) out.push({ label: words(kind || 'cohort').routeTab, names: share });
    if (address.length) out.push({ label: words(kind || 'cohort').askedAddress, names: address });
    return out;
  }
  // An open room's one view for everyone but the host, in the order guestNow
  // draws it. A question or Propose and vote ends the view.
  function guestParts(room) {
    var r = room || {}, out = [];
    if (r.groups) out.push('groups');
    if (r.workbook && r.workbook.open) out.push('workbook');
    if (r.worksOpen) out.push('works');
    // With one answer up (Pick for discussion), everyone else keeps answering.
    if ((r.show === 'question' || r.show === 'answer') && r.question && r.question.open) out.push('question');
    else if (r.show === 'board') out.push('board');
    else out.push('follow');
    return out;
  }
  function followLine(room) { return room && room.hostName ? 'With ' + room.hostName + ', on the main stage.' : 'Follow along on the main stage.'; }
  // o: view (what a guest's stage draws, RoomLib.toView), stageOn,
  // labels (the open question's choices as words).
  function guestSees(room, o) {
    var r = room || {}; o = o || {};
    var sections = guestParts(r).map(function (k) {
      if (k === 'groups') return { kind: 'room', title: 'Your room', button: 'Join your room', full: true };
      if (k === 'workbook') return { kind: 'workbook', title: r.workbook.title || 'The workbook', full: true };
      if (k === 'works') return workSection(true, null, 'open');
      if (k === 'question') return questionSection({ prompt: r.question.prompt, kind: r.question.kind, labels: o.labels || r.question.choices, points: r.question.points });
      if (k === 'board') return { kind: 'board', title: r.board || 'Propose an idea', button: 'Propose', full: true };
      return { kind: 'follow', title: followLine(r), full: true };
    });
    return {
      title: r.title || 'Your session', head: '', what: '',
      stage: { where: o.stageOn ? 'main' : 'none', says: o.stageOn ? learnerStageSays(o.view || null) : 'No main stage is open' }, sections: sections
    };
  }
  // Everyone in the room but the host whose own stage is not open.
  function stagesNotOpen(room) {
    var r = room || {}, open = r.stages || [];
    return (r.people || []).filter(function (p) { return p.id !== r.host && open.indexOf(p.id) < 0; }).map(function (p) { return p.name || 'A guest'; });
  }

  // What on_stage() was read for: a pin's kind, id, and whether its name shows.
  function detailKey(on) { return on ? on.kind + ':' + on.id + ':' + !!on.named : null; }
  // A pin only on_stage() can fill (one answer, a room, pre-class work) waits
  // until that read is in, so every stage keeps what it showed rather than
  // the part's title in between (Pick for discussion, rule 3; final real-call
  // recheck, December 4, 2026).
  function stageWaits(on, readFor) {
    if (!on || (on.kind !== 'answer' && on.kind !== 'room' && on.kind !== 'work')) return false;
    return readFor !== detailKey(on);
  }

  var lib = { roomsOf: roomsOf, detailKey: detailKey, stageWaits: stageWaits,
    meetingCode: meetingCode, findRoom: findRoom, roomNow: roomNow, panelPlan: panelPlan, timeLeft: timeLeft, msToNextSecond: msToNextSecond, everySecond: everySecond,
    heftTurn: heftTurn, handOr: handOr, stageView: stageView, pickedAnswer: pickedAnswer, stageSays: stageSays, sceneOf: sceneOf, stageError: stageError, stageMessage: stageMessage, actMessage: actMessage, readAct: readAct, frameable: frameable, docUrl: docUrl, keyMessage: keyMessage, readKey: readKey, readStageMessage: readStageMessage, HELLO: HELLO, isHello: isHello,
    handoff: handoff, acceptHandoff: acceptHandoff, boardLinks: boardLinks, boardPart: boardPart, roomStageOffer: roomStageOffer, roomStageError: roomStageError, roomStageElsewhere: roomStageElsewhere, roomStage: roomStage, sentView: sentView, ROOM_STAGE_BUTTON: ROOM_STAGE_BUTTON,
    needsSiteCheck: needsSiteCheck, siteVerdict: siteVerdict, showRoute: showRoute, checkWord: checkWord, panelAt: panelAt, showingOf: showingOf, cleanPlace: cleanPlace, placeLine: placeLine, hostName: hostName, checkLink: checkLink, routeWords: routeWords, siteWords: siteWords, windowBlocked: windowBlocked, checkKicker: checkKicker,
    learnerHead: learnerHead, learnerWhat: learnerWhat, learnerStageSays: learnerStageSays, learnerSees: learnerSees, learnerOrder: learnerOrder, learnerWork: learnerWork, nameAsk: nameAsk, myAsks: myAsks, workVariants: workVariants, showSlices: showSlices, sliceWords: sliceWords, turnClock: turnClock, guestParts: guestParts, guestSees: guestSees, followLine: followLine, stagesNotOpen: stagesNotOpen
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.AddonLib = lib;
})(typeof globalThis !== 'undefined' ? globalThis : this);
