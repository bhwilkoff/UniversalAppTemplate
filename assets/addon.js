// The Meet add-on's side panel (/addon/), inside Google Meet.
//
// I want the teacher to be able to run a session from inside Meet,
// without a second window, and without the panel ever asking which
// cohort this is: Meet tells it the call's code (getMeetingInfo), and the
// code is in the meet_url of the cohort's sessions, or of one group's room
// (AddonLib.findRoom). The panel is laid out as the run of show (R1,
// research/notes/run-of-show-design.md): the session's scenes as a
// timeline, the current one open with what it needs, drawn by the same
// component as /live/ (ShowView), for the teacher's view or the student's.
//
// Signing in. Meet frames this page, so its storage is kept apart from
// humanshaped.org's (storage partitioning), and GitHub cannot be framed.
// So, in order: a session this panel already has; the Storage Access API,
// which lets the panel use the humanshaped.org sign-in this browser
// already has; a small window to /account/?handoff=meet that signs in and
// hands the session back with postMessage (this origin only, from the
// window it opened, and only the two Supabase tokens); and, if none of
// those work, a link to open the panel in a new tab.
//
// What it never does: record, measure, or join the call as a
// participant. It reads the meeting code and nothing else from Meet.
//
// Outside Meet, opened as /addon/?c=<slug>&s=<number>, it draws the same
// panel for that session, for learners until Google approves the add-on
// for everyone (Ben, October 23, 2026: "a button for learners ... that
// opens up a page with the features that will be available in the add-on
// once it [is] approved"). Leaders run sessions from the add-on in Meet.
(function () {
  var root = document.querySelector('[data-addon]');
  if (!root) return;
  var A = window.AddonLib, lib = window.CohortLib, L = window.LiveLib;
  // The words for this kind of session (PanelWords): a weekly cohort builds
  // apps; a cohort of its own shape is any course, and takes the open room's.
  function sessionKind() { return S.cohort && S.cohort.schedule === 'custom' ? 'open' : 'cohort'; }
  function W() { return window.PanelWords.words(sessionKind()); }
  var cfg = window.MEET_ADDON || {};
  var POLL = 15000;

  function $(s) { return root.querySelector(s); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  // Every control in the panel is a PanelControls control (ADDON-DESIGN.md,
  // "Controls in the panel"): v names its weight (primary, tonal, outline,
  // text, icon, danger) and the words choose its icon.
  var PC = window.PanelControls;
  function button(label, v, onClick, extra) { return PC.b(label, v, onClick, extra); }
  function show(state) { root.querySelectorAll('.account-state').forEach(function (s) { s.hidden = s.getAttribute('data-state') !== state; }); }
  function fail(m) { $('[data-error-text]').textContent = m; show('error'); }
  function safe(u) { return /^https:\/\//.test(u || '') ? u : null; }
  function newTab(a) { a.target = '_blank'; a.rel = 'noopener'; return a; }

  if (!window.supabase || !window.HUB || !A || !lib || !L || !window.ShowView) return fail('The panel could not load all of its parts. Close it and open it again.');

  // ------------------------------------------------------------------
  // Inside Meet, or not
  // ------------------------------------------------------------------

  var framed = false;
  try { framed = window.self !== window.top; } catch (e) { framed = true; }
  // Meet always frames the panel from another site; a frame from this
  // site's own pages (a narrow preview) is the page outside Meet.
  if (framed) { try { if (window.top.location.origin === location.origin) framed = false; } catch (e) { /* another site: Meet */ } }
  var side = null;          // Meet's side panel client
  var query = new URLSearchParams(location.search);
  var standalone = !framed && !!query.get('c');
  var standaloneSlug = query.get('c') || '';
  var standaloneNumber = /^\d{1,2}$/.test(query.get('s') || '') ? Number(query.get('s')) : null;
  // In a Zoom meeting (ADDON-DESIGN.md, "In Zoom", model): assets/zoom-side.js
  // stands in for Meet's side panel client; anywhere else it is absent.
  var ZOOM = !!(window.HSZoomSide && window.HSZoomSide.active);
  if (!standalone && !ZOOM && (!framed || !window.meet || !window.meet.addon)) { show('outside'); return; }
  if (standalone) root.classList.add('addon-standalone');

  function withTimeout(p, ms) {
    return Promise.race([p, new Promise(function (_, no) { setTimeout(function () { no(new Error('timeout')); }, ms); })]);
  }

  // ------------------------------------------------------------------
  // Signing in
  // ------------------------------------------------------------------

  // The panel's own storage first. A second client is made only when the
  // browser lends the panel humanshaped.org's own storage.
  var db = (window.HUB.client ? window.HUB.client() : window.supabase.createClient(window.HUB.url, window.HUB.key));
  var popup = null, popupWatch = null, borrowed = false;

  function siteStorage() {
    if (!document.requestStorageAccess) return Promise.resolve(null);
    return document.requestStorageAccess({ localStorage: true }).then(function (handle) {
      return handle && handle.localStorage ? handle.localStorage : null;
    }, function () { return null; });
  }
  function sessionOf(client) {
    return client.auth.getSession().then(function (s) { return s.data && s.data.session ? s.data.session : null; }, function () { return null; });
  }
  function useSiteSignIn(quiet) {
    var status = $('[data-signin-status]');
    return siteStorage().then(function (store) {
      if (!store) {
        if (!quiet) { status.textContent = 'Your browser did not let the panel use it, so sign in with GitHub in a small window instead.'; $('[data-fallback]').hidden = false; }
        return null;
      }
      // The same storage holds the Drive token /plan/ shared (A7).
      if (window.MyDrive && window.MyDrive.adopt) window.MyDrive.adopt(store, {});
      var client = window.supabase.createClient(window.HUB.url, window.HUB.key, { auth: { storage: store } });
      return sessionOf(client).then(function (s) {
        if (s) { db = client; borrowed = true; return s; }
        if (!quiet) status.textContent = 'You are not signed in on humanshaped.org in this browser yet, so sign in with GitHub in a small window instead.';
        return null;
      });
    });
  }

  // After Sign out, the panel stays signed out until the person signs in
  // again, rather than quietly borrowing the site's sign-in.
  var OUT = 'hs-addon-signed-out';
  function signedOutOnPurpose() { try { return localStorage.getItem(OUT) === '1'; } catch (e) { return false; } }
  // A guest's own session gives way to a real sign-in once the browser has
  // lent the panel humanshaped.org's: a member should never stay a guest.
  function signIn() {
    return sessionOf(db).then(function (s) {
      if (s && !s.user.is_anonymous) return s;
      if (signedOutOnPurpose()) return s;
      return useSiteSignIn(true).then(function (site) { return site || s; });
    });
  }

  // Google sign-in beside GitHub (DECISIONS.md): signed out, the panel
  // offers Google's One Tap and its button (what Meet asks of add-ons),
  // beside GitHub. Someone signed in without GitHub links it once in a
  // small window, because cohorts work through GitHub.
  var GL = window.GoogleSignInLib, ACL = window.AccountChipLib;
  var current = null;      // the session to lend the link window
  function signedOut() {
    show('signed-out');
    $('[data-as-guest]').hidden = standalone || ZOOM;
    // In Zoom, Google's sign-in can't open in the app's frame: GitHub signs
    // in through the person's own browser instead (Sign in with GitHub).
    if (ZOOM) return;
    if (!window.HSGoogle || !GL) return;
    window.HSGoogle.mount({
      db: db, button: $('[data-google-signin]'), prompt: true,
      theme: document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark',
      onSession: function (s) { if (s) proceed(s); },
      onError: function (e) { $('[data-signin-status]').textContent = 'Google sign-in did not finish: ' + (e && e.message ? e.message : e) + '.'; }
    });
  }
  function proceed(session) {
    // Signing in after coming in as a guest: start over as that person.
    if (S.me && S.me.id !== session.user.id) { location.reload(); return; }
    current = session;
    try { localStorage.removeItem(OUT); } catch (e) {}
    // A tab without a GitHub token gets a fresh one first (GitHubToken).
    if (window.GitHubToken) window.GitHubToken.ensure(db, session);
    // A Google account the site has not seen yet makes an empty account.
    // Before it opens, the person may sign in with GitHub once, and that
    // Google account leads to their own cohorts from then on (migration
    // 20261112060000). "Not now" goes on, and is remembered for this account.
    if (!GL || !ACL || session.user.is_anonymous || laterFor(session.user.id)) return start(session);
    var uid = session.user.id;
    // GitHub is never asked for here (GOOGLE-COHORT-DESIGN.md, A5): a Google
    // account that is a member is in. One with nothing in it may be a member
    // under another account, so it gets one choice row; Not now goes on as a
    // guest, which the call's link already makes it.
    return Promise.all([
      db.from('profiles').select('github_login, display_name, avatar_url').eq('id', uid).maybeSingle(),
      db.from('enrollments').select('cohort_id', { count: 'exact', head: true }).eq('user_id', uid).neq('status', 'left'),
      db.from('cohort_teachers').select('cohort_id', { count: 'exact', head: true }).eq('user_id', uid)
    ]).then(function (r) {
      if (r[0].error || r[1].error || r[2].error) return start(session);
      var p = r[0].data;
      if (!ACL.offersMerge({ github: !!(p && p.github_login), leads: r[2].count > 0, enrollments: r[1].count })) return start(session);
      // Only a cohort's own call asks: any other call is an open room, which
      // needs no account at all (BUILDER-LOOP A5).
      return strangerCall().then(function (code) { return code ? start(session) : askAboutOtherAccount(session, p); });
    }, function () { start(session); });
  }
  function laterKey(uid) { return 'hs-github-later-' + uid; }
  function laterFor(uid) { try { return localStorage.getItem(laterKey(uid)) === '1'; } catch (e) { return false; } }
  function askAboutOtherAccount(session, profile) {
    var host = $('[data-state="link-github"] [data-account-chip]');
    if (host && window.AccountChip) {
      window.AccountChip.mount(host, { user: session.user, profile: profile, db: db, onSwitch: function () { $('[data-sign-out]').click(); } });
    }
    show('link-github');
  }
  $('[data-other-google]').addEventListener('click', function () {
    var button = this, status = $('[data-link-status]');
    button.disabled = true;
    window.MergeAccounts.otherGoogle({
      db: db, theme: document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark',
      chooser: $('[data-other-chooser]'), status: function (t) { status.textContent = t || ''; },
      onDone: function (r) { button.disabled = false; if (r.session) proceed(r.session); }
    }).then(function () { button.disabled = false; });
  });

  // The page's own buttons in the session wear the panel's controls too.
  [['[data-open-stage]', 'tonal'], ['[data-close-stage]', 'outline'], ['[data-open-panels]', 'outline'], ['[data-welcome-toggle]', 'outline'],
    ['[data-start-session]', 'primary'], ['[data-timer]', 'outline'], ['[data-next-part]', 'outline'], ['[data-ask-closing]', 'outline'],
    ['[data-ask] button[type="submit"]', 'primary'], ['[data-guest-form] button[type="submit"]', 'outline small'], ['[data-full-link]', 'text'],
    ['[data-state="ready"] [data-sign-out]', 'text']].forEach(function (x) { var n = $(x[0]); if (n) PC.upgrade(n, x[1]); });
  root.querySelectorAll('[data-sign-out]').forEach(function (b) {
    b.addEventListener('click', function () {
      try { localStorage.setItem(OUT, '1'); } catch (e) {}
      if (window.google && window.google.accounts && window.google.accounts.id) window.google.accounts.id.disableAutoSelect();
      // A sign-in borrowed from humanshaped.org is the site's own: the
      // panel lets go of it, and the site's tabs stay signed in (found
      // making the review screencast: the panel signed the site out).
      if (borrowed) { location.reload(); return; }
      // The session came from the site, so ending it would sign the site out
      // too (found testing): the panel only forgets its own copy.
      // The site's kept GitHub token stays: this is only the panel letting go.
      Promise.resolve().then(function () { db.auth.stopAutoRefresh(); localStorage.removeItem(db.auth.storageKey); }).catch(function () {})
        .then(function () { location.reload(); });
    });
  });

  // Without GitHub the panel still runs a session; what lives on GitHub
  // (the cohort's conversation) waits until it is linked.
  $('[data-github-later]').addEventListener('click', function () {
    if (!current) return;
    try { localStorage.setItem(laterKey(current.user.id), '1'); } catch (e) {}
    start(current);
  });
  // Sign in with GitHub, bringing this Google account along: the empty
  // account offers a one-time code, the small window signs in with GitHub,
  // and the GitHub account takes the code when the sign-in comes back.
  var merging = null;
  $('[data-link-github]').addEventListener('click', function () {
    var status = $('[data-link-status]');
    var button = this;
    // The window opens inside the press, or the browser blocks it.
    popup = window.open('/account/?handoff=meet&via=github', 'hs-signin-' + Date.now(), 'popup,width=480,height=720');
    if (!popup) { status.textContent = 'Your browser blocked the small window.'; return; }
    button.disabled = true;
    status.textContent = '';
    merging = db.rpc('offer_account_merge').then(function (r) {
      if (r.error) status.textContent = 'This Google account could not be added: ' + r.error.message + '. You can still sign in with GitHub.';
      return r.error ? null : r.data;
    }, function () { return null; });
    clearInterval(popupWatch);
    popupWatch = setInterval(function () {
      if (popup && popup.closed) { clearInterval(popupWatch); popup = null; if (!S.me) button.disabled = false; }
    }, 1000);
  });

  $('[data-popup]').addEventListener('click', function () {
    var status = $('[data-signin-status]');
    // In Zoom no small window can open: the person's browser signs in and
    // hands this panel a session of its own (assets/zoom-handoff.js).
    if (ZOOM && window.HSZoomHandoff) {
      var gh = this; gh.disabled = true; status.textContent = '';
      window.HSZoomHandoff.signin({ host: $('[data-state="signed-out"]'), line: 'Sign in with GitHub in your browser.' }).then(function (tokens) {
        return db.auth.setSession(tokens).then(function (r) {
          if (r.error || !r.data || !r.data.session) throw new Error('The sign-in could not be used here: ' + (r.error ? r.error.message : 'no session') + '.');
          proceed(r.data.session);
        });
      }).catch(function (e) { gh.disabled = false; status.textContent = (e && e.message) || 'You are not signed in yet.'; });
      return;
    }
    // A name of its own each time: a window left open would only come to the front.
    popup = window.open('/account/?handoff=meet', 'hs-signin-' + Date.now(), 'popup,width=480,height=720');
    if (!popup) { status.textContent = 'Your browser blocked the small window.'; $('[data-fallback]').hidden = false; return; }
    status.textContent = 'Finish signing in in the small window, and this panel will follow.';
    clearInterval(popupWatch);
    popupWatch = setInterval(function () {
      if (popup && popup.closed) {
        clearInterval(popupWatch); popup = null;
        if (!S.me) {
          status.textContent = 'The window closed before it handed your sign-in back. If you finished signing in there, use your humanshaped.org sign-in above.';
          $('[data-fallback]').hidden = false;
        }
      }
    }, 1000);
  });

  window.addEventListener('message', function (event) {
    var tokens = A.acceptHandoff(event, location.origin, popup);
    if (!tokens) return;
    // The empty account's code is asked for before the sign-in changes.
    var offered = merging;
    merging = null;
    Promise.resolve(offered).then(function (code) {
      return db.auth.setSession(tokens).then(function (r) {
        if (r.error || !r.data || !r.data.session) { $('[data-signin-status]').textContent = 'The sign-in could not be used here: ' + (r.error ? r.error.message : 'no session') + '.'; $('[data-fallback]').hidden = false; return; }
        clearInterval(popupWatch);
        if (!code) return proceed(r.data.session);
        return db.rpc('accept_account_merge', { merge_code: code }).then(function (m) {
          if (m.error) $('[data-signin-status]').textContent = 'Signed in with GitHub. The Google account was not added: ' + m.error.message;
          proceed(r.data.session);
        }, function () { proceed(r.data.session); });
      });
    });
  });

  // ------------------------------------------------------------------
  // What the panel knows
  // ------------------------------------------------------------------

  var S = { picks: {}, me: null, room: null, cohort: null, session: null, prev: null, teaching: false, names: {}, people: [], groups: [], brought: [],
    parts: [], autoAsked: {}, paused: {}, chosenPart: null, timerEnds: null, drawnPart: undefined, show: null,
    items: [], checks: [], answers: [], results: {}, answersOpen: {}, onStage: null, stageOn: false, rooms: null, roomPlaces: {}, signals: null };
  var channel = null, poller = null, nudgeTimer = null, deferred = {}, drafts = {};
  var Q = window.QuestionView, askFields = null;  // the question bank (R4)

  function nameOf(id) { return S.me && (id === S.me.id || id === S.asMember) ? 'You' : (S.names[id] || 'Someone'); }

  // Opening the panel in a Meet call, signed in, is how the site knows the
  // add-on is installed: the readiness check before the first session reads
  // it (addon_opens, migration 20261203090000). Never the standalone panel.
  function noteOpened(session) {
    if (standalone || !session || !session.user || session.user.is_anonymous) return;
    db.rpc('note_addon_opened').then(function (r) { if (r.error) console.log('[addon] noting the open: ' + r.error.message); }, function () {});
  }

  function start(session) {
    S.me = session.user;
    noteOpened(session);
    // Which account the panel is in: the shared chip (GOOGLE-COHORT-DESIGN.md, A3).
    if (!session.user.is_anonymous && window.AccountChip) {
      db.from('profiles').select('github_login, display_name, avatar_url').eq('id', session.user.id).maybeSingle().then(function (r) {
        var host = $('[data-account-chip-foot]');
        if (!host || r.error || !r.data) return;
        window.AccountChip.mount(host, { user: session.user, profile: r.data, db: db, onSwitch: function () { $('[data-state="ready"] [data-sign-out]').click(); } });
        host.hidden = false;
      }, function () {});
    }
    show('loading');
    if (standalone) {
      return db.from('cohorts').select('id').eq('slug', standaloneSlug).maybeSingle().then(function (c) {
        if (c.error || !c.data) return fail('This session could not be opened. Open it again from your cohort’s session page.');
        S.room = { cohortId: c.data.id, groupId: null };
        return loadCohort(c.data.id);
      });
    }
    var info;
    try { info = side.getMeetingInfo(); } catch (e) { info = null; }
    Promise.resolve(info).then(function (m) {
      var code = A.meetingCode(m && m.meetingCode);
      if (!code) return fail(ZOOM ? 'Zoom did not say which meeting this is. Close the panel and open it again.' : 'Meet did not say which call this is. Close the panel and open it again.');
      return findCohort(code);
    }).catch(function (err) { console.error('panel start failed', err && err.stack ? err.stack : err); fail('This could not load: ' + (err && err.message ? err.message : 'no details') + '.'); });
  }

  // Only rows this person may read come back (the database's own rules),
  // so a teacher finds the cohorts they teach and a student their own.
  function findCohort(code, joined) {
    var like = '%' + code + '%';
    return Promise.all([
      db.from('sessions').select('id, cohort_id, meet_url').ilike('meet_url', like),
      db.from('groups').select('id, cohort_id, name, meet_url').ilike('meet_url', like),
      db.from('cohort_teachers').select('cohort_id').eq('user_id', S.me.id),
      db.from('cohorts').select('id').eq('details->>any_call', 'true'),
      db.from('call_runs').select('cohort_id, session_id').eq('code', code).gt('ends_at', new Date().toISOString()).maybeSingle()
    ]).then(function (res) {
      var bad = res.slice(0, 4).filter(function (r) { return r.error; })[0];
      if (bad) return fail('The panel could not look up this call: ' + bad.error.message);
      var room = A.findRoom(code, { sessions: res[0].data, groups: res[1].data, teaching: res[2].data.map(function (t) { return t.cohort_id; }),
        anyCall: res[3].data.map(function (c) { return c.id; }), run: res[4].error ? null : res[4].data });
      if (!room && !joined) {
        // The link is the way in (Ben, November 4, 2026: "If you have access
        // to the google meet link, you are a part of the cohort.").
        return db.rpc('join_call', { code: code }).then(function (j) {
          if (j.error) console.log('[addon] joining the call: ' + j.error.message);
          return findCohort(code, true);
        });
      }
      if (!room) return openRoom(code);
      S.room = room;
      return loadCohort(room.cohortId);
    });
  }

  // A leader can run any session of their cohort in a call (call_runs). Every
  // panel in the call watches which session that is and opens again when it
  // changes, once per change, so a refusal never becomes a loop.
  function reopenFor(code, key) {
    var mark = 'hs-call-run:' + code, seen = null;
    try { seen = JSON.parse(sessionStorage.getItem(mark) || 'null'); } catch (e) {}
    if (seen && seen.k === key) return;
    try { sessionStorage.setItem(mark, JSON.stringify({ k: key, t: Date.now() })); } catch (e) {}
    console.log('[addon] this call now runs ' + (key || 'its schedule') + '; opening again');
    location.reload();
  }
  function watchCallRun() {
    var code = S.room && S.room.code;
    if (standalone || !code || S.watchingRun) return;
    S.watchingRun = true;
    setInterval(function () {
      db.from('call_runs').select('session_id').eq('code', code).gt('ends_at', new Date().toISOString()).maybeSingle().then(function (r) {
        if (r.error) return;
        var key = (r.data && r.data.session_id) || '';
        if (key !== (S.callRun || '')) reopenFor(code, key);
      });
    }, 15000);
  }
  // Choosing a session to run starts it from its beginning: its place from
  // the last run is cleared (show_state), though a panel opening again in the
  // middle of a run still finds its place (Ben, 2026-11-30: it "was at the
  // very end of the session and I had to press back about 100 times").
  function runInCall(sessionId, said) {
    var code = (S.room && S.room.code) || openCode;
    // A run starts clean: cards, rooms, and call-backs an earlier run of
    // this session left up are cleared (measured December 10, 2026: a new
    // run in a new Zoom meeting still showed the last run's card and "Come
    // back to the main call").
    var now = new Date().toISOString();
    // Zoom only for now: in Meet a run picked again mid-class keeps its rooms.
    return Promise.resolve(ZOOM ? db.from('live_signals').update({ cleared_at: now }).eq('session_id', sessionId).is('cleared_at', null) : null).then(function () {
      return db.from('show_state').delete().eq('session_id', sessionId);
    }, function () {}).then(function () {
      return db.rpc('run_in_call', { code: code, session: sessionId });
    }).then(function (r) {
      if (r.error) { if (said) said(r.error.message); return; }
      try { sessionStorage.removeItem('hs-call-run:' + code); } catch (e) {}
      location.reload();
    });
  }
  function stopCallRun(said) {
    var code = S.room && S.room.code;
    // The run started the call's room under the cohort's title; left on, it
    // reopened as an open room the leader had to end before picking another
    // cohort's session (rehearsal, November 23, 2026).
    var room = S.svc && S.teaching && S.svc.state();
    if (room && room.on) S.svc.send({ t: 'end' });
    return db.rpc('stop_call_run', { code: code }).then(function (r) {
      if (r.error) { if (said) said(r.error.message); return; }
      try { sessionStorage.removeItem('hs-call-run:' + code); } catch (e) {}
      location.reload();
    });
  }
  // The sessions a signed-in leader could run here, from their open or running cohorts.
  function myCohortSessions() {
    if (!S.me || S.me.is_anonymous) return Promise.resolve([]);
    return db.from('cohort_teachers').select('cohort_id, cohorts(id, title, status, schedule)').eq('user_id', S.me.id).then(function (t) {
      var cohorts = (t.data || []).map(function (x) { return x.cohorts; }).filter(Boolean);
      if (!cohorts.length) return [];
      return db.from('sessions').select('id, cohort_id, number, title, starts_at').in('cohort_id', cohorts.map(function (c) { return c.id; })).order('number').then(function (s) {
        return cohorts.map(function (c) {
          return { id: c.id, title: c.title, sessions: (s.data || []).filter(function (x) { return x.cohort_id === c.id; }).map(function (x) { return { id: x.id, label: lib.sessionTitle(x, c) }; }) };
        }).filter(function (c) { return c.sessions.length; });
      });
    }, function () { return []; });
  }

  // Any other call is an open room (ADDON-DESIGN.md). Nobody needs an account
  // for it, and signing in only gives the room their name.
  var opened = null, openCode = null, openWatch = null;
  // In Zoom, a meeting that is not a cohort's is the room page's (zoom/,
  // room/); the leader comes here from it (Sessions I lead) to sign in
  // and pick which of their sessions this meeting runs, which makes it the
  // cohort's, and everyone's copy opens into it (ADDON-DESIGN.md, "In Zoom").
  function zoomLead(code) {
    openCode = code;
    if (!/[?&]lead=1(&|$)/.test(location.search)) { location.replace('/room/?' + code + '&in=zoom'); return; }
    if (!S.me || S.me.is_anonymous) return signedOut();
    var box = $('[data-state="zoom-lead"]');
    if (!box) {
      box = el('section', 'account-state'); box.setAttribute('data-state', 'zoom-lead'); box.hidden = true;
      root.appendChild(box);
    }
    box.textContent = '';
    box.appendChild(el('h1', null, 'Sessions I lead'));
    var said = el('p', 'small'); said.setAttribute('role', 'status');
    var list = el('div', 'zoom-lead-list');
    box.appendChild(list); box.appendChild(said);
    var back = el('a', null, 'Back to the open room'); back.href = '/room/?' + code + '&in=zoom';
    PC.upgrade(back, 'text small');
    box.appendChild(el('p')).appendChild(back);
    show('zoom-lead');
    said.textContent = 'Finding your cohorts…';
    return myCohortSessions().then(function (cohorts) {
      said.textContent = cohorts.length ? '' : 'You lead no sessions yet.';
      cohorts.forEach(function (c) {
        list.appendChild(el('h2', 'small', c.title));
        c.sessions.forEach(function (x) {
          list.appendChild(button(x.label, 'outline', function () { said.textContent = 'Opening ' + x.label + '…'; runInCall(x.id, function (m) { said.textContent = m; }); }, { icon: 'play' }));
        });
      });
    });
  }
  function openRoom(code) {
    if (ZOOM) return zoomLead(code);
    openCode = code;
    // When a leader makes this call a cohort's, everyone here opens again into it.
    if (!openWatch && !standalone) openWatch = setInterval(function () {
      db.rpc('is_cohort_call', { code: code }).then(function (r) { if (!r.error && r.data === true) reopenFor(code, 'cohort'); });
    }, 15000);
    show('open');
    var meta = S.me && !S.me.is_anonymous ? S.me.user_metadata || {} : null;
    var gh = meta && S.me.app_metadata && S.me.app_metadata.provider === 'github' ? meta.user_name || '' : '';
    var who = { name: meta ? meta.full_name || meta.name || meta.user_name || '' : '', member: !!meta, github: gh };
    if (opened) { opened.person(who); myCohortSessions().then(function (l) { opened.cohorts(l); }); return; }
    root.classList.add('p2-panel');
    // A signed-in host's panel asks whether diagnostics are on for this call.
    if (window.HSDiag && who.member && !standalone) {
      if (side) window.HSDiag.toStage(function (msg) { try { Promise.resolve(side.notifyMainStage(msg)).catch(function () {}); } catch (e) {} });
      window.HSDiag.code(code);
    }
    opened = window.OpenRoom.mount({ root: root, code: code, side: side, name: who.name, member: who.member, github: who.github, signIn: signedOut,
      runSession: function (id, said) { return runInCall(id, said); } });
    myCohortSessions().then(function (l) { opened.cohorts(l); });
  }

  function loadCohort(id) {
    return db.from('cohorts').select('*').eq('id', id).maybeSingle().then(function (c) {
      if (c.error || !c.data) return fail('This cohort could not be opened' + (c.error ? ': ' + c.error.message : '.'));
      var cohort = c.data;
      return Promise.all([
        db.from('sessions').select('*').eq('cohort_id', id).order('number'),
        db.from('enrollments').select('user_id, app_url, app_check, app_name, profiles(github_login, display_name, say_like)').eq('cohort_id', id).neq('status', 'left'),
        db.from('cohort_teachers').select('user_id, profiles(github_login, display_name, say_like)').eq('cohort_id', id),
        db.from('groups').select('*, group_members(user_id)').eq('cohort_id', id).order('name'),
        db.from('call_guests').select('*').eq('cohort_id', id).order('joined_at', { ascending: false }),
        // A breakout room follows the session its cohort's call is running
        // (found in a learner's real call: a room during a rerun opened the
        // schedule's session, and with no dates, none at all).
        db.from('call_runs').select('session_id, code').eq('cohort_id', id).gt('ends_at', new Date().toISOString()).order('set_at', { ascending: false }).limit(1)
      ]).then(function (res) {
        var bad = res.slice(0, 5).filter(function (r) { return r.error; })[0];
        if (bad) return fail('The session could not be loaded: ' + bad.error.message);
        var ss = res[0].data;
        var run = S.room && S.room.groupId && !S.room.sessionId && !res[5].error && res[5].data && res[5].data[0] ? res[5].data[0] : null;
        var running = run ? run.session_id : null;
        // The way back from a room is the call that is running the session.
        S.mainCall = run && run.code ? 'https://meet.google.com/' + run.code : null;
        if (!ss.length) return fail('This cohort has no sessions yet.');
        S.cohort = cohort;
        S.people = res[1].data;
        S.myApp = (S.people.filter(function (p) { return p.user_id === S.me.id; })[0] || {}).app_url || null;
        // Rooms that have ended keep their work, and stay out of the call's rooms.
        S.allGroups = res[3].data;
        S.groups = S.allGroups.filter(function (g) { return !g.ended_at; });
        S.teaching = res[2].data.some(function (t) { return t.user_id === S.me.id; });
        S.teacherIds = res[2].data.map(function (t) { return t.user_id; });
        // A leader's panel is the one that asks whether diagnostics are on.
        if (S.teaching && window.HSDiag && S.room && S.room.code && !standalone) {
          window.HSDiag.state('panel', function () {
            var p = partNow();
            return { mode: 'cohort', teaching: S.teaching, session: S.session && { id: S.session.id, number: S.session.number, title: S.session.title },
              part: p && { key: p.key, name: p.name, kind: p.kind }, slide: slideNow(), slideInfo: slideInfo(), callRun: S.callRun || null,
              stageOn: !!S.stageOn, onStage: S.onStage || null, shared: shared(), parts: (S.list || []).length };
          });
          window.HSDiag.toStage(function (msg) { try { Promise.resolve(side.notifyMainStage(msg)).catch(function () {}); } catch (e) {} });
          window.HSDiag.code(S.room.code);
        }
        S.sayLike = {};
        S.people.concat(res[2].data).forEach(function (p) { if (p.profiles) { S.names[p.user_id] = p.profiles.display_name || p.profiles.github_login; if (p.profiles.say_like) S.sayLike[p.user_id] = p.profiles.say_like; } });
        useGuests(res[4].data);
        var t = lib.currentAndNext(ss, new Date(), cohort.session_minutes);
        var named = standalone && standaloneNumber != null ? ss.filter(function (x) { return x.number === standaloneNumber; })[0] : null;
        // A session a leader chose for this call runs instead of the schedule's.
        var chosenId = (S.room && S.room.sessionId) || running;
        var chosen = chosenId ? ss.filter(function (x) { return x.id === chosenId; })[0] : null;
        S.sessions = ss;
        S.callRun = chosen && S.room && S.room.sessionId ? chosen.id : null;
        // Sessions with no dates (a course brought in, or a demonstration) have
        // no next or current one, so the first stands in rather than nothing.
        S.session = named || chosen || (t.live ? t.next : (t.next || t.current)) || ss[0];
        S.prev = ss.filter(function (x) { return x.number === S.session.number - 1; })[0] || null;
        // A cohort on its leaders' own subject never runs on the Human Shaped
        // course's five-part hour: a session with no plan of its own has none.
        S.parts = lib.course && !lib.course(cohort) ? [] : lib.agenda(cohort.session_minutes);
        var since = S.prev && S.prev.starts_at ? S.prev.starts_at : new Date(Date.now() - 8 * 86400000).toISOString();
        // Leaders' notes for each part, which only leaders can read (found
        // in Week 1: they were written on the session page and never reached
        // the panel, so a stage cut to its main points left the leader
        // without the rest).
        var notes = S.teaching ? db.from('scene_notes').select('scene_id, body').eq('cohort_id', id) : Promise.resolve({ data: [] });
        var decks = S.teaching ? db.from('scene_decks').select('scene_id, body').eq('cohort_id', id) : Promise.resolve({ data: [] });
        return Promise.all([
          db.from('shares').select('*').eq('cohort_id', id).eq('kind', 'bring-back').gte('created_at', since).order('created_at', { ascending: false }),
          notes, decks
        ]).then(function (got) {
          var sh = got[0];
          S.decks = {};
          (got[2].data || []).forEach(function (n) { S.decks[n.scene_id] = n.body; });
          if (got[1].error) console.log('[addon] leader notes did not load: ' + got[1].error.message);
          S.notes = {};
          (got[1].data || []).forEach(function (n) { S.notes[n.scene_id] = n.body; });
          S.brought = sh.data || [];
          drawFrame();
          watchCallRun();
          startShow();
          startRooms();
          startSignals(res[2].data);
          startClass();
          // Where this panel is, so the leader sees who reached their room.
          if (S.classChannel) S.classChannel.setPresence({ room: S.room.groupId || null });
          // Agree, Not sure, and Disagree wait a press away, so the bar stays small.
          // One set of stances, the call room's, which the leader opens (Week 2).
          if (S.newPanel) { var st = root.querySelector('.stance-row'); if (st) st.hidden = true; }
          startBreakouts();
          // Reactions and stance are for the people in the session, not
          // the leader running it.
          if (S.teaching) $('[data-react]').hidden = true;
          drawCode();
          startChat();
          startRecognition();
          drawGuest();
          drawPart(true);
          show('ready');
          return refreshLive().then(listen);
        });
      });
    });
  }

  // ------------------------------------------------------------------
  // The run of show (R1). Each part of the panel is drawn by its own code
  // below and handed to ShowView, which puts it in the current scene or
  // under "Any time in the show". Counts on a part say what is waiting.
  // ------------------------------------------------------------------

  function startShow() {
    S.list = S.parts;
    // The redesigned panel (ADDON-DESIGN.md), a cohort at a time until it is
    // proven. Everything below it is the same parts in a new frame.
    S.newPanel = !!window.PanelFrame && (S.cohort.details || {}).panel !== 'old' && query.get('panel') !== 'old';
    if (S.newPanel) { startFrame(); startCohortRoom(); coachBegin(); }
    S.show = window.ShowView.mount({
      mount: $('[data-show]'), parts: S.list, teaching: S.teaching,
      nowBox: S.newPanel ? (S.pc ? S.roomSlots : S.frame.pane('now')) : null,
      partBox: S.pc ? S.pc.part : null,
      anyBox: S.newPanel ? S.frameTools : null,
      notes: function (key) { return S.newPanel ? null : (S.notes || {})[key] || null; },
      deck: function (key) { return (S.decks || {})[key] || null; },
      editSlides: function (key) {
        // The real editor, on the leader's own stage; a window if the stage is closed.
        if (!S.stageOn) return window.open('/session/?c=' + encodeURIComponent(S.cohort.slug) + '&s=' + S.session.number + '&t=plan&part=' + encodeURIComponent(key), 'hs-slides', 'popup,width=1280,height=820');
        startStudio(key, null);
      },
      // What does not apply to this cohort stays out of sight: rooms
      // without groups, a board without a board part (JOURNEYS.md).
      unavailable: function () {
        var off = [];
        off.push('cue-talk', 'cue-rooms');
        if (!S.groups.length) off.push('rooms', 'cue-rooms', 'brought');
        var list = S.list || S.parts || [];
        if (!list.some(function (x) { return x.kind === 'design'; })) off.push('design');
        return off;
      },
      stuck: window.CurriculumPagesLib && S.session && S.cohort.schedule !== 'custom' ? window.CurriculumPagesLib.stuckFor(S.session.number) : null,
      onPick: function (key) {
        if (shared()) { S.run.go(key).then(afterMove); return; }
        S.chosenPart = key; S.timerEnds = null; drawPart(true);
      },
      run: S.teaching ? {
        onStep: function (d) { if (shared()) S.run.step(d).then(afterMove); else stepLocal(d); },
        // The database runs a clock only on a current part, so a clock
        // started before the show has begun begins it on the part shown
        // (found in a real Meet call: Start the clock did nothing).
        onClock: runClock,
        onNudge: nudgeClock,
        onFollow: function () { setPin(null); },
        // No authoring in the new panel (ADDON-DESIGN.md, rule 4): parts are
        // written on the Plan page; Change this part keeps the minutes and the stage.
        canEdit: S.newPanel ? null : function (key) {
          if (!S.run) return null;
          var s = sceneOf(key);
          if (s && s.own) return 'own';
          return S.run.canOwn() ? 'parts' : null;
        },
        onDraft: function (key, fields) { S.draft = fields ? { key: key, fields: fields } : null; sendStage(); },
        // A question part's words, changed while its question is open,
        // change the question everyone is answering too (found in the live
        // Meet test: the stage took the new wording, learners kept the old).
        onSave: function (key, fields) {
          var before = sceneOf(key), asked = null;
          if (before && before.own && before.kind === 'question') {
            var q = L.fromScene(before.config);
            asked = q ? (S.checks || []).filter(function (k) { return k.state === 'open' && k.prompt === q.prompt; })[0] : null;
          }
          return S.run.save(key, fields).then(function (problem) {
            if (!problem && fields && fields.slides != null) S.decks[key] = fields.slides;
            var p = fields && typeof fields.prompt === 'string' ? fields.prompt.trim() : '';
            if (!problem && asked && p && p !== asked.prompt) changeCheck(asked, { prompt: p });
            // The plan redraws on save; keep the part just edited in view.
            if (!problem) setTimeout(function () { var it = root.querySelector('[data-show] [aria-current="step"]'); if (it && it.scrollIntoView) it.scrollIntoView({ block: 'start' }); }, 50);
            return problem;
          });
        },
        onStartOwn: function () { return S.run.startOwn(); }
      } : {}
    });
    // The show everyone follows (R3): the session's own run of show if it
    // has one, and where the teacher has moved it.
    if (window.ShowRun) S.run = window.ShowRun.start({ db: db, cohort: S.cohort, session: S.session, parts: S.parts, teaching: S.teaching, onChange: showChanged,
      keepStage: function () { return V.keepsStage(S.onStage, roomsPhase()); } });
    S.show.slot('clock', $('[data-part-clock]'));
    S.show.slot('lead', $('[data-now-lead]'));
    S.show.slot('wings', $('[data-wings]'));
    S.show.slot('questions', $('[data-questions]'));
    if (A.boardLinks(S.cohort, S.session, S.room.groupId)) S.show.slot('design', $('[data-board]'));
    S.show.slot('rooms', $('[data-rooms]'));
    if (S.cohort.github_repo && S.cohort.github_team && 'discussion_number' in S.session) {
      $('[data-thread]').hidden = false;
      S.show.slot('thread', $('[data-thread]'));
      drawThreadActivity();
    }
    drawBoardActivity();
  }

  // ------------------------------------------------------------------
  // The class channel (R10, R11): reactions, stance, and who is here.
  // What it hears goes to this person's own main stage when it is open.
  // ------------------------------------------------------------------

  // What this person did in the session, kept in session_events: the
  // reactions and stances they sent, and a row a minute while the add-on is
  // open. Sent in small batches, and a failed write never touches the call.
  function startKeeping() {
    if (S.keeping || !S.session) return;
    var waiting = [];
    function row(kind, detail) {
      waiting.push({ cohort_id: S.cohort.id, session_id: S.session.id, user_id: S.me.id, kind: kind, detail: detail || null });
    }
    function send() {
      if (!waiting.length) return;
      var rows = waiting; waiting = [];
      db.from('session_events').insert(rows).then(function (r) {
        if (r.error) console.log('[addon] session events not kept: ' + r.error.message);
      });
    }
    S.keeping = row;
    // A row names the room, so time in a breakout is kept, though no room
    // has talk time, not even one that agreed to be recorded.
    function here() { row('here', S.room && S.room.groupId ? 'room:' + S.room.groupId : null); send(); }
    here();
    setInterval(here, 60000);
    setInterval(send, 10000);
    window.addEventListener('pagehide', send);
  }

  // In Zoom each copy says which Zoom participant it is, so the leader's
  // Breakouts can move people into Zoom's rooms by that id.
  function zoomPresence() {
    var zp = ZOOM && window.HSZoomSide && window.HSZoomSide.participant();
    if (zp && S.classChannel && S.classChannel.setPresence) S.classChannel.setPresence({ zp: zp });
  }
  if (ZOOM) window.addEventListener('hs-zoom-participant', zoomPresence);
  function startClass() {
    if (!window.ClassChannel || S.classChannel) return;
    startKeeping();
    S.classChannel = window.ClassChannel.start({
      db: db, auth: current, cohort: S.cohort, me: S.me, name: S.names[S.me.id] || null,
      log: function (kind, detail) { if (S.keeping) S.keeping(kind, detail); },
      mount: $('[data-react]'),
      onStage: function (payload) { stageSend(payload); },
      onPresence: function (state) {
        S.presence = state;
        var members = (S.teacherIds || []).concat(S.people.map(function (p) { return p.user_id; }));
        // A guest arriving, or a guest saying their name.
        if (S.teaching && Object.keys(state || {}).some(function (id) { return members.indexOf(id) < 0; })) loadGuests();
        drawRoster();
        if (S.breakouts) S.breakouts.draw();
        drawCode();
        if (S.onStage && S.onStage.kind === 'path') sendStage();
      }
    });
    zoomPresence();
    S.classChannel.onNudge('guests', function () { if (S.isGuest || S.teaching) { loadGuests(); refreshLive(); } });
    S.classChannel.onNudge('answers', function () { if (!S.teaching) answersMoved(); });
    if (S.teaching) { S.classChannel.onNudge('places', loadPlaces); loadPlaces(); setInterval(loadPlaces, 60000); }
    // A leader's move reaches learners at once over the call's channel; the
    // database's own change events, seconds slower, stay as the fallback
    // (found in a learner's real call: their stage trailed by about five seconds).
    S.classChannel.onNudge('show', function () { if (!S.teaching && S.run && S.run.reload) S.run.reload(); });
  }

  // Recognition for a skill shown in class (R16). A teacher names the
  // skill and the moment; the student sees it here at once (the class
  // channel nudges their panel to read again) and on their class page.
  // No one else sees it, and nothing counts or compares.
  function startRecognition() {
    var RL = window.RecognitionLib, box = $('[data-recognize]');
    if (!RL || !box || S.recognizing) return;
    S.recognizing = true;
    box.hidden = false;
    if (S.teaching) {
      // A row that opens in place (Controls in the panel, rule 17).
      var d = PC.disclosure({ title: 'Recognize someone', icon: 'seal-check', cls: 'recognize-give' });
      d.appendChild(el('p', 'small', 'Name a skill someone just showed, and when. Only they and the cohort’s leaders see it.'));
      var who = el('select'); who.setAttribute('aria-label', 'Who showed it');
      who.appendChild(new Option('Who showed it?', ''));
      S.people.map(function (p) { return { id: p.user_id, name: S.names[p.user_id] || 'Someone' }; })
        .sort(function (a, b) { return a.name.localeCompare(b.name); })
        .forEach(function (p) { who.appendChild(new Option(p.name, p.id)); });
      var what = el('select'); what.setAttribute('aria-label', 'The skill');
      what.appendChild(new Option('Which skill?', ''));
      RL.SKILLS.forEach(function (s) { what.appendChild(new Option(s.label, s.key)); });
      what.appendChild(new Option('In my own words…', 'own'));
      var own = el('input'); own.type = 'text'; own.maxLength = 120; own.hidden = true; own.placeholder = 'The skill, in your words';
      own.setAttribute('aria-label', 'The skill, in your own words');
      what.addEventListener('change', function () { own.hidden = what.value !== 'own'; });
      var moment = el('input'); moment.type = 'text'; moment.maxLength = 300; moment.setAttribute('aria-label', 'The moment');
      d.addEventListener('toggle', function () { if (d.open && !moment.value) { var part = partNow(); moment.value = RL.momentFor(part && part.name, S.session.number); } });
      var status = el('p', 'small'); status.setAttribute('role', 'status');
      var give = button('Give it', 'primary', function () {
        var r = RL.row({ cohortId: S.cohort.id, sessionId: S.session.id, userId: who.value, key: what.value === 'own' ? null : what.value, ownWords: own.value, moment: moment.value });
        if (r.why) { status.textContent = r.why; return; }
        give.disabled = true;
        db.from('recognitions').insert(r.row).then(function (res) {
          give.disabled = false;
          if (res.error) { status.textContent = 'Not given: ' + res.error.message + '.'; return; }
          status.textContent = 'Given to ' + (S.names[who.value] || 'them') + '. Only they and the cohort’s leaders see it.';
          if (S.classChannel) S.classChannel.nudge('recognition');
          who.value = ''; what.value = ''; own.value = ''; own.hidden = true; moment.value = '';
        });
      });
      [who, what, own, moment, give, status].forEach(function (n) { d.appendChild(n); });
      box.appendChild(d);
      return;
    }
    var mineBox = el('div', 'recognize-mine'); box.appendChild(mineBox);
    var seen = null;
    function readMine() {
      db.from('recognitions').select('id, skill, skill_key, moment, given_by, given_at, session_id').eq('cohort_id', S.cohort.id).eq('user_id', S.me.id).then(function (r) {
        if (r.error) return;
        var today = (r.data || []).filter(function (x) { return x.session_id === S.session.id; });
        var lines = RL.lines(today, function (id) { return S.names[id] || 'Your leader'; });
        mineBox.replaceChildren();
        box.hidden = !lines.length;
        if (!lines.length) return;
        mineBox.appendChild(el('p', 'kicker', 'Recognized in class today'));
        lines.forEach(function (l) {
          var card = el('div', 'recognize-card' + (seen && seen.indexOf(l.id) < 0 ? ' is-new' : ''));
          card.appendChild(el('p', 'recognize-skill', l.skill));
          card.appendChild(el('p', 'small', (l.moment ? l.moment + '. ' : '') + 'From ' + l.by + '.'));
          mineBox.appendChild(card);
        });
        seen = lines.map(function (l) { return l.id; });
      });
    }
    readMine();
    if (S.classChannel) S.classChannel.onNudge('recognition', readMine);
  }

  // The class chat (R15): in GitHub, posted by each person as themselves.
  function startChat() {
    if (S.chat || !window.ChatView || !S.cohort.github_repo) return;
    S.chat = window.ChatView.start({
      db: db, mount: $('[data-chat]'), cohort: S.cohort, session: S.session, me: S.me, teaching: S.teaching, channel: S.classChannel,
      onPoll: function (prompt, choices) {
        return db.from('live_checks').insert({
          cohort_id: S.cohort.id, session_id: S.session.id, created_by: S.me.id, prompt: prompt, choices: choices, kind: 'choice', show_tally: true
        }).then(function (r) { if (r.error) return r.error.message; refreshLive(); return null; });
      }
    });
  }

  // Code everyone can run (R14): the teacher's program rides in their
  // presence on the class channel; every panel shows its own copy, and
  // passes it to its own main stage while the teacher has it there.
  function drawCode() {
    var CL = window.CodeLib;
    if (!CL || !window.CodeRunner) return;
    if (!S.code) S.code = window.CodeRunner.start({
      mount: $('[data-code]'), teaching: S.teaching,
      onSend: function (m) { if (S.classChannel) S.classChannel.setPresence({ code: m }); }
    });
    var shared = CL.shared(S.presence || {}, S.teacherIds || []);
    S.code.show(shared);
    var msg = CL.stageMessage(shared);
    if (msg !== S.codeStageSent && stageThere()) {
      S.codeStageSent = msg;
      stageSend(msg);
    }
  }

  // Call guests here with Human Shaped open who are tied to no member and are
  // not a leader: a guest tied to a member is that member, here.
  function guestsOpen() {
    return (S.guests || []).filter(function (g) { return !g.member_id && (S.presence || {})[g.user_id] && (S.teacherIds || []).indexOf(g.user_id) < 0; }).length;
  }
  function rosterNow() {
    var RL = window.RosterLib;
    if (!RL) return null;
    var people = S.people.map(function (p) { return { user_id: p.user_id, name: S.names[p.user_id] || 'Someone' }; });
    // A guest tied to a member is that member, here.
    var here = Object.assign({}, S.presence || {});
    (S.guests || []).forEach(function (g) { if (g.member_id && here[g.user_id]) here[g.member_id] = here[g.user_id]; });
    return RL.roster(people, here, S.answers, RL.askingNow(S.checks, S.onStage));
  }

  // ------------------------------------------------------------------
  // Guests: someone in the call who is not signed in as a member. They are
  // in the session like anyone else; a leader can say which member they
  // are, and their answers become that member's.
  // ------------------------------------------------------------------

  function useGuests(rows) {
    S.guests = rows || [];
    S.guests.forEach(function (g) { if ((S.teacherIds || []).indexOf(g.user_id) < 0) S.names[g.user_id] = g.name || 'A guest'; });
    S.isGuest = !S.teaching && !S.people.some(function (p) { return p.user_id === S.me.id; });
    var tied = S.guests.filter(function (g) { return g.user_id === S.me.id && g.member_id; })[0];
    S.asMember = tied ? tied.member_id : null;
    // Someone tied to a member is that member here: their name, their app,
    // their place in the queue (Ben, November 6, 2026).
    var self = S.people.filter(function (p) { return p.user_id === who(); })[0];
    if (self) S.myApp = self.app_url || null;
    else { var mine = S.guests.filter(function (g) { return g.user_id === S.me.id; })[0]; if (mine) S.myApp = mine.app_url || null; }
    if (tied && S.classChannel && S.names[tied.member_id]) S.classChannel.rename(S.names[tied.member_id]);
  }
  function who() { return S.asMember || S.me.id; }
  function loadGuests() {
    return db.from('call_guests').select('*').eq('cohort_id', S.cohort.id).order('joined_at', { ascending: false }).then(function (r) {
      if (r.error) return;
      useGuests(r.data);
      drawRoster();
      drawGuest();
      if (S.appsBox) drawApps();
      if (S.mineApp) drawMyApp();
      if (S.breakouts) S.breakouts.draw();
    });
  }
  function tieGuest(guest, member, status) {
    status.textContent = 'Saving…';
    return db.rpc('tie_call_guest', { c: S.cohort.id, guest: guest, member: member }).then(function (r) {
      status.textContent = r.error ? 'Not saved: ' + r.error.message : '';
      if (!r.error && S.classChannel) S.classChannel.nudge('guests');
      return Promise.all([loadGuests(), refreshLive()]);
    });
  }
  function drawGuestRows(d) {
    var present = S.presence || {};
    var rows = window.BreakoutsLib ? window.BreakoutsLib.guestRows(S.guests, present, S.teacherIds) : (S.guests || []).filter(function (g) { return !g.member_id || present[g.user_id]; });
    if (!rows.length) return;
    d.appendChild(el('p', 'kicker', 'Guests'));
    var ul = el('ul', 'roster-list');
    // A guest is a row like a member: a face, the name, who they are under
    // it, and Who is this? as a menu at the row's end (Controls in the
    // panel, rule 18; real call, December 4, 2026: the name wrapped beside a
    // menu of words).
    rows.forEach(function (g) {
      var name = g.name || 'A guest';
      var li = el('li', 'roster-guest');
      li.appendChild(el('span', 'roster-avatar', String(name).split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join('')));
      var who = el('span', 'roster-who');
      who.appendChild(el('span', 'roster-name', name));
      var status = el('span', 'roster-sub', g.member_id ? 'Is ' + (S.names[g.member_id] || 'a member') : 'Guest'); status.setAttribute('role', 'status');
      who.appendChild(status);
      li.appendChild(who);
      if (present[g.user_id] && !g.member_id) li.appendChild(placePieces(g.user_id));
      var items = S.people.map(function (p) {
        var nm = S.names[p.user_id] || 'Someone';
        return { label: nm, icon: g.member_id === p.user_id ? 'check' : 'user', onClick: function () { tieGuest(g.user_id, p.user_id, status); } };
      });
      if (g.member_id) items.push({ label: 'Not a member', icon: 'x', onClick: function () { tieGuest(g.user_id, null, status); } });
      li.appendChild(PC.menu({ label: 'Who is ' + name + '?', icon: 'user-plus', title: 'Who is this?', items: items }));
      ul.appendChild(li);
    });
    d.appendChild(ul);
  }
  function drawGuest() {
    var box = $('[data-guest]');
    var mine = (S.guests || []).filter(function (g) { return g.user_id === S.me.id; })[0] || {};
    // It rides in the bar that stays on screen, because the panel follows the
    // session and a name field at the top scrolls away (found in a real
    // call). A guest who has given a name has no more need of it.
    $('[data-guest-signin]').parentNode.hidden = !S.isGuest || !!S.asMember;
    box.hidden = !S.isGuest || (!!mine.name && !mine.member_id);
    if (box.hidden) return;
    var bar = $('[data-react]');
    if (box.parentNode !== bar) bar.insertBefore(box, bar.firstChild);
    var name = $('[data-guest-name]');
    if (document.activeElement !== name) name.value = mine.name || '';
    $('[data-guest-form]').hidden = !!mine.member_id;
    var line = $('[data-guest-line]');
    line.hidden = !mine.member_id;
    line.textContent = mine.member_id ? 'You are here as ' + (S.names[mine.member_id] || 'a member') + '.' : '';
    if (mine.member_id) $('[data-guest-status]').textContent = '';
  }
  $('[data-guest-form]').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var status = $('[data-guest-status]');
    db.rpc('join_call', { code: S.room.code, guest_name: $('[data-guest-name]').value }).then(function (r) {
      status.textContent = r.error ? 'Not saved: ' + r.error.message : 'Saved.';
      if (!r.error && S.classChannel) S.classChannel.setPresence({ guest_name: $('[data-guest-name]').value });
      loadGuests();
    });
  });
  // Meet's frame cannot borrow the site's sign-in (measured in a real call:
  // the Storage Access request is refused), so the small window does it: a
  // person already signed in on the site comes back at once, with one press.
  $('[data-guest-signin]').addEventListener('click', function () { $('[data-popup]').click(); });

  // The teacher's roster: one line, opened for names. It is drawn from
  // presence while the call runs, and it never writes anything down.
  function drawRoster() {
    var box = $('[data-roster]'), RL = window.RosterLib;
    if (!S.teaching || !RL || !box) return;
    var r = rosterNow(), asking = RL.askingNow(S.checks, S.onStage);
    box.hidden = false;
    var open = box.querySelector('details') && box.querySelector('details').open;
    box.replaceChildren();
    var guests = guestsOpen();
    // No count of who has the panel open until someone does (D1); a guest
    // with it open is counted in the same words (Controls in the panel, rule 11).
    var openNow = PK ? PK.openLine(r.counts, asking, guests) : RL.summary(r, asking).replace(/\.$/, '');
    var heading = openNow ? openNow + '.' : 'Who is here';
    // In the panel, Who is here is the People tab's whole subject, so it is
    // the tab's heading, an icon and the count, and does not fold
    // (Controls in the panel, rule 17).
    var d;
    if (S.newPanel) {
      d = el('div', 'roster-body');
      var head = el('h2', 'roster-head'); head.appendChild(PC.icon('users')); head.appendChild(el('span', null, heading));
      d.appendChild(head);
    } else {
      d = el('details'); d.open = !!open;
      d.appendChild(el('summary', null, heading));
    }
    function list(title, rows, missing) {
      if (!rows.length) return;
      d.appendChild(el('p', 'kicker', title));
      var ul = el('ul', 'roster-list');
      rows.forEach(function (x) {
        var li = el('li', missing ? 'is-missing' : null);
        // A face for each name, as Meet's People list has: their initials.
        li.appendChild(el('span', 'roster-avatar', String(x.name || '').split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join('')));
        li.appendChild(el('span', 'roster-name', x.name));
        if (S.sayLike && S.sayLike[x.id]) li.appendChild(el('span', 'roster-say', 'say it like ' + S.sayLike[x.id]));
        if (x.stage) li.appendChild(el('span', 'roster-stage', RL.STAGE_SHORT[x.stage]));
        if (!missing && x.id !== S.me.id) li.appendChild(placePieces(x.id));
        if (asking) li.appendChild(el('span', x.answered ? 'roster-answered' : 'roster-waiting', x.answered ? 'Answered' : 'Not yet'));
        ul.appendChild(li);
      });
      d.appendChild(ul);
    }
    list('Human Shaped open', r.here, false);
    list('Not open yet', r.missing, true);
    // In Zoom the leader can send Zoom's own invitation to everyone in the meeting.
    if (ZOOM && S.teaching && side && side.invite) {
      var inv = button('Invite everyone in Zoom', 'outline small', function () {
        inv.disabled = true;
        Promise.resolve(side.invite()).then(function () { note.textContent = 'Zoom sent the invitation.'; }, function (e) { note.textContent = 'Zoom did not send it: ' + ((e && e.message) || 'refused'); }).then(function () { inv.disabled = false; });
      });
      var note = el('p', 'small'); note.setAttribute('role', 'status');
      d.appendChild(inv); d.appendChild(note);
    }
    if (r.missing.length) d.appendChild(el('p', 'small', ZOOM ? 'Anyone without it open: Apps in Zoom, then Human Shaped Dev.' : 'Anyone in the call without it open presses the activity icon at the top right of Meet, then Join activity.'));
    // A leader here is a leader, never a guest, even with a guest row left
    // from an earlier call (real call, December 4, 2026).
    var leadersHere = (S.teacherIds || []).filter(function (id) { return (S.presence || {})[id]; });
    if (leadersHere.length) {
      d.appendChild(el('p', 'kicker', 'Leaders'));
      var lul = el('ul', 'roster-list');
      leadersHere.forEach(function (id) {
        var nm = S.names[id] || 'A leader', li = el('li');
        li.appendChild(el('span', 'roster-avatar', String(nm).split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join('')));
        li.appendChild(el('span', 'roster-name', nm + (id === S.me.id ? ' (you)' : '')));
        lul.appendChild(li);
      });
      d.appendChild(lul);
    }
    drawGuestRows(d);
    if (!S.newPanel) {
      var acts = el('div', 'actions');
      acts.appendChild(stageToggle('path', undefined, 'Put the path on the main stage', 'Take it off the main stage'));
      d.appendChild(acts);
    }
    box.appendChild(d);
  }

  function drawCounts() {
    if (!S.show) return;
    S.show.count('wings', L.queue(S.items).waiting.filter(function (x) { return !(S.onStage && S.onStage.kind === 'item' && S.onStage.id === x.id); }).length);
    S.show.count('questions', S.checks.filter(function (k) { return k.state === 'open'; }).length);
    S.show.count('rooms', S.teaching && window.BreakoutsLib ? window.BreakoutsLib.helpAsks(S.groups, S.requests, S.roomPlaces).length : 0);
  }

  // ------------------------------------------------------------------
  // What everyone sees (C1, H4): the same view and controls as /live/
  // (assets/signals.js), mounted in this panel.
  // ------------------------------------------------------------------

  function startSignals(teachers) {
    if (S.signals || !window.LiveSignals) return;
    var who = {};
    S.people.concat(teachers).forEach(function (p) { who[p.user_id] = S.names[p.user_id] || 'Someone'; });
    var people = Object.keys(who).map(function (id) { return { id: id, name: id === S.me.id ? who[id] + ' (you)' : who[id] }; })
      .sort(function (a, b) { return a.name.toLowerCase().localeCompare(b.name.toLowerCase()); });
    var show = S.parts.filter(function (p) { return p.key === 'show'; })[0];
    S.signals = window.LiveSignals.start({
      db: db, cohort: S.cohort, session: S.mainCall ? Object.assign({}, S.session, { meet_url: S.mainCall }) : S.session, meId: S.me.id, teaching: S.teaching, groups: S.groups,
      inRoom: function () { return !!S.room.groupId; },
      roomGroup: function () { return S.room.groupId ? S.groups.filter(function (g) { return g.id === S.room.groupId; })[0] || null : null; },
      memberId: function () { return S.asMember || S.me.id; },
      roomShows: roomShowsBox, roomAnswer: roomAnswerBox,
      roomStage: roomStageBox, reloadRoom: function () { reloadGroups(); },
      // A card a leader shows goes on the main stage too, the one place
      // the whole call is looking (found in the loop's live Meet test: it
      // reached learners' panels and nowhere else).
      onChange: function (st) {
        breakoutsChanged(st);
        if (S.room.groupId) { drawRoomStage(); sendStage(); }
        // A learner's stage of the rooms follows each launch, call back, and
        // clock running out, not only rooms appearing (real call, December 4,
        // 2026: a relaunch left a learner's stage on the last launch's debrief).
        var BL = window.BreakoutsLib, pk = BL ? BL.phaseKey(st, Date.now()) : '';
        if (pk !== (S.roomsSent || '')) { S.roomsSent = pk; sendStage(); roomsWorkChanged(); readRoomsDetail(); }
        var c = st && st.card ? { id: st.card.id, body: st.card.body, endsAt: st.card.ends_at ? Date.parse(st.card.ends_at) : null } : null;
        var rec = !!(st && st.recording);
        if (JSON.stringify(c) === JSON.stringify(S.card || null) && rec === !!S.recording) return;
        S.card = c; S.recording = rec; sendStage();
      },
      nameOf: nameOf, people: people, roomMinutes: function () { var r = roomsScene(); return r && r.minutes ? r.minutes : (show ? show.minutes : 25); },
      mounts: {
        recording: $('[data-sig-recording]'), where: S.teaching && !S.room.groupId && !standalone ? null : $('[data-sig-where]'), card: $('[data-sig-card]'), stage: $('[data-sig-stage]'),
        controls: S.teaching ? root.querySelector('[data-state="ready"]') : null
      }
    });
    // Each cue group sits in the scene it belongs to (ShowViewLib.SLOTS).
    // Inside Meet the card goes on the main stage itself, so no card page.
    if (S.teaching) S.show.cues($('[data-sig-controls-body]'), { cardHref: standalone ? '/card/?c=' + encodeURIComponent(S.cohort.slug) : null });
  }

  // A room marks the one thing it will show when everyone is back (ADDON-
  // DESIGN.md, The rooms, rule 5): one press on any answer it saved, its
  // board, or a member's app, and another press on the marked one unmarks
  // it. It can change until the call back; the database refuses after.
  function roomShowsBox(g) {
    var RV = window.RoomsViewLib;
    if (!RV || S.teaching || !g || !g.breakout) return null;
    if (!S.roomShows) S.roomShows = el('div', 'room-shows');
    readRoomItems(g);
    drawRoomShows(g);
    return S.roomShows;
  }
  // The room answers the question it was sent with, the way it was asked (B2):
  // asked of each person, everyone answers in their own name with the main
  // call's own answer form; asked of the room, one answer anyone in it can
  // change until the call back; with only a prompt, the room's own words.
  function roomQuestion(g) {
    var now = (S.groups || []).filter(function (x) { return x.id === g.id; })[0] || g;
    return now.room_check ? { check: (S.allChecks || []).filter(function (k) { return k.id === now.room_check; })[0] || null, by: now.answer_by } : null;
  }
  function roomAnswerBox(g) {
    if (S.teaching || !g || !g.breakout) return null;
    if (!S.roomAnswer) S.roomAnswer = el('div', 'room-answer');
    readRoomAnswer(g);
    drawRoomAnswer(g);
    return S.roomAnswer;
  }
  function readRoomAnswer(g) {
    if (S.roomAnswerFor === g.id && Date.now() - (S.roomAnswerAt || 0) < 5000) return;
    S.roomAnswerFor = g.id; S.roomAnswerAt = Date.now();
    db.from('room_posts').select('id, check_id, body, choice, value, user_id, updated_at').eq('group_id', g.id).eq('kind', 'answer').then(function (r) {
      if (r.error) return;
      var rq = roomQuestion(g), want = rq && rq.check ? rq.check.id : null;
      var mine = (r.data || []).filter(function (x) { return (x.check_id || null) === want; })[0] || null;
      if (JSON.stringify(mine) === JSON.stringify(S.roomAnswerRow || null)) return;
      S.roomAnswerRow = mine;
      if (!S.roomAnswer || !S.roomAnswer.contains(document.activeElement)) drawRoomAnswer(g);
    });
  }
  function sendRoomAnswer(g, answer) {
    return db.rpc('room_answer', { room: g.id, answer: answer }).then(function (r) {
      if (r.error) return r.error.message;
      S.roomAnswerAt = 0; readRoomAnswer(g);
      return null;
    });
  }
  function drawRoomAnswer(g) {
    var box = S.roomAnswer, RP = window.RoomPostsLib;
    if (!box) return;
    var rq = roomQuestion(g), row = S.roomAnswerRow || null, open = roomPhase().phase === 'running';
    box.replaceChildren();
    if (rq && rq.check && rq.by === 'each') { box.appendChild(studentCheck(rq.check)); return; }
    if (rq && rq.check) {
      var k = rq.check, card = el('article', 'cohort-card live-check room-answer-card');
      card.appendChild(el('p', 'p2-label', 'Our answer'));
      card.appendChild(el('h3', null, k.prompt));
      var said = row ? L.answerText(k, row) : null;
      if (said) card.appendChild(el('p', 'small', (row.user_id === who() ? 'You' : S.names[row.user_id] || 'Someone in your room') + ' answered: ' + said));
      if (open) card.appendChild(Q.answer(k, row, { label: 'Our answer', onSend: function (r2) { return sendRoomAnswer(g, r2); } }));
      box.appendChild(card);
      return;
    }
    // Only a prompt: the room's words, up to 400 characters.
    var f = el('form', 'cohort-form room-answer-words');
    var lab = el('label', null, 'Our answer');
    var t = el('textarea'); t.rows = 3; t.maxLength = 400; t.value = row && row.body ? row.body : ''; t.disabled = !open;
    lab.appendChild(t); f.appendChild(lab);
    if (row && row.body) f.appendChild(el('p', 'small', (row.user_id === who() ? 'You' : S.names[row.user_id] || 'Someone in your room') + ' wrote it.'));
    var acts = el('div', 'actions'), st = el('span', 'ui-inline-status'); st.setAttribute('role', 'status');
    if (open) acts.appendChild(PC.submit(row ? 'Change our answer' : 'Send our answer', 'outline', { rank: 2 }));
    acts.appendChild(st); f.appendChild(acts);
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var a = RP ? RP.answerWords(t.value) : { body: t.value.trim() };
      if (a.error) { st.textContent = a.error; return; }
      st.textContent = 'Sending…';
      sendRoomAnswer(g, { body: a.body }).then(function (err) { st.textContent = err ? 'Not sent: ' + err : 'Sent.'; });
    });
    box.appendChild(f);
  }
  // A room's own call has no main stage until someone in it opens one (ADDON-
  // DESIGN.md, The rooms, rule 8): the room card's one button starts Meet's
  // activity from the press, with the room's board on the stage (roomView).
  // A room given more time runs on to its own end, past the call back (The
  // rooms, rule 16), on its stage as on its card.
  function roomPhase() {
    var st = S.signals ? S.signals.state() : null, now = Date.now(), w = st && window.SignalsLib ? window.SignalsLib.where(st, now, false) : null;
    var ph = w ? { phase: w.kind === 'back' ? 'back' : 'running', because: w.because || null, endsAt: w.signal && w.signal.ends_at ? Date.parse(w.signal.ends_at) : null } : { phase: null };
    var BL = window.BreakoutsLib, gid = S.room && S.room.groupId;
    var g = gid ? (S.groups || []).filter(function (x) { return x.id === gid; })[0] : null;
    if (!BL || !st || !g || !g.ends_at) return ph;
    return BL.ownPhase(ph, st.rooms ? st.rooms.ends_at : null, !!st.together, g.ends_at, now);
  }
  // Only a leader may make a group's board (boards_open), so the launching
  // leader's panel makes each room's board at once: anyone in the room can
  // then put it on their call's stage before a leader ever opens it.
  function makeRoomBoards() {
    (S.groups || []).forEach(function (g) {
      db.rpc('open_board', { c: S.cohort.id, s: S.session.id, g: g.id }).then(function (r) { if (r.error) console.log('[addon] making ' + g.name + '’s board: ' + r.error.message); }, function () {});
    });
  }
  function roomStageBox(g) {
    if (!g || !side || standalone) return null;
    if (!S.roomStage) S.roomStage = el('div', 'room-stage-offer');
    S.roomStageKey = null;
    drawRoomStage();
    return S.roomStage;
  }
  function drawRoomStage() {
    var box = S.roomStage;
    readRoomSent();
    if (!box) return;
    var RS = window.RoomSendsLib, sent = S.roomSent || null;
    var o = A.roomStageOffer({ inRoom: !!(S.room && S.room.groupId), phase: roomPhase().phase, stageOn: !!S.stageOn, othersOn: !!S.roomStageElsewhere, said: S.roomStageSaid, sent: sent ? sent.kind : null });
    var key = JSON.stringify([o, sent && sent.id]);
    if (key === S.roomStageKey) return;
    if (box.contains(document.activeElement) && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return;
    S.roomStageKey = key;
    box.replaceChildren();
    box.hidden = !o;
    if (!o) return;
    // What the room was sent (Sending content into the rooms, rule 3): a row
    // with the kind's icon and what it is; a workbook is filled in right here.
    var row = sent && RS ? RS.cardRow(sent) : null;
    if (row) box.appendChild(PC.row({ tag: 'div', icon: row.icon, title: row.title, sub: row.sub, cls: 'room-sent' }));
    if (sent && sent.kind === 'workbook') drawSentWorkbook(box, sent);
    if (o.button) box.appendChild(el('div', 'actions')).appendChild(button(o.button, 'primary', openRoomStage));
    if (o.line) { var p = el('p', 'small', o.line); p.setAttribute('role', 'status'); box.appendChild(p); }
  }
  function openRoomStage() {
    var started;
    // From the press itself: Meet starts an activity only on a person's gesture.
    try { started = side.startActivity({ mainStageUrl: location.origin + '/addon/stage/', sidePanelUrl: location.origin + '/addon/' }); } catch (e) { started = Promise.reject(e); }
    S.roomStageSaid = null;
    Promise.resolve(started).then(function () {
      S.stageOn = !ZOOM; S.roomStageSaid = null;
      drawRoomStage(); sendStage();
    }, function (err) {
      console.log('[addon] room stage: ' + (err && (err.errorType || err.name || err.message) || err));
      // Meet allows one activity a call: a refusal means it is open already.
      S.roomStageElsewhere = A.roomStageElsewhere(err);
      S.roomStageSaid = S.roomStageElsewhere ? null : A.roomStageError(err);
      drawRoomStage();
    });
  }
  // The room's stage: its own board, with the rooms' clock, while the rooms
  // run (the In groups part's template and heading come with the part's id),
  // and the way back after the call back. Null outside a room's call.
  function roomView() {
    if (!S.room || !S.room.groupId) return null;
    var g = (S.groups || []).filter(function (x) { return x.id === S.room.groupId; })[0] || null;
    var ph = roomPhase(), rp = roomsPart() || roomsScene(), sent = S.roomSent || null;
    // A board sent to the room is its own board, laid from the template it was sent with.
    var sb = sent && sent.kind === 'board' ? sent : null;
    var links = A.boardLinks(S.cohort, S.session, S.room.groupId, sb ? sb.template : null, sb ? sb.part || null : boardPartId(rp, S.room.groupId));
    var check = sent && sent.kind === 'question' ? (S.allChecks || []).filter(function (k) { return k.id === sent.check; })[0] || null : null;
    return A.roomStage({ inRoom: true, phase: ph.phase, because: ph.because, endsAt: ph.endsAt, board: links && links.stage, name: g && g.name, prompt: g && g.prompt, groupOpen: !!g,
      sent: sent && (sent.kind !== 'question' || check) ? sent : null, check: check, mstate: S.roomMstate || null });
  }
  // What this room was sent (ADDON-DESIGN.md, Sending content into the rooms):
  // its newest room_sends row, read when the room changes, on each new row,
  // and at most every few seconds as the card redraws.
  function readRoomSent() {
    var gid = S.room && S.room.groupId, RS = window.RoomSendsLib;
    if (!gid || !RS) { if (S.roomSentFor) { S.roomSentFor = null; S.roomSent = null; openRoomModel(null); } return; }
    if (S.roomSentFor !== gid) {
      S.roomSentFor = gid; S.roomSent = null; S.roomSentAt = 0;
      if (S.roomSentChannel && db.removeChannel) { try { db.removeChannel(S.roomSentChannel); } catch (e) {} }
      S.roomSentChannel = db.channel ? db.channel('room-sends-room:' + gid)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'room_sends', filter: 'group_id=eq.' + gid }, function () { S.roomSentAt = 0; readRoomSent(); }) : null;
      if (S.roomSentChannel) S.roomSentChannel.subscribe();
      openRoomModel(gid);
    }
    if (Date.now() - (S.roomSentAt || 0) < 5000) return;
    S.roomSentAt = Date.now();
    db.from('room_sends').select('id, group_id, kind, ref, every, created_at').eq('group_id', gid).order('created_at', { ascending: false }).limit(1).then(function (r) {
      if (r.error || S.roomSentFor !== gid) return;
      var s = RS.latest(r.data || [], gid);
      if (JSON.stringify(s) === JSON.stringify(S.roomSent || null)) return;
      var was = S.roomSent;
      S.roomSent = s; S.roomStageKey = null;
      // A question sent to the room is its question now: the card's answer form follows.
      if (s && s.kind === 'question' && (!was || was.id !== s.id)) { reloadGroups(); if (typeof refreshLive === 'function') refreshLive(); }
      drawRoomStage(); sendStage();
    }, function () {});
  }
  // A model sent to be shared moves on the room's own private channel
  // ('room-model:<group>', migration 20261209030000): each stage's change goes
  // to the others in the room, and theirs come back to this person's stage.
  function openRoomModel(gid) {
    if (S.roomModel && db.removeChannel) { try { db.removeChannel(S.roomModel); } catch (e) {} }
    S.roomModel = null; S.roomMstate = null;
    if (!gid || !db.channel) return;
    S.roomModel = db.channel('room-model:' + gid, { config: { private: true, broadcast: { self: false } } })
      .on('broadcast', { event: 'mstate' }, function (m) {
        var p = (m && m.payload) || {};
        if (typeof p.state !== 'string' || p.state.length > 20000) return;
        S.roomMstate = { state: p.state, seq: ((S.roomMstate && S.roomMstate.seq) || 0) + 1 };
        sendStage();
      });
    S.roomModel.subscribe();
  }
  function roomModelSend(state) {
    if (typeof state !== 'string' || state.length > 20000) return;
    try { S.roomModel.send({ type: 'broadcast', event: 'mstate', payload: { state: state } }); } catch (e) { console.log('[addon] room model: ' + (e && e.message)); }
  }
  // A workbook sent to the room, answered together on the room card, as a
  // breakout part's group workbook is (drawRoomWorkbook).
  function drawSentWorkbook(box, sent) {
    var gid = S.room && S.room.groupId;
    S.workbooks = S.workbooks || {};
    var w = S.workbooks[sent.workbook];
    if (!w) { needWorkbooks([sent.workbook]).then(function () { if (S.workbooks[sent.workbook]) { S.roomStageKey = null; drawRoomStage(); } }); return; }
    if (!window.WorkbookView || !gid) return;
    var sec = el('section', 'p2-workbook room-sent-workbook'), body = el('div');
    sec.appendChild(el('h2', 'p2-run-name', w.title)); sec.appendChild(body); box.appendChild(sec);
    db.from('workbook_answers').select('*').eq('workbook_id', w.id).eq('group_id', gid).then(function (r) {
      var given = {};
      (r.data || []).forEach(function (a) { given[a.block] = a.value; });
      window.WorkbookView.form(body, { workbook: w, answers: given, image: window.WorkbookView.images(db, w), onSave: function (key, value) {
        return db.from('workbook_answers').upsert({ workbook_id: w.id, cohort_id: S.cohort.id, group_id: gid, block: key, value: value }, { onConflict: 'workbook_id,group_id,block' }).then(function (q) { return q.error ? q.error.message : null; });
      } });
    });
  }
  function readRoomItems(g) {
    if (S.roomItemsFor === g.id && Date.now() - (S.roomItemsAt || 0) < 10000) return;
    S.roomItemsFor = g.id; S.roomItemsAt = Date.now();
    db.from('workbook_answers').select('workbook_id, block, value').eq('group_id', g.id).then(function (r) {
      if (r.error) return;
      var answers = (r.data || []).map(function (x) { return { workbook: x.workbook_id, block: x.block, value: x.value }; });
      return needWorkbooks(answers.map(function (x) { return x.workbook; })).then(function () {
        var items = answerItems(answers);
        if (JSON.stringify(items) === JSON.stringify(S.roomItems || [])) return;
        S.roomItems = items;
        drawRoomShows(g);
      });
    });
  }
  function drawRoomShows(g) {
    var RV = window.RoomsViewLib, box = S.roomShows;
    if (!RV || !box) return;
    var now = (S.groups || []).filter(function (x) { return x.id === g.id; })[0] || g;
    var members = (now.group_members || []).map(function (m) { return m.user_id; });
    var choices = RV.pickChoices({ items: S.roomItems || [], board: !!A.boardLinks(S.cohort, S.session, g.id), members: members, apps: appUrls(), you: who(), nameOf: function (id) { return S.names[id] || 'Someone'; } });
    var pick = now.show_pick || null, said = box.querySelector('[role="status"]');
    var keep = said ? said.textContent : '';
    // The room's screen is its pick while it shares (C5).
    var SL = window.RoomScreenLib, sharing = SL ? SL.screenOf(pick) : null;
    if (sharing) choices.push({ pick: pick, label: 'Our screen' });
    box.replaceChildren();
    var lab = el('p', 'p2-label', 'What your room shows when everyone is back'); lab.id = 'room-shows-label';
    box.appendChild(lab);
    // Radio rows, the chosen one checked (Controls in the panel, rule 18;
    // real call, December 4, 2026: the choices read as plain text).
    var ul = el('ul', 'room-shows-list');
    ul.setAttribute('role', 'radiogroup'); ul.setAttribute('aria-labelledby', 'room-shows-label');
    choices.forEach(function (c) {
      var on = RV.samePick(c.pick, pick);
      var b = PC.radio({ label: c.label, checked: on, onClick: function () {
        b.disabled = true;
        var next = on ? null : c.pick;
        db.rpc('pick_room_show', { room: g.id, pick: next }).then(function (r) {
          var st = S.roomShows.querySelector('[role="status"]');
          if (r.error) { b.disabled = false; if (st) st.textContent = r.error.message; return; }
          if (st) st.textContent = ''; now.show_pick = next;
          drawRoomShows(g);
        });
      } });
      var li = el('li'); li.setAttribute('role', 'none');
      ul.appendChild(li).appendChild(b);
    });
    box.appendChild(ul);
    var status = el('p', 'small'); status.setAttribute('role', 'status'); status.textContent = keep;
    box.appendChild(status);
    // In Zoom a room shows its screen with Zoom's own Share (an app can't
    // open the sharing window there).
    if (SL && ZOOM) box.appendChild(el('p', 'small', 'To show your screen, press Share at the bottom of Zoom.'));
    else if (SL) box.appendChild(SL.box({
      sharing: sharing, canShare: !!(g.breakout && !g.ended_at),
      url: function (id) { return SL.shareUrl(location.origin, { screen: id, name: g.name, cohort: S.cohort.slug, session: S.session.number, group: g.id }); },
      set: function (id) {
        var next = SL.pick(id);
        return db.rpc('pick_room_show', { room: g.id, pick: next }).then(function (r) { if (!r.error) now.show_pick = next; else status.textContent = r.error.message; });
      },
      clear: function (id) {
        return db.rpc('stop_room_screen', { room: g.id, screen: id }).then(function (r) { if (!r.error && r.data) now.show_pick = null; });
      },
      redraw: function () { drawRoomShows(g); }
    }) || el('span'));
  }

  // ------------------------------------------------------------------
  // The drawing board (C4, H4). It needs the hub's sign-in, which Meet
  // keeps apart from this panel and from the main stage, so it opens in
  // its own tab; the teacher presents that tab's stage view.
  // ------------------------------------------------------------------

  function drawBoardActivity() {
    var box = $('[data-board]');
    var part = partNow();
    var links = A.boardLinks(S.cohort, S.session, S.room.groupId, part && part.kind === 'design' ? (part.config || {}).template : null, boardPartId(part, S.room.groupId));
    if (!box || !links) return;
    box.replaceChildren();
    // The main stage already shows the board during its part, so the panel
    // offers one way in, in the words the plan uses.
    box.appendChild(el('p', 'small', links.group ? 'Your group’s own board, kept with the session.' : 'The cohort’s board for this session, kept with it.'));
    var acts = el('div', 'actions');
    var open = newTab(PC.a('primary', 'Open the board')); open.href = links.board; acts.appendChild(open);
    box.appendChild(acts);
  }

  // ------------------------------------------------------------------
  // This session's thread (C5). Meet keeps the panel's storage apart and
  // the sign-in hands over only the hub's tokens, never a GitHub token,
  // so the panel links to the thread instead of reading it; /live/ reads
  // and posts to it.
  // ------------------------------------------------------------------

  function drawThreadActivity() {
    var box = $('[data-thread]');
    if (!box || !S.session) return;
    db.from('sessions').select('discussion_number').eq('id', S.session.id).maybeSingle().then(function (r) {
      var n = r.data && r.data.discussion_number;
      var T = window.SessionThreadLib;
      var url = n && T ? T.threadUrl(S.cohort.github_repo, n) : null;
      box.replaceChildren();
      if (!url) {
        box.appendChild(el('p', 'small', S.teaching
          ? 'This session has no thread yet. Open it on the session page, and it will be linked here for everyone.'
          : 'Your leader has not opened this session’s thread yet.'));
      } else {
        box.appendChild(el('p', 'small', 'Links, questions for later, and what you are stuck on go here, and they stay on GitHub under your own name.'));
        var a = PC.a('primary', 'Open the thread on GitHub'); a.href = url; a.target = '_blank'; a.rel = 'noopener';
        box.appendChild(el('p')).appendChild(a);
      }
      var live = el('a', null, 'Read and post on the session page'); live.href = '/session/?c=' + encodeURIComponent(S.cohort.slug) + '&s=' + S.session.number; live.target = '_blank'; live.rel = 'noopener';
      box.appendChild(el('p', 'small')).appendChild(live);
    });
  }

  function drawFrame() {
    $('[data-cohort-title]').textContent = S.cohort.title;
    var group = S.room.groupId ? S.groups.filter(function (g) { return g.id === S.room.groupId; })[0] : null;
    $('[data-where]').textContent = (window.CohortLib ? window.CohortLib.sessionName(S.session.number, S.cohort) : 'Week ' + S.session.number) + (group ? ', ' + (group.breakout ? group.name : group.name + '’s room') : S.groups.length ? ', the main call' : '') + (S.teaching ? '. You are leading.' : '.') + (S.room.ambiguous ? ' Another cohort uses this call too.' : '');
    var full = $('[data-full-link]'); full.href = '/session/?c=' + encodeURIComponent(S.cohort.slug) + '&s=' + S.session.number;
    // Outside Meet, this page already is the browser tab.
    full.hidden = standalone;
    if (standalone) document.title = (window.CohortLib ? window.CohortLib.sessionName(S.session.number, S.cohort) : 'Week ' + S.session.number) + ', ' + S.cohort.title + ' | Human Shaped';
    $('[data-fallback-link]').href = '/addon/?c=' + encodeURIComponent(S.cohort.slug) + '&s=' + S.session.number;
    $('[data-open-stage]').hidden = !S.teaching || standalone;
    $('[data-open-panels]').hidden = !S.teaching || standalone || !!S.stageOn;
    stageButtons(S.stageOn);
    // The main stage is a leader's first move in a call, so its button sits
    // at the top of the panel, not below every part.
    if (S.teaching && !standalone) {
      var head = root.querySelector('.addon-head');
      head.appendChild($('[data-open-stage]'));
      head.appendChild($('[data-stage-status]'));
      // The welcome is a stage control too, not a part of the plan (found
      // in the live Meet test: it sat alone in an empty box under each part).
      var wt = $('[data-welcome-toggle]'); PC.relabel(wt, wt.textContent, { variant: 'outline small' });
      head.appendChild(wt);
    }
    $('[data-part-controls]').hidden = !S.teaching;
    $('[data-ask-wrap]').hidden = !S.teaching;
    if (S.teaching) startAsking();
  }

  // ------------------------------------------------------------------
  // The session now
  // ------------------------------------------------------------------

  // ------------------------------------------------------------------
  // Running the show (R3)
  // ------------------------------------------------------------------

  var V = window.ShowViewLib, SL = window.ShowLib;
  function shared() { return !!(S.run && S.run.shared); }
  function sceneOf(key) { return (S.list || []).filter(function (s) { return s.key === key; })[0] || null; }

  // The scene happening now: where the teacher moved the show, or, without
  // the shared show, the one the clock says (as before R3).
  function partNow() {
    // With the shared show, nothing is on until a leader starts it, even
    // when the schedule says a later part (found in the live Meet test:
    // parts never run showed as done).
    if (shared()) return S.run.current() ? sceneOf(S.run.current()) : null;
    return lib.partNow(S.list || S.parts, S.session.starts_at, new Date(), S.chosenPart);
  }

  // When the current scene's clock runs out: the show's own clock, or the
  // panel's (before R3).
  function endsNow() {
    if (shared() && S.run.state()) return V.endsAt(S.run.state(), partNow());
    return S.timerEnds;
  }

  function showChanged() {
    if (!S.show || !S.run) return;
    var list = V.scenes(S.run.list());
    var changed = JSON.stringify(list) !== JSON.stringify(S.list);
    S.list = list;
    if (shared()) { var was = JSON.stringify(S.onStage); S.onStage = V.pinOf(S.run.state()); if (JSON.stringify(S.onStage) !== was) loadStageDetail(); }
    $('[data-timer]').hidden = shared();
    $('[data-next-part]').hidden = shared();
    if (changed) { S.drawnPart = undefined; S.show.setScenes(S.list); }
    drawPart(true);
    drawQueue(); drawChecks();
    if (S.checks) drawSceneQuestion();
    drawBoardActivity();
    if (S.rooms && S.rooms.setPlan) S.rooms.setPlan({ turn: L.roomTurn(roomsScene(), 3), prompt: roomsPrompt() });
    drawPartTools();
    if (S.breakouts) S.breakouts.draw();
  }

  // Back and next without the show (before R3): the panel's own place.
  function stepLocal(d) {
    var key = V.step(S.list || S.parts, (partNow() || {}).key, d);
    if (!key) return;
    var s = sceneOf(key);
    S.chosenPart = key;
    S.timerEnds = s ? Date.now() + s.minutes * 60000 : null;
    drawPart(true);
  }

  // The clock and what the main stage shows instead, on the current scene.
  function drawRunInfo() {
    if (!S.show || !S.show.tick) return;
    var left = A.timeLeft(endsNow(), Date.now());
    S.show.tick({ left: V.leftText(left), clockOn: left != null, pinned: pinnedText(), slide: slideInfo() });
    if (S.newPanel) drawFrameNow(left);
  }
  // ------------------------------------------------------------------
  // The redesigned panel's frame (ADDON-DESIGN.md).
  // ------------------------------------------------------------------

  function startFrame() {
    S.frame = window.PanelFrame.mount({ root: root, teaching: S.teaching });
    var F = S.frame, mine = S.teaching ? 'tools' : 'mine';
    // Not recording's Record opens the recorder, as Before you start does.
    if (S.teaching) F.onChip(function (act) { if (act !== 'Record') return; var b = root.querySelector('[data-sig-rec-open]'); if (b) b.click(); });
    S.frameTools = el('div', 'p2-group p2-toolset');
    root.querySelector('.addon-head').hidden = true;
    // Now: where to go and what is said to everyone, then the part's own needs.
    S.nowNotes = el('section', 'p2-notes');
    S.nowNotes.setAttribute('aria-label', 'Your notes');
    S.nowWhat = el('p', 'p2-what');
    var now = F.pane('now');
    S.partTools = el('section', 'p2-group p2-part-tools'); S.partTools.hidden = true;
    S.partTools.setAttribute('aria-label', 'For this part');
    if (S.teaching && window.PartCard) {
      // The leader's Session tab is the part on now (ADDON-DESIGN.md, December
      // 3, 2026): Before you start, or Speaker notes, the part under its kind, and Everyone, then the
      // run of show. The same card draws an open room's host panel.
      S.pc = window.PartCard.mount(now);
      ['[data-sig-recording]', '[data-sig-where]', '[data-sig-card]', '[data-sig-stage]'].forEach(function (s) { S.pc.room.appendChild($(s)); });
      S.cardPart = el('div', 'p2-group'); S.pc.part.appendChild(S.cardPart);
      S.cardVideo = el('div', 'p2-group'); S.pc.part.appendChild(S.cardVideo);
      S.cardFill = el('div', 'p2-group'); S.cardFill.hidden = true; S.pc.part.appendChild(S.cardFill);
      S.cardSaid = el('p', 'small'); S.cardSaid.setAttribute('role', 'status'); S.pc.part.appendChild(S.cardSaid);
      S.partToolsPart = el('div', 'p2-group'); S.pc.part.appendChild(S.partToolsPart);
      S.pc.room.appendChild(S.partTools);
      // An open question and its answers come first in Everyone, above the rooms'
      // work: on a short panel (Zoom's) they sat below the rooms and went unseen
      // (real call, December 11, 2026).
      S.roomSlots = el('div', 'pc-slots');
      var whereBox = $('[data-sig-where]');
      if (whereBox && whereBox.parentNode === S.pc.room) S.pc.room.insertBefore(S.roomSlots, whereBox); else S.pc.room.appendChild(S.roomSlots);
      drawTalkMirror(S.pc.before);
      F.put('plan', S.pc.run);
      F.put('plan', $('[data-show]'));
      $('[data-show]').hidden = true;
    } else {
      ['[data-sig-recording]', '[data-sig-where]', '[data-sig-card]', '[data-sig-stage]'].forEach(function (s) { now.appendChild($(s)); });
      now.appendChild(S.nowWhat);
      if (S.teaching) now.appendChild(S.nowNotes);
      if (S.teaching) drawTalkMirror(now);
      now.appendChild(S.partTools);
      // Plan: the parts, one line each.
      if (S.teaching) F.put('plan', $('[data-show]')); else $('[data-show]').hidden = true;
    }
    // The session's name and Run another session are the panel's menu, one
    // press away from every part (One card, one button).
    if (S.teaching && !standalone && S.room && S.room.code) { if (!F.menu || !F.menu({ body: runPick() })) F.pane('plan').insertBefore(runPick(), F.pane('plan').firstChild); }
    // What everyone sees: Learners see and the panel's own stage, opened
    // from the frame's stage line.
    if (S.pc && F.onSee) F.onSee(function () { drawLearnerGlance(partNow()); });
    // Tools and People, for a leader; Mine, for a learner.
    if (S.teaching) {
      var stage = el('section', 'p2-group');
      var acts = el('div', 'actions');
      ['[data-open-stage]', '[data-open-panels]', '[data-close-stage]', '[data-welcome-toggle]'].forEach(function (s) { acts.appendChild($(s)); });
      // The leader shares a screen onto the stage the same way a learner does.
      acts.appendChild(button('Share my screen on the stage', 'outline', function () { if (ZOOM) { if (S.shareSaid) S.shareSaid.textContent = 'Press Share at the bottom of Zoom.'; return; } openShare(); drawShareSaid(); }));
      stage.appendChild(acts);
      S.shareSaid = el('div'); stage.appendChild(S.shareSaid);
      stage.appendChild($('[data-stage-status]'));
      F.put('tools', stage);
      F.put('tools', $('[data-ask-wrap]'));
      F.put('tools', $('[data-breakouts]'));
      S.appsBox = el('div', 'p2-apps'); F.put('tools', S.appsBox);
      // The board is its own tool, one press from the tiles (Ben, November 11, 2026).
      S.boardTool = el('section', 'p2-group');
      S.boardPin = el('div', 'actions'); S.boardTool.appendChild(S.boardPin);
      F.put('tools', S.boardTool);
      // Open rooms' tools, through the call's own room (CohortRoom).
      S.svcSite = el('section', 'p2-group'); S.svcModel = el('section', 'p2-group'); S.svcClock = el('section', 'p2-group'); S.svcVote = el('section', 'p2-group'); S.svcVideo = el('section', 'p2-group');
      [S.svcSite, S.svcModel, S.svcClock, S.svcVote, S.svcVideo].forEach(function (n) { n.hidden = true; F.put('tools', n); });
      S.nowAsks = el('div', 'p2-asks'); S.nowAsks.hidden = true;
      if (S.pc) S.pc.room.insertBefore(S.nowAsks, S.pc.room.firstChild); else F.pane('now').insertBefore(S.nowAsks, F.pane('now').firstChild);
      F.put('tools', S.frameTools);
      S.stageTools = stage; S.askTool = $('[data-ask-wrap]'); S.breakTool = $('[data-breakouts]');
      S.breakTool.hidden = !!(standalone || S.room.groupId);
      S.tiles = el('div', 'p2-tiles');
      S.toolBack = el('div', 'p2-toolback');
      S.toolBack.appendChild(button('All tools', 'icon', closeTool, { icon: 'arrow-left' }));
      S.toolBack.appendChild(el('span', 'p2-toolname'));
      F.pane('tools').insertBefore(S.toolBack, F.pane('tools').firstChild);
      F.pane('tools').insertBefore(S.tiles, F.pane('tools').firstChild);
      // Only the list of tools is watched, never the tiles themselves: drawing
      // them would wake this again, for ever (it froze the panel, November 6, 2026).
      var tilesSoon = null;
      new MutationObserver(function () { clearTimeout(tilesSoon); tilesSoon = setTimeout(drawTiles, 50); }).observe(S.frameTools, { childList: true, attributes: true, attributeFilter: ['hidden'], subtree: true });
      setTimeout(function () { drawTiles(); drawBoardPin(); }, 0);
      F.put('people', $('[data-roster]'));
      if (S.pc) { S.peoplePrework = el('section', 'p2-group p2-people-prework'); F.put('people', S.peoplePrework); }
      F.put('people', $('[data-recognize]'));
    } else {
      // What a learner does in the call stays in Now: back to the class's
      // stage when trying an app, and asking their leader (Ben, November 11, 2026).
      // One view for a learner, in the order a class happens (Ben, November
      // 12, 2026: "What does 'mine' mean to a learner (nothing). What does it
      // matter if it is happening 'now'?"): what the class is doing and the
      // question, then their app, then asking their leader.
      S.backBox = el('div', 'actions p2-back'); S.backBox.hidden = true; now.insertBefore(S.backBox, now.firstChild);
      // Show your work folds to one line until it is wanted (ADDON-DESIGN.md,
      // December 4, 2026); only the learner's own press opens it by choice.
      // A row that opens in place: its icon, Show your work, and a chevron
      // (Controls in the panel, rule 17).
      S.appSection = PC.disclosure({ title: W().work, icon: 'app-window', cls: 'p2-group p2-learn-app' }); S.appSection.setAttribute('aria-label', 'Show your work');
      S.appSum = S.appSection.row;
      S.appSum.addEventListener('click', function () { S.workOpened = !S.appSection.open; });
      S.mineApp = el('div', 'p2-myapp'); S.appSection.appendChild(S.mineApp);
      S.classApps = el('div', 'p2-class-apps'); S.appSection.appendChild(S.classApps);
      S.appSection.hidden = S.cohort && S.cohort.schedule === 'custom';
      now.appendChild(S.appSection);
      S.mineAsk = el('section', 'p2-group p2-mine-ask'); S.mineAsk.setAttribute('aria-label', 'Ask your leader'); now.appendChild(S.mineAsk);
      S.nameBox = el('section', 'p2-group p2-my-name'); S.nameBox.hidden = true; now.appendChild(S.nameBox);
      now.appendChild(S.frameTools);
      now.appendChild($('[data-guest-signin]').parentNode);
      now.appendChild($('[data-recognize]'));
      // Parts of the panel are drawn by several hands (the run of show's
      // slots, the room's signals, the call's room), each inserting where it
      // likes; one order puts them back as a class happens, footer last.
      var soon = false;
      new MutationObserver(function () { if (soon) return; soon = true; Promise.resolve().then(function () { soon = false; arrangeLearner(); }); }).observe(now, { childList: true });
    }
    root.querySelector('.addon-more').hidden = true;
    F.put(S.teaching ? mine : 'now', root.querySelector('.addon-foot'));
    // A leader keeps reactions in the bar that stays; a learner reacts on the
    // stage, where everyone sees it, so their panel does not repeat them.
    if (S.teaching) F.low.appendChild($('[data-react]')); else $('[data-react]').hidden = true;
    drawMark(F.low);
    F.on(function () { nextMove(); }, function () { if (S.studioKey) studioDone(); if (S.run) S.run.step(-1).then(afterMove); });
    if (S.teaching && F.onNudge) F.onNudge(nudgeClock);
  }
  // A part's clock, started and stopped by the leader.
  function runClock(on) {
    if (!shared()) { $('[data-timer]').click(); return; }
    if (on && !S.run.current()) {
      var p = partNow() || (S.list || S.parts || [])[0];
      if (p) S.run.go(p.key).then(function () { return S.run.clock(true); });
      return;
    }
    // Stop, then Start, carries on from where it stopped (found in
    // the live Meet test: Start went back to the full time).
    var part = partNow();
    if (!on) {
      var left = A.timeLeft(endsNow(), Date.now());
      if (part && left) S.paused[part.key] = left;
      S.run.clock(false);
      return;
    }
    var kept = part && S.paused[part.key];
    if (part) delete S.paused[part.key];
    S.run.clock(true, kept ? new Date(Date.now() - (part.minutes * 60 - kept) * 1000) : null);
  }
  // A running part clock moves by half a minute either way.
  function nudgeClock(delta) {
    var part = partNow(), end = endsNow() ? new Date(endsNow()).getTime() : null;
    if (!part || !end) return;
    var to = Math.max(Date.now(), end + delta * 1000);
    if (!shared()) { S.timerEnds = to; tick(); return; }
    S.run.clock(true, new Date(to - part.minutes * 60000));
  }

  // A leader's own share of the talking in the last recorded session, for
  // the leader alone (Ben, November 11, 2026: "if the leader is aware of
  // their own talk time, they are more likely to ask questions rather than
  // continue to talk"). Never anyone else's, never compared.
  function drawTalkMirror(mount) {
    if (!S.me || !S.cohort || !S.session || !window.ReplayLib) return;
    var line = el('p', 'p2-talk-mirror'); line.hidden = true;
    mount.appendChild(line);
    Promise.all([
      db.from('sessions').select('id, number, title').eq('cohort_id', S.cohort.id).neq('id', S.session.id),
      db.from('session_talk').select('session_id, user_id, started_s, ended_s').eq('cohort_id', S.cohort.id).neq('session_id', S.session.id).limit(20000)
    ]).then(function (res) {
      if (res[0].error || res[1].error) return;
      var by = {};
      res[1].data.forEach(function (t) { (by[t.session_id] = by[t.session_id] || []).push(t); });
      var last = res[0].data.filter(function (x) { return by[x.id]; }).sort(function (a, b) { return b.number - a.number; })[0];
      if (!last) return;
      var p = window.ReplayLib.share(by[last.id], S.me.id);
      if (p == null) return;
      line.textContent = 'In ' + (lib.sessionTitle ? lib.sessionTitle(last, S.cohort) : 'the last session') + ', you did ' + p + ' percent of the talking.';
      line.title = 'From its recording.';
      line.hidden = false;
    });
  }

  // Mark this moment: one press keeps the time, for leaders and learners, to
  // find later beside the recording. Only the person who marks sees it
  // (session_marks, migration 20261112010000). While the call's video is on
  // the stage it keeps the video's seconds too (VideoPart.markAt).
  function drawMark(mount) {
    if (!S.me || !S.session || !S.cohort || standalone) return;
    var row = el('div', 'p2-mark');
    var said = el('span', 'p2-mark-said'); said.setAttribute('role', 'status');
    var word = null, last = null, quiet = null;
    var press = button('Bookmark this moment', 'icon p2-mark-btn', function () {
      press.disabled = true;
      var vm = window.VideoPart && window.VideoPart.markAt && S.svc ? window.VideoPart.markAt(S.svc.state()) : null;
      db.from('session_marks').insert(Object.assign({ cohort_id: S.cohort.id, session_id: S.session.id }, vm || {})).select('id').single().then(function (r) {
        press.disabled = false;
        if (r.error) { said.textContent = 'Not marked: ' + r.error.message; return; }
        last = r.data.id;
        row.hidden = false;
        said.textContent = vm && window.VideoSyncLib ? 'Bookmarked at ' + window.VideoSyncLib.clockText(vm.video_at) + ' in the video.'
          : 'Bookmarked ' + new Date().toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) + '.';
        if (!word) {
          word = el('form', 'p2-mark-word');
          var i = el('input'); i.type = 'text'; i.maxLength = 80; i.placeholder = 'A word to find it by'; i.setAttribute('aria-label', 'A word to find this mark by');
          var ok = PC.submit('Save', 'outline small');
          word.appendChild(i); word.appendChild(ok);
          word.addEventListener('submit', function (ev) {
            ev.preventDefault();
            var w = i.value.trim();
            if (!w || !last) return;
            db.from('session_marks').update({ word: w }).eq('id', last).then(function (u) { said.textContent = u.error ? 'Not saved: ' + u.error.message : 'Bookmarked: ' + w + '.'; i.value = ''; word.hidden = true; clearTimeout(quiet); quiet = setTimeout(function () { row.hidden = true; }, 6000); });
          });
          row.appendChild(word);
        }
        word.hidden = false;
        clearTimeout(quiet);
        quiet = setTimeout(function () { if (word && !word.contains(document.activeElement)) { word.hidden = true; row.hidden = true; } }, 20000);
      });
    });
    press.title = 'Bookmark this moment. Find it later beside the recording, on the session page; only you see your bookmarks.';
    row.appendChild(said);
    var slot = S.frame && S.frame.markSlot ? S.frame.markSlot() : null;
    row.hidden = !!slot;
    if (slot) { slot.replaceChildren(press); } else row.insertBefore(press, said);
    mount.appendChild(row);
  }

  // Open rooms' tools in this cohort's call: the call's own room carries a
  // website, a clock, Propose and vote, and stances (ADDON-DESIGN.md).
  function startCohortRoom() {
    if (S.svc || standalone || !window.CohortRoom || !window.RoomClient || !S.room || !S.room.code || S.room.groupId) return;
    S.svc = window.CohortRoom.start({ code: S.room.code, teaching: S.teaching, name: S.names[S.me && S.me.id] || '', title: S.cohort ? S.cohort.title : '', onChange: drawCohortRoom, copies: S.teaching ? modelCopiesFor : null });
    if (!S.teaching && S.frame) {
      S.svcNow = el('section', 'p2-group'); S.svcNow.hidden = true;
      var now = S.frame.pane('now'); now.insertBefore(S.svcNow, now.firstChild);
      S.svcStances = el('div', 'p2-stance-row'); S.frame.low.appendChild(S.svcStances); S.svc.stanceRow(S.svcStances);
    }
    drawCohortRoom();
  }
  // How the model up in the call's room is used (ModelModes), or null when none is.
  function svcModelUse() {
    var r = S.svc && S.svc.state ? S.svc.state() : null;
    return r && r.on && r.show === 'page' && r.page && window.ModelPicker && window.ModelModes && window.ModelPicker.isModel(r.page.url) ? window.ModelModes.useOf(r.page) : null;
  }
  function drawCohortRoom() {
    if (!S.svc) return;
    drawVideoBits();
    var typing = document.activeElement && document.activeElement.tagName === 'INPUT';
    if (S.teaching && S.svcSite) {
      [[S.svcSite, 'siteTool'], [S.svcModel, 'modelTool'], [S.svcClock, 'clockTool'], [S.svcVote, 'voteTool']].forEach(function (x) {
        if (typing && x[0].contains(document.activeElement)) return;
        x[0].replaceChildren(); x[0].hidden = false; S.svc[x[1]](x[0]);
      });
      drawTiles();
    }
    if (S.svcNow && !(typing && S.svcNow.contains(document.activeElement))) {
      S.svcNow.replaceChildren();
      S.svcNow.hidden = !S.svc.learnerNow(S.svcNow);
    }
    drawStanceRow();
    sendStage();
  }
  // What a learner does now, said as the heading of Now, with the thing to
  // do right under it (Ben, November 11, 2026: headings that "better represent
  // progress being made in the session and what actions people should take").
  function drawLearnerHead(part) {
    if (!S.frame) return;
    var now = S.frame.pane('now');
    if (!S.nowHead) { S.nowHead = el('h2', 'p2-now-head'); now.insertBefore(S.nowHead, now.firstChild); }
    var room = S.svc && S.svc.showing ? S.svc.showing() : null;
    var head = A.learnerHead({ waiting: questionWaiting(), reflection: !!(part && part.kind === 'reflection'), showing: room, questions: svcQuestions(), model: svcModelUse() });
    if (S.nowHead.textContent !== head) S.nowHead.textContent = head;
    S.nowHead.hidden = !head;
    // A new part folds Show your work again, or leads with it on its own
    // part, and starts Ask your leader's list afresh.
    var key = part ? part.key : '';
    if (S.partSeen !== key) {
      S.partSeen = key; S.partSince = part ? new Date().toISOString() : null; S.workOpened = false; S.nameOpened = false;
      if (S.mineApp) drawMyApp();
      drawMyRequests();
    }
    arrangeLearner();
  }
  // The learner's panel in the order a class happens (ADDON-DESIGN.md,
  // December 4, 2026). Only a section out of place is moved, so a box being
  // typed in keeps its focus.
  function arrangeLearner() {
    if (S.teaching || !S.frame || !S.newPanel) return;
    var pane = S.frame.pane('now');
    if (!pane) return;
    function wrapOf(k) { var n = pane.querySelector('[data-show-slot="' + k + '"]'); return n && n.parentNode && n.parentNode.classList.contains('show-slot') ? n.parentNode : n; }
    var st = S.signals && S.signals.state ? S.signals.state() || {} : {};
    // The room card already offers Join while breakouts run, and Show your
    // work already says where a learner stands in the line to show.
    var rooms = wrapOf('rooms'), lead = wrapOf('lead'), wings = wrapOf('wings'), q = wrapOf('questions');
    var cardLeads = !!(st.rooms || st.together) && !S.room.groupId;
    if (wings) wings.style.display = 'none';
    if (rooms) rooms.style.display = cardLeads ? 'none' : '';
    if (lead) lead.style.display = cardLeads ? 'none' : '';
    var foot = root.querySelector('.addon-foot'), signin = $('[data-guest-signin]');
    var map = {
      head: S.nowHead, back: S.backBox, where: $('[data-sig-where]'), recording: $('[data-sig-recording]'), vote: S.svcNow, questions: q,
      work: S.appSection, name: S.nameBox, card: $('[data-sig-card]'), 'signal-stage': $('[data-sig-stage]'),
      what: S.nowWhat, 'part-tools': S.partTools, 'mini-stage': S.mini && S.mini.box,
      slots: Array.prototype.filter.call(pane.children, function (n) { return n.classList.contains('show-slot') && n !== q; }),
      ask: S.mineAsk, anytime: S.frameTools, 'guest-signin': signin && signin.parentNode, recognize: $('[data-recognize]'), foot: foot
    };
    var prev = null;
    A.learnerOrder({ begun: !!partNow(), work: S.workMode }).forEach(function (k) {
      [].concat(map[k] || []).forEach(function (n) {
        if (!n || n.parentNode !== pane) return;
        if (prev && (prev.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_PRECEDING)) pane.insertBefore(n, prev.nextSibling);
        prev = n;
      });
    });
  }
  // For a leader: what the next part will need, before pressing Next (Ben,
  // end of Week 2: "What I can do to prep for the next step").
  function drawNextPreview(part) {
    if (!S.frame || !S.list) return;
    var now = S.frame.pane('now');
    if (!S.nextBox) { S.nextBox = el('section', 'p2-next-preview'); S.nextBox.setAttribute('aria-label', 'Coming next'); }
    if (S.nextBox.parentNode !== now || now.lastChild !== S.nextBox) now.appendChild(S.nextBox);
    var list = S.list, at = part ? list.indexOf(part) : -1, nx = list[at + 1];
    var lines = [];
    if (nx) {
      lines.push((nx.kindName || 'Part') + (nx.minutes ? ', ' + nx.minutes + ' min' : ''));
      var q = nx.own ? plannedAsk(nx) : null;
      if (q) lines.push('Asks everyone \u201c' + q.prompt + '\u201d when you get there');
      if (nx.kind === 'presenter') lines.push('Show your work leads each learner’s panel');
      if (nx.kind === 'design') lines.push('Puts the board on the stage');
      else if (!q) lines.push(nx.slides ? 'Puts its slides on the stage' : 'Puts its title and words on the stage');
      if (nx.goal) lines.push(nx.goal);
    }
    var key = nx ? nx.key + '|' + lines.join('|') : '';
    if (S.nextKey === key) return;
    S.nextKey = key;
    S.nextBox.replaceChildren();
    S.nextBox.hidden = !nx;
    if (!nx) return;
    S.nextBox.appendChild(el('p', 'p2-label', 'Coming next: ' + nx.name));
    var ul = el('ul', 'p2-peek-list');
    lines.forEach(function (t) { ul.appendChild(el('li', null, t)); });
    S.nextBox.appendChild(ul);
  }
  // For a leader: a miniature of a learner's panel and where their stage is,
  // drawn from the same answers their own panel is drawn from (ADDON-DESIGN.md,
  // "Learners see"; Ben, Week 2: "I should never have to ask the learners what
  // is on their screen").
  function drawLearnerGlance(part) {
    if (!S.frame || standalone || !window.LearnerGlance) return;
    var now = S.frame.pane('now');
    if (!S.glance) { S.glance = el('section', 'p2-glance'); S.glance.setAttribute('aria-label', 'What learners see now'); }
    // Learners see is one press away, in What everyone sees, reached from the
    // frame's stage line (One card, one button), never on every part.
    if (S.pc) { var sb = S.frame.seeBox(); if (S.glance.parentNode !== sb) sb.insertBefore(S.glance, sb.firstChild); if (!S.frame.seeing()) return; }
    else if (S.nextBox && S.nextBox.parentNode === now) { if (S.glance.nextSibling !== S.nextBox) now.insertBefore(S.glance, S.nextBox); }
    else if (S.glance.parentNode !== now) now.appendChild(S.glance);
    var k = (S.checks || []).filter(function (x) { return x.state === 'open'; })[0], kind = k ? L.kindOf(k) : null;
    var st = S.signals && S.signals.state ? S.signals.state() || {} : {};
    var presenter = !!(part && part.kind === 'presenter');
    var g = A.learnerSees({
      title: part ? part.name : lib.sessionTitle(S.session, S.cohort),
      what: A.learnerWhat(part, (S.list || [])[0]),
      question: k ? { prompt: k.prompt, kind: kind, labels: kind === 'scale' ? L.scaleLabels(k) : k.choices, points: k.points } : null,
      reflection: !!(part && part.kind === 'reflection'),
      showing: S.svc && S.svc.showing ? S.svc.showing() : null, questions: svcQuestions(), model: svcModelUse(),
      rooms: !!st.rooms, presenter: presenter, custom: !!(S.cohort && S.cohort.schedule === 'custom'),
      stage: { on: !!S.stageOn, view: S.session ? currentView() : null }
    });
    var who = [], RL = window.RosterLib, r = rosterNow();
    if (r) {
      // Said only once someone has it open (D1: "0 of 0" before anyone came).
      // On the card these are Everyone's status above it (Controls in the
      // panel, rule 11), so the card is only the preview.
      if (!S.pc) {
        var openNow = PK ? PK.openLine(r.counts, RL.askingNow(S.checks, S.onStage), guestsOpen()) : RL.summary(r, RL.askingNow(S.checks, S.onStage)).replace(/\.$/, '');
        if (openNow) who.push({ text: openNow });
        if (r.missing.length) who.push({ label: 'Not open yet', names: r.missing.map(function (x) { return x.name; }) });
      }
      if (presenter) {
        var queued = {};
        L.queue(S.items || []).waiting.forEach(function (x) { queued[x.user_id] = true; });
        var people = r.here.map(function (x) { return { id: x.id, name: x.name, app: (S.people.filter(function (p) { return p.user_id === x.id; })[0] || {}).app_url || null }; });
        people.forEach(function (p) { if (p.app && !queued[p.id] && !checkOf(p.app) && !(S.siteVerdicts && S.siteVerdicts[p.app])) siteVerdict(p.app); });
        who = who.concat(A.workVariants(people, queued, checkOf, sessionKind()));
      }
    }
    window.LearnerGlance.draw(S.glance, g, who);
  }
  function questionWaiting() {
    return (S.checks || []).some(function (k) { return k.state === 'open' && !myAnswer(k); });
  }
  function drawStanceRow() {
    if (S.svcStances) S.svcStances.hidden = !(S.svc && S.svc.stancesOpen()) || questionWaiting();
  }
  function nextStep() {
    var part = partNow(), info = slideInfo();
    // A panel opened partway through a part has already arrived there; its
    // first slide step must not reopen a question the leader closed.
    if (part && S.askedFor === undefined) S.askedFor = part.key;
    if (!S.teaching) return null;
    // Before the session the bar's one button is Start the session; the stage
    // is switched on in Before you start (ADDON-DESIGN.md, rule 5).
    if (!part && S.pc) return { label: 'Start the session', go: 'start' };
    if (!S.stageOn && !S.panelsOnly && !standalone) return { label: 'Open the main stage', go: 'stage' };
    if (!part) return { label: 'Start the session', go: 'start' };
    // The welcome pinned over a part hides it: the first press takes the
    // welcome off, so the room sees the slide the leader is on (Week 3
    // rehearsal, 2026-11-18: Next slide moved the panel while the stage
    // stayed on the welcome).
    // Its words name what comes up (Ben, December 9, 2026: the label must say
    // what pressing does; the session is already running here).
    if (S.onStage && S.onStage.kind === 'welcome') return { label: 'Show: ' + (part.title || part.name || 'this part'), go: 'unwelcome' };
    // The board pinned over a part with slides: the first press takes it
    // down, as an open room's does (One card, one button, rule 9; H5).
    if (S.onStage && S.onStage.kind === 'board' && info) return { label: 'Back to the slides', go: 'unpin' };
    if (info && info.next !== 'Next part') return { label: info.next, go: 'step' };
    var list = S.list || [], at = list.indexOf(part), after = list[at + 1];
    return after ? { label: 'Next: ' + (after.title || after.name || 'the next part'), go: 'step' } : { label: 'Last part', disabled: true };
  }
  // The bar's one button, as it reads: Next, and what the press does under it.
  function barNext() {
    var n = nextStep();
    if (!n) return null;
    var part = partNow(), stops = part && window.SlidesLib ? window.SlidesLib.frames(part.slides) : [];
    return PK.nextButton(n, { stops: stops, at: Math.min(slideNow(), Math.max(0, stops.length - 1)) });
  }
  function stale() {
    var st = shared() && S.run.state(), begins = Date.parse(S.session && S.session.starts_at);
    if (!st || !st.scene_started_at || !isFinite(begins) || Date.now() < begins - 10 * 60000) return false;
    return Date.parse(st.scene_started_at) < begins - 10 * 60000;
  }
  function nextMove() {
    var n = nextStep();
    if (!n || n.disabled) return;
    if (S.studioKey) studioDone();
    if (n.go === 'stage') return $('[data-open-stage]').click();
    if (n.go === 'start') return $('[data-start-session]').click();
    // A part made current in a rehearsal before the session keeps a clock
    // that ran out long ago (Week 3: part 1 read 0:00 all part). The first
    // move once the session has begun starts it again, and taking the
    // welcome off with no part begun begins the first.
    if (S.run && stale()) S.run.clock(true);
    if (n.go === 'unpin') return setPin(null);
    if (n.go === 'unwelcome') return shared() && !S.run.current() ? $('[data-start-session]').click() : setPin(null);
    if (S.run) S.run.step(1).then(afterMove);
  }
  // Which session this call runs: the schedule's, or any other the leader picks
  // (call_runs), for someone who missed it.
  function runPick() {
    var box = el('section', 'p2-group p2-run');
    var head = el('p', 'p2-run-name', lib.sessionTitle(S.session, S.cohort));
    box.appendChild(head);
    var said = el('p', 'small'); said.setAttribute('role', 'status');
    var acts = el('div', 'actions');
    var list = el('ul', 'p2-run-list'); list.hidden = true;
    var pick = button('Run another session', 'text', function () {
      list.hidden = !list.hidden; pick.setAttribute('aria-expanded', String(!list.hidden));
    });
    pick.setAttribute('aria-expanded', 'false');
    acts.appendChild(pick);
    if (S.callRun) acts.appendChild(button('Back to the schedule', 'text', function () { said.textContent = 'Going back…'; stopCallRun(function (m) { said.textContent = m; }); }));
    // In a call that is not the cohort's own, a session from the leader's
    // Drive runs in its open room: the file is read here, from this click,
    // handed to the open room, and the call goes back to it (OpenRoom.keep).
    if (S.callRun && window.MyDrive && window.OpenRoom) {
      var driveLi = el('li', 'p2-run-drive');
      var driveBtn = button('Show my Drive sessions', 'text', function () {
        said.textContent = 'Reading your Drive…';
        window.MyDrive.connect().then(function (token) { return window.MyDrive.list(token).then(function (files) {
          said.textContent = files.length ? '' : 'No sessions in your Drive yet.';
          driveBtn.remove();
          files.forEach(function (f) {
            var title = window.MyDrive.title(f);
            var b = button(title, 'p2-run-row', function () {
              said.textContent = 'Opening ' + title + '…';
              window.MyDrive.open(token, f.id).then(function (sess) { window.OpenRoom.keep(sess, f, true); stopCallRun(function (m) { said.textContent = m; }); }, function (e) { said.textContent = e.message; });
            });
            b.appendChild(el('span', 'p2-run-where', window.MyDrive.where(f)));
            var li = el('li'); li.appendChild(b); list.appendChild(li);
          });
        }); }, function (e) { said.textContent = e.message; });
      });
      driveLi.appendChild(driveBtn);
    }
    (S.sessions || []).forEach(function (x) {
      if (x.id === S.session.id) return;
      var li = el('li');
      li.appendChild(button(lib.sessionTitle(x, S.cohort), 'p2-run-row', function () {
        said.textContent = 'Opening ' + lib.sessionName(x.number, S.cohort) + '…';
        runInCall(x.id, function (m) { said.textContent = m; });
      }));
      list.appendChild(li);
    });
    if (driveLi) list.appendChild(driveLi);
    box.appendChild(acts);
    box.appendChild(list);
    box.appendChild(said);
    return box;
  }
  // End the session (ADDON-DESIGN.md, "A leader ends the session"): at the
  // foot of the leader's card, asked once more; once ended, every panel says
  // so (a learner's in its own line, above its footer and the session page's
  // link). Words by Claude, awaiting Ben's review.
  function sessionOver() { return !!(shared() && lib.sessionEnded(S.session, S.run.state())); }
  function drawEnd(part, ended, at, count, roomsRun) {
    var pane = S.teaching && (S.pc ? S.pc.part : S.frame.pane('now'));
    if (!pane) return;
    var begins = Date.parse(S.session.starts_at), minutes = S.cohort.session_minutes || 60;
    var row = PK.endRow({ teaching: true, known: !!(shared() && S.run.canEnd()), ended: ended, started: begun(part),
      early: Date.now() < begins - 10 * 60000, over: Date.now() > begins + minutes * 60000, at: at, count: count, rooms: roomsRun });
    if (!S.endBox) { if (!row) return; S.endBox = el('section', 'p2-group p2-end'); S.endKey = ''; }
    // At the foot, without moving a control someone is using.
    if (S.endBox.parentNode !== pane || (S.endBox.nextSibling && !S.endBox.contains(document.activeElement))) pane.appendChild(S.endBox);
    S.endBox.hidden = !row;
    var key = row ? row + '|' + (part ? part.key : '') : '';
    if (key === S.endKey) return;
    S.endKey = key;
    fillEnd(row, false);
  }
  function fillEnd(row, asked) {
    var box = S.endBox, said = el('p', 'small'); said.setAttribute('role', 'status');
    box.replaceChildren();
    if (!row) return;
    // A control drawn in answer to a press ignores a second press that lands
    // with it (Controls in the panel, rule 14).
    function press(go) { return function () { if (Date.now() - (S.endPressed || 0) < 700) return; S.endPressed = Date.now(); go(); }; }
    function write(on) { S.run.end(on).then(function (problem) { if (problem) said.textContent = 'Not saved: ' + problem; }); }
    if (row === 'ended') {
      box.appendChild(el('p', 'small', 'The session has ended.'));
      box.appendChild(el('div', 'actions')).appendChild(button('Carry on', 'text', press(function () { write(false); })));
    } else {
      box.appendChild(button(asked ? 'Yes, end it' : 'End the session', 'outline', press(function () {
        if (!asked) return fillEnd(row, true);
        write(true);
      })));
      if (asked) box.appendChild(el('p', 'small', 'The session page will read Finished. Moving to another part starts it again.'));
    }
    box.appendChild(said);
  }
  function drawFrameNow(left) {
    var part = partNow(), st = S.signals && S.signals.state ? S.signals.state() || {} : {};
    var chips = [];
    if (S.teaching) {
      // Where the slides are is the stage line's words now (One card, one button).
      // Not recording until the session's recorder runs (ADDON-DESIGN.md, "Say
      // when the session is not recording"; Ben, December 9, 2026).
      var rc = PK.recordChip({ started: begun(part), recording: !!S.recording, canRecord: !!root.querySelector('[data-sig-rec-open]') });
      if (rc) chips.push(rc);
      if (S.callRun) chips.push({ text: lib.sessionName(S.session.number, S.cohort) + ' again', on: true });
      // No In breakouts or Coming back chip: the clock and the stage words
      // already say the rooms are running (One card, one button, rule 1; H4).
    }
    var info = slideInfo();
    var list = S.list || [], at = part ? list.indexOf(part) : -1;
    // The header's clock (Controls in the panel, rule 16): the rooms' time
    // while they run; a part that runs over counts up in red rather than
    // sitting at a red 0:00 for the rest of the session (real call, December
    // 4, 2026); a part with no minutes has no clock.
    var BLk = window.BreakoutsLib, roomsRun = !!(S.teaching && BLk && BLk.roomsOpen(st, Date.now()));
    var clockText = '', clockOver = false, clockLabel = null;
    if (S.teaching && roomsRun) {
      clockText = window.LiveLib.clock(A.timeLeft(Date.parse(st.rooms.ends_at), Date.now()) || 0);
      clockLabel = 'Time left in the rooms';
    } else if (S.teaching && left === 0) {
      var endedAt = endsNow();
      clockText = '+' + window.LiveLib.clock(endedAt ? Math.max(0, (Date.now() - endedAt) / 1000) : 0);
      clockOver = true; clockLabel = 'Over this part’s time';
    } else if (S.teaching && left != null) clockText = window.LiveLib.clock(left);
    var ended = sessionOver();
    if (ended) { clockText = ''; clockOver = false; clockLabel = null; if (S.teaching) chips.push({ text: 'Ended', on: true }); }
    S.frame.draw({
      title: part ? part.name : lib.sessionTitle(S.session, S.cohort),
      // A leader's frame says "3 of 7" beside the stage's words (One card, one
      // button); a learner's panel keeps its own words.
      step: S.teaching ? PK.stepWords(part ? at : -1, list.length) : part && at >= 0 ? 'Part ' + (at + 1) + ' of ' + list.length : list.length ? 'Not started yet, ' + (list.length === 1 ? '1 part' : list.length + ' parts') : '',
      time: clockText, over: clockOver, clockLabel: clockLabel,
      nudge: !!(S.teaching && left && !roomsRun && !ended), chips: chips, next: barNext() || undefined, canBack: !!part
    });
    var first = (S.list || [])[0];
    var what = S.teaching ? '' : ended ? 'The session has ended.' : A.learnerWhat(part, first);
    if (S.nowWhat.textContent !== what) S.nowWhat.textContent = what;
    S.nowWhat.hidden = !what;
    drawEnd(part, ended, at, list.length, roomsRun);
    if (!S.teaching) drawLearnerHead(part); else if (!S.pc) { drawNextPreview(part); drawLearnerGlance(part); }
    if (S.teaching) {
      var noteOf = part || first;
      var slideNote = part ? (info ? info.note : '') : first && window.SlidesLib && (S.decks || {})[first.key] ? window.SlidesLib.notes(S.decks[first.key])[0] : '';
      var said = [slideNote, noteOf && (S.notes || {})[noteOf.key]].filter(Boolean).join('\n\n');
      if (S.pc) S.pc.say(said);
      else {
        if (S.nowNotes.getAttribute('data-said') !== said) {
          S.nowNotes.setAttribute('data-said', said);
          S.nowNotes.replaceChildren();
          said.split(/\n{2,}/).forEach(function (t) { if (t.trim()) S.nowNotes.appendChild(el('p', null, t.trim())); });
        }
        S.nowNotes.hidden = !said;
      }
      drawSlideJump(part, info);
      if (S.pc) drawCard(part);
    }
    // Breakouts belong to Now while they run; on the card, to a breakout part
    // too, since launching, the clock, and Bring everyone back are its actions.
    var b = $('[data-breakouts]'), running = !!(st.rooms || st.together);
    var home = S.pc ? PK.roomsHome({ running: running, started: begun(part), roomsPart: !!(part && part.kind === 'rooms') }) : running ? 'now' : null;
    var pane = home === 'before' ? S.pc.before : S.pc ? S.pc.part : S.frame.pane('now');
    var here = !!home;
    if (b && here && b.parentNode !== pane) {
      pane.insertBefore(b, home === 'part' ? S.cardPart.nextSibling : pane.firstChild);
      // On the card the rooms tool opens ready to launch, never as one more closed heading.
      if (running) S.frame.show('now');
    }
    // On the card the rooms tool opens ready to launch, once a part, never as
    // one more closed heading (it is drawn once the call's signals arrive).
    // Its own heading is the part's (Breakout rooms), so on the card it is
    // always open, with no second heading (One card, one button).
    if (b && here && S.pc && part) {
      var setup = b.querySelector('details.breakouts-setup');
      if (setup && !setup.open) { setup.open = true; S.roomsOpenedFor = part.key; }
    }
    var away = b && [S.pc && S.pc.part, S.pc && S.pc.before, S.frame.pane('now')].indexOf(b.parentNode) >= 0;
    if (b && !here && away) S.frame.pane('tools').insertBefore(b, S.frameTools);
    if (S.pc) S.pc.sync();
    // A learner's room, and the call back, come before the question (found in
    // the breakout test, 2026-11-18: Join your room sat below the question);
    // AddonLib.learnerOrder keeps that order.
    if (!S.teaching) arrangeLearner();
    if (!S.teaching) sendPlace();
  }

  // See what each learner sees (ADDON-DESIGN.md; Ben chose it December 9,
  // 2026). A learner's panel keeps where it is and what its person chose to
  // show in panel_places, only when either changes, and nudges the leaders'
  // panels to read it; only the cohort's leaders can read another's row.
  function sendPlace() {
    if (S.teaching || !S.cohort || !S.me || !S.classChannel) return;
    var q = L.queue(S.items || []), onId = S.onStage && S.onStage.kind === 'item' ? S.onStage.id : null;
    var mine = q.waiting.concat(q.shown).filter(function (x) { return x.user_id === who(); });
    var item = mine.filter(function (x) { return x.id === onId; })[0] || q.waiting.filter(function (x) { return x.user_id === who(); })[0];
    var self = (S.people || []).filter(function (p) { return p.user_id === who(); })[0];
    var p = A.cleanPlace(A.panelAt({ roomId: S.room && S.room.groupId }), item ? A.showingOf({ item: item, onStage: item.id === onId, name: self && self.app_url === item.url ? self.app_name : '' }) : null);
    var k = p && JSON.stringify(p);
    if (!p || k === S.placeSent) return;
    S.placeSent = k;
    db.from('panel_places').upsert({ cohort_id: S.cohort.id, user_id: S.me.id, at: p.at, showing: p.showing }).then(function (r) {
      if (r.error) { S.placeSent = null; console.log('[addon] place not kept: ' + r.error.message); return; }
      S.classChannel.nudge('places');
    });
  }
  // A leader's panel reads every row of its cohort; Not open still comes from
  // presence, so an old row never says someone is here.
  function loadPlaces() {
    if (!S.teaching || !S.cohort) return;
    db.from('panel_places').select('user_id, at, showing').eq('cohort_id', S.cohort.id).then(function (r) {
      if (r.error) return;
      S.places = {};
      (r.data || []).forEach(function (x) { S.places[x.user_id] = x; });
      drawRoster();
    });
  }
  function placeOf(id) {
    var at = (S.places || {})[id];
    if (at) return at;
    var g = (S.guests || []).filter(function (x) { return x.member_id === id && (S.presence || {})[x.user_id]; })[0];
    return g ? (S.places || {})[g.user_id] || null : null;
  }
  function placePieces(id) {
    var x = placeOf(id), c = x ? A.cleanPlace(x.at, x.showing) : null;
    var gid = c && /^room:/.test(c.at) ? c.at.slice(5) : null;
    var g = gid ? (S.allGroups || S.groups || []).filter(function (y) { return y.id === gid; })[0] : null;
    return PC.placePieces(A.placeLine({ open: true, at: c ? c.at : 'session', roomName: g ? g.name : null, showing: c ? c.showing : null }));
  }

  // ------------------------------------------------------------------
  // The leader's card (ADDON-DESIGN.md, "The leader's Session tab is the part
  // on now"): what it holds is PartCardLib's to decide, the same for an open
  // room; what each action does is this panel's.
  // ------------------------------------------------------------------
  var PK = window.PartCardLib;
  function begun(part) { return shared() ? !!S.run.current() : !!part; }
  // The question this part asks, and its row once asked.
  function ownCheck(part) {
    var q = part && part.own ? plannedAsk(part) : null;
    if (!q) return null;
    var pair = rerunPair(part);
    if (pair && pair.first) return pair.again || null;
    return (S.checks || []).filter(function (k) { return k.prompt === q.prompt && !k.rerun_of; })[0] || null;
  }
  function drawCard(part) {
    var C = S.pc;
    var started = begun(part);
    C.phase(started ? 'part' : 'before');
    if (C.kind) C.kind(started ? PK.cardKind(part) : null, part);
    if (!started) {
      C.beforeRows(PK.beforeRows({ stageOn: !!(S.stageOn || S.panelsOnly), canStage: !standalone, recording: !!S.recording, canRecord: !!root.querySelector('[data-sig-rec-open]') }), function (id) {
        if (id === 'stage') return $('[data-open-stage]').click();
        if (id === 'record') { var b = root.querySelector(S.recording ? '[data-sig-rec-off]' : '[data-sig-rec-open]'); if (b) b.click(); }
      });
    }
    C.goal(started && part ? part.goal : '');
    drawCardActions(started ? part : null);
    drawAdjust(started ? part : null);
    drawCardRoom();
    drawRunOfShow(started ? part : null);
    C.sync();
  }
  function drawCardActions(part) {
    var C = S.pc, kind = PK.cardKind(part), st = {};
    if (kind === 'question' || kind === 'writing') {
      var q = part.own ? plannedAsk(part) : null, k = ownCheck(part);
      if (!q) kind = null;
      else st = { asked: !!k, open: !!(k && k.state === 'open'), revealed: !!(k && k.show_tally), short: k ? L.kindOf(k) === 'short' : q.kind === 'short' };
    }
    if (kind === 'slides') {
      var stops = window.SlidesLib && part ? window.SlidesLib.frames(part.slides) : [];
      var at = Math.min(slideNow(), Math.max(0, stops.length - 1));
      st.slide = stops.length && shared() ? { at: at, count: stops.length, last: at >= stops.length - 1 } : null;
    }
    if (kind === 'board') st.boardUp = PK.boardOn(currentView());
    drawFill(part);
    C.actions(PK.actions(kind, st), function (id) { cardAct(id, part); });
    // A video part brings its own controls (VideoPart, when it is here).
    var vkey = kind === 'video' ? part.key : '';
    // The fold follows the rooms (Controls in the panel, rule 15).
    var vfold = !!vkey && videoFold(part);
    if (S.cardVideoKey === vkey && vkey && S.cardVideoFold !== vfold) { S.cardVideoFold = vfold; window.PartCard.video(S.cardVideo, videoCtx(S.cardVideoPart)); }
    if (S.cardVideoKey !== vkey) {
      S.cardVideoFold = vfold;
      S.cardVideoKey = vkey;
      S.cardVideo.replaceChildren();
      S.cardVideo.__vpOpen = false;
      // A cohort's video part keeps its link in config.video (show-lib.js).
      S.cardVideoPart = !vkey ? null : part.url ? part : Object.assign({}, part, { url: (part.config || {}).video || null });
      if (vkey && !window.PartCard.video(S.cardVideo, videoCtx(S.cardVideoPart))) S.cardVideoKey = null;
    }
  }
  // What VideoPart needs (assets/video-part.js): the call's room, through the
  // cohort's relay connection.
  // While the rooms run, and after them in the same part, the video's
  // controls fold into one row (ADDON-DESIGN.md, Controls in the panel, rule
  // 15): the rooms lead, and Play never lands where Call everyone back was.
  function videoFold(part) {
    var st = S.signals && S.signals.state ? S.signals.state() || {} : {};
    if (!part || !part.key) return false;
    if (st.rooms || st.together) S.videoFoldFor = part.key;
    return S.videoFoldFor === part.key;
  }
  function videoCtx(part) {
    return {
      part: part, leading: !!S.teaching, fold: videoFold(part),
      room: function () { return S.svc ? S.svc.state() : null; },
      send: function (t, d) { if (S.svc) S.svc.send(Object.assign({ t: t }, d || {})); }
    };
  }
  // The room changed: the leader's video controls follow it.
  function drawVideoBits() {
    if (!window.VideoPart) return;
    // A video in the panel's own stage needs room: at 16:10 the player was
    // about 308 by 70 (found in the real call; YouTube needs 200 by 200).
    var rs = S.svc ? S.svc.state() : null;
    if (S.mini) S.mini.box.classList.toggle('is-video', !!(rs && rs.show === 'video' && rs.video));
    var a = document.activeElement;
    // Only a half-typed link or word holds the redraw (found in the real call: focus
    // left on Show kept the link box up after the video was on).
    if (a && a.tagName === 'INPUT' && [S.cardVideo, S.svcVideo].some(function (n) { return n && n.contains(a); })) return;
    // Show a video, an unplanned tool: any link, played for everyone.
    if (S.teaching && S.svcVideo && S.svc) { S.svcVideo.hidden = false; window.VideoPart.panelActions(S.svcVideo, videoCtx({})); }
    if (S.teaching && S.cardVideoKey && S.cardVideo) window.VideoPart.panelActions(S.cardVideo, videoCtx(S.cardVideoPart));
  }
  // What people wrote in this session, newest question first, for the
  // reasons, cards, or choices of the next one (PickList.gather).
  function whatPeopleWrote() {
    var out = (S.checks || []).filter(L.mayUse).map(function (k) {
      return { id: k.id, title: k.prompt, lines: (S.answers || []).filter(function (a) { return a.check_id === k.id && a.body; }).sort(function (a, b) { return a.created_at < b.created_at ? -1 : 1; }).map(function (a) { return a.body; }) };
    });
    var st = S.svc && S.svc.state ? S.svc.state() : null;
    if (st && st.board && st.notes) out.unshift({ id: 'board ' + st.board, title: st.board, lines: st.notes.map(function (n) { return n.text; }) });
    // An empty board stays, so a removed idea leaves the leader's list.
    return out;
  }
  // A part planned with its reasons still to come: the leader chooses them
  // here from what people wrote, and nothing is asked until they do.
  function drawFill(part) {
    var box = S.cardFill, fill = part && part.own && part.kind === 'question' && !plannedAsk(part) ? L.toFill(part.config) : null;
    if (!box) return;
    box.hidden = !fill;
    if (!fill) { box.replaceChildren(); S.fillKey = null; return; }
    var asked = L.askFor(fill), from = whatPeopleWrote(), asking = (S.checks || []).some(function (k) { return k.prompt === asked && k.state === 'open'; }), key = JSON.stringify([part.key, from, asking]);
    if (key === S.fillKey) return;
    S.fillKey = key;
    var held = S.fill && S.fill.key === part.key ? S.fill : (S.fill = { key: part.key, picked: fill.have.slice(), own: { label: 'Or write your own, one on each line', text: '' } });
    window.PickList.fill(box, fill, {
      from: from, picked: held.picked, own: held.own,
      asking: asking,
      onAsk: function () { return ask([{ kind: 'short', prompt: asked, choices: null, points: null, show_tally: false }], S.cardSaid).then(refreshLive); },
      onUse: function (lines) {
        (S.checks || []).forEach(function (k) { if (k.prompt === asked && k.state === 'open') changeCheck(k, { state: 'closed' }); });
        var tally = typeof part.config.show_tally === 'boolean' ? part.config.show_tally : $('[data-ask-tally]').checked;
        S.autoAsked[part.key] = true;
        ask([{ kind: fill.kind, prompt: fill.prompt, choices: fill.sides.concat(lines), points: fill.points, show_tally: tally, see_after: part.config.see_after === true }], S.cardSaid);
      }
    });
  }
  function cardAct(id, part) {
    var said = S.cardSaid;
    said.textContent = '';
    if (id === 'back' || id === 'forward') { if (S.run) S.run.step(id === 'back' ? -1 : 1).then(afterMove); return; }
    if (id === 'board-up') return withStage(function () { setPin({ kind: 'board' }); });
    if (id === 'board-down') return setPin({ kind: 'blank' });
    var q = plannedAsk(part), k = ownCheck(part);
    if (id === 'open' && q) {
      var pair = rerunPair(part);
      var tally = part.config && typeof part.config.show_tally === 'boolean' ? part.config.show_tally : $('[data-ask-tally]').checked;
      S.autoAsked[part.key] = true;
      return ask([Object.assign({ show_tally: tally }, pair && pair.first ? { rerun_of: pair.first.id } : {}, q)], said);
    }
    if (!k) return;
    if (id === 'reopen') {
      said.textContent = 'Opening…';
      return db.from('live_checks').update({ state: 'open' }).eq('id', k.id).then(function (r) {
        said.textContent = r.error ? 'Not opened: ' + r.error.message : '';
        if (!r.error) Promise.resolve(refreshLive()).then(function () { setPin({ kind: 'check', id: k.id }); });
      });
    }
    if (id === 'reveal') return changeCheck(k, { show_tally: !k.show_tally });
    if (id === 'close') { if (S.onStage && S.onStage.kind === 'check' && S.onStage.id === k.id) setPin({ kind: 'check', id: k.id, results: true }); return changeCheck(k, { state: 'closed' }); }
  }
  // Change this part, the menu on the part's heading: its minutes (a stepper),
  // its timer, and what the stage shows now (a segmented control). The part
  // itself is written on the Plan page, opened in a new tab.
  function drawAdjust(part) {
    var box = S.pc.adjust, on = S.onStage ? S.onStage.kind : null;
    var left = A.timeLeft(endsNow(), Date.now());
    var key = part ? [part.key, part.minutes, part.own, on, left != null].join('|') : '';
    if (S.adjustKey === key) return;
    var active = document.activeElement;
    if (active && box.contains(active) && active.tagName === 'INPUT') return;
    S.adjustKey = key;
    box.replaceChildren();
    S.pc.adjustBox.hidden = !part;
    if (!part) return;
    if (part.own && shared()) {
      var mrow = el('div', 'pc-adjust-row');
      mrow.appendChild(el('span', 'pc-adjust-label', 'Minutes'));
      var msg = el('span', 'small pc-adjust-said'); msg.setAttribute('role', 'status');
      var mins = Number(part.minutes) || 1;
      var step = PC.stepper({ label: 'Minutes for ' + (part.name || 'this part'), value: mins + ' min', steps: [-1, 1, 5], onStep: function (d) {
        mins = Math.max(1, Math.min(240, mins + d));
        step.value(mins + ' min');
        msg.textContent = 'Saving…';
        clearTimeout(S.minutesSoon);
        S.minutesSoon = setTimeout(function () { S.run.save(part.key, Object.assign(V.editFields(part), { minutes: String(mins) })).then(function (err) { msg.textContent = err ? 'Not saved: ' + err : 'Saved'; }); }, 700);
      } });
      mrow.appendChild(step);
      box.appendChild(mrow);
      box.appendChild(msg);
    }
    if (shared()) {
      var clock = el('div', 'pc-adjust-row');
      clock.appendChild(el('span', 'pc-adjust-label', 'Timer'));
      clock.appendChild(button(left != null ? 'Stop' : 'Start', 'outline small', function () { runClock(left == null); S.adjustKey = null; }));
      box.appendChild(clock);
    }
    var stage = el('div', 'pc-adjust-row is-stacked');
    stage.appendChild(el('span', 'pc-adjust-label', 'The stage shows'));
    var head = PK.kindHead(PK.cardKind(part), part);
    stage.appendChild(PC.segmented({ label: 'The stage shows', items: [
      // One choice is always selected (Controls in the panel, rule 19): the
      // part's own question or video counts as the part.
      { label: head.text === 'On now' ? 'The part' : head.text, icon: head.icon, pressed: !on || on === 'check' || ['board', 'item', 'people', 'person'].indexOf(on) < 0, onClick: function () { setPin(null); } },
      { label: 'Board', icon: 'palette', pressed: on === 'board', onClick: function () { withStage(function () { setPin({ kind: 'board' }); }); } },
      { label: 'Someone’s work…', icon: 'app-window', pressed: on === 'item' || on === 'people' || on === 'person', onClick: function () { openTool(S.appsBox && S.appsBox.childElementCount ? 'Apps' : 'Waiting to show work'); } }
    ] }));
    box.appendChild(stage);
    box.appendChild(PC.link('Open on the Plan page', PK.planHref(S.cohort.slug, S.session.number, part), 'text ctl-item'));
  }
  // The room as this part needs it: answers, who is ready to show, help asked.
  function drawCardRoom() {
    var r = rosterNow(), RL = window.RosterLib, asking = RL ? RL.askingNow(S.checks, S.onStage) : null;
    var staged = S.onStage && S.onStage.kind === 'item' ? S.onStage.id : null;
    S.pc.lines(PK.roomLines({
      open: r ? r.counts.here : 0, total: r ? r.counts.total : 0, guests: guestsOpen(), missing: r ? r.missing.map(function (x) { return x.name; }) : [],
      asking: !!asking, answered: r ? r.counts.answered : 0, here: r ? r.counts.here : 0,
      dots: !!asking && (S.checks || []).some(function (k) { return k.id === asking && L.kindOf(k) === 'dot'; }),
      marks: !!asking && (S.checks || []).some(function (k) { return k.id === asking && L.kindOf(k) === 'mark'; }),
      sorts: !!asking && (S.checks || []).some(function (k) { return k.id === asking && L.kindOf(k) === 'sort'; }),
      spends: !!asking && (S.checks || []).some(function (k) { return k.id === asking && L.kindOf(k) === 'spend'; }),
      ties: !!asking && (S.checks || []).some(function (k) { return k.id === asking && L.kindOf(k) === 'tie'; }),
      weighs: !!asking && (S.checks || []).some(function (k) { return k.id === asking && L.kindOf(k) === 'weigh'; }),
      ready: L.queue(S.items || []).waiting.filter(function (x) { return x.id !== staged; }).length,
      help: (S.requests || []).filter(function (q) { return q.state === 'waiting' && q.kind === 'help'; }).length + roomFlags().length
    }));
    drawLearnerGlance(partNow());
  }
  // One line per part; the next one says what it will need.
  function drawRunOfShow(part) {
    var list = S.list || [], at = part ? list.indexOf(part) : -1;
    var rows = PK.runOfShow(list, at);
    var nx = list[at + 1];
    if (nx && rows[at + 1]) {
      var q = nx.own ? plannedAsk(nx) : null;
      rows[at + 1].peek = q ? 'Asks “' + q.prompt + '”' : nx.kind === 'presenter' ? 'Show your work leads learners’ panels' : nx.kind === 'design' ? 'Puts the board on the stage' : '';
    }
    S.pc.runOfShow(rows, {
      onPick: function (key) {
        if (shared()) { S.run.go(key).then(afterMove); return; }
        S.chosenPart = key; S.timerEnds = null; drawPart(true);
      },
      ask: function (row) {
        var k = ownCheck(partNow()), r = rosterNow();
        var st = { open: !!(k && k.state === 'open'), here: r ? r.counts.here : 0, answered: k ? (S.answers || []).filter(function (a) { return a.check_id === k.id; }).length : 0 };
        return PK.answersComing(st) ? PK.leaveWords(st, row.title) : '';
      }
    });
  }

  // Every slide of the part as a picture, to go straight to any one, its
  // first point first (Ben, 2026-11-30: "solve for skipping around in a
  // session if you want to").
  function drawSlideJump(part, info) {
    var SD = window.SlidesLib, K = SD && window.DeckKit ? SD.kit(window.DeckKit) : null;
    if (!S.nowSlides) {
      S.nowSlides = el('section', 'p2-group p2-slide-jump'); S.nowSlides.setAttribute('aria-label', 'Go to a slide');
      if (S.pc) S.pc.part.insertBefore(S.nowSlides, S.cardPart.nextSibling);
      else S.nowNotes.parentNode.insertBefore(S.nowSlides, S.nowNotes.nextSibling);
    }
    var box = S.nowSlides, text = part && part.slides;
    if (!text || !K || !shared() || SD.count(text) < 2) { box.hidden = true; return; }
    box.hidden = false;
    var key = part.key + '\n' + text.length;
    if (box.getAttribute('data-key') !== key) {
      box.setAttribute('data-key', key); box.replaceChildren();
      // The thumbnails sit under the part's Slides heading; their label is for
      // a screen reader (aria-label), not a second heading (One card, one button).
      var row = el('ol', 'p2-slide-row'), svgs = K.render(SD.deck(text)), stops = SD.frames(text);
      svgs.forEach(function (svg, n) {
        var li = el('li'), b = el('button', 'p2-slide-thumb'); b.type = 'button';
        b.setAttribute('aria-label', 'Go to slide ' + (n + 1)); b.innerHTML = svg;
        // A kinetic slide shows its last step, so slides tell apart at a glance.
        if (window.KineticKit) window.KineticKit.thumb(b, SD.deck(text), n);
        b.addEventListener('click', function () {
          var i = stops.findIndex(function (f) { return f.slide === n; });
          S.run.go(part.key, Math.max(0, i)).then(afterMove);
        });
        li.appendChild(b); li.appendChild(el('span', 'p2-slide-n', String(n + 1)));
        row.appendChild(li);
      });
      box.appendChild(row);
    }
    var at = info ? info.at : -1, row2 = box.querySelector('.p2-slide-row');
    box.querySelectorAll('.p2-slide-thumb').forEach(function (b, n) {
      var on = String(n === at);
      if (b.getAttribute('aria-current') === on) return;
      b.setAttribute('aria-current', on);
      if (on === 'true' && row2) row2.scrollTo({ left: b.parentNode.offsetLeft - row2.clientWidth / 2 + b.offsetWidth / 2, behavior: 'smooth' });
    });
  }
  // Where the show is in this part's slides, for the plan and the stage.
  function slideNow() { return shared() && S.run.slide ? S.run.slide() : 0; }
  function slideInfo() {
    var part = partNow(), SD = window.SlidesLib;
    var stops = part && SD ? SD.frames(part.slides) : [];
    if (!stops.length) return null;
    var here = Math.min(slideNow(), stops.length - 1), stop = stops[here];
    var next = stops[here + 1];
    var source = S.teaching ? (S.decks || {})[part.key] : null;
    return { at: stop.slide, count: SD.count(part.slides), note: source ? SD.notes(source)[stop.slide] || '' : '',
      next: !next ? 'Next part' : next.slide === stop.slide ? 'Next point' : 'Next slide' };
  }
  // Links to the pictures a part's deck owns, made here because the panel is
  // signed in; they reach the stage with every message (A.stageMessage).
  function deckPictures(part, text) {
    if (!window.DeckPictures || !part || !part.own || !part.id) return;
    window.DeckPictures.prepare(db, S.cohort.id, part.id, text).then(function (got) { if (got) sendStage(); });
  }
  function slidesView(part) {
    var SD = window.SlidesLib;
    if (!part || !SD) return null;
    var drafting = S.draft && S.draft.key === part.key && S.draft.fields.slides != null;
    var text = drafting ? SD.withoutNotes(S.draft.fields.slides) : part.slides;
    if (!text) return null;
    var stops = SD.frames(text);
    var at = drafting ? SD.frameOf(text, S.draft.fields.slide_at || 0) : Math.min(slideNow(), stops.length - 1);
    var stop = stops[at] || { slide: 0, shown: Infinity };
    // What this deck shows from GitHub, fetched here because the panel is signed in.
    if (window.GitHubBlock) window.GitHubBlock.preload(db, S.cohort.id, text).then(function (got) { if (got) sendStage(); });
    deckPictures(part, text);
    return { text: SD.deck(text), at: stop.slide, shown: stop.shown === Infinity ? 0 : stop.shown, links: SD.ghLinks(text, stop.slide) };
  }
  function pinnedText() {
    var on = S.onStage;
    if (!on) return null;
    if (on.kind === 'welcome') return 'the welcome';
    if (on.kind === 'blank') return 'nothing';
    if (on.kind === 'check') { var own = partCheck(); return own && own.id === on.id ? null : 'a question'; }
    if (on.kind === 'item') {
      // In a Showing work part, someone's work on the stage is the part
      // itself, and the box below says whose (found in the live Meet test:
      // "shows You's work instead of this part").
      var part = partNow();
      if (part && part.kind === 'presenter') return null;
      var i = S.items.filter(function (x) { return x.id === on.id; })[0];
      if (!i) return 'someone’s work';
      return i.user_id === S.me.id ? 'your work' : nameOf(i.user_id) + '’s work';
    }
    return null;
  }

  // Drawn again when the part changes (from the clock, or a teacher's
  // choice), and on force. A change of part opens the activity that part
  // needs, unless someone chose one by hand during this part.
  function drawPart(force) {
    var part = partNow();
    var key = part ? part.key : null;
    if (!S.show || (!force && key === S.drawnPart)) return;
    S.drawnPart = key;
    var list = S.list || S.parts;
    var kind = part ? part.kind || (V && V.PART_KIND[part.key]) || null : null;
    S.plan = A.panelPlan(V ? V.partKeyOf(part, list.indexOf(part)) : key, S.room.room, kind);
    // In a group's own room, its order leads whatever the main room is doing.
    var rooms = list.filter(function (s) { return (s.kind || (V && V.PART_KIND[s.key])) === 'rooms'; })[0];
    S.show.update(S.room.room === 'group' && rooms ? rooms.key : key);
    drawRunInfo();
    drawNowActivity();
    drawChecksChrome();
    sendStage();
    // The panel goes where the session goes, every time, and a learner
    // lands on what is being asked (found in a real call: the stage said to
    // answer in the panel, and the box was three screens below the plan's
    // top). A question draws a moment after its part, so it looks twice.
    if (key && key !== S.shownKey) {
      // A new part starts with stances closed and at zero.
      if (S.teaching && S.shownKey && S.svc && S.svc.stancesOpen && S.svc.stancesOpen()) S.svc.setStances(false);
      // A website or Propose and vote from the part before comes down, so the
      // new part shows its own plan (seen in a test call after Week 2).
      if (S.teaching && S.shownKey && S.svc && S.svc.showing && S.svc.showing()) S.svc.takeDown();
      var arrived = S.shownKey;
      S.shownKey = key;
      if (arrived && S.teaching && S.svc && S.svc.runPart) (function (np) { if (np && np.own) S.svc.runPart({ id: np.key, kind: np.kind, title: np.name, minutes: np.minutes, body: np.what, config: np.config || {} }); })(partNow());
      setTimeout(showNow, 300);
      setTimeout(showNow, 1500);
    }
  }
  function showNow() {
    var active = document.activeElement;
    if (active && /^(TEXTAREA|INPUT|SELECT)$/.test(active.tagName)) return;
    if (S.newPanel) {
      if (!S.teaching) S.frame.show('now');
      var q = $('[data-questions]');
      if (!S.teaching && q && q.scrollIntoView && q.querySelector('textarea, input, button')) q.scrollIntoView({ block: 'start' });
      return;
    }
    var it = root.querySelector('[data-show] [aria-current="step"]');
    if (!it) return;
    var ask = S.teaching ? null : it.querySelector('[data-questions]');
    var to = ask && ask.querySelector('textarea, input, button') ? ask : it;
    if (to.scrollIntoView) to.scrollIntoView({ block: 'start' });
  }
  // Closing the panel only hides it, and a hidden page cannot scroll, so
  // it finds its place again when it comes back.
  document.addEventListener('visibilitychange', function () { if (!document.hidden) setTimeout(showNow, 100); });

  function drawNowActivity() {
    var part = partNow();
    $('[data-part-kicker]').textContent = part ? 'Minute ' + part.start + ' of ' + S.cohort.session_minutes : 'Not started yet';
    // Before anything has begun, a leader's one clear move: start.
    // Until a leader starts it, the show has not begun, whatever the
    // schedule says.
    $('[data-start-session]').hidden = !(S.teaching && (shared() ? !S.run.current() : !part));
    tick();
    // The welcome: on the main stage by itself before any scene begins,
    // and the teacher's to put back up at any time (C9).
    drawWelcomeToggle();
    var lead = $('[data-now-lead]'); lead.replaceChildren();
    if (S.plan && S.plan.lead === 'heard') drawHeard(lead);
    if (S.plan && S.plan.lead === 'groups') drawGroups(lead);
    // An empty section is no section (found in the test cohort).
    lead.hidden = !lead.children.length;
    // Once the show runs, the current part carries its own clock, so this
    // box keeps only what a leader can do here (the welcome), and a learner
    // has no box at all.
    var running = shared() && !!part;
    $('[data-part-kicker]').hidden = running;
    // On the card, starting is the bar's button and the clock is the frame's.
    $('[data-part-clock]').hidden = running || !!(S.pc && shared());
  }

  function tick() {
    var part = partNow();
    drawRunInfo();
    // The part's purpose follows the part on every tick (found in a learner's
    // real call: after breakouts, a learner's panel kept the rooms part's
    // purpose under two later parts).
    if ((part ? part.key : null) !== S.partToolsKey) drawPartTools();
    // With the show running, the current scene carries the clock (R3).
    $('[data-clock]').hidden = shared();
    if (shared()) return;
    var left = A.timeLeft(S.timerEnds, Date.now());
    var clock = $('[data-clock]'), btn = $('[data-timer]');
    if (left != null) {
      clock.textContent = left ? L.clock(left) : 'Time is up';
      if (btn.textContent !== (left ? 'Stop the clock' : 'Start this part’s clock')) PC.relabel(btn, left ? 'Stop the clock' : 'Start this part’s clock');
      if (!left) S.timerEnds = null;
    } else {
      clock.textContent = part ? part.minutes + ' minutes' : '';
      if (btn.textContent !== 'Start this part’s clock') PC.relabel(btn, 'Start this part’s clock');
    }
  }
  setInterval(function () { if (S.session) { tick(); } }, 1000);
  setInterval(function () { if (S.session) drawPart(); }, 20000);

  function drawWelcomeToggle() {
    var welcoming = S.onStage && S.onStage.kind === 'welcome';
    var wt = $('[data-welcome-toggle]'), words = welcoming ? 'Take the welcome off the main stage' : 'Put the welcome on the main stage';
    if (wt.textContent !== words) PC.relabel(wt, words);
    // Before the session starts, the welcome is already all the stage shows.
    $('[data-welcome-toggle]').hidden = !partNow();
  }
  $('[data-welcome-toggle]').addEventListener('click', function () {
    var welcoming = S.onStage && S.onStage.kind === 'welcome';
    setPin(welcoming ? null : { kind: 'welcome' });
  });
  $('[data-timer]').addEventListener('click', function () {
    var part = partNow();
    if (S.timerEnds && A.timeLeft(S.timerEnds, Date.now())) { S.timerEnds = null; }
    else if (part) { S.chosenPart = part.key; S.timerEnds = Date.now() + part.minutes * 60000; }
    tick(); sendStage();
  });
  $('[data-next-part]').addEventListener('click', function () {
    var part = partNow();
    var i = part ? S.parts.indexOf(S.parts.filter(function (p) { return p.key === part.key; })[0]) : -1;
    var next = S.parts[Math.min(S.parts.length - 1, i + 1)];
    S.chosenPart = next.key;
    S.timerEnds = Date.now() + next.minutes * 60000;
    drawPart(true);
  });

  // While people arrive: what the teacher heard in last week's checks.
  function drawHeard(box) {
    var heard = S.prev && S.prev.heard;
    if (heard) {
      var wrap = el('div', 'live-heard addon-card');
      wrap.appendChild(el('p', 'kicker', 'What ' + (S.teaching ? 'you' : 'your leader') + ' heard in ' + (S.cohort && S.cohort.schedule === 'custom' ? 'session ' : 'week ') + S.prev.number + '’s checks'));
      heard.split(/\n{2,}/).forEach(function (para) { wrap.appendChild(el('p', null, para)); });
      box.appendChild(wrap);
    }
    // No caption while it is empty: an empty state's words stay off the
    // leader's card (One card, one button, rule 3; H5).
  }

  // The room board (C2): every group for a teacher in the main room, the
  // group alone in a group's own room, and your own group otherwise.
  // ------------------------------------------------------------------
  // Breakouts (assets/breakouts.js): the leader launches and calls back from
  // here, and every panel follows through the same signals.
  // ------------------------------------------------------------------

  function reloadGroups() {
    return db.from('groups').select('*, group_members(user_id)').eq('cohort_id', S.cohort.id).order('name').then(function (r) {
      if (r.error) return;
      S.allGroups = r.data;
      S.groups.splice.apply(S.groups, [0, S.groups.length].concat(r.data.filter(function (g) { return !g.ended_at; })));
      // A panel in a room's call follows the launch now on this call: a
      // relaunch onto the same link is a new room with a new board.
      var now = A.roomNow(S.room, r.data);
      if (now !== S.room.groupId) {
        console.log('[addon] this call is now room ' + now + ' (was ' + S.room.groupId + ')');
        S.room.groupId = now; S.roomStageKey = null; S.roomItemsFor = null; S.roomItems = null;
        // The leader's list counts who is here by the room each panel says it
        // is in, so this panel says the new room at once (The rooms, rule 15).
        if (S.classChannel) S.classChannel.setPresence({ room: now || null });
        drawRoomStage(); sendStage();
      }
      roomsWorkChanged();
      if (S.signals) S.signals.redraw();
      if (S.breakouts) S.breakouts.draw();
      if (S.meetPresence) S.meetPresence.wake();
    });
  }
  // A launch reaches a learner as a signal, with rooms this panel has never
  // read, so it reads them, and brings the way to the room into view.
  function breakoutsChanged(st) {
    startMeetPresence(st);
    var now = st ? (st.rooms ? 'rooms:' + st.rooms.id : st.together ? 'back:' + st.together.id : '') : '';
    if (now === S.breakoutSeen) return;
    var first = S.breakoutSeen === undefined;
    S.breakoutSeen = now;
    if (S.breakouts) S.breakouts.draw();
    // The video's controls fold while the rooms run (Controls in the panel, rule 15).
    drawVideoBits();
    // A move reaches a learner by reading their rooms again while rooms run
    // (place_in_breakout changes group_members; nothing else announces it).
    clearInterval(S.roomsPoll); S.roomsPoll = null;
    if (!S.teaching && now.indexOf('rooms:') === 0) S.roomsPoll = setInterval(reloadGroups, 15000);
    if (first || !now) return;
    reloadGroups().then(function () {
      var box = $('[data-sig-where]');
      if (!S.teaching && box && box.scrollIntoView) box.scrollIntoView({ block: 'start' });
    });
  }
  function startBreakouts() {
    if (S.breakouts || !window.Breakouts || !S.teaching || standalone || S.room.groupId) return;
    $('[data-breakouts]').hidden = false;
    // The tool is there from the start; it fills in once the call is connected.
    if (!S.signals) {
      if (!$('[data-breakouts]').childElementCount) $('[data-breakouts]').appendChild(el('p', 'small', 'Connecting to the call…'));
      clearTimeout(S.breakRetry); S.breakRetry = setTimeout(startBreakouts, 2000);
      return;
    }
    $('[data-breakouts]').replaceChildren();
    S.breakouts = window.Breakouts.start({
      db: db, mount: $('[data-breakouts]'), cohort: S.cohort, session: S.session, signals: S.signals, nameOf: nameOf,
      // In Zoom, the host's own Zoom rooms (assets/zoom-rooms.js via zoom-side.js).
      zoom: ZOOM ? function () { return window.HSZoom && window.HSZoom.host ? window.HSZoom : null; } : null,
      inZoom: ZOOM,
      // The Zoom participant each person's copy reported (presence zp).
      zoomIdOf: function (id) { var p = (S.presence || {})[id]; p = Array.isArray(p) ? p[0] : p; return p && p.zp || null; },
      meId: S.me.id, requests: function () { return S.requests || []; },
      // The question the rooms take (B2), and an answer put on the stage (B3).
      checks: function () { return S.allChecks || []; },
      // The session's parts, for the slides and board templates sent into the rooms.
      parts: function () { return S.list && S.list.length ? S.list : S.parts || []; },
      checkOf: function (id) { return (S.allChecks || []).filter(function (k) { return k.id === id; })[0] || null; },
      showRoom: function (gid) { setPin({ kind: 'room', id: gid }); },
      groups: function () { return S.groups; }, presence: function () { return S.presence || {}; }, reload: reloadGroups,
      allGroups: function () { return S.allGroups || []; }, roomPlaces: function () { return S.roomPlaces || {}; },
      meet: function () { return S.meetPresence ? { readings: S.meetPresence.readings(), google: S.meetPresence.google(), attendance: S.meetPresence.attendance ? S.meetPresence.attendance() : null, refused: S.meetPresence.refused ? S.meetPresence.refused() : false } : null; },
      boardWork: function () { var out = {}; (S.roomsDetail || []).forEach(function (x) { if (x.boardAt) out[x.id] = x.boardAt; }); return out; },
      // The main call's stage becomes The rooms the moment rooms launch.
      onLaunched: function () { S.roomsShown = {}; S.roomsDetail = null; setPin({ kind: 'rooms' }); makeRoomBoards(); },
      sessionName: function (id) {
        var s = (S.sessions || []).filter(function (x) { return x.id === id; })[0];
        return s ? (window.CohortLib ? window.CohortLib.sessionName(s.number, S.cohort) : 'Week ' + s.number) : 'an earlier session';
      },
      preset: function () {
        var part = partNow();
        if (!part || !part.own || part.kind !== 'rooms') return null;
        var c = part.config || {};
        return { groups: c.groups || null, size: c.group_size || null, minutes: part.minutes || null, random: c.sorting === 'random', key: part.key };
      },
      // Never a leader, even a co-leader once a guest (breakouts rule 17).
      people: function () { return window.BreakoutsLib.dealable(S.people, S.guests, S.presence, S.teacherIds, function (id) { return S.names[id]; }); },
      // A room asking for a leader answers on its own line (rule 17).
      help: { go: goToHelp, done: function (r) { decide(r, 'done'); }, clear: function (gid) { if (S.rooms && S.rooms.clearHelp) S.rooms.clearHelp(gid); } }
    });
  }

  function startRooms() {
    if (S.rooms || !window.RoomBoard) return;
    var mine = S.groups.some(function (g) { return g.group_members.some(function (m) { return m.user_id === S.me.id; }); });
    if (!S.groups.length || (!S.teaching && !mine && !S.room.groupId)) return;
    S.rooms = window.RoomBoard.start({
      db: db, cohort: S.cohort, session: S.mainCall ? Object.assign({}, S.session, { meet_url: S.mainCall }) : S.session, meId: S.me.id, teaching: S.teaching, groups: S.groups, people: S.people,
      names: S.names, nameOf: nameOf, mount: $('[data-rooms]'), onlyGroup: S.room.groupId || null, showLinks: !S.room.groupId,
      turn: L.roomTurn(roomsScene(), 3), prompt: roomsPrompt(),
      boardLink: function (gid) { var l = A.boardLinks(S.cohort, S.session, gid); return l ? l.board : null; },
      onChange: function (byGroup) {
        S.roomPlaces = byGroup; drawCounts();
        if (S.teaching) { drawAsks(); if (S.breakouts) S.breakouts.draw(); if (S.pc) drawCardRoom(); }
        if (S.onStage && S.onStage.kind === 'rooms') sendStage();
      }
    });
    drawRoomsToggle();
  }

  // From the main room, a teacher can put every room on the main stage
  // (R12), so the class and the teacher see where each one is at once.
  function drawRoomsToggle() {
    var box = $('[data-rooms-stage]'), list = $('[data-rooms]');
    if (!box || !list) return;
    if (box.nextSibling !== list) list.parentNode.insertBefore(box, list);
    box.hidden = !(S.teaching && S.rooms && !S.room.groupId);
    box.replaceChildren();
    if (!box.hidden) box.appendChild(stageToggle('rooms', undefined, 'Put the rooms on the main stage', 'Take the rooms off the main stage'));
  }

  // The rooms scene the group rooms run (R6): the current scene when it is
  // one, or else the run of show's first. The five-part hour has none of its
  // own: Try each app is the whole call unless a leader makes it In groups.
  function roomsScene() {
    var list = V ? V.scenes(S.list || S.parts) : [];
    var now = S.session ? partNow() : null;
    if (now && now.kind === 'rooms') return now;
    return list.filter(function (x) { return x.kind === 'rooms'; })[0] || null;
  }
  function roomsPrompt() { var r = roomsScene(); return r && r.config && r.config.prompt ? r.config.prompt : null; }

  // During an In groups part, and always in a group's room: each group's
  // order this week, and each builder's question.
  function drawGroups(box) {
    var groups = S.room.groupId ? S.groups.filter(function (g) { return g.id === S.room.groupId; })
      : S.teaching ? S.groups : S.groups.filter(function (g) { return g.group_members.some(function (m) { return m.user_id === S.me.id; }); });
    if (!groups.length) { if (!S.pc) box.appendChild(el('p', 'small', 'There are no groups yet, so everyone stays in the main call.')); return; }
    groups.forEach(function (g) {
      var card = el('article', 'addon-card');
      card.appendChild(el('h3', null, g.name));
      if (!S.room.groupId && safe(g.meet_url)) {
        var go = newTab(el('a', null, S.teaching ? 'Visit its room' : 'Go to your group’s room')); go.href = g.meet_url;
        card.appendChild(el('p', 'small')).appendChild(go);
      }
      var ids = g.group_members.map(function (m) { return m.user_id; });
      var order = L.presentingOrder(S.people.filter(function (p) { return ids.indexOf(p.user_id) >= 0; })
        .map(function (p) { return { id: p.user_id, name: S.names[p.user_id] || 'Someone' }; }), S.session.number);
      var ol = el('ol', 'trio-order');
      order.forEach(function (p) {
        var li = el('li');
        li.appendChild(el('p', 'live-who', p.id === S.me.id ? 'You' : p.name));
        var bb = L.latestBringBack(S.brought, p.id);
        if (bb && bb.want_to_know) li.appendChild(el('p', 'want', 'Wants to know: ' + bb.want_to_know));
        ol.appendChild(li);
      });
      if (!order.length) ol.appendChild(el('li', 'small', 'No one is in this group yet.'));
      card.appendChild(ol);
      box.appendChild(card);
    });
  }

  // ------------------------------------------------------------------
  // The queue and the checks, read again whenever they change
  // ------------------------------------------------------------------

  function refreshLive() {
    var sid = S.session.id;
    return Promise.all([
      db.from('live_queue').select('*').eq('session_id', sid),
      db.from('live_checks').select('*').eq('session_id', sid).order('created_at', { ascending: false }),
      db.from('live_answers').select('*').eq('cohort_id', S.cohort.id),
      db.from('live_requests').select('*').eq('session_id', sid).order('created_at')
    ]).then(function (res) {
      var bad = res.filter(function (r) { return r.error; })[0];
      if (bad) { $('[data-sync]').textContent = 'The panel could not read the latest changes: ' + bad.error.message; return; }
      // A question sent into the rooms alone is never the main call's
      // (Rooms only, Ben, December 9, 2026); its room and leaders still read it.
      var RS0 = window.RoomSendsLib;
      S.allChecks = res[1].data;
      S.checks = RS0.mainChecks(S.allChecks);
      S.items = res[0].data; S.answers = res[2].data;
      S.requests = res[3].data || [];
      // A screen whose sharer stopped comes off the stage on its own.
      if (S.teaching && S.onStage && S.onStage.kind === 'item') {
        var up = (S.items || []).filter(function (x) { return x.id === S.onStage.id; })[0];
        if (up && up.kind === 'screen' && up.state === 'shown') setPin(null);
      }
      if (S.breakouts) S.breakouts.draw();
      if (S.isGuest) loadGuests();
      // A learner reads a question's results once they are shown, or, for a
      // question that lets each person see the answers after answering, once
      // their own answer is in (ADDON-DESIGN.md, "See the answers after answering").
      // A room's own question counts too: it is answered on the room card.
      var visible = S.allChecks.filter(function (k) { return L.kindOf(k) !== 'short' && (S.teaching || L.seesResults(k, myAnswer(k))); });
      // Other people's answers reach a learner's panel by no change it can
      // hear, so while such a question is open the results are read again.
      clearTimeout(S.afterTimer);
      if (!S.teaching && S.allChecks.some(function (k) { return k.state === 'open' && k.see_after && !k.show_tally && myAnswer(k); })) S.afterTimer = setTimeout(refreshLive, POLL);
      // A question asked again (R17) needs its first results too, even closed.
      S.checks.forEach(function (k) {
        if (!k.rerun_of || visible.indexOf(k) < 0) return;
        var first = S.checks.filter(function (x) { return x.id === k.rerun_of; })[0];
        if (first && visible.indexOf(first) < 0) visible.push(first);
      });
      return Promise.all(visible.map(function (k) { return Q.readResults(db, k); }).concat([readGathered()])).then(function (t) {
        S.results = {};
        visible.forEach(function (k, i) { S.results[k.id] = t[i] || null; });
        render('[data-queue]', drawQueue);
        render('[data-checks]', drawChecks);
        drawSceneQuestion();
        drawCounts();
        drawRoster();
        drawPartTools();
        loadStageDetail();
        sendStage();
        sendHeld();
      });
    });
  }

  // Place your stones: how many people have placed theirs, for the pile on a
  // learner's stage. The database gives the count alone, and never where.
  function readGathered() {
    var open = S.teaching ? [] : (S.allChecks || []).filter(function (k) { return k.state === 'open' && L.kindOf(k) === 'spend'; });
    return Promise.all(open.map(function (k) { return db.rpc('stones_in', { c: k.id }); })).then(function (t) {
      S.gathered = S.gathered || {};
      open.forEach(function (k, i) { if (t[i] && !t[i].error && t[i].data != null) S.gathered[k.id] = t[i].data; });
    });
  }
  // Someone else answered a question this learner sees the results of: only
  // those results are read again, and thirty people answering at once make
  // one read every few seconds, not thirty.
  var movedTimer = null;
  function answersMoved() {
    if (movedTimer) return;
    movedTimer = setTimeout(function () {
      movedTimer = null;
      var open = (S.allChecks || []).filter(function (k) { return k.state === 'open' && L.kindOf(k) !== 'short' && L.seesResults(k, myAnswer(k)); });
      if (!open.length && !(S.allChecks || []).some(function (k) { return k.state === 'open' && L.kindOf(k) === 'spend'; })) return;
      Promise.all(open.map(function (k) { return Q.readResults(db, k); }).concat([readGathered()])).then(function (t) {
        open.forEach(function (k, i) { if (t[i]) S.results[k.id] = t[i]; });
        render('[data-checks]', drawChecks);
        sendStage();
      });
    }, 1200 + Math.random() * 1200);
  }

  // Redraw part of the panel, unless someone is typing an answer in it.
  function render(sel, fn) {
    var a = document.activeElement;
    var at = $(sel);
    if (a && at && at.contains(a) && (/^(TEXTAREA|INPUT|SELECT)$/.test(a.tagName) || a.closest('.question-answer, .question-edit'))) { deferred[sel] = fn; return; }
    fn();
  }
  root.addEventListener('focusout', function () {
    setTimeout(function () { Object.keys(deferred).forEach(function (sel) { var fn = deferred[sel]; delete deferred[sel]; render(sel, fn); }); }, 0);
  });

  function stageToggle(kind, id, onLabel, offLabel) {
    var on = S.onStage && S.onStage.kind === kind && S.onStage.id === id;
    var b = button(on ? offLabel : onLabel, 'outline', function () { setPin(on ? null : { kind: kind, id: id }); });
    b.setAttribute('aria-pressed', String(on));
    return b;
  }

  // What the main stage shows instead of the current scene, if anything.
  // With the show running (R3) this is the show everyone follows, so
  // every main stage changes with the teacher's.
  // What only the leader could read, for every stage: a room's work or one
  // written answer, through on_stage().
  function loadStageDetail() {
    var on = S.onStage;
    if (on && on.kind === 'rooms') { readRoomsDetail(); return; }
    if (!on || (on.kind !== 'room' && on.kind !== 'answer' && on.kind !== 'work')) { if (S.onStageDetail) { S.onStageDetail = null; sendStage(); } return; }
    if (on.kind === 'room') { S.roomsShown = S.roomsShown || {}; S.roomsShown[on.id] = true; }
    var want = A.detailKey(on);
    // Until the read is in, every stage keeps what it showed (AddonLib.stageWaits);
    // a read that fails or finds nothing lets the stage go on without it.
    function settled(d) { if (A.detailKey(S.onStage) !== want) return; S.onStageDetail = d; S.onStageDetailFor = want; sendStage(); }
    db.rpc('on_stage', { s: S.session.id }).then(function (r) {
      var d = r && r.data;
      if (!S.onStage || A.detailKey(S.onStage) !== want) return;
      if (!d) return settled(null);
      if (d.kind === 'room') {
        var ids = (d.answers || []).map(function (x) { return x.workbook; }).filter(function (x, i, a) { return a.indexOf(x) === i; });
        S.workbooks = S.workbooks || {};
        var need = ids.filter(function (id) { return !S.workbooks[id]; });
        var ready = need.length ? db.from('workbooks').select('*').in('id', need).then(function (w) { (w.data || []).forEach(function (x) { S.workbooks[x.id] = x; }); }) : Promise.resolve();
        return ready.then(function () {
          d.items = answerItems(d.answers);
          withRoomPick(d, on.id);
          withRoomScreen(d);
          // The room's answer to what it was asked comes first (B2).
          var rep = roomReply(d);
          if (rep) d.items = (rep.a ? [{ q: rep.q, a: rep.a }] : (rep.each || []).map(function (e) { return { q: rep.q, a: e }; })).concat(d.items || []);          settled(d);
        }, function () { settled(null); });
      }
      // Pre-class work shows as one answer: its question, the words, and the
      // name only when shown.
      if (d.kind === 'work') d = { kind: 'work', prompt: workQuestion(d.block) || d.title || '', text: workText(d.block, d.value), who: d.who || null };
      // A picked dot or mark answer goes up on the picture its question was answered on.
      var ck = d.kind === 'answer' && (d.qkind === 'dot' || d.qkind === 'mark') ? (S.checks || []).filter(function (x) { return x.id === d.check; })[0] : null;
      var pic = ck ? dotPicture(ck) : null;
      if (pic && pic.url) d.doc = { url: pic.url, name: pic.alt };
      else if (pic && pic.svg) d.slide = slidesView(partNow());
      settled(d);
    }, function () { settled(null); });
  }
  // A room's workbook answers as words: the question's first line and the
  // answer, with where it came from (workbook, block) for The rooms.
  function answerItems(answers) {
    S.workbooks = S.workbooks || {};
    return (answers || []).map(function (x) {
      var wb = S.workbooks[x.workbook], b = wb ? (wb.blocks || []).filter(function (y) { return y.key === x.block; })[0] : null;
      var v = x.value || {}, a = v.text || '';
      if (b && b.type === 'choice') a = (v.picks || []).map(function (i) { return (b.choices || [])[i]; }).filter(Boolean).join(', ');
      if (v.cells) a = v.cells.map(function (row) { return row.filter(Boolean).join(' / '); }).filter(Boolean).join('; ');
      var said = b && window.WorkbookLib ? window.WorkbookLib.parts(b.text).filter(function (p) { return p.text; })[0] : null;
      return { workbook: x.workbook, block: x.block, q: said ? said.text.replace(/[*_#]/g, '').split('\n')[0] : '', a: a };
    });
  }
  function needWorkbooks(ids) {
    S.workbooks = S.workbooks || {};
    var need = (ids || []).filter(function (id, i, a) { return id && !S.workbooks[id] && a.indexOf(id) === i; });
    return need.length ? db.from('workbooks').select('*').in('id', need).then(function (w) { (w.data || []).forEach(function (x) { S.workbooks[x.id] = x; }); }) : Promise.resolve();
  }
  // What a room put up at the debrief shows: the one thing it marked
  // (ADDON-DESIGN.md, The rooms, rule 5). An app that will not open inside
  // another page, or a pick from before the database knew picks, shows the
  // room's answers, as before.
  function withRoomPick(d, gid) {
    var RV = window.RoomsViewLib, pk = d.pick, id = d.id || gid;
    if (!RV || !pk || !RV.pickOk(pk)) return d;
    d.shows = RV.pickLabel(pk, d.items, nameOf) || null;
    if (pk.kind === 'answer') d.items = d.items.filter(function (x) { return x.workbook === pk.workbook && x.block === pk.block; });
    if (pk.kind === 'board') { var l = A.boardLinks(S.cohort, S.session, id); if (l) d.board = l.stage; }
    if (pk.kind === 'app') { var u = appUrls()[pk.user]; if (u && A.frameable(u)) d.app = { who: (S.names[pk.user] || 'Someone') + '\u2019s app', url: u }; }
    return d;
  }
  // The room's screen, when the leader's press put up the one it shares now,
  // else a line that it stopped (C5, RoomScreenLib.stageFor). While a room's
  // screen is up, on_stage() is read again every ten seconds, so a screen
  // that stops leaves the stage without anyone pressing.
  function withRoomScreen(d) {
    var SL = window.RoomScreenLib, s = SL ? SL.stageFor(d.name, SL.screenOf(d.pick), d.screen_up, location.origin) : null;
    clearTimeout(S.roomScreenTimer);
    if (s && s.url) { d.screenUrl = s.url; S.roomScreenTimer = setTimeout(loadStageDetail, 10000); }
    if (s && s.stopped) d.shows = s.stopped;
    return d;
  }
  // The rooms (ADDON-DESIGN.md, "The rooms"): every room of the latest
  // launch, read through on_stage() while the rooms are on the stage, again
  // every fifteen seconds so saved answers and marks reach every stage.
  function readRoomsDetail() {
    clearTimeout(S.roomsDetailTimer);
    if (!S.session || !S.onStage || S.onStage.kind !== 'rooms') return;
    // A panel inside a room draws the room's own stage, not the main call's,
    // until the rooms end; then its stage is the main call's rooms, with the
    // names only on_stage() can give (a learner cannot read a guest's name;
    // real call, December 4, 2026: a guest's chip read Someone).
    if (!S.teaching && S.room && S.room.groupId && roomView()) { S.roomsDetailTimer = setTimeout(readRoomsDetail, 15000); return; }
    // One read at a time; the one in flight sets the next.
    if (S.roomsDetailBusy) return;
    S.roomsDetailBusy = true;
    var sid = S.session.id;
    db.rpc('on_stage', { s: sid }).then(function (r) {
      var d = r && r.data;
      if (!S.onStage || S.onStage.kind !== 'rooms' || !S.session || S.session.id !== sid) return;
      var list = d && d.kind === 'rooms' && Array.isArray(d.rooms) ? d.rooms : null;
      var ids = [];
      (list || []).forEach(function (x) { (x.answers || []).forEach(function (a) { ids.push(a.workbook); }); });
      return needWorkbooks(ids.concat(roomsWorkbooks())).then(function () {
        var next = list ? list.map(function (x) { return { id: x.id, name: x.name, prompt: x.prompt, pick: x.pick, people: x.people || [], items: answerItems(x.answers), boardAt: x.board_at || null, reply: roomReply(x) }; }) : null;
        var changed = JSON.stringify(next) !== JSON.stringify(S.roomsDetail || null);
        S.roomsDetail = next;
        // A leader's stage also carries who is where, which changes without
        // the rooms changing, so it is sent on every read.
        if (changed || S.teaching) sendStage();
        if (changed && S.teaching) drawPartTools();
      });
    }).then(null, function () {}).then(function () {
      S.roomsDetailBusy = false;
      if (S.onStage && S.onStage.kind === 'rooms') S.roomsDetailTimer = setTimeout(readRoomsDetail, 15000);
    });
  }
  // A room's answer to what it was asked, from on_stage() (B2): its one
  // answer in words, or each person's, with no names, beside the class's.
  function roomReply(x) {
    var q = x.asked, a = x.answer;
    if (!q) return a && a.body ? { q: '', a: a.body } : null;
    var k = { kind: q.kind, choices: q.choices, points: q.points, prompt: q.prompt };
    if (q.by === 'each') return { q: q.prompt, each: (x.each || []).map(function (e) { return L.answerText(k, e); }).filter(Boolean) };
    return { q: q.prompt, a: a ? L.answerText(k, a) : null };
  }
  // The rooms part's workbooks: the part on now if it is one, else the one
  // just before it, for the debrief.
  function roomsPart() {
    var list = S.list || S.parts || [], part = partNow(), at = part ? list.indexOf(part) : -1;
    if (part && part.kind === 'rooms') return part;
    return at > 0 && list[at - 1] && list[at - 1].kind === 'rooms' ? list[at - 1] : null;
  }
  function roomsWorkbooks() {
    var p = roomsPart(), c = p && p.own ? p.config || {} : {};
    return Array.isArray(c.workbooks) ? c.workbooks : [];
  }
  // Every panel reads where the rooms are from the same signals, the same way
  // (BreakoutsLib.phase; The rooms, rule 13): 'running', 'back', or null.
  function roomsPhase() {
    var BL = window.BreakoutsLib, st = S.signals && S.signals.state ? S.signals.state() : null;
    return BL ? BL.phase(st, Date.now()) : null;
  }
  function roomsRunning() { return roomsPhase() === 'running'; }
  // A leader's Each room's work is drawn again whenever the rooms change under
  // it: a launch, the clock running out, a call back, or End breakouts (The
  // rooms, rule 14; real call, December 4, 2026: after End breakouts its line
  // kept "nothing marked yet" and its heading never folded).
  function roomsWorkKey() {
    var g = (S.allGroups || S.groups || []).filter(function (x) { return x.breakout; }).map(function (x) { return x.id + (x.ended_at ? ':ended' : ''); });
    return roomsPhase() + '|' + g.join(',');
  }
  function roomsWorkChanged() {
    if (!S.teaching || !S.partTools || roomsWorkKey() === S.roomsWorkKey) return;
    drawPartTools();
  }
  // The cards the stage draws (RoomsViewLib.cards). Who is where, a call for
  // the leader, and Meet's list come only from a leader's own panel, so they
  // reach only that leader's stage; every other stage draws the work alone.
  function roomsCards() {
    var RV = window.RoomsViewLib, BL = window.BreakoutsLib;
    if (!RV) return null;
    var open = (S.groups || []).filter(function (g) { return g.breakout; });
    var detail = S.roomsDetail, byId = {};
    open.forEach(function (g) { byId[g.id] = g; });
    var wbs = roomsWorkbooks();
    function dealt(name) {
      if (wbs.length === 1) return wbs[0];
      var n = /(\d+)\s*$/.exec(name || '');
      return n && wbs.length ? wbs[(Number(n[1]) - 1) % wbs.length] : null;
    }
    var names = {};
    var rooms = (detail || open.map(function (g) { return { id: g.id, name: g.name, prompt: g.prompt, pick: g.show_pick || null, people: (g.group_members || []).map(function (m) { return { id: m.user_id, name: S.names[m.user_id] }; }), items: [] }; }))
      .map(function (x) {
        (x.people || []).forEach(function (p) { if (p.name) names[p.id] = p.name; });
        var g = byId[x.id];
        return { id: x.id, name: x.name, prompt: x.prompt, pick: (detail ? x.pick : g && g.show_pick) || null, members: (x.people || []).map(function (p) { return p.id; }), items: x.items || [], workbook: dealt(x.name), boardAt: x.boardAt || null, reply: x.reply || null,
          own: g && g.ends_at || null };
      });
    var running = roomsRunning(), st = S.signals ? S.signals.state() : null, who = null, help = null;
    if (S.teaching && running) {
      var mp = S.meetPresence, readings = mp ? mp.readings() : null, google = mp ? mp.google() : {};
      who = {}; help = {};
      rooms.forEach(function (r) {
        var g = byId[r.id] || { id: r.id, group_members: r.members.map(function (id) { return { user_id: id }; }) };
        who[r.id] = RV.presenceOf(g, S.presence || {}, readings ? readings[r.id] : null, google);
      });
      if (BL) BL.helpAsks(open, S.requests, S.roomPlaces).forEach(function (h) { help[h.group.id] = true; });
    }
    var questions = [];
    wbs.concat(rooms.reduce(function (a, r) { return a.concat(r.items.map(function (x) { return x.workbook; })); }, [])).filter(function (id, i, a) { return a.indexOf(id) === i; }).forEach(function (id) {
      var w = (S.workbooks || {})[id];
      (w ? w.blocks || [] : []).forEach(function (b) {
        if (b.type === 'text') return;
        var said = window.WorkbookLib ? window.WorkbookLib.parts(b.text).filter(function (p) { return p.text; })[0] : null;
        questions.push({ workbook: id, block: b.key, q: said ? said.text.replace(/[*_#]/g, '').split('\n')[0] : '', title: w.title });
      });
    });
    // Each room's own end, read through BreakoutsLib.roomClock (The rooms, rule 16).
    var clock = st && (st.rooms || st.together) ? { ends: st.rooms ? st.rooms.ends_at : null, called: !!st.together } : null;
    return RV.cards({ phase: running ? 'running' : 'debrief', endsAt: running && st && st.rooms ? Date.parse(st.rooms.ends_at) : null, rooms: rooms, who: who, help: help,
      clock: clock, now: Date.now(), breakouts: BL,
      nameOf: function (id) { return S.names[id] || names[id] || 'Someone'; }, places: boardSteps(), shown: S.roomsShown || {}, questions: questions });
  }
  // The room board's step, only for a room that has taken a turn, so a room
  // that never used the board carries no line about it.
  function boardSteps() {
    var out = {}, all = S.roomPlaces || {};
    Object.keys(all).forEach(function (k) { var p = all[k]; if (p && p.stepAt && p.text) out[k] = { text: p.text }; });
    return out;
  }
  // Who Meet says is in each room's call (assets/meet-presence.js), read
  // only in a leader's panel while rooms run.
  function startMeetPresence(st) {
    if (!S.teaching || !window.MeetPresence || !window.MyDrive || !window.MyDrive.held) return;
    if (!S.meetPresence) S.meetPresence = window.MeetPresence.start({
      db: db, cohort: S.cohort, groups: function () { return S.groups || []; }, running: roomsRunning,
      launchedAt: function () { var st = S.signals ? S.signals.state() : null; return st && st.rooms ? Date.parse(st.rooms.created_at) : null; },
      token: function () { return window.MyDrive.held({ meet: true }); },
      onChange: function () {
        if (S.breakouts) S.breakouts.draw();
        if (S.onStage && S.onStage.kind === 'rooms') sendStage();
      }
    });
    S.meetPresence.wake(st && st.rooms ? st.rooms.id : null);
  }

  function setPin(v) {
    S.onStage = v;
    if (S.turnClock && !(v && v.kind === 'item') && S.svc && S.teaching) { S.turnClock = false; S.svc.send({ t: 'clock', seconds: 0 }); }
    if (S.svc && S.teaching && S.svc.showing()) S.svc.takeDown();
    // What only on_stage() can give is read once the pin is saved, or it
    // would read the stage as it was a moment ago.
    var saving = S.run && S.run.shared && S.teaching ? S.run.pin(v) : null;
    Promise.resolve(saving).then(function () { shoutShow(); loadStageDetail(); }, loadStageDetail);
    drawQueue(); drawChecks(); drawRoster(); drawRoomsToggle(); sendStage(); drawRunInfo(); drawApps();
    drawBoardPin(); drawPartTools();
  }

  // What a part brought from Course Builder asks of the leader: its document
  // to put up, someone to feature (at random, or someone quiet so far), and
  // each breakout group's document. A learner in a breakout room sees their
  // own group's document.
  function inc(m, id) { if (id) m[id] = (m[id] || 0) + 1; }
  function drawPartTools() {
    var box = S.partTools;
    if (!box) return;
    S.roomsWorkKey = roomsWorkKey();
    box.replaceChildren();
    // On the leader's card, what the part does goes in This part, and what the
    // room is doing in The room; the purpose heads the card.
    var partBox = S.partToolsPart || box;
    if (S.partToolsPart) S.partToolsPart.replaceChildren();
    var part = partNow(), c = part && part.own ? part.config || {} : {};
    S.partToolsKey = part ? part.key : null;
    // What the part is for (scenes.goal), for everyone in the call.
    if (part && part.goal && !S.pc) box.appendChild(el('p', 'p2-goal', part.goal));
    if (S.teaching && c.show && c.show.url) {
      var row = el('div', 'actions');
      var up = S.onStage && S.onStage.kind === 'doc';
      if (part.slides && !isPdf(c.show.url)) row.appendChild(button(up ? 'Back to the slides' : 'Show the document', 'outline small', function () { setPin(up ? null : { kind: 'doc' }); }));
      var a = PC.a('text', c.show.name || 'The document'); a.href = c.show.url; a.target = '_blank'; a.rel = 'noopener';
      row.appendChild(a);
      partBox.appendChild(row);
    }
    if (S.teaching && part && ((c.feature && c.feature !== 'teacher') || part.kind === 'presenter')) drawFeature(S.pc ? partBox : box, part, c.feature);
    if (S.teaching) drawRoomsWork(box);
    // Pre-class work lives in People, one press away from every part (One
    // card, one button; H1: a bare ▸ on every part).
    if (S.teaching && S.peoplePrework) { S.peoplePrework.replaceChildren(); drawPrework(S.peoplePrework); }
    else if (S.teaching) drawPrework(box);
    var docs = part && part.kind === 'rooms' && Array.isArray(c.group_docs) ? c.group_docs : [];
    if (docs.length) {
      var mine = null;
      if (!S.teaching && S.room && S.room.groupId) {
        var g = (S.groups || []).filter(function (x) { return x.id === S.room.groupId; })[0];
        var n = g ? /(\d+)\s*$/.exec(g.name || '') : null;
        // Flavors are dealt out in turn: room 7 of six flavors has the first.
        mine = n ? docs[(Number(n[1]) - 1) % docs.length] || null : null;
      }
      var list = S.teaching ? docs : mine ? [mine] : [];
      if (list.length) {
        partBox.appendChild(el('p', 'small', S.teaching ? (docs.length > 1 ? 'The groups’ documents, dealt out in turn' : 'The groups’ document') : 'Your group’s document'));
        var ul = el('ul', 'p2-run-list');
        list.forEach(function (d, i) {
          var li = el('li'), l = el('a', 'p2-run-row', d.name);
          l.href = d.url; l.target = '_blank'; l.rel = 'noopener';
          li.appendChild(l); ul.appendChild(li);
        });
        partBox.appendChild(ul);
      }
    }
    if (part && part.kind === 'rooms' && Array.isArray(c.workbooks) && c.workbooks.length) drawRoomWorkbook(partBox, c.workbooks);
    box.hidden = !box.children.length;
    if (S.pc) S.pc.sync();
  }
  // Pre-class work (Course Builder's "Feature pre-class work"): for a leader,
  // how many answered each of the session's own workbooks, and any written
  // answer to put on every stage, without its author's name until shown
  // (show_state stage 'work', read through on_stage()).
  function workText(block, v) {
    v = v || {};
    if (v.text) return String(v.text);
    if (v.picks && block) return v.picks.map(function (i) { return (block.choices || [])[i]; }).filter(Boolean).join(', ');
    if (v.cells) return v.cells.map(function (row) { return row.filter(Boolean).join(' / '); }).filter(Boolean).join('; ');
    return '';
  }
  function workQuestion(block) {
    var said = block && window.WorkbookLib ? window.WorkbookLib.parts(block.text).filter(function (p) { return p.text; })[0] : null;
    return said ? said.text.replace(/[*_#]/g, '').split('\n')[0] : '';
  }
  function loadPrework() {
    if (S.preworkLoading || !S.session) return;
    var sid = S.session.id;
    S.preworkLoading = true;
    db.from('workbooks').select('*').eq('session_id', sid).eq('kind', 'individual').order('position').then(function (w) {
      var list = w.data || [];
      var answers = list.length ? db.from('workbook_answers').select('id, workbook_id, user_id, block, value').in('workbook_id', list.map(function (x) { return x.id; })).not('user_id', 'is', null) : Promise.resolve({ data: [] });
      return answers.then(function (a) {
        S.preworkLoading = false;
        if (!S.session || S.session.id !== sid) return;
        S.prework = { session: sid, at: Date.now(), workbooks: list, answers: a.data || [] };
        drawPartTools();
      });
    }, function () { S.preworkLoading = false; });
  }
  function drawPrework(box) {
    if (!S.prework || S.prework.session !== S.session.id || Date.now() - S.prework.at > 120000) loadPrework();
    var P = S.prework;
    if (!P || P.session !== S.session.id || !P.workbooks.length) return;
    var everyone = (S.people || []).length;
    // A row that opens in place (Controls in the panel, rule 17).
    var det = PC.disclosure({ title: 'Pre-class work', icon: 'book-open-text', cls: 'p2-prework', open: !!S.preworkOpen });
    det.addEventListener('toggle', function () { S.preworkOpen = det.open; if (det.open) loadPrework(); });
    P.workbooks.forEach(function (w) {
      var mine = P.answers.filter(function (a) { return a.workbook_id === w.id; });
      var who = mine.map(function (a) { return a.user_id; }).filter(function (x, i, l) { return l.indexOf(x) === i; });
      det.appendChild(el('p', 'p2-run-name', w.title));
      det.appendChild(el('p', 'small', who.length + (everyone ? ' of ' + everyone : '') + ' answered'));
      (w.blocks || []).filter(function (b) { return b.type !== 'text'; }).forEach(function (b) {
        var rows = mine.filter(function (a) { return a.block === b.key && workText(b, a.value); });
        if (!rows.length) return;
        var q = el('div', 'p2-prework-q');
        q.appendChild(el('p', 'small', workQuestion(b)));
        if (b.type === 'choice') {
          var counts = (b.choices || []).map(function (label, i) { return label + ': ' + rows.filter(function (a) { return ((a.value || {}).picks || []).indexOf(i) >= 0; }).length; });
          q.appendChild(el('p', 'small', counts.join(' · ')));
          det.appendChild(q);
          return;
        }
        var ul = el('ul', 'p2-answers');
        rows.forEach(function (a) {
          var li = el('li');
          var text = workText(b, a.value);
          li.appendChild(el('span', null, (S.names[a.user_id] || 'Someone') + ': ' + (text.length > 140 ? text.slice(0, 139) + '…' : text)));
          var up = S.onStage && S.onStage.kind === 'work' && S.onStage.id === a.id;
          li.appendChild(button(up ? 'Take it down' : 'Put on stage', 'text', function () { setPin(up ? null : { kind: 'work', id: a.id, named: false }); }));
          if (up) li.appendChild(button(S.onStage.named ? 'Hide the name' : 'Show the name', 'text', function () { setPin({ kind: 'work', id: a.id, named: !S.onStage.named }); }));
          ul.appendChild(li);
        });
        q.appendChild(ul);
        det.appendChild(q);
      });
    });
    box.appendChild(det);
  }

  // A breakout part's group workbooks, dealt out to the rooms in turn: a
  // learner in a room answers their room's together; a leader sees the list.
  function roomNumber() {
    if (!S.room || !S.room.groupId) return null;
    var g = (S.groups || []).filter(function (x) { return x.id === S.room.groupId; })[0];
    var n = g ? /(\d+)\s*$/.exec(g.name || '') : null;
    return n ? Number(n[1]) : null;
  }
  function drawRoomWorkbook(box, ids) {
    S.workbooks = S.workbooks || {};
    var missing = ids.filter(function (id) { return !S.workbooks[id]; });
    if (missing.length && !S.workbooksLoading) {
      S.workbooksLoading = true;
      db.from('workbooks').select('*').in('id', missing).then(function (r) {
        S.workbooksLoading = false;
        (r.data || []).forEach(function (w) { S.workbooks[w.id] = w; });
        drawPartTools();
      });
      return;
    }
    if (S.teaching) {
      box.appendChild(el('p', 'small', ids.length > 1 ? 'The rooms’ workbooks, dealt out in turn' : 'The rooms’ workbook'));
      var ul = el('ul', 'p2-run-list');
      ids.forEach(function (id) {
        var w = S.workbooks[id];
        if (!w) return;
        var li = el('li'), a = el('a', 'p2-run-row', w.title);
        a.href = '/session/?c=' + encodeURIComponent(S.cohort.slug) + '&s=' + S.session.number + '&t=before'; a.target = '_blank'; a.rel = 'noopener';
        li.appendChild(a); ul.appendChild(li);
      });
      box.appendChild(ul);
      return;
    }
    var n = roomNumber();
    var w = n ? S.workbooks[ids[(n - 1) % ids.length]] : null;
    if (!w || !window.WorkbookView) return;
    var sec = el('section', 'p2-workbook');
    sec.appendChild(el('h2', 'p2-run-name', w.title));
    var body = el('div'); sec.appendChild(body);
    box.appendChild(sec);
    if (S.workbookShown === w.id + ':' + S.room.groupId && S.workbookBody) { sec.replaceChild(S.workbookBody, body); return; }
    db.from('workbook_answers').select('*').eq('workbook_id', w.id).eq('group_id', S.room.groupId).then(function (r) {
      var given = {};
      (r.data || []).forEach(function (a) { given[a.block] = a.value; });
      window.WorkbookView.form(body, { workbook: w, answers: given, image: window.WorkbookView.images(db, w), onSave: function (key, value) {
        return db.from('workbook_answers').upsert({ workbook_id: w.id, cohort_id: S.cohort.id, group_id: S.room.groupId, block: key, value: value }, { onConflict: 'workbook_id,group_id,block' }).then(function (q) { return q.error ? q.error.message : null; });
      } });
      S.workbookShown = w.id + ':' + S.room.groupId; S.workbookBody = body;
    });
  }
  // Featuring: how many (a step featured up to eight beside its poll), and
  // whom: at random, someone quiet so far, or someone who chose an answer to
  // the newest choice question (Course Builder's Voting filter).
  function voteChoices() {
    var k = (S.checks || []).filter(function (x) { var kd = L.kindOf(x); return (kd === 'choice' || kd === 'multi') && (x.choices || []).length; })[0];
    return k ? (k.choices || []).map(function (c, i) { return { key: 'vote:' + k.id + ':' + i, label: 'Who chose “' + c + '”', check: k.id, index: i }; }) : [];
  }
  function drawFeature(box, part, mode) {
    var wrap = el('div', 'p2-feature');
    var on = S.onStage && (S.onStage.kind === 'people' || S.onStage.kind === 'person') ? (S.onStage.ids || [S.onStage.id]) : null;
    var pk = S.featurePick && S.featurePick.part === part.key ? S.featurePick : null;
    if (on) {
      wrap.appendChild(el('p', null, 'Featuring ' + on.map(function (id) { return S.names[id] || 'someone'; }).join(', ')));
      wrap.appendChild(button('Done', 'outline small', function () { setPin(null); }));
      box.appendChild(wrap);
      return;
    }
    // A heading that says what this does (Week 2: unlabeled controls).
    // One name for the feature everywhere: the tile in Tools says the same.
    // On the leader's card it is a quiet way to choose who presents, folded
    // under the presenter's own choice (One card, one button).
    if (S.pc && part.kind === 'presenter') {
      var fold = PC.disclosure({ title: 'Feature someone', icon: 'shuffle', cls: 'p2-feature-fold', open: !!(S.featureOpen || pk) });
      fold.addEventListener('toggle', function () { S.featureOpen = fold.open; });
      fold.appendChild(wrap); box.appendChild(fold); box = fold;
    } else wrap.appendChild(el('p', 'p2-label', 'Feature someone'));
    var row = el('div', 'actions');
    var how = el('select'); how.setAttribute('aria-label', 'Whom to feature');
    [{ key: 'random', label: 'At random' }, { key: 'quiet', label: 'Someone quiet so far' }].concat(voteChoices()).forEach(function (o) {
      var op = el('option', null, o.label); op.value = o.key; how.appendChild(op);
    });
    how.value = S.featureHow && how.querySelector('option[value="' + S.featureHow + '"]') ? S.featureHow : (mode === 'quiet' ? 'quiet' : 'random');
    how.addEventListener('change', function () { S.featureHow = how.value; });
    var count = el('input'); count.type = 'number'; count.min = '1'; count.max = '8';
    count.value = String(S.featureCount || (part.config && part.config.feature_count) || 1);
    count.setAttribute('aria-label', 'How many people'); count.style.width = '4.5em';
    count.addEventListener('change', function () { S.featureCount = Math.max(1, Math.min(8, Number(count.value) || 1)); });
    row.appendChild(how); row.appendChild(count);
    row.appendChild(button(pk ? 'Pick again' : 'Pick', 'outline small', function () { S.featureHow = how.value; S.featureCount = Math.max(1, Math.min(8, Number(count.value) || 1)); choose(part); }));
    wrap.appendChild(row);
    if (pk) {
      var ul = el('ul', 'p2-picks');
      pk.list.forEach(function (x) { ul.appendChild(el('li', null, x.name + (x.why.length ? ': ' + x.why.join(', ') : ''))); });
      wrap.appendChild(ul);
      wrap.appendChild(button('Feature them', 'outline small', function () { var ids = pk.list.map(function (x) { return x.id; }); S.featurePick = null; setPin({ kind: 'people', ids: ids }); }));
    }
    if (S.featureSaid) wrap.appendChild(el('p', 'small', S.featureSaid));
    box.appendChild(wrap);
  }
  function choose(part) {
    var r = rosterNow(), how = S.featureHow || 'random';
    var pool = (r ? (r.here.length ? r.here : r.missing) : []).filter(function (p) { return (S.teacherIds || []).indexOf(p.id) < 0; });
    // Guests in the call can be featured too (found in a learner's real call:
    // with only guests here, there was "no one to choose").
    (S.guests || []).forEach(function (g) {
      if (g.member_id || !(S.presence || {})[g.user_id] || S.people.some(function (p) { return p.user_id === g.user_id; })) return;
      if (!pool.some(function (p) { return p.id === g.user_id; })) pool.push({ id: g.user_id, name: S.names[g.user_id] || 'A guest' });
    });
    var vote = /^vote:([^:]+):(\d+)$/.exec(how);
    if (vote) {
      var chose = {};
      (S.answers || []).forEach(function (a) {
        if (a.check_id !== vote[1]) return;
        var picks = Array.isArray(a.value) ? a.value : a.choice != null ? [a.choice] : [];
        if (picks.indexOf(Number(vote[2])) >= 0) chose[a.user_id] = true;
      });
      pool = pool.filter(function (p) { return chose[p.id]; });
    }
    S.featureSaid = null;
    return Promise.all([
      db.from('session_events').select('user_id, kind, detail').eq('session_id', S.session.id).in('kind', ['reaction', 'stance', 'stage']),
      db.from('shares').select('user_id').eq('session_id', S.session.id)
    ]).then(function (res) {
      var sig = { reactions: {}, answers: {}, shares: {}, queue: {}, requests: {}, featured: {} };
      ((res[0] && res[0].data) || []).forEach(function (e) {
        if (e.kind === 'stage') {
          var m = /^(person|people):(.+)$/.exec(e.detail || '');
          if (m) m[2].split(',').forEach(function (id) { inc(sig.featured, id); });
        } else inc(sig.reactions, e.user_id);
      });
      ((res[1] && res[1].data) || []).forEach(function (x) { inc(sig.shares, x.user_id); });
      var asked = (S.checks || []).map(function (k) { return k.id; });
      (S.answers || []).forEach(function (a) { if (asked.indexOf(a.check_id) >= 0) inc(sig.answers, a.user_id); });
      (S.items || []).forEach(function (i) { inc(sig.queue, i.user_id); });
      (S.requests || []).forEach(function (q) { inc(sig.requests, q.user_id); });
      var list = window.RosterLib ? window.RosterLib.toFeatureMany(pool.map(function (p) { return { id: p.id, name: p.name }; }), sig, how === 'quiet' ? 'quiet' : 'random', S.featureCount || 1) : [];
      S.featurePick = list.length ? { part: part.key, list: list } : null;
      if (!list.length) S.featureSaid = vote ? 'No one here chose that yet.' : 'There is no one to choose yet.';
      drawPartTools();
      // The choice drew below the panel's fold (rehearsal, November 23, 2026).
      var shown = document.querySelector('.p2-picks') || document.querySelector('.p2-feature');
      if (shown && shown.scrollIntoView) shown.scrollIntoView({ block: 'nearest' });
    });
  }
  // Each breakout room's work, for its debrief (Course Builder's Feature
  // Breakout Groups): its people and workbook answers on every stage.
  function drawRoomsWork(box) {
    // This session's rooms, the ones still open and the ones that have ended,
    // whose work stays for the debrief.
    var rooms = (S.allGroups || S.groups || []).filter(function (g) { return g.breakout && (!g.ended_at || g.session_id === S.session.id); });
    // Only the latest launch: an earlier launch's rooms have the same names and
    // read as doubles ("Room 1 (1)" twice in the breakout call). A launch's
    // rooms end together, so the newest end time marks them once all have ended.
    var open = rooms.filter(function (g) { return !g.ended_at; });
    if (open.length) rooms = open;
    else if (rooms.length) {
      var last = rooms.reduce(function (m, g) { return g.ended_at > m ? g.ended_at : m; }, '');
      rooms = rooms.filter(function (g) { return g.ended_at === last; });
    }
    if (!rooms.length || !S.run || !S.run.shared) return;
    var list = S.list || S.parts || [], part = partNow(), at = part ? list.indexOf(part) : -1;
    var near = open.length || (part && part.kind === 'rooms') || (at > 0 && list[at - 1] && list[at - 1].kind === 'rooms');
    var ul = el('ul', 'p2-run-list');
    if (near) { var rh = el('h3', 'roster-head p2-rooms-head'); rh.appendChild(PC.icon('squares-four')); rh.appendChild(el('span', null, 'Each room’s work')); box.appendChild(rh); }
    else {
      var fold = PC.disclosure({ title: 'Each room’s work', icon: 'squares-four', cls: 'p2-rooms-fold', open: !!S.roomsFoldOpen });
      fold.addEventListener('toggle', function () { S.roomsFoldOpen = fold.open; });
      fold.appendChild(ul);
      box.appendChild(fold);
    }
    // At the debrief each room's line says what it marked to show, rooms that
    // marked something come first, and Put on stage puts that one thing up
    // (The rooms, rule 5); Next puts up the next room not yet shown, and Back
    // to the rooms returns the stage to every card.
    var RV = window.RoomsViewLib, debrief = !open.length || !roomsRunning();
    var detail = {};
    (S.roomsDetail || []).forEach(function (x) { detail[x.id] = x; });
    // The newest marks come with the rooms read through on_stage().
    function pickOf(g) { return (detail[g.id] ? detail[g.id].pick : g.show_pick) || null; }
    // A room sharing its screen goes up as its screen, and only by this press
    // (C5): the press records the screen it puts up, or none.
    var SL = window.RoomScreenLib;
    function sharingOf(g) { return SL ? SL.screenOf(pickOf(g)) : null; }
    function putRoomUp(g) {
      var sid = SL ? SL.press(sharingOf(g)) : null;
      var press = SL ? db.rpc('put_up_room_screen', { room: g.id, screen: sid }) : Promise.resolve({});
      press.then(function (r) { if (!r.error) g.screen_up = sid; setPin({ kind: 'room', id: g.id }); }, function () { setPin({ kind: 'room', id: g.id }); });
    }
    if (RV && debrief) {
      var order = RV.debriefOrder(rooms.map(function (g) { return { id: g.id, name: g.name, pick: pickOf(g), reply: detail[g.id] ? detail[g.id].reply : null }; }));
      rooms = order.map(function (id) { return rooms.filter(function (g) { return g.id === id; })[0]; });
      // Each room is put up from its own row; the section keeps only Back to
      // the rooms, in a place held while the stage shows them, so a press
      // never moves the rows under the pointer (Controls in the panel, 14).
      var upNow = S.onStage && S.onStage.kind === 'room' ? S.onStage.id : null, all = !!S.onStage && S.onStage.kind === 'rooms';
      var nav = el('div', 'actions p2-rooms-nav');
      var back = button(upNow ? 'Back to the rooms' : 'Put up the rooms', 'outline small', function () { setPin({ kind: 'rooms' }); });
      if (all) { back.style.visibility = 'hidden'; back.disabled = true; back.setAttribute('aria-hidden', 'true'); }
      nav.appendChild(back);
      if (near) box.appendChild(nav);
    }
    rooms.forEach(function (g) {
      var up = S.onStage && S.onStage.kind === 'room' && S.onStage.id === g.id;
      var li = el('li', 'p2-room-row');
      li.appendChild(el('span', null, g.name));
      if (RV) {
        var items = detail[g.id] ? detail[g.id].items : [];
        var rep = detail[g.id] && detail[g.id].reply, answered = rep && (rep.a || (rep.each && rep.each.length));
        var label = pickOf(g) ? RV.pickLabel(pickOf(g), items, function (id) { return S.names[id] || 'Someone'; }) : answered ? (rep.q ? 'Their answer to “' + rep.q.slice(0, 70) + '”' : 'Their answer') : null;
        li.appendChild(el('span', 'small p2-room-shows', RV.workLine((g.group_members || []).length, label, debrief)));
      }
      var upWords = sharingOf(g) && !(up && S.onStageDetail && S.onStageDetail.screenUrl) ? SL.upLabel(g.name, sharingOf(g)) : up ? 'Take it down' : 'Put on stage';
      li.appendChild(button(upWords, 'text', function () { if (up && upWords === 'Take it down') setPin({ kind: 'rooms' }); else putRoomUp(g); }));
      ul.appendChild(li);
    });
    if (near) box.appendChild(ul);
  }

  // Whose work is on the main stage, for everyone, and, for a teacher,
  // one cue to thank them and bring up the next from the wings (R7).
  function drawOnStage() {
    var box = $('[data-on-stage]');
    var now = V ? V.onStageNow(V.stageChange(S.onStage), S.items, partNow(), S.me.id, nameOf, L.itemLabel) : null;
    var next = V ? V.nextFromWings(S.items, now ? now.id : null) : null;
    box.replaceChildren();
    box.hidden = !now && !(S.teaching && next);
    if (now) {
      box.appendChild(el('p', 'kicker', 'On the main stage'));
      box.appendChild(el('p', 'on-stage-line', now.line));
      box.appendChild(el('p', 'live-what', now.what));
      if (now.audience) box.appendChild(el('p', 'on-stage-audience', 'What to show: ' + now.audience));
    }
    // With no one else waiting, the person on stage still needs thanking
    // (found in the live Meet test: the box offered nothing).
    if (S.teaching && (next || now)) {
      var acts = el('div', 'actions');
      var said = el('span', 'ui-inline-status'); said.setAttribute('role', 'status');
      if (next) acts.appendChild(button(now ? 'Thank them, and bring up ' + nameOf(next.user_id) : 'Bring up ' + nameOf(next.user_id) + '', 'primary', function () {
        pinItem(next, said, now ? function () { return db.from('live_queue').update({ state: 'shown' }).eq('id', now.id); } : null);
      }));
      if (now) acts.appendChild(button('Thank them, and clear the stage', next ? 'outline' : 'primary', function () {
        db.from('live_queue').update({ state: 'shown' }).eq('id', now.id).then(function () { setPin(null); refreshLive(); });
      }));
      acts.appendChild(said);
      box.appendChild(acts);
    }
  }

  function drawQueue() {
    drawOnStage();
    var q = L.queue(S.items);
    // Whoever is on the main stage is in the box above, not twice.
    var staged = S.onStage && S.onStage.kind === 'item' ? S.onStage.id : null;
    var waiting = q.waiting.filter(function (x) { return x.id !== staged; });
    var list = $('[data-queue]'); list.replaceChildren();
    sliceOver(list, waiting.length, 'li');
    // The empty list's words only where the list itself is on screen: the
    // leader's card shows Who is ready to show only once someone is.
    if (!waiting.length && !staged && !(S.pc && S.teaching)) list.appendChild(el('li', 'live-empty small', q.shown.length ? 'Everyone waiting has shown their work.' : 'No one is waiting yet.'));
    waiting.forEach(function (item, i) {
      var li = el('li', 'live-item' + (i === 0 ? ' next' : ''));
      if (i === 0) li.appendChild(el('p', 'kicker', 'Next to present'));
      li.appendChild(el('p', 'live-who', nameOf(item.user_id)));
      li.appendChild(el('p', 'live-what', L.itemLabel(item)));
      if (item.note) li.appendChild(el('p', 'live-note', item.note));
      var acts = el('div', 'actions');
      var open = newTab(PC.a('outline', 'Open it', { icon: 'arrow-up-right' })); open.href = item.url;
      open.setAttribute('aria-label', 'Open ' + L.itemLabel(item) + ' in a new tab');
      acts.appendChild(open);
      // The first in line is brought up from the box above, so only those
      // further down need their own way onto the stage.
      if (S.teaching && i > 0) {
        var qsaid = el('span', 'ui-inline-status'); qsaid.setAttribute('role', 'status');
        acts.appendChild(button('Put it on the main stage', 'outline', function () { pinItem(item, qsaid); }));
        acts.appendChild(qsaid);
      }
      if (L.canManage(item, S.me.id, S.teaching)) {
        acts.appendChild(button(item.user_id === who() ? 'I have shown it' : 'They have shown it', 'outline', function () {
          if (S.onStage && S.onStage.id === item.id) setPin(null);
          db.from('live_queue').update({ state: 'shown' }).eq('id', item.id).then(function (r) { if (!r.error) refreshLive(); });
        }));
      }
      li.appendChild(acts);
      list.appendChild(li);
    });
    $('[data-shown-count]').textContent = q.shown.length ? L.counted(q.shown.length, 'presentation', 'presentations') + ' so far.' : '';
    drawAskToShow(q);
    drawApps();
    drawMyApp();
    drawAsks();
    drawMyRequests();
    drawTiles();
  }

  // A learner's own way into the queue (found in the test cohort: the
  // panel showed who was waiting but gave a learner no way to ask). One
  // link, their app's address to start with, and what to look at.
  function drawAskToShow(q) {
    var box = $('[data-ask-show]');
    if (!box) { box = el('div', 'live-ask-show'); box.setAttribute('data-ask-show', ''); $('[data-wings]').appendChild(box); }
    box.replaceChildren();
    // In the new panel a learner shows their work from one place, their app
    // section (ADDON-DESIGN.md, Show your work); a second form here was the
    // one pressed in Week 4.
    if (S.teaching || S.newPanel) return;
    var mine = q.waiting.filter(function (x) { return x.user_id === who(); })[0];
    if (mine && S.onStage && S.onStage.kind === 'item' && S.onStage.id === mine.id) return;
    if (mine) {
      // Their own card above already says they are waiting.
      box.appendChild(button('Take my name off the list', 'outline small', function () {
        db.from('live_queue').delete().eq('id', mine.id).then(function () { refreshLive(); });
      }));
      return;
    }
    var f = el('form', 'cohort-form');
    var l = el('label', null, 'What you will show');
    var url = el('input'); url.type = 'url'; url.placeholder = 'https://'; url.required = true; url.value = S.myApp || '';
    l.appendChild(url); f.appendChild(l);
    var n = el('label', null, 'What to look at (optional)');
    var note = el('input'); note.maxLength = 300; n.appendChild(note); f.appendChild(n);
    var acts = el('div', 'actions');
    var go = PC.submit('Ask to show my work', 'primary');
    var said = el('span', 'ui-inline-status'); said.setAttribute('role', 'status');
    acts.appendChild(go); acts.appendChild(said); f.appendChild(acts);
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var c = L.classifyLink(url.value);
      if (!c) { said.textContent = 'A full link that starts with https://'; return; }
      go.disabled = true;
      said.textContent = A.needsSiteCheck(c.url) ? 'Checking the address…' : '';
      siteVerdict(c.url).then(function (v) {
        var kind = A.showRoute(c.url, v).route === 'tab' ? 'tab' : c.kind;
        return db.from('live_queue').insert({ cohort_id: S.cohort.id, session_id: S.session.id, user_id: who(), kind: kind, url: c.url, note: note.value.trim() || null }).then(function (r) {
          go.disabled = false;
          if (r.error) { said.textContent = 'Not added: ' + r.error.message; return; }
          said.textContent = '';
          refreshLive();
        });
      });
    });
    box.appendChild(f);
  }

  // Anything a leader can do, a learner can ask for, and a leader decides.
  var ASKS = { question: 'a question for everyone', card: 'a message on the stage', board: 'the board', breakouts: 'breakouts', other: 'their own question', help: 'you to come to their room', time: 'more time in their room' };
  // What the leader's button does for each ask, in the words of what happens (doRequest).
  var DO_ASK = { question: 'Ask everyone', card: 'Put it on the stage', board: 'Put the board on the main stage', breakouts: 'Set up breakout rooms' };
  // The room a help request came from: the asker's breakout group.
  function helpGroup(r) {
    return S.groups.filter(function (g) { return g.breakout && (g.group_members || []).some(function (m) { return m.user_id === r.user_id; }); })[0]
      || S.groups.filter(function (g) { return g.name === r.body; })[0] || null;
  }
  function decide(r, state) {
    return db.from('live_requests').update({ state: state }).eq('id', r.id).then(function () { refreshLive(); });
  }
  // The first leader to press Go to the room is the one going; a second
  // press, or one a moment too late, changes nothing and shows who is.
  function goToHelp(r) {
    return db.from('live_requests').update({ going_by: S.me.id }).eq('id', r.id).is('going_by', null).eq('state', 'waiting')
      .then(function (q) { if (q.error) console.log('[addon] going: ' + q.error.message); refreshLive(); });
  }
  function doRequest(r) {
    if (r.kind === 'question') {
      var q = L.parseQuestion({ kind: 'short', prompt: r.body });
      if (q.error) return;
      return ask([q], el('span')).then(function (ok) {
        if (!ok) return;
        decide(r, 'done');
        // What was asked goes straight to the stage, or no one would see it.
        var made = S.checks.filter(function (k) { return k.prompt === q.prompt && k.state === 'open'; })[0];
        if (made) setPin({ kind: 'check', id: made.id });
        else refreshLive().then(function () { var k = S.checks.filter(function (x) { return x.prompt === q.prompt && x.state === 'open'; })[0]; if (k) setPin({ kind: 'check', id: k.id }); });
      });
    }
    if (r.kind === 'card' && S.signals) {
      S.signals.send('card', { body: String(r.body || '').slice(0, 400), ends_at: new Date(Date.now() + 300000).toISOString() }, el('span'));
      return decide(r, 'done');
    }
    if (r.kind === 'board') { setPin({ kind: 'board' }); return decide(r, 'done'); }
    if (r.kind === 'breakouts') { openTool('Breakouts'); return decide(r, 'done'); }
    return decide(r, 'done');
  }
  function sendRequest(kind, body) {
    return db.from('live_requests').insert({ cohort_id: S.cohort.id, session_id: S.session.id, user_id: who(), kind: kind, body: body ? String(body).slice(0, 500) : null }).then(function (r) {
      if (!r.error) refreshLive();
      return r.error ? r.error.message : null;
    });
  }
  function drawMyRequests() {
    var box = S.mineAsk;
    if (!box) return;
    var typing = box.contains(document.activeElement) && document.activeElement.tagName === 'INPUT';
    if (typing) return;
    box.replaceChildren();
    // One thing a learner asks their leader: a question, seen only by the
    // leader, who answers it aloud or puts it to everyone. Running the room
    // (polls, the stage, the board, rooms) stays the leader's.
    box.appendChild(el('h3', 'p2-label', 'Ask your leader'));
    var row = el('div', 'p2-asks-row'), form = el('form', 'p2-ask-form');
    var input = el('input'); input.maxLength = 500; input.setAttribute('aria-label', 'Your question for your leader'); input.placeholder = 'Your question';
    // Never filled: always there, so never the one thing to do now.
    var go = PC.submit('Send to your leader', 'icon p2-send', { icon: 'paper-plane-right' });
    var said = el('span', 'small'); said.setAttribute('role', 'status');
    form.appendChild(input); form.appendChild(go);
    var chosen = 'other';
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var text = input.value.trim();
      if (!text) return;
      sendRequest(chosen, text).then(function (err) { said.textContent = err ? 'Not sent: ' + err : ''; if (!err) { input.value = ''; input.blur(); drawMyRequests(); } });
    });
    box.appendChild(row); box.appendChild(form); box.appendChild(said);
    // Only what is live: waiting, or answered in this part. A room's call
    // for its leader is the room card's to show.
    A.myAsks(S.requests, who(), S.partSince).forEach(function (r) {
      var line = el('div', 'p2-ask');
      line.appendChild(el('span', null, r.body || (ASKS[r.kind] || '')));
      if (r.state === 'waiting') line.appendChild(button('Take it back', 'text small', function () { db.from('live_requests').delete().eq('id', r.id).then(function () { refreshLive(); }); }));
      else line.appendChild(el('span', 'p2-state', r.state === 'done' ? 'Answered' : 'Not now'));
      box.appendChild(line);
    });
  }

  // The first thing in Mine: a learner's own app, and where it stands.
  function drawMyApp() {
    var box = S.mineApp;
    if (!box) return;
    if (box.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
    box.replaceChildren();
    drawMyName();
    drawClassApps(); drawBack();
    var app = S.myApp && !S.editApp ? L.classifyLink(S.myApp) : null;
    box.hidden = false;
    var queued = L.queue(S.items).waiting.filter(function (x) { return x.user_id === who(); })[0];
    var isScreen = queued && queued.kind === 'screen';
    var part = partNow();
    var work = S.workMode = A.learnerWork({ presenter: !!(part && part.kind === 'presenter'), queued: !!queued, onStage: !!(queued && S.onStage && S.onStage.kind === 'item' && S.onStage.id === queued.id), opened: S.workOpened || !!S.editApp });
    var lead = work === 'lead';
    // Show your work, in one place, folded to one line until it is wanted.
    if (S.appSection) {
      S.appSum.hidden = lead;
      S.appSection.retitle(W().work, app && !S.appSection.open ? app.label : '');
      if (S.appSection.open !== (work !== 'folded')) S.appSection.open = work !== 'folded';
    }
    if (lead || !S.appSection) box.appendChild(el('h3', 'p2-label', W().work));
    if (queued && S.onStage && S.onStage.kind === 'item' && S.onStage.id === queued.id) { box.appendChild(el('p', 'p2-state', isScreen ? 'Everyone is seeing your screen.' : queued.kind === 'tab' ? W().tabShown : W().workShown)); return; }
    if (queued) {
      box.appendChild(el('p', 'p2-state', isScreen ? 'Your leader sees your screen is ready.' : 'Your leader sees you are ready.'));
      box.appendChild(button('Take it back', 'text small', function () { db.from('live_queue').delete().eq('id', queued.id).then(function () { refreshLive(); }); }));
      return;
    }
    // One Show my work, with the route that fits chosen before the learner
    // tries (Ben, December 9, 2026, "Showing a learner's app"; after Week 4:
    // "so that they understand one is a screen share and one is sharing a URL
    // that opens up for everybody and that there are only some types of
    // things where that works"). The learner may choose another route; one
    // that cannot work is shown and cannot be chosen.
    if (app && A.needsSiteCheck(app.url) && !knownVerdict(app.url)) siteVerdict(app.url).then(function (v) { keepCheck(app.url, v); drawMyApp(); });
    var url = app ? app.url : '', fit = routeOf(url);
    // Until the check answers, no route is offered as fitting (real call,
    // December 9, 2026: a page that refuses read "On everyone's stage" for
    // fifteen seconds while its check ran).
    var checking = !!(app && A.needsSiteCheck(app.url) && !knownVerdict(app.url));
    if (checking) fit = { stage: false, tab: false, route: 'screen' };
    var picked = S.workPick && S.workPick.url === url ? S.workPick.route : null;
    var route = picked && (picked === 'screen' || fit[picked]) ? picked : fit.route;
    var page = el('div', 'p2-choice');
    box.appendChild(page);
    page.appendChild(PC.routes({ label: W().work, current: route, items: [
      { key: 'stage', label: W().routeStage, off: !fit.stage },
      { key: 'tab', label: W().routeTab, off: !fit.tab },
      { key: 'screen', label: W().routeScreen }
    ], onPick: function (k) { S.workPick = { url: url, route: k }; drawMyApp(); } }));
    var why = checking ? 'Checking the address\u2026' : app && fit.route === 'tab' ? W().whyTab(checkOf(url)) : '';
    if (why) page.appendChild(el('p', 'small', why));
    var psaid = el('p', 'small'); psaid.setAttribute('role', 'status');
    var go = button(W().workGo, lead ? 'primary' : 'outline', function () {
      // In Zoom the screen is shared with Zoom's own Share (an app can't open
      // a sharing window there), and everyone sees it in the meeting.
      if (route === 'screen' && ZOOM) { psaid.textContent = 'Press Share at the bottom of Zoom.'; return; }
      if (route === 'screen') { openShare(); drawMyApp(); return; }
      go.disabled = true;
      psaid.textContent = route === 'stage' && A.needsSiteCheck(url) ? 'Checking that it can be shown…' : '';
      Promise.resolve(route === 'stage' ? siteVerdict(url) : null).then(function (v) {
        if (v) keepCheck(url, v);
        // The check says no after all: the tab is chosen, and nothing goes up.
        if (v && !A.showRoute(url, v).stage) { S.workPick = null; drawMyApp(); return; }
        db.from('live_queue').insert({ cohort_id: S.cohort.id, session_id: S.session.id, user_id: who(), kind: route === 'tab' ? 'tab' : app.kind, url: url }).then(function (r) {
          go.disabled = false;
          if (r.error) { psaid.textContent = 'Not added: ' + r.error.message; return; }
          refreshLive();
        });
      });
    });
    go.disabled = checking || (!app && route !== 'screen');
    if (app) {
      var addr = el('p', 'small p2-my-address');
      addr.appendChild(document.createTextNode(app.label + ' '));
      addr.appendChild(button('Change it', 'text', function () { S.editApp = true; drawMyApp(); }));
      page.appendChild(addr);
    } else {
      // No address yet: add it here, without leaving the call. It is checked
      // as soon as it is saved, and the check is kept with it.
      var f = el('form', 'p2-ask-form'), input = el('input'), said = el('span', 'small');
      input.type = 'url'; input.placeholder = 'https://'; input.setAttribute('aria-label', W().workAddress);
      if (S.editApp && S.myApp) input.value = S.myApp;
      var save = PC.submit('Save', 'outline small');
      said.setAttribute('role', 'status');
      f.appendChild(input); f.appendChild(save);
      page.appendChild(el('p', 'p2-label', W().workAddress));
      page.appendChild(f); page.appendChild(said);
      f.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var c = L.classifyLink(input.value.trim());
        if (!c) { said.textContent = 'A full address that starts with https://'; return; }
        db.from('enrollments').update({ app_url: c.url }).eq('cohort_id', S.cohort.id).eq('user_id', who()).select('user_id').then(function (r) {
          // A guest keeps theirs with the call (found in a learner's real call:
          // a guest has no enrollment, so Save changed nothing).
          if (!r.error && (!r.data || !r.data.length) && who() === S.me.id) {
            return db.rpc('set_call_guest_app', { c: S.cohort.id, url: c.url }).then(function (g) {
              return { error: g.error, data: g.data ? [{ user_id: S.me.id }] : [] };
            });
          }
          return r;
        }).then(function (r) {
          if (r.error || !r.data || !r.data.length) { said.textContent = 'Not saved' + (r.error ? ': ' + r.error.message : '.'); return; }
          (S.guests || []).forEach(function (g) { if (g.user_id === S.me.id) { g.app_url = c.url; g.app_check = null; } });
          if (S.classChannel) S.classChannel.nudge('guests');
          S.myApp = c.url; S.editApp = false; S.workPick = null;
          S.people.forEach(function (p) { if (p.user_id === who()) { p.app_url = c.url; p.app_check = null; } });
          input.blur(); drawMyApp();
        });
      });
    }
    page.appendChild(go);
    page.appendChild(psaid);
    if (S.shareBlocked) page.appendChild(shareBlockedNote());
  }
  // Without a name the leader's lists show a GitHub login (Week 3, 2026-11-18:
  // "fakiyaaa" beside full names). Kept on the profile. Before the session it
  // is a box near the top; during it, one line near the foot (AddonLib.nameAsk).
  function drawMyName() {
    var box = S.nameBox;
    if (!box || (box.contains(document.activeElement) && document.activeElement.tagName === 'INPUT')) return;
    box.replaceChildren();
    var mine = S.people.filter(function (p) { return p.user_id === S.me.id; })[0];
    var ask = mine && mine.profiles && !S.asMember ? A.nameAsk({ name: mine.profiles.display_name, login: mine.profiles.github_login, begun: !!partNow(), opened: S.nameOpened }) : { kind: 'none' };
    box.hidden = ask.kind === 'none';
    if (ask.kind === 'prompt') {
      var p = el('p', 'small p2-name-line');
      p.appendChild(document.createTextNode(ask.text + ' '));
      p.appendChild(button(ask.button, 'text', function () { S.nameOpened = true; drawMyName(); var i = box.querySelector('input'); if (i) i.focus(); }));
      box.appendChild(p);
      return;
    }
    if (ask.kind !== 'form') return;
    var nf = el('form', 'p2-ask-form'), ni = el('input'), nsaid = el('span', 'small');
    ni.type = 'text'; ni.maxLength = 80; ni.setAttribute('aria-label', 'Your name'); ni.autocomplete = 'name';
    var ngo = PC.submit('Save', 'outline small');
    nf.appendChild(ni); nf.appendChild(ngo);
    box.appendChild(el('p', 'p2-label', 'Your name, as the class sees it'));
    box.appendChild(nf); box.appendChild(nsaid);
    nf.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var v = ni.value.replace(/\s+/g, ' ').trim();
      if (!v) { nsaid.textContent = 'Write your name first.'; return; }
      db.from('profiles').update({ display_name: v }).eq('id', S.me.id).select('display_name').single().then(function (r) {
        if (r.error) { nsaid.textContent = 'Not saved: ' + r.error.message; return; }
        mine.profiles.display_name = r.data.display_name; S.names[S.me.id] = r.data.display_name;
        ni.blur(); drawMyName();
      });
    });
  }
  // Everyone in the call with an app: members, and guests who are not tied
  // to a member (a tied guest's app is that member's).
  function withApps() {
    var guests = (S.guests || []).filter(function (g) { return g.app_url && !g.member_id && !S.people.some(function (p) { return p.user_id === g.user_id; }); })
      .map(function (g) { return { user_id: g.user_id, app_url: g.app_url }; });
    return (S.people || []).concat(guests);
  }
  // Classmates' apps, each tried on this learner's own stage, never everyone's.
  function drawClassApps() {
    var box = S.classApps;
    if (!box) return;
    box.replaceChildren();
    var rows = withApps().filter(function (p) { return p.user_id !== who() && p.app_url && L.classifyLink(p.app_url); });
    box.hidden = !rows.length;
    if (!rows.length) return;
    box.appendChild(el('p', 'p2-label', 'Your classmates’ apps'));
    var ul = el('ul', 'p2-run-list');
    rows.forEach(function (p) {
      var li = el('li', 'p2-class-app'), name = S.names[p.user_id] || 'Someone';
      var on = S.myStage && S.myStage.url === p.app_url;
      li.appendChild(el('span', null, name + (p.app_name ? ': ' + p.app_name : '')));
      if (A.frameable(p.app_url)) li.appendChild(button(on ? 'Trying it' : 'Try it', 'text', function () { tryOnMyStage(p.app_url, name); }));
      var a = newTab(PC.a('text', 'Open in a new tab')); a.href = p.app_url; li.appendChild(a);
      ul.appendChild(li);
    });
    box.appendChild(ul);
  }
  function tryOnMyStage(url, name) {
    S.myStage = url ? { url: url, who: name } : null;
    drawClassApps(); drawBack(); sendStage();
  }
  function drawBack() {
    var box = S.backBox;
    if (!box) return;
    box.replaceChildren();
    box.hidden = !S.myStage;
    if (S.myStage) box.appendChild(button('Back to the class', 'primary small', function () { tryOnMyStage(null); }, { rank: 3 }));
  }
  // Whether an app's address can be shown on the stage, asked of the rooms
  // worker when the link is added and before it goes up (Week 3, 2026-11-18:
  // an old address said "not found" and the stage showed a blank white
  // frame). A check that cannot answer is unknown, and lets the app go up.
  function checkSite(url) {
    if (!cfg.rooms || !window.fetch || !A.needsSiteCheck(url)) return Promise.resolve({ ok: true, unknown: true });
    return fetch(cfg.rooms + '/frame?url=' + encodeURIComponent(url)).then(function (r) { return r.json(); })
      .then(function (c) { var v = A.siteVerdict(c); if (!c || c.why === 'address') v.unknown = true; return v; }, function () { return { ok: true, unknown: true }; });
  }
  // Each address is asked once while the panel is open.
  function siteVerdict(url) {
    S.siteVerdicts = S.siteVerdicts || {};
    if (!S.siteVerdicts[url]) S.siteVerdicts[url] = checkSite(url).then(function (v) { S.siteVerdicts[url] = v; return v; });
    return Promise.resolve(S.siteVerdicts[url]);
  }
  function knownVerdict(url) {
    var v = S.siteVerdicts && S.siteVerdicts[url];
    return v && typeof v.then !== 'function' ? v : null;
  }
  // The check kept with a link (migration 20261209080000): this panel's own
  // answer first, then the one word saved with the address.
  function checkOf(url) {
    if (!url) return null;
    var v = knownVerdict(url);
    if (v && !v.unknown) return A.checkWord(v);
    var row = (S.people || []).concat(S.guests || []).filter(function (p) { return p.app_url === url && p.app_check; })[0];
    return row ? row.app_check : null;
  }
  function routeOf(url) { return A.showRoute(url, checkOf(url)); }
  // Keeps a check with the address it was asked for: a learner's own, or, for
  // a leader, a member's (the leader's update rule allows it).
  function keepCheck(url, v, userId) {
    var w = v && !v.unknown ? A.checkWord(v) : null;
    if (!w || !S.cohort) return;
    var uid = userId || who();
    var row = (S.people || []).filter(function (p) { return p.user_id === uid && p.app_url === url; })[0];
    if (row) {
      if (row.app_check === w) return;
      row.app_check = w;
      db.from('enrollments').update({ app_check: w }).eq('cohort_id', S.cohort.id).eq('user_id', uid).eq('app_url', url).then(function () {});
      return;
    }
    var g = !userId ? (S.guests || []).filter(function (x) { return x.user_id === S.me.id && x.app_url === url; })[0] : null;
    if (g && g.app_check !== w) { g.app_check = w; db.rpc('set_call_guest_app_check', { c: S.cohort.id, url: url, v: w }).then(function () {}); }
  }
  // Every way a queued page reaches the stage goes by the route that fits it
  // (ADDON-DESIGN.md, "Showing a learner's app"): a page the stage can frame
  // goes up framed, and any other link goes up as a card for everyone to open
  // in their own tab. A screen or a tab has nothing to check.
  function routeItem(item, said) {
    if (item.kind === 'screen' || item.kind === 'tab' || !A.needsSiteCheck(item.url)) return Promise.resolve(item);
    if (said) said.textContent = 'Checking the address…';
    return siteVerdict(item.url).then(function (v) {
      if (said) said.textContent = '';
      keepCheck(item.url, v, item.user_id);
      if (A.showRoute(item.url, v).route === 'stage') return item;
      return db.from('live_queue').update({ kind: 'tab' }).eq('id', item.id).select('id').then(function (r) {
        if (!r.error && r.data && r.data.length) item.kind = 'tab';
        return item;
      });
    });
  }
  function pinItem(item, said, first) {
    routeItem(item, said).then(function () {
      Promise.resolve(first && first()).then(function () { setPin({ kind: 'item', id: item.id }); startTurn(item.user_id); refreshLive(); });
    });
  }
  // Each builder's slice of a Showing work part (ADDON-DESIGN.md, "Each
  // builder's slice of the time"), shared by the people here who are in the
  // queue or have an app. The slice each was given is kept in this tab.
  function slicesKey(part) { return 'hs-slices:' + (S.session ? S.session.id : '') + ':' + (part ? part.key : ''); }
  function slicesGiven(part) { try { return JSON.parse(sessionStorage.getItem(slicesKey(part)) || '{}') || {}; } catch (e) { return {}; } }
  function slicesNow() {
    var part = S.session ? partNow() : null, r = part && part.kind === 'presenter' ? rosterNow() : null;
    if (!r) return null;
    var queued = {};
    L.queue(S.items || []).waiting.forEach(function (x) { queued[x.user_id] = true; });
    var people = r.here.map(function (x) {
      var m = S.people.filter(function (p) { return p.user_id === x.id; })[0] || {};
      return { id: x.id, here: true, queued: !!queued[x.id], app: m.app_url || null };
    });
    return A.showSlices({ minutes: part.minutes, people: people, given: slicesGiven(part) });
  }
  // Bringing a builder up starts their own clock on every stage; it runs
  // out to Time is up and cuts no one.
  function startTurn(userId) {
    var part = partNow(), s = S.teaching && S.svc ? slicesNow() : null, m = s && (s.of[userId] || s.each);
    var c = m ? A.turnClock(S.names[userId] || 'Someone', m) : null;
    if (!c) return;
    var given = slicesGiven(part);
    if (!given[userId]) { given[userId] = m; try { sessionStorage.setItem(slicesKey(part), JSON.stringify(given)); } catch (e) {} }
    S.svc.send(c);
    S.turnClock = true;
  }
  // "6 min each" over the people waiting to show, for a leader.
  function sliceOver(box, waiting, tag) {
    var staged = S.onStage && S.onStage.kind === 'item' ? S.onStage.id : null;
    if (waiting == null) waiting = L.queue(S.items || []).waiting.filter(function (x) { return x.id !== staged; }).length;
    var w = S.teaching && waiting ? A.sliceWords(slicesNow()) : '';
    if (w) (tag ? box.appendChild(el(tag, 'live-slice')) : box).appendChild(el('p', 'small p2-slice', w));
  }
  // Rooms whose call for the leader is only the older flag (help_at), with no
  // help request beside it (BreakoutsLib.helpAsks reads both).
  function roomFlags() {
    return window.BreakoutsLib ? window.BreakoutsLib.helpAsks(S.groups, S.requests, S.roomPlaces).filter(function (x) { return !x.request; }) : [];
  }
  // A learner asking to show comes to the leader where the leader is looking.
  function drawAsks() {
    var box = S.nowAsks;
    if (!box) return;
    box.replaceChildren();
    var staged = S.onStage && S.onStage.kind === 'item' ? S.onStage.id : null;
    sliceOver(box);
    L.queue(S.items).waiting.filter(function (x) { return x.id !== staged; }).forEach(function (item) {
      // A row: who, what they are ready to show, and Show it at its end.
      var isScreen = item.kind === 'screen';
      var said = el('span', 'small'); said.setAttribute('role', 'status');
      var showIt = button('Show it', 'tonal small', function () { pinItem(item, said); });
      var row = PC.row({ tag: 'div', icon: isScreen ? 'screencast' : 'hand-palm', title: nameOf(item.user_id), sub: isScreen ? 'Ready to show their screen' : 'Ready to show', cls: 'p2-ask', actions: [showIt] });
      row.appendChild(said);
      box.appendChild(row);
    });
    (S.requests || []).filter(function (r) { return r.state === 'waiting'; }).forEach(function (r) {
      // A row: who asks, what they ask under it, and the answers to it at its
      // foot; Not now is the familiar close icon.
      var row = PC.row({ tag: 'div', icon: r.kind === 'help' ? 'hand-waving' : r.kind === 'time' ? 'timer' : 'chat-centered-text', title: nameOf(r.user_id),
        sub: r.kind === 'help' ? 'Asks you to come to ' + (r.body || 'their room') : r.kind === 'time' ? 'Asks for more time in ' + (r.body || 'their room')
          : r.kind === 'other' && r.body ? '\u201c' + r.body + '\u201d' : 'Asks for ' + ASKS[r.kind] + (r.body ? ': \u201c' + r.body + '\u201d' : ''), cls: 'p2-ask is-request is-wide' });
      var acts = row.acts;
      // Ask for more time (The rooms, rule 16): Add 5 minutes gives that room
      // its own clock, and its call is not ended at this call back.
      if (r.kind === 'time') {
        var tg = helpGroup(r);
        if (tg && S.breakouts && S.breakouts.moreTime) acts.appendChild(button('Add 5 minutes', 'tonal small', function () { S.breakouts.moreTime(tg.id, r.id); }));
        acts.appendChild(button('Not now', 'icon small p2-ask-later', function () { decide(r, 'declined'); }));
        box.appendChild(row);
        return;
      }
      // A learner's question is answered aloud, or put to everyone; "Do it"
      // meant nothing for a question (Ben, November 12, 2026).
      var helpRoom = r.kind === 'help' ? helpGroup(r) : null;
      if (r.kind === 'help') {
        // With two leaders in the call, Go to the room says this one is going,
        // and the other's panel shows who is (ADDON-DESIGN.md, breakouts rule 17).
        var BL = window.BreakoutsLib, going = BL ? BL.going(r, S.me.id) : { kind: 'open' };
        var gw = BL ? BL.goingWords(going, nameOf) : null;
        if (gw) row.appendChild(el('span', 'small p2-going' + (going.kind === 'other' ? ' is-other' : ''), gw));
        if (going.kind !== 'other' && helpRoom && /^https:/.test(helpRoom.meet_url || '')) {
          var go = newTab(PC.a('tonal small', 'Go to the room')); go.href = helpRoom.meet_url;
          if (going.kind === 'open') go.addEventListener('click', function () { goToHelp(r); });
          acts.appendChild(go);
        }
        acts.appendChild(button('Done', 'text small', function () { decide(r, 'done'); }));
      } else if (r.kind === 'other') {
        acts.appendChild(button('I answered it', 'tonal small', function () { decide(r, 'done'); }));
        if (S.signals && r.body) acts.appendChild(button('Show it to everyone', 'text small', function () {
          S.signals.send('card', { body: String(r.body).slice(0, 400), ends_at: new Date(Date.now() + 300000).toISOString() }, el('span'));
          decide(r, 'done');
        }));
      } else acts.appendChild(button(DO_ASK[r.kind] || 'Do it', 'tonal small', function () { doRequest(r); }));
      if (r.kind !== 'help') { var later = button('Not now', 'icon small p2-ask-later', function () { decide(r, 'declined'); }); acts.appendChild(later); }
      box.appendChild(row);
    });
    if (S.teaching) roomFlags().forEach(function (x) {
      var row = PC.row({ tag: 'div', icon: 'hand-waving', title: x.group.name, sub: 'Asks you to come', cls: 'p2-ask is-request is-wide' }), acts = row.acts;
      function done() { if (S.rooms && S.rooms.clearHelp) S.rooms.clearHelp(x.group.id); }
      // In Zoom the leader joins a room from Zoom's own Breakout rooms; the
      // room's link would only open a page in the browser.
      if (ZOOM) row.appendChild(el('p', 'small', 'Join it from Zoom’s Breakout rooms.'));
      else if (/^https:/.test(x.group.meet_url || '')) {
        var go = newTab(PC.a('tonal small', 'Go to the room')); go.href = x.group.meet_url;
        go.addEventListener('click', done);
        acts.appendChild(go);
      }
      acts.appendChild(button('Done', 'text small', done));
      box.appendChild(row);
    });
    if (S.studioKey) {
      box.appendChild(PC.row({ tag: 'div', icon: 'pencil-simple', title: 'Editing slides on your stage', cls: 'p2-ask', actions: [button('Done', 'tonal small', studioDone)] }));
    }
    if (staged) {
      box.appendChild(PC.row({ tag: 'div', icon: 'projector-screen', title: 'On the main stage', cls: 'p2-ask', actions: [button('Take it down', 'text small', function () {
        db.from('live_queue').update({ state: 'shown' }).eq('id', staged).then(function () { setPin(null); refreshLive(); });
      })] }));
    }
    box.hidden = !box.children.length;
  }

  // The session's board wears the current part's template, when that part is
  // on the board (found running the demo session: only breakout rooms' boards
  // carried it, so the board everyone shares opened empty).
  function boardTemplate() {
    var p = partNow();
    return p && p.own && p.kind === 'design' && p.config ? p.config.template || null : null;
  }
  function boardPartId(p, groupId) { return A.boardPart(p, groupId); }
  function drawBoardPin() {
    if (!S.boardPin) return;
    var on = S.onStage && S.onStage.kind === 'board';
    var b = button(on ? 'Take the board down' : 'Put the board on the main stage', 'primary', function () {
      if (on) return setPin(null);
      withStage(function () { setPin({ kind: 'board' }); });
    });
    b.setAttribute('aria-pressed', String(!!on));
    S.boardPin.replaceChildren(b);
    var links = A.boardLinks(S.cohort, S.session, null, boardTemplate(), boardPartId(partNow(), null));
    if (links && links.board) { var a = newTab(PC.a('outline', 'Open the board')); a.href = links.board; S.boardPin.appendChild(a); }
  }
  // Something that shows on the main stage opens the stage first, if it is not open.
  function withStage(then) {
    // In Zoom every copy holds its own stage, so nothing needs opening first
    // (measured December 10, 2026: each stage action asked Zoom to start
    // Collaborate again).
    if (S.stageOn || standalone || ZOOM) return then();
    $('[data-open-stage]').click();
    var tries = 0;
    (function wait() { if (S.stageOn) return then(); if (++tries < 40) setTimeout(wait, 250); })();
  }
  // Tools as tiles: one tool at a time, and the way back to all of them.
  // Each tile says what it does to the room (Ben, November 11, 2026). Names
  // from the lexicon stay as they are: Propose and vote, Show a website.
  var TOOL_LABELS = { 'Breakouts': 'Send to breakouts', 'The board': 'Put up the board', 'Apps': 'Show someone’s app', 'A clock': 'Start a timer',
    'A card for everyone': 'Put up instructions', 'Who is presenting': 'Feature someone', 'Waiting to show work': 'Who is ready to show',
    'Questions': 'Read the answers', 'Recording': 'Record the session', 'Stances': 'Ask where people stand' };
  function toolLabel(name) { return TOOL_LABELS[name] || name; }
  var TOOL_ICONS = { 'Main stage': 'app-window', 'Ask a question': 'chats-circle', 'Breakouts': 'users-three', 'Apps': 'laptop', 'A card for everyone': 'megaphone-simple',
    'Who is presenting': 'chalkboard-teacher', 'Waiting to show work': 'hand-tap', 'The board': 'palette', 'Questions': 'chat-circle-text', 'Recording': 'video-camera',
    'Show a website': 'globe-simple', 'Give everyone a model': 'book-open-text', 'A clock': 'clock', 'Propose and vote': 'check-circle', 'Stances': 'thumbs-up', 'Show a video': 'play' };
  function toolList() {
    var pane = S.frame.pane('tools'), out = [];
    // One tile per label: the live panel showed Put up the board twice (December 3, 2026).
    function add(name, node, more) { if (node && !node.hidden && name && !out.some(function (x) { return toolLabel(x.name) === toolLabel(name); })) out.push(Object.assign({ name: name, node: node }, more || {})); }
    var room = S.svc && S.svc.state ? S.svc.state() || {} : {}, showing = S.svc && S.svc.showing ? S.svc.showing() : null;
    var asked = (S.checks || []).some(function (k) { return k.state === 'open'; });
    // Whatever is on turns off from its own tile, without opening it (Ben,
    // end of Week 2: "open and close each one of the tools easily").
    var newest = (S.checks || []).filter(function (k) { return k.state === 'open'; })[0];
    function unpin() { setPin(null); }
    add('Main stage', S.stageTools, { on: !!S.stageOn }); add('Ask a question', S.askTool, { on: asked, off: newest ? function () { if (S.onStage && S.onStage.kind === 'check' && S.onStage.id === newest.id) setPin({ kind: 'check', id: newest.id, results: true }); changeCheck(newest, { state: 'closed' }); } : null, offLabel: 'Close it' });
    // While a breakout part's card carries the rooms tool, every use of it is there.
    add('Breakouts', S.breakTool && S.breakTool.parentNode === pane ? S.breakTool : null); add('The board', S.boardTool, { on: !!(S.onStage && S.onStage.kind === 'board'), off: unpin, offLabel: 'Take it down' });
    if (S.appsBox && S.appsBox.childElementCount && S.cohort.schedule !== 'custom') add('Apps', S.appsBox, { on: !!(S.onStage && S.onStage.kind === 'item'), off: unpin, offLabel: 'Take it down' });
    var modelUp = showing === 'page' && window.ModelPicker && room.page && window.ModelPicker.isModel(room.page.url);
    add('Show a website', S.svcSite, { on: showing === 'page' && !modelUp, off: function () { S.svc.takeDown(); }, offLabel: 'Take it down' });
    add('Give everyone a model', S.svcModel, { on: !!modelUp, off: function () { S.svc.takeDown(); }, offLabel: 'Take it down' });
    add('A clock', S.svcClock, { on: !!(room.on && room.clock), off: function () { S.svc.send({ t: 'clock', seconds: 0 }); }, offLabel: 'Stop' });
    add('Show a video', S.svcVideo, { on: showing === 'video', off: function () { S.svc.send({ t: 'video', off: true }); }, offLabel: 'Take it down' });
    add('Propose and vote', S.svcVote, { on: showing === 'board', off: function () { S.svc.takeDown(); }, offLabel: 'Take it down' });
    // Stances turn on and off from their tile, with nothing to open.
    if (S.svc && S.svc.stancesOpen) {
      S.stanceTile = S.stanceTile || el('div');
      add('Stances', S.stanceTile, { on: S.svc.stancesOpen(), toggle: function () { S.svc.setStances(!S.svc.stancesOpen()); } });
    }
    var st = S.signals && S.signals.state ? S.signals.state() || {} : {};
    Array.prototype.forEach.call(S.frameTools.children, function (d) {
      var head = d.querySelector('summary');
      var name = head && head.firstChild ? head.firstChild.textContent.trim() : '';
      var on = name === 'A card for everyone' ? !!st.card : name === 'Recording' ? !!S.recording : false;
      var off = name === 'A card for everyone' && st.card && S.signals.clearKind ? function () { S.signals.clearKind('card'); } : null;
      if (head && !d.hidden && name !== 'The thread') add(name, d, { on: on, off: off, offLabel: 'Take it down' });
    });
    return { pane: pane, list: out };
  }
  function drawTiles() {
    if (!S.teaching || !S.tiles) return;
    var t = toolList(), grid = S.tiles, open = t.pane.getAttribute('data-tool');
    var key = JSON.stringify(t.list.map(function (x) {
      var n = x.node.querySelector && x.node.querySelector('summary .ui-count, summary [class*="badge"]');
      return [x.name, !!x.on, !!x.toggle, !!x.off, n && !n.hidden ? n.textContent : ''];
    }));
    if (key === S.tilesKey && grid.childElementCount) { if (open && !t.list.some(function (x) { return x.name === open; })) closeTool(); return; }
    S.tilesKey = key;
    grid.replaceChildren();
    // Grouped, with a heading that says what kind of thing each is (rule 6).
    var groups = PK ? PK.groupTools(t.list) : [{ title: '', items: t.list }];
    groups.forEach(function (g) {
      if (g.title) grid.appendChild(el('h3', 'p2-tools-head', g.title));
      g.items.forEach(tile);
    });
    function tile(x) {
      var b = el('button', 'p2-tile' + (x.on ? ' is-on' : '')); b.type = 'button';
      if (TOOL_ICONS[x.name]) b.innerHTML = '<svg aria-hidden="true" focusable="false"><use href="/assets/icons.svg?v=20261204iv#' + TOOL_ICONS[x.name] + '"/></svg>';
      b.appendChild(el('span', null, toolLabel(x.name)));
      // Whether it is on, said on its face (Week 2: "I absolutely have to be
      // able to open and close each one of the tools easily").
      if (x.on || x.toggle) b.appendChild(el('span', 'p2-tile-state', x.on ? 'On' : 'Off'));
      if (x.toggle) b.setAttribute('aria-pressed', String(!!x.on));
      var n = x.node.querySelector && x.node.querySelector('summary .ui-count, summary [class*="badge"]');
      if (n && !n.hidden && n.textContent) b.appendChild(el('span', 'p2-tile-n', n.textContent));
      b.addEventListener('click', function () { if (x.toggle) x.toggle(); else openTool(x.name); });
      if (x.on && x.off) {
        var cell = el('div', 'p2-tile-cell');
        cell.appendChild(b);
        var stop = button(x.offLabel || 'Turn off', 'text small p2-tile-off', function () { x.off(); }, { icon: 'x' });
        stop.setAttribute('aria-label', (x.offLabel || 'Turn off') + ': ' + toolLabel(x.name));
        cell.appendChild(stop);
        grid.appendChild(cell);
        return;
      }
      grid.appendChild(b);
    }
    if (open && !t.list.some(function (x) { return x.name === open; })) closeTool();
  }
  function openTool(name) {
    if (!S.tiles) return;
    S.frame.show('tools');
    var t = toolList(), one = t.list.filter(function (x) { return x.name === name; })[0];
    if (!one) return;
    t.list.forEach(function (x) { x.node.classList.toggle('is-tool', x === one); });
    if (one.node.tagName === 'DETAILS') one.node.open = true;
    // A tool opens ready to use, never as one more closed heading.
    var inner = one.node.querySelector('details'); if (inner) inner.open = true;
    t.pane.setAttribute('data-tool', name);
    S.toolBack.querySelector('span').textContent = toolLabel(name);
  }
  function closeTool() {
    var pane = S.frame.pane('tools');
    pane.removeAttribute('data-tool');
    pane.querySelectorAll('.is-tool').forEach(function (n) { n.classList.remove('is-tool'); });
  }
  // A leader puts anyone's app on every stage in one press.
  // A leader puts anyone's app on every stage in one press.
  function appUrls() {
    var m = {};
    withApps().forEach(function (p) { if (p.app_url) m[p.user_id] = p.app_url; });
    return m;
  }
  // Two or three apps side by side, to compare builds (stage 'apps').
  function drawCompare(box, rows) {
    var framed = rows.filter(function (p) { return A.frameable(p.app_url); });
    if (framed.length < 2) return;
    var up = S.onStage && S.onStage.kind === 'apps';
    var d = el('details', 'p2-compare');
    d.open = !!S.compareOpen || up;
    d.addEventListener('toggle', function () { S.compareOpen = d.open; });
    d.appendChild(el('summary', null, 'Side by side'));
    S.comparePick = S.comparePick || {};
    var ul = el('ul');
    framed.forEach(function (p) {
      var li = el('li'), lab = el('label', 'ui-switch-row');
      var c = el('input'); c.type = 'checkbox'; c.checked = !!S.comparePick[p.user_id];
      c.addEventListener('change', function () {
        if (c.checked && Object.keys(S.comparePick).filter(function (k) { return S.comparePick[k]; }).length >= 3) { c.checked = false; said.textContent = 'Three at most.'; return; }
        S.comparePick[p.user_id] = c.checked; said.textContent = '';
      });
      lab.appendChild(c); lab.appendChild(document.createTextNode(' ' + (S.names[p.user_id] || 'Someone')));
      li.appendChild(lab); ul.appendChild(li);
    });
    d.appendChild(ul);
    var said = el('span', 'ui-inline-status'); said.setAttribute('role', 'status');
    var acts = el('div', 'actions');
    acts.appendChild(button('Show them side by side', 'outline small', function () {
      var ids = Object.keys(S.comparePick).filter(function (k) { return S.comparePick[k]; });
      if (ids.length < 2) { said.textContent = 'Choose two or three.'; return; }
      setPin({ kind: 'apps', ids: ids.slice(0, 3) });
    }));
    if (up) acts.appendChild(button('Take them down', 'outline small', function () { setPin(null); }));
    acts.appendChild(said);
    d.appendChild(acts);
    box.appendChild(d);
  }
  // The /share/ window takes this panel's sign-in, as /record/ does.
  function shareUrl() {
    return '/share/?c=' + encodeURIComponent(S.cohort.slug) + '&s=' + S.session.number + (S.asMember ? '&m=' + encodeURIComponent(S.asMember) : '');
  }
  // A blocked window is said, never silent (Week 4: a learner's blocker
  // stopped it without a word).
  function openShare() {
    S.shareWin = window.open(shareUrl(), 'hs-share', 'popup,width=520,height=720');
    S.shareBlocked = A.windowBlocked(S.shareWin);
    if (S.shareBlocked) S.shareWin = null;
    return !S.shareBlocked;
  }
  // A plain link opens where window.open was blocked; it keeps its opener so
  // the window can still ask this panel for its sign-in.
  function shareBlockedNote() {
    var p = el('p', 'small p2-blocked');
    p.setAttribute('role', 'status');
    p.appendChild(document.createTextNode('Your browser blocked the sharing window. '));
    var a = PC.a('text', 'Open the sharing window');
    a.href = shareUrl(); a.target = 'hs-share';
    a.addEventListener('click', function () { S.shareByLink = true; S.shareBlocked = false; setTimeout(function () { drawMyApp(); drawShareSaid(); }, 0); });
    p.appendChild(a);
    return p;
  }
  function drawShareSaid() {
    if (!S.shareSaid) return;
    S.shareSaid.replaceChildren();
    if (S.shareBlocked) S.shareSaid.appendChild(shareBlockedNote());
  }
  function shareAsker(event) {
    if (S.shareWin && !S.shareWin.closed) return S.shareWin;
    try { return S.shareByLink && event.source && event.source.name === 'hs-share' ? event.source : null; } catch (e) { return null; }
  }
  window.addEventListener('message', function (event) {
    var from = shareAsker(event);
    if (!from || !window.GoogleSignInLib || !window.GoogleSignInLib.isWant(event, location.origin, from)) return;
    db.auth.getSession().then(function (r) {
      var se = r.data && r.data.session;
      if (se) from.postMessage(A.handoff(se), location.origin);
    });
  });
  // A leader puts in or changes a member's app address, checked first.
  function editAddress(li, p) {
    var f = el('form', 'p2-ask-form'), input = el('input'), said = el('span', 'small');
    input.type = 'url'; input.placeholder = 'https://'; input.value = p.app_url || '';
    input.setAttribute('aria-label', 'App address for ' + (S.names[p.user_id] || 'this person'));
    var go = PC.submit('Save', 'outline small');
    said.setAttribute('role', 'status');
    f.appendChild(input); f.appendChild(go);
    li.appendChild(f); li.appendChild(said); input.focus();
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var c = L.classifyLink(input.value.trim());
      if (!c) { said.textContent = 'A full address that starts with https://'; return; }
      said.textContent = 'Checking the address…';
      siteVerdict(c.url).then(function (k) {
        var word = k.unknown ? null : A.checkWord(k);
        return db.from('enrollments').update({ app_url: c.url, app_check: word }).eq('cohort_id', S.cohort.id).eq('user_id', p.user_id).select('user_id').then(function (r) {
          if (r.error || !r.data || !r.data.length) { said.textContent = 'Not saved' + (r.error ? ': ' + r.error.message : '.'); return; }
          p.app_url = c.url; p.app_check = word;
          S.people.forEach(function (m) { if (m.user_id === p.user_id) { m.app_url = c.url; m.app_check = word; } });
          input.blur(); drawApps();
        });
      });
    });
  }
  function drawApps() {
    var box = S.appsBox;
    if (!box) return;
    if (box.contains(document.activeElement) && (document.activeElement.type === 'checkbox' || document.activeElement.tagName === 'INPUT')) return;
    box.replaceChildren();
    var rows = withApps().filter(function (p) { return p.app_url && L.classifyLink(p.app_url); });
    // Members with no address yet are listed too, so a leader can add one for
    // them (Week 3 debrief: "switch out the URL for somebody's app").
    var bare = (S.people || []).filter(function (p) { return !p.app_url || !L.classifyLink(p.app_url); });
    box.hidden = !rows.length && !bare.length;
    if (!rows.length && !bare.length) return;
    box.appendChild(el('p', 'kicker', 'Apps'));
    var ul = el('ul', 'roster-list');
    bare.forEach(function (p) {
      var li = el('li', 'roster-guest');
      li.appendChild(el('span', 'roster-name', S.names[p.user_id] || 'Someone'));
      li.appendChild(el('span', 'small', 'No address yet'));
      li.appendChild(button('Add one', 'text', function () { editAddress(li, p); }));
      ul.appendChild(li);
    });
    rows.forEach(function (p) {
      var li = el('li', 'roster-guest');
      li.appendChild(el('span', 'roster-name', S.names[p.user_id] || 'Someone'));
      // The route that fits, before their turn (Showing a learner's app).
      if (A.needsSiteCheck(p.app_url) && !checkOf(p.app_url) && !(S.siteVerdicts && S.siteVerdicts[p.app_url])) siteVerdict(p.app_url).then(function (v) { keepCheck(p.app_url, v, p.user_id); drawApps(); });
      if (routeOf(p.app_url).route === 'tab') li.appendChild(el('span', 'small', W().routeTab));
      if (S.people.some(function (m) { return m.user_id === p.user_id; })) li.appendChild(button('Change', 'text', function () { editAddress(li, p); }));
      var live = S.onStage && S.onStage.kind === 'item' && (S.items.filter(function (x) { return x.id === S.onStage.id; })[0] || {}).user_id === p.user_id;
      li.appendChild(button(live ? 'Take it down' : 'Show it', 'outline small', function () {
        if (live) return db.from('live_queue').update({ state: 'shown' }).eq('id', S.onStage.id).then(function () { setPin(null); refreshLive(); });
        db.rpc('queue_member_app', { s: S.session.id, member: p.user_id }).then(function (r) {
          if (r.error) { said.textContent = r.error.message; return; }
          refreshLive().then(function () {
            var item = (S.items || []).filter(function (x) { return x.id === r.data; })[0] || { id: r.data, kind: 'app', url: p.app_url, user_id: p.user_id };
            pinItem(item, said); drawApps();
          });
        });
      }));
      var said = el('span', 'small roster-said'); said.setAttribute('role', 'status'); li.appendChild(said);
      ul.appendChild(li);
    });
    box.appendChild(ul);
    drawCompare(box, rows);
  }

  function drawChecksChrome() {
    var closingFirst = S.plan && S.plan.closingFirst;
    // The plan now has its own closing parts, so the two-at-once button is gone.
    $('[data-closing-wrap]').hidden = true;
    PC.upgrade($('[data-ask-closing]'), closingFirst ? 'primary' : 'outline');
    // Before the closing part, the button sits below the checks.
    var wrap = $('[data-closing-wrap]'), pane = $('[data-questions]');
    if (closingFirst) pane.insertBefore(wrap, $('[data-checks]')); else pane.insertBefore(wrap, $('[data-ask-status]'));
  }

  function resultsOf(check) {
    var first = L.kindOf(check) === 'spend' && check.rerun_of ? (S.checks || []).filter(function (x) { return x.id === check.rerun_of; })[0] : null;
    return Q.results(check, S.results[check.id], {
      before: first && S.results[first.id] ? L.results(first, S.results[first.id]).stones.map(function (x) { return x[1]; }) : null,
      teaching: S.teaching, field: onPicture(check) ? dotPicture(check) : null,
      // Weigh it up: a leader takes a reason off everyone's balance (live_checks.lifted).
      // Kept here at once, so a second press before the save lands adds to the first.
      onLift: S.teaching ? function (n, on) {
        // liftKept: what the database last took, for a change that does not land.
        var was = check.lifted, next = L.cleanLifted((was || []).filter(function (x) { return x !== n; }).concat(on ? [n] : []), L.REASONS_MAX);
        if (!check.liftKept) check.liftKept = was || [];
        check.lifted = next;
        changeCheck(check, { lifted: next }).then(function (r) {
          if (!r.error) { check.liftKept = next; return; }
          check.lifted = check.liftKept;
          if (S.cardSaid) S.cardSaid.textContent = 'Not changed: ' + r.error.message;
        });
      } : null
    });
  }
  function onPicture(k) { var kind = L.kindOf(k); return kind === 'dot' || kind === 'mark'; }
  // The picture a dot or mark question is answered on: its part's picture, or
  // the slide the part is on. A question from another part has none here.
  function dotPicture(k) {
    var part = partNow(), own = partCheck();
    if (!part || !own || own.id !== k.id) return null;
    var d = partDoc(part);
    if (d && /\.(png|jpe?g|gif|webp|svg|avif)($|[?#])/i.test(d.url || '')) return { url: d.url, alt: d.name || '' };
    var svg = part.slides ? Q.slideSvg(slidesView(part)) : '';
    return svg ? { svg: svg } : null;
  }

  function changeCheck(check, change) {
    // A closed question takes its answer off the stage too (found in the call:
    // a closed question's answer was still up in the next part).
    if (change.state === 'closed' && S.onStage && S.onStage.kind === 'answer' && (S.answers || []).some(function (a) { return a.id === S.onStage.id && a.check_id === check.id; })) setPin(null);
    return db.from('live_checks').update(change).eq('id', check.id).then(function (r) { if (!r.error) refreshLive(); return r; });
  }
  // Questions for everyone is on (RoomLib.isQuestions): the learner's words say question.
  function svcQuestions() { var r = S.svc && S.svc.state ? S.svc.state() : null; return !!(r && window.RoomLib && window.RoomLib.isQuestions(r.board)); }

  function hidingNames() { try { return localStorage.getItem('hs-hide-names') === '1'; } catch (e) { return false; } }
  function teacherCheck(k) {
    var card = el('article', 'cohort-card live-check');
    card.appendChild(el('p', 'kicker', L.questionKind(L.kindOf(k)).name));
    card.appendChild(el('h3', null, k.prompt));
    var mine = S.answers.filter(function (a) { return a.check_id === k.id; });
    var short = L.kindOf(k) === 'short';
    if (!short) card.appendChild(resultsOf(k));
    else { var pc = el('p', 'small', L.counted(mine.length, 'answer', 'answers') + ' '); pc.appendChild(window.UI.visibility('staff')); card.appendChild(pc); }
    if (mine.length) {
      var details = PC.disclosure({ title: 'Read the answers', icon: 'chat-centered-text', sub: L.counted(mine.length, 'answer', 'answers'), cls: 'addon-answers', open: !!S.answersOpen[k.id] });
      details.addEventListener('toggle', function () { S.answersOpen[k.id] = details.open; });
      // Read the idea before the person: names hidden, kept in this browser.
      var hide = el('label', 'ui-switch-row');
      var hb = el('input'); hb.type = 'checkbox'; hb.checked = hidingNames();
      hb.addEventListener('change', function () { try { localStorage.setItem('hs-hide-names', hb.checked ? '1' : '0'); } catch (e) {} drawChecks(); });
      hide.appendChild(hb); hide.appendChild(document.createTextNode(' Hide names'));
      details.appendChild(hide);
      // Pick for discussion (ADDON-DESIGN.md), drawn by PickList as in an open
      // room: any answer can go on every stage, without its author's name
      // until the leader shows it (on_stage, migrations 20261111070000 and
      // 20261204110000), and the leader's picks stay in this panel.
      var picks = S.picks[k.id] = S.picks[k.id] || [];
      var pic = onPicture(k) ? dotPicture(k) : null;
      window.PickList.draw(details, {
        check: k, picks: picks, canName: true, field: pic,
        up: S.onStage && S.onStage.kind === 'answer' ? { id: S.onStage.id, named: !!S.onStage.named } : null,
        rows: mine.sort(function (a, b) { return a.updated_at.localeCompare(b.updated_at); }).map(function (a) {
          return { id: a.id, who: hidingNames() ? null : nameOf(a.user_id), answer: a, pickable: !!(S.run && S.run.shared && L.pickedView(k, a)) };
        }),
        onPin: function (id, named) { setPin(id ? { kind: 'answer', id: id, named: named } : null); },
        onPick: function (id, on) { var at = picks.indexOf(id); if (at >= 0) picks.splice(at, 1); if (on) picks.push(id); drawChecks(); }
      });
      card.appendChild(details);
    }
    // A question asked again (R17): who changed their answer, for the
    // teacher alone, to ask them why.
    var RR = window.RerunLib;
    var first = k.rerun_of ? S.checks.filter(function (x) { return x.id === k.rerun_of; })[0] : null;
    if (RR && first) {
      var moved = RR.changes(first, k, S.answers, S.answers, L.answerText);
      var dm = el('details', 'addon-answers rerun-moved');
      dm.appendChild(el('summary', null, RR.changesLine(moved)));
      var ulm = el('ul', 'live-answers');
      moved.changed.forEach(function (c) {
        var li = el('li'); li.appendChild(el('strong', null, nameOf(c.user_id) + ': '));
        li.appendChild(document.createTextNode(c.from + ' → ' + c.to)); ulm.appendChild(li);
      });
      if (moved.changed.length) dm.appendChild(ulm);
      card.insertBefore(el('p', 'kicker rerun-kicker', 'Asked again'), card.firstChild);
      card.appendChild(dm);
    }
    var acts = el('div', 'actions');
    // The current part's own question is on the stage already.
    var own = partCheck();
    // Never while the stage is closed, and never for the part's own question,
    // which the part shows and its Close ends (One card, one button: Close
    // and Take it off read as two ways to do one thing).
    if (S.stageOn && (!own || own.id !== k.id) && !(S.pc && ownCheck(partNow()) === k)) acts.appendChild(stageToggle('check', k.id, 'Put it on the main stage', 'Take it off the main stage'));
    var againStatus = el('span', 'ui-inline-status'); againStatus.setAttribute('role', 'status');
    if (RR && RR.canRerun(L.kindOf(k))) acts.appendChild(button('Ask it again', 'outline', function () {
      db.from('live_checks').insert(RR.againRow(k, { cohortId: S.cohort.id, sessionId: S.session.id, me: S.me.id })).then(function (r) {
        if (r.error) { againStatus.textContent = 'Not asked again: ' + r.error.message; return; }
        refreshLive();
      });
    }));
    // The part's own question is revealed and closed from its card (rule 2).
    var onCard = !!(S.pc && ownCheck(partNow()) === k);
    if (!short && !onCard) acts.appendChild(button(k.show_tally ? 'Hide the results' : 'Show everyone the results', 'outline', function () { changeCheck(k, { show_tally: !k.show_tally }); }));
    if (!onCard) acts.appendChild(button('Close it', 'outline', function () { if (S.onStage && S.onStage.kind === 'check' && S.onStage.id === k.id) setPin({ kind: 'check', id: k.id, results: true }); changeCheck(k, { state: 'closed' }); }));
    card.appendChild(acts);
    card.appendChild(againStatus);
    if (!mine.length && S.kinds) card.appendChild(editCheck(k));
    return card;
  }

  // A question asked in the moment can be changed until someone answers
  // it (the database says the same); the bank keeps its own copy.
  function editCheck(check) {
    var d = PC.disclosure({ title: 'Change the question', icon: 'pencil-simple', cls: 'question-edit' });
    var f = el('form', 'inline-form');
    var fl = Q.fields({ wrote: whatPeopleWrote });
    fl.fill(L.questionFields(check));
    f.appendChild(fl.el);
    var acts = el('div', 'actions');
    var save = PC.submit('Save the change', 'outline');
    var status = el('span', 'small'); status.setAttribute('role', 'status');
    acts.appendChild(save); acts.appendChild(status);
    f.appendChild(acts);
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var p = L.parseQuestion(fl.read());
      if (p.error) { status.textContent = p.error; return; }
      status.textContent = 'Saving…';
      db.from('live_checks').update({ kind: p.kind, prompt: p.prompt, choices: p.choices, points: p.points }).eq('id', check.id).then(function (r) {
        status.textContent = r.error ? 'Not changed: ' + r.error.message : 'Changed.';
        if (!r.error) refreshLive();
      });
    });
    d.appendChild(f);
    return d;
  }

  function myAnswer(k) {
    return S.answers.filter(function (a) { return a.check_id === k.id && (a.user_id === S.me.id || a.via_guest === S.me.id); })[0];
  }
  // One at a time for each question: a stage saves as it is used, and a second
  // change can come before the first has been read back. After the first is in,
  // the next changes it, found by its question and person.
  function sendAnswer(k, row) {
    var held = S.sending || (S.sending = {}), mine = held[k.id] || (held[k.id] = { last: Promise.resolve(), isIn: false });
    return (mine.last = mine.last.then(function () { return saveAnswer(k, row, mine); }, function () { return saveAnswer(k, row, mine); }));
  }
  function saveAnswer(k, row, held) {
    var answer = myAnswer(k), t = db.from('live_answers');
    var write = answer ? t.update(row).eq('id', answer.id)
      : held.isIn ? t.update(row).eq('check_id', k.id).eq('user_id', S.me.id)
      : t.insert(Object.assign({ check_id: k.id, cohort_id: S.cohort.id, user_id: S.me.id }, row));
    return write.then(function (r) {
      if (r.error) return r.error.message;
      held.isIn = true;
      delete drafts[k.id]; refreshLive();
      // Everyone who already sees the results sees this one land.
      if (S.classChannel && L.kindOf(k) !== 'short' && (k.show_tally || k.see_after || L.kindOf(k) === 'spend')) S.classChannel.nudge('answers');
      return null;
    });
  }
  // What a person did on their own main stage, done here, where they are signed in.
  function saveDeck(key, text) {
    S.decks = S.decks || {}; S.decks[key] = text;
    return db.rpc('save_scene_deck', { scene: key, source: text }).then(function (r) { if (r.error) console.log('[addon] slides not saved: ' + r.error.message); });
  }
  function startStudio(key, at) {
    S.studioKey = key; S.studioHeld = null; S.studioAt = at;
    drawAsks(); sendStage();
  }
  function studioDone() {
    var key = S.studioKey, held = S.studioHeld;
    S.studioKey = null; S.studioHeld = null; S.studioAt = null;
    // The stage hands over its last words as its editor closes.
    S.studioLast = { key: key, at: Date.now() };
    (held != null ? saveDeck(key, held) : Promise.resolve()).then(function () { return held != null && S.run ? S.run.reload() : null; }).then(function () { drawAsks(); sendStage(); });
    drawAsks(); sendStage();
  }
  function stageAct(a) {
    if (a.a === 'coach') return a.do === 'next' ? coachNext() : coachClose();
    // A model a breakout room was sent to share moves on the room's own channel.
    if (a.a === 'room' && a.m && a.m.t === 'mstate' && S.room && S.room.groupId && S.roomModel) return roomModelSend(a.m.state);
    if (a.a === 'room' && S.svc && a.m && ['vote', 'note', 'unnote', 'stance', 'mstate'].indexOf(a.m.t) >= 0) return S.svc.send(a.m);
    if (a.a === 'modelCopy') return saveModelCopy(a);
    if (a.a === 'react' && S.classChannel) return S.classChannel.press({ key: String(a.key), target: {} });
    if (a.a === 'request' && !S.teaching && ASKS[a.kind]) return sendRequest(a.kind, a.body);
    // A leader's press on the words of a slide opens the editor at those words.
    if (a.a === 'edit' && S.teaching && !S.studioKey) {
      var here = partNow();
      if (here && here.own && here.slides) startStudio(here.key, { slide: Number(a.slide) || 0, x: Number(a.x) || 0, y: Number(a.y) || 0, shown: Number(a.shown) || 0 });
      return;
    }
    if (a.a === 'studioDone') return S.teaching && S.studioKey ? studioDone() : null;
    if (a.a === 'deck' && S.teaching && !S.studioKey && S.studioLast && a.key === S.studioLast.key && Date.now() - S.studioLast.at < 5000) {
      if (String(a.text) !== (S.decks || {})[a.key]) saveDeck(a.key, String(a.text)).then(function () { return S.run ? S.run.reload() : null; });
      return;
    }
    if (a.a === 'deck' && S.teaching && a.key === S.studioKey) {
      // Half-typed words never reach a room that is watching this part.
      var watching = (partNow() || {}).key === a.key;
      if (watching) { S.studioHeld = String(a.text); return; }
      return saveDeck(a.key, String(a.text));
    }
    if (a.a !== 'answer' || S.teaching) return;
    var k = S.checks.filter(function (x) { return x.id === a.id && x.state === 'open'; })[0];
    if (!k) { var at = partNow(); S.heldAnswer = at ? { key: at.key, act: a, at: Date.now() } : null; return sendHeld(); }
    var row = L.answerRow(k, a.body != null ? { body: String(a.body) } : a.dots ? { dots: a.dots } : a.marks ? { marks: a.marks } : a.sorted ? { sorted: a.sorted } : a.weighed ? { weighed: a.weighed } : a.spent ? { spent: a.spent } : a.tied ? { tied: a.tied } : a.picks ? { picks: a.picks } : { choice: a.choice });
    if (row.error) return;
    if (row.value == null) delete row.value;
    sendAnswer(k, row);
  }

  function studentCheck(k) {
    var answer = S.answers.filter(function (a) { return a.check_id === k.id && (a.user_id === S.me.id || a.via_guest === S.me.id); })[0];
    var card = el('article', 'cohort-card live-check');
    card.appendChild(el('h3', null, k.prompt));
    var said = L.answerText(k, answer);
    if (said) card.appendChild(el('p', 'small', 'You answered: ' + said));
    // A dot or mark question's results are its own field, with everyone's dots or marks on it.
    // With See the answers after answering, they show once this person's answer is in.
    // A change not sent yet hides them again until it is (rule 7), here and
    // on this person's stage; a reveal to everyone never hides.
    var sees = L.seesResults(k, answer), afterOnly = sees && !k.show_tally;
    var dotted = onPicture(k), shownDots = dotted && sees ? L.results(k, S.results[k.id]) : null;
    var shown = null;
    card.appendChild(Q.answer(k, answer, {
      draft: drafts[k.id],
      field: dotted ? dotPicture(k) : null,
      all: shownDots ? (shownDots.kind === 'mark' ? shownDots.marks : shownDots.dots) : null,
      hideWhileChanging: afterOnly,
      onDraft: function (input) { drafts[k.id] = input; },
      onChanging: function (c) { if (shown && afterOnly) shown.hidden = c; if (afterOnly) sendStage(); },
      onSend: function (row) { return sendAnswer(k, row); }
    }));
    if (shownDots) shown = card.appendChild(el('p', 'small', L.counted(shownDots.total, 'person', 'people') + (shownDots.kind === 'mark' ? ' marked, with no names' : ' placed dots, with no names')));
    else if (sees) shown = card.appendChild(resultsOf(k));
    if (shown && afterOnly && L.changing(k, answer, drafts[k.id])) shown.hidden = true;
    return card;
  }

  function drawChecks() {
    // In a room's call, the room's own question is answered on the room card (B2).
    var inRoom = !S.teaching && S.room && S.room.groupId ? (S.groups || []).filter(function (g) { return g.id === S.room.groupId; })[0] : null;
    // A question sent to other rooms is theirs, never this room's (Sending content into the rooms, rule 4).
    var others = inRoom ? (S.groups || []).filter(function (g) { return g.breakout && g.id !== inRoom.id && g.room_check; }).map(function (g) { return g.room_check; }) : [];
    var open = S.checks.filter(function (k) { return k.state === 'open' && !(inRoom && inRoom.room_check === k.id) && others.indexOf(k.id) < 0; });
    var box = $('[data-checks]');
    // A mark being drawn is not wiped by a refresh; the checks are drawn again once it is done.
    if (box.querySelector('.mark-field.is-drawing')) { window.addEventListener('pointerup', function () { setTimeout(drawChecks, 0); }, { once: true }); return; }
    box.replaceChildren();
    if (!open.length && S.teaching) box.appendChild(el('p', 'small live-empty', 'No question is open right now.'));
    open.forEach(function (k) { box.appendChild(S.teaching ? teacherCheck(k) : studentCheck(k)); });
    drawStanceRow();
  }

  // Asking questions, in order: a copy of each goes to everyone, so
  // changing one in the moment never changes the bank or the run of show.
  function ask(questions, statusBox) {
    var status = statusBox || $('[data-ask-status]');
    status.textContent = 'Asking…';
    var firstId = null;
    return questions.reduce(function (p, q) {
      return p.then(function (r) {
        if (r && r.error) return r;
        return db.from('live_checks').insert(Q.askRow({
          cohort_id: S.cohort.id, session_id: S.session.id, created_by: S.me.id, show_tally: !!q.show_tally && q.kind !== 'dot' && q.kind !== 'mark',
          rerun_of: q.rerun_of || null
        }, q, S.kinds)).select('id').single().then(function (x) { if (!x.error && x.data && !firstId) firstId = x.data.id; return x; });
      });
    }, Promise.resolve(null)).then(function (r) {
      status.textContent = r && r.error ? 'Not asked: ' + r.error.message : questions.length > 1 ? 'Asked both.' : 'Asked, and on the main stage.';
      if (r && r.error) return false;
      // A question asked from the panel goes on everyone's stage at once,
      // whatever the stage was showing (Ben, November 11, 2026).
      return Promise.resolve(refreshLive()).then(function () { if (firstId) setPin({ kind: 'check', id: firstId }); return true; });
    });
  }
  // Return asks only from a line typed into (ADDON-DESIGN.md, "Return in Ask a question").
  if (Q) Q.noEnterSend($('[data-ask]'));
  $('[data-ask]').addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (!askFields) return;
    var f = askFields.read();
    var parsed = L.parseQuestion(f);
    if (parsed.error) { $('[data-ask-status]').textContent = parsed.error; return; }
    ask([Object.assign({ question_id: f.question_id, show_tally: $('[data-ask-tally]').checked, see_after: $('[data-ask-after]').checked }, parsed)]).then(function (ok) {
      // See the answers after answering is chosen for one question; the next starts unticked (ADDON-DESIGN.md).
      if (ok) { askFields.reset(); $('[data-ask-after]').checked = false; if (S.fitTally) S.fitTally(); }
    });
  });
  $('[data-ask-closing]').addEventListener('click', function () {
    ask(L.CLOSING_CHECKS.map(function (p) { return { kind: 'short', prompt: p }; }));
  });

  // The teacher's question bank (R4): their own questions and this
  // cohort's, to start a question from. Before the database has the bank,
  // the form works as before, without it.
  function startAsking() {
    if (!Q || askFields) return;
    Q.ready(db).then(function (ok) {
      S.kinds = ok;
      if (!ok) return { error: true, basic: true };
      return db.from('questions').select('id, cohort_id, kind, prompt, choices, points, updated_at').order('updated_at', { ascending: false });
    }).then(function (r) {
      var bank = r.error ? [] : (r.data || []).filter(function (q) { return !q.cohort_id || q.cohort_id === S.cohort.id; });
      askFields = Q.fields({ bank: bank, basic: !S.kinds, wrote: whatPeopleWrote });
      $('[data-ask-fields]').replaceChildren(askFields.el);
      // A dot or mark question shows no one's dots or marks until it is revealed
      // (ADDON-DESIGN.md, "Put a dot on it", "Mark it up"), so it has no live results to offer.
      var tallyLabel = $('[data-ask-tally]') && $('[data-ask-tally]').closest('label'), kindSel = askFields.el.querySelector('select[name="kind"]');
      // Words in their own words have no results to see after answering.
      var afterLabel = $('[data-ask-after]') && $('[data-ask-after]').closest('label');
      function fitTally() {
        if (tallyLabel && kindSel) tallyLabel.hidden = kindSel.value === 'dot' || kindSel.value === 'mark';
        if (afterLabel && kindSel) afterLabel.hidden = kindSel.value === 'short';
      }
      if (kindSel) { kindSel.addEventListener('change', fitTally); fitTally(); S.fitTally = fitTally; }
    });
  }

  // A question scene in the run of show holds the question the teacher
  // planned. When it is the current scene, the teacher asks it in one
  // press, and the panel says so once it has been asked.
  function drawSceneQuestion() {
    var box = $('[data-scene-question]');
    var part = partNow();
    var q = S.teaching && !S.pc && part && part.own && part.kind === 'question' ? L.fromScene(part.config) : null;
    box.hidden = !q;
    box.replaceChildren();
    if (!q) return;
    var asked = (S.checks || []).some(function (k) { return k.prompt === q.prompt && k.state === 'open'; });
    // Once asked, the question's own card below is the one place for it.
    box.hidden = asked;
    if (asked) return;
    box.appendChild(el('p', 'kicker', 'Planned for this part, ' + L.questionKind(q.kind).name.toLowerCase()));
    box.appendChild(el('p', 'live-what', q.prompt));
    var status = el('span', 'small'); status.setAttribute('role', 'status');
    var acts = el('div', 'actions');
    // Asked and closed already: it opens again with its answers, rather than
    // a second copy that splits them (Week 2: four answers across two copies).
    var before = (S.checks || []).filter(function (k) { return k.prompt === q.prompt && !k.rerun_of; }).pop();
    if (before) acts.appendChild(button('Open it again', 'primary', function () {
      status.textContent = 'Opening…';
      db.from('live_checks').update({ state: 'open' }).eq('id', before.id).then(function (r) {
        if (r.error) { status.textContent = 'Not opened: ' + r.error.message; return; }
        status.textContent = '';
        Promise.resolve(refreshLive()).then(function () { setPin({ kind: 'check', id: before.id }); });
      });
    }));
    else acts.appendChild(button('Ask it now', 'primary', function () {
      ask([Object.assign({ show_tally: $('[data-ask-tally]').checked, see_after: !!q.see_after }, q)], status);
    }));
    acts.appendChild(status);
    box.appendChild(acts);
  }

  // Moving to a question part asks its planned question, once: the main
  // stage already shows it, and learners' panels said no question was
  // open (found in the live Meet test). Only the leader who moved asks,
  // so two leaders never ask it twice; closed, it stays closed.
  // A Writing part asks in words too: its stage says to write, and the
  // panel has to give the place to do it (found in a real call: it gave none).
  function plannedAsk(part) {
    if (part.kind === 'question') {
      var q = L.fromScene(part.config);
      // A part can let each person see the answers once they answer (scenes.config.see_after).
      if (q && part.config.see_after === true) q.see_after = true;
      if (q) return q;
      // Reasons chosen in the call live in the question that was asked.
      var fill = L.toFill(part.config), had = fill ? (S.checks || []).filter(function (k) { return k.prompt === fill.prompt && L.kindOf(k) === fill.kind; })[0] : null;
      return had ? { kind: fill.kind, prompt: had.prompt, choices: had.choices, points: had.points, see_after: had.see_after === true } : null;
    }
    if (part.kind === 'reflection') return L.fromScene(Object.assign({}, part.config, { kind: 'short' }));
    return null;
  }
  // A part that asks an earlier part's question again (scenes.config.rerun_of,
  // Course Builder's Repoll): the first time's question, and this time's copy.
  function rerunPair(part) {
    var ref = part && part.config && part.config.rerun_of;
    var earlier = ref ? (S.list || []).filter(function (x) { return x.key === ref; })[0] : null;
    var q = earlier ? plannedAsk(earlier) : null;
    var first = q ? (S.checks || []).filter(function (k) { return k.prompt === q.prompt && !k.rerun_of; })[0] || null : null;
    var again = first ? (S.checks || []).filter(function (k) { return k.rerun_of === first.id; })[0] || null : null;
    return ref ? { first: first, again: again } : null;
  }
  function askPlanned() {
    var part = partNow();
    if (!S.teaching || !part || !part.own) return;
    var q = plannedAsk(part);
    // Only arriving at a part opens its question again; a slide step inside
    // it leaves a question the leader closed closed (Ben, 2026-11-18).
    var arrived = S.askedFor !== part.key;
    S.askedFor = part.key;
    // The question another part asked closes, so learners only ever face
    // what this part asks, on every kind of part (found in a real call: a
    // Writing part's panel still showed the question from a part left
    // behind). Answers stay, and a question asked by hand stays open.
    var planned = (S.list || []).filter(function (x) { return x.own && x.key !== part.key; })
      .map(function (x) { var p = plannedAsk(x); return p ? p.prompt : null; });
    (S.checks || []).forEach(function (k) {
      if (k.state === 'open' && !(q && k.prompt === q.prompt) && planned.indexOf(k.prompt) >= 0) {
        if (S.onStage && S.onStage.id === k.id) setPin(null);
        changeCheck(k, { state: 'closed' });
      }
    });
    // A part showing an earlier question's answers lets everyone see the counts.
    var shown = resultsCheck(part);
    if (shown && !shown.show_tally) changeCheck(shown, { show_tally: true });
    if (!q) return;
    var pair = rerunPair(part);
    // A question asked again whose first time never happened (its part was
    // skipped) is simply asked (found in a real call: skipping the first left
    // the later part with nothing to answer).
    if (pair && !pair.first) pair = null;
    if (pair) {
      if (pair.first && pair.first.state === 'open') changeCheck(pair.first, { state: 'closed' });
      if (pair.again) { if (pair.again.state !== 'open' && arrived) changeCheck(pair.again, { state: 'open' }); return; }
      if (!pair.first || S.autoAsked[part.key]) return;
      S.autoAsked[part.key] = true;
      var tallyAgain = part.config && typeof part.config.show_tally === 'boolean' ? part.config.show_tally : $('[data-ask-tally]').checked;
      ask([Object.assign({ show_tally: tallyAgain, rerun_of: pair.first.id }, q)]);
      return;
    }
    // Coming back to a part opens its question again, with its answers
    // (found in the live Meet test: Back showed a question no one could
    // answer); a first arrival asks it, once.
    var mine = (S.checks || []).filter(function (k) { return k.prompt === q.prompt; })[0];
    if (mine) { if (mine.state !== 'open' && arrived) changeCheck(mine, { state: 'open' }); return; }
    if (S.autoAsked[part.key]) return;
    S.autoAsked[part.key] = true;
    // Its own card says it is open, so only a problem leaves a line.
    var said = el('span');
    var tally = part.config && typeof part.config.show_tally === 'boolean' ? part.config.show_tally : $('[data-ask-tally]').checked;
    Promise.resolve(ask([Object.assign({ show_tally: tally }, q)], said)).then(function () {
      if (/^Not asked/.test(said.textContent)) $('[data-ask-status]').textContent = said.textContent;
    });
  }

  // After a leader moves the show: the new part in view (found in the
  // live Meet test: the panel stayed where the button was, parts away),
  // and its planned question asked.
  function shoutShow() { if (S.teaching && S.classChannel) S.classChannel.nudge('show'); }
  function afterMove() {
    shoutShow();
    if (S.newPanel) S.frame.show('now');
    var now = root.querySelector('[data-show] [aria-current="step"]');
    if (now && now.scrollIntoView) now.scrollIntoView({ block: 'start', behavior: 'smooth' });
    askPlanned();
  }

  // ------------------------------------------------------------------
  // The main stage: opened by the teacher, and told what to show. Meet
  // delivers these messages only to this same person's stage.
  // ------------------------------------------------------------------

  // The main stage follows the current scene (R3), as the class builder
  // previews it; while the teacher edits a scene, their own stage shows
  // the words as they type, before anyone else sees them.
  function currentView() {
    var rs = roomView();
    if (rs) return withModelCopy(rs);
    var v = cohortView();
    if (v && S.svc && !(S.teaching && S.studioKey)) {
      var rv = S.svc.view(v.part);
      if (rv) return withModelCopy(rv);
      S.peek = null;
      var cp = S.svc.clockPart();
      if (cp && v.mode !== 'studio') v.part = cp;
    }
    return v;
  }
  // A copy each of a model (ModelModes): this person's saved copy goes to
  // their stage with the view, once the database answers (copy: null when
  // there is none), and each change their stage sends is saved as their work.
  // Only the count of saved copies reaches the leader, through the room.
  function withModelCopy(rv) {
    var MM = window.ModelModes, m = rv.mode === 'page' && rv.page && MM && MM.useOf(rv.page) === 'own' ? MM.modelOf(rv.page.url) : null;
    if (S.peek && (!m || S.peek.slug !== m.slug || S.peek.v !== m.v)) S.peek = null;
    if (!m || !S.cohort || !S.me) return rv;
    // A learner's copy a leader opened goes to the leader's own stage alone.
    if (S.peek) rv.peek = { who: S.peek.name, copy: S.peek.copy };
    var k = m.slug, mc = S.modelCopies = S.modelCopies || {};
    if (k in mc) { rv.copy = mc[k]; countCopy(rv.page.url); return rv; }
    S.copyAsked = S.copyAsked || {};
    if (!S.copyAsked[k]) {
      S.copyAsked[k] = true;
      db.from('model_copies').select('value').eq('cohort_id', S.cohort.id).eq('user_id', who()).eq('slug', k).maybeSingle().then(function (r) {
        mc[k] = r.error || !r.data ? null : r.data.value;
        sendStage();
      });
    }
    return rv;
  }
  // Leaders read each learner's saved copy, like workbook answers (Ben,
  // December 3, 2026): the copies of the model up now, at its version, read
  // again whenever the room's count changes. Opening one only changes what
  // this leader's stage shows; nothing is written.
  function modelCopiesFor(room) {
    var MM = window.ModelModes, m = room && room.page && MM ? MM.modelOf(room.page.url) : null;
    if (!m || !S.teaching || !S.cohort || MM.useOf(room.page) !== 'own') return null;
    var url = room.page.url, key = url + '#' + (room.mcopies || 0);
    if (S.copiesKey !== key && S.copiesBusy !== key) {
      S.copiesBusy = key;
      db.from('model_copies').select('user_id, value, updated_at').eq('cohort_id', S.cohort.id).eq('slug', m.slug).then(function (r) {
        if (S.copiesBusy === key) S.copiesBusy = null;
        S.copiesKey = key;
        S.copiesList = r.error ? [] : MM.copies((r.data || []).filter(function (x) { return x.user_id !== who(); }), function (id) { return S.names[id]; }, url);
        drawCohortRoom();
      });
    }
    var list = S.copiesKey === key ? S.copiesList || [] : [];
    return {
      list: list, peek: S.peek && S.peek.slug === m.slug ? S.peek.user : null,
      open: function (user) {
        var c = list.filter(function (x) { return x.user === user; })[0];
        if (!c) return;
        S.peek = { user: c.user, name: c.name, slug: m.slug, v: m.v, copy: c.copy };
        withStage(sendStage); drawCohortRoom();
      },
      back: function () { S.peek = null; sendStage(); drawCohortRoom(); }
    };
  }
  function countCopy(url) {
    var MM = window.ModelModes, m = MM.modelOf(url), room = S.svc && S.svc.state ? S.svc.state() : null;
    var has = !!(m && S.modelCopies && S.modelCopies[m.slug]), due = MM.countDue(room, url, has, S.copyCounted, Date.now());
    if (!due) { if (has && (!room || room.mcopies == null) && !S.copyWhy) { S.copyWhy = true; console.log('[model] a copy is saved, but the call\'s room is not counting copies now'); } return; }
    S.copyWhy = false;
    S.copyCounted = due;
    console.log('[model] told the call\'s room this copy is saved (' + due.key + ')');
    S.svc.send({ t: 'mcopy' });
  }
  function saveModelCopy(a) {
    var MM = window.ModelModes, m = MM && MM.modelOf(a.url), c = a.copy;
    if (!m || !c || c.slug !== m.slug || c.v !== m.v || !S.cohort || !S.me || JSON.stringify(c).length > MM.MAX) return;
    db.from('model_copies').upsert({ cohort_id: S.cohort.id, user_id: who(), slug: m.slug, v: m.v, session_id: S.session ? S.session.id : null, value: c }, { onConflict: 'cohort_id,user_id,slug' }).then(function (r) {
      if (r.error) return console.log('[model] the copy was not saved: ' + r.error.message);
      (S.modelCopies = S.modelCopies || {})[m.slug] = c;
      countCopy(a.url);
    });
  }
  function cohortView() {
    var part = partNow();
    // A learner trying a classmate's app sees it on their own stage only.
    if (!S.teaching && S.myStage) {
      var mp = part ? { key: part.key, name: part.name, endsAt: null } : null, fu = A.frameable(S.myStage.url);
      return fu ? { mode: 'app', part: mp, who: S.myStage.who, url: fu, note: null } : { mode: 'item', part: mp, who: S.myStage.who, what: S.myStage.url, note: null };
    }
    var scene = null, soon = arriving(part);
    if (part && SL && V && (shared() || part.own)) {
      var s = S.draft && S.draft.key === part.key ? V.draft(part, S.draft.fields) : part;
      scene = SL.stagePreview(V.asRow(s));
      // A part's question the leader closed says so, rather than still asking
      // for answers nobody can give (Ben, 2026-11-18: "Close it" seemed to do
      // nothing, because the stage kept the question and its instructions).
      var planned = s.kind === 'question' || s.kind === 'reflection' ? plannedAsk(s) : null;
      var askedIt = planned ? (S.checks || []).filter(function (k) { return k.prompt === planned.prompt; }) : [];
      if (askedIt.length && !askedIt.some(function (k) { return k.state === 'open'; })) scene.note = 'This question is closed.';
      // A design scene puts the board itself on the main stage (R5): the
      // room's own board in a trio's call, the session's in the main room.
      if (s.kind === 'design') {
        var links = A.boardLinks(S.cohort, S.session, S.room.groupId, (s.config || {}).template, boardPartId(s, S.room.groupId));
        if (links) scene.board = links.stage;
      }
    }
    // A question pinned before its row reaches this panel, or one since closed,
    // has nothing to show, and the stage fell to the part's bare title for a
    // moment between two questions. It follows the part until then.
    var pinned = S.onStage;
    if (pinned && pinned.kind === 'check' && !(S.checks || []).some(function (k) { return k.id === pinned.id && (k.state === 'open' || pinned.results); })) pinned = null;
    return A.stageView({
      // A part's clock is the leader's, in the panel; the stage shows a clock
      // only when the leader starts one (Week 2: "Time is up" sat on the stage
      // through most parts, and the leader told a learner to disregard it).
      part: part ? { key: part.key, name: part.name, endsAt: null } : null,
      // A card outranks the part's own question; only a leader's own pin
      // outranks the card.
      card: pinned ? null : S.card || null,
      answerable: !S.teaching,
      studio: S.studioKey ? { key: S.studioKey, text: S.studioHeld != null ? S.studioHeld : (S.decks || {})[S.studioKey] || (sceneOf(S.studioKey) || {}).slides || '', at: S.studioAt, gh: window.SlidesLib ? window.SlidesLib.ghAll() : {} } : null,
      boardStage: (A.boardLinks(S.cohort, S.session, null, boardTemplate(), boardPartId(partNow(), null)) || {}).stage,
      changingOf: function (k) { return L.changing(k, myAnswer(k), drafts[k.id]); },
      mineOf: function (k) { var x = myAnswer(k), kind = L.kindOf(k); return x ? { choice: x.choice, picks: Array.isArray(x.value) && !onPicture(k) && kind !== 'sort' && kind !== 'weigh' && kind !== 'spend' && kind !== 'tie' ? x.value : undefined, spent: kind === 'spend' ? x.value : undefined, tied: kind === 'tie' ? x.value : undefined, dots: kind === 'dot' ? x.value : undefined, marks: kind === 'mark' ? x.value : undefined, weighed: kind === 'weigh' ? x.value : undefined, sorted: kind === 'sort' ? x.value : undefined, body: x.body } : null; },
      gatheredOf: function (k) { return S.teaching ? (S.answers || []).filter(function (a) { return a.check_id === k.id; }).length : (S.gathered || {})[k.id]; },
      onStage: pinned || (S.card ? null : partCheckPin() || (soon ? { kind: 'check', id: soon.id } : null)), beside: pinned && (pinned.kind === 'answer' || pinned.kind === 'work') ? partCheckPin() || latestCheckPin() : null, checks: soon ? (S.checks || []).filter(function (k) { return k.id !== soon.id; }).concat([soon]) : S.checks, results: S.results, items: S.items, names: S.names, sayLike: S.sayLike || {}, appUrls: appUrls(), appNames: appNames(), audience: V ? V.audienceOf(part) : null,
      welcome: lib.welcome(S.cohort, S.session, S.list && S.list.length ? S.list : S.parts), scene: scene, slides: slidesView(part),
      doc: partDoc(part),
      besideSlides: part && part.own && (part.kind === 'reflection' || (part.kind === 'question' && part.slides)) ? slidesView(part) : null,
      cornerSlides: part && part.own && part.slides ? slidesView(part) : null,
      onStageDetail: S.onStageDetail || null,
      path: window.RosterLib && S.onStage && S.onStage.kind === 'path' ? window.RosterLib.pathView(rosterNow()) : null,
      rooms: S.onStage && S.onStage.kind === 'rooms' ? roomsCards() : null
    });
  }
  // The part's document for the stage. A PDF never draws inside Meet's frames
  // (measured: Chrome's viewer shows a broken page there), so a part whose
  // PDF became slides shows the slides instead.
  function isPdf(url) { return /\.pdf($|[?#])/i.test(url || ''); }
  function partDoc(part) {
    var d = part && part.own && part.config && part.config.show ? part.config.show : null;
    return d && isPdf(d.url) && part.slides ? null : d;
  }
  // A question part's own question is what its stage shows, with the
  // count once the leader shows results (found in the live Meet test:
  // Show everyone the results left the stage on the bare choices).
  function partCheck() {
    var part = partNow();
    if (!part || !part.own) return null;
    if (part.kind === 'question') {
      var pair = rerunPair(part);
      if (pair && pair.first) return pair.again && pair.again.state === 'open' ? pair.again : null;
      var q = plannedAsk(part);
      return q ? (S.checks || []).filter(function (k) { return k.state === 'open' && k.prompt === q.prompt && !k.rerun_of; })[0] || null : null;
    }
    return resultsCheck(part);
  }
  // The question an earlier part asked, for a part that shows its answers
  // (scenes.config.results_of, from Course Builder's poll results).
  function resultsCheck(part) {
    var ref = part && part.config && part.config.results_of;
    var target = ref ? (S.list || []).filter(function (x) { return x.key === ref; })[0] : null;
    var q = target ? plannedAsk(target) : null;
    return q ? (S.checks || []).filter(function (k) { return k.prompt === q.prompt; })[0] || null : null;
  }
  function latestCheckPin() {
    var open = (S.checks || []).filter(function (k) { return k.state === 'open'; });
    return open.length ? { kind: 'check', id: open[0].id } : null;  // newest first, as read
  }
  // Arriving at a question. The show moves first and the question's row is
  // written a moment later, so for that moment there is nothing to answer and
  // the stage drew the part's plain slide, or "This question is closed" on the
  // way back, before the question itself (Ben, November 24, 2026: "It
  // shouldn't show a slide briefly before going to the next slide"). Until the
  // row is there, the stage draws the question from the plan.
  var ARRIVING = 3000;
  function arriving(part) {
    var key = part ? part.key : null;
    if (S.arriveKey !== key) {
      // A panel opened partway through has already arrived.
      S.arriveAt = S.arriveKey === undefined ? 0 : Date.now();
      S.arriveKey = key;
      if (part && (part.kind === 'question' || part.kind === 'reflection')) setTimeout(sendStage, ARRIVING + 50);
    }
    if (!part || !part.own || !S.arriveAt || Date.now() - S.arriveAt > ARRIVING) return null;
    var q = part.kind === 'question' || part.kind === 'reflection' ? plannedAsk(part) : null;
    if (!q) return null;
    var pair = rerunPair(part), first = pair && pair.first;
    var was = (S.checks || []).filter(function (k) { return first ? k.rerun_of === first.id : k.prompt === q.prompt && !k.rerun_of; })[0];
    if (was && was.state === 'open') { S.arriveAt = 0; return null; }
    if (was && part.kind === 'reflection') return null;
    var tally = part.config && part.config.show_tally === true;
    return Object.assign({ choices: null, points: null }, q, was || {}, { id: was ? was.id : 'arriving', state: 'open', show_tally: was ? was.show_tally : tally, rerun_of: first ? first.id : null });
  }
  // A choice pressed in that moment is kept, and sent once its question opens.
  function sendHeld() {
    var h = S.heldAnswer, part = partNow(), k = h && part && part.key === h.key ? partCheck() : null;
    if (!h) return;
    if (Date.now() - h.at > 5000 || !part || part.key !== h.key) { S.heldAnswer = null; return; }
    if (k) { S.heldAnswer = null; stageAct(Object.assign({}, h.act, { id: k.id })); }
  }
  function partCheckPin() {
    var part = partNow(), k = partCheck();
    if (!k) return null;
    return part.kind === 'question' ? { kind: 'check', id: k.id } : { kind: 'check', id: k.id, results: true };
  }
  // ------------------------------------------------------------------
  // Showing people around (CoachLib, coach.js): a short tour the first time
  // this panel opens, then a one-line hint the first time something new
  // appears. The panel decides; its stage draws only what it is told.
  // ------------------------------------------------------------------
  var CL = window.CoachLib, CO = window.Coach;
  var C = { steps: null, i: 0, later: null, hint: null, role: null, tourKey: null };
  var coachStore = (function () { try { return window.localStorage; } catch (e) { return null; } })();
  function coachTarget(name, exists) {
    var F = S.frame;
    if (!F) return null;
    var n = null;
    if (name.indexOf('tab:') === 0) n = F.tab(name.slice(4));
    else if (name === 'next' || name === 'openstage') n = F.nextButton();
    else if (name === 'stageline') n = F.stageLine();
    else if (name === 'asks') n = S.mineAsk || null;
    else if (name === 'yourapp') n = S.mineApp && S.mineApp.children.length ? S.appSection : null;
    else if (name === 'room') n = root.querySelector('[data-sig-where] .ctl-primary');
    else if (name === 'show') n = showMineButton();
    // Something in a tab that is not open: point at its tab instead.
    if (n && !exists && CO && !CO.visible(n)) {
      var pane = n.closest && n.closest('[data-pane]');
      n = pane ? F.tab(pane.getAttribute('data-pane')) : null;
    }
    return n;
  }
  function showMineButton() {
    return S.mineApp ? Array.prototype.filter.call(S.mineApp.querySelectorAll('button'), function (b) { return (b.textContent || '') === W().workGo; })[0] || null : null;
  }
  function toStage(step) {
    if (!stageThere() || !CL) return;
    stageSend(CL.message(step));
  }
  function coachDraw(step, n, of, label) {
    if (!CO) return;
    var info = { target: step.target, text: step.text, n: n, of: of, label: label };
    if (step.where === 'stage' && S.stageOn) { CO.hide(); toStage(info); return; }
    toStage(null);
    CO.show({ target: coachTarget(step.target), text: step.text, n: n, of: of, label: label, onNext: coachNext, onClose: coachClose });
  }
  // Escape in the panel closes a step even when the stage is drawing it.
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && (C.steps || C.hint) && !(CO && CO.showing())) coachClose();
  });
  function coachBegin(force) {
    if (!CL || !CO || !S.frame || standalone) return;
    C.role = S.teaching ? 'leader' : 'learner';
    S.frame.onHelp(function () { coachTour(true); });
    if (!force && coachStore && CL.seen(coachStore, 'tour:' + C.role)) return;
    // A learner's tour starts with the stage, so it waits a little for one.
    // It starts once the panel is showing, and a learner's waits a little for a stage.
    var waited = 0;
    (function go() {
      var shown = CO.visible(S.frame.el);
      if ((!shown || (!S.teaching && !S.stageOn)) && waited < 10) { waited += 1; return setTimeout(go, 1000); }
      if (!shown) return;
      coachTour(false);
    })();
  }
  function coachTour(force) {
    if (!CL || (!force && coachStore && CL.seen(coachStore, 'tour:' + C.role))) return;
    coachEndHint(false);
    var t = CL.tour(C.role, S.stageOn);
    // A panel step whose place is not on this panel (no app in this cohort) is left out.
    // Whether a place exists, not whether it is drawn yet: the panel can still
    // be hidden when this runs (found November 12, 2026: a leader's tour lost
    // every step and was marked seen before the panel showed).
    C.steps = t.now.filter(function (st) { return st.where !== 'panel' || !!coachTarget(st.target, true); }); C.later = force ? null : (t.later.length ? t.later : null); C.i = 0; C.tourKey = 'tour:' + C.role;
    if (!C.steps.length) return coachFinish();
    coachStep();
  }
  function coachStep() {
    var st = C.steps[C.i];
    if (st.where === 'panel' && st.target.indexOf('tab:') === 0 && S.frame) S.frame.show(st.target.slice(4));
    // Words that match the button as it reads right now.
    var nb = st.closed && S.frame && S.frame.nextButton();
    if (nb && /main stage/i.test(nb.textContent || '')) st = Object.assign({}, st, { text: st.closed });
    // No app yet: the step says what to do first.
    if (st.noapp && S.mineApp && S.mineApp.querySelector('input')) st = Object.assign({}, st, { text: st.noapp });
    coachDraw(st, C.i + 1, C.steps.length, C.i + 1 < C.steps.length ? 'Next' : 'Got it');
  }
  function coachNext() {
    if (C.steps) { C.i += 1; if (C.i < C.steps.length) return coachStep(); return coachFinish(); }
    coachEndHint(true);
  }
  function coachClose() { if (C.steps) return coachFinish(); coachEndHint(true); }
  function coachFinish() {
    if (coachStore && C.tourKey) CL.mark(coachStore, C.tourKey);
    C.steps = null; C.tourKey = null;
    if (CO) CO.hide();
    toStage(null);
    if (S.frame) S.frame.show('now');
    coachCheck(S.session ? currentView() : null);
  }
  function coachEndHint(seenIt) {
    if (!C.hint) return;
    if (seenIt && coachStore) CL.mark(coachStore, 'hint:' + C.hint);
    C.hint = null;
    if (CO) CO.hide();
    toStage(null);
  }
  function coachCheck(view) {
    if (!CL || !CO || !S.frame || C.steps || standalone) return;
    // The stage's half of a learner's tour, once their stage opens.
    if (C.later && S.stageOn) {
      var later = C.later; C.later = null;
      C.steps = later; C.i = 0; C.tourKey = 'tour:' + C.role + ':stage';
      return coachStep();
    }
    var next = S.frame.nextButton();
    var key = CL.due({
      teaching: S.teaching, view: view, stageOn: S.stageOn,
      openStage: !!(next && /main stage/i.test(next.textContent || '')),
      roomJoin: !!(CO.visible(root.querySelector('[data-sig-where] .ctl-primary'))),
      showMine: !!showMineButton()
    }, coachStore);
    // What a hint pointed at is gone: it has done its work.
    if (C.hint && key !== C.hint) coachEndHint(true);
    if (key && key !== C.hint) { C.hint = key; coachDraw(Object.assign({ key: key }, CL.HINTS[key]), 0, 0, 'Got it'); }
  }

  function sendStage() {
    drawWelcomeToggle();
    var view = S.session ? currentView() : null;
    drawStageLine(view);
    coachCheck(view);
    drawPanelStage();
    if (!stageThere() || !S.session) return;
    if (view && view.mode === 'studio' && view.studio) deckPictures(sceneOf(view.studio.key), view.studio.text);
    var pics = window.SlidesLib && view ? window.SlidesLib.picsFor(JSON.stringify(view)) : null;
    // The room-open notice only while the rooms' clock runs: a call back by
    // the clock running out sends no together signal, and the notice stayed
    // on learners' stages (real call, December 4, 2026).
    var BL = window.BreakoutsLib, roomsOpen = !!(BL && S.signals && BL.roomsOpen(S.signals.state(), Date.now()));
    // One answer, a room, or pre-class work put up goes out with its own
    // words, never the part's title first (Pick for discussion, rule 3).
    if (A.stageWaits(S.onStage, S.onStageDetailFor)) return;
    stageSend(A.stageMessage(view, !!S.recording, !S.teaching, S.svc ? S.svc.stance() : null, !S.teaching && !(S.room && S.room.groupId) && roomsOpen && !!S.stageOn, pics));
  }
  // The stage in the panel (Ben, November 18, 2026: the activity should "flow
  // from one person to another without having to leave a massive main stage
  // slide on the screen"). With no main stage open, the same stage page runs
  // small at the top of the panel, fed by the same messages through the
  // browser instead of Meet, so Meet's window stays the people's and any
  // screen share's, and everyone still sees and answers the part.
  function stageThere() { return !!((S.stageOn && side) || (S.mini && S.mini.ready)); }
  function stageSend(payload) {
    if (S.stageOn && side) { try { Promise.resolve(side.notifyMainStage(payload)).catch(function () {}); } catch (e) {} }
    if (S.mini && S.mini.ready && S.mini.frame.contentWindow) { try { S.mini.frame.contentWindow.postMessage({ hsStage: payload }, location.origin); } catch (e) {} }
  }
  function drawPanelStage() {
    if (standalone || !S.frame || !S.session) return;
    var want = !S.stageOn && !(S.room && S.room.groupId);
    if (!S.mini && want) {
      var box = el('section', 'p2-mini-stage'), f = document.createElement('iframe');
      box.setAttribute('aria-label', 'What is on the stage');
      f.title = 'What is on the stage';
      f.src = location.origin + '/addon/stage/?inpanel=1' + (ZOOM ? '&zoom=1' : '');
      f.setAttribute('allow', 'clipboard-read; clipboard-write; autoplay; encrypted-media; picture-in-picture');
      box.appendChild(f);
      var pane = S.frame.pane('now');
      // A leader's card comes first (what to say, this part, the room); their
      // own stage, when no main stage is open, sits under it.
      // A leader's own stage is one press away, in What everyone sees (One
      // card, one button); a learner's leads their panel.
      // In Zoom it is this copy's stage, laid out large beside the panel when
      // the copy is wide (site.css, .zoom-stage).
      if (ZOOM) { box.classList.add('zoom-stage'); document.body.insertBefore(box, document.body.firstChild); }
      else if (S.pc) S.frame.seeBox().appendChild(box);
      else if (pane) pane.insertBefore(box, pane.firstChild);
      S.mini = { box: box, frame: f, ready: false };
      drawVideoBits();
    }
    if (S.mini) S.mini.box.hidden = !want;
  }
  window.addEventListener('message', function (e) {
    if (!S.mini || e.source !== S.mini.frame.contentWindow || e.origin !== location.origin || !e.data || e.data.hsPanel == null) return;
    onFrame({ payload: e.data.hsPanel }, true);
  });
  // Something a leader put up over the part's own plan: a pin, a card, a
  // website or Propose and vote. Clear takes it down; the part's own slide
  // or question comes back. Nothing here ends Meet's activity (Week 2: Close
  // the main stage ended it twice and closed every learner's panel).
  function stageExtra() {
    return !!(S.onStage || S.card || (S.svc && S.svc.showing && S.svc.showing()));
  }
  function clearStage() {
    if (S.card && S.signals && S.signals.clearKind) S.signals.clearKind('card');
    setPin(null);
  }
  // Each app's own name, for the card a link for everyone's own tab gets.
  function appNames() {
    var m = {};
    (S.people || []).forEach(function (p) { if (p.app_url && p.app_name) m[p.app_url] = p.app_name; });
    return m;
  }
  // What is on the stage, to open in a tab of one's own, for everyone
  // (Week 4: the stage's Open in a new tab was not visible to a learner).
  function openOf(v) {
    if (!v) return null;
    if (v.mode === 'tab') return { label: 'Open it', href: v.url, tonal: true };
    if (v.mode === 'app' && !(window.ScreenShare && window.ScreenShare.idOf(v.url))) return { label: 'Open in a new tab', href: v.url };
    return null;
  }
  function drawStageLine(view) {
    if (S.teaching && S.tiles) drawTiles();
    if (!S.frame || !S.frame.stage) return;
    var open = openOf(view);
    if (!S.teaching || standalone) return S.frame.stage(open ? { what: A.stageSays(view, true), full: A.stageSays(view), action: null, open: open } : null);
    // A few words that fit, the full words as the tooltip (Controls in the
    // panel, rule 20: "The question “(te…" was cut in the real call).
    var info = view && view.mode === 'slides' ? slideInfo() : null, says = A.stageSays(view, true);
    var slide = info ? { at: info.at, count: info.count } : null;
    if (!S.stageOn && S.panelsOnly) return S.frame.stage({ what: PK.stageWords({ panels: true, says: says, slide: slide }), full: A.stageSays(view), action: stageExtra() ? { label: 'Clear', go: clearStage } : null, open: open });
    // Before the session, Before you start's Main stage row opens it; the
    // line does not offer it twice.
    if (!S.stageOn) return S.frame.stage({ what: PK.stageWords({ closed: true }), action: S.pc && !begun(partNow()) ? null : { label: 'Open', go: function () { $('[data-open-stage]').click(); } } });
    S.frame.stage({ what: PK.stageWords({ says: says, slide: slide }), full: A.stageSays(view), action: stageExtra() ? { label: 'Clear', go: clearStage } : null, open: open });
  }
  // Start the session: the first part, with its clock running.
  $('[data-start-session]').addEventListener('click', function () {
    var first = (S.list || S.parts || [])[0];
    if (!first) return;
    if (shared()) S.run.go(first.key).then(function () { return S.run.clock(true); });
    else { S.chosenPart = first.key; drawPart(true); }
  });
  // Everyone's panel, and no main stage (Ben, November 18, 2026: the activity
  // should "flow from one person to another without having to leave a massive
  // main stage slide on the screen"). Meet then gives the call's own tiles and
  // any screen share the whole window, and the session runs in each panel.
  $('[data-open-panels]').addEventListener('click', function () {
    var status = $('[data-stage-status]');
    status.textContent = 'Opening everyone’s panel…';
    Promise.resolve().then(function () { return side.startActivity({ sidePanelUrl: location.origin + '/addon/' }); }).then(function () {
      S.panelsOnly = true; S.stageOn = false; stageButtons(false);
      $('[data-open-panels]').hidden = true; $('[data-close-stage]').hidden = true;
      status.textContent = 'Everyone’s panel is open, with no main stage. Ask everyone to press Join activity.';
      console.log('[addon] panels only: startActivity(side panel only) resolved');
    }, function (err) {
      status.textContent = 'Meet would not open the panels: ' + (err && (err.message || err.name) || 'no reason given');
      console.log('[addon] panels only failed: ' + (err && (err.message || err.name) || err));
    });
  });
  $('[data-open-stage]').addEventListener('click', function () {
    var status = $('[data-stage-status]');
    status.textContent = 'Opening the main stage…';
    // Both addresses: Meet opens for someone joining only the frames named
    // here, and a stage with no panel beside it has nothing to show (found
    // in Week 1: learners got a stage that never left its welcome line, and
    // had to open the panel by hand).
    Promise.resolve(side.startActivity({ mainStageUrl: location.origin + '/addon/stage/', sidePanelUrl: location.origin + '/addon/' })).then(function () {
      // In Zoom, Collaborate brings everyone's copy in, and each copy holds its
      // own stage beside its panel: there is no main stage to message.
      if (ZOOM) { S.panelsOnly = true; S.stageOn = false; stageButtons(false); status.textContent = 'Zoom brought everyone in. Each person sees the stage beside their panel.'; drawPanelStage(); return; }
      S.stageOn = true;
      stageButtons(true);
      status.textContent = 'The main stage is open. Ask everyone to press the activity icon at the top right of Meet, then Join activity.';
    }, function (err) {
      status.textContent = A.stageError(err);
    });
  });

  // Close the main stage so someone can share their screen (Ben, Week 3
  // debrief, November 18, 2026). Measured in a real call that day: Meet keeps
  // the stage for as long as the activity runs; a second startActivity during
  // it is refused ("Operation cannot be performed while an activity is
  // ongoing"), pinning a tile for everyone leaves the stage as it is, and the
  // SDK has no call that closes only the stage. Ending the activity closes it,
  // and everyone's panel with it; when the stage opens again, Meet shows each
  // person a Join activity card where their panel was, and one press brings
  // back the stage and the panel. So this asks first, in place, and says so.
  $('[data-close-stage]').addEventListener('click', function () {
    var status = $('[data-stage-status]'), btn = this;
    if (!btn.getAttribute('data-sure')) {
      btn.setAttribute('data-sure', '1');
      PC.relabel(btn, 'Close it for everyone', { variant: 'danger', icon: 'x' });
      status.textContent = ZOOM ? 'Everyone leaves the session in Human Shaped; Zoom keeps the meeting going.' : 'Human Shaped closes for everyone, and a screen share gets the whole window. Afterward everyone presses Join activity.';
      clearTimeout(S.closeSureTimer);
      S.closeSureTimer = setTimeout(function () { btn.removeAttribute('data-sure'); PC.relabel(btn, 'Close the main stage', { variant: 'outline' }); status.textContent = ''; }, 15000);
      return;
    }
    clearTimeout(S.closeSureTimer);
    btn.removeAttribute('data-sure'); PC.relabel(btn, 'Close the main stage', { variant: 'outline' });
    status.textContent = 'Closing the main stage…';
    Promise.resolve().then(function () { return side.endActivity(); }).then(function () {
      S.stageOn = false; stageButtons(false);
      status.textContent = ZOOM ? 'Everyone is out of the session. Open the stage to bring them back.' : 'The main stage is closed. To bring it back, open Human Shaped from Meeting tools.';
    }, function (err) {
      status.textContent = ZOOM ? 'Zoom would not end it: ' + (err && (err.message || err.name) || 'no reason given') + '. Stop collaboration, at the top of Zoom, does the same.' : 'Meet would not close it: ' + (err && (err.message || err.name) || 'no reason given') + '. Meet’s own End activity, at the top right, does the same.';
    });
  });
  // The panel ends Meet's activity only from Close the main stage, which asks
  // first (Week 2, November 11: a Close that ended it unasked cost learners
  // their panels for up to 25 minutes).
  function stageButtons(open) {
    if (!S.teaching || standalone) return;
    $('[data-open-stage]').hidden = !!open || !!S.panelsOnly;
    $('[data-open-panels]').hidden = !!open || !!S.panelsOnly;
    $('[data-close-stage]').hidden = !open;
    sendStage();
  }
  // ------------------------------------------------------------------
  // Hearing about changes (as on /live/)
  // ------------------------------------------------------------------

  function nudge() { clearTimeout(nudgeTimer); nudgeTimer = setTimeout(refreshLive, 300); }
  function poll(on) {
    if (on && !poller) poller = setInterval(refreshLive, POLL);
    if (!on && poller) { clearInterval(poller); poller = null; }
    $('[data-sync]').textContent = on ? 'This panel checks for changes every fifteen seconds.' : '';
  }
  function listen() {
    if (channel || !db.channel) return poll(true);
    var f = 'cohort_id=eq.' + S.cohort.id;
    channel = db.channel('addon:' + S.cohort.id);
    ['live_queue', 'live_checks', 'live_answers', 'live_requests'].forEach(function (t) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table: t, filter: f }, nudge);
    });
    // Realtime cannot filter a delete (it carries only the row's id), so a
    // learner's Take it back never matched the cohort filter and the
    // leader's card kept "Ready to show" (H5, real call, December 9, 2026).
    // Deletes are heard unfiltered and refresh only for a row shown here.
    var shown = { live_queue: function () { return S.items; }, live_requests: function () { return S.requests; } };
    Object.keys(shown).forEach(function (t) {
      channel.on('postgres_changes', { event: 'DELETE', schema: 'public', table: t }, function (e) {
        var id = e && e.old && e.old.id;
        if (id && (shown[t]() || []).some(function (r) { return r.id === id; })) nudge();
      });
    });
    poll(true);
    channel.subscribe(function (status) {
      if (status === 'SUBSCRIBED') { poll(false); refreshLive(); }
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') poll(true);
    });
  }

  // ------------------------------------------------------------------
  // Opening
  // ------------------------------------------------------------------

  function offerOneTap() {
    if (!window.HSGoogle || !GL) return;
    window.HSGoogle.mount({
      db: db, prompt: true,
      onSession: function (s) { if (s) proceed(s); },
      onError: function (e) { console.log('[addon] one tap: ' + (e && e.message ? e.message : e)); }
    });
  }
  function asGuest() {
    return db.auth.signInAnonymously().then(function (r) {
      if (r.error || !r.data || !r.data.session) { console.log('[addon] guest: ' + (r.error ? r.error.message : 'no session')); return signedOut(); }
      proceed(r.data.session);
      return true;
    }, function () { signedOut(); });
  }
  $('[data-as-guest]').addEventListener('click', function () {
    if (openCode) return show('open');
    if (S.me) return show('ready');
    try { localStorage.removeItem(OUT); } catch (e) {}
    show('loading');
    asGuest();
  });
  // What a stage says to this panel: the main stage through Meet, or the
  // stage in the panel through the browser.
  function onFrame(m, inPanel) {
    if (m && opened && opened.frame(m.payload)) return;
    // A stage of the other kind, left from the session before a switch, asks
    // who it is: send it to the stage this call runs now (RoomLib 'go').
    var RL = window.RoomLib;
    if (m && !inPanel && side && RL) {
      var rf = !openCode ? RL.readFrame(m.payload) : null;
      var wrong = openCode ? A.isHello(m.payload) && '/addon/stage/?room=' + openCode : rf && rf.k === 'hello' && '/addon/stage/';
      if (wrong) { try { Promise.resolve(side.notifyMainStage(RL.frameMessage('go', { url: wrong }))).catch(function () {}); } catch (e) {} return; }
    }
    if (m && A.isHello(m.payload)) {
      if (inPanel) { S.mini.ready = true; }
      else { S.stageOn = true; stageButtons(true); drawRoomStage(); }
      sendStage(); S.codeStageSent = null; drawCode();
    }
    var did = m && A.readAct(m.payload);
    if (did) stageAct(did);
    var key = m && A.readKey(m.payload);
    if (key && S.classChannel) S.classChannel.press(key);
  }
  function open() {
    show('loading');
    if (!ZOOM && !cfg.cloudProjectNumber) return fail('This add-on is not set up yet: it needs its Google Cloud project number in assets/addon-config.js.');
    (ZOOM ? withTimeout(window.HSZoomSide.create(), 15000) : withTimeout(window.meet.addon.createAddonSession({ cloudProjectNumber: String(cfg.cloudProjectNumber) }), 10000).then(function (session) {
      return session.createSidePanelClient();
    })).then(function (client) {
      side = client;
      // In Zoom, Collaborate already opens everyone's panel with its stage.
      // (hidden in Zoom by site.css, html.in-zoom [data-open-panels]; kept in
      // the page because the panel sets its hidden state in several places)
      // A copy that loads while Collaborate runs (the leader's tab, the
      // sidecar) has everyone in already: its Main stage row reads On.
      if (ZOOM) {
        var zoomStage = function () {
          var on = !!(window.HSZoomSide && window.HSZoomSide.collaborating());
          if (on === !!S.panelsOnly) return;
          S.panelsOnly = on;
          try { if (S.session) { drawRunInfo(); drawPanelStage(); } } catch (e) {}
        };
        window.addEventListener('hs-zoom-stage', zoomStage);
        zoomStage();
      }
      side.on('frameToFrameMessage', function (m) { onFrame(m, false); });
      return signIn().then(function (s) {
        if (s) return proceed(s);
        return strangerCall().then(function (code) {
          if (code) { openRoom(code); if (!ZOOM) offerOneTap(); return; }
          return cohortGuest();
        });
      });
    }, function (err) {
      // In Zoom this is a failure of Zoom's side, not "open it in Meet".
      if (ZOOM) { console.log('[addon] zoom setup failed: ' + (err && (err.message || err))); return fail('Zoom did not let the panel start: ' + ((err && err.message) || 'no reason given') + '.'); }
      show('outside');
    });
  }
  // Before anyone signs in or becomes a guest: is this a cohort's call? If the
  // answer does not come, the panel carries on as it would for a cohort.
  function strangerCall() {
    return Promise.resolve().then(function () { return side.getMeetingInfo(); }).then(function (m) {
      var code = A.meetingCode(m && m.meetingCode);
      if (!code) return null;
      return db.rpc('is_cohort_call', { code: code }).then(function (r) { return !r.error && r.data === false ? code : null; });
    }).catch(function () { return null; });
  }
  function cohortGuest() {
        if (signedOutOnPurpose()) return signedOut();
        // No sign-in here: come in as a guest, with no screen in the way.
        // One Tap rides on top, as Google's listing rule asks, and closes.
        return asGuest().then(function (came) { if (came) offerOneTap(); });
  }
  $('[data-reload]').addEventListener('click', function () { if (S.me) start({ user: S.me }); else if (standalone) openStandalone(); else open(); });
  // Outside Meet there is no main stage to open, and the sign-in is this
  // site's own.
  function openStandalone() {
    show('loading');
    return sessionOf(db).then(function (s) { if (s) proceed(s); else signedOut(); });
  }
  if (standalone) openStandalone(); else open();
})();
