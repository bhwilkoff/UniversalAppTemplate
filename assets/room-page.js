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
  window.OpenRoom.mount({ root: root, code: code, side: null, stageHere: true, name: '' });

  var box = document.querySelector('[data-room-stage]');
  var f = document.createElement('iframe');
  f.className = 'room-stage-frame';
  f.title = 'The main stage';
  f.src = '/addon/stage/?room=' + code;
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
  size.addEventListener('click', function () {
    var big = !page.classList.contains('is-big');
    page.classList.toggle('is-big', big);
    size.setAttribute('aria-pressed', String(big));
    size.textContent = big ? 'Smaller stage' : 'Larger stage';
    scale();
  });
})();
