// The session recorder's pure parts (/record/): the notice a leader reads
// aloud, the file's name, which format this browser records, and the
// Drive link the session page carries. No page, no network. Tested in
// tools/test/record-lib.test.mjs. Words by Claude, awaiting Ben's review.
(function (root) {
  // Meet frames the add-on without camera, microphone, or screen capture
  // (measured in a live call as meet@, October 28, 2026), so the add-on
  // opens this page in its own window, where the browser allows them.
  // room: a breakout room's id, for its room mode (K5, route a).
  function recordUrl(origin, slug, number, room) {
    return String(origin || '') + '/record/?c=' + encodeURIComponent(slug) + '&s=' + Number(number) + (room ? '&g=' + encodeURIComponent(room) : '');
  }

  function notice(cohortTitle) {
    var where = cohortTitle ? ' for ' + cohortTitle : '';
    return 'I am recording this session' + where + ' now, so that anyone who misses it can watch it later. ' +
      'The recording is kept in my Google Drive, shared with Human Shaped, and linked only from this cohort’s session page. ' +
      'Human Shaped also keeps what happens in the add-on and uses this recording to show how the session went. ' +
      'That includes who spoke and for how long, and it is never a grade. ' +
      'If you would rather not appear, turn your camera off and use the chat, or tell me and I will trim your part. ' +
      'A breakout room is recorded only if the room agrees, and I will stop this recording before we split up.';
  }
  // What the person recording a breakout room reads aloud first (Ben,
  // December 4, 2026: the leaders and that room watch it, and nothing is
  // worked out from it). Anyone can still press Not this time until it starts.
  function roomNotice(roomName) {
    var room = roomName ? ', ' + roomName + ',' : '';
    return 'Our leader has asked for our room' + room + ' to be recorded, and I am about to start. ' +
      'It is kept in my Google Drive, and only our leaders, Human Shaped, and the people in this room can watch it. ' +
      'Nothing is worked out from it: no talk time, no transcript, and no grade. ' +
      'If you would rather we did not record, say so, or press Not this time in your panel before I start.';
  }
  function stopNotice() { return 'I have stopped recording. Anything from here on is not recorded.'; }

  // The first format this browser records, best first. WebM, because the
  // session page's player could not seek past half a minute into the MP4
  // Chrome recorded (October 28, 2026), and could anywhere in the WebM once
  // it has a duration (fixDuration). MP4 is the fallback.
  var MIMES = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
  function pickMime(isSupported) {
    for (var i = 0; i < MIMES.length; i++) { try { if (isSupported(MIMES[i])) return MIMES[i]; } catch (e) { /* try the next */ } }
    return '';
  }
  function extension(mime) { return /mp4/.test(String(mime)) ? 'mp4' : 'webm'; }

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  // "Prep, Minerva University Admissions ... 2026-10-28.webm", from the
  // local date the recording started.
  // A breakout room's recording names its room after the session.
  function fileName(cohortTitle, sessionNumber, started, mime, schedule, roomName) {
    var d = new Date(started), day = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    var n = Number(sessionNumber), name = isNaN(n) ? 'Session' : schedule === 'custom' ? 'Session ' + n : n === 0 ? 'Prep' : 'Week ' + n;
    function clean(t) { return String(t || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim(); }
    var title = clean(cohortTitle), room = clean(roomName);
    return name + ', ' + (room ? room + ', ' : '') + (title ? title + ', ' : '') + day + '.' + extension(mime);
  }

  // Whether this device can record a Meet tab: Chrome on a computer. Phones
  // cannot (Chrome on Android has no getDisplayMedia, and no phone browser
  // captures Meet's app), so a phone in a room can decline but not record.
  function canCapture(hasDisplayMedia, coarsePointer) { return !!hasDisplayMedia && !coarsePointer; }

  // Each ten-second piece is kept as its own file while recording, so a
  // crash or a closed window keeps everything up to that moment.
  function pieceName(i) { var s = String(i); while (s.length < 6) s = '0' + s; return s + '.part'; }
  function isPiece(name) { return /^\d{6}\.part$/.test(String(name)); }

  function duration(seconds) {
    var s = Math.max(0, Math.floor(seconds || 0)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return (h ? h + ':' + pad(m) : String(m)) + ':' + pad(s % 60);
  }
  function size(bytes) {
    var b = Number(bytes) || 0;
    if (b >= 1073741824) return (b / 1073741824).toFixed(1) + ' GB';
    if (b >= 1048576) return Math.round(b / 1048576) + ' MB';
    return Math.max(1, Math.round(b / 1024)) + ' KB';
  }

  // Chrome writes a WebM recording without its length, so a player shows
  // no duration and its scrub bar does nothing. This adds the Duration
  // element to the header's Info, in the first piece the recorder wrote.
  // bytes: that piece (a Uint8Array); ms: the recording's length. Returns
  // the new piece, or null when it is not a WebM header this understands.
  function fixDuration(bytes, ms) {
    var b = bytes, n = b.length;
    function vint(i, keepMarker) {
      if (i >= n) return null;
      var first = b[i], len = 1, mask = 0x80;
      while (len <= 8 && !(first & mask)) { mask >>= 1; len++; }
      if (len > 8 || i + len > n) return null;
      var v = keepMarker ? first : (first & (mask - 1)), all = !keepMarker && v === mask - 1;
      for (var k = 1; k < len; k++) { v = v * 256 + b[i + k]; if (b[i + k] !== 0xff) all = false; }
      return { len: len, value: v, unknown: all };
    }
    function el(i) {
      var id = vint(i, true); if (!id) return null;
      var size = vint(i + id.len, false); if (!size) return null;
      return { id: id.value, start: i, data: i + id.len + size.len, size: size.unknown ? null : size.value };
    }
    var head = el(0);
    if (!head || head.id !== 0x1A45DFA3 || head.size == null) return null;
    var seg = el(head.data + head.size);
    if (!seg || seg.id !== 0x18538067) return null;
    var i = seg.data;
    while (i < n) {
      var e = el(i);
      if (!e || e.id === 0x1F43B675 || e.size == null) return null;
      if (e.id === 0x1549A966) {
        var end = e.data + e.size, scale = 1000000, j = e.data, kept = [];
        if (end > n) return null;
        while (j < end) {
          var c = el(j);
          if (!c || c.size == null) return null;
          if (c.id === 0x2AD7B1) { var t = 0; for (var k = 0; k < c.size; k++) t = t * 256 + b[c.data + k]; if (t) scale = t; }
          if (c.id !== 0x4489) kept.push(b.subarray(c.start, c.data + c.size));
          j = c.data + c.size;
        }
        var dur = new Uint8Array(11), dv = new DataView(dur.buffer);
        dur[0] = 0x44; dur[1] = 0x89; dur[2] = 0x88;
        dv.setFloat64(3, ms * 1000000 / scale);
        kept.push(dur);
        var body = kept.reduce(function (s, x) { return s + x.length; }, 0);
        var info = new Uint8Array(4 + 8), iv = new DataView(info.buffer);
        info.set([0x15, 0x49, 0xA9, 0x66, 0x01], 0);
        iv.setUint32(8, body); iv.setUint16(6, Math.floor(body / 4294967296) & 0xffff); info[5] = 0;
        var out = new Uint8Array(e.start + info.length + body + (n - end)), o = 0;
        out.set(b.subarray(0, e.start), o); o += e.start;
        out.set(info, o); o += info.length;
        kept.forEach(function (x) { out.set(x, o); o += x.length; });
        out.set(b.subarray(end), o);
        return out;
      }
      i = e.data + e.size;
    }
    return null;
  }

  function driveUrl(fileId) { return 'https://drive.google.com/file/d/' + encodeURIComponent(fileId) + '/view'; }
  // The file id in a recording link the recorder wrote, or null for any
  // other link a leader pasted (which the page still links to as is).
  function driveId(url) {
    var m = /^https:\/\/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{10,200})(?:[/?#]|$)/.exec(String(url || ''));
    return m ? m[1] : null;
  }
  // Where the session page's player reads a Drive recording: the site's
  // video relay (tools/video-relay), because Drive's own player refused a
  // viewer who was not signed in (meet@ test, October 28, 2026).
  function playUrl(url, relay) {
    var id = driveId(url);
    return id && relay ? String(relay).replace(/\/$/, '') + '/v/' + id : null;
  }

  // What the picker gave back, in the words a leader needs: a tab with
  // its sound is right; anything else says what to choose instead.
  function checkCapture(surface, audioTracks) {
    if (surface && surface !== 'browser') return 'That was a ' + (surface === 'monitor' ? 'whole screen' : 'window') + '. Choose the Meet tab instead, so the call’s sound comes with it.';
    if (!audioTracks) return 'The Meet tab came without its sound. Choose it again with “Also share tab audio” turned on.';
    return null;
  }

  // Writes each piece in turn. Once one will not write (a full disk), that
  // piece and every later one is held in memory, and onFail hears at once.
  // A piece's bytes count only once they are kept somewhere. What onKept
  // returns is waited for, so its writes land in order.
  function pieceKeeper(write, onKept, onFail) {
    var k = { held: [], error: null, queue: Promise.resolve() };
    function hold(data) { k.held.push(data); return onKept(data); }
    k.add = function (data) {
      k.queue = k.queue.then(function () {
        if (k.error) return hold(data);
        return write(data).then(function () { return onKept(data); }, function (err) { k.error = err; onFail(err); return hold(data); });
      });
    };
    return k;
  }

  var lib = {
    pieceKeeper: pieceKeeper, recordUrl: recordUrl, notice: notice, roomNotice: roomNotice, canCapture: canCapture, stopNotice: stopNotice, pickMime: pickMime, extension: extension,
    fileName: fileName, pieceName: pieceName, isPiece: isPiece, duration: duration, size: size,
    driveUrl: driveUrl, fixDuration: fixDuration, driveId: driveId, playUrl: playUrl, checkCapture: checkCapture, MIMES: MIMES
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.RecordLib = lib;
})(typeof globalThis !== 'undefined' ? globalThis : this);
