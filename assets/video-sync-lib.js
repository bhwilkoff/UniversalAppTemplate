// Video together (ADDON-DESIGN.md, "Video together"; research/sessions-loop/
// R4-synced-video.md): what every stage needs to keep its own copy of a video
// in step with the call's room, with no page, player, or network in it.
// Tested in tools/test/video-sync.test.mjs.
//
// The room keeps one state, replaced whole on each change:
//   { src: { kind: 'file' | 'archive' | 'youtube', id, url, file?, name? },
//     playing, pos (seconds at `at`), rate, at (the room's clock, ms), seq }
// Each stage estimates the room's clock from timed pings (offsetOf), works
// out where the video should be now (expected), and steers toward it (steer).
(function (root) {
  var VIDEO_FILE = /\.(mp4|webm|m4v|mov)$/i;
  var ARCHIVE_ID = /^[A-Za-z0-9._-]{1,100}$/;
  var YT_ID = /^[A-Za-z0-9_-]{11}$/;

  // Drift, in seconds (R4 "Drift correction").
  var POLICY = {
    still: 0.15,      // under this, leave it alone
    settle: 0.1,      // a nudge stops once within this
    far: 2,           // over this, anything jumps
    ytSeek: 0.75,     // YouTube jumps over this (its rates are unreliable)
    nudge: 0.05,      // playbackRate 0.95 or 1.05
    push: 0.1,        // 0.9 or 1.1 when more than half a second off
    pushOver: 0.5,
    inStep: 0.3,      // what the leader's line counts as in step
    lead: 0.3         // a first guess at how long a jump takes to land
  };

  function str(v) { return String(v == null ? '' : v).trim(); }

  // What a person pasted, read as a video: a YouTube link in any of its
  // shapes, an archive.org item (details, embed, or download link), or the
  // address of a video file. Anything else is null.
  function parseSource(text) {
    var t = str(text);
    if (!t) return null;
    var u;
    try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : 'https://' + t); } catch (e) { return null; }
    if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null;
    var host = u.hostname.toLowerCase().replace(/^(www|m)\./, '');
    var parts = u.pathname.split('/').filter(Boolean);
    if (host === 'youtu.be') return yt(parts[0]);
    if (host === 'youtube.com' || host === 'youtube-nocookie.com' || host === 'music.youtube.com') {
      if (parts[0] === 'watch') return yt(u.searchParams.get('v'));
      if (['embed', 'shorts', 'live', 'v'].indexOf(parts[0]) >= 0) return yt(parts[1]);
      return null;
    }
    if (host === 'archive.org') {
      var id = parts[1];
      if (!ARCHIVE_ID.test(id || '') || ['details', 'embed', 'download'].indexOf(parts[0]) < 0) return null;
      var file = parts.slice(2).map(function (p) { try { return decodeURIComponent(p); } catch (e) { return p; } }).join('/');
      if (file && !VIDEO_FILE.test(file)) file = '';
      var a = { kind: 'archive', id: id, url: file ? archiveUrl(id, file) : null };
      if (file) a.file = file;
      return a;
    }
    if (u.protocol !== 'https:' || !VIDEO_FILE.test(u.pathname) || u.href.length > 2000) return null;
    return { kind: 'file', id: null, url: u.href };
  }
  function yt(id) { return YT_ID.test(id || '') ? { kind: 'youtube', id: id, url: null } : null; }

  // A file in an archive.org item, by the address that redirects to the
  // storage node holding it (internet-archive-source, section 5).
  function archiveUrl(id, file) {
    return 'https://archive.org/download/' + id + '/' + String(file).split('/').map(encodeURIComponent).join('/');
  }
  // The file to play from an item's metadata (archive.org/metadata/<id>):
  // never a private file or an old revision; an h.264 derivative first (small
  // and opened by every browser), then any MPEG4, then any MP4, then WebM.
  function pickArchiveFile(md) {
    var files = md && Array.isArray(md.files) ? md.files : [];
    var best = null, bestScore = 0;
    files.forEach(function (f) {
      if (!f || typeof f.name !== 'string' || f.private === true || f.private === 'true' || /^history\//.test(f.name) || /\.~\d+~$/.test(f.name)) return;
      var fmt = String(f.format || '').toLowerCase(), score = 0;
      if (/\.mp4$/i.test(f.name)) score = fmt === 'h.264' ? 5 : fmt === 'h.264 hd' ? 4 : fmt.indexOf('mpeg4') >= 0 ? 3 : 2;
      else if (/\.webm$/i.test(f.name)) score = 1;
      if (score > bestScore) { best = f.name; bestScore = score; }
    });
    return best;
  }

  // The same check the room makes (tools/rooms/room-logic.js videoSrc), so a
  // panel never sends what the room would refuse.
  function sourceOk(src) {
    if (!src || typeof src !== 'object') return null;
    if (src.kind === 'youtube') return YT_ID.test(src.id || '') ? { kind: 'youtube', id: src.id, url: null } : null;
    if (src.kind === 'archive') {
      if (!ARCHIVE_ID.test(src.id || '')) return null;
      var url = src.url ? String(src.url) : null;
      if (url && (url.indexOf('https://archive.org/download/' + src.id + '/') !== 0 || url.length > 2000)) return null;
      return { kind: 'archive', id: src.id, url: url };
    }
    if (src.kind === 'file') {
      var p = parseSource(src.url);
      return p && p.kind === 'file' ? p : null;
    }
    return null;
  }

  // Where the video should be at the room's time `roomNow` (ms).
  function expected(state, roomNow) {
    if (!state) return 0;
    var pos = Number(state.pos) || 0;
    if (!state.playing) return Math.max(0, pos);
    var rate = Number(state.rate) || 1;
    return Math.max(0, pos + ((Number(roomNow) || 0) - (Number(state.at) || 0)) / 1000 * rate);
  }

  // What a following player does now. kind: the source's kind; local: where
  // it is; want: where it should be; base: the room's rate; nudging: whether
  // it is already playing faster or slower to close a gap; lead: how long a
  // jump takes to land on this player. Returns { act: 'none'|'rate'|'seek',
  // rate, to?, nudging, off }.
  function steer(kind, local, want, base, nudging, lead) {
    base = Number(base) || 1;
    var off = want - local, gap = Math.abs(off);
    var seek = { act: 'seek', to: Math.max(0, want + (lead == null ? POLICY.lead : lead) * base), rate: base, nudging: false, off: off };
    if (gap > POLICY.far) return seek;
    if (kind === 'youtube') return gap > POLICY.ytSeek ? seek : { act: 'none', rate: base, nudging: false, off: off };
    if (gap < (nudging ? POLICY.settle : POLICY.still)) return { act: nudging ? 'rate' : 'none', rate: base, nudging: false, off: off };
    var by = gap > POLICY.pushOver ? POLICY.push : POLICY.nudge;
    return { act: 'rate', rate: Math.round(base * (1 + (off > 0 ? by : -by)) * 1000) / 1000, nudging: true, off: off };
  }

  // The room's clock, from timed pings. A sample is { sent, back, server }:
  // this device's clock when the ping left and when the answer came, and the
  // room's clock in the answer. The sample with the shortest round trip is the
  // truest; the room's time is then this device's time plus the offset.
  function offsetOf(samples) {
    var best = null;
    (samples || []).forEach(function (s) {
      if (!s || !isFinite(s.sent) || !isFinite(s.back) || !isFinite(s.server) || s.back < s.sent) return;
      var rtt = s.back - s.sent;
      if (!best || rtt < best.rtt) best = { rtt: rtt, offset: s.server - (s.sent + rtt / 2) };
    });
    return best;
  }

  // How long a jump takes to land on this player, learned from each jump.
  function nextLead(prev, took) {
    var p = isFinite(prev) ? prev : POLICY.lead;
    if (!isFinite(took) || took < 0) return p;
    return Math.max(0.05, Math.min(2, Math.round((p * 0.7 + took * 0.3) * 1000) / 1000));
  }

  // What a stage tells the room about itself, as one word: needs a press,
  // buffering, on its own, in step, or catching up.
  var STATES = ['press', 'buffer', 'own', 'sync', 'catching'];
  // Past the video's own length the room's clock still runs; a stage stops
  // at the end instead of chasing it (found in the ten-minute drift test:
  // a stage jumped forward every half second once the film had ended).
  function atEnd(want, duration) { return duration > 0 && want >= duration - 0.25; }

  function statusOf(s) {
    if (s.ended) return 'ended';
    if (s.needsPress) return 'press';
    if (s.own) return 'own';
    if (s.buffering) return 'buffer';
    return Math.abs(Number(s.off) || 0) <= POLICY.inStep ? 'sync' : 'catching';
  }

  // The leader's line, from the room's counts: facts with no names.
  function watchLine(c) {
    if (!c || !c.total) return 'No one else has the video open yet.';
    var out = [];
    if (c.sync) out.push(c.sync + ' in step');
    if (c.catching) out.push(c.catching + ' catching up');
    if (c.buffer) out.push(c.buffer + ' loading');
    if (c.own) out.push(c.own + ' on their own');
    if (c.press) out.push(c.press + (c.press === 1 ? ' has' : ' have') + ' not pressed play');
    if (c.ended) out.push(c.ended + ' at the end');
    return 'Watching: ' + out.join(', ');
  }

  // A video's own page at a moment, for anyone whose stage cannot play it.
  function openLink(src, seconds) {
    var s = Math.max(0, Math.floor(Number(seconds) || 0));
    if (!src) return null;
    if (src.kind === 'youtube') return 'https://youtu.be/' + src.id + (s ? '?t=' + s : '');
    if (src.kind === 'archive') return 'https://archive.org/details/' + src.id + (src.file ? '/' + src.file.split('/').map(encodeURIComponent).join('/') : '') + (s ? '?start=' + s : '');
    return src.url ? src.url.replace(/#.*$/, '') + (s ? '#t=' + s : '') : null;
  }

  function clockText(seconds) {
    var t = Math.max(0, Math.floor(Number(seconds) || 0)), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
    return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  var lib = { POLICY: POLICY, STATES: STATES, parseSource: parseSource, archiveUrl: archiveUrl, pickArchiveFile: pickArchiveFile, sourceOk: sourceOk, expected: expected, steer: steer, offsetOf: offsetOf, nextLead: nextLead, statusOf: statusOf, atEnd: atEnd, watchLine: watchLine, openLink: openLink, clockText: clockText };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.VideoSyncLib = lib;
})(typeof globalThis !== 'undefined' ? globalThis : this);
