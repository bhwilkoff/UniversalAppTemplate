// Links and windows in a Zoom meeting (research/zoom, batch B). Zoom's app
// frame opens no windows and follows no new-tab links, so every verb that
// opens something (a learner's app in its own tab, Open it on my screen, a
// guide, GitHub) would do nothing there. In Zoom only, window.open and links
// that open a new tab go to the person's own browser through Zoom's openUrl;
// this site's own pages open on humanshaped.org, where the person is signed
// in. The return value stands in for a window, so callers that check for a
// blocked window carry on. Anywhere without in=zoom this file does nothing.
(function (root) {
  if (!/[?&]in=zoom(&|$)/.test(location.search)) return;
  var SITE = 'https://humanshaped.org';
  function outward(href) {
    var u;
    try { u = new URL(href, location.href); } catch (e) { return null; }
    if (!/^https?:$/.test(u.protocol)) return null;
    if (u.origin === location.origin) u = new URL(u.pathname + u.search + u.hash, SITE);
    return u.href;
  }
  function open(href) {
    var url = outward(href);
    var Z = root.zoomSdk;
    if (!url || !Z || !Z.openUrl) return false;
    try { Promise.resolve(Z.openUrl({ url: url })).catch(function (e) { console.log('[zoom-links] openUrl refused: ' + (e && e.message)); }); } catch (e) { return false; }
    return true;
  }
  var native = root.open;
  root.open = function (href, name, features) {
    if (href && open(href)) return { closed: false, close: function () { this.closed = true; }, focus: function () {}, postMessage: function () {}, location: { href: String(href) } };
    return native ? native.apply(root, arguments) : null;
  };
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0) return;
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a || a.target !== '_blank') return;
    if (open(a.href)) e.preventDefault();
  }, true);
  // What Zoom's frame can show: the app's domain allow list in the
  // Marketplace (Surface, Domain allow list; keep the two the same). A site
  // off the list would be a blank frame on the stage, so the site check the
  // panel asks (the rooms Worker's /frame) answers "refuses" for it, and the
  // panel offers it as a tab, which opens in each person's browser.
  var FRAMES = ['humanshaped.org', 'humanshaped-zoom.benwilkoff.workers.dev', 'zoom.humanshaped.org', 'sessions.humanshaped.org', 'humanshaped-rooms.benwilkoff.workers.dev', 'humanshaped-video.benwilkoff.workers.dev', 'humanshaped-ideas.benwilkoff.workers.dev',
    'www.youtube.com', '*.youtube.com', 'www.youtube-nocookie.com', 'archive.org', '*.archive.org', 'docs.google.com', 'drive.google.com', '*.github.io'];
  function frames(href) {
    var h, u;
    try { u = new URL(href); h = u.hostname; } catch (e) { return false; }
    // Ideas at Play's models are framed; its own pages send X-Frame-Options: DENY (a blank stage, December 11, 2026).
    if (h === 'ideasatplay.org') return /^\/play\//.test(u.pathname);
    return FRAMES.some(function (d) { return d.charAt(0) === '*' ? h.slice(-(d.length - 1)) === d.slice(1) : h === d; });
  }
  var nativeFetch = root.fetch;
  if (nativeFetch) root.fetch = function (input, init) {
    var u = typeof input === 'string' ? input : input && input.url;
    var m = u && /\/frame\?url=([^&]+)/.exec(u);
    if (m) {
      var target = decodeURIComponent(m[1]);
      if (!frames(target)) return Promise.resolve(new Response(JSON.stringify({ ok: false, why: 'refuses', zoom: true }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    }
    return nativeFetch.apply(root, arguments);
  };
  root.HSZoomLinks = { open: open, outward: outward, frames: frames };
})(typeof window !== 'undefined' ? window : this);
