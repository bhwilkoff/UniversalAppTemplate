// The leader's button for their cohort's calendar: their browser asks
// Google for a short-lived token, makes or updates every session's event
// on their own calendar, and lets the token go (CalendarLib does the work).
//   LeaderCalendar.mount(box, { db, cohort, me, after })
(function () {
  var L = window.CalendarLib;
  // Calendar for the events, Meet for the calls they carry (both verified December 8, 2026).
  var SCOPE = 'https://www.googleapis.com/auth/calendar.events.owned https://www.googleapis.com/auth/meetings.space.created';
  var gis = null;
  var review = /[?&]review=calendar\b/.test(location.search);

  function loadGoogle() {
    if (window.google && window.google.accounts && window.google.accounts.oauth2) return Promise.resolve(window.google.accounts.oauth2);
    if (gis) return gis;
    gis = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
      s.onload = function () { window.google && window.google.accounts ? resolve(window.google.accounts.oauth2) : reject(new Error('Google did not load')); };
      s.onerror = function () { gis = null; reject(new Error('Google could not be reached')); };
      document.head.appendChild(s);
    });
    return gis;
  }
  function connect() {
    if (!window.HUB || !window.HUB.googleClientId) return Promise.reject(new Error('Google is not set up on this site'));
    return loadGoogle().then(function (oauth) {
      return new Promise(function (resolve, reject) {
        oauth.initTokenClient({
          client_id: window.HUB.googleClientId, scope: SCOPE,
          // Reviewers' route (/cohort/?review=calendar): Google's permission screen every time.
          prompt: review ? 'consent' : '',
          callback: function (r) { r && r.access_token ? resolve(r.access_token) : reject(new Error(r && r.error ? 'Google said ' + r.error.replace(/_/g, ' ') : 'Google did not answer')); },
          error_callback: function (e) { reject(new Error(e && e.type === 'popup_closed' ? 'the Google window was closed first' : 'Google could not be reached')); }
        }).requestAccessToken();
      });
    });
  }

  function mount(box, o) {
    var c = o.cohort;
    box.replaceChildren();
    box.hidden = true;
    if (c.calendar_by !== 'leader' || c.status === 'draft') return;
    if (c.calendar_owner && c.calendar_owner !== o.me) return;
    o.db.rpc('my_calendar_work', { c: c.id }).then(function (r) {
      var rows = (r.data || []).map(function (s) { return Object.assign({ schedule: c.schedule }, s); });
      // A session on your own goes on the calendar without a call.
      return o.db.from('sessions').select('id, mode').eq('cohort_id', c.id).then(function (m) {
        var own = {};
        (m.data || []).forEach(function (x) { if (x.mode === 'own') own[x.id] = true; });
        rows.forEach(function (s) { if (own[s.session_id]) s.mode = 'own'; });
        return { rows: rows, error: r.error };
      });
    }).then(function (got) {
      var r = { error: got.error }, rows = got.rows;
      var head = document.createElement('h2'); head.textContent = 'Calendar';
      var said = document.createElement('p'); said.className = 'small'; said.setAttribute('role', 'status');
      box.append(head);
      box.hidden = false;
      if (r.error) { said.textContent = 'The calendar could not be read: ' + r.error.message; box.append(said); return; }
      if (!rows.length) { said.textContent = 'Every session is on your calendar, and everyone is invited.'; box.append(said); return; }
      var first = !c.calendar_owner;
      var go = document.createElement('button');
      go.type = 'button'; go.className = 'btn-primary'; go.setAttribute('data-calendar-go', '');
      go.textContent = first ? 'Send calendar invitations' : 'Update calendar invitations';
      box.append(go, said);
      go.addEventListener('click', function () {
        go.disabled = true; said.textContent = 'Connecting your Google Calendar…';
        connect().then(function (token) {
          return L.sync({ rows: rows, token: token, fetch: window.fetch.bind(window), makeCalls: true,
            progress: function (i, n) { said.textContent = 'Session ' + i + ' of ' + n + '…'; },
            done: function (s, x) {
              return o.db.rpc('my_calendar_done', { s: s.session_id, event_id: x.event_id || null, meet_url: x.meet_url || null, synced: s.want, problem: x.problem || null, cancelled: !!x.cancelled });
            } });
        }).then(function (t) {
          if (t.failed) { go.disabled = false; said.textContent = t.failed + ' could not be added, so press again to retry.'; return; }
          if (o.after) o.after();
        }, function (e) { go.disabled = false; said.textContent = 'Not sent: ' + (e && e.message ? e.message : 'no details') + '.'; });
      });
    });
  }

  // One session's event, made or updated at once, for the leader who just
  // chose its time (a session's poll). Nothing happens unless this leader's
  // calendar is the cohort's, and an invitation already current is skipped.
  function syncSession(db, c, me, sessionId) {
    if (c.calendar_by !== 'leader' || c.status === 'draft' || (c.calendar_owner && c.calendar_owner !== me)) return Promise.resolve({ skipped: true });
    return db.rpc('my_calendar_work', { c: c.id }).then(function (r) {
      if (r.error) throw r.error;
      var rows = (r.data || []).filter(function (s) { return s.session_id === sessionId; }).map(function (s) { return Object.assign({ schedule: c.schedule }, s); });
      if (!rows.length) return { done: 0, failed: 0 };
      return db.from('sessions').select('mode').eq('id', sessionId).maybeSingle().then(function (m) {
        if (m.data && m.data.mode === 'own') rows[0].mode = 'own';
        return connect();
      }).then(function (token) {
        return L.sync({ rows: rows, token: token, fetch: window.fetch.bind(window), makeCalls: true,
          done: function (s, x) {
            return db.rpc('my_calendar_done', { s: s.session_id, event_id: x.event_id || null, meet_url: x.meet_url || null, synced: s.want, problem: x.problem || null, cancelled: !!x.cancelled });
          } });
      });
    });
  }
  window.LeaderCalendar = { mount: mount, syncSession: syncSession };
})();
