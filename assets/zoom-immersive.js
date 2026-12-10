// The stage as a Zoom meeting's canvas (Z15c; ADDON-DESIGN.md, "In Zoom",
// rule 14). Only on /addon/stage/?...&immersive=1, which zoom/index.html
// opens when Zoom runs the app in its Immersive context; anywhere else,
// Meet's stage included, this does nothing. The host gets one control, to
// take the stage down; Zoom gives everyone else their own way out.
(function () {
  if (!/[?&]immersive=1(&|$)/.test(location.search) || !/[?&]in=zoom(&|$)/.test(location.search)) return;
  document.documentElement.classList.add('zoom-immersive');
  var s = document.createElement('script');
  s.src = 'https://appssdk.zoom.us/sdk.min.js';
  s.onload = function () {
    var Z = window.zoomSdk;
    if (!Z) return;
    Z.config({ version: '0.16', capabilities: ['getUserContext', 'closeRenderingContext'] }).then(function () { return Z.getUserContext(); }).then(function (u) {
      if (!u || (u.role !== 'host' && u.role !== 'coHost')) return;
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'zoom-immersive-close';
      b.textContent = 'Take the stage down';
      b.addEventListener('click', function () {
        b.disabled = true;
        Z.closeRenderingContext().catch(function (e) { b.disabled = false; b.textContent = 'Zoom kept it up: ' + ((e && e.message) || 'refused'); });
      });
      document.body.appendChild(b);
    }).catch(function (e) { console.log('[zoom-immersive] ' + ((e && e.message) || e)); });
  };
  document.head.appendChild(s);
})();
