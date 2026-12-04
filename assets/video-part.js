// Video together, in the panel (ADDON-DESIGN.md, "Video together"): the
// leader's controls for a video part, and a learner's Mark this moment. The
// panel's part card calls these; this file never reaches into addon.js or
// open-room.js, and draws only into the box it is given.
//
//   VideoPart.panelActions(box, ctx)    the card for whoever leads (ctx.leading)
//                                       or, for anyone else, learnerActions
//   VideoPart.learnerActions(box, ctx)  Mark this moment, for a learner
//   VideoPart.sourceOf(part)            the video a part names, or null
//
// ctx, made by the panel each time it draws the card:
//   send(type, data)  sends { t: type, ...data } to the call's room: an open
//                     room's own RoomClient, or a cohort's CohortRoom.send
//   part              the part on now: a Plan part { kind: 'video', title, url },
//                     or anything with a url (and a title)
//   room()            the room's newest public state (room.video, room.show),
//                     or null before it arrives
//   leading           true for whoever leads the call
//   saveMark(mark)    optional, for a learner signed in to a cohort:
//                     mark = { video_src, video_at, word } -> Promise; the
//                     panel inserts it into session_marks (columns from
//                     supabase/migrations/20261203020000_session_marks_video.sql).
//                     Without it, marks stay on this device.
// Call panelActions again whenever the room changes; it redraws the box and
// keeps the position line moving on its own between calls.
(function () {
  var V = window.VideoSyncLib;
  var MARKS = 'hs-video-marks';
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function btn(text, cls, fn) { var b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; }

  function sourceOf(part) { return part && part.url ? V.parseSource(part.url) : null; }
  function sameSrc(a, b) { return !!a && !!b && a.kind === b.kind && (a.kind === 'file' ? a.url === b.url : a.id === b.id); }
  function srcKey(s) { return s ? (s.kind === 'file' ? s.url : s.kind + ':' + s.id) : ''; }
  // Where the room's video is now. The panel has no room clock of its own, so
  // this device's clock stands in; it is only for the words on the card.
  function posNow(v) { return V.expected(v, Date.now()); }

  // An archive.org item is worked out once, here, so every stage plays the
  // same file and archive.org is asked once (internet-archive-source).
  function withFile(src) {
    if (src.kind !== 'archive' || src.url) return Promise.resolve(src);
    return fetch('https://archive.org/metadata/' + encodeURIComponent(src.id)).then(function (r) { return r.ok ? r.json() : null; }).then(function (md) {
      var f = V.pickArchiveFile(md);
      return f ? { kind: 'archive', id: src.id, url: V.archiveUrl(src.id, f) } : src;
    }, function () { return src; });
  }

  function putUp(ctx, src, name, line) {
    line.textContent = 'Putting it up…';
    withFile(src).then(function (s) {
      var ok = V.sourceOk(s);
      if (!ok) { line.textContent = 'That video cannot be played here.'; return; }
      ctx.send('video', { src: ok, name: name || '', playing: false, pos: 0 });
      line.textContent = '';
    });
  }

  function panelActions(box, ctx) {
    if (!ctx || !ctx.leading) return learnerActions(box, ctx);
    clearInterval(box.__vpTimer);
    box.replaceChildren();
    var card = el('div', 'vp'); box.appendChild(card);
    var room = ctx.room ? ctx.room() : null, v = room && room.on !== false ? room.video : null;
    var part = ctx.part || {}, planned = sourceOf(part);
    var line = el('p', 'vp-line small'); line.setAttribute('role', 'status');
    var up = !!v && (!planned || sameSrc(v.src, planned));

    if (!up) {
      if (planned) {
        card.appendChild(btn('Put the video up', 'btn-primary', function () { putUp(ctx, planned, part.title, line); }));
      } else {
        // A leader can put any video up from the card, as the Plan page would.
        var f = el('form', 'vp-add'), u = el('input');
        u.inputMode = 'url'; u.autocomplete = 'off'; u.placeholder = 'Paste a video link'; u.setAttribute('aria-label', 'Paste a video link');
        var go = el('button', 'btn-secondary', 'Show'); go.type = 'submit';
        f.appendChild(u); f.appendChild(go);
        f.addEventListener('submit', function (e) {
          e.preventDefault();
          var s = V.parseSource(u.value);
          if (!s) { line.textContent = 'Use a YouTube, archive.org, or video file link.'; return; }
          putUp(ctx, s, '', line);
        });
        card.appendChild(f);
      }
      card.appendChild(line);
      return;
    }

    var now = el('p', 'vp-now');
    var pos = el('span', 'vp-pos'), st = el('span', 'vp-state');
    now.appendChild(pos); now.appendChild(st);
    card.appendChild(now);
    function tick() {
      if (box.isConnected) box.__vpDrawn = true;
      else if (box.__vpDrawn) { clearInterval(box.__vpTimer); return; }
      // Every stage that reports is at the video's end: the room's clock runs
      // on, but there is nothing left to play (stages stop there).
      var w = v.watch, done = !!(w && w.total && w.ended === w.total);
      pos.textContent = done ? '' : V.clockText(posNow(v));
      st.textContent = done ? 'The video has ended' : v.playing ? 'Playing for everyone' : 'Paused for everyone';
    }
    tick();
    box.__vpTimer = setInterval(tick, 1000);

    var row = el('div', 'vp-row');
    row.appendChild(v.playing ? btn('Pause', 'btn-primary', function () { ctx.send('video', { playing: false }); })
      : btn('Play', 'btn-primary', function () { ctx.send('video', { playing: true }); }));
    row.appendChild(btn('Back 10 s', 'btn-secondary', function () { ctx.send('video', { by: -10 }); }));
    card.appendChild(row);
    card.appendChild(el('p', 'vp-watch', V.watchLine(v.watch)));
    if (room && room.show !== 'video') card.appendChild(btn('Show the video again', 'btn-secondary small', function () { ctx.send('show', { show: 'video' }); }));
    card.appendChild(btn('Take it down', 'link-button', function () { ctx.send('video', { off: true }); }));
    card.appendChild(line);
  }

  // Mark this moment: the video's own time, with a word if the person wants
  // one, private to them (ADDON-DESIGN.md "Video together", rule 6).
  function learnerActions(box, ctx) {
    clearInterval(box.__vpTimer);
    box.replaceChildren();
    var room = ctx && ctx.room ? ctx.room() : null, v = room && room.video;
    if (!v || room.show !== 'video') return false;
    var card = el('form', 'vp-mark'); box.appendChild(card);
    var row = el('div', 'vp-mark-word');
    var word = el('input'); word.maxLength = 80; word.placeholder = 'Add a word'; word.setAttribute('aria-label', 'A word for this moment, optional');
    var go = el('button', 'btn-secondary', 'Mark this moment'); go.type = 'submit';
    row.appendChild(word); row.appendChild(go);
    card.appendChild(row);
    var said = el('p', 'vp-line small'); said.setAttribute('role', 'status'); card.appendChild(said);
    card.addEventListener('submit', function (e) {
      e.preventDefault();
      var at = Math.round(posNow(v) * 10) / 10, w = word.value.trim().slice(0, 80);
      var mark = { video_src: srcKey(v.src), video_at: at, word: w || null };
      var done = function () { said.textContent = 'Marked at ' + V.clockText(at) + (w ? ': ' + w : '') + '.'; word.value = ''; };
      if (ctx.saveMark) {
        Promise.resolve(ctx.saveMark(mark)).then(done, function (err) { said.textContent = 'Not saved: ' + ((err && err.message) || 'try again'); });
        return;
      }
      try {
        var all = JSON.parse(localStorage.getItem(MARKS) || '[]');
        all.push(Object.assign({ on: Date.now() }, mark));
        localStorage.setItem(MARKS, JSON.stringify(all.slice(-200)));
      } catch (x) { /* this browser keeps nothing; the line still says when */ }
      done();
    });
    return true;
  }

  window.VideoPart = { panelActions: panelActions, learnerActions: learnerActions, sourceOf: sourceOf };
})();
