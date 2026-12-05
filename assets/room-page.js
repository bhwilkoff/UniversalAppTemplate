// An open room's own page, /room/?abc-defg-hij (ADDON-DESIGN.md, "Open rooms").
// Meet's phone apps run no web add-on (measured November 28, 2026: Android
// runs only add-ons built as Android apps, iOS none), so a person on a phone
// opens this beside the call: the main stage in a frame and the side panel
// under it, one person in the room. With no code, it asks for the call's.
(function () {
  var R = window.RoomLib;
  var code = R.codeOfSearch(location.search);
  var ask = document.querySelector('[data-room-ask]');
  var page = document.querySelector('[data-room-page]');

  if (!code) {
    ask.hidden = false;
    var form = document.querySelector('[data-room-ask-form]'), err = document.querySelector('[data-room-ask-error]');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var c = R.typed(form.code.value);
      err.hidden = !!c;
      if (c) location.assign('/room/?' + c);
    });
    return;
  }

  page.hidden = false;
  var root = document.querySelector('[data-addon]');
  // The panel first: it makes this browser's room key, which the stage in
  // the frame then reads, so the room counts one person and not two.
  root.querySelector('[data-state="open"]').hidden = false;
  // In a breakout room's call, the panel's word on the rooms' clock and the
  // call back reaches the stage in the frame through this page, since there
  // is no Meet here to carry it; a stage that loads later hears the last one.
  var f = document.createElement('iframe'), lastRoom = null;
  function toFrame() { if (lastRoom && f.contentWindow) try { f.contentWindow.postMessage(lastRoom, location.origin); } catch (e) {} }
  window.OpenRoom.mount({ root: root, code: code, side: null, stageHere: true, name: '', toStage: function (k, data) {
    var m = R.toRoomPage(k, data);
    if (m) { lastRoom = m; toFrame(); }
  } });

  var box = document.querySelector('[data-room-stage]');
  f.addEventListener('load', toFrame);
  f.className = 'room-stage-frame';
  f.title = 'The main stage';
  // The stage's own stamp, bumped with addon-stage.js, so a browser that
  // kept an older stage page (Pages lets it for ten minutes) loads this one.
  f.src = '/addon/stage/?room=' + code + '&v=20261204so';
  f.allow = 'fullscreen; clipboard-write';
  box.insertBefore(f, box.firstChild);

  // A stage narrower than a laptop's is drawn at a small laptop's size and
  // scaled down whole, so a question and its choices keep their layout (at
  // a phone's own size the choices ran off the stage). Larger stage gives
  // it most of the screen at its own size.
  var W = 640, H = 360;
  function scale() {
    var w = box.clientWidth, small = w < W && !page.classList.contains('is-big');
    f.style.width = small ? W + 'px' : '';
    f.style.height = small ? H + 'px' : '';
    f.style.transform = small ? 'scale(' + (w / W) + ')' : '';
  }
  if (window.ResizeObserver) new ResizeObserver(scale).observe(box);
  scale();
  var size = document.querySelector('[data-room-size]');
  function setBig(big) {
    page.classList.toggle('is-big', big);
    size.setAttribute('aria-pressed', String(big));
    size.textContent = big ? 'Smaller stage' : 'Larger stage';
    scale();
  }
  // Drawing together or a website on the stage is used with one's hands, and a
  // video is watched (Video together), so
  // the stage grows for it on its own; a person's own choice wins until the
  // stage shows something else.
  var HANDS = ['roomdraw', 'page', 'video'], mode = '', grew = false, chose = false;
  size.addEventListener('click', function () { chose = true; grew = false; setBig(!page.classList.contains('is-big')); });
  window.addEventListener('message', function (e) {
    var d = e.data;
    if (e.source !== f.contentWindow || e.origin !== location.origin || !d || d.hsRoomPage !== 'mode') return;
    toFrame();
    if (d.mode === mode) return;
    mode = d.mode;
    if (box.clientWidth >= W && !page.classList.contains('is-big')) return;
    var hands = HANDS.indexOf(mode) >= 0;
    if (hands && !chose && !page.classList.contains('is-big')) { grew = true; setBig(true); }
    else if (!hands && grew) { grew = false; setBig(false); }
    if (!hands) chose = false;
  });
})();
