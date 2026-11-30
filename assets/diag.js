// Seeing inside the add-on while building and testing it (ADDON-DESIGN.md,
// "Seeing inside the add-on"). Meet runs the add-on in frames no outside tool
// can read, so when the holder of the key switches one call on
// (tools/diag.sh), this frame sends what it logs, its errors and failed
// requests, and on request a snapshot of what it shows, to the rooms worker.
// Off by default for every call. Only a leader's panel, or a signed-in host's,
// asks whether it is on; the stage joins when its panel tells it. While on, a
// small dot in the corner says so.
//
//   HSDiag.code('abc-defg-hij')    this frame's call (the panel, when it knows it)
//   HSDiag.state('name', fn)       what fn() returns goes into every snapshot
//   HSDiag.heard(payload)          true when a frame message was diagnostics' own
//   HSDiag.toStage(send)           how the panel tells its stage (send(payload))
(function () {
  var W = 'https://humanshaped-rooms.benwilkoff.workers.dev', CODE = /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/;
  var path = location.pathname, frame = /\/stage\//.test(path) ? 'stage' : /^\/room\//.test(path) ? 'room' : 'panel';
  var id = Math.random().toString(36).slice(2, 8), code = null, on = false, buf = [], providers = {}, dot = null, lastAsk = null, timer = 0, stageSend = null, polling = false;
  function fmt(x) {
    if (x instanceof Error) return x.message + (x.stack ? ' | ' + String(x.stack).split('\n').slice(1, 3).join(' ').trim() : '');
    if (typeof x === 'object') { try { return JSON.stringify(x).slice(0, 1500); } catch (e) { return String(x); } }
    return String(x);
  }
  // Kept from the first moment, cheaply, so a call switched on later still
  // shows how this frame started.
  function push(k, m) { buf.push({ t: Date.now(), f: frame, id: id, k: k, m: String(m).slice(0, 4000) }); if (buf.length > 300) buf.shift(); }
  ['log', 'info', 'warn', 'error'].forEach(function (n) {
    var o = console[n];
    console[n] = function () { try { push(n, Array.prototype.map.call(arguments, fmt).join(' ')); } catch (e) {} return o.apply(console, arguments); };
  });
  window.addEventListener('error', function (e) { push('error', (e.message || 'error') + ' @ ' + String(e.filename || '').split('/').pop() + ':' + e.lineno); });
  window.addEventListener('unhandledrejection', function (e) { push('error', 'unhandled: ' + fmt(e.reason)); });
  // Requests that failed or were refused, by address without its query (no tokens).
  // f0 is the browser's own fetch, which diagnostics use for themselves.
  var f0 = window.fetch;
  if (f0) {
    window.fetch = function (input, init) {
      var url = String(input && input.url || input).split('?')[0], method = (init && init.method) || 'GET';
      if (url.indexOf(W + '/diag/') === 0) return f0.apply(this, arguments);
      return f0.apply(this, arguments).then(function (r) { if (!r.ok) push('net', method + ' ' + r.status + ' ' + url); return r; }, function (e) { push('net', method + ' failed ' + url + ' ' + fmt(e)); throw e; });
    };
  }
  function versions() {
    return Array.prototype.map.call(document.querySelectorAll('script[src*="/assets/"]'), function (s) { return s.getAttribute('src').replace('/assets/', ''); }).join(' ');
  }
  function snapshot() {
    var st = {};
    Object.keys(providers).forEach(function (k) { try { st[k] = providers[k](); } catch (e) { st[k] = 'error: ' + e.message; } });
    var buttons = Array.prototype.filter.call(document.querySelectorAll('button, a[href], [role="button"], input, select, textarea'), function (b) { return b.offsetParent !== null; })
      .slice(0, 120).map(function (b) { return (b.tagName.toLowerCase() + ': ' + (b.getAttribute('aria-label') || b.textContent || b.value || b.placeholder || '').trim().replace(/\s+/g, ' ')).slice(0, 80); });
    var keys = []; try { keys = Object.keys(localStorage); } catch (e) {}
    return JSON.stringify({ frame: frame, path: path, size: innerWidth + 'x' + innerHeight, versions: versions(), state: st, text: (document.body ? document.body.innerText : '').replace(/\n{3,}/g, '\n\n').slice(0, 30000), controls: buttons, storageKeys: keys });
  }
  function mark() {
    if (on && !dot) {
      dot = document.createElement('div');
      dot.title = 'Diagnostics are on in this call, for testing';
      dot.setAttribute('aria-hidden', 'true');
      dot.style.cssText = 'position:fixed;left:3px;bottom:3px;width:6px;height:6px;border-radius:50%;background:#F2C879;z-index:2147483647;pointer-events:none;opacity:.8';
      document.documentElement.appendChild(dot);
    } else if (!on && dot) { dot.remove(); dot = null; }
  }
  function flush() {
    if (!on || !code || !buf.length) return;
    var out = buf.splice(0, buf.length);
    f0Post(out);
  }
  function f0Post(out) {
    try { (f0 || fetch)(W + '/diag/' + code + '?op=log', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify(out), keepalive: out.length < 40 }).catch(function () {}); } catch (e) {}
  }
  function poll() {
    clearTimeout(timer);
    if (!code) return;
    (f0 || fetch)(W + '/diag/' + code + '?op=state').then(function (r) { return r.json(); }).then(function (s) {
      var was = on; on = !!s.on; mark();
      if (on && !was) push('info', 'diagnostics on: ' + frame + ' ' + innerWidth + 'x' + innerHeight + ' ' + versions());
      // Again at every check while on, since a stage can open, or open again, at any time.
      if (on && stageSend) stageSend(JSON.stringify({ type: 'hs-diag', code: code }));
      if (on && s.ask && s.ask.id !== lastAsk) { lastAsk = s.ask.id; buf.push({ t: Date.now(), f: frame, id: id, k: 'snap', m: snapshot() }); }
      flush();
    }, function () {}).then(function () { timer = setTimeout(poll, on ? 3000 : 60000); });
  }
  window.HSDiag = {
    code: function (c) { if (!CODE.test(String(c || '')) || c === code) return; code = c; poll(); },
    state: function (name, fn) { providers[name] = fn; },
    toStage: function (send) { stageSend = send; if (on) send(JSON.stringify({ type: 'hs-diag', code: code })); },
    heard: function (payload) {
      var m; try { m = JSON.parse(payload); } catch (e) { return false; }
      if (!m || m.type !== 'hs-diag') return false;
      window.HSDiag.code(m.code);
      return true;
    }
  };
})();
