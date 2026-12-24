// How a balance moves, with nothing drawn (ADDON-DESIGN.md, Weight and touch).
// Each side is a stack of slabs on a level tray, and the beam swings on a
// spring. Slabs only ever move up and down, so a stack cannot topple or shake,
// a slow computer gets the same result as a fast one, and no physics library
// is downloaded. The lean changes when a weight lands, never before.
// Heights are pixels up from the tray. Tested in tools/test/weigh-it-up.test.mjs.
(function (root) {
  var STEP = 1 / 60, G = 2600, SWING = 26, CALM = 3, BOUNCE = 0.22;

  function createBalance() {
    var stacks = { '-1': [], 1: [] }, drops = [], leaving = [], beam = { s: 0, v: 0 }, roof = 300, k = 6, min = 26, quiet = 0, still = true;

    function stack(side) { return stacks[side]; }
    function find(i, side) { return stack(side).filter(function (x) { return x.i === i; })[0] || null; }
    function all() { return stacks['-1'].concat(stacks[1]); }
    function load(side) { return stack(side).reduce(function (n, x) { return n + (x.held ? 0 : x.landed); }, 0); }
    function lean() { var l = load(-1), r = load(1); return l + r ? (r - l) / (l + r) : 0; }
    // Soft at the ends, so a small difference shows and a large one never tips over.
    function goal() { return Math.tanh(lean() * 2.2); }
    function top(side) { return stack(side).reduce(function (n, x) { return x.held ? n : Math.max(n, x.y + x.h); }, 0); }
    function wake() { still = false; quiet = 0; }

    // One height for each unit of weight, the same on both sides, so the
    // stacks can be compared; the taller one always fits under the roof.
    function fit() {
      var need = [-1, 1].map(function (s) { var on = stack(s); return { n: on.length, w: on.reduce(function (n, x) { return n + x.w; }, 0), big: on.reduce(function (n, x) { return Math.max(n, x.w); }, 0) }; });
      var room = roof * 0.94, low = min;
      need.forEach(function (d) { if (d.n && d.n * low > room) low = room / d.n; });
      k = 1e9;
      need.forEach(function (d) { if (d.w) k = Math.min(k, (room - d.n * low) / d.w, (roof * 0.4) / d.big); });
      if (k === 1e9) k = 6;
      all().forEach(function (x) { x.goal = low + Math.max(0, k) * x.w; });
    }
    function hit(side, w, speed) {
      var on = load(-1) + load(1);
      beam.v += side * Math.min(1, w / Math.max(1, on)) * Math.min(3.2, speed / 260);
    }

    // want: [{ i, side, w }] what belongs on the balance. how: 'drop' lets
    // new weight fall, 'still' puts everything where it ends up.
    function set(want, how) {
      var falls = how !== 'still', late = 0;
      [-1, 1].forEach(function (s) {
        stacks[s] = stack(s).filter(function (x) {
          var stay = want.some(function (d) { return d.i === x.i && d.side === s && d.w > 0; });
          if (!stay && falls && !x.held) leaving.push({ i: x.i, side: s, y: x.y, h: x.h, v: 700 });
          return stay;
        });
      });
      want.filter(function (d) { return d.w > 0; }).sort(function (a, b) { return b.w - a.w || a.i - b.i; }).forEach(function (d) {
        var x = find(d.i, d.side);
        if (!x) {
          x = { i: d.i, side: d.side, w: d.w, landed: falls ? 0 : d.w, h: min, y: falls ? roof + 40 + late * 70 : 0, v: 0, goal: min, down: !falls };
          late += 1;
          stack(d.side).push(x);
        } else if (d.w > x.w && falls && drops.length < 10) {
          drops.push({ i: d.i, side: d.side, w: d.w - x.w, y: roof + 30 + drops.length * 46, v: 0 });
          x.w = d.w;
        } else {
          x.w = d.w;
          if (x.down) x.landed = d.w - drops.reduce(function (n, p) { return n + (p.i === d.i && p.side === d.side ? p.w : 0); }, 0);
        }
      });
      fit();
      wake();
      if (!falls) settle();
    }
    function step() {
      if (still) return false;
      var busy = false;
      [-1, 1].forEach(function (s) {
        var floor = 0;
        stack(s).forEach(function (x) {
          if (x.held) return;
          x.h += (x.goal - x.h) * 0.18;
          if (Math.abs(x.goal - x.h) > 0.3) busy = true; else x.h = x.goal;
          if (x.y > floor + 0.01 || x.v > 0) {
            x.v -= G * STEP; x.y += x.v * STEP; busy = true;
            if (x.y <= floor) {
              var speed = -x.v;
              x.y = floor; x.v = speed > 160 ? speed * BOUNCE : 0;
              if (!x.down) { x.down = true; x.landed = x.w - drops.reduce(function (n, p) { return n + (p.i === x.i && p.side === s ? p.w : 0); }, 0); }
              hit(s, x.landed, speed);
            }
          } else x.y = floor;
          floor = Math.max(floor, x.y + x.h);
        });
      });
      drops = drops.filter(function (p) {
        p.v -= G * STEP; p.y += p.v * STEP; busy = true;
        if (p.y > top(p.side)) return true;
        var x = find(p.i, p.side);
        if (x) { x.landed += p.w; hit(p.side, p.w, -p.v); }
        return false;
      });
      leaving = leaving.filter(function (p) { p.v += 1800 * STEP; p.y += p.v * STEP; busy = true; return p.y < roof + 80; });
      beam.v += ((goal() - beam.s) * SWING - beam.v * CALM) * STEP;
      beam.s += beam.v * STEP;
      if (beam.s > 1.15) { beam.s = 1.15; beam.v = -Math.abs(beam.v) * 0.3; }
      if (beam.s < -1.15) { beam.s = -1.15; beam.v = Math.abs(beam.v) * 0.3; }
      if (Math.abs(beam.v) > 0.006 || Math.abs(goal() - beam.s) > 0.004) busy = true;
      quiet = busy ? 0 : quiet + 1;
      if (quiet > 6) { beam.s = goal(); beam.v = 0; still = true; }
      return !still;
    }
    // Everything where it ends up, at once: for someone who asked for less motion.
    function settle() {
      drops = []; leaving = [];
      [-1, 1].forEach(function (s) {
        var floor = 0;
        stack(s).forEach(function (x) { if (x.held) return; x.h = x.goal; x.y = floor; x.v = 0; x.down = true; x.landed = x.w; floor += x.h; });
      });
      beam.s = goal(); beam.v = 0; still = true;
    }
    return {
      set: set, step: step, settle: settle, lean: lean,
      size: function (r, m) { roof = r; min = m; fit(); wake(); },
      resting: function () { return still; },
      hold: function (i, side, on) { var x = find(i, side); if (!x) return; x.held = on; if (!on) { x.y = Math.max(x.y, top(side)); x.v = 0; } wake(); },
      // Let go above a side: it falls from where the hand was.
      dropFrom: function (i, side, y) { var x = find(i, side); if (x) { x.y = Math.max(y, 0); x.v = 0; x.down = false; x.landed = 0; wake(); } },
      state: function () { return { slabs: all(), drops: drops, leaving: leaving, tilt: beam.s }; }
    };
  }

  var lib = { STEP: STEP, createBalance: createBalance };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.HeftLib = lib;
})(typeof globalThis !== 'undefined' ? globalThis : this);
