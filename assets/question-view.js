// The question bank's pieces, drawn (research/notes/run-of-show-design.md,
// R4). One component for the Meet add-on's side panel, /live/, and the
// class page on /teach/: the fields a teacher writes a question in, the
// answer a person gives in their own view, and the results with no names.
// The rules are in LiveLib (live-lib.js) and in the database (migration
// 20261004080000); this file only draws them.
//
// QuestionView.fields({ bank, onPick }) returns { el, read(), fill(f), reset() }
//   bank: questions to start from (the teacher's own and the cohort's),
//   each { id, kind, prompt, choices, points, cohort_id }.
// QuestionView.answer(check, answer, { draft, onDraft(input), onSend(row),
//   field, all }) returns a form; onSend resolves to an error sentence or
//   null. A dot or mark question is answered on field ({ svg } or { url,
//   alt }), with all, everyone's dots or marks once shown.
// QuestionView.results(check, summary, { teaching }) returns the results.
// QuestionView.ready(db) says whether the database has the six kinds yet
// (migration 20261004080000), and readResults(db, check) reads a
// question's results, from check_tally before then.
// QuestionView.askRow(row, q, ready) is the live_checks row to ask q.
// QuestionView.dotField(o) draws a part's picture with dots on it, for Put a
// dot on it, markField(o) the same picture with strokes drawn on it, for
// Mark it up, and slideSvg(slide) a part's slide as the picture.
// Words by Claude, awaiting Ben's review.
(function () {
  var L = window.LiveLib;
  if (!L) return;
  var uid = 0;

  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function btn(text, cls, onClick) { var b = el('button', cls || 'btn-secondary', text); b.type = 'button'; b.addEventListener('click', onClick); return b; }
  function labelled(text, input, hint) {
    var l = el('label', null, text);
    if (hint) l.appendChild(el('span', 'hint', hint));
    l.appendChild(input);
    return l;
  }

  // ------------------------------------------------------------------
  // Writing a question
  // ------------------------------------------------------------------

  function fields(opts) {
    opts = opts || {};
    var box = el('div', 'question-fields');
    var n = ++uid;
    var pick = null;
    if (opts.bank && opts.bank.length) {
      pick = el('select');
      var none = el('option', null, 'Write a new one'); none.value = ''; pick.appendChild(none);
      opts.bank.forEach(function (q) {
        var o = el('option', null, q.prompt.length > 70 ? q.prompt.slice(0, 69) + '…' : q.prompt);
        o.value = q.id; pick.appendChild(o);
      });
      box.appendChild(labelled('From your question bank', pick));
      pick.addEventListener('change', function () {
        var q = opts.bank.filter(function (x) { return x.id === pick.value; })[0];
        fill(q ? Object.assign(L.questionFields(q), { question_id: q.id }) : L.questionFields(null));
        if (opts.onPick) opts.onPick(q || null);
      });
    }
    var kind = el('select'); kind.name = 'kind';
    // Before the database has the six kinds, the two it always had.
    L.QUESTION_KINDS.filter(function (k) { return !opts.basic || k.key === 'choice' || k.key === 'short'; })
      .forEach(function (k) { var o = el('option', null, k.name); o.value = k.key; kind.appendChild(o); });
    var kindLine = el('span', 'hint');
    var kindL = labelled('How people answer', kind); kindL.insertBefore(kindLine, kind);
    var prompt = el('textarea'); prompt.name = 'prompt'; prompt.rows = 2; prompt.maxLength = 500; prompt.required = true; prompt.placeholder = 'What would you like everyone to answer?';
    var choices = el('textarea'); choices.name = 'choices'; choices.rows = 4;
    var choicesL = labelled('Choices', choices, 'One on each line, two to eight.');
    var points = el('input'); points.name = 'points'; points.type = 'number'; points.min = '3'; points.max = '10'; points.inputMode = 'numeric';
    var low = el('input'); low.name = 'low'; low.maxLength = 60;
    var high = el('input'); high.name = 'high'; high.maxLength = 60;
    var scale = el('div', 'question-scale');
    scale.appendChild(labelled('Points on the scale', points, 'From three to ten.'));
    scale.appendChild(labelled('Words for the low end', low, 'Optional, such as “Not at all”.'));
    scale.appendChild(labelled('Words for the high end', high, 'Optional, such as “Completely”.'));
    var dots = el('select'); dots.name = 'dots';
    [1, 2, 3].forEach(function (d) { var o = el('option', null, d === 1 ? 'One dot' : d === 2 ? 'Up to two dots' : 'Up to three dots'); o.value = String(d); dots.appendChild(o); });
    var dotsL = labelled('Each person places', dots);
    var marks = el('select'); marks.name = 'marks';
    [1, 2, 3].forEach(function (d) { var o = el('option', null, d === 1 ? 'One mark' : d === 2 ? 'Up to two marks' : 'Up to three marks'); o.value = String(d); marks.appendChild(o); });
    var marksL = labelled('Each person draws', marks);
    box.appendChild(kindL);
    box.appendChild(labelled('The question', prompt));
    box.appendChild(choicesL);
    box.appendChild(scale);
    box.appendChild(dotsL);
    box.appendChild(marksL);
    [kind, prompt, choices, points, low, high, dots, marks].forEach(function (x) { x.id = 'q' + n + '-' + x.name; });

    function fit() {
      var k = L.questionKind(kind.value) || L.QUESTION_KINDS[0];
      kindLine.textContent = k.line;
      choicesL.hidden = !k.choices;
      scale.hidden = !k.points;
      dotsL.hidden = !k.dots;
      marksL.hidden = !k.marks;
    }
    function fill(f) {
      kind.value = f.kind; prompt.value = f.prompt; choices.value = f.choices;
      points.value = f.kind === 'dot' || f.kind === 'mark' ? '5' : f.points; low.value = f.low; high.value = f.high;
      dots.value = f.kind === 'dot' ? String(L.dotCount(f.points)) : '1';
      marks.value = f.kind === 'mark' ? String(L.markCount(f.points)) : '1';
      if (pick) pick.value = f.question_id && opts.bank.some(function (q) { return q.id === f.question_id; }) ? f.question_id : '';
      fit();
    }
    function read() {
      return { kind: kind.value, prompt: prompt.value, choices: choices.value, points: kind.value === 'dot' ? dots.value : kind.value === 'mark' ? marks.value : points.value, low: low.value, high: high.value, question_id: pick && pick.value ? pick.value : null };
    }
    function reset() { fill(L.questionFields(null)); }
    kind.addEventListener('change', fit);
    reset();
    return { el: box, read: read, fill: fill, reset: reset, focus: function () { prompt.focus(); } };
  }

  // ------------------------------------------------------------------
  // Answering, in a person's own view
  // ------------------------------------------------------------------

  // The order a person is putting the choices in, as a list they move
  // with buttons (a keyboard and a screen reader can follow it; dragging
  // is not needed). order: choice numbers, first to last.
  function rankList(check, order, onMove) {
    var ol = el('ol', 'question-rank');
    function draw(focusAt, focusDir) {
      ol.replaceChildren();
      order.forEach(function (c, i) {
        var li = el('li');
        li.appendChild(el('span', 'label', check.choices[c - 1]));
        var up = btn('Move up', 'btn-secondary', function () { swap(i, -1); });
        var down = btn('Move down', 'btn-secondary', function () { swap(i, 1); });
        up.setAttribute('aria-label', 'Move ' + check.choices[c - 1] + ' up');
        down.setAttribute('aria-label', 'Move ' + check.choices[c - 1] + ' down');
        up.disabled = i === 0; down.disabled = i === order.length - 1;
        var acts = el('span', 'question-rank-moves'); acts.appendChild(up); acts.appendChild(down);
        li.appendChild(acts);
        ol.appendChild(li);
        if (focusAt === i) (focusDir < 0 && !up.disabled ? up : !down.disabled ? down : up).focus();
      });
    }
    function swap(i, d) {
      var j = i + d;
      if (j < 0 || j >= order.length) return;
      var x = order[i]; order[i] = order[j]; order[j] = x;
      onMove(order.slice());
      draw(j, d);
    }
    draw();
    return ol;
  }

  function answer(check, given, opts) {
    opts = opts || {};
    var kind = L.kindOf(check);
    var form = el('form', 'inline-form question-answer');
    var name = 'answer-' + check.id;
    var draft = opts.draft || null;
    function keep(input) { draft = input; if (opts.onDraft) opts.onDraft(input); }
    var read;
    if (kind === 'choice' || kind === 'scale' || kind === 'multi') {
      var fs = el('fieldset', 'live-mode' + (kind === 'scale' ? ' question-scale-points' : ''));
      fs.appendChild(el('legend', 'visually-hidden', kind === 'multi' ? 'Choose any that fit' : kind === 'scale' ? 'Choose a point on the scale' : 'Choose one'));
      var labels = kind === 'scale' ? L.scaleLabels(check) : check.choices;
      var picked = draft ? (draft.picks || (draft.choice ? [draft.choice] : [])) : given ? (given.value || (given.choice ? [given.choice] : [])) : [];
      labels.forEach(function (text, i) {
        var lab = el('label', 'check');
        var r = el('input'); r.type = kind === 'multi' ? 'checkbox' : 'radio'; r.name = name; r.value = String(i + 1);
        r.checked = picked.indexOf(i + 1) >= 0;
        lab.appendChild(r); lab.appendChild(document.createTextNode(' ' + text));
        fs.appendChild(lab);
      });
      fs.addEventListener('change', function () { keep(read()); });
      form.appendChild(fs);
      read = function () {
        var on = Array.prototype.map.call(form.querySelectorAll('input[name="' + name + '"]:checked'), function (x) { return Number(x.value); });
        return kind === 'multi' ? { picks: on } : { choice: on[0] };
      };
      if (kind === 'multi') form.appendChild(el('p', 'small', 'Choose as many as fit.'));
    } else if (kind === 'rank') {
      var n = check.choices.length, order = null;
      var start = draft && draft.order ? draft.order : given && Array.isArray(given.value) ? given.value : null;
      if (start && start.length === n) order = start.slice();
      else { order = []; for (var i = 1; i <= n; i++) order.push(i); }
      form.appendChild(el('p', 'small', 'Put them in your order, first at the top.'));
      form.appendChild(rankList(check, order, function (o) { order = o; keep({ order: o }); }));
      read = function () { return { order: order.slice() }; };
    } else if (kind === 'dot') {
      var placed = draft && draft.dots ? draft.dots : given && Array.isArray(given.value) ? given.value : [];
      var max = L.dotCount(check.points);
      form.appendChild(el('p', 'small', max > 1 ? 'Press the picture to place up to ' + max + ' dots. Press again to move the nearest.' : 'Press the picture to place your dot. Press again to move it.'));
      var pic = opts.field || {};
      var field = dotField({ svg: pic.svg, url: pic.url, alt: pic.alt, mine: placed, all: opts.all || [], max: max, onChange: function (d) { placed = d; keep({ dots: d }); } });
      form.appendChild(field.el);
      read = function () { return { dots: placed.slice() }; };
    } else if (kind === 'mark') {
      var drawn = draft && draft.marks ? draft.marks : given && Array.isArray(given.value) ? given.value : [];
      var most = L.markCount(check.points);
      form.appendChild(el('p', 'small', most > 1 ? 'Draw on the picture, up to ' + most + ' marks. Another replaces your oldest.' : 'Draw your mark on the picture. Drawing again replaces it.'));
      var mpic = opts.field || {};
      var mfield = markField({ svg: mpic.svg, url: mpic.url, alt: mpic.alt, mine: drawn, all: opts.all || [], max: most, onChange: function (m) { drawn = m; keep({ marks: m }); } });
      form.appendChild(mfield.el);
      read = function () { return { marks: drawn.slice() }; };
    } else {
      var words = kind === 'words';
      var input = words ? el('input') : el('textarea');
      if (words) input.maxLength = 60; else { input.rows = 3; input.maxLength = 1000; }
      input.required = true;
      input.value = draft && draft.body != null ? draft.body : given ? given.body || '' : '';
      input.addEventListener('input', function () { keep({ body: input.value }); });
      form.appendChild(labelled(words ? 'A word or a few' : (opts.label || 'Your answer'), input,
        words ? 'Shown with everyone’s, with no names, if your leader shows them.' : null));
      read = function () { return { body: input.value }; };
    }
    var acts = el('div', 'actions');
    var send = el('button', 'btn-secondary', given ? 'Change my answer' : 'Send my answer'); send.type = 'submit';
    var status = el('span', 'small'); status.setAttribute('role', 'status');
    acts.appendChild(send);
    if (kind === 'mark') acts.appendChild(btn('Clear my marks', 'text-button', function () { drawn = []; mfield.set([], opts.all || []); keep({ marks: [] }); status.textContent = ''; }));
    acts.appendChild(status);
    form.appendChild(acts);
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var row = L.answerRow(check, read());
      if (row.error) { status.textContent = row.error; return; }
      // Only a list goes in value, which a database before migration
      // 20261004080000 does not have.
      if (row.value == null) delete row.value;
      status.textContent = 'Sending…'; send.disabled = true;
      Promise.resolve(opts.onSend(row)).then(function (err) {
        send.disabled = false;
        status.textContent = err ? 'Not sent: ' + err : 'Sent.';
      });
    });
    return form;
  }

  // ------------------------------------------------------------------
  // The results, with no names
  // ------------------------------------------------------------------

  function results(check, summary, opts) {
    opts = opts || {};
    var r = L.results(check, summary);
    var wrap = el('div', 'live-tally question-results');
    var who = opts.teaching ? '' : ', with no names';
    wrap.appendChild(el('p', 'small', (r.kind === 'dot' ? L.counted(r.total, 'person', 'people') + ' placed dots' : r.kind === 'mark' ? L.counted(r.total, 'person', 'people') + ' marked' : L.counted(r.total, 'answer', 'answers')) + who));
    if (r.rows.length) {
      var ul = el('ul');
      r.rows.forEach(function (row) {
        var li = el('li');
        li.appendChild(el('span', 'label', row.label));
        var bar = el('span', 'bar'); bar.style.setProperty('--share', row.share + '%'); li.appendChild(bar);
        li.appendChild(el('span', 'count', row.text));
        ul.appendChild(li);
      });
      wrap.appendChild(ul);
    }
    if (r.words.length) {
      var cloud = el('ul', 'question-words');
      cloud.setAttribute('aria-label', 'The words given, larger where more people gave them');
      r.words.forEach(function (w) {
        var li = el('li', 'size-' + w.size, w.word);
        li.setAttribute('title', L.counted(w.count, 'person', 'people'));
        cloud.appendChild(li);
      });
      wrap.appendChild(cloud);
    }
    if (r.kind === 'dot' && (r.dots.length || opts.field)) {
      var pic = opts.field || {};
      wrap.appendChild(dotField({ svg: pic.svg, url: pic.url, alt: pic.alt, all: r.dots, max: L.DOTS }).el);
    }
    if (r.kind === 'mark' && (r.marks.length || opts.field)) {
      var mp = opts.field || {};
      wrap.appendChild(markField({ svg: mp.svg, url: mp.url, alt: mp.alt, all: r.marks, max: L.MARKS }).el);
      if (r.more) wrap.appendChild(el('p', 'small', 'Showing ' + r.marks.length + ' of ' + (r.marks.length + r.more) + ' marks.'));
    }
    if (r.note) wrap.appendChild(el('p', 'small', r.note));
    return wrap;
  }

  // ------------------------------------------------------------------
  // Put a dot on it: the part's picture, with dots on it
  // ------------------------------------------------------------------

  // A part's slide ({ text, at, shown }) as a picture, where the deck kit is loaded.
  function slideSvg(slide) {
    var SL = window.SlidesLib, K = window.DeckKit;
    if (!slide || !slide.text || !SL || !K) return '';
    try {
      var kit = SL.kit(K);
      return slide.shown ? kit.frame(slide.text, slide.at, slide.shown) : (SL.render(kit, slide.text)[slide.at] || '');
    } catch (e) { return ''; }
  }

  // The picture takes its own shape, and each dot is kept as where it sits
  // across and down that picture (0 to 1), so a dot placed on a phone lands
  // in the same place on a wide stage.
  //   o: { svg or url (and alt), mine: [{ x, y }], all: [{ x, y }], max,
  //        onChange(dots) to let this person place theirs }
  // Returns { el, set(mine, all) }.
  function dotField(o) {
    o = o || {};
    var max = L.dotCount(o.max);
    var box = el('div', 'dot-field' + (o.onChange ? ' is-placing' : ''));
    var pic = el('div', 'dot-pic');
    if (o.svg) {
      pic.innerHTML = o.svg;
      var vb = /viewBox=["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(o.svg);
      if (vb && Number(vb[1]) && Number(vb[2])) shape(Number(vb[1]), Number(vb[2]));
    } else if (o.url) {
      var img = el('img'); img.src = o.url; img.alt = o.alt || ''; img.setAttribute('referrerpolicy', 'no-referrer');
      img.addEventListener('load', function () { if (img.naturalWidth) shape(img.naturalWidth, img.naturalHeight); });
      pic.appendChild(img);
    } else box.classList.add('is-blank');
    var layer = el('div', 'dot-layer');
    pic.appendChild(layer);
    box.appendChild(pic);
    // --ar lets a stage fit the picture to the height it has.
    function shape(w, h) { pic.style.aspectRatio = w + ' / ' + h; box.style.setProperty('--ar', String(w / h)); }
    var mine = clean(o.mine).slice(0, max), all = clean(o.all);
    function clean(list) { return L.cleanDots(Array.isArray(list) ? list.slice(0, L.DOTS * 300) : [], L.DOTS * 300) || []; }
    function dot(d, cls) {
      var s = el('span', cls);
      s.style.left = (d.x * 100) + '%'; s.style.top = (d.y * 100) + '%';
      return s;
    }
    function draw() {
      layer.replaceChildren();
      all.forEach(function (d) { layer.appendChild(dot(d, 'dot')); });
      mine.forEach(function (d) { layer.appendChild(dot(d, 'dot is-mine')); });
      var said = mine.length ? (mine.length === 1 ? 'Your dot is placed.' : 'Your ' + mine.length + ' dots are placed.') : '';
      pic.setAttribute('aria-label', [all.length ? L.counted(all.length, 'dot', 'dots') + ' on the picture, with no names.' : '', said].filter(Boolean).join(' ') || 'The picture to put a dot on');
    }
    pic.setAttribute('role', 'img');
    if (o.onChange) {
      pic.addEventListener('click', function (ev) {
        var r = pic.getBoundingClientRect();
        if (!r.width || !r.height) return;
        var d = { x: Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height)) };
        if (mine.length < max) mine = mine.concat([d]);
        else {
          var near = 0, best = Infinity;
          mine.forEach(function (m, i) { var far = Math.pow((m.x - d.x) * r.width, 2) + Math.pow((m.y - d.y) * r.height, 2); if (far < best) { best = far; near = i; } });
          mine = mine.slice(); mine[near] = d;
        }
        mine = clean(mine);
        draw();
        o.onChange(mine.slice());
      });
    }
    draw();
    return { el: box, set: function (m, a) { mine = clean(m).slice(0, max); all = clean(a); draw(); } };
  }

  // ------------------------------------------------------------------
  // Mark it up: the part's picture, with strokes drawn on it
  // ------------------------------------------------------------------

  // The picture is drawn as dotField draws it, and each stroke is kept as
  // points across and down it (0 to 1), drawn over it as a polyline in a
  // layer stretched to the picture, so a mark lands in the same place on a
  // phone and on a wide stage.
  //   o: { svg or url (and alt), mine: [{ pts }], all: [{ pts }], max,
  //        onChange(marks) to let this person draw theirs }
  // Returns { el, set(mine, all) }.
  var SVGNS = 'http://www.w3.org/2000/svg';
  function markField(o) {
    o = o || {};
    var max = L.markCount(o.max);
    var box = el('div', 'dot-field mark-field' + (o.onChange ? ' is-placing' : ''));
    var pic = el('div', 'dot-pic');
    if (o.svg) {
      pic.innerHTML = o.svg;
      var vb = /viewBox=["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(o.svg);
      if (vb && Number(vb[1]) && Number(vb[2])) shape(Number(vb[1]), Number(vb[2]));
    } else if (o.url) {
      var img = el('img'); img.src = o.url; img.alt = o.alt || ''; img.setAttribute('referrerpolicy', 'no-referrer');
      img.addEventListener('load', function () { if (img.naturalWidth) shape(img.naturalWidth, img.naturalHeight); });
      pic.appendChild(img);
    } else box.classList.add('is-blank');
    var layer = document.createElementNS(SVGNS, 'svg');
    layer.setAttribute('class', 'mark-layer');
    layer.setAttribute('viewBox', '0 0 1000 1000');
    layer.setAttribute('preserveAspectRatio', 'none');
    layer.setAttribute('aria-hidden', 'true');
    pic.appendChild(layer);
    box.appendChild(pic);
    function shape(w, h) { pic.style.aspectRatio = w + ' / ' + h; box.style.setProperty('--ar', String(w / h)); }
    function clean(list) {
      return (Array.isArray(list) ? list : []).map(function (m) { var c = L.cleanMarks([m && typeof m === 'object' ? { pts: m.pts } : m], 1); return c ? c[0] : null; }).filter(Boolean);
    }
    var mine = clean(o.mine).slice(-max), all = clean(o.all), live = null;
    function line(pts, cls) {
      var p = document.createElementNS(SVGNS, 'polyline');
      p.setAttribute('class', cls);
      p.setAttribute('points', pts.map(function (q) { return Math.round(q[0] * 1000) + ',' + Math.round(q[1] * 1000); }).join(' '));
      return p;
    }
    // Each stroke twice, a wider edge under it, so it shows on a dark slide and a light picture alike.
    function stroke(pts, own) {
      layer.appendChild(line(pts, own ? 'mark-edge is-mine' : 'mark-edge'));
      layer.appendChild(line(pts, own ? 'mark is-mine' : 'mark'));
    }
    function draw() {
      layer.replaceChildren();
      all.forEach(function (m) { stroke(m.pts, false); });
      mine.forEach(function (m) { stroke(m.pts, true); });
      if (live && live.length) stroke(live.length > 1 ? live : [live[0], [live[0][0] + 0.002, live[0][1]]], true);
      var said = mine.length ? (mine.length === 1 ? 'Your mark is drawn.' : 'Your ' + mine.length + ' marks are drawn.') : '';
      pic.setAttribute('aria-label', [all.length ? L.counted(all.length, 'mark', 'marks') + ' on the picture, with no names.' : '', said].filter(Boolean).join(' ') || 'The picture to draw on');
    }
    pic.setAttribute('role', 'img');
    if (o.onChange) {
      var at = function (ev) {
        var r = pic.getBoundingClientRect();
        if (!r.width || !r.height) return null;
        return [Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height))];
      };
      pic.addEventListener('pointerdown', function (ev) {
        if (ev.button > 0) return;
        var p = at(ev);
        if (!p) return;
        ev.preventDefault();
        try { pic.setPointerCapture(ev.pointerId); } catch (e) {}
        live = L.markPoint([], p); box.classList.add('is-drawing');
        draw();
      });
      pic.addEventListener('pointermove', function (ev) {
        if (!live) return;
        var p = at(ev);
        if (!p) return;
        var next = L.markPoint(live, p);
        if (next !== live) { live = next; draw(); }
      });
      var finish = function () {
        if (!live) return;
        var pts = live;
        live = null; box.classList.remove('is-drawing');
        // A press without a drag is still a mark: a short one where it was pressed.
        if (pts.length === 1) pts = [pts[0], [Math.min(1, pts[0][0] + 0.002), pts[0][1]]];
        mine = clean(mine.concat([{ pts: pts }])).slice(-max);
        draw();
        o.onChange(mine.map(function (m) { return { pts: m.pts.slice() }; }));
      };
      pic.addEventListener('pointerup', finish);
      pic.addEventListener('pointercancel', finish);
    }
    draw();
    // While a stroke is being drawn, an update from elsewhere waits for the next one.
    return { el: box, set: function (m, a) { mine = clean(m).slice(-max); all = clean(a); if (!live) draw(); } };
  }

  // ------------------------------------------------------------------
  // The database, before and after migration 20261004080000
  // ------------------------------------------------------------------

  var readyOnce = null;
  function ready(db) {
    if (!readyOnce) readyOnce = db.from('live_checks').select('kind').limit(1).then(function (r) { return !r.error; }, function () { return false; });
    return readyOnce;
  }

  function readResults(db, check) {
    return db.rpc('check_results', { c: check.id }).then(function (r) {
      if (!r.error) return r.data || null;
      if (!check.choices) return null;
      return db.rpc('check_tally', { c: check.id }).then(function (t) {
        if (t.error) return null;
        var x = L.tally(check, t.data || []);
        return { total: x.total, counts: x.rows.map(function (row) { return row.count; }) };
      });
    });
  }

  // A question to ask, as live_checks' columns; before the database has
  // the kinds, only the columns it always had.
  function askRow(row, q, isReady) {
    var out = Object.assign({}, row, { prompt: q.prompt, choices: q.choices || null });
    if (isReady) { out.kind = q.kind || (q.choices ? 'choice' : 'short'); out.points = q.points || null; out.question_id = q.question_id || null; }
    return out;
  }

  window.QuestionView = { rankList: rankList, fields: fields, answer: answer, results: results, ready: ready, readResults: readResults, askRow: askRow, dotField: dotField, markField: markField, slideSvg: slideSvg };
})();
