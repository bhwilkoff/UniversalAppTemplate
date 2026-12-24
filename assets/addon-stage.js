// The Meet add-on's main stage (/addon/stage/). It reads nothing from the
// database and needs no sign-in: the teacher's own side panel tells it
// what to show (AddonLib.stageView, through Meet's notifyMainStage), and
// it shows only that, large and calm, ready to be presented. Meet
// delivers a panel's messages only to the same person's stage, so what
// this page shows is always the presenting teacher's choice.
(function () {
  var root = document.querySelector('[data-stage]');
  // Every stage keeps its reactions in a strip at the foot, centered, and
  // ends above it, so nothing they do covers what is shown (Ben, November 11, 2026).
  if (root) root.classList.add('has-strip');
  if (!root) return;
  var A = window.AddonLib, L = window.LiveLib;
  // An open room's words on its stage (PanelWords): its welcome and its end.
  var W = window.PanelWords.words('open');
  Array.prototype.forEach.call(document.querySelectorAll('[data-w]'), function (n) { var t = W[n.getAttribute('data-w')]; if (typeof t === 'string') n.textContent = t; var h = n.getAttribute('data-w-href'); if (h && W[h]) n.href = W[h]; });
  var cfg = window.MEET_ADDON || {};
  var view = null, last = '', heard = false;

  function $(s) { return root.querySelector(s); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }

  // Web addresses in a card's words are links (research/zoom: a site Zoom
  // can't show goes up as a card everyone opens); everything else stays text.
  function linkedText(node, text) {
    node.textContent = '';
    String(text || '').split(/(https:\/\/[^\s<>"]+)/).forEach(function (part, i) {
      if (i % 2) { var a = document.createElement('a'); a.href = part.replace(/[.,;:!?)]+$/, ''); a.textContent = a.href; a.target = '_blank'; a.rel = 'noopener'; node.appendChild(a); node.appendChild(document.createTextNode(part.slice(a.href.length))); }
      else if (part) node.appendChild(document.createTextNode(part));
    });
    return node;
  }
  // A link on the stage inside this site's own panel opens through the
  // panel, which in Zoom hands it to the person's browser (zoom-links.js).
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href][target="_blank"]') : null;
    if (!a) return;
    try { if (window.parent !== window && window.parent.HSZoomLinks && window.parent.HSZoomLinks.open(a.href)) e.preventDefault(); } catch (err) {}
  }, true);
  function show(state) { root.querySelectorAll('.stage-state').forEach(function (s) { s.hidden = s.getAttribute('data-state') !== state; }); }

  var framed = false;
  try { framed = window.self !== window.top; } catch (e) { framed = true; }
  // An open room (ADDON-DESIGN.md): this stage takes what it shows from the
  // room itself, inside Meet or on the room's own page.
  var RL = window.RoomLib, roomCode = RL ? RL.codeOfSearch(location.search) : null;
  // The projector (/stage/?<code>, or ?projector=1): everyone's view of an
  // open room, never a person in it (research/inroom). A short code stands for
  // the room, so it is traded for its code before anything connects.
  var projector = !!document.body.hasAttribute('data-projector') || /[?&]projector=1\b/.test(location.search);
  if (projector && RL && !roomCode) {
    var digits = RL.shortOfSearch(location.search);
    if (digits) RL.resolveShort(function (u) { return fetch(u); }, (window.MEET_ADDON || {}).rooms, digits).then(function (c) { if (c) location.replace(location.pathname + '?' + c + location.hash); else show('outside'); });
  }
  // Framed by this site itself: the room's own page (room-page.js), which
  // holds this stage beside its panel.
  var embedded = false;
  if (framed) { try { embedded = window.parent.location.origin === location.origin; } catch (e) { embedded = false; } }
  var roomPage = !!roomCode && (!framed || embedded);
  if (embedded) root.classList.add('is-embedded');
  // The stage inside this site's own panel (?inpanel=1) takes everything from
  // that panel, so it needs no Meet: in Zoom, Meet's script isn't there
  // (measured December 10, 2026: the cohort's stage said "Open this in
  // Google Meet" in the leader's Zoom tab).
  var panelStage = embedded && /[?&]inpanel=1\b/.test(location.search);
  if (!A || !L || (!roomPage && !panelStage && (!framed || !window.meet || !window.meet.addon))) { show('outside'); return; }

  function clockText(part) {
    var left = part ? A.timeLeft(part.endsAt, Date.now()) : null;
    if (left == null) return '';
    return left ? L.clock(left) : 'Time is up';
  }

  // Every view fits the stage it is shown on, whatever its size (Ben,
  // November 12, 2026: "The content should be responsive to screen size").
  // Type is sized to the stage, with a floor so it stays readable; when a
  // view still runs past the space above the strip (a question with four
  // choices on a laptop-sized stage), the whole view scales down to fit.
  var fitFrame = 0;
  function fitSoon() { cancelAnimationFrame(fitFrame); fitFrame = requestAnimationFrame(fit); }
  function extent(box) {
    var top = Infinity, bottom = -Infinity;
    Array.prototype.forEach.call(box.children, function (k) {
      var r = k.getBoundingClientRect();
      if (!r.height) return;
      top = Math.min(top, r.top); bottom = Math.max(bottom, r.bottom);
    });
    return bottom > top ? bottom - top : 0;
  }
  function fit() {
    var ready = root.querySelector('.stage-ready:not([hidden])');
    if (!ready) return;
    ready.querySelectorAll('.stage-body').forEach(function (b) { b.style.zoom = ''; });
    var body = ready.querySelector('.stage-body:not([hidden])');
    // A view that fills the stage on purpose (the board) is never scaled
    // (found in a learner's real call: the board drew at a third of its size).
    if (!body || body.classList.contains('has-board') || body.querySelector('iframe')) return;
    var cs = getComputedStyle(ready), box = ready.getBoundingClientRect(), head = ready.querySelector('.stage-head');
    var top = head && head.getBoundingClientRect().height ? head.getBoundingClientRect().bottom + (parseFloat(cs.rowGap) || 0) : box.top + (parseFloat(cs.paddingTop) || 0);
    // The stage's own box grows with what is in it, so the window is the limit.
    var room = Math.min(box.bottom, window.innerHeight) - (parseFloat(cs.paddingBottom) || 0) - top;
    var need = extent(body);
    if (room <= 0 || need <= room) return;
    var floor = projector ? 0.86 : 0.4, z = Math.max(floor, room / need);
    for (var i = 0; i < 8; i++) {
      body.style.zoom = String(z);
      if (extent(body) <= room + 1 || z <= floor) break;
      z = Math.max(floor, z * 0.94);
    }
  }
  window.addEventListener('resize', fitSoon);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitSoon);

  (function () {
    var b = document.querySelector('[data-stage-rooms-open]');
    if (b) b.addEventListener('click', function () { try { Promise.resolve(stageClient.loadSidePanel()).catch(function () {}); } catch (e) {} });
  })();
  var moveTick = null;
  // Round one beside round two, by share, with no names.
  function drawRounds(r) {
    $('[data-rounds-prompt]').textContent = r.prompt;
    var ul = $('[data-rounds-list]'); ul.replaceChildren();
    ul.classList.add('counted');
    r.rows.forEach(function (row) {
      var li = el('li');
      li.appendChild(el('span', 'label', row.label));
      [['one', row.one, row.countOne], ['two', row.two, row.countTwo]].forEach(function (x) {
        var bar = el('span', 'bar is-' + x[0]); bar.style.setProperty('--share', x[1] + '%');
        li.appendChild(bar); li.appendChild(el('span', 'count', String(x[2])));
      });
      ul.appendChild(li);
    });
    if (window.QuizView && roomState && roomState.inperson) window.QuizView.stageMarks(ul, r.rows, { choices: roomState.question && roomState.question.choices }, roomState);
  }
  // Table groups: each group's mark and its size, with no names; in a debrief,
  // one group's notes, with no names.
  function drawTables(v) {
    var p = $('[data-tables-prompt]'); p.textContent = v.prompt || ''; p.hidden = !v.prompt;
    var ul = $('[data-tables-list]'); ul.replaceChildren();
    ul.setAttribute('data-count', String(v.marks.length));
    v.marks.forEach(function (m) {
      var li = el('li'); li.appendChild(pjShape(m.mark)); li.appendChild(el('span', 'stage-tables-letter', m.mark)); li.appendChild(el('span', 'stage-tables-size', String(m.size)));
      li.setAttribute('aria-label', 'Group ' + m.mark + ', ' + m.size + (m.size === 1 ? ' person' : ' people'));
      ul.appendChild(li);
    });
  }
  // Photo to the board: the pictures the leader put up, one large or a grid, with no names.
  var photoShown = [], pulseData = null;
  // The trace over whatever the projector shows: only when the leader turned it on, drawn from counts.
  function pulseUp() { return !!(projector && window.PulseLib && roomState && roomState.pulseShow === true && pulseData); }
  function drawPulse() {
    var box = root.querySelector('[data-pulse]'), PU = window.PulseLib;
    if (!box) return;
    var on = !!(projector && PU && roomState && roomState.pulseShow === true && pulseData);
    box.hidden = !on;
    root.classList.toggle('has-pulse', on);
    if (!on) return;
    // The trace replaces the older Agree and Disagree band.
    $('[data-stance]').hidden = true; root.classList.remove('has-stance');
    var v = PU.view(pulseData, Date.now(), { emoji: 4 });
    root.querySelector('[data-pulse-moment]').textContent = 'Reactions: ' + v.label;
    PU.draw(document, root.querySelector('[data-pulse-trace]'), v);
    var ul = root.querySelector('[data-pulse-emoji]'); ul.replaceChildren();
    v.emoji.forEach(function (x) { var r = R.reaction(x.id); ul.appendChild(el('li', null, (r ? r.emoji : '') + ' ' + x.n)); });
  }
  setInterval(function () { if (pulseData) drawPulse(); }, 5000);
  function drawPhotos() {
    var PL = window.PhotoLib, ul = $('[data-photos-grid]');
    ul.replaceChildren();
    var list = photoShown.slice(0, PL ? PL.LIMITS.grid : 9);
    ul.setAttribute('data-count', String(list.length));
    list.forEach(function (p) {
      var li = el('li'), img = document.createElement('img');
      img.src = p.data; img.alt = 'A photo from the room';
      li.appendChild(img); ul.appendChild(li);
    });
  }
  // One group's board, large: its mark and shape, a key of the shapes in it, and the drawing.
  var gShown = null;
  function drawGroupBoard(v) {
    var GB = window.GroupBoard, cv = $('[data-gboard-canvas]');
    if (!GB || !cv) return;
    cv.hidden = !projector;
    var dm = $('[data-gboard-mark]'); dm.replaceChildren(); dm.appendChild(pjShape(v.mark)); dm.appendChild(document.createTextNode(v.mark));
    var size = 0; ((roomState && roomState.tables && roomState.tables.marks) || []).forEach(function (m) { if (m.mark === v.mark) size = m.size; });
    var key = $('[data-gboard-key]'); key.replaceChildren();
    for (var k = 0; k < Math.min(size, GB.COLORS.length); k++) { var li = el('li'); li.appendChild(GB.swatch(document, k, 40)); key.appendChild(li); }
    if (!projector) return;
    var strokes = gShown && gShown.mark === v.mark ? gShown.strokes : [];
    var w = Math.max(240, Math.round(cv.clientWidth * (window.devicePixelRatio || 1))), h = Math.round(w * GB.H / GB.W);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    GB.draw(cv.getContext('2d'), w, h, strokes, { line: 5 });
  }
  window.addEventListener('resize', function () { if (view && view.mode === 'tablesboard') drawGroupBoard(view); });
  function drawDebrief(v) {
    var dm = $('[data-debrief-mark]'); dm.replaceChildren(); dm.appendChild(pjShape(v.mark)); dm.appendChild(document.createTextNode(v.mark));
    var ul = $('[data-debrief-notes]'); ul.replaceChildren();
    var cut = projector && window.ProjectorLib ? window.ProjectorLib.recent(v.notes, window.ProjectorLib.CAPS.debrief) : { shown: v.notes, more: 0 };
    cut.shown.forEach(function (n) { ul.appendChild(el('li', null, n)); });
    if (cut.more) ul.appendChild(el('li', 'stage-more', window.ProjectorLib.moreText(cut.more)));
  }
  // On the projector, a table group's mark has a shape as well as a letter and
  // a color, so a room that cannot tell two colors apart still can tell them.
  function pjShape(mark) {
    var PL = window.ProjectorLib, NS = 'http://www.w3.org/2000/svg';
    if (!projector || !PL) return document.createDocumentFragment();
    var i = PL.groupIndex(mark), svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path');
    svg.setAttribute('class', 'pj-shape'); svg.setAttribute('viewBox', '0 0 100 100'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
    path.setAttribute('d', PL.SHAPES[i]); path.style.fill = 'var(--pj-g' + i + ')';
    svg.appendChild(path);
    return svg;
  }
  function draw() {
    fitSoon();
    root.querySelectorAll('[data-view]').forEach(function (v) { v.hidden = v.getAttribute('data-view') !== view.mode; });
    $('[data-stage-rec]').hidden = !view.recording;
    // Meet can fold a learner's panel away (seen after Join activity on
    // 2026-11-18), and the panel holds Join your room.
    $('[data-stage-rooms]').hidden = !(view.roomsOpen === true && stageClient && stageClient.loadSidePanel);
    var part = view.part;
    // The part sits small at the top when something else has the stage.
    // A clock the leader started shows over whatever the stage shows (found
    // after Week 2: a started clock never appeared on a cohort's stage).
    // A clock the leader started has its own place over every view, since a
    // live app or website covers the part line (found after Week 2).
    var leaderClock = !!(part && part.key === 'clock' && part.endsAt) && view.mode !== 'studio' && view.mode !== 'part';
    $('[data-leader-clock]').hidden = !leaderClock;
    $('[data-part]').hidden = leaderClock || (view.mode === 'part' || view.mode === 'welcome' || view.mode === 'scene' || view.mode === 'app' || view.mode === 'apps' || view.mode === 'doc' || view.mode === 'studio' || view.mode === 'slides' || view.mode === 'blank' || view.mode === 'roomwelcome' || view.mode === 'roomboard' || view.mode === 'roomend' || view.mode === 'video' || view.mode === 'rounds' || view.mode === 'tables' || view.mode === 'tablesdebrief' || view.mode === 'tablesboard' || view.mode === 'calm' || view.mode === 'neighbor' || !part);
    if (view.mode === 'slides') drawSlide(view.slides);
    drawLinks(view.mode === 'slides' ? view.slides.links : null);
    drawAsk();
    if (view.mode === 'scene') {
      var sc = view.scene;
      drawBoard(sc.board || null);
      $('[data-s-eyebrow]').textContent = sc.eyebrow;
      $('[data-s-eyebrow]').hidden = !sc.eyebrow;
      $('[data-s-title]').textContent = sc.title;
      var lines = $('[data-s-lines]'); lines.replaceChildren();
      // Long words get a smaller size rather than a cut (found in the live
      // Meet test: a Writing part's instructions ended mid-word).
      sc.lines.forEach(function (t) { lines.appendChild(el('p', 'stage-what' + (t.length > 240 ? ' is-long' : ''), t)); });
      var items = $('[data-s-items]'); items.replaceChildren();
      items.hidden = !sc.items.length;
      items.classList.toggle('many', sc.items.length > 4);
      sc.items.forEach(function (t) { var li = el('li'); li.appendChild(el('span', 'label', t)); items.appendChild(li); });
      $('[data-s-note]').hidden = !sc.note;
      $('[data-s-note]').textContent = sc.note || '';
    }
    $('[data-part-name]').textContent = part ? part.name : '';
    // Until its own panel speaks, this stage cannot know where the session is
    // (each person's stage shows only what their panel sends), so it never
    // claims the session has not begun (Ben, November 12, 2026: it "continues
    // to show even though the leader has started the class").
    // Only the part's own name over a part: everything on this stage is now,
    // so "Now" told no one anything (Ben, November 12, 2026).
    $('[data-part-kicker]').textContent = view.roomClock || part ? '' : heard ? 'Welcome' : '';
    $('[data-part-kicker]').hidden = !!view.roomClock || !!part || !heard;
    $('[data-part-big]').textContent = view.roomClock ? (part.name || 'Time left') : part ? part.name : heard ? 'The session begins soon.' : 'Joining the session…';
    if (view.mode === 'card') linkedText($('[data-card-body]'), view.card.body);
    if (view.mode === 'check') {
      $('[data-prompt]').textContent = view.prompt;
      $('[data-shown]').hidden = !view.shown;
      $('[data-shown-text]').textContent = view.shown ? view.shown.text : '';
      $('[data-shown-reason]').hidden = !(view.shown && view.shown.reason);
      $('[data-shown-reason]').textContent = view.shown && view.shown.reason ? view.shown.reason : '';
      $('[data-shown-who]').hidden = !(view.shown && view.shown.who);
      $('[data-shown-who]').textContent = view.shown && view.shown.who ? '\u2014 ' + view.shown.who : '';
      // A learner who can answer reads what to do; everyone else, what it is.
      $('[data-check-kicker]').textContent = A.checkKicker(view);
      $('[data-check-kicker]').hidden = !$('[data-check-kicker]').textContent;
      // With the results shown, the bars come from them (an order is
      // sorted, first place at the top); before, the choices alone.
      var count = view.count;
      var mine = view.mine || {}, picks = mine.picks || (mine.choice ? [mine.choice] : []);
      // Anyone who can still answer gets the choices as buttons, in their own
      // order, with the counts beside them once shown (Week 2: a question
      // planned with its results showing drew only bars, and nobody could answer).
      // One place to answer (Ben, December 11, 2026): a choice, a scale, a set, or words are answered in the panel; the stage shows the question and, once answered, how everyone has.
      var pickable = false;
      // A sort's cards are drawn by drawSort, never as a list of choices.
      var sorting = view.kind === 'sort' || view.kind === 'weigh' || view.kind === 'spend' || view.kind === 'tie';
      var byLabel = {};
      if (count) count.rows.forEach(function (r) { byLabel[r.label] = r; });
      var rows = sorting ? [] : pickable ? view.choices.map(function (c) { return Object.assign({}, byLabel[c] || {}, { label: c }); })
        : count && count.rows.length ? count.rows : (view.choices || []).map(function (c) { return { label: c }; });
      var ul = $('[data-choices]'); ul.replaceChildren();
      ul.hidden = !rows.length;
      ul.classList.toggle('many', rows.length > 4);
      // Long choices take two wide columns, and the question a smaller
      // size, so all of them stay in the frame (found in the loop's live
      // Meet test: eight long choices ran off the stage).
      var long = rows.some(function (r) { return String(r.label || '').length > 40; });
      ul.classList.toggle('long', long);
      root.querySelector('[data-view="check"]').classList.toggle('has-long', long || String(view.prompt || '').length > 90);
      // A scale reads as one row of points, not a tall list.
      ul.classList.toggle('scale', view.kind === 'scale' && !(count && count.rows.length));
      ul.classList.toggle('is-pickable', !!pickable);
      rows.forEach(function (row, n) {
        var li = el('li');
        if (pickable) {
          var pick = el('button', 'stage-pick'); pick.type = 'button';
          pick.setAttribute('aria-pressed', String(picks.indexOf(n + 1) >= 0));
          pick.appendChild(el('span', 'label', row.label));
          pick.addEventListener('click', function () {
            var on = picks.indexOf(n + 1) >= 0, next = view.kind === 'multi' ? (on ? picks.filter(function (x) { return x !== n + 1; }) : picks.concat([n + 1])) : null;
            act(view.kind === 'multi' ? { a: 'answer', id: view.id, picks: next } : { a: 'answer', id: view.id, choice: n + 1 });
          });
          li.appendChild(pick);
          if (count && row.text != null) {
            var pbar = el('span', 'bar'); pbar.style.setProperty('--share', row.share + '%');
            li.appendChild(pbar); li.appendChild(el('span', 'count', row.text));
          }
          ul.appendChild(li);
          return;
        }
        li.appendChild(el('span', 'label', row.label));
        if (count && row.text != null) {
          var bar = el('span', 'bar'); bar.style.setProperty('--share', row.share + '%');
          // The first time this was asked (R17), as a faint bar beneath.
          if (row.before != null) { bar.classList.add('has-before'); bar.style.setProperty('--before', row.before + '%'); }
          li.appendChild(bar);
          li.appendChild(el('span', 'count', row.text));
        }
        ul.appendChild(li);
      });
      ul.classList.toggle('counted', !!(count && count.rows.length));
      if (window.QuizView && roomState && roomState.inperson) window.QuizView.stageMarks(ul, rows, view, roomState);
      drawDots(view);
      drawSort(view);
      drawHeft(view);
      drawStones(view);
      drawTies(view);
      drawWriting();
      // Once a learner's answer is saved, their stage says so (Week 2: nobody
      // could tell whether pressing had answered).
      var ap = $('[data-answer-panel]'), saved = L.hasAnswer(view.mine);
      if (!ap.dataset.base) ap.dataset.base = ap.textContent;
      // Only a learner who can answer reads a line here: that their answer is
      // in, or, for an order (answered in the panel), where to answer.
      var inPanel = view.answerable && ['rank', 'choice', 'scale', 'multi', 'short', 'words'].indexOf(view.kind) >= 0 && !saved;
      if (inPanel && view.kind !== 'rank') ap.dataset.base = 'Answer in your Human Shaped panel.'; else if (inPanel) ap.dataset.base = 'Put these in order in your Human Shaped panel.';
      ap.textContent = view.answerable && saved && tiesPending && !tiesPending.mine.length ? TIES_COUNT : view.answerable && saved && heftPending && !heftPending.mine.some(Boolean) ? STILL_COUNTS : view.answerable && saved ? (count && count.early && view.kind !== 'weigh' && view.kind !== 'spend' && view.kind !== 'tie' ? 'Your answer is in. Here is how everyone has answered so far.' : IS_IN) : ap.dataset.base;
      ap.classList.toggle('is-in', !!(view.answerable && saved));
      ap.hidden = !((view.answerable && saved) || inPanel);
      var words = $('[data-words]'); words.replaceChildren();
      words.hidden = !(count && count.words.length);
      var wcut = count && projector && window.ProjectorLib ? window.ProjectorLib.top(count.words, window.ProjectorLib.CAPS.words) : { shown: count ? count.words : [], more: 0 };
      wcut.shown.forEach(function (w) { words.appendChild(el('li', 'size-' + w.size, w.word)); });
      if (wcut.more) words.appendChild(el('li', 'stage-more', window.ProjectorLib.moreText(wcut.more)));
      $('[data-count-note]').hidden = !(count && count.note);
      $('[data-count-note]').textContent = count && count.note ? count.note : '';
      $('[data-count-total]').hidden = !count;
      $('[data-rerun-key]').hidden = !(count && count.rows.some(function (r) { return r.before != null; }));
      $('[data-count-total]').textContent = count ? (view.kind === 'dot' ? L.counted(count.total, 'person', 'people') + ' placed dots so far, with no names.'
        : view.kind === 'mark' ? L.counted(count.total, 'person', 'people') + ' marked so far, with no names.' + (count.more ? ' Showing ' + count.marks.length + ' of ' + (count.marks.length + count.more) + ' marks.' : '')
        : view.kind === 'sort' ? L.counted(count.total, 'person', 'people') + ' sorted so far, with no names.'
        : view.kind === 'weigh' ? L.counted(count.total, 'person', 'people') + ' weighed in so far, with no names.'
        : view.kind === 'spend' ? L.counted(count.total, 'person', 'people') + ' placed stones so far, with no names.'
        : view.kind === 'tie' ? L.counted(count.total, 'person', 'people') + ' tied ideas so far, with no names.'
        : L.counted(count.total, 'answer', 'answers') + ' so far, with no names.') : '';
      hideWhileWriting();
    } else { drawDots(null); drawSort(null); drawHeft(null); drawStones(null); drawTies(null); }
    if (view.mode === 'rounds') drawRounds(view.rounds);
    if (view.mode === 'tables') drawTables(view);
    if (view.mode === 'tablesdebrief') drawDebrief(view);
    if (view.mode === 'tablesboard') drawGroupBoard(view);
    if (view.mode === 'photos') drawPhotos();
    // Look up and Turn to your neighbor: the clock redraws itself each half second, saying nothing to the room.
    clearTimeout(moveTick);
    if (view.mode === 'calm') $('[data-calm-word]').textContent = view.word;
    if (view.mode === 'neighbor') {
      $('[data-neighbor-prompt]').textContent = view.prompt;
      $('[data-neighbor-clock]').textContent = view.text;
      if (roomPage) moveTick = setTimeout(function () { roomDraw(); }, 500);
    }
    if (view.mode === 'rooms') drawRooms(view.rooms);
    if (view.mode === 'path') {
      var pr = $('[data-path-rows]'); pr.replaceChildren();
      view.path.rows.forEach(function (row) {
        var li = el('li');
        li.appendChild(el('span', 'count', String(row.count)));
        var col = el('span', 'col'); var bar = el('span', 'bar'); bar.style.setProperty('--share', row.share + '%'); col.appendChild(bar); li.appendChild(col);
        li.appendChild(el('span', 'label', row.label));
        pr.appendChild(li);
      });
      $('[data-path-note]').textContent = view.path.sharing
        ? L.counted(view.path.sharing, 'person', 'people') + ' shared their stage on the path. Anyone can, from the panel.'
        : 'Nobody has said where they are yet. Anyone can, from the panel.';
    }
    if (view.mode === 'welcome') {
      var w = view.welcome;
      $('[data-w-cohort]').textContent = w.cohort;
      var wname = w.name || (w.week ? 'Week ' + w.week : w.week === 0 ? 'Prep' : '');
      $('[data-w-week]').textContent = wname + (w.title ? (wname ? ': ' : '') + w.title : '');
      $('[data-w-challenge]').hidden = !w.challenge;
      $('[data-w-challenge]').textContent = w.challenge || '';
      $('[data-w-first]').hidden = !w.first;
      $('[data-w-first]').textContent = w.first ? 'First: ' + w.first.name + '. ' + (w.first.what || '') : '';
    }
    drawApp(view.mode === 'app' ? view : null);
    drawDoc(view.mode === 'doc' ? view : null);
    drawApps(view.mode === 'apps' ? view : null);
    // A dot or mark question's picture is its field, drawn by drawDots, never beside it.
    var besides = view.mode === 'check' && view.kind !== 'dot' && view.kind !== 'mark';
    drawBeside(besides && view.doc ? view.doc : null, besides && !view.doc && view.slide ? view.slide : null);
    if (view.mode === 'people') {
      var pl = $('[data-people-list]'); pl.replaceChildren();
      pl.classList.toggle('many', view.who.length > 3);
      view.who.forEach(function (n) { pl.appendChild(el('li', null, n)); });
      $('[data-people-audience]').hidden = !view.audience;
      $('[data-people-audience]').textContent = view.audience || '';
    }
    if (view.mode === 'room') {
      $('[data-room-name]').textContent = view.room.name;
      $('[data-room-people]').textContent = view.room.people.join(', ');
      $('[data-room-shows]').hidden = !view.room.shows;
      $('[data-room-shows]').textContent = view.room.shows || '';
      var dl = $('[data-room-answers]'); dl.replaceChildren();
      view.room.items.forEach(function (x) { if (x.q) dl.appendChild(el('dt', null, x.q)); dl.appendChild(el('dd', null, x.a)); });
    }
    if (view.mode === 'answer') {
      $('[data-answer-prompt]').textContent = view.answer.prompt;
      $('[data-answer-text]').textContent = view.answer.text;
      $('[data-answer-text]').hidden = !view.answer.text;
      $('[data-answer-reason]').hidden = !view.answer.reason;
      $('[data-answer-reason]').textContent = view.answer.reason || '';
      $('[data-answer-who]').hidden = !view.answer.who;
      $('[data-answer-who]').textContent = view.answer.who ? '— ' + view.answer.who : '';
    }
    drawPicked(view.mode === 'answer' ? view.answer : null);
    if (view.mode === 'person') {
      $('[data-person-who]').textContent = view.who;
      $('[data-person-say]').hidden = !view.say;
      $('[data-person-say]').textContent = view.say ? 'say it like ' + view.say : '';
      $('[data-person-audience]').hidden = !view.audience;
      $('[data-person-audience]').textContent = view.audience || '';
    }
    drawPage(view.mode === 'page' ? view : null);
    drawVideo(view.mode === 'video' ? view : null);
    drawTogether(view.mode === 'roomdraw');
    if (view.mode === 'roomboard') drawRoomBoard();
    if (view.mode === 'roomwelcome') drawRoomWelcome();
    drawStudio(view.mode === 'studio' ? view.studio : null);
    if (view.mode === 'tab') drawTab(view);
    if (view.mode === 'item') {
      $('[data-who]').textContent = view.who;
      $('[data-what]').textContent = view.what;
      $('[data-note]').hidden = !view.note;
      $('[data-note]').textContent = view.note || '';
      $('[data-audience]').hidden = !view.audience;
      $('[data-audience]').textContent = view.audience ? 'What to show: ' + view.audience : '';
    }
    tick();
  }

  // The rooms (ADDON-DESIGN.md, "The rooms"): a card per breakout room that
  // fills the stage, so eight rooms still read beside a tile. While rooms run,
  // who is where (the leader's stage only), the newest answers, the room
  // board's step, and a call for the leader; at the debrief, the thing each
  // room marked to show, and which have been up.
  var inZoomStage = false; try { var ZP = window.parent; inZoomStage = ZP !== window && (!!(ZP.HSZoomSide && ZP.HSZoomSide.active) || !!ZP.HSZoomRoom || !!(ZP.document && ZP.document.body && ZP.document.body.classList.contains('in-zoom')) || /[?&](in|from)=zoom(&|$)/.test(ZP.location.search)); } catch (e) {}
  var PEOPLE_WORDS = { notopen: 'no Human Shaped', missing: 'not here yet', visiting: 'visiting', other: inZoomStage ? 'Zoom name' : 'Meet name' };
  function drawRooms(v) {
    var grid = $('[data-rooms-grid]'), foot = $('[data-rv-foot]'), debrief = v.phase === 'debrief';
    grid.replaceChildren(); foot.replaceChildren();
    var n = v.rooms.length;
    grid.setAttribute('data-n', String(n > 8 ? 'many' : n));
    grid.classList.toggle('is-debrief', debrief);
    $('[data-rv-kicker]').textContent = debrief ? 'The rooms, back together' : 'The rooms';
    var ends = $('[data-rv-ends]');
    ends.setAttribute('data-rooms-ends', !debrief && v.endsAt ? String(v.endsAt) : '');
    if (!n) grid.appendChild(el('li', 'stage-quiet', 'No room has opened yet.'));
    var states = {};
    v.rooms.forEach(function (r) {
      // A room given more time is still running at the debrief, on its own
      // clock (The rooms, rule 16).
      var back = debrief && !r.running;
      var li = el('li', 'rv-card' + (r.asking ? ' is-asking' : '') + (r.shown ? ' is-shown' : '') + (back && !r.pick ? ' is-unmarked' : ''));
      var head = el('div', 'rv-card-head');
      head.appendChild(el('h2', null, r.name));
      if (r.asking) head.appendChild(el('span', 'rv-flag', 'Asks for the leader'));
      else if (r.shown) head.appendChild(el('span', 'rv-flag is-quiet', 'Shown'));
      if (r.endsAt) {
        var own = el('span', 'rv-flag rv-card-clock' + (debrief ? '' : ' is-quiet'));
        own.setAttribute('data-rooms-ends', String(r.endsAt));
        head.appendChild(own);
      }
      li.appendChild(head);
      if (r.prompt) li.appendChild(el('p', 'rv-prompt', r.prompt));
      if (r.people.length) {
        var ul = el('ul', 'rv-people');
        r.people.forEach(function (p) {
          var chip = el('li', p.state ? 'is-' + p.state : null, p.name);
          if (p.state && PEOPLE_WORDS[p.state]) { states[p.state] = true; chip.setAttribute('aria-label', p.name + ', ' + PEOPLE_WORDS[p.state]); }
          else if (p.state === 'in') states.in = true;
          ul.appendChild(chip);
        });
        li.appendChild(ul);
      }
      if (back) li.appendChild(el('p', 'rv-pick', r.pick || 'Nothing marked to show'));
      var answers = r.answers;
      if (answers.length) {
        var dl = el('dl', 'rv-answers');
        // A marked answer's label already names its question.
        var named = back && /^Their answer to/.test(r.pick || '');
        answers.forEach(function (x) { if (x.q && !named) dl.appendChild(el('dt', null, x.q)); dl.appendChild(el('dd', null, x.a)); });
        li.appendChild(dl);
        if (r.more && !back) li.appendChild(el('p', 'rv-more', '+' + r.more + (r.more === 1 ? ' more answer' : ' more answers')));
      } else if (!back && r.sharing) li.appendChild(el('p', 'rv-drawn', 'Sharing its screen'));
      else if (!back && r.drawn) li.appendChild(el('p', 'rv-drawn', 'Work on their board'));
      else if (!back) li.appendChild(el('p', 'rv-none', 'Nothing saved yet'));
      if (r.board) li.appendChild(el('p', 'rv-board', 'Board: ' + r.board));
      grid.appendChild(li);
    });
    // The footer: how many rooms answered each question, or, at the debrief,
    // how many marked something; and, on the leader's stage, what each kind
    // of name means, because a chip's outline cannot say it.
    if (debrief) {
      var marked = v.rooms.filter(function (r) { return r.pick; }).length;
      if (n) foot.appendChild(el('p', null, marked + ' of ' + n + (n === 1 ? ' room' : ' rooms') + ' marked something to show'));
    } else if (v.questions.length) {
      var q = el('p', 'rv-counts');
      q.appendChild(el('span', 'rv-counts-label', 'Answered'));
      v.questions.forEach(function (x) {
        var s = el('span', 'rv-count' + (x.of && x.n >= x.of ? ' is-all' : ''), x.label + ' ' + x.n + ' of ' + x.of);
        if (x.q) s.title = x.q;
        q.appendChild(s);
      });
      foot.appendChild(q);
    }
    var keys = ['notopen', 'missing', 'visiting', 'other'].filter(function (k) { return states[k]; });
    if (keys.length) {
      var lg = el('p', 'rv-legend');
      if (states.in) lg.appendChild(el('span', 'is-in', 'in the call'));
      keys.forEach(function (k) { lg.appendChild(el('span', 'is-' + k, PEOPLE_WORDS[k])); });
      foot.appendChild(lg);
    }
    foot.hidden = !foot.childElementCount;
  }

  // A slide, drawn from the deck's text by the deck kit (tools/deck-kit). The
  // deck is drawn once and each slide kept, so moving through it is instant,
  // and the words are read out for anyone who cannot see the picture.
  var deckText = null, deckSlides = [], deckWords = [], shownKey = null, shownAt = null;
  function kit() { return window.SlidesLib.kit(window.DeckKit); }
  function drawSlide(d) {
    var box = $('[data-slide]');
    if (d.text !== deckText) {
      deckText = d.text; shownKey = null;
      try { deckSlides = window.SlidesLib.render(kit(), d.text); deckWords = kit().words(d.text); window.SlidesLib.pictures(d.text).forEach(function (pic, i) { if (pic) deckWords[i] = [pic.alt || 'A picture']; }); }
      catch (e) { console.log('[stage] the slides did not draw: ' + (e && e.message)); deckSlides = []; deckWords = []; }
    }
    var at = Math.min(d.at, Math.max(0, deckSlides.length - 1));
    var key = at + ':' + d.shown + ':' + (Array.isArray(d.who) ? d.who.join('|') : '');
    if (key === shownKey) return;
    shownKey = key;
    var svg = deckSlides[at] || '';
    if (d.shown) { try { svg = kit().frame(d.text, at, d.shown); } catch (e) {} }
    // A kinetic slide is drawn in 3D on this stage (assets/kinetic-kit.js);
    // where it cannot be, the same slide stays still.
    var moving = !!window.KineticKit && window.KineticKit.show(box, d.text, at, d.shown, svg);
    if (!moving) box.innerHTML = svg;
    box.setAttribute('aria-label', (deckWords[at] || []).join('. '));
    var who = $('[data-slide-who]'), names = Array.isArray(d.who) ? d.who : [];
    who.hidden = !names.length;
    who.textContent = names.join(', ');
    // A new slide fades in; a point arriving on the same slide does not.
    box.classList.toggle('is-new', at !== shownAt);
    shownAt = at;
  }

  // The board in its own frame, made once per board so a new message (a
  // clock tick, a title edit) never reloads it while people draw.
  var boardSrc = null;
  // Everyone's own working copy of a person's app. The frame stays put through
  // every later message, or a person's place in the app would be lost.
  // The part's slide in a corner of an app or a screen; each person can hide
  // it on their own stage, and it comes back with the next slide.
  var cornerKey = null, cornerHidden = null;
  function drawCorner(slide) {
    var box = $('[data-app-corner]');
    if (!box) return;
    var key = slide ? slide.at + ':' + slide.shown + ':' + slide.text.length : null;
    if (!slide || cornerHidden === key) { box.hidden = true; return; }
    box.hidden = false;
    if (key === cornerKey) return;
    cornerKey = key;
    var svg = '';
    try { svg = slide.shown ? kit().frame(slide.text, slide.at, slide.shown) : (window.SlidesLib.render(kit(), slide.text)[slide.at] || ''); } catch (e) {}
    $('[data-app-corner-slide]').innerHTML = svg;
  }
  (function () {
    var h = document.querySelector('[data-app-corner-hide]');
    if (h) h.addEventListener('click', function () { cornerHidden = cornerKey; $('[data-app-corner]').hidden = true; });
  })();
  var appUrl = null, screenWatch = null, screenDb = null;
  function stopScreen() { if (screenWatch) { screenWatch.stop(); screenWatch = null; } }
  function drawApp(v) {
    var box = $('[data-app-frame]');
    drawCorner(v && v.slide ? v.slide : null);
    if (!v) { if (appUrl) { appUrl = null; stopScreen(); box.replaceChildren(); } return; }
    $('[data-app-who]').textContent = v.who;
    $('[data-app-open]').href = v.url;
    $('[data-app-note]').textContent = v.audience || v.note || '';
    if (v.url === appUrl) return;
    appUrl = v.url;
    stopScreen();
    // A screen someone shares from their /share/ window: the stage becomes
    // their screen (assets/screen-share.js), streamed to this stage alone.
    var screenId = window.ScreenShare && window.ScreenShare.idOf(v.url);
    $('[data-app-open]').hidden = !!screenId;
    $('[data-app-kind]').textContent = screenId ? 'screen' : 'app';
    if (screenId && window.supabase && window.HUB) {
      if (!screenDb) screenDb = window.supabase.createClient(window.HUB.url, window.HUB.key, { auth: { persistSession: false, autoRefreshToken: false } });
      var wrap = document.createElement('div'); wrap.className = 'stage-screen';
      var video = document.createElement('video'); video.autoplay = true; video.muted = true; video.playsInline = true;
      var canvas = document.createElement('canvas'); canvas.hidden = true;
      var line = document.createElement('p'); line.className = 'stage-screen-line';
      var press = document.createElement('button'); press.type = 'button'; press.className = 'btn-primary stage-screen-press'; press.textContent = 'Press to watch'; press.hidden = true;
      press.addEventListener('click', function () { Promise.resolve(video.play()).then(function () { press.hidden = true; line.hidden = true; }, function () {}); });
      wrap.appendChild(video); wrap.appendChild(canvas); wrap.appendChild(line); wrap.appendChild(press);
      box.replaceChildren(wrap);
      var words = { waiting: 'Connecting to ' + v.who + '’s screen…', showing: '', blocked: 'This network will not carry the screen. ' + v.who + ' can share with ' + (inZoomStage ? 'Zoom’s own Share' : 'Meet’s own Present') + ' now.', ended: v.who + ' stopped sharing.' };
      screenWatch = window.ScreenShare.watch({ db: screenDb, id: screenId, video: video, canvas: canvas, onState: function (st, detail) {
        press.hidden = st !== 'press';
        var t = st === 'noframes' ? 'Connected to ' + v.who + '’s screen, but no picture yet (' + detail + ').' : words[st] || '';
        line.textContent = t; line.hidden = !t;
      } });
      return;
    }
    var f = document.createElement('iframe');
    f.src = v.url;
    f.title = v.who + '’s app';
    f.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads');
    f.setAttribute('allow', 'clipboard-read; clipboard-write');
    box.replaceChildren(f);
  }

  // Two or three apps side by side; each frame stays while its app does.
  var appsKey = null;
  function drawApps(v) {
    var grid = $('[data-apps-grid]');
    var key = v ? v.apps.map(function (a) { return a.url; }).join(' ') : null;
    if (key === appsKey) return;
    appsKey = key;
    grid.replaceChildren();
    if (!v) return;
    grid.style.setProperty('--apps', String(v.apps.length));
    v.apps.forEach(function (a) {
      var cell = el('div', 'stage-apps-cell');
      var bar = el('div', 'stage-app-bar');
      bar.appendChild(el('strong', null, a.who + '’s app'));
      var open = el('a', 'stage-app-open', 'Open'); open.href = a.url; open.target = '_blank'; open.rel = 'noopener';
      bar.appendChild(open);
      var box = el('div', 'stage-app-frame');
      var f = document.createElement('iframe');
      f.src = a.url; f.title = a.who + '’s app';
      f.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads');
      box.appendChild(f);
      cell.appendChild(bar); cell.appendChild(box);
      grid.appendChild(cell);
    });
  }

  // A part's material beside its open question, so people answer with it in view.
  var besideSrc = null;
  function drawBeside(doc, slide) {
    var side = $('[data-beside]'), box = $('[data-beside-frame]');
    side.hidden = !doc && !slide;
    root.classList.toggle('has-beside', !!(doc || slide));
    if (!doc && !slide) root.classList.remove('beside-big');
    // The bar keeps Enlarge for a slide too; the link is a document's.
    $('[data-beside-name]').hidden = !doc && !slide;
    $('[data-beside-open]').hidden = !doc;
    side.classList.toggle('is-slide', !doc && !!slide);
    if (!doc && slide) {
      $('[data-beside-name]').textContent = 'This part’s slide';
      var key = 'slide:' + slide.at + ':' + slide.shown + ':' + slide.text.length;
      if (key === besideSrc) return;
      besideSrc = key;
      var svg = '';
      try { svg = slide.shown ? kit().frame(slide.text, slide.at, slide.shown) : (window.SlidesLib.render(kit(), slide.text)[slide.at] || ''); } catch (e) {}
      // A kinetic slide moves here as it does full size (Week 4: a pile
      // drew as one still bullet beside the question).
      var moving = !!window.KineticKit && window.KineticKit.show(box, slide.text, slide.at, slide.shown, svg);
      if (!moving) box.innerHTML = svg;
      return;
    }
    if (window.KineticKit && box.__kinetic) window.KineticKit.drop(box);
    if (!doc) { if (besideSrc) { besideSrc = null; box.replaceChildren(); } return; }
    $('[data-beside-name]').textContent = doc.name;
    $('[data-beside-open]').href = doc.url;
    if (doc.url === besideSrc) return;
    besideSrc = doc.url;
    root.classList.remove('beside-big');
    box.replaceChildren(docElement(doc));
  }
  // Put a dot on it, and Mark it up: the part's picture or slide is the
  // field. A learner places their own dots, or draws their own marks, on it
  // here and their panel saves them; once the leader shows the results,
  // everyone's appear on it, with no names.
  // Sort into groups: before the results, a learner sorts the cards into the
  // piles here, by tapping or dragging, and their panel saves the sort once
  // every card is in a pile; with the results shown, how many put each card
  // in each pile. A learner whose sort is in keeps their piles, still
  // movable, beside the class's grid (Ben, December 4, 2026: "Their sort
  // beside the class's"); moving a card sends the sort again.
  var sortKey = null, sortApi = null, sortPending = null, sortGridKey = null, sortGrid = null, sortShape = null;
  function drawSort(v) {
    var box = $('[data-sort]'), QV = window.QuestionView, what = L.sortStage(v);
    if (!box) return;
    if (!what || !QV || !QV.sortField || !v.piles) {
      box.hidden = true;
      if (sortShape) { box.replaceChildren(); sortKey = null; sortApi = null; sortPending = null; sortGridKey = null; sortGrid = null; sortShape = null; }
      return;
    }
    box.hidden = false;
    var cards = what.results ? v.count.cards : null;
    if (cards) {
      var rkey = v.id + '|' + JSON.stringify(cards);
      if (rkey !== sortGridKey || !sortGrid) { sortGridKey = rkey; sortGrid = QV.sortResults({ piles: v.piles, cards: cards }); }
    } else { sortGridKey = null; sortGrid = null; }
    if (what.field) {
      var mine = v.mine && v.mine.sorted ? v.mine.sorted : [];
      // What this person is sorting stays while it is incomplete or being saved.
      if (sortPending && sortPending.id === v.id && (sortPending.left || Date.now() - sortPending.at < 4000) && JSON.stringify(mine) !== JSON.stringify(sortPending.sorted)) mine = sortPending.sorted;
      else sortPending = null;
      var key = [v.id, v.answerable, v.piles.join('/'), (v.choices || []).join('/')].join('|');
      if (key === sortKey && sortApi) sortApi.set(mine);
      else {
        sortKey = key;
        sortApi = QV.sortField({
          piles: v.piles, cards: v.choices || [], mine: mine, layout: 'columns',
          onChange: v.answerable ? function (s) {
            var left = s.filter(function (x) { return !x; }).length;
            sortPending = { id: v.id, sorted: s, at: Date.now(), left: left };
            if (!left) act({ a: 'answer', id: v.id, sorted: s });
          } : null
        });
      }
    } else { sortKey = null; sortApi = null; sortPending = null; }
    var shape = (what.field ? 'f' : '') + (what.results ? 'r' : '');
    box.classList.toggle('many', (v.choices || []).length > 6);
    box.classList.toggle('is-compare', shape === 'fr');
    var want = shape === 'fr' ? [sortApi.el, sortGrid] : [shape === 'r' ? sortGrid : sortApi.el];
    var have = Array.prototype.map.call(box.querySelectorAll('.sort-side-body'), function (b) { return b.firstChild; });
    if (shape === sortShape && (shape === 'fr' ? have[0] === want[0] && have[1] === want[1] : box.firstChild === want[0])) return;
    // New counts replace the grid alone, so a card being moved stays put.
    if (shape === sortShape && shape === 'fr' && have[0] === want[0] && have.length === 2) { box.querySelectorAll('.sort-side-body')[1].replaceChildren(want[1]); return; }
    sortShape = shape;
    if (shape !== 'fr') { box.replaceChildren(want[0]); return; }
    var side = function (name, body) {
      var s = document.createElement('section'); s.className = 'sort-side';
      var h = document.createElement('h3'); h.className = 'sort-side-name'; h.textContent = name;
      var b = document.createElement('div'); b.className = 'sort-side-body'; b.appendChild(body);
      s.append(h, b); return s;
    };
    var wrap = document.createElement('div'); wrap.className = 'sort-compare';
    wrap.append(side('Yours', want[0]), side('Everyone', want[1]));
    box.replaceChildren(wrap);
  }
  // Weigh it up (ADDON-DESIGN.md, Weight and touch): before the results, a
  // learner loads their own balance here and their panel saves it as it
  // changes; with the results, everyone's weight lands on one balance as it
  // comes in. What the leader takes off comes off every stage. Anyone may also
  // take a reason off their own, to see what it was holding up.
  var STILL_COUNTS = 'Your last answer still counts until you put a reason on.', IS_IN = 'Your answer is in. You can change it until the question closes.';
  var heftKey = null, heftApi = null, heftPending = null, heftTimer = null, heftOff = [], heftSent = '', heftOf = null, heftButton = null, heftSeen = null, heftHand = 0, heftWait = null, heftFresh = null;
  function drawHeft(v) {
    var box = $('[data-heft-stage]');
    if (!box) return;
    if (!v || v.kind !== 'weigh' || !v.sides || !window.Heft) {
      box.hidden = true;
      if (heftKey) { box.replaceChildren(); heftKey = null; heftApi = null; heftPending = null; heftOff = []; heftOf = null; clearTimeout(heftWait); }
      return;
    }
    box.hidden = false;
    // Nobody's balance is taken from under their hand (AddonLib.heftTurn).
    var ready = !!(v.count && v.count.weights), hand = heftApi && heftApi.held() ? Date.now() : heftHand;
    heftOf = A.heftTurn(heftOf, { id: v.id, all: ready, early: !!(v.count && v.count.early), answered: L.hasAnswer(v.mine), open: !!v.answerable, lifted: v.lifted }, hand, Date.now());
    heftSeen = v;
    clearTimeout(heftWait);
    if (heftOf.due) heftWait = setTimeout(function () { drawHeft(heftSeen); }, 1000);
    var together = heftOf.everyone, can = v.answerable && !together;
    function turn() {
      if (!heftButton) { heftButton = el('button', 'btn-secondary heft-turn'); heftButton.type = 'button'; heftButton.addEventListener('click', function () { heftOf.all = !heftOf.all; heftOf.due = false; drawHeft(heftSeen); }); }
      heftButton.textContent = !together ? 'See everyone’s' : L.hasAnswer(v.mine) ? 'Change mine' : 'Weigh mine';
      heftButton.hidden = !(v.answerable && ready);
    }
    var key = [v.id, together, can, v.sides.join('/'), v.choices.join('/')].join('|');
    // A change the leader makes for everyone starts each person's own look again.
    var sent = JSON.stringify(v.lifted || []);
    if (sent !== heftSent || heftFresh !== v.id) { heftSent = sent; heftOff = []; heftFresh = v.id; }
    var mine = v.mine && v.mine.weighed ? v.mine.weighed : [];
    // Everything taken off is not an answer, so it stays here until there is one.
    if (heftPending && heftPending.id === v.id && (Date.now() - heftPending.at < 6000 || !heftPending.mine.some(Boolean)) && JSON.stringify(mine) !== JSON.stringify(heftPending.mine)) mine = heftPending.mine;
    else heftPending = null;
    function off() { return (v.lifted || []).concat(heftOff.filter(function (n) { return (v.lifted || []).indexOf(n) < 0; })); }
    turn();
    if (key === heftKey && heftApi) return heftApi.set(together ? { rows: v.count.weights, lifted: off(), fixed: v.lifted || [] } : { mine: mine });
    heftKey = key;
    var had = !!v.count && v.count.total > 0;
    heftApi = window.Heft.scene({
      sides: v.sides, reasons: v.choices, words: true, enter: had, waiting: !together && !can,
      rows: together ? v.count.weights : [], lifted: together ? off() : [], fixed: together ? v.lifted || [] : [], mine: mine,
      onChange: can ? function (m) {
        heftHand = Date.now();
        heftPending = { id: v.id, mine: m, at: Date.now() };
        clearTimeout(heftTimer);
        if (L.hasAnswer(heftSeen.mine)) $('[data-answer-panel]').textContent = m.some(Boolean) ? IS_IN : STILL_COUNTS;
        if (m.some(Boolean)) heftTimer = setTimeout(function () { act({ a: 'answer', id: v.id, weighed: m }); }, 500);
      } : null,
      onLift: together ? function (n, on) {
        if (!on && JSON.parse(heftSent).indexOf(n) >= 0) return;
        heftOff = heftOff.filter(function (x) { return x !== n; }).concat(on ? [n] : []);
        heftApi.set({ lifted: JSON.parse(heftSent).concat(heftOff) });
      } : null
    });
    box.replaceChildren(heftApi.el, heftButton);
  }
  // Place your stones (ADDON-DESIGN.md, Weight and touch): a person's own stones
  // go where they put them, everyone's gather above a closed gate, and when the
  // answers show the gate opens and all of them fall. One scene from start to
  // end, so what falls is what was waiting.
  var stonesKey = null, stonesApi = null, stonesOf = null, stonesButton = null, stonesSeen = null, stonesHand = 0, stonesWait = null, stonesPending = null, stonesTimer = null, stonesTold = null, stonesSent = '', stonesDue = null;
  function drawStones(v) {
    var box = $('[data-stones-stage]');
    if (!box) return;
    if (!v || v.kind !== 'spend' || !v.choices || !window.Stones) {
      box.hidden = true;
      if (stonesKey) { box.replaceChildren(); stonesKey = null; stonesApi = null; stonesPending = null; stonesDue = null; stonesOf = null; clearTimeout(stonesWait); }
      return;
    }
    box.hidden = false;
    var ready = !!(v.count && v.count.stones), saved = L.hasAnswer(v.mine);
    var mine = v.mine && v.mine.spent ? v.mine.spent : [];
    // Stones partly placed are not an answer yet, so they stay here until they are.
    function count(m) { return m.reduce(function (a, b) { return a + b; }, 0); }
    // Sent from the panel since: that is the answer now.
    var saidNow = JSON.stringify(mine);
    if (stonesPending && saidNow !== stonesPending.over && saidNow !== stonesPending.sent && count(mine) === v.each) stonesPending = null;
    if (stonesPending && stonesPending.id === v.id && (count(stonesPending.mine) < v.each || Date.now() - stonesPending.at < 6000) && JSON.stringify(mine) !== JSON.stringify(stonesPending.mine)) mine = stonesPending.mine; else stonesPending = null;
    // Someone with stones still to place keeps them until their hand rests; with none left there is nothing to wait for.
    var hand = stonesApi && stonesApi.held() ? Date.now() : stonesApi && !stonesApi.left() ? 0 : stonesHand;
    stonesOf = A.heftTurn(stonesOf, { id: v.id, all: ready, early: !!(v.count && v.count.early), answered: saved, open: !!v.answerable, lifted: [] }, hand, Date.now());
    // Seeing after answering: the gate opens by itself once for each answer, when it is in.
    if (ready && v.count.early && saved && !stonesPending && stonesTold !== v.id) { stonesOf.everyone = stonesOf.all = true; stonesTold = v.id; }
    stonesSeen = v;
    clearTimeout(stonesWait);
    if (stonesOf.due) stonesWait = setTimeout(function () { drawStones(stonesSeen); }, 1000);
    var together = stonesOf.everyone;
    if (!stonesButton) { stonesButton = el('button', 'btn-secondary heft-turn'); stonesButton.type = 'button'; stonesButton.addEventListener('click', function () { stonesOf.all = !stonesOf.all; stonesOf.due = false; drawStones(stonesSeen); }); }
    stonesButton.textContent = !together ? 'See everyone’s' : saved ? 'Change mine' : 'Place mine';
    stonesButton.hidden = !(v.answerable && ready);
    var key = [v.id, v.answerable, v.each, v.choices.join('/')].join('|');
    var now = { mine: mine, gathered: v.gathered, sent: saved, shown: ready, after: !!v.seeAfter, rows: together ? v.count.stones : null, before: together && v.count.before ? v.count.before : null };
    if (key === stonesKey && stonesApi) return stonesApi.set(now);
    stonesKey = key;
    stonesApi = window.Stones.scene(Object.assign(now, {
      places: v.choices, each: v.each, editing: !!v.answerable, enter: v.gathered > 0 || together,
      onChange: function (m) {
        stonesHand = Date.now(); stonesTold = null;
        clearTimeout(stonesTimer);
        var full = count(m) === v.each;
        function send(all) { stonesDue = null; stonesSent = JSON.stringify(all); act({ a: 'answer', id: v.id, spent: all }); }
        // One taken back right away: the full answer before it is still the last one, and goes first.
        if (!full && stonesDue && stonesDue.id === v.id) send(stonesDue.mine);
        stonesPending = { id: v.id, mine: m, at: Date.now(), over: JSON.stringify(stonesSeen.mine && stonesSeen.mine.spent || []), sent: stonesSent };
        stonesDue = full ? { id: v.id, mine: m } : null;
        if (full) stonesTimer = setTimeout(function () { send(m); }, 500);
      }
    }));
    box.replaceChildren(stonesApi.el, stonesButton);
  }
  // Tie ideas together (ADDON-DESIGN.md, Weight and touch): a person's own ties
  // pull their own ideas close, and when the answers show the same ideas move
  // to where everyone's ties pull them.
  var TIES_COUNT = 'Your last answer still counts until you tie two ideas.';
  var tiesKey = null, tiesApi = null, tiesOf = null, tiesButton = null, tiesSeen = null, tiesHand = 0, tiesWait = null, tiesPending = null, tiesTimer = null, tiesSent = '';
  function drawTies(v) {
    var box = $('[data-ties-stage]');
    if (!box) return;
    if (!v || v.kind !== 'tie' || !v.choices || !window.Ties) {
      box.hidden = true;
      if (tiesKey) { box.replaceChildren(); tiesKey = null; tiesApi = null; tiesPending = null; tiesOf = null; clearTimeout(tiesWait); }
      return;
    }
    box.hidden = false;
    var ready = !!(v.count && v.count.ties), saved = L.hasAnswer(v.mine), mine = v.mine && v.mine.tied ? v.mine.tied : [];
    var tiedNow = JSON.stringify(mine);
    // Nothing tied is not an answer, so it stays here until something is, here or from the panel.
    if (tiesPending && !tiesPending.mine.length && tiedNow !== tiesPending.over && tiedNow !== tiesPending.sent) tiesPending = null;
    if (tiesPending && tiesPending.id === v.id && (!tiesPending.mine.length || Date.now() - tiesPending.at < 6000) && JSON.stringify(mine) !== JSON.stringify(tiesPending.mine)) mine = tiesPending.mine; else tiesPending = null;
    tiesOf = A.heftTurn(tiesOf, { id: v.id, all: ready, early: !!(v.count && v.count.early), answered: saved, open: !!v.answerable, lifted: [] }, tiesApi && tiesApi.held() ? Date.now() : tiesHand, Date.now());
    tiesSeen = v;
    clearTimeout(tiesWait);
    if (tiesOf.due) tiesWait = setTimeout(function () { drawTies(tiesSeen); }, 1000);
    var together = tiesOf.everyone;
    if (!tiesButton) { tiesButton = el('button', 'btn-secondary heft-turn'); tiesButton.type = 'button'; tiesButton.addEventListener('click', function () { tiesOf.all = !tiesOf.all; tiesOf.due = false; drawTies(tiesSeen); }); }
    tiesButton.textContent = !together ? 'See everyone’s' : saved ? 'Change mine' : 'Tie mine';
    tiesButton.hidden = !(v.answerable && ready);
    var key = [v.id, v.answerable, v.choices.join('/')].join('|'), now = { mine: mine, rows: together ? v.count.ties : null, total: v.count ? v.count.total : 0 };
    if (key === tiesKey && tiesApi) return tiesApi.set(now);
    tiesKey = key;
    tiesApi = window.Ties.scene(Object.assign(now, {
      ideas: v.choices, editing: !!v.answerable, enter: together, far: projector,
      onChange: function (m) {
        tiesHand = Date.now();
        tiesPending = { id: v.id, mine: m, at: Date.now(), over: JSON.stringify(tiesSeen.mine && tiesSeen.mine.tied || []), sent: tiesSent };
        clearTimeout(tiesTimer);
        if (L.hasAnswer(tiesSeen.mine)) $('[data-answer-panel]').textContent = m.length ? IS_IN : TIES_COUNT;
        if (m.length) tiesTimer = setTimeout(function () { tiesSent = JSON.stringify(m); act({ a: 'answer', id: v.id, tied: m }); }, 500);
      }
    }));
    box.replaceChildren(tiesApi.el, tiesButton);
  }

  // Pick for discussion (ADDON-DESIGN.md, rule 3): one person's dots or marks
  // alone on the question's picture, or their piles with their cards in them.
  var pickedKey = null;
  function drawPicked(a) {
    var field = $('[data-answer-field]'), piles = $('[data-answer-sort]'), scales = $('[data-answer-heft]'), QV = window.QuestionView;
    if (!field || !piles) return;
    var key = a && QV ? JSON.stringify([a.kind, a.dots, a.marks, a.sorted, a.weighed, a.spent, a.places, a.tied, a.ideas, a.cards, a.doc && a.doc.url, a.slide && [a.slide.at, a.slide.shown, a.slide.text.length]]) : null;
    if (key === pickedKey) return;
    pickedKey = key;
    var onPic = !!key && (a.kind === 'dot' || a.kind === 'mark'), sorted = !!key && a.kind === 'sort';
    field.hidden = !onPic; piles.hidden = !sorted;
    field.replaceChildren(); piles.replaceChildren();
    if (scales) {
      scales.hidden = !(key && (a.kind === 'weigh' && window.Heft || a.kind === 'spend' && window.Stones || a.kind === 'tie' && window.Ties)); scales.replaceChildren();
      if (!scales.hidden && a.kind === 'tie') scales.appendChild(window.Ties.scene({ ideas: a.ideas, rows: a.tied.map(function (t) { return [t[0], t[1], 1]; }), total: 1, enter: true }).el);
      else if (!scales.hidden && a.kind === 'spend') scales.appendChild(window.Stones.scene({ places: a.places, each: a.each, rows: a.spent.map(function (c) { return [c ? 1 : 0, c]; }), enter: true }).el);
      else if (!scales.hidden) scales.appendChild(window.Heft.scene({ sides: a.sides, reasons: a.reasons, rows: L.ownRows(a.weighed), words: true, enter: true }).el);
    }
    if (onPic) {
      var svg = '';
      if (!a.doc && a.slide) { try { svg = a.slide.shown ? kit().frame(a.slide.text, a.slide.at, a.slide.shown) : (window.SlidesLib.render(kit(), a.slide.text)[a.slide.at] || ''); } catch (e) {} }
      var make = a.kind === 'mark' ? QV.markField : QV.dotField;
      field.appendChild(make({ svg: svg, url: a.doc ? a.doc.url : null, alt: a.doc ? a.doc.name : '', mine: a.kind === 'mark' ? a.marks : a.dots, all: [], max: 3 }).el);
    }
    if (sorted) {
      piles.classList.toggle('many', a.cards.length > 6);
      piles.appendChild(QV.sortField({ piles: a.piles, cards: a.cards, mine: a.sorted, layout: 'columns', onChange: null }).el);
    }
  }
  var dotKey = null, dotApi = null, dotPending = null;
  function drawDots(v) {
    var box = $('[data-dots]'), QV = window.QuestionView;
    if (!box) return;
    var marking = !!v && v.kind === 'mark';
    if (!v || (v.kind !== 'dot' && !marking) || !QV) {
      box.hidden = true;
      if (dotKey) { box.replaceChildren(); dotKey = null; dotApi = null; dotPending = null; }
      return;
    }
    box.hidden = false;
    var picture = v.doc && PICTURE_FILE.test(v.doc.url) ? 'doc' : v.slide ? 'slide' : '';
    var key = [v.id, v.kind, v.answerable, v.points, picture === 'doc' ? v.doc.url : '', picture === 'slide' ? v.slide.at + ':' + v.slide.shown + ':' + v.slide.text.length : ''].join('|');
    var field = marking ? 'marks' : 'dots';
    var mine = v.mine && v.mine[field] ? v.mine[field] : [], all = v.count && v.count[field] ? v.count[field] : [];
    // What this person just placed stays while their panel saves it.
    if (dotPending && Date.now() - dotPending.at < 4000 && JSON.stringify(mine) !== JSON.stringify(dotPending.dots)) mine = dotPending.dots;
    else dotPending = null;
    if (key === dotKey && dotApi) { dotApi.set(mine, all); return; }
    dotKey = key;
    var svg = '';
    if (picture === 'slide') { try { svg = v.slide.shown ? kit().frame(v.slide.text, v.slide.at, v.slide.shown) : (window.SlidesLib.render(kit(), v.slide.text)[v.slide.at] || ''); } catch (e) {} }
    dotApi = (marking ? QV.markField : QV.dotField)({
      svg: svg, url: picture === 'doc' ? v.doc.url : null, alt: picture === 'doc' ? v.doc.name : '', mine: mine, all: all, max: v.points,
      onChange: v.answerable ? function (d) {
        dotPending = { dots: d, at: Date.now() };
        var a = { a: 'answer', id: v.id }; a[field] = d;
        act(a);
      } : null
    });
    box.replaceChildren(dotApi.el);
  }

  // Each person can enlarge what sits beside a question on their own stage,
  // to read it, and put it back.
  var bigButton = $('[data-beside-big]');
  if (bigButton) bigButton.addEventListener('click', function () {
    var big = root.classList.toggle('beside-big');
    bigButton.textContent = big ? 'Back to the question' : 'Enlarge';
    bigButton.setAttribute('aria-pressed', big ? 'true' : 'false');
  });

  // What a document is decides how it is shown: a picture or a video fits the
  // space it has, and anything else is framed (found running an imported
  // course: a picture in a frame drew at full size and spilled off the stage).
  var PICTURE_FILE = /\.(png|jpe?g|gif|webp|svg|avif)($|[?#])/i, VIDEO_FILE = /\.(mp4|webm|mov|m4v)($|[?#])/i, PDF_FILE = /\.pdf($|[?#])/i;
  function docElement(doc) {
    var url = doc.url;
    if (PICTURE_FILE.test(url)) {
      var img = document.createElement('img');
      img.src = url; img.alt = doc.name; img.className = 'stage-doc-fit';
      img.setAttribute('referrerpolicy', 'no-referrer');
      return img;
    }
    if (VIDEO_FILE.test(url)) {
      // Each person presses play: Meet gives the stage no autoplay.
      var v = document.createElement('video');
      v.src = url; v.controls = true; v.playsInline = true; v.preload = 'metadata'; v.className = 'stage-doc-fit';
      v.setAttribute('aria-label', doc.name);
      return v;
    }
    // Chrome will not draw a PDF inside Meet's frames (measured in a real
    // call: a broken page, sandboxed or not), so a PDF opens in its own tab.
    if (PDF_FILE.test(url)) {
      var card = el('div', 'stage-doc-card');
      var open = el('a', 'btn-primary', 'Open the PDF');
      open.href = url; open.target = '_blank'; open.rel = 'noopener';
      card.appendChild(open);
      return card;
    }
    var f = document.createElement('iframe');
    f.src = url;
    f.title = doc.name;
    f.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads');
    f.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    return f;
  }

  // A leader changes a slide by pressing its words on their own stage, the way
  // an open room and the session page already work (Ben, November 24, 2026:
  // "Usually, I can edit the content on the slides by clicking into the slide").
  // Only words take the press, so a stray one on the paper does nothing.
  function leaderSlide() { return !!view && view.mode === 'slides' && !view.learner && !room && !!stageClient && !document.documentElement.classList.contains('stage-in-panel'); }
  function wordsAt(ev) {
    if (!leaderSlide()) return null;
    if ($('[data-slide]').querySelector('.kinetic')) return { x: 0, y: 0 };
    var svg = $('[data-slide]').querySelector('svg');
    if (!svg) return null;
    var pad = 8, hit = Array.prototype.some.call(svg.querySelectorAll('text'), function (t) {
      var r = t.getBoundingClientRect();
      return r.width && ev.clientX >= r.left - pad && ev.clientX <= r.right + pad && ev.clientY >= r.top - pad && ev.clientY <= r.bottom + pad;
    });
    if (!hit) return null;
    var m = svg.getScreenCTM();
    return m ? { x: (ev.clientX - m.e) / m.a, y: (ev.clientY - m.f) / m.d } : null;
  }
  (function () {
    var box = $('[data-slide]');
    if (!box) return;
    box.addEventListener('pointermove', function (ev) { box.style.cursor = wordsAt(ev) ? 'text' : ''; });
    box.addEventListener('click', function (ev) {
      var p = wordsAt(ev);
      if (p) act({ a: 'edit', slide: view.slides.at, x: p.x, y: p.y, shown: view.slides.shown === Infinity ? 0 : Number(view.slides.shown) || 0 });
    });
  })();

  // A part's document, framed for everyone; the frame stays through later
  // messages so a person's place in it is kept.
  var docSrc = null;
  function drawDoc(v) {
    var box = $('[data-doc-frame]');
    if (!v) { if (docSrc) { docSrc = null; box.replaceChildren(); } return; }
    $('[data-doc-name]').textContent = v.doc.name;
    $('[data-doc-open]').href = v.doc.url;
    if (v.doc.url === docSrc) return;
    docSrc = v.doc.url;
    box.replaceChildren(docElement(v.doc));
  }

  // The slide editor, on the leader's own stage: the same slide, the same
  // editor, and the panel saves, because the stage has no sign-in.
  var studioKey = null, studioApi = null;
  function drawStudio(d) {
    var box = $('[data-studio]');
    if (!d) {
      if (studioKey) {
        // Words typed a moment ago go with it.
        if (!room && studioApi) studioApi.flush();
        studioKey = null; studioApi = null; box.replaceChildren();
      }
      return;
    }
    if (d.key === studioKey || !window.SlideStudio) return;
    studioKey = d.key;
    Object.keys(d.gh || {}).forEach(function (k) { window.SlidesLib.ghHold(k, d.gh[k]); });
    // Done sits with the studio's own buttons. In a room, the notes never
    // leave this browser.
    var done = el('button', 'btn-primary small', 'Done'); done.type = 'button';
    done.addEventListener('click', function () { if (!room && studioApi) studioApi.flush(); act({ a: 'studioDone' }); });
    studioApi = window.SlideStudio.mount(box, { text: d.text, done: done, at: d.at, onChange: function (t) { act({ a: 'deck', key: d.key, text: t }); } });
    var head = room && box.querySelector('.studio-notes-head');
    if (head && window.UI) head.replaceChildren(window.UI.visibility('device', 'Your notes'));
  }

  // A question in their own words, typed on the stage.
  function drawWriting() {
    var box = $('[data-stage-write]');
    var on = false; // answered in the panel only
    box.hidden = !on;
    if (!on) { box.replaceChildren(); box.dataset.id = ''; return; }
    if (box.dataset.id === view.id && box.contains(document.activeElement)) return;
    // The question drawn while it opened is the same one: keep what was typed.
    if (box.dataset.id === 'arriving' && box.dataset.prompt === view.prompt && box.contains(document.activeElement)) { box.dataset.id = view.id; return; }
    box.dataset.id = view.id; box.dataset.prompt = view.prompt;
    box.replaceChildren();
    var input = el(view.kind === 'words' ? 'input' : 'textarea');
    input.setAttribute('aria-label', 'Your answer');
    if (view.kind === 'words') input.maxLength = 60; else { input.rows = 2; input.maxLength = 1000; }
    input.value = (view.mine && view.mine.body) || '';
    var send = el('button', 'stage-send', view.mine && view.mine.body ? 'Change my answer' : 'Send my answer');
    box.appendChild(input); box.appendChild(send);
    input.addEventListener('input', hideWhileWriting);
    box.onsubmit = function (ev) { ev.preventDefault(); if (input.value.trim()) { act({ a: 'answer', id: view.id, body: input.value }); send.textContent = 'Sent'; } };
  }

  // Words being changed on the stage hide the answers this person sees only
  // by having answered, until the change is sent (See the answers after
  // answering, rule 7); a reveal (no early) never hides.
  function hideWhileWriting() {
    var count = view && view.mode === 'check' ? view.count : null, input = $('[data-stage-write] input, [data-stage-write] textarea');
    var c = !!(count && count.early && input && L.changing({ kind: view.kind }, view.mine, { body: input.value }));
    $('[data-words]').hidden = c || !(count && count.words.length);
    $('[data-count-total]').hidden = c || !count;
  }

  var stageClient = null;
  // The panel's tour and hints, drawn on this stage at the thing they name.
  var coachMsg = null, coachEl = null;
  function coachTarget(name) {
    if (name === 'stage') return root.querySelector('[data-state="ready"]');
    if (name === 'reacts') return $('[data-stage-reacts]');
    if (name === 'choices') return $('[data-choices]');
    if (name === 'write') return $('[data-stage-write]');
    if (name === 'app') return root.querySelector('[data-view="app"]:not([hidden]), [data-view="apps"]:not([hidden])');
    return null;
  }
  function drawCoach() {
    if (!window.Coach) return;
    if (!coachMsg) return window.Coach.hide();
    var c = coachMsg;
    coachEl = coachTarget(c.target);
    window.Coach.show({ target: coachEl, text: c.text, n: c.n, of: c.of, label: c.label,
      onNext: function () { act({ a: 'coach', do: 'next' }); }, onClose: function () { coachMsg = null; window.Coach.hide(); act({ a: 'coach', do: 'close' }); } });
  }
  function act(a) { if (room) return roomAct(a); if (stageClient) try { Promise.resolve(stageClient.notifySidePanel(A.actMessage(a))).catch(function () {}); } catch (e) {} }

  // What a slide shows from GitHub, ready to open.
  function drawLinks(links) {
    var box = $('[data-slide-links]');
    box.replaceChildren();
    box.hidden = !links || !links.length;
    if (box.hidden) return;
    var d = el('details', 'stage-links');
    d.appendChild(el('summary', null, 'Open on GitHub'));
    (links || []).forEach(function (l) {
      var a = el('a', 'stage-chip', l.label); a.href = l.url; a.target = '_blank'; a.rel = 'noopener';
      d.appendChild(a);
    });
    box.appendChild(d);
  }
  // A learner asks from the stage itself, and their panel sends it.
  function drawAsk() {
    var open = $('[data-stage-ask-open]');
    if (open) open.hidden = !view.learner;
  }
  function wireAsk() {
    var bar = $('[data-stage-reacts]'), box = $('[data-stage-ask]');
    var b = el('button', 'stage-ask-open', 'Ask'); b.type = 'button'; b.setAttribute('data-stage-ask-open', ''); b.hidden = true;
    b.addEventListener('click', function () { box.hidden = !box.hidden; if (!box.hidden) box.querySelector('input').focus(); });
    bar.appendChild(b);
    box.addEventListener('submit', function (ev) {
      ev.preventDefault();
      // A learner asks their leader one thing: a question, seen only by the leader.
      var input = box.querySelector('input');
      if (!input.value.trim()) return;
      act({ a: 'request', kind: 'other', body: input.value.trim() });
      input.value = ''; box.hidden = true;
    });
  }

  // Reactions, within reach on the stage itself.
  function drawReactBar() {
    var bar = $('[data-stage-reacts]');
    if (!bar || !window.ReactLib || bar.childElementCount) return;
    window.ReactLib.REACTIONS.forEach(function (r) {
      var b = el('button', 'stage-react'); b.type = 'button';
      b.textContent = r.emoji; b.title = r.label; b.setAttribute('aria-label', r.label);
      b.addEventListener('click', function () { act({ a: 'react', key: r.key }); });
      bar.appendChild(b);
    });
  }

  function boardFrame() { return root.querySelector('[data-view="scene"]:not([hidden]) [data-s-board] iframe'); }
  function toBoard() {
    var f = boardFrame();
    if (f) try { f.contentWindow.focus(); } catch (e) {}
    return !!f;
  }
  function drawBoard(src) {
    var box = $('[data-s-board]');
    root.querySelector('[data-view="scene"]').classList.toggle('has-board', !!src);
    box.hidden = !src;
    if (src === boardSrc) return;
    boardSrc = src;
    box.replaceChildren();
    if (!src) return;
    var f = document.createElement('iframe');
    f.src = src;
    f.title = 'The board';
    f.setAttribute('allow', 'clipboard-read; clipboard-write; fullscreen');
    box.appendChild(f);
  }

  // Reactions rise from the foot of the stage and fade; each starts at a
  // different place so a burst reads as many people, not one.
  var R = window.ReactLib, lane = 0;
  function drawReactions(m) {
    var layer = $('[data-react-layer]');
    m.floats.forEach(function (f, i) {
      var r = R.reaction(f.r);
      if (!r || layer.childElementCount > 40) return;
      var d = el('span', 'react-float');
      d.appendChild(el('span', 'react-emoji', r.emoji));
      if (f.n) d.appendChild(el('span', 'react-name', f.n));
      lane = (lane + 37) % 90;
      d.style.left = (5 + lane) + '%';
      d.style.animationDelay = (i * 120) + 'ms';
      d.addEventListener('animationend', function () { d.remove(); });
      layer.appendChild(d);
    });
    var bar = $('[data-stance]'), sh = pulseUp() ? null : R.shares(m.stance);
    bar.hidden = !sh;
    // The stage keeps room at its foot for the bar, so nothing runs under it.
    root.classList.toggle('has-stance', !!sh);
    if (sh) {
      ['agree', 'unsure', 'disagree'].forEach(function (k) {
        bar.querySelector('[data-st="' + k + '"]').style.flexGrow = String(sh[k]);
        bar.querySelector('[data-stk="' + k + '"]').textContent = R.stance(k).label + ' ' + m.stance[k];
      });
    }
  }

  function tick() {
    if (!view) return;
    root.querySelectorAll('[data-ends]').forEach(function (p) {
      var ends = Number(p.getAttribute('data-ends'));
      var left = p.getAttribute('data-ends') ? A.timeLeft(ends, Date.now()) : null;
      p.textContent = left == null ? '' : left ? L.clock(left) + ' left in this part' : 'Time is up';
      p.classList.toggle('is-over', left === 0);
    });
    root.querySelectorAll('[data-rooms-ends]').forEach(function (p) {
      var e = p.getAttribute('data-rooms-ends'), left = e ? A.timeLeft(Number(e), Date.now()) : null;
      p.textContent = left == null ? '' : left ? L.clock(left) + ' left' : 'Time is up';
      p.classList.toggle('is-over', left === 0);
    });
    if (view.mode === 'card') {
      var cl = view.card.endsAt ? A.timeLeft(view.card.endsAt, Date.now()) : null;
      $('[data-card-clock]').textContent = cl == null ? '' : cl ? L.clock(cl) : 'Time is up';
    }
    var t = clockText(view.part);
    var lc = $('[data-leader-clock]');
    if (lc && !lc.hidden) lc.textContent = (view.part.name ? view.part.name + ' ' : '') + t;
    // A scene's words can fill the stage, so its clock sits small at the
    // top (found in the live Meet test: a long part pushed it out of the
    // frame); a break, which is only its clock, keeps it large.
    var scene = view.mode === 'scene' || view.mode === 'slides' || view.mode === 'roomboard' || view.mode === 'roomwelcome' || view.mode === 'page' || view.mode === 'check', big = view.mode === 'scene' && view.scene && view.scene.eyebrow === 'Break';
    $('[data-part-name]').hidden = scene;
    $('[data-clock]').textContent = t ? (scene ? t : ', ' + t) : '';
    if (scene) $('[data-part]').hidden = big || !t || !!(lc && !lc.hidden);
    $('[data-clock-big]').textContent = t;
    $('[data-s-clock]').hidden = !(big && t);
    $('[data-s-clock]').textContent = t;
    // "Back in 3 minutes" and "Time is up" never show together.
    if (big) $('[data-s-note]').hidden = !view.scene.note || t === 'Time is up';
  }
  A.everySecond(tick);

  // ------------------------------------------------------------------
  // An open room
  // ------------------------------------------------------------------

  var roomsTimer = null, clockTimer = null, room = null, roomState = null, roomEnded = false, roomEndTitle = null, roomTalk = '', roomHtml = '', roomMine = null, pageKey = null, roomHost = null;
  // The host edits their slides on their own stage. Inside Meet the stage and
  // the panel do not share storage, so the panel says when through Meet's
  // frame messages and the stage sends each change back. Outside Meet (a test
  // with two tabs) they share storage, and that path still works.
  var TALK = 'hs-room-talk', EDIT = 'hs-room-edit';
  var editOn = false, editText = null, heardPanel = false, deckTimer = null;
  function store(k, v) { try { if (v == null) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
  function toPanel(k, data) { if (stageClient) try { Promise.resolve(stageClient.notifySidePanel(RL.frameMessage(k, data))).catch(function () {}); } catch (e) {} }
  function roomEditing() { return !!roomState && roomState.on && roomState.host === room.you() && (editOn || store(EDIT) === roomCode); }
  // The panel says this call now runs the other kind of session: this frame
  // becomes that kind's stage, in place, so nobody restarts the activity.
  function goStage(url) {
    var want = RL.codeOfSearch(url.indexOf('?') >= 0 ? url.slice(url.indexOf('?')) : '');
    if ((want || null) === (roomCode || null)) return;
    console.log('[stage] the call switched sessions; becoming ' + (want ? 'the open room stage' : 'the cohort stage'));
    // Meet's own parameters (meet_sdk, meet_addon_frame_type, the control
    // channel) stay on the address, or the new page cannot reach Meet
    // (found in a real call: it showed "Open this in Google Meet").
    var keep = new URLSearchParams(location.search);
    keep.delete('room'); keep.delete('v');
    if (want) keep.set('room', want);
    var q = keep.toString();
    location.replace(location.pathname + (q ? '?' + q : ''));
  }
  if (window.HSDiag) window.HSDiag.state('stage', function () {
    return { roomCode: roomCode, embedded: embedded, view: view && { mode: view.mode, slides: view.slides && { at: view.slides.at, shown: view.slides.shown }, part: view.part && view.part.key }, heard: heard };
  });
  function heardFrame(m) {
    if (m.k === 'go') return goStage(m.url);
    // In a breakout room's own call, the panel says where the rooms stand.
    if (m.k === 'room') {
      var was = JSON.stringify(roomBrk);
      roomBrk = m.phase ? { phase: m.phase, endsAt: m.endsAt == null ? null : m.endsAt } : null;
      if (roomBrk) { roomBrk.name = String(m.name || '').slice(0, 60); roomBrk.prompt = String(m.prompt || '').slice(0, 300); roomBrk.ask = String(m.ask || '').slice(0, 300); }
      // What the room was sent (Sending content into the rooms); RL.toView draws it only through AddonLib.sentView.
      if (roomBrk && m.sent && typeof m.sent === 'object' && JSON.stringify(m.sent).length <= 8000) roomBrk.sent = m.sent;
      if (JSON.stringify(roomBrk) !== was) roomDraw();
      return;
    }
    if (m.k === 'you') {
      heardPanel = true;
      room.adopt(m.secret);
      setEdit(!!m.edit, m.text);
    } else if (m.k === 'edit') setEdit(!!m.on, m.text);
  }
  function setEdit(on, text) {
    if (on === editOn) return;
    if (on && text != null) editText = text;
    if (!on && studioApi) studioApi.flush();
    editOn = on;
    roomDraw();
  }

  var roomBrk = null;
  function roomDraw() {
    if (!roomState) return;
    var mine = roomMine && roomState.question && roomMine.id === roomState.question.id ? roomMine.answer : null;
    view = roomEnded ? { mode: 'roomend', part: null } : roomEditing() ? { mode: 'studio', part: null, studio: { key: 'room', text: (editOn && editText) || store(TALK) || RL.blank(roomState && roomState.title) } } : RL.toView(roomState, { addon: A, projector: projector, you: room.you(), talk: roomTalk, html: roomHtml, mine: mine, here: embedded, rooms: roomHost, breakout: roomBrk });
    show('ready'); draw();
    if (view.mode === 'roomend') drawProjectorEnd(); else root.classList.remove('is-closing-view');
    // The rooms become the debrief when their clock reaches zero, with no message.
    clearTimeout(roomsTimer);
    var bk = roomState.breakout, now = Date.now(), left = bk && roomState.show === 'rooms' && !bk.ended && !bk.called && bk.endsAt ? bk.endsAt - now : -1;
    // A room given more time joins the debrief at its own zero.
    if (bk && roomState.show === 'rooms' && !bk.ended) (bk.rooms || []).forEach(function (r) {
      var o = r && r.ownEnds ? r.ownEnds - now : -1;
      if (o > 0 && (left <= 0 || o < left)) left = o;
    });
    if (left > 0) roomsTimer = setTimeout(roomDraw, Math.min(left + 500, 2147483000));
    // A timer that ran out lets go of this stage by itself, with nothing sent.
    clearTimeout(clockTimer);
    root.classList.toggle('is-inperson', roomState.inperson === true);
    root.classList.toggle('has-lclock', !!(view.part && view.part.key === 'clock' && view.part.endsAt));
    var cl = roomState.inperson === true && roomState.clock && typeof roomState.clock.endsAt === 'number' ? roomState.clock.endsAt + RL.CLOCK_GRACE + 100 - Date.now() : -1;
    if (cl > 0) clockTimer = setTimeout(roomDraw, Math.min(cl, 2147483000));
    // The room's own page enlarges this stage for what people use with their
    // hands (drawing, a website or model) and lets it go after.
    if (embedded) try { window.parent.postMessage({ hsRoomPage: 'mode', mode: view.mode }, location.origin); } catch (e) {}
    // A room's answers carry no names, so the cohort's line about leaders does not apply.
    $('[data-answer-panel]').hidden = true;
    var st = roomState.stance;
    drawReactions({ floats: [], stance: st && st.total ? st : null });
    drawPulse();
    drawCodeUp();
  }
  // Show the code: the join code and its QR over whatever is up, on the projector alone.
  var codeKey = '';
  function drawCodeUp() {
    var box = $('[data-code-up]');
    if (!box) return;
    var c = projector && roomState && !roomEnded ? RL.codeCover(roomState, location.origin) : null;
    box.hidden = !c;
    if (!c) { codeKey = ''; return; }
    var key = c.url + '|' + c.phones + '|' + !!window.qrcode;
    if (key === codeKey) return;
    codeKey = key;
    $('[data-code-address]').textContent = c.address;
    $('[data-code-digits]').textContent = c.shown;
    var n = $('[data-code-count]'); n.textContent = c.phones + ' ' + (c.phones === 1 ? 'phone' : 'phones') + ' joined'; n.hidden = !c.phones;
    drawQr($('[data-code-qr]'), c.url);
    if (!window.qrcode) setTimeout(function () { codeKey = ''; drawCodeUp(); }, 1000);
  }
  // A Live presentation's closing view on the projector: the brand and the title, nothing else.
  function drawProjectorEnd() {
    var t = $('[data-end-name]'), mk = $('[data-end-mark]');
    if (!t || !mk) return;
    var on = projector && roomEndTitle != null;
    t.textContent = on ? roomEndTitle : '';
    t.hidden = !on || !roomEndTitle;
    var host = t.closest('[data-view="roomend"]');
    if (host) host.classList.toggle('is-closing', on);
    root.classList.toggle('is-closing-view', on && view.mode === 'roomend');
  }
  function roomAct(a) {
    if (a.a === 'answer') room.send({ t: 'answer', id: a.id, choice: a.choice, picks: a.picks, body: a.body, dots: a.dots, marks: a.marks, sorted: a.sorted, weighed: a.weighed, spent: a.spent, tied: a.tied });
    else if (a.a === 'deck') {
      editText = String(a.text || ''); store(TALK, editText);
      clearTimeout(deckTimer);
      deckTimer = setTimeout(function () { toPanel('deck', { text: editText }); }, 300);
    }
    else if (a.a === 'studioDone') {
      if (studioApi) studioApi.flush();
      clearTimeout(deckTimer);
      toPanel('done', { text: editText != null ? editText : store(TALK) || '' });
      editOn = false; store(EDIT, ''); roomDraw();
    }
    else if (a.a === 'react') { var r = R.REACTIONS.filter(function (x) { return x.key === a.key; })[0]; if (r) room.send({ t: 'react', r: r.id }); }
  }
  function useRoom() {
    root.classList.add('is-room');
    if (projector) root.classList.add('is-projector');
    window.addEventListener('storage', function (e) { if (e.key === EDIT) roomDraw(); });
    drawReactBar();
    var bar = $('[data-stage-reacts]');
    R.STANCES.forEach(function (s) {
      var b = el('button', 'stage-stance', s.label); b.type = 'button';
      b.addEventListener('click', function () { room.send({ t: 'stance', stance: s.id }); });
      bar.appendChild(b);
    });
    room = window.RoomClient.connect({ code: roomCode, role: projector ? 'projector' : 'stage', on: {
      room: function (r) { if (r.on) roomEnded = false; roomState = r; roomDraw(); },
      talk: function (t) { roomTalk = t; roomDraw(); },
      gboardShown: function (b) { gShown = b; if (roomState) roomDraw(); },
      photoShown: function (list) { photoShown = Array.isArray(list) ? list : []; roomDraw(); },
      // The room's reactions as counts, sent to a projector only while the leader has it on.
      pulse: function (p) { pulseData = p; drawPulse(); },
      // Table standings, sent to a projector only while the leader has them up.
      quizBoard: function (b) { if (window.QuizView) window.QuizView.stageBoard(b); },
      html: function (h) { roomHtml = h; roomDraw(); },
      welcome: function (m) { roomMine = m.mine; if (videoApi) videoApi.reconnected(); },
      time: function (m) { if (videoApi) videoApi.time(m); },
      mine: function (m) { roomMine = m; roomDraw(); },
      // The host's own stage alone hears who is in which breakout room.
      rooms: function (h) { var was = JSON.stringify(roomHost); roomHost = h; if (JSON.stringify(h) !== was && roomState && roomState.show === 'rooms') roomDraw(); },
      floats: function (f) { var st = roomState && roomState.stance; drawReactions({ floats: f, stance: st && st.total ? st : null }); },
      strokes: function (list) { keepDrawn(list); toDraw({ t: 'strokes', elements: list }); },
      pointer: function (p) { toDraw({ t: 'pointer', elements: [], p: { id: p.id, name: p.name, x: p.x, y: p.y, down: p.down } }); },
      drawing: function (list, key) {
        var replace = !list.length || (key != null && key !== drawnKey);
        drawnKey = key;
        if (replace) drawn = {};
        keepDrawn(list); toDraw({ t: 'drawing', elements: list, replace: replace });
      },
      ended: function (m) { roomEnded = true; roomEndTitle = m && m.done === true ? String(m.title || '') : null; if (roomEndTitle != null) { pulseData = null; gShown = null; photoShown = []; } roomMine = null; roomTalk = ''; roomHtml = ''; drawn = {}; drawnKey = null; roomDraw(); },
      status: function (s) { $('[data-room-off]').hidden = s !== 'off'; }
    } });
    document.addEventListener('keydown', function (e) {
      var k = R.keyFor(e);
      if (!k || projector) return;
      if (k.reaction) room.send({ t: 'react', r: k.reaction });
      if (k.stance) room.send({ t: 'stance', stance: k.stance });
    });
    var name = $('[data-rw-name]');
    name.hidden = !roomPage || embedded || projector || !!window.RoomClient.savedName();
    if (embedded) $('[data-answer-panel]').textContent = 'Put these in order in the panel.';
    name.addEventListener('submit', function (e) { e.preventDefault(); room.setName(name.querySelector('input').value); name.hidden = true; });
    $('[data-rb-form]').addEventListener('submit', function (e) {
      e.preventDefault();
      var input = e.target.querySelector('input');
      if (input.value.trim()) room.send({ t: 'note', text: input.value });
      input.value = '';
    });
  }
  // Drawing together (board-room.js in a frame): the stage carries the
  // frame's strokes through this call's room and hands it everyone else's.
  // It keeps the drawing too, so a frame made again starts complete.
  var drawFrame = null, drawn = {}, drawnKey = null;
  function keepDrawn(list) {
    list.forEach(function (e) {
      var had = drawn[e.id];
      if (!had || had.version < e.version || (had.version === e.version && had.versionNonce > e.versionNonce)) drawn[e.id] = e;
    });
  }
  function toDraw(m) { if (drawFrame && drawFrame.contentWindow) drawFrame.contentWindow.postMessage(Object.assign({ hsDraw: true }, m), location.origin); }
  function drawTogether(on) {
    var box = $('[data-draw-frame]');
    if (!box) return;
    if (!on || !room) { if (drawFrame) { drawFrame = null; box.replaceChildren(); } return; }
    if (drawFrame) return;
    drawFrame = document.createElement('iframe');
    var th = document.documentElement.getAttribute('data-theme');
    drawFrame.src = '/board/room/' + (th === 'dark' || th === 'light' ? '?' + th : '');
    drawFrame.title = 'Drawing together';
    drawFrame.setAttribute('allow', 'clipboard-read; clipboard-write');
    box.replaceChildren(drawFrame);
  }
  window.addEventListener('message', function (e) {
    var d = e.data;
    if (!drawFrame || e.source !== drawFrame.contentWindow || e.origin !== location.origin || !d || !d.hsDraw) return;
    if (d.t === 'ready') toDraw({ t: 'drawing', elements: Object.keys(drawn).map(function (k) { return drawn[k]; }), replace: true });
    if (d.t === 'strokes' && Array.isArray(d.elements) && room) { keepDrawn(d.elements); room.send({ t: 'strokes', elements: d.elements }); }
    if (d.t === 'pointer' && d.p && room) room.send({ t: 'pointer', x: d.p.x, y: d.p.y, down: d.p.down === true });
  });
  function drawRoomWelcome() {
    $('[data-rw-kicker]').textContent = 'Welcome';
    $('[data-rw-title]').textContent = view.waiting ? 'This session has not started yet.' : (view.title || 'The session is about to begin.');
    var rp = $('[data-rw-purpose]'); if (rp) { rp.textContent = view.waiting ? '' : (view.purpose || ''); rp.hidden = !rp.textContent; }
    // The session's call time, in this viewer's own clock (ADDON-DESIGN.md, E5).
    var rwhen = $('[data-rw-when]'), wt = Date.parse(view.when || '');
    if (rwhen) { rwhen.textContent = !view.waiting && isFinite(wt) ? new Date(wt).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''; rwhen.hidden = !rwhen.textContent; }
    $('[data-rw-host]').textContent = view.host ? 'With ' + view.host : '';
    if ($('[data-rw-keeps]')) $('[data-rw-keeps]').hidden = !view.keeps || !!view.waiting;
    var goals = !view.waiting && Array.isArray(view.goals) ? view.goals : [], gl = $('[data-rw-goal-list]');
    if (gl) { gl.replaceChildren(); goals.forEach(function (g) { var li = document.createElement('li'); li.textContent = g; gl.appendChild(li); }); $('[data-rw-goals]').hidden = !goals.length; }
    drawPhoneWay();
  }
  // Inside Meet, the welcome shows the way in for anyone whose Meet cannot
  // run the add-on (a phone): the room's address and a code to scan.
  var phoneDrawn = '';
  function drawPhoneWay() {
    var box = $('[data-rw-phone]');
    if (!box || (roomPage && !projector) || !window.qrcode) return;
    box.hidden = false;
    // A projector shows the room's short code when it has one, large, in two pairs.
    var short = projector && roomState && roomState.short ? roomState.short : null, via = short || roomCode;
    if (phoneDrawn === via) return;
    phoneDrawn = via;
    var url = RL.link(location.origin, via);
    $('[data-rw-link]').textContent = url.replace(/^https?:\/\//, '');
    var dg = $('[data-rw-digits]'); if (dg) { dg.textContent = short ? RL.shortShown(short) : ''; dg.hidden = !short; }
    if (projector) { var lead = box.querySelector('[data-w="withoutAddonOpen"]'); if (lead) lead.textContent = ''; }
    drawQr($('[data-rw-qr]'), url);
  }
  // A code to scan for an address, drawn as an SVG of its own squares.
  function drawQr(box, url) {
    box.replaceChildren();
    if (!window.qrcode) return;
    var qr = window.qrcode(0, 'M'); qr.addData(url); qr.make();
    var n = qr.getModuleCount(), d = '', NS = 'http://www.w3.org/2000/svg';
    for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) if (qr.isDark(y, x)) d += 'M' + (x + 4) + ' ' + (y + 4) + 'h1v1h-1z';
    var svg = document.createElementNS(NS, 'svg'), bg = document.createElementNS(NS, 'rect'), path = document.createElementNS(NS, 'path');
    svg.setAttribute('viewBox', '0 0 ' + (n + 8) + ' ' + (n + 8)); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'A code to scan for ' + url); svg.setAttribute('shape-rendering', 'crispEdges');
    bg.setAttribute('width', '100%'); bg.setAttribute('height', '100%'); bg.setAttribute('fill', '#fff');
    path.setAttribute('fill', '#000'); path.setAttribute('d', d);
    svg.appendChild(bg); svg.appendChild(path); box.appendChild(svg);
  }
  // Everyone opens it in their own tab (ADDON-DESIGN.md, "Showing a learner's
  // app"): its name, its address, and a code to scan, with nothing framed. A
  // code the library has not loaded yet is drawn when it has.
  var tabKey = null;
  function drawTab(v) {
    var key = v.url + '\n' + v.name + '\n' + v.who + '\n' + !!window.qrcode;
    if (key === tabKey) return;
    tabKey = key;
    $('[data-tab-who]').textContent = v.who || '';
    $('[data-tab-name]').textContent = v.name || '';
    $('[data-tab-url]').textContent = v.url.replace(/^https:\/\//, '').replace(/\/$/, '');
    $('[data-tab-note]').hidden = !v.note;
    $('[data-tab-note]').textContent = v.note || '';
    var a = $('[data-tab-open]');
    a.href = v.url; a.textContent = 'Open ' + (v.name || 'it');
    drawQr($('[data-tab-qr]'), v.url);
    if (!window.qrcode) setTimeout(function () { if (view && view.mode === 'tab') { tabKey = null; drawTab(view); } }, 1000);
  }
  function drawRoomBoard() {
    $('[data-rb-prompt]').textContent = view.prompt;
    var list = $('[data-rb-notes]'); list.replaceChildren();
    list.classList.toggle('is-empty', !view.notes.length);
    if (!view.notes.length) list.appendChild(el('li', 'stage-quiet', view.questions ? 'No questions yet. Ask the first one.' : 'No ideas yet. Propose the first one.'));
    // Questions for everyone: the stage's own box asks for a question.
    var form = $('[data-rb-form]'), box = form && form.querySelector('input'), go = form && form.querySelector('button');
    if (box) { box.placeholder = view.questions ? 'Ask a question' : 'Propose an idea'; box.setAttribute('aria-label', box.placeholder); }
    if (go) go.textContent = view.questions ? 'Ask' : 'Propose';
    // A cohort's call sends its votes through each person's own panel
    // (CohortRoom), which already counts each person once.
    var viaPanel = !!view.cohort;
    function say(m) { if (viaPanel) act({ a: 'room', m: m }); else room.send(m); }
    // The projector shows the newest few and says how many more there are; its notes
    // carry a count of votes, never a button.
    var cut = projector && window.ProjectorLib ? window.ProjectorLib.recent(view.notes, window.ProjectorLib.CAPS.notes) : { shown: view.notes, more: 0 };
    cut.shown.forEach(function (n) {
      var count = viaPanel ? n.votes : n.votes.length, mine = viaPanel ? n.mine : n.votes.indexOf(view.you) >= 0;
      var li = el('li', 'room-note');
      li.appendChild(el('p', 'room-note-text', n.text));
      if (projector) { var pf = el('p', 'room-note-foot'); if (count) pf.appendChild(el('span', 'room-vote', String(count))); li.appendChild(pf); list.appendChild(li); return; }
      var foot = el('p', 'room-note-foot');
      foot.appendChild(el('span', 'room-note-who', n.name || ''));
      var v = el('button', 'room-vote', count ? String(count) : 'Vote'); v.type = 'button';
      v.setAttribute('aria-label', 'Vote for this. ' + count + ' so far.');
      v.setAttribute('aria-pressed', String(mine));
      v.addEventListener('click', function () { say({ t: 'vote', id: n.id }); });
      foot.appendChild(v);
      if ((viaPanel ? n.by : n.by === view.you) || view.host) {
        var x = el('button', 'room-unnote', 'Remove'); x.type = 'button';
        x.addEventListener('click', function () { say({ t: 'unnote', id: n.id }); });
        foot.appendChild(x);
      }
      li.appendChild(foot);
      list.appendChild(li);
    });
    if (cut.more) list.appendChild(el('li', 'stage-more', window.ProjectorLib.moreText(cut.more)));
  }
  // A page runs sealed off: scripts and forms, nothing else. Everyone gets
  // their own working copy, and it stays put until the page itself changes.
  // An Ideas at Play model (ModelModes; ADDON-DESIGN.md, "Interactive
  // models") runs as this site's copy with its bridge, and what this stage
  // does with its state depends on how the part uses it: the leader's stage
  // sends and the rest follow, locked; everyone sends and follows; or each
  // person keeps their own, saved as their work.
  var MM = window.ModelModes, model = null;
  window.addEventListener('message', function (e) {
    if (!model || !model.frame.contentWindow || e.source !== model.frame.contentWindow || !e.data) return;
    var d = e.data;
    if (d.hsModel === 'ready') { model.ready = true; model.seq = -1; model.role = null; model.peekSet = false; modelSync(model.view); return; }
    if (d.hsModel !== 'state' || typeof d.state !== 'string') return;
    model.latest = d.state;
    model.restoreOpen = false;
    var out = MM.toSend(model.role, d.state, model.last);
    if (out) { model.last = out; toRoom({ t: 'mstate', state: out }); }
    if (model.role && model.role.save) keepCopy(model);
  });
  // An open room's stage has the room itself; a cohort call's stage sends to
  // its own panel, which sends it to the call's room.
  function toRoom(m) { if (room && room.send) room.send(m); else act({ a: 'room', m: m }); }
  function toModel(m) { try { model.frame.contentWindow.postMessage(m, '*'); } catch (e) { /* the model is reloading */ } }
  function modelSync(v) {
    if (!model) return;
    model.view = v;
    var use = MM.useOf(v.page), role = MM.roleOf(use, !!v.page.lead, !!model.peek), was = model.role;
    model.role = role;
    if (model.mark) model.mark.hidden = !role.lock;
    if (model.yours) model.yours.hidden = !role.save;
    if (!model.ready) return;
    if (!was || was.lock !== role.lock) toModel({ hsModel: 'lock', on: role.lock });
    // The leader taking it back: the room gets the model as their stage has it.
    if (use === 'lead' && role.send && was && !was.send && model.latest) {
      var out = MM.toSend(role, model.latest, null);
      if (out) { model.last = out; toRoom({ t: 'mstate', state: out }); }
    }
    // A learner's saved copy a leader opened: put in once, read only.
    if (model.peek && !model.peekSet) {
      model.peekSet = true;
      var theirs = MM.restorable(model.peek.copy, model.url);
      if (theirs) toModel({ hsModel: 'set', state: theirs });
    }
    var s = MM.toFollow(role, v.mstate, model.seq);
    if (s) { model.seq = v.mstate.seq; model.last = s; toModel({ hsModel: 'set', state: s }); }
    // A copy each: this person's saved copy comes back once, before they
    // change anything (on this device in an open room; from their panel in a
    // cohort, which sends copy: null when there is none).
    if (role.save && model.restoreOpen && (room || v.copy !== undefined)) {
      var saved = room ? readJson(store(MM.storeKey(model.url))) : v.copy;
      var back = MM.restorable(saved, model.url);
      model.restoreOpen = false;
      if (back) { toModel({ hsModel: 'set', state: back }); counted(model); }
    }
  }
  function readJson(s) { try { return s ? JSON.parse(s) : null; } catch (e) { return null; } }
  // Saved at most every 2 seconds, and at once when the stage is hidden or
  // the model goes away.
  function keepCopy(m) { clearTimeout(m.saveTimer); m.saveTimer = setTimeout(function () { saveCopy(m); }, 2000); }
  function saveCopy(m) {
    clearTimeout(m.saveTimer); m.saveTimer = null;
    var rec = m.latest && MM.record(m.url, m.latest);
    if (!rec) return;
    if (room) { if (store(MM.storeKey(m.url), JSON.stringify(rec)) !== null) counted(m); }
    else act({ a: 'modelCopy', url: m.url, copy: rec });
  }
  function flushCopy(m) { if (m && m.saveTimer) saveCopy(m); }
  // The leader sees how many have a copy saved, never whose (in a cohort the
  // panel says so itself once the database has it).
  function counted(m) { if (!m.counted && room) { m.counted = true; toRoom({ t: 'mcopy' }); } }
  document.addEventListener('visibilitychange', function () { if (document.hidden) flushCopy(model); });
  function drawPage(v) {
    var box = $('[data-page-frame]');
    if (!v) { if (pageKey) { pageKey = null; flushCopy(model); model = null; box.replaceChildren(); } return; }
    var p = v.page, isModel = !!(p.url && window.ModelPicker && MM && window.ModelPicker.isModel(p.url));
    // Opening a learner's copy, or going back to one's own, starts the model afresh.
    var peek = isModel && v.peek && v.peek.copy ? v.peek : null;
    var key = p.url ? 'url:' + p.url + '#' + (p.v || 0) + (peek ? '#peek:' + peek.who + ':' + (peek.copy.updated || '') : '') : p.owner ? p.owner + '/' + p.repo + '@' + p.sha + '/' + (p.path || '') : 'pasted:' + p.htmlV;
    if (key === pageKey) { if (model) modelSync(v); return; }
    pageKey = key;
    flushCopy(model); model = null;
    var f = document.createElement('iframe');
    f.title = p.name || W.pageFrom;
    box.replaceChildren(f);
    // A model from Ideas at Play is CC BY 4.0: its title, author, version,
    // source, and license (linked) show with it on every stage, and a copy
    // carrying our bridge says it was changed.
    function credit(changed, mine) {
      window.ModelPicker.credit(p.url).then(function (c) {
        var k = MM.credit(c, p.url, changed);
        if (!k || pageKey !== key) return;
        var cr = el('p', 'stage-credit');
        if (mine && mine === model) { mine.mark = el('strong', null, (mine.peek ? MM.theirs(mine.peek.who) : MM.WORDS.watching) + ' '); mine.mark.hidden = !(mine.role && mine.role.lock); cr.appendChild(mine.mark); }
        cr.appendChild(link(k.title, k.url));
        cr.appendChild(document.createTextNode(k.by));
        cr.appendChild(link(k.license, k.licenseUrl));
        if (k.changed) cr.appendChild(document.createTextNode(k.changed));
        // Who reads this person's own copy: their leaders in a cohort (like
        // workbook answers), only this browser in an open room.
        if (mine && mine === model && !mine.peek && window.UI && window.UI.visibility) {
          mine.yours = el('span', 'stage-copy-who');
          mine.yours.appendChild(window.UI.visibility(room ? 'device' : 'teachers', MM.WORDS.yourCopy));
          mine.yours.hidden = !(mine.role && mine.role.save);
          mine.yours.insertBefore(document.createTextNode('. '), mine.yours.firstChild);
          cr.appendChild(mine.yours);
        }
        box.appendChild(cr);
      });
    }
    function link(text, href) { var a = document.createElement('a'); a.href = href; a.target = '_blank'; a.rel = 'noopener'; a.textContent = text; return a; }
    function own() {
      // A website at its own address keeps its own origin, so it can keep what a
      // person does in it; it is never this site (RoomLib and the room refuse it).
      f.setAttribute('sandbox', 'allow-scripts allow-forms allow-same-origin allow-popups allow-popups-to-escape-sandbox');
      f.setAttribute('allow', 'clipboard-write');
      f.src = p.url;
    }
    if (isModel) {
      f.setAttribute('sandbox', 'allow-scripts');
      var mine = model = { frame: f, url: p.url, view: v, role: null, seq: -1, last: null, latest: null, restoreOpen: !peek && MM.useOf(p) === 'own', ready: false, counted: false, mark: null, yours: null, peek: peek, peekSet: false, saveTimer: null };
      modelSync(v);
      // A model with no copy here runs Ideas at Play's own page, a copy each, unsaved.
      window.ModelPicker.copyHtml(p.url).then(function (h) {
        if (pageKey !== key) return;
        var bridged = window.ModelPicker.withBridge(h);
        // In Zoom the stage page's content policy is strict and its storage holds
        // the Drive token: the model runs in the model frame instead.
        if (inZoomStage) {
          var handed = false;
          function hand(e) {
            if (handed || e.source !== f.contentWindow || !e.data || !e.data.hsFrameReady) return;
            handed = true; window.removeEventListener('message', hand);
            f.contentWindow.postMessage({ hsFrame: bridged }, '*');
          }
          window.addEventListener('message', hand);
          f.src = '/model-frame/';
        } else f.srcdoc = bridged;
        credit(true, mine);
      })
        .catch(function () { if (pageKey === key) { if (model === mine) model = null; own(); credit(false, null); } });
      return;
    }
    if (p.url) { own(); return; }
    f.setAttribute('sandbox', 'allow-scripts allow-forms');
    if (!p.owner) { f.srcdoc = v.html || ''; return; }
    // A repository page with no site loads its files from GitHub and jsDelivr,
    // which Zoom's allow list and the Zoom Worker's policy refuse (they serve
    // anyone's files). In Zoom the stage says so rather than show a broken page.
    if (inZoomStage) { box.replaceChildren(el('p', 'stage-quiet', W.pageNoSiteInZoom)); return; }
    var file = p.path || 'index.html';
    fetch(RL.rawUrl(p, p.sha, file)).then(function (r) {
      if (!r.ok) throw new Error(String(r.status));
      return r.text();
    }).then(function (h) { f.srcdoc = RL.withBase(h, RL.assetBase(p, p.sha, file)); }, function () {
      box.replaceChildren(el('p', 'stage-quiet', W.pageFailed));
    });
  }

  // Video together (ADDON-DESIGN.md): this stage plays its own copy of the
  // room's video and steers it toward the room (video-stage.js). An open
  // room's stage already has the room; a cohort's stage, whose views come
  // from its panel, opens its own connection to the call's room ('watch',
  // never counted as a person) for the room's clock, its newest state, and to
  // say how it is following.
  var videoApi = null, videoLink = null, videoCode = null, linkHeard = false;
  function videoSend(m) { if (room) room.send(m); else if (videoLink) videoLink.send(m); }
  function closeVideoLink() { if (videoLink) { videoLink.close(); videoLink = null; } videoCode = null; linkHeard = false; }
  function drawVideo(v) {
    var box = $('[data-video-frame]');
    if (!box) return;
    if (!v || !window.VideoStage || !window.VideoSyncLib) {
      if (videoApi) { videoApi.destroy(); videoApi = null; }
      closeVideoLink();
      return;
    }
    if (!videoApi) videoApi = window.VideoStage.mount(box, { send: videoSend, lead: !!v.lead });
    if (!room && v.room && v.room !== videoCode && window.RoomClient) {
      closeVideoLink();
      videoCode = v.room;
      videoLink = window.RoomClient.connect({ code: v.room, role: 'watch', on: {
        welcome: function () { if (videoApi) videoApi.reconnected(); },
        room: function (r) { if (r && r.video && videoApi) { linkHeard = true; videoApi.update(r.video); } },
        time: function (m) { if (videoApi) videoApi.time(m); }
      } });
    }
    // The room's own word is newer than the panel's, once it has come.
    if (!linkHeard) videoApi.update(v.video, !!v.lead);
  }

  var lastStance = null; var stageStance = null;
  function open() {
    if (roomPage) {
      // The room page hands on its panel's word on the rooms' clock and the
      // call back (RoomLib.toRoomPage), as Meet's frame messages do elsewhere.
      if (embedded) window.addEventListener('message', function (e) { var f = e.source === window.parent && e.origin === location.origin ? RL.fromRoomPage(e.data) : null; if (f && room) heardFrame(f); });
      useRoom(); return;
    }
    if (!cfg.cloudProjectNumber) { $('[data-error-text]').textContent = 'This add-on is not set up yet.'; return show('error'); }
    // In the panel (?inpanel=1): the same stage, small, with the panel that
    // holds it standing in for Meet's messages.
    var inPanel = /[?&]inpanel=1\b/.test(location.search) && window.parent !== window;
    var client = inPanel ? Promise.resolve({
      notifySidePanel: function (p) { window.parent.postMessage({ hsPanel: p }, location.origin); return Promise.resolve(); },
      on: function (ev, h) {
        if (ev !== 'frameToFrameMessage') return;
        window.addEventListener('message', function (e) { if (e.source === window.parent && e.origin === location.origin && e.data && e.data.hsStage != null) h({ payload: e.data.hsStage }); });
      }
    }) : Promise.race([
      window.meet.addon.createAddonSession({ cloudProjectNumber: String(cfg.cloudProjectNumber) }),
      new Promise(function (_, no) { setTimeout(function () { no(new Error('timeout')); }, 10000); })
    ]).then(function (session) {
      return session.createMainStageClient();
    });
    if (inPanel) document.documentElement.classList.add('stage-in-panel');
    // In Zoom this stage is the large one beside the panel, so it keeps its reactions.
    if (inPanel && /[?&]zoom=1\b/.test(location.search)) document.documentElement.classList.add('stage-in-zoom');
    client.then(function (stage) {
      stageClient = stage;
      if (roomCode) {
        stage.on('frameToFrameMessage', function (m) { if (m && window.HSDiag && window.HSDiag.heard(m.payload)) return; var f = m && RL.readFrame(m.payload); if (f && room) heardFrame(f); });
        useRoom();
        // A message reaches only a frame that is listening, so the stage asks
        // its panel who it is until it hears, then now and then.
        (function hello() { toPanel('hello'); setTimeout(hello, heardPanel ? 15000 : 2000); })();
        return;
      }
      drawReactBar();
      wireAsk();
      // Open rooms' stances and Propose and vote, in a cohort's call: the
      // stage asks its own panel, which speaks for this person in the room.
      if (window.ReactLib && window.ReactLib.STANCES) {
        var sbar = $('[data-stage-reacts]');
        window.ReactLib.STANCES.forEach(function (st) {
          var sb = el('button', 'stage-stance', st.label); sb.type = 'button'; sb.hidden = true;
          sb.setAttribute('data-stance-id', st.id);
          sb.addEventListener('click', function () {
            stageStance = stageStance === st.id ? null : st.id;
            root.querySelectorAll('.stage-stance').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-stance-id') === stageStance)); });
            act({ a: 'room', m: { t: 'stance', stance: st.id } });
          });
          sbar.appendChild(sb);
        });
      }
      $('[data-rb-form]').addEventListener('submit', function (e) {
        e.preventDefault();
        var input = e.target.querySelector('input');
        if (input.value.trim()) act({ a: 'room', m: { t: 'note', text: input.value } });
        input.value = '';
      });
      stage.on('frameToFrameMessage', function (m) {
        if (m && window.HSDiag && window.HSDiag.heard(m.payload)) return;
        var go = m && RL ? RL.readFrame(m.payload) : null;
        if (go && go.k === 'go') return goStage(go.url);
        var coach = m && window.CoachLib ? window.CoachLib.readMessage(m.payload) : null;
        if (coach) { coachMsg = coach.hide ? null : coach.show; drawCoach(); return; }
        var react = m && window.ReactLib ? window.ReactLib.readStage(m.payload) : null;
        if (react) return drawReactions({ floats: react.floats || [], stance: react.stance || lastStance });
        var code = m && window.CodeLib ? window.CodeLib.readStage(m.payload) : null;
        if (code) {
          $('[data-code-view]').hidden = !code.code;
          if (code.code) { $('[data-code-lang]').textContent = window.CodeLib.LANGS[code.code.lang]; $('[data-code-text]').textContent = code.code.text; }
          return;
        }
        if (!m || m.payload === last) return;
        var v = A.readStageMessage(m.payload);
        if (!v) return;
        last = m.payload; view = v; heard = true;
        if (v.pics && window.SlidesLib && window.SlidesLib.usePictures(v.pics)) deckText = null;
        $('[data-stage-waiting]').hidden = true;
        show('ready'); draw();
        // Only when the view rebuilt what the callout points at.
        if (coachMsg && !(window.Coach && window.Coach.showing() && coachEl && coachEl.isConnected)) drawCoach();
        lastStance = v.stance || null;
        // Stances only while the leader has them open, and never while a
        // question waits for this person's answer (Week 2: a learner pressed
        // Agree believing it answered).
        var mineIn = L.hasAnswer(v.mine);
        var stanceOn = !!v.stances && !(v.mode === 'check' && v.answerable && !mineIn);
        if (!v.stances) stageStance = null;
        root.querySelectorAll('.stage-stance').forEach(function (b) { b.hidden = !stanceOn; b.setAttribute('aria-pressed', String(!!stageStance && b.getAttribute('data-stance-id') === stageStance)); });
        drawReactions({ floats: [], stance: lastStance });
      });
      view = { mode: 'part', part: null };
      show('ready'); draw();
      document.addEventListener('keydown', function (e) {
        // With the board up, keys are its tools; a 1 on this frame sent a
        // reaction in place of choosing a tool (found in a real call).
        if (toBoard()) return;
        var msg = A.keyMessage(e);
        if (!msg) return;
        e.preventDefault();
        try { Promise.resolve(stage.notifySidePanel(msg)).catch(function () {}); } catch (x) {}
      });
      // Ask the panel for what to show, since a message only reaches a
      // frame that is already listening. A learner's panel can open or
      // sign in long after the stage, or close and come back, so the stage
      // keeps asking: often until it hears, then now and then.
      var asked = 0;
      function ask() {
        asked += 1;
        try { Promise.resolve(stage.notifySidePanel(A.HELLO)).catch(function () {}); } catch (e) {}
        if (!heard && asked === 3) { console.log('[stage] no word from the side panel yet'); $('[data-stage-waiting]').hidden = false; }
        setTimeout(ask, heard ? 15000 : 3000);
      }
      ask();
    }, function () { show('outside'); });
  }
  open();
})();
