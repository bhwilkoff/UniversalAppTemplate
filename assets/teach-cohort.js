// A leader's tools for one cohort, inside the cohort's own page
// (/cohort/?c=; PAGES.md, "One cohort, one page, six sections"). cohort.js
// opens them through TeachCohort.open when the person leads the cohort.
// Every rule about who may do what is enforced by the database; this page
// only asks for it.
(function () {
  var root = document.querySelector('[data-cohort-page]');
  if (!root || !window.supabase || !window.HUB || !window.TeachLib || !window.TeachPage) return;
  var P = window.TeachPage, el = P.el;
  var lib = window.TeachLib;
  var db = null, me = null;
  var current = null;
  var currentGroups = [];
  // What each person may do in the repository, and what GitHub holds
  // for them now (migration 20261022020000).
  var accessBy = {}, chosenBy = {}, leaderIds = [];
  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  function $(sel) { return root.querySelector(sel); }
  function say(sel, text) { var n = $(sel); if (n) { n.textContent = text || ''; if (n.hasAttribute('data-leader-only')) n.hidden = !text; } }
  function whenText(iso, tz) {
    return new Date(iso).toLocaleString(undefined, { timeZone: tz, weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
  }
  function statusText(s) {
    return { draft: 'Draft, visible only to you', open: 'Open for people to join', running: 'Running', finished: 'Finished' }[s] || s;
  }

  // ---- one cohort ---------------------------------------------------
  // ---- the page's own parts (DESIGN-KIT.md) --------------------------
  var U = window.UI, tabsCtl = null;
  // The leader's old section names, now sections of the cohort's page.
  var MOVED = { setup: 'week', followup: 'people', groups: 'people', apps: 'people', credentials: 'people' };
  function tab(k) { return MOVED[k] || k; }
  var failed = function () {};
  var reloadPage = function () { openCohort(current.id); };
  // A session named inside a sentence: "the prep session", "week 2", or
  // "session 3" in a cohort on its own schedule.
  function sessionPhrase(n) {
    if (current && current.schedule === 'custom') return 'session ' + Number(n);
    return Number(n) === 0 ? 'the prep session' : 'week ' + n;
  }
  // A learner's fact beside their name: an icon and the words, no box.
  function fact(yes, words) {
    var f = el('span', 'person-fact' + (yes ? ' is-yes' : ''));
    f.appendChild(U.icon(yes ? 'check-circle' : 'circle-dashed'));
    f.appendChild(document.createTextNode(words));
    return f;
  }

  function drawFacts(c, sessions, people) {
    var when = c.session_weekday != null && c.session_time ? lib.scheduleText(c, Intl.DateTimeFormat().resolvedOptions().timeZone).replace(/\.$/, '').replace(/, for \d+ minutes/, '') : null;
    var here = people.filter(function (p) { return p.status !== 'left'; }).length;
    $('[data-detail-facts]').replaceChildren(U.facts([
      ['Status', U.status('cohort', c.status)],
      ['Meets', when || 'Not set'],
      ['Length', c.session_minutes + ' minutes'],
      ['First session', sessions && sessions.length && sessions[0].starts_at ? new Date(sessions[0].starts_at).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) : 'Not set'],
      c.schedule === 'custom' ? ['Sessions', String(sessions ? sessions.length : 0)] : ['Weeks', String(c.weeks)],
      ['People', c.capacity ? here + ' of ' + c.capacity : String(here)]
    ]));
  }
  // Opening a cohort, from the toolbar or the setup step. The result is
  // said beside whatever was pressed.
  var justOpened = null;
  function openIt(btn, id, report) {
    btn.disabled = true;
    db.from('cohorts').update({ status: 'open' }).eq('id', id).select('id').then(function (r) {
      if (r.error) { btn.disabled = false; return report('Not opened: ' + window.UI.problem(r.error)); }
      justOpened = id;
      openCohort(id);
    });
  }
  // The one next step for where the cohort stands, then the other views.
  function drawOverview(c, sessions) {
    var bar = $('[data-overview-toolbar]');
    bar.replaceChildren();
    if (c.status === 'draft') {
      var open = U.button('Open the cohort', 'btn-primary', function () {
        openIt(open, c.id, function (t) { say('[data-detail-message]', t); });
      });
      open.setAttribute('data-open-cohort', '');
      bar.appendChild(open);
    }
    bar.hidden = !bar.children.length;
    // Once made, the button matches the dates to a changed schedule and
    // fills in any plan still missing; it never overwrites a plan.
    var make = $('[data-make-sessions]');
    if (c.schedule === 'custom') {
      make.textContent = 'Add a session';
      make.className = sessions.length ? 'btn-secondary' : 'btn-primary';
    } else {
      make.textContent = sessions.length ? 'Match the dates to the schedule' : 'Make the sessions';
      make.className = sessions.length ? 'btn-secondary' : 'btn-primary';
    }
    needs.draw();
  }
  // What needs the teacher, each a row with a count and a way there.
  var needs = (function () {
    var items = {};
    function draw() {
      var box = $('[data-needs]');
      if (!box) return;
      box.replaceChildren();
      var keys = Object.keys(items).filter(function (k) { return items[k]; });
      // Nothing waiting is no section at all (COHORT-DESIGN.md, rule 1).
      var section = $('[data-needs-section]');
      if (section) section.hidden = !keys.length;
      keys.forEach(function (k) {
        var n = items[k];
        var go = U.link(n.action, n.href || (tabsCtl ? tabsCtl.link(tab(n.tab)) : '#'), 'btn-secondary small');
        if (n.href) { go.removeAttribute('target'); go.removeAttribute('rel'); }
        else go.addEventListener('click', function (e) { if (tabsCtl) { e.preventDefault(); tabsCtl.go(tab(n.tab)); } });
        box.appendChild(U.row({ title: n.text, status: U.count(n.count, n.count + ' to see'), actions: [go] }));
      });
    }
    return { set: function (k, v) { items[k] = v; draw(); }, draw: draw };
  })();

  function openCohort(id) {
    Promise.all([
      db.from('cohorts').select('*').eq('id', id).single(),
      db.from('sessions').select('*').eq('cohort_id', id).order('number'),
      db.from('enrollments').select('user_id, role, status, app_name, app_repo, app_url, app_public, profiles(github_login, display_name)').eq('cohort_id', id),
      // Every column, so a group's Meet link (meet_url) comes along once
      // the database has it, and the page works the same before then.
      db.from('groups').select('*, group_members(user_id)').is('ended_at', null).eq('cohort_id', id).order('name'),
      db.from('github_access').select('state').eq('cohort_id', id).eq('user_id', me.id).maybeSingle(),
      db.from('credentials').select('*').eq('cohort_id', id),
      db.from('github_access').select('*').eq('cohort_id', id),
      db.from('repo_roles').select('user_id, role').eq('cohort_id', id),
      db.from('cohort_teachers').select('user_id').eq('cohort_id', id)
    ]).then(function (res) {
      var bad = res.slice(0, 5).filter(function (r) { return r.error; })[0];
      if (bad) return failed('Your leader’s tools could not be loaded: ' + window.UI.problem(bad.error));
      current = res[0].data;
      document.title = current.title + ' | Human Shaped';
      $('[data-edit]').href = '/teach/cohort/edit/?c=' + current.id;
      currentGroups = res[3].data;
      accessBy = {}; chosenBy = {};
      (res[6].data || []).forEach(function (a) { accessBy[a.user_id] = a; });
      (res[7].data || []).forEach(function (r) { chosenBy[r.user_id] = r.role; });
      leaderIds = (res[8].data || []).map(function (t) { return t.user_id; });
      var c = current;
      drawFacts(c, res[1].data, res[2].data);
      drawOverview(c, res[1].data);
      say('[data-detail-message]', '');
      if (window.QuestionBank) window.QuestionBank.mount($('[data-question-bank]'), { db: db, cohort: c });
      drawLesson(c, res[1].data);
      drawRoster(res[2].data, res[3].data);
      drawTeachers();
      loadSubmissions(res[2].data, res[1].data);
      drawGroups(res[3].data, res[2].data);
      drawCohortSetup(res[1].data, res[4].data, null);
      drawReadiness(res[2].data, res[1].data, res[6].error ? undefined : accessBy);
      // On its own, so the page works the same before the database has
      // setup_requests (migration 20261004000000).
      var setupSessions = res[1].data, setupAccess = res[4].data;
      db.from('setup_requests').select('state, detail, created_at').eq('cohort_id', id).order('created_at', { ascending: false }).limit(1).maybeSingle().then(function (q) {
        if (!q.error && q.data && current && current.id === id) drawCohortSetup(setupSessions, setupAccess, q.data);
      });
      loadSince(res[1].data, res[2].data);
      drawCredentials(res[2].data, res[5]);
      // The person who made the cohort, or an admin (the database decides).
      var mayDelete = !!window.DeleteFlow && ((me && c.created_by === me.id) || !!(teacherRow && teacherRow.can_admin));
      $('[data-danger]').hidden = !mayDelete;
      // Who can join, the invitation link, and a suggested account.
      var joinBox = $('[data-join-body]');
      if (joinBox && window.TeachInvite) window.TeachInvite.mount(joinBox, { db: db, cohort: current });
      var what = c.status === 'draft' ? 'Delete this draft' : 'Delete this cohort';
      $('[data-delete-cohort]').textContent = what;
      $('#danger-title').textContent = what;
    });
  }

  // Before the first session: the steps a teacher's cohort needs, each
  // checked off by what the hub can see (TeachLib.cohortSetupSteps). The
  // card goes away once every step is done.
  function drawCohortSetup(sessions, access, meetRequest) {
    // A cohort of your own that people join by its link has its own path
    // (GOOGLE-COHORT-DESIGN.md, B4), which needs who has joined and its polls.
    if (!(current.schedule === 'custom' && current.listed === false)) return paintSetup(sessions, access, meetRequest, null);
    var id = current.id;
    Promise.all([
      db.from('enrollments').select('user_id', { count: 'exact', head: true }).eq('cohort_id', id).neq('status', 'left'),
      db.from('time_polls').select('id, token, session_id, open, time_poll_answers(host)').eq('cohort_id', id).eq('kind', 'dates')
    ]).then(function (res) {
      if (!current || current.id !== id) return;
      var polls = (res[1].data || []).map(function (p) {
        return { id: p.id, token: p.token, session_id: p.session_id, open: p.open, answered: (p.time_poll_answers || []).filter(function (a) { return !a.host; }).length };
      });
      paintSetup(sessions, access, meetRequest, { joined: res[0].count || 0, polls: polls });
    });
  }
  function paintSetup(sessions, access, meetRequest, more) {
    var steps = lib.cohortSetupSteps(current, sessions, access, meetRequest, more);
    var calBox = $('[data-leader-calendar]');
    if (calBox && window.LeaderCalendar) window.LeaderCalendar.mount(calBox, { db: db, cohort: current, me: me && me.id, after: function () { openCohort(current.id); } });
    var allDone = steps.every(function (x) { return x.done || x.optional; });
    $('[data-cohort-setup]').hidden = allDone;
    $('[data-setup-done]').replaceChildren();
    var list = $('[data-cohort-setup-steps]');
    list.replaceChildren();
    // While the checklist offers Open the cohort, the toolbar does not.
    var spare = $('[data-overview-toolbar] [data-open-cohort]');
    if (spare) {
      spare.hidden = !allDone && steps.some(function (x) { return x.key === 'open'; });
      spare.parentNode.hidden = spare.hidden && spare.parentNode.children.length === 1;
    }
    var needed = steps.filter(function (x) { return !x.optional; });
    var count = $('[data-cohort-setup-count]');
    if (count) count.textContent = needed.filter(function (x) { return x.done; }).length + ' of ' + needed.length + ' done';
    steps.forEach(function (x) {
      var li = el('li', x.done ? 'done' : null);
      var target;
      if (x.href) { target = el('a', null, x.label); target.href = x.href; }
      else {
        target = el('button', 'link', x.label); target.type = 'button';
        target.addEventListener('click', function () {
          if (x.action === 'sessions') $('[data-make-sessions]').click();
          else if (x.action === 'provision') provision(target);
          else if (x.action === 'invite') window.TeachInvite.copyLink(db, current, function (t) { say('[data-detail-message]', t); });
          else if (x.action === 'open') openIt(target, current.id, function (t) {
            var said = li.querySelector('.ui-inline-status') || li.appendChild(el('span', 'ui-inline-status'));
            said.setAttribute('role', 'status'); said.textContent = t;
          });
          else if (x.action === 'calendar') { var go = root.querySelector('[data-calendar-go]'); if (go) go.click(); }
          else if (x.action === 'groups') { if (tabsCtl) tabsCtl.go('people'); }
          else location.assign('/teach/cohort/edit/?c=' + current.id);
        });
      }
      // Each step's mark is the task registry's own (DESIGN-KIT.md).
      var mark = U.icon(x.done ? 'check-circle' : 'circle-dashed');
      mark.classList.add('setup-mark');
      li.appendChild(mark);
      li.appendChild(target);
      if (x.optional) li.appendChild(el('span', 'small', ' Optional'));
      if (x.key === 'open' && x.done && justOpened === current.id) {
        var opened = el('span', 'ui-inline-status', ' Opened'); opened.setAttribute('role', 'status'); li.appendChild(opened);
      }
      if (x.note) li.appendChild(el('span', 'small', ' ' + x.note));
      if (more && window.TeachInvite) setupExtras(li, x, more, sessions);
      if (x.done) li.appendChild(el('span', 'visually-hidden', ' (done)'));
      list.appendChild(li);
    });
  }

  // Beside the invitation step, Copy the invitation link and Write to everyone;
  // beside a poll that exists, Write to everyone with its link.
  function setupExtras(li, x, more, sessions) {
    var T = window.TeachInvite, N = window.NoticeLib;
    var say2 = function (t) { say('[data-detail-message]', t); };
    function button(label, run) {
      var b = el('button', 'btn-secondary small', label); b.type = 'button';
      b.addEventListener('click', run);
      li.appendChild(document.createTextNode(' ')); li.appendChild(b);
    }
    if (x.key === 'invite') {
      if (!more.joined) {
        var shown = document.createElement('input');
        shown.readOnly = true; shown.className = 'invite-link'; shown.setAttribute('aria-label', 'The invitation link');
        li.appendChild(document.createTextNode(' ')); li.appendChild(shown);
        db.from('cohort_invites').select('token').eq('cohort_id', current.id).maybeSingle().then(function (r) {
          if (r.data) shown.value = window.AccountChipLib.inviteUrl(location.origin, current.slug, r.data.token);
        });
      }
      button('Copy the invitation link', function () { T.copyLink(db, current, say2); });
      if (more.joined) button('Write to everyone', function () {
        db.from('cohort_invites').select('token').eq('cohort_id', current.id).maybeSingle().then(function (r) {
          var url = r.data ? window.AccountChipLib.inviteUrl(location.origin, current.slug, r.data.token) : location.origin + '/cohorts/';
          T.writeToEveryone(db, current, { subject: current.title, body: N.inviteBody(current.title, url) }, say2);
        });
      });
    }
    if (x.key === 'poll' && x.done && more.joined) {
      var target = sessions.filter(function (s) { return !s.starts_at; }).sort(function (a, b) { return a.number - b.number; })[0];
      var poll = target ? more.polls.filter(function (p) { return p.session_id === target.id && p.open; })[0] : null;
      if (poll) button('Write to everyone', function () {
        T.writeToEveryone(db, current, { subject: 'Session ' + target.number + ': ' + current.title, body: N.pollBody('Session ' + target.number, location.origin + '/times/#' + poll.token) }, say2);
      });
    }
  }

  // Who is ready for the first session, from the same steps each learner
  // sees (CohortLib.readinessFor; COHORT-DESIGN.md, rule 7), so a leader can
  // help before it. Facts the site recorded, never a score. The record of
  // opening the add-on in Meet is read on its own: before the database has
  // addon_opens, nobody is said to lack it.
  function drawReadiness(people, sessions, access) {
    var C = window.CohortLib, box = $('[data-readiness]');
    if (!C || !box) return;
    var w = C.readinessWindow(current, sessions, new Date());
    var ids = people.filter(function (p) { return p.status !== 'left' && (p.role === 'student' || p.role === 'mentor'); }).map(function (p) { return p.user_id; });
    box.hidden = true;
    if (!w.open || !ids.length) return;
    var id = current.id;
    var draw = function (opened) {
      if (!current || current.id !== id) return;
      var r = C.readinessFor(people, current, access, opened);
      var first = w.first;
      say('[data-readiness-title]', !first ? 'Ready for the first session' : current.schedule !== 'custom' && Number(first.number) === 0 ? 'Ready for the prep session' : 'Ready for ' + C.sessionName(first.number, current));
      var line = $('[data-readiness-count]');
      line.replaceChildren();
      if (!r.notReady.length) line.appendChild(U.status('task', 'done'));
      line.appendChild(document.createTextNode((r.notReady.length ? '' : ' ') + r.ready + ' of ' + r.total + ' ready'));
      var list = $('[data-readiness-list]');
      list.replaceChildren();
      r.notReady.forEach(function (p) {
        var chips = el('span', 'person-facts');
        p.facts.forEach(function (f) { chips.appendChild(el('span', 'person-fact', f)); });
        list.appendChild(U.row({ title: p.name, href: tabsCtl ? tabsCtl.link('people') : null, detail: chips }));
      });
      list.hidden = !r.notReady.length;
      box.hidden = false;
    };
    db.from('addon_opens').select('user_id, first_at').in('user_id', ids).then(function (q) {
      if (q.error) return draw(undefined);
      var by = {};
      (q.data || []).forEach(function (o) { by[o.user_id] = o.first_at; });
      draw(by);
    }, function () { draw(undefined); });
  }

  // A teacher who is not Ben sets up a cohort alone (LOOP-PLAN G1). Words
  // by Claude, awaiting Ben's review.
  //
  // The calls: a request for meet@humanshaped.org's script, which makes
  // the weekly event, its Meet link, and the group rooms, and puts the
  // links on each week here. A request holds no email; the script reads
  // the invitation emails when it takes the request.
  function askMeet(button) {
    button.disabled = true;
    db.from('setup_requests').insert({ cohort_id: current.id }).then(function (r) {
      button.disabled = false;
      if (r.error && r.error.code === '23505') return say('[data-detail-message]', 'You have asked already, and meet@ has not finished yet.');
      if (r.error) return say('[data-detail-message]', 'The request could not be made: ' + window.UI.problem(r.error));
      say('[data-detail-message]', 'Asked. Meet links arrive within the hour.');
      openCohort(current.id);
    });
  }

  // The conversation: the hub makes the private repository with
  // Discussions on and the secret team (the cohort-access function), and
  // then adds you to the team, as it does for everyone who opens it.
  function provision(button) {
    var id = current.id;
    button.disabled = true;
    say('[data-detail-message]', 'Making the repository and team on GitHub…');
    db.functions.invoke('cohort-access', { body: { action: 'provision', cohort_id: id } }).then(function (r) {
      if (r.error) {
        var res = r.error.context;
        return (res && res.json ? res.json() : Promise.resolve({})).catch(function () { return {}; }).then(function (body) {
          button.disabled = false;
          say('[data-detail-message]', body.message || 'GitHub did not answer. Try again in a minute.');
        });
      }
      return db.functions.invoke('cohort-access', { body: { action: 'join', cohort_id: id } }).then(function () {
        say('[data-detail-message]', 'The repository ' + r.data.github_repo + ' is ready.');
        reloadPage();
      });
    });
  }

  // The maker (or an admin) deletes a cohort, drafts and running ones alike:
  // the confirm counts what goes, and says it cannot be undone.
  $('[data-delete-cohort]').addEventListener('click', function () {
    var b = this, F = window.DeleteFlow, L = window.DeleteLib;
    b.disabled = true;
    F.ask(db, 'cohort', current.id, current.title).then(function (yes) {
      if (!yes) { b.disabled = false; return; }
      say('[data-detail-message]', 'Deleting');
      return F.run(db, 'cohort', current.id).then(function (r) {
        if (!r.note) return location.assign('/teach/');
        say('[data-detail-message]', 'Deleted. ' + r.note + ' You can archive it on GitHub.');
        setTimeout(function () { location.assign('/teach/'); }, 5000);
      });
    }).catch(function (e) { b.disabled = false; say('[data-detail-message]', 'Not deleted: ' + L.refusal(e)); });
  });

  // A custom cohort's sessions are added one at a time: the next number, and
  // its own page opens to set the title, date, and time.
  function addSession() {
    var b = $('[data-make-sessions]');
    b.disabled = true;
    db.from('sessions').select('number').eq('cohort_id', current.id).order('number', { ascending: false }).limit(1).then(function (r) {
      var n = r.data && r.data.length ? r.data[0].number + 1 : 1;
      return db.from('sessions').insert({ cohort_id: current.id, number: n, title: 'Session ' + n }).select('number').single();
    }).then(function (r) {
      b.disabled = false;
      if (r.error) return say('[data-detail-message]', 'The session could not be added: ' + window.UI.problem(r.error));
      location.assign('/session/?c=' + encodeURIComponent(current.slug) + '&s=' + r.data.number + '&edit=1');
    });
  }
  $('[data-make-sessions]').addEventListener('click', function () {
    if (current.schedule === 'custom') return addSession();
    var rows = lib.sessionRows(current);
    if (!rows) return say('[data-detail-message]', 'Set the day and time first.');
    var cohort = current;
    db.from('sessions').upsert(rows, { onConflict: 'cohort_id,number' }).select('id, number').then(function (r) {
      if (r.error) return say('[data-detail-message]', 'The sessions could not be made: ' + window.UI.problem(r.error));
      var made = rows.length + ' sessions made. Making them again keeps what you wrote.';
      say('[data-detail-message]', made);
      // Each week that has no run of show yet starts from the course's
      // plan (curriculum milestone C6). Words by Claude, awaiting Ben's review.
      var seeding = window.CurriculumSeed && r.data && r.data.length
        ? window.CurriculumSeed.seedAll(db, cohort, r.data).then(function (done) {
            var line = window.CurriculumLib.summary(done);
            if (line) say('[data-detail-message]', made + ' ' + line);
          }).catch(function () {})
        : Promise.resolve();
      seeding.then(function () { reloadPage(); });
    });
  });

  // What a person did around the last session, for following up.
  function loadSince(sessions, people) {
    var last = lib.lastStarted(sessions, new Date());
    var names = {};
    people.forEach(function (p) { names[p.user_id] = personName(p); });
    var nameOf = function (id) { return id === me.id ? 'You' : (names[id] || 'Someone'); };
    loadFacts(sessions, people);
    if (last) loadReach().then(function () { loadFollowups(last, sessions, people, nameOf); });
  }

  // What the site really knows about each learner, and what really waits for
  // the leader. It cannot see who was in a call, so it never says who was not.
  function loadFacts(sessions, people) {
    var C = window.CohortLib, t = C.currentAndNext(sessions, new Date(), current.session_minutes), next = t.next;
    var learners = people.filter(function (p) { return p.status !== 'left' && (p.role === 'student' || p.role === 'mentor'); });
    Promise.all([
      next ? db.from('prep_answers').select('user_id').eq('session_id', next.id) : Promise.resolve({ data: [] }),
      db.from('live_queue').select('user_id').eq('cohort_id', current.id).eq('state', 'shown'),
      db.from('shares').select('id, feedback(id)').eq('cohort_id', current.id)
    ]).then(function (res) {
      var answered = {}, shown = {};
      (res[0].data || []).forEach(function (r) { answered[r.user_id] = true; });
      (res[1].data || []).forEach(function (r) { shown[r.user_id] = true; });
      var hasPrep = next && Array.isArray(next.prep_questions) && next.prep_questions.some(function (q) { return q && q.kind !== 'exchange'; });
      learners.forEach(function (p) {
        var box = $('[data-facts-for="' + p.user_id + '"]');
        if (!box) return;
        box.replaceChildren();
        if (hasPrep) box.appendChild(fact(answered[p.user_id], (answered[p.user_id] ? 'Answered ' : 'Not yet: ') + sessionPhrase(next.number) + ' pre-work'));
        if (shown[p.user_id]) box.appendChild(fact(true, 'Has shown their work'));
      });
      var count = Object.keys(answered).length;
      needs.set('prep', hasPrep && count ? { count: count, text: count + ' of ' + learners.length + ' answered the ' + sessionPhrase(next.number) + ' pre-work', href: C.sessionUrl(current.slug, next.number) + '&t=before', action: 'Read them' } : null);
      var quiet = (res[2].data || []).filter(function (x) { return !(x.feedback || []).length; }).length;
      needs.set('shares', quiet ? { count: quiet, text: quiet === 1 ? 'A share with no feedback yet' : quiet + ' shares with no feedback yet', tab: 'week', action: 'See them' } : null);
    });
  }

  // How each person chose to be reached when they are not on the site
  // (research/notes/reach-notes.md): an address only for someone who said
  // their teachers may email them. Before the hub's database has
  // reach_choices, everyone is reached through notes, as before.
  var R = window.ReachLib;
  var reachBy = {};
  function loadReach() {
    reachBy = {};
    if (!R) return Promise.resolve();
    return db.rpc('reach_for', { c: current.id }).then(function (r) {
      reachBy = r.error ? {} : R.byPerson(r.data);
    }, function () { reachBy = {}; });
  }

  // A link that opens the teacher's own mail to this person, with their
  // draft in it, or null if the person has not allowed email.
  function emailLink(p, draft) {
    var way = reachBy[p.user_id];
    if (!R || !way || !way.mayEmail) return null;
    var href = R.mailtoHref(way.email, R.reachSubject(current.title), draft || '');
    if (!href) return null;
    var a = el('a', 'btn-secondary small', 'Write from your email');
    a.href = href;
    return a;
  }

  // ---- follow-ups ---------------------------------------------------
  // For each student after a session, what they contributed on purpose
  // (FollowupLib.contributions) and a follow-up the teacher writes. The
  // draft lives only in this browser (localStorage) until it is sent, so
  // the database never holds words about a student that the student
  // cannot read. Sending puts it where the student will see it: feedback
  // on their bring-back, or a note in teacher_notes (migration
  // 20261003130000) that only they and the cohort's teachers can read.
  // Nothing here writes a word for the teacher.
  var F = window.FollowupLib;
  var store = null;
  try { store = window.localStorage; } catch (e) { store = null; }

  function loadFollowups(last, sessions, people, nameOf) {
    var box = $('[data-followups]');
    if (!F || !box) return;
    say('[data-followups-intro]', '');
    box.replaceChildren(el('p', 'small', 'Gathering what each person did around the session…'));
    var w = F.sessionWindow(sessions, last);
    Promise.all([
      db.from('shares').select('*, feedback(id, author_id, body, created_at)').eq('cohort_id', current.id),
      db.from('live_queue').select('user_id, kind, url, note, state, created_at').eq('session_id', last.id),
      db.from('live_checks').select('*').eq('session_id', last.id),
      db.from('cohort_teachers').select('user_id, profiles(github_login, display_name)').eq('cohort_id', current.id),
      // Read on its own: before migration 20261003130000 the table is not
      // there, and follow-ups can still go as feedback on a bring-back.
      db.from('teacher_notes').select('id, student_id, author_id, body, created_at').eq('cohort_id', current.id),
      // The session's run of show (R8), on its own: a week with none, or a
      // database before migration 20261004050000, simply has no list.
      db.from('scenes').select('position, kind, title, minutes').eq('session_id', last.id)
    ]).then(function (res) {
      var bad = res.slice(0, 4).filter(function (r) { return r.error; })[0];
      if (bad) { box.replaceChildren(el('p', 'small error', 'The follow-ups could not be gathered: ' + window.UI.problem(bad.error))); return; }
      var ids = res[2].data.map(function (k) { return k.id; });
      var answers = ids.length
        ? db.from('live_answers').select('*').in('check_id', ids)
        : Promise.resolve({ data: [] });
      return answers.then(function (a) {
        if (a.error) { box.replaceChildren(el('p', 'small error', 'The answers could not be read: ' + window.UI.problem(a.error))); return; }
        var teacherNames = {};
        res[3].data.forEach(function (t) { if (t.profiles) teacherNames[t.user_id] = t.profiles.display_name || t.profiles.github_login; });
        var who = function (id) { return id === me.id ? 'You' : (teacherNames[id] || nameOf(id)); };
        drawFollowups(last, people, w, {
          teacherIds: res[3].data.map(function (t) { return t.user_id; }),
          shares: res[0].data, queue: res[1].data, checks: res[2].data, answers: a.data,
          notes: res[4].error ? [] : res[4].data,
          scenes: res[5].error ? [] : res[5].data
        }, !res[4].error, who);
      });
    });
  }

  function drawFollowups(last, people, w, data, notesReady, who) {
    var box = $('[data-followups]');
    box.replaceChildren();
    var byId = {};
    people.forEach(function (p) { byId[p.user_id] = F.contributions(p.user_id, w, data); });
    var order = F.followupOrder(people, byId);
    say('[data-followups-intro]', order.length ? '' : 'No one has joined yet.');
    // The show as it ran (R8): what everyone did together, above what each
    // person did.
    var show = F.showAsRun(data.scenes);
    if (show.length) {
      var ran = el('details', 'followup-show');
      ran.appendChild(el('summary', null, (current && current.schedule === 'custom' ? 'Session ' + last.number : last.number === 0 ? 'The prep session' : 'Week ' + last.number) + '’s plan'));
      var ol = el('ol', 'show-glance');
      show.forEach(function (s) {
        var li = el('li');
        li.appendChild(el('span', 'scene-kind', s.kind));
        li.appendChild(document.createTextNode(' ' + s.title + ', ' + s.minutes + ' min'));
        ol.appendChild(li);
      });
      ran.appendChild(ol);
      box.appendChild(ran);
    }
    order.forEach(function (p) {
      var slot = $('[data-follow-for="' + p.user_id + '"]');
      if (slot) { slot.replaceChildren(followupCard(p, byId[p.user_id], last, notesReady, who)); return; }
      box.appendChild(followupCard(p, byId[p.user_id], last, notesReady, who));
    });
  }

  // Correcting a note or feedback you sent (DECISIONS.md, "Notes to
  // students"): only its words change, and the student sees it was edited.
  function correctControl(g) {
    var wrap = el('span', 'followup-correct');
    var open = el('button', 'btn-secondary small', 'Edit');
    open.type = 'button';
    var form = el('form', 'inline-form');
    form.hidden = true;
    var label = el('label', null, 'Your corrected words');
    var input = el('textarea'); input.rows = 3; input.required = true; input.maxLength = 8000; input.value = g.body;
    label.appendChild(input); form.appendChild(label);
    var save = el('button', 'btn-secondary', 'Save the correction'); save.type = 'submit';
    var cancel = el('button', 'btn-secondary', 'Cancel'); cancel.type = 'button';
    var msg = el('span', 'small'); msg.setAttribute('role', 'status');
    var actions = el('div', 'actions'); actions.appendChild(save); actions.appendChild(cancel); actions.appendChild(msg);
    form.appendChild(actions);
    open.addEventListener('click', function () { form.hidden = false; open.hidden = true; input.focus(); });
    cancel.addEventListener('click', function () { form.hidden = true; open.hidden = false; input.value = g.body; });
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var body = input.value.trim();
      if (!body) return;
      save.disabled = true;
      var q = g.note_id
        ? db.from('teacher_notes').update({ body: body }).eq('id', g.note_id).select('id')
        : db.from('feedback').update({ body: body }).eq('id', g.feedback_id).select('id');
      q.then(function (r) {
        save.disabled = false;
        if (r.error || !r.data.length) { msg.textContent = 'Not saved: ' + (r.error ? window.UI.problem(r.error) : 'no change was allowed') + '.'; return; }
        g.body = body;
        msg.textContent = 'Saved. They will see it was edited.';
        form.hidden = true; open.hidden = false;
      });
    });
    wrap.appendChild(document.createTextNode(' '));
    wrap.appendChild(open); wrap.appendChild(form);
    return wrap;
  }

  function followupCard(p, c, last, notesReady, who) {
    var name = personName(p);
    var key = F.draftKey(current.id, last.id, p.user_id);
    var card = el('details', 'cohort-card followup');
    var sum = el('summary');
    sum.appendChild(el('strong', null, 'Write about ' + sessionPhrase(last.number)));
    var gist = c.muddy ? 'Still unclear: ' + c.muddy.text
      : c.bringBacks.length ? (c.bringBacks[0].readiness === 'ready' ? 'Brought something back, marked ready' : c.bringBacks[0].readiness === 'not-yet' ? 'Brought something back, marked not yet' : 'Brought something back')
      : '';
    var gistEl = el('span', 'small followup-gist', gist);
    sum.appendChild(gistEl);
    var draftFlag = el('span', 'small followup-draft', 'Draft');
    draftFlag.hidden = !F.loadDraft(store, key);
    sum.appendChild(draftFlag);
    card.appendChild(sum);

    var body = el('div', 'followup-body');
    function block(title, rows) {
      if (!rows.length) return;
      body.appendChild(el('p', 'kicker', title));
      var ul = el('ul', 'answer-list');
      rows.forEach(function (r) { ul.appendChild(r); });
      body.appendChild(ul);
    }
    function line(text, href) {
      var li = el('li');
      if (href && /^https:\/\//.test(href)) {
        li.appendChild(document.createTextNode(text ? text + ' ' : ''));
        var a = el('a', null, href.replace(/^https:\/\//, '')); a.href = href; a.rel = 'noopener'; a.target = '_blank';
        li.appendChild(a);
      } else li.textContent = text;
      return li;
    }
    block('What they built', c.bringBacks.map(function (s) {
      var li = line(s.note || '', s.url);
      if (s.want_to_know) li.appendChild(el('span', 'followup-line want', 'Their question: ' + s.want_to_know));
      if (s.readiness === 'ready') li.appendChild(el('span', 'followup-line small', 'They marked it ready to move on.'));
      if (s.readiness === 'not-yet') li.appendChild(el('span', 'followup-line small', 'They marked it not yet' + (s.missing ? ', because ' + s.missing.charAt(0).toLowerCase() + s.missing.slice(1) : '.')));
      return li;
    }));
    // Their room and what they presented (R8), from the show.
    var room = F.roomOf(p.user_id, currentGroups, who);
    if (room) body.appendChild(el('p', 'small followup-room', 'In ' + room.name + (room.partners.length ? ', with ' + room.partners.join(' and ') : '') + '.'));
    var pres = F.presented(c.queue);
    block('What they presented to everyone', pres.shown.map(function (q) { return line(q.note ? '“' + q.note + '”' : '', q.url); }));
    block('What they asked to show and the session did not reach', pres.waiting.map(function (q) { return line(q.note ? '“' + q.note + '”' : '', q.url); }));
    var QK = window.LiveLib ? window.LiveLib.questionKind : null;
    block('Their answers to the questions', c.answers.map(function (x) {
      var li = el('li'); li.appendChild(el('strong', null, x.prompt + ' '));
      li.appendChild(document.createTextNode(x.text || '(no answer)'));
      var k = QK ? QK(x.kind) : null;
      if (k && x.kind !== 'short') li.appendChild(el('span', 'followup-line small', k.name));
      return li;
    }));
    var KIND = { 'for-feedback': 'Asked for feedback', 'ai-review': 'Shared a review from their AI agent', question: 'Asked a question' };
    block('What else they shared', c.otherShares.map(function (s) { return line((KIND[s.kind] || s.kind) + (s.note ? ': ' + s.note : ''), s.url); }));
    block('Feedback they gave', c.given.map(function (g) { return line('To ' + who(g.to) + ': ' + g.body); }));
    block('Feedback they received', c.received.map(function (g) { return line('From ' + who(g.from) + ': ' + g.body); }));
    block('Already sent by a leader', c.fromTeachers.map(function (g) {
      var li = line(who(g.from) + ': ' + g.body);
      if (g.from === me.id && (g.note_id || g.feedback_id)) li.appendChild(correctControl(g));
      return li;
    }));
    if (p.app_repo) {
      var repo = el('p', 'small'); var ra = el('a', null, 'Their repository on GitHub'); ra.href = 'https://github.com/' + p.app_repo; window.UI.external(ra);
      repo.appendChild(ra); body.appendChild(repo);
    }

    var target = F.followupTarget(c);
    var form = el('form', 'inline-form followup-form');
    var label = el('label', null, 'Your follow-up to ' + name);
    var where = el('span', 'hint');
    if (target.kind === 'feedback') where.appendChild(U.visibility('cohort', current && current.schedule === 'custom' ? 'On what they shared' : 'On their build'));
    else if (notesReady) where.appendChild(U.visibility('them', 'A note'));
    else where.textContent = 'They shared nothing to answer.';
    label.appendChild(where);
    var input = el('textarea'); input.rows = 4; input.maxLength = 8000;
    input.value = F.loadDraft(store, key);
    label.appendChild(input); form.appendChild(label);
    var send = el('button', 'btn-secondary', 'Send it to ' + name); send.type = 'submit';
    send.disabled = target.kind === 'note' && !notesReady;
    var msg = el('span', 'small'); msg.setAttribute('role', 'status');
    var acts = el('div', 'actions'); acts.appendChild(send); acts.appendChild(msg); form.appendChild(acts);
    // When they said their teachers may email them, the same draft can go
    // privately from the teacher's own mail instead (reach-notes.md).
    var mail = emailLink(p, input.value);
    if (mail) {
      var alt = el('p', 'small');
      alt.appendChild(mail);
      form.appendChild(alt);
    }
    input.addEventListener('input', function () {
      if (mail) mail.href = R.mailtoHref(reachBy[p.user_id].email, R.reachSubject(current.title), input.value);
      var kept = F.saveDraft(store, key, input.value);
      draftFlag.hidden = !input.value.trim();
      msg.textContent = !input.value.trim() ? '' : kept ? 'Draft kept on this device' : 'Drafts are not kept here. Send before you leave.';
    });
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var checked = F.checkBody(input.value);
      if (checked.error) { msg.textContent = checked.error; return; }
      send.disabled = true;
      msg.textContent = 'Sending…';
      var q = target.kind === 'feedback'
        ? db.from('feedback').insert({ share_id: target.share_id, author_id: me.id, body: checked.body })
        : db.from('teacher_notes').insert({ cohort_id: current.id, student_id: p.user_id, author_id: me.id, session_id: last.id, body: checked.body });
      q.then(function (r) {
        send.disabled = false;
        if (r.error) { msg.textContent = 'Not sent, and your draft is still here: ' + window.UI.problem(r.error); return; }
        F.clearDraft(store, key);
        input.value = '';
        draftFlag.hidden = true;
        msg.textContent = target.kind === 'feedback' ? (current && current.schedule === 'custom' ? 'Sent, as feedback on what they shared.' : 'Sent, as feedback on their build.') : 'Sent, as a note on their cohort page.';
        body.insertBefore(el('p', 'small followup-sent', 'You sent: ' + checked.body), form);
      });
    });
    body.appendChild(form);
    card.appendChild(body);
    return card;
  }



  // The lesson the cohort sends back to the template (COURSE.md, "What
  // a cohort gives back"), offered once the last session has begun or
  // the cohort is finished. It opens a new issue on GitHub that carries
  // the cohort's title and nothing about anyone. Words by Claude,
  // awaiting Ben's review.
  function drawLesson(c, sessions) {
    var box = $('[data-lesson]');
    if (!box || !window.ShowcaseLib) return;
    box.hidden = !window.ShowcaseLib.lessonTime(c, sessions, new Date());
    $('[data-teach-lesson-link]').href = window.ShowcaseLib.lessonIssueUrl(c.title);
  }

  function personName(e) { return e.profiles ? (e.profiles.display_name || e.profiles.github_login) : 'Someone'; }

  // Co-teachers (H1; migration 20261004020000). Anyone in public.teachers
  // can be added; anyone but the cohort's maker can be taken off, and
  // the database refuses to leave a cohort with no teacher. Words by
  // Claude, awaiting Ben's review.
  function drawTeachers() {
    var c = current;
    Promise.all([
      db.from('cohort_teachers').select('user_id, profiles(github_login, display_name)').eq('cohort_id', c.id),
      db.from('teachers').select('user_id, profiles(github_login, display_name)')
    ]).then(function (res) {
      if (!current || current.id !== c.id) return;
      var box = $('[data-teachers]');
      box.replaceChildren();
      var form = $('[data-co-teacher-form]');
      if (res[0].error) { box.appendChild(el('p', 'small', 'The leaders could not be read just now.')); form.hidden = true; return; }
      var here = res[0].data;
      var ids = here.map(function (t) { return t.user_id; });
      leaderIds = ids;
      var list = U.rows();
      here.forEach(function (t) {
        var self = t.user_id === me.id;
        var facts = [t.user_id === c.created_by ? 'Made this cohort' : null, c.github_repo ? 'Manages the repository' : null].filter(Boolean).join(', ');
        var actions = [];
        var msg = el('span', 'ui-inline-status'); msg.setAttribute('role', 'status');
        if (t.user_id !== c.created_by) {
          var rm = U.button(self ? 'Leave' : 'Remove', 'btn-danger small');
          rm.setAttribute('aria-label', self ? 'Leave this cohort as a leader' : 'Remove ' + personName(t) + ' as leader');
          U.confirmStep(rm, Object.assign(self ? { title: 'Stop leading ' + c.title + '?', body: 'Another leader can add you back.', action: 'Leave' } : { title: 'Remove ' + personName(t) + ' as leader?', body: 'You can add them back.', action: 'Remove leader' }, { run: function () {
            rm.disabled = true;
            db.from('cohort_teachers').delete().eq('cohort_id', c.id).eq('user_id', t.user_id).select('user_id').then(function (r) {
              rm.disabled = false;
              if (r.error || !r.data.length) { U.say(msg, 'Not removed: ' + (r.error ? window.UI.problem(r.error) : 'not allowed'), 'problem'); return; }
              if (self) { location.assign('/teach/'); return; }
              drawTeachers();
              if (c.github_repo) syncGitHub();
            });
          } }));
          actions.push(rm);
        }
        var row = U.row({ title: self ? 'You' : personName(t), meta: facts || null, actions: actions });
        tagRow(row, ['Leader']);
        row.querySelector('.ui-row-main').appendChild(msg);
        list.appendChild(row);
      });
      box.appendChild(list);
      var choices = (res[1].data || []).filter(function (t) { return ids.indexOf(t.user_id) === -1; });
      var select = $('[data-co-teacher-choices]');
      select.replaceChildren();
      choices.forEach(function (t) {
        var o = document.createElement('option');
        o.value = t.user_id;
        o.textContent = personName(t) + (t.profiles ? ' (@' + t.profiles.github_login + ')' : '');
        select.appendChild(o);
      });
      form.hidden = !choices.length;
    });
  }
  $('[data-co-teacher-form]').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var f = ev.target, uid = f.user_id.value, msg = $('[data-co-teacher-message]');
    if (!uid || !current) return;
    var btn = f.querySelector('button'); btn.disabled = true;
    db.from('cohort_teachers').insert({ cohort_id: current.id, user_id: uid }).then(function (r) {
      btn.disabled = false;
      msg.textContent = r.error ? 'Not added: ' + window.UI.problem(r.error) + '.' : 'Added';
      if (!r.error) drawTeachers();
    });
  });

  // The learners, one row each: their name (to their GitHub profile),
  // what they are building, where their GitHub access stands, and the two
  // things a leader changes here: their role on GitHub and whether they
  // are returning.
  function drawRoster(people) {
    var box = $('[data-roster]');
    box.replaceChildren();
    var here = people.filter(function (p) { return p.status !== 'left'; });
    if (!here.length) { box.appendChild(U.empty(current.status === 'open' ? 'No one has joined yet' : 'No learners yet')); return; }
    var grid = el('div', 'person-grid');
    here.forEach(function (p) {
      var login = p.profiles ? p.profiles.github_login : null;
      var card = el('article', 'person-card');
      var head = el('div', 'person-head');
      var who = login ? el('a', 'person-name', personName(p)) : el('span', 'person-name', personName(p));
      if (login) { who.href = 'https://github.com/' + encodeURIComponent(login); window.UI.external(who); }
      head.appendChild(who);
      if (p.role === 'mentor') head.appendChild(el('span', 'role-tag', 'Returning'));
      var st = current.github_repo ? accessStatus(p) : null;
      if (st) head.appendChild(st);
      card.appendChild(head);
      var work = el('p', 'person-work');
      if (current.schedule === 'custom') work.hidden = true;
      else if (p.app_url) { var a = el('a', null, p.app_name || p.app_url.replace(/^https:\/\//, '')); a.href = p.app_url; a.target = '_blank'; a.rel = 'noopener'; work.appendChild(a); }
      else work.textContent = p.app_name || 'No app added yet';
      if (p.app_repo) { work.appendChild(document.createTextNode(' · ')); var r = el('a', null, 'Repository'); r.href = 'https://github.com/' + p.app_repo; r.target = '_blank'; r.rel = 'noopener'; work.appendChild(r); }
      card.appendChild(work);
      var facts = el('div', 'person-facts'); facts.setAttribute('data-facts-for', p.user_id);
      card.appendChild(facts);
      var slot = el('div', 'person-follow'); slot.setAttribute('data-follow-for', p.user_id);
      card.appendChild(slot);
      var msg = el('span', 'ui-inline-status'); msg.setAttribute('role', 'status');
      var more = [];
      if (current.github_repo) more.push(repoRole(p, people, msg));
      if (window.MentorLib && (p.role === 'student' || p.role === 'mentor')) more.push(roleSwitch(p, people, msg));
      card.appendChild(removeButton(p, people));
      if (more.length) {
        var d = el('details', 'ui-disclosure person-more');
        d.appendChild(el('summary', null, 'Roles'));
        more.forEach(function (m) { d.appendChild(m); });
        d.appendChild(msg);
        card.appendChild(d);
      }
      grid.appendChild(card);
    });
    box.appendChild(grid);
  }

  // Taking a learner out of the cohort does what their own Leave does: what
  // they shared here goes, their answers stay, and they can join again with
  // the invitation link (migration 20261222010000).
  function removeButton(p, people) {
    var name = personName(p);
    var holder = el('div', 'person-actions');
    var msg = el('span', 'ui-inline-status'); msg.setAttribute('role', 'status');
    var rm = U.button('Remove', 'btn-danger small person-remove');
    rm.setAttribute('aria-label', 'Remove ' + name + ' from the cohort');
    U.confirmStep(rm, {
      title: 'Remove ' + name + ' from ' + current.title + '?',
      body: name + ' leaves the cohort and can no longer open it. What they shared here and their workbook answers go. ' +
        'Their poll and survey answers stay. They can join again with the invitation link.',
      action: 'Remove ' + name,
      run: function () {
        rm.disabled = true;
        db.rpc('remove_member', { c: current.id, u: p.user_id }).then(function (r) {
          if (r.error) { rm.disabled = false; U.say(msg, name + ' could not be removed just now: ' + window.UI.problem(r.error), 'problem'); return; }
          p.status = 'left';
          drawRoster(people);
          if (current.github_repo) {
            db.functions.invoke('cohort-access', { body: { action: 'remove', cohort_id: current.id, user_id: p.user_id } }).then(function (a) {
              if (a.error) say('[data-detail-message]', name + ' is out of the cohort, but GitHub was not updated for them.');
            }).catch(function () {
              say('[data-detail-message]', name + ' is out of the cohort, but GitHub was not updated for them.');
            });
          }
        });
      }
    });
    holder.appendChild(rm);
    holder.appendChild(msg);
    return holder;
  }

  // A row's role tags sit on the line of its title.
  function tagRow(row, tags) {
    var title = row.querySelector('.ui-row-title');
    var head = el('span', 'ui-row-head');
    title.replaceWith(head);
    head.appendChild(title);
    tags.forEach(function (t) { head.appendChild(el('span', 'role-tag', t)); });
  }

  // Where their access to the repository stands, shown only when it is
  // not simply in place: not joined yet, invited, or not what Human
  // Shaped records.
  function accessStatus(p) {
    var a = accessBy[p.user_id];
    var want = leaderIds.indexOf(p.user_id) !== -1 ? 'maintain' : (chosenBy[p.user_id] || 'write');
    if (!a || a.state === 'removed') return U.status('invitation', 'notyet');
    if (a.state === 'invited') return U.status('invitation', 'invited');
    if (a.state === 'failed' || (a.state === 'member' && a.repo_role !== want)) return U.status('action', 'failed');
    return null;
  }

  // What a learner may do in the cohort's repository, chosen here and
  // carried to GitHub by the cohort-access function. GitHub's own names
  // for its roles, so they read the same in both places. Someone who has
  // not joined on GitHub yet gets the role when they do.
  // GitHub's roles in plain words: what each lets a learner do in the
  // cohort's repository.
  var ROLE_NAMES = { read: 'Read only', triage: 'Read, and sort asks', write: 'Add files and post (usual)', maintain: 'Also manage the repository' };
  function repoRole(p, people, msg) {
    // Someone who also leads the cohort always maintains it.
    if (leaderIds.indexOf(p.user_id) !== -1) return el('span', 'ui-row-meta', 'Manages the repository');
    var label = el('label', 'roster-repo', 'In the repository');
    var pick = el('select');
    var chosen = chosenBy[p.user_id] || 'write';
    Object.keys(ROLE_NAMES).forEach(function (k) {
      var o = el('option', null, ROLE_NAMES[k]); o.value = k; o.selected = k === chosen; pick.appendChild(o);
    });
    label.appendChild(pick);
    var a = accessBy[p.user_id];
    if (a && a.detail) U.say(msg, a.detail, 'problem');
    pick.addEventListener('change', function () {
      pick.disabled = true;
      U.say(msg, 'Saving');
      db.rpc('set_repo_role', { c: current.id, u: p.user_id, r: pick.value }).then(function (r) {
        if (r.error) { pick.disabled = false; pick.value = chosen; U.say(msg, 'Not saved: ' + window.UI.problem(r.error), 'problem'); return; }
        chosenBy[p.user_id] = pick.value;
        return syncGitHub().then(function (said) {
          pick.disabled = false;
          drawRoster(people);
          if (said) say('[data-detail-message]', said);
        });
      });
    });
    return label;
  }

  // Bring everyone's access on GitHub up to what Human Shaped records,
  // then read back what GitHub now holds.
  function syncGitHub() {
    return db.functions.invoke('cohort-access', { body: { action: 'sync', cohort_id: current.id } }).then(function (r) {
      var problem = null;
      if (r.error) {
        var res = r.error.context;
        problem = (res && res.json ? res.json() : Promise.resolve({})).catch(function () { return {}; }).then(function (b) { return 'GitHub was not updated: ' + (b.message || 'no answer'); });
      } else if (r.data && r.data.problems && r.data.problems.length) {
        problem = Promise.resolve('GitHub was not updated for ' + r.data.problems.map(function (x) { return '@' + x.login; }).join(', ') + '.');
      }
      return db.from('github_access').select('*').eq('cohort_id', current.id).then(function (a) {
        if (!a.error) { accessBy = {}; a.data.forEach(function (x) { accessBy[x.user_id] = x; }); }
        return problem;
      });
    });
  }

  // A teacher moves someone between student and mentor (DECISIONS.md,
  // "Alumni"): a mentor has no app to submit, and everyone in the cohort
  // sees the word beside their name. The database lets only this cohort's
  // teachers change it (migration 20261003200000). Its words were written
  // by Claude for G7 and await Ben's review.
  function roleSwitch(p, people, msg) {
    var next = window.MentorLib.otherRole(p.role);
    var b = U.button(next === 'mentor' ? 'Make a returning learner' : 'Make a first-time learner', 'btn-secondary small', function () {
      b.disabled = true;
      db.from('enrollments').update({ role: next }).eq('cohort_id', current.id).eq('user_id', p.user_id).select('role').then(function (r) {
        b.disabled = false;
        if (r.error || !r.data.length) { U.say(msg, 'Not changed: ' + (r.error ? window.UI.problem(r.error) : 'not allowed'), 'problem'); return; }
        p.role = r.data[0].role;
        drawRoster(people);
      });
    });
    return b;
  }

  // ---- their apps on humanshaped.org --------------------------------
  // Who has submitted (their own "it is ready", with a repository and a
  // live address), and, as the cohort nears its end, who has not yet, by
  // name, for the cohort's teachers alone (SubmitLib). A teacher can keep
  // a submitted app off /apps/ with a reason the student reads, and show
  // it again; the student's own switch is never touched. Before app_hides
  // exists, the lists still draw, without the hide controls.
  function loadSubmissions(people, sessions) {
    var box = $('[data-submissions]');
    box.replaceChildren();
    say('[data-submissions-intro]', '');
    if (!window.SubmitLib) return;
    db.from('app_hides').select('user_id, reason, hidden_at').eq('cohort_id', current.id).then(function (r) {
      drawSubmissions(people, sessions, r.error ? null : r.data);
    });
  }

  function drawSubmissions(people, sessions, hides) {
    var S = window.SubmitLib;
    if (current.schedule === 'custom') { needs.set('apps', null); return; }
    var box = $('[data-submissions]');
    box.replaceChildren();
    var win = S.submissionWindow(current, sessions, new Date());
    var view = S.teacherView(people, hides || []);
    var opens = win.opensAt ? new Date(win.opensAt).toLocaleDateString(undefined, { timeZone: current.time_zone, month: 'long', day: 'numeric' }) : null;
    say('[data-submissions-intro]', '');
    needs.set('apps', win.open && view.notYet.length ? { count: view.notYet.length, text: 'Apps not on the apps page yet', tab: 'apps', action: 'See them' } : null);
    if (!view.submitted.length && !view.notYet.length) { box.appendChild(window.UI.empty('No apps yet.')); return; }

    if (view.submitted.length) {
      box.appendChild(el('p', 'kicker', 'Submitted'));
      var ul = el('ul', 'submissions');
      view.submitted.forEach(function (row) { ul.appendChild(submissionItem(row, hides, true)); });
      box.appendChild(ul);
    } else {
      box.appendChild(el('p', 'small', 'No one has said their app is ready yet.'));
    }

    // Not yet: everyone, once the window is open; before then, only an
    // app that a teacher has hidden, so the hide can still be lifted.
    var notYet = win.open ? view.notYet : view.notYet.filter(function (row) { return row.hide; });
    if (notYet.length) {
      box.appendChild(el('p', 'kicker', win.open ? 'Not submitted yet' : 'Hidden, and not submitted'));
      var ul2 = el('ul', 'submissions');
      notYet.forEach(function (row) { ul2.appendChild(submissionItem(row, hides, false)); });
      box.appendChild(ul2);
    }
  }

  function submissionItem(row, hides, submitted) {
    var S = window.SubmitLib;
    var p = row.person;
    var li = el('li', 'submission');
    var who = el('p', 'who-line');
    who.appendChild(document.createTextNode(personName(p)));
    if (p.app_repo) {
      who.appendChild(document.createTextNode(', '));
      var a = el('a', null, p.app_name || p.app_repo); a.href = 'https://github.com/' + p.app_repo;
      who.appendChild(a);
    }
    li.appendChild(who);
    var status = el('p', 'small');
    if (!submitted) status.textContent = 'Still needs ' + S.missingText(row.missing, 'teacher') + '.';
    else if (!row.hide) status.textContent = 'Shown on humanshaped.org/apps/.';
    if (status.textContent) li.appendChild(status);
    if (row.hide) {
      var hid = el('p', 'small');
      hid.textContent = 'Kept off humanshaped.org/apps/' + (row.hide.reason ? ', with the reason they read: \u201c' + row.hide.reason + '\u201d' : ', with no reason given.');
      li.appendChild(hid);
    }
    if (!hides) return li;   // the hide is not in this database yet
    var msg = el('p', 'small');
    var actions = el('div', 'actions');
    li.appendChild(actions);

    if (row.hide) {
      var showBtn = el('button', 'btn-secondary', 'Show it again'); showBtn.type = 'button';
      actions.appendChild(showBtn);
      li.appendChild(msg);
      showBtn.addEventListener('click', function () {
        U.confirm({ title: 'Show this app again?', body: submitted ? 'It goes back on the apps page, for everyone.' : 'It goes on the apps page once its builder submits it.', action: 'Show it', danger: false }).then(function (ok) { if (ok) unhide(); });
      });
      function unhide() {
        showBtn.disabled = true;
        db.from('app_hides').delete().eq('cohort_id', current.id).eq('user_id', p.user_id).select('user_id').then(function (r) {
          showBtn.disabled = false;
          if (r.error || !r.data.length) { msg.textContent = 'Not changed' + (r.error ? ': ' + window.UI.problem(r.error) : ''); return; }
          openCohort(current.id);
        });
      }
      return li;
    }
    if (!submitted) { li.removeChild(actions); return li; }

    var hideBtn = el('button', 'btn-secondary', 'Keep it off /apps/'); hideBtn.type = 'button';
    actions.appendChild(hideBtn);
    var f = el('form', 'inline-form'); f.hidden = true;
    var l = el('label', null, 'Reason (optional)');
    var input = el('input'); input.maxLength = 500;
    l.appendChild(input); f.appendChild(l);
    f.appendChild(el('p', 'small', 'It stays visible to the cohort.'));
    var go = el('button', 'btn-secondary', 'Keep it off /apps/ now'); go.type = 'submit';
    var cancel = el('button', 'btn-secondary', 'Leave it shown'); cancel.type = 'button';
    var fa = el('div', 'actions'); fa.appendChild(go); fa.appendChild(cancel); f.appendChild(fa);
    li.appendChild(f);
    li.appendChild(msg);
    hideBtn.addEventListener('click', function () { actions.hidden = true; f.hidden = false; input.focus(); });
    cancel.addEventListener('click', function () { f.hidden = true; actions.hidden = false; msg.textContent = ''; });
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      go.disabled = true;
      db.from('app_hides').insert({ cohort_id: current.id, user_id: p.user_id, hidden_by: me.id, reason: input.value.trim() || null }).then(function (r) {
        go.disabled = false;
        if (r.error) { msg.textContent = 'It was not hidden: ' + window.UI.problem(r.error); return; }
        openCohort(current.id);
      });
    });
    return li;
  }

  function drawGroups(groups, people) {
    var box = $('[data-groups]');
    box.replaceChildren();
    var here = people.filter(function (p) { return p.status !== 'left'; });
    // Groups wait until a cohort has eight learners or more (Ben's
    // decision 8 in JOURNEYS.md); below that, everyone is one group.
    var section = $('[data-groups-section]');
    if (section) section.hidden = !groups.length && here.length < 8;
    if (!groups.length) { box.appendChild(U.empty('No groups yet')); return; }
    groups.forEach(function (g) {
      var card = el('article', 'cohort-card');
      card.appendChild(el('h4', null, g.name));
      if (g.expectations) card.appendChild(el('p', 'small', g.expectations));
      var members = g.group_members.map(function (m) { return m.user_id; });
      here.forEach(function (p) {
        var l = el('label', 'check');
        var cb = el('input'); cb.type = 'checkbox'; cb.checked = members.indexOf(p.user_id) !== -1;
        cb.addEventListener('change', function () {
          var q = cb.checked
            ? db.from('group_members').insert({ group_id: g.id, user_id: p.user_id })
            : db.from('group_members').delete().eq('group_id', g.id).eq('user_id', p.user_id);
          q.then(function (r) { if (r.error) { cb.checked = !cb.checked; say('[data-detail-message]', 'That change was not saved: ' + window.UI.problem(r.error)); } });
        });
        l.appendChild(cb); l.appendChild(document.createTextNode(' ' + personName(p)));
        card.appendChild(l);
      });
      if (!here.length) card.appendChild(el('p', 'small', 'People will appear here as they join.'));
      // The group's own Meet room, once the database has the column.
      if ('meet_url' in g) card.appendChild(roomForm(g));
      box.appendChild(card);
    });
  }

  function roomForm(g) {
    var f = el('form', 'inline-form group-room');
    var l = el('label', null, 'Its own Meet room');
    // The line setupCohort prints: the link, and the room's spaces/ name
    // when meet@ made it through the Meet REST API (RoomsLib.parseRoomLine).
    var hasSpace = 'meet_space' in g && window.RoomsLib;
    var input = el('input'); input.type = hasSpace ? 'text' : 'url'; input.placeholder = 'https://meet.google.com/…'; input.maxLength = 620;
    input.value = (g.meet_url || '') + (hasSpace && g.meet_space ? ' | ' + g.meet_space : '');
    l.appendChild(input); f.appendChild(l);
    var save = el('button', 'btn-secondary', 'Save the room'); save.type = 'submit';
    var msg = el('span', 'small'); msg.setAttribute('role', 'status');
    var a = el('div', 'actions'); a.appendChild(save); a.appendChild(msg); f.appendChild(a);
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var url = input.value.trim(), patch = { meet_url: url || null };
      if (hasSpace) {
        var parsed = window.RoomsLib.parseRoomLine(url);
        if (parsed.error) { msg.textContent = parsed.error; return; }
        url = parsed.url; patch = { meet_url: parsed.url, meet_space: parsed.space };
      } else if (url && !/^https:\/\//.test(url)) { msg.textContent = 'A Meet link starts with https://.'; return; }
      msg.textContent = 'Saving…';
      db.from('groups').update(patch).eq('id', g.id).select('id').then(function (r) {
        msg.textContent = r.error || !r.data.length ? 'Not saved: ' + (r.error ? window.UI.problem(r.error) : 'no change was allowed') + '.' : (url ? 'Saved.' : 'Removed.');
        if (!r.error && r.data.length) Object.assign(g, patch);
      });
    });
    return f;
  }

  // A new group: a button that opens its short form, closed by Cancel
  // or by adding the group.
  function groupForm(open) {
    var f = $('[data-group-form]'), b = $('[data-group-open]');
    f.hidden = !open; b.hidden = open;
    if (open) f.elements.name.focus(); else { f.reset(); b.focus(); }
  }
  $('[data-group-open]').addEventListener('click', function () { groupForm(true); });
  $('[data-group-cancel]').addEventListener('click', function () { groupForm(false); });
  $('[data-group-form]').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var f = ev.target.elements;
    db.from('groups').insert({ cohort_id: current.id, name: f.name.value.trim(), expectations: f.expectations.value.trim() || null }).then(function (r) {
      if (r.error) return say('[data-detail-message]', 'The group could not be added: ' + window.UI.problem(r.error));
      groupForm(false);
      openCohort(current.id);
    });
  });

  // ---- the credential -----------------------------------------------
  // For a finished cohort, each person who stayed: record their
  // credential once the teacher has opened the evidence, copy the signing
  // request for the signing tool, attach the signed file when it comes
  // back (checked here first), and revoke it if that is ever needed. The
  // database decides who may do each of these (migration 20261003070000).
  var cred = window.CredentialLib;
  function drawCredentials(people, result) {
    var finished = current.status === 'finished';
    $('[data-credentials-later]').hidden = finished;
    $('[data-credentials]').hidden = !finished;
    if (!finished || !cred) return;
    var box = $('[data-credential-list]');
    box.replaceChildren();
    if (result.error) { box.appendChild(el('p', 'small error', 'The credentials could not be loaded: ' + window.UI.problem(result.error))); return; }
    var here = people.filter(function (p) { return p.status !== 'left'; });
    if (!here.length) { box.appendChild(el('p', 'small', 'No one stayed in this cohort to the end.')); return; }
    here.forEach(function (p) {
      var mine = result.data.filter(function (r) { return r.user_id === p.user_id; });
      box.appendChild(credentialCard(p, cred.recordState(mine)));
    });
  }

  function linkList(items) {
    var ul = el('ul', 'links');
    items.forEach(function (x) {
      var li = el('li'); var a = el('a', null, x[0]); a.href = x[1]; a.rel = 'noopener';
      li.appendChild(a); ul.appendChild(li);
    });
    return ul;
  }

  // The recognitions a credential carries as evidence (migration
  // 20261006020000), so the teacher and the signer see what will be
  // signed with the work.
  function recognitionList(recs) {
    if (!recs || !recs.length) return null;
    var wrap = el('div', 'credential-recognitions');
    wrap.appendChild(el('p', 'small', 'Recognized in class, and named in its evidence:'));
    var ul = el('ul', 'links');
    recs.forEach(function (r) {
      var e = cred.recognitionEvidence(r);
      var li = el('li'); li.appendChild(el('span', null, r.skill)); li.appendChild(el('span', 'small', ' ' + e.narrative));
      ul.appendChild(li);
    });
    wrap.appendChild(ul);
    return wrap;
  }

  function credentialCard(p, now) {
    var card = el('article', 'cohort-card credential-person');
    card.appendChild(el('p', 'who-line', personName(p) + (p.profiles ? ' (@' + p.profiles.github_login + ')' : '')));
    var status = el('p', 'small');
    card.appendChild(status);
    var msg = el('p', 'small');
    var rec = now.record;
    var day = function (iso) { return new Date(iso).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }); };

    if (now.state === 'waiting' || now.state === 'signed') {
      var links = [['The repository', 'https://github.com/' + rec.evidence_repo], ['On the web', rec.app_url]];
      (rec.platforms || []).slice(1).forEach(function (id) {
        links.push(['On ' + cred.platform(id).label, (rec.platform_links || {})[id]]);
      });
      card.appendChild(linkList(links));
      var recs = recognitionList(rec.recognitions);
      if (recs) card.appendChild(recs);
    }

    if (now.state === 'signed') {
      status.textContent = cred.levelName(cred.levelFor(rec.platforms)) + '. Signed on ' + day(rec.signed_at) + '';
      var actions = el('div', 'actions');
      var open = el('a', 'btn-secondary', 'Open its page'); open.href = '/credential/?id=' + rec.id;
      actions.appendChild(open);
      var revoke = el('button', 'btn-danger', 'Revoke it'); revoke.type = 'button';
      actions.appendChild(revoke);
      card.appendChild(actions);
      var why = el('label', null, 'Reason (optional) ');
      why.appendChild(U.visibility('teachers', 'Read by'));
      var whyInput = el('input'); whyInput.maxLength = 500; why.appendChild(whyInput);
      var whyForm = el('div', 'inline-form'); whyForm.appendChild(why);
      card.appendChild(whyForm);
      revoke.addEventListener('click', function () {
        U.confirm({ title: 'Revoke this credential?', body: 'Its page will say it was revoked. A higher level is issued as a new credential.', action: 'Revoke credential' }).then(function (ok) { if (ok) doRevoke(); });
      });
      function doRevoke() {
        revoke.disabled = true;
        db.from('credentials').update({ revoked_at: new Date().toISOString(), revoked_reason: whyInput.value.trim() || null }).eq('id', rec.id).select('id').then(function (r) {
          revoke.disabled = false;
          if (r.error || !r.data.length) { msg.textContent = 'Not revoked' + (r.error ? ': ' + window.UI.problem(r.error) : ''); return; }
          openCohort(current.id);
        });
      }
      card.appendChild(msg);
      return card;
    }

    if (now.state === 'waiting') {
      status.replaceChildren(U.status('credential', 'waiting'), document.createTextNode(' ' + cred.levelName(cred.levelFor(rec.platforms)) + ', recorded ' + day(rec.issued_at) + '.'));
      var acts = el('div', 'actions');
      if (teacherRow && teacherRow.can_sign) acts.appendChild(U.link('Sign it', '/teach/signing/', 'btn-secondary'));
      var remove = el('button', 'btn-danger', 'Delete this record'); remove.type = 'button';
      acts.appendChild(remove);
      card.appendChild(acts);
      card.appendChild(msg);

      U.confirmStep(remove, { title: 'Delete this record?', body: 'For a record made by mistake, before it is signed.', action: 'Delete record', run: function () {
        remove.disabled = true;
        db.from('credentials').delete().eq('id', rec.id).select('id').then(function (r) {
          remove.disabled = false;
          if (r.error || !r.data.length) { msg.textContent = 'Not deleted' + (r.error ? ': ' + window.UI.problem(r.error) : ''); return; }
          openCohort(current.id);
        });
      } });
      return card;
    }

    // Nothing live yet (or only a revoked one): offer to record it.
    var before = now.state === 'revoked' ? 'Their last credential was revoked on ' + day(rec.revoked_at) + '. ' : '';
    if (!p.app_repo || !/^https:\/\//.test(p.app_url || '')) {
      status.textContent = before + 'Needs a repository and a live address.';
      return card;
    }
    status.textContent = before + 'Not issued yet.';
    card.appendChild(linkList([['The repository', 'https://github.com/' + p.app_repo], ['On the web', p.app_url]]));
    var start = el('button', 'btn-secondary', 'Issue the credential'); start.type = 'button';
    var startRow = el('div', 'actions'); startRow.appendChild(start); card.appendChild(startRow);

    var f = el('form', 'inline-form'); f.hidden = true;
    var set = el('fieldset', 'platform-choices');
    set.appendChild(el('legend', null, 'Where else it is published, if anywhere'));
    var inputs = {};
    cred.PLATFORMS.slice(1).forEach(function (pl) {
      var l = el('label', 'check');
      var cb = el('input'); cb.type = 'checkbox';
      l.appendChild(cb); l.appendChild(document.createTextNode(' ' + pl.label));
      var url = el('input'); url.type = 'url'; url.placeholder = 'https:// where people get it'; url.hidden = true;
      url.setAttribute('aria-label', 'Where people get it on ' + pl.label);
      cb.addEventListener('change', function () { url.hidden = !cb.checked; url.required = cb.checked; level(); if (cb.checked) url.focus(); });
      set.appendChild(l); set.appendChild(url);
      inputs[pl.id] = { cb: cb, url: url };
    });
    f.appendChild(set);
    var levelLine = el('p', 'small');
    f.appendChild(levelLine);
    var sure = el('label', 'check');
    var sureBox = el('input'); sureBox.type = 'checkbox'; sureBox.required = true;
    sure.appendChild(sureBox); sure.appendChild(document.createTextNode(' I opened the repository and every link, and they show this person’s own work.'));
    f.appendChild(sure);
    var save = el('button', 'btn-secondary', 'Record the credential'); save.type = 'submit';
    var cancel = el('button', 'btn-secondary', 'Not now'); cancel.type = 'button';
    var fa = el('div', 'actions'); fa.appendChild(save); fa.appendChild(cancel); f.appendChild(fa);
    card.appendChild(f);
    card.appendChild(msg);

    function chosen() {
      var platforms = ['web'], links = {};
      cred.PLATFORMS.slice(1).forEach(function (pl) {
        if (inputs[pl.id].cb.checked) { platforms.push(pl.id); links[pl.id] = inputs[pl.id].url.value.trim(); }
      });
      return { platforms: platforms, links: links };
    }
    function level() { levelLine.textContent = 'This is level ' + chosen().platforms.length + ': ' + cred.levelName(chosen().platforms.length) + '.'; }
    level();
    start.addEventListener('click', function () { startRow.hidden = true; f.hidden = false; });
    cancel.addEventListener('click', function () { f.hidden = true; startRow.hidden = false; msg.textContent = ''; });
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var c = chosen();
      var draft = {
        credential: '00000000-0000-4000-8000-000000000000', issued_at: new Date().toISOString(),
        person: { github_login: p.profiles ? p.profiles.github_login : '' }, app: { repo: p.app_repo, url: p.app_url },
        platforms: c.platforms, links: c.links
      };
      var wrong = cred.problems(draft);
      if (wrong.length) { msg.textContent = wrong.join(' '); return; }
      save.disabled = true;
      msg.textContent = 'Recording…';
      db.from('credentials').insert({
        user_id: p.user_id, cohort_id: current.id, issued_by: me.id,
        platforms: c.platforms, platform_links: c.links,
        evidence_repo: p.app_repo, app_name: p.app_name || null, app_url: p.app_url
      }).select('id').then(function (r) {
        save.disabled = false;
        if (r.error) { msg.textContent = 'It was not recorded: ' + window.UI.problem(r.error); return; }
        openCohort(current.id);
      });
    });
    return card;
  }


  var teacherRow = null;
  // o: { db, me, cohort, teacher (their teachers row), tabs (the page's
  //      tabs control), fail(message) }
  window.TeachCohort = {
    open: function (o) {
      db = o.db; me = o.me; teacherRow = o.teacher; tabsCtl = o.tabs; failed = o.fail || failed;
      if (o.reload) reloadPage = o.reload;
      openCohort(o.cohort.id);
    },
    provision: function (button) { return provision(button); }
  };
})();
