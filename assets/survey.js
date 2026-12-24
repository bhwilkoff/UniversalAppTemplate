// One end-of-cohort survey, for the person answering (/survey/?s=;
// migration 20261209070000). A member of its cohort answers under their own
// account, changes their answers until it closes, and chooses whether their
// leader may follow up. The database decides who may read and write; once
// it closes, the page shows their answers and what will change.
(function () {
  var root = document.querySelector('[data-survey]');
  if (!root || !window.supabase || !window.HUB || !window.SurveyLib || !window.UI) return;
  var S = window.SurveyLib, U = window.UI;
  var db = window.HUB.client ? window.HUB.client() : window.supabase.createClient(window.HUB.url, window.HUB.key);
  var id = new URLSearchParams(location.search).get('s');
  var form = root.querySelector('[data-form]');
  var me = null, survey = null, mine = null;

  function $(sel) { return root.querySelector(sel); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function said(e) { return e && e.message ? e.message : String(e || 'no details'); }
  function show(state) {
    root.querySelectorAll('.account-state').forEach(function (s) { s.hidden = s.getAttribute('data-state') !== state; });
  }
  function when(iso) {
    return new Date(iso).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
  }

  function load() {
    show('loading');
    if (!/^[0-9a-f-]{36}$/.test(id || '')) return show('missing');
    db.auth.getSession().then(function (s) {
      var session = s.data && s.data.session;
      if (!session) return show('signed-out');
      me = session.user;
      return Promise.all([
        db.from('surveys').select('id, title, questions, sent_at, closes_at, change_note, reveal_after, cohorts(slug, title)').eq('id', id).maybeSingle(),
        db.from('survey_answers').select('answers, follow_up, updated_at').eq('survey_id', id).eq('user_id', me.id).maybeSingle()
      ]).then(function (r) {
        if (r[0].error || r[1].error) throw r[0].error || r[1].error;
        if (!r[0].data) return show('missing');
        survey = r[0].data;
        mine = r[1].data;
        return db.from('profiles').select('display_name, github_login, avatar_url').eq('id', me.id).maybeSingle().then(function (p) {
          if (window.AccountChip) {
            window.AccountChip.mount($('[data-chip]'), { user: me, profile: p.data || {}, db: db });
            window.AccountChip.privacy($('[data-privacy]'), 'confidential');
          }
          draw();
        });
      });
    }).catch(function (e) { $('[data-error-text]').textContent = said(e); show('error'); });
  }

  function radio(name, value, label, checked, disabled) {
    var lab = el('label', 'check'), r = el('input');
    r.type = 'radio'; r.name = name; r.value = value; r.checked = !!checked; r.disabled = !!disabled;
    lab.appendChild(r);
    lab.appendChild(document.createTextNode(' ' + label));
    return lab;
  }
  function choices(name, q, picked, legend, closed) {
    var fs = el('fieldset', 'survey-choices');
    if (legend) fs.appendChild(el('legend', null, legend));
    q.choices.forEach(function (c) { fs.appendChild(radio(name, c, c, picked === c, closed)); });
    return fs;
  }

  function draw() {
    var c = survey.cohorts || {}, state = S.state(survey), closed = state !== 'open';
    document.title = survey.title + ' | Human Shaped';
    $('[data-title]').textContent = survey.title;
    var crumb = $('[data-cohort-crumb]');
    crumb.textContent = c.title || 'Your cohort';
    crumb.href = '/cohort/?c=' + encodeURIComponent(c.slug || '');
    $('[data-facts]').replaceChildren(U.facts([
      ['Status', U.status('survey', mine ? 'answered' : closed ? 'closed' : 'open')],
      [closed ? 'Closed' : 'Closes', when(survey.closes_at)]
    ]));
    $('[data-closed]').hidden = !closed;
    var change = $('[data-change]');
    change.hidden = !(closed && survey.change_note);
    $('[data-change-note]').textContent = survey.change_note || '';

    var box = $('[data-questions]');
    box.replaceChildren();
    var had = (mine && mine.answers) || {};
    survey.questions.forEach(function (q, i) {
      var a = had[q.id] || {}, name = 'q-' + q.id;
      var sec = el('section', 'survey-question');
      sec.dataset.q = q.id;
      sec.appendChild(el('h2', null, (i + 1) + '. ' + q.prompt));
      if (q.kind === 'open') {
        var t = el('textarea'); t.name = name; t.rows = 4; t.maxLength = 4000; t.value = a.text || ''; t.disabled = closed;
        t.setAttribute('aria-label', q.prompt);
        sec.appendChild(t);
      } else if (q.kind === 'choice') {
        sec.appendChild(choices(name, q, a.pick, null, closed));
        if (q.more) {
          var lab = el('label', null, q.more + ' (optional)');
          var m = el('textarea'); m.name = name + '-more'; m.rows = 2; m.maxLength = 2000; m.value = a.more || ''; m.disabled = closed;
          lab.appendChild(m);
          sec.appendChild(lab);
        }
      } else if (q.kind === 'pair') {
        var row = el('div', 'row');
        row.appendChild(choices(name + '-before', q, a.before, S.PAIR[0], closed));
        row.appendChild(choices(name + '-now', q, a.now, S.PAIR[1], closed));
        sec.appendChild(row);
      }
      box.appendChild(sec);
    });
    form.querySelectorAll('input[name="follow_up"]').forEach(function (r) {
      r.onchange = whoSees;
      r.checked = (r.value === 'yes') === !!(mine && mine.follow_up);
      r.disabled = closed;
    });
    whoSees();
    $('[data-actions]').hidden = closed;
    $('[data-submit]').textContent = mine ? 'Save my changes' : 'Send my answers';
    show('survey');
  }

  function picked(name) {
    var r = form.querySelector('input[name="' + name + '"]:checked');
    return r ? r.value : null;
  }
  function read() {
    var raw = {};
    survey.questions.forEach(function (q) {
      var n = 'q-' + q.id, v = form.elements;
      if (q.kind === 'open') raw[q.id] = { text: v[n].value };
      if (q.kind === 'choice') raw[q.id] = { pick: picked(n), more: v[n + '-more'] ? v[n + '-more'].value : '' };
      if (q.kind === 'pair') raw[q.id] = { before: picked(n + '-before'), now: picked(n + '-now') };
    });
    return raw;
  }

  // Who sees the answers follows the follow-up choice: without a name,
  // unless the learner lets their leader ask (DECISIONS.md, G2).
  function whoSees() {
    var line = root.querySelector('[data-survey-vis]');
    var yes = (form.querySelector('input[name="follow_up"]:checked') || {}).value === 'yes';
    if (line) line.replaceChildren(U.visibility(yes ? 'staff' : (survey && survey.reveal_after === 1 ? 'unnamedNow' : 'unnamed'), 'Your answers'));
  }
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var say = $('[data-say]');
    var checked = S.checkAnswers(survey.questions, read());
    if (checked.error) return U.say(say, checked.error, 'problem');
    var row = { survey_id: id, user_id: me.id, answers: checked.answers, follow_up: picked('follow_up') === 'yes' };
    var btn = $('[data-submit]');
    btn.disabled = true;
    U.say(say, 'Saving');
    var q = mine
      ? db.from('survey_answers').update({ answers: row.answers, follow_up: row.follow_up }).eq('survey_id', id).eq('user_id', me.id).select('answers, follow_up, updated_at').single()
      : db.from('survey_answers').insert(row).select('answers, follow_up, updated_at').single();
    q.then(function (r) {
      btn.disabled = false;
      if (r.error) return U.say(say, 'Not saved: ' + window.UI.problem(r.error), 'problem');
      var first = !mine;
      mine = r.data;
      draw();
      U.say($('[data-say]'), first ? 'Sent' : 'Saved');
    }, function (x) { btn.disabled = false; U.say(say, 'Not saved: ' + said(x), 'problem'); });
  });
  var retry = root.querySelector('[data-retry]');
  if (retry) retry.addEventListener('click', load);
  load();
})();
