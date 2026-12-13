// The pulse of a room in person (research/inroom, PLAN.md 0c): how a room is
// reacting over time, drawn as a debate-style trace. It is built from counts
// the rooms Worker keeps per five-second bucket (Agree, Disagree, and emoji)
// and never from a person, so nothing here can name, rank, or score anyone.
// Pure, so a test can run it; the leader's controls and the projector page
// both draw the same trace from it.
(function (root) {
  var SPAN = 84, WIN = 4, W = 1000, H = 320, PAD = 28;

  function sum(list, f) { var n = 0; for (var i = 0; i < list.length; i++) n += f(list[i]); return n; }
  function eTotal(e) { var n = 0; for (var k in e) if (Object.prototype.hasOwnProperty.call(e, k)) n += e[k] || 0; return n; }

  // The smoothed series: for each bucket in the last SPAN, the net of Agree
  // and Disagree over the WIN buckets ending there (-1 all Disagree, 1 all
  // Agree, null when nobody said anything), and how much was said.
  function series(p, nowBucket, span, win) {
    span = span || SPAN; win = win || WIN;
    var out = { from: 0, to: 0, points: [], marks: [] };
    if (!p || !Array.isArray(p.buckets)) return out;
    var to = nowBucket != null ? nowBucket : p.now, from = to - span + 1, byB = {};
    p.buckets.forEach(function (b) { (byB[b.b] = byB[b.b] || []).push(b); });
    out.from = from; out.to = to;
    for (var i = from; i <= to; i++) {
      var a = 0, d = 0, e = 0;
      for (var j = i - win + 1; j <= i; j++) (byB[j] || []).forEach(function (b) { a += b.a || 0; d += b.d || 0; e += eTotal(b.e || {}); });
      var own = byB[i] || [];
      out.points.push({ i: i, net: a + d > 0 ? (a - d) / (a + d) : null, vol: a + d + e, m: own.length ? own[own.length - 1].m : null });
    }
    // A mark where the room moved to another moment.
    var last = null;
    out.points.forEach(function (pt) {
      if (pt.m == null || pt.m === last) return;
      last = pt.m;
      var mo = (p.moments || [])[pt.m];
      out.marks.push({ i: pt.i, k: mo ? mo.k : '', label: mo ? mo.label : '' });
    });
    return out;
  }

  function x(s, i, w) { return PAD + (i - s.from) / Math.max(1, s.to - s.from) * (w - PAD * 2); }
  // The trace as one path, broken where nobody said anything. A lone point is a short stroke, so it shows as a dot with round caps.
  function path(s, w, h) {
    w = w || W; h = h || H;
    var mid = h / 2, amp = h / 2 - PAD, d = '', open = false;
    s.points.forEach(function (pt, k) {
      if (pt.net == null) { open = false; return; }
      var px = x(s, pt.i, w), py = mid - pt.net * amp;
      var nextNull = !s.points[k + 1] || s.points[k + 1].net == null;
      if (!open) { d += 'M' + r(px) + ' ' + r(py); open = true; if (nextNull) d += 'L' + r(px + 0.1) + ' ' + r(py); } else d += 'L' + r(px) + ' ' + r(py);
    });
    return d;
  }
  function r(n) { return Math.round(n * 10) / 10; }
  // How much was said in each bucket, as bars along the bottom, 0 to 1 of their height.
  function bars(s, w, h) {
    w = w || W; h = h || H;
    var most = 0; s.points.forEach(function (pt) { if (pt.vol > most) most = pt.vol; });
    return s.points.filter(function (pt) { return pt.vol > 0; }).map(function (pt) { return { x: r(x(s, pt.i, w)), h: r(pt.vol / most * (h * 0.22)) }; });
  }
  function moment(p, k) { return ((p && p.moments) || []).filter(function (m) { return m.k === (k != null ? k : p.cur); })[0] || null; }
  // Emoji of a moment, most first, as { id, n }.
  function topEmoji(m, n) {
    var e = (m && m.e) || {}, list = Object.keys(e).filter(function (k) { return e[k] > 0; }).map(function (k) { return { id: k, n: e[k] }; });
    list.sort(function (a, b) { return b.n - a.n || (a.id < b.id ? -1 : 1); });
    return list.slice(0, n || 4);
  }
  // The whole session in counts: Agree, Disagree, Not sure, and each emoji.
  function whole(p) {
    var t = { a: 0, d: 0, u: 0, e: {} };
    ((p && p.moments) || []).forEach(function (m) { t.a += m.a || 0; t.d += m.d || 0; t.u += m.u || 0; for (var k in m.e) t.e[k] = (t.e[k] || 0) + m.e[k]; });
    return t;
  }
  // What the run's record keeps: counts per moment and for the whole session, with no names.
  function record(p) {
    if (!p || !(p.moments || []).length) return null;
    return {
      whole: whole(p),
      moments: p.moments.slice(0, 80).map(function (m) { return Object.assign(m.k ? { k: String(m.k).slice(0, 40) } : {}, { label: String(m.label || '').slice(0, 80), a: m.a || 0, d: m.d || 0, u: m.u || 0, e: Object.assign({}, m.e) }); })
    };
  }
  // The room's current moment, drawn for the leader and the projector.
  // desc: everything a draw needs, from counts alone.
  function view(p, nowMs, opts) {
    opts = opts || {}; p = p || { moments: [], buckets: [] };
    var nowB = Math.floor((nowMs != null ? nowMs : Date.now()) / (p && p.bucketMs ? p.bucketMs : 5000));
    var s = series(p, nowB), cur = moment(p, p && p.cur);
    var curK = p.cur, lastMark = s.marks[s.marks.length - 1];
    return { w: W, h: H, line: path(s, W, H), bars: bars(s, W, H), curFrom: lastMark && lastMark.k === curK ? r(x(s, lastMark.i, W)) : null, marks: s.marks.map(function (m) { return { x: r(x(s, m.i, W)), label: m.label }; }), label: (opts.label || (cur && cur.label) || ''), emoji: topEmoji(cur, opts.emoji || 4), empty: !s.points.some(function (pt) { return pt.vol > 0; }) };
  }

  var NS = 'http://www.w3.org/2000/svg';
  function node(doc, name, attrs, text) {
    var n = doc.createElementNS ? doc.createElementNS(NS, name) : doc.createElement(name);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    if (text != null) n.textContent = text;
    return n;
  }
  // Draws the trace into an element: a dashed middle line, Agree above it and Disagree below it in words (not color), the thick trace, thin bars of how much was said, and the moment's name at the right.
  function draw(doc, host, v) {
    host.replaceChildren();
    var svg = node(doc, 'svg', { 'class': 'pulse-svg', viewBox: '0 0 ' + v.w + ' ' + v.h, preserveAspectRatio: 'none', role: 'img', 'aria-label': 'The room’s reactions over the last minutes: ' + (v.label || 'this moment') });
    if (v.curFrom != null) svg.appendChild(node(doc, 'rect', { 'class': 'pulse-cur', x: v.curFrom, y: 0, width: Math.max(0, v.w - PAD - v.curFrom), height: v.h }));
    svg.appendChild(node(doc, 'line', { 'class': 'pulse-zero', x1: PAD, x2: v.w - PAD, y1: v.h / 2, y2: v.h / 2 }));
    v.bars.forEach(function (b) { svg.appendChild(node(doc, 'line', { 'class': 'pulse-bar', x1: b.x, x2: b.x, y1: v.h, y2: v.h - Math.max(2, b.h) })); });
    v.marks.forEach(function (m) { svg.appendChild(node(doc, 'line', { 'class': 'pulse-mark', x1: m.x, x2: m.x, y1: 0, y2: v.h })); });
    if (v.line) svg.appendChild(node(doc, 'path', { 'class': 'pulse-line', d: v.line }));
    svg.appendChild(node(doc, 'line', { 'class': 'pulse-now', x1: v.w - PAD, x2: v.w - PAD, y1: 0, y2: v.h }));
    host.appendChild(svg);
    // The ends are words in the page, so each screen sets them at its own size.
    [['pulse-end is-top', 'Agree'], ['pulse-end is-bottom', 'Disagree']].forEach(function (e) { var s = doc.createElement('span'); s.className = e[0]; s.textContent = e[1]; host.appendChild(s); });
    return svg;
  }

  var lib = { SPAN: SPAN, WIN: WIN, series: series, path: path, bars: bars, moment: moment, topEmoji: topEmoji, whole: whole, record: record, view: view, draw: draw };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.PulseLib = lib;
})(typeof window !== 'undefined' ? window : globalThis);
