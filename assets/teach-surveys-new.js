// Making an end-of-cohort survey for a cohort (/teach/surveys/new/?c=;
// migration 20261209070000). It starts from the questions for any cohort,
// and the leader writes this cohort's own. Saving opens the survey's page.
(function () {
  var root = document.querySelector('[data-teach-surveys-new]');
  if (!root || !window.supabase || !window.HUB || !window.SurveyLib || !window.SurveyEditor || !window.TeachPage || !window.UI) return;
  var S = window.SurveyLib, P = window.TeachPage, el = P.el;
  var form = root.querySelector('[data-survey-form]');
  var err = root.querySelector('[data-form-error]');
  var db = null, editor = null, session = null;
  // A survey for one session, added from that session's own page
  // (/teach/surveys/new/?s=<session id>; migration 20261219010000).
  var sessionId = new URLSearchParams(location.search).get('s');

  P.start(root, function (client, me) {
    db = client;
    editor = window.SurveyEditor.attach(root.querySelector('[data-questions]'), S.defaults());
    var want = new URLSearchParams(location.search).get('c');
    if (sessionId) {
      return db.from('sessions').select('id, number, title, cohort_id, cohorts(id, title)').eq('id', sessionId).maybeSingle().then(function (r) {
        if (r.error || !r.data || !r.data.cohorts) { window.UI.say(err, 'That session could not be found', 'problem'); return; }
        session = r.data;
        var sel = form.elements.cohort_id;
        var o = el('option', null, session.cohorts.title);
        o.value = session.cohort_id; o.selected = true;
        sel.appendChild(o);
        form.querySelector('[data-cohort-field]').hidden = true;
        document.querySelector('[data-new-title]').textContent = 'A survey for Session ' + session.number;
        form.elements.title.value = 'Session ' + session.number;
      });
    }
    return db.from('cohort_teachers').select('cohorts(id, slug, title, status)').eq('user_id', me.id).then(function (r) {
      if (r.error) return P.said(r.error);
      var sel = form.elements.cohort_id;
      r.data.map(function (x) { return x.cohorts; }).filter(Boolean).forEach(function (c) {
        var o = el('option', null, c.title);
        o.value = c.id;
        if (want && (want === c.id || want === c.slug)) o.selected = true;
        sel.appendChild(o);
      });
    });
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var cohort = form.elements.cohort_id.value;
    if (!cohort) return window.UI.say(err, 'Choose a cohort', 'problem');
    var checked = S.checkSurvey({ title: form.elements.title.value, questions: editor ? editor.get() : [] });
    if (checked.error) return window.UI.say(err, checked.error, 'problem');
    window.UI.say(err, 'Saving');
    var btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    db.from('surveys').insert(Object.assign({ cohort_id: cohort, reveal_after: Number(form.elements.reveal.value) === 3 ? 3 : 1 }, session ? { session_id: session.id } : {}, checked.row)).select('id').single().then(function (r) {
      if (r.error) { window.UI.say(err, 'Not saved: ' + r.error.message, 'problem'); btn.disabled = false; return; }
      location.assign('/teach/surveys/survey/?s=' + r.data.id);
    }, function (x) {
      window.UI.say(err, 'Not saved: ' + P.said(x), 'problem');
      btn.disabled = false;
    });
  });
})();
