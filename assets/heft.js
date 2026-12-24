// The balance, drawn (ADDON-DESIGN.md, Weight and touch): Weigh it up in a
// panel, on the stage, and in the results. The movement is HeftLib's; every
// word on it is real text, so it stays sharp at any size, follows the theme,
// and can be read aloud. Each thing a hand can do, a press and a key do too.
//
//   Heft.scene({ sides, reasons, rows, lifted, mine, words, onChange, onLift, enter })
//     -> { el, set({ rows, lifted, mine }) }
//     words: the reasons are written on the slabs (a stage); without it, their
//       numbers are (a panel, where the words are beside it).
//     onChange(mine): this person is weighing, by drag, press, or key.
//     onLift(n, on): a press on a slab takes reason n off, or puts it back.
//     fixed: the numbers in lifted that a press here cannot put back.
//     waiting: nobody weighs here and nothing is shown yet, so the reasons sit under it.
//     enter: the weights fall in when it is first drawn.
//   Heft.field({ sides, reasons, mine, onChange }) -> { el, set(mine) }
//     the panel's way to answer: the balance, and each reason's own buttons.
//   Heft.results({ sides, reasons, weights, lifted }, { onLift }) -> element
//     how many people put each reason on each side, and how heavily.
(function (root) {
  var L = root.LiveLib, HL = root.HeftLib;
  if (!L || !HL) return;
  var UNIT = 2;   // a reason goes on at medium, with room to go either way
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function press(cls, text, fn) { var b = el('button', cls, text); b.type = 'button'; if (fn) b.addEventListener('click', fn); return b; }
  function calm() { return !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function heft(v) { return L.HEFT[Math.abs(v)].toLowerCase(); }

  function scene(o) {
    var sides = o.sides, reasons = o.reasons, words = !!o.words, editing = !!o.onChange, lifting = !!o.onLift;
    var fixed = o.fixed || []; // taken off by the leader: only they put it back
    var mine = (o.mine || []).slice(), rows = o.rows || [], lifted = (o.lifted || []).slice(), chosen = 0, focusOn = 0;
    var box = el('div', 'heft' + (words ? ' is-words' : ' is-numbers') + (editing ? ' is-weighing' : ''));
    var stage = el('div', 'heft-scene'), beam = el('span', 'heft-beam'), post = el('span', 'heft-post');
    var pans = { '-1': el('span', 'heft-pan is-left'), 1: el('span', 'heft-pan is-right') };
    [post, beam, pans['-1'], pans[1]].forEach(function (n) { stage.appendChild(n); });
    var names = el('div', 'heft-names'), nameOf = {};
    [-1, 1].forEach(function (s, j) {
      var n = editing && words ? press('heft-name', sides[j], function () { if (chosen) put(chosen, s * UNIT); }) : el('span', 'heft-name', sides[j]);
      n.classList.add(j ? 'is-right' : 'is-left');
      nameOf[s] = n; names.appendChild(n);
    });
    var tray = el('div', 'heft-tray'), says = el('p', 'heft-says');
    says.setAttribute('role', 'status');
    box.append(stage, names, tray, says);
    if (!words) { stage.setAttribute('aria-hidden', 'true'); names.setAttribute('aria-hidden', 'true'); }

    var sim = HL.createBalance(), slabs = {}, loose = {}, W = 0, H = 0, line = 17, running = 0, last = 0, acc = 0, slow = 0, frames = 0, quietly = calm(), drag = null, drawn = false;
    function now() { return editing ? L.ownRows(reasons.map(function (r, i) { return mine[i] || 0; })) : rows; }
    function want() {
      var out = [];
      now().forEach(function (r, i) {
        if (lifted.indexOf(i + 1) >= 0) return;
        if (r[1]) out.push({ i: i + 1, side: -1, w: r[1] });
        if (r[3]) out.push({ i: i + 1, side: 1, w: r[3] });
      });
      return out;
    }
    function size() {
      W = stage.clientWidth; H = stage.clientHeight;
      if (!W || !H) return;
      line = parseFloat(root.getComputedStyle(stage).fontSize) * 1.2 || 17;
      sim.size(H - 48 - travel(), words ? Math.ceil(line) + 5 : 16);
      paint();
    }
    function travel() { return Math.min(26, H * 0.09); }
    function slabFor(x) {
      var key = x.i + ':' + x.side, b = slabs[key];
      if (b) return b;
      var acts = words && (editing || lifting);
      b = acts ? press('heft-slab') : el('span', 'heft-slab');
      b.classList.add(x.side < 0 ? 'is-left' : 'is-right');
      b.appendChild(el('span', 'heft-word', words ? reasons[x.i - 1] : String(x.i)));
      if (words) b.title = reasons[x.i - 1];
      if (acts && editing) { b.setAttribute('data-heft', String(x.i)); hand(b, x.i); keys(b, x.i); b.addEventListener('click', function () { if (!moved()) heavier(x.i); }); }
      if (acts && lifting) b.addEventListener('click', function () { o.onLift(x.i, true); });
      slabs[key] = b; stage.appendChild(b);
      return b;
    }
    function paint() {
      var st = sim.state(), T = travel(), at = H - 30, reach = W * 0.25, seen = {};
      var down = { '-1': -st.tilt * T, 1: st.tilt * T };
      beam.style.width = reach * 2 + 'px';
      beam.style.transform = 'translate(' + (W / 2 - reach) + 'px,' + (at - 3) + 'px) rotate(' + (Math.atan2(st.tilt * T, reach) * 180 / Math.PI) + 'deg)';
      post.style.transform = 'translate(' + (W / 2 - 13) + 'px,' + at + 'px)';
      [-1, 1].forEach(function (s) { pans[s].style.width = W * 0.46 + 'px'; pans[s].style.transform = 'translate(' + (W / 2 + s * reach - W * 0.23) + 'px,' + (at - 16 + down[s]) + 'px)'; });
      var most = st.slabs.reduce(function (m, x) { return Math.max(m, x.w); }, 1);
      function put_(b, x, side, y, h, w) {
        var wide = W * 0.44 * (0.7 + 0.3 * w / most);
        b.style.width = wide + 'px'; b.style.height = Math.max(4, h - 2) + 'px';
        b.style.transform = 'translate(' + (W / 2 + side * reach - wide / 2) + 'px,' + (at - 16 + down[side] - y - h) + 'px)';
      }
      st.slabs.forEach(function (x) {
        var b = slabFor(x), key = x.i + ':' + x.side; seen[key] = true;
        b.style.setProperty('--lines', String(Math.max(1, Math.floor((x.h - 4) / line))));
        b.classList.toggle('is-held', !!x.held);
        b.classList.remove('is-leaving');
        put_(b, x, x.side, x.y, x.h, x.w);
        var r = now()[x.i - 1] || [0, 0, 0, 0], n = x.side < 0 ? r[0] : r[2], side = sides[x.side < 0 ? 0 : 1];
        if (words) b.setAttribute('aria-label', reasons[x.i - 1] + '. ' + side + ', ' + (editing ? heft(mine[x.i - 1]) + '. Press to change its weight.' : L.counted(n, 'person', 'people') + (lifting ? '. Press to take it off.' : '.')));
      });
      st.leaving.forEach(function (x) { var key = x.i + ':' + x.side, b = slabs[key]; if (!b || seen[key]) return; seen[key] = true; b.classList.add('is-leaving'); put_(b, x, x.side, x.y, x.h, most); });
      Object.keys(slabs).forEach(function (key) { if (!seen[key]) { slabs[key].remove(); delete slabs[key]; } });
      st.drops.forEach(function (d, i) {
        var b = loose[i];
        if (!b) { b = loose[i] = el('span', 'heft-drop'); stage.appendChild(b); }
        b.className = 'heft-drop ' + (d.side < 0 ? 'is-left' : 'is-right');
        put_(b, d, d.side, d.y, 12, most * 0.2); b.style.width = W * 0.16 + 'px';
        b.style.transform = 'translate(' + (W / 2 + d.side * reach - W * 0.08) + 'px,' + (at - 28 + down[d.side] - d.y) + 'px)';
      });
      Object.keys(loose).forEach(function (i) { if (!st.drops[i]) { loose[i].remove(); delete loose[i]; } });
      if (focusOn) { var f = box.querySelector('[data-heft="' + focusOn + '"]:not(.is-leaving)'); if (f) { f.focus({ preventScroll: true }); focusOn = 0; } }
    }
    // Fixed steps whatever the screen's speed, and no frames at all at rest.
    function run() { if (!running && !quietly && root.requestAnimationFrame) { last = 0; frames = 0; slow = 0; running = root.requestAnimationFrame(tick); } }
    function tick(t) {
      running = 0;
      if (!box.isConnected) return;
      var gone = last ? (t - last) / 1000 : HL.STEP; last = t; frames += 1;
      if (frames > 10) slow += gone;
      acc = Math.min(acc + gone, HL.STEP * 5);
      while (acc >= HL.STEP) { acc -= HL.STEP; sim.step(); }
      // A computer too busy to draw it gets the result without the movement.
      if (frames === 40 && slow / 30 > 0.055) { quietly = true; sim.settle(); }
      paint();
      if (!sim.resting()) running = root.requestAnimationFrame(tick);
    }
    function redraw(how) {
      sim.set(want(), quietly ? 'still' : how);
      drawTray();
      says.textContent = o.waiting ? '' : editing && !mine.some(Boolean) ? (words ? 'Drag each reason to a side, or choose it and then a side. Leave off any that do not matter.' : '') : L.balanceSays(sides, now(), lifted);
      if (W) paint();
      if (!sim.resting()) run();
    }
    function put(i, v) {
      while (mine.length < reasons.length) mine.push(0);
      mine[i - 1] = v; chosen = 0;
      redraw('drop');
      o.onChange(mine.slice());
    }
    function heavier(i) { var v = mine[i - 1], w = Math.abs(v) % 3 + 1; focusOn = i; put(i, v < 0 ? -w : w); }
    function moved() { return !!(drag && drag.moved); }
    function keys(b, i) {
      b.addEventListener('keydown', function (ev) {
        var v = mine[i - 1] || 0, w = Math.abs(v) || UNIT, to = null;
        if (ev.key === 'ArrowLeft') to = -w; else if (ev.key === 'ArrowRight') to = w;
        else if (v && ev.key === 'ArrowUp') to = (v < 0 ? -1 : 1) * Math.min(3, w + 1);
        else if (v && ev.key === 'ArrowDown') to = (v < 0 ? -1 : 1) * Math.max(1, w - 1);
        else if (v && (ev.key === 'Delete' || ev.key === 'Backspace')) to = 0;
        if (to == null) return;
        ev.preventDefault();
        if (to !== v) { focusOn = i; put(i, to); }
      });
    }
    function drawTray() {
      tray.replaceChildren();
      if (!words) { tray.hidden = true; return; }
      var list = editing ? reasons.map(function (r, i) { return i + 1; }).filter(function (i) { return !mine[i - 1]; }) : o.waiting ? reasons.map(function (r, i) { return i + 1; }) : lifted;
      tray.hidden = !list.length;
      if (!editing && !o.waiting && list.length) tray.appendChild(el('span', 'heft-off', 'Taken off'));
      list.forEach(function (i) {
        var back = lifting && fixed.indexOf(i) < 0;
        var b = back ? press('heft-chip', reasons[i - 1], function () { o.onLift(i, false); }) : editing ? press('heft-chip', reasons[i - 1]) : el('span', 'heft-chip', reasons[i - 1]);
        if (back) b.setAttribute('aria-label', 'Put back: ' + reasons[i - 1]);
        if (editing) {
          b.setAttribute('data-heft', String(i));
          b.setAttribute('aria-pressed', String(chosen === i));
          b.setAttribute('aria-label', reasons[i - 1] + '. Left arrow for ' + sides[0] + ', right arrow for ' + sides[1] + '.');
          b.addEventListener('click', function () { if (moved()) return; chosen = chosen === i ? 0 : i; focusOn = i; drawTray(); paint(); });
          hand(b, i); keys(b, i);
        }
        tray.appendChild(b);
      });
      box.classList.toggle('has-chosen', !!chosen);
    }
    // The hand has one strength, so a heavy reason lags behind it and a light
    // one keeps up. What is lifted off stops counting while it is held.
    function hand(b, i) {
      b.addEventListener('pointerdown', function (ev) {
        if (ev.button > 0 || ev.isPrimary === false) return;
        var r = b.getBoundingClientRect(), v = mine[i - 1] || 0;
        drag = { i: i, id: ev.pointerId, from: { x: ev.clientX, y: ev.clientY }, to: { x: ev.clientX, y: ev.clientY }, at: { x: r.left + r.width / 2, y: r.top + r.height / 2 }, w: Math.abs(v) || UNIT, side: v < 0 ? -1 : 1, on: !!v, moved: false, b: b };
        document.addEventListener('pointermove', carry); document.addEventListener('pointerup', drop); document.addEventListener('pointercancel', drop);
      });
    }
    function carry(ev) {
      var b = drag && drag.b;
      if (!drag || ev.pointerId !== drag.id) return;
      drag.to = { x: ev.clientX, y: ev.clientY };
      if (!drag.moved) {
        if (Math.abs(drag.to.x - drag.from.x) + Math.abs(drag.to.y - drag.from.y) < 7) return;
        drag.moved = true;
        b.classList.add('is-held');
        drag.ghost = el('span', 'heft-ghost is-' + heft(drag.w), reasons[drag.i - 1]);
        document.body.appendChild(drag.ghost);
        box.classList.add('is-carrying');
        if (drag.on) { sim.hold(drag.i, drag.side, true); run(); }
        follow();
      }
      var s = over(drag.to);
      [-1, 1].forEach(function (k) { nameOf[k].classList.toggle('is-over', s === k); });
    }
    function follow() {
      if (!drag || !drag.ghost) return;
      var pull = quietly ? 1 : [0, 0.42, 0.24, 0.13][drag.w], dx = (drag.to.x - drag.at.x) * pull;
      drag.at.x += dx; drag.at.y += (drag.to.y - drag.at.y) * pull;
      drag.ghost.style.transform = 'translate(' + drag.at.x + 'px,' + drag.at.y + 'px) translate(-50%,-50%) rotate(' + Math.max(-7, Math.min(7, dx * 0.5)) + 'deg)';
      root.requestAnimationFrame(follow);
    }
    // Which side a point is over: anywhere in that half of the balance.
    function over(p) {
      var r = stage.getBoundingClientRect(), n = names.getBoundingClientRect();
      if (p.x < r.left - 12 || p.x > r.right + 12 || p.y < r.top - 24 || p.y > n.bottom + 8) return 0;
      return p.x < r.left + r.width / 2 ? -1 : 1;
    }
    function drop(ev) {
      if (!drag || ev.pointerId !== drag.id) return;
      document.removeEventListener('pointermove', carry); document.removeEventListener('pointerup', drop); document.removeEventListener('pointercancel', drop);
      var d = drag, s = ev.type === 'pointercancel' ? null : over(d.to);
      box.classList.remove('is-carrying');
      [-1, 1].forEach(function (k) { nameOf[k].classList.remove('is-over'); });
      if (d.ghost) d.ghost.remove();
      if (d.b) d.b.classList.remove('is-held');
      if (d.moved) {
        if (d.on) sim.hold(d.i, d.side, false);
        if (s == null) redraw('drop');
        else {
          put(d.i, s * d.w);
          if (s && !quietly) { sim.dropFrom(d.i, s, stage.getBoundingClientRect().top + H - 40 - d.at.y); run(); }
        }
        // The click that follows a drag is not a press.
        setTimeout(function () { drag = null; }, 0);
      } else drag = null;
    }

    if (root.ResizeObserver) new root.ResizeObserver(function () {
      if (stage.clientWidth === W && stage.clientHeight === H) return;
      size();
      if (!drawn && W) { drawn = true; redraw(o.enter ? 'drop' : 'still'); } else if (quietly) { sim.settle(); paint(); } else run();
    }).observe(stage);
    redraw('still');
    if (o.enter && !quietly) sim.set([], 'still');
    return {
      el: box,
      set: function (x) {
        if (x.rows) rows = x.rows;
        if (x.lifted) lifted = x.lifted.slice();
        if (x.fixed) fixed = x.fixed.slice();
        // A reason in the hand is never pulled away by an answer arriving.
        if (x.mine && !(drag && drag.moved) && JSON.stringify(x.mine) !== JSON.stringify(mine)) mine = x.mine.slice(); else if (x.mine && !x.rows) return;
        redraw('drop');
      },
      held: function () { return !!(drag && drag.moved); },
      resting: function () { return sim.resting(); }, tilt: function () { return sim.state().tilt; }
    };
  }

  function field(o) {
    var mine = o.reasons.map(function (r, i) { return (o.mine || [])[i] || 0; });
    var box = el('div', 'heft-field'), top = scene({ sides: o.sides, reasons: o.reasons, rows: L.ownRows(mine) });
    var ol = el('ol', 'heft-rows');
    box.append(top.el, ol);
    function put(i, v, where) { mine = mine.slice(); mine[i] = v; top.set({ rows: L.ownRows(mine) }); draw(i, where); o.onChange(mine.slice()); }
    function draw(at, where) {
      ol.replaceChildren();
      o.reasons.forEach(function (r, i) {
        var li = el('li'), v = mine[i];
        li.appendChild(el('span', 'heft-row-word', r));
        var pair = el('span', 'heft-row-sides'); pair.setAttribute('role', 'group'); pair.setAttribute('aria-label', r);
        o.sides.forEach(function (name, j) {
          var s = j ? 1 : -1, on = v * s > 0;
          var b = press('sort-chip', name, function () { put(i, on ? 0 : s * (Math.abs(v) || UNIT), 'side' + j); });
          b.setAttribute('aria-pressed', String(on)); b.setAttribute('data-at', i + ':side' + j); b.setAttribute('data-keep-focus', 'heft-' + b.getAttribute('data-at'));
          pair.appendChild(b);
        });
        li.appendChild(pair);
        var how = el('span', 'heft-row-weights'); how.setAttribute('role', 'group'); how.setAttribute('aria-label', 'How heavy');
        [1, 2, 3].forEach(function (w) {
          var b = press('heft-weight is-w' + w, L.HEFT[w], function () { put(i, (v < 0 ? -1 : 1) * w, 'w' + w); });
          b.setAttribute('aria-pressed', String(Math.abs(v) === w)); b.setAttribute('data-at', i + ':w' + w); b.setAttribute('data-keep-focus', 'heft-' + b.getAttribute('data-at'));
          how.appendChild(b);
        });
        // It opens under the side just pressed, which stays where it is.
        if (v) li.appendChild(how);
        ol.appendChild(li);
      });
      if (at != null) { var f = ol.querySelector('[data-at="' + at + ':' + where + '"]'); if (f) f.focus({ preventScroll: true }); }
    }
    draw();
    return { el: box, set: function (m) { mine = o.reasons.map(function (r, i) { return (m || [])[i] || 0; }); top.set({ rows: L.ownRows(mine) }); draw(); } };
  }

  function results(r, opts) {
    opts = opts || {};
    var box = el('div', 'heft-results'), most = r.weights.reduce(function (m, w) { return Math.max(m, w[1], w[3]); }, 1);
    var head = el('div', 'heft-results-head'); head.appendChild(el('span', null, r.sides[0])); head.appendChild(el('span', null, r.sides[1])); box.appendChild(head);
    var ul = el('ul');
    r.reasons.forEach(function (name, i) {
      var li = el('li'), w = r.weights[i], off = r.lifted.indexOf(i + 1) >= 0;
      li.classList.toggle('is-off', off);
      li.appendChild(el('span', 'heft-row-word', name));
      var bars = el('span', 'heft-bars');
      [0, 2].forEach(function (j) {
        var side = el('span', 'heft-bar ' + (j ? 'is-right' : 'is-left'));
        side.style.setProperty('--share', Math.round(w[j + 1] / most * 100) + '%');
        side.appendChild(el('span', 'heft-count', w[j] ? L.counted(w[j], 'person', 'people') : ''));
        bars.appendChild(side);
      });
      li.appendChild(bars);
      if (opts.onLift && (w[1] || w[3])) {
        var b = root.PanelControls ? root.PanelControls.b(off ? 'Put it back' : 'Take it off', 'text small', function () { opts.onLift(i + 1, !off); }) : press('btn-secondary', off ? 'Put it back' : 'Take it off', function () { opts.onLift(i + 1, !off); });
        b.setAttribute('aria-label', (off ? 'Put it back: ' : 'Take it off: ') + name);
        b.setAttribute('data-keep-focus', 'heft-' + (i + 1));
        li.appendChild(b);
      }
      ul.appendChild(li);
    });
    box.appendChild(ul);
    return box;
  }

  root.Heft = { scene: scene, field: field, results: results };
})(typeof globalThis !== 'undefined' ? globalThis : this);
