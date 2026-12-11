// The browser half of the Zoom hand-off (ADDON-DESIGN.md, "In Zoom", rule
// 13). Google's sign-in can't open inside Zoom's app frame, so the app opens
// this page in the person's own browser with its pairing in the link. Here
// Drive connects as on the rest of the site (MyDrive), and only what
// MyDrive.shareable allows (the Drive token, its expiry and grants, the
// account) goes to the pairing, once. The code is the app's, shown on both
// screens so the person can see the two belong together.
(function () {
  var RELAY = 'https://humanshaped-zoom.benwilkoff.workers.dev/handoff/';
  var root = document.querySelector('[data-zoom-connect]');
  if (!root) return;
  var q = new URLSearchParams(location.search);
  var id = q.get('p') || '', code = q.get('c') || '';
  var status = root.querySelector('[data-said]'), button = root.querySelector('[data-connect]');
  root.querySelector('[data-code]').textContent = /^[A-Z2-9]{3}-[A-Z2-9]{3}$/.test(code) ? code : '…';
  if (window.PanelControls && PanelControls.upgrade) PanelControls.upgrade(button, 'primary');
  if (!/^[A-Za-z0-9_-]{20,24}$/.test(id)) { button.disabled = true; status.textContent = 'This link is missing its pairing. Start again from Zoom.'; return; }
  function deliver(body) {
    return fetch(RELAY + id, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'The hand-off did not go through.'); }); });
  }
  // Signing in to Human Shaped in Zoom (Z19d). GitHub signs in here into a
  // session kept apart from this browser's own (its own storage key), so
  // Zoom's copy refreshes on its own and this browser's sign-in is never
  // touched; once handed over, this page forgets it.
  if (q.get('k') === 'signin') {
    document.title = 'Sign in for Zoom';
    root.querySelector('h1').textContent = 'Sign in for Zoom';
    root.querySelector('.lede').textContent = 'Human Shaped in your Zoom meeting opens your cohort’s sessions once you sign in here.';
    PanelControls.relabel ? PanelControls.relabel(button, 'Sign in with GitHub', { variant: 'primary', icon: 'github' }) : (button.textContent = 'Sign in with GitHub');
    var KEY = 'hs-zoom-signin';
    var db = window.supabase.createClient(window.HUB.url, window.HUB.key, { auth: { storageKey: KEY, persistSession: true, detectSessionInUrl: true } });
    var forget = function () { try { db.auth.stopAutoRefresh(); localStorage.removeItem(KEY); localStorage.removeItem(KEY + '-code-verifier'); } catch (e) {} };
    db.auth.getSession().then(function (r) {
      var s = r && r.data && r.data.session;
      if (!s) return;
      history.replaceState(null, '', location.pathname + location.search);
      button.hidden = true;
      status.textContent = 'Signing you in to Zoom…';
      return deliver({ session: { access_token: s.access_token, refresh_token: s.refresh_token } }).then(function () {
        forget();
        status.textContent = 'You are signed in. Go back to Zoom.';
      }, function (e) { forget(); button.hidden = false; status.textContent = (e && e.message) || 'The sign-in did not reach Zoom.'; });
    });
    button.addEventListener('click', function () {
      button.disabled = true;
      status.textContent = 'Going to GitHub…';
      db.auth.signInWithOAuth({ provider: 'github', options: { redirectTo: location.origin + location.pathname + location.search } }).then(function (r) {
        if (r.error) { button.disabled = false; status.textContent = r.error.message; }
      });
    });
    return;
  }
  function go() {
    button.disabled = true;
    status.textContent = 'Connecting your Drive…';
    return window.MyDrive.connect({}).then(function () {
      var t = window.MyDrive.shareable(window.MyDrive.current());
      if (!t) throw new Error('Google gave more than Drive, so nothing was sent.');
      var body = { google: { token: t.token, expires_in: Math.round((t.expires - Date.now()) / 1000), scope: t.scope, email: t.hint || '' } };
      return fetch(RELAY + id, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'The hand-off did not go through.'); }); });
    }).then(function () {
      status.textContent = 'Drive is connected. Go back to Zoom.';
      button.hidden = true;
    }, function (e) {
      button.disabled = false;
      status.textContent = (e && e.message) || 'Drive did not connect.';
    });
  }
  button.addEventListener('click', go);
  // Try on its own first: a browser already signed in to Google may hand the
  // token over with no press at all; when it asks for a press, the button is here.
  setTimeout(function () { if (!button.hidden && !button.disabled) { status.textContent = 'Connecting your Drive…'; go().then(null, function () {}); } }, 400);
})();
