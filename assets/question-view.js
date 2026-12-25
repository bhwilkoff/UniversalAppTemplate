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
// QuestionView.sortField(o) is Sort into groups: the cards and the piles,
// sorted by tapping or dragging, and sortResults(r) how many put each card
// in each pile.
// Words by Claude, awaiting Ben's review.
(function () {
  var L = window.LiveLib;
  if (!L) return;
  var uid = 0;

  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  // Controls come from PanelControls (ADDON-DESIGN.md, "Controls in the panel").
  var PC = window.PanelControls;
  function btn(label, v, fn, extra) { return PC.b(label, v, fn, extra); }
  // The audience's own device in a room in person is the only place the touch
  // behavior below runs (research/inroom/TOUCH-DESIGN.md); Meet's and Zoom's
  // panels, /live/, and the class page keep what they had.
  function touchy() { return !!(typeof document !== 'undefined' && document.body && document.body.classList && document.body.classList.contains('in-room')); }
  function labelled(text, input, hint) {
    var l = el('label', null, text);
    if (hint) l.appendChild(el('span', 'hint', hint));
    l.appendChild(input);
    return l;
  }

  // ------------------------------------------------------------------
  // Writing a question
  // ------------------------------------------------------------------

  // Chrome sends a form on Return in a closed menu or on a box to tick; choosing
  // an answer type by typing its name and pressing Return asked the question
  // (December 4, 2026). Return sends only from a line typed into.
  function noEnterSend(area) {
    area.addEventListener('keydown', function (ev) {
      var t = ev.target;
      if (ev.key === 'Enter' && (t.tagName === 'SELECT' || t.type === 'checkbox' || t.type === 'radio')) ev.preventDefault();
    });
  }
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
    var piles = el('textarea'); piles.name = 'piles'; piles.rows = 3;
    var cards = el('textarea'); cards.name = 'cards'; cards.rows = 5;
    var sortL = el('div', 'question-sort-fields');
    sortL.appendChild(labelled('Piles', piles, 'One on each line, two to four.'));
    sortL.appendChild(labelled('Cards', cards, 'One on each line, two to twelve.'));
    box.appendChild(kindL);
    box.appendChild(labelled('The question', prompt));
    box.appendChild(choicesL);
    box.appendChild(scale);
    box.appendChild(dotsL);
    box.appendChild(marksL);
    box.appendChild(sortL);
    // Weigh it up: two sides, and the reasons, which can come from what people wrote.
    var side1 = el('input'), side2 = el('input'), reasons = el('textarea');
    side1.name = 'side1'; side2.name = 'side2'; reasons.name = 'reasons'; reasons.rows = 5;
    [side1, side2].forEach(function (x, i) { x.maxLength = 60; x.placeholder = i ? 'Leave it out' : 'Keep it'; });
    var weighL = el('div', 'question-weigh-fields'), pair = el('div', 'question-weigh-sides');
    pair.appendChild(labelled('One side', side1)); pair.appendChild(labelled('The other side', side2));
    weighL.appendChild(pair);
    weighL.appendChild(labelled('Reasons', reasons, opts.planning ? 'One on each line, up to eight. Leave this empty to choose them in the call from what people write.' : 'One on each line, two to eight.'));
    box.appendChild(weighL);
    // Place your stones: its places are the choices, and how many stones each person gets.
    var each = el('select'); each.name = 'stones';
    for (var s = L.STONES_MIN; s <= L.STONES_MAX; s++) { var so = el('option', null, s + ' stones'); so.value = String(s); each.appendChild(so); }
    var eachL = labelled('Each person gets', each); box.appendChild(eachL);
    // What people already wrote in this session, to put on those lines.
    var wroteL = el('div', 'question-wrote'); box.appendChild(wroteL);
    var wroteKey = '', ticked = [];
    function wrote(k) {
      var into = k.weigh ? reasons : k.sort ? cards : k.choices || k.spend || k.tie ? choices : null, most = k.tie ? L.IDEAS_MAX : k.spend ? L.PLACES_MAX : k.weigh ? L.REASONS_MAX : k.sort ? L.CARDS_MAX : 8;
      var from = into && opts.wrote ? opts.wrote() : [], key = JSON.stringify([k.key, from]);
      if (key === wroteKey) return;
      wroteKey = key;
      wroteL.replaceChildren();
      if (!from.some(function (x) { return x.lines.length; }) || !window.PickList || !window.PickList.gather) return;
      wroteL.appendChild(window.PickList.gather({ from: from, most: most, picked: ticked, use: 'Use these', fold: true, onUse: function (lines) {
        ticked.length = 0;
        into.value = into.value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean).concat(lines).filter(function (x, i, a) { return a.indexOf(x) === i; }).slice(0, most).join('\n');
        into.dispatchEvent(new Event('input', { bubbles: true }));
        into.focus(); wroteKey = ''; wrote(k);
      } }));
    }
    // Answers keep coming while the question is being written.
    box.addEventListener('focusin', function () { wrote(L.questionKind(kind.value)); });
    [side1, side2, reasons, each].forEach(function (x) { x.id = 'q' + n + '-' + x.name; });
    [kind, prompt, choices, points, low, high, dots, marks, piles, cards].forEach(function (x) { x.id = 'q' + n + '-' + x.name; });

    function fit() {
      var k = L.questionKind(kind.value) || L.QUESTION_KINDS[0];
      kindLine.textContent = k.line;
      choicesL.hidden = !(k.choices || k.spend || k.tie); eachL.hidden = !k.spend;
      choicesL.querySelector('.hint').textContent = k.tie ? (opts.planning ? 'One idea on each line, three to twelve. Leave this empty to choose them in the call from what people write.' : 'One idea on each line, three to twelve.') : !k.spend ? 'One on each line, two to eight.' : opts.planning ? 'One on each line, up to six. Leave this empty to choose them in the call from what people write.' : 'One on each line, two to six.';
      scale.hidden = !k.points;
      dotsL.hidden = !k.dots;
      marksL.hidden = !k.marks;
      sortL.hidden = !k.sort;
      weighL.hidden = !k.weigh;
      wrote(k);
    }
    function fill(f) {
      kind.value = f.kind; prompt.value = f.prompt; choices.value = f.choices;
      points.value = f.kind === 'dot' || f.kind === 'mark' ? '5' : f.points; low.value = f.low; high.value = f.high;
      dots.value = f.kind === 'dot' ? String(L.dotCount(f.points)) : '1';
      marks.value = f.kind === 'mark' ? String(L.markCount(f.points)) : '1';
      piles.value = f.piles || ''; cards.value = f.cards || '';
      side1.value = (f.sides || [])[0] || ''; side2.value = (f.sides || [])[1] || ''; reasons.value = f.reasons || ''; each.value = f.stones || String(L.STONES);
      if (pick) pick.value = f.question_id && opts.bank.some(function (q) { return q.id === f.question_id; }) ? f.question_id : '';
      fit();
    }
    function read() {
      return { kind: kind.value, prompt: prompt.value, choices: choices.value, points: kind.value === 'dot' ? dots.value : kind.value === 'mark' ? marks.value : points.value, low: low.value, high: high.value, piles: piles.value, cards: cards.value, sides: [side1.value, side2.value], reasons: reasons.value, stones: each.value, planning: opts.planning === true, question_id: pick && pick.value ? pick.value : null };
    }
    function reset() { fill(L.questionFields(null)); }
    kind.addEventListener('change', fit);
    noEnterSend(box);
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
    var touch = touchy();
    if (touch) ol.className += ' is-touch';
    function draw(focusAt, focusDir) {
      ol.replaceChildren();
      order.forEach(function (c, i) {
        var li = el('li');
        if (touch) li.setAttribute('data-c', String(c));
        var up, down;
        if (touch) {
          var num = btn(String(i + 1), 'text', function () { place(i, li); }, { icon: false });
          num.className += ' rank-num';
          num.setAttribute('aria-label', 'Put ' + check.choices[c - 1] + ' at a place in the order. Now ' + (i + 1) + '.');
          num.setAttribute('aria-expanded', 'false');
          li.appendChild(num);
          li.appendChild(el('span', 'label', check.choices[c - 1]));
          li.appendChild(grip(li, c));
          up = btn('Move up', 'icon', function () { swap(i, -1); }, { icon: 'arrow-up', aria: 'Move ' + check.choices[c - 1] + ' up' });
          down = btn('Move down', 'icon', function () { swap(i, 1); }, { icon: 'arrow-down', aria: 'Move ' + check.choices[c - 1] + ' down' });
        } else {
          li.appendChild(el('span', 'label', check.choices[c - 1]));
          up = btn('Move up', 'outline', function () { swap(i, -1); });
          down = btn('Move down', 'outline', function () { swap(i, 1); });
          up.setAttribute('aria-label', 'Move ' + check.choices[c - 1] + ' up');
          down.setAttribute('aria-label', 'Move ' + check.choices[c - 1] + ' down');
        }
        up.disabled = i === 0; down.disabled = i === order.length - 1;
        // On the audience's own device the whole item is one row: number, words, handle, up, down.
        if (touch) { li.appendChild(up); li.appendChild(down); }
        else { var acts = el('span', 'question-rank-moves'); acts.appendChild(up); acts.appendChild(down); li.appendChild(acts); }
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
    // A tap on a row's number opens the places, so the fourth item reaches
    // first in one tap.
    function place(i, li) {
      var open = li.querySelector('.question-rank-place');
      if (open) { open.remove(); return; }
      Array.prototype.forEach.call(ol.querySelectorAll('.question-rank-place'), function (n) { n.remove(); });
      var row = el('span', 'question-rank-place'); row.setAttribute('role', 'group'); row.setAttribute('aria-label', 'Place in the order');
      order.forEach(function (_, k) {
        var b = btn(String(k + 1), k === i ? 'tonal' : 'outline', function () {
          if (k === i) return row.remove();
          var item = order.splice(i, 1)[0]; order.splice(k, 0, item);
          onMove(order.slice());
          draw(k, k < i ? -1 : 1);
        }, { icon: false });
        b.setAttribute('aria-label', 'Place number ' + (k + 1));
        if (k === i) b.setAttribute('aria-current', 'true');
        row.appendChild(b);
      });
      li.appendChild(row);
      li.querySelector('.rank-num').setAttribute('aria-expanded', 'true');
    }
    // The handle alone takes the finger, so the rest of the row scrolls the page.
    function grip(li, c) {
      var g = el('span', 'rank-grip'); g.setAttribute('aria-hidden', 'true');
      g.appendChild(PC.icon('dots-six-vertical'));
      var from = null, before = null;
      g.addEventListener('pointerdown', function (ev) {
        if (ev.isPrimary === false || ev.button > 0) return;
        ev.preventDefault();
        try { g.setPointerCapture(ev.pointerId); } catch (e) {}
        from = order.indexOf(c); before = order.slice(); li.classList.add('is-lifted');
      });
      g.addEventListener('pointermove', function (ev) {
        if (from == null) return;
        var items = Array.prototype.slice.call(ol.children).filter(function (n) { return n !== li; }), t = items.length;
        for (var k = 0; k < items.length; k++) { var r = items[k].getBoundingClientRect(); if (ev.clientY < r.top + r.height / 2) { t = k; break; } }
        if (t === from) return;
        order.splice(t, 0, order.splice(from, 1)[0]); from = t;
        ol.insertBefore(li, ol.children[t < Array.prototype.indexOf.call(ol.children, li) ? t : t + 1] || null);
        Array.prototype.forEach.call(ol.children, function (n, k) { var nb = n.querySelector('.rank-num'); if (nb) { var lab = nb.querySelector('.ctl-label'); if (lab) lab.textContent = String(k + 1); } });
      });
      g.addEventListener('pointerup', function () {
        if (from == null) return;
        from = null; li.classList.remove('is-lifted');
        if (before.join() !== order.join()) onMove(order.slice());
        draw();
      });
      g.addEventListener('pointercancel', function () {
        if (from == null) return;
        from = null; li.classList.remove('is-lifted');
        order.splice(0, order.length); before.forEach(function (x) { order.push(x); });
        draw();
      });
      return g;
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
    // A change to a sent answer hides what was seen only by answering until
    // it is sent (ADDON-DESIGN.md, See the answers after answering, rule 7):
    // opts.hideWhileChanging takes everyone's dots or marks off the field,
    // and opts.onChanging(true | false) tells the panel each time it flips.
    var hideAll = !!opts.hideWhileChanging, isChanging = L.changing(check, given, draft);
    function othersNow() { return hideAll && isChanging ? [] : (opts.all || []); }
    function keep(input) {
      draft = input;
      if (opts.onDraft) opts.onDraft(input);
      var c = L.changing(check, given, draft);
      if (c === isChanging) return;
      isChanging = c;
      if (hideAll && field) field.set(placed, othersNow());
      if (hideAll && mfield) mfield.set(drawn, othersNow());
      if (opts.onChanging) opts.onChanging(c);
    }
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
      form.appendChild(el('p', 'small', (touchy() ? 'Tap' : 'Press') + (max > 1 ? ' the picture to place up to ' + max + ' dots. ' + (touchy() ? 'Tap' : 'Press') + ' again to move the nearest.' : ' the picture to place your dot. ' + (touchy() ? 'Tap' : 'Press') + ' again to move it.')));
      var pic = opts.field || {};
      var field = dotField({ svg: pic.svg, url: pic.url, alt: pic.alt, mine: placed, all: othersNow(), max: max, onChange: function (d) { placed = d; keep({ dots: d }); } });
      form.appendChild(field.el);
      read = function () { return { dots: placed.slice() }; };
    } else if (kind === 'mark') {
      var drawn = draft && draft.marks ? draft.marks : given && Array.isArray(given.value) ? given.value : [];
      var most = L.markCount(check.points);
      form.appendChild(el('p', 'small', most > 1 ? 'Draw on the picture, up to ' + most + ' marks. Another replaces your oldest.' : 'Draw your mark on the picture. Drawing again replaces it.'));
      var mpic = opts.field || {};
      var mfield = markField({ svg: mpic.svg, url: mpic.url, alt: mpic.alt, mine: drawn, all: othersNow(), max: most, onChange: function (m) { drawn = m; keep({ marks: m }); } });
      form.appendChild(mfield.el);
      read = function () { return { marks: drawn.slice() }; };
    } else if (kind === 'sort') {
      var sorted = draft && draft.sorted ? draft.sorted : given && Array.isArray(given.value) ? given.value : [];
      form.appendChild(el('p', 'small', 'Choose a pile for each card.'));
      var sf = sortField({ piles: L.sortPiles(check), cards: L.sortCards(check), mine: sorted, layout: 'rows', onChange: function (v) { sorted = v; keep({ sorted: v }); } });
      form.appendChild(sf.el);
      read = function () { return { sorted: sorted.slice() }; };
    } else if (kind === 'tie' && window.Ties) {
      var tied = draft && draft.tied ? draft.tied : given && Array.isArray(given.value) ? given.value : [], one = draft && draft.from || 0;
      form.appendChild(window.Ties.field({ ideas: check.choices || [], mine: tied, from: one, onFrom: function (i) { one = i; keep({ tied: tied, from: one }); }, onChange: function (v) { tied = v; keep({ tied: v, from: one }); } }).el);
      read = function () { return { tied: tied.slice() }; };
    } else if (kind === 'spend' && window.Stones) {
      var spent = draft && draft.spent ? draft.spent : given && Array.isArray(given.value) ? given.value : [];
      form.appendChild(window.Stones.field({ places: check.choices || [], each: L.stoneCount(check.points), mine: spent, onChange: function (v) { spent = v; keep({ spent: v }); } }).el);
      read = function () { return { spent: spent.slice() }; };
    } else if (kind === 'weigh' && window.Heft) {
      var weighed = draft && draft.weighed ? draft.weighed : given && Array.isArray(given.value) ? given.value : [];
      form.appendChild(el('p', 'small', 'Put each reason on a side, and say how heavy it is. Leave off any that do not matter.'));
      form.appendChild(window.Heft.field({ sides: L.weighSides(check), reasons: L.weighReasons(check), mine: weighed, onChange: function (v) { weighed = v; keep({ weighed: v }); } }).el);
      read = function () { return { weighed: weighed.slice() }; };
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
    // Outlined until there is an answer to send, then the learner's filled
    // button (ADDON-DESIGN.md, Controls in the panel, rule 12; real call,
    // December 4, 2026: it stayed outlined with an answer typed).
    var label = given ? 'Change my answer' : 'Send my answer';
    var send = PC.submit(label, 'outline', { rank: 2 });
    // A sent answer weighs the change itself, so undoing it back to the
    // sent answer outlines the button again (real call, December 4, 2026);
    // a first answer weighs whether anything was touched.
    var changed = !!draft, sent = given;
    function weigh() {
      var now = read();
      var ready = (L.hasAnswer(sent) ? L.changing(check, sent, now) : changed) && !L.answerRow(check, now).error;
      if (ready === (send.classList.contains('ctl-primary') || send.classList.contains('ctl-yield'))) return;
      PC.relabel(send, label, { variant: ready ? 'primary' : 'outline' });
    }
    form.addEventListener('input', function () { changed = true; weigh(); });
    form.addEventListener('change', function () { changed = true; weigh(); });
    form.addEventListener('click', function (e) { if (e.target !== send && !send.contains(e.target)) setTimeout(function () { changed = true; weigh(); }, 0); });
    var status = el('span', 'small'); status.setAttribute('role', 'status');
    acts.appendChild(send);
    if (kind === 'mark' && !touchy()) acts.appendChild(btn('Clear my marks', 'text-button', function () { drawn = []; keep({ marks: [] }); mfield.set([], othersNow()); status.textContent = ''; }));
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
        if (!err) { changed = false; sent = row; weigh(); }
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
    wrap.appendChild(el('p', 'small', (r.kind === 'dot' ? L.counted(r.total, 'person', 'people') + ' placed dots' : r.kind === 'mark' ? L.counted(r.total, 'person', 'people') + ' marked' : r.kind === 'sort' ? L.counted(r.total, 'person', 'people') + ' sorted' : r.kind === 'weigh' ? L.counted(r.total, 'person', 'people') + ' weighed in' : r.kind === 'spend' ? L.counted(r.total, 'person', 'people') + ' placed stones' : r.kind === 'tie' ? L.counted(r.total, 'person', 'people') + ' tied ideas' : L.counted(r.total, 'answer', 'answers')) + who));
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
    if (r.kind === 'sort' && r.cards.length) wrap.appendChild(sortResults(r));
    if (r.kind === 'tie' && window.Ties) wrap.appendChild(window.Ties.results(r));
    if (r.kind === 'spend' && window.Stones) wrap.appendChild(window.Stones.results(r, opts.before));
    if (r.kind === 'weigh' && window.Heft) wrap.appendChild(window.Heft.results(r, { onLift: opts.onLift }));
    if (r.note) wrap.appendChild(el('p', 'small', r.note));
    return wrap;
  }

  // ------------------------------------------------------------------
  // Sort into groups: the cards, the piles, and how the class sorted them
  // ------------------------------------------------------------------

  // o: { piles: [names], cards: [labels], mine: [pile number per card, 0 or
  //      missing for one not sorted yet], layout: 'rows' | 'columns',
  //      onChange(sorted) to let this person sort }
  // rows (a panel): each card with a button for each pile, tapped.
  // columns (a stage): the cards not sorted yet in a row at the top and a
  // column for each pile; tap a card and then a pile, or drag it there.
  // onChange gets every card's pile, 0 where a card is not sorted yet.
  // Returns { el, set(mine) }.
  function sortField(o) {
    o = o || {};
    var piles = (o.piles || []).slice(0, L.PILES_MAX), cards = (o.cards || []).slice(0, L.CARDS_MAX);
    var columns = o.layout === 'columns', canSort = !!o.onChange;
    var box = el('div', 'sort-field ' + (columns ? 'is-columns' : 'is-rows') + (canSort ? ' is-sorting' : ''));
    box.style.setProperty('--piles', String(piles.length || 1));
    var mine = fit(o.mine), chosen = -1, drag = null;
    function fit(list) { return cards.map(function (c, i) { var v = Array.isArray(list) ? Number(list[i]) : 0; return Number.isInteger(v) && v >= 1 && v <= piles.length ? v : 0; }); }
    function place(card, pile) {
      if (!canSort || card < 0 || card >= cards.length) return;
      mine = mine.slice(); mine[card] = pile; chosen = -1;
      draw();
      o.onChange(mine.slice());
    }
    function cardButton(i) {
      var b = el('button', 'sort-card' + (chosen === i ? ' is-chosen' : '')); b.type = 'button';
      b.textContent = cards[i];
      b.setAttribute('data-card', String(i));
      b.setAttribute('aria-pressed', String(chosen === i));
      if (!canSort) { b.disabled = true; return b; }
      b.addEventListener('click', function () {
        if (drag && drag.moved) return;
        chosen = chosen === i ? -1 : i; draw();
      });
      b.addEventListener('pointerdown', function (ev) {
        if (ev.button > 0) return;
        drag = { card: i, x: ev.clientX, y: ev.clientY, moved: false, ghost: null, id: ev.pointerId };
      });
      return b;
    }
    if (columns && canSort) {
      // A field drawn again replaces this one, and its listeners go with it.
      var off = function () { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', drop); document.removeEventListener('pointercancel', drop); };
      var move = function (ev) {
        if (!box.isConnected) return off();
        if (!drag || ev.pointerId !== drag.id) return;
        if (!drag.moved && Math.abs(ev.clientX - drag.x) + Math.abs(ev.clientY - drag.y) < 8) return;
        if (!drag.moved) {
          drag.moved = true;
          drag.ghost = el('span', 'sort-ghost', cards[drag.card]);
          document.body.appendChild(drag.ghost);
          box.classList.add('is-dragging');
        }
        drag.ghost.style.left = ev.clientX + 'px'; drag.ghost.style.top = ev.clientY + 'px';
        var over = document.elementFromPoint(ev.clientX, ev.clientY);
        box.querySelectorAll('[data-pile]').forEach(function (p) { p.classList.toggle('is-over', !!over && p.contains(over)); });
      };
      var drop = function (ev) {
        if (!box.isConnected) return off();
        if (!drag || ev.pointerId !== drag.id) return;
        var d = drag;
        if (d.ghost) d.ghost.remove();
        box.classList.remove('is-dragging');
        box.querySelectorAll('.is-over').forEach(function (p) { p.classList.remove('is-over'); });
        if (d.moved) {
          var over = document.elementFromPoint(ev.clientX, ev.clientY), target = over && over.closest ? over.closest('[data-pile]') : null;
          if (target && box.contains(target)) place(d.card, Number(target.getAttribute('data-pile')));
          // The click that follows a drag is not a tap.
          setTimeout(function () { drag = null; }, 0);
        } else drag = null;
      };
      document.addEventListener('pointermove', move);
      document.addEventListener('pointerup', drop);
      document.addEventListener('pointercancel', drop);
    }
    function draw() {
      box.replaceChildren();
      if (columns) {
        var tray = el('div', 'sort-tray');
        tray.setAttribute('data-pile', '0');
        var waiting = cards.map(function (c, i) { return i; }).filter(function (i) { return !mine[i]; });
        waiting.forEach(function (i) { tray.appendChild(cardButton(i)); });
        var undo = canSort && chosen >= 0 && mine[chosen];
        if (undo) tray.appendChild(btn('Not sorted', 'sort-pile-name sort-unsort', function () { place(chosen, 0); }));
        tray.hidden = !waiting.length && !undo;
        box.appendChild(tray);
        var cols = el('div', 'sort-piles');
        piles.forEach(function (name, j) {
          var col = el('div', 'sort-pile');
          col.setAttribute('data-pile', String(j + 1));
          var head = canSort ? btn(name, 'sort-pile-name', function () { if (chosen >= 0) place(chosen, j + 1); }) : el('p', 'sort-pile-name', name);
          col.appendChild(head);
          cards.forEach(function (c, i) { if (mine[i] === j + 1) col.appendChild(cardButton(i)); });
          if (canSort) col.addEventListener('click', function (ev) { if (chosen >= 0 && !ev.target.closest('.sort-card, .sort-pile-name')) place(chosen, j + 1); });
          cols.appendChild(col);
        });
        box.appendChild(cols);
        box.classList.toggle('has-chosen', chosen >= 0);
      } else {
        var ol = el('ol', 'sort-rows');
        cards.forEach(function (c, i) {
          var li = el('li');
          li.appendChild(el('span', 'sort-row-card', c));
          var row = el('span', 'sort-row-piles');
          row.setAttribute('role', 'group'); row.setAttribute('aria-label', c);
          piles.forEach(function (name, j) {
            var b = el('button', 'sort-chip', name); b.type = 'button';
            b.setAttribute('aria-pressed', String(mine[i] === j + 1));
            b.disabled = !canSort;
            b.addEventListener('click', function () { place(i, mine[i] === j + 1 ? 0 : j + 1); });
            row.appendChild(b);
          });
          li.appendChild(row);
          ol.appendChild(li);
        });
        box.appendChild(ol);
      }
      var left = mine.filter(function (v) { return !v; }).length;
      box.setAttribute('aria-label', left ? left + ' of ' + cards.length + ' cards still to sort' : 'Every card is sorted');
    }
    draw();
    return { el: box, set: function (m) { if (drag && drag.moved) return; mine = fit(m); chosen = -1; draw(); } };
  }

  // How many put each card in each pile, with no names: a row for each card
  // (those people split on first, as LiveLib.results orders them) and a
  // column for each pile, its count shaded by its share of the card's sorts.
  //   r: LiveLib.results for a sort question.
  function sortResults(r) {
    var grid = el('div', 'sort-results');
    grid.style.setProperty('--piles', String(r.piles.length || 1));
    grid.setAttribute('role', 'table');
    grid.setAttribute('aria-label', 'How many put each card in each pile');
    var head = el('div', 'sort-results-row is-head'); head.setAttribute('role', 'row');
    head.appendChild(el('span', 'sort-results-card', ''));
    r.piles.forEach(function (p) { var h = el('span', 'sort-results-pile', p); h.setAttribute('role', 'columnheader'); head.appendChild(h); });
    grid.appendChild(head);
    r.cards.forEach(function (c) {
      var row = el('div', 'sort-results-row' + (c.split ? ' is-split' : '')); row.setAttribute('role', 'row');
      var name = el('span', 'sort-results-card', c.label); name.setAttribute('role', 'rowheader'); row.appendChild(name);
      var top = Math.max.apply(null, c.counts.concat([0]));
      c.counts.forEach(function (n, j) {
        var cell = el('span', 'sort-results-count' + (n && n === top ? ' is-top' : ''), String(n));
        cell.setAttribute('role', 'cell');
        cell.setAttribute('aria-label', n + ' put it in ' + r.piles[j]);
        cell.style.setProperty('--share', (c.total ? Math.round((n / c.total) * 100) : 0) + '%');
        row.appendChild(cell);
      });
      grid.appendChild(row);
    });
    return grid;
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
  // What the picture shows, in words: its alt text, or a slide's own text.
  // A picture with the img role hides what is inside it, so the label says it.
  function pictureWords(o) {
    if (o.alt) return String(o.alt);
    var out = [], re = /<(title|desc|text)\b[^>]*>([\s\S]*?)<\/\1>/g, m;
    while ((m = re.exec(o.svg || ''))) { var t = m[2].replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim(); if (t) out.push(t); }
    return out.join(' ').slice(0, 400);
  }
  function describe(o, said, fallback) {
    var words = pictureWords(o);
    return [words ? words.replace(/[.\s]*$/, '.') : '', said || fallback].filter(Boolean).join(' ');
  }
  // The keyboard's way to answer on a picture: arrows move a ring (Shift for
  // larger steps), and Enter or Space acts where it is.
  function keyRing(box, pic, host, o) {
    var at = { x: 0.5, y: 0.5 }, ring = el('span', 'dot-ring');
    var heard = el('span', 'visually-hidden'); heard.setAttribute('role', 'status');
    box.appendChild(heard);
    function place() { ring.style.left = (at.x * 100) + '%'; ring.style.top = (at.y * 100) + '%'; }
    function tell() { heard.textContent = 'Across ' + Math.round(at.x * 100) + ', down ' + Math.round(at.y * 100) + '.'; }
    pic.setAttribute('tabindex', '0');
    pic.addEventListener('focus', function () { if (pic.matches && !pic.matches(':focus-visible')) return; place(); host.appendChild(ring); });
    pic.addEventListener('blur', function () { ring.remove(); if (o.leave) o.leave(); });
    pic.addEventListener('keydown', function (ev) {
      var d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key];
      if (d) {
        ev.preventDefault();
        var step = ev.shiftKey ? 0.1 : 0.02;
        at = { x: Math.min(1, Math.max(0, at.x + d[0] * step)), y: Math.min(1, Math.max(0, at.y + d[1] * step)) };
        place(); host.appendChild(ring); tell();
        if (o.move) o.move(at);
      } else if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault(); host.appendChild(ring); o.act(at);
      } else if ((ev.key === 'Backspace' || ev.key === 'Delete') && o.undo) { ev.preventDefault(); o.undo(); }
      else if (ev.key === 'Escape' && o.leave) { ev.preventDefault(); o.leave(); }
    });
  }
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
    var draw = function () {
      layer.replaceChildren();
      all.forEach(function (d) { layer.appendChild(dot(d, 'dot')); });
      mine.forEach(function (d) { layer.appendChild(dot(d, 'dot is-mine')); });
      var said = mine.length ? (mine.length === 1 ? 'Your dot is placed.' : 'Your ' + mine.length + ' dots are placed.') : '';
      var state = [all.length ? L.counted(all.length, 'dot', 'dots') + ' on the picture, with no names.' : '', said].filter(Boolean).join(' ');
      pic.setAttribute('aria-label', describe(o, state, 'The picture to put a dot on') + (o.onChange ? ' Arrow keys move, and Enter places a dot.' : ''));
    };
    // application lets the arrow keys reach the page from a screen reader.
    pic.setAttribute('role', o.onChange ? 'application' : 'img');
    // The ring has its own layer: drawing the dots empties theirs.
    var rings = el('div', 'dot-layer');
    pic.appendChild(rings);
    if (o.onChange) keyRing(box, pic, rings, { act: function (at) { put(at, pic.getBoundingClientRect()); },
      undo: function () { if (!mine.length) return; mine = mine.slice(0, -1); draw(); o.onChange(mine.slice()); } });
    function put(d, r) {
      if (mine.length < max) mine = mine.concat([d]);
      else {
        var near = 0, best = Infinity;
        mine.forEach(function (m, i) { var far = Math.pow((m.x - d.x) * r.width, 2) + Math.pow((m.y - d.y) * r.height, 2); if (far < best) { best = far; near = i; } });
        mine = mine.slice(); mine[near] = d;
      }
      mine = clean(mine);
      draw();
      o.onChange(mine.slice());
    }
    var touch = !!o.onChange && touchy();
    if (o.onChange && !touch) {
      pic.addEventListener('click', function (ev) {
        var r = pic.getBoundingClientRect();
        if (!r.width || !r.height) return;
        put({ x: Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height)) }, r);
      });
    }
    if (touch) {
      // A ring shows where the dot will land while the finger is down, and the
      // dot is placed when it lifts; a swipe that becomes a scroll places nothing.
      var ring = null, down = null;
      var spot = function (ev) { var r = pic.getBoundingClientRect(); return r.width && r.height ? { r: r, d: { x: Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height)) } } : null; };
      var show = function (p) { if (!ring) { ring = el('span', 'dot-ring'); layer.appendChild(ring); } ring.style.left = (p.d.x * 100) + '%'; ring.style.top = (p.d.y * 100) + '%'; };
      var drop = function () { if (ring) { ring.remove(); ring = null; } down = null; };
      pic.addEventListener('pointerdown', function (ev) {
        if (ev.isPrimary === false || ev.button > 0) return;
        var p = spot(ev); if (!p) return;
        down = { x: ev.clientX, y: ev.clientY, p: p }; show(p);
      });
      pic.addEventListener('pointermove', function (ev) {
        if (!down) return;
        if (Math.abs(ev.clientX - down.x) > 10 || Math.abs(ev.clientY - down.y) > 10) { var p = spot(ev); if (p) { down.p = p; show(p); } }
      });
      pic.addEventListener('pointerup', function (ev) {
        if (!down) return;
        var p = spot(ev) || down.p; drop(); put(p.d, p.r);
      });
      pic.addEventListener('pointercancel', drop);
      var bar = el('div', 'dot-tools');
      var back = function () { if (!mine.length) return; mine = mine.slice(0, -1); draw(); o.onChange(mine.slice()); };
      var undo = btn('Undo', 'outline', back, { icon: 'arrow-counter-clockwise' });
      undo.disabled = !mine.length;
      bar.appendChild(undo); box.appendChild(bar);
      var base = draw; draw = function () { base(); undo.disabled = !mine.length; };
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
    var draw = function () {
      layer.replaceChildren();
      all.forEach(function (m) { stroke(m.pts, false); });
      mine.forEach(function (m) { stroke(m.pts, true); });
      if (live && live.length) stroke(live.length > 1 ? live : [live[0], [live[0][0] + 0.002, live[0][1]]], true);
      var said = mine.length ? (mine.length === 1 ? 'Your mark is drawn.' : 'Your ' + mine.length + ' marks are drawn.') : '';
      var state = [all.length ? L.counted(all.length, 'mark', 'marks') + ' on the picture, with no names.' : '', said].filter(Boolean).join(' ');
      pic.setAttribute('aria-label', describe(o, state, 'The picture to draw on') + (o.onChange ? ' Press Enter to start a line, move with the arrow keys, and press Enter to finish it.' : ''));
    };
    pic.setAttribute('role', o.onChange ? 'application' : 'img');
    if (o.onChange) {
      var at = function (ev) {
        var r = pic.getBoundingClientRect();
        if (!r.width || !r.height) return null;
        return [Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height))];
      };
      var touch = touchy(), drawing = true, pointer = null;
      pic.addEventListener('pointerdown', function (ev) {
        if (ev.button > 0) return;
        // On the audience's own device: only while Draw is on, and only the first finger.
        if (touch && (!drawing || live || ev.isPrimary === false)) return;
        var p = at(ev);
        if (!p) return;
        ev.preventDefault();
        pointer = ev.pointerId;
        try { pic.setPointerCapture(ev.pointerId); } catch (e) {}
        live = L.markPoint([], p); box.classList.add('is-drawing');
        draw();
      });
      pic.addEventListener('pointermove', function (ev) {
        if (!live || (touch && ev.pointerId !== pointer)) return;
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
      pic.addEventListener('pointerup', function (ev) { if (touch && ev.pointerId !== pointer) return; finish(); });
      var rings = el('div', 'dot-layer');
      pic.appendChild(rings);
      keyRing(box, pic, rings, {
        act: function (p) { if (live) return finish(); live = L.markPoint([], [p.x, p.y]); draw(); },
        move: function (p) { if (live) { live = L.markPoint(live, [p.x, p.y]); draw(); } },
        leave: function () { finish(); },
        undo: function () { if (live || !mine.length) return; mine = mine.slice(0, -1); draw(); o.onChange(mine.map(function (m) { return { pts: m.pts.slice() }; })); }
      });
      // A touch the browser took for a scroll or a system gesture saves nothing.
      pic.addEventListener('pointercancel', touch ? function (ev) { if (ev.pointerId !== pointer || !live) return; live = null; box.classList.remove('is-drawing'); draw(); } : finish);
      if (touch) {
        var bar = el('div', 'mark-tools'), toggle, undo, clear;
        var sync = function () { undo.disabled = clear.disabled = !mine.length; };
        var changed = function () { o.onChange(mine.map(function (m) { return { pts: m.pts.slice() }; })); };
        // Drawing starts on, so the first stroke is a stroke; Done puts the finger back to scrolling.
        toggle = btn('Done', 'tonal', function () {
          drawing = !drawing;
          box.classList.toggle('is-drawing-on', drawing);
          PC.relabel(toggle, drawing ? 'Done' : 'Draw', { icon: drawing ? 'check' : 'pencil-simple' });
          toggle.setAttribute('aria-pressed', String(drawing));
        }, { icon: 'check' });
        box.classList.add('is-drawing-on');
        toggle.setAttribute('aria-pressed', 'true');
        var back = function () { if (!mine.length) return; mine = mine.slice(0, -1); draw(); changed(); };
        undo = btn('Undo', 'outline', back, { icon: 'arrow-counter-clockwise' });
        clear = btn('Clear my marks', 'text', function () { mine = []; draw(); changed(); }, { icon: 'eraser' });
        bar.appendChild(toggle); bar.appendChild(undo); bar.appendChild(clear);
        box.insertBefore(bar, pic);
        var inner = draw; draw = function () { inner(); sync(); };
        sync();
      }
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
    // Only when on, so asking still works on a database without the column (migration 20261204060000).
    if (isReady && q.see_after === true && L.kindOf(out) !== 'short') out.see_after = true;
    return out;
  }

  window.QuestionView = { touchy: touchy, rankList: rankList, fields: fields, noEnterSend: noEnterSend, answer: answer, results: results, ready: ready, readResults: readResults, askRow: askRow, dotField: dotField, markField: markField, sortField: sortField, sortResults: sortResults, slideSvg: slideSvg };
})();
