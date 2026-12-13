// Quiz mode in a Live presentation (research/inroom/QUIZ-DESIGN.md, phases 1
// and 2), the parts a test can run: the words on each screen, which button
// comes next for the leader, and what the Recap and Your page keep. Pure; the
// drawing is quiz-view.js. Nothing here names a person, and nothing is red,
// loud, or a "wrong": a result is a check or a neutral mark and the answer.
(function (root) {
  function line(v, n) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n); }
  function n0(v) { v = Math.floor(Number(v)); return isFinite(v) && v > 0 ? v : 0; }
  var WHY_MAX = 280;

  // ---- nicknames (phase 3) and How sure? (phase 4) -----------------------------
  // Every refusal of a nickname reads the same, so it never says why.
  var NICK = { ask: 'What should we show for you?', refused: 'Try another', min: 2, max: 20, tries: 3, board: 'Points for answers right after talking.', guest: 'A guest' };
  var SURE = [{ id: 'guess', level: 1, label: 'Guessing' }, { id: 'fair', level: 2, label: 'Fairly sure' }, { id: 'sure', level: 3, label: 'Sure' }];
  function sureWord(level) { var s = SURE.filter(function (x) { return x.level === level; })[0]; return s ? s.label : ''; }
  // The leader's count of people who were sure and wrong, when there are any.
  function sureWrongLine(n) { n = n0(n); return n ? n + ' sure and wrong' : ''; }
  // The nickname board's lines for the projector: each as a place, nickname, and points.
  function boardLines(data) {
    var rows = ((data && data.nicks) || []).slice(0, 8);
    var lines = rows.map(function (r) { return { place: n0(r.place), nick: line(r.nick, 20), pts: n0(r.pts) }; });
    return { lines: lines, more: n0(data && data.more) };
  }

  // The choices as the leader typed them, the way an ask reads them.
  function choiceList(text) {
    return String(text == null ? '' : text).split('\n').map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 8);
  }
  // What an ask carries for a quiz: the marked choices (1-based) and a reason,
  // for a one-choice or a several-choice question that has at least one marked.
  function askExtra(kind, marked, why) {
    if (kind !== 'choice' && kind !== 'multi') return {};
    var key = (marked || []).map(Number).filter(function (n, i, a) { return n >= 1 && a.indexOf(n) === i; }).sort(function (a, b) { return a - b; });
    if (!key.length) return {};
    var out = { correct: key };
    var w = line(why, WHY_MAX);
    if (w) out.why = w;
    return out;
  }
  // A mark taken off a choice that no longer exists after the list was edited.
  function keepMarks(marked, count) { return (marked || []).filter(function (n) { return n >= 1 && n <= count; }); }

  // The answer in words: the chosen labels, joined.
  function words(choices, picks) {
    return (picks || []).map(function (c) { return (choices || [])[c - 1]; }).filter(Boolean).join(', ');
  }
  function picksOf(a) { return !a ? [] : a.picks ? a.picks : a.choice ? [a.choice] : []; }

  // One phone's result screen. tone is 'right' or 'neutral'; never an error.
  // mine: the room's quizMine; choices: the question's words; tableUp: the
  // leader has the standings up.
  function result(mine, choices, tableUp) {
    if (!mine) return null;
    var out = { tone: mine.right === true ? 'right' : 'neutral', icon: mine.right === true ? 'check-circle' : 'circle-dashed', head: '', lines: [], why: line(mine.why, WHY_MAX), count: '', table: '' };
    var answer = words(choices, mine.correct), yours = words(choices, picksOf(mine.answer));
    if (mine.right === true) out.head = 'Right';
    else out.head = 'The answer: ' + answer + '.' + (yours ? ' Your answer: ' + yours + '.' : '');
    if (mine.right === true) out.lines.push('The answer: ' + answer + '.');
    if (mine.changed === 'right') out.lines.push('Changed to right.');
    else if (mine.changed === 'both') out.lines.push('Right both times.');
    if (mine.of) out.count = n0(mine.pts) + ' of ' + n0(mine.of) + ' right';
    if (tableUp && mine.table) out.table = 'Table ' + mine.table.mark + ': ' + n0(mine.table.pts) + ' points';
    return out;
  }
  // The locked screen: nothing to answer, the person's own choice in words.
  function locked(choices, answer) {
    var yours = words(choices, picksOf(answer));
    return { head: 'Answers are in', yours: yours ? 'Your answer: ' + yours : '' };
  }

  // The leader's live line and bar: how many have answered, how many of those are right.
  function liveLine(live, phones) {
    if (!live) return null;
    var answered = n0(live.answered), right = n0(live.right);
    return { text: right + ' of ' + answered + ' right', share: answered ? Math.round(100 * right / answered) : 0 };
  }

  // Which button comes next for the leader, one primary at a time, from the
  // moves a question allows. Between 30 and 70 percent right asks again
  // first; above or below, the answer (Mazur's rule of thumb, QUIZ-DESIGN.md).
  // st: { open, shown, round, live, hasTables, board, done }
  function steps(st) {
    var out = [];
    if (st.open) return [{ id: 'lock', label: 'Lock answers', primary: true }];
    if (!st.shown) {
      var share = st.live && st.live.answered ? 100 * st.live.right / st.live.answered : null;
      var again = st.round !== 2 && st.again !== false;
      var mid = share != null && share >= 30 && share <= 70;
      if (again) out.push({ id: 'again', label: 'Ask again', primary: mid });
      out.push({ id: 'show', label: 'Show the answer', primary: !again || !mid });
      return out;
    }
    if (st.hasTables && st.done) out.push({ id: 'board', label: st.board === 'teams' ? 'Take down the standings' : 'Team standings', primary: false });
    return out;
  }

  // The leader's table points in a line each: letters and points, no names.
  function tableLines(tables) {
    return (tables || []).map(function (t) { return 'Table ' + t.mark + ': ' + n0(t.pts) + ' points'; });
  }

  // ---- the Recap: counts and table letters, no nicknames or names --------------
  // Adds to a recap question (made by RunRecord.recap) the correct answer, its
  // reason, and how many were right in each round. quiz: the leader's quizHost.
  function recapQuestion(q, entry) {
    if (!entry) return q;
    q.correct = (entry.correct || []).map(n0).filter(Boolean);
    if (entry.why) q.why = line(entry.why, WHY_MAX);
    (q.rounds || []).forEach(function (rd, i) {
      var t = i ? entry.r2 : entry.r1;
      if (t) rd.right = n0(t.right);
    });
    if (entry.sure) q.sure = { guess: n0(entry.sure.guess), fair: n0(entry.sure.fair), sure: n0(entry.sure.sure), sureWrong: n0(entry.sure.sureWrong) };
    return q;
  }
  // Final table points by letter, from what was scored.
  function recapTables(done) {
    var by = {}, order = [];
    (done || []).forEach(function (d) {
      (d.tables || []).forEach(function (t) {
        if (by[t.mark] == null) { by[t.mark] = 0; order.push(t.mark); }
        by[t.mark] += n0(t.pts);
      });
    });
    return order.map(function (m) { return { mark: String(m).slice(0, 3), pts: by[m] }; });
  }
  function recapLines(q) {
    var out = [];
    if (q.correct && q.correct.length && q.choices) out.push('- Correct: ' + q.correct.map(function (c) { return q.choices[c - 1]; }).filter(Boolean).join(', '));
    if (q.why) out.push('- Why: ' + q.why);
    var rights = (q.rounds || []).filter(function (r) { return r.right != null; });
    if (rights.length) out.push('- ' + (q.rounds.length > 1 ? q.rounds.map(function (r, i) { return r.right != null ? 'Round ' + (i + 1) + ': ' + r.right + ' of ' + r.total + ' right' : ''; }).filter(Boolean).join('; ') : r0(q.rounds[0])));
    if (q.sure) out.push('- How sure: ' + q.sure.sure + ' sure, ' + q.sure.fair + ' fairly sure, ' + q.sure.guess + ' guessing; ' + q.sure.sureWrong + ' sure and wrong');
    return out;
  }
  function r0(r) { return r.right + ' of ' + r.total + ' right'; }
  function tablesMarkdown(tables) {
    if (!tables || !tables.length) return [];
    var out = ['## Tables', ''];
    tables.forEach(function (t) { out.push('- Table ' + t.mark + ': ' + t.pts + ' points'); });
    out.push('');
    return out;
  }

  // ---- Your page from today: this person's own answers, marked right or not ----
  // quiz: { correct, why, right, round, changed } from the person's own result.
  function noteQuiz(rec, key, mine, choices) {
    if (!rec || !mine) return false;
    var e = (rec.questions || []).filter(function (x) { return x.key === key; })[0];
    if (!e) return false;
    var next = { correct: (mine.correct || []).map(n0).filter(Boolean), why: line(mine.why, WHY_MAX), right: mine.right === true ? true : mine.right === false ? false : null, round: mine.round || null, changed: mine.changed || '' };
    if (mine.sure >= 1 && mine.sure <= 3) next.sure = mine.sure | 0;
    if (JSON.stringify(e.quiz) === JSON.stringify(next)) return false;
    e.quiz = next;
    rec.quizTotal = { right: n0(mine.pts), of: n0(mine.of) };
    return true;
  }
  function noteTable(rec, mark, pts, up) {
    if (!rec) return false;
    var next = up && mark ? { mark: String(mark).slice(0, 3), pts: n0(pts) } : null;
    if (JSON.stringify(rec.quizTable || null) === JSON.stringify(next)) return false;
    rec.quizTable = next;
    return true;
  }
  // Under a question: "Right" or "The answer: C", the reason, in words.
  function pageLines(e) {
    var q = e.quiz;
    if (!q) return [];
    var out = [], right = words(e.choices, q.correct);
    out.push('- ' + (q.right === true ? 'Right. ' : '') + 'The answer: ' + right + '.');
    if (q.sure) out.push('- Your sureness: ' + sureWord(q.sure) + '.');
    if (q.changed === 'right') out.push('- Changed to right.');
    else if (q.changed === 'both') out.push('- Right both times.');
    if (q.why) out.push('- Why: ' + q.why);
    return out;
  }
  function pageTop(rec) {
    if (!rec || !rec.quizTotal || !rec.quizTotal.of) return '';
    var s = 'Quiz: ' + rec.quizTotal.right + ' of ' + rec.quizTotal.of + ' right.';
    if (rec.quizTable) s += ' Table ' + rec.quizTable.mark + ', ' + rec.quizTable.pts + ' points.';
    return s;
  }

  var lib = { NICK: NICK, SURE: SURE, sureWord: sureWord, sureWrongLine: sureWrongLine, boardLines: boardLines, WHY_MAX: WHY_MAX, choiceList: choiceList, askExtra: askExtra, keepMarks: keepMarks, words: words, picksOf: picksOf, result: result, locked: locked, liveLine: liveLine, steps: steps, tableLines: tableLines, recapQuestion: recapQuestion, recapTables: recapTables, recapLines: recapLines, tablesMarkdown: tablesMarkdown, noteQuiz: noteQuiz, noteTable: noteTable, pageLines: pageLines, pageTop: pageTop };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.QuizLib = lib;
})(typeof window !== 'undefined' ? window : globalThis);
