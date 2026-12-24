// The signed-in home page (research/notes/signed-in-experience-notes.md).
// The page's head marks <html data-member> when this browser holds a
// session; only then does this load the hub's scripts and draw the
// person's own home. Without a session that still works, the pitch
// comes back. Words by Claude, awaiting Ben's review.
(function () {
  var html = document.documentElement;
  var root = document.querySelector('[data-member-home]');
  if (!root || !html.hasAttribute('data-member')) return;

  var SCRIPTS = [
    'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.2/dist/umd/supabase.min.js',
    '/assets/hub-config.js?v=20261202b',
    '/assets/teach-lib.js?v=20261208e',
    '/assets/path-lib.js',
    '/assets/home-lib.js?v=20261128a',
    '/assets/cohort-lib.js?v=20261208b',
    '/assets/exchange-lib.js?v=20261022a',
    '/assets/moment-feedback-lib.js?v=20261204m2'
  ];
  function loadAll(list) {
    return new Promise(function (resolve, reject) {
      var left = list.length;
      list.forEach(function (src) {
        var s = document.createElement('script');
        s.src = src;
        s.async = false;
        s.onload = function () { if (--left === 0) resolve(); };
        s.onerror = function () { reject(new Error('a part of the page did not load (' + src.split('?')[0] + ')')); };
        document.body.appendChild(s);
      });
    });
  }

  function $(sel) { return root.querySelector(sel); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function link(href, text, cls) { var a = el('a', cls || null, text); a.href = href; return a; }
  function said(e) { return e && e.message ? e.message : String(e || 'no details'); }
  function status(text) {
    $('[data-home-status]').textContent = text || ''; $('[data-home-status]').hidden = !text;
    var sk = $('[data-home-skeleton]'); if (sk) sk.hidden = true;
  }
  function section(key) { return root.querySelector('[data-home="' + key + '"]'); }
  function pub() { html.removeAttribute('data-member'); }
  function safeUrl(u) { return /^https:\/\//.test(u || '') ? u : null; }

  // A row: what it is, a line about it, and its actions on the right.
  function row(title, line, actions, cls) {
    var li = el('li', 'home-row' + (cls ? ' ' + cls : ''));
    var text = el('div', 'home-row-text');
    if (title) text.appendChild(title.nodeType ? title : el('p', 'home-row-title', title));
    if (line) text.appendChild(line.nodeType ? line : el('p', 'home-row-line', line));
    li.appendChild(text);
    if (actions && actions.length) {
      var a = el('div', 'actions');
      actions.forEach(function (x) { a.appendChild(x); });
      li.appendChild(a);
    }
    return li;
  }
  function empty(text, actions) {
    var box = el('div', 'home-empty');
    box.appendChild(el('p', null, text));
    if (actions && actions.length) {
      var a = el('div', 'actions');
      actions.forEach(function (x) { a.appendChild(x); });
      box.appendChild(a);
    }
    return box;
  }

  var SEEN_KEY = 'hs-home-seen';
  function lastSeen() {
    try { return localStorage.getItem(SEEN_KEY); } catch (e) { return null; }
  }
  function markSeen() {
    try { localStorage.setItem(SEEN_KEY, new Date().toISOString()); } catch (e) {}
  }

  var COHORT = 'id, slug, title, starts_on, weeks, schedule, status, session_weekday, session_time, session_minutes, time_zone';

  function start() {
    var H = window.HomeLib, T = window.TeachLib, P = window.PathLib;
    var db = window.HUB.client ? window.HUB.client() : window.supabase.createClient(window.HUB.url, window.HUB.key);
    return db.auth.getSession().then(function (s) {
      var session = s.data && s.data.session;
      if (!session) return pub();
      var me = session.user;
      var since = lastSeen() || new Date(Date.now() - 14 * 864e5).toISOString();
      var now = new Date();
      var zone = Intl.DateTimeFormat().resolvedOptions().timeZone;

      return Promise.all([
        db.from('profiles').select('github_login, display_name, avatar_url').eq('id', me.id).maybeSingle(),
        db.from('enrollments').select('role, status, app_name, app_repo, app_url, app_public, cohorts(' + COHORT + ')').eq('user_id', me.id).neq('status', 'left'),
        db.from('cohort_teachers').select('cohorts(' + COHORT + ')').eq('user_id', me.id),
        db.from('teachers').select('*').eq('user_id', me.id).maybeSingle(),
        db.from('builder_apps').select('app_repo, app_name, app_url, public').eq('user_id', me.id).maybeSingle(),
        db.from('stage_marks').select('stage, updated_at').eq('user_id', me.id),
        db.from('teacher_notes').select('created_at').eq('student_id', me.id),
        db.from('shares').select('cohort_id, feedback(author_id, created_at)').eq('user_id', me.id),
        db.from('cohorts').select(COHORT).eq('status', 'open').order('starts_on'),
        db.rpc('my_open_items')
      ]).then(function (res) {
        var bad = res.filter(function (r) { return r.error; })[0];
        if (bad) throw bad.error;
        var profile = res[0].data || {};
        var teacher = res[3].data;

        // Every cohort this person is in or teaches, once each.
        var cohorts = [], byId = {};
        res[2].data.forEach(function (x) {
          if (x.cohorts && !byId[x.cohorts.id]) { byId[x.cohorts.id] = Object.assign({}, x.cohorts, { myRole: 'teacher' }); cohorts.push(byId[x.cohorts.id]); }
        });
        res[1].data.forEach(function (x) {
          if (x.cohorts && !byId[x.cohorts.id]) { byId[x.cohorts.id] = Object.assign({}, x.cohorts, { myRole: x.role, enrollment: x }); cohorts.push(byId[x.cohorts.id]); }
        });
        var ids = cohorts.map(function (c) { return c.id; });
        var taught = cohorts.filter(function (c) { return c.myRole === 'teacher'; }).map(function (c) { return c.id; });

        var feedbackNew = 0, feedbackCohort = null;
        res[7].data.forEach(function (sh) {
          (sh.feedback || []).forEach(function (f) {
            if (f.author_id !== me.id && f.created_at > since) { feedbackNew++; feedbackCohort = sh.cohort_id; }
          });
        });

        var polls = [];
        try {
          for (var i = 0; i < localStorage.length; i++) polls.push(localStorage.key(i));
        } catch (e) { polls = []; }
        var answered = H.answeredPolls(polls);

        return Promise.all([
          ids.length ? db.from('sessions').select('cohort_id, number, starts_at, meet_url, mode').in('cohort_id', ids) : { data: [] },
          teacher ? db.from('time_polls').select('id, title, open, created_at, time_poll_answers(count)').order('created_at', { ascending: false }) : { data: [] },
          taught.length ? db.from('shares').select('cohort_id, kind, created_at, feedback(author_id)').in('cohort_id', taught).in('kind', ['for-feedback', 'question']) : { data: [] },
          taught.length ? db.from('cohort_teachers').select('cohort_id, user_id').in('cohort_id', taught) : { data: [] },
          teacher && teacher.can_approve ? db.from('teacher_requests').select('state, created_at').eq('state', 'waiting') : { data: [] },
          fetch('https://raw.githubusercontent.com/humanshaped/directory/main/directory.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : { apps: [] }; }).catch(function () { return { apps: [] }; }),
          Promise.all(answered.map(function (t) {
            return db.rpc('time_poll', { t: t }).then(function (r) { return r.data ? { token: t, title: r.data.title, open: r.data.open } : null; }, function () { return null; });
          })),
          // For getting ready before a first session, read on its own so the
          // home works before the database has addon_opens.
          db.from('addon_opens').select('first_at').eq('user_id', me.id).maybeSingle().then(function (r) { return r; }, function () { return { error: true }; }),
          // Replies to this leader's feedback, unread; read on their own, so the
          // home works before the database has my_unread_replies.
          taught.length ? db.rpc('my_unread_replies').then(function (r) { return r.error ? [] : r.data || []; }, function () { return []; }) : []
        ]).then(function (more) {
          var sessions = (more[0].data || []);
          cohorts.forEach(function (c) { c.now = H.cohortNow(c, sessions.filter(function (s) { return s.cohort_id === c.id; }), now); });
          var teachersBy = {};
          (more[3].data || []).forEach(function (t) { (teachersBy[t.cohort_id] = teachersBy[t.cohort_id] || []).push(t.user_id); });
          var model = {
            me: me, profile: profile, teacher: teacher, cohorts: cohorts, now: now, zone: zone,
            open: res[8].data.filter(function (c) { return !byId[c.id]; }),
            comingUp: H.comingUp(cohorts.filter(function (c) { return c.status !== 'draft'; }), now),
            builderApp: res[4].data,
            lastMark: H.lastStage(res[5].data),
            myPolls: more[1].data || [],
            answeredPolls: more[6].filter(Boolean),
            listedApps: H.appsBuiltBy(more[5].apps, profile.github_login)
          };
          var feedbackCohortSlug = feedbackCohort && byId[feedbackCohort] ? byId[feedbackCohort].slug : null;
          model.waiting = H.waiting({
            requests: (more[4].data || []).length,
            feedback: T ? T.waitingForFeedback(more[2].data || [], teachersBy).length : 0,
            notes: H.newerThan(res[6].data, 'created_at', since),
            answers: feedbackNew,
            answersHref: feedbackCohortSlug ? '/cohort/?c=' + encodeURIComponent(feedbackCohortSlug) : '/account/'
          });
          // What is open for this person, in the words their reminders use.
          var L = window.ReminderLib, open = res[res.length - 1].data || [];
          var scheduleOf = {};
          cohorts.forEach(function (c) { scheduleOf[c.slug] = c.schedule; });
          var ML = window.MomentFeedbackLib, C = window.CohortLib;
          if (ML) model.waiting = more[8].map(function (r) { var w = ML.waitingRow(r, C && C.sessionName); w.action = 'Read it'; return w; }).concat(model.waiting);
          if (L) model.waiting = L.sorted(open).map(function (i) { var l = L.line(Object.assign({ schedule: scheduleOf[i.slug] }, i)); return l && { title: l.text, href: l.href, aside: i.kind === 'undated' ? { kind: i.kind, ref: i.token } : null }; }).filter(Boolean).concat(model.waiting);
          model.waiting = readiness(cohorts, sessions, more[7], now).concat(model.waiting);
          model.polls = model.myPolls.concat(model.answeredPolls);
          draw(model, H, P);
          markSeen();
        });
      });
    });
  }

  // Getting ready before a first session (COHORT-DESIGN.md, rule 7). The
  // reminders above already carry the GitHub invitation and the app, so the
  // home adds only the step they do not: the add-on, once for the person,
  // while any cohort they are learning in has not had its first session end.
  function readiness(cohorts, sessions, opened, now) {
    var C = window.CohortLib;
    if (!C || !opened || opened.error || opened.data) return [];
    var due = cohorts.some(function (c) {
      return c.enrollment && c.myRole !== 'teacher' && c.status !== 'draft'
        && C.readinessWindow(c, sessions.filter(function (s) { return s.cohort_id === c.id; }), now).open;
    });
    return due ? [{ title: 'Add Human Shaped to Google Meet', href: '/meet/before/' }] : [];
  }

  function draw(m, H, P) {
    var shown = H.sections(m);
    root.querySelectorAll('[data-home]').forEach(function (s) { s.hidden = shown.indexOf(s.getAttribute('data-home')) < 0; });
    drawNext(m, H);
    drawWaiting(m);
    drawLearning(m, H);
    drawLeading(m, H);
    drawWork(m, P);
    status('');
  }
  var U = function () { return window.UI; };
  function day(iso) { return new Date(iso.length === 10 ? iso + 'T12:00:00' : iso).toLocaleDateString(undefined, { month: 'long', day: 'numeric' }); }

  // ---- coming up: a session on now, or one in the next eight days ----
  function drawNext(m, H) {
    var box = $('[data-home-next]');
    box.replaceChildren();
    var list = U().rows();
    m.comingUp.forEach(function (u) {
      var c = u.cohort, slug = encodeURIComponent(c.slug);
      var acts = [];
      var meet = u.session.mode === 'own' ? null : safeUrl(u.session.meet_url);
      // One button: the call while it is on, the session's page until then.
      if (u.live && meet) acts.push(link(meet, 'Join the call', 'btn-primary'));
      else acts.push(link('/session/?c=' + slug + '&s=' + Number(u.session.number), 'Open the session', u.live ? 'btn-primary' : 'btn-secondary small'));
      list.appendChild(U().row({
        title: c.title + ', ' + (c.schedule === 'custom' ? 'session ' + u.session.number : Number(u.session.number) === 0 ? 'prep session' : 'week ' + u.session.number), href: '/cohort/?c=' + slug,
        meta: u.live ? null : H.whenText(u.session.starts_at, m.now, m.zone),
        status: u.live ? U().status('session', 'live') : null, actions: acts
      }));
    });
    box.appendChild(list);
  }

  // ---- waiting for you: a row per kind, with its count ------------------
  function drawWaiting(m) {
    var box = $('[data-home-waiting]');
    box.replaceChildren();
    var list = U().rows();
    m.waiting.forEach(function (w) {
      // One row per reply: who and on what, with its own way in.
      if (w.action) { list.appendChild(U().row({ title: w.title, meta: w.meta, actions: [link(w.href, w.action, 'btn-secondary small')] })); return; }
      var li = U().row({ title: w.title, href: w.href, status: U().count(w.count, w.noun) });
      if (w.aside) li.querySelector('.ui-row-side').appendChild(asideButton(w, li, list));
      list.appendChild(li);
    });
    box.appendChild(list);
  }

  // Set a row aside, with a line to take it back for a few seconds.
  function asideButton(w, li, list) {
    var b = el('button', 'btn-secondary small', 'Set aside');
    b.type = 'button';
    b.style.minHeight = '44px';
    b.addEventListener('click', function () {
      b.disabled = true;
      var db = window.HUB.client ? window.HUB.client() : window.supabase.createClient(window.HUB.url, window.HUB.key);
      db.rpc('set_aside_item', { kind: w.aside.kind, ref: w.aside.ref }).then(function (r) {
        if (r.error) { b.disabled = false; status(said(r.error)); return; }
        var note = el('li', 'ui-row');
        note.setAttribute('role', 'status');
        var undo = el('button', 'btn-secondary small', 'Undo');
        undo.type = 'button';
        undo.style.minHeight = '44px';
        var timer = setTimeout(function () { note.remove(); }, 8000);
        undo.addEventListener('click', function () {
          clearTimeout(timer);
          undo.disabled = true;
          db.rpc('bring_back_item', { kind: w.aside.kind, ref: w.aside.ref }).then(function (u) {
            if (u.error) { undo.disabled = false; status(said(u.error)); return; }
            note.replaceWith(li);
            b.disabled = false;
          });
        });
        note.appendChild(el('span', 'ui-row-title', 'Set aside.'));
        note.appendChild(undo);
        li.replaceWith(note);
      });
    });
    return b;
  }

  // ---- learning and leading: a row per cohort, by what is happening -----
  function rank(c) { return { live: 0, between: 1, before: 2, draft: 3, unscheduled: 4, over: 5, finished: 6 }[c.now.kind]; }
  function cohortRows(list, H, leading) {
    var rows = U().rows();
    list.slice().sort(function (a, b) { return rank(a) - rank(b); }).forEach(function (c) {
      var st = H.cohortState(c, c.now), slug = encodeURIComponent(c.slug);
      rows.appendChild(U().row({
        title: c.title, href: '/cohort/?c=' + slug,
        meta: st.meta, detail: c.myRole === 'mentor' ? U().tag('Returning') : null, status: U().status(st.thing, st.state)
      }));
    });
    return rows;
  }
  function drawLearning(m, H) {
    var box = $('[data-home-learning]');
    box.replaceChildren();
    var mine = m.cohorts.filter(function (c) { return c.myRole !== 'teacher'; });
    if (mine.length) box.appendChild(cohortRows(mine, H, false));
    if (mine.some(function (c) { return c.status !== 'finished'; })) return;
    if (m.open.length) {
      box.appendChild(el('h3', 'home-sub', 'Open to join'));
      var open = U().rows();
      m.open.forEach(function (c) {
        open.appendChild(U().row({ title: c.title, meta: c.starts_on ? 'Starts ' + day(c.starts_on) : 'Dates not set', status: U().status('cohort', 'open'),
          actions: [link('/account/?join=' + encodeURIComponent(c.slug), 'Join', 'btn-secondary small')] }));
      });
      box.appendChild(open);
    } else if (!mine.length) box.appendChild(U().empty('Not in a cohort yet', link('/cohorts/', 'See the cohorts', 'btn-secondary')));
  }
  function drawLeading(m, H) {
    var box = $('[data-home-leading]');
    box.replaceChildren();
    if (!m.teacher) { box.appendChild(U().empty('Not leading a cohort', link('/teach/#ask', 'Ask to lead', 'btn-secondary'))); return; }
    var mine = m.cohorts.filter(function (c) { return c.myRole === 'teacher'; });
    var plan = link('/teach/new/', 'Plan a cohort', 'btn-secondary');
    if (!mine.length) { box.appendChild(U().empty('No cohorts yet', plan)); return; }
    box.appendChild(cohortRows(mine, H, true));
    box.appendChild(el('div', 'actions')).appendChild(plan);
  }

  // ---- your work: your app, and the stage you marked last ---------------
  function drawWork(m, P) {
    var box = $('[data-home-work]');
    box.replaceChildren();
    var list = U().rows();
    m.cohorts.forEach(function (c) {
      var e = c.enrollment;
      if (!e || !e.app_repo) return;
      list.appendChild(U().row({ title: e.app_name || e.app_repo, href: '/cohort/?c=' + encodeURIComponent(c.slug) + '&t=mine', meta: c.title, visibility: U().visibility(e.app_public ? 'public' : 'cohort') }));
    });
    var b = m.builderApp;
    if (b) list.appendChild(U().row({ title: b.app_name || b.app_repo, href: '/apps/mine/', visibility: U().visibility(b.public ? 'public' : 'me') }));
    (m.listedApps || []).forEach(function (a) {
      if (b && b.app_repo.toLowerCase() === a.repo.toLowerCase()) return;
      list.appendChild(U().row({ title: a.name, href: '/apps/app/?r=' + encodeURIComponent(a.repo), meta: 'On the apps page', visibility: U().visibility('public') }));
    });
    if (list.children.length) box.appendChild(list);
    if (!list.querySelector('a[href="/apps/mine/"]') && !(m.listedApps || []).length && !m.cohorts.some(function (c) { return c.enrollment && c.enrollment.app_repo; })) box.appendChild(U().empty('No app yet', link('/apps/mine/', 'Add your app', 'btn-secondary')));
  }

  loadAll(SCRIPTS).then(start).catch(function (e) {
    status('');
    var box = $('[data-home-status]');
    box.hidden = false;
    if (window.UI) window.UI.gate(box, 'error', { retry: function () { location.reload(); }, error: said(e) });
    else box.textContent = 'This could not load';
  });
})();
