// Quiz mode in a Live presentation, drawn (research/inroom/QUIZ-DESIGN.md,
// phases 1 and 2): the leader's correct-answer marks and card, a phone's locked
// and result screens, and the projector's correct mark and table standings. The
// words and the rules are quiz-lib.js; this file only draws them. Everything
// here stays inside a room in person: Meet's and Zoom's panels never call it.
(function (root) {
  var QL = root.QuizLib, ICONS = '/assets/icons.svg?v=20261022j', NS = 'http://www.w3.org/2000/svg';
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function icon(name, cls) {
    var svg = document.createElementNS(NS, 'svg'), use = document.createElementNS(NS, 'use');
    svg.setAttribute('class', 'icon ' + (cls || '')); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
    use.setAttribute('href', ICONS + '#' + name); svg.appendChild(use);
    return svg;
  }

  // ---- the leader's Ask a question form --------------------------------------
  // A "Correct" toggle on each choice and, once one is marked, a reason. Marking
  // is what makes a quiz question; nothing else switches it on.
  // ctx: { choices: the choices field, btn: the panel's button maker }
  function askFields(ctx) {
    var box = el('div', 'quiz-ask'), head = el('h3', 'open-label', 'Correct answer, if there is one'), list = el('div', 'quiz-marks');
    var why = document.createElement('textarea'); why.rows = 2; why.maxLength = QL.WHY_MAX; why.setAttribute('aria-label', 'Why, optional'); why.placeholder = 'Why, optional'; why.className = 'quiz-why-field';
    var marked = [], kind = 'choice';
    list.setAttribute('role', 'group'); list.setAttribute('aria-label', 'Correct answer');
    box.appendChild(head); box.appendChild(list); box.appendChild(why);
    // The buttons are drawn again only when the choices change; a press only
    // flips them, so nothing moves under a finger.
    function flip() {
      Array.prototype.forEach.call(list.children, function (b, i) { b.setAttribute('aria-pressed', String(marked.indexOf(i + 1) >= 0)); });
      why.hidden = !marked.length;
    }
    function paint() {
      var words = QL.choiceList(ctx.choices.value);
      marked = QL.keepMarks(marked, words.length);
      list.replaceChildren();
      words.forEach(function (w, i) {
        var b = ctx.btn(w, 'outline', function () {
          var at = marked.indexOf(i + 1);
          if (at >= 0) marked.splice(at, 1); else if (kind === 'choice') marked = [i + 1]; else marked.push(i + 1);
          flip();
        });
        b.classList.add('quiz-mark');
        b.insertBefore(icon('check', 'quiz-mark-icon'), b.firstChild);
        list.appendChild(b);
      });
      flip();
      box.hidden = !(kind === 'choice' || kind === 'multi') || words.length < 2;
    }
    ctx.choices.addEventListener('input', paint);
    paint();
    return {
      el: box,
      update: function (k) { kind = k; if (k === 'choice' && marked.length > 1) marked = marked.slice(0, 1); paint(); },
      values: function () { return QL.askExtra(kind, marked, why.value); }
    };
  }

  // ---- the leader's card for a question with a correct answer ------------------
  // ctx: { q, quiz (the room's quizHost), choices (the words), phones, room, send, btn }
  function leaderCard(box, ctx) {
    var qz = ctx.quiz, q = ctx.q;
    if (!qz || !q || qz.id !== q.id || !qz.key) return false;
    var card = el('div', 'quiz-lead');
    var key = el('p', 'quiz-key'); key.appendChild(icon('check-circle'));
    key.appendChild(document.createTextNode(' Correct: ' + QL.words(ctx.choices, qz.key) + (qz.why ? '. ' + qz.why : '')));
    card.appendChild(key);
    var live = QL.liveLine(qz.live, ctx.phones);
    if (live && !qz.shown) {
      var lp = el('p', 'quiz-live', live.text), bar = el('span', 'quiz-bar'); bar.style.setProperty('--share', live.share + '%');
      lp.appendChild(bar); card.appendChild(lp);
    }
    var steps = QL.steps({ open: q.open, shown: qz.shown, round: q.round, live: qz.live, hasTables: !!ctx.room.tables, board: qz.board, done: (qz.done || []).length > 0 });
    var row = el('div', 'actions quiz-steps');
    steps.forEach(function (s) {
      row.appendChild(ctx.btn(s.label, s.primary ? 'primary' : 'outline', function () {
        if (s.id === 'lock') ctx.send({ t: 'close' });
        else if (s.id === 'again') ctx.send({ t: 'again' });
        else if (s.id === 'show') ctx.send({ t: 'quizShow' });
        else if (s.id === 'board') ctx.send({ t: 'quizBoard', show: qz.board === 'teams' ? null : 'teams' });
      }));
    });
    if (steps.length) card.appendChild(row);
    var tl = QL.tableLines(qz.tables);
    if (tl.length && (qz.done || []).length) {
      var ul = el('ul', 'quiz-tables');
      tl.forEach(function (t) { ul.appendChild(el('li', null, t)); });
      card.appendChild(ul);
    }
    box.appendChild(card);
    return true;
  }

  // ---- the leader's table scoring ---------------------------------------------
  // Two switches that stay in the controls between questions: whether tables score at all, and
  // whether the standings are up on the projector (only once a table has scored).
  // ctx: { quiz (the room's quizHost), send, btn }
  function scoring(box, ctx) {
    var qz = ctx.quiz;
    if (!qz) return false;
    var teams = qz.teams !== false, up = qz.board === 'teams', row = el('div', 'actions quiz-scoring');
    row.appendChild(ctx.btn(teams ? 'Stop scoring by table' : 'Score by table', 'outline', function () { ctx.send({ t: 'quiz', teams: !teams }); }, { icon: 'users-three' }));
    if (teams && (qz.done || []).length) row.appendChild(ctx.btn(up ? 'Hide table standings' : 'Show table standings', 'outline', function () { ctx.send({ t: 'quizBoard', show: up ? null : 'teams' }); }, { icon: 'projector-screen' }));
    box.appendChild(row);
    return true;
  }

  // ---- a phone ----------------------------------------------------------------
  // Locked, then the person's own result. ctx: { room, q, mine (the person's own
  // answer), qmine (the room's result for this phone), choices }
  function phone(pane, ctx) {
    var rm = ctx.room, q = ctx.q;
    if (!rm || !rm.quiz || !rm.quiz.current || !q || q.open) return false;
    var res = ctx.qmine && ctx.qmine.id === q.id ? QL.result(ctx.qmine, ctx.choices, rm.quiz.board === 'teams') : null;
    var card = el('div', 'quiz-card ' + (res ? 'is-result is-' + res.tone : 'is-locked'));
    if (res) {
      card.setAttribute('role', 'status');
      card.appendChild(icon(res.icon, 'quiz-card-icon'));
      card.appendChild(el('h2', 'quiz-head', res.head));
      res.lines.forEach(function (t) { card.appendChild(el('p', 'quiz-line', t)); });
      if (res.why) card.appendChild(el('p', 'quiz-reason', res.why));
      if (res.table) card.appendChild(el('p', 'quiz-count', res.table));
      if (res.count) card.appendChild(el('p', 'quiz-count', res.count));
    } else {
      var lk = QL.locked(ctx.choices, ctx.mine);
      card.appendChild(icon('lock-simple', 'quiz-card-icon'));
      card.appendChild(el('h2', 'quiz-head', lk.head));
      if (lk.yours) card.appendChild(el('p', 'quiz-line', lk.yours));
    }
    pane.appendChild(card);
    return true;
  }

  // ---- the projector ------------------------------------------------------------
  // The correct choices gain a thick outline, a check, and the word Correct, and
  // the reason sits under the bars. rows: what the list was drawn from.
  function stageMarks(ul, rows, view, rs) {
    var old = ul.parentNode && ul.parentNode.querySelector('.quiz-why-stage');
    if (old) old.remove();
    var ans = rs && rs.answer && rs.question && rs.answer.id === rs.question.id ? rs.answer : null;
    ul.classList.toggle('has-answer', !!ans);
    var total = ul.parentNode && ul.parentNode.querySelector('[data-count-total]');
    if (ans && total) total.textContent = total.textContent.replace(' so far', '');
    if (!ans) return;
    var items = ul.children;
    (rows || []).forEach(function (row, i) {
      var at = (view.choices || []).indexOf(row.label) + 1, li = items[i];
      if (!li || !ans.correct.includes(at)) return;
      li.classList.add('is-correct');
      var at2 = li.querySelector('.label') || li;
      at2.insertBefore(icon('check-circle', 'quiz-stage-icon'), at2.firstChild);
      at2.appendChild(el('span', 'quiz-word', 'Correct'));
    });
    if (ans.why) { var p = el('p', 'quiz-why-stage', ans.why); ul.parentNode.insertBefore(p, ul.nextSibling); }
  }
  // Table standings over the stage, only while the leader has them up.
  var boardEl = null;
  function stageBoard(data) {
    var rows = data && data.teams;
    if (!rows || !rows.length) { if (boardEl) boardEl.hidden = true; return; }
    if (!boardEl) { boardEl = el('section', 'quiz-board'); boardEl.setAttribute('aria-live', 'polite'); document.body.appendChild(boardEl); }
    boardEl.hidden = false;
    boardEl.replaceChildren();
    boardEl.appendChild(el('h2', 'quiz-board-head', 'Table points'));
    var ol = el('ol', 'quiz-board-list' + (rows.length > 8 ? ' is-two' : ''));
    var PL = root.ProjectorLib;
    rows.forEach(function (r) {
      var li = el('li', 'quiz-board-row');
      li.appendChild(el('span', 'quiz-place', String(r.place)));
      if (PL) {
        var i = PL.groupIndex(r.mark), svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path');
        svg.setAttribute('class', 'pj-shape'); svg.setAttribute('viewBox', '0 0 100 100'); svg.setAttribute('aria-hidden', 'true');
        path.setAttribute('d', PL.SHAPES[i]); path.style.fill = 'var(--pj-g' + i + ')'; svg.appendChild(path); li.appendChild(svg);
      }
      li.appendChild(el('span', 'quiz-mark-letter', r.mark));
      li.appendChild(el('span', 'quiz-pts', String(r.pts)));
      ol.appendChild(li);
    });
    boardEl.appendChild(ol);
  }

  var lib = { askFields: askFields, leaderCard: leaderCard, scoring: scoring, phone: phone, stageMarks: stageMarks, stageBoard: stageBoard };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.QuizView = lib;
})(typeof window !== 'undefined' ? window : globalThis);
