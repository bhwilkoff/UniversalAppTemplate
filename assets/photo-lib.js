// Photo to the board (research/inroom): what a phone does to a picture before
// it goes to the leader, and what the leader does with the pictures after.
// A phone shrinks the picture itself (nothing is sent anywhere before it is
// small), the leader sees them, puts some on the projector, and may keep them:
// in their own Google Drive, or as a zip downloaded through the browser. Pure
// where it can be, so a test can run it.
(function (root) {
  // The sizes the rooms Worker checks again: at most this long an edge, this
  // many bytes after shrinking, this many in a room, this many from one phone,
  // and this many on the projector at once.
  var LIMITS = { longEdge: 1280, quality: 0.7, bytes: 150000, photos: 40, each: 3, grid: 9 };
  // The long edge and JPEG quality tried in turn until a picture fits.
  var ATTEMPTS = [[1280, 0.7], [1280, 0.6], [1280, 0.5], [1024, 0.6], [1024, 0.5], [800, 0.5], [640, 0.45]];

  // A picture's width and height fitted so its long edge is at most max.
  function scale(w, h, max) {
    w = Number(w); h = Number(h);
    if (!(w > 0 && h > 0)) return null;
    var k = Math.min(1, max / Math.max(w, h));
    return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
  }

  // The bytes inside a data address of base64.
  function dataBytes(d) {
    var s = String(d || ''), i = s.indexOf(',');
    if (i < 0) return 0;
    var b = s.slice(i + 1);
    return Math.floor(b.length * 3 / 4) - (b.slice(-2) === '==' ? 2 : b.slice(-1) === '=' ? 1 : 0);
  }
  function isJpeg(d) { return typeof d === 'string' && /^data:image\/jpeg;base64,\/9j\//.test(d); }

  // encode(longEdge, quality) resolves a JPEG data address. The first that
  // fits the byte limit is the picture; null when none does.
  function fit(encode) {
    var i = 0;
    function next() {
      if (i >= ATTEMPTS.length) return Promise.resolve(null);
      var a = ATTEMPTS[i++];
      return Promise.resolve(encode(a[0], a[1])).then(function (d) { return isJpeg(d) && dataBytes(d) <= LIMITS.bytes ? d : next(); });
    }
    return next();
  }

  // Columns for a grid of n photos on the projector.
  function columns(n) { return n <= 1 ? 1 : n <= 4 ? 2 : 3; }

  // A file name for the nth photo: a number only, never a person's name.
  function fileName(n) { return 'photo-' + (n < 10 ? '0' : '') + n + '.jpg'; }

  function bytesOf(d) {
    var s = String(d || ''), b = s.slice(s.indexOf(',') + 1);
    if (typeof atob === 'function') { var bin = atob(b), out = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }
    return Uint8Array.from(Buffer.from(b, 'base64'));
  }

  var TABLE = null;
  function crc32(u8) {
    if (!TABLE) { TABLE = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; TABLE[n] = c >>> 0; } }
    var crc = 0xFFFFFFFF;
    for (var i = 0; i < u8.length; i++) crc = TABLE[(crc ^ u8[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  // A zip of files with no compression (a JPEG does not shrink): files is a
  // list of { name, bytes }. Dates are fixed so the same photos give the same zip.
  function zip(files) {
    var enc = function (s) { var u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 0x7F; return u; };
    var parts = [], central = [], offset = 0, DATE = (1 << 5) | 1, TIME = 0;
    function u16(v) { return [v & 0xFF, (v >>> 8) & 0xFF]; }
    function u32(v) { return [v & 0xFF, (v >>> 8) & 0xFF, (v >>> 16) & 0xFF, (v >>> 24) & 0xFF]; }
    files.forEach(function (f) {
      var name = enc(f.name), data = f.bytes, crc = crc32(data);
      var head = [].concat(u32(0x04034b50), u16(20), u16(0), u16(0), u16(TIME), u16(DATE), u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0));
      parts.push(new Uint8Array(head), name, data);
      central.push({ name: name, crc: crc, size: data.length, offset: offset });
      offset += head.length + name.length + data.length;
    });
    var cdStart = offset, cdSize = 0;
    central.forEach(function (c) {
      var rec = [].concat(u32(0x02014b50), u16(20), u16(20), u16(0), u16(0), u16(TIME), u16(DATE), u32(c.crc), u32(c.size), u32(c.size), u16(c.name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(c.offset));
      parts.push(new Uint8Array(rec), c.name);
      cdSize += rec.length + c.name.length;
    });
    parts.push(new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0), u16(central.length), u16(central.length), u32(cdSize), u32(cdStart), u16(0))));
    var total = parts.reduce(function (n, p) { return n + p.length; }, 0), out = new Uint8Array(total), at = 0;
    parts.forEach(function (p) { out.set(p, at); at += p.length; });
    return out;
  }

  // The leader's photos as the files they are kept as.
  function files(items) { return items.map(function (it, i) { return { name: fileName(i + 1), bytes: bytesOf(it.data) }; }); }

  var lib = { LIMITS: LIMITS, ATTEMPTS: ATTEMPTS, scale: scale, dataBytes: dataBytes, isJpeg: isJpeg, fit: fit, columns: columns, fileName: fileName, bytesOf: bytesOf, crc32: crc32, zip: zip, files: files };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.PhotoLib = lib;
})(typeof window !== 'undefined' ? window : globalThis);
