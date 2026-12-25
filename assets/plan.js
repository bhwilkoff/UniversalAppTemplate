// The session editor (/plan/; PLAN-DESIGN.md, binding). A Human Shaped
// session is a file in the person's own Google Drive (.humanshaped), opened
// from Drive (New, or the file) or here, edited by anyone it is shared with,
// and run in any Meet call with the add-on. The page is its own tool: no
// site chrome, no humanshaped.org account, only Drive's narrow permission.
//
// Opened from Drive, the address carries ?state= (the folder to make the
// file in, or the file to open); afterwards ?file=, so a reload reopens it.
// The file saves itself a few seconds after each change, unfinished parts
// included; whatever runs it keeps only the parts that can run.
(function () {
  var root = document.querySelector('[data-plan]');
  if (!root || !window.SessionPlan || !window.MyDrive || !window.UI) return;
  var P = window.SessionPlan, D = window.MyDrive, U = window.UI, el = U.el, RR = window.RunRecord;

  // The kinds of part, each named for what happens in the room (PLAN-DESIGN.md).
  // fam: the color family the run of show shares with the cohort plan.
  var KINDS = [
    { key: 'talk', name: 'Slides', icon: 'squares-four', fam: 'say', what: 'You present, and everyone sees your slides.' },
    { key: 'question', name: 'Question', icon: 'chats-circle', fam: 'ask', what: 'Everyone answers on their own screen, and you choose when to show the answers.' },
    { key: 'vote', name: 'Propose and vote', icon: 'check-circle', fam: 'ask', what: 'Everyone suggests ideas, then votes on them.' },
    { key: 'draw', name: 'Draw together', icon: 'pencil-simple-line', fam: 'do', what: 'A shared whiteboard on the main stage that anyone can draw on.' },
    { key: 'site', name: 'Website', icon: 'globe-simple', fam: 'do', what: 'A website fills the main stage for everyone.' },
    { key: 'model', name: 'Interactive model', icon: 'cube', fam: 'do', what: 'An Ideas at Play model that you show, everyone shares, or each person keeps as their own.' },
    { key: 'card', name: 'Instructions', icon: 'megaphone-simple', fam: 'say', what: 'A few words stay on everyone’s screen while they work.' },
    { key: 'clock', name: 'Timer', icon: 'clock', fam: 'rest', what: 'A countdown on the main stage while people work.' },
    { key: 'workbook', name: 'Workbook', icon: 'book-open-text', fam: 'do', what: 'Questions and tables each person fills in, and you can read everyone’s.' },
    { key: 'video', name: 'Video', icon: 'play', fam: 'say', what: 'Everyone watches one video together, and you play and pause it for everyone.' },
    { key: 'groups', name: 'In groups', icon: 'users-three', fam: 'do', what: 'Everyone goes to a small group’s own Meet call for a set time, then comes back.' }
  ];
  var K = {}; KINDS.forEach(function (k) { K[k.key] = k; });
  var ASKS = [['choice', 'One choice'], ['multi', 'Several choices'], ['scale', 'A scale'], ['words', 'A few words'], ['short', 'In their own words'], ['rank', 'Put in order'], ['dot', 'Put a dot on it'], ['mark', 'Mark it up'], ['sort', 'Sort into groups'], ['weigh', 'Weigh it up'], ['spend', 'Place your stones'], ['tie', 'Tie ideas together']];
  var LENGTHS = [30, 45, 60, 90];
  // Whether a website lets itself be shown inside another page, asked of the
  // rooms Worker (the add-on asks the same before it puts a site on the stage).
  var ROOMS = 'https://humanshaped-rooms.benwilkoff.workers.dev', framing = {};
  function frameCheck(url, then) {
    if (framing[url]) return then(framing[url]);
    fetch(ROOMS + '/frame?url=' + encodeURIComponent(url)).then(function (r) { return r.json(); })
      .then(function (c) { framing[url] = c; then(c); }, function () { then(null); });
  }
  var DEFAULT_MIN = { talk: 5, question: 4, vote: 8, draw: 10, site: 5, model: 10, card: 5, clock: 5, workbook: 10, video: 5, groups: 10 };

  var plan = null, sel = 'about', studio = null, fileId = null, files = null;
  var drive = null, timer = null, saving = null, again = false, quiet = false, last = null;
  // Someone else may save the same file (Drive sharing): `base` is the
  // session as this page last read or saved it and `known` Drive's contents
  // revision then; a save finding a newer revision merges (SessionMerge) first.
  var base = null, known = null, Merge = window.SessionMerge;
  // The file's keys this editor does not own (`runs`, PLAN-DESIGN.md, The
  // file), from the file as last read here, never from this page's own copy;
  // `stale` once a relay save moved `known` past the copy they came from.
  var extra = {}, stale = false;
  function extraOf(file) { return Merge ? Merge.extra(file) : {}; }
  // Live, through the session relay (SessionLive): everyone with the file
  // open sees each change as it is made and who is in which part; the first
  // to arrive (the keeper) saves to Drive for everyone. Without the relay,
  // each editor saves with merges as above.
  var Live = window.SessionLive, live = null, keeper = true, me = null, here = [], sent = null, sendTimer = null, lastWhere;

  try {
    var q = new URLSearchParams(location.search), st = q.get('state');
    if (st) { var j = JSON.parse(st); drive = { action: j.action === 'create' ? 'create' : 'open', folderId: j.folderId || null, id: (j.ids || [])[0] || null, user: j.userId || null }; }
    else if (q.get('file')) drive = { action: 'open', id: q.get('file') };
    if (drive && drive.action === 'open' && !/^[\w-]{10,}$/.test(drive.id || '')) drive = null;
  } catch (e) { drive = null; }

  function $(s) { return document.querySelector(s); }
  function said(t, tone) { U.say($('[data-plan-status]'), t, tone); }
  // Google access for this tab. When it has run out (an hour), the page
  // offers Reconnect rather than opening a window no one asked for.
  function token(opt) {
    opt = Object.assign({ hint: drive && drive.user }, opt || {});
    if (D.connected(opt)) return D.connect(opt);
    return Promise.reject(Object.assign(new Error('Reconnect to Google Drive to keep saving'), { reconnect: true }));
  }
  // Go to Google's page in this tab and come back to `intent` (MyDrive.redirect).
  function need(intent, opt, now) {
    opt = Object.assign({ hint: drive && drive.user }, opt || {});
    if (D.connected(opt)) return now();
    said('Going to Google…');
    D.redirect(opt, intent);
  }
  var UNSAVED = 'hs-plan-unsaved';
  // The add-on's way here (?pick=1): the picker is wider than Meet's panel.
  var fromAddon = /[?&]pick=1/.test(location.search);
  function keepUnsaved() {
    try { if (plan && fileId) sessionStorage.setItem(UNSAVED, JSON.stringify({ id: fileId, base: base, mine: whole() })); } catch (e) {}
  }
  var misses = 0;
  window.addEventListener('online', function () { if (misses) { clearTimeout(timer); saveNow(); } });
  function reconnect() {
    // What is on screen but not yet in Drive comes back after the trip, merged.
    keepUnsaved();
    D.redirect({ hint: drive && drive.user, install: true }, { go: 'drive', drive: { action: 'open', id: fileId, user: drive && drive.user } });
  }
  function showReconnect() {
    var b = $('[data-plan-save]'); b.replaceChildren(); b.hidden = false;
    b.appendChild(U.button('Reconnect to Drive', 'btn-secondary small', reconnect));
  }
  function ensureIds() { var seen = {}; plan.parts.forEach(function (p) { if (!p.id || seen[p.id]) p.id = 'p' + Math.random().toString(36).slice(2, 10); seen[p.id] = true; }); }
  function loose(parts) { return (Array.isArray(parts) ? parts : []).filter(function (p) { return p && K[p.kind]; }).slice(0, 60); }
  function about(a) {
    a = a && typeof a === 'object' ? a : {};
    var out = { outcomes: (Array.isArray(a.outcomes) ? a.outcomes : []).map(String).slice(0, 12), before: String(a.before || ''), notes: String(a.notes || '') };
    var items = window.PreworkLib ? window.PreworkLib.clean(a.items) : [];
    // Kept only when there are some, so a file from before them reads as unchanged.
    if (items.length) out.items = items;
    // Kept only when on, so a file from before it reads as unchanged.
    if (a.reactions === true) out.reactions = true;
    ['purpose', 'who', 'good'].forEach(function (k) { var t = String(a[k] || ''); if (t.trim()) out[k] = t.slice(0, k === 'who' ? 200 : 600); });
    return out;
  }
  function partIndex(id) { for (var i = 0; i < plan.parts.length; i++) if (plan.parts[i].id === id) return i; return -1; }
  function minutes(p) { var m = Math.round(Number(p.kind === 'clock' || p.kind === 'groups' ? p.minutes : p.mins)); return m > 0 ? m : 0; }

  // ---- the file -------------------------------------------------------------
  function keep() { if (!quiet && drive && plan && fileId) { edits += 1; saveState('saving'); broadcast(); autosave(true); } }
  function whole() {
    quiet = true; try { if (studio && studio.flush) studio.flush(); } finally { quiet = false; }
    ensureIds();
    return Object.assign({}, extra, {
      kind: P.KIND, version: 1, title: (plan.title || '').trim().slice(0, 120) || 'Untitled session',
      length: plan.length || 60, about: about(plan.about),
      parts: plan.parts.map(function (p) { return Object.assign({}, p, { title: p.title || K[p.kind].name }); })
    });
  }
  function fromFile(s) {
    return { title: s.title === 'Untitled session' ? '' : s.title || '', length: LENGTHS.indexOf(+s.length) >= 0 ? +s.length : 60, about: about(s.about), parts: loose(s.parts) };
  }
  // The keeper saves a few seconds after a change; everyone else saves too if
  // no save of these changes has come from the keeper ten seconds later (a
  // keeper that is gone cannot lose anyone's work). A save of what Drive
  // already has is skipped, and two saves of different work merge.
  // Whoever makes a change saves it a few seconds later: their tab is the
  // one in front of them (a keeper in a background tab has its timers slowed
  // by the browser, seen December 3). The keeper also saves changes that
  // came from others, ten seconds on, in case that person's tab has closed.
  var edits = 0, savedEdits = 0;
  function autosave(local) {
    if (!plan || !fileId) return;
    clearTimeout(timer);
    timer = setTimeout(saveNow, local || !live || !live.up() ? 3000 : 10000);
  }
  function saveState(state) { var b = $('[data-plan-save]'); b.replaceChildren(U.status('file', state)); b.hidden = false; }
  // One save through MyDrive.save (PLAN-DESIGN.md, The file): it downloads
  // the file only when someone saved since `known`, and merges any copy it
  // meets here, including one that slipped in while this tab was writing.
  function takeExtra(theirs) { var was = extra; extra = extraOf(theirs); if (Merge && (was.runs || extra.runs)) extra.runs = Merge.runs(theirs.runs, was.runs); ['call', 'when', 'guests', 'repeat'].forEach(function (k) { if (was[k] && !extra[k]) extra[k] = was[k]; }); if (extra.call && gone[extra.call.event]) extra.call = null; }
  // A canceled or deleted event is forgotten for good: a save that meets an
  // older copy still holding it does not take it back (real call, December 9).
  var gone = {};
  function forgetCall() { if (extra.call && extra.call.event) gone[extra.call.event] = true; extra.call = null; keep(); saveNow(); }
  var CONFLICT = 'Someone else saved at the same moment, so this did not save. Your changes are kept and save again in ten seconds.';
  function saveNow() {
    if (saving) { again = true; return; }
    var s = whole(), json = JSON.stringify(s), note = '', at = edits;
    if (json === last) { savedEdits = at; saveState('saved'); return; }
    saveState('saving');
    saving = token().then(function (token) {
      return D.save(token, fileId, s, {
        knownRevision: stale ? null : known, base: base,
        merge: function (theirs, info) {
          takeExtra(theirs);
          var from = info.base || base;
          // A copy that only refreshes what a relay save already brought, or
          // whose plan matches ours, is taken in quietly (only `runs` moved).
          if (info.revision === known || Merge.samePlan(theirs, from)) return whole();
          var r = Merge.merge(from, whole(), theirs), u = info.user || {};
          note = (u.me || !u.displayName ? 'This session was saved in another window too, and those changes are in.' : u.displayName + ' saved too, and their changes are in.') +
            (r.both.length ? ' Where you both changed ' + r.both.join(', ') + ', yours was kept.' : '');
          var f = fromFile(r.session); plan.title = f.title; plan.parts = f.parts; plan.about = f.about; plan.length = f.length;
          draw();
          return whole();
        }
      });
    })
      .then(function (r) { misses = 0; try { sessionStorage.removeItem(UNSAVED); } catch (x) {} known = r.revision; stale = false; base = r.file; last = JSON.stringify(r.file); savedEdits = Math.max(savedEdits, at); saveState(edits > savedEdits ? 'saving' : 'saved'); if (note) said(note); if (live) live.saved(known); },
        function (e) {
          if (e && e.reconnect) return showReconnect();
          saveState('unsaved');
          if (e && e.conflict) {
            // What this tab wrote last is in Drive; the other copies are merged
            // into this page and kept in Drive's history, so the next save has all.
            known = e.revision; stale = false; base = e.written;
            said(CONFLICT, 'problem');
            clearTimeout(timer); timer = setTimeout(saveNow, 10000);
            return;
          }
          said(e.message, 'problem');
          // A dropped connection or a Drive server error saves again on its
          // own, waiting longer each time, and at once when back online. The
          // unsaved copy is kept, as reconnect() does, in case the tab goes.
          if (e && (e.name === 'TypeError' || e.status >= 500 || e.status === 429)) {
            keepUnsaved();
            clearTimeout(timer); timer = setTimeout(saveNow, Math.min(10000 * Math.pow(2, misses++), 300000));
          }
        })
      .then(function () { saving = null; if (again) { again = false; saveNow(); } });
  }
  window.addEventListener('beforeunload', function (e) { if (plan && fileId && (saving || timer && JSON.stringify(whole()) !== last)) { e.preventDefault(); e.returnValue = ''; } });

  function fromDrive() {
    said(drive.action === 'create' ? 'Making the session in your Drive…' : 'Opening…');
    token({ install: true }).then(function (token) {
      if (drive.action === 'create') {
        var fresh = { title: '', length: 60, about: about(), parts: [] };
        extra = {};
        return D.put(token, { kind: P.KIND, version: 1, title: 'Untitled session', length: 60, about: about(), parts: [] }, null, drive.folderId).then(function (id) {
          return D.meta(token, id).then(function (m) { return { id: id, plan: fresh, version: m.headRevisionId }; });
        });
      }
      return Promise.all([D.open(token, drive.id), D.meta(token, drive.id)]).then(function (x) {
        var f = fromFile(x[0]), back = null;
        extra = extraOf(x[0]);
        try { back = JSON.parse(sessionStorage.getItem(UNSAVED) || 'null'); sessionStorage.removeItem(UNSAVED); } catch (e) {}
        // Edits made before a reconnect, merged with whatever Drive has now.
        if (back && back.id === drive.id && back.mine && Merge) { f = fromFile(Merge.merge(back.base, back.mine, x[0]).session); f.unsaved = true; }
        return { id: drive.id, version: x[1].headRevisionId, plan: f };
      });
    }).then(function (r) {
      plan = r.plan; fileId = r.id; sel = plan.parts.length ? plan.parts[0].id : 'about'; drive.action = 'open'; drive.id = r.id;
      var restored = plan.unsaved; delete plan.unsaved;
      base = whole(); last = restored ? null : JSON.stringify(base); known = r.version;
      try { history.replaceState(null, '', location.pathname + '?file=' + encodeURIComponent(r.id)); } catch (e) {}
      said(''); saveState('saved'); draw();
      if (!plan.title) $('[data-plan-title]').focus();
      setTimeout(function () { tour(false); }, 400);
      if (restored) autosave(true);
      goLive();
      // Which Google account holds the file, so Run in Meet opens the call in
      // that account (someone with several would otherwise land in their
      // browser's first one, whose Drive does not have this session).
      token().then(function (token) {
        return fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)', { headers: { Authorization: 'Bearer ' + token } }).then(function (x) { return x.json(); });
      }).then(function (a) { drive.email = a && a.user && a.user.emailAddress || null; }, function () {}).then(function () { if (callAfterOpen) { callAfterOpen = false; readyCall(); } if (eventAfterOpen) { eventAfterOpen = false; makeEvent(); } });
    }, function (e) { if (e && e.reconnect) return D.redirect({ hint: drive.user, install: true }, { go: 'drive', drive: drive }); said(e.message, 'problem'); });
  }
  function openFile(id) { drive = { action: 'open', id: id }; fromDrive(); }

  // ---- live -------------------------------------------------------------------
  function goLive() {
    if (!Live || live || !window.crypto || !crypto.subtle) return;
    token().then(function (token) {
      return Live.key(token, fileId).then(function (k) {
        sent = whole();
        live = Live.join({
          fileId: fileId, token: token, key: k,
          onUp: function (on) { if (!on) { here = []; keeper = true; me = null; drawHere(); } },
          onHere: function (people, you) {
            var first = me == null; me = you; here = people;
            keeper = !people.length || people[0].id === you;
            drawHere();
            if (first && !keeper) live.want();
            // Only when this page first hears who is here (or reconnects):
            // the relay answers a where with a new roster, so resending it on
            // every roster made two pages echo forever (seen December 2).
            if (first) { lastWhere = undefined; tellWhere(); }
          },
          onWant: function (from) { if (keeper) live.state(whole(), from); },
          onState: function (st) { if (!st || !Array.isArray(st.parts)) return; var f = fromFile(st); plan.title = f.title; plan.parts = f.parts; plan.about = f.about; plan.length = f.length; sent = whole(); refresh(null); },
          onEdit: apply,
          // Someone else's save holds everything that had reached them; a
          // change made here since then still needs this tab's own save.
          onSaved: function (rev) {
            if (rev !== known) stale = true;
            known = rev;
            if (edits > savedEdits) return;
            base = whole(); last = JSON.stringify(base); clearTimeout(timer); saveState('saved');
          }
        });
      });
    }).catch(function () { live = null; });
  }
  // What changed since the last send, as the smallest whole pieces: the
  // name, the length, the session's about, one part, or the list of parts.
  function broadcast() {
    if (!live || !live.up()) return;
    clearTimeout(sendTimer);
    sendTimer = setTimeout(function () {
      var s = whole(), was = sent || { parts: [] }; sent = s;
      if (s.title !== was.title) live.send({ k: 'title', v: s.title });
      if (s.length !== was.length) live.send({ k: 'length', v: s.length });
      if (JSON.stringify(s.about) !== JSON.stringify(was.about)) live.send({ k: 'about', v: s.about });
      var ids = function (x) { return x.parts.map(function (p) { return p.id; }).join(','); };
      if (ids(s) !== ids(was)) return live.send({ k: 'parts', v: s.parts });
      var old = {}; was.parts.forEach(function (p) { old[p.id] = JSON.stringify(p); });
      s.parts.forEach(function (p) { if (JSON.stringify(p) !== old[p.id]) live.send({ k: 'part', v: p }); });
    }, 250);
  }
  function apply(m) {
    if (!plan || !m) return;
    if (m.k === 'title' && typeof m.v === 'string') {
      plan.title = m.v === 'Untitled session' ? '' : m.v;
      var t = $('[data-plan-title]'); if (document.activeElement !== t) t.value = plan.title;
    } else if (m.k === 'length' && LENGTHS.indexOf(+m.v) >= 0) { plan.length = +m.v; drawRail(); }
    else if (m.k === 'about') { plan.about = about(m.v); if (sel === 'about') refresh(null); else drawRail(); }
    else if (m.k === 'parts' && Array.isArray(m.v)) { plan.parts = loose(m.v); refresh(null); }
    else if (m.k === 'part' && m.v && m.v.id && K[m.v.kind]) {
      var i = partIndex(m.v.id);
      if (i < 0) { plan.parts.push(m.v); refresh(null); }
      else if (m.v.kind === 'draw' && board && board.id === m.v.id && board.api && JSON.stringify(m.v.board || null) === JSON.stringify(plan.parts[i].board || null)) {
        // The open board takes the change in place, keeping its view, with
        // its template under it (a changed template draws the part again).
        plan.parts[i].elements = m.v.elements; plan.parts[i].title = m.v.title; plan.parts[i].notes = m.v.notes;
        board.api.updateScene({ elements: laidFor(m.v).concat(m.v.elements || []) });
        drawRail();
      }
      else {
        // In place, so the open part's fields keep pointing at it.
        var p = plan.parts[i];
        Object.keys(p).forEach(function (k) { if (!(k in m.v)) delete p[k]; });
        Object.assign(p, m.v);
        refresh(p.id);
      }
    } else return;
    sent = whole();
    if (keeper) autosave();
  }
  // Redraw after someone else's change, keeping the cursor where it was. A
  // change to a part that is not open only redraws the run of show.
  function refresh(partId) {
    if (partId && partId !== sel) return drawRail();
    var fields = Array.prototype.slice.call(root.querySelectorAll('input, textarea, select'));
    var at = fields.indexOf(document.activeElement), a = document.activeElement, cur = null;
    try { if (a && a.selectionStart != null) cur = [a.selectionStart, a.selectionEnd]; } catch (e) {}
    if (sel !== 'about' && partIndex(sel) < 0) sel = 'about';
    draw();
    if (at >= 0) {
      var now = root.querySelectorAll('input, textarea, select')[at];
      if (now) { now.focus(); try { if (cur) now.setSelectionRange(cur[0], cur[1]); } catch (e) {} }
    }
  }
  function tellWhere() {
    if (!live) return;
    var id = sel === 'about' ? null : sel;
    if (id !== lastWhere) { lastWhere = id; live.where(id); }
  }
  function initials(name) { return String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w[0].toUpperCase(); }).join(''); }
  function others() { return here.filter(function (p) { return p.id !== me; }); }
  // Who else has the file open: their initials in the top bar, and on the
  // row of the part each one is in.
  function drawHere() {
    var box = $('[data-plan-here]'); box.replaceChildren();
    others().forEach(function (p) {
      var c = el('span', 'plan-person', initials(p.name));
      c.title = p.name; c.setAttribute('aria-label', p.name + ' is here');
      box.appendChild(c);
    });
    box.hidden = !others().length;
    root.querySelectorAll('[data-plan-who]').forEach(function (x) {
      var id = x.getAttribute('data-plan-who'), who = others().filter(function (p) { return (p.part || 'about') === id; });
      x.replaceChildren();
      who.forEach(function (p) { var c = el('span', 'plan-person small', initials(p.name)); c.title = p.name + ' is here'; x.appendChild(c); });
    });
  }

  // ---- what a part still needs, in a few words -------------------------------
  function needs(p) {
    if (P.clean([Object.assign({}, p, { title: p.title || 'x' })]).length) return '';
    if (p.kind === 'question') return !String(p.prompt || '').trim() ? 'Needs a question' : 'Needs two choices';
    if (p.kind === 'vote') return 'Needs a prompt';
    if (p.kind === 'site') return 'Needs a website';
    if (p.kind === 'model') return 'Needs a model';
    if (p.kind === 'card') return 'Needs words';
    if (p.kind === 'clock') return 'Needs minutes';
    if (p.kind === 'workbook') return 'Needs a block';
    if (p.kind === 'video') return 'Needs a video';
    if (p.kind === 'groups') return 'Needs minutes';
    if (p.kind === 'talk') return 'Needs a slide';
    return 'Not finished';
  }

  // ---- the frame ----------------------------------------------------------------
  function draw() {
    if (studio && studio.flush) { quiet = true; try { studio.flush(); } finally { quiet = false; } }
    studio = null;
    var on = !!plan;
    $('[data-plan-start]').hidden = on;
    $('[data-plan-work]').hidden = !on;
    $('[data-plan-run]').hidden = !(on && fileId);
    $('[data-plan-run-zoom]').hidden = !(on && fileId && zoomLaunch());
    $('[data-plan-live]').hidden = !(on && fileId);
    $('[data-plan-share]').hidden = !(on && fileId);
    $('[data-plan-tour]').hidden = !on;
    $('[data-plan-title]').hidden = !on;
    if (!on) { $('[data-plan-save]').hidden = true; return drawStart(); }
    var t = $('[data-plan-title]'); if (document.activeElement !== t) t.value = plan.title || '';
    if (fileId) $('[data-plan-share]').href = 'https://drive.google.com/file/d/' + encodeURIComponent(fileId) + '/view';
    drawRail();
    drawView();
    drawHere();
    tellWhere();
  }

  // The run of show: the session's minutes against its length, then About
  // this session, then every part, then Add a part.
  function drawRail() {
    var rail = $('[data-plan-rail]'); rail.replaceChildren();
    var head = el('div', 'plan-rail-head');
    head.appendChild(el('h2', 'plan-rail-title', 'Run of show'));
    var total = plan.parts.reduce(function (n, p) { return n + minutes(p); }, 0), len = plan.length || 60;
    var lenBtn = U.button(total + ' of ' + len + ' min', 'plan-length' + (total > len ? ' is-over' : ''), function () {
      plan.length = LENGTHS[(LENGTHS.indexOf(len) + 1) % LENGTHS.length]; keep(); drawRail();
    });
    lenBtn.title = 'Session length: press to change';
    lenBtn.setAttribute('aria-label', total + ' of ' + len + ' minutes planned. Change the session length');
    head.appendChild(lenBtn);
    rail.appendChild(head);
    var bar = el('div', 'plan-hour plan-rail-bar');
    plan.parts.forEach(function (p) {
      var m = minutes(p); if (!m) return;
      var seg = el('span', 'plan-seg'); seg.style.flex = m + ' 1 0'; seg.style.setProperty('--fam', 'var(--fam-' + K[p.kind].fam + ')');
      seg.title = (p.title || K[p.kind].name) + ', ' + m + ' min';
      bar.appendChild(seg);
    });
    if (total < len) { var gap = el('span', 'plan-seg plan-seg-free'); gap.style.flex = (len - total) + ' 1 0'; gap.title = (len - total) + ' min free'; bar.appendChild(gap); }
    rail.appendChild(bar);

    var list = el('ol', 'plan-rows');
    list.appendChild(row('about', 'calendar-blank', 'About this session', aboutLine(), '', 'say'));
    plan.parts.forEach(function (p, i) {
      // The second line names the kind only under a title of its own.
      var named = p.title && p.title !== K[p.kind].name;
      var r = row(p.id, K[p.kind].icon, p.title || K[p.kind].name, needs(p) || (named ? K[p.kind].name : ''), minutes(p) ? minutes(p) + ' min' : '', K[p.kind].fam, !!needs(p));
      // Drag a row to move its part; the part's own buttons move it too.
      r.draggable = true;
      r.addEventListener('dragstart', function (e) { e.dataTransfer.setData('text/plain', String(i)); r.classList.add('is-dragging'); });
      r.addEventListener('dragend', function () { r.classList.remove('is-dragging'); });
      r.addEventListener('dragover', function (e) { e.preventDefault(); r.classList.add('is-drop'); });
      r.addEventListener('dragleave', function () { r.classList.remove('is-drop'); });
      r.addEventListener('drop', function (e) {
        e.preventDefault(); r.classList.remove('is-drop');
        var from = +e.dataTransfer.getData('text/plain'); if (isNaN(from) || from === i) return;
        plan.parts.splice(i, 0, plan.parts.splice(from, 1)[0]); keep(); draw();
      });
      list.appendChild(r);
    });
    rail.appendChild(list);
    var add = U.button('', 'plan-add', function () { openAdd(add); });
    add.appendChild(U.icon('plus')); add.appendChild(el('span', null, 'Add a part'));
    add.setAttribute('aria-haspopup', 'menu'); add.setAttribute('aria-expanded', 'false');
    rail.appendChild(add);
    // Past runs: each time the session was run in Meet, as the host's panel
    // kept it in this file (PLAN-DESIGN.md, The file). Only once there is one.
    var runs = RR ? RR.pastRuns(extra.runs) : [];
    if (runs.length) {
      var past = el('ol', 'plan-rows plan-rows-runs');
      past.appendChild(row('runs', 'clock', 'Past runs', runs.length === 1 ? '1 run' : runs.length + ' runs', '', 'rest'));
      rail.appendChild(past);
    }
    drawHere();
  }
  function aboutLine() {
    // What the first page still needs, else when the session is (PLAN-DESIGN.md).
    var a = about(plan.about), n = a.outcomes.filter(function (x) { return x.trim(); }).length;
    if (!(plan.title || '').trim()) return 'Needs a title';
    if (!a.purpose) return 'Needs a purpose';
    if (!n) return 'Needs what everyone will do';
    var when = (extra.call && extra.call.start) || extra.when;
    return when && window.PlanCalendar ? window.PlanCalendar.whenLine(when) : 'No time set';
  }
  function row(id, icon, title, sub, mins, fam, warn) {
    var li = el('li', 'plan-row' + (sel === id ? ' is-on' : ''));
    li.style.setProperty('--fam', 'var(--fam-' + fam + ')');
    var b = el('button', 'plan-row-button'); b.type = 'button';
    if (sel === id) b.setAttribute('aria-current', 'true');
    var ic = el('span', 'plan-row-icon'); ic.appendChild(U.icon(icon)); b.appendChild(ic);
    var txt = el('span', 'plan-row-text');
    txt.appendChild(el('span', 'plan-row-title', title));
    if (sub) txt.appendChild(el('span', 'plan-row-sub' + (warn ? ' is-warn' : ''), sub));
    b.appendChild(txt);
    if (mins) b.appendChild(el('span', 'plan-row-mins', mins));
    var who = el('span', 'plan-row-who'); who.setAttribute('data-plan-who', id); b.appendChild(who);
    b.addEventListener('click', function () { select(id); });
    li.appendChild(b);
    return li;
  }
  function select(id) {
    sel = id;
    $('[data-plan-work]').setAttribute('data-show', 'part');
    draw();
    window.scrollTo(0, 0);
  }

  // Add a part: every kind with what happens in the room.
  function openAdd(anchor) {
    var old = $('.plan-menu'); if (old) { old.remove(); return; }
    var menu = el('div', 'plan-menu'); menu.setAttribute('role', 'menu');
    KINDS.forEach(function (k) {
      var b = el('button', 'plan-menu-item'); b.type = 'button'; b.setAttribute('role', 'menuitem');
      b.style.setProperty('--fam', 'var(--fam-' + k.fam + ')');
      var ic = el('span', 'plan-row-icon'); ic.appendChild(U.icon(k.icon)); b.appendChild(ic);
      var t = el('span', 'plan-row-text'); t.appendChild(el('span', 'plan-row-title', k.name)); t.appendChild(el('span', 'plan-row-sub', k.what)); b.appendChild(t);
      b.addEventListener('click', function () {
        menu.remove();
        var p = { kind: k.key, title: '' };
        if (k.key === 'clock') p.minutes = 5; else if (k.key === 'groups') p.minutes = 10; else p.mins = DEFAULT_MIN[k.key];
        if (k.key === 'talk') p.slides = '# A title\n\n- What you will say';
        plan.parts.push(p); ensureIds(); keep(); select(p.id);
      });
      menu.appendChild(b);
    });
    // Slides from another app, made into a new Slides part (research-slide-import.md).
    if (window.PptxImport) {
      var imp = el('button', 'plan-menu-item plan-menu-import'); imp.type = 'button'; imp.setAttribute('role', 'menuitem');
      imp.style.setProperty('--fam', 'var(--fam-say)');
      var ii = el('span', 'plan-row-icon'); ii.appendChild(U.icon('arrow-square-out')); imp.appendChild(ii);
      var it = el('span', 'plan-row-text'); it.appendChild(el('span', 'plan-row-title', 'Import slides')); it.appendChild(el('span', 'plan-row-sub', 'From a PowerPoint or PDF file. Long slides show their points one at a time.')); imp.appendChild(it);
      imp.addEventListener('click', function () { menu.remove(); importSlides(); });
      menu.appendChild(imp);
      var gs = el('button', 'plan-menu-item plan-menu-import'); gs.type = 'button'; gs.setAttribute('role', 'menuitem');
      gs.style.setProperty('--fam', 'var(--fam-say)');
      var gi = el('span', 'plan-row-icon'); gi.appendChild(U.icon('arrow-square-out')); gs.appendChild(gi);
      var gt = el('span', 'plan-row-text'); gt.appendChild(el('span', 'plan-row-title', 'Import from Google Slides')); gt.appendChild(el('span', 'plan-row-sub', 'Choose Google Slides, or a PowerPoint or PDF file, in your Google Drive.')); gs.appendChild(gt);
      gs.addEventListener('click', function () {
        menu.remove();
        token().then(function (t) {
          return D.pickDeck(t).then(function (f) {
            if (!f) return;
            said('Getting ' + f.name + ' from Google Drive\u2026');
            return D.deckFile(t, f).then(importFile);
          });
        }).catch(function (e) { if (!e || !e.reconnect) said(e && e.message || 'Those slides could not be imported.', 'problem'); });
      });
      menu.appendChild(gs);
    }
    anchor.after(menu);
    U.roving(menu);
    anchor.setAttribute('aria-expanded', 'true');
    var gone = new MutationObserver(function () { if (!menu.isConnected) { anchor.setAttribute('aria-expanded', 'false'); gone.disconnect(); } });
    gone.observe(anchor.parentNode, { childList: true });
    var first = menu.querySelector('button'); if (first) first.focus();
    function close(e) { if (!menu.contains(e.target) && e.target !== anchor && !anchor.contains(e.target)) { menu.remove(); document.removeEventListener('click', close, true); } }
    setTimeout(function () { document.addEventListener('click', close, true); });
    menu.addEventListener('keydown', function (e) { if (e.key === 'Escape') { menu.remove(); anchor.focus(); } });
  }

  // Why a slide is marked to look at after an import, in plain words.
  var LOOK = {
    kinetic: 'Its points now show one at a time.',
    long: 'Some of its words are now spoken words.',
    sub: 'Its smaller points are now spoken words.',
    picture: 'Its picture is on the slide before it.',
    table: 'Its table was left out; the chart shows the same numbers.',
    tables: 'It had more than one table; the first is here.',
    chart: 'It had more than one chart, or more lines than a chart shows; the first is here.'
  };
  var importInput = $('[data-plan-import]');
  function importSlides() { importInput.value = ''; importInput.click(); }
  if (importInput) importInput.addEventListener('change', function () { importFile(importInput.files && importInput.files[0]); });
  function importFile(f) {
      if (!f || !plan) return;
      said('Reading ' + f.name + '\u2026');
      var sent = 0;
      window.PptxImport.read(f, { progress: function (k, n) { said('Reading ' + f.name + ', page ' + k + ' of ' + n + '\u2026'); }, upload: function (blob, name, page) {
        if (!page) { sent += 1; said('Reading ' + f.name + '\u2026 adding picture ' + sent + ' to your Google Drive'); }
        return token().then(function (t) { return D.picture(t, blob, name); });
      } }).then(function (r) {
        if (!r.slides) return said('That file has no slides with words or pictures.', 'problem');
        var p = { kind: 'talk', title: f.name.replace(/\.[^.]+$/, '').slice(0, 120), slides: r.text, mins: Math.min(120, Math.max(5, r.minutes || r.slides)) };
        if (r.looks.length) { p.look = {}; r.looks.forEach(function (x) { p.look[x.n - 1] = x.why.map(function (w) { return LOOK[w]; }).filter(Boolean).join(' '); }); }
        plan.parts.push(p); ensureIds(); keep(); select(p.id);
        var bits = [r.slides + (r.slides === 1 ? ' slide' : ' slides') + ' imported'];
        if (r.pages) bits.push('the last ' + r.pages + (r.pages === 1 ? ' page was' : ' pages were') + ' left out (60 at most)');
        else if (r.looks.length) bits.push(r.looks.length + (r.looks.length === 1 ? ' is' : ' are') + ' marked to look at');
        if (r.hidden) bits.push(r.hidden + ' hidden ' + (r.hidden === 1 ? 'slide' : 'slides') + ' left out');
        said(bits.join('; ') + '.');
      }, function (e) { said(e.message, 'problem'); });
  }

  // ---- the selected part (or About this session) ------------------------------
  function field(label, input, cls) { var l = el('label', 'plan-field' + (cls ? ' ' + cls : '')); l.appendChild(el('span', 'plan-label', label)); l.appendChild(input); return l; }
  function text(value, max, on, opt) {
    opt = opt || {};
    var t = el(opt.long ? 'textarea' : 'input'); if (opt.long) t.rows = opt.rows || 3; t.maxLength = max; t.value = value || '';
    if (opt.placeholder) t.placeholder = opt.placeholder;
    if (opt.type) t.type = opt.type;
    t.addEventListener('input', function () { on(t.value); keep(); if (opt.after) opt.after(); });
    return t;
  }
  function notes(get, set) {
    var wrap = el('div', 'plan-notes');
    var head = el('div', 'plan-notes-head');
    head.appendChild(el('span', 'plan-label', 'Your notes'));
    head.appendChild(U.visibility('editors'));
    wrap.appendChild(head);
    var t = text(get(), 4000, set, { long: true, rows: 4, placeholder: 'What you will say, what to watch for, what comes next' });
    t.setAttribute('aria-label', 'Your notes');
    wrap.appendChild(t);
    return wrap;
  }

  function drawView() {
    if (board && board.unmount) board.unmount();
    board = null;
    var v = $('[data-plan-view]'); v.replaceChildren();
    var back = U.button('', 'plan-back', function () { $('[data-plan-work]').setAttribute('data-show', 'rail'); });
    back.appendChild(U.icon('caret-left')); back.appendChild(el('span', null, 'Run of show'));
    v.appendChild(back);
    if (sel === 'about') return drawAbout(v);
    if (sel === 'runs') return drawRuns(v);
    var i = partIndex(sel); if (i < 0) { sel = 'about'; return drawAbout(v); }
    var p = plan.parts[i], k = K[p.kind];

    var head = el('div', 'plan-part-head');
    head.style.setProperty('--fam', 'var(--fam-' + k.fam + ')');
    var kind = el('span', 'plan-kind'); kind.appendChild(U.icon(k.icon)); kind.appendChild(el('span', null, k.name));
    head.appendChild(kind);
    var tools = el('div', 'plan-part-tools');
    if (p.kind !== 'clock' && p.kind !== 'groups') {
      var mins = el('input', 'plan-mins'); mins.type = 'number'; mins.min = 1; mins.max = 120; mins.value = p.mins || ''; mins.placeholder = String(DEFAULT_MIN[p.kind] || 5);
      mins.setAttribute('aria-label', 'Minutes');
      mins.addEventListener('input', function () { var n = Math.round(Number(mins.value)); p.mins = n > 0 ? Math.min(n, 120) : undefined; keep(); drawRail(); });
      var ml = el('label', 'plan-mins-wrap'); ml.appendChild(mins); ml.appendChild(el('span', null, 'min'));
      tools.appendChild(ml);
    }
    [['arrow-up', 'Move up', i > 0, function () { plan.parts.splice(i - 1, 0, plan.parts.splice(i, 1)[0]); keep(); draw(); }],
     ['arrow-down', 'Move down', i < plan.parts.length - 1, function () { plan.parts.splice(i + 1, 0, plan.parts.splice(i, 1)[0]); keep(); draw(); }],
     ['copy', 'Duplicate', true, function () { var c = JSON.parse(JSON.stringify(p)); delete c.id; plan.parts.splice(i + 1, 0, c); ensureIds(); keep(); select(c.id); }],
     ['trash', 'Remove', true, function () { plan.parts.splice(i, 1); sel = plan.parts[i] ? plan.parts[i].id : plan.parts[i - 1] ? plan.parts[i - 1].id : 'about'; keep(); draw(); }]
    ].forEach(function (a) {
      var b = U.button('', 'plan-icon-button', a[3]); b.appendChild(U.icon(a[0])); b.setAttribute('aria-label', a[1]); b.title = a[1]; b.disabled = !a[2];
      tools.appendChild(b);
    });
    head.appendChild(tools);
    v.appendChild(head);
    var title = text(p.title, 120, function (val) { p.title = val; }, { placeholder: k.name, after: drawRail });
    title.className = 'plan-part-title-input'; title.setAttribute('aria-label', 'Title');
    v.appendChild(title);

    if (p.kind === 'talk') { drawSlides(v, p); v.appendChild(openDuring(p)); return; }
    if (p.kind === 'draw') return drawBoard(v, p);
    // The stage beside its fields on a wide screen (it stays in view while
    // you type), above them on a narrow one.
    // Each kind takes the shape of what people meet: a title card for a
    // question, a tall live page for a website or model, and for a workbook
    // what each person sees in their own panel (PLAN-DESIGN.md).
    var split = el('div', 'plan-split'); split.setAttribute('data-kind', p.kind); v.appendChild(split);
    var stage = el('figure', p.kind === 'workbook' ? 'plan-panel-preview' : 'plan-stage');
    stage.setAttribute('aria-label', p.kind === 'workbook' ? 'What each person sees on their own screen' : 'The main stage, as everyone will see it');
    split.appendChild(stage);
    var side = el('div', 'plan-side'); split.appendChild(side);
    var body = el('div', 'plan-fields');
    side.appendChild(body);
    function paint() { stage.replaceChildren(); stagePicture(stage, p); }
    var repaint = null;
    partFields(p, body, function () { drawRail(); clearTimeout(repaint); repaint = setTimeout(paint, p.kind === 'site' || p.kind === 'video' ? 700 : 0); });
    paint();
    // A kind with nothing to fill in (Draw together) shows only its notes.
    if (!body.children.length) { body.remove(); side.classList.add('is-notes-only'); }
    // Under the part's own fields, or above its notes when it has none.
    (body.parentNode ? body : side).appendChild(openDuring(p));
    side.appendChild(notes(function () { return p.notes; }, function (val) { p.notes = val; }));
  }

  // The main stage, drawn as everyone will see it, in the stage's colors.
  function stagePicture(box, p) {
    var k = K[p.kind];
    box.appendChild(el('span', 'plan-stage-eyebrow', k.name));
    function big(t, empty) { box.appendChild(el('p', 'plan-stage-title' + (t ? '' : ' is-empty'), t || empty)); }
    if (p.kind === 'question') {
      big(p.prompt, 'Your question appears here');
      var listed = ['choice', 'multi', 'rank'].indexOf(p.ask) >= 0;
      if (listed) {
        var ul = el('ul', 'plan-stage-choices'), cs = (p.choices || []).filter(Boolean);
        (cs.length ? cs : ['A choice', 'Another choice']).forEach(function (c) { ul.appendChild(el('li', cs.length ? null : 'is-empty', c)); });
        box.appendChild(ul);
      }
      else if (p.ask === 'sort') {
        var piles = (p.piles || []).filter(Boolean), cards = (p.choices || []).filter(Boolean);
        var cols = el('div', 'plan-stage-piles');
        (piles.length ? piles : ['A pile', 'Another pile']).forEach(function (n) { cols.appendChild(el('span', piles.length ? null : 'is-empty', n)); });
        box.appendChild(cols);
        var deal = el('ul', 'plan-stage-choices');
        (cards.length ? cards : ['A card', 'Another card']).forEach(function (c) { deal.appendChild(el('li', cards.length ? null : 'is-empty', c)); });
        box.appendChild(deal);
      }
      else if (p.ask === 'tie') {
        var those = (p.choices || []).filter(Boolean);
        if (those.length) { var tw = el('ul', 'plan-stage-cards'); those.forEach(function (c) { tw.appendChild(el('li', null, c)); }); box.appendChild(tw); }
        else box.appendChild(el('p', 'plan-stage-line', 'You pick the ideas in the call, from what people write'));
      }
      else if (p.ask === 'spend') {
        var spots = (p.choices || []).filter(Boolean);
        if (spots.length) { var put = el('ul', 'plan-stage-choices'); spots.forEach(function (c) { put.appendChild(el('li', null, c)); }); box.appendChild(put); }
        else box.appendChild(el('p', 'plan-stage-line', 'You pick the choices in the call, from what people write'));
        box.appendChild(el('p', 'plan-stage-line', (p.stones || 5) + ' stones each'));
      }
      else if (p.ask === 'weigh') {
        var pair = p.sides || [], why = (p.choices || []).filter(Boolean), two = el('div', 'plan-stage-piles');
        ['One side', 'The other side'].forEach(function (t, i) { two.appendChild(el('span', pair[i] ? null : 'is-empty', pair[i] || t)); });
        box.appendChild(two);
        if (why.length) { var on = el('ul', 'plan-stage-choices'); why.forEach(function (c) { on.appendChild(el('li', null, c)); }); box.appendChild(on); }
        else box.appendChild(el('p', 'plan-stage-line', 'You choose the reasons in the call, from what people write'));
      }
      else box.appendChild(el('p', 'plan-stage-line', p.ask === 'dot' ? 'Everyone puts a dot on the slide before this, and the dots appear when you show them' : p.ask === 'mark' ? 'Everyone draws on the slide before this, and the marks appear when you show them' : 'Answers appear here when you show them'));
    } else if (p.kind === 'vote') {
      big(p.prompt, 'What you ask people to propose appears here');
      var ideas = el('ul', 'plan-stage-ideas');
      ['An idea', 'Another idea'].forEach(function (t) { var li = el('li', 'is-empty'); li.appendChild(el('span', null, t)); li.appendChild(el('span', 'plan-stage-votes', '0')); ideas.appendChild(li); });
      box.appendChild(ideas);
    } else if (p.kind === 'draw') {
      // What everyone sees is the board itself.
      box.classList.add('is-board');
      box.appendChild(el('div', 'plan-stage-board'));
    } else if (p.kind === 'site') {
      var host = ''; try { host = p.url ? new URL(p.url).hostname.replace(/^www\./, '') : ''; } catch (e) {}
      if (!host) big('', 'The website appears here');
      else preview(box, p.url, host, '', function (c) {
            var warn = $('[data-plan-site-warn]');
            // The add-on's own words for each answer (open-room.js).
            if (warn) warn.textContent = !c ? 'The check did not answer. Try again in a minute.'
              : c.why === 'address' ? 'That address cannot be shown here. Use a page that starts with https://.'
              : c.why === 'refuses' ? 'That page does not allow itself to be shown inside another page. Share your screen to show it instead.'
              : 'That page did not answer. Check the link and try again.';
      });
    } else if (p.kind === 'model') {
      if (!p.url) big('', 'Choose a model');
      else preview(box, p.url, p.title || 'A model', window.ModelModes ? window.ModelModes.nameOf(window.ModelModes.useOf(p)) : '');
    } else if (p.kind === 'card') {
      big(p.body, 'The words everyone sees appear here');
    } else if (p.kind === 'clock') {
      var m = minutes(p) || 0;
      box.appendChild(el('p', 'plan-stage-clock', m + ':00'));
      if (p.title) box.appendChild(el('p', 'plan-stage-line', p.title));
    } else if (p.kind === 'workbook') {
      panelPreview(box, p);
    } else if (p.kind === 'video') {
      videoPreview(box, p, big);
    } else if (p.kind === 'groups') {
      big(p.prompt, 'What the rooms are for appears here');
      var n = P.meetLinks(p.links).length, r = Math.round(Number(p.rooms));
      if (n < 2) n = r >= 2 && r <= 20 ? r : 0;
      box.appendChild(el('p', 'plan-stage-line', (minutes(p) || 0) + ' minutes in ' + (n ? n + ' rooms' : 'rooms') + ', then everyone comes back'));
      var says = window.BoardTemplates ? window.BoardTemplates.says(p.board) : null;
      if (says) box.appendChild(el('p', 'plan-stage-line', 'Each room’s board: ' + says));
    }
  }

  // A video on the stage: its own picture where its home gives one (YouTube's
  // thumbnail, archive.org's item image), or the file's first frame.
  function videoPreview(box, p, big) {
    var VS = window.VideoSyncLib, src = VS && p.url ? VS.parseSource(p.url) : null;
    if (!src) return big('', 'The video appears here');
    var shot = el('div', 'plan-stage-video'); box.appendChild(shot);
    if (src.kind === 'file') {
      var v = el('video'); v.src = src.url + '#t=1'; v.preload = 'metadata'; v.muted = true; v.setAttribute('aria-label', 'The video’s first frame');
      shot.appendChild(v);
    } else {
      var img = el('img'); img.alt = ''; img.loading = 'lazy'; img.setAttribute('referrerpolicy', 'no-referrer');
      img.src = src.kind === 'youtube' ? 'https://i.ytimg.com/vi/' + src.id + '/hqdefault.jpg' : 'https://archive.org/services/img/' + src.id;
      shot.appendChild(img);
    }
    box.appendChild(el('p', 'plan-stage-line', src.kind === 'youtube' ? 'YouTube, in its own player' : src.kind === 'archive' ? 'archive.org' : 'A video file'));
  }

  // A workbook as each person meets it in their own panel, drawn with the
  // add-on's own workbook pieces (open-room.js, open-wb-*), answers not saved.
  function panelPreview(box, p) {
    box.replaceChildren();
    box.appendChild(el('span', 'plan-panel-label', 'What each person sees'));
    var sheet = el('div', 'plan-panel-sheet'); box.appendChild(sheet);
    sheet.appendChild(el('p', 'plan-panel-title', p.title && p.title !== K.workbook.name ? p.title : 'Workbook'));
    var blocks = (p.blocks || []).filter(function (b) { return String(b.text || '').trim(); });
    if (!blocks.length) { sheet.appendChild(el('p', 'plan-panel-empty', 'Add a block to see it here')); return; }
    blocks.forEach(function (b, n) {
      var part = el('div', 'open-wb-block');
      if (b.type === 'text') { part.appendChild(el('p', 'open-wb-words', b.text)); sheet.appendChild(part); return; }
      part.appendChild(el('p', 'open-wb-q', b.text));
      if (b.type === 'choice') {
        (b.choices || []).forEach(function (c) {
          var l = el('label', 'check'), i = el('input'); i.type = b.multiple ? 'checkbox' : 'radio'; i.name = 'wb' + n; i.tabIndex = -1;
          l.appendChild(i); l.appendChild(document.createTextNode(' ' + c)); part.appendChild(l);
        });
      } else if (b.type === 'table') {
        var t = el('table', 'open-wb-table');
        (b.rows || []).forEach(function (r, ri) {
          var tr = el('tr');
          r.forEach(function (c) { var td = el('td'); if (c.text || ri === 0) td.textContent = c.text; else { var i = el('input'); i.tabIndex = -1; td.appendChild(i); } tr.appendChild(td); });
          t.appendChild(tr);
        });
        part.appendChild(t);
      } else { var a = el('textarea'); a.rows = 3; a.tabIndex = -1; a.setAttribute('aria-label', 'An answer'); part.appendChild(a); }
      sheet.appendChild(part);
    });
  }

  // A page on the stage, shown live when it allows being shown inside
  // another page (scaled, not clickable); otherwise its name, and refused()
  // says why.
  // A file keeps together beside use, so an older add-on still reads it.
  function modelUse(p, u) { p.use = u; p.together = u === 'together'; }
  function preview(box, url, name, line, refused) {
    box.classList.add('is-site');
    var shot = el('div', 'plan-stage-site'); box.appendChild(shot);
    shot.appendChild(el('p', 'plan-stage-line', name));
    frameCheck(url, function (c) {
      if (!box.isConnected) return;
      if (c && c.ok) {
        // Live and usable: scroll it and try it as people will.
        var f = el('iframe'); f.src = c.url || url; f.title = 'A preview of ' + name; f.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms'); f.setAttribute('loading', 'lazy');
        shot.replaceChildren(f);
      } else {
        box.classList.remove('is-site');
        shot.replaceChildren(el('p', 'plan-stage-title', name));
        if (line) shot.appendChild(el('p', 'plan-stage-line', line));
        if (refused) refused(c);
      }
    });
  }

  function partFields(p, box, changed) {
    if (window.PartFields && window.PartFields.has(p.kind)) return window.PartFields.mount(p, box, changed, { keep: keep, redraw: draw, kindName: K.model.name });
    function t(label, key, max, opt) { box.appendChild(field(label, text(p[key], max, function (v) { p[key] = v; changed(); }, opt))); }
    if (p.kind === 'question') {
      t('What everyone answers', 'prompt', 500, { long: true, rows: 2, placeholder: 'What surprised you most?' });
      var how = el('select'); ASKS.forEach(function (a) { var o = el('option', null, a[1]); o.value = a[0]; how.appendChild(o); });
      how.value = p.ask || 'short';
      box.appendChild(field('How they answer', how));
      // Sort into groups keeps its piles, and its cards as the choices; the
      // list is drawn again for the kind, since a sort holds up to twelve.
      var pileMount = el('div', 'plan-choices'); box.appendChild(pileMount);
      var piles = U.editRows(pileMount, { fields: [{ key: 'c', label: 'Pile', max: 60 }], rows: (p.piles || []).map(function (c) { return { c: c }; }), add: 'Add a pile', most: 4 });
      function syncPiles() { p.piles = piles.get().map(function (r) { return r.c || ''; }); keep(); changed(); }
      pileMount.addEventListener('input', syncPiles);
      pileMount.addEventListener('click', function () { setTimeout(syncPiles); });
      // Weigh it up keeps its two sides, and its reasons as the choices, or
      // none: then the leader picks them in the call from what people write.
      var sideIn = [0, 1].map(function (i) {
        var x = el('input'); x.maxLength = 60; x.value = (p.sides || [])[i] || ''; x.placeholder = i ? 'Leave it out' : 'Keep it';
        x.addEventListener('input', function () { p.sides = sideIn.map(function (y) { return y.value; }); keep(); changed(); });
        return x;
      });
      var sideFields = sideIn.map(function (x, i) { var f = field(i ? 'The other side' : 'One side', x, 'plan-field-short'); box.appendChild(f); return f; });
      var later = el('p', 'hint'); box.appendChild(later);
      var mount = el('div', 'plan-choices'); box.appendChild(mount);
      var rows = null, rowsFor = null;
      function choiceRows() {
        var sorting = how.value === 'sort', label = sorting ? 'Card' : how.value === 'weigh' ? 'Reason' : how.value === 'tie' ? 'Idea' : 'Choice';
        var most = sorting || how.value === 'tie' ? 12 : how.value === 'spend' ? 6 : 8;
        if (rowsFor === label + most) return;
        rowsFor = label + most;
        var start = (p.choices || []).slice(0, most).map(function (c) { return { c: c }; });
        rows = U.editRows(mount, { fields: [{ key: 'c', label: label, max: 120 }], rows: start, add: 'Add a ' + label.toLowerCase(), most: most });
      }
      function sync() { p.choices = rows.get().map(function (r) { return r.c || ''; }); keep(); changed(); }
      mount.addEventListener('input', sync);
      mount.addEventListener('click', function () { setTimeout(sync); });
      // The right answer, for a Live presentation's quiz: one toggle for each choice, and a reason once one is marked.
      var okBox = el('div', 'plan-correct'), okList = el('div', 'plan-correct-marks'), okWhy = el('textarea', 'plan-correct-why');
      okList.setAttribute('role', 'group'); okList.setAttribute('aria-label', 'Correct answer');
      okWhy.rows = 2; okWhy.maxLength = P.WHY_MAX; okWhy.value = p.why || ''; okWhy.setAttribute('aria-label', 'Why, optional'); okWhy.placeholder = 'Why';
      okBox.appendChild(okList); okBox.appendChild(okWhy); box.appendChild(okBox);
      function paintCorrect() {
        var words = (p.choices || []).filter(function (c) { return String(c || '').trim(); });
        var marked = (p.correct || []).filter(function (n) { return n >= 1 && n <= words.length; });
        if (how.value === 'choice' && marked.length > 1) marked = marked.slice(0, 1);
        if (marked.length) p.correct = marked; else { delete p.correct; delete p.why; }
        okList.replaceChildren();
        words.forEach(function (w, i) {
          var b = el('button', 'btn-secondary plan-correct-mark'); b.type = 'button';
          b.appendChild(U.icon('check')); b.appendChild(el('span', null, w));
          b.setAttribute('aria-pressed', String(marked.indexOf(i + 1) >= 0));
          b.addEventListener('click', function () {
            var at = marked.indexOf(i + 1);
            if (at >= 0) marked.splice(at, 1); else if (how.value === 'choice') marked = [i + 1]; else marked = marked.concat(i + 1).sort(function (a, b2) { return a - b2; });
            if (marked.length) p.correct = marked.slice(); else { delete p.correct; delete p.why; okWhy.value = ''; }
            paintCorrect(); keep(); changed();
          });
          okList.appendChild(b);
        });
        okWhy.hidden = !marked.length;
        okBox.hidden = (how.value !== 'choice' && how.value !== 'multi') || words.length < 2;
      }
      okWhy.addEventListener('input', function () { if (p.correct && p.correct.length) { if (okWhy.value.trim()) p.why = okWhy.value; else delete p.why; } keep(); changed(); });
      mount.addEventListener('input', paintCorrect);
      mount.addEventListener('click', function () { setTimeout(paintCorrect, 20); });
      var dots = el('select');
      [[1, 'One dot'], [2, 'Up to two dots'], [3, 'Up to three dots']].forEach(function (d) { var o = el('option', null, d[1]); o.value = String(d[0]); dots.appendChild(o); });
      dots.value = String(p.dots === 2 || p.dots === 3 ? p.dots : 1);
      var dotsField = field('Each person places', dots, 'plan-field-short'); box.appendChild(dotsField);
      dots.addEventListener('change', function () { p.dots = Number(dots.value); keep(); changed(); });
      var marks = el('select');
      [[1, 'One mark'], [2, 'Up to two marks'], [3, 'Up to three marks']].forEach(function (d) { var o = el('option', null, d[1]); o.value = String(d[0]); marks.appendChild(o); });
      marks.value = String(p.marks === 2 || p.marks === 3 ? p.marks : 1);
      var marksField = field('Each person draws', marks, 'plan-field-short'); box.appendChild(marksField);
      marks.addEventListener('change', function () { p.marks = Number(marks.value); keep(); changed(); });
      // Place your stones: how many each person gets.
      var each = el('select');
      for (var stN = 3; stN <= 10; stN++) { var stOpt = el('option', null, stN + ' stones'); stOpt.value = String(stN); each.appendChild(stOpt); }
      each.value = String(p.stones >= 3 && p.stones <= 10 ? p.stones : 5);
      var eachField = field('Each person gets', each, 'plan-field-short'); box.appendChild(eachField);
      each.addEventListener('change', function () { p.stones = Number(each.value); keep(); changed(); });
      var scLen = el('select');
      for (var scN = 3; scN <= 10; scN++) { var scOpt = el('option', null, scN + ' points'); scOpt.value = String(scN); scLen.appendChild(scOpt); }
      scLen.value = String(p.points >= 3 && p.points <= 10 ? p.points : 5);
      var scLenField = field('How long', scLen, 'plan-field-short'); box.appendChild(scLenField);
      scLen.addEventListener('change', function () { p.points = Number(scLen.value); keep(); changed(); });
      var scEnds = Array.isArray(p.ends) ? p.ends : [];
      var scLowIn = el('input'); scLowIn.maxLength = 40; scLowIn.value = scEnds[0] || ''; scLowIn.placeholder = 'Not at all';
      var scHighIn = el('input'); scHighIn.maxLength = 40; scHighIn.value = scEnds[1] || ''; scHighIn.placeholder = 'Completely';
      var scLowField = field('Low end', scLowIn, 'plan-field-short'), scHighField = field('High end', scHighIn, 'plan-field-short'); box.appendChild(scLowField); box.appendChild(scHighField);
      function scEndsSync() { p.ends = [scLowIn.value, scHighIn.value]; keep(); changed(); }
      scLowIn.addEventListener('input', scEndsSync); scHighIn.addEventListener('input', scEndsSync);
      var after = el('input'); after.type = 'checkbox'; after.checked = p.seeAfter === true;
      var afterField = el('label', 'check'); afterField.appendChild(after); afterField.appendChild(document.createTextNode(' Each person sees the answers after answering'));
      box.appendChild(afterField);
      after.addEventListener('change', function () { if (after.checked) p.seeAfter = true; else delete p.seeAfter; keep(); changed(); });
      function fit() {
        choiceRows();
        mount.hidden = ['choice', 'multi', 'rank', 'sort', 'weigh', 'spend', 'tie'].indexOf(how.value) < 0; dotsField.hidden = how.value !== 'dot'; marksField.hidden = how.value !== 'mark';
        pileMount.hidden = how.value !== 'sort';
        eachField.hidden = how.value !== 'spend';
        later.hidden = ['weigh', 'spend', 'tie'].indexOf(how.value) < 0;
        later.textContent = 'Leave the ' + (how.value === 'weigh' ? 'reasons' : how.value === 'tie' ? 'ideas' : 'choices') + ' empty to pick them in the call from what people write.';
        sideFields.forEach(function (f) { f.hidden = how.value !== 'weigh'; });
        scLenField.hidden = scLowField.hidden = scHighField.hidden = how.value !== 'scale';
        afterField.hidden = how.value === 'short';
        paintCorrect();
      }
      how.addEventListener('change', function () { p.ask = how.value; if (p.ask === 'dot' && !p.dots) p.dots = 1; if (p.ask === 'mark' && !p.marks) p.marks = 1; if (p.ask === 'scale' && !p.points) p.points = 5; if (p.ask === 'spend') { if (!p.stones) p.stones = 5; p.choices = (p.choices || []).slice(0, 6); } fit(); keep(); changed(); });
      fit();
    } else if (p.kind === 'clock') {
      var m = el('input'); m.type = 'number'; m.min = 1; m.max = 120; m.value = p.minutes || 5;
      m.addEventListener('input', function () { p.minutes = Number(m.value); keep(); changed(); });
      box.appendChild(field('Minutes', m, 'plan-field-short'));
    } else if (p.kind === 'workbook') {
      workbookFields(p, box, changed);
    } else if (p.kind === 'groups') {
      var gm = el('input'); gm.type = 'number'; gm.min = 1; gm.max = 120; gm.value = p.minutes || 10;
      gm.addEventListener('input', function () { p.minutes = Number(gm.value); keep(); changed(); });
      box.appendChild(field('Minutes in the rooms', gm, 'plan-field-short'));
      t('What the rooms are for', 'prompt', 300, { long: true, rows: 2, placeholder: 'Show your partner your app and ask one question' });
      // Each room is a fresh call made at the launch (PLAN-DESIGN.md, In
      // groups); an older file's links stay in p.links untouched.
      var gr = el('input'); gr.type = 'number'; gr.min = 2; gr.max = 20;
      if (p.rooms) gr.value = p.rooms;
      gr.addEventListener('input', function () { var v = Math.round(Number(gr.value)); if (v >= 2 && v <= 20) p.rooms = v; else delete p.rooms; keep(); changed(); });
      box.appendChild(field('Rooms', gr, 'plan-field-short'));
      // Each room's board starts from it in the call (ADDON-DESIGN.md, Board templates, rule 7).
      if (window.BoardTemplates) box.appendChild(boardStart(p, changed));
    } else if (p.kind === 'video') {
      t('Video', 'url', 2000, { type: 'url', placeholder: 'A YouTube, archive.org, or video file link' });
      var vwarn = el('p', 'plan-warn'); vwarn.setAttribute('role', 'status');
      box.appendChild(vwarn);
      box.addEventListener('input', function () {
        var u = String(p.url || '').trim();
        vwarn.textContent = u && window.VideoSyncLib && !window.VideoSyncLib.parseSource(u) ? 'Use a YouTube, archive.org, or video file link.' : '';
      });
    }
  }

  function drawSlides(v, p) {
    var deck = el('div', 'plan-deck'); v.appendChild(deck);
    if (window.SlideStudio) {
      if (!p.slides) p.slides = '# A title\n\n- What you will say';
      var look = {}, first = null;
      Object.keys(p.look && typeof p.look === 'object' ? p.look : {}).forEach(function (k) { if (!/^\d{1,3}$/.test(k)) return; look[k] = String(p.look[k]).slice(0, 200); if (first === null || +k < first) first = +k; });
      studio = window.SlideStudio.mount(deck, {
        text: p.slides,
        look: look,
        at: first !== null ? { slide: first } : undefined,
        onLooked: function (i) { if (!p.look) return; if (i === null) delete p.look; else { delete p.look[i]; if (!Object.keys(p.look).length) delete p.look; } keep(); },
        onChange: function (t) { p.slides = t; keep(); },
        upload: function (file) { return token().then(function (t) { return D.picture(t, file, file.name); }); }
      });
    }
    // Slides keep their notes as each slide's spoken words, in the studio.
  }

  // Draw together, set up ahead: the stage is the board itself, the same
  // Excalidraw the call uses (no pictures, as on the room's board). What is
  // drawn here is on the board when the part runs (SessionPlan.messages).
  var EXCALIDRAW = '/assets/vendor/excalidraw-0.18.1/excalidraw.js?v=20261210d', board = null;
  // What the host drew ahead, without the template's own elements, which its
  // setting draws (BoardTemplates).
  function plainElements(list) { return P.drawing(JSON.parse(JSON.stringify(list || []))).filter(function (e) { return !/^tpl-/.test(e.id); }); }
  function laidFor(p) { var BT = window.BoardTemplates; return BT && p.board ? BT.elements(p.board) : []; }
  // How the board starts (PLAN-DESIGN.md, "Board templates"): Blank, or a
  // structure with the labels the host types, locked under what anyone draws.
  function boardStart(p, changed) {
    var BT = window.BoardTemplates;
    var box = el('div', 'plan-board-start');
    var sel = el('select');
    BT.SHAPES.forEach(function (sh) { var o = el('option', null, sh.name); o.value = sh.key; sel.appendChild(o); });
    sel.value = p.board && BT.shape(p.board.shape) ? p.board.shape : 'blank';
    box.appendChild(field('Board starts as', sel, 'plan-board-shape'));
    var had = BT.clean(p.board) || {};
    var labels = [0, 1, 2, 3].map(function (i) {
      var t = el('input'); t.maxLength = 60; t.autocomplete = 'off'; t.value = (had.labels || [])[i] || '';
      var f = field('', t); box.appendChild(f);
      return { t: t, f: f };
    });
    var marks = el('input'); marks.type = 'number'; marks.min = BT.MARKS.least; marks.max = BT.MARKS.most; marks.value = had.marks || BT.MARKS.start;
    var marksF = field('Marks', marks, 'plan-field-short'); box.appendChild(marksF);
    var head = el('input'); head.maxLength = 300; head.autocomplete = 'off'; head.value = had.prompt || ''; head.placeholder = 'Where does each idea belong?';
    var headF = field('Heading', head, 'plan-board-heading'); box.appendChild(headF);
    function read() {
      var b = sel.value === 'blank' ? null : BT.clean({ shape: sel.value, labels: labels.map(function (x) { return x.t.value; }), marks: marks.value, prompt: head.value });
      if (b) p.board = b; else delete p.board;
    }
    function fit() {
      var sh = BT.shape(sel.value), names = sh ? sh.labels : [];
      labels.forEach(function (x, i) { x.f.hidden = i >= names.length; x.f.firstChild.textContent = names[i] || ''; });
      marksF.hidden = !(sh && sh.marks);
      headF.hidden = sel.value === 'blank';
    }
    sel.addEventListener('change', function () {
      // Four parts start with the plan's other four parts, when it has four.
      if (sel.value === 'parts' && labels.every(function (x) { return !x.t.value.trim(); })) {
        var titles = plan.parts.filter(function (x) { return x.id !== p.id && x.kind !== 'clock'; }).map(function (x) { return x.title; });
        (BT.routineHeadings(titles) || []).forEach(function (h, i) { labels[i].t.value = h; });
      }
      fit(); read(); keep(); changed();
    });
    box.addEventListener('input', function (ev) { if (ev.target !== sel) { read(); keep(); changed(); } });
    fit();
    return box;
  }
  // The whole board in view, as everyone's stage shows it when the part starts.
  function fitBoard(api) {
    var shown = api.getSceneElements();
    if (shown.length && api.scrollToContent) api.scrollToContent(shown, { fitToViewport: true, maxZoom: 1, viewportZoomFactor: 0.9, canvasOffsets: { top: 70, right: 20, bottom: 70, left: 20 } });
  }
  function drawBoard(v, p) {
    window.EXCALIDRAW_ASSET_PATH = 'https://cdn.jsdelivr.net/npm/@excalidraw/excalidraw@0.18.1/dist/prod/';
    if (window.BoardTemplates) v.appendChild(boardStart(p, function () {
      drawRail();
      if (board && board.id === p.id && board.api) {
        var api = board.api;
        api.updateScene({ elements: laidFor(p).concat(api.getSceneElementsIncludingDeleted().filter(function (e) { return !/^tpl-/.test(e.id); })) });
        fitBoard(api);
      }
    }));
    var wrap = el('div', 'plan-drawing'); wrap.setAttribute('aria-label', 'The board, as everyone will see it when this part starts');
    var canvas = el('div', 'plan-board-canvas'); wrap.appendChild(canvas);
    v.appendChild(wrap);
    var note = el('p', 'plan-board-note', 'The board starts this way when the part begins.');
    v.appendChild(note);
    var side = el('div', 'plan-side is-notes-only'); v.appendChild(side);
    side.appendChild(openDuring(p));
    side.appendChild(notes(function () { return p.notes; }, function (val) { p.notes = val; }));
    var id = p.id, timer2 = null, lastJson = JSON.stringify(p.elements || []);
    board = { id: id, api: null };
    import(EXCALIDRAW).then(function (X) {
      if (!canvas.isConnected) return;
      var root = X.createRoot(canvas), mine = board;
      root.render(X.createElement(X.Excalidraw, {
        excalidrawAPI: function (a) { if (a && mine) { mine.api = a; setTimeout(function () { fitBoard(a); }, 60); } },
        onChange: function (elements) {
          clearTimeout(timer2);
          timer2 = setTimeout(function () {
            var next = plainElements(elements), json = JSON.stringify(next);
            if (json === lastJson) return;
            lastJson = json; p.elements = next; keep(); drawRail();
          }, 700);
        },
        aiEnabled: false, langCode: 'en',
        theme: document.documentElement.getAttribute('data-theme') === 'dark' || (!document.documentElement.getAttribute('data-theme') && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light',
        initialData: { elements: laidFor(p).concat(p.elements || []), appState: { viewBackgroundColor: '#ffffff' }, scrollToContent: true },
        UIOptions: { tools: { image: false }, canvasActions: { loadScene: false, saveToActiveFile: false, toggleTheme: false, changeViewBackgroundColor: false, export: false, saveAsImage: true } }
      }));
      board.unmount = function () { try { root.unmount(); } catch (e) {} };
    }, function () { canvas.textContent = 'The drawing tools did not load. Check the connection and try again.'; });
  }

  // Before the session (Ben, December 3, 2026): what people will be able to
  // do shows on the main stage as they arrive, and with what to do before it
  // goes into a calendar event the host makes in their own Google Calendar
  // (its own event page, filled in; no permission asked, nothing kept here).
  var me = null, invitePaint = null;
  // The invitation, as people coming read it (PLAN-DESIGN.md, About this
  // session): the purpose, who it is for, what they leave with, what to do
  // before, what happens (from the run of show), and what is good to know.
  var AGENDA_WORDS = { groups: 'in breakouts', workbook: 'on your own', question: 'everyone answers', board: 'everyone votes', draw: 'drawing together' };
  function agenda() {
    return plan.parts.map(function (p) {
      var m = minutes(p), name = (p.title || (K[p.kind] && K[p.kind].name) || '').trim(), w = AGENDA_WORDS[p.kind];
      return (m ? m + ' min  ' : '') + name + (w && name.toLowerCase().indexOf(w) < 0 ? ', ' + w : '');
    }).filter(function (l) { return l.trim(); });
  }
  function invitation() {
    var a = about(plan.about), outs = a.outcomes.map(function (o) { return o.trim(); }).filter(Boolean), out = [];
    if (a.purpose) { out.push(a.purpose.trim()); out.push(''); }
    if (a.who) { out.push('For: ' + a.who.trim()); out.push(''); }
    if (outs.length) { out.push('By the end, you will:'); outs.forEach(function (o) { out.push('• ' + o); }); out.push(''); }
    var opens = window.PreworkLib ? window.PreworkLib.lines(a.items) : [];
    if (a.before.trim() || opens.length) { out.push('Before you come:'); if (a.before.trim()) out.push(a.before.trim()); opens.forEach(function (l) { out.push(l); }); out.push(''); }
    var ag = agenda();
    if (ag.length) { out.push('What happens:'); ag.forEach(function (l) { out.push(l); }); out.push(''); }
    if (a.good) { out.push('Good to know:'); out.push(a.good.trim()); out.push(''); }
    out.push('In the call, join the Human Shaped activity when it starts. On a phone, open humanshaped.org/room.');
    return out.join('\n');
  }

  // The session's calendar event (PLAN-DESIGN.md, Before the session): made
  // through Calendar with its own Meet call, which is kept in the file as the
  // session's call (extra.call) and is the first way to Run in Meet.
  var CAL = window.PlanCalendar;
  function zone() { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (e) { return 'UTC'; } }
  // A session that repeats is one event with an RRULE and one call (E1).
  function repeat() { return CAL.repeatOf(extra.repeat); }
  function eventBody(code) {
    var o = { title: plan.title, details: invitation(), start: extra.when, minutes: plan.length || 60, zone: zone(), guests: extra.guests || [], repeat: repeat() };
    if (code) o.meetCode = code;
    return CAL.event(o);
  }
  // A file from before repeats keeps its key, so its event is not offered an update.
  function eventKey() {
    var k = [(plan.title || '').trim(), invitation(), extra.when || '', plan.length || 60, extra.guests || []];
    if (repeat()) k.push(repeat());
    return JSON.stringify(k);
  }
  function calendarToken() {
    var opt = { hint: drive && drive.user, calendar: true, meet: true };
    if (D.connected(opt)) return D.connect(opt);
    try { if (plan && fileId) sessionStorage.setItem(UNSAVED, JSON.stringify({ id: fileId, base: base, mine: whole() })); } catch (e) {}
    said('Going to Google…');
    D.redirect(Object.assign({ install: true }, opt), { go: 'drive', drive: { action: 'open', id: fileId, user: drive && drive.user }, then: 'event' });
    return new Promise(function () {});
  }
  function makeEvent() {
    if (!(plan.title || '').trim()) { said('Name the session first: the event takes its title.', 'problem'); var n = $('[data-plan-about-title]') || $('[data-plan-title]'); if (n) n.focus(); return; }
    if (!extra.when) { said('Choose when the session starts first.', 'problem'); var w = $('.plan-invite-when input'); if (w) w.focus(); return; }
    var had = extra.call, what = repeat() ? 'series' : 'event';
    said(had ? 'Updating the ' + what + '…' : 'Making the ' + what + '…');
    calendarToken().then(function (t) {
      if (had && had.event) return CAL.update(t, had, eventBody());
      // The call first, made by the app so it can be joined, then the event
      // around it. One call serves every session in a series.
      return D.newCall(t).then(function (uri) { return CAL.make(t, eventBody(uri.split('/').pop())); });
    }).then(function (c) {
      // The call remembers the repeats Calendar has, for Cancel and its line.
      extra.call = Object.assign({}, c, { sent: eventKey(), repeat: repeat() });
      keep(); saveNow();
      said(had ? 'The ' + what + ' is updated.' : 'The ' + what + ' and its call are on your calendar.');
      if (invitePaint) invitePaint();
      paintRunCall();
    }, function (e) {
      // Deleted in Calendar: the plan forgets it, so the next press makes a new one.
      if (e && e.gone) { forgetCall(); paintInviteIf(); paintRunCall(); said(e.message + ' Make a new one when you are ready.', 'problem'); return; }
      said(e.message, 'problem');
    });
  }
  // Past runs, newest first: when, how long, how many people, and what was
  // asked. A modest read of the record; a full replay can come later.
  function drawRuns(v) {
    v.appendChild(el('h1', 'plan-part-title-input plan-about-title', 'Past runs'));
    var runs = RR ? RR.pastRuns(extra.runs) : [];
    if (!runs.length) { v.appendChild(el('p', 'small', 'No runs kept yet.')); return; }
    var byId = {};
    (extra.runs || []).forEach(function (x) { if (x && x.id) byId[x.id] = x; });
    var list = el('ol', 'plan-runs');
    runs.forEach(function (r) {
      var li = el('li', 'plan-run');
      li.appendChild(el('span', 'plan-run-when', r.date + ', ' + r.time));
      var facts = [r.state === 'ended' ? r.minutes + ' min' : r.status, r.people === 1 ? '1 person' : r.people + ' people'];
      if (r.line) facts.push(r.line);
      li.appendChild(el('span', 'plan-run-facts small', facts.join(' · ')));
      if (r.asked) li.appendChild(el('span', 'plan-run-asked small', r.asked));
      // Who came, from Meet's own records, for a run in a call Human Shaped made.
      var came = RR.came ? RR.came(byId[r.id]) : [];
      if (came.length) {
        var fold = el('details', 'plan-run-came small');
        fold.appendChild(el('summary', null, 'Who came'));
        var ul = el('ul');
        came.forEach(function (c) { ul.appendChild(el('li', null, c.line ? c.name + ', ' + c.line : c.name)); });
        fold.appendChild(ul);
        li.appendChild(fold);
      }
      list.appendChild(li);
    });
    v.appendChild(list);
  }
  // What people open before, and each part's Open during this part: Drive
  // items (Google's picker) and links, each a row with its kind's icon, its
  // name, and Remove (PLAN-DESIGN.md). holder[key] is the list; it is left
  // out of the file while empty. opt: { most, label, changed }.
  function openRows(holder, key, opt) {
    var W = window.PreworkLib, wrap = el('div', 'plan-prework'), most = opt.most || W.MAX;
    function items() { return Array.isArray(holder[key]) ? holder[key] : []; }
    function set(list) { if (list.length) holder[key] = list; else delete holder[key]; keep(); draw(); if (opt.changed) opt.changed(); }
    var list = el('ul', 'plan-prework-list'), adder = el('div', 'actions plan-prework-add');
    function draw() {
      list.replaceChildren();
      items().forEach(function (it, i) {
        var li = W.row(it);
        var rm = U.button('', 'plan-icon-button', function () { var l = items().slice(); l.splice(i, 1); set(l); });
        rm.appendChild(U.icon('x')); rm.setAttribute('aria-label', 'Remove ' + it.title); rm.title = 'Remove';
        li.appendChild(rm);
        list.appendChild(li);
      });
      list.hidden = !items().length;
      adder.hidden = items().length >= most;
    }
    function add(got) { set(W.clean(items().concat(got), most)); }
    var fromDrive = U.button('', 'btn-secondary small', function () {
      token({}).then(function (t) { return D.pickItems(t, opt.pickTitle); }).then(function (got) { if (got && got.length) add(got); }, function (e) { said(e.message, 'problem'); });
    });
    fromDrive.replaceChildren(U.icon('folder-open'), el('span', null, 'Add from Drive'));
    var linkForm = el('form', 'plan-prework-link'), linkIn = el('input');
    linkIn.type = 'text'; linkIn.inputMode = 'url'; linkForm.noValidate = true; linkIn.placeholder = 'Paste a web address'; linkIn.setAttribute('aria-label', opt.label);
    var addLink = el('button', 'btn-secondary small'); addLink.type = 'submit'; addLink.replaceChildren(U.icon('link'), el('span', null, 'Add'));
    linkForm.appendChild(linkIn); linkForm.appendChild(addLink);
    linkForm.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var it = W.link(linkIn.value);
      if (!it) return said('That is not a web address.', 'problem');
      linkIn.value = ''; add([it]);
    });
    adder.appendChild(fromDrive); adder.appendChild(linkForm);
    wrap.appendChild(list); wrap.appendChild(adder);
    draw();
    return wrap;
  }
  function preworkItems(a) { return openRows(a, 'items', { label: 'A web address to open before', changed: paintInviteIf }); }
  // Open during this part (PLAN-DESIGN.md): the same rows, at most 6 a part.
  function openDuring(p) {
    var f = el('div', 'plan-field plan-open-during');
    f.appendChild(el('span', 'plan-label', 'Open during this part'));
    f.appendChild(openRows(p, 'open', { most: window.PreworkLib.PART_MAX, label: 'A web address to open during this part', pickTitle: 'Choose what people open during this part' }));
    return f;
  }
  function paintInviteIf() { if (invitePaint) invitePaint(); }
  function drawAbout(v) {
    var a = plan.about = about(plan.about);
    // The session's title is the first thing on its first page (Ben, December 9,
    // 2026: "It should be obvious that this is the first thing to do"); the
    // header's title is the same field, kept in step.
    var nameIn = el('input', 'plan-part-title-input plan-about-title plan-about-name');
    nameIn.maxLength = 120; nameIn.autocomplete = 'off'; nameIn.placeholder = 'Name this session'; nameIn.setAttribute('aria-label', 'Session title');
    nameIn.setAttribute('data-plan-about-title', ''); nameIn.value = plan.title || '';
    nameIn.addEventListener('input', function () { plan.title = nameIn.value; var t = $('[data-plan-title]'); if (t) t.value = nameIn.value; keep(); paintInvite(); });
    v.appendChild(nameIn);
    if (!(plan.title || '').trim()) setTimeout(function () { if (document.activeElement === document.body || !document.activeElement) nameIn.focus(); });
    var box = el('div', 'plan-fields plan-about'); v.appendChild(box);
    // Seven things settled up front (Ben, December 9, 2026; research in
    // research/sessions-loop/A2-first-page.md): the name, the purpose, what
    // everyone leaves with, who it is for, what to do before, what is good to
    // know, and when. What happens comes from the run of show.
    function optional(f) { var l = f.querySelector('.plan-label'); if (l) l.appendChild(el('span', 'plan-optional', ' (optional)')); return f; }
    var pf = field('Purpose', text(a.purpose || '', 600, function (val) { a.purpose = val; paintInvite(); drawRail(); }, { long: true, rows: 2, placeholder: 'What will we figure out together?' }));
    pf.appendChild(el('span', 'plan-field-cue', 'A question you will explore together works well, like \u201cWhat makes a problem worth solving?\u201d'));
    box.appendChild(pf);
    var oh = el('div', 'plan-field');
    oh.appendChild(el('span', 'plan-label', 'By the end, everyone will'));
    var mount = el('div', 'plan-outcomes'); oh.appendChild(mount); box.appendChild(oh);
    var rows = U.editRows(mount, { fields: [{ key: 'o', label: 'By the end, everyone will', max: 200 }], rows: (a.outcomes.length ? a.outcomes : ['']).map(function (o) { return { o: o }; }), add: 'Add a line', most: 5 });
    function sync() { a.outcomes = rows.get().map(function (r) { return r.o || ''; }); keep(); drawRail(); paintInvite(); }
    mount.addEventListener('input', sync);
    mount.addEventListener('click', function () { setTimeout(sync); });
    box.appendChild(optional(field('Who it\u2019s for', text(a.who || '', 200, function (val) { a.who = val; paintInvite(); }, { placeholder: 'Teachers trying their first app' }))));
    // A div, not a label: it holds the picker's buttons and the link field.
    var bf = el('div', 'plan-field'), bt = text(a.before, 2000, function (val) { a.before = val; paintInvite(); }, { long: true, rows: 2, placeholder: 'Read this short piece and bring one question' });
    bt.setAttribute('aria-label', 'Before you come');
    bf.appendChild(el('span', 'plan-label', 'Before you come')); bf.appendChild(bt); bf.appendChild(preworkItems(a));
    box.appendChild(bf);
    box.appendChild(optional(field('Good to know', text(a.good || '', 600, function (val) { a.good = val; paintInvite(); }, { long: true, rows: 2, placeholder: 'Cameras are welcome, not required. A laptop works best.' }))));
    // Whether people in the room can react while this runs; the leader can still change it in the room.
    var rl = el('label', 'check plan-field plan-reactions'), rc = el('input'); rc.type = 'checkbox'; rc.checked = a.reactions === true;
    rl.appendChild(rc); rl.appendChild(document.createTextNode(' People in the room can react'));
    rc.addEventListener('change', function () { if (rc.checked) a.reactions = true; else delete a.reactions; keep(); });
    box.appendChild(rl);
    var whenF = el('div', 'plan-field plan-invite-when');
    whenF.appendChild(el('span', 'plan-label', 'When'));
    var whenRow = el('div', 'plan-when-row');
    var whenIn = el('input'); whenIn.type = 'datetime-local'; whenIn.value = extra.when || ''; whenIn.setAttribute('aria-label', 'When the session starts');
    whenIn.addEventListener('change', function () { extra.when = whenIn.value || null; keep(); paintInvite(); paintEnds(); paintRepeat(); drawRail(); });
    var lenSel = el('select'); lenSel.setAttribute('aria-label', 'How long');
    LENGTHS.forEach(function (n) { var o = el('option', null, n + ' minutes'); o.value = n; if ((plan.length || 60) === n) o.selected = true; lenSel.appendChild(o); });
    lenSel.addEventListener('change', function () { plan.length = +lenSel.value; keep(); drawRail(); paintInvite(); paintEnds(); });
    var ends = el('span', 'plan-when-ends small');
    function paintEnds() { var d = extra.when ? new Date(extra.when) : null; ends.textContent = d && !isNaN(d) ? 'Ends ' + new Date(d.getTime() + (plan.length || 60) * 60000).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : ''; }
    whenRow.appendChild(whenIn); whenRow.appendChild(el('span', null, 'for')); whenRow.appendChild(lenSel); whenRow.appendChild(ends);
    whenF.appendChild(whenRow);
    // Repeats (E1): one calendar series with one call, every week or every
    // two weeks, for 2 to 20 sessions, kept in the file as extra.repeat.
    var repRow = el('div', 'plan-when-row plan-repeat-row'), repSel = el('select');
    repSel.setAttribute('aria-label', 'Repeats');
    [['0', 'Does not repeat'], ['1', 'Every week'], ['2', 'Every two weeks']].forEach(function (x) {
      var op = el('option', null, x[1]); op.value = x[0]; repSel.appendChild(op);
    });
    var cnt = el('input'); cnt.type = 'number'; cnt.min = 2; cnt.max = 20;
    cnt.setAttribute('aria-label', 'How many sessions');
    cnt.style.minWidth = '0'; cnt.style.width = '5rem';
    var cntFor = el('span', null, 'for'), cntWord = el('span', null, 'sessions');
    var last = el('span', 'plan-when-ends small');
    repSel.value = String(repeat() ? repeat().every : 0);
    cnt.value = repeat() ? repeat().count : 5;
    function setRepeat() {
      var every = Number(repSel.value);
      extra.repeat = every ? CAL.repeatOf({ every: every, count: Number(cnt.value) }) : null;
      keep(); paintRepeat(); paintInvite(); drawRail();
    }
    repSel.addEventListener('change', setRepeat);
    cnt.addEventListener('change', function () { setRepeat(); if (repeat()) cnt.value = repeat().count; });
    function paintRepeat() {
      var r = repeat();
      cntFor.hidden = cnt.hidden = cntWord.hidden = !r;
      last.textContent = r ? CAL.lastLine(r, extra.when) : '';
    }
    [repSel, cntFor, cnt, cntWord, last].forEach(function (n) { repRow.appendChild(n); });
    whenF.appendChild(repRow); box.appendChild(whenF); paintEnds(); paintRepeat();
    // Guests: the people Google Calendar invites when the event is made or
    // updated (E1). Kept in the file, so co-editors see who is invited.
    var gf = el('div', 'plan-field plan-guests');
    gf.appendChild(el('span', 'plan-label', 'Guests'));
    var glist = el('ul', 'plan-guest-list'), gform = el('form', 'plan-prework-link'), gin = el('input');
    gin.type = 'text'; gin.inputMode = 'email'; gin.placeholder = 'Email addresses'; gin.setAttribute('aria-label', 'Guests to invite');
    var gadd = el('button', 'btn-secondary small'); gadd.type = 'submit'; gadd.replaceChildren(U.icon('user-plus'), el('span', null, 'Add'));
    gform.appendChild(gin); gform.appendChild(gadd);
    function drawGuests() {
      glist.replaceChildren();
      (extra.guests || []).forEach(function (e, i) {
        var li = el('li', 'plan-guest');
        li.appendChild(el('span', null, e));
        var rm = U.button('', 'plan-icon-button', function () { extra.guests.splice(i, 1); keep(); drawGuests(); paintInvite(); });
        rm.appendChild(U.icon('x')); rm.setAttribute('aria-label', 'Remove ' + e); rm.title = 'Remove';
        li.appendChild(rm); glist.appendChild(li);
      });
      glist.hidden = !(extra.guests || []).length;
    }
    gform.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var got = CAL.emails(gin.value);
      if (!got.length) return said('No email address there.', 'problem');
      extra.guests = CAL.emails((extra.guests || []).concat(got)); gin.value = ''; keep(); drawGuests(); paintInvite();
    });
    gf.appendChild(glist); gf.appendChild(gform); box.appendChild(gf); drawGuests();

    // The invitation, as the people coming will read it in their calendar.
    var inv = el('section', 'plan-invite'); inv.setAttribute('aria-label', 'Invitation');
    inv.appendChild(el('h2', 'plan-label', 'Invitation'));
    var card = el('div', 'plan-invite-card');
    var ct = el('p', 'plan-invite-title'), cd = el('p', 'plan-invite-body');
    card.appendChild(ct); card.appendChild(cd); inv.appendChild(card);
    var onCal = el('p', 'plan-invite-call small'); inv.appendChild(onCal);
    var acts = el('p', 'actions plan-invite-actions');
    var cal = U.button('', 'btn-primary', makeEvent);
    var open = el('a', 'btn-secondary'); open.target = '_blank'; open.rel = 'noopener';
    open.appendChild(U.icon('calendar-blank')); open.appendChild(el('span', null, 'Open in Google Calendar'));
    var copy = U.button('Copy the invitation', 'btn-secondary', function () {
      var t = ((plan.title || '').trim() || 'Untitled session') + '\n\n' + invitation();
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { said('Invitation copied.'); }, function () { said('The invitation could not be copied here.', 'problem'); });
    });
    // Cancel the event: a second press confirms, since guests are told. A
    // series is one event, so deleting it cancels every session (E1).
    var stop = U.button('', 'text-button plan-event-cancel', function () {
      var c = extra.call, what = c && c.repeat ? 'series' : 'event';
      if (!stop.armed) { stop.armed = true; stop.replaceChildren(el('span', null, c && c.repeat ? 'Cancel every session and tell guests' : 'Cancel it and tell guests')); return; }
      if (!c || !c.event) return;
      said('Canceling the ' + what + '…');
      calendarToken().then(function (t) { return CAL.cancel(t, c); }).then(function () {
        stop.armed = false; forgetCall(); paintInviteIf(); paintRunCall(); said('The ' + what + ' is canceled.');
      }, function (e) { said(e.message, 'problem'); });
    });
    acts.appendChild(cal); acts.appendChild(open); acts.appendChild(copy); acts.appendChild(stop); inv.appendChild(acts);
    v.appendChild(inv);
    function paintInvite() {
      ct.textContent = (plan.title || '').trim() || 'Untitled session'; cd.textContent = invitation();
      var c = extra.call, changed = c && c.sent !== eventKey();
      var ng = (extra.guests || []).length, who = ng === 1 ? '1 person' : ng + ' people';
      var what = repeat() || (c && c.repeat) ? 'series' : 'event';
      cal.replaceChildren(U.icon('calendar-blank'), el('span', null, c ? 'Update the ' + what + (ng ? ' and tell guests' : '')
        : ng ? 'Create the ' + what + ' and invite ' + who : 'Create a calendar ' + what));
      cal.hidden = !!c && !changed; cal.className = c ? 'btn-secondary' : 'btn-primary';
      open.hidden = !(c && c.link); if (c && c.link) open.href = c.link + (me ? (c.link.indexOf('?') < 0 ? '?' : '&') + 'authuser=' + encodeURIComponent(me) : '');
      // Cancel names what is on the calendar now: a series is canceled whole.
      stop.hidden = !(c && c.event); if (!stop.armed) stop.replaceChildren(el('span', null, c && c.repeat ? 'Cancel the series' : 'Cancel the event'));
      onCal.hidden = !c; onCal.textContent = c ? onCalLine(c) : '';
    }
    function onCalLine(c) {
      var r = CAL.repeatOf(c.repeat), at = c.start ? CAL.whenLine(c.start) : '', call = c.meet.replace('https://', '');
      if (!r) return 'On your calendar' + (at ? ', ' + at : '') + ', with its call at ' + call + '.';
      var often = r.every === 1 ? 'every week' : 'every two weeks';
      return 'On your calendar' + (at ? ' from ' + at : '') + ', ' + often + ' for ' + r.count + ' sessions, with one call at ' + call + '.';
    }
    paintInvite();
    invitePaint = paintInvite;
    // The calendar opens on the same Google account as this Drive session.
    if (!me) token({}).then(function (t) { return fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)', { headers: { Authorization: 'Bearer ' + t } }); })
      .then(function (r) { return r && r.ok ? r.json() : null; }).then(function (j) { if (j && j.user && j.user.emailAddress) { me = j.user.emailAddress; paintInvite(); } }, function () {});
    v.appendChild(notes(function () { return a.notes; }, function (val) { a.notes = val; }));
  }

  // ---- a workbook: blocks in the cohort workbook's shape (SessionPlan.blocks)
  var BLOCKS = [['text', 'Words to read'], ['free', 'An answer in words'], ['choice', 'A choice'], ['table', 'A table']];
  function tableSource(rows) { return (rows || []).map(function (r) { return r.map(function (c) { return c.fill ? '' : c.text; }).join(' | '); }).join('\n'); }
  function tableRows(src) { return String(src || '').split('\n').filter(function (l) { return l.trim(); }).map(function (l) { return l.split('|').map(function (c) { return { text: c.trim() }; }); }); }
  function workbookFields(p, box, changed) {
    p.blocks = Array.isArray(p.blocks) ? p.blocks : [];
    var list = el('ol', 'plan-blocks'); box.appendChild(list);
    function redraw() {
      list.replaceChildren();
      p.blocks.forEach(function (b, i) {
        var li = el('li', 'plan-block');
        var type = el('select'); type.setAttribute('aria-label', 'Kind of block'); BLOCKS.forEach(function (x) { var o = el('option', null, x[1]); o.value = x[0]; type.appendChild(o); });
        type.value = b.type || 'free';
        type.addEventListener('change', function () { b.type = type.value; keep(); changed(); redraw(); });
        var bh = el('div', 'plan-block-head'); bh.appendChild(type);
        var side = el('div', 'plan-part-tools');
        var up = U.button('', 'plan-icon-button', function () { p.blocks.splice(i - 1, 0, p.blocks.splice(i, 1)[0]); keep(); redraw(); });
        up.appendChild(U.icon('arrow-up')); up.setAttribute('aria-label', 'Move block ' + (i + 1) + ' up'); up.title = 'Move up'; up.disabled = i === 0;
        var rm = U.button('', 'plan-icon-button', function () { p.blocks.splice(i, 1); keep(); changed(); redraw(); });
        rm.appendChild(U.icon('trash')); rm.setAttribute('aria-label', 'Remove block ' + (i + 1)); rm.title = 'Remove';
        side.appendChild(up); side.appendChild(rm); bh.appendChild(side);
        li.appendChild(bh);
        li.appendChild(field(b.type === 'text' ? 'The words' : 'The question', text(b.text, 3000, function (v) { b.text = v; changed(); }, { long: true, rows: 2 })));
        if (b.type === 'choice') {
          li.appendChild(field('Choices, one per line', text((b.choices || []).join('\n'), 2400, function (v) { b.choices = v.split('\n').map(function (c) { return c.trim(); }).filter(Boolean); changed(); }, { long: true })));
          var lab = el('label', 'check'), cb = el('input'); cb.type = 'checkbox'; cb.checked = b.multiple === true;
          cb.addEventListener('change', function () { b.multiple = cb.checked; keep(); });
          lab.appendChild(cb); lab.appendChild(document.createTextNode(' People may pick several'));
          li.appendChild(lab);
        }
        if (b.type === 'table') {
          var src = b.src != null ? b.src : tableSource(b.rows);
          li.appendChild(field('One row per line, cells between |', text(src, 4000, function (v) { b.src = v; b.rows = tableRows(v); changed(); }, { long: true })));
        }
        list.appendChild(li);
      });
    }
    redraw();
    var add = U.button('', 'btn-secondary small plan-inline-add', function () { p.blocks.push({ type: 'free', text: '' }); keep(); changed(); redraw(); });
    add.appendChild(U.icon('plus')); add.appendChild(el('span', null, 'Add a block'));
    box.appendChild(add);
  }

  // ---- the start: no file open yet ---------------------------------------------
  function drawStart() {
    var list = $('[data-plan-files]'); list.replaceChildren();
    list.hidden = !files;
    (files || []).forEach(function (f) {
      var li = el('li'), b = el('button', 'plan-file'); b.type = 'button';
      var ic = el('span', 'plan-row-icon'); ic.appendChild(U.icon('squares-four')); b.appendChild(ic);
      var t = el('span', 'plan-row-text');
      t.appendChild(el('span', 'plan-row-title', D.title(f)));
      t.appendChild(el('span', 'plan-row-sub', D.where(f) + ', ' + new Date(f.modifiedTime).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })));
      b.appendChild(t);
      b.addEventListener('click', function () { openFile(f.id); });
      li.appendChild(b); list.appendChild(li);
    });
    if (files && !files.length) list.appendChild(U.empty('No sessions in your Drive yet'));
  }

  // ---- buttons ---------------------------------------------------------------
  $('[data-plan-title]').addEventListener('input', function (ev) { if (plan) { plan.title = ev.target.value; keep(); } });
  function create() { drive = { action: 'create', folderId: null }; fromDrive(); }
  function listMine() {
    said('Reading your Drive…');
    token().then(function (t) { return D.list(t); }).then(function (l) { files = l; said(''); drawStart(); }, function (e) { said(e.message, 'problem'); });
  }
  function pickShared(id) { token().then(function (t) { return D.pick(t, id); }).then(chosen, function (e) { said(e.message, 'problem'); }); }
  $('[data-plan-new]').addEventListener('click', function () { need({ go: 'create' }, { install: true }, create); });
  $('[data-plan-open]').addEventListener('click', function () { need({ go: 'list' }, {}, listMine); });
  // A session someone shared: by its link (Google's picker opened on that one
  // file, which works the moment it is shared), or chosen in the picker. ?pick=1
  // is the add-on's way here, since the picker is wider than Meet's panel.
  function chosen(f) {
    if (!f) return;
    if (fromAddon) return said(D.title(f) + ' is in your sessions in Human Shaped now. In the call, choose Show my Drive sessions.');
    openFile(f.id);
  }
  $('[data-plan-link]').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var id = D.idFromLink($('[data-plan-link-input]').value);
    if (!id) return said('Paste a link to a file in Google Drive', 'problem');
    need({ go: 'pick', id: id, addon: fromAddon }, {}, function () { pickShared(id); });
  });
  $('[data-plan-pick]').addEventListener('click', function () { need({ go: 'pick', addon: fromAddon }, {}, function () { pickShared(); }); });
  // drive.install puts Human Shaped in Drive's New and Open with menus for
  // this Google account.
  $('[data-plan-install]').addEventListener('click', function () { D.check().then(function () { need({ go: 'install' }, { install: true }, function () { said('Human Shaped is connected to your Google Drive.'); }); }); });
  // No link opens Meet with an add-on already running, so the file carries
  // a mark the add-on reads to list this session first. The call opens from
  // this click, before any wait.
  // Two ways in (Ben, December 3, 2026): a new call is Meet's instant meeting,
  // which joins with the camera and microphone on; a call's own address
  // opens Meet's preview first. Creating the meeting through the Meet API
  // (a Sensitive permission) waits on Google's verification.
  // Run in Zoom (ZOOM-PARITY.md 7.7): on once Zoom's listing is live
  // (HUB.zoomLaunch), or in a browser where /plan/?zoom=1 turned it on.
  try { if (/[?&]zoom=1\b/.test(location.search)) localStorage.setItem('hs-zoom-launch', '1'); } catch (e) {}
  function zoomLaunch() { try { return !!(window.HUB && window.HUB.zoomLaunch) || localStorage.getItem('hs-zoom-launch') === '1'; } catch (e) { return !!(window.HUB && window.HUB.zoomLaunch); } }
  var ZOOM_RELAY = 'https://humanshaped-zoom.benwilkoff.workers.dev/handoff/code/';
  var zoomMenu = $('#plan-zoom-menu');
  if (zoomMenu) {
    zoomMenu.addEventListener('toggle', function (ev) {
      if (ev.newState !== 'open') return;
      var r = $('[data-plan-run-zoom]').getBoundingClientRect();
      zoomMenu.style.top = Math.round(r.bottom + 8) + 'px';
      zoomMenu.style.right = Math.max(16, Math.round(window.innerWidth - r.right)) + 'px';
    });
    // Zoom's own link to open the app in a meeting (documented for a published
    // app the person has added); shown once the app's client ID is in HUB.
    var zApp = zoomMenu.querySelector('[data-plan-zoom-app]');
    if (zApp && window.HUB && window.HUB.zoomClientId) { zApp.href = 'https://marketplace.zoom.us/zoomapp/' + encodeURIComponent(window.HUB.zoomClientId) + '/context/meeting/target/launch/deeplink'; zApp.hidden = false; }
    var zForm = zoomMenu.querySelector('[data-plan-zoom-form]'), zSaid = zoomMenu.querySelector('[data-plan-zoom-said]'), zCode = zoomMenu.querySelector('[data-plan-zoom-code]');
    var zSay = function (t) { zSaid.textContent = t; };
    zForm.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var typed = zCode.value.trim();
      if (!/^[A-Za-z0-9]{3}[\s-]?[A-Za-z0-9]{3}$/.test(typed)) return zSay('The code is three letters or numbers, a dash, and three more.');
      if (!plan || !fileId) return zSay('Open a session first.');
      var rec = D.shareable(D.current({ hint: drive && drive.user }));
      if (!rec) return zSay('Reconnect to Google Drive on this page first (press Save, or reload), then send again.');
      zSay('Sending…');
      var name = ((plan.title || '').trim() || 'Untitled session') + '.humanshaped';
      fetch(ZOOM_RELAY + encodeURIComponent(typed), { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ google: { token: rec.token, expires_in: Math.round((rec.expires - Date.now()) / 1000), scope: rec.scope, email: rec.hint || '' }, file: { id: fileId, name: name } }) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'It did not go through.'); }); })
        .then(function () { zSay('Sent. Your session is opening in Zoom.'); zCode.value = ''; }, function (e) { zSay((e && e.message) || 'It did not go through.'); });
    });
  }
  var runMenu = $('#plan-run-menu');
  if (runMenu) runMenu.addEventListener('toggle', function (ev) {
    if (ev.newState !== 'open') return;
    var r = $('[data-plan-run]').getBoundingClientRect();
    runMenu.style.top = Math.round(r.bottom + 8) + 'px';
    runMenu.style.right = Math.max(16, Math.round(window.innerWidth - r.right)) + 'px';
  });
  // Making the call first (the Meet API's Sensitive permission): HUB.meetCreate,
  // on since Google verified it (December 8, 2026), or this browser's
  // 'hs-meet-create' set to 1 for testing.
  var makeCalls = !!(window.HUB && window.HUB.meetCreate);
  // The hidden test route Google's reviewers used while the permission was in
  // review; kept for a future review (their checklist: "trigger new scopes only in a staging
  // environment within your production app"): /plan/?review=meet turns it on
  // in that browser.
  try { if (/[?&]review=meet\b/.test(location.search)) localStorage.setItem('hs-meet-create', '1'); } catch (e) {}
  try { makeCalls = makeCalls || localStorage.getItem('hs-meet-create') === '1'; } catch (e) {}
  var callAfterOpen = false, eventAfterOpen = false;
  function who() { return drive && drive.email ? '?authuser=' + encodeURIComponent(drive.email) : ''; }
  var WAITING = 'Your session is waiting in the call.', waitTimer = null;
  function afterRun(ready, code) {
    clearTimeout(timer); saveNow();
    token().then(function (t) { return D.markRun(t, fileId); })
      .then(function () { said(ready ? WAITING : 'In the call, open Human Shaped from Activities, then Show my Drive sessions: this one is first, Ready to run.'); if (ready && code) watchCall(code); }, function (e) { said(e.message, 'problem'); });
  }
  // The waiting line lasts only while it is true: it goes when the call's
  // session ends or its room empties (SessionPlan.callWaiting).
  function watchCall(code) {
    clearInterval(waitTimer);
    var w = null, t0 = Date.now(), status = $('[data-plan-status]');
    waitTimer = setInterval(function () {
      if (status.textContent !== WAITING || Date.now() - t0 > 6 * 3600000) return clearInterval(waitTimer);
      fetch(ROOMS + '/room/' + code + '/ready', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (st) {
        w = window.SessionPlan.callWaiting(w, st);
        if (!w.done) return;
        clearInterval(waitTimer);
        if (status.textContent === WAITING) said('');
      }, function () {});
    }, 5000);
  }
  if (makeCalls) {
    $('[data-plan-run-new] .plan-run-sub').textContent = 'Meet lets you choose camera and microphone before you join.';
    var haveSub = $('[data-plan-run-have] .plan-run-sub'); if (haveSub) haveSub.hidden = true;
  }
  // ---- the guide: Run in Meet as one path that tells you what is next ------
  // Nothing outside Meet can open a call with Human Shaped already running
  // (research-meet-launch.md), so a small window of our own sits beside the
  // call and walks the one step only a person in the call can take
  // (Ben, December 3, 2026: "it has to just work"). When the call's code is
  // known, the session waits in that call's room, starts by itself the moment
  // Human Shaped opens, and the guide says so.
  var guideWin = null, guideTimer = null;
  // Meet's Activities button: nine dots.
  var GRID = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><g fill="currentColor">' + [5, 12, 19].map(function (y) { return [5, 12, 19].map(function (x) { return '<circle cx="' + x + '" cy="' + y + '" r="2"/>'; }).join(''); }).join('') + '</g></svg>';
  function sessionTitle() { return (plan && plan.title || '').trim() || 'Your session'; }
  // The screen split in two: Meet on the left, the guide in a strip on the
  // right, so neither covers the other (a window that floats on top sat over
  // Meet's own Activities button, measured December 3, and cannot be moved).
  var GUIDE_W = 360;
  function screenBox() {
    var sc = window.screen || {}, x = sc.availLeft || 0, y = sc.availTop || 0, w = sc.availWidth || 1280, h = sc.availHeight || 800;
    return { x: x, y: y, w: w, h: h };
  }
  function openGuide(ways) {
    try { if (guideWin && !guideWin.closed) guideWin.clearInterval(guideTimer); } catch (e) {}
    var b = screenBox();
    var w = window.open('', 'hs-guide', 'popup,width=' + GUIDE_W + ',height=' + Math.min(b.h, 560) + ',left=' + (b.x + b.w - GUIDE_W) + ',top=' + b.y);
    if (runMenu && runMenu.hidePopover) runMenu.hidePopover();
    if (!w) { said('Your browser blocked the guide window. Allow pop-ups for humanshaped.org and press Run in Meet again.', 'problem'); return null; }
    guideWin = w;
    var d = w.document;
    d.open(); d.write('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Run in Google Meet</title></head><body></body></html>'); d.close();
    [location.origin + '/assets/site.css?v=20261212p1', 'https://fonts.googleapis.com/css2?family=Commissioner:wght@300..700&display=swap'].forEach(function (h) { var l = d.createElement('link'); l.rel = 'stylesheet'; l.href = h; d.head.appendChild(l); });
    var th = document.documentElement.getAttribute('data-theme'); if (th) d.documentElement.setAttribute('data-theme', th);
    d.body.className = 'hs-guide';
    w.addEventListener('pagehide', function () { guideWin = null; });
    try { w.focus(); } catch (e) {}
    ways(d, w);
    return w;
  }
  // Meet in the rest of the screen, beside the guide.
  function openMeet(w, uri) {
    var b = screenBox();
    // Room at the foot for a Dock the browser does not always count (seen
    // December 3: it covered Meet's own Activities button).
    return w.open(uri, 'hs-meet', 'popup,width=' + Math.max(640, b.w - GUIDE_W - 8) + ',height=' + Math.max(520, b.h - 80) + ',left=' + b.x + ',top=' + b.y);
  }
  function gEl(d, tag, cls, text) { var n = d.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function guideHead(d) {
    d.body.replaceChildren();
    d.body.appendChild(gEl(d, 'p', 'hs-guide-kicker', 'Run in Google Meet'));
    d.body.appendChild(gEl(d, 'h1', 'hs-guide-title', sessionTitle()));
  }
  // Step one: the call, from a button in the guide (each click may open one window).
  function guideStart(d, w, label, go) {
    guideHead(d);
    var b = gEl(d, 'button', 'btn-primary hs-guide-go', label); b.type = 'button';
    var line = gEl(d, 'p', 'hs-guide-line'); line.setAttribute('role', 'status');
    b.addEventListener('click', function () { b.disabled = true; go(line, function () { b.disabled = false; }); });
    d.body.appendChild(b); d.body.appendChild(line);
  }
  // Step two, in the call: the one thing only a person there can do.
  function guideInCall(d, w, code) {
    guideHead(d);
    var ol = gEl(d, 'ol', 'hs-guide-steps');
    ol.appendChild(gEl(d, 'li', null, 'In Meet, press Join now.'));
    var s1 = gEl(d, 'li'); s1.appendChild(d.createTextNode('Click Activities ')); var ic = gEl(d, 'span', 'hs-guide-icon'); ic.innerHTML = GRID; s1.appendChild(ic); s1.appendChild(d.createTextNode(' at the bottom right.'));
    var s2 = gEl(d, 'li', null, 'Choose Add-ons, then Human Shaped.');
    ol.appendChild(s1); ol.appendChild(s2);
    if (!code) ol.appendChild(gEl(d, 'li', null, 'Choose Show my Drive sessions, then ' + sessionTitle() + '.'));
    d.body.appendChild(ol);
    if (code) d.body.appendChild(gEl(d, 'p', 'hs-guide-line', 'Your session starts by itself as soon as Human Shaped opens.'));
    d.body.appendChild(gEl(d, 'p', 'hs-guide-small', 'Human Shaped not in the list? Choose Browse the Marketplace there, find Human Shaped, and install it.'));
    var status = gEl(d, 'p', 'hs-guide-status'); status.setAttribute('role', 'status'); d.body.appendChild(status);
    if (!code) {
      var done = gEl(d, 'button', 'btn-secondary hs-guide-go', 'Done'); done.type = 'button';
      done.addEventListener('click', function () { w.close(); });
      d.body.appendChild(done);
      return;
    }
    status.textContent = 'Waiting for Human Shaped to open in the call…';
    var t0 = Date.now();
    // The guide's own timer: this editor sits hidden behind Meet, where the
    // browser slows a page's timers to once a minute (seen December 3).
    guideTimer = w.setInterval(function () {
      if (Date.now() - t0 > 3 * 3600000) return w.clearInterval(guideTimer);
      w.fetch(ROOMS + '/room/' + code + '/ready', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (st) {
        if (!st || !st.on) return;
        w.clearInterval(guideTimer);
        guideRunning(d, w);
      }, function () {});
    }, 2000);
  }
  function guideRunning(d, w) {
    guideHead(d);
    d.body.appendChild(gEl(d, 'p', 'hs-guide-done', 'It is running on everyone’s main stage.'));
    d.body.appendChild(gEl(d, 'p', 'hs-guide-line', 'Everyone else joins from the prompt at the top of Meet, and the Human Shaped panel walks you through each part.'));
    var c = gEl(d, 'button', 'btn-secondary hs-guide-go', 'Close'); c.type = 'button';
    c.addEventListener('click', function () { w.close(); });
    d.body.appendChild(c);
    w.setTimeout(function () { try { w.close(); } catch (e) {} }, 15000);
  }
  // The session waits in the call's room until Human Shaped opens there.
  function prepare(code) {
    clearTimeout(timer); saveNow();
    var body = JSON.stringify({ session: Merge.planOf(whole()), file: { id: fileId || '', name: sessionTitle() } });
    return fetch(ROOMS + '/room/' + code + '/ready', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body })
      .then(function (r) { if (!r.ok) throw new Error(r.status === 409 ? 'A session is already running in that call.' : 'The call could not be made ready. Try again.'); });
  }
  function codeOf(uri) { var m = /([a-z]{3}-[a-z]{4}-[a-z]{3})/.exec(String(uri || '')); return m ? m[1] : null; }
  // A call we know the code of (made here, or pasted): ready, opened, watched.
  function runKnown(w, line, uri, again) {
    var code = codeOf(uri);
    line.textContent = 'Getting your session ready…';
    return prepare(code).then(function () {
      var m = openMeet(w, uri + who());
      if (!m) { line.textContent = 'The call was blocked. Allow pop-ups for humanshaped.org, then press again.'; again(); return; }
      afterRun(true, code);
      guideInCall(w.document, w, code);
    }, function (e) { line.textContent = e.message; again(); });
  }

  // Back from granting the permission: the call is made, then the guide opens
  // from a click (a window opened without one would be blocked).
  function readyCall() {
    said('Making your call…');
    D.connect({ hint: drive && drive.user, meet: true }).then(D.newCall).then(function (uri) {
      var a = $('[data-plan-run-new]'), b = document.createElement('button');
      b.className = 'plan-run-new'; b.type = 'button';
      b.innerHTML = '<span class="plan-run-title"></span><span class="plan-run-sub"></span>';
      b.firstChild.textContent = 'Join your new call'; b.lastChild.textContent = uri.replace('https://', '');
      b.addEventListener('click', function () { openGuide(function (d, w) { guideStart(d, w, 'Join the call', function (line, again) { runKnown(w, line, uri, again); }); }); });
      a.replaceWith(b);
      if (runMenu.showPopover) runMenu.showPopover();
      said('Your call is ready.');
    }, function (e) { said(e.message, 'problem'); });
  }
  // The session's own call, from its calendar event, comes first in Run in Meet.
  function paintRunCall() {
    var b = $('[data-plan-run-call]'), c = extra.call, newSub = $('[data-plan-run-new] .plan-run-sub');
    if (!b) return;
    b.hidden = !(c && c.meet);
    if (!c || !c.meet) return;
    b.querySelector('.plan-run-sub').textContent = (c.start ? CAL.whenLine(c.start) + ' · ' : '') + c.meet.replace('https://', '');
    if (newSub) newSub.textContent = 'For a test run, or a call apart from the event.';
  }
  var runCallBtn = $('[data-plan-run-call]');
  if (runCallBtn) runCallBtn.addEventListener('click', function () {
    var c = extra.call; if (!c || !c.meet) return;
    openGuide(function (d, w) { guideStart(d, w, 'Join the call', function (line, again) { runKnown(w, line, c.meet, again); }); });
  });
  if (runMenu) runMenu.addEventListener('toggle', function (ev) { if (ev.newState === 'open') paintRunCall(); });
  $('[data-plan-run-new]').addEventListener('click', function () {
    var opt = { hint: drive && drive.user, meet: true };
    if (makeCalls && !D.connected(opt)) {
      try { if (plan && fileId) sessionStorage.setItem(UNSAVED, JSON.stringify({ id: fileId, base: base, mine: whole() })); } catch (e) {}
      said('Going to Google…');
      return D.redirect(Object.assign({ install: true }, opt), { go: 'drive', drive: { action: 'open', id: fileId, user: drive && drive.user }, then: 'call' });
    }
    var made = null;
    openGuide(function (d, w) {
      guideStart(d, w, 'Start the call', function (line, again) {
        if (!makeCalls) {
          // Until Google verifies the permission that makes calls, Meet's own new
          // call: its code is not ours to know, so the panel lists this session first.
          var m = openMeet(w, 'https://meet.google.com/new' + who());
          if (!m) { line.textContent = 'The call was blocked. Allow pop-ups for humanshaped.org, then press again.'; again(); return; }
          afterRun(false);
          guideInCall(d, w, null);
          return;
        }
        // A second press after a blocked window reuses the call already made.
        if (made) return runKnown(w, line, made, again);
        line.textContent = 'Making your call…';
        D.connect(opt).then(D.newCall).then(function (uri) { made = uri; return runKnown(w, line, uri, again); }, function (e) { line.textContent = e.message; again(); });
      });
    });
  });
  // Live presentation (research/inroom): a code and a host key made here, the
  // session posted with the key's hash only, the projector in a window to
  // drag to the screen, and the leader's controls in another. The key stays in
  // this closure and the controls' address after the # (no browser sends that
  // to a server); it is never posted, logged, or put in a query.
  var liveRoom = null, liveBusy = false, liveMenu = $('#plan-live-menu');
  function liveSay(t) { var l = liveMenu && liveMenu.querySelector('[data-plan-live-said]'); if (l) l.textContent = t; }
  function liveEnable(on) { if (liveMenu) liveMenu.querySelectorAll('[data-plan-live-controls], [data-plan-live-pair]').forEach(function (b) { b.disabled = !on; }); }
  if (liveMenu) {
    liveMenu.addEventListener('toggle', function (ev) {
      if (ev.newState !== 'open') return;
      var r = $('[data-plan-live]').getBoundingClientRect();
      liveMenu.style.top = Math.round(r.bottom + 8) + 'px';
      liveMenu.style.right = Math.max(16, Math.round(window.innerWidth - r.right)) + 'px';
    });
    liveMenu.querySelector('[data-plan-live-controls]').addEventListener('click', function () { if (liveRoom) window.open(liveRoom.controls, 'hs-room-controls'); });
    liveMenu.querySelector('[data-plan-live-projector]').addEventListener('click', function () { if (liveRoom) window.open(liveRoom.projector, 'hs-room-projector'); else runLive(); });
    liveMenu.querySelector('[data-plan-live-pair]').addEventListener('click', livePair);
    liveMenu.querySelector('[data-plan-live-pair-done]').addEventListener('click', function () { livePairEnd(); });
  }
  // Pair a phone: a short-lived connection with the room's key asks the room
  // for a token (good for 90 seconds, once), draws it as a code to scan, and
  // lets go. The key stays in this page; the token is not the key.
  var pairSock = null, pairTimer = null;
  function livePairEnd() {
    clearTimeout(pairTimer);
    if (pairSock) { try { pairSock.close(); } catch (e) {} pairSock = null; }
    var q = liveMenu.querySelector('[data-plan-live-pair-box]'), b = liveMenu.querySelector('[data-plan-live-pair]');
    q.hidden = true; b.hidden = false; liveMenu.querySelector('[data-plan-live-qr]').replaceChildren();
  }
  function liveDrawQr(box, url, label) {
    var q = window.qrcode(0, 'M'); q.addData(url); q.make();
    var n = q.getModuleCount(), d = '', NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), bg = document.createElementNS(NS, 'rect'), path = document.createElementNS(NS, 'path');
    for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) if (q.isDark(y, x)) d += 'M' + (x + 4) + ' ' + (y + 4) + 'h1v1h-1z';
    svg.setAttribute('viewBox', '0 0 ' + (n + 8) + ' ' + (n + 8)); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', label); svg.setAttribute('shape-rendering', 'crispEdges');
    bg.setAttribute('width', '100%'); bg.setAttribute('height', '100%'); bg.setAttribute('fill', '#fff');
    path.setAttribute('fill', '#000'); path.setAttribute('d', d);
    svg.appendChild(bg); svg.appendChild(path); box.replaceChildren(svg);
  }
  function livePair() {
    var R = window.RoomLib, said = liveMenu.querySelector('[data-plan-live-pair-said]');
    if (!liveRoom || !R || !window.qrcode) { said.textContent = 'Not ready yet. Try again in a moment.'; return; }
    livePairEnd(); said.textContent = 'Making a code…';
    var secret = Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(16)), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    var ws = pairSock = new WebSocket(R.socket(ROOMS, liveRoom.code));
    ws.onopen = function () { ws.send(JSON.stringify({ t: 'hello', secret: secret, name: '', role: 'panel', key: liveRoom.key })); };
    ws.onmessage = function (e) {
      var m; try { m = JSON.parse(e.data); } catch (x) { return; }
      if (m.t === 'welcome') ws.send(JSON.stringify({ t: 'pairmint' }));
      else if (m.t === 'error') { said.textContent = m.text || 'It did not work. Try again.'; livePairEnd(); }
      else if (m.t === 'pairing') {
        var url = R.pairLink(location.origin, liveRoom.code, m.token);
        liveDrawQr(liveMenu.querySelector('[data-plan-live-qr]'), url, 'A code to scan to pair a phone');
        liveMenu.querySelector('[data-plan-live-link]').textContent = url.replace(/^https?:\/\//, '');
        liveMenu.querySelector('[data-plan-live-pair]').hidden = true; liveMenu.querySelector('[data-plan-live-pair-box]').hidden = false;
        said.textContent = 'Run the controls from your phone while this screen shows the room.';
        try { ws.close(); } catch (x) {} pairSock = null;
        clearTimeout(pairTimer); pairTimer = setTimeout(livePairEnd, Math.max(0, m.until - Date.now()) + 50);
      }
    };
    ws.onerror = function () { said.textContent = 'It did not work. Try again.'; livePairEnd(); };
  }
  // Who joins the room: the code and a code to scan, drawn once the room exists.
  function liveJoinShow(short, code) {
    var R = window.RoomLib, via = short || code, box = liveMenu.querySelector('[data-plan-live-join]');
    if (!R || !window.qrcode) return;
    var url = R.link(location.origin, via);
    liveDrawQr(liveMenu.querySelector('[data-plan-live-joinqr]'), url, 'A code to scan to join the presentation');
    liveMenu.querySelector('[data-plan-live-digits]').textContent = short ? R.shortShown(short) : '';
    liveMenu.querySelector('[data-plan-live-joinlink]').textContent = url.replace(/^https?:\/\//, '');
    box.hidden = false;
  }
  function runLive() {
    if (liveRoom || liveBusy) return;
    var R = window.RoomLib;
    if (!R || !window.crypto || !crypto.subtle) return liveSay('This browser cannot run a live presentation. Try a current Chrome, Safari, or Firefox.');
    clearTimeout(timer); saveNow();
    var code = R.newRoomCode(), key = R.hostKey(), bx = screenBox();
    liveBusy = true; liveSay('Getting your live presentation ready…');
    var proj = window.open('', 'hs-room-projector', 'popup,width=' + Math.min(bx.w, 960) + ',height=' + Math.min(bx.h, 600) + ',left=' + bx.x + ',top=' + bx.y);
    if (!proj) { liveBusy = false; return liveSay('Your browser blocked the projector window. Allow pop-ups for humanshaped.org and press the audience icon again.'); }
    R.keyHash(key).then(function (h) {
      return fetch(ROOMS + '/room/' + code + '/ready', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: R.inRoomBody(Merge.planOf(whole()), { id: fileId || '', name: sessionTitle() }, h) })
        .then(function (r) { if (!r.ok) throw new Error('The room could not be made ready. Try again.'); return r.json().catch(function () { return {}; }); });
    }).then(function (ready) {
      liveRoom = { code: code, key: key, projector: R.projectorUrl(location.origin, code), controls: R.roomLink(location.origin, code) + '#lead=' + key };
      proj.location.href = liveRoom.projector;
      liveBusy = false; liveEnable(true); liveJoinShow(ready && ready.short, code);
      liveSay('Your own page to run it from this screen.');
      token().then(function (t) { return D.markRun(t, fileId); }).then(null, function () {});
    }, function (e) { try { proj.close(); } catch (x) {} liveBusy = false; liveSay((e && e.message) || 'The room could not be made ready. Try again.'); });
  }
  $('[data-plan-run-have]').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var code = codeOf(($('[data-plan-run-code]').value || '').toLowerCase());
    if (!code) return said('Paste a Meet link, like meet.google.com/abc-defg-hij', 'problem');
    openGuide(function (d, w) { guideStart(d, w, 'Join the call', function (line, again) { runKnown(w, line, 'https://meet.google.com/' + code, again); }); });
  });

  // The first time someone builds a session, a short walk around the real
  // controls shows what a session can hold and where things are (the add-on's
  // own Coach callouts; Ben, December 3, 2026). Show me around replays it.
  var TOUR = 'hs-plan-tour-1';
  function tour(force) {
    if (!window.Coach) return;
    if (!force) { try { if (localStorage.getItem(TOUR)) return; } catch (e) { return; } }
    var steps = [
      ['.plan-rows', 'Your run of show: every part of the session in order, with its minutes against the length of the call.'],
      ['.plan-add', 'Add slides, a question for everyone, a vote, an Ideas at Play model, a website, a shared board, a timer, or a workbook.'],
      ['.plan-row', 'Before the session: what people will be able to do, shown as they arrive, and the calendar invitation made from it.'],
      ['[data-plan-share]', 'Share the file to plan it together, and everyone who can edit it works with you at the same time.'],
      ['[data-plan-run]', 'Run it in any Google Meet call, where everyone joins from the call with no account.']
    ];
    var i = 0;
    function done() { window.Coach.hide(); try { localStorage.setItem(TOUR, '1'); } catch (e) {} }
    function go() {
      if (i >= steps.length) return done();
      var x = steps[i];
      window.Coach.show({ target: document.querySelector(x[0]), text: x[1], n: i + 1, of: steps.length, label: i === steps.length - 1 ? 'Start building' : 'Next', onNext: function () { i++; go(); }, onClose: done });
    }
    go();
  }
  $('[data-plan-tour]').addEventListener('click', function () { tour(true); });
  $('[data-plan-title]').addEventListener('input', function (ev) { var a = $('[data-plan-about-title]'); if (a && a !== ev.target) a.value = ev.target.value; if (invitePaint) invitePaint(); });

  // A file from Drive (or a reload of one) goes straight to Google and back
  // when this tab has no access yet; the return carries on where it was.
  $('[data-plan-drive-go]').addEventListener('click', function () { need({ go: 'drive', drive: drive }, { install: true }, function () { $('[data-plan-drive]').hidden = true; fromDrive(); }); });
  var land = D.landed();
  if (land && land.error) said(land.error, 'problem');
  var go = land && !land.error && land.state || {};
  // Back from Google on Drive for Zoom's account (assets/zoom-connect.js): hand
  // the token to the pairing the Zoom panel made, once, and say so. Nothing of
  // the plan page loads for this.
  if (go.go === 'zoomconnect' && /^[A-Za-z0-9_-]{20,24}$/.test(go.p || '')) {
    var zrec = D.shareable(D.current());
    var zmain = document.querySelector('[data-plan]') || document.body;
    var zline = function (t, h) { document.body.innerHTML = '<main class="plan-main" style="padding:3rem 1.5rem;max-width:34rem;margin:0 auto"><h1>' + (h || 'Drive for Zoom') + '</h1><p>' + t + '</p></main>'; };
    if (!zrec) { zline('Google gave more than Drive, so nothing was sent. Go back to Zoom and try again.'); }
    else {
      zline('Handing your Drive to Zoom…');
      // Whose Drive, so next time Google needs no chooser: Drive's own answer.
      fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)', { headers: { Authorization: 'Bearer ' + zrec.token } })
        .then(function (r) { return r.json(); }).then(function (j) { return (j && j.user && j.user.emailAddress) || ''; }, function () { return ''; })
        .then(function (who) { zrec.hint = zrec.hint || who; return fetch('https://humanshaped-zoom.benwilkoff.workers.dev/handoff/' + go.p, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ google: { token: zrec.token, expires_in: Math.round((zrec.expires - Date.now()) / 1000), scope: zrec.scope, email: zrec.hint || '' } }) }); })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'The hand-off did not go through.'); }); })
        .then(function () { try { if (zrec.hint) localStorage.setItem('hs-zoom-hint', zrec.hint); } catch (e) {} zline('Drive is connected. Go back to Zoom; you can close this page.', 'Done'); },
          function (e) { zline((e && e.message) || 'The hand-off did not go through. Go back to Zoom and try again.'); });
    }
    return;
  }
  if (go.go === 'drive' && go.drive) drive = go.drive;
  if (go.then === 'call') callAfterOpen = true;
  if (go.then === 'event') eventAfterOpen = true;
  if (go.addon) fromAddon = true;
  if (drive) {
    // Straight into the session: the page with a button shows only when the
    // trip to Google came back with a problem (Ben, December 3, 2026).
    $('[data-plan-start]').hidden = true;
    $('[data-plan-drive-go]').textContent = drive.action === 'create' ? 'Make the session in your Drive' : 'Open the session';
    if (D.connected({ hint: drive.user, install: true })) fromDrive();
    else if (!(land && land.error)) { said('Going to Google…'); D.redirect({ hint: drive.user, install: true }, { go: 'drive', drive: drive }); }
    else $('[data-plan-drive]').hidden = false;
  } else {
    draw();
    if (go.go === 'create') create();
    else if (go.go === 'list') listMine();
    else if (go.go === 'pick') pickShared(go.id);
    else if (go.go === 'install') said('Human Shaped is connected to your Google Drive.');
  }
})();
