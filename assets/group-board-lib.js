// A board for each table group in a room in person (research/inroom, "Table
// groups"): the drawing a group makes together, as its phones and the projector
// read it. A stroke is a member's slot (0 to 5), a flat list of points on a
// 1000 by 750 board, and nothing that names a person. A slot is told apart by a
// color and a shape together, never by color alone. Pure where it can be, so a
// test can run it; the drawing functions take any 2D context.
(function (root) {
  var W = 1000, H = 750;
  // The same six colors the projector uses for groups (Okabe and Ito), and a
  // shape for each slot: circle, square, triangle, diamond, plus, bar.
  var COLORS = ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#B07A00', '#2B7FB8'];
  var SHAPES = ['circle', 'square', 'triangle', 'diamond', 'plus', 'bar'];
  var LIMITS = { strokes: 150, points: 300, bytes: 60000, total: 600000 };

  function slot(k) { var n = Math.floor(Number(k)); return n >= 0 && n < COLORS.length ? n : 0; }

  // The points of one stroke as the room takes them: dropped when closer than
  // min to the last kept, and thinned evenly past the most the room allows.
  // A tap is one point, kept as a dot. Returns a flat list.
  function simplify(pts, min, most) {
    min = min == null ? 3 : min; most = most || LIMITS.points;
    var out = [];
    for (var i = 0; i < pts.length; i++) {
      var x = Math.max(0, Math.min(W, Math.round(pts[i][0]))), y = Math.max(0, Math.min(H, Math.round(pts[i][1])));
      var n = out.length;
      if (n && Math.abs(out[n - 1][0] - x) < min && Math.abs(out[n - 1][1] - y) < min) continue;
      out.push([x, y]);
    }
    var last = pts.length ? pts[pts.length - 1] : null;
    if (last && out.length > 1) { var e = [Math.max(0, Math.min(W, Math.round(last[0]))), Math.max(0, Math.min(H, Math.round(last[1])))]; if (out[out.length - 1][0] !== e[0] || out[out.length - 1][1] !== e[1]) out.push(e); }
    while (out.length > most) { out = out.filter(function (_, j) { return j === 0 || j === out.length - 1 || j % 2 === 0; }); }
    var flat = [];
    out.forEach(function (p) { flat.push(p[0], p[1]); });
    return flat;
  }

  // A file name for a group's picture: the group's mark only, never a person.
  function fileName(mark) { return 'group-' + String(mark).replace(/[^A-Za-z0-9]/g, '').slice(0, 3) + '-board.png'; }

  function shapePath(ctx, name, x, y, r) {
    ctx.beginPath();
    if (name === 'circle') ctx.arc(x, y, r, 0, Math.PI * 2);
    else if (name === 'square') ctx.rect(x - r, y - r, r * 2, r * 2);
    else if (name === 'triangle') { ctx.moveTo(x, y - r); ctx.lineTo(x + r, y + r * 0.8); ctx.lineTo(x - r, y + r * 0.8); ctx.closePath(); }
    else if (name === 'diamond') { ctx.moveTo(x, y - r * 1.2); ctx.lineTo(x + r * 1.2, y); ctx.lineTo(x, y + r * 1.2); ctx.lineTo(x - r * 1.2, y); ctx.closePath(); }
    else if (name === 'plus') { var t = r * 0.4; ctx.moveTo(x - t, y - r); ctx.lineTo(x + t, y - r); ctx.lineTo(x + t, y - t); ctx.lineTo(x + r, y - t); ctx.lineTo(x + r, y + t); ctx.lineTo(x + t, y + t); ctx.lineTo(x + t, y + r); ctx.lineTo(x - t, y + r); ctx.lineTo(x - t, y + t); ctx.lineTo(x - r, y + t); ctx.lineTo(x - r, y - t); ctx.lineTo(x - t, y - t); ctx.closePath(); }
    else ctx.rect(x - r * 1.3, y - r * 0.5, r * 2.6, r);
  }

  // Draw a board onto a 2D context sized w by h: the paper, then each stroke in
  // its slot's color, with its slot's shape where it starts, so a color-blind
  // reader tells two members apart. opts: scale of the line (1 is a phone's).
  function draw(ctx, w, h, strokes, opts) {
    opts = opts || {};
    var sx = w / W, sy = h / H, line = (opts.line || 5) * Math.min(sx, sy) * (W / 400), mark = line * 1.8;
    ctx.save();
    ctx.fillStyle = opts.paper || '#FFFFFF'; ctx.fillRect(0, 0, w, h);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    (strokes || []).forEach(function (s) {
      var k = slot(s.k), p = s.p || [];
      if (p.length < 2) return;
      ctx.strokeStyle = COLORS[k]; ctx.fillStyle = COLORS[k]; ctx.lineWidth = line;
      ctx.beginPath(); ctx.moveTo(p[0] * sx, p[1] * sy);
      if (p.length === 2) ctx.lineTo(p[0] * sx + 0.01, p[1] * sy);
      for (var i = 2; i < p.length; i += 2) ctx.lineTo(p[i] * sx, p[i + 1] * sy);
      ctx.stroke();
      shapePath(ctx, SHAPES[k], p[0] * sx, p[1] * sy, mark); ctx.fill();
      ctx.strokeStyle = opts.paper || '#FFFFFF'; ctx.lineWidth = Math.max(1, line * 0.35); ctx.stroke();
    });
    ctx.restore();
  }

  // The shape of a slot as a small SVG, for the legend and the "you are" mark.
  function swatch(doc, k, size) {
    var NS = 'http://www.w3.org/2000/svg', n = slot(k), svg = doc.createElementNS(NS, 'svg'), c = size / 2;
    svg.setAttribute('viewBox', '0 0 ' + size + ' ' + size); svg.setAttribute('width', size); svg.setAttribute('height', size); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
    var rec = { d: '', beginPath: function () { this.d = ''; }, arc: function (x, y, r) { this.d += 'M' + (x - r) + ' ' + y + 'a' + r + ' ' + r + ' 0 1 0 ' + 2 * r + ' 0a' + r + ' ' + r + ' 0 1 0 ' + -2 * r + ' 0Z'; }, rect: function (x, y, w, h) { this.d += 'M' + x + ' ' + y + 'h' + w + 'v' + h + 'h' + -w + 'Z'; }, moveTo: function (x, y) { this.d += 'M' + x + ' ' + y; }, lineTo: function (x, y) { this.d += 'L' + x + ' ' + y; }, closePath: function () { this.d += 'Z'; } };
    shapePath(rec, SHAPES[n], c, c, size * 0.36);
    var path = doc.createElementNS(NS, 'path'); path.setAttribute('d', rec.d); path.setAttribute('fill', COLORS[n]);
    svg.appendChild(path);
    return svg;
  }

  // A picture of a board as a PNG blob, for the leader to keep.
  function toBlob(doc, strokes, w) {
    w = w || 1600;
    var cv = doc.createElement('canvas'); cv.width = w; cv.height = Math.round(w * H / W);
    draw(cv.getContext('2d'), cv.width, cv.height, strokes, { line: 6 });
    return new Promise(function (ok, no) { cv.toBlob(function (b) { b ? ok(b) : no(new Error('That picture could not be made.')); }, 'image/png'); });
  }

  var lib = { W: W, H: H, COLORS: COLORS, SHAPES: SHAPES, LIMITS: LIMITS, slot: slot, simplify: simplify, fileName: fileName, draw: draw, swatch: swatch, toBlob: toBlob };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.GroupBoard = lib;
})(typeof window !== 'undefined' ? window : globalThis);
