// Tie ideas together, worked out (ADDON-DESIGN.md, Weight and touch): where
// each idea sits once ties pull on it. Pure, with no clock and no chance in
// it, so the same ties give the same picture on every screen and to someone
// who comes in late. Tested in tools/test/tie-ideas.test.mjs.
//
//   layout(ideas, ties, total) -> [{ x, y, w, h, lines }], font
//     In a box WIDE by TALL that every screen scales to its own size.
//     ties: [[i, j, people]], counted from one. total: how many people tied any.
//   spring(at, to, dt) moves one thing toward where it belongs.
(function (root) {
  var WIDE = 1000, TALL = 400, GAP = 16, EDGE = 6;

  // Room for the words, from their length alone, so no screen's own fonts move an idea.
  function fontOf(n) { return n <= 6 ? 28 : n <= 9 ? 24 : 21; }
  function sizeOf(text, n) {
    var f = fontOf(n), most = n <= 6 ? 250 : n <= 9 ? 215 : 190, per = Math.floor((most - 28) / (f * 0.54));
    var lines = 1, at = 0, long = 0;
    String(text || '').trim().split(/\s+/).forEach(function (w) {
      var len = Math.min(w.length, per);
      if (at && at + 1 + len > per) { lines += 1; at = len; } else at += (at ? 1 : 0) + len;
      long = Math.max(long, at);
    });
    lines = Math.min(3, lines);
    return { w: Math.round(Math.max(96, Math.min(most, (lines > 1 ? per : long) * f * 0.54 + 28))), h: Math.round(lines * f * 1.22 + 18), lines: lines };
  }
  // Where they start: rows, in the leader's order.
  function seats(sizes) {
    var n = sizes.length, rows = n <= 3 ? 1 : n <= 8 ? 2 : 3, cols = Math.ceil(n / rows);
    return sizes.map(function (s, i) {
      var r = Math.floor(i / cols), inRow = Math.min(cols, n - r * cols), c = i - r * cols;
      return { x: WIDE * (c + 0.5) / inRow, y: TALL * (r + 0.5) / rows, w: s.w, h: s.h, lines: s.lines };
    });
  }
  function apart(a, b) {
    var x = Math.abs(a.x - b.x) - (a.w + b.w) / 2, y = Math.abs(a.y - b.y) - (a.h + b.h) / 2;
    return { x: x, y: y, gap: Math.hypot(Math.max(0, x), Math.max(0, y)) };
  }
  function keepIn(p) {
    p.x = Math.max(p.w / 2 + EDGE, Math.min(WIDE - p.w / 2 - EDGE, p.x));
    p.y = Math.max(p.h / 2 + EDGE, Math.min(TALL - p.h / 2 - EDGE, p.y));
  }
  // Push any two that touch apart, along whichever way is shorter.
  function part(ps, most) {
    for (var t = 0; t < most; t++) {
      var hit = false;
      for (var i = 0; i < ps.length; i++) for (var j = i + 1; j < ps.length; j++) {
        var a = ps[i], b = ps[j], d = apart(a, b);
        if (d.x >= GAP - 0.5 || d.y >= GAP - 0.5) continue;
        hit = true;
        // Now and then the longer way, so three in a corner cannot trade places forever.
        var side = (GAP - d.x < GAP - d.y) !== (t % 9 === 8), by = (side ? GAP - d.x : GAP - d.y) / 2 + 0.3, k = side ? 'x' : 'y';
        var way = a[k] < b[k] || (a[k] === b[k] && i < j) ? 1 : -1;
        a[k] -= way * by; b[k] += way * by;
      }
      ps.forEach(keepIn);
      if (!hit) return true;
    }
    return false;
  }
  function places(ps) { return ps.map(function (p) { return { x: p.x, y: p.y }; }); }
  function layout(ideas, ties, total) {
    var n = ideas.length, sizes = ideas.map(function (t) { return sizeOf(t, n); }), home = seats(sizes);
    var ps = home.map(function (p) { return Object.assign({}, p); }), pull = {};
    (ties || []).forEach(function (t) { if (ps[t[0] - 1] && ps[t[1] - 1]) pull[t[0] + '-' + t[1]] = Math.min(1, t[2] / Math.max(1, total || 1)); });
    if (!Object.keys(pull).length) { part(ps, 200); return { font: fontOf(n), at: ps }; }
    // Nudging cannot pass through a full room, so tied ideas trade seats first.
    return { font: fontOf(n), at: pulled(traded(home, pull), pull) };
  }
  // Tied by everyone, side by side; by one of many, only a little nearer. Not tied, room between.
  function wanted(w) { return w ? GAP + 14 + (1 - w) * 260 : 150; }
  function slack(ps, pull) {
    return Object.keys(pull).reduce(function (sum, k) { var t = k.split('-'); return sum + pull[k] * Math.max(0, apart(ps[t[0] - 1], ps[t[1] - 1]).gap - wanted(pull[k])); }, 0);
  }
  // Trade two seats at a time while it brings tied ideas nearer. Every seat has room for any idea.
  // Seats near where they began cost less, so one more answer does not send half the stage across it.
  function traded(home, pull) {
    var ps = home.map(function (p) { return Object.assign({}, p); }), least = cost();
    function cost() { return slack(ps, pull) + 0.05 * ps.reduce(function (sum, p, k) { return sum + Math.hypot(p.x - home[k].x, p.y - home[k].y); }, 0); }
    function trade(a, b) { var x = a.x, y = a.y; a.x = b.x; a.y = b.y; b.x = x; b.y = y; }
    for (var turn = 0; turn < 40; turn++) {
      var best = null;
      for (var i = 0; i < ps.length; i++) for (var j = i + 1; j < ps.length; j++) {
        trade(ps[i], ps[j]);
        var now = cost(); if (now < least - 1) { least = now; best = [i, j]; }
        trade(ps[i], ps[j]);
      }
      if (!best) break;
      trade(ps[best[0]], ps[best[1]]);
    }
    return ps;
  }
  function pulled(home, pull) {
    var ps = home.map(function (p) { return Object.assign({}, p); }), n = ps.length, stride = 1;
    // Kept apart the whole way, so there is always a picture with none over another to stop at.
    part(ps, 200);
    var good = places(ps);
    function back() { ps.forEach(function (p, k) { p.x = good[k].x; p.y = good[k].y; }); }
    for (var step = 0; step < 320; step++) {
      var ease = 1 - step / 400, move = ps.map(function () { return { x: 0, y: 0 }; });
      for (var i = 0; i < n; i++) for (var j = i + 1; j < n; j++) {
        var a = ps[i], b = ps[j], w = pull[(i + 1) + '-' + (j + 1)], g = apart(a, b).gap, want = wanted(w);
        var dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
        var by = w ? Math.max(0, g - want) * (0.03 + 0.12 * w) : -Math.max(0, want - g) * 0.02;
        move[i].x += dx / len * by; move[i].y += dy / len * by; move[j].x -= dx / len * by; move[j].y -= dy / len * by;
      }
      ps.forEach(function (p, k) {
        var x = move[k].x * ease + (home[k].x - p.x) * 0.004, y = move[k].y * ease + (home[k].y - p.y) * 0.004, far = Math.hypot(x, y);
        far = stride * (far > 12 ? 12 / far : 1);
        p.x += x * far; p.y += y * far;
        keepIn(p);
      });
      if (part(ps, 24)) { good = places(ps); stride = Math.min(1, stride * 1.3); }
      // No room that way: back to where there was, and a shorter step.
      else { back(); stride = Math.max(0.02, stride / 2); }
    }
    if (!part(ps, 600)) back();
    return ps;
  }

  // The bend of a tie, so it goes around an idea it does not belong to: how far
  // its middle moves to the side.
  function bend(a, b, others) {
    var dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1, best = 0, least = Infinity;
    [0, 50, -50, 100, -100, 150, -150].forEach(function (off) {
      var cx = (a.x + b.x) / 2 - dy / len * off * 2, cy = (a.y + b.y) / 2 + dx / len * off * 2, hits = 0;
      for (var t = 0.1; t < 0.95; t += 0.05) {
        var x = (1 - t) * (1 - t) * a.x + 2 * t * (1 - t) * cx + t * t * b.x, y = (1 - t) * (1 - t) * a.y + 2 * t * (1 - t) * cy + t * t * b.y;
        if (y < 0 || y > TALL || x < 0 || x > WIDE) hits += 1;
        others.forEach(function (o) { if (Math.abs(x - o.x) < o.w / 2 + 4 && Math.abs(y - o.y) < o.h / 2 + 4) hits += 1; });
      }
      var cost = hits + Math.abs(off) / 1000;
      if (cost < least) { least = cost; best = off; }
    });
    return best;
  }

  // Ideas that at least half the people tied, one to the next: what drifted together, in words.
  function groups(n, ties, total) {
    var up = []; for (var i = 0; i <= n; i++) up.push(i);
    function top(x) { while (up[x] !== x) x = up[x]; return x; }
    (ties || []).forEach(function (t) { if (t[2] * 2 >= total && t[2] >= Math.min(2, total)) up[Math.max(top(t[0]), top(t[1]))] = Math.min(top(t[0]), top(t[1])); });
    var by = {};
    for (i = 1; i <= n; i++) (by[top(i)] = by[top(i)] || []).push(i);
    return Object.keys(by).map(function (k) { return by[k]; }).filter(function (g) { return g.length > 1; });
  }

  // One step toward where it belongs: heavy enough to swing past a little, once.
  function spring(p, to, dt) {
    var k = 90, c = 13;
    p.vx = (p.vx || 0) + ((to.x - p.x) * k - (p.vx || 0) * c) * dt; p.vy = (p.vy || 0) + ((to.y - p.y) * k - (p.vy || 0) * c) * dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (Math.abs(p.vx) + Math.abs(p.vy) < 3 && Math.abs(to.x - p.x) + Math.abs(to.y - p.y) < 0.6) { p.x = to.x; p.y = to.y; p.vx = p.vy = 0; return true; }
    return false;
  }

  var lib = { WIDE: WIDE, TALL: TALL, GAP: GAP, layout: layout, apart: apart, bend: bend, groups: groups, spring: spring };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.TiesLib = lib;
})(typeof globalThis !== 'undefined' ? globalThis : this);
