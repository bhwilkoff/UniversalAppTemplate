// Video together, in the panel (ADDON-DESIGN.md, "Video together"): the
// leader's controls for a video part, and what the header's Bookmark keeps
// while a video is on the stage. The
// panel's part card calls these; this file never reaches into addon.js or
// open-room.js, and draws only into the box it is given.
//
//   VideoPart.panelActions(box, ctx)    the card for whoever leads (ctx.leading);
//                                       empty for anyone else
//   VideoPart.markAt(room)              { video_src, video_at } while the room's
//                                       video is on the stage, or null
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
//   fold              true while the rooms run and after them in this part:
//                     the controls fold into one row with a chevron, opened
//                     by the leader (ADDON-DESIGN.md, Controls in the panel,
//                     rule 15), so the rooms lead and nothing room-wide lands
//                     where Call everyone back was
// markAt's columns are session_marks' (supabase/migrations/
// 20261203020000_session_marks_video.sql); addon.js drawMark saves them.
// Call panelActions again whenever the room changes; it redraws the box and
// keeps the position line moving on its own between calls.
(function () {
  var V = window.VideoSyncLib;
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  // Controls come from PanelControls (ADDON-DESIGN.md, "Controls in the panel").
  var PC = window.PanelControls;
  function btn(label, v, fn, extra) { return PC.b(label, v, fn, extra); }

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
    clearInterval(box.__vpTimer);
    box.replaceChildren();
    // Anyone who does not lead bookmarks from the header (markAt), not here.
    if (!ctx || !ctx.leading) return;
    var card = el('div', 'vp');
    if (ctx.fold) {
      var d = PC.disclosure({ title: 'Video controls', icon: 'play', cls: 'vp-fold', open: !!box.__vpOpen });
      d.addEventListener('toggle', function () { box.__vpOpen = d.open; });
      d.appendChild(card);
      box.appendChild(d);
    } else box.appendChild(card);
    var room = ctx.room ? ctx.room() : null, v = room && room.on !== false ? room.video : null;
    var part = ctx.part || {}, planned = sourceOf(part);
    var line = el('p', 'vp-line small'); line.setAttribute('role', 'status');
    var up = !!v && (!planned || sameSrc(v.src, planned));

    if (!up) {
      if (planned) {
        card.appendChild(btn('Put the video up', 'tonal', function () { putUp(ctx, planned, part.title, line); }));
      } else {
        // A leader can put any video up from the card, as the Plan page would.
        var f = el('form', 'vp-add'), u = el('input');
        u.inputMode = 'url'; u.autocomplete = 'off'; u.placeholder = 'Paste a video link'; u.setAttribute('aria-label', 'Paste a video link');
        var go = PC.submit('Show', 'outline');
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
    // Play and Pause are the part's own actions, so tonal: the bar's Next
    // stays the view's one filled button (Controls in the panel, rule 12).
    row.appendChild(v.playing ? btn('Pause', 'tonal', function () { ctx.send('video', { playing: false }); })
      : btn('Play', 'tonal', function () { ctx.send('video', { playing: true }); }));
    row.appendChild(btn('Back 10 s', 'outline', function () { ctx.send('video', { by: -10 }); }));
    card.appendChild(row);
    card.appendChild(el('p', 'vp-watch', V.watchLine(v.watch)));
    if (room && room.show !== 'video') card.appendChild(btn('Show the video again', 'outline small', function () { ctx.send('show', { show: 'video' }); }));
    card.appendChild(btn('Take it down', 'text', function () { ctx.send('video', { off: true }); }));
    card.appendChild(line);
  }

  // What the header's Bookmark keeps while the room's video is on the stage:
  // the video and its own seconds (ADDON-DESIGN.md, "The learner's panel is
  // the class in order", rule 8). Null when no video is showing.
  function markAt(room) {
    var v = room && room.on !== false ? room.video : null;
    if (!v || room.show !== 'video') return null;
    var src = srcKey(v.src);
    return src ? { video_src: src, video_at: Math.max(0, Math.round(posNow(v) * 10) / 10) } : null;
  }

  window.VideoPart = { panelActions: panelActions, markAt: markAt, sourceOf: sourceOf };
})();
