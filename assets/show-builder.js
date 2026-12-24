// The class builder (research/notes/run-of-show-design.md, milestone R2):
// each session's run of show on /teach/, as scenes in order, made from
// the five-part hour or copied from last week, and edited, reordered,
// previewed, or removed here before the session runs in Meet. The rules
// are in ShowLib (show-lib.js) and in the database (migration
// 20261004050000), which also keeps students from editing and keeps the
// teacher's notes for a scene from anyone but the cohort's teachers.
// Words by Claude, awaiting Ben's review.
(function () {
  var S = window.ShowLib;
  // A question scene is written with the question bank's own fields
  // (R4, question-view.js), when the page has them.
  var QV = window.QuestionView, LL = window.LiveLib;

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function button(text, cls, onClick) {
    var b = el('button', cls || 'btn-secondary', text);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }
  // Each kind of part is named as Build a session names it (ShowLib.KINDS).
  function plain(k) { return (S.kind(k) || {}).name || k; }
  function paragraphs(text) {
    return String(text || '').split(/\n{2,}/).map(function (x) { return x.trim(); }).filter(Boolean).map(function (x) { return el('p', 'scene-body', x); });
  }

  function clock(minutes) {
    var h = Math.floor(minutes / 60), m = minutes % 60;
    return h + ':' + (m < 10 ? '0' : '') + m;
  }

  // opts: { db, cohort, session, sessions, agenda, turn }
  // `agenda` is CohortLib.agenda(cohort.session_minutes), `turn` LiveLib.TURN.
  function mount(box, opts) {
    var db = opts.db, cohort = opts.cohort, session = opts.session, readOnly = !!opts.readOnly;
    var scenes = [], notes = {}, decks = {}, withScenes = [], busy = false, dragId = null, bank = [], kinds = false;
    var part = opts.part || null, studio = null;
    var status = el('p', 'small'); status.setAttribute('role', 'status');
    var fit = el('p', 'plan-fit run-fit');
    var heading = el('div', 'run-head');
    heading.appendChild(el('h2', null, 'Run of show'));
    heading.appendChild(fit);
    var hour = el('div', 'plan-hour');
    var list = el('ol', 'run-rows');
    list.classList.toggle('is-read-only', readOnly);
    list.setAttribute('aria-label', 'Plan for ' + (window.CohortLib ? window.CohortLib.sessionName(session.number, cohort) : 'Week ' + session.number));
    var start = el('div', 'actions');
    var page = el('div', 'part-page');
    box.replaceChildren(heading, hour, list, start, page, status);

    function say(text) { status.textContent = text || ''; }

    function load() {
      return Promise.all([
        db.from('scenes').select('*').eq('session_id', session.id).order('position'),
        db.from('scene_notes').select('scene_id, body').eq('cohort_id', cohort.id),
        db.from('scene_decks').select('scene_id, body').eq('cohort_id', cohort.id),
        db.from('scenes').select('session_id').eq('cohort_id', cohort.id),
        // The teacher's own questions and this cohort's (R4); before the
        // database has the bank, a question is written here as before.
        db.from('questions').select('id, cohort_id, kind, prompt, choices, points, updated_at').order('updated_at', { ascending: false }),
        QV ? QV.ready(db) : Promise.resolve(false)
      ]).then(function (res) {
        // Before the database has the run of show, the builder stays away.
        if (res[0].error) { box.hidden = true; return; }
        box.hidden = false;
        scenes = res[0].data;
        notes = {};
        (res[1].data || []).forEach(function (n) { notes[n.scene_id] = n.body; });
        decks = {};
        (res[2].data || []).forEach(function (n) { decks[n.scene_id] = n.body; });
        withScenes = (res[3].data || []).map(function (r) { return r.session_id; });
        bank = res[4].error ? [] : (res[4].data || []).filter(function (q) { return !q.cohort_id || q.cohort_id === cohort.id; });
        kinds = res[5];
        draw();
        // The board's pictures wait for what their slides show from GitHub.
        if (window.GitHubBlock) window.GitHubBlock.preload(db, cohort.id, scenes.map(function (x) { return x.slides || ''; }).join('\n')).then(function (got) { if (got && !part) draw(); });
      });
    }

    function draw() {
      var here = part ? scenes.filter(function (x) { return x.id === part; })[0] : null;
      [heading, hour, list, start].forEach(function (n) { n.hidden = !!here; });
      page.hidden = !here;
      if (here) return drawPart(here, scenes.indexOf(here));
      page.replaceChildren();
      studio = null;
      drawBoard();
    }

    function drawBoard() {
      list.replaceChildren();
      start.replaceChildren();
      hour.replaceChildren();
      var len = cohort.session_minutes, planned = S.total(scenes);
      fit.textContent = scenes.length ? (len ? planned + ' of ' + len + ' min' : planned + ' min') : '';
      fit.classList.toggle('is-over', !!(len && planned > len));
      heading.hidden = !scenes.length;
      var at = S.startTimes(scenes);
      scenes.forEach(function (s, i) {
        var seg = el('a', 'plan-seg fam-' + family(s.kind));
        seg.href = opts.href(s.id);
        seg.style.flexGrow = s.minutes;
        seg.title = s.title + ', ' + s.minutes + ' min';
        seg.setAttribute('aria-label', s.title + ', ' + s.minutes + ' minutes');
        seg.addEventListener('click', function (ev) { if (plainClick(ev)) { ev.preventDefault(); opts.go(s.id); } });
        hour.appendChild(seg);
        list.appendChild(runRow(s, i, at[i]));
      });
      if (readOnly) return;
      if (!scenes.length) {
        var first = button('Add the first part', 'btn-primary', function () { openPicker(first); });
        first.setAttribute('aria-haspopup', 'true');
        start.appendChild(window.UI.empty('No parts yet', first));
        return;
      }
      var add = button('', 'btn-secondary run-add', function () { openPicker(add); });
      add.appendChild(window.UI.icon('plus')); add.appendChild(el('span', null, 'Add a part'));
      add.setAttribute('aria-haspopup', 'true');
      start.appendChild(add);
    }
    function plainClick(ev) { return !(ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.button); }
    // Four families of what a part asks of people, so the hour reads at a glance.
    function family(k) { return (S.kind(k) || {}).fam || 'say'; }

    // One part, as a row: when it starts, what it is, and a picture of its
    // main stage where there is room. It opens on its own page.
    function runRow(s, i, at) {
      var li = el('li', 'run-row fam-' + family(s.kind) + (readOnly ? ' is-read' : ''));
      li.dataset.id = s.id;
      var k = S.kind(s.kind) || {};
      var grip = null;
      if (!readOnly) {
        grip = el('span', 'run-grip'); grip.setAttribute('aria-hidden', 'true'); grip.appendChild(window.UI.icon('dots-six-vertical'));
        li.appendChild(grip);
      }
      var a = el('a', 'run-link');
      a.href = opts.href(s.id);
      a.addEventListener('click', function (ev) { if (plainClick(ev)) { ev.preventDefault(); opts.go(s.id); } });
      a.appendChild(el('span', 'run-time', clock(at)));
      var ic = el('span', 'run-icon'); ic.appendChild(window.UI.icon(k.icon || 'squares-four')); a.appendChild(ic);
      var pic = el('span', 'run-pic'); pic.appendChild(preview(s)); a.appendChild(pic);
      var text = el('span', 'run-text');
      text.appendChild(el('strong', 'run-name', s.title));
      var meta = el('span', 'run-meta');
      meta.appendChild(el('span', 'run-at', clock(at) + ' · '));
      meta.appendChild(document.createTextNode(plain(s.kind) + ' · ' + s.minutes + ' min'));
      text.appendChild(meta);
      a.appendChild(text);
      li.appendChild(a);
      if (readOnly) return li;
      li.appendChild(rowMenu(s, i));
      // Keyboard: Alt with an arrow moves the part you are on.
      li.addEventListener('keydown', function (ev) {
        if (!ev.altKey || ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].indexOf(ev.key) < 0) return;
        ev.preventDefault();
        move(i, ev.key === 'ArrowUp' || ev.key === 'ArrowLeft' ? -1 : 1, true);
      });
      li.draggable = true;
      li.addEventListener('dragstart', function (ev) { dragId = s.id; li.classList.add('is-dragging'); if (ev.dataTransfer) { ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', s.id); } });
      li.addEventListener('dragend', function () { dragId = null; li.classList.remove('is-dragging'); });
      li.addEventListener('dragover', function (ev) { if (dragId && dragId !== s.id) ev.preventDefault(); });
      li.addEventListener('drop', function (ev) {
        ev.preventDefault();
        if (!dragId || dragId === s.id) return;
        var from = scenes.map(function (x) { return x.id; }).indexOf(dragId);
        move(from, i - from);
      });
      return li;
    }

    // A part's menu: the only way to move or delete one on a touch screen.
    function rowMenu(s, i) {
      var wrap = el('span', 'run-menu-wrap');
      var b = button('', 'plan-icon-button run-menu', function () {
        var old = wrap.querySelector('.run-menu-list');
        if (old) { old.remove(); b.setAttribute('aria-expanded', 'false'); return; }
        var m = el('div', 'plan-menu run-menu-list'); m.setAttribute('role', 'menu');
        function item(label, icon, on, off) {
          var x = button('', 'plan-menu-item', function () { m.remove(); b.setAttribute('aria-expanded', 'false'); on(); });
          x.setAttribute('role', 'menuitem'); x.disabled = !!off;
          var ic = el('span', 'plan-row-icon'); ic.appendChild(window.UI.icon(icon)); x.appendChild(ic);
          var t = el('span', 'plan-row-text'); t.appendChild(el('span', 'plan-row-title', label)); x.appendChild(t);
          m.appendChild(x);
        }
        item('Move up', 'arrow-up', function () { move(i, -1, true); }, i === 0);
        item('Move down', 'arrow-down', function () { move(i, 1, true); }, i === scenes.length - 1);
        item('Delete this part', 'trash', function () { confirmRemove(s); });
        wrap.appendChild(m);
        window.UI.roving(m);
        b.setAttribute('aria-expanded', 'true');
        var first = m.querySelector('button:not(:disabled)'); if (first) first.focus();
        function close(e) { if (e && e.type === 'click' && wrap.contains(e.target)) return; m.remove(); b.setAttribute('aria-expanded', 'false'); document.removeEventListener('click', close, true); }
        setTimeout(function () { document.addEventListener('click', close, true); });
        m.addEventListener('keydown', function (e) { if (e.key === 'Escape') { close(); b.focus(); } });
      });
      b.appendChild(window.UI.icon('dots-three'));
      b.setAttribute('aria-label', 'Part ' + (i + 1) + ': ' + s.title);
      b.setAttribute('aria-haspopup', 'menu'); b.setAttribute('aria-expanded', 'false');
      wrap.appendChild(b);
      return wrap;
    }
    function confirmRemove(s) {
      window.UI.confirm({ title: 'Delete ' + s.title + '?', body: 'It comes out of this session’s plan.', action: 'Delete part' }).then(function (yes) { if (yes) remove(s); });
    }

    // Add a part: every kind with what happens in the room, then the ways to
    // start from a plan that already exists.
    function openPicker(anchor) {
      var old = box.querySelector('.run-picker');
      if (old) { old.remove(); return; }
      var menu = el('div', 'plan-menu run-picker'); menu.setAttribute('role', 'menu');
      function item(icon, fam, title, line, on) {
        var b = el('button', 'plan-menu-item'); b.type = 'button'; b.setAttribute('role', 'menuitem');
        b.style.setProperty('--fam', 'var(--fam-' + fam + ')');
        var ic = el('span', 'plan-row-icon'); ic.appendChild(window.UI.icon(icon)); b.appendChild(ic);
        var t = el('span', 'plan-row-text'); t.appendChild(el('span', 'plan-row-title', title)); if (line) t.appendChild(el('span', 'plan-row-sub', line)); b.appendChild(t);
        b.addEventListener('click', function () { close(); on(); });
        menu.appendChild(b);
      }
      S.KINDS.forEach(function (k) { item(k.icon, k.fam, k.name, k.what, function () { addPart(k.key); }); });
      var starters = [];
      var C = window.CurriculumLib, week = C && cohort.schedule !== 'custom' ? C.weekOf(session.number) : null;
      if (!scenes.length) {
        if (week != null && window.CurriculumSeed) starters.push(['Start from the course’s plan', C.startLabel(week), startPlan]);
        if (cohort.schedule !== 'custom') starters.push(['Start from the five parts', 'Arrive, show, write, and check.', startDefault]);
        var from = S.copySource(opts.sessions, session, withScenes);
        if (from) starters.push(['Copy ' + (cohort.schedule === 'custom' ? 'session ' : 'week ') + from.number + '’s plan', 'Every part, with its slides and your notes.', function () { copyFrom(from); }]);
      }
      if (starters.length) {
        menu.appendChild(el('hr', 'run-picker-rule'));
        starters.forEach(function (x) { item('copy', 'say', x[0], x[1], x[2]); });
      }
      anchor.after(menu);
      window.UI.roving(menu);
      var firstItem = menu.querySelector('button'); if (firstItem) firstItem.focus();
      anchor.setAttribute('aria-expanded', 'true');
      function close(e) {
        if (e && e.type === 'click' && (menu.contains(e.target) || anchor.contains(e.target))) return;
        menu.remove(); anchor.setAttribute('aria-expanded', 'false'); document.removeEventListener('click', close, true);
      }
      setTimeout(function () { document.addEventListener('click', close, true); });
      menu.addEventListener('keydown', function (e) { if (e.key === 'Escape') { close(); anchor.focus(); } });
    }
    var MINUTES = { talk: 5, question: 4, vote: 8, design: 10, site: 5, model: 10, card: 5, clock: 5, workbook: 10, video: 5, rooms: 10, presenter: 5, reflection: 5, 'break': 5 };
    function addPart(k) {
      // A new part starts empty: its words are the leader's, and the form's
      // hints say what each box is for (BUILDER-LOOP B8).
      var raw = k === 'rooms' ? { room_scenes: [{ title: 'Talk it over', minutes: 5 }] } : {};
      var row = { cohort_id: cohort.id, session_id: session.id, position: nextPosition(), kind: k, title: plain(k), minutes: MINUTES[k] || 5, body: null, config: S.cleanConfig(k, raw) };
      say('Adding…');
      // A workbook part is its own workbook, made with it, which the leader
      // writes on the workbook's page (the same editor as any workbook).
      var made = k === 'workbook'
        ? db.from('workbooks').insert({ cohort_id: cohort.id, session_id: session.id, kind: 'individual', position: Math.min(scenes.filter(function (x) { return x.kind === 'workbook'; }).length, 99), title: row.title, blocks: [] }).select('id').single()
        : Promise.resolve(null);
      made.then(function (w) {
        if (w && w.error) { say('Not added: ' + w.error.message); return; }
        if (w) row.config = Object.assign({}, row.config, { workbooks: [w.data.id] });
        return db.from('scenes').insert(row).select('id').single().then(function (r) {
          if (r.error) { if (w) db.from('workbooks').delete().eq('id', w.data.id).then(function () {}); say('Not added: ' + r.error.message); return; }
          say('');
          return load().then(function () { opts.go(r.data.id); });
        });
      });
    }

    // A part on its own page: its stage, big, and the few things it needs.
    function drawPart(s, i) {
      page.replaceChildren();
      var nav = el('div', 'part-nav');
      var back = el('a', 'btn-secondary small', 'The plan');
      back.href = opts.href(null);
      back.addEventListener('click', function (ev) { if (plainClick(ev)) { ev.preventDefault(); leave(null); } });
      nav.appendChild(back);
      nav.appendChild(el('span', 'part-of', 'Part ' + (i + 1) + ' of ' + scenes.length));
      var turn = el('span', 'part-turn');
      [[scenes[i - 1], 'Previous part'], [scenes[i + 1], 'Next part']].forEach(function (x) {
        var b = button(x[1], 'btn-secondary small', function () { leave(x[0].id); });
        b.disabled = !x[0];
        turn.appendChild(b);
      });
      nav.appendChild(turn);
      page.appendChild(nav);
      if (!readOnly) {
        page.appendChild(form(s, i));
        nav.insertBefore(page.querySelector('.part-saved'), turn);
        return;
      }
      var head = el('div', 'part-read');
      head.appendChild(el('p', 'part-line fam-' + family(s.kind), plain(s.kind) + ', ' + s.minutes + ' min'));
      head.appendChild(el('h2', 'part-heading', s.title));
      if (s.goal) head.appendChild(el('p', 'part-goal', s.goal));
      page.appendChild(head);
      if (s.slides && window.SlideStudio) {
        var deck = el('div');
        page.appendChild(deck);
        pictures(s.id, s.slides).then(function () { if (deck.isConnected) window.SlideStudio.mount(deck, { text: s.slides, readOnly: true, github: githubOpts() }); });
      } else page.appendChild(preview(s));
      var c = s.config || {}, detail = el('div', 'scene-detail');
      paragraphs(s.body).forEach(function (p) { detail.appendChild(p); });
      if (c.prompt) detail.appendChild(el('p', 'scene-prompt', c.prompt));
      if (c.options && c.options.length && s.kind === 'question') detail.appendChild(el('p', 'small', c.options.join(' · ')));
      if (detail.children.length) page.appendChild(detail);
    }
    function leave(id) { opts.go(id); }
    function githubOpts() { return { db: db, cohortId: cohort.id, repo: cohort.github_repo || '', repos: opts.repos || [] }; }
    // A part's pictures live in its own folder (DeckPictures); the links to
    // them are made before its slides draw.
    var DP = window.DeckPictures;
    function pictures(sceneId, text) { return DP ? DP.prepare(db, cohort.id, sceneId, text) : Promise.resolve(false); }
    function uploadTo(sceneId) { return function (file) { return DP.upload(db, cohort.id, sceneId, file); }; }
    function tidy(sceneId) {
      if (!DP || readOnly || !sceneId) return;
      var sc = scenes.filter(function (x) { return x.id === sceneId; })[0];
      DP.tidy(db, cohort.id, sceneId, decks[sceneId] != null ? decks[sceneId] : (sc && sc.slides) || '');
    }
    // Everything waiting to save lands before the page changes, and then the
    // deck just left lets go of the pictures it no longer uses.
    function setPart(id) {
      if (id === part) return Promise.resolve();
      var pending = studio ? studio.flush() : null, left = studio ? part : null;
      studio = null;
      part = id;
      return Promise.resolve(pending).then(function () { tidy(left); return load(); });
    }

    function preview(s) {
      if (s.slides && window.SlideEditor) {
        var deckBox = el('div', 'stage-preview part-pic');
        deckBox.setAttribute('role', 'img');
        deckBox.setAttribute('aria-label', 'The first slide of ' + s.title);
        window.SlideEditor.thumb(deckBox, s.slides);
        pictures(s.id, s.slides).then(function (got) { if (got && deckBox.isConnected) window.SlideEditor.thumb(deckBox, s.slides); });
        return deckBox;
      }
      var p = S.stagePreview(s);
      var stage = el('div', 'stage-preview part-pic');
      stage.setAttribute('role', 'img');
      stage.setAttribute('aria-label', 'The main stage during ' + s.title);
      stage.appendChild(el('p', 'stage-eyebrow', (p.eyebrow ? p.eyebrow + ', ' : '') + p.minutes + ' min'));
      stage.appendChild(el('p', 'stage-title', p.title));
      p.lines.forEach(function (line) { stage.appendChild(el('p', 'stage-line', line)); });
      if (p.items.length) {
        var ul = el('ul', 'stage-items');
        p.items.forEach(function (x) { ul.appendChild(el('li', null, x)); });
        stage.appendChild(ul);
      }
      if (p.note) stage.appendChild(el('p', 'stage-note', p.note));
      return stage;
    }

    // One form for a new scene and for editing one: the fields each kind
    // uses, and the teacher's own note.
    function form(s, index) {
      var f = el('form', 'part-form');
      var deckBox = el('div', 'part-deck');
      // ShowLib.problem checks a part. The browser's own check would stop on
      // the hidden question form's required box, with nothing on screen (found
      // saving slides: no part but a question could be saved here).
      f.noValidate = true;
      var c = (s && s.config) || {};
      function field(label, input, hint) {
        var l = el('label', null, label);
        if (hint) l.appendChild(el('span', 'hint', hint));
        l.appendChild(input);
        f.appendChild(l);
        return l;
      }
      var kindSel = el('select'); kindSel.name = 'kind';
      // A workbook is made with its part, so a part becomes one only by being added as one.
      S.KINDS.forEach(function (k) { if (k.key === 'workbook' && (!s || s.kind !== 'workbook')) return; var o = el('option', null, plain(k.key)); o.value = k.key; kindSel.appendChild(o); });
      kindSel.value = s ? s.kind : 'talk';
      kindSel.disabled = !!(s && s.kind === 'workbook');
      var kl = field('Activity', kindSel);
      var title = el('input'); title.name = 'title'; title.maxLength = 120; title.required = true; title.value = s ? s.title : '';
      var titleL = field('Title', title);
      var goal = el('textarea'); goal.name = 'goal'; goal.rows = 2; goal.maxLength = 600; goal.value = (s && s.goal) || '';
      field('Purpose', goal, 'What this part is for, shown with it.');
      var minutes = el('input'); minutes.name = 'minutes'; minutes.type = 'number'; minutes.min = 1; minutes.max = 240; minutes.required = true; minutes.value = s ? s.minutes : 5;
      var minutesL = field('Minutes', minutes);
      var body = el('textarea'); body.name = 'body'; body.rows = 3; body.maxLength = 2000; body.value = (s && s.body) || '';
      var bodyL = field('What happens', body);
      var prompt = el('textarea'); prompt.name = 'prompt'; prompt.rows = 2; prompt.maxLength = 500; prompt.value = c.prompt || '';
      var promptL = field('Prompt', prompt);
      var options = el('textarea'); options.name = 'options'; options.rows = 3; options.value = (c.options || []).join('\n');
      var optionsL = field('Choices', options, 'One per line, two to eight. Leave empty for an answer in their own words.');
      // The kinds Build a session edits too use its own editors (PartFields),
      // on a plain part that is read back into the scene when it saves.
      var pp = { kind: s ? s.kind : 'talk', title: s ? s.title : '', prompt: c.prompt || '', url: (c.show && c.show.url) || '', use: c.use || 'own', together: c.use === 'together', body: (s && s.body) || '' };
      var sharedBox = el('div', 'part-shared');
      f.appendChild(sharedBox);
      var sharedFor = null;
      function fitShared() {
        var k = kindSel.value;
        if (sharedFor === k) return;
        sharedFor = k; pp.kind = k;
        sharedBox.replaceChildren();
        if (window.PartFields && window.PartFields.has(k)) window.PartFields.mount(pp, sharedBox, soon, { keep: function () {}, redraw: function () { drawStage(); } });
        if (k === 'workbook' && s) workbookBox(sharedBox, c);
      }
      // The workbook a Workbook part names is written on its own page, the
      // site's one workbook editor, which holds everything a Drive session's
      // workbook does and pictures besides.
      function workbookBox(box, conf) {
        var wrap = el('div', 'part-workbook'); box.appendChild(wrap);
        var id = (conf.workbooks || [])[0];
        if (!id) { wrap.appendChild(el('p', 'small', 'This part has no workbook.')); return; }
        db.from('workbooks').select('id, blocks').eq('id', id).maybeSingle().then(function (r) {
          if (!wrap.isConnected) return;
          var n = r.data && Array.isArray(r.data.blocks) ? r.data.blocks.length : 0;
          wrap.appendChild(el('p', 'small', n ? n + (n === 1 ? ' block' : ' blocks') + ' in this workbook.' : 'No questions yet.'));
          wrap.appendChild(window.UI.link(n ? 'Change the workbook' : 'Write the workbook', '/teach/workbook/?w=' + id, 'btn-secondary'));
        });
      }
      var qf = QV && LL && kinds ? QV.fields({ bank: bank, planning: true }) : null;
      if (qf) {
        qf.fill(LL.questionFields(s && s.kind === 'question' ? c : null));
        f.insertBefore(qf.el, optionsL.nextSibling);
      }
      // The design stage's templates (R5, BoardLib.TEMPLATES), laid on the
      // board the first time the scene opens it.
      var BL = window.BoardLib, BT = window.BoardTemplates, template, board = null;
      if (BT) {
        board = boardFields(c, s);
        template = board.template;
      } else if (BL) {
        template = el('select'); template.name = 'template';
        BL.TEMPLATES.forEach(function (t) { var o = el('option', null, t.name); o.value = t.key === 'blank' ? '' : t.key; template.appendChild(o); });
        template.value = BL.template(c.template) ? (c.template === 'blank' ? '' : c.template) : '';
      } else {
        template = el('input'); template.name = 'template'; template.maxLength = 60; template.value = c.template || '';
      }
      var templateL;
      if (board) {
        templateL = field('Board starts as', board.start);
        f.appendChild(board.box);
      } else {
        var templateHint = BL ? (BL.template(template.value || 'blank') || {}).line : 'Its name, or empty for a blank board.';
        templateL = field('Design stage template', template, templateHint);
        if (BL) template.addEventListener('change', function () {
          templateL.querySelector('.hint').textContent = (BL.template(template.value || 'blank') || {}).line || '';
        });
      }
      var rooms = el('textarea'); rooms.name = 'room_scenes'; rooms.rows = 5; rooms.value = S.roomScenesToText(c.room_scenes);
      var roomsL = field('The room’s own scenes', rooms, 'One per line, a title and its minutes, such as “Their question, 2”.');
      var videoIn = el('input'); videoIn.name = 'video'; videoIn.inputMode = 'url'; videoIn.autocomplete = 'off'; videoIn.maxLength = 2000; videoIn.value = c.video || '';
      var videoL = field('Video link', videoIn, 'YouTube, archive.org, or a video file. Everyone watches it together.');
      var note = el('textarea'); note.name = 'note'; note.rows = 2; note.maxLength = 4000; note.value = (s && notes[s.id]) || '';
      var noteL = field('Your note for the whole part', note);
      var promptLabel = promptL.firstChild;

      // How the part runs in the call: what goes on the stage, whom to
      // feature, an earlier question's answers, and for rooms how they are made.
      var call = el('details', 'ui-disclosure part-call');
      call.appendChild(el('summary', null, 'In the call'));
      function callField(label, input, hint) {
        var l = el('label', null, label);
        if (hint) l.appendChild(el('span', 'hint', hint));
        l.appendChild(input); call.appendChild(l);
        return l;
      }
      function pick(name, items, value) {
        var sel = el('select'); sel.name = name;
        items.forEach(function (it) { var o = el('option', null, it[1]); o.value = it[0]; sel.appendChild(o); });
        sel.value = value || '';
        return sel;
      }
      var showUrl = el('input'); showUrl.type = 'url'; showUrl.name = 'show_url'; showUrl.placeholder = 'https://'; showUrl.value = (c.show && c.show.url) || '';
      callField('A page or document on the stage', showUrl);
      var showName = el('input'); showName.name = 'show_name'; showName.maxLength = 200; showName.value = (c.show && c.show.name) || '';
      var showNameL = callField('Its name', showName);
      var feature = pick('feature', [['', 'Nobody'], ['teacher', 'You choose'], ['random', 'At random'], ['quiet', 'Someone quiet so far'], ['group', 'A breakout room']], c.feature);
      callField('Feature', feature);
      var fcount = el('input'); fcount.type = 'number'; fcount.name = 'feature_count'; fcount.min = 1; fcount.max = 8; fcount.value = c.feature_count || 1;
      var fcountL = callField('How many people', fcount);
      var earlier = scenes.slice(0, index == null ? scenes.length : index).filter(function (x) { return x.kind === 'question' && (!s || x.id !== s.id); });
      var asks = [['', 'None']].concat(earlier.map(function (x) { return [x.id, x.title]; }));
      var resultsOf = pick('results_of', asks, c.results_of);
      var resultsL = callField('Show the answers of', resultsOf);
      var tallyL = el('label', 'check'), tally = el('input');
      tally.type = 'checkbox'; tally.name = 'show_tally'; tally.checked = !!c.show_tally;
      tallyL.appendChild(tally); tallyL.appendChild(document.createTextNode(' Everyone sees the counts'));
      call.appendChild(tallyL);
      var afterL = el('label', 'check'), after = el('input');
      after.type = 'checkbox'; after.name = 'see_after'; after.checked = !!c.see_after;
      afterL.appendChild(after); afterL.appendChild(document.createTextNode(' Each person sees the answers after answering'));
      call.appendChild(afterL);
      var rerun = pick('rerun_of', asks, c.rerun_of);
      var rerunL = callField('Ask an earlier question again', rerun);
      var roomBox = el('div', 'part-call-rooms');
      call.appendChild(roomBox);
      var by = c.group_size ? 'size' : 'rooms';
      var rcount = el('input'); rcount.type = 'number'; rcount.name = 'count'; rcount.min = 1; rcount.max = 40; rcount.value = c.group_size || c.groups || '';
      roomBox.appendChild(el('p', 'part-call-head', 'Make rooms by'));
      var byWrap = el('div', 'choices');
      [['rooms', 'Rooms'], ['size', 'People in each room']].forEach(function (o) {
        var l = el('label', 'check'), r = el('input'); r.type = 'radio'; r.name = 'by'; r.value = o[0]; r.checked = by === o[0];
        l.appendChild(r); l.appendChild(document.createTextNode(' ' + o[1])); byWrap.appendChild(l);
      });
      var rl = el('label', null, 'How many'); rl.appendChild(rcount); roomBox.appendChild(byWrap); roomBox.appendChild(rl);
      var sorting = pick('sorting', [['', 'You choose in the call'], ['random', 'At random'], ['roster', 'In roster order']], c.sorting);
      var sl = el('label', null, 'Who goes where'); sl.appendChild(sorting); roomBox.appendChild(sl);
      roomBox.appendChild(el('p', 'part-call-head', 'Documents dealt to the rooms'));
      var docsMount = el('div'); roomBox.appendChild(docsMount);
      var docs = window.UI && window.UI.editRows ? window.UI.editRows(docsMount, { fields: [{ key: 'name', label: 'Name', max: 120 }, { key: 'url', label: 'Link', type: 'url', placeholder: 'https://' }], rows: c.group_docs || [], add: 'Add a document', most: 40 }) : null;
      docsMount.addEventListener('click', function (ev) { if (ev.target.closest('button')) soon(); });
      roomBox.appendChild(el('p', 'part-call-head', 'Workbooks the rooms answer'));
      var wbBox = el('div', 'choices'); roomBox.appendChild(wbBox);
      var chosenWb = {};
      (c.workbooks || []).forEach(function (id) { chosenWb[id] = true; });
      db.from('workbooks').select('id, title').eq('session_id', session.id).eq('kind', 'group').order('position').then(function (r) {
        var list = r.data || [];
        (c.workbooks || []).forEach(function (id) { if (!list.some(function (w) { return w.id === id; })) list.push({ id: id, title: 'A workbook from another session' }); });
        if (!list.length) wbBox.appendChild(el('p', 'small', 'No group workbooks in this session yet'));
        list.forEach(function (w) {
          var l = el('label', 'check'), b = el('input'); b.type = 'checkbox'; b.name = 'workbook'; b.value = w.id; b.checked = !!chosenWb[w.id];
          l.appendChild(b); l.appendChild(document.createTextNode(' ' + w.title)); wbBox.appendChild(l);
        });
      });
      function callValues() {
        return {
          show_url: showUrl.value, show_name: showName.value, feature: feature.value, feature_count: fcount.value, results_of: resultsOf.value,
          show_tally: tally.checked, see_after: after.checked, rerun_of: rerun.value, count: rcount.value, by: (call.querySelector('[name=by]:checked') || {}).value,
          sorting: sorting.value, group_docs: docs ? docs.get() : (c.group_docs || []),
          workbooks: Array.prototype.map.call(wbBox.querySelectorAll('input:checked'), function (b) { return b.value; })
        };
      }
      function fitCall() {
        var k = kindSel.value;
        showNameL.hidden = !showUrl.value.trim();
        fcountL.hidden = !feature.value || feature.value === 'group';
        resultsL.hidden = !earlier.length;
        tallyL.hidden = k !== 'question';
        afterL.hidden = k !== 'question';
        rerunL.hidden = k !== 'question' || !earlier.length;
        roomBox.hidden = k !== 'rooms';
        call.hidden = ['site', 'model', 'vote', 'card', 'clock', 'workbook'].indexOf(k) >= 0;
      }
      call.addEventListener('input', fitCall);
      call.addEventListener('change', fitCall);
      call.open = !!(c.show || c.feature || c.results_of || c.rerun_of || c.see_after || c.groups || c.group_size || (c.group_docs || []).length || (c.workbooks || []).length);

      function fitKind() {
        var k = S.kind(kindSel.value);
        var uses = k ? k.keys : [];
        var asQuestion = !!qf && kindSel.value === 'question';
        var sharedKind = !!window.PartFields && window.PartFields.has(kindSel.value);
        promptL.hidden = uses.indexOf('prompt') === -1 || asQuestion || sharedKind;
        optionsL.hidden = uses.indexOf('options') === -1 || asQuestion;
        if (qf) qf.el.hidden = !asQuestion;
        templateL.hidden = uses.indexOf('template') === -1 && uses.indexOf('board') === -1;
        if (board) board.fit(kindSel.value, templateL.hidden);
        roomsL.hidden = uses.indexOf('room_scenes') === -1;
        videoL.hidden = uses.indexOf('video') === -1;
        promptLabel.textContent = { presenter: 'What each person shows', question: 'The question', rooms: 'What the rooms are for', reflection: 'The closing question' }[kindSel.value] || 'Prompt';
        prompt.placeholder = { presenter: 'Show the part you changed this week', rooms: 'Compare your answers and agree on one', reflection: 'What will you try before next time?' }[kindSel.value] || '';
        bodyL.hidden = kindSel.value === 'question' || kindSel.value === 'card' || kindSel.value === 'clock' || kindSel.value === 'workbook';
        fitShared();
        fitCall();
      }
      kindSel.addEventListener('change', fitKind);
      fitKind();

      // How the part's board starts (BoardTemplates; PLAN-DESIGN.md, "Board
      // templates"): Blank, a structure with the labels the leader types, or,
      // on an On the board part, one of the course's templates (R5). A picture
      // shows the board as it opens; a board with anything on it keeps it.
      function boardFields(conf, scene) {
        var start = el('select'); start.name = 'board_start';
        BT.SHAPES.forEach(function (sh) { var o = el('option', null, sh.name); o.value = 'shape:' + sh.key; start.appendChild(o); });
        var course = null;
        if (BL) {
          course = el('optgroup'); course.label = 'From the course';
          BL.TEMPLATES.forEach(function (t) { if (t.key === 'blank') return; var o = el('option', null, t.name); o.value = 'tpl:' + t.key; course.appendChild(o); });
          start.appendChild(course);
        }
        var had = BT.clean(conf.board);
        start.value = had ? 'shape:' + had.shape : BL && BL.template(conf.template) && conf.template !== 'blank' ? 'tpl:' + conf.template : 'shape:blank';
        var box = el('div', 'board-start');
        var inputs = [0, 1, 2, 3].map(function (i) {
          var input = el('input'); input.name = 'board_label_' + i; input.maxLength = 60; input.autocomplete = 'off';
          input.value = had && had.labels ? had.labels[i] || '' : '';
          var l = el('label'); l.appendChild(el('span')); l.appendChild(input); box.appendChild(l);
          return { input: input, label: l };
        });
        var marks = el('input'); marks.type = 'number'; marks.name = 'board_marks'; marks.min = BT.MARKS.least; marks.max = BT.MARKS.most;
        marks.value = had && had.marks ? had.marks : BT.MARKS.start;
        var marksL = el('label', null, 'Marks'); marksL.appendChild(marks); box.appendChild(marksL);
        var said = el('input'); said.name = 'board_prompt'; said.maxLength = 300; said.autocomplete = 'off'; said.value = had && had.prompt ? had.prompt : '';
        var saidL = el('label', null, 'Heading'); saidL.appendChild(said); box.appendChild(saidL);
        var picture = el('div', 'board-start-picture'); box.appendChild(picture);
        var kindNow = scene ? scene.kind : 'talk';
        function shapeKey() { return start.value.indexOf('shape:') === 0 ? start.value.slice(6) : null; }
        function read(k) {
          var key = shapeKey();
          if (!key || key === 'blank') return null;
          return BT.clean({ shape: key, labels: inputs.map(function (x) { return x.input.value; }), marks: marks.value, prompt: k === 'design' ? said.value : '' });
        }
        function draw() {
          var b = read(kindNow);
          if (b && kindNow === 'rooms' && !b.prompt && prompt.value.trim()) b.prompt = prompt.value.trim().slice(0, 300);
          var els = b ? BT.elements(b) : [];
          picture.hidden = !els.length;
          picture.innerHTML = els.length ? BT.svg(els, 'The board as it opens') : '';
        }
        function fit(k, off) {
          kindNow = k;
          if (course) {
            if (k === 'design' && !course.parentNode) start.appendChild(course);
            if (k !== 'design' && course.parentNode) { if (start.value.indexOf('tpl:') === 0) start.value = 'shape:blank'; course.remove(); }
          }
          var key = shapeKey(), sh = key ? BT.shape(key) : null, names = sh ? sh.labels : [];
          box.hidden = off || !sh || key === 'blank';
          inputs.forEach(function (x, i) { x.label.hidden = i >= names.length; x.label.firstChild.textContent = names[i] || ''; });
          marksL.hidden = !(sh && sh.marks);
          saidL.hidden = k !== 'design';
          draw();
        }
        start.addEventListener('change', function () {
          // Four parts start with the plan's other four parts, when it has four.
          if (shapeKey() === 'parts' && inputs.every(function (x) { return !x.input.value.trim(); })) {
            var titles = scenes.filter(function (x) { return (!scene || x.id !== scene.id) && x.kind !== 'break'; }).map(function (x) { return x.title; });
            (BT.routineHeadings(titles) || []).forEach(function (h, i) { inputs[i].input.value = h; });
          }
          fit(kindNow, false);
        });
        box.addEventListener('input', draw);
        prompt.addEventListener('input', function () { if (kindNow === 'rooms') draw(); });
        // The course's templates keep their old key; a structure keeps board.
        var template = { get value() { return start.value.indexOf('tpl:') === 0 ? start.value.slice(4) : ''; } };
        return { start: start, box: box, template: template, read: read, fit: fit };
      }

      var msg = el('span', 'part-saved'); msg.setAttribute('role', 'status');
      f.appendChild(msg);
      var top = el('div', 'part-top');
      top.appendChild(titleL); top.appendChild(kl); top.appendChild(minutesL);
      f.insertBefore(top, f.firstChild);
      f.insertBefore(deckBox, top.nextSibling);
      var stageBox = el('div', 'part-stage');
      f.insertBefore(stageBox, deckBox);
      function drawStage() {
        stageBox.hidden = !deckBox.hidden;
        if (!stageBox.hidden) stageBox.replaceChildren(preview(s));
      }
      if (window.SlideStudio) pictures(s.id, decks[s.id] || s.slides || '').then(function () {
        if (part !== s.id || !deckBox.isConnected) return;
        studio = window.SlideStudio.mount(deckBox, { text: decks[s.id] || s.slides || '', onChange: saveDeck, github: githubOpts(), upload: DP ? uploadTo(s.id) : null });
        tidy(s.id);
      });
      function saved(text) { msg.textContent = text; }

      function saveDeck(text) {
        if (text === (decks[s.id] || s.slides || '')) return null;
        saved('Saving…');
        return db.rpc('save_scene_deck', { scene: s.id, source: text }).then(function (r) {
          if (r.error) { saved('Not saved: ' + r.error.message); return; }
          decks[s.id] = text;
          saved('Saved');
        });
      }

      // On a part with slides, the slide is the part: the rest stays folded.
      var more = el('details', 'ui-disclosure part-more');
      more.appendChild(el('summary', null, 'More about this part'));
      f.appendChild(more);
      f.appendChild(call);
      var slidesHead = el('p', 'part-slides-head', 'Slides beside it');
      function tuck() {
        // Talk and Writing are their slides; on any other part the slides sit
        // after its own fields.
        var lead = ['talk', 'reflection'].indexOf(kindSel.value) >= 0;
        if (lead) { slidesHead.remove(); f.insertBefore(deckBox, top.nextSibling); }
        else { f.insertBefore(slidesHead, more); f.insertBefore(deckBox, more); }
        var deck = !deckBox.hidden;
        more.hidden = !deck;
        [bodyL, noteL].forEach(function (x) { (deck ? more : f).appendChild(x); });
        f.appendChild(call);
        f.appendChild(acts);
        drawStage();
      }
      var acts = el('div', 'actions');
      acts.appendChild(button('Delete this part', 'btn-danger', function () {
        window.UI.confirm({ title: 'Delete ' + s.title + '?', body: 'It comes out of this session’s plan.', action: 'Delete part' }).then(function (yes) { if (yes) remove(s); });
      }));
      tuck();
      kindSel.addEventListener('change', tuck);

      var waiting = null;
      function persist() {
        var k = kindSel.value;
        var raw = { prompt: prompt.value, options: S.optionsFromText(options.value), template: template.value, room_scenes: S.roomScenesFromText(rooms.value), video: videoIn.value, board: board ? board.read(k) : null };
        if (k === 'vote') raw = { prompt: pp.prompt };
        if (k === 'model') raw = { use: pp.use };
        if (k === 'workbook') raw = { workbooks: c.workbooks || [] };
        if (k === 'question' && qf) {
          var qr = qf.read(), parsed = LL.parseQuestion(qr);
          if (parsed.error) { saved(parsed.error); return; }
          raw = LL.sceneQuestion(parsed, qr.question_id);
        }
        var row = {
          kind: k, title: title.value.trim(), minutes: parseInt(minutes.value, 10),
          body: k === 'question' || k === 'clock' || k === 'workbook' ? null : ((k === 'card' ? pp.body : body.value).trim() || null), config: S.cleanConfig(k, raw)
        };
        var p = S.problem(row);
        if (p) { saved(p); return; }
        var cv = callValues();
        if (k === 'site' || k === 'model') { cv.show_url = pp.url; cv.show_name = title.value; }
        var cp = S.callProblem(cv);
        if (cp) { saved(cp); return; }
        row.config = Object.assign(S.callConfig(k, cv), row.config);
        row.goal = goal.value.trim() || null;
        saved('Saving…');
        return Promise.all([db.from('scenes').update(row).eq('id', s.id).select('id').single(), saveNote(s.id, note.value.trim())]).then(function (both) {
          var r = both[0], nr = both[1];
          if (r.error) { saved('Not saved: ' + r.error.message); return; }
          if (nr && nr.error) { saved('Your note is not saved: ' + nr.error.message); return; }
          Object.assign(s, row);
          drawStage();
          if (note.value.trim()) notes[s.id] = note.value.trim(); else delete notes[s.id];
          saved('Saved');
        });
      }
      function soon() { clearTimeout(waiting); waiting = setTimeout(persist, 700); }
      f.addEventListener('input', function (ev) { if (!deckBox.contains(ev.target)) soon(); });
      f.addEventListener('change', function (ev) { if (!deckBox.contains(ev.target)) soon(); });
      f.addEventListener('submit', function (ev) { ev.preventDefault(); persist(); });
      return f;
    }

    function nextPosition() {
      return scenes.reduce(function (n, s) { return Math.max(n, s.position + 1); }, 0);
    }

    function saveNote(sceneId, text) {
      var had = Object.prototype.hasOwnProperty.call(notes, sceneId);
      if (!text && !had) return Promise.resolve(null);
      if (!text) return db.from('scene_notes').delete().eq('scene_id', sceneId);
      return db.from('scene_notes').upsert({ scene_id: sceneId, cohort_id: cohort.id, body: text }, { onConflict: 'scene_id' });
    }

    function move(index, delta, keepFocus) {
      if (busy) return;
      var ids = S.moved(scenes.map(function (s) { return s.id; }), index, delta);
      if (!ids) return;
      busy = true;
      var id = scenes[index].id;
      db.rpc('reorder_scenes', { s: session.id, ids: ids }).then(function (r) {
        busy = false;
        if (r.error) { say('Not moved: ' + r.error.message); return load(); }
        say('Moved.');
        return load().then(function () {
          if (!keepFocus) return;
          var li = list.querySelector('[data-id="' + id + '"]');
          if (li) { li.tabIndex = -1; li.focus(); }
        });
      });
    }

    function remove(s) {
      db.from('scenes').delete().eq('id', s.id).select('id').then(function (r) {
        if (r.error || !r.data.length) { say('Not removed: ' + (r.error ? r.error.message : 'the database refused') + '.'); return; }
        say(s.title + ' is removed.');
        if (DP) DP.forget(db, cohort.id, s.id);
        // The workbook made with a Workbook part goes with it, unless anyone has answered it.
        var wid = s.kind === 'workbook' && s.config && (s.config.workbooks || [])[0];
        if (wid) db.from('workbook_answers').select('block', { count: 'exact', head: true }).eq('workbook_id', wid).then(function (a) { if (!a.error && !a.count) db.from('workbooks').delete().eq('id', wid).then(function () {}); });
        studio = null;
        opts.go(null);
      });
    }

    function startDefault() {
      var rows = S.defaultShow(opts.agenda, opts.turn).map(function (x, i) {
        return Object.assign({ cohort_id: cohort.id, session_id: session.id, position: i }, x);
      });
      say('Adding the five parts…');
      db.from('scenes').insert(rows).then(function (r) {
        if (r.error) { say('Not added: ' + r.error.message); return; }
        say((window.CohortLib ? window.CohortLib.sessionName(session.number, cohort) : 'Week ' + session.number) + ' starts from the five parts. Change anything.');
        load();
      });
    }

    // The course's plan for this week (curriculum milestone C6): its
    // scenes, the note on what to watch for, and its prepared questions.
    function startPlan() {
      say('Adding the course’s plan…');
      window.CurriculumSeed.seedSession(db, cohort, session).then(function (r) {
        if (r.error) { say('Not added: ' + r.error); return; }
        if (r.skipped) { say('This week already has a run of show.'); load(); return; }
        say(window.CurriculumLib.summary({ weeks: 1, scenes: r.scenes, questions: r.questions, errors: [] }) + ' Change anything.');
        load();
      });
    }

    function copyFrom(from) {
      say('Copying ' + (cohort.schedule === 'custom' ? 'session ' : 'week ') + from.number + '…');
      db.rpc('copy_scenes', { from_session: from.id, to_session: session.id }).then(function (r) {
        if (r.error) { say('Not copied: ' + r.error.message); return; }
        var n = r.data;
        say('Copying the pictures…');
        return copyPictures(from).then(function (missed) {
          say('Copied ' + n + ' parts from ' + (cohort.schedule === 'custom' ? 'session ' : 'week ') + from.number + ', with their slides and your notes.' + (missed ? ' ' + missed + (missed === 1 ? ' picture was' : ' pictures were') + ' not copied.' : ''));
          load();
        });
      });
    }

    // Storage cannot be copied from SQL, so the copied parts' deck pictures
    // and their rooms' workbook pictures are copied here, part by part in
    // order. Resolves with how many could not be copied.
    function copyPictures(from) {
      var missed = 0;
      function copyFolder(bucket, fromDir, toDir) {
        var store = db.storage.from(bucket);
        return store.list(fromDir, { limit: 1000 }).then(function (l) {
          return Promise.all(((l && l.data) || []).filter(function (f) { return f.id; }).map(function (f) {
            return store.copy(fromDir + '/' + f.name, toDir + '/' + f.name).then(function (c) { if (c.error) missed += 1; });
          }));
        }).catch(function () { missed += 1; });
      }
      return Promise.all([
        db.from('scenes').select('id, position, config').eq('session_id', from.id).order('position'),
        db.from('scenes').select('id, position, config').eq('session_id', session.id).order('position')
      ]).then(function (res) {
        var olds = res[0].data || [], news = res[1].data || [], jobs = [];
        olds.forEach(function (o, i) {
          var nw = news[i];
          if (!nw || nw.position !== o.position) return;
          jobs.push(copyFolder('deck-pictures', cohort.id + '/' + o.id, cohort.id + '/' + nw.id));
          var ow = (o.config && o.config.workbooks) || [], nwb = (nw.config && nw.config.workbooks) || [];
          ow.forEach(function (id, k) { if (nwb[k] && nwb[k] !== id) jobs.push(copyFolder('workbook-files', cohort.id + '/' + id, cohort.id + '/' + nwb[k])); });
        });
        return Promise.all(jobs);
      }).then(function () { return missed; }, function () { return missed + 1; });
    }

    load();
    return { reload: load, part: setPart };
  }

  window.ShowBuilder = { mount: mount };
})();
