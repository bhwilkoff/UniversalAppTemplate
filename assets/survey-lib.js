// The end-of-cohort survey (DECISIONS.md, "The end-of-cohort survey (G2,
// December 9, 2026)"; migration 20261209070000): its questions, a member's
// answers, and the counts and words a leader reads. The database checks the
// same shapes (private.survey_questions_ok, private.survey_answers_ok).
// Tested in tools/test/survey-lib.test.mjs.
(function (root) {
  var KINDS = { choice: 'One choice', open: 'Open', pair: 'Before and now' };
  var PAIR = ['Before this cohort', 'Now'];
  var MOST = 20, PROMPT = 300, CHOICE = 120, CHOICES = 8, WORDS = 4000, MORE = 2000;

  // The questions for any cohort, from research/sessions-loop/
  // G-survey-research.md (questions 1, 2, and 11), written by people. A
  // leader's own questions go between the second and the last.
  var DEFAULTS = [
    { id: 'then-now', kind: 'pair', prompt: 'How would you build an app with an AI agent?',
      choices: ['I would not have tried', 'Only with a lot of help', 'On my own, slowly', 'On my own, with confidence'] },
    { id: 'can-do', kind: 'open', prompt: 'What can you do now that you could not do five weeks ago?' },
    { id: 'change-one', kind: 'open', prompt: 'If you could change one thing before the next cohort starts, what would it be?' }
  ];
  function copy(x) { return JSON.parse(JSON.stringify(x)); }
  function defaults() { return copy(DEFAULTS); }
  function trim(s) { return String(s == null ? '' : s).trim(); }

  // { title, questions } -> { row } or { error } in the field's own terms.
  function checkSurvey(o) {
    var title = trim(o.title);
    if (!title) return { error: 'Enter a title' };
    if (title.length > 120) return { error: 'Title must be 120 characters or fewer' };
    var list = o.questions || [];
    if (!list.length) return { error: 'Add a question' };
    if (list.length > MOST) return { error: 'A survey has at most 20 questions' };
    var out = [], used = {};
    for (var i = 0; i < list.length; i++) {
      var x = list[i] || {}, n = 'Question ' + (i + 1) + ': ';
      if (!KINDS[x.kind]) return { error: n + 'choose a kind' };
      var prompt = trim(x.prompt);
      if (!prompt) return { error: n + 'enter the question' };
      if (prompt.length > PROMPT) return { error: n + 'the question must be 300 characters or fewer' };
      var id = /^[a-z0-9-]{1,40}$/.test(x.id || '') && !used[x.id] ? x.id : null;
      var k = i + 1;
      while (!id) { id = used['q' + k] ? null : 'q' + k; k++; }
      used[id] = true;
      var q = { id: id, kind: x.kind, prompt: prompt };
      if (x.kind !== 'open') {
        var choices = (x.choices || []).map(trim).filter(Boolean);
        if (choices.length < 2) return { error: n + 'give at least two choices' };
        if (choices.length > CHOICES) return { error: n + 'give at most eight choices' };
        if (choices.some(function (c) { return c.length > CHOICE; })) return { error: n + 'each choice must be 120 characters or fewer' };
        if (new Set(choices).size !== choices.length) return { error: n + 'give each choice once' };
        q.choices = choices;
      }
      var more = trim(x.more);
      if (x.kind === 'choice' && more) {
        if (more.length > CHOICE) return { error: n + 'the box’s name must be 120 characters or fewer' };
        q.more = more;
      }
      out.push(q);
    }
    return { row: { title: title, questions: out } };
  }

  // What a member typed and picked -> { answers } or { error }. A question
  // left blank is left out; at least one must be answered.
  function checkAnswers(questions, raw) {
    var out = {}, any = false;
    raw = raw || {};
    for (var i = 0; i < questions.length; i++) {
      var q = questions[i], a = raw[q.id] || {}, n = 'Question ' + (i + 1) + ': ';
      var fits = function (v) { return q.choices.indexOf(v) >= 0; };
      if (q.kind === 'open') {
        var text = trim(a.text);
        if (!text) continue;
        if (text.length > WORDS) return { error: n + 'answers must be 4000 characters or fewer' };
        out[q.id] = { text: text };
      } else if (q.kind === 'choice') {
        if (!a.pick) continue;
        if (!fits(a.pick)) return { error: n + 'pick one of its choices' };
        out[q.id] = { pick: a.pick };
        var more = trim(a.more);
        if (q.more && more) {
          if (more.length > MORE) return { error: n + 'answers must be 2000 characters or fewer' };
          out[q.id].more = more;
        }
      } else if (q.kind === 'pair') {
        var pair = {};
        if (a.before) { if (!fits(a.before)) return { error: n + 'pick one of its choices' }; pair.before = a.before; }
        if (a.now) { if (!fits(a.now)) return { error: n + 'pick one of its choices' }; pair.now = a.now; }
        if (!pair.before && !pair.now) continue;
        out[q.id] = pair;
      }
      any = true;
    }
    if (!any) return { error: 'Answer at least one question' };
    return { answers: out };
  }

  // Each question's answers as counts per choice and the words people wrote,
  // with a name only where survey_results gave one. Never a percentage.
  function tally(questions, rows) {
    return questions.map(function (q) {
      var t = { id: q.id, kind: q.kind, prompt: q.prompt, answered: 0, words: [] };
      var zero = function () { return (q.choices || []).map(function (c) { return { choice: c, n: 0 }; }); };
      var add = function (list, v) { list.forEach(function (x) { if (x.choice === v) x.n++; }); };
      if (q.kind === 'choice') t.counts = zero();
      if (q.kind === 'pair') { t.before = zero(); t.now = zero(); }
      (rows || []).forEach(function (r) {
        var a = r.answers && r.answers[q.id];
        if (!a) return;
        t.answered++;
        var name = r.name || null;
        if (q.kind === 'open') t.words.push({ text: a.text, name: name });
        if (q.kind === 'choice') { add(t.counts, a.pick); if (a.more) t.words.push({ text: a.more, name: name }); }
        if (q.kind === 'pair') { if (a.before) add(t.before, a.before); if (a.now) add(t.now, a.now); }
      });
      return t;
    });
  }

  function state(s, now) {
    if (!s || !s.sent_at) return 'draft';
    return Date.parse(s.closes_at) > (now || new Date()).getTime() ? 'open' : 'closed';
  }
  function answeredLine(r) { return r.answered + ' of ' + r.members + ' answered'; }

  var lib = { KINDS: KINDS, PAIR: PAIR, defaults: defaults, checkSurvey: checkSurvey, checkAnswers: checkAnswers, tally: tally, state: state, answeredLine: answeredLine };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.SurveyLib = lib;
})(typeof window !== 'undefined' ? window : globalThis);
