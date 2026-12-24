// Making a poll of weekly times (/teach/times/new/; migration
// 20261009010000). Once it is made, the teacher lands on its own page.
(function () {
  var root = document.querySelector('[data-teach-times-new]');
  if (!root || !window.supabase || !window.HUB || !window.TimesLib || !window.TimesGrid || !window.TeachTimesPage) return;
  var T = window.TimesLib, G = window.TimesGrid, P = window.TeachTimesPage, el = P.el;
  var form = root.querySelector('[data-poll-form]');
  var db = null, zone = G.myZone();
  // A poll for one session (migration 20261218010000): /teach/times/new/?s=<session id>.
  var sessionId = new URLSearchParams(location.search).get('s');
  var session = null;
  var PARTS_KEY = 'hs-poll-parts';

  function isoDay(d) { return d.toISOString().slice(0, 10); }
  function drawDates() {
    var first = form.elements.first_day.value, box = root.querySelector('[data-date-list]');
    box.replaceChildren();
    if (!first) return;
    T.offerDates(first, 14).forEach(function (d) {
      var when = new Date(d + 'T12:00:00Z'), weekday = when.getUTCDay();
      var label = el('label', 'check'), tick = el('input');
      tick.type = 'checkbox'; tick.name = 'dates'; tick.value = d; tick.checked = weekday >= 1 && weekday <= 5;
      label.appendChild(tick);
      label.appendChild(document.createTextNode(' ' + when.toLocaleDateString(undefined, { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' })));
      box.appendChild(label);
    });
  }
  function startSessionMode(client, me) {
    return db.from('sessions').select('id, number, title, cohort_id, starts_at, cohorts(id, title, time_zone, session_minutes, schedule)').eq('id', sessionId).maybeSingle().then(function (r) {
      if (r.error || !r.data || !r.data.cohorts) { root.querySelector('[data-form-error]').textContent = 'That session could not be found.'; return; }
      session = r.data;
      root.querySelectorAll('[data-weekly-only]').forEach(function (n) { n.hidden = true; });
      root.querySelectorAll('[data-session-only]').forEach(function (n) { n.hidden = false; });
      document.querySelector('[data-new-title]').textContent = 'Poll for Session ' + session.number;
      var f = form.elements;
      f.title.value = 'Session ' + session.number + (session.title && !/^Session \d+$/.test(session.title) ? ': ' + session.title : '');
      f.time_zone.value = session.cohorts.time_zone || zone;
      f.session_minutes.value = session.cohorts.session_minutes || 60;
      var start = new Date(Date.now() + 86400000);
      f.first_day.value = isoDay(start);
      drawDates();
      var usual = [];
      try { usual = JSON.parse(localStorage.getItem(PARTS_KEY) || '[]'); } catch (e) { usual = []; }
      if (!usual.length) usual = ['evening'];
      form.querySelectorAll('input[name="parts"]').forEach(function (c) { c.checked = usual.indexOf(c.value) >= 0; });
    });
  }

  P.start(root, function (client, me, myName) {
    db = client;
    G.fillZones(form.elements.time_zone, zone);
    if (!form.elements.host_name.value) form.elements.host_name.value = myName;
    if (sessionId) return startSessionMode();
    return db.from('cohort_teachers').select('cohorts(id, title, status, starts_on, time_zone)').eq('user_id', me.id).then(function (r) {
      if (r.error) return;
      var list = r.data.map(function (x) { return x.cohorts; }).filter(function (c) { return c && c.status !== 'finished'; });
      var sel = form.elements.cohort_id;
      list.forEach(function (c) { var o = el('option', null, c.title); o.value = c.id; o.dataset.starts = c.starts_on || ''; o.dataset.zone = c.time_zone || ''; sel.appendChild(o); });
      root.querySelector('[data-cohort-field]').hidden = !list.length;
    });
  });

  form.elements.first_day.addEventListener('change', drawDates);
  form.elements.cohort_id.addEventListener('change', function (e) {
    var o = e.target.selectedOptions[0];
    if (o && o.dataset.starts && !form.elements.starts_on.value) form.elements.starts_on.value = o.dataset.starts;
    if (o && o.dataset.zone) form.elements.time_zone.value = o.dataset.zone;
  });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var f = form.elements;
    var picked = function (name) { return Array.prototype.filter.call(form.querySelectorAll('input[name="' + name + '"]'), function (c) { return c.checked; }).map(function (c) { return c.value; }); };
    var checked = session ? T.checkSessionPoll({
      title: f.title.value, host_name: f.host_name.value, note: f.note.value, cohort_id: session.cohort_id, session_id: session.id,
      starts_on: picked('dates').sort()[0] || f.first_day.value, dates: picked('dates'), parts: picked('parts'), step: f.step.value,
      time_zone: f.time_zone.value, session_minutes: f.session_minutes.value
    }) : T.checkPoll({
      title: f.title.value, host_name: f.host_name.value, note: f.note.value, cohort_id: f.cohort_id.value,
      days: Array.prototype.filter.call(form.querySelectorAll('input[name="days"]'), function (c) { return c.checked; }).map(function (c) { return c.value; }),
      parts: Array.prototype.filter.call(form.querySelectorAll('input[name="parts"]'), function (c) { return c.checked; }).map(function (c) { return c.value; }),
      step: f.step.value, time_zone: f.time_zone.value,
      session_minutes: f.session_minutes.value, starts_on: f.starts_on.value
    });
    var err = root.querySelector('[data-form-error]');
    if (checked.error) {
      err.textContent = '';
      var bad = !f.title.value.trim() ? [f.title, 'Enter what people will see']
        : /first day/.test(checked.error) ? [f.first_day, checked.error]
        : /one day/.test(checked.error) ? [form.querySelector('input[name="' + (session ? 'dates' : 'days') + '"]'), checked.error]
        : /part of the day/.test(checked.error) ? [form.querySelector('input[name="parts"]'), checked.error]
        : /time zone/.test(checked.error) ? [f.time_zone, checked.error] : null;
      if (bad && bad[0]) window.UI.fieldError(bad[0], bad[1].replace(/\.$/, '')); else err.textContent = checked.error;
      return;
    }
    if (session) { try { localStorage.setItem(PARTS_KEY, JSON.stringify(picked('parts'))); } catch (x) { /* the form still works */ } }
    err.textContent = 'Saving…';
    var btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    G.within(db.from('time_polls').insert(checked.row).select('id').single(), db).then(function (r) {
      if (r.error) { err.textContent = 'The poll was not made: ' + window.UI.problem(r.error); btn.disabled = false; return; }
      location.assign('/teach/times/poll/?p=' + r.data.id);
    }).catch(function (e) {
      err.textContent = 'The poll may not have been made: ' + P.said(e) + '. Your answers are still in the form. If it appears in your polls, it was saved.';
      btn.disabled = false;
    });
  });
})();
