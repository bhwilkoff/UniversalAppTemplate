// A session as a file a host keeps in their own Drive (MyDrive), run part by
// part in any Meet call with no account (open rooms). One shape for what the
// builder saves and what a room runs. Tested in tools/test/session-plan.test.mjs.
//
// A part is one of:
//   { kind: 'talk', title, slides }                      slides in the deck syntax
//   { kind: 'question', title, prompt, ask, choices }    ask: choice|multi|scale|words|short|rank|dot|mark|sort
//                                                        (dot also keeps dots: 1 to 3, each person's
//                                                        dots on the slide the room is on; mark keeps
//                                                        marks: 1 to 3, each person's strokes on it;
//                                                        sort keeps piles: 2 to 4 names, and its
//                                                        choices are the 2 to 12 cards; any but short
//                                                        may keep seeAfter: true, each person sees
//                                                        the answers once they have answered; choice and
//                                                        multi may keep correct: [1-based choices] and
//                                                        why: up to 280 characters, which only a Live
//                                                        presentation uses, as a quiz question)
//   { kind: 'model', title, url, use, together }         an Ideas at Play model, used
//                                                        'lead', 'together', or 'own'
//   { kind: 'site', title, url }                         a website
//   { kind: 'card', title, body }                        words on every stage
//   { kind: 'clock', title, minutes }                    a clock for the part
//   { kind: 'workbook', title, blocks }                  each person answers in their panel
//   { kind: 'vote', title, prompt }                      Propose and vote: ideas, then votes
//   { kind: 'draw', title, elements?, board? }           Draw together: the shared whiteboard,
//                                                        set up ahead with Excalidraw elements,
//                                                        starting from a template (board:
//                                                        BoardTemplates' { shape, labels,
//                                                        marks, prompt }), laid under them
//   { kind: 'video', title, url }                        Video together: a YouTube, archive.org,
//                                                        or video file link (VideoSyncLib.parseSource)
//   { kind: 'groups', title, minutes, prompt?, rooms?, links?, board? }  In groups: everyone goes to a Meet
//                                                        room for the minutes; rooms (2 to 20) or one
//                                                        for every four people. Each room is a fresh
//                                                        call made at the launch; links (older files
//                                                        only, one per room) still win; board: the
//                                                        template every room's drawing starts from
//   Any part may also keep minutes (how long it should take), notes (for
//   the people who edit the file; never sent to the room), and open (what
//   people open in their own tab while it is on: { kind, title, url, id?,
//   type? }, at most 6, PreworkLib). PLAN-DESIGN.md.
//     blocks: { key, type: text|free|choice|table, text, choices?, multiple?, rows? }
//     (a cohort workbook's own block shape, without files)
(function (root) {
  var KIND = 'human-shaped-session';
  var ASKS = ['choice', 'multi', 'scale', 'words', 'short', 'rank', 'dot', 'mark', 'sort', 'weigh', 'spend', 'tie'];
  var MODEL = /^https:\/\/ideasatplay\.org\/play\/[a-z0-9-]{1,140}\?v=\d{1,4}$/;
  var USES = ['lead', 'together', 'own'];
  function useOf(p) { return USES.indexOf(p.use) >= 0 ? p.use : p.together === true ? 'together' : 'own'; }

  // A workbook's blocks that can run in a room, in the cohort workbook's own
  // shape; a block missing its words or choices is left out.
  function blocks(list) {
    var n = 0;
    return (Array.isArray(list) ? list : []).slice(0, 60).map(function (b) {
      if (!b || ['text', 'free', 'choice', 'table'].indexOf(b.type) < 0) return null;
      var text = String(b.text == null ? '' : b.text).trim().slice(0, 3000);
      if (!text) return null;
      var o = { key: 'b' + (++n), type: b.type, text: text };
      if (b.type === 'choice') {
        o.multiple = b.multiple === true;
        o.choices = (Array.isArray(b.choices) ? b.choices : []).map(function (c) { return str(c, 200); }).filter(Boolean).slice(0, 12);
        if (o.choices.length < 2) { n--; return null; }
      }
      if (b.type === 'table') {
        o.rows = (Array.isArray(b.rows) ? b.rows : []).slice(0, 20).map(function (r) {
          return (Array.isArray(r) ? r : []).slice(0, 8).map(function (c) { var t = str(c && c.text, 300); return { text: t, fill: !t }; });
        }).filter(function (r) { return r.length; });
        if (!o.rows.length) { n--; return null; }
      }
      return o;
    }).filter(Boolean);
  }
  // A board set up ahead (Draw together): Excalidraw elements the room will
  // take ('strokes' in tools/rooms/room-logic.js), drawn ones only, no
  // pictures (the room's board has no images), within the room's limits.
  var DRAW_MOST = 2000, DRAW_BYTES = 1200000;
  function drawing(list) {
    var out = [], bytes = 0;
    (Array.isArray(list) ? list : []).forEach(function (e) {
      if (out.length >= DRAW_MOST || !e || typeof e !== 'object' || e.isDeleted || e.type === 'image') return;
      if (typeof e.id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(e.id) || !Number.isInteger(e.version) || !Number.isInteger(e.versionNonce)) return;
      var n = JSON.stringify(e).length; if (n > 60000 || bytes + n > DRAW_BYTES) return;
      bytes += n; out.push(e);
    });
    return out;
  }
  function str(v, n) { return String(v == null ? '' : v).trim().slice(0, n); }
  function dotsOf(v) { var n = Number(v); return n === 2 || n === 3 ? n : 1; }
  // The video a part's link names (assets/video-sync-lib.js), looked up when
  // asked, so this file loads in any order.
  function videoOf(url) {
    var VS = root.VideoSyncLib || (typeof require === 'function' ? require('./video-sync-lib.js') : null);
    return VS && typeof url === 'string' && url.length <= 2000 ? VS.parseSource(url) : null;
  }
  // Board templates (assets/board-templates-lib.js), looked up when asked.
  function boardTemplates() {
    return root.BoardTemplates || (typeof require === 'function' ? require('./board-templates-lib.js') : null);
  }
  function https(u) { return /^https:\/\/\S+$/.test(String(u || '')) && String(u).length <= 2000; }

  // What a part asks people to open in their own tab while it is on (Open
  // during this part, PLAN-DESIGN.md): PreworkLib's items, at most 6, looked
  // up when asked; a part without any keeps no key.
  function prework() { return root.PreworkLib || (typeof require === 'function' ? require('./prework-lib.js') : null); }
  function withOpen(c, p) {
    var W = prework(), items = c && W && p && Array.isArray(p.open) ? W.clean(p.open, W.PART_MAX) : [];
    if (items.length) c.open = items;
    return c;
  }
  // The parts that can run, cut to size; anything else is dropped.
  function clean(parts) {
    return (Array.isArray(parts) ? parts : []).slice(0, 60).map(function (p) { return withOpen(cleanPart(p), p); }).filter(Boolean);
  }
  // The choices a quiz question marks right (1-based, one for a one-choice question, any for several),
  // and the most a reason may say; a mark off the list, or on another kind of question, is dropped.
  var WHY_MAX = 280;
  function correctOf(list, ask, count) {
    if (ask !== 'choice' && ask !== 'multi') return [];
    var out = (Array.isArray(list) ? list : []).map(Number).filter(function (n, i, a) { return n >= 1 && n <= count && Math.floor(n) === n && a.indexOf(n) === i; }).sort(function (a, b) { return a - b; });
    return ask === 'choice' && out.length > 1 ? [] : out;
  }
  function cleanPart(p) {
    if (!p || typeof p !== 'object') return null;
    var title = str(p.title, 120);
    if (p.kind === 'talk') return typeof p.slides === 'string' && p.slides.trim() ? { kind: 'talk', title: title || 'Slides', slides: p.slides.slice(0, 42000) } : null;
    if (p.kind === 'question') {
      var ask = ASKS.indexOf(p.ask) >= 0 ? p.ask : 'short', prompt = str(p.prompt, 500);
      var choices = (Array.isArray(p.choices) ? p.choices : []).map(function (c) { return str(c, 120); }).filter(Boolean).slice(0, ask === 'sort' || ask === 'tie' ? 12 : ask === 'spend' ? 6 : 8);
      var listed = ask === 'choice' || ask === 'multi' || ask === 'rank' || ask === 'sort';
      if (!prompt || (listed && choices.length < 2)) return null;
      var q = { kind: 'question', title: title || 'Question', prompt: prompt, ask: ask, choices: listed || ask === 'weigh' || ask === 'spend' || ask === 'tie' ? choices : [] };
      // Place your stones may come without its choices, too.
      if (ask === 'spend') q.stones = p.stones >= 3 && p.stones <= 10 ? Math.floor(p.stones) : 5;
      if (ask === 'scale') {
        var pts = Math.round(Number(p.points)), ends = (Array.isArray(p.ends) ? p.ends : []).slice(0, 2).map(function (e) { return str(e, 40); });
        q.points = pts >= 3 && pts <= 10 ? pts : 5;
        if (ends[0] || ends[1]) q.ends = [ends[0] || '', ends[1] || ''];
      }
      if (ask === 'dot') q.dots = dotsOf(p.dots);
      if (ask === 'mark') q.marks = dotsOf(p.marks);
      if (ask === 'sort') {
        var piles = (Array.isArray(p.piles) ? p.piles : []).map(function (c) { return str(c, 60); }).filter(Boolean).slice(0, 4);
        if (piles.length < 2 || piles.some(function (x, i) { return piles.indexOf(x) !== i; })) return null;
        q.piles = piles;
      }
      // Weigh it up may come without its reasons: they are chosen in the call.
      if (ask === 'weigh') {
        var sides = (Array.isArray(p.sides) ? p.sides : []).slice(0, 2).map(function (c) { return str(c, 60); });
        if (!sides[0] || !sides[1] || sides[0] === sides[1]) return null;
        q.sides = sides;
      }
      if (p.seeAfter === true && ask !== 'short') q.seeAfter = true;
      var key = correctOf(p.correct, ask, choices.length);
      if (key.length) { q.correct = key; var why = str(p.why, WHY_MAX); if (why) q.why = why; }
      return q;
    }
    // How the model is used (ModelModes): use, read from an older file's together.
    if (p.kind === 'model') { var use = useOf(p); return MODEL.test(p.url || '') ? { kind: 'model', title: title || 'A model', url: p.url, use: use, together: use === 'together' } : null; }
    if (p.kind === 'site') return https(p.url) ? { kind: 'site', title: title || 'A website', url: p.url } : null;
    if (p.kind === 'card') { var body = str(p.body, 400); return body ? { kind: 'card', title: title || 'Instructions', body: body } : null; }
    if (p.kind === 'workbook') { var bl = blocks(p.blocks); return bl.length ? { kind: 'workbook', title: title || 'A workbook', blocks: bl } : null; }
    if (p.kind === 'clock') { var m = Math.round(Number(p.minutes)); return m >= 1 && m <= 120 ? { kind: 'clock', title: title || 'Timer', minutes: m } : null; }
    if (p.kind === 'vote') { var vp = str(p.prompt, 300); return vp ? { kind: 'vote', title: title || 'Propose and vote', prompt: vp } : null; }
    if (p.kind === 'draw') {
      var d = { kind: 'draw', title: title || 'Draw together' }, BT = boardTemplates(), bd = BT ? BT.clean(p.board) : null;
      // The template's own elements come from its setting, never from the file.
      var els = drawing(p.elements).filter(function (e) { return !/^tpl-/.test(e.id); });
      if (bd) d.board = bd;
      if (els.length) d.elements = els;
      return d;
    }
    if (p.kind === 'groups') {
      var gm = Math.round(Number(p.minutes));
      if (!(gm >= 1 && gm <= 120)) return null;
      var g = { kind: 'groups', title: title || 'In groups', minutes: gm }, gp = str(p.prompt, 300);
      if (gp) g.prompt = gp;
      var gr = Math.round(Number(p.rooms));
      if (gr >= 2 && gr <= 20) g.rooms = gr;
      var gl = meetLinks(p.links);
      if (gl.length) g.links = gl;
      var GT = boardTemplates(), gb = GT ? GT.clean(p.board) : null;
      if (gb) g.board = gb;
      return g;
    }
    if (p.kind === 'video') return videoOf(p.url) ? { kind: 'video', title: title || 'Video', url: String(p.url).trim() } : null;
    return null;
  }

  function session(title, parts) { return { kind: KIND, version: 1, title: str(title, 120) || 'A session', parts: clean(parts) }; }

  // What the room is sent to run a part, in order.
  // Meet links as the room takes them (tools/rooms/room-logic.js meetOk):
  // each call once, at most twenty, a bare meet.google.com/… read as https.
  var MEETLINK = /^(?:https:\/\/)?(?:www\.)?meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})(?:[/?#].*)?$/;
  function meetLinks(list) {
    var out = [];
    (Array.isArray(list) ? list : String(list || '').split(/\s+/)).forEach(function (u) {
      var x = MEETLINK.exec(String(u || '').trim()), link = x && 'https://meet.google.com/' + x[1];
      if (link && out.indexOf(link) < 0 && out.length < 20) out.push(link);
    });
    return out;
  }

  // An In groups part's board as its launch carries it to every room
  // (ADDON-DESIGN.md, Board templates, rule 7): its setting, headed by its
  // own heading or else by what the rooms are for; null for a blank board.
  function launchBoard(p) {
    var BT = boardTemplates(), b = p && BT ? BT.clean(p.board) : null;
    if (!b) return null;
    var head = str(p.prompt, 300);
    if (!b.prompt && head) b.prompt = head;
    return b;
  }
  // What a breakout room's panel sends to lay that board on its own call's
  // drawing ('lay' in tools/rooms/room-logic.js, which lays it only on a
  // drawing nothing was ever on), headed by the room's own prompt when the
  // launch's board has no heading.
  function layMessages(board, roomPrompt) {
    var BT = boardTemplates(), b = BT ? BT.clean(board) : null;
    if (!b) return [];
    var head = str(roomPrompt, 300);
    if (!b.prompt && head) b.prompt = head;
    var els = BT.elements(b);
    return els.length ? [{ t: 'lay', elements: els }] : [];
  }

  // key: the part's place in the session, so a Draw together part puts up its
  // own drawing (ADDON-DESIGN.md, Board templates, rule 5).
  // opts.inperson: the room is a Live presentation, which alone takes a correct answer; a
  // Meet or Zoom run ignores the marks, as the rooms Worker would refuse them.
  function messages(p, key, opts) {
    if (!p) return [];
    if (p.kind === 'talk') return [{ t: 'talk', text: p.slides, title: p.title, show: true, at: 0, shown: 0 }];
    if (p.kind === 'question') {
      var after = p.seeAfter === true ? { seeAfter: true } : {};
      if (p.ask === 'dot') return [Object.assign({ t: 'ask', kind: 'dot', prompt: p.prompt, choices: [], points: dotsOf(p.dots) }, after)];
      if (p.ask === 'mark') return [Object.assign({ t: 'ask', kind: 'mark', prompt: p.prompt, choices: [], points: dotsOf(p.marks) }, after)];
      // A sort's piles go first in its choices, and points says how many there are (LiveLib.sortPiles).
      if (p.ask === 'sort') return [Object.assign({ t: 'ask', kind: 'sort', prompt: p.prompt, choices: (p.piles || []).concat(p.choices || []), points: (p.piles || []).length }, after)];
      if (p.ask === 'spend') return (p.choices || []).length < 2 ? [] : [Object.assign({ t: 'ask', kind: 'spend', prompt: p.prompt, choices: p.choices, points: p.stones || 5 }, after)];
      if (p.ask === 'tie') return (p.choices || []).length < 3 ? [] : [Object.assign({ t: 'ask', kind: 'tie', prompt: p.prompt, choices: p.choices }, after)];
      // Weigh it up: its two sides, then its reasons. With no reasons yet nothing is asked; the leader's card gathers them.
      if (p.ask === 'weigh') return (p.choices || []).length < 2 ? [] : [Object.assign({ t: 'ask', kind: 'weigh', prompt: p.prompt, choices: p.sides.concat(p.choices), points: 2 }, after)];
      // A scale's two end words go first in its choices, and points says how long it is (LiveLib.scaleLabels).
      if (p.ask === 'scale') return [Object.assign({ t: 'ask', kind: 'scale', prompt: p.prompt, choices: p.ends || [], points: p.points || 5 }, after)];
      var quiz = opts && opts.inperson === true && p.correct && p.correct.length ? Object.assign({ correct: p.correct.slice() }, p.why ? { why: p.why } : {}) : {};
      return [Object.assign({ t: 'ask', kind: p.ask, prompt: p.prompt, choices: p.choices }, after, quiz)];
    }
    if (p.kind === 'model') { var use = useOf(p); return [{ t: 'site', url: p.url, name: p.title, use: use, together: use === 'together' }]; }
    if (p.kind === 'site') return [{ t: 'site', url: p.url, name: p.title }];
    if (p.kind === 'card') return [{ t: 'card', body: p.body }];
    if (p.kind === 'clock') return [{ t: 'clock', seconds: p.minutes * 60, label: p.title }];
    if (p.kind === 'workbook') return [{ t: 'workbook', title: p.title, blocks: p.blocks }];
    if (p.kind === 'vote') return [{ t: 'board', prompt: p.prompt }];
    // Paused at the start: the leader presses Play once everyone has joined it.
    // A groups part puts what the rooms are for in front of everyone; the
    // host sends people to rooms with one press on the part's card.
    if (p.kind === 'groups') return p.prompt ? [{ t: 'card', body: p.prompt }] : [];
    if (p.kind === 'video') { var src = videoOf(p.url); return src ? [{ t: 'video', src: src, name: p.title, playing: false, pos: 0 }] : []; }
    if (p.kind === 'draw') {
      var BT = boardTemplates(), laid = BT && p.board ? BT.elements(p.board) : [];
      var m = [key != null ? { t: 'draw', part: String(key) } : { t: 'draw', clear: true }], els = laid.concat(p.elements || []);
      for (var i = 0; i < els.length; i += 150) m.push({ t: 'strokes', elements: els.slice(i, i + 150) });
      return m;
    }
    return [];
  }

  // A cohort session's plan (scenes, with their decks) as a file's parts:
  // each part's slides first, then what it asks or shows. Kinds a room cannot
  // run on its own (breakouts, the board, showing work) become a card with
  // their prompt, so the host still has the words.
  // Workbooks (the cohort's rows: { id, kind, title, blocks }) come along as
  // workbook parts: a room part's workbooks just after it, and the session's
  // other individual workbooks at the end. A picture in a block's words stays
  // in the cohort's private storage, so its line is left out.
  function wbPart(w) {
    var bl = (w.blocks || []).map(function (b) { return Object.assign({}, b, { text: String(b.text || '').split('\n').filter(function (l) { return !/^!\[\]\([^)]*\)$/.test(l.trim()); }).join('\n') }); });
    return { kind: 'workbook', title: w.title, blocks: bl };
  }
  function fromScenes(scenes, decks, workbooks) {
    var out = [], byId = {}, used = {};
    (workbooks || []).forEach(function (w) { if (w && w.id) byId[w.id] = w; });
    (scenes || []).forEach(function (s) {
      var c = s.config || {}, deck = (decks && decks[s.id]) || s.slides || '';
      if (deck && String(deck).trim()) out.push({ kind: 'talk', title: s.title, slides: deck });
      if (s.kind === 'question' && c.prompt) {
        var q = { kind: 'question', title: s.title, prompt: c.prompt, ask: c.kind || (c.options && c.options.length ? 'choice' : 'short'), choices: c.options || [] };
        if (q.ask === 'dot') q.dots = dotsOf(c.points);
        if (q.ask === 'mark') q.marks = dotsOf(c.points);
        if (q.ask === 'sort') { var n = Number(c.points) || 0; q.piles = (c.options || []).slice(0, n); q.choices = (c.options || []).slice(n); }
        if (q.ask === 'tie') q.choices = (c.options || []).slice();
        if (q.ask === 'spend') { q.choices = (c.options || []).slice(); q.stones = c.points; }
        if (q.ask === 'weigh') { q.sides = (c.options || []).slice(0, 2); q.choices = (c.options || []).slice(2); }
        if (q.ask === 'scale') { q.points = Number(c.points) || 5; if ((c.options || []).length) q.ends = c.options.slice(0, 2); }
        if (c.see_after === true && q.ask !== 'short') q.seeAfter = true;
        out.push(q);
      }
      else if (s.kind === 'vote') out.push({ kind: 'vote', title: s.title, prompt: c.prompt });
      else if (s.kind === 'card') out.push({ kind: 'card', title: s.title, body: s.body });
      else if (s.kind === 'clock') out.push({ kind: 'clock', title: s.title, minutes: s.minutes });
      else if (s.kind === 'model' && c.show && c.show.url) out.push({ kind: 'model', title: c.show.name || s.title, url: c.show.url, use: c.use });
      else if (s.kind === 'site' && c.show && c.show.url) out.push({ kind: 'site', title: c.show.name || s.title, url: c.show.url });
      else if (c.show && c.show.url) out.push(MODEL.test(c.show.url) ? { kind: 'model', title: c.show.name || s.title, url: c.show.url } : { kind: 'site', title: c.show.name || s.title, url: c.show.url });
      else if (s.kind === 'rooms') out.push({ kind: 'groups', title: s.title, minutes: Math.min(120, Number(s.minutes) || 10), prompt: c.prompt || '', rooms: c.groups, board: c.board });
      else if (s.kind === 'design') out.push(c.board ? { kind: 'draw', title: s.title, board: c.board } : { kind: 'draw', title: s.title });
      else if (['presenter', 'reflection'].indexOf(s.kind) >= 0 && c.prompt) out.push({ kind: 'card', title: s.title, body: c.prompt });
      else if (s.kind === 'break') out.push({ kind: 'clock', title: s.title, minutes: s.minutes });
      else if (s.kind === 'video' && c.video) out.push({ kind: 'video', title: s.title, url: c.video });
      (Array.isArray(c.workbooks) ? c.workbooks : []).forEach(function (id) { if (byId[id] && !used[id]) { used[id] = true; out.push(wbPart(byId[id])); } });
    });
    (workbooks || []).forEach(function (w) { if (w && w.id && !used[w.id] && w.kind !== 'group') out.push(wbPart(w)); });
    return clean(out);
  }

  // A workbook's answers, for keeping. The host's copy is a CSV with a row
  // per person and a column per question (a table's blanks each their own
  // column); a person's own copy is Markdown with their answers in place.
  function cells(b) {
    var out = [];
    (b.rows || []).forEach(function (r, i) { r.forEach(function (c, j) { if (c.fill) out.push({ k: i + ',' + j, label: b.text + ' (' + (r[0] && r[0].text ? r[0].text : 'row ' + (i + 1)) + ', column ' + (j + 1) + ')' }); }); });
    return out;
  }
  function answerText(b, v) {
    if (v == null) return '';
    if (b.type === 'choice') return (Array.isArray(v) ? v : []).map(function (i) { return b.choices[i]; }).filter(Boolean).join('; ');
    return String(v);
  }
  function csvCell(v) { v = String(v == null ? '' : v); return /[",\n\r]/.test(v) || /^[=+\-@]/.test(v) ? '"' + (/^[=+\-@]/.test(v) ? "'" : '') + v.replace(/"/g, '""') + '"' : v; }
  // A workbook's answers as a table: the column labels, and one row per person.
  function answersTable(all) {
    var cols = [];
    (all.blocks || []).forEach(function (b) {
      if (b.type === 'free' || b.type === 'choice') cols.push({ label: b.text, get: function (a) { return answerText(b, a[b.key]); } });
      if (b.type === 'table') cells(b).forEach(function (c) { cols.push({ label: c.label, get: function (a) { return a[b.key] ? a[b.key][c.k] || '' : ''; } }); });
    });
    return {
      columns: cols.map(function (c) { return c.label; }),
      rows: (all.people || []).map(function (p) { return { name: p.name || 'Someone', cells: cols.map(function (c) { return c.get(p.a || {}); }) }; })
    };
  }
  function answersCsv(all) {
    var t = answersTable(all);
    var rows = [['Name'].concat(t.columns)];
    t.rows.forEach(function (r) { rows.push([r.name].concat(r.cells)); });
    return rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n') + '\r\n';
  }
  function myCopy(w, a) {
    a = a || {};
    var out = ['# ' + w.title, ''];
    (w.blocks || []).forEach(function (b) {
      if (b.type === 'text') out.push(b.text, '');
      else if (b.type === 'free') out.push('**' + b.text + '**', '', answerText(b, a[b.key]) || '(no answer)', '');
      else if (b.type === 'choice') { out.push('**' + b.text + '**', ''); b.choices.forEach(function (c, i) { out.push('- [' + ((a[b.key] || []).indexOf(i) >= 0 ? 'x' : ' ') + '] ' + c); }); out.push(''); }
      else if (b.type === 'table') {
        out.push('**' + b.text + '**', '');
        b.rows.forEach(function (r, i) {
          out.push('| ' + r.map(function (c, j) { return (c.fill ? (a[b.key] && a[b.key][i + ',' + j]) || ' ' : c.text).replace(/\|/g, '/').replace(/\n/g, ' '); }).join(' | ') + ' |');
          if (i === 0) out.push('|' + r.map(function () { return ' --- '; }).join('|') + '|');
        });
        out.push('');
      }
    });
    return out.join('\n');
  }

  // Whether the plan page's "Your session is waiting in the call." still
  // holds (real call, December 4, 2026: it stayed after the activity ended
  // and everyone left). st: the rooms Worker's GET /room/<code>/ready,
  // { on, here, ready }. It ends once a session that ran has ended, once a
  // room people came to is empty, or when the wait ran out with no session.
  function callWaiting(w, st) {
    w = { ran: !!(w && w.ran), came: !!(w && w.came), done: false };
    if (!st) return w;
    var on = !!st.on, here = Number(st.here) || 0;
    if (on) w.ran = true;
    if (here > 0) w.came = true;
    w.done = (w.ran && !on) || (w.came && !here) || (!w.ran && !on && !st.ready);
    return w;
  }

  var lib = { WHY_MAX: WHY_MAX, callWaiting: callWaiting, drawing: drawing, KIND: KIND, blocks: blocks, clean: clean, answersCsv: answersCsv, answersTable: answersTable, myCopy: myCopy, session: session, messages: messages, fromScenes: fromScenes, meetLinks: meetLinks, launchBoard: launchBoard, layMessages: layMessages };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.SessionPlan = lib;
})(typeof globalThis !== 'undefined' ? globalThis : this);
