// Plan a session (/plan/; PAGES.md): anyone with a Google account makes a
// whole session as a file in their own Drive, and runs it in any Meet call
// with Human Shaped, with no cohort and no account here (Ben, November 28,
// 2026: "use the add-on without a GitHub account or any other dependencies";
// Drive storage approved the same day). One session is slides, questions,
// Ideas at Play models, websites, cards, and clocks (SessionPlan), saved
// through MyDrive. Until it is saved, the draft stays in this browser.
(function () {
  var root = document.querySelector('[data-plan]');
  if (!root || !window.SessionPlan || !window.MyDrive || !window.UI) return;
  var P = window.SessionPlan, D = window.MyDrive, U = window.UI, el = U.el;
  var DRAFT = 'hs-plan-draft';
  var KINDS = [['talk', 'Slides'], ['question', 'Question'], ['model', 'Model'], ['site', 'Website'], ['card', 'Card'], ['clock', 'Clock'], ['workbook', 'Workbook']];
  var NAME = {}; KINDS.forEach(function (k) { NAME[k[0]] = k[1]; });
  var ASKS = [['choice', 'One choice'], ['multi', 'Several choices'], ['scale', 'A scale'], ['words', 'A few words'], ['short', 'In their own words'], ['rank', 'Put in order']];
  var plan = null, open = null, studio = null, fileId = null, files = null;
  // Opened from Google Drive (New > Human Shaped Session, or a session file
  // opened with Human Shaped): Drive sends ?state= with the folder to make
  // the file in, or the file to open (research/drive-content-type/PLAN.md).
  // Afterwards the address carries ?file=, so a reload reopens it. Such a
  // file saves itself a few seconds after each change, unfinished parts
  // included; whatever runs it keeps only the parts that can run.
  var drive = null, timer = null, saving = null, again = false, quiet = false, last = null;
  // Someone else may save the same file (Drive sharing): `base` is the
  // session as this page last read or saved it and `known` Drive's contents
  // revision then; a save finding a newer revision merges (SessionMerge) first.
  var base = null, known = null, Merge = window.SessionMerge;
  // Live, through the session relay (SessionLive): everyone with the file
  // open sees each change as it is made and who is in which part; the first
  // to arrive (the keeper) saves to Drive for everyone. Without the relay,
  // each editor saves with merges as above.
  var Live = window.SessionLive, live = null, keeper = true, me = null, here = [], sent = null, sendTimer = null, lastWhere;
  function ensureIds() { var seen = {}; plan.parts.forEach(function (p) { if (!p.id || seen[p.id]) p.id = 'p' + Math.random().toString(36).slice(2, 10); seen[p.id] = true; }); }
  try {
    var q = new URLSearchParams(location.search), st = q.get('state');
    if (st) { var j = JSON.parse(st); drive = { action: j.action === 'create' ? 'create' : 'open', folderId: j.folderId || null, id: (j.ids || [])[0] || null, user: j.userId || null }; }
    else if (q.get('file')) drive = { action: 'open', id: q.get('file') };
    if (drive && drive.action === 'open' && !/^[\w-]{10,}$/.test(drive.id || '')) drive = null;
  } catch (e) { drive = null; }

  function $(s) { return root.querySelector(s); }
  function keep() {
    if (drive) { if (!quiet) { broadcast(); autosave(); } return; }
    try { localStorage.setItem(DRAFT, JSON.stringify({ plan: plan, fileId: fileId })); } catch (e) {}
  }
  function loose(parts) { return (Array.isArray(parts) ? parts : []).filter(function (p) { return p && NAME[p.kind]; }).slice(0, 60); }
  function whole() {
    quiet = true; try { if (studio && studio.flush) studio.flush(); } finally { quiet = false; }
    ensureIds();
    return { kind: P.KIND, version: 1, title: (plan.title || '').trim().slice(0, 120) || 'Untitled session', parts: plan.parts.map(function (p) { return Object.assign({}, p, { title: p.title || NAME[p.kind] }); }) };
  }
  function autosave() {
    if (!plan || !fileId) return;
    if (live && live.up() && !keeper) return;
    clearTimeout(timer);
    timer = setTimeout(saveNow, 3000);
  }
  function saveNow() {
    if (saving) { again = true; return; }
    var s = whole(), json = JSON.stringify(s), note = '';
    if (json === last) return;
    said('Saving…');
    saving = D.connect({ hint: drive.user }).then(function (token) {
      return D.meta(token, fileId).then(function (m) {
        if (!Merge || known == null || m.headRevisionId === known) return token;
        return D.open(token, fileId).then(function (theirs) {
          known = m.headRevisionId;
          if (JSON.stringify(theirs) === JSON.stringify(base)) return token;
          var r = Merge.merge(base, whole(), theirs), u = m.lastModifyingUser || {};
          note = (u.me || !u.displayName ? 'This session was saved in another window too, and those changes are in.' : u.displayName + ' saved too, and their changes are in.') +
            (r.both.length ? ' Where you both changed ' + r.both.join(', ') + ', yours was kept.' : '');
          plan.title = r.session.title === 'Untitled session' ? '' : r.session.title; plan.parts = loose(r.session.parts);
          draw();
          s = whole(); json = JSON.stringify(s);
          return token;
        });
      }).then(function (token) { return D.save(token, s, fileId).then(function () { return D.meta(token, fileId); }); });
    })
      .then(function (m) { known = m.headRevisionId; base = s; last = json; said(note || 'Saved in your Drive'); if (live) live.saved(known); }, function (e) { said(e.message, 'problem'); })
      .then(function () { saving = null; if (again) { again = false; saveNow(); } });
  }
  function fromDrive() {
    said(drive.action === 'create' ? 'Making the session in your Drive…' : 'Opening…');
    D.connect({ hint: drive.user, install: true }).then(function (token) {
      if (drive.action === 'create') {
        var fresh = { title: '', parts: [] };
        return D.save(token, { kind: P.KIND, version: 1, title: 'Untitled session', parts: [] }, null, drive.folderId).then(function (id) {
          return D.meta(token, id).then(function (m) { return { id: id, plan: fresh, version: m.headRevisionId }; });
        });
      }
      return Promise.all([D.open(token, drive.id), D.meta(token, drive.id)]).then(function (x) { var s = x[0]; return { id: drive.id, version: x[1].headRevisionId, plan: { title: s.title === 'Untitled session' ? '' : s.title || '', parts: loose(s.parts) } }; });
    }).then(function (r) {
      plan = r.plan; fileId = r.id; open = null; drive.action = 'open'; drive.id = r.id; base = whole(); last = JSON.stringify(base); known = r.version;
      try { history.replaceState(null, '', location.pathname + '?file=' + encodeURIComponent(r.id)); } catch (e) {}
      said(''); draw();
      if (!plan.title) $('[data-plan-title]').focus();
      goLive();
      // Which Google account holds the file, so Run in Meet opens the call in
      // that account (someone with several would otherwise land in their
      // browser's first one, whose Drive does not have this session).
      D.connect({ hint: drive.user }).then(function (token) {
        return fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)', { headers: { Authorization: 'Bearer ' + token } }).then(function (x) { return x.json(); });
      }).then(function (a) { drive.email = a && a.user && a.user.emailAddress || null; }, function () {});
    }, function (e) { said(e.message, 'problem'); });
  }

  // ---- live ------------------------------------------------------------------
  function goLive() {
    if (!Live || live || !window.crypto || !crypto.subtle) return;
    D.connect({ hint: drive.user }).then(function (token) {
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
          onState: function (st) { if (!st || !Array.isArray(st.parts)) return; plan.title = st.title === 'Untitled session' ? '' : st.title || ''; plan.parts = loose(st.parts); sent = whole(); refresh(null); },
          onEdit: apply,
          onSaved: function (rev) { known = rev; base = whole(); last = JSON.stringify(base); }
        });
      });
    }).catch(function () { live = null; });
  }
  // What changed since the last send, as the smallest whole pieces: the
  // name, one part, or the list of parts when parts came, went, or moved.
  function broadcast() {
    if (!live || !live.up()) return;
    clearTimeout(sendTimer);
    sendTimer = setTimeout(function () {
      var s = whole(), was = sent || { parts: [] }; sent = s;
      if (s.title !== was.title) live.send({ k: 'title', v: s.title });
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
    } else if (m.k === 'parts' && Array.isArray(m.v)) {
      plan.parts = loose(m.v); refresh(null);
    } else if (m.k === 'part' && m.v && m.v.id && NAME[m.v.kind]) {
      var p = plan.parts.filter(function (x) { return x.id === m.v.id; })[0];
      if (!p) { plan.parts.push(m.v); refresh(null); }
      else {
        // In place, so the open part's fields keep pointing at it.
        Object.keys(p).forEach(function (k) { if (!(k in m.v)) delete p[k]; });
        Object.assign(p, m.v);
        refresh(p.id);
      }
    } else return;
    sent = whole();
    if (keeper) autosave();
  }
  // Redraw after someone else's change, keeping the cursor where it was. A
  // change to a part that is not open only renames its row.
  function refresh(partId) {
    var i = plan.parts.findIndex(function (x) { return x.id === partId; });
    if (partId && i >= 0 && open !== i) {
      var rows = root.querySelectorAll('.plan-part-title');
      if (rows[i]) rows[i].textContent = plan.parts[i].title || NAME[plan.parts[i].kind];
      return;
    }
    var fields = Array.prototype.slice.call(root.querySelectorAll('input, textarea, select'));
    var at = fields.indexOf(document.activeElement), a = document.activeElement, sel = null;
    try { if (a && a.selectionStart != null) sel = [a.selectionStart, a.selectionEnd]; } catch (e) {}
    if (open != null && open >= plan.parts.length) open = null;
    draw();
    if (at >= 0) {
      var now = root.querySelectorAll('input, textarea, select')[at];
      if (now) { now.focus(); try { if (sel) now.setSelectionRange(sel[0], sel[1]); } catch (e) {} }
    }
  }
  function tellWhere() {
    if (!live) return;
    var id = open != null && plan && plan.parts[open] ? plan.parts[open].id : null;
    if (id !== lastWhere) { lastWhere = id; live.where(id); }
  }
  // Who else has the file open, and where: on the line under the name and
  // on the row of the part each is in.
  function drawHere() {
    var line = $('[data-plan-here]'); if (!line) return;
    var others = here.filter(function (p) { return p.id !== me; });
    line.replaceChildren(); line.hidden = !others.length;
    if (others.length) line.appendChild(el('span', 'ui-edit-label', 'Here now'));
    others.forEach(function (p) { line.appendChild(el('span', 'plan-here-person', p.name)); });
    root.querySelectorAll('[data-plan-who]').forEach(function (x) { x.remove(); });
    var rows = root.querySelectorAll('.plan-part-name');
    plan && plan.parts.forEach(function (part, i) {
      var who = others.filter(function (p) { return p.part === part.id; }).map(function (p) { return p.name; });
      if (who.length && rows[i]) { var w = el('span', 'plan-part-who', who.join(', ')); w.setAttribute('data-plan-who', ''); rows[i].appendChild(w); }
    });
  }

  function said(t, tone) { U.say($('[data-plan-status]'), t, tone); }

  function field(label, input) { var l = el('label', 'plan-field'); l.appendChild(el('span', 'ui-edit-label', label)); l.appendChild(input); return l; }
  function text(value, max, on, long) {
    var t = el(long ? 'textarea' : 'input'); if (long) t.rows = 3; t.maxLength = max; t.value = value || '';
    t.addEventListener('input', function () { on(t.value); keep(); });
    return t;
  }

  // ---- one part's fields, by kind ------------------------------------------
  function partFields(p, box) {
    if (p.kind === 'talk') {
      // A picture goes to the host's Drive, and Google's window opens only
      // from a click, never from choosing a file (found November 28).
      if (!D.connected()) {
        var row = el('p', 'plan-connect');
        var cb = U.button('Connect your Drive to add pictures', 'btn-secondary small', function () {
          D.connect().then(function () { row.remove(); }, function (e) { said(e.message, 'problem'); });
        });
        row.appendChild(cb); box.appendChild(row);
      }
      var deck = el('div', 'plan-deck'); box.appendChild(deck);
      if (window.SlideStudio) {
        studio = window.SlideStudio.mount(deck, {
          text: p.slides || '# A title\n\n- What you will say',
          onChange: function (t) { p.slides = t; keep(); },
          upload: function (file) {
            if (!D.connected()) return Promise.reject(new Error('Press Connect your Drive to add pictures first.'));
            return D.connect().then(function (token) { return D.picture(token, file, file.name); });
          }
        });
        if (!p.slides) p.slides = '# A title\n\n- What you will say';
      }
      return;
    }
    if (p.kind === 'question') {
      box.appendChild(field('The question', text(p.prompt, 500, function (v) { p.prompt = v; }, true)));
      var how = el('select'); ASKS.forEach(function (a) { var o = el('option', null, a[1]); o.value = a[0]; how.appendChild(o); });
      how.value = p.ask || 'short';
      box.appendChild(field('How people answer', how));
      var mount = el('div'); box.appendChild(mount);
      var rows = U.editRows(mount, { fields: [{ key: 'c', label: 'Choice', max: 120 }], rows: (p.choices || []).map(function (c) { return { c: c }; }), add: 'Add a choice', most: 8 });
      function sync() { p.choices = rows.get().map(function (r) { return r.c || ''; }); keep(); }
      mount.addEventListener('input', sync);
      mount.addEventListener('click', function () { setTimeout(sync); });
      function fit() { mount.hidden = ['choice', 'multi', 'rank'].indexOf(how.value) < 0; }
      how.addEventListener('change', function () { p.ask = how.value; fit(); keep(); });
      fit();
      return;
    }
    if (p.kind === 'model') {
      var chosen = el('p', 'small plan-chosen');
      function show() { chosen.textContent = p.url ? 'Chosen: ' + (p.title || 'a model') + (p.together ? ', one everyone shares' : ', a copy for each person') : 'Choose a model below.'; }
      show(); box.appendChild(chosen);
      var pick = el('div'); box.appendChild(pick);
      if (window.ModelPicker) window.ModelPicker.mount(pick, { send: function (m) { p.url = m.url; p.title = m.name; p.together = m.together === true; show(); keep(); draw(); } });
      return;
    }
    if (p.kind === 'site') { var u = text(p.url, 2000, function (v) { p.url = v.trim(); }); u.type = 'url'; u.placeholder = 'https://'; box.appendChild(field('Its address', u)); return; }
    if (p.kind === 'card') { box.appendChild(field('Words on every stage', text(p.body, 400, function (v) { p.body = v; }, true))); return; }
    if (p.kind === 'workbook') return workbookFields(p, box);
    if (p.kind === 'clock') {
      var m = el('input'); m.type = 'number'; m.min = 1; m.max = 120; m.value = p.minutes || 5;
      m.addEventListener('input', function () { p.minutes = Number(m.value); keep(); });
      box.appendChild(field('Minutes', m));
    }
  }

  // ---- a workbook: blocks in the cohort workbook's shape (SessionPlan.blocks)
  var BLOCKS = [['text', 'Words to read'], ['free', 'An answer in words'], ['choice', 'A choice'], ['table', 'A table']];
  function tableSource(rows) { return (rows || []).map(function (r) { return r.map(function (c) { return c.fill ? '' : c.text; }).join(' | '); }).join('\n'); }
  function tableRows(src) { return String(src || '').split('\n').filter(function (l) { return l.trim(); }).map(function (l) { return l.split('|').map(function (c) { return { text: c.trim() }; }); }); }
  function workbookFields(p, box) {
    p.blocks = Array.isArray(p.blocks) ? p.blocks : [];
    var list = el('ol', 'plan-blocks'); box.appendChild(list);
    function redraw() {
      list.replaceChildren();
      p.blocks.forEach(function (b, i) {
        var li = el('li', 'plan-block');
        var type = el('select'); BLOCKS.forEach(function (x) { var o = el('option', null, x[1]); o.value = x[0]; type.appendChild(o); });
        type.value = b.type || 'free';
        type.addEventListener('change', function () { b.type = type.value; keep(); redraw(); });
        var head = el('div', 'plan-block-head'); head.appendChild(type);
        var side = el('div', 'ui-edit-side plan-moves');
        var up = U.button('', 'ui-edit-button', function () { p.blocks.splice(i - 1, 0, p.blocks.splice(i, 1)[0]); keep(); redraw(); });
        up.appendChild(U.icon('arrow-up')); up.setAttribute('aria-label', 'Move block ' + (i + 1) + ' up'); up.disabled = i === 0;
        var rm = U.button('', 'ui-edit-button', function () { p.blocks.splice(i, 1); keep(); redraw(); });
        rm.appendChild(U.icon('trash')); rm.setAttribute('aria-label', 'Remove block ' + (i + 1));
        side.appendChild(up); side.appendChild(rm); head.appendChild(side);
        li.appendChild(head);
        li.appendChild(field(b.type === 'text' ? 'The words' : 'The question', text(b.text, 3000, function (v) { b.text = v; }, true)));
        if (b.type === 'choice') {
          li.appendChild(field('The choices, one per line', text((b.choices || []).join('\n'), 2400, function (v) { b.choices = v.split('\n').map(function (c) { return c.trim(); }).filter(Boolean); }, true)));
          var lab = el('label', 'check'), cb = el('input'); cb.type = 'checkbox'; cb.checked = b.multiple === true;
          cb.addEventListener('change', function () { b.multiple = cb.checked; keep(); });
          lab.appendChild(cb); lab.appendChild(document.createTextNode(' People may pick several'));
          li.appendChild(lab);
        }
        if (b.type === 'table') {
          var src = b.src != null ? b.src : tableSource(b.rows);
          li.appendChild(field('One row per line, cells between |; an empty cell is filled in', text(src, 4000, function (v) { b.src = v; b.rows = tableRows(v); }, true)));
        }
        list.appendChild(li);
      });
    }
    redraw();
    box.appendChild(U.button('Add a block', 'btn-secondary small', function () { p.blocks.push({ type: 'free', text: '' }); keep(); redraw(); }));
  }

  // ---- the plan ------------------------------------------------------------
  function draw() {
    if (studio && studio.flush) studio.flush();
    studio = null;
    $('[data-plan-drive]').hidden = !(drive && !plan);
    $('[data-plan-start]').hidden = !!plan || !!drive;
    $('[data-plan-edit]').hidden = !plan;
    $('[data-plan-save]').hidden = !!drive;
    $('[data-plan-run]').hidden = !(drive && fileId);
    if (!plan) return drawStart();
    var t = $('[data-plan-title]'); if (document.activeElement !== t) t.value = plan.title || '';
    var list = $('[data-plan-parts]'); list.replaceChildren();
    if (!plan.parts.length) list.appendChild(U.empty('No parts yet'));
    plan.parts.forEach(function (p, i) {
      var li = el('li', 'plan-part' + (open === i ? ' is-open' : ''));
      var head = el('div', 'plan-part-head');
      var b = el('button', 'plan-part-name'); b.type = 'button'; b.setAttribute('aria-expanded', String(open === i));
      b.appendChild(el('span', 'plan-part-kind', NAME[p.kind]));
      b.appendChild(el('span', 'plan-part-title', p.title || NAME[p.kind]));
      b.addEventListener('click', function () { open = open === i ? null : i; draw(); });
      head.appendChild(b);
      var side = el('div', 'ui-edit-side plan-moves');
      var up = U.button('', 'ui-edit-button', function () { plan.parts.splice(i - 1, 0, plan.parts.splice(i, 1)[0]); open = open === i ? i - 1 : open; keep(); draw(); });
      up.appendChild(U.icon('arrow-up')); up.setAttribute('aria-label', 'Move ' + (p.title || NAME[p.kind]) + ' up'); up.disabled = i === 0;
      var rm = U.button('', 'ui-edit-button', function () { plan.parts.splice(i, 1); open = null; keep(); draw(); });
      rm.appendChild(U.icon('trash')); rm.setAttribute('aria-label', 'Remove ' + (p.title || NAME[p.kind]));
      side.appendChild(up); side.appendChild(rm); head.appendChild(side);
      li.appendChild(head);
      if (open === i) {
        var box = el('div', 'plan-part-body');
        if (p.kind !== 'model') box.appendChild(field('Its name in the plan', text(p.title, 120, function (v) { p.title = v; li.querySelector('.plan-part-title').textContent = v || NAME[p.kind]; })));
        partFields(p, box);
        li.appendChild(box);
      }
      list.appendChild(li);
    });
    if (live) { drawHere(); tellWhere(); }
  }

  function drawStart() {
    var list = $('[data-plan-files]'); list.replaceChildren();
    list.hidden = !files;
    (files || []).forEach(function (f) {
      var li = el('li'), b = el('button', 'plan-file'); b.type = 'button';
      b.appendChild(el('span', 'plan-file-name', f.name.replace(/\.json$/, '')));
      b.appendChild(el('span', 'plan-file-when', new Date(f.modifiedTime).toLocaleDateString()));
      b.addEventListener('click', function () {
        said('Opening…');
        D.connect().then(function (token) { return D.open(token, f.id); }).then(function (s) {
          plan = { title: s.title || '', parts: P.clean(s.parts) }; fileId = f.id; open = null; keep(); said(''); draw();
        }, function (e) { said(e.message, 'problem'); });
      });
      li.appendChild(b); list.appendChild(li);
    });
    if (files && !files.length) list.appendChild(el('li', 'small', 'No sessions in your Drive yet.'));
  }

  // ---- buttons ---------------------------------------------------------------
  $('[data-plan-new]').addEventListener('click', function () { plan = { title: '', parts: [] }; fileId = null; open = null; keep(); draw(); $('[data-plan-title]').focus(); });
  $('[data-plan-open]').addEventListener('click', function () {
    said('Reading your Drive…');
    D.connect().then(function (token) { return D.list(token); }).then(function (l) { files = l; said(''); draw(); }, function (e) { said(e.message, 'problem'); });
  });
  $('[data-plan-title]').addEventListener('input', function (ev) { plan.title = ev.target.value; keep(); });
  $('[data-plan-drive-go]').addEventListener('click', fromDrive);
  // No link opens Meet with an add-on already running, so the file carries
  // a mark the add-on reads to list this session first (PLAN.md, "From the
  // file to a call"). The call opens from this click, before any wait.
  $('[data-plan-run]').addEventListener('click', function () {
    window.open('https://meet.google.com/new' + (drive.email ? '?authuser=' + encodeURIComponent(drive.email) : ''), '_blank');
    clearTimeout(timer); saveNow();
    D.connect({ hint: drive.user }).then(function (token) { return D.markRun(token, fileId); })
      .then(function () { said('In the call, open Human Shaped from Activities, then Show my Drive sessions: this one is first, Ready to run.'); }, function (e) { said(e.message, 'problem'); });
  });
  // A session someone shared: chosen once in Google's picker, it opens here
  // like a file opened from Drive (and is in the add-on's list from then on).
  // ?pick=1 is the add-on's way here, since the picker is wider than Meet's panel.
  function chosen(f) {
    if (!f) return;
    if (/[?&]pick=1/.test(location.search)) return said(D.title(f) + ' is in your sessions in Human Shaped now. In the call, choose Show my Drive sessions.');
    drive = { action: 'open', id: f.id }; fromDrive();
  }
  $('[data-plan-link]').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var id = D.idFromLink($('[data-plan-link-input]').value);
    if (!id) return said('That is not a Google Drive link to a file.', 'problem');
    D.connect().then(function (token) { return D.pick(token, id); }).then(chosen, function (e) { said(e.message, 'problem'); });
  });
  $('[data-plan-pick]').addEventListener('click', function () {
    D.connect().then(function (token) { return D.pick(token); }).then(function (f) {
      if (!f) return;
      if (/[?&]pick=1/.test(location.search)) return said(D.title(f) + ' is in your sessions in Human Shaped now. In the call, choose Show my Drive sessions.');
      drive = { action: 'open', id: f.id }; fromDrive();
    }, function (e) { said(e.message, 'problem'); });
  });
  // drive.install puts Human Shaped in Drive's New and Open with menus for
  // this Google account (research/drive-content-type/PLAN.md).
  $('[data-plan-install]').addEventListener('click', function () {
    D.connect({ install: true }).then(function () { said("Added. In Google Drive on a computer: New, More, Human Shaped Session."); }, function (e) { said(e.message, 'problem'); });
  });
  var adds = $('[data-plan-add]');
  KINDS.forEach(function (k) {
    adds.appendChild(U.button(k[1], 'btn-secondary small', function () {
      plan.parts.push({ kind: k[0], title: '' }); open = plan.parts.length - 1; keep(); draw();
    }));
  });
  $('[data-plan-save]').addEventListener('click', function () {
    if (studio && studio.flush) studio.flush();
    var parts = plan.parts.map(function (p) { return Object.assign({}, p, { title: p.title || NAME[p.kind] }); });
    var ready = P.clean(parts);
    if (!(plan.title || '').trim()) { $('[data-plan-title]').focus(); return said('Give the session a name first.', 'problem'); }
    var short = parts.filter(function (p) { return p.kind === 'workbook' && P.blocks(p.blocks).length < (p.blocks || []).length; });
    if (short.length) return said('Finish every block in ' + short.map(function (p) { return p.title || NAME[p.kind]; }).join(', ') + ': each needs its words, a choice needs two choices, and a table needs a row.', 'problem');
    if (ready.length < parts.length) {
      var gaps = parts.filter(function (p) { return !P.clean([p]).length; }).map(function (p) { return p.title || NAME[p.kind]; });
      return said('Finish these first: ' + gaps.join(', ') + '.', 'problem');
    }
    said('Saving to your Drive…');
    var file = P.session(plan.title, ready);
    D.connect().then(function (token) {
      return D.save(token, file, fileId).catch(function (e) { if (fileId) return D.save(token, file); throw e; });
    }).then(function (id) { fileId = id; keep(); said('Saved in your Drive. Open it from Slides in Human Shaped in any Meet call.'); }, function (e) { said(e.message, 'problem'); });
  });
  $('[data-plan-close]').addEventListener('click', function () {
    if (studio && studio.flush) studio.flush();
    if (live) { live.close(); live = null; here = []; }
    if (drive) { clearTimeout(timer); if (fileId) saveNow(); drive = null; try { history.replaceState(null, '', location.pathname); } catch (e) {} }
    plan = null; fileId = null; open = null; files = null;
    try { localStorage.removeItem(DRAFT); } catch (e) {}
    said(''); draw();
  });

  if (drive) $('[data-plan-drive-go]').textContent = drive.action === 'create' ? 'Make the session in your Drive' : 'Open the session';
  else try { var d = JSON.parse(localStorage.getItem(DRAFT) || 'null'); if (d && d.plan && Array.isArray(d.plan.parts)) { plan = d.plan; fileId = d.fileId || null; } } catch (e) {}
  draw();
})();
