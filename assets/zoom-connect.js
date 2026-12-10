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
  button.addEventListener('click', function () {
    button.disabled = true;
    status.textContent = 'Connecting your Drive…';
    window.MyDrive.connect({}).then(function () {
      var t = window.MyDrive.shareable(window.MyDrive.held());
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
  });
})();
