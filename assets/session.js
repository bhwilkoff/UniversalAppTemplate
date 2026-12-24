// A session's own page (/session/?c=<slug>&s=<number>). Ben, October 23,
// 2026: "The session page should functionally only be to prep the
// session... The session page should show content to the learners and
// should be prep for the leader, but once the session is going, the
// session page on humanshaped.org should serve no further purpose for the
// leader (other than as reference)." So it holds no live controls: when
// the session is, its call, what to bring, and the plan with each part's
// words, which its leaders change here. Everyone joins with one button,
// and the session itself happens in the add-on inside Meet (/meet/).
(function () {
  var root = document.querySelector('[data-session]');
  if (!root || !window.supabase || !window.HUB || !window.CohortLib) return;
  var db = (window.HUB.client ? window.HUB.client() : window.supabase.createClient(window.HUB.url, window.HUB.key));
  var lib = window.CohortLib, U = window.UI;
  var query = new URLSearchParams(location.search);
  var slug = query.get('c') || '';
  var wanted = /^\d{1,2}$/.test(query.get('s') || '') ? Number(query.get('s')) : null;

  function $(s) { return root.querySelector(s); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function show(state) { root.querySelectorAll('.account-state').forEach(function (s) { s.hidden = s.getAttribute('data-state') !== state; }); }
  function fail(m) { $('[data-error-text]').textContent = m; show('error'); }
  // The page could not be read: the kit's error gate, with Try again.
  function broke(error) {
    var box = $('[data-state="error"]');
    window.UI.gate(box, 'error', { retry: load, error: error && error.message ? error.message : String(error || 'no details') });
    box.prepend(el('h1', 'visually-hidden', 'The session'));
    show('error');
  }
  function nowhere() { window.UI.gate($('[data-state="error"]'), 'missing'); show('error'); }
  function safe(u) { return /^https:\/\//.test(u || '') ? u : null; }
  function link(text, href, cls, external) {
    var a = el('a', cls || null, text); a.href = href;
    if (external) { a.target = '_blank'; a.rel = 'noopener'; }
    return a;
  }

  var K = { me: null, member: false, plan: null, tabs: null };
  // Reading answers without names, so the idea comes before the person;
  // kept in this browser, the same switch as the add-on's.
  var HIDE = 'hs-hide-names';
  function hidingNames() { try { return localStorage.getItem(HIDE) === '1'; } catch (e) { return false; } }
  function hideNamesSwitch(onChange) {
    var lab = el('label', 'ui-switch-row');
    var box = el('input'); box.type = 'checkbox'; box.checked = hidingNames();
    box.addEventListener('change', function () { try { localStorage.setItem(HIDE, box.checked ? '1' : '0'); } catch (e) {} onChange(); });
    lab.appendChild(box); lab.appendChild(document.createTextNode(' Hide names'));
    return lab;
  }
  var bringReady = Promise.resolve(null);

  function load() {
    if (!slug) return nowhere();
    show('loading');
    db.auth.getSession().then(function (s) {
      if (!s.data || !s.data.session) return show('signed-out');
      var me = s.data.session.user;
      return db.from('cohorts').select('*').eq('slug', slug).maybeSingle().then(function (c) {
        if (c.error) return broke(c.error);
        if (!c.data) return show('not-member');
        var cohort = c.data;
        return Promise.all([
          db.from('sessions').select('*').eq('cohort_id', cohort.id).order('number'),
          db.from('enrollments').select('user_id').eq('cohort_id', cohort.id).eq('user_id', me.id).neq('status', 'left'),
          db.from('cohort_teachers').select('user_id').eq('cohort_id', cohort.id).eq('user_id', me.id)
        ]).then(function (res) {
          var bad = res.filter(function (r) { return r.error; })[0];
          if (bad) return broke(bad.error);
          var sessions = res[0].data, member = res[1].data.length > 0, leading = res[2].data.length > 0;
          K.me = me; K.member = member;
          if (!member && !leading) return show('not-member');
          if (window.CohortNav) window.CohortNav.draw($('[data-cohort-nav]'), { cohort: cohort, teaching: leading, member: member, current: 'live', within: true });
          if (!sessions.length) {
            $('[data-no-sessions]').replaceChildren(U.empty('No sessions yet', leading ? U.link('Go to Sessions', '/cohort/?c=' + encodeURIComponent(cohort.slug) + '&t=sessions', 'btn-secondary') : null));
            return show('no-sessions');
          }
          var t = lib.currentAndNext(sessions, new Date(), cohort.session_minutes);
          var named = wanted == null ? null : sessions.filter(function (x) { return x.number === wanted; })[0];
          var session = named || (t.live ? t.next : (t.next || t.current));
          // The address names the session, so it can be kept and shared.
          if (!named) history.replaceState(null, '', lib.sessionUrl(cohort.slug, session.number));
          var live = !!(t.live && t.next && t.next.id === session.id);
          // A session its leader is still running counts as on, even past
          // its hour (found in the loop's live test: running over, the page
          // said Finished and took away Join the call).
          var ends = session.starts_at ? Date.parse(session.starts_at) + cohort.session_minutes * 60000 : null;
          // A leader who ended it has the last word, before its hour is out
          // or after.
          var begun = session.starts_at && Date.parse(session.starts_at) - 10 * 60000 <= Date.now();
          if (ends != null && (!begun || ends < Date.now() - 3 * 3600000)) return draw(cohort, sessions, session, live, leading);
          return db.from('show_state').select('*').eq('session_id', session.id).maybeSingle().then(function (st) {
            var row = st && st.data;
            if (lib.sessionEnded(session, row)) return draw(cohort, sessions, session, false, leading, true);
            var running = ends != null && ends < Date.now() && !!(row && row.current_scene && Date.parse(row.updated_at) > Date.now() - 45 * 60000);
            draw(cohort, sessions, session, live || running, leading);
          }, function () { draw(cohort, sessions, session, live, leading); });
        });
      });
    }).catch(function (err) { broke(err); });
  }

  function draw(cohort, sessions, session, live, leading, ended) {
    K.cohort = cohort;
    var ends = session.starts_at ? Date.parse(session.starts_at) + cohort.session_minutes * 60000 : null;
    var finished = !!ended || (!live && ends != null && ends < Date.now());
    document.title = lib.sessionTitle(session, cohort) + ', ' + cohort.title + ' | Human Shaped';
    $('[data-title]').textContent = lib.sessionTitle(session, cohort);

    // When, on the reader's own clock, and its state: one status and at most
    // one action (SESSION-DESIGN.md, The header).
    var own = session.mode === 'own';
    drawWhen(cohort, session, leading, live, finished, null);
    if (!session.starts_at && cohort.schedule === 'custom') findPoll(cohort, session, leading).then(function (poll) { if (poll) drawWhen(cohort, session, leading, live, finished, poll); });
    $('[data-scope]').textContent = session.scope || '';
    $('[data-scope]').hidden = !session.scope;

    // What a person does from here: join the call; afterward, the recording.
    var acts = $('[data-actions]'); acts.replaceChildren();
    // A session on your own has no call to join (Ben, November 11, 2026:
    // "a session without a call should be possible"). Join the call is the
    // filled button only from 15 minutes before it starts to its end.
    if (!finished && !own && safe(session.meet_url)) acts.appendChild(link('Join the call', session.meet_url, lib.joinFilled(session, cohort, new Date(), live) ? 'btn-primary' : 'btn-secondary', true));
    // A recording the recorder put in Drive plays here, through the relay,
    // for anyone who can read this session (the cohort and its leaders).
    var play = window.RecordLib && safe(session.recording_url) ? window.RecordLib.playUrl(session.recording_url, window.HUB.videoRelay) : null;
    if (!play && safe(session.recording_url)) acts.appendChild(link('Watch the recording', session.recording_url, finished ? 'btn-primary' : 'btn-secondary', true));
    drawRecording(session.recording_url, play);
    // The session before this one, one press away (SESSION-DESIGN.md, rule 12).
    var before = !finished && sessions.filter(function (x) { return x.number === session.number - 1; })[0];
    if (before) acts.appendChild(link(safe(before.recording_url) ? 'Last session\u2019s recording' : 'Last session', lib.sessionUrl(cohort.slug, before.number), 'btn-secondary'));
    if (leading) {
      var change = U.button('', 'btn-secondary', function () {});
      change.setAttribute('data-change-open', '');
      change.appendChild(U.icon('pencil-simple')); change.appendChild(el('span', null, 'Change this session'));
      acts.appendChild(change);
    }
    var roomsReady = drawRooms(session);
    acts.hidden = !acts.children.length;

    // Every session in the cohort, this one marked.
    var pager = $('[data-pager]'); pager.replaceChildren();
    var weeks = el('ol');
    sessions.forEach(function (x) {
      var li = el('li'), a = link(String(x.number), lib.sessionUrl(cohort.slug, x.number));
      a.title = lib.sessionTitle(x, cohort);
      a.setAttribute('aria-label', lib.sessionTitle(x, cohort));
      if (x === session) a.setAttribute('aria-current', 'page');
      li.appendChild(a); weeks.appendChild(li);
    });
    pager.appendChild(weeks);
    pager.hidden = sessions.length < 2;

    // What to bring, which the plan's build part asks for.
    K.leading = leading;
    drawPlan(cohort, sessions, session, leading, finished);
    drawRun(cohort, session, leading);
    drawSurveyRow(cohort, session, leading);
    drawPrep(cohort, session, leading);
    drawBefore(session, leading);
    drawBeforeForm(cohort, session, leading);
    K.outcomes = drawOutcomes(session, cohort);
    drawAfterWork(session, leading);
    drawWorkbooks(cohort, session, leading);
    drawModelCopies(cohort, session, leading);

    K.started = !!(session.starts_at && Date.parse(session.starts_at) < Date.now());
    if (leading && K.started) drawAfter(cohort, session);
    $('[data-after-leading]').hidden = !leading;
    if (K.started) drawStory(cohort, session, leading);
    if (K.started) drawBoards(cohort, session);
    // Having had rooms opens it, never the date: a rerun or Run it in any
    // call before the scheduled time has rooms too (SESSION-DESIGN.md).
    if (leading) drawRoomsReport(cohort, session);
    if (leading) drawEdits(session, cohort);
    // Feedback on a learner's moment, one store for After and Recording.
    K.feedback = window.MomentFeedback && (K.started || play) ? window.MomentFeedback.store({ db: db, cohort: cohort, session: session, me: K.me, leading: leading }) : null;
    if (K.feedback && K.started) drawMoments(cohort, session, leading);
    if (play && window.SessionReplay && K.feedback) window.SessionReplay.draw({ db: db, mount: $('[data-replay]'), video: $('[data-recording-video]'), cohort: cohort, session: session, me: K.me, leading: leading,
      outcomes: lib.sessionOutcomes ? lib.sessionOutcomes(session, cohort) : [], hideNames: hidingNames, feedback: K.feedback });
    var wbReady = db.from('workbooks').select('id, kind').eq('session_id', session.id).then(function (r) {
      K.hasWorkbooks = (r.data || []).some(function (w) { return leading || w.kind === 'individual'; });
    }, function () {});
    return Promise.all([bringReady, wbReady, roomsReady]).then(function (got) { drawViews(session, leading, finished, !!play || got[2] > 0, got[0]); show('ready'); });
  }

  // The session's date line: its status, then its date on the reader's clock,
  // or the poll that will choose it, and the one thing to do about it.
  function drawWhen(cohort, session, leading, live, finished, poll) {
    var when = $('[data-when]'); when.replaceChildren();
    var w = lib.whenState(session, cohort, poll, new Date(), leading, false, { live: live, finished: finished });
    when.appendChild(U.status(w.status[0], w.status[1]));
    if (w.count) when.appendChild(el('span', null, w.count + ' answered'));
    if (w.at) {
      var end = new Date(w.at.getTime() + cohort.session_minutes * 60000);
      var time = function (d) { return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); };
      when.appendChild(el('span', null, w.at.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }) + ', ' + time(w.at) + ' to ' + time(end) + ', your time'));
    }
    if (w.action) when.appendChild(link(w.action.label, w.action.href, w.action.filled ? 'btn-primary small' : 'btn-secondary small'));
  }
  // A leader reads the session's open poll; a learner is told of it only
  // while it waits on them (my_open_items), since a poll is not theirs to read.
  function findPoll(cohort, session, leading) {
    if (leading) {
      return db.from('time_polls').select('id, time_poll_answers(host)').eq('session_id', session.id).eq('open', true).maybeSingle().then(function (r) {
        return r.data ? { id: r.data.id, answers: (r.data.time_poll_answers || []).filter(function (a) { return !a.host; }).length } : null;
      }, function () { return null; });
    }
    return db.rpc('my_open_items').then(function (r) {
      var it = (r.data || []).filter(function (x) { return x.kind === 'poll' && x.slug === cohort.slug && Number(x.session_number) === session.number; })[0];
      return it && it.token ? { token: it.token } : null;
    }, function () { return null; });
  }

  // One view at a time (SESSION-DESIGN.md), opening where this person is needed.
  function drawViews(session, leading, finished, played, bring) {
    var items = Array.isArray(session.prep_questions) ? session.prep_questions : [];
    var own = !!(session.before || (Array.isArray(session.readings) && session.readings.length) || K.hasWorkbooks || K.outcomes);
    var before = leading || own || items.length > 0 || (!!bring && !finished);
    var list = [];
    function add(key, label) { list.push({ key: key, label: label }); }
    if (played && finished) add('recording', 'Recording');
    if (leading) add('plan', 'Plan');
    if (before) add('before', 'Before');
    // A learner never meets an empty planning surface.
    if (!leading && K.partCount > 0) add('plan', 'Plan');
    if (played && !finished) add('recording', 'Recording');
    if (K.started || session.after || leading) add('after', 'After');
    if (!list.length) { $('[data-views]').replaceChildren(); K.tabs = null; return; }
    // A part's address names the view too, and the row's links never carry a part.
    var url = new URL(location.href), opened = url.searchParams.get('part');
    if (opened) { url.searchParams.delete('part'); url.searchParams.set('t', 'plan'); history.replaceState(null, '', url.pathname + url.search); }
    K.tabs = U.tabs($('[data-views]'), list, root, { label: lib.sessionTitle(session, K.cohort), onChange: function () { if (K.plan) K.plan.part(partNow()); studying(); } });
    if (opened) { url.searchParams.set('part', opened); history.replaceState(null, '', url.pathname + url.search); K.plan.part(opened); }
    studying();
  }
  function partNow() { return new URLSearchParams(location.search).get('part'); }
  function studying() { root.classList.toggle('is-part', !!partNow()); }
  window.addEventListener('popstate', function () { if (K.plan) K.plan.part(partNow()); studying(); });

  function drawRecording(url, play) {
    var sec = $('[data-recording-section]'), v = $('[data-recording-video]');
    sec.hidden = !play;
    if (!play) { v.removeAttribute('src'); return; }
    $('[data-recording-link]').href = url;
    $('[data-recording-note]').hidden = true;
    v.onerror = function () { $('[data-recording-note]').hidden = false; };
    if (v.getAttribute('src') !== play) v.src = play;
  }

  // Each part's board, under the part's name (ADDON-DESIGN.md, Board
  // templates, rule 5).
  function drawBoards(cohort, session) {
    var sec = $('[data-boards]'), list = $('[data-boards-list]'), B = window.BoardLib;
    if (!sec || !list || !B || !B.partBoards) return;
    sec.hidden = true; list.replaceChildren();
    Promise.all([
      db.from('boards').select('id, part_key, group_id, created_at, updated_at').eq('session_id', session.id).is('group_id', null),
      db.from('scenes').select('id, title, position').eq('session_id', session.id)
    ]).then(function (res) {
      if (res[0].error || res[1].error) return;
      var rows = B.partBoards(res[0].data, res[1].data);
      rows.forEach(function (b) { list.appendChild(el('li')).appendChild(link(b.name, B.link(cohort.slug, session, null, false, null, b.part))); });
      sec.hidden = !rows.length;
    }, function () {});
  }

  // Breakout rooms that agreed to be recorded (Ben, December 4, 2026): each
  // listed only for the cohort's leaders and that room's members, which
  // room_recordings_read decides, and kept for watching only, so nothing is
  // worked out from them. Resolves to how many there are.
  function drawRooms(session) {
    var sec = $('[data-rooms-section]'), list = $('[data-rooms-list]');
    sec.hidden = true; list.replaceChildren();
    var R = window.RecordLib;
    if (!R) return Promise.resolve(0);
    return db.from('room_recordings').select('id, started_at, stopped_at, drive_url, groups(name)').eq('session_id', session.id)
      .not('drive_url', 'is', null).order('started_at').then(function (r) {
        var rows = r.error ? [] : (r.data || []).filter(function (x) { return R.driveId(x.drive_url); });
        rows.forEach(function (x) {
          var li = el('li', 'session-room-recording');
          li.id = 'room-recording-' + x.id;
          var name = (x.groups && x.groups.name) || 'A room';
          li.appendChild(el('h3', null, name));
          var started = Date.parse(x.started_at), stopped = Date.parse(x.stopped_at);
          var when = new Date(started).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
          li.appendChild(el('p', 'small', when + (stopped > started ? ', ' + R.duration((stopped - started) / 1000) : '')));
          var play = R.playUrl(x.drive_url, window.HUB.videoRelay);
          if (play) {
            var v = el('video'); v.controls = true; v.playsInline = true; v.preload = 'none'; v.src = play;
            v.setAttribute('aria-label', 'The recording of ' + name);
            var miss = el('p', 'small'); miss.hidden = true;
            miss.appendChild(document.createTextNode('It did not play here. '));
            miss.appendChild(link('Open it in Drive', x.drive_url, null, true));
            v.onerror = function () { miss.hidden = false; };
            li.appendChild(v); li.appendChild(miss);
          } else li.appendChild(link('Watch it in Drive', x.drive_url, 'btn-secondary', true));
          list.appendChild(li);
        });
        sec.hidden = !rows.length;
        return rows.length;
      }, function () { return 0; });
  }

  // The Rooms report (SESSION-DESIGN.md, "The rooms afterward"; K1 row 19),
  // for leaders: each launch's rooms, their people with the minutes their
  // Human Shaped was open there, calls for a leader, what each marked to
  // show, its recording, and what it made. Only what was kept: never talk
  // time, and nobody is called absent for having no minutes.
  function drawRoomsReport(cohort, session) {
    var box = $('[data-rooms-report]'), RR = window.RoomsReportLib;
    if (!box || !RR) return;
    box.replaceChildren(); box.hidden = true;
    db.from('groups').select('id, name, prompt, breakout, ended_at, show_pick, record_asked, group_members(user_id)').eq('session_id', session.id).eq('breakout', true).then(function (g) {
      var groups = g.error ? [] : (g.data || []);
      if (!groups.length) return;
      var ids = groups.map(function (x) { return x.id; });
      return Promise.all([
        db.from('live_signals').select('kind, created_at').eq('session_id', session.id).eq('kind', 'rooms'),
        db.from('session_events').select('user_id, kind, detail, at').eq('session_id', session.id).eq('kind', 'here').like('detail', 'room:%').limit(20000),
        db.from('live_requests').select('id, user_id, kind, body, state, created_at, going_by').eq('session_id', session.id).eq('kind', 'help'),
        db.from('room_recordings').select('id, group_id, started_at, drive_url').eq('session_id', session.id),
        db.from('room_recording_declines').select('group_id').in('group_id', ids),
        db.from('workbook_answers').select('group_id, workbook_id, block, value').in('group_id', ids),
        db.from('boards').select('group_id').in('group_id', ids),
        db.from('workbooks').select('id, title, blocks').eq('session_id', session.id),
        db.from('enrollments').select('user_id, profiles(github_login, display_name)').eq('cohort_id', cohort.id),
        db.from('cohort_teachers').select('user_id, profiles(github_login, display_name)').eq('cohort_id', cohort.id),
        db.from('call_guests').select('user_id, name, member_id').eq('cohort_id', cohort.id),
        // Each room's answer and its thread both ways (B2 to B4), and the questions answered.
        db.from('room_posts').select('group_id, kind, user_id, body, check_id, choice, value, created_at, updated_at').in('group_id', ids).order('created_at'),
        db.from('live_checks').select('id, kind, prompt, choices, points').eq('session_id', session.id)
      ]).then(function (res) {
        if (res[1].error || res[2].error) { box.appendChild(el('p', 'small', 'The rooms could not be read.')); box.hidden = false; return; }
        var names = {}, leaders = [], questions = {}, titles = {};
        function nm(e) { return e.profiles ? (e.profiles.display_name || e.profiles.github_login) : 'Someone'; }
        (res[8].data || []).forEach(function (e) { names[e.user_id] = nm(e); });
        (res[9].data || []).forEach(function (e) { names[e.user_id] = nm(e); leaders.push(e.user_id); });
        (res[10].data || []).forEach(function (k) { if (!names[k.user_id]) names[k.user_id] = k.member_id && names[k.member_id] ? names[k.member_id] : (k.name || 'A guest'); });
        (res[7].data || []).forEach(function (w) { titles[w.id] = w.title; (w.blocks || []).forEach(function (b) { if (b && b.key) questions[w.id + ':' + b.key] = b.text; }); });
        function nameOf(id) { return names[id] || 'Someone'; }
        var launches = RR.newestFirst(RR.report({ groups: groups, signals: res[0].data, events: res[1].data, requests: res[2].data, recordings: res[3].data, declined: res[4].data,
          answers: res[5].data, boards: res[6].data, leaders: leaders, nameOf: nameOf, posts: res[11].error ? [] : res[11].data }));
        var checks = {};
        (res[12].error ? [] : res[12].data || []).forEach(function (k) { checks[k.id] = k; });
        drawRoomsLaunches(box, launches, { cohort: cohort, session: session, nameOf: nameOf, questions: questions, titles: titles, checks: checks });
      });
    }, function () {});
  }
  function drawRoomsLaunches(box, launches, o) {
    function clock(t) { return new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); }
    // A link that opens another view of this page at one thing on it.
    function viewLink(text, view, anchor, cls) {
      var u = new URL(location.href);
      u.searchParams.delete('part'); u.searchParams.set('t', view);
      var a = link(text, u.pathname + u.search + '#' + anchor, cls);
      a.addEventListener('click', function (e) {
        if (!K.tabs || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
        e.preventDefault(); K.tabs.go(view);
        var t = document.getElementById(anchor); if (t) t.scrollIntoView({ block: 'start' });
      });
      return a;
    }
    var head = el('div', 'session-rooms-report-head');
    var h = el('h2', null, 'Rooms'); h.id = 'rooms-report-head';
    head.appendChild(h);
    if (U.visibility) head.appendChild(U.visibility('staff'));
    box.appendChild(head);
    // Newest first: the newest launch open, each earlier one folded to its
    // line, opening its cards in place (a test session had 27 launches).
    var older = null;
    launches.forEach(function (l, i) {
      var into = box;
      if (i === 0) { if (launches.length > 1 || l.startedAt) box.appendChild(el('h3', 'session-rooms-launch', l.startedAt ? 'Launched at ' + clock(l.startedAt) : 'Rooms')); }
      else {
        if (!older) { older = el('div', 'session-rooms-older'); older.appendChild(el('h3', 'session-rooms-launch', launches.length === 2 ? 'The launch before' : 'Earlier launches, ' + (launches.length - 1))); box.appendChild(older); }
        // The panel's designed row, never a bare triangle (SESSION-DESIGN.md,
        // The rooms afterward; Controls in the panel, rule 17).
        into = window.PanelControls.disclosure({ title: window.RoomsReportLib.launchLine(l, clock), icon: 'users-three', cls: 'session-rooms-fold' });
        older.appendChild(into);
      }
      var grid = el('div', 'session-rooms-grid');
      l.rooms.forEach(function (r) {
        var card = el('article', 'session-room-report');
        var top = el('div', 'session-room-report-top');
        top.appendChild(el('h4', null, r.name));
        var rec = r.recording;
        if (rec && rec.kind === 'recorded' && rec.ids.length) top.appendChild(viewLink('Recorded', 'recording', 'room-recording-' + rec.ids[0], 'session-room-rec'));
        else if (rec) top.appendChild(el('span', 'small session-room-rec', { recorded: 'Recorded', declined: 'Recording declined', asked: 'Not recorded' }[rec.kind]));
        card.appendChild(top);
        if (r.prompt) card.appendChild(el('p', 'small session-room-prompt', r.prompt));
        var ul = el('ul', 'session-room-people');
        // Only where this room's own rows name someone: never a room nobody
        // opened Human Shaped in, and never time in the main call.
        var headWords = window.RoomsReportLib.peopleHead(r);
        if (headWords) {
          var lab = el('li', 'session-room-people-head');
          lab.appendChild(el('span')); lab.appendChild(el('span', null, headWords));
          ul.appendChild(lab);
        }
        r.people.forEach(function (p) {
          var li = el('li');
          li.appendChild(el('span', null, o.nameOf(p.id)));
          li.appendChild(el('span', 'session-room-minutes', p.minutes ? p.minutes + ' min' : ''));
          ul.appendChild(li);
        });
        card.appendChild(ul);
        if (r.visits.length) card.appendChild(el('p', 'small', 'Visited: ' + r.visits.map(function (v) { return o.nameOf(v.id) + ' ' + v.minutes + ' min'; }).join(', ')));
        r.help.forEach(function (x) { card.appendChild(el('p', 'small session-room-help', window.RoomsReportLib.helpLine(x, o.nameOf, clock))); });
        var shown = window.RoomsReportLib.pickWords(r.pick, o.questions, o.nameOf);
        if (shown) {
          var sp = el('p', 'small session-room-shown');
          sp.appendChild(el('span', 'session-room-label', 'Marked to show'));
          sp.appendChild(document.createTextNode(' ' + shown));
          card.appendChild(sp);
        }
        // The room's answer, as it gave it, with the question it answers (B2).
        if (r.answer) {
          var k = r.answer.check ? (o.checks || {})[r.answer.check] : null;
          var said = k && window.LiveLib ? window.LiveLib.answerText(k, r.answer) : r.answer.body;
          var ap = el('p', 'small session-room-shown');
          ap.appendChild(el('span', 'session-room-label', k ? 'Their answer to “' + k.prompt + '”' : 'Their answer'));
          ap.appendChild(document.createTextNode(' ' + (said || '')));
          card.appendChild(ap);
        }
        // Every message both ways, in order (B4).
        if (r.messages.length) {
          var thread = window.PanelControls.disclosure({ title: r.messages.length === 1 ? '1 message' : r.messages.length + ' messages', icon: 'chat-circle-text', cls: 'session-room-thread' });
          var tl = el('ul', 'session-room-messages');
          r.messages.forEach(function (m) { tl.appendChild(el('li', 'small' + (m.kind === 'reply' ? ' is-reply' : ''), window.RoomsReportLib.messageLine(m, o.nameOf, clock))); });
          thread.appendChild(tl); card.appendChild(thread);
        }
        var work = el('p', 'session-room-work');
        r.workbooks.forEach(function (id) { work.appendChild(viewLink(o.titles[id] || 'Workbook', 'before', 'workbook-' + id, 'btn-secondary small')); });
        if (r.board && window.BoardLib) work.appendChild(link('Board', window.BoardLib.link(o.cohort.slug, o.session, r.id), 'btn-secondary small'));
        if (work.children.length) card.appendChild(work);
        grid.appendChild(card);
      });
      into.appendChild(grid);
    });
    box.hidden = false;
  }

  // A leader starts a workbook here and makes it on its own page.
  function workbookAdd(cohort, session, all) {
    var bar = el('p', 'session-workbook-add'), said = el('span', 'ui-inline-status');
    said.setAttribute('role', 'status');
    var b = U.button('Add a workbook', 'btn-secondary', function () {
      b.disabled = true; U.say(said, 'Adding');
      var pos = all.reduce(function (m, w) { return Math.max(m, w.position + 1); }, 0);
      db.from('workbooks').insert({ cohort_id: cohort.id, session_id: session.id, kind: 'individual', position: Math.min(pos, 99), title: 'A workbook', blocks: [] }).select('id').single().then(function (q) {
        if (q.error) { b.disabled = false; return U.say(said, 'Not added: ' + window.UI.problem(q.error), 'problem'); }
        location.assign('/teach/workbook/?w=' + q.data.id);
      });
    });
    bar.appendChild(b); bar.appendChild(said);
    return bar;
  }

  // How a plan reaches a call (SESSION-DESIGN.md, Run it). The add-on opens a
  // cohort's session by itself in that session's own call, and in any other
  // call through Run another session. Zoom and a Live presentation read a Drive
  // file, so a leader makes a copy once, then updates and opens it.
  var COPY = 'hs-session-copy:';
  function copyOf(session) { try { return JSON.parse(localStorage.getItem(COPY + session.id) || 'null'); } catch (e) { return null; } }
  function keepCopy(session, id) { try { localStorage.setItem(COPY + session.id, JSON.stringify({ id: id, at: new Date().toISOString() })); } catch (e) {} }
  function drawRun(cohort, session, leading) {
    var sec = $('[data-run]'), rows = $('[data-run-rows]');
    sec.hidden = !leading;
    if (!leading) return;
    rows.replaceChildren();
    var meet = U.row({ title: 'Google Meet', meta: safe(session.meet_url) && session.mode !== 'own' ? 'Opens in the session’s call.' : 'No call until a time is chosen.',
      actions: safe(session.meet_url) && session.mode !== 'own' ? [link('Join the call', session.meet_url, 'btn-secondary small', true)] : [] });
    rows.appendChild(meet);
    var said = el('span', 'ui-inline-status'); said.setAttribute('role', 'status');
    var made = copyOf(session);
    var drive = U.row({ title: 'Zoom, Live presentation', meta: 'From a copy in your Drive.',
      status: made ? U.status('file', 'saved') : null,
      detail: made ? el('span', 'ui-row-meta', 'Made ' + new Date(made.at).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })) : null });
    var side = drive.querySelector('.ui-row-side');
    function saveCopy(again) {
      var existing = again ? copyOf(session) : null;
      if (!window.MyDrive || !window.SessionPlan) return U.say(said, 'Google Drive is not available here.', 'problem');
      U.say(said, existing ? 'Updating the copy…' : 'Making the copy…');
      // The Google window opens from this click, before anything is read.
      var token = window.MyDrive.connect();
      Promise.all([token,
        db.from('scenes').select('*').eq('session_id', session.id).order('position'),
        db.from('scene_decks').select('scene_id, body').eq('cohort_id', cohort.id),
        db.from('workbooks').select('id, kind, title, blocks').eq('session_id', session.id).order('position')
      ]).then(function (r) {
        if (r[1].error) throw new Error(window.UI.problem(r[1].error));
        var decks = {}, scenes = r[1].data || [], token2 = r[0];
        (r[2].data || []).forEach(function (d) { decks[d.scene_id] = d.body; });
        // Each slide picture goes into the leader's Drive, link readable, so a
        // call with no account can draw it (A7).
        var jobs = [];
        scenes.forEach(function (sc) {
          var text = decks[sc.id] || sc.slides || '', names = window.SlidesLib ? window.SlidesLib.picNames(text) : [];
          names.forEach(function (name) {
            jobs.push(db.storage.from('deck-pictures').createSignedUrl(cohort.id + '/' + sc.id + '/' + name, 600).then(function (u) {
              if (!u.data || !u.data.signedUrl) throw new Error('A picture could not be read.');
              return fetch(u.data.signedUrl).then(function (x) { if (!x.ok) throw new Error('A picture could not be read.'); return x.blob(); });
            }).then(function (blob) { return window.MyDrive.picture(token2, blob, name); }).then(function (url) {
              decks[sc.id] = String(decks[sc.id] || sc.slides || '').split('(pic:' + name + ')').join('(' + url + ')');
            }));
          });
        });
        U.say(said, jobs.length ? 'Copying ' + jobs.length + (jobs.length === 1 ? ' picture' : ' pictures') + ' to your Drive…' : existing ? 'Updating the copy…' : 'Making the copy…');
        return Promise.all(jobs).then(function () {
          var file = window.SessionPlan.session(lib.sessionTitle(session, cohort), window.SessionPlan.fromScenes(scenes, decks, r[3].data || []));
          if (!file.parts.length) throw new Error('This plan has nothing a call can run yet.');
          return window.MyDrive.put(token2, file, existing ? existing.id : undefined).then(function (saved) { return { file: file, id: (saved && (saved.id || saved)) || (existing && existing.id) }; });
        });
      }).then(function (done) {
        if (typeof done.id === 'string') keepCopy(session, done.id);
        drawRun(cohort, session, leading);
      }, function (e) { U.say(said, e.message, 'problem'); });
    }
    if (made) {
      side.appendChild(link('Open the copy', '/plan/?file=' + encodeURIComponent(made.id), 'btn-secondary small', true));
      side.appendChild(U.button('Update the copy', 'btn-secondary small', function () { saveCopy(true); }));
    } else side.appendChild(U.button('Make a Drive copy', 'btn-secondary small', function () { saveCopy(false); }));
    side.appendChild(said);
    rows.appendChild(drive);
  }

  // A survey about this session is added here and nowhere else, and only when
  // a leader wants one; the cohort's own survey comes at its end. A learner
  // finds one that is open to them as a row with its status.
  function drawSurveyRow(cohort, session, leading) {
    var sec = $('[data-survey-row]'), rows = $('[data-survey-rows]');
    sec.hidden = true; rows.replaceChildren();
    db.from('surveys').select('id, sent_at, closes_at, title').eq('session_id', session.id).order('created_at', { ascending: false }).limit(1).then(function (r) {
      if (r.error) return;
      var made = (r.data || [])[0], now = Date.now();
      if (leading) {
        var state = !made ? null : !made.sent_at ? 'draft' : Date.parse(made.closes_at) > now ? 'open' : 'closed';
        rows.appendChild(U.row({ title: made ? (made.title || 'Survey about this session') : 'Survey about this session', status: state ? U.status('survey', state) : null,
          actions: [made ? link(state === 'draft' ? 'Open the survey' : 'Read the answers', '/teach/surveys/survey/?s=' + made.id, 'btn-secondary small') : link('Add a survey', '/teach/surveys/new/?s=' + session.id, 'btn-secondary small')] }));
        sec.hidden = false;
        return;
      }
      if (made && made.sent_at && Date.parse(made.closes_at) > now) {
        db.from('survey_answers').select('survey_id').eq('survey_id', made.id).eq('user_id', K.me.id).limit(1).then(function (a) {
          var answered = !a.error && (a.data || []).length > 0;
          rows.appendChild(U.row({ title: made.title || 'Survey about this session', status: U.status('survey', answered ? 'answered' : 'open'),
            actions: [link(answered ? 'Change your answers' : 'Answer the survey', '/survey/?s=' + made.id, answered ? 'btn-secondary small' : 'btn-primary small')] }));
          sec.hidden = false;
        });
      }
    });
  }

  // The session's individual workbooks (workbooks, migration 20261111050000):
  // each person answers their own here, saved as they go; a leader reads
  // everyone's answers. Group workbooks are answered in breakout rooms.
  function drawWorkbooks(cohort, session, leading) {
    var box = $('[data-workbooks]');
    if (!box || !window.WorkbookView) return;
    box.replaceChildren();
    db.from('workbooks').select('*').eq('session_id', session.id).order('position').then(function (r) {
      var list = (r.data || []).filter(function (w) { return leading || w.kind === 'individual'; });
      box.hidden = !list.length && !leading;
      if (leading) box.appendChild(workbookAdd(cohort, session, r.data || []));
      if (!list.length) return;
      var ids = list.map(function (w) { return w.id; });
      var answersQ = db.from('workbook_answers').select('*').in('workbook_id', ids);
      if (!leading) answersQ = answersQ.eq('user_id', K.me.id);
      var namesQ = leading ? db.from('enrollments').select('user_id, profiles(github_login, display_name)').eq('cohort_id', cohort.id) : Promise.resolve({ data: [] });
      var groupsQ = leading ? db.from('groups').select('id, name').eq('cohort_id', cohort.id) : Promise.resolve({ data: [] });
      return Promise.all([answersQ, namesQ, groupsQ]).then(function (res) {
        var rows = res[0].data || [], names = {}, rooms = {};
        (res[1].data || []).forEach(function (e) { names[e.user_id] = e.profiles ? (e.profiles.display_name || e.profiles.github_login) : 'Someone'; });
        (res[2].data || []).forEach(function (g) { rooms[g.id] = g.name; });
        list.forEach(function (w) {
          var sec = el('section', 'session-workbook');
          sec.id = 'workbook-' + w.id;
          var head = el('h2', null, w.title);
          sec.appendChild(head);
          if (leading) { sec.appendChild(link('Change', '/teach/workbook/?w=' + w.id, 'btn-secondary small')); }
          if (leading) sec.appendChild(el('p', 'small', w.kind === 'group' ? 'Each breakout room answers it together.' : 'Each person answers their own.'));
          else if (U.visibility) sec.appendChild(U.visibility('teachers', 'Your answers'));
          var body = el('div');
          sec.appendChild(body);
          var mine = rows.filter(function (a) { return a.workbook_id === w.id; });
          if (!(w.blocks || []).length) { body.appendChild(el('p', 'small', 'This workbook’s questions have not come in yet.')); box.appendChild(sec); return; }
          if (leading) {
            window.WorkbookView.summary(body, { workbook: w, answers: mine, image: window.WorkbookView.images(db, w), nameOf: function (a) { return a.group_id ? (rooms[a.group_id] || 'A room') : (names[a.user_id] || 'Someone'); } });
          } else {
            var given = {};
            mine.forEach(function (a) { given[a.block] = a.value; });
            window.WorkbookView.form(body, { workbook: w, answers: given, image: window.WorkbookView.images(db, w), onSave: function (key, value) {
              return db.from('workbook_answers').upsert({ workbook_id: w.id, cohort_id: cohort.id, user_id: K.me.id, block: key, value: value }, { onConflict: 'workbook_id,user_id,block' }).then(function (q) { return q.error ? window.UI.problem(q.error) : null; });
            } });
          }
          box.appendChild(sec);
        });
      });
    });
  }

  // Saved models (model_copies): each person's own copy of a model used as
  // a copy each in this session. Leaders read everyone's, like workbook
  // answers (Ben, December 3, 2026: "Yes, like workbooks"); a learner reads
  // their own. Listed only: opening a model at a saved state needs the stage.
  function drawModelCopies(cohort, session, leading) {
    var box = $('[data-model-copies]'), MM = window.ModelModes;
    if (!box || !MM || !U) return;
    box.replaceChildren(); box.hidden = true;
    if (!leading && !(K.member && K.me)) return;
    var q = db.from('model_copies').select('user_id, value, updated_at').eq('session_id', session.id);
    if (!leading) q = q.eq('user_id', K.me.id);
    var namesQ = leading ? db.from('enrollments').select('user_id, profiles(github_login, display_name)').eq('cohort_id', cohort.id) : Promise.resolve({ data: [] });
    Promise.all([q, namesQ]).then(function (res) {
      if (res[0].error || !(res[0].data || []).length) return;
      var names = {};
      (res[1].data || []).forEach(function (e) { names[e.user_id] = e.profiles ? (e.profiles.display_name || e.profiles.github_login) : 'Someone'; });
      var list = MM.copies(res[0].data, function (id) { return names[id]; });
      if (!list.length) return;
      var head = el('h2', null, 'Saved models'); head.id = 'models-head';
      box.appendChild(head);
      box.appendChild(U.visibility(leading ? 'staff' : 'teachers', leading ? MM.WORDS.theirCopies : 'Your copies'));
      var ul = U.rows();
      list.forEach(function (c) {
        var row = U.row({ title: leading ? c.name : c.slug, meta: (leading ? c.slug + ', saved ' : 'Saved ') + new Date(c.updated).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) });
        ul.appendChild(row);
        var title = row.querySelector(leading ? '.ui-row-meta' : '.ui-row-title');
        if (window.ModelPicker) window.ModelPicker.credit(window.ModelPicker.playUrl(c)).then(function (k) {
          if (k && k.title) title.textContent = leading ? k.title + ', ' + title.textContent.slice(c.slug.length + 2) : k.title;
        });
      });
      box.appendChild(ul);
      box.hidden = false;
    });
  }

  // The session's own words before it, and its readings (sessions.before and
  // sessions.readings, often brought from Course Builder), for everyone.
  // Words a leader or Course Builder wrote, as paragraphs and lists.
  function drawWords(box, text) {
    box.replaceChildren();
    function fill(node, parts) {
      parts.forEach(function (r) {
        var n;
        if (r.href) { n = el('a', null, r.text); n.href = r.href; n.target = '_blank'; n.rel = 'noopener'; }
        else if (r.bold) n = el('strong', null, r.text);
        else if (r.italic) n = el('em', null, r.text);
        else n = document.createTextNode(r.text);
        node.appendChild(n);
      });
      return node;
    }
    lib.blocks(text || '').forEach(function (b) {
      if (b.type === 'p') return box.appendChild(fill(el('p'), b.items[0]));
      var list = el(b.type);
      b.items.forEach(function (it) { list.appendChild(fill(el('li'), it)); });
      box.appendChild(list);
    });
  }

  // What the session practices (sessions.outcomes, named in cohorts.outcomes):
  // a purpose to read before, never a score.
  function drawOutcomes(session, cohort) {
    var list = lib.sessionOutcomes ? lib.sessionOutcomes(session, cohort) : [];
    var ul = $('[data-outcomes]'); ul.replaceChildren();
    $('[data-outcomes-section]').hidden = !list.length || K.leading;
    list.forEach(function (o) {
      var li = el('li');
      li.appendChild(el('strong', null, (/\s/.test(o.name) ? '' : '#') + o.name));
      if (o.text) li.appendChild(el('span', null, ' ' + o.text));
      ul.appendChild(li);
    });
    return list.length;
  }

  // What a session asks of people afterward (sessions.after): everyone reads
  // it in After; its leaders write it there.
  function drawAfterWork(session, leading) {
    var sec = $('[data-afterwork-section]'), f = $('[data-afterwork-form]');
    drawWords($('[data-afterwork-text]'), session.after);
    sec.hidden = !session.after || leading;
    f.hidden = !leading;
    if (!leading) return;
    f.elements.after.value = session.after || '';
    f.onsubmit = function (ev) {
      ev.preventDefault();
      var said = $('[data-afterwork-status]'), v = f.elements.after.value.trim() || null;
      U.say(said, 'Saving');
      db.from('sessions').update({ after: v }).eq('id', session.id).then(function (r) {
        if (r.error) return U.say(said, 'Not saved: ' + window.UI.problem(r.error), 'problem');
        session.after = v;
        U.say(said, 'Saved');
      });
    };
  }

  // A leader writes what comes before the session, its readings, and the
  // cohort outcomes it practices (sessions.before, readings, outcomes).
  function drawBeforeForm(cohort, session, leading) {
    var f = $('[data-before-form]');
    f.hidden = !leading;
    if (!leading || !U.editRows || !window.TeachLib) return;
    var TL = window.TeachLib;
    f.elements.before.value = session.before || '';
    var reads = U.editRows($('[data-readings-edit]'), {
      fields: [{ key: 'title', label: 'Title', max: 300 }, { key: 'url', label: 'Link', type: 'url', placeholder: 'https://' }, { key: 'note', label: 'Note', long: true, max: 1000 }],
      rows: Array.isArray(session.readings) ? session.readings : [], add: 'Add a reading', most: 60
    });
    var checks = $('[data-outcome-checks]'), all = Array.isArray(cohort.outcomes) ? cohort.outcomes.filter(function (o) { return o && o.id && o.name; }) : [];
    var chosen = {};
    (session.outcomes || []).forEach(function (id) { chosen[id] = true; });
    checks.replaceChildren();
    if (!all.length) checks.appendChild(U.empty('The cohort has no outcomes yet'));
    all.forEach(function (o) {
      var lab = el('label', 'check'), box = el('input');
      box.type = 'checkbox'; box.value = o.id; box.checked = !!chosen[o.id];
      lab.appendChild(box); lab.appendChild(document.createTextNode(' ' + o.name));
      checks.appendChild(lab);
    });
    $('[data-outcomes-link]').href = '/teach/cohort/edit/?c=' + cohort.id;
    f.onsubmit = function (ev) {
      ev.preventDefault();
      var said = $('[data-before-status]'), rows = reads.get(), wrong = null;
      rows.forEach(function (r) { wrong = wrong || TL.readingProblem(r); });
      if (wrong) return U.say(said, wrong, 'problem');
      var picked = Array.prototype.map.call(checks.querySelectorAll('input:checked'), function (b) { return b.value; }).slice(0, 60);
      var row = { before: f.elements.before.value.trim() || null, readings: TL.readingsFrom(rows), outcomes: picked };
      U.say(said, 'Saving');
      db.from('sessions').update(row).eq('id', session.id).then(function (r) {
        if (r.error) return U.say(said, 'Not saved: ' + window.UI.problem(r.error), 'problem');
        Object.assign(session, row);
        reads.set(row.readings);
        U.say(said, 'Saved');
      });
    };
  }

  function drawBefore(session, leading) {
    var sec = $('[data-before-section]'), box = $('[data-before-text]'), ul = $('[data-readings]');
    var reads = Array.isArray(session.readings) ? session.readings.filter(function (r) { return r && r.title; }) : [];
    box.replaceChildren(); ul.replaceChildren();
    sec.hidden = leading || (!session.before && !reads.length);
    function fill(node, parts) {
      parts.forEach(function (r) {
        var n;
        if (r.href) { n = el('a', null, r.text); n.href = r.href; n.target = '_blank'; n.rel = 'noopener'; }
        else if (r.bold) n = el('strong', null, r.text);
        else if (r.italic) n = el('em', null, r.text);
        else n = document.createTextNode(r.text);
        node.appendChild(n);
      });
      return node;
    }
    lib.blocks(session.before || '').forEach(function (b) {
      if (b.type === 'p') return box.appendChild(fill(el('p'), b.items[0]));
      var list = el(b.type);
      b.items.forEach(function (it) { list.appendChild(fill(el('li'), it)); });
      box.appendChild(list);
    });
    $('[data-readings-head]').hidden = !reads.length;
    ul.hidden = !reads.length;
    reads.forEach(function (r) {
      var li = el('li');
      if (r.url && safe(r.url)) { var a = el('a', null, r.title); a.href = r.url; li.appendChild(window.UI.external(a)); }
      else li.appendChild(el('span', null, r.title));
      if (r.note) li.appendChild(el('p', 'small', r.note));
      ul.appendChild(li);
    });
  }

  // Work handed in before the session (prep_questions on the session):
  // a learner answers each question privately here, and its leaders read
  // every answer. One plain question per box (Ben, October 28, 2026).
  function drawPrep(cohort, session, leading) {
    var sec = $('[data-prep-section]'), form = $('[data-prep-form]'), list = $('[data-prep-answers]');
    var items = Array.isArray(session.prep_questions) ? session.prep_questions.filter(function (q) { return q && q.id && q.prompt; }) : [];
    // An exchange to reply to is an item too: { kind: 'exchange', token }.
    var exItems = items.filter(function (q) { return q.kind === 'exchange' && /^[0-9a-f]{32}$/.test(q.token || ''); });
    var qs = items.filter(function (q) { return q.kind !== 'exchange'; });
    form.replaceChildren(); list.replaceChildren();
    var exBox = $('[data-prep-exchanges]'); exBox.replaceChildren();
    var adds = $('[data-prep-add]'); adds.replaceChildren(); adds.hidden = !leading;
    sec.hidden = !items.length && !leading;
    if (leading) drawPrepAdd(cohort, session, leading, adds);
    if (!items.length) { if (leading) list.appendChild(U.empty('Nothing to do before this session yet')); return; }
    drawPrepExchanges(exItems, exBox, cohort, leading, session);
    if (leading) {
      if (!qs.length) return;
      $('[data-prep-note]').replaceChildren(U.visibility('staff', 'Everyone’s answers'));
      return Promise.all([
        db.from('prep_answers').select('user_id, question_id, body, updated_at').eq('session_id', session.id),
        db.from('enrollments').select('user_id, profiles(github_login, display_name)').eq('cohort_id', cohort.id).neq('status', 'left')
      ]).then(function (res) {
        if (res[0].error) { list.appendChild(el('p', 'small', 'The answers could not load: ' + window.UI.problem(res[0].error))); return; }
        var names = {}, rows = res[0].data || [];
        (res[1].data || []).forEach(function (e) { names[e.user_id] = e.profiles ? (e.profiles.display_name || e.profiles.github_login) : 'Someone'; });
        var people = Object.keys(names), done = people.filter(function (id) { return rows.some(function (r) { return r.user_id === id; }); });
        var who = el('ul', 'prep-people');
        people.forEach(function (id) {
          var isDone = done.indexOf(id) >= 0, li = el('li', isDone ? 'is-done' : null);
          li.appendChild(U.icon(isDone ? 'check-circle' : 'circle-dashed'));
          li.appendChild(document.createTextNode(names[id]));
          who.appendChild(li);
        });
        list.appendChild(el('p', 'ui-meta-line', done.length + ' of ' + people.length + ' have answered.'));
        list.appendChild(who);
        qs.forEach(function (q) {
          var mine = rows.filter(function (r) { return r.question_id === q.id; });
          var box = el('div', 'session-prep-q');
          var said = el('span', 'part-saved'); said.setAttribute('role', 'status');
          var ask = el('textarea', 'prep-ask'); ask.rows = 1; ask.maxLength = 500; ask.value = q.prompt; ask.setAttribute('aria-label', 'The question');
          var wait = null;
          ask.addEventListener('input', function () {
            clearTimeout(wait);
            wait = setTimeout(function () {
              if (!ask.value.trim()) return;
              q.prompt = ask.value.trim();
              savePrep(session, items).then(function (r) { said.textContent = r.error ? 'Not saved: ' + window.UI.problem(r.error) : 'Saved'; });
            }, 700);
          });
          var head = el('div', 'prep-q-head');
          head.appendChild(ask); head.appendChild(said);
          head.appendChild(removeButton(drop));
          function drop() {
            U.confirm({ title: 'Remove this question?', body: mine.length ? 'Its ' + mine.length + ' answers stay saved, but no one will see them here.' : 'It comes off this session.', action: 'Remove' }).then(function (yes) {
              if (!yes) return;
              session.prep_questions = items.filter(function (x) { return x !== q; });
              savePrep(session, session.prep_questions).then(function () { drawPrep(cohort, session, leading); });
            });
          }
          box.appendChild(head);
          if (!mine.length) box.appendChild(el('p', 'small', 'No answers yet.'));
          mine.forEach(function (r) {
            var p = el('p'); p.appendChild(el('strong', null, (names[r.user_id] || 'Someone') + ': ')); p.appendChild(document.createTextNode(r.body));
            box.appendChild(p);
          });
          list.appendChild(box);
        });
      });
    }
    if (!K.member || !K.me) { sec.hidden = true; return; }
    if (!qs.length) return;
    $('[data-prep-note]').replaceChildren(U.visibility('teachers', 'Your answers'));
    return db.from('prep_answers').select('question_id, body').eq('session_id', session.id).eq('user_id', K.me.id).then(function (r) {
      var had = {};
      (r.data || []).forEach(function (a) { had[a.question_id] = a.body; });
      qs.forEach(function (q) {
        var label = el('label', null, q.prompt);
        var box = el('textarea'); box.name = q.id; box.rows = 3; box.maxLength = 4000; box.value = had[q.id] || '';
        label.appendChild(box); form.appendChild(label);
      });
      var actions = el('div', 'actions'), save = el('button', 'btn-primary', 'Save my answers'), said = el('p', 'small');
      save.type = 'submit'; said.setAttribute('role', 'status');
      actions.appendChild(save); form.appendChild(actions); form.appendChild(said);
      form.onsubmit = function (ev) {
        ev.preventDefault();
        var rows = [], gone = [];
        qs.forEach(function (q) {
          var v = form.elements[q.id].value.trim();
          if (v) rows.push({ session_id: session.id, cohort_id: cohort.id, user_id: K.me.id, question_id: q.id, body: v });
          else if (had[q.id]) gone.push(q.id);
        });
        U.say(said, 'Saving');
        var work = [];
        if (rows.length) work.push(db.from('prep_answers').upsert(rows, { onConflict: 'session_id,user_id,question_id' }));
        if (gone.length) work.push(db.from('prep_answers').delete().eq('session_id', session.id).eq('user_id', K.me.id).in('question_id', gone));
        Promise.all(work).then(function (res) {
          var bad = res.filter(function (x) { return x.error; })[0];
          if (bad) return U.say(said, 'Not saved: ' + window.UI.problem(bad.error), 'problem');
          rows.forEach(function (x) { had[x.question_id] = x.body; });
          gone.forEach(function (id) { delete had[id]; });
          U.say(said, 'Saved. You can change these until the session.');
        });
      };
    });
  }

  function removeButton(fn) { var b = el('button', 'btn-secondary small', 'Remove'); b.type = 'button'; b.addEventListener('click', fn); return b; }
  function savePrep(session, items) { return db.from('sessions').update({ prep_questions: items }).eq('id', session.id); }

  // A leader adds what people do before the session: a question, or a new
  // exchange to reply to.
  function drawPrepAdd(cohort, session, leading, box) {
    var items = Array.isArray(session.prep_questions) ? session.prep_questions : [];
    function put(item) {
      session.prep_questions = items.concat([item]);
      return savePrep(session, session.prep_questions).then(function (r) {
        if (r.error) { U.say(said, 'Not saved: ' + window.UI.problem(r.error), 'problem'); return; }
        drawPrep(cohort, session, leading);
      });
    }
    var said = el('span', 'ui-inline-status'); said.setAttribute('role', 'status');
    var row = el('div', 'actions');
    var q = el('button', 'btn-secondary', 'Add a question'); q.type = 'button';
    q.addEventListener('click', function () { put({ id: 'q' + Date.now().toString(36), prompt: 'A question for everyone' }); });
    // The real new-exchange page, which brings the leader back here with the
    // exchange added (Ben, November 6, 2026: "it should present me with the
    // new exchange interface and not ask me for a link").
    var x = el('a', 'btn-secondary', 'Add an exchange');
    x.href = '/exchange/new/?c=' + encodeURIComponent(cohort.id) + '&s=' + Number(session.number);
    row.appendChild(q); row.appendChild(x); row.appendChild(said);
    box.appendChild(row);
  }

  // Each exchange to reply to before the session: a link, and whether this
  // learner has posted in it; for a leader, how many have.
  function drawPrepExchanges(exItems, box, cohort, leading, session) {
    exItems.forEach(function (q) {
      var row = el('div', 'session-prep-exchange');
      row.appendChild(el('h3', null, q.prompt));
      box.appendChild(row);
      if (leading) {
        var off = el('button', 'btn-secondary small', 'Remove'); off.type = 'button';
        off.addEventListener('click', function () {
          session.prep_questions = session.prep_questions.filter(function (x) { return x !== q; });
          savePrep(session, session.prep_questions).then(function () { drawPrep(cohort, session, leading); });
        });
        row.appendChild(off);
      }
      // Through the exchange function: posts and other people's exchanges
      // cannot be read directly, so a direct read always came back empty.
      db.rpc('exchange', { t: q.token }).then(function (r) {
        if (r.error || !r.data || r.data.private) { row.appendChild(el('p', 'small', 'This exchange could not be found.')); return; }
        var a = el('a', 'btn-secondary', r.data.title); a.href = '/exchange/#' + q.token;
        var acts = el('div', 'actions'); acts.appendChild(a); row.appendChild(acts);
        var posts = r.data.posts || [], maker = r.data.maker && r.data.maker.name;
        if (leading) {
          return db.from('enrollments').select('user_id').eq('cohort_id', cohort.id).neq('status', 'left').then(function (e) {
            var names = [];
            posts.forEach(function (p) { var n = p.author && p.author.name; if (n && n !== maker && names.indexOf(n) < 0) names.push(n); });
            row.appendChild(el('p', 'ui-meta-line', names.length + ' of ' + (e.data || []).length + ' have replied' + (names.length ? ': ' + names.join(', ') : '') + '.'));
          });
        }
        if (K.me) acts.appendChild(U.status('task', posts.some(function (p) { return p.mine; }) ? 'done' : 'todo'));
      });
    });
  }

  function drawPlan(cohort, sessions, session, leading, finished) {
    var box = $('[data-plan]');
    if (!window.ShowBuilder || !window.ShowLib) { box.replaceChildren(U.empty('The plan could not load')); return; }
    function partUrl(id) {
      var u = new URL(lib.sessionUrl(cohort.slug, session.number), location.href);
      u.searchParams.set('t', 'plan');
      if (id) u.searchParams.set('part', id);
      return u.pathname + u.search;
    }
    K.plan = window.ShowBuilder.mount(box, {
      db: db, cohort: cohort, session: session, sessions: sessions, readOnly: !leading,
      agenda: lib.agenda(cohort.session_minutes), turn: window.LiveLib ? window.LiveLib.TURN : [],
      href: partUrl,
      go: function (id) {
        history.pushState({ t: 'plan' }, '', partUrl(id));
        K.plan.part(id);
        studying();
        window.scrollTo(0, 0);
      }
    });
    // What to bring comes from the plan's bring-back part.
    bringReady = db.from('scenes').select('kind, title, config, position').eq('session_id', session.id).order('position').then(function (r) {
      // Bringing your build is the Human Shaped course's; a leader's own course
      // says what comes before a session in its own words (Before this session).
      var bring = lib.course(cohort) ? (r.data || []).filter(function (x) { return (x.kind === 'rooms' || x.kind === 'presenter') && x.config && x.config.prompt; })[0] : null;
      K.partCount = (r.data || []).length;
      var sec = $('[data-bring-section]');
      // What to bring matters only before the session.
      sec.hidden = !bring || !!finished;
      if (bring) $('[data-bring]').textContent = bring.config.prompt;
      return bring || null;
    });
  }

  // What came of a session, for its leaders: what was answered, and what they
  // heard. Nothing is scored, because a question here has no right answer.
  // What happened, from what was kept. A leader reads everyone; a learner's
  // reads return only their own rows, so they see what is kept about them.
  function drawStory(cohort, session, leading) {
    var box = $('[data-story]'), L = window.SessionStoryLib, R = window.ReactLib;
    box.replaceChildren();
    Promise.all([
      db.from('session_events').select('user_id, kind, detail, at').eq('session_id', session.id).order('at').limit(5000),
      db.from('live_checks').select('id').eq('session_id', session.id),
      db.from('live_answers').select('user_id, check_id').eq('cohort_id', cohort.id),
      db.from('live_requests').select('user_id').eq('session_id', session.id),
      db.from('live_queue').select('user_id, shown_at').eq('session_id', session.id),
      db.from('enrollments').select('user_id, profiles(github_login, display_name)').eq('cohort_id', cohort.id),
      db.from('session_talk').select('user_id, name, started_s, ended_s').eq('session_id', session.id).limit(5000),
      db.from('session_reads').select('state, read_seconds').eq('session_id', session.id).maybeSingle(),
      db.from('cohort_teachers').select('user_id, profiles(github_login, display_name)').eq('cohort_id', cohort.id),
      db.from('session_words').select('user_id, name, started_s, body').eq('session_id', session.id).order('started_s').limit(5000),
      // Google Drive's own transcript, ready minutes after the recording, until
      // the runner's (with who said what) arrives. Leaders only: it has no names.
      leading ? db.from('session_captions').select('started_s, body').eq('session_id', session.id).order('started_s').limit(5000) : Promise.resolve({ data: [] })
    ]).then(function (res) {
      if (res.some(function (r) { return r.error; })) { box.appendChild(el('p', 'small', 'What happened could not be read.')); return; }
      var ids = res[1].data.map(function (k) { return k.id; }), names = {};
      res[5].data.concat(res[8].data).forEach(function (e) {
        if (leading || e.user_id === K.me.id) names[e.user_id] = e.profiles ? (e.profiles.display_name || e.profiles.github_login) : 'Someone';
      });
      if (K.me && !names[K.me.id] && !leading) names[K.me.id] = 'You';
      var talk = res[6].data, read = res[7].data;
      var who = L.people({ names: names, events: res[0].data, talk: talk, requests: res[3].data, queue: res[4].data,
        answers: res[2].data.filter(function (a) { return ids.indexOf(a.check_id) >= 0; }) });
      var stops = leading ? L.stops(res[0].data) : [];
      var words = L.said(res[9].data, names);
      if (!words.length && res[10] && !res[10].error && res[10].data.length) words = res[10].data.map(function (c) {
        var m = Math.floor(c.started_s / 60), sec = c.started_s % 60;
        return { who: '', at: m + ':' + (sec < 10 ? '0' : '') + sec, text: c.body };
      });
      if (!who.length && !stops.length && !words.length) { box.appendChild(U.empty('Nothing was kept from this session')); return; }
      if (stops.length) {
        box.appendChild(el('h3', null, 'How it moved'));
        var ol = el('ol', 'session-story-stops');
        stops.forEach(function (x) {
          var li = el('li'); li.appendChild(el('span', null, x.scene || x.stage));
          li.appendChild(el('span', 'small', x.minutes + ' min'));
          ol.appendChild(li);
        });
        box.appendChild(ol);
      }
      box.appendChild(el('h3', null, leading ? 'What was kept, by person' : 'What was kept about you'));
      // Talk covers only what was recorded, and rooms never are.
      if (read && read.read_seconds) box.appendChild(el('p', 'small', 'Speaking is from ' + L.spoken(read.read_seconds) + ' of recording. Breakout rooms are never counted.'));
      // A leader's own share of the talking, as a mirror for them alone.
      var mine = leading && window.ReplayLib ? window.ReplayLib.share(talk, K.me.id) : null;
      if (mine != null) {
        var mirror = el('p', 'session-talk-mirror');
        mirror.appendChild(el('strong', null, 'You did ' + mine + ' percent of the talking.'));
        box.appendChild(mirror);
      }
      who.forEach(function (p) {
        var card = el('div', 'session-prep-q');
        if (leading) card.appendChild(el('h4', null, p.name));
        var facts = [];
        if (p.spoke) facts.push(['Speaking', L.spoken(p.spoke)]);
        if (p.minutes) facts.push(['Add-on open', p.minutes + ' min']);
        if (p.reactions.length) facts.push(['Reactions', p.reactions.map(function (r) { var d = R && R.reaction(r[0]); return (d ? d.label : r[0]) + ' ' + r[1]; }).join(', ')]);
        if (p.answers) facts.push(['Answers', String(p.answers)]);
        if (p.requests) facts.push(['Requests', String(p.requests)]);
        if (p.shown) facts.push(['Work shown', String(p.shown)]);
        card.appendChild(U.facts(facts));
        box.appendChild(card);
      });
      // A name on a tile the site cannot connect to anyone: asked once.
      if (leading) L.others(talk).forEach(function (o) {
        var card = el('div', 'session-prep-q');
        card.appendChild(el('h4', null, o.name));
        card.appendChild(U.facts([['Speaking', L.spoken(o.spoke)]]));
        if (o.name === L.UNMATCHED) { box.appendChild(card); return; }
        var pick = el('select'); pick.setAttribute('aria-label', 'Who is ' + o.name + '?');
        pick.appendChild(new Option('Who is this?', ''));
        Object.keys(names).sort(function (a, b) { return names[a].localeCompare(names[b]); }).forEach(function (id) { pick.appendChild(new Option(names[id], id)); });
        pick.addEventListener('change', function () {
          if (!pick.value) return;
          db.rpc('name_speaker', { s: session.id, label: o.name, member: pick.value }).then(function (r) {
            if (r.error) { card.appendChild(el('p', 'small', 'Not saved: ' + window.UI.problem(r.error))); return; }
            drawStory(cohort, session, leading);
          });
        });
        var field = el('div', 'cohort-form session-who'); field.appendChild(pick);
        card.appendChild(field);
        box.appendChild(card);
      });
      if (words.length) drawSaid(box, words, leading);
    });
  }

  // Each learner's moments in this session (their answers, the builds they
  // showed, the models they saved, their own workbook answers; a room's
  // workbook answer is no one learner's) with the feedback on each, and for a
  // leader, Feedback on any of them (SESSION-DESIGN.md, "Feedback on a
  // moment"). A learner sees only their own; nothing is counted or compared.
  function drawMoments(cohort, session, leading) {
    var box = $('[data-moments]'), MF = window.MomentFeedback, ML = window.MomentFeedbackLib, LL = window.LiveLib, FB = K.feedback;
    if (!box || !MF || !ML) return;
    box.hidden = true;
    var answersQ = db.from('live_answers').select('check_id, user_id, choice, body, value, created_at').eq('cohort_id', cohort.id);
    var queueQ = db.from('live_queue').select('id, user_id, note, url, shown_at').eq('session_id', session.id).not('shown_at', 'is', null);
    var copiesQ = db.from('model_copies').select('user_id, slug, v, updated_at').eq('session_id', session.id);
    // Workbooks are read on their own, so the moments still come when they cannot be.
    var booksQ = db.from('workbooks').select('id, kind, title, blocks').eq('session_id', session.id).eq('kind', 'individual').then(function (r) {
      var books = r.error ? [] : r.data || [];
      if (!books.length) return { books: [], answers: [] };
      var q = db.from('workbook_answers').select('id, workbook_id, user_id, block, value, updated_at').in('workbook_id', books.map(function (w) { return w.id; })).not('user_id', 'is', null);
      if (!leading) q = q.eq('user_id', K.me.id);
      return q.then(function (a) { return { books: books, answers: a.error ? [] : a.data || [] }; });
    }, function () { return { books: [], answers: [] }; });
    if (!leading) { answersQ = answersQ.eq('user_id', K.me.id); queueQ = queueQ.eq('user_id', K.me.id); copiesQ = copiesQ.eq('user_id', K.me.id); }
    Promise.all([
      db.from('live_checks').select('id, prompt, kind, choices, created_at').eq('session_id', session.id),
      answersQ, queueQ, copiesQ,
      db.from('enrollments').select('user_id, profiles(github_login, display_name)').eq('cohort_id', cohort.id).neq('status', 'left'),
      db.from('cohort_teachers').select('user_id, profiles(github_login, display_name)').eq('cohort_id', cohort.id),
      FB.ready.then(function () { return { data: null }; }, function (e) { return { error: e }; }),
      booksQ
    ]).then(function (res) {
      if (res.some(function (r) { return r.error; })) return;
      var checks = res[0].data, prompts = {}, names = {}, learners = [], titles = {}, wb = res[7];
      checks.forEach(function (k) { prompts[k.id] = k.prompt; });
      wb.answers.forEach(function (a) {
        var w = wb.books.filter(function (x) { return x.id === a.workbook_id; })[0];
        var b = w && (w.blocks || []).filter(function (x) { return x.key === a.block; })[0];
        if (b) prompts[a.id] = b.text;
      });
      res[4].data.concat(res[5].data).forEach(function (e) { names[e.user_id] = e.profiles ? (e.profiles.display_name || e.profiles.github_login) : 'Someone'; });
      res[4].data.forEach(function (e) { if (e.user_id !== K.me.id) learners.push(e.user_id); });
      function momentsOf(id) {
        return ML.moments({ learner: id, checks: checks, answers: res[1].data, queue: res[2].data, copies: res[3].data, workbooks: wb.books, workbookAnswers: wb.answers,
          answerText: function (k, a) { return LL ? (LL.answerText(k, a) || '') : (a.body || ''); } });
      }
      // Whose moments a leader is reading: anyone with a moment or a note.
      var people = leading ? learners.filter(function (id) { return momentsOf(id).length || FB.notes.some(function (n) { return n.learner_id === id; }); })
        .sort(function (a, b) { return names[a].localeCompare(names[b]); }) : [K.me.id];
      // A link to one note (a reply waiting on a leader's home, or their GitHub notice) opens beside it.
      var linked = query.get('note') ? FB.notes.filter(function (n) { return n.id === query.get('note'); })[0] : null;
      if (leading && linked && K.momentsOf == null) K.momentsOf = linked.learner_id;
      if (leading && people.indexOf(K.momentsOf) < 0) K.momentsOf = people[0];
      function secondOf(at) { return window.ReplayLib && session.recording_started_at ? window.ReplayLib.second(at, session.recording_started_at, null) : null; }
      function recordingAt(n) {
        if (n.at_s == null || !safe(session.recording_url)) return null;
        var clock = window.SessionStoryLib ? window.SessionStoryLib.clock(n.at_s) : String(n.at_s);
        var a = link(clock, lib.sessionUrl(cohort.slug, session.number) + '&t=recording&at=' + Math.floor(n.at_s));
        a.setAttribute('aria-label', 'Watch from ' + clock);
        return a;
      }
      function noteOpts() { return { store: FB, me: K.me, leading: leading, names: names, at: recordingAt }; }
      function paint() {
        box.replaceChildren();
        var who = leading ? K.momentsOf : K.me.id;
        var got = who ? ML.attach(momentsOf(who), FB.notes, who) : { moments: [], loose: [] };
        box.hidden = !people.length || (!got.moments.length && !got.loose.length && !(leading && FB.notes.length));
        if (box.hidden) return;
        var head = el('h2', null, leading ? 'Moments' : 'Your moments'); head.id = 'moments-head';
        box.appendChild(head);
        var vis = el('p', 'ui-meta-line'); vis.appendChild(U.visibility(leading ? 'them' : 'teachers')); box.appendChild(vis);
        if (leading && people.length) {
          var bar = el('div', 'replay-bar cohort-form'), pick = el('select');
          pick.setAttribute('aria-label', 'Whose moments');
          people.forEach(function (id) { pick.appendChild(new Option(names[id], id)); });
          pick.value = who;
          pick.addEventListener('change', function () { K.momentsOf = pick.value; paint(); });
          bar.appendChild(pick); box.appendChild(bar);
        }
        var list = el('ol', 'moment-list');
        got.moments.forEach(function (m) {
          var li = el('li', 'moment');
          var what = el('p', 'moment-what');
          what.appendChild(el('span', 'replay-kind', { answer: 'Answer', shown: 'Build shown', model: 'Saved model', workbook: 'Workbook' }[m.kind]));
          var title = el('span', null, m.kind === 'model' ? (titles[m.slug] || m.slug) : (m.title || (m.kind === 'shown' ? 'A build' : '')));
          what.appendChild(document.createTextNode(' ')); what.appendChild(title);
          li.appendChild(what);
          if (m.kind === 'model' && window.ModelPicker && !titles[m.slug]) window.ModelPicker.credit(window.ModelPicker.playUrl(m)).then(function (k) { if (k && k.title) { titles[m.slug] = k.title; title.textContent = k.title; } });
          if ((m.kind === 'answer' || m.kind === 'workbook') && m.text) li.appendChild(el('p', 'moment-text', m.text));
          if (m.kind === 'shown' && safe(m.url)) { var p = el('p', 'moment-text'); p.appendChild(link(m.url.replace(/^https:\/\//, ''), m.url, null, true)); li.appendChild(p); }
          m.notes.forEach(function (n) { li.appendChild(MF.note(n, noteOpts())); });
          if (leading) {
            var acts = el('p', 'moment-acts');
            acts.appendChild(U.button('Feedback', 'link-button', function () {
              var at = secondOf(m.at);
              MF.write({ store: FB, cohort: cohort, session: session, learner: who, name: names[who], moment: m.key, at_s: at, label: ML.about({ moment: m.key }, prompts, false), outcomes: lib.sessionOutcomes ? lib.sessionOutcomes(session, cohort) : [], after: acts });
            }));
            li.appendChild(acts);
          }
          list.appendChild(li);
        });
        if (got.moments.length) box.appendChild(list);
        // Notes on a second of the recording, or on a moment since emptied.
        if (got.loose.length) {
          box.appendChild(el('h3', null, 'In the recording'));
          var ul = el('ul', 'moment-list');
          got.loose.forEach(function (n) { var li = el('li', 'moment'); li.appendChild(MF.note(n, noteOpts())); ul.appendChild(li); });
          box.appendChild(ul);
        }
        if (leading) {
          var drafts = el('section', 'replay-drafts');
          MF.drafts(drafts, { store: FB, me: K.me, names: names, at: recordingAt, compact: true });
          box.appendChild(drafts);
        }
      }
      paint();
      FB.on(paint);
      // The page may still be drawing its views; scroll once the note is in one.
      var tries = 20;
      if (linked) (function bring() {
        var at = document.getElementById('note-' + linked.id);
        if (at && at.offsetParent) return at.scrollIntoView({ block: 'center' });
        if (--tries > 0) setTimeout(bring, 150);
      })();
    });
  }

  // Closed until asked for: it is the longest thing here, and the most personal.
  function drawSaid(box, words, leading) {
    var fold = el('details', 'session-said');
    fold.appendChild(el('summary', null, leading ? 'What was said' : 'What you said'));
    var note = el('p', 'ui-meta-line');
    note.appendChild(leading ? U.visibility('staff', 'Everyone’s words') : U.visibility('teachers', 'Your words'));
    fold.appendChild(note);
    fold.appendChild(el('p', 'small', words.length && !words[0].who ? 'Google Drive wrote this from the recording, without names. Who said what comes later, from the full reading.' : 'Software wrote this from the recording, so a word or a name can be wrong.'));
    var list = el('ol');
    words.forEach(function (w) {
      var li = el('li');
      var head = el('p', 'session-said-who');
      if (leading && w.who) head.appendChild(el('strong', null, w.who));
      head.appendChild(el('span', 'small', w.at));
      li.appendChild(head);
      li.appendChild(el('p', null, w.text));
      list.appendChild(li);
    });
    fold.appendChild(list);
    box.appendChild(fold);
  }

  function drawAfter(cohort, session) {
    var box = $('[data-after-answers]'), f = $('[data-heard-form]'), said = $('[data-heard-message]');
    box.replaceChildren();
    f.hidden = !('heard' in session);
    f.elements.heard.value = session.heard || '';
    f.onsubmit = function (ev) {
      ev.preventDefault();
      U.say(said, 'Saving');
      db.from('sessions').update({ heard: f.elements.heard.value.trim() || null }).eq('id', session.id).then(function (r) {
        U.say(said, r.error ? 'Not saved: ' + window.UI.problem(r.error) : 'Saved', r.error ? 'problem' : undefined);
      });
    };
    Promise.all([
      db.from('live_checks').select('*').eq('session_id', session.id),
      db.from('live_answers').select('*').eq('cohort_id', cohort.id),
      db.from('enrollments').select('user_id, profiles(github_login, display_name)').eq('cohort_id', cohort.id)
    ]).then(function (res) {
      if (res[0].error || res[1].error) { box.appendChild(el('p', 'small', 'The answers could not be read.')); return; }
      var names = {};
      (res[2].data || []).forEach(function (e) { names[e.user_id] = e.profiles ? (e.profiles.display_name || e.profiles.github_login) : 'Someone'; });
      var ids = res[0].data.map(function (k) { return k.id; });
      var rows = (res[1].data || []).filter(function (a) { return ids.indexOf(a.check_id) >= 0; });
      var checks = window.TeachLib.checkAnswers(res[0].data, rows, function (id) { return hidingNames() ? null : (names[id] || 'Someone'); });
      if (!checks.length) box.appendChild(U.empty('No questions were asked in this session'));
      else box.appendChild(hideNamesSwitch(function () { drawAfter(cohort, session); }));
      checks.forEach(function (k) {
        var card = el('div', 'session-prep-q');
        card.appendChild(el('h3', null, k.prompt));
        if (!k.answers.length) card.appendChild(el('p', 'small', 'No answers.'));
        k.answers.forEach(function (a) {
          var p = el('p'); if (a.name) p.appendChild(el('strong', null, a.name + ': ')); p.appendChild(document.createTextNode(a.text));
          card.appendChild(p);
        });
        box.appendChild(card);
      });
    });
  }

  // A leader's own fields for the session: its title, the challenge in
  // their words, and the recording once there is one.
  // Each thing a leader can change sits where it shows: the title on the
  // title, what comes before the next session under the plan, and the
  // recording's link, which the recorder fills in, with what came of it.
  function drawEdits(s, cohort) {
    K.editing = s;
    var title = $('[data-title-form]'), dlg = $('[data-change]'), rec = $('[data-recording-form]');
    rec.elements.recording_url.value = s.recording_url || '';
    var head = $('[data-title]');
    // A custom cohort's session also has its own date and time, and can be
    // deleted with what is in it, after a confirm that counts it.
    var custom = cohort.schedule === 'custom', TL = window.TeachLib;
    $('[data-when-fields]').hidden = !custom;
    $('[data-remove-session]').hidden = !(custom || (window.DeleteLib && window.DeleteLib.marked(K.editing.title))) || !window.DeleteFlow;
    function open(on) {
      if (on && !dlg.open) { if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', ''); }
      if (!on && dlg.open) { if (dlg.close) dlg.close(); else dlg.removeAttribute('open'); }
    }
    function fill() {
      var now = K.editing;
      title.elements.title.value = now.title && now.title !== lib.sessionName(now.number, cohort) ? now.title : '';
      title.elements.scope.value = now.scope || '';
      title.elements.own.checked = now.mode === 'own';
      if (custom) {
        var at = now.starts_at && TL ? TL.zonedParts(now.starts_at, cohort.time_zone) : { date: '', time: '' };
        title.elements.date.value = at.date; title.elements.time.value = at.time;
        title.elements.when.value = at.date ? 'date' : 'poll';
      }
    }
    var change = $('[data-change-open]');
    function show() { fill(); open(true); title.elements.title.focus(); }
    if (change) change.addEventListener('click', show);
    // Closing the dialog any way (Escape, a click on the backdrop, Cancel) leaves the page as it was.
    dlg.addEventListener('click', function (ev) { if (ev.target === dlg) open(false); });
    if (/[?&]edit=1/.test(location.search)) { show(); history.replaceState(null, '', lib.sessionUrl(cohort.slug, s.number)); }
    $('[data-remove-session]').onclick = function () {
      var F = window.DeleteFlow, say = $('[data-title-status]');
      F.ask(db, 'session', K.editing.id, lib.sessionTitle(K.editing, cohort)).then(function (yes) {
        if (!yes) return;
        U.say(say, 'Deleting');
        return F.run(db, 'session', K.editing.id).then(function () {
          location.assign('/cohort/?c=' + encodeURIComponent(cohort.slug) + '&t=sessions');
        });
      }).catch(function (e) { U.say(say, 'Not deleted: ' + window.DeleteLib.refusal(e), 'problem'); });
    };
    $('[data-title-cancel]').onclick = function () { open(false); };
    function save(patch, said, done) {
      U.say(said, 'Saving');
      db.from('sessions').update(patch).eq('id', K.editing.id).then(function (r) {
        if (r.error) { U.say(said, 'Not saved: ' + window.UI.problem(r.error), 'problem'); return; }
        Object.assign(K.editing, patch);
        U.say(said, 'Saved');
        if (done) done();
      });
    }
    title.onsubmit = function (ev) {
      ev.preventDefault();
      var patch = { title: title.elements.title.value.trim() || lib.sessionName(K.editing.number, cohort), scope: title.elements.scope.value.trim() || null, mode: title.elements.own.checked ? 'own' : 'call' };
      var modeMoved = patch.mode !== (K.editing.mode || 'call');
      if (custom) {
        var d = title.elements.when.value === 'date' ? title.elements.date.value : '', t = title.elements.time.value;
        if (title.elements.when.value === 'date' && (!d || !t)) return U.say($('[data-title-status]'), 'Choose a date and a time, or choose Not decided yet.', 'problem');
        patch.starts_at = d && t && TL ? TL.zonedToUtc(d, t, cohort.time_zone).toISOString() : null;
      }
      save(patch, $('[data-title-status]'), function () {
        if (custom || modeMoved) return location.reload();
        head.textContent = lib.sessionTitle(K.editing, cohort);
        $('[data-scope]').textContent = K.editing.scope || ''; $('[data-scope]').hidden = !K.editing.scope;
        open(false);
      });
    };
    rec.onsubmit = function (ev) {
      ev.preventDefault();
      var link = rec.elements.recording_url.value.trim(), said = $('[data-recording-status]');
      if (link && !safe(link)) { U.say(said, 'A recording link starts with https://', 'problem'); return; }
      // Another recording starts at another time, so its moments line up again.
      var patch = { recording_url: link || null };
      if ((link || null) !== (K.editing.recording_url || null)) patch.recording_started_at = null;
      save(patch, said);
    };
  }

  var again = $('[data-reload]'); if (again) again.addEventListener('click', load);
  load();
})();
