// How stones move, with nothing drawn (ADDON-DESIGN.md, Weight and touch:
// Place your stones). Every stone has a place kept for it, in rows like eggs
// in a tray, and falls to it. Stones never push each other, so a heap cannot
// shake or spill, a slow computer gets the same result as a fast one, and no
// physics library is downloaded. x and y are pixels from the top left.
// Tested in tools/test/place-your-stones.test.mjs.
(function (root) {
  var STEP = 1 / 60, G = 2400, BOUNCE = 0.24, HAND = -2, POT = -1, MOST = 900;

  // Rows of round things in a box: how many fit across, and how tall n are.
  function across(w, r) { return Math.max(1, Math.floor(w / (2 * r))); }
  function rowsFor(n, w, r) {
    var a = across(w, r), b = Math.max(1, a - 1), pair = a + b, full = Math.floor(n / pair), left = n - full * pair;
    return full * 2 + (left > a ? 2 : left > 0 ? 1 : 0);
  }
  function tall(n, w, r) { var rows = rowsFor(n, w, r); return rows ? 2 * r + (rows - 1) * r * 1.74 : 0; }
  // The largest size at which the fullest box still fits.
  function size(counts, w, h, most) {
    for (var r = most; r > 2; r -= 0.5) if (counts.every(function (n) { return tall(n, w, r) <= h; })) return r;
    return 2;
  }
  // Where the i-th one sits, from the middle of the bottom row outward.
  function spot(i, box, r) {
    var a = across(box.w, r), b = Math.max(1, a - 1), row = 0, at = i;
    while (at >= (row % 2 ? b : a)) { at -= row % 2 ? b : a; row += 1; }
    var n = row % 2 ? b : a, mid = (n - 1) / 2, col = Math.floor(mid) + Math.ceil(at / 2) * (at % 2 ? 1 : -1), x = box.x + box.w / 2 + (col - mid) * 2 * r;
    return { x: x, y: box.y + box.h - r - row * r * 1.74 };
  }

  function createStones() {
    var stones = [], held = null, W = 0, H = 0, n = 0, open = 0, opening = false, all = false, still = true, quiet = 0, rs = { hand: 14, pot: 8, place: 8 }, before = null;
    var want = { mine: { hand: 0, places: [] }, others: { pot: 0, places: [] } };

    function top() { return H * 0.3; }
    function box(at) {
      if (at === HAND) return { x: 0, y: 0, w: W * 0.34, h: top() - 8 };
      if (at === POT) return want.mine.hand ? { x: W * 0.4, y: 0, w: W * 0.6, h: top() - 8 } : { x: W * 0.12, y: 0, w: W * 0.76, h: top() - 8 };
      var c = W / Math.max(1, n);
      return { x: c * at + c * 0.09, y: 0, w: c * 0.82, h: H - 4 };
    }
    function inPlace(i) { return (want.mine.places[i] || 0) + (want.others.places[i] || 0); }
    function fit() {
      if (!W || !n) return;
      var counts = [];
      for (var i = 0; i < n; i++) { counts.push(inPlace(i)); if (before) counts.push(before[i] || 0); }
      rs.place = size(counts, box(0).w, all ? H * 0.94 : H - top() - 12, Math.min(20, H * 0.06));
      rs.pot = size([want.others.pot], box(POT).w, box(POT).h, 12);
      rs.hand = size([want.mine.hand], box(HAND).w, box(HAND).h, Math.min(18, H * 0.055));
      var seen = {};
      // A person's own are at the bottom, so everyone's land on top of them.
      stones.slice().sort(function (a, b) { return a.mine === b.mine ? 0 : a.mine ? -1 : 1; }).forEach(function (s) {
        if (s === held) return;
        var at = seen[s.at] = seen[s.at] == null ? 0 : seen[s.at] + 1;
        s.size = s.at === HAND ? rs.hand : s.at === POT ? rs.pot : rs.place;
        var to = spot(at, box(s.at), s.size);
        s.gx = to.x; s.gy = to.y;
      });
    }
    function wake() { still = false; quiet = 0; }
    function live(mine, at) { return stones.filter(function (s) { return s !== held && s.mine === mine && s.at === at; }); }
    function add(mine, at, late) {
      var b = box(at), s = { mine: mine, at: at, x: b.x + b.w * (0.2 + 0.6 * ((late * 37 % 100) / 100)), y: -14 - late * 9, v: 0, r: 0, wait: late, fall: true };
      stones.push(s); return s;
    }
    // to: { mine: { hand, places }, others: { pot, places } }, how: 'still'
    // puts every stone where it ends up. together: everyone's are in the places.
    function set(to, how, together, was) {
      want = to; n = to.mine.places.length; before = was || null;
      var poured = together && !all;
      all = !!together; opening = all;
      var late = 0;
      [true, false].forEach(function (mine) {
        var t = mine ? to.mine : to.others, spots = [[mine ? HAND : POT, mine ? t.hand : t.pot]].concat(t.places.map(function (c, i) { return [i, c]; })), spare = [];
        spots.concat([[mine ? POT : HAND, 0]]).forEach(function (p) { var on = live(mine, p[0]); while (on.length > p[1]) spare.push(on.pop()); });
        spots.forEach(function (p) {
          var need = p[1] - live(mine, p[0]).length, nth = 0;
          for (; need > 0; need--) {
            var s = spare.pop();
            if (s) {
              s.fall = p[0] >= 0; s.at = p[0]; s.v = 0;
              // The gate opens first; then every place fills at once, a few at a time.
              s.wait = poured && !mine ? 14 + Math.floor(nth / 2) : 0;
              nth += 1;
            } else add(mine, p[0], Math.min(late, 60));
            late += 1;
          }
        });
        spare.forEach(function (s) { stones.splice(stones.indexOf(s), 1); });
      });
      fit(); wake();
      if (how === 'still') settle();
    }
    function step() {
      if (still) return false;
      var busy = false;
      open += ((opening ? 1 : 0) - open) * 0.16;
      if (Math.abs((opening ? 1 : 0) - open) > 0.01) busy = true; else open = opening ? 1 : 0;
      stones.forEach(function (s) {
        if (s === held) return;
        if (Math.abs(s.size - s.r) > 0.1) { s.r += (s.size - s.r) * 0.2; busy = true; } else s.r = s.size;
        if (s.wait > 0) { s.wait -= 1; busy = true; return; }
        var dx = s.gx - s.x;
        if (Math.abs(dx) > 0.2) { s.x += dx * 0.14; busy = true; } else s.x = s.gx;
        if (s.fall) {
          s.v += G * STEP; s.y += s.v * STEP; busy = true;
          if (s.y >= s.gy) { s.y = s.gy; if (s.v > 220) s.v = -s.v * BOUNCE; else { s.v = 0; s.fall = false; } }
        } else if (Math.abs(s.gy - s.y) > 0.2) { s.y += (s.gy - s.y) * 0.18; busy = true; } else s.y = s.gy;
      });
      quiet = busy || held ? 0 : quiet + 1;
      if (quiet > 3) still = true;
      return !still;
    }
    function settle() {
      open = opening ? 1 : 0;
      stones.forEach(function (s) { if (s === held) return; s.x = s.gx; s.y = s.gy; s.r = s.size; s.v = 0; s.wait = 0; s.fall = false; });
      still = !held;
    }
    return {
      set: set, step: step, settle: settle, resting: function () { return still; },
      size: function (w, h) { W = w; H = h; fit(); wake(); },
      // One of a person's own, picked up: the top one of a place or the hand.
      hold: function (at, x, y) { var on = live(true, at); held = on[on.length - 1] || null; if (held) { held.x = x; held.y = y; fit(); wake(); } return !!held; },
      carry: function (x, y) { if (held) { held.x = x; held.y = y; } },
      drop: function (at) { if (!held) return; held.at = at; held.fall = at >= 0; held.v = 0; held = null; wake(); },
      // How high n stones stand in a place, for the line the last round reached.
      reach: function (c) { return c && n ? H - 4 - tall(c, box(0).w, rs.place) : null; },
      state: function () { return { stones: stones, held: held, open: open, top: top(), pot: box(POT) }; }
    };
  }

  var lib = { STEP: STEP, HAND: HAND, POT: POT, MOST: MOST, tall: tall, size: size, spot: spot, createStones: createStones };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.StonesLib = lib;
})(typeof globalThis !== 'undefined' ? globalThis : this);
