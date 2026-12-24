// One end-of-cohort survey, for its leaders (/teach/surveys/survey/?s=;
// migration 20261209070000): its questions, editable until it is sent;
// Send; how many have answered; the answers once three have, as counts and
// words without names (a name only where a learner chose a follow-up); and,
// once it closes, what will change.
(function () {
  var root = document.querySelector('[data-teach-survey]');
  if (!root || !window.supabase || !window.HUB || !window.SurveyLib || !window.SurveyEditor || !window.TeachPage || !window.UI) return;
  var S = window.SurveyLib, P = window.TeachPage, U = window.UI, el = P.el;
  var id = new URLSearchParams(location.search).get('s');
  var db = null, survey = null, editor = null;
  function $(sel) { return root.querySelector(sel); }
  function when(iso) {
    return new Date(iso).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
  }

  var page = P.start(root, function (client) {
    db = client;
    if (!/^[0-9a-f-]{36}$/.test(id || '')) return page.show('missing');
    return load();
  });

  function load() {
    return db.from('surveys').select('*, cohorts(id, slug, title)').eq('id', id).maybeSingle().then(function (r) {
      if (r.error) return page.fail('This survey could not be loaded: ' + window.UI.problem(r.error));
      if (!r.data) return page.show('missing');
      survey = r.data;
      if (S.state(survey) === 'draft') return draw(null);
      return db.rpc('survey_results', { s: id }).then(function (x) {
        if (x.error) return page.fail('The answers could not be loaded: ' + window.UI.problem(x.error));
        draw(x.data);
      });
    });
  }

  function draw(results) {
    var state = S.state(survey), c = survey.cohorts || {};
    document.title = survey.title + ' | Human Shaped';
    document.querySelector('[data-detail-title]').textContent = survey.title;
    var cohortLink = el('a', null, c.title || 'Its cohort');
    cohortLink.href = '/cohort/?c=' + encodeURIComponent(c.slug || '');
    $('[data-detail-facts]').replaceChildren(U.facts([
      ['Cohort', cohortLink],
      ['Status', U.status('survey', state)],
      [state === 'closed' ? 'Closed' : 'Closes', state === 'draft' ? null : when(survey.closes_at)],
      ['Answered', results ? S.answeredLine(results) : null]
    ]));

    $('[data-draft]').hidden = state !== 'draft';
    $('[data-sent]').hidden = state === 'draft';
    if (state === 'draft') {
      var f = $('[data-edit-form]');
      f.elements.title.value = survey.title;
      Array.prototype.forEach.call(f.elements.reveal, function (r) { r.checked = Number(r.value) === survey.reveal_after; });
      editor = window.SurveyEditor.attach($('[data-questions]'), survey.questions);
      return;
    }
    var qs = $('[data-question-list]');
    qs.replaceChildren();
    survey.questions.forEach(function (q) {
      var li = el('li', null, q.prompt);
      li.appendChild(el('span', 'small', ' ' + S.KINDS[q.kind]));
      qs.appendChild(li);
    });
    drawResults(results);
    $('[data-reopen-button]').textContent = state === 'closed' ? 'Reopen for seven days' : 'Give seven more days';
    $('[data-survey-write]').hidden = state !== 'open' || !window.TeachInvite || !window.NoticeLib;
    $('[data-change]').hidden = state !== 'closed';
    if (state === 'closed') $('[data-change-form]').elements.note.value = survey.change_note || '';
  }

  // Counts per choice, two columns for a before-and-now pair, and the words
  // people wrote. Never a percentage (DECISIONS.md, December 9, 2026).
  function table(heads, rows) {
    var wrap = el('div', 'table-wrap'), t = el('table'), head = el('tr');
    heads.forEach(function (h) { var th = el('th', null, h); th.scope = 'col'; head.appendChild(th); });
    var thead = el('thead'); thead.appendChild(head); t.appendChild(thead);
    var body = el('tbody');
    rows.forEach(function (r) {
      var tr = el('tr');
      r.forEach(function (v, i) { var td = el(i ? 'td' : 'th', null, String(v)); if (!i) td.scope = 'row'; tr.appendChild(td); });
      body.appendChild(tr);
    });
    t.appendChild(body); wrap.appendChild(t);
    return wrap;
  }
  function words(list) {
    var box = U.rows();
    list.forEach(function (w) { box.appendChild(U.row({ title: w.text, meta: w.name || null })); });
    return box;
  }
  function drawResults(results) {
    var box = $('[data-results]');
    box.replaceChildren();
    if (!results || !results.shown) { box.appendChild(U.empty(survey.reveal_after === 1 ? 'No answers yet' : 'Answers show once three have answered')); return; }
    S.tally(survey.questions, results.answers).forEach(function (t, i) {
      var sec = el('section', 'survey-result');
      sec.appendChild(el('h3', null, (i + 1) + '. ' + t.prompt));
      sec.appendChild(el('p', 'small', t.answered + (t.answered === 1 ? ' answer' : ' answers')));
      if (t.kind === 'pair') sec.appendChild(table(['Choice'].concat(S.PAIR), t.before.map(function (b, j) { return [b.choice, b.n, t.now[j].n]; })));
      if (t.kind === 'choice') sec.appendChild(table(['Choice', 'People'], t.counts.map(function (x) { return [x.choice, x.n]; })));
      if (t.words.length) sec.appendChild(words(t.words));
      box.appendChild(sec);
    });
    var named = results.answers.filter(function (a) { return a.follow_up && a.name; }).map(function (a) { return a.name; });
    var ask = $('[data-follow-up]');
    ask.hidden = !named.length;
    $('[data-follow-up-names]').textContent = named.join(', ');
  }

  // ---- a draft: change it, send it, delete it ---------------------------
  function save() {
    var f = $('[data-edit-form]');
    var checked = S.checkSurvey({ title: f.elements.title.value, questions: editor.get() });
    if (checked.error) return Promise.reject(new Error(checked.error));
    return db.from('surveys').update(Object.assign({ reveal_after: Number(f.elements.reveal.value) === 3 ? 3 : 1 }, checked.row)).eq('id', id).select('*, cohorts(id, slug, title)').single().then(function (r) {
      if (r.error) throw r.error;
      survey = r.data;
    });
  }
  $('[data-edit-form]').addEventListener('submit', function (e) {
    e.preventDefault();
    var say = $('[data-edit-status]');
    U.say(say, 'Saving');
    save().then(function () { U.say(say, 'Saved'); document.querySelector('[data-detail-title]').textContent = survey.title; }, function (x) { U.say(say, 'Not saved: ' + P.said(x), 'problem'); });
  });
  $('[data-send]').addEventListener('click', function () {
    var say = $('[data-edit-status]');
    U.confirm({
      title: 'Send this survey?',
      body: 'Its learners can answer for seven days, and its questions can no longer change.',
      action: 'Send survey', danger: false
    }).then(function (ok) {
      if (!ok) return;
      U.say(say, 'Sending');
      save().then(function () {
        return db.rpc('send_survey', { s: id }).then(function (r) { if (r.error) throw r.error; });
      }).then(function () { U.say(say, ''); return load(); }, function (x) { U.say(say, 'Not sent: ' + P.said(x), 'problem'); });
    });
  });
  $('[data-reopen-button]').addEventListener('click', function () {
    var say = $('[data-reopen-status]'), closed = S.state(survey) === 'closed';
    U.confirm({
      title: closed ? 'Reopen this survey?' : 'Give this survey more time?',
      body: 'People who have not answered can answer for seven days from now. Answers already given stay, and the questions do not change.',
      action: closed ? 'Reopen survey' : 'Give seven more days', danger: false
    }).then(function (ok) {
      if (!ok) return;
      U.say(say, 'Saving');
      db.rpc('reopen_survey', { s: id, days: 7 }).then(function (r) {
        if (r.error) throw r.error;
        U.say(say, ''); return load();
      }).then(null, function (x) { U.say(say, 'Not reopened: ' + P.said(x), 'problem'); });
    });
  });
  $('[data-survey-write]').addEventListener('click', function () {
    var say = $('[data-reopen-status]'), c = survey.cohorts || {};
    window.TeachInvite.writeToEveryone(db, { id: c.id }, {
      subject: survey.title,
      body: window.NoticeLib.surveyBody(survey.title, location.origin + '/survey/?s=' + encodeURIComponent(id))
    }, function (t) { U.say(say, t); });
  });
  function deleteSurvey() {
    var F = window.DeleteFlow, say = survey && survey.sent_at ? $('[data-delete-status]') : $('[data-edit-status]');
    if (!F) return;
    F.ask(db, 'survey', id, survey.title).then(function (yes) {
      if (!yes) return;
      U.say(say, 'Deleting');
      return F.run(db, 'survey', id).then(function () { location.assign('/teach/surveys/'); });
    }).catch(function (e) { U.say(say, 'Not deleted: ' + window.DeleteLib.refusal(e), 'problem'); });
  }
  root.querySelectorAll('[data-delete]').forEach(function (b) { b.addEventListener('click', deleteSurvey); });

  // ---- once it closes: what will change --------------------------------
  $('[data-change-form]').addEventListener('submit', function (e) {
    e.preventDefault();
    var say = $('[data-change-status]');
    U.say(say, 'Saving');
    db.rpc('set_survey_change_note', { s: id, note: e.target.elements.note.value }).then(function (r) {
      U.say(say, r.error ? 'Not saved: ' + window.UI.problem(r.error) : 'Saved', r.error ? 'problem' : null);
    });
  });
})();
