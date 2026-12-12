// The slide studio (SESSION-DESIGN.md): a part's slides, edited on the slide.
// The deck kit always draws the slide; words are typed in a box laid exactly
// over the line being changed, and every change is a change to the deck's text
// (SlideModel). SlideStudio.mount(box, { text, readOnly, onChange, done }); done is a button
// kept at the end of the studio's own bar.
(function () {
  var L = window.SlidesLib, M = window.SlideModel, E = window.SlideEditor;
  if (!L || !M || !E) return;
  var W = 960, H = 600, EDGE = 64;
  var PAPER = '#131916';
  var ICONS = ['lightbulb', 'target', 'users', 'user', 'zap', 'trophy', 'wrench', 'workflow', 'trending-up', 'triangle-alert'];
  var CHARTS = [['bar', 'Bars'], ['line', 'Line'], ['pie', 'Pie']];

  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function button(text, cls, fn) { var b = el('button', cls || 'btn-secondary small', text); b.type = 'button'; if (fn) b.addEventListener('click', fn); return b; }
  function svgIcon(name) { return '<svg aria-hidden="true" focusable="false"><use href="/assets/icons.svg?v=20261130a#' + name + '"/></svg>'; }
  // A tool: an icon with its name as the tooltip and what a screen reader says,
  // or, with words, the icon and the words both (the toolbar's own idiom).
  function tool(icon, label, fn, words) {
    var b = el('button', 'studio-tool' + (words ? ' has-words' : '')); b.type = 'button';
    b.innerHTML = svgIcon(icon);
    if (words) b.appendChild(el('span', null, label)); else { b.setAttribute('aria-label', label); }
    b.title = label;
    if (fn) b.addEventListener('click', fn);
    return b;
  }
  // A section of the inspector: its name, maybe an action, then what it holds.
  function section(name, action) {
    var sec = el('section', 'studio-sec');
    var head = el('div', 'studio-sec-head');
    head.appendChild(el('h3', null, name));
    if (action) head.appendChild(action);
    sec.appendChild(head);
    return sec;
  }
  function layoutPicture(key) {
    var bars = {
      slide: '<rect x="6" y="6" width="26" height="4"/><rect x="6" y="14" width="36" height="2"/><rect x="6" y="19" width="30" height="2"/>',
      title: '<rect x="12" y="10" width="24" height="5"/><rect x="16" y="18" width="16" height="2"/>',
      two: '<rect x="6" y="6" width="26" height="4"/><rect x="6" y="14" width="16" height="2"/><rect x="6" y="19" width="14" height="2"/><rect x="26" y="14" width="16" height="2"/><rect x="26" y="19" width="14" height="2"/>',
      icon: '<circle cx="13" cy="15" r="7"/><rect x="24" y="10" width="18" height="3"/><rect x="24" y="16" width="14" height="2"/>'
    };
    return '<svg viewBox="0 0 48 30" aria-hidden="true" focusable="false">' + bars[key] + '</svg>';
  }

  function mount(box, o) {
    var readOnly = !!o.readOnly;
    var list = M.slides(o.text || ''), at = 0, K = null;
    // Slides to look at after an import, each with why (o.look: { index: words });
    // a mark clears once its slide has been opened and left.
    var look = Object.assign({}, o.look || {}), lastAt = null, lookCount = list.length;
    var past = [], ahead = [], typing = null, svgs = [], timer = null, asText = false, filmTimer = null;

    var root = el('div', 'studio' + (readOnly ? ' is-reading' : ''));
    var film = el('ol', 'studio-film'); film.setAttribute('aria-label', 'Slides');
    var main = el('div', 'studio-main');
    var bar = el('div', 'studio-bar'); bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Slides');
    var body = el('div', 'studio-body');
    // The step a kinetic slide is shown at while it is edited (0: all of it).
    var step = 0, scrub = el('div', 'studio-scrub'); scrub.hidden = true;
    var jump = el('div', 'studio-jump'); jump.hidden = true;
    var adder = el('div', 'studio-adder'); adder.hidden = true;
    var canvas = el('div', 'studio-canvas');
    var art = el('div', 'studio-art');
    var hits = el('div', 'studio-hits');
    var pins = el('div', 'studio-pins'); pins.hidden = true;
    canvas.appendChild(art); canvas.appendChild(hits); canvas.appendChild(pins);
    var said = el('ul', 'slide-said'); said.setAttribute('role', 'status');
    var noteBox = el('label', 'studio-notes');
    var noteHead = el('span', 'studio-notes-head');
    noteHead.innerHTML = svgIcon('chat-text');
    if (window.UI && window.UI.visibility) noteHead.appendChild(window.UI.visibility('staff', 'Spoken words'));
    else noteHead.appendChild(document.createTextNode('Spoken words'));
    var note = el('textarea'); note.rows = 2; note.maxLength = 4000; note.placeholder = 'What you will say while this slide is up. Only leaders see it.';
    noteBox.appendChild(noteHead); noteBox.appendChild(note);
    var source = el('textarea', 'slide-source studio-source'); source.hidden = true; source.rows = 18; source.setAttribute('aria-label', 'The slides as text');
    var side = el('div', 'studio-side');
    var lookLine = el('p', 'studio-look-line'); lookLine.hidden = true;
    main.appendChild(adder); main.appendChild(lookLine); main.appendChild(canvas); main.appendChild(scrub); main.appendChild(source); main.appendChild(said);
    if (!readOnly) main.appendChild(noteBox);
    body.appendChild(film); body.appendChild(main);
    if (!readOnly) body.appendChild(side);
    root.appendChild(bar); root.appendChild(jump); root.appendChild(body);
    box.replaceChildren(root);

    function text() { return list.length ? M.join(list) : ''; }
    function drawnText() { return L.deck(L.withoutNotes(text())); }
    function changed() { needGitHub(); clearTimeout(timer); timer = setTimeout(function () { if (o.onChange) o.onChange(text()); }, 500); }
    function remember() { past.push(JSON.stringify([list, at])); if (past.length > 200) past.shift(); ahead = []; }
    function restore(from, to) {
      if (!from.length) return;
      to.push(JSON.stringify([list, at]));
      var s = JSON.parse(from.pop());
      list = s[0]; at = Math.min(s[1], Math.max(0, list.length - 1));
      changed(); redraw();
    }

    // What a slide shows from GitHub, fetched once, then drawn like anything else.
    function needGitHub() {
      if (!o.github || !window.GitHubBlock) return;
      window.GitHubBlock.preload(o.github.db, o.github.cohortId, text()).then(function (got) { if (got && K) paint(); });
    }
    function paint() {
      svgs = list.length ? K.render(drawnText()) : [];
      var kk = window.KineticKit;
      Array.prototype.forEach.call(film.querySelectorAll('.studio-thumb'), function (t, i) { if (!t.classList.contains('kinetic-thumb') || !kk || !L.kineticAt(drawnText(), i)) { t.classList.remove('kinetic-thumb'); t.innerHTML = svgs[i] || ''; } });
      // A kinetic slide shows its last step in the film, as it will look once
      // said, drawn again once typing pauses rather than at every letter.
      clearTimeout(filmTimer);
      if (kk) filmTimer = setTimeout(function () {
        var deckAll = L.deck(L.withoutNotes(text()));
        Array.prototype.forEach.call(film.querySelectorAll('.studio-thumb'), function (t, i) { if (L.kineticAt(deckAll, i)) kk.thumb(t, deckAll, i); });
      }, 700);
      // A kinetic slide is edited as it moves: the 3D, at the step chosen
      // below it, where the room's computers can draw it.
      var kin = list.length ? L.kineticOf(list[at]) : null, kk = window.KineticKit;
      var moving = !!(kin && kin.points.length && kk && kk.canMove());
      if (moving) {
        var deckNow = L.deck(L.withoutNotes(text()));
        if (step > kin.beats.length) step = 0;
        kk.show(art, deckNow, at, step || kin.beats.length, step ? K.frame(drawnText(), at, step) : svgs[at]);
      } else { if (kk) kk.clear(art); art.innerHTML = svgs[at] || ''; }
      drawScrub(moving ? kin : null);
      drawPins(moving && kin.kind === 'matrix' ? kin : null);
      said.replaceChildren();
      if (!readOnly && list.length) K.lint(drawnText()).slice(0, 3).forEach(function (f) { said.appendChild(el('li', null, f.words)); });
    }

    // Four corners: a handle on each idea's pin, dragged (or moved with the
    // arrow keys) to any spot on the field; letting go writes "across, up",
    // 0 to 100, into the idea (Ben, 2026-11-30: "should be able to be dragged
    // around to get a precise spot on the slide").
    var pinTry = 0, pinFocus = -1;
    function drawPins(kin) {
      pins.replaceChildren();
      pins.hidden = !kin || readOnly;
      if (pins.hidden) return;
      var kk = window.KineticKit, f = kk && kk.field && kk.field(art);
      if (!f) { if (pinTry++ < 40) requestAnimationFrame(function () { if (!pins.hidden || pinTry) drawPins(L.kineticOf(list[at])); }); return; }
      pinTry = 0;
      var W = canvas.clientWidth || 1, H = canvas.clientHeight || 1;
      var ax = { x: f.br.x - f.bl.x, y: f.br.y - f.bl.y }, ay = { x: f.tl.x - f.bl.x, y: f.tl.y - f.bl.y };
      function toPx(a, u) { return { x: f.bl.x + ax.x * a / 100 + ay.x * u / 100, y: f.bl.y + ax.y * a / 100 + ay.y * u / 100 }; }
      function fromPx(x, y) {
        var dx = x - f.bl.x, dy = y - f.bl.y, det = ax.x * ay.y - ax.y * ay.x || 1;
        var a = (dx * ay.y - dy * ay.x) / det * 100, u = (ax.x * dy - ax.y * dx) / det * 100;
        return [Math.round(Math.max(0, Math.min(100, a))), Math.round(Math.max(0, Math.min(100, u)))];
      }
      var spots = [[25, 75], [75, 75], [25, 25], [75, 25], [50, 50], [40, 60], [60, 40], [50, 15]];
      var pts = M.kineticPoints(M.block(list[at]).body);
      function save(i, v) {
        pts[i].parts = [pts[i].parts[0], v[0] + ', ' + v[1]]; pts[i].paired = true;
        list[at] = M.setBlock(list[at], M.setKineticPoints(M.block(list[at]).body, pts));
        changed(); paint(); drawSide();
        var back = pinFocus >= 0 && pins.querySelectorAll('.studio-pin')[pinFocus];
        if (back) { pinFocus = -1; back.focus(); }
      }
      pts.forEach(function (p, i) {
        var v = String(p.parts[1] || '').split(/[,\s]+/).map(parseFloat).filter(isFinite);
        var now = v.length >= 2 ? [v[0], v[1]] : spots[i] || [50, 50];
        var h = el('button', 'studio-pin'); h.type = 'button';
        h.style.setProperty('--pin', ['#DCC4F0', '#8FD6B4', '#F2C879', '#9CC7F0', '#F2A79C'][i % 5]);
        h.setAttribute('aria-label', 'Move ' + (p.parts[0] || 'idea ' + (i + 1)) + ': across ' + now[0] + ', up ' + now[1]);
        var tip = el('span', 'studio-pin-tip', now[0] + ', ' + now[1]); h.appendChild(tip);
        function place(a, u) { var q = toPx(a, u); h.style.left = (q.x / W * 100) + '%'; h.style.top = (q.y / H * 100) + '%'; tip.textContent = Math.round(a) + ', ' + Math.round(u); }
        place(now[0], now[1]);
        h.addEventListener('pointerdown', function (ev) {
          ev.preventDefault(); h.setPointerCapture(ev.pointerId); h.classList.add('is-moving'); remember();
          var r = canvas.getBoundingClientRect(), sx = r.width / W, sy = r.height / H, moved = now;
          function move(e) { moved = fromPx((e.clientX - r.left) / sx, (e.clientY - r.top) / sy); place(moved[0], moved[1]); }
          function up() { h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up); h.classList.remove('is-moving'); if (moved[0] !== now[0] || moved[1] !== now[1]) save(i, moved); }
          h.addEventListener('pointermove', move); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
        });
        h.addEventListener('keydown', function (ev) {
          var d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[ev.key];
          if (!d) return;
          ev.preventDefault(); remember();
          var n = ev.shiftKey ? 10 : 1, next = [Math.max(0, Math.min(100, now[0] + d[0] * n)), Math.max(0, Math.min(100, now[1] + d[1] * n))];
          pinFocus = i; save(i, next);
        });
        pins.appendChild(h);
        if (pinFocus === i) { pinFocus = -1; h.focus(); }
      });
    }

    // Under a kinetic slide: a segment for each step, and the whole of it,
      // so any moment of the motion can be looked at while its words change.
    function drawScrub(kin) {
      scrub.replaceChildren();
      scrub.hidden = !kin;
      if (!kin) return;
      scrub.appendChild(el('span', 'studio-scrub-label', 'Step'));
      var segs = el('div', 'studio-scrub-segs');
      kin.beats.forEach(function (b, i) {
        var s2 = el('button', 'studio-seg'); s2.type = 'button';
        s2.title = (i + 1) + ': ' + b; s2.setAttribute('aria-label', 'Show step ' + (i + 1) + ': ' + b);
        s2.setAttribute('aria-pressed', String(step === i + 1));
        if (step && i < step) s2.classList.add('is-past');
        s2.addEventListener('click', function () { step = i + 1; paint(); markPoint(); });
        segs.appendChild(s2);
      });
      scrub.appendChild(segs);
      var all = button('All', 'studio-seg-all', function () { step = 0; paint(); markPoint(); });
      all.setAttribute('aria-pressed', String(!step));
      scrub.appendChild(all);
    }
    function markPoint() {
      Array.prototype.forEach.call(side.querySelectorAll('.kp-row'), function (r) { r.classList.toggle('is-shown', !!step && Number(r.getAttribute('data-step')) === step); });
    }
    // The slides as a grid of thumbnails, from the toolbar, where there is no
    // room for the film down the side (Meet's stage).
    function drawJump() {
      jump.replaceChildren();
      var g = el('ol', 'studio-jump-grid');
      list.forEach(function (s2, i) {
        var li = el('li'), b = el('button', 'studio-pick'); b.type = 'button';
        b.setAttribute('aria-label', 'Slide ' + (i + 1));
        if (i === at) b.setAttribute('aria-current', 'true');
        b.appendChild(el('span', 'studio-num', String(i + 1)));
        var t = el('span', 'studio-thumb'); t.innerHTML = svgs[i] || ''; b.appendChild(t);
        if (window.KineticKit) window.KineticKit.thumb(t, L.deck(L.withoutNotes(text())), i);
        markLook(li, b, i);
        b.addEventListener('click', function () { finish(); at = i; step = 0; jump.hidden = true; redraw(); });
        li.appendChild(b); g.appendChild(li);
      });
      jump.appendChild(g);
    }
    document.addEventListener('pointerdown', function (ev) { if (ev.target.closest && ev.target.closest('.kp-menu')) return; side.querySelectorAll('.kp-more[open]').forEach(function (d) { if (!d.contains(ev.target)) d.open = false; }); });
    side.addEventListener('scroll', function () { side.querySelectorAll('.kp-more[open]').forEach(function (d) { d.open = false; }); });
    document.addEventListener('pointerdown', function (ev) { if (!jump.hidden && !jump.contains(ev.target) && !(ev.target.closest && ev.target.closest('.studio-where'))) { jump.hidden = true; drawBar(); } });

    function markLook(li, b, i) {
      if (!look[i]) return;
      li.classList.add('is-look'); b.title = look[i];
      b.setAttribute('aria-label', 'Slide ' + (i + 1) + ', to look at: ' + look[i]);
      b.appendChild(el('span', 'studio-look'));
    }
    function drawFilm() {
      film.replaceChildren();
      list.forEach(function (s, i) {
        var li = el('li', i === at ? 'is-here' : null);
        var pick = el('button', 'studio-pick'); pick.type = 'button';
        pick.setAttribute('aria-label', 'Slide ' + (i + 1));
        if (i === at) pick.setAttribute('aria-current', 'true');
        pick.appendChild(el('span', 'studio-num', String(i + 1)));
        pick.appendChild(el('span', 'studio-thumb'));
        markLook(li, pick, i);
        pick.addEventListener('click', function () { finish(); at = i; step = 0; redraw(); });
        li.appendChild(pick);
        if (!readOnly) {
          li.draggable = true;
          li.addEventListener('dragstart', function (ev) { finish(); li.classList.add('is-dragging'); ev.dataTransfer.setData('text/plain', String(i)); ev.dataTransfer.effectAllowed = 'move'; });
          li.addEventListener('dragend', function () { li.classList.remove('is-dragging'); });
          li.addEventListener('dragover', function (ev) { ev.preventDefault(); });
          li.addEventListener('drop', function (ev) {
            ev.preventDefault();
            var from = Number(ev.dataTransfer.getData('text/plain'));
            if (from === i || isNaN(from)) return;
            remember();
            list = M.move(list, from, i); at = i;
            changed(); redraw();
          });
        }
        film.appendChild(li);
      });
    }

    function drawBar() {
      bar.replaceChildren();
      var go = function (d) { finish(); at = Math.max(0, Math.min(list.length - 1, at + d)); step = 0; redraw(); };
      var where = el('div', 'studio-nav');
      var prev = tool('caret-left', 'Previous slide', function () { go(-1); }); prev.disabled = at === 0;
      var place = el('button', 'studio-where'); place.type = 'button';
      place.textContent = list.length ? (at + 1) + ' of ' + list.length : 'No slides';
      place.title = 'All the slides'; place.setAttribute('aria-expanded', String(!jump.hidden)); place.disabled = !list.length;
      var marked = Object.keys(look).length;
      if (marked) { place.appendChild(el('span', 'studio-look')); place.classList.add('is-look'); place.title = marked + (marked === 1 ? ' slide' : ' slides') + ' to look at'; place.setAttribute('aria-label', place.textContent + ', ' + place.title); }
      place.addEventListener('click', function () { finish(); jump.hidden = !jump.hidden; if (!jump.hidden) drawJump(); place.setAttribute('aria-expanded', String(!jump.hidden)); });
      var next = tool('caret-right', 'Next slide', function () { go(1); }); next.disabled = at >= list.length - 1;
      where.appendChild(prev); where.appendChild(place); where.appendChild(next);
      bar.appendChild(where);
      if (readOnly) return;
      var group = el('div', 'studio-tools');
      var add = tool('plus', 'New slide', function () { adder.hidden = !adder.hidden; add.setAttribute('aria-expanded', String(!adder.hidden)); }, true);
      add.classList.add('is-primary'); add.setAttribute('aria-expanded', String(!adder.hidden));
      group.appendChild(add);
      var dup = tool('copy', 'Duplicate slide', function () { finish(); remember(); list.splice(at + 1, 0, list[at].slice()); at += 1; step = 0; changed(); redraw(); });
      var del = tool('trash', 'Delete slide', function () { finish(); remember(); list.splice(at, 1); at = Math.max(0, Math.min(at, list.length - 1)); step = 0; changed(); redraw(); });
      dup.disabled = del.disabled = !list.length;
      group.appendChild(dup); group.appendChild(del);
      group.appendChild(el('span', 'studio-sep'));
      var undo = tool('arrow-counter-clockwise', 'Undo', function () { finish(); restore(past, ahead); }); undo.disabled = !past.length;
      var redo = tool('arrow-clockwise', 'Redo', function () { finish(); restore(ahead, past); }); redo.disabled = !ahead.length;
      group.appendChild(undo); group.appendChild(redo);
      bar.appendChild(group);
      var end = el('div', 'studio-bar-end');
      // Slides are edited on the slide. The words behind them are one step away, in a menu,
      // never a peer choice (Ben, December 11, 2026: "We should never have to edit slides as plain text").
      if (asText) {
        end.appendChild(button('Back to the slide', 'studio-view-btn is-back', function () { toggleText(); }));
      } else {
        var more = el('details', 'studio-more');
        var mTop = el('summary'); mTop.innerHTML = svgIcon('dots-three-vertical'); mTop.setAttribute('aria-label', 'More ways to edit'); mTop.title = 'More ways to edit';
        more.appendChild(mTop);
        var menu = el('div', 'studio-more-menu');
        menu.appendChild(button('Edit as text (advanced)', 'studio-view-btn', function () { more.open = false; toggleText(); }));
        more.appendChild(menu);
        end.appendChild(more);
      }
      if (list.length) end.appendChild(tool('play', 'Play', play, true));
      if (o.done) end.appendChild(o.done);
      bar.appendChild(end);
    }

    function drawAdder() {
      adder.replaceChildren();
      L.ADD.forEach(function (a) {
        var b = el('button', 'studio-tile'); b.type = 'button';
        var pic = el('span', 'studio-thumb'); pic.innerHTML = K.render(L.deck(a.text))[0] || '';
        b.appendChild(pic); b.appendChild(el('span', null, a.label));
        b.addEventListener('click', function () {
          finish(); remember();
          list.splice(list.length ? at + 1 : 0, 0, a.text.replace(/\s+$/, '').split('\n'));
          at = list.length === 1 ? 0 : at + 1;
          adder.hidden = true;
          changed(); redraw();
        });
        adder.appendChild(b);
      });
    }

    // Where a drawn line is, as a share of the slide, so it holds at any size.
    function place(nodes) {
      var c = canvas.getBoundingClientRect(), l = 1e9, t = 1e9, r = -1e9, b = -1e9;
      nodes.forEach(function (n) {
        var x = n.getBoundingClientRect();
        l = Math.min(l, x.left); t = Math.min(t, x.top); r = Math.max(r, x.right); b = Math.max(b, x.bottom);
      });
      return { left: l - c.left, top: t - c.top, width: r - l, height: b - t, scale: c.width / W };
    }
    function pin(node, p) {
      node.style.left = (p.left / (p.scale * W) * 100) + '%';
      node.style.top = (p.top / (p.scale * H) * 100) + '%';
      node.style.width = (p.width / (p.scale * W) * 100) + '%';
      node.style.height = (p.height / (p.scale * H) * 100) + '%';
    }

    function drawHits() {
      hits.replaceChildren();
      if (readOnly || !list.length) return;
      var svg = art.querySelector('svg');
      if (!svg) return;
      var nodes = Array.prototype.slice.call(svg.querySelectorAll('text'));
      var lines = list[at], items = M.editable(lines);
      var groups = M.match(items, nodes.map(function (n) { return n.textContent; }));
      var lost = [];
      items.forEach(function (it, i) {
        if (!groups[i].length) { lost.push(it); return; }
        var drawn = groups[i].map(function (k) { return nodes[k]; });
        var hit = el('button', 'studio-hit'); hit.type = 'button';
        hit.setAttribute('aria-label', 'Change: ' + M.plain(it.words));
        pin(hit, place(drawn));
        hit.addEventListener('pointerdown', function (ev) { ev.preventDefault(); finish(); open(it.line); });
        hit.addEventListener('click', function (ev) { if (ev.detail === 0) { finish(); open(it.line); } });
        hits.appendChild(hit);
      });
      var b = M.block(lines), inner = b && (b.app === 'kinetic' || b.app === 'motion') ? svg : svg.querySelector('svg');
      if (b && inner) {
        var spots = spotsOf(b, inner);
        spots.forEach(function (c, n) {
          var hit = el('button', 'studio-hit'); hit.type = 'button';
          hit.setAttribute('aria-label', 'Change: ' + (c.text || 'an empty cell'));
          pin(hit, { left: c.left, top: c.top, width: c.width, height: c.height, scale: c.scale });
          hit.addEventListener('pointerdown', function (ev) { ev.preventDefault(); finish(); openSpot(n); });
          hit.addEventListener('click', function (ev) { if (ev.detail === 0) { finish(); openSpot(n); } });
          hits.appendChild(hit);
        });
        if (!spots.length) {
          var area = el('button', 'studio-hit is-block'); area.type = 'button';
          area.setAttribute('aria-label', 'Change the numbers');
          pin(area, place([inner]));
          area.addEventListener('click', function () { var f = side.querySelector('[data-block] input, [data-block] textarea'); if (f) f.focus(); });
          hits.appendChild(area);
        }
      }
      if (M.layoutOf(lines) !== 'title' && !b) [0, 1].forEach(function (col) {
        var mine = items.filter(function (x, i) { return x.column === col && groups[i].length; });
        if (!mine.length) return;
        var last = mine[mine.length - 1], g = groups[items.indexOf(last)];
        var p = place(g.map(function (k) { return nodes[k]; }));
        var plus = el('button', 'studio-ghost', 'Add a point'); plus.type = 'button';
        plus.style.left = (p.left / (p.scale * W) * 100) + '%';
        plus.style.top = ((p.top + p.height + 8 * p.scale) / (p.scale * H) * 100) + '%';
        plus.addEventListener('pointerdown', function (ev) { ev.preventDefault(); finish(); addPoint(last.line); });
        plus.addEventListener('click', function (ev) { if (ev.detail === 0) { finish(); addPoint(last.line); } });
        hits.appendChild(plus);
      });
      drawLost(lost);
    }
    // Words the renderer drew some other way still have a field.
    var lostBox = el('div', 'studio-group');
    function drawLost(lost) {
      lostBox.replaceChildren();
      lostBox.hidden = !lost.length;
      if (!lost.length) return;
      lostBox.appendChild(el('p', 'ui-label', 'More words'));
      lost.forEach(function (it) {
        var f = el('input'); f.value = it.words; f.setAttribute('aria-label', 'Words');
        f.addEventListener('focus', remember);
        f.addEventListener('input', function () { list[at] = M.setWords(list[at], it.line, f.value); changed(); paint(); });
        lostBox.appendChild(f);
      });
    }

    // The places on a table or diagram a person can type, where they are drawn.
    // Each cell is drawn even when empty, so a table's text is its grid, in order.
    function spotsOf(b, inner) {
      var c = canvas.getBoundingClientRect(), scale = c.width / W;
      var nodes = Array.prototype.slice.call(inner.querySelectorAll('text'));
      function at(n, width) {
        var m = n.getScreenCTM(), size = Number(n.getAttribute('font-size')) || 20, px = size * m.a;
        var left = m.e + m.a * Number(n.getAttribute('x')) - c.left, base = m.f + m.d * Number(n.getAttribute('y')) - c.top;
        return { node: n, left: left, top: base - px * 0.95, width: width * m.a, height: px * 1.3, px: px, scale: scale };
      }
      if (b.app === 'github') return [];
      if (b.app === 'sheet') {
        var g = M.grid(b.body);
        if (g.chart) return [];
        var rows = M.even(g.rows), cols = rows[0] ? rows[0].length : 0;
        if (!cols || nodes.length !== rows.length * cols) return [];
        var pitch = cols > 1 ? Number(nodes[1].getAttribute('x')) - Number(nodes[0].getAttribute('x')) : 800;
        return nodes.map(function (n, i) {
          var y = Math.floor(i / cols), x = i % cols;
          return Object.assign(at(n, pitch - 12), { text: rows[y][x].replace(TYPE, ''), y: y, x: x, rows: rows.length, cols: cols });
        });
      }
      var items = M.outline(b.body), found = M.match(items, nodes.map(function (n) { return n.textContent; })), out = [];
      items.forEach(function (it, i) {
        if (!found[i].length) return;
        var n = nodes[found[i][0]], r = n.getBoundingClientRect();
        var spot = at(n, r.width / n.getScreenCTM().a + 8);
        out.push(Object.assign(spot, { left: r.left - c.left, text: it.words, line: it.line, center: true }));
      });
      return out;
    }
    var TYPE = /:(number|money|text|name|date|percent)$/;
    var cell = null;
    function openSpot(n) {
      var lines = list[at], b = M.block(lines), inner = art.querySelector(b && (b.app === 'kinetic' || b.app === 'motion') ? 'svg' : 'svg svg');
      if (!b || !inner) return;
      var spots = spotsOf(b, inner), c = spots[n];
      if (!c) return;
      if (c.y != null) { cell = { y: c.y, x: c.x }; drawSide(); }
      remember();
      var box2 = el('div', 'studio-type');
      box2.contentEditable = 'plaintext-only';
      if (box2.contentEditable !== 'plaintext-only') box2.contentEditable = 'true';
      box2.setAttribute('role', 'textbox');
      box2.setAttribute('aria-label', c.y != null ? 'Row ' + (c.y + 1) + ', column ' + (c.x + 1) : 'A label');
      box2.textContent = c.text;
      var st = box2.style;
      st.fontSize = c.px + 'px'; st.lineHeight = c.height + 'px';
      st.fontWeight = c.node.getAttribute('font-weight') || '400';
      st.color = c.node.getAttribute('fill') || '#E8EDEA';
      st.background = '#1B2320';
      st.left = c.left + 'px'; st.top = c.top + 'px'; st.minWidth = Math.max(c.width, 40) + 'px'; st.minHeight = c.height + 'px';
      if (c.y != null) st.width = c.width + 'px';
      canvas.appendChild(box2);
      function write(words) {
        var fresh = M.block(list[at]);
        if (c.y == null) { list[at] = M.setBlock(list[at], M.setOutline(fresh.body, c.line, words)); return; }
        var g = M.grid(fresh.body); g.rows = M.even(g.rows);
        var type = TYPE.exec(g.rows[c.y][c.x]);
        g.rows[c.y][c.x] = String(words).replace(/\s*\n\s*/g, ' ').replace(/\|/g, '/').trim() + (type ? type[0] : '');
        list[at] = M.setBlock(list[at], M.ungrid(g));
      }
      typing = { node: box2, spot: true, write: write, before: c.text, cancelled: false };
      box2.focus();
      var range = document.createRange(); range.selectNodeContents(box2);
      var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);
      var live = null;
      box2.addEventListener('input', function () {
        write(box2.textContent);
        clearTimeout(live);
        live = setTimeout(function () { if (typing && typing.node === box2) { paint(); changed(); } }, 250);
      });
      box2.addEventListener('blur', function (ev) { if (typing && typing.node === box2) finish(!!ev.relatedTarget && side.contains(ev.relatedTarget)); });
      box2.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape') {
          ev.preventDefault(); typing.cancelled = true; finish();
          // Leaving a row Enter just added takes the empty row away again.
          if (c.y != null) {
            var left = M.grid(M.block(list[at]).body); left.rows = M.even(left.rows);
            var last = left.rows[left.rows.length - 1];
            if (left.rows.length > 1 && last.every(function (x) { return !String(x).trim(); })) {
              left.rows.pop(); list[at] = M.setBlock(list[at], M.ungrid(left)); changed(); paint(); drawHits();
            }
          }
          return;
        }
        if (ev.key !== 'Tab' && ev.key !== 'Enter') return;
        ev.preventDefault();
        var step = ev.key === 'Enter' ? (c.y != null ? c.cols : 1) : (ev.shiftKey ? -1 : 1);
        finish();
        var next = n + step;
        if (c.y != null && next >= c.rows * c.cols) {
          remember();
          var g = M.grid(M.block(list[at]).body); g.rows = M.even(g.rows);
          g.rows.push(new Array(c.cols).fill(''));
          list[at] = M.setBlock(list[at], M.ungrid(g));
          changed(); paint(); drawHits();
          next = g.rows.length * c.cols - c.cols + (ev.key === 'Enter' ? c.x : 0);
        }
        if (next >= 0) openSpot(next);
      });
    }

    function addPoint(line) {
      remember();
      var r = M.addAfter(list[at], line);
      list[at] = M.setWords(r.lines, r.line, 'A new point');
      paint(); drawHits();
      open(r.line, true);
    }

    // The box laid over a line, in that line's own type.
    function open(line, fresh) {
      var svg = art.querySelector('svg');
      if (!svg) return;
      var nodes = Array.prototype.slice.call(svg.querySelectorAll('text'));
      var items = M.editable(list[at]);
      var groups = M.match(items, nodes.map(function (n) { return n.textContent; }));
      var i = items.findIndex(function (x) { return x.line === line; });
      if (i < 0 || !groups[i].length) return;
      var drawn = groups[i].map(function (k) { return nodes[k]; }), first = drawn[0];
      var p = place(drawn), s = p.scale, item = items[i];
      var size = Number(first.getAttribute('font-size')) || 34;
      var middle = first.getAttribute('text-anchor') === 'middle';
      var gap = drawn[1] ? Number(drawn[1].getAttribute('y')) - Number(first.getAttribute('y')) : size * 1.3;
      var two = M.layoutOf(list[at]) === 'two' && item.kind !== 'head';
      var right = (two && item.column === 0 ? W / 2 - 16 : W - EDGE) * s;
      var box2 = el('div', 'studio-type');
      box2.contentEditable = 'plaintext-only';
      if (box2.contentEditable !== 'plaintext-only') box2.contentEditable = 'true';
      box2.setAttribute('role', 'textbox');
      box2.setAttribute('aria-label', 'Words on this slide');
      box2.spellcheck = true;
      box2.textContent = item.words;
      var st = box2.style;
      st.fontSize = (size * s) + 'px';
      st.fontWeight = first.getAttribute('font-weight') || '400';
      st.color = first.getAttribute('fill') || '#E8EDEA';
      st.lineHeight = (gap * s) + 'px';
      st.background = PAPER;
      st.top = (p.top - (gap - size) * s / 2) + 'px';
      st.minHeight = (p.height + (gap - size) * s) + 'px';
      if (middle) { st.left = (EDGE * s) + 'px'; st.width = ((W - 2 * EDGE) * s) + 'px'; st.textAlign = 'center'; }
      else { st.left = p.left + 'px'; st.width = (right - p.left) + 'px'; }
      canvas.appendChild(box2);
      if (!fresh) remember();
      typing = { node: box2, line: line, before: item.words, fresh: !!fresh, cancelled: false };
      box2.focus();
      var range = document.createRange();
      range.selectNodeContents(box2);
      if (!fresh) range.collapse(false);
      var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);

      var live = null;
      box2.addEventListener('input', function () {
        if (!typing) return;
        typing.fresh = false;
        list[at] = M.setWords(list[at], line, box2.textContent);
        clearTimeout(live);
        live = setTimeout(function () { if (typing && typing.node === box2) { paint(); drawHits(); changed(); } }, 250);
      });
      box2.addEventListener('blur', function (ev) { if (typing && typing.node === box2) finish(!!ev.relatedTarget && side.contains(ev.relatedTarget)); });
      box2.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape') { ev.preventDefault(); typing.cancelled = true; finish(); return; }
        if (ev.key === 'Enter') {
          ev.preventDefault();
          var l = line; finish();
          var still = M.editable(list[at]).some(function (x) { return x.line === l; });
          if (still) addPoint(l);
          return;
        }
        if (ev.key === 'Backspace' && !box2.textContent && item.kind !== 'head') {
          ev.preventDefault();
          var before = items[i - 1];
          typing.node = null; box2.remove(); typing = null;
          list[at] = M.remove(list[at], line);
          changed(); paint(); drawHits();
          if (before) open(before.line);
        }
      });
    }
    // keepSide: the focus is moving into the side, so redrawing the side would
    // take away the field just pressed (found typing a kinetic slide's points).
    function finish(keepSide) {
      if (!typing) return;
      var t = typing; typing = null;
      if (t.spot) {
        var said2 = t.node.textContent;
        t.node.remove();
        t.write(t.cancelled ? t.before : said2);
        if (t.cancelled || said2.trim() === t.before) past.pop();
        changed(); drawBar(); paint(); drawHits(); if (!keepSide) drawSide();
        return;
      }
      if (t.node) {
        var words = t.node.textContent.trim();
        t.node.remove();
        if (t.cancelled) { if (t.fresh) list[at] = M.remove(list[at], t.line); else list[at] = M.setWords(list[at], t.line, t.before); past.pop(); }
        else if (t.fresh || (!words && M.pieces(list[at][t.line]).kind !== 'head')) list[at] = M.remove(list[at], t.line);
        else if (words) list[at] = M.setWords(list[at], t.line, words);
        else list[at] = M.setWords(list[at], t.line, t.before);
      }
      changed(); drawBar(); paint(); drawHits(); if (!keepSide) drawSide();
    }

    // The inspector: what this slide is and what it holds, in sections that
    // read the same way on every slide (each a name, then its controls).
    var choosing = false, sideWas = null;
    function drawSide() {
      if (readOnly) return;
      // A different view of the inspector starts at its top; the same one
      // keeps its place while its rows change.
      var view = (choosing ? 'pick' : 'edit') + at + ((L.kineticOf(list[at] || []) || {}).kind || '');
      var keep = view === sideWas ? side.scrollTop : 0; sideWas = view;
      requestAnimationFrame(function () { side.scrollTop = keep; });
      side.replaceChildren();
      side.hidden = !list.length || asText;
      if (side.hidden) return;
      var lines = list[at], now = M.layoutOf(lines), b = M.block(lines);
      if (choosing) { side.appendChild(kindPicker(b && /^(kinetic|motion)$/.test(b.app) ? b : null)); return; }
      if (b && /^(kinetic|motion)$/.test(b.app)) { side.appendChild(kineticEditor(b, function (body, quiet) { list[at] = M.setBlock(list[at], body); changed(); paint(); if (!quiet) drawHits(); })); side.appendChild(lostBox); return; }

      var lay = section('Layout');
      var tiles = el('div', 'studio-layouts');
      M.LAYOUTS.forEach(function (x) {
        var t = el('button', 'studio-layout'); t.type = 'button';
        t.setAttribute('aria-pressed', String(x.key === now));
        t.innerHTML = layoutPicture(x.key);
        t.appendChild(el('span', null, x.label));
        t.addEventListener('click', function () { edit(function (a) { return M.setLayout(a, x.key); }); });
        tiles.appendChild(t);
      });
      var moving = el('button', 'studio-layout is-kinetic'); moving.type = 'button';
      moving.innerHTML = svgIcon('cube'); moving.appendChild(el('span', null, 'Kinetic'));
      moving.title = 'The points arrive in motion, one step at a time';
      moving.addEventListener('click', function () { finish(); choosing = true; drawSide(); });
      if (!b) tiles.appendChild(moving);
      lay.appendChild(tiles);
      if (M.editable(lines).length > 2 && now !== 'title') {
        var rev = el('label', 'studio-switch');
        var on = el('input'); on.type = 'checkbox'; on.checked = M.revealed(lines);
        on.addEventListener('change', function () { edit(function (a) { return M.setRevealed(a, on.checked); }); });
        rev.appendChild(on); rev.appendChild(el('span', null, 'Show points one at a time'));
        lay.appendChild(rev);
      }
      side.appendChild(lay);

      var ic = section('Icon');
      var pick = el('select'); pick.setAttribute('aria-label', 'Icon');
      pick.appendChild(new Option('None', ''));
      var has = M.iconOf(lines);
      ICONS.concat(has && ICONS.indexOf(has) < 0 ? [has] : []).forEach(function (n) { var words = n.replace(/-/g, ' '); pick.appendChild(new Option(words.charAt(0).toUpperCase() + words.slice(1), n)); });
      pick.value = has;
      pick.addEventListener('change', function () { edit(function (a) { return M.setIcon(a, pick.value); }); });
      ic.appendChild(pick);
      side.appendChild(ic);

      var pic = M.picture(lines);
      if (pic) side.appendChild(pictureEditor(pic));
      if (b) side.appendChild(blockEditor(b));
      else {
        var more = section('Add to this slide');
        var row = el('div', 'studio-inserts');
        var ICON = { picture: 'image', table: 'table', chart: 'chart-bar', diagram: 'tree-structure', github: 'github' };
        if (!pic) row.appendChild(tool('image', 'Picture', function () { addPicture(more); }, true));
        ['table', 'chart', 'diagram', 'github'].forEach(function (k) {
          var a = L.ADD.filter(function (x) { return x.key === k; })[0];
          row.appendChild(tool(ICON[k], a.label, function () {
            var fence = /```[\s\S]*```/.exec(a.text)[0].replace('repo: ', 'repo: ' + ((o.github && o.github.repo) || '')).split('\n');
            edit(function (x) { return x.concat([''], fence); });
          }, true));
        });
        more.appendChild(row);
        side.appendChild(more);
      }
      side.appendChild(lostBox);
    }
    // Every kind, as a picture of it moving, in two groups; and the plain
    // slide, so a kind is changed or taken off in one place.
    function kindPicker(b) {
      var now = b ? (L.kineticOf(list[at]) || {}).kind : '';
      var wrap = el('div', 'studio-picker');
      var head = el('div', 'studio-sec-head');
      head.appendChild(tool('arrow-left', 'Back', function () { choosing = false; drawSide(); }));
      head.appendChild(el('h3', null, 'How it moves'));
      wrap.appendChild(head);
      function choose(key) {
        choosing = false;
        if (!key) { if (b) edit(M.makeStill); else drawSide(); return; }
        if (b) { remember(); list[at] = M.setBlock(list[at], M.setKineticKind(M.block(list[at]).body, key)); step = 0; changed(); redraw(); return; }
        var a = L.ADD.filter(function (x) { return x.key === 'kinetic'; })[0];
        var fence = /```[\s\S]*```/.exec(a.text)[0].split('\n');
        edit(function (x) { var y = M.makeKinetic(x, fence), nb = M.block(y); return M.setBlock(y, M.setKineticKind(nb.body, key)); });
      }
      function tile(key, name, when, img) {
        var t = el('button', 'kinetic-kind'); t.type = 'button';
        t.setAttribute('role', 'radio'); t.setAttribute('aria-checked', String(key === now)); t.title = when;
        if (img) { var i = el('img'); i.src = img; i.alt = ''; i.loading = 'lazy'; t.appendChild(i); }
        else { var ph = el('span', 'kinetic-plain'); ph.innerHTML = layoutPicture('slide'); t.appendChild(ph); }
        t.appendChild(el('span', 'kinetic-kind-name', name));
        t.addEventListener('click', function () { choose(key); });
        return t;
      }
      [['One thing after another', function (k) { return k.group !== 'relate'; }], ['How things relate', function (k) { return k.group === 'relate'; }]].forEach(function (g, gi) {
        wrap.appendChild(el('p', 'studio-picker-group', g[0]));
        var grid = el('div', 'kinetic-kinds'); grid.setAttribute('role', 'radiogroup'); grid.setAttribute('aria-label', g[0]);
        if (gi === 0) grid.appendChild(tile('', 'Plain slide', 'Words that hold still', null));
        L.KINETIC_KINDS.filter(g[1]).forEach(function (k) { grid.appendChild(tile(k.key, k.name, k.when, '/assets/kinetic/' + k.key + '.png?v=20261130a')); });
        wrap.appendChild(grid);
      });
      return wrap;
    }
    // A picture: a file the leader chooses (where the page can store one) or
    // an address, then the words read out in its place.
    function addPicture(group) {
      if (group.querySelector('[data-add-picture]')) return;
      var form = el('div', 'studio-picture-add');
      form.setAttribute('data-add-picture', '');
      var said = el('p', 'small');
      said.setAttribute('role', 'status');
      if (o.upload) {
        var lab = el('label', 'btn-secondary small studio-file', 'Choose a picture');
        var file = el('input'); file.type = 'file'; file.accept = 'image/png,image/jpeg,image/webp'; file.className = 'visually-hidden';
        lab.appendChild(file);
        file.addEventListener('change', function () {
          var f = file.files && file.files[0];
          if (!f) return;
          said.textContent = 'Adding the picture…';
          o.upload(f).then(function (url) {
            edit(function (x) { return M.setPicture(x, url, f.name.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ')); });
          }, function (e) { said.textContent = 'The picture was not added: ' + (e && e.message ? e.message : e) + '.'; });
        });
        form.appendChild(lab);
      }
      var addr = el('input'); addr.type = 'url'; addr.placeholder = 'https://'; addr.setAttribute('aria-label', 'The picture’s address');
      var go = button('Add', null, function () {
        var u = addr.value.trim();
        if (!/^https:\/\/\S+$/.test(u)) { said.textContent = 'A full address that starts with https://'; return; }
        edit(function (x) { return M.setPicture(x, u, ''); });
      });
      form.appendChild(addr); form.appendChild(go); form.appendChild(said);
      group.appendChild(form);
      (o.upload ? form.querySelector('label') : addr).focus();
    }
    function pictureEditor(pic) {
      var wrap = section('Picture');
      var img = el('img', 'studio-picture'); img.src = window.SlidesLib.pictureUrl(pic.url); img.alt = '';
      wrap.appendChild(img);
      var words = el('input'); words.value = pic.alt; words.placeholder = 'What it shows'; words.setAttribute('aria-label', 'What the picture shows, read out in its place');
      words.addEventListener('focus', remember);
      words.addEventListener('change', function () { list[at] = M.setPicture(list[at], pic.url, words.value); changed(); paint(); });
      wrap.appendChild(words);
      wrap.appendChild(button('Remove the picture', null, function () { edit(function (x) { return M.removePicture(x); }); }));
      return wrap;
    }
    function edit(fn) {
      finish(); remember();
      list[at] = fn(list[at]);
      changed(); redraw();
    }

    // A kinetic slide: how it moves (a card that opens every kind), the
    // names of its two sides where its kind relates two things, and its
    // points, one row each in the order they arrive. A row's step number is
    // where it lands in the motion; choosing a row shows that step above.
    function kineticEditor(b, write) {
      var box = el('div', 'studio-kinetic');
      var m = L.kineticOf(list[at]) || { kind: 'stack', labels: [] }, k = L.kindOf(m.kind);
      var pts = M.kineticPoints(b.body).map(function (p) { return Object.assign(p, { paired: !!k.pair }); });
      function save(quiet) { write(M.setKineticPoints(M.block(list[at]).body, pts), quiet); }
      function redrawRows() { drawSide(); }

      var kindSec = section('How it moves');
      var card = el('button', 'kinetic-now'); card.type = 'button';
      var thumb = el('img'); thumb.src = '/assets/kinetic/' + k.key + '.png?v=20261130a'; thumb.alt = '';
      var words = el('span', 'kinetic-now-words');
      words.appendChild(el('strong', null, k.name));
      words.appendChild(el('span', null, k.when));
      card.appendChild(thumb); card.appendChild(words);
      card.appendChild(el('span', 'kinetic-now-change', 'Change'));
      card.addEventListener('click', function () { finish(); choosing = true; drawSide(); });
      kindSec.appendChild(card);
      box.appendChild(kindSec);

      if (k.labels) {
        var labSec = section('The two sides');
        var pair = el('div', 'kp-pair');
        [0, 1].forEach(function (i) {
          var f = el('input'); f.value = m.labels[i] || ''; f.placeholder = k.labels[i]; f.setAttribute('aria-label', k.labels[i]);
          f.addEventListener('focus', remember);
          f.addEventListener('input', function () { var now2 = (L.kineticOf(list[at]) || {}).labels || []; var next = [now2[0] || '', now2[1] || '']; next[i] = f.value; write(M.setKineticLabels(M.block(list[at]).body, next), true); });
          pair.appendChild(f);
        });
        labSec.appendChild(pair);
        box.appendChild(labSec);
      }

      var count = el('span', 'studio-sec-count', pts.length + ' of ' + L.KINETIC_MOST);
      var ptSec = section(k.pair ? k.pair[0] + ' and ' + k.pair[1].toLowerCase() : k.depth ? 'Causes and what follows' : 'Points', count);
      var pictured = k.pictures !== false;
      var rows = el('ol', 'kp-rows'); rows.setAttribute('aria-label', 'The points, in the order they arrive');
      var dragFrom = -1;
      pts.forEach(function (p, i) {
        var lastStep = L.beatsOf(k.key, pts.slice(0, i + 1), m.labels || []).length;
        var row = el('li', 'kp-row'); row.setAttribute('data-step', String(lastStep));
        if (k.depth) row.style.setProperty('--depth', p.depth || 0);
        var grip = el('span', 'kp-grip'); grip.innerHTML = svgIcon('dots-six-vertical'); grip.title = 'Drag to reorder';
        grip.setAttribute('aria-hidden', 'true');
        row.draggable = true;
        row.addEventListener('dragstart', function (ev) { if (!ev.target.closest || ev.target !== row) return; dragFrom = i; row.classList.add('is-dragging'); ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', String(i)); });
        row.addEventListener('dragend', function () { row.classList.remove('is-dragging'); });
        row.addEventListener('dragover', function (ev) { if (dragFrom >= 0) ev.preventDefault(); });
        row.addEventListener('drop', function (ev) { ev.preventDefault(); if (dragFrom < 0 || dragFrom === i) return; remember(); pts = M.move(pts, dragFrom, i); dragFrom = -1; save(); redrawRows(); });
        row.appendChild(grip);
        row.appendChild(el('span', 'kp-num', String(i + 1)));
        var fields = el('div', 'kp-fields');
        function field(val, ph, label, set) {
          // A point wraps to show all its words, growing as it is written.
          var f = el('textarea'); f.rows = 1; f.value = val; f.placeholder = ph; f.setAttribute('aria-label', label);
          var grow = function () { if (!('fieldSizing' in f.style)) { f.style.height = 'auto'; f.style.height = f.scrollHeight + 2 + 'px'; } };
          requestAnimationFrame(grow); f.addEventListener('input', grow);
          f.addEventListener('focus', function () { remember(); step = lastStep; paint(); markPoint(); });
          f.addEventListener('input', function () { set(f.value); hint(); save(true); });
          f.addEventListener('keydown', function (ev) {
            if (ev.key === 'Enter') { ev.preventDefault(); if (pts.length < L.KINETIC_MOST) addAfter(i); }
            if (ev.key === 'Backspace' && !f.value && pts.length > 1 && !fields.querySelector('textarea:not(:focus)')?.value) { ev.preventDefault(); remember(); pts.splice(i, 1); save(); redrawRows(); focusRow(Math.max(0, i - 1)); }
          });
          fields.appendChild(f);
          return f;
        }
        if (k.pair) {
          var names = k.labels && m.labels && (k.key === 'versus' || k.key === 'flip') ? m.labels : [];
          field(p.parts[0], names[0] || k.pair[0], (names[0] || k.pair[0]) + ', point ' + (i + 1), function (v) { pts[i].parts[0] = v; });
          field(p.parts[1], names[1] || k.pair[1], (names[1] || k.pair[1]) + ', point ' + (i + 1), function (v) { pts[i].parts[1] = v; });
        } else field(p.words, 'A point', 'Point ' + (i + 1), function (v) { pts[i].words = v; pts[i].parts = [v, '']; });
        var warn = el('p', 'kp-warn');
        function hint() {
          var n = String(k.pair ? pts[i].parts.join(' ') : pts[i].words).trim().split(/\s+/).filter(Boolean).length;
          warn.textContent = n > (k.pair ? 12 : 8) ? 'Long points get small on the stage.' : '';
        }
        hint();
        fields.appendChild(warn);
        row.appendChild(fields);
        if (pictured) {
          var slot = el('button', 'kp-pic' + (p.picture ? ' has-picture' : '')); slot.type = 'button';
          if (p.picture) { var im = el('img'); im.src = L.pictureUrl(p.picture.url); im.alt = ''; slot.appendChild(im); slot.title = 'Picture: ' + (p.picture.alt || ''); slot.setAttribute('aria-label', 'Change the picture on point ' + (i + 1)); }
          else { slot.innerHTML = svgIcon('image'); slot.title = 'Add a picture'; slot.setAttribute('aria-label', 'Add a picture to point ' + (i + 1)); }
          slot.addEventListener('click', function () { pointPicture(row, i); });
          row.appendChild(slot);
        }
        var more = el('details', 'kp-more');
        var sum = el('summary'); sum.innerHTML = svgIcon('dots-three'); sum.setAttribute('aria-label', 'More for point ' + (i + 1)); sum.title = 'More';
        more.appendChild(sum);
        var menu = el('div', 'kp-menu'); menu.setAttribute('role', 'menu');
        function item(icon, label, fn, off) { var x = el('button', 'kp-item'); x.type = 'button'; x.setAttribute('role', 'menuitem'); x.innerHTML = svgIcon(icon); x.appendChild(el('span', null, label)); x.disabled = !!off; x.addEventListener('click', function () { more.open = false; fn(); }); menu.appendChild(x); }
        item('arrow-up', 'Move up', function () { remember(); pts = M.move(pts, i, i - 1); save(); redrawRows(); }, i === 0);
        item('arrow-down', 'Move down', function () { remember(); pts = M.move(pts, i, i + 1); save(); redrawRows(); }, i === pts.length - 1);
        if (k.depth) {
          item('text-indent', 'Indent: caused by the one above', function () { remember(); pts[i].depth = Math.min(3, (pts[i].depth || 0) + 1); save(); redrawRows(); }, i === 0 || (p.depth || 0) > (pts[i - 1].depth || 0));
          item('text-outdent', 'Outdent', function () { remember(); pts[i].depth = Math.max(0, (pts[i].depth || 0) - 1); save(); redrawRows(); }, !(p.depth > 0));
        }
        if (p.picture) item('x', 'Remove the picture', function () { remember(); pts[i].picture = null; save(); redrawRows(); });
        item('trash', 'Delete point', function () { remember(); pts.splice(i, 1); save(); redrawRows(); }, pts.length < 2);
        more.appendChild(menu);
        // The menu is placed on the page itself, above the button when there
        // is no room under it, so the inspector's own edge never cuts it off.
        more.addEventListener('toggle', function () {
          if (!more.open) { if (menu.parentNode !== more) more.appendChild(menu); menu.removeAttribute('style'); return; }
          side.querySelectorAll('.kp-more[open]').forEach(function (d) { if (d !== more) d.open = false; });
          // Placed in the studio's own box (a container query's box holds what is fixed).
          root.appendChild(menu);
          var r = sum.getBoundingClientRect(), o2 = root.getBoundingClientRect(), h = menu.offsetHeight || 180, below = Math.min(window.innerHeight, o2.bottom) - r.bottom;
          menu.style.position = 'absolute';
          menu.style.left = Math.max(4, r.right - o2.left - 200) + 'px';
          menu.style.top = (below < h + 8 ? Math.max(4, r.top - o2.top - h - 4) : r.bottom - o2.top + 4) + 'px';
        });
        row.appendChild(more);
        rows.appendChild(row);
      });
      ptSec.appendChild(rows);
      function addAfter(i) {
        remember();
        pts.splice(i + 1, 0, { words: '', parts: ['', ''], depth: pts[i] ? pts[i].depth || 0 : 0, picture: null, paired: !!k.pair });
        save(); redrawRows(); focusRow(i + 1);
      }
      function focusRow(i) { var r = side.querySelectorAll('.kp-row')[i], f = r && r.querySelector('textarea'); if (f) f.focus(); }
      var add = el('button', 'kp-add'); add.type = 'button'; add.innerHTML = svgIcon('plus'); add.appendChild(el('span', null, 'Add a point'));
      add.disabled = pts.length >= L.KINETIC_MOST;
      add.title = add.disabled ? 'Eight points at most, so each one can be read' : 'Add a point (or press Enter in the last one)';
      add.addEventListener('click', function () { addAfter(pts.length - 1); });
      ptSec.appendChild(add);
      if (!pictured && pts.some(function (p) { return p.picture; })) ptSec.appendChild(el('p', 'kp-warn', k.name + ' draws words only; the pictures show with a kind that has cards.'));
      box.appendChild(ptSec);

      function pointPicture(row, i) {
        if (row.querySelector('[data-add-picture]')) return;
        var form = el('div', 'studio-picture-add'); form.setAttribute('data-add-picture', '');
        var said2 = el('p', 'small'); said2.setAttribute('role', 'status');
        var put = function (url) { remember(); pts[i].picture = { url: url, alt: pts[i].parts[0] || pts[i].words }; save(); redrawRows(); };
        if (o.upload) {
          var lab = el('label', 'btn-secondary small studio-file', 'Choose a picture');
          var file = el('input'); file.type = 'file'; file.accept = 'image/png,image/jpeg,image/webp'; file.className = 'visually-hidden';
          lab.appendChild(file);
          file.addEventListener('change', function () {
            var f = file.files && file.files[0];
            if (!f) return;
            said2.textContent = 'Adding the picture…';
            o.upload(f).then(put, function (e) { said2.textContent = 'The picture was not added: ' + (e && e.message ? e.message : e) + '.'; });
          });
          form.appendChild(lab);
        }
        var addr = el('input'); addr.type = 'url'; addr.placeholder = 'https://'; addr.setAttribute('aria-label', 'The picture’s address');
        var go = button('Add', null, function () {
          var u = addr.value.trim();
          if (!/^https:\/\/\S+$/.test(u)) { said2.textContent = 'A full address that starts with https://'; return; }
          put(u);
        });
        var line2 = el('div', 'studio-picture-line'); line2.appendChild(addr); line2.appendChild(go);
        form.appendChild(line2); form.appendChild(said2);
        row.appendChild(form);
        (o.upload ? form.querySelector('label') : addr).focus();
      }
      return box;
    }

    function blockEditor(b) {
      var wrap = el('div', 'studio-group');
      wrap.setAttribute('data-block', '');
      function write(body, quiet) {
        list[at] = M.setBlock(list[at], body);
        changed(); paint();
        if (!quiet) drawHits();
      }
      if (b.app === 'github') {
        wrap.appendChild(el('p', 'ui-label', 'From GitHub'));
        var spec = L.ghSpecs('```github\n' + b.body + '\n```')[0] || { repo: '', show: 'issues' };
        var repo = el('input'); repo.value = spec.repo; repo.placeholder = 'owner/name'; repo.setAttribute('aria-label', 'Repository');
        repo.setAttribute('list', 'studio-repos');
        var known = el('datalist'); known.id = 'studio-repos';
        ((o.github && o.github.repos) || []).forEach(function (r) { known.appendChild(new Option(r, r)); });
        var what = el('select'); what.setAttribute('aria-label', 'What to show');
        [['issues', 'Open issues'], ['pulls', 'Open pull requests'], ['commits', 'Latest commits'], ['readme', 'The README'], ['repo', 'About the repository']].forEach(function (x) { what.appendChild(new Option(x[1], x[0])); });
        what.value = spec.show;
        var put = function () { write('repo: ' + repo.value.trim() + '\nshow: ' + what.value); };
        repo.addEventListener('focus', remember); repo.addEventListener('change', put);
        what.addEventListener('change', function () { remember(); put(); });
        wrap.appendChild(repo); wrap.appendChild(known); wrap.appendChild(what);
      } else if (b.app === 'kinetic' || b.app === 'motion') {
        wrap.appendChild(kineticEditor(b, write));
      } else if (b.app === 'diagram') {
        wrap.appendChild(el('p', 'ui-label', 'Branches'));
        var d = el('textarea'); d.rows = 8; d.value = b.body; d.setAttribute('aria-label', 'The diagram as an outline');
        d.addEventListener('focus', remember);
        d.addEventListener('input', function () { write(d.value); });
        wrap.appendChild(d);
      } else {
        var g = M.grid(b.body);
        wrap.appendChild(el('p', 'ui-label', g.chart ? 'Chart' : 'Table'));
        if (g.chart) {
          var kind = el('select'); kind.setAttribute('aria-label', 'Kind of chart');
          CHARTS.forEach(function (c) { kind.appendChild(new Option(c[1], c[0])); });
          kind.value = g.chart;
          kind.addEventListener('change', function () { remember(); g.head = g.head.replace(/chart:\s*\S+/, 'chart: ' + kind.value); write(M.ungrid(g)); });
          wrap.appendChild(kind);
        }
        function structure(fn) {
          remember();
          g.rows = M.even(g.rows);
          fn();
          write(M.ungrid(g));
          drawSide();
        }
        var row = el('div', 'studio-adds');
        row.appendChild(button('Add a row', null, function () { structure(function () { g.rows.push(new Array(g.rows[0].length).fill('')); }); if (g.chart) drawSide(); }));
        if (!g.chart) {
          var here = { y: Math.min(cell ? cell.y : 1e9, g.rows.length - 1), x: Math.min(cell ? cell.x : 1e9, (g.rows[0] || []).length - 1) };
          row.appendChild(button('Add a column', null, function () { structure(function () { g.rows.forEach(function (r) { r.push(''); }); }); }));
          var dropRow = button('Delete row', null, function () { structure(function () { g.rows.splice(here.y, 1); }); cell = null; drawSide(); });
          dropRow.disabled = g.rows.length < 2;
          var dropCol = button('Delete column', null, function () { structure(function () { g.rows.forEach(function (r) { r.splice(here.x, 1); }); }); cell = null; drawSide(); });
          dropCol.disabled = (g.rows[0] || []).length < 2;
          row.appendChild(dropRow); row.appendChild(dropCol);
        }
        if (g.chart) {
          var table = el('div', 'studio-grid');
          var cells = function () {
            table.replaceChildren();
            table.style.setProperty('--cols', g.rows[0] ? g.rows[0].length : 1);
            g.rows.forEach(function (r, y) {
              r.forEach(function (c, x) {
                var type = TYPE.exec(c);
                var f = el('input'); f.value = c.replace(TYPE, '');
                f.setAttribute('aria-label', 'Row ' + (y + 1) + ', column ' + (x + 1));
                f.addEventListener('focus', remember);
                f.addEventListener('input', function () { g.rows[y][x] = f.value + (type ? type[0] : ''); write(M.ungrid(g), true); });
                table.appendChild(f);
              });
            });
          };
          cells();
          wrap.appendChild(table);
        }
        wrap.appendChild(row);
      }
      if (b.app === 'kinetic' || b.app === 'motion') wrap.appendChild(button('Make it a plain slide', 'btn-secondary small', function () { edit(M.makeStill); }));
      else wrap.appendChild(button('Remove it', 'btn-secondary small', function () {
        edit(function (a) { var x = M.block(a), c = a.slice(); c.splice(x.from, x.to - x.from + 1); return c; });
      }));
      return wrap;
    }

    function toggleText() {
      finish();
      asText = !asText;
      if (asText) source.value = text();
      else { remember(); list = M.slides(source.value); at = Math.min(at, Math.max(0, list.length - 1)); changed(); }
      redraw();
    }
    source.addEventListener('input', function () {
      list = M.slides(source.value);
      at = Math.min(at, Math.max(0, list.length - 1));
      changed();
      drawFilm(); paint();
    });

    // The deck as the room will see it, a step at a time.
    function play() {
      finish();
      var words = L.withoutNotes(text()), steps = L.frames(words), deck = L.deck(words);
      var i = Math.max(0, steps.findIndex(function (f) { return f.slide === at; }));
      var d = el('dialog', 'studio-play');
      var art2 = el('div', 'studio-play-art');
      var close = button('Close', 'btn-secondary small', function () { d.close(); });
      d.appendChild(art2); d.appendChild(close);
      function show() {
        var f = steps[i];
        var svg = f.shown === Infinity ? K.render(deck)[f.slide] : K.frame(deck, f.slide, f.shown);
        if (!(window.KineticKit && window.KineticKit.show(art2, deck, f.slide, f.shown === Infinity ? 0 : f.shown, svg))) art2.innerHTML = svg;
      }
      d.addEventListener('keydown', function (ev) {
        if (['ArrowRight', 'ArrowDown', ' ', 'PageDown'].indexOf(ev.key) >= 0) { ev.preventDefault(); i = Math.min(steps.length - 1, i + 1); show(); }
        if (['ArrowLeft', 'ArrowUp', 'PageUp'].indexOf(ev.key) >= 0) { ev.preventDefault(); i = Math.max(0, i - 1); show(); }
      });
      art2.addEventListener('click', function () { i = Math.min(steps.length - 1, i + 1); show(); });
      d.addEventListener('close', function () { if (window.KineticKit) window.KineticKit.drop(art2); d.remove(); });
      document.body.appendChild(d);
      show();
      d.showModal();
    }

    function redraw() {
      if (!K) return;
      if (list.length !== lookCount) { if (Object.keys(look).length && o.onLooked) o.onLooked(null); look = {}; }
      else if (lastAt !== null && lastAt !== at && look[lastAt]) { delete look[lastAt]; if (o.onLooked) o.onLooked(lastAt); }
      lastAt = at; lookCount = list.length;
      lookLine.hidden = !look[at]; lookLine.replaceChildren();
      if (look[at]) { lookLine.appendChild(el('span', 'studio-look')); lookLine.appendChild(document.createTextNode(look[at])); }
      canvas.hidden = asText || !list.length;
      source.hidden = !asText;
      noteBox.hidden = asText || !list.length;
      if (!readOnly && !list.length) adder.hidden = false;
      drawBar(); drawFilm(); paint(); drawHits(); drawSide();
      if (document.activeElement !== note) note.value = list[at] ? M.noteOf(list[at]) : '';
    }
    note.addEventListener('focus', remember);
    note.addEventListener('input', function () { list[at] = M.setNote(list[at], note.value); changed(); });

    root.addEventListener('keydown', function (ev) {
      var mine = ev.target.closest && ev.target.closest('input, textarea, select, [contenteditable], .studio-pin');
      if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'z' && !mine) {
        ev.preventDefault();
        if (ev.shiftKey) restore(ahead, past); else restore(past, ahead);
        return;
      }
      if (mine) return;
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowRight') { if (at < list.length - 1) { ev.preventDefault(); at += 1; redraw(); } }
      if (ev.key === 'ArrowUp' || ev.key === 'ArrowLeft') { if (at > 0) { ev.preventDefault(); at -= 1; redraw(); } }
    });

    // Pressing a button while typing would blur the box, and closing it redraws
    // the bar and the side, so the press would land on a button that is gone.
    // The button keeps the focus where it is, and the box closes first.
    root.addEventListener('mousedown', function (ev) {
      var b = ev.target.closest && ev.target.closest('button');
      if (typing && b && !b.classList.contains('studio-hit')) ev.preventDefault();
    });
    root.addEventListener('click', function (ev) {
      var b = ev.target.closest && ev.target.closest('button');
      if (typing && b && !b.classList.contains('studio-hit')) finish();
    }, true);
    if (window.ResizeObserver) new ResizeObserver(function () { if (K && !typing) drawHits(); }).observe(canvas);

    // Opened from a press on a slide's words: that slide, with those words open.
    function startAt() {
      if (!o.at || readOnly || !list.length) return;
      at = Math.max(0, Math.min(list.length - 1, o.at.slide || 0));
      redraw();
      // A kinetic slide opens on its points, not its headline: the row for the
      // step the stage was showing, ready to type.
      var kin = L.kineticOf(list[at]);
      if (kin && kin.points.length) {
        var rowsNow = side.querySelectorAll('.kp-row'), shownStep = o.at.shown && o.at.shown !== Infinity ? o.at.shown : 0, pick = null;
        Array.prototype.forEach.call(rowsNow, function (r) { if (!pick && shownStep && Number(r.getAttribute('data-step')) >= shownStep) pick = r; });
        pick = pick || rowsNow[rowsNow.length - 1];
        var f = pick && pick.querySelector('textarea');
        if (f) { f.focus(); f.setSelectionRange(f.value.length, f.value.length); }
        return;
      }
      var c = canvas.getBoundingClientRect(), x = c.left + o.at.x / W * c.width, y = c.top + o.at.y / H * c.height;
      var best = null, near = 60;
      Array.prototype.forEach.call(hits.querySelectorAll('.studio-hit:not(.is-block)'), function (h) {
        var r = h.getBoundingClientRect();
        var d = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
        if (d < near) { near = d; best = h; }
      });
      if (best) best.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
    }
    E.load().then(function (kit) { K = kit; drawAdder(); redraw(); needGitHub(); startAt(); }, function () { box.replaceChildren(el('p', 'small', 'The slides cannot be drawn here.')); });

    return { text: text, flush: function () { finish(); clearTimeout(timer); return o.onChange ? o.onChange(text()) : null; } };
  }

  window.SlideStudio = { mount: mount };
})();
