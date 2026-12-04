// Open rooms (ADDON-DESIGN.md, "Open rooms"): what the panel, the stage, and
// the room's own page need to know, with no page or network in it. Tested in
// tools/test/room-lib.test.mjs. The room's rules are in tools/rooms.
(function (root) {
  var CODE = /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/;
  var TEMPLATE = 'https://github.com/new?template_owner=humanshaped&template_name=stage-template';
  var STARTER = '# What are we building today?\n\n> Say why you called this group together.\n\n---\n\n# One thing we want to be true by the end\n\n> Ask the room, and let them answer on the board.\n\n---\n\n# Try it\n\n> Show your page on the main stage. Everyone gets their own copy to use.\n'; // kit: content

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
    var letters = (m ? m[1] : s).replace(/[^a-z]/g, '');
    return letters.length === 10 ? code(letters.slice(0, 3) + '-' + letters.slice(3, 7) + '-' + letters.slice(7)) : null;
  }
  function link(origin, c) { return origin + '/room/?' + c; }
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
  function nextStep(room, s) {
    s = s || {};
    if (!s.stageOn) return { label: 'Open the main stage', act: 'stage' };
    if (room.show === 'question') return { label: 'Close the question', act: 'close' };
    var step = slideStep(room, s);
    if (s.planNext && step.act !== 'next') return { label: 'Next: ' + s.planNext.title, act: 'part', part: s.planNext.part };
    return step;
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
  function here(n) { return n + ' here'; }

  // What a stage draws for a room. A person who has not answered sees no count
  // until they have, so nobody answers with the crowd; the host always sees it.
  function toView(room, c) {
    c = c || {};
    var A = c.addon, part = room.clock ? { key: 'clock', name: room.clock.label || '', endsAt: room.clock.endsAt } : null;
    if (!room.on) return { mode: 'roomwelcome', part: null, waiting: true, title: '', host: '' };
    if (room.show === 'slides' && c.talk) return { mode: 'slides', part: part, slides: { text: c.talk, at: room.at, shown: room.shown } };
    if (room.show === 'question' && room.question && room.question.open && A) {
      var q = room.question, isHost = room.host === c.you;
      var hide = !isHost && !c.mine;
      var results = {}; results[q.id] = room.summary || { total: 0 };
      var v = A.stageView({
        part: part, onStage: { kind: 'check', id: q.id }, answerable: !isHost, results: results,
        mineOf: function () { return c.mine || null; },
        // A dot or mark question is answered on the slide the room is on.
        besideSlides: (q.kind === 'dot' || q.kind === 'mark') && c.talk ? { text: c.talk, at: room.at, shown: room.shown } : null,
        checks: [{ id: q.id, state: 'open', kind: q.kind, prompt: q.prompt, choices: q.choices, points: q.points, show_tally: q.reveal && !hide, see_after: q.seeAfter === true }]
      });
      v.host = isHost;
      return v;
    }
    if (room.show === 'draw') return { mode: 'roomdraw', part: part };
    // A workbook is answered in each person's own panel; the stage says so.
    if (room.show === 'workbook' && room.workbook) return { mode: 'card', part: null, card: { body: 'Answer “' + room.workbook.title + '” in ' + (c.here ? 'the panel.' : 'the Human Shaped panel beside the call.'), endsAt: part ? part.endsAt : null } };
    if (room.show === 'board') return { mode: 'roomboard', part: part, prompt: room.board || '', notes: isQuestions(room.board) ? (room.notes || []).map(function (n) { return Object.assign({}, n, { name: '' }); }) : room.notes || [], you: c.you, host: room.host === c.you, questions: isQuestions(room.board) };
    // Video together: every stage plays its own copy, steered toward the room's.
    if (room.show === 'video' && room.video) return { mode: 'video', part: part, video: room.video, lead: room.host === c.you };
    // A model the leader shows is moved from the host's own stage alone.
    var led = room.page ? Object.assign({}, room.page, { lead: room.host === c.you }) : null;
    if (room.show === 'page' && room.page) return { mode: 'page', part: part, page: led, mstate: room.mstate || null, html: room.page.owner || room.page.url ? null : (c.html || '') };
    if (room.show === 'card' && room.card) return { mode: 'card', part: null, card: { body: room.card, endsAt: part ? part.endsAt : null } };
    // A clock on a clear stage is the stage: large, with what it is for.
    if (room.show === 'blank') return part ? { mode: 'part', part: part, roomClock: true } : { mode: 'blank', part: null };
    return { mode: 'roomwelcome', part: part, title: room.title, host: room.hostName, goals: Array.isArray(room.goals) ? room.goals.slice(0, 8) : [] };
  }

  // Between a person's own panel and their own stage, through Meet's frame
  // messages: the two do not share this browser's storage inside Meet
  // (measured November 6, 2026). Kinds: hello (stage asks), you (the panel's
  // room identity, and whether the slides are being edited), edit, deck, done,
  // and go: the panel sends a stage of the other kind (a cohort's, or an open
  // room's) to the stage this call runs now, after a switch of sessions.
  var FRAME = 'hs-room-frame', KINDS = ['hello', 'you', 'edit', 'deck', 'done', 'go'];
  var STAGE_PAGE = /^\/addon\/stage\/(\?room=[a-z]{3}-[a-z]{4}-[a-z]{3})?$/;
  function frameMessage(k, data) { return JSON.stringify(Object.assign({}, data || {}, { type: FRAME, k: k })); }
  function readFrame(payload) {
    var m;
    try { m = JSON.parse(payload); } catch (e) { return null; }
    if (!m || m.type !== FRAME || KINDS.indexOf(m.k) < 0) return null;
    if (m.k === 'you' && !(typeof m.secret === 'string' && /^[0-9a-f]{32}$/.test(m.secret))) return null;
    if (m.text != null && typeof m.text !== 'string') return null;
    if (m.k === 'go' && !STAGE_PAGE.test(String(m.url || ''))) return null;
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
  var lib = { QUESTIONS: QUESTIONS, isQuestions: isQuestions, retryDelay: retryDelay, steady: steady, refusedHere: refusedHere, CODE: CODE, TEMPLATE: TEMPLATE, STARTER: STARTER, code: code, codeOfSearch: codeOfSearch, typed: typed, link: link, socket: socket, repoOf: repoOf, siteOf: siteOf, pagesUrl: pagesUrl, pageFile: pageFile, commitUrl: commitUrl, rawUrl: rawUrl, editUrl: editUrl, assetBase: assetBase, withBase: withBase, titleOf: titleOf, deckBody: deckBody, stops: stops, stopAt: stopAt, nextStep: nextStep, people: people, here: here, toView: toView, frameMessage: frameMessage, readFrame: readFrame };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.RoomLib = lib;
})(typeof globalThis !== 'undefined' ? globalThis : this);
