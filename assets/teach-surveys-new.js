// Making an end-of-cohort survey for a cohort (/teach/surveys/new/?c=;
// migration 20261209070000). It starts from the questions for any cohort,
// and the leader writes this cohort's own. Saving opens the survey's page.
(function () {
  var root = document.querySelector('[data-teach-surveys-new]');
  if (!root || !window.supabase || !window.HUB || !window.SurveyLib || !window.SurveyEditor || !window.TeachPage || !window.UI) return;
  var S = window.SurveyLib, P = window.TeachPage, el = P.el;
  var form = root.querySelector('[data-survey-form]');
  var err = root.querySelector('[data-form-error]');
  var db = null, editor = null;

  P.start(root, function (client, me) {
    db = client;
    editor = window.SurveyEditor.attach(root.querySelector('[data-questions]'), S.defaults());
    var want = new URLSearchParams(location.search).get('c');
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
    db.from('surveys').insert(Object.assign({ cohort_id: cohort }, checked.row)).select('id').single().then(function (r) {
      if (r.error) { window.UI.say(err, 'Not saved: ' + r.error.message, 'problem'); btn.disabled = false; return; }
      location.assign('/teach/surveys/survey/?s=' + r.data.id);
    }, function (x) {
      window.UI.say(err, 'Not saved: ' + P.said(x), 'problem');
      btn.disabled = false;
    });
  });
})();
