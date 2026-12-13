// A host's sessions kept as files in their own Google Drive (Ben, November
// 28, 2026: "I approve keeping a non-cohort host's sessions in their own
// Google Drive. That aligns with the idea of all learners getting keep their
// own data too."). Only Drive's drive.file permission: the site reaches the
// files it made and nothing else. Each session is one JSON file in a "Human
// Shaped sessions" folder the person can open, move, share, or delete in
// Drive like any file; nothing is kept on humanshaped.org.
//
//   MyDrive.connect(email | { hint, install }) -> Promise<token>   (from a click)
//   MyDrive.list(token)               -> Promise<[{ id, name, modifiedTime }]>
//   MyDrive.put(token, session, id?, folderId?) -> Promise<id>  (a new file, or replaces that file blind)
//   MyDrive.save(token, fileId, mine, opts) -> Promise<{ revision, md5, file }>
//     the one save every writer of an existing file uses: read, merge, write,
//     check afterward (PLAN-DESIGN.md, The file). opts: knownRevision, base,
//     merge(theirs, info) -> the file to write, keep, media.
//   MyDrive.open(token, id)           -> Promise<session>
//   MyDrive.kept(token, id)           -> Promise<number of revisions kept forever>
//   MyDrive.copy(token, id, name?)    -> Promise<{ id, name }>
//   MyDrive.title(file)               -> the file's name without its extension
//
// A session file is its own kind of file in Drive (Ben, December 2, 2026:
// "a brand new content type inside of Google Drive"): TYPE, named
// "<title>.humanshaped". Files saved before then are application/json and
// become the new type the next time they are saved. `install` adds Drive's
// drive.install permission, which puts Human Shaped in Drive's New and Open
// with menus (research/drive-content-type/PLAN.md).
//   MyDrive.session(title, talk)      -> a session in the file's own shape
//   MyDrive.space(token, body)        -> Promise<Meet space>   (breakout rooms' fresh calls)
//   MyDrive.prepare()                 -> loads Google's sign-in early, so a later click opens its window at once
//   MyDrive.held({ meet: true })      -> the kept token, or null; never asks
//   MyDrive.borrow(opt) / adopt(store, opt) -> the site's shared token in the Meet panel, or null
//   MyDrive.shareable(t) / borrowable(t, opt, now) -> what may be shared; whether it serves
//   MyDrive.callOf(session) / callWhere(call, code, now) / callFirst(files, calls, code) -> the session's own call in the list
//   MyDrive.nextStart(call, now)      -> the next session's start in a series, or the call's start
//   MyDrive.endCall(token, code)      -> Promise<{ ended, already }>  (a room call this app made)
//   MyDrive.meetGet(token, url)       -> Promise<body>  (Meet's records of a call this app made; error.status)
(function (root) {
  var SCOPE = 'https://www.googleapis.com/auth/drive.file';
  // Making a Meet call for Run in Meet (research-run-in-meet.md): asked for
  // only when that is used, and kept with the Drive grant (include_granted_scopes).
  var MEET = 'https://www.googleapis.com/auth/meetings.space.created';
  // The session's calendar event (Create a calendar event on /plan/): asked
  // for only when that is used; the event's own Meet call becomes the session's.
  var CAL = 'https://www.googleapis.com/auth/calendar.events.owned';
  function scopes(opt) { return [SCOPE].concat(opt.install ? [INSTALL] : [], opt.meet ? [MEET] : [], opt.calendar ? [CAL] : []).join(' '); }
  function grants(scope) { scope = String(scope || ''); return { install: scope.indexOf(INSTALL) >= 0, meet: scope.indexOf(MEET) >= 0, calendar: scope.indexOf(CAL) >= 0 }; }
  var API = 'https://www.googleapis.com/drive/v3';
  var UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
  var INSTALL = 'https://www.googleapis.com/auth/drive.install';
  var KIND = 'human-shaped-session';
  var TYPE = 'application/vnd.humanshaped.session+json', EXT = '.humanshaped';
  var gis = null, held = null;

  function loadGoogle() {
    if (root.google && root.google.accounts && root.google.accounts.oauth2) return Promise.resolve(root.google.accounts.oauth2);
    if (gis) return gis;
    gis = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
      s.onload = function () { root.google && root.google.accounts ? resolve(root.google.accounts.oauth2) : reject(new Error('Google did not load')); };
      s.onerror = function () { gis = null; reject(new Error('Google could not be reached')); };
      document.head.appendChild(s);
    });
    return gis;
  }

  // A token is kept for this tab only (sessionStorage), so a reload or a
  // return from Google's page does not ask again within the hour.
  var STORE = 'hs-drive-token', NONCE = 'hs-drive-nonce', HINT = 'hs-drive-hint';
  // On the site's own top-level pages it is also shared, until it expires,
  // with the Meet add-on's panel, which borrows humanshaped.org's storage
  // (PLAN-DESIGN.md, The file; ADDON-DESIGN.md, Drive in the panel).
  var SHARED = 'hs-drive-shared', BORROW_MS = 5 * 60000;
  // Only these permissions: a token with any other is never shared.
  var SHAREABLE = ['https://www.googleapis.com/auth/drive.file',
    'https://www.googleapis.com/auth/drive.install',
    'https://www.googleapis.com/auth/meetings.space.created',
    'https://www.googleapis.com/auth/calendar.events.owned',
    // Google's basic identity, bundled from Google sign-in (same client); it
    // reaches no files (Ben, December 9, 2026: allow them).
    'openid', 'email', 'profile', 'https://www.googleapis.com/auth/userinfo.email', 'https://www.googleapis.com/auth/userinfo.profile'];
  var lent = null;
  function framed() { try { return root.top !== root; } catch (e) { return true; } }
  function record(token, expiresIn, scope, hint) {
    var ms = (+expiresIn || 3600) * 1000;
    var t = Object.assign({ token: token, expires: Date.now() + ms }, grants(scope));
    t.scope = String(scope || '');
    if (hint) t.hint = String(hint);
    return t;
  }
  // What may be shared: the token, its expiry, grants, and account hint,
  // and only when every permission Google gave is in SHAREABLE.
  function shareable(t) {
    if (!t || !t.token || !(t.expires > 0)) return null;
    var got = String(t.scope || '').split(/\s+/).filter(Boolean);
    if (got.indexOf(SCOPE) < 0) return null;
    if (got.some(function (x) { return SHAREABLE.indexOf(x) < 0; })) return null;
    var g = grants(got.join(' '));
    var out = { token: t.token, expires: t.expires, scope: got.join(' ') };
    out.install = g.install; out.meet = g.meet; out.calendar = g.calendar;
    if (t.hint) out.hint = String(t.hint);
    return out;
  }
  // Whether a shared token serves this request: shareable, five minutes
  // left, the grants asked for, and the same account when one is named.
  function borrowable(t, opt, now) {
    opt = opt || {};
    var s = shareable(t);
    if (!s || !(s.expires > (now || Date.now()) + BORROW_MS)) return null;
    if (opt.install && !s.install) return null;
    if (opt.meet && !s.meet) return null;
    if (opt.calendar && !s.calendar) return null;
    var want = String(opt.hint || '').toLowerCase();
    if (want && String(s.hint || '').toLowerCase() !== want) return null;
    return s;
  }
  function share(t) {
    if (framed()) return;
    try {
      var s = shareable(t);
      if (s) root.localStorage.setItem(SHARED, JSON.stringify(s));
      else root.localStorage.removeItem(SHARED);
    } catch (e) {}
  }
  function unshare() {
    var stores = [lent, framed() ? null : root.localStorage];
    stores.forEach(function (st) { try { if (st) st.removeItem(SHARED); } catch (e) {} });
  }
  function remember(t) {
    held = t;
    try { root.sessionStorage.setItem(STORE, JSON.stringify(t)); } catch (e) {}
    // Collaborate runs a second copy of the app in Zoom's sidebar, which has
    // its own session storage: the token waits in local storage for it.
    if (inZoomApp()) try { root.localStorage.setItem(STORE, JSON.stringify(t)); } catch (e) {}
    share(t);
  }
  var ZOOM_RUNWAY = 30 * 60000;
  function inZoomApp() { return !!(root.HSZoomHandoff && root.HSZoomHandoff.active()); }
  function recall() {
    if (held) return held;
    try { var t = JSON.parse(root.sessionStorage.getItem(STORE) || 'null'); if (t && t.token && t.expires > Date.now() + 60000) held = t; } catch (e) {}
    if (!held && inZoomApp()) try { var z = JSON.parse(root.localStorage.getItem(STORE) || 'null'); if (z && z.token && z.expires > Date.now() + 60000) held = z; } catch (e) {}
    return held;
  }
  function usable(opt) { var t = recall(); return !!(t && t.expires > Date.now() + 60000 && (!(opt && opt.install) || t.install) && (!(opt && opt.meet) || t.meet) && (!(opt && opt.calendar) || t.calendar)); }
  // In the panel: the site's shared token, from a storage handle the
  // browser lent (requestStorageAccess). One that has expired or is not
  // shareable is removed there. Resolves the token, or null.
  function adopt(store, opt) {
    if (!store) return null;
    var t = null;
    try { t = JSON.parse(store.getItem(SHARED) || 'null'); } catch (e) { t = null; }
    lent = store;
    if (!t) return null;
    if (!shareable(t) || !(t.expires > Date.now() + 60000)) {
      try { store.removeItem(SHARED); } catch (e) {}
      return null;
    }
    var s = borrowable(t, opt);
    if (!s) return null;
    held = s;
    try { root.sessionStorage.setItem(STORE, JSON.stringify(s)); } catch (e) {}
    return s.token;
  }
  // From a click in the panel: ask the browser for humanshaped.org's own
  // storage, then adopt. Never on the site's own pages. Asked only when the
  // browser lends it without a prompt (already granted, or third-party
  // cookies allowed): a prompt or a refusal can spend the click, and
  // Google's window, which follows, needs it.
  function lends(d) {
    var n = root.navigator;
    var has = d.hasStorageAccess ? Promise.resolve().then(function () { return d.hasStorageAccess(); }) : Promise.resolve(false);
    return has.then(function (yes) {
      if (yes) return true;
      if (!n || !n.permissions || !n.permissions.query) return false;
      return n.permissions.query({ name: 'storage-access' }).then(function (p) { return p.state === 'granted'; });
    }).catch(function () { return false; });
  }
  function borrow(opt) {
    var d = root.document;
    if (!framed() || !d || !d.requestStorageAccess) return Promise.resolve(null);
    return lends(d).then(function (ok) {
      if (!ok) return null;
      return Promise.resolve()
        .then(function () { return d.requestStorageAccess({ localStorage: true }); })
        .then(function (h) { return adopt(h && h.localStorage, opt); }, function () { return null; });
    });
  }
  // The shared token's account, even once it no longer serves, for the
  // quiet request to Google that follows.
  function lentHint() {
    try { var t = lent && JSON.parse(lent.getItem(SHARED) || 'null'); return t && t.hint; } catch (e) { return null; }
  }

  // Signing in by going to Google's page in this same tab and coming back
  // (/plan/; PLAN-DESIGN.md), rather than in a pop-up window: a file opened
  // from Drive needs no extra click, and nothing can be blocked as a pop-up.
  // `state` is what to do on return; a one-time value checks the return is ours.
  function redirect(opt, state) {
    opt = opt || {};
    if (!root.HUB || !root.HUB.googleClientId) throw new Error('Google is not set up on this site');
    var nonce = Math.random().toString(36).slice(2) + Date.now().toString(36);
    try { root.sessionStorage.setItem(NONCE, nonce); root.sessionStorage.setItem(HINT, opt.hint || ''); } catch (e) {}
    var q = new URLSearchParams({
      client_id: root.HUB.googleClientId, redirect_uri: opt.back || (root.location.origin + root.location.pathname),
      response_type: 'token', scope: scopes(opt), include_granted_scopes: 'true',
      state: nonce + '.' + btoa(unescape(encodeURIComponent(JSON.stringify(state || {}))))
    });
    if (opt.hint) q.set('login_hint', opt.hint);
    // On the reviewers' route (/plan/?review=meet) Google shows its permission
    // screen every time, as their checklist asks the demo to show it.
    try { if (opt.meet && root.localStorage.getItem('hs-meet-create') === '1' && !(root.HUB && root.HUB.meetCreate)) q.set('prompt', 'consent'); } catch (e) {}
    root.location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + q.toString());
  }
  // Back from Google's page: the token from the address (then removed from
  // it), and what to do next. Null when this page load is not a return.
  function landed() {
    var h = new URLSearchParams(String(root.location.hash || '').slice(1));
    if (!h.get('access_token') && !h.get('error')) return null;
    try { root.history.replaceState(null, '', root.location.pathname + root.location.search); } catch (e) {}
    var st = String(h.get('state') || ''), dot = st.indexOf('.');
    var want = null, state = null, hint = null;
    try { want = root.sessionStorage.getItem(NONCE); root.sessionStorage.removeItem(NONCE); } catch (e) {}
    try { hint = root.sessionStorage.getItem(HINT); root.sessionStorage.removeItem(HINT); } catch (e) {}
    if (!want || dot < 0 || st.slice(0, dot) !== want) return { error: 'The return from Google could not be checked. Try again.' };
    try { state = JSON.parse(decodeURIComponent(escape(atob(st.slice(dot + 1))))); } catch (e) { state = null; }
    if (h.get('error')) return { state: state, error: h.get('error') === 'access_denied' ? 'Google Drive was not connected.' : 'Google said ' + h.get('error').replace(/_/g, ' ') };
    remember(record(h.get('access_token'), h.get('expires_in'), h.get('scope'), hint));
    return { state: state };
  }

  function connect(opt) {
    opt = typeof opt === 'object' && opt ? opt : { hint: opt };
    // In Zoom a token left from an earlier meeting may have minutes to live: the list
    // opens, then Drive vanishes mid-session (measured December 11, 2026, 6:06 PM).
    // Reuse one only with a half hour left; otherwise the browser round trip again.
    if (usable(opt) && !(inZoomApp() && recall().expires < Date.now() + ZOOM_RUNWAY)) return Promise.resolve(recall().token);
    if (!root.HUB || !root.HUB.googleClientId) return Promise.reject(new Error('Google is not set up on this site'));
    // In the Meet panel, the site's own token first; then Google, quietly.
    // opt.asking: the caller says Google is asking (C1-a, ADDON-DESIGN.md).
    return borrow(opt).then(function (token) {
      if (token) return token;
      if (opt.asking) opt.asking();
      return ask(opt);
    });
  }
  function ask(opt) {
    // In a Zoom meeting's app Google's window can't open; the person's own
    // browser connects Drive and hands the token over (ADDON-DESIGN.md,
    // "In Zoom", rule 13; assets/zoom-handoff.js).
    if (root.HSZoomHandoff && root.HSZoomHandoff.active()) return root.HSZoomHandoff.drive().then(function (g) {
      remember(record(g.token, g.expires_in, g.scope, g.email));
      return g.token;
    });
    var email = opt.hint || (framed() ? lentHint() : null);
    // For Meet calls (breakout rooms) and in the panel, prompt '' asks
    // only when a grant is missing, so a leader who granted it before
    // sees the window close itself.
    var quiet = opt.meet || framed();
    return loadGoogle().then(function (oauth) {
      return new Promise(function (resolve, reject) {
        oauth.initTokenClient({
          client_id: root.HUB.googleClientId, scope: scopes(opt), login_hint: email || undefined,
          callback: function (r) {
            if (!r || r.error || !r.access_token) return reject(new Error(r && r.error ? 'Google said ' + r.error.replace(/_/g, ' ') : 'Google did not connect Drive'));
            remember(record(r.access_token, r.expires_in, r.scope, email));
            resolve(r.access_token);
          },
          error_callback: function (e) {
            reject(new Error(e && e.type === 'popup_closed' ? 'The Google window closed before Drive was connected.' : e && e.type === 'popup_failed_to_open' ? 'The Google window could not open here.' : 'Google did not connect Drive.'));
          }
        }).requestAccessToken(quiet ? { prompt: '' } : undefined);
      });
    });
  }

  // A Drive token that came by hand-off (a session sent from the planning
  // page to Zoom): kept as if Google had given it to this frame.
  function accept(g) { remember(record(g.token, g.expires_in, g.scope, g.email)); return g.token; }

  // Whether Drive is connected right now, so a page can ask for the click
  // that connects it before an action that cannot open Google's window.
  function connected(opt) { return usable(opt); }
  // The kept token itself, only while it is valid, never asking Google: the
  // breakout rooms' presence reads Meet with it (assets/meet-presence.js).
  function heldToken(opt) { return usable(opt) ? recall().token : null; }
  // The kept token's whole record (token, expiry, grants, account), only while
  // valid: what MyDrive.shareable takes. held() is the token string alone.
  function current(opt) { return usable(opt) ? recall() : null; }
  // Asks Google whether the kept token still works (a disconnect in Drive's
  // Manage apps revokes it within its hour) and forgets it if not.
  function check() {
    var t = recall();
    if (!t) return Promise.resolve(false);
    return fetch('https://oauth2.googleapis.com/tokeninfo?access_token=' + encodeURIComponent(t.token))
      .then(function (r) { return r.ok; }, function () { return true; })
      .then(function (ok) {
        if (!ok) { held = null; try { root.sessionStorage.removeItem(STORE); root.localStorage.removeItem(STORE); } catch (e) {} unshare(); }
        return ok;
      });
  }

  function call(token, method, url, body, type) {
    return fetch(url, { method: method, headers: Object.assign({ Authorization: 'Bearer ' + token }, body ? { 'Content-Type': type || 'application/json' } : {}), body: body })
      .then(function (r) {
        return r.text().then(function (t) {
          var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) { /* not JSON */ }
          if (!r.ok) { var err = new Error((j && j.error && j.error.message) || 'Drive answered ' + r.status); err.status = r.status; throw err; }
          return j;
        });
      });
  }

  function folder(token) {
    var q = "mimeType = 'application/vnd.google-apps.folder' and trashed = false and appProperties has { key='humanshaped' and value='sessions' }";
    return call(token, 'GET', API + '/files?fields=files(id)&pageSize=1&q=' + encodeURIComponent(q)).then(function (r) {
      if (r && r.files && r.files.length) return r.files[0].id;
      return call(token, 'POST', API + '/files?fields=id', JSON.stringify({
        name: 'Human Shaped sessions', mimeType: 'application/vnd.google-apps.folder', appProperties: { humanshaped: 'sessions' },
        description: 'Sessions you made for Google Meet with Human Shaped. Each is a file you own.'
      })).then(function (f) { return f.id; });
    });
  }

  function list(token) {
    var q = "trashed = false and (mimeType = '" + TYPE + "' or appProperties has { key='humanshaped' and value='" + KIND + "' })";
    return call(token, 'GET', API + '/files?orderBy=modifiedTime%20desc&pageSize=50&includeItemsFromAllDrives=true&supportsAllDrives=true&fields=files(id,name,modifiedTime,ownedByMe,appProperties)&q=' + encodeURIComponent(q))
      .then(function (r) { return ranked((r && r.files) || [], Date.now()); });
  }
  // A session someone pressed Run in Meet on in the last six hours comes
  // first (its mark is in the file, since the add-on's frame inside Meet
  // cannot read the editor's browser storage); then the newest.
  var RUN = 'humanshapedRun', FRESH = 6 * 3600 * 1000;
  function ranked(files, now) {
    files.forEach(function (f) { var t = +((f.appProperties || {})[RUN] || 0); f.runNext = t > now - FRESH ? t : 0; });
    return files.map(function (f, i) { return [f, i]; }).sort(function (a, b) { return (b[0].runNext - a[0].runNext) || (a[1] - b[1]); }).map(function (x) { return x[0]; });
  }
  function markRun(token, id) {
    var props = {}; props[RUN] = String(Date.now());
    return call(token, 'PATCH', API + '/files/' + encodeURIComponent(id) + '?supportsAllDrives=true&fields=id', JSON.stringify({ appProperties: props }));
  }
  // The session's own call, from its calendar event (the file's `call`; ADDON-DESIGN.md,
  // E5), or null.
  function callOf(sess) {
    var c = sess && sess.call;
    if (!(c && /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(c.code || ''))) return null;
    return sess.length > 0 ? Object.assign({}, c, { minutes: +sess.length }) : c;
  }
  // A calendar series (PLAN-DESIGN.md, Repeats): the next session that has
  // not ended, counted on this clock like Calendar's own repeats; past the
  // count, the last. Without repeats, the call's own start.
  function nextStart(c, now) {
    var r = c && c.repeat, t = Date.parse((c && c.start) || '');
    var every = r && +r.every, count = r && Math.min(20, Math.round(+r.count || 0));
    if (!isFinite(t) || (every !== 1 && every !== 2) || !(count >= 2)) return (c && c.start) || null;
    var long = ((c.minutes > 0 ? +c.minutes : 60)) * 60000, d;
    for (var n = 0; n < count; n++) {
      d = new Date(t); d.setDate(d.getDate() + n * 7 * every);
      if (+d + long > (now || Date.now())) break;
    }
    return d.toISOString();
  }
  // A listed session's line for its call: This call, in that very call;
  // Your call: <time>, for a call no more than six hours past; else null.
  function callWhere(c, code, now, locale, timeZone) {
    if (!c) return null;
    if (code && c.code === code) return 'This call';
    var t = Date.parse(nextStart(c, now) || '');
    if (!isFinite(t) || t < (now || Date.now()) - FRESH) return null;
    return 'Your call: ' + new Date(t).toLocaleString(locale || undefined, Object.assign({ weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }, timeZone ? { timeZone: timeZone } : {}));
  }
  // The session whose call this is comes first; the rest keep their order.
  function callFirst(files, calls, code) {
    if (!code) return files.slice();
    var mine = files.filter(function (f) { var c = calls && calls[f.id]; return c && c.code === code; });
    return mine.concat(files.filter(function (f) { return mine.indexOf(f) < 0; }));
  }
  // Where a listed session is, in a few words.
  function where(f) { return f.runNext ? 'Ready to run' : f.ownedByMe === false ? 'Shared with you' : 'In your Drive';
  }

  // One request with the file's details and its contents together.
  function multipart(meta, json) {
    var b = 'hs' + Math.random().toString(36).slice(2);
    return { type: 'multipart/related; boundary=' + b, body: '--' + b + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(meta) +
      '\r\n--' + b + '\r\nContent-Type: application/json\r\n\r\n' + JSON.stringify(json, null, 1) + '\r\n--' + b + '--' };
  }

  // Drive's search reads indexableText, and Drive shows the picture in its
  // grid, since a file of our own type otherwise wears Drive's plain icon.
  function hints(s) {
    var words = [s.title].concat((s.parts || []).map(function (p) {
      return [p.title, p.prompt, p.body, p.slides, (p.choices || []).join(' '), (p.blocks || []).map(function (b) { return b.text; }).join(' ')].filter(Boolean).join(' ');
    })).join('\n').replace(/[<>&]/g, ' ').slice(0, 120000);
    var h = { indexableText: { text: words } }, pic = thumbnail(s);
    if (pic) h.thumbnail = { image: pic, mimeType: 'image/png' };
    return h;
  }
  // The file's picture in Drive, drawn like the editor's run of show: the
  // stage's dark paper, the title large enough to read at card size, the
  // hour bar colored by kind of part, and how many parts and minutes.
  var FAM = { talk: '#DCC4F0', card: '#DCC4F0', question: '#8FD6B4', vote: '#8FD6B4', draw: '#F2C879', site: '#F2C879', model: '#F2C879', workbook: '#F2C879', clock: '#C9D1CD' };
  function thumbnail(s) {
    try {
      var W = 800, H = 500, X = 56, c = document.createElement('canvas'); c.width = W; c.height = H;
      var g = c.getContext('2d'); if (!g) return null;
      var font = 'Commissioner, system-ui, sans-serif';
      g.fillStyle = '#131916'; g.fillRect(0, 0, W, H);
      // The title, at most two lines, ending in an ellipsis if it runs on.
      g.fillStyle = '#E8EDEA'; g.font = '600 60px ' + font;
      var words = String(s.title || 'A session').trim().split(/\s+/), lines = [''];
      words.forEach(function (w) {
        var at = lines.length - 1, next = (lines[at] + ' ' + w).trim();
        if (g.measureText(next).width <= W - 2 * X || !lines[at]) lines[at] = next;
        else lines.push(w);
      });
      if (lines.length > 2) {
        lines = lines.slice(0, 2);
        while (g.measureText(lines[1] + '…').width > W - 2 * X && lines[1].indexOf(' ') > 0) lines[1] = lines[1].replace(/\s+\S+$/, '');
        lines[1] += '…';
      }
      lines.forEach(function (l, i) { g.fillText(l, X, 132 + i * 72); });
      // The hour bar: each part as long as its minutes.
      var parts = (s.parts || []).filter(function (p) { return p.kind !== 'about'; });
      // Minutes counted as the run of show counts them: unset is none.
      var mins = parts.map(function (p) { var m = Math.round(Number(p.kind === 'clock' ? p.minutes : p.mins)); return m > 0 ? m : 0; });
      var total = mins.reduce(function (a, b) { return a + b; }, 0), x = X, bw = W - 2 * X, gap = 6;
      var room = bw - gap * Math.max(0, mins.length - 1) - 8 * mins.filter(function (m) { return !m; }).length;
      if (parts.length) mins.forEach(function (m, i) {
        var w = m && total ? Math.max(8, room * m / total) : 8;
        g.fillStyle = FAM[parts[i].kind] || '#C9D1CD';
        if (g.roundRect) { g.beginPath(); g.roundRect(x, 318, w, 22, 11); g.fill(); } else g.fillRect(x, 318, w, 22);
        x += w + gap;
      });
      g.fillStyle = '#A9B5AF'; g.font = '400 38px ' + font;
      g.fillText(parts.length ? parts.length + (parts.length === 1 ? ' part, ' : ' parts, ') + total + ' minutes' : 'No parts yet', X, 396);
      // The site's mark (favicon.svg, drawn at 44px) beside the type's name,
      // since Drive's list shows its own icon on the file (research-file-icons.md).
      var M = 44, my = 424;
      g.save(); g.translate(X, my); g.scale(M / 32, M / 32);
      g.fillStyle = '#1F4D3A';
      if (g.roundRect) { g.beginPath(); g.roundRect(0, 0, 32, 32, 8); g.fill(); } else g.fillRect(0, 0, 32, 32);
      if (window.Path2D) { g.strokeStyle = '#DCC4F0'; g.lineWidth = 4.4; g.lineCap = 'round'; g.stroke(new Path2D('M7.5 16C8.43 10.56 11.52 7.5 16 7.5S23.57 10.56 24.5 16')); }
      g.restore();
      g.fillStyle = '#DCC4F0'; g.font = '600 34px ' + font; g.fillText('Human Shaped session', X + M + 16, 458);
      return c.toDataURL('image/png').split(',')[1].replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    } catch (e) { return null; }
  }

  // A new file goes in the folder given (Drive's New, from inside a folder)
  // or the sessions folder; saving a file again replaces its contents and
  // makes it the session type if it was saved before there was one.
  function put(token, s, id, folderId) {
    var name = (String(s.title || '').trim() || 'A session').slice(0, 120) + EXT;
    var meta = { name: name, mimeType: TYPE, contentHints: hints(s) };
    if (id) {
      var m = multipart(meta, s);
      return call(token, 'PATCH', UPLOAD + '/' + encodeURIComponent(id) + '?uploadType=multipart&fields=id&supportsAllDrives=true', m.body, m.type).then(function (f) { return f.id; });
    }
    return (folderId ? Promise.resolve(folderId) : folder(token)).then(function (parent) {
      var m = multipart(Object.assign(meta, { parents: [parent], appProperties: { humanshaped: KIND } }), s);
      return call(token, 'POST', UPLOAD + '?uploadType=multipart&fields=id&supportsAllDrives=true', m.body, m.type).then(function (f) { return f.id; });
    });
  }
  // The file's latest contents revision (Drive's `version` also counts
  // changes nobody made to the contents, such as another app opening it or
  // Drive drawing its picture) and who saved it last,
  // so an editor can tell whether someone else saved since it last looked.
  function meta(token, id) {
    return call(token, 'GET', API + '/files/' + encodeURIComponent(id) + '?supportsAllDrives=true&fields=headRevisionId,md5Checksum,lastModifyingUser(displayName,me)');
  }

  // ---- one safe save for a shared file ---------------------------------------
  // Drive takes no If-Match on a write (research/sessions-loop/R5), so a save
  // reads, merges, writes, and then checks afterward: if the revision before
  // ours is not the one we started from, another writer slipped in between,
  // so their copy is merged and written again. Three tries, then a conflict:
  // the other writers' revisions are kept forever in Drive's version history
  // and merged into the writer's copy, so its next save carries them.
  var TRIES = 3;
  function merger() { return root.SessionMerge || (typeof globalThis !== 'undefined' && globalThis.SessionMerge) || (typeof require === 'function' ? require('./session-merge.js') : null); }
  function tagged(e, k) { e = e instanceof Error ? e : new Error(String(e)); e[k] = true; return e; }
  function revisionsOf(token, id) {
    var out = [];
    function page(t) {
      return call(token, 'GET', API + '/files/' + encodeURIComponent(id) + '/revisions?pageSize=1000&fields=nextPageToken,revisions(id,keepForever,lastModifyingUser(displayName,me))' + (t ? '&pageToken=' + encodeURIComponent(t) : '')).then(function (r) {
        out = out.concat((r && r.revisions) || []);
        return r && r.nextPageToken ? page(r.nextPageToken) : out;
      });
    }
    return page(null);
  }
  function pin(token, id, rev, on) {
    return call(token, 'PATCH', API + '/files/' + encodeURIComponent(id) + '/revisions/' + encodeURIComponent(rev) + '?fields=id', JSON.stringify({ keepForever: !!on }));
  }
  // An older revision's contents. Drive's guide says only revisions kept
  // forever can be downloaded, so on a refusal it is pinned, read, and
  // (unless `keepPinned`) unpinned again.
  function revisionFile(token, id, rev, keepPinned) {
    var url = API + '/files/' + encodeURIComponent(id) + '/revisions/' + encodeURIComponent(rev) + '?alt=media';
    function read() { return call(token, 'GET', url).then(function (f) { if (!f || f.kind !== KIND || !Array.isArray(f.parts)) throw new Error('That revision is not a Human Shaped session.'); return f; }); }
    if (keepPinned) return pin(token, id, rev, true).then(read);
    return read().catch(function () {
      return pin(token, id, rev, true).then(read).then(function (f) {
        return pin(token, id, rev, false).then(function () { return f; }, function () { return f; });
      });
    });
  }
  // A write of the whole file. `media` sends the contents alone (a run's
  // writer, which never changes the name or the plan); otherwise the name,
  // type, and Drive's search words and picture go with it.
  function patch(token, id, file, opt) {
    var q = '?fields=id,headRevisionId,md5Checksum&supportsAllDrives=true' + (opt.keep ? '&keepRevisionForever=true' : '');
    if (opt.media) return call(token, 'PATCH', UPLOAD + '/' + encodeURIComponent(id) + q + '&uploadType=media', JSON.stringify(file), TYPE);
    var name = (String(file.title || '').trim() || 'A session').slice(0, 120) + EXT;
    var m = multipart({ name: name, mimeType: TYPE, contentHints: hints(file) }, file);
    return call(token, 'PATCH', UPLOAD + '/' + encodeURIComponent(id) + q + '&uploadType=multipart', m.body, m.type);
  }
  // `mine` is what this writer wants in the file. With `knownRevision`, the
  // writer says `mine` already holds that revision, so an unchanged file is
  // not downloaded. `merge(theirs, { revision, user, base, mine })` returns
  // the file to write from another writer's copy; the default keeps mine's
  // plan, theirs's other keys, and both sides' runs (SessionMerge.merge).
  function save(token, id, mine, opts) {
    opts = opts || {};
    if (!id) return Promise.reject(new Error('MyDrive.save needs a file id; MyDrive.put makes a new file'));
    var merge = opts.merge || function (theirs, info) { return merger().merge(info.base || theirs, info.mine, theirs).session; };
    var current = mine, known = opts.knownRevision || null, atKnown = opts.base || null;
    var pending = [], tries = 0, superseded = null;
    function take(theirs, info) { current = merge(theirs, Object.assign({ mine: current }, info)); }
    function attempt() {
      tries += 1;
      return meta(token, id).catch(function (e) { throw tagged(e, 'unreadable'); }).then(function (m) {
        var start = m.headRevisionId, atStart = atKnown;
        pending.forEach(function (p) { take(p.file, p.info); });
        pending = [];
        var ready = start === known && current ? Promise.resolve() : open(token, id).then(function (theirs) {
          take(theirs, { revision: start, user: m.lastModifyingUser || null, base: atKnown });
          atStart = theirs;
        }, function (e) { throw tagged(e, 'unreadable'); });
        return ready.then(function () {
          var written = current;
          return patch(token, id, written, opts).catch(function (e) { throw tagged(e, 'unwritable'); }).then(function (w) {
            var ours = w && w.headRevisionId;
            if (superseded && opts.keep) pin(token, id, superseded, false).catch(function () {});
            known = ours; atKnown = written;
            return revisionsOf(token, id).then(function (revs) {
              var list = revs.map(function (x) { return x.id; }), i = list.indexOf(ours), from = list.indexOf(start);
              var between = i < 0 ? [] : from >= 0 && from < i ? list.slice(from + 1, i) : i > 0 && list[i - 1] !== start ? [list[i - 1]] : [];
              if (!between.length) return { revision: ours, md5: w.md5Checksum, file: written };
              var last = tries >= TRIES;
              return Promise.all(between.map(function (rev) { return revisionFile(token, id, rev, last); })).then(function (files) {
                files.forEach(function (f, n) { pending.push({ file: f, info: { revision: between[n], user: revs[list.indexOf(between[n])].lastModifyingUser || null, base: atStart } }); });
                if (!last) { superseded = ours; return attempt(); }
                pending.forEach(function (p) { take(p.file, p.info); });
                throw Object.assign(new Error('Someone else was saving this session at the same moment, so it did not save. Nothing is lost; try again in a moment.'),
                  { conflict: true, revision: ours, written: written, file: current, kept: between });
              });
            });
          });
        });
      });
    }
    return attempt();
  }
  // Google's file picker, showing sessions shared with you and your own.
  // Under drive.file, Human Shaped reaches a file someone shared only once
  // the person chooses it here (or opens it from Drive); then it is in their
  // list everywhere, the add-on included. Resolves the chosen file, or null.
  var picker = null;
  function loadPicker() {
    if (root.google && root.google.picker) return Promise.resolve();
    if (picker) return picker;
    picker = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = 'https://apis.google.com/js/api.js'; s.async = true;
      s.onload = function () { root.gapi.load('picker', { callback: resolve, onerror: function () { picker = null; reject(new Error('Google\'s picker did not load')); } }); };
      s.onerror = function () { picker = null; reject(new Error('Google could not be reached')); };
      document.head.appendChild(s);
    });
    return picker;
  }
  // The file id in a Drive link (drive.google.com/file/d/<id>/..., ?id=<id>), or null.
  function idFromLink(text) {
    var m = /\/d\/([\w-]{20,})/.exec(String(text || '')) || /[?&]id=([\w-]{20,})/.exec(String(text || '')) || /^\s*([\w-]{25,})\s*$/.exec(String(text || ''));
    return m ? m[1] : null;
  }
  // With fileId, the picker opens on that one file (DocsView.setFileIds), which
  // works the moment a file is shared; its search can lag a new share by minutes.
  function pick(token, fileId) {
    return loadPicker().then(function () {
      return new Promise(function (resolve) {
        var G = root.google.picker;
        var shared = new G.DocsView(G.ViewId.DOCS).setMimeTypes(TYPE).setOwnedByMe(false).setMode(G.DocsViewMode.LIST);
        var mine = new G.DocsView(G.ViewId.DOCS).setMimeTypes(TYPE + ',application/json').setOwnedByMe(true).setMode(G.DocsViewMode.LIST);
        var b = new G.PickerBuilder();
        if (fileId) b.addView(new G.DocsView(G.ViewId.DOCS).setFileIds(fileId).setMode(G.DocsViewMode.LIST));
        else b.addView(shared).addView(mine);
        b
          .setOAuthToken(token).setAppId(root.HUB.googleProject)
          .setTitle('Choose a session')
          .setCallback(function (d) {
            if (d[G.Response.ACTION] === G.Action.PICKED) { var f = d[G.Response.DOCUMENTS][0]; resolve({ id: f[G.Document.ID], name: f[G.Document.NAME] }); }
            else if (d[G.Response.ACTION] === G.Action.CANCEL) resolve(null);
          }).build().setVisible(true);
      });
    });
  }
  // Anything in Drive to open before the session (Before the session's
  // pre-work, PLAN-DESIGN.md): choosing it is what lets this page read its name
  // and link (drive.file); it is shared, or not, as its owner left it.
  function pickItems(token, title) {
    return loadPicker().then(function () {
      return new Promise(function (resolve) {
        var G = root.google.picker;
        new G.PickerBuilder()
          .addView(new G.DocsView(G.ViewId.DOCS).setIncludeFolders(true).setSelectFolderEnabled(true).setMode(G.DocsViewMode.LIST))
          .addView(new G.DocsView(G.ViewId.DOCS).setOwnedByMe(false).setMode(G.DocsViewMode.LIST))
          .enableFeature(G.Feature.MULTISELECT_ENABLED)
          .setOAuthToken(token).setAppId(root.HUB.googleProject)
          .setTitle(title || 'Choose what people open before the session')
          .setCallback(function (d) {
            if (d[G.Response.ACTION] === G.Action.PICKED) resolve(d[G.Response.DOCUMENTS].map(function (f) { return { kind: 'drive', id: f[G.Document.ID], title: f[G.Document.NAME], type: f[G.Document.MIME_TYPE] || '', url: f[G.Document.URL] || ('https://drive.google.com/file/d/' + f[G.Document.ID] + '/view') }; }));
            else if (d[G.Response.ACTION] === G.Action.CANCEL) resolve([]);
          }).build().setVisible(true);
      });
    });
  }
  // A deck to import: Google Slides or a PowerPoint file in Drive. Choosing
  // it is what lets this page read it (drive.file).
  var SLIDES = 'application/vnd.google-apps.presentation', PPTX = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  function pickDeck(token) {
    return loadPicker().then(function () {
      return new Promise(function (resolve) {
        var G = root.google.picker;
        new G.PickerBuilder()
          .addView(new G.DocsView(G.ViewId.PRESENTATIONS).setMimeTypes(SLIDES + ',' + PPTX + ',application/pdf').setMode(G.DocsViewMode.GRID))
          .addView(new G.DocsView(G.ViewId.DOCS).setMimeTypes(SLIDES + ',' + PPTX + ',application/pdf').setOwnedByMe(false).setMode(G.DocsViewMode.LIST))
          .setOAuthToken(token).setAppId(root.HUB.googleProject)
          .setTitle('Choose slides to import')
          .setCallback(function (d) {
            if (d[G.Response.ACTION] === G.Action.PICKED) { var f = d[G.Response.DOCUMENTS][0]; resolve({ id: f[G.Document.ID], name: f[G.Document.NAME], type: f[G.Document.MIME_TYPE] }); }
            else if (d[G.Response.ACTION] === G.Action.CANCEL) resolve(null);
          }).build().setVisible(true);
      });
    });
  }
  // The chosen deck as a .pptx file: Google Slides exported (Drive's export
  // stops at 10 MB), a PowerPoint file read as it is.
  function deckFile(token, f) {
    var url = f.type === SLIDES ? API + '/files/' + encodeURIComponent(f.id) + '/export?mimeType=' + encodeURIComponent(PPTX) : API + '/files/' + encodeURIComponent(f.id) + '?alt=media&supportsAllDrives=true';
    return fetch(url, { headers: { Authorization: 'Bearer ' + token } }).then(function (r) {
      if (r.ok) return r.blob();
      return r.json().catch(function () { return {}; }).then(function (e) {
        var why = e && e.error && (e.error.errors || [])[0] && e.error.errors[0].reason;
        throw new Error(why === 'exportSizeLimitExceeded' ? 'Too big for Google Drive to export. In Google Slides, choose File, Download, PowerPoint, and import that file.' : 'Google Drive would not give those slides (' + r.status + ').');
      });
    }).then(function (b) {
      if (f.type === 'application/pdf') return new File([b], String(f.name || 'Slides').replace(/\.pdf$/i, '') + '.pdf', { type: 'application/pdf' });
      return new File([b], String(f.name || 'Slides').replace(/\.pptx$/i, '') + '.pptx', { type: PPTX });
    });
  }
  // A new Meet call that belongs to the person, opened at its own address so
  // Meet shows its preview before anyone joins.
  function newCall(token) {
    // Meet's attendance report on (Ben, December 9, 2026, E2); who may join stays Meet's default.
    return space(token, { config: { attendanceReportGenerationType: 'GENERATE_REPORT' } }).then(function (sp) {
      if (!sp || !/^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(sp.meetingUri || '')) throw new Error('Google Meet did not make a call.');
      return sp.meetingUri;
    });
  }
  // A Meet call made with a given config (a breakout room's, OPEN), as
  // Google returns it; the caller checks its address.
  // An account whose Meet cannot make an attendance report refuses the field;
  // the call is then made without it, so a report never stops a call.
  function space(token, body) {
    body = body || {};
    var post = function (b) { return call(token, 'POST', 'https://meet.googleapis.com/v2/spaces', JSON.stringify(b)); };
    return post(body).catch(function (e) {
      if (!(body.config && body.config.attendanceReportGenerationType)) throw e;
      var c = Object.assign({}, body.config); delete c.attendanceReportGenerationType;
      return post(Object.assign({}, body, { config: c }));
    });
  }
  // A read of Meet's records of a call this app made (meetings.space.created):
  // breakout rooms' presence and Who came (assets/meet-presence.js, open-room.js).
  // Only Meet's own address; an error carries Google's status.
  function meetGet(token, url) {
    if (!/^https:\/\/meet\.googleapis\.com\/v2\/conferenceRecords/.test(String(url || ''))) return Promise.reject(new Error('Not a Meet record'));
    return call(token, 'GET', url);
  }
  // Ends a breakout room's call the app made (ADDON-DESIGN.md, The rooms,
  // rule 16): Meet REST spaces.endActiveConference, addressed by the call's
  // code. A call already over (404) or with no one in it (400) is ended as
  // far as the room is concerned; any other answer rejects with its status.
  function endCall(token, code) {
    if (!/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(String(code || ''))) return Promise.reject(new Error('Not a Meet call'));
    // Ending by the code is refused (measured December 9, 2026), so the
    // space's own name comes first.
    var M = 'https://meet.googleapis.com/v2/';
    return call(token, 'GET', M + 'spaces/' + code).then(function (s) {
      if (!s || !/^spaces\/[\w-]+$/.test(String(s.name || ''))) throw new Error('Meet did not name the call');
      return call(token, 'POST', M + s.name + ':endActiveConference', '{}');
    }).then(
      function () { return { ended: true }; },
      function (e) { if (e && (e.status === 404 || e.status === 400)) return { ended: true, already: true }; throw e; });
  }
  function title(f) { return String(f && f.name || '').replace(/\.(json|humanshaped)$/, ''); }
  // A copy of a session file, next to it, under drive.file (the copy is the
  // app's own file). A run that has used up the file's kept revisions moves
  // to the copy to keep saving (ADDON-DESIGN.md, Open rooms, rule 16).
  // Resolves { id, name }.
  function copy(token, id, name) {
    return call(token, 'POST', API + '/files/' + encodeURIComponent(id) + '/copy?supportsAllDrives=true&fields=id,name', JSON.stringify(name ? { name: name } : {}));
  }
  // How many of a file's revisions are kept forever (Drive keeps at most 200).
  function kept(token, id) { return revisionsOf(token, id).then(function (l) { return l.filter(function (r) { return r.keepForever; }).length; }); }

  function open(token, id) {
    return call(token, 'GET', API + '/files/' + encodeURIComponent(id) + '?alt=media&supportsAllDrives=true').then(function (s) {
      if (!s || s.kind !== KIND || !Array.isArray(s.parts)) throw new Error('That file is not a Human Shaped session.');
      return s;
    });
  }

  // A slide picture copied into the host's sessions folder and readable by
  // anyone with its link (Ben, November 28, 2026: "it is fine if the images
  // are available to anyone with the link"), so a call with no account can
  // draw it. Resolves the address a slide uses.
  function picture(token, blob, name) {
    return folder(token).then(function (parent) {
      var b = 'hs' + Math.random().toString(36).slice(2);
      var meta = { name: String(name || 'picture').slice(0, 120), parents: [parent], appProperties: { humanshaped: 'session-picture' } };
      var body = new Blob(['--' + b + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(meta) + '\r\n--' + b + '\r\nContent-Type: ' + (blob.type || 'image/webp') + '\r\n\r\n', blob, '\r\n--' + b + '--']);
      return call(token, 'POST', UPLOAD + '?uploadType=multipart&fields=id', body, 'multipart/related; boundary=' + b);
    }).then(function (f) {
      return call(token, 'POST', API + '/files/' + encodeURIComponent(f.id) + '/permissions', JSON.stringify({ role: 'reader', type: 'anyone' })).then(function () { return pictureUrl(f.id); });
    });
  }
  // A plain file (a workbook's answers as CSV) in the sessions folder, which
  // the person owns like any other file in their Drive. Resolves its id.
  function file(token, name, body, type) {
    return folder(token).then(function (parent) {
      var b = 'hs' + Math.random().toString(36).slice(2);
      var meta = { name: String(name || 'file').slice(0, 140), parents: [parent], mimeType: type || 'text/plain', appProperties: { humanshaped: 'session-file' } };
      var data = '--' + b + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(meta) + '\r\n--' + b + '\r\nContent-Type: ' + (type || 'text/plain') + '; charset=UTF-8\r\n\r\n' + body + '\r\n--' + b + '--';
      return call(token, 'POST', UPLOAD + '?uploadType=multipart&fields=id', data, 'multipart/related; boundary=' + b).then(function (f) { return f.id; });
    });
  }
  // Photo to the board: the photos a leader chose to keep, in a folder of their
  // own inside the sessions folder. drive.file creates them; each stays private
  // to its owner, and no permission is ever added. list is [{ name, blob }].
  function photos(token, list, title) {
    return folder(token).then(function (parent) {
      return call(token, 'POST', API + '/files?fields=id', JSON.stringify({ name: String(title || 'Photo to the board').slice(0, 120), mimeType: 'application/vnd.google-apps.folder', parents: [parent], appProperties: { humanshaped: 'session-photos' } }));
    }).then(function (dir) {
      var done = Promise.resolve();
      list.forEach(function (f) {
        done = done.then(function () {
          var b = 'hs' + Math.random().toString(36).slice(2);
          var meta = { name: String(f.name).slice(0, 120), parents: [dir.id], appProperties: { humanshaped: 'session-photo' } };
          var body = new Blob(['--' + b + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(meta) + '\r\n--' + b + '\r\nContent-Type: ' + (f.type === 'image/png' ? 'image/png' : 'image/jpeg') + '\r\n\r\n', f.blob, '\r\n--' + b + '--']);
          return call(token, 'POST', UPLOAD + '?uploadType=multipart&fields=id', body, 'multipart/related; boundary=' + b);
        });
      });
      return done.then(function () { return { id: dir.id, count: list.length }; });
    });
  }
  function pictureUrl(id) { return 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w2000'; }

  function session(title, talk) {
    return { kind: KIND, version: 1, title: String(title || '').slice(0, 120), parts: [{ kind: 'talk', title: 'Slides', slides: String(talk || '') }] };
  }
  // A session's slides, from its first part that has them.
  function talkOf(s) { var p = (s && s.parts || []).filter(function (x) { return typeof x.slides === 'string'; })[0]; return p ? p.slides : ''; }

  root.MyDrive = { photos: photos, held: heldToken, current: current, accept: accept, borrow: borrow, adopt: adopt, shareable: shareable, borrowable: borrowable, space: space, meetGet: meetGet, endCall: endCall, callOf: callOf, nextStart: nextStart, callWhere: callWhere, callFirst: callFirst, prepare: loadGoogle, thumbnail: thumbnail, redirect: redirect, landed: landed, TYPE: TYPE, title: title, meta: meta, pick: pick, newCall: newCall, pickDeck: pickDeck, pickItems: pickItems, deckFile: deckFile, idFromLink: idFromLink, markRun: markRun, where: where, ranked: ranked, connected: connected, check: check, connect: connect, list: list, put: put, save: save, revisions: revisionsOf, kept: kept, copy: copy, open: open, picture: picture, file: file, session: session, talkOf: talkOf, KIND: KIND };
})(typeof window !== 'undefined' ? window : this);
