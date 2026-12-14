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
    if (live && !qz.shown && !ctx.bare) {
      var lp = el('p', 'quiz-live', live.text), bar = el('span', 'quiz-bar'); bar.style.setProperty('--share', live.share + '%');
      lp.appendChild(bar); card.appendChild(lp);
    }
    var sw = QL.sureWrongLine(qz.sureWrong);
    if (sw) { var sp = el('p', 'quiz-sure-wrong'); sp.appendChild(icon('question')); sp.appendChild(document.createTextNode(' ' + sw)); card.appendChild(sp); }
    var steps = QL.steps({ open: q.open, shown: qz.shown, round: q.round, live: qz.live, hasTables: !!ctx.room.tables, board: qz.board, done: (qz.done || []).length > 0 });
    var row = el('div', 'actions quiz-steps');
    if (!ctx.bare) steps.forEach(function (s) {
      row.appendChild(ctx.btn(s.label, s.primary ? 'primary' : 'outline', function () {
        if (s.id === 'lock') ctx.send({ t: 'close' });
        else if (s.id === 'again') ctx.send({ t: 'again' });
        else if (s.id === 'show') ctx.send({ t: 'quizShow' });
        else if (s.id === 'board') ctx.send({ t: 'quizBoard', show: qz.board === 'teams' ? null : 'teams' });
      }));
    });
    if (steps.length && !ctx.bare) card.appendChild(row);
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
  // The nickname board: the top places only, nickname and points, never a name or a count of who is below.
  function nickBoard(b) {
    if (!boardEl) { boardEl = el('section', 'quiz-board'); boardEl.setAttribute('aria-live', 'polite'); document.body.appendChild(boardEl); }
    boardEl.hidden = false;
    boardEl.replaceChildren();
    boardEl.classList.add('is-nicks');
    boardEl.appendChild(el('h2', 'quiz-board-head', 'Top points'));
    var ol = el('ol', 'quiz-board-list');
    b.lines.forEach(function (r) {
      var li = el('li', 'quiz-board-row quiz-nick-row');
      li.appendChild(el('span', 'quiz-place', String(r.place)));
      li.appendChild(el('span', 'quiz-nick-label', r.nick));
      li.appendChild(el('span', 'quiz-pts', String(r.pts)));
      ol.appendChild(li);
    });
    boardEl.appendChild(ol);
    if (b.more) boardEl.appendChild(el('p', 'quiz-board-more', 'and ' + b.more + ' more tied'));
    boardEl.appendChild(el('p', 'quiz-board-note', QL.NICK.board));
  }
  function stageBoard(data) {
    var nickRows = data && data.nicks && data.nicks.length ? QL.boardLines(data) : null;
    var rows = data && data.teams;
    if (nickRows) return nickBoard(nickRows);
    if (!rows || !rows.length) { if (boardEl) boardEl.hidden = true; return; }
    if (!boardEl) { boardEl = el('section', 'quiz-board'); boardEl.setAttribute('aria-live', 'polite'); document.body.appendChild(boardEl); }
    boardEl.hidden = false;
    boardEl.replaceChildren();
    boardEl.classList.remove('is-nicks');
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

  // ---- nicknames: the one skippable moment on a phone ---------------------------
  // Only when the leader has Nicknames on and this phone has none (the room's nickMine says ask).
  // The field's draft lives here, so the room redrawing as others answer never empties it.
  var nickDraft = { value: '', tries: 0, note: '' };
  function nickPause(room) { return !(room && room.question && room.question.open && room.show === 'question'); }
  // The field and line now on screen, so a reply can change them while the person's own words stay (the
  // room does not redraw over a field with words in it).
  var nickLive = null;
  function nickResult(m) {
    if (!m) return;
    if (m.suggest) { nickDraft.value = m.suggest; nickDraft.note = ''; }
    else if (m.ok === false) nickDraft.note = QL.NICK.refused;
    else if (m.ok) nickDraft.note = '';
    if (nickLive) {
      if (m.suggest) nickLive.input.value = m.suggest;
      nickLive.note.textContent = nickDraft.note;
      if (m.ok === true && !m.suggest) nickLive.input.blur();
    }
  }
  // ctx: { send, btn, submit (a form's button), done (redraw) }
  function nickMoment(parent, ctx) {
    var f = el('form', 'moment-nick'), lab = el('label'), input = el('input'), note = el('p', 'small moment-nick-note', nickDraft.note);
    lab.appendChild(el('span', null, QL.NICK.ask));
    input.maxLength = QL.NICK.max; input.value = nickDraft.value; input.autocomplete = 'off'; input.setAttribute('autocapitalize', 'words'); input.setAttribute('enterkeyhint', 'done'); input.setAttribute('aria-label', QL.NICK.ask);
    input.addEventListener('input', function () { nickDraft.value = input.value; nickDraft.note = ''; note.textContent = ''; });
    lab.appendChild(input); f.appendChild(lab);
    note.setAttribute('role', 'status'); f.appendChild(note);
    var acts = el('div', 'actions'), go = ctx.submit('Continue', 'primary');
    acts.appendChild(go);
    if (nickDraft.tries < QL.NICK.tries) acts.appendChild(ctx.btn('Pick one for me', 'outline', function () { nickDraft.tries += 1; ctx.send({ t: 'nick', pick: true }); }, { icon: 'shuffle' }));
    acts.appendChild(ctx.btn('Skip', 'text', function () { ctx.send({ t: 'nick', skip: true }); }));
    f.appendChild(acts);
    f.addEventListener('submit', function (e) { e.preventDefault(); if (input.value.trim()) ctx.send({ t: 'nick', name: input.value }); });
    parent.appendChild(f);
    nickLive = { input: input, note: note };
    return input;
  }

  // ---- How sure?: three choices under the answer, private and never scored -------
  // ctx: { level (this person's own, or 0), send, btn, id (the question) }
  function sureRow(pane, ctx) {
    var box = el('div', 'quiz-sure');
    box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'How sure?');
    box.appendChild(el('p', 'quiz-sure-label', 'How sure?'));
    var row = el('div', 'quiz-sure-row');
    QL.SURE.forEach(function (s) {
      var b = ctx.btn(s.label, 'outline', function () { ctx.send({ t: 'sure', id: ctx.id, level: s.id }); });
      b.classList.add('quiz-sure-choice'); b.setAttribute('aria-pressed', String(ctx.level === s.level));
      row.appendChild(b);
    });
    box.appendChild(row);
    pane.appendChild(box);
    return box;
  }

  // ---- the leader's quiz switches and nickname list -----------------------------
  // A switch is an icon, its name, and its state in a word, so it reads without color.
  function switchBtn(ctx, label, ic, on, fn) {
    var b = ctx.btn(label, 'outline', fn, { icon: ic, pressed: on });
    b.classList.add('quiz-switch');
    var st = el('span', 'quiz-state', on ? 'On' : 'Off'); st.setAttribute('aria-hidden', 'true');
    b.setAttribute('aria-label', label);
    b.appendChild(st);
    return b;
  }
  // The nicknames in play, each with its points and a way to hide it, names visible to the leader alone.
  function nickList(sec, ctx) {
    var qz = ctx.quiz;
    if (!qz || !qz.nicks || !qz.nicks.length) return false;
    var ul = el('ul', 'quiz-nicks');
    qz.nicks.forEach(function (n) {
      var li = el('li', 'quiz-nick');
      li.appendChild(el('span', 'quiz-nick-name', (n.hidden ? QL.NICK.guest : n.nick) + (n.name ? ' (' + n.name + ')' : '')));
      li.appendChild(el('span', 'quiz-nick-pts', n.pts + (n.pts === 1 ? ' point' : ' points')));
      if (!n.hidden) li.appendChild(ctx.btn('Hide', 'text', function () { ctx.send({ t: 'nickHide', pid: n.pid }); }, { icon: 'eye-slash' }));
      ul.appendChild(li);
    });
    sec.appendChild(ul);
    return true;
  }
  // ctx: { quiz (the room's quizHost, or null), send, btn }
  function settings(box, ctx) {
    var qz = ctx.quiz, st = (qz && qz.settings) || {}, sec = el('section', 'quiz-settings');
    sec.setAttribute('aria-label', 'Quiz');
    var row = el('div', 'actions quiz-switches');
    row.appendChild(switchBtn(ctx, 'Nicknames', 'user', st.nicknames === true, function () { ctx.send({ t: 'quiz', nicknames: st.nicknames !== true }); }));
    if (st.nicknames) row.appendChild(switchBtn(ctx, 'Show the board', 'list-numbers', !!qz && qz.board === 'nicks', function () { ctx.send({ t: 'quizBoard', show: qz.board === 'nicks' ? null : 'nicks' }); }));
    row.appendChild(switchBtn(ctx, 'How sure?', 'question', st.sure === true, function () { ctx.send({ t: 'quiz', sure: st.sure !== true }); }));
    sec.appendChild(row);
    if (st.nicknames) nickList(sec, ctx);
    box.appendChild(sec);
    return true;
  }

  var lib = { nickMoment: nickMoment, nickPause: nickPause, nickResult: nickResult, sureRow: sureRow, settings: settings, nickList: nickList, askFields: askFields, leaderCard: leaderCard, scoring: scoring, phone: phone, stageMarks: stageMarks, stageBoard: stageBoard };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.QuizView = lib;
})(typeof window !== 'undefined' ? window : globalThis);
