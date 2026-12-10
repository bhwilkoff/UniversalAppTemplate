// The stage as the Zoom meeting's main screen (ADDON-DESIGN.md, "In Zoom",
// rule 14). Only on /addon/stage/?...&immersive=1, which zoom/index.html
// opens when Zoom runs the host's app in its Immersive context; anywhere else,
// Meet's stage included, this does nothing. Immersive is the host's own view,
// so the stage shares itself with Zoom's shareApp, which every participant
// sees on a computer, a phone, or the web client (research/zoom/Z17). The host
// gets one control, Take the stage down, which stops the share and Immersive.
(function () {
  if (!/[?&]immersive=1(&|$)/.test(location.search) || !/[?&]in=zoom(&|$)/.test(location.search)) return;
  document.documentElement.classList.add('zoom-immersive');
  var s = document.createElement('script');
  s.src = 'https://appssdk.zoom.us/sdk.min.js';
  s.onload = function () {
    var Z = window.zoomSdk;
    if (!Z) return;
    Z.config({ version: '0.16', capabilities: ['getUserContext', 'closeRenderingContext', 'shareApp'] }).then(function () { return Z.getUserContext(); }).then(function (u) {
      if (!u || (u.role !== 'host' && u.role !== 'coHost')) return;
      var sharing = false;
      // Everyone sees the stage: Zoom shares this view as the meeting's screen share.
      Z.shareApp({ action: 'start', withSound: true }).then(function () { sharing = true; console.log('[zoom-immersive] sharing the stage'); }, function (e) {
        console.log('[zoom-immersive] share refused: ' + JSON.stringify({ code: e && e.code, message: e && e.message }));
      });
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'zoom-immersive-close';
      b.textContent = 'Take the stage down';
      b.addEventListener('click', function () {
        b.disabled = true;
        (sharing ? Z.shareApp({ action: 'stop' }).catch(function () {}) : Promise.resolve()).then(function () { return Z.closeRenderingContext(); })
          .catch(function (e) { b.disabled = false; b.textContent = 'Zoom kept it up: ' + ((e && e.message) || 'refused'); });
      });
      document.body.appendChild(b);
    }).catch(function (e) { console.log('[zoom-immersive] ' + ((e && e.message) || e)); });
  };
  // Diagnostics for this meeting's room, when switched on (tools/diag.sh).
  var code = (location.search.match(/[?&]room=([a-z]{3}-[a-z]{4}-[a-z]{3})/) || [])[1];
  if (code) { var dg = document.createElement('script'); dg.src = '/assets/diag.js?v=20261130j'; dg.onload = function () { if (window.HSDiag) window.HSDiag.code(code); }; document.head.appendChild(dg); }
  document.head.appendChild(s);
})();
