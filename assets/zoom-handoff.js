// The Zoom half of the hand-off (ADDON-DESIGN.md, "In Zoom", rule 13).
// Inside Zoom's app frame Google's sign-in can't open, so connecting Drive
// makes a pairing with this Worker, opens humanshaped.org/zoom/connect/ in
// the person's own browser (zoomSdk.openUrl), shows the pairing's code here
// to match the one there, and waits for the token. MyDrive keeps it as if
// Google had given it in this frame.
(function (root) {
  var inZoom = /[?&]in=zoom(&|$)/.test(location.search);
  var WAIT_MS = 10 * 60 * 1000, EVERY_MS = 2000;
  var pending = null;
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function open(url) {
    var Z = root.zoomSdk;
    return Promise.resolve().then(function () { return Z && Z.openUrl ? Z.openUrl({ url: url }) : Promise.reject(new Error('no openUrl')); });
  }
  function card(code, url, cancel, words) {
    var host = (words && words.host) || document.querySelector('.open-sessions') || document.querySelector('[data-addon]') || document.body;
    var top = host.querySelector('h2');
    var box = el('div', 'zoom-handoff');
    box.setAttribute('role', 'status');
    var line = el('p', 'small');
    line.appendChild(document.createTextNode(((words && words.line) || 'Connect Drive in your browser.') + ' Code '));
    line.appendChild(el('strong', null, code));
    box.appendChild(line);
    var again = url ? el('button', null, 'Open it again') : null; if (again) again.type = 'button';
    if (again) again.addEventListener('click', function () { open(url).catch(function () { link.hidden = false; }); });
    var stop = el('button', null, 'Not now'); stop.type = 'button';
    stop.addEventListener('click', cancel);
    var link = el('input', 'room-share-box'); link.readOnly = true; link.value = url || ''; link.hidden = true; link.setAttribute('aria-label', 'Link to open in your browser');
    if (again) box.appendChild(again);
    box.appendChild(stop); box.appendChild(link);
    var PC = root.PanelControls;
    if (PC && PC.upgrade) { if (again) PC.upgrade(again, 'outline small'); PC.upgrade(stop, 'text small'); }
    if (top && top.nextSibling) host.insertBefore(box, top.nextSibling); else host.appendChild(box);
    return { box: box, link: link };
  }
  function drive() { return pair('drive', {}); }
  // A session sent from the planning page (Run in Zoom): this panel shows a
  // code, the person types it there, and the page hands over Drive and the
  // one session file. Resolves { token, expires_in, scope, email } and the file.
  function launch() {
    return pair('launch', { line: 'On the planning page, press Run in Zoom and type the code', host: document.querySelector('[data-launch-host]') }).then(function (j) { return j; });
  }
  // Signing in (Z19d): the browser makes a humanshaped.org session for this
  // hand-off alone and leaves it under the pairing; the app takes it once.
  function signin(words) { return pair('signin', words || {}); }
  function pair(kind, words) {
    if (pending) return pending;
    var NO = kind === 'signin' ? 'You are not signed in yet.' : kind === 'launch' ? 'The session was not sent.' : 'Drive was not connected.';
    pending = fetch('/handoff', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: kind }) }).then(function (r) {
      if (!r.ok) throw new Error('The hand-off to your browser could not start.');
      return r.json();
    }).then(function (p) {
      var url = kind === 'launch' ? null : 'https://humanshaped.org/zoom/connect/?p=' + encodeURIComponent(p.id) + '&c=' + encodeURIComponent(p.code) + (kind === 'signin' ? '&k=signin' : '');
      return new Promise(function (resolve, reject) {
        var done = false, timer = null, started = Date.now(), ui = null;
        function finish(fn, v) { if (done) return; done = true; clearTimeout(timer); if (ui) ui.box.remove(); fn(v); }
        ui = card(p.code, url, function () { finish(reject, new Error(NO)); }, words);
        if (url) open(url).catch(function () { ui.link.hidden = false; ui.link.select(); });
        (function poll() {
          if (done) return;
          if (Date.now() - started > WAIT_MS) return finish(reject, new Error(kind === 'signin' ? 'The browser did not sign in in time. Try again.' : kind === 'launch' ? 'No session came from the planning page in time. Try again.' : 'The browser did not connect Drive in time. Try again.'));
          fetch('/handoff/' + encodeURIComponent(p.id) + '?s=' + encodeURIComponent(p.secret), { cache: 'no-store' })
            .then(function (r) { return r.json(); })
            .then(function (j) {
              if (kind === 'drive' && j && j.google && j.google.token) return finish(resolve, j.google);
              if (kind === 'launch' && j && j.google && j.google.token && j.file && j.file.id) return finish(resolve, j);
              if (kind === 'signin' && j && j.session && j.session.refresh_token) return finish(resolve, j.session);
              if (j && j.error) return finish(reject, new Error('The hand-off ended. Try again.'));
              timer = setTimeout(poll, EVERY_MS);
            }, function () { timer = setTimeout(poll, EVERY_MS * 2); });
        })();
      });
    });
    pending.then(function () { pending = null; }, function () { pending = null; });
    return pending;
  }
  root.HSZoomHandoff = { active: function () { return inZoom; }, drive: drive, signin: signin, launch: launch };
})(typeof window !== 'undefined' ? window : this);
