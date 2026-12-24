// A leader's end-of-cohort surveys, as a list (/teach/surveys/; migration
// 20261209070000). Each survey has its own page, /teach/surveys/survey/,
// and a new one is made on /teach/surveys/new/.
(function () {
  var root = document.querySelector('[data-teach-surveys]');
  if (!root || !window.supabase || !window.HUB || !window.SurveyLib || !window.TeachPage || !window.UI) return;
  var S = window.SurveyLib, P = window.TeachPage, U = window.UI;
  function day(iso) { return new Date(iso).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }); }

  var page = P.start(root, function (db) {
    return db.from('surveys').select('id, title, sent_at, closes_at, created_at, cohorts(title), sessions(number)').order('created_at', { ascending: false }).then(function (r) {
      if (r.error) return page.fail('Your surveys could not be loaded: ' + window.UI.problem(r.error));
      var box = root.querySelector('[data-survey-list]');
      box.replaceChildren();
      if (!r.data.length) { box.appendChild(U.empty('No surveys yet')); return; }
      var list = U.rows();
      r.data.forEach(function (s) {
        var state = S.state(s);
        var when = state === 'draft' ? null : (state === 'open' ? 'Open until ' : 'Closed ') + day(s.closes_at);
        list.appendChild(U.row({
          title: s.title, href: '/teach/surveys/survey/?s=' + s.id,
          meta: [s.cohorts ? s.cohorts.title : null, s.sessions ? 'Session ' + s.sessions.number : null, when].filter(Boolean).join(', '),
          status: U.status('survey', state)
        }));
      });
      box.appendChild(list);
    });
  });
})();
