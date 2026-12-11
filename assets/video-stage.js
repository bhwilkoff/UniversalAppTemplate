// Video together on one main stage (ADDON-DESIGN.md, "Video together";
// research/sessions-loop/R4-synced-video.md). The stage plays its own copy of
// the room's video and steers it toward the room's state; the rules are in
// VideoSyncLib, and this file is the players and the stage's few controls.
//
// VideoStage.mount(box, { send, lead, now }) -> { update(state, lead), time(m), reconnected(), destroy() }
//   send(m)    sends a message to the call's room ({ t: 'time' } and { t: 'vreport' })
//   lead       true on the leader's own stage, whose reports are not counted
//   now()      this device's steady clock in ms (performance.now by default)
// update() takes the room's video state ({ src, name, playing, pos, rate, at, seq });
// time() takes the room's answer to a timed ping ({ c, s }).
(function () {
  var V = window.VideoSyncLib;
  var CHECK_MS = 500, REPORT_MS = 4000, PING_MS = 60000;
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function btn(text, cls, fn) { var b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; }
  var diagOn = /[?&]vdiag\b/.test(location.search);

  // ---- players: one small adapter each (play, pause, seek, time, setRate) ----

  // Our own <video>, for a file or an archive.org item.
  function fileAdapter(holder, url, name, events) {
    var v = document.createElement('video');
    v.playsInline = true; v.preload = 'auto'; v.controls = false; v.className = 'vt-video';
    v.setAttribute('aria-label', name || 'The video');
    var tries = 0, lastGood = 0;
    v.src = url;
    holder.appendChild(v);
    ['waiting', 'stalled'].forEach(function (e) { v.addEventListener(e, function () { events.buffering(true); }); });
    ['playing', 'canplay', 'seeked'].forEach(function (e) { v.addEventListener(e, function () { events.buffering(false); }); });
    v.addEventListener('seeked', function () { events.landed(); });
    v.addEventListener('timeupdate', function () { if (v.currentTime > 0) lastGood = v.currentTime; });
    // A dropped connection reloads at the place it reached (resilient-media-streaming).
    v.addEventListener('error', function () {
      if (tries >= 3) return events.failed();
      tries += 1;
      setTimeout(function () { var at = lastGood; v.src = url; v.load(); try { v.currentTime = at; } catch (e) {} events.retry(); }, 1000 * tries);
    });
    return {
      kind: 'file',
      play: function () { try { return Promise.resolve(v.play()); } catch (e) { return Promise.reject(e); } },
      pause: function () { try { v.pause(); } catch (e) {} },
      seek: function (t) { try { v.currentTime = Math.max(0, t); } catch (e) {} },
      time: function () { return v.currentTime || 0; },
      duration: function () { return isFinite(v.duration) ? v.duration : 0; },
      paused: function () { return v.paused; },
      setRate: function (r) { if (Math.abs(v.playbackRate - r) > 0.001) v.playbackRate = r; },
      controls: function (on) { v.controls = !!on; },
      element: v,
      destroy: function () { try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) {} v.remove(); }
    };
  }

  // YouTube's own player through its IFrame API. Nothing of ours covers it
  // (YouTube's required minimum functionality), and the first press must be
  // on its own play button, since ours cannot unlock a frame inside ours.
  var ytReady = null;
  // In this site's own panel the stage is a frame; its words go to the
  // panel's console, whose diagnostics carry them (research/zoom).
  function say(m) { try { (window.parent !== window && window.parent.console ? window.parent.console : console).log(m); } catch (e) { console.log(m); } }
  function loadYouTube() {
    if (ytReady) return ytReady;
    ytReady = new Promise(function (ok, no) {
      if (window.YT && window.YT.Player) return ok(window.YT);
      var prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = function () { if (prev) try { prev(); } catch (e) {} ok(window.YT); };
      var s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.async = true;
      s.onerror = function () { ytReady = null; no(new Error('YouTube did not load')); };
      document.head.appendChild(s);
      setTimeout(function () { if (!(window.YT && window.YT.Player)) no(new Error('YouTube did not load')); }, 15000);
    });
    return ytReady;
  }
  function youtubeAdapter(holder, id, events) {
    var p = null, ready = false, state = -1, ours = 0, mount = el('div', 'vt-yt');
    holder.appendChild(mount);
    var host = el('div'); mount.appendChild(host);
    loadYouTube().then(function (YT) {
      p = new YT.Player(host, {
        videoId: id, width: '100%', height: '100%',
        playerVars: { playsinline: 1, rel: 0, origin: location.origin, enablejsapi: 1 },
        events: {
          onReady: function () { ready = true; try { p.getIframe().setAttribute('referrerpolicy', 'strict-origin-when-cross-origin'); } catch (e) {} events.ready(); },
          onStateChange: function (e) {
            state = e.data;
            if (state === 1) { events.unlocked(); events.buffering(false); events.landed(); }
            if (state === 3) events.buffering(true);
            // A pause nobody here asked for is the person's own (YouTube's controls).
            if (state === 2 && Date.now() - ours > 1500) events.ownPause();
          },
          onAutoplayBlocked: function () { events.refused(); },
          onError: function (e) { say('[video] youtube error ' + (e && e.data)); events.failed(e && e.data); }
        }
      });
    }, function (err) { say('[video] youtube did not load: ' + (err && err.message)); events.failed(); });
    function mark() { ours = Date.now(); }
    return {
      kind: 'youtube',
      play: function () { if (!ready) return Promise.resolve(); mark(); p.playVideo(); return Promise.resolve(); },
      pause: function () { if (ready) { mark(); p.pauseVideo(); } },
      seek: function (t) { if (ready) { mark(); p.seekTo(Math.max(0, t), true); } },
      time: function () { return ready && p.getCurrentTime ? p.getCurrentTime() || 0 : 0; },
      duration: function () { return ready && p.getDuration ? p.getDuration() || 0 : 0; },
      paused: function () { return state !== 1 && state !== 3; },
      setRate: function (r) { if (ready && p.getPlaybackRate && p.getPlaybackRate() !== r) p.setPlaybackRate(r); },
      controls: function () {},
      destroy: function () { try { if (p) p.destroy(); } catch (e) {} mount.remove(); }
    };
  }

  // ---- the stage's player, following the room ----

  function mount(box, o) {
    o = o || {};
    var now = o.now || function () { return performance.now(); };
    var lead = !!o.lead, state = null, srcKey = null, player = null, unlocked = false, needsPress = false, own = false;
    var ended = false, buffering = false, failed = false, nudging = false, seekLead = null, seekAt = 0, lastOff = 0, rateNow = 1;
    var samples = [], clock = null, pingTimer = null, loop = null, reportTimer = null, alive = true;

    var wrap = el('div', 'vt');
    var stageArea = el('div', 'vt-player');
    var press = el('div', 'vt-press');
    var join = btn('Join the video', 'btn-primary vt-join', function () { pressed(); });
    press.appendChild(join);
    var bar = el('div', 'vt-bar');
    var name = el('strong', 'vt-name');
    var line = el('span', 'vt-line'); line.setAttribute('role', 'status');
    var away = btn('Watching on my own', 'btn-secondary small', function () { setOwn(true); });
    var back = btn('Back to the class', 'btn-primary small', function () { setOwn(false); });
    var catchUp = btn('Press to catch up', 'btn-primary small', function () { pressed(); });
    var open = el('a', 'stage-app-open vt-open', 'Open the video'); open.target = '_blank'; open.rel = 'noopener';
    var diag = el('span', 'vt-diag'); diag.hidden = !diagOn;
    var acts = el('div', 'vt-acts');
    acts.appendChild(catchUp); acts.appendChild(away); acts.appendChild(back); acts.appendChild(open);
    bar.appendChild(name); bar.appendChild(line); bar.appendChild(acts); bar.appendChild(diag);
    wrap.appendChild(stageArea); wrap.appendChild(bar);
    box.replaceChildren(wrap);

    // The room's clock: a few timed pings now, then one a minute; until an
    // answer comes, this device's own clock stands in.
    function ping() { o.send({ t: 'time', c: now() }); }
    function pings() { [0, 250, 500, 900, 1400].forEach(function (d) { setTimeout(function () { if (alive) ping(); }, d); }); }
    function roomNow() { return now() + (clock ? clock.offset : Date.now() - now()); }
    function want() { return V.expected(state, roomNow()); }

    var events = {
      buffering: function (b) { buffering = b; draw(); },
      landed: function () { if (seekAt) { seekLead = V.nextLead(seekLead, (now() - seekAt) / 1000); seekAt = 0; } },
      retry: function () { if (window.console) console.log('[video] reloading after a network error'); },
      failed: function () { failed = true; draw(); },
      ready: function () { draw(); },
      unlocked: function () { if (!unlocked) { unlocked = true; needsPress = false; follow(true); } else if (needsPress) { needsPress = false; follow(true); } draw(); },
      refused: function () { needsPress = true; draw(); },
      ownPause: function () { if (state && state.playing && unlocked && !own) setOwn(true, true); }
    };

    function setSource() {
      var s = state.src, key = s.kind + ':' + (s.id || '') + ':' + (s.url || '');
      if (key === srcKey) return;
      srcKey = key; failed = false; unlocked = false; needsPress = false; own = false; nudging = false; buffering = false;
      if (player) player.destroy();
      player = null;
      stageArea.replaceChildren();
      wrap.classList.toggle('is-youtube', s.kind === 'youtube');
      if (s.kind === 'youtube') { player = youtubeAdapter(stageArea, s.id, events); draw(); return; }
      stageArea.appendChild(press);
      var mine = key;
      resolve(s).then(function (url) {
        if (!alive || srcKey !== mine) return;
        player = fileAdapter(stageArea, url, state.name, events);
        stageArea.appendChild(press);
        draw();
      }, function () { if (srcKey === mine) { failed = true; draw(); } });
      draw();
    }
    // An archive.org item without a file named plays the file its metadata
    // says is best (internet-archive-source, section 4).
    function resolve(s) {
      if (s.url) return Promise.resolve(s.url);
      if (s.kind !== 'archive') return Promise.reject(new Error('no address'));
      return fetch('https://archive.org/metadata/' + encodeURIComponent(s.id)).then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).then(function (md) {
        var f = V.pickArchiveFile(md);
        if (!f) throw new Error('no playable file');
        s.file = f;
        return V.archiveUrl(s.id, f);
      });
    }

    // The one press: play() from the press itself unlocks this stage, then it
    // goes where the room is (and pauses again if the room is paused).
    function pressed() {
      if (!player || player.kind === 'youtube') return;
      var p = player;
      p.seek(want());
      p.play().then(function () {
        unlocked = true; needsPress = false;
        if (!state.playing) p.pause();
        follow(true); draw();
      }, function (e) { if (window.console) console.log('[video] the press did not start the video: ' + (e && e.name)); needsPress = true; draw(); });
    }
    function setOwn(on, byPlayer) {
      own = !!on;
      if (player) player.controls(own);
      if (!own && player) { player.setRate(state ? state.rate : 1); nudging = false; follow(true); }
      if (window.console) console.log('[video] ' + (own ? 'watching on my own' + (byPlayer ? ' (paused in the player)' : '') : 'back to the class'));
      draw(); report();
    }

    // Every half second: go where the room is.
    function follow(fresh) {
      if (!alive || !state || !player || own || failed || (!unlocked && player.kind !== 'youtube')) return;
      if (player.kind === 'youtube' && !unlocked) return;
      var w = want(), local = player.time(), dur = player.duration ? player.duration() : 0;
      lastOff = w - local;
      ended = V.atEnd(w, dur);
      if (ended) {
        if (!player.paused()) player.pause();
        if (Math.abs(local - dur) > 1) player.seek(Math.max(0, dur - 0.05));
        nudging = false; lastOff = 0;
        return draw();
      }
      if (!state.playing) {
        if (!player.paused()) player.pause();
        if (Math.abs(lastOff) > 0.25) { player.seek(w); }
        player.setRate(state.rate); nudging = false; rateNow = state.rate;
        return draw();
      }
      if (player.paused() && !buffering) {
        player.play().then(function () { if (needsPress) { needsPress = false; draw(); } }, function (e) {
          if (e && e.name === 'NotAllowedError') { needsPress = true; if (window.console) console.log('[video] a later play was refused; asking for a press'); draw(); }
        });
      }
      if (buffering) return draw();
      var d = V.steer(player.kind, local, w, state.rate, nudging, seekLead);
      // Right after the leader moved the room, half a second off is a jump.
      if (fresh && d.act !== 'seek' && Math.abs(lastOff) > 0.5) d = { act: 'seek', to: w + (seekLead == null ? V.POLICY.lead : seekLead) * state.rate };
      // A seek takes a moment to show in the player's time; a second one in
      // that moment jumped twice (seen with YouTube in the real call).
      if (d.act === 'seek' && seekAt && now() - seekAt < 1000) return draw();
      if (d.act === 'seek') { seekAt = now(); player.seek(d.to); nudging = false; rateNow = state.rate; player.setRate(state.rate); if (window.console) console.log('[video] jumped ' + lastOff.toFixed(2) + ' s to ' + d.to.toFixed(2)); }
      else if (d.act === 'rate') { player.setRate(d.rate); rateNow = d.rate; nudging = d.nudging; }
      else if (Math.abs(rateNow - state.rate) > 0.001) { player.setRate(state.rate); rateNow = state.rate; }
      draw();
    }

    function status() { return V.statusOf({ ended: ended, needsPress: !unlocked || needsPress, own: own, buffering: buffering, off: lastOff }); }
    function report() { if (state && alive) o.send({ t: 'vreport', s: status(), off: Math.round(lastOff * 100) / 100, lead: lead || undefined }); }

    function draw() {
      if (!state) return;
      var yt = state.src.kind === 'youtube';
      name.textContent = state.name || '';
      name.hidden = !state.name;
      press.hidden = yt || unlocked || failed || !player;
      join.textContent = 'Join the video';
      catchUp.hidden = !(unlocked && needsPress && !yt && !own);
      away.hidden = own || failed || !unlocked;
      back.hidden = !own;
      open.hidden = !failed;
      open.href = V.openLink(state.src, want()) || '#';
      line.textContent = failed ? 'This video will not play here.'
        : yt && !unlocked ? 'Press play to join the class.'
        : yt && needsPress ? 'Press play to catch up.'
        : !player ? 'Loading the video…'
        : !unlocked ? ''
        : own ? 'Only your stage has moved.'
        : buffering ? 'Loading…'
        : ended ? 'The video has ended.'
        : !state.playing ? 'Paused by the leader.' : '';
      line.hidden = !line.textContent;
      if (diagOn) diag.textContent = [state.src.kind, status(), 'off ' + lastOff.toFixed(2), 'rate ' + rateNow, 'clock ' + (clock ? Math.round(clock.offset) + '±' + Math.round(clock.rtt / 2) : 'local'), 'lead ' + (seekLead == null ? '-' : seekLead)].join(' · ');
    }

    pings();
    pingTimer = setInterval(ping, PING_MS);
    loop = setInterval(function () { follow(false); }, CHECK_MS);
    reportTimer = setInterval(report, REPORT_MS);
    if (window.HSDiag) window.HSDiag.state('video', function () { return state ? { src: state.src.kind, status: status(), off: lastOff, rate: rateNow, clock: clock, lead: seekLead, seq: state.seq } : null; });

    return {
      update: function (s, isLead) {
        if (!s || !s.src) return;
        if (isLead != null) lead = !!isLead;
        var moved = !state || s.seq !== state.seq;
        state = s;
        setSource();
        if (moved) follow(true);
        draw();
      },
      time: function (m) {
        if (!m || !isFinite(m.c) || !isFinite(m.s)) return;
        samples.push({ sent: m.c, back: now(), server: m.s });
        if (samples.length > 12) samples.shift();
        clock = V.offsetOf(samples);
      },
      reconnected: function () { samples = []; pings(); },
      state: function () { return { status: status(), off: lastOff, rate: rateNow, own: own, unlocked: unlocked, clock: clock, time: player ? player.time() : 0 }; },
      destroy: function () {
        alive = false;
        clearInterval(pingTimer); clearInterval(loop); clearInterval(reportTimer);
        if (player) player.destroy();
        box.replaceChildren();
      }
    };
  }

  window.VideoStage = { mount: mount };
})();
