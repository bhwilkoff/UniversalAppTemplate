// Place your stones, drawn (ADDON-DESIGN.md, Weight and touch): the stage where
// a person places their own and the class's gather, the panel's rows, and the
// results. The movement is StonesLib's. Every word is real text over the
// picture, and each thing a hand can do, a press and a key do too.
//
//   Stones.scene({ places, each, editing, mine, gathered, rows, before, enter, onChange })
//     -> { el, set({ mine, sent, gathered, rows, before }), held(), left(), resting() }
//     mine: how many of this person's stones are in each place.
//     shown: everyone's can be seen now; after: they show once this person's are in.
//     sent: this person's stones are saved, so they are among those gathered.
//     gathered: how many people have placed theirs, before the results show.
//     rows: everyone's, [people, stones] for each place; null keeps the gate shut.
//     before: the stones in each place the first time this was asked.
//     onChange(mine): this person placed or took back a stone.
//   Stones.field({ places, each, mine, onChange }) -> { el }
//   Stones.results({ places, stones }, before) -> element
(function (root) {
  var L = root.LiveLib, SL = root.StonesLib;
  if (!L || !SL) return;
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function press(cls, text, fn) { var b = el('button', cls, text); b.type = 'button'; if (fn) b.addEventListener('click', fn); return b; }
  function calm() { return !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function sum(list) { return (list || []).reduce(function (a, b) { return a + b; }, 0); }
  function stones(n) { return L.counted(n, 'stone', 'stones'); }
  function people(n) { return L.counted(n, 'person', 'people'); }
  function whole(list, n) { var out = []; for (var i = 0; i < n; i++) out.push((list || [])[i] || 0); return out; }

  function scene(o) {
    var places = o.places, each = o.each, n = places.length, mine = whole(o.mine, n), gathered = o.gathered || 0, rows = o.rows || null, editing = !!o.editing;
    var box = el('div', 'stones' + (editing ? ' is-placing' : '')), board = el('div', 'stones-board'), pic = el('canvas', 'stones-pic'), says = el('p', 'stones-says');
    pic.setAttribute('aria-hidden', 'true'); says.setAttribute('role', 'status');
    board.appendChild(pic);
    var grid = el('div', 'stones-places'); grid.style.setProperty('--places', String(n));
    board.appendChild(grid); box.append(board, says);
    var sim = SL.createStones(), W = 0, H = 0, running = 0, last = 0, acc = 0, frames = 0, slow = 0, quietly = calm(), drag = null, drawn = false, per = 1;
    function left() { return each - sum(mine); }
    var cols = places.map(function (name, i) {
      var cell = el('div', 'stones-place'), b = editing ? press('stones-spot') : el('div', 'stones-spot');
      var word = el('span', 'stones-name', name), num = el('span', 'stones-num'), back = null;
      word.title = name; b.append(word, num); cell.appendChild(b);
      if (editing) {
        b.addEventListener('click', function () { if (!drag) place(i, 1); });
        b.addEventListener('keydown', function (ev) {
          var by = ev.key === 'ArrowUp' ? 1 : ev.key === 'ArrowDown' || ev.key === 'Delete' || ev.key === 'Backspace' ? -1 : 0;
          var to = ev.key === 'ArrowRight' ? cols[i + 1] : ev.key === 'ArrowLeft' ? cols[i - 1] : null;
          if (!by && !to) return;
          ev.preventDefault();
          if (to) to.b.focus(); else place(i, by);
        });
        back = press('stones-back', '−', function () { place(i, -1); if (!mine[i]) b.focus({ preventScroll: true }); });
        back.setAttribute('aria-label', 'Take one back from ' + name);
        cell.appendChild(back);
      }
      grid.appendChild(cell);
      return { cell: cell, b: b, num: num, back: back };
    });
    function place(i, by) {
      if (rows) return;
      if (by > 0 ? !left() : !mine[i]) { if (by > 0) tell(true); return; }
      mine[i] += by; redraw(); o.onChange(mine.slice());
    }
    // A very large class: each stone drawn stands for a few, and it says so.
    function target() {
      if (rows) {
        var own = whole(null, n);
        per = Math.max(1, Math.ceil(sum(rows.map(function (r) { return r[1]; })) / SL.MOST));
        if (per === 1 && sum(mine) === each && mine.every(function (c, i) { return c <= rows[i][1]; })) own = mine.slice();
        return { mine: { hand: 0, places: own }, others: { pot: 0, places: rows.map(function (r, i) { return Math.round(r[1] / per) - own[i]; }) } };
      }
      // A person's own are in front of them, so the class's pile holds the others.
      var rest = Math.max(0, gathered - (editing && o.sent ? 1 : 0)) * each;
      per = Math.max(1, Math.ceil(rest / SL.MOST));
      return { mine: { hand: editing ? left() : 0, places: mine.slice() }, others: { pot: Math.round(rest / per), places: whole(null, n) } };
    }
    function tell(full) {
      var out = '';
      if (rows) out = per > 1 ? 'Each one drawn is ' + stones(per) + '.' : '';
      else if (editing && left()) out = sum(mine) || o.sent ? stones(left()) + ' left.' + (o.sent ? ' Your last answer still counts until all are placed.' : '') : 'You have ' + stones(each) + '. Drag or press to put them where they matter most.';
      else if (editing && (o.shown || o.after) && !full) out = 'All placed.';
      else if (editing) out = full ? 'All of yours are placed. Take one back to move it.' : gathered > 1 ? people(gathered) + ' have placed theirs. They all fall when your leader shows them.' : 'All placed. They fall with everyone’s when your leader shows them.';
      else out = gathered ? people(gathered) + (gathered === 1 ? ' has' : ' have') + ' placed their stones.' : 'Nobody has placed a stone yet.';
      if (!rows && per > 1) out += ' Each one drawn is ' + stones(per) + '.';
      says.textContent = out;
    }
    function redraw(how) {
      sim.set(target(), quietly ? 'still' : how, !!rows, rows && o.before && per === 1 ? o.before : null);
      cols.forEach(function (c, i) {
        var was = rows && o.before ? o.before[i] : null, r = rows && rows[i];
        c.num.textContent = r ? stones(r[1]) + (was == null ? '' : ', was ' + was) : editing ? (mine[i] ? stones(mine[i]) : '') : '';
        c.b.setAttribute('aria-label', places[i] + '. ' + (r ? stones(r[1]) + ' from ' + people(r[0]) + (was == null ? '' : '. The first time, ' + was) : editing ? stones(mine[i]) + ' of yours. Press to add one, down arrow to take one back' : 'Nothing is shown yet') + '.');
        if (editing) { c.b.disabled = !!rows; c.back.hidden = !!rows || !mine[i]; } else c.b.setAttribute('role', 'group');
        c.cell.classList.toggle('is-full', editing && !rows && !left());
      });
      tell();
      box.classList.toggle('is-open', !!rows);
      if (W) paint();
      run();
    }
    function measure() {
      W = board.clientWidth; H = pic.clientHeight;
      if (!W || !H) return;
      var k = Math.min(2, root.devicePixelRatio || 1);
      pic.width = Math.round(W * k); pic.height = Math.round(H * k);
      sim.size(W, H);
    }
    // The page's own colors, read each time it moves, so a theme change follows.
    // Asked of an element, since a color can be one of a light and dark pair.
    var dip = el('span'); dip.hidden = true; box.appendChild(dip);
    function inks() { function v(x) { dip.style.color = 'var(' + x + ')'; return root.getComputedStyle(dip).color; } return { all: v('--forest'), mine: v('--thistle'), light: v('--white'), dark: v('--black'), line: v('--muted'), rule: v('--rule'), ink: v('--ink') }; }
    var ink = null;
    function paint() {
      var g = pic.getContext('2d'), st = sim.state(), k = pic.width / W, c = W / n;
      if (!ink || frames % 60 === 0) ink = inks();
      g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, W, H);
      // The floor of each place, and the walls between them.
      g.fillStyle = ink.ink;
      for (var i = 0; i < n; i++) g.fillRect(c * i + c * 0.06, H - 3, c * 0.88, 3);
      g.fillStyle = ink.rule;
      for (i = 1; i < n; i++) g.fillRect(c * i - 0.5, st.top + 10, 1, H - st.top - 14);
      if (rows && o.before && per === 1) {
        g.strokeStyle = ink.line; g.lineWidth = 2; g.setLineDash([5, 4]);
        o.before.forEach(function (b, j) { var y = sim.reach(b); if (y == null) return; g.beginPath(); g.moveTo(c * j + c * 0.06, y); g.lineTo(c * j + c * 0.94, y); g.stroke(); });
        g.setLineDash([]);
      }
      // The gate under the class's pile slides apart when the answers show.
      if (st.open < 0.99) {
        g.fillStyle = ink.line; var half = st.pot.w / 2 * (1 - st.open);
        g.fillRect(st.pot.x, st.top - 6, half, 4); g.fillRect(st.pot.x + st.pot.w - half, st.top - 6, half, 4);
      }
      function one(s) {
        if (s.r < 0.6) return;
        g.beginPath(); g.arc(s.x, s.y, Math.max(0.5, s.r - 0.6), 0, 6.2832);
        g.fillStyle = s.mine ? ink.mine : ink.all; g.fill();
        if (s.r > 4) {
          g.globalAlpha = 0.28; g.strokeStyle = ink.dark; g.lineWidth = Math.max(1, s.r * 0.16); g.beginPath(); g.arc(s.x, s.y, s.r * 0.86, 0.35, 2.8); g.stroke();
          g.globalAlpha = 0.4; g.strokeStyle = ink.light; g.beginPath(); g.arc(s.x, s.y, s.r * 0.7, 3.6, 4.7); g.stroke(); g.globalAlpha = 1;
        }
      }
      st.stones.forEach(function (s) { if (s !== st.held) one(s); });
      if (st.held) { st.held.r = Math.max(st.held.r, 14); one(st.held); }
    }
    // Fixed steps whatever the screen's speed, and no frames at all at rest.
    function run() { if (!running && !quietly && W && root.requestAnimationFrame) { last = 0; frames = 0; slow = 0; running = root.requestAnimationFrame(tick); } }
    function tick(t) {
      running = 0;
      if (!box.isConnected) return;
      var gone = last ? (t - last) / 1000 : SL.STEP; last = t; frames += 1;
      if (frames > 10) slow += gone;
      acc = Math.min(acc + gone, SL.STEP * 5);
      while (acc >= SL.STEP) { acc -= SL.STEP; pull(); sim.step(); }
      // A computer too busy to draw it gets the result without the movement.
      if (frames === 40 && slow / 30 > 0.055) { quietly = true; sim.settle(); }
      paint();
      if (!sim.resting()) running = root.requestAnimationFrame(tick);
    }

    // A stone in the hand lags a little behind it, the way a weight does.
    function pull() { if (drag && drag.up) { drag.x += (drag.tx - drag.x) * 0.3; drag.y += (drag.ty - drag.y) * 0.3; sim.carry(drag.x, drag.y); } }
    function at(ev) { var r = pic.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; }
    function over(p) { return p.x < 0 || p.x > W || p.y < 0 || p.y > board.clientHeight ? -1 : Math.min(n - 1, Math.floor(p.x / (W / n))); }
    function lit(i) { cols.forEach(function (c, j) { c.cell.classList.toggle('is-over', i === j); }); }
    function carry(ev) {
      if (!drag || ev.pointerId !== drag.id) return;
      var p = at(ev); drag.tx = p.x; drag.ty = p.y;
      if (!drag.up) {
        if (Math.abs(p.x - drag.fx) + Math.abs(p.y - drag.fy) < 7) return;
        if (drag.from !== SL.HAND && !mine[drag.from]) drag.from = left() ? SL.HAND : null;
        if (drag.from == null || !sim.hold(drag.from, p.x, p.y)) return;
        drag.up = true; drag.x = p.x; drag.y = p.y; box.classList.add('is-carrying'); run();
      }
      if (quietly) { sim.carry(p.x, p.y); paint(); }
      lit(p.y < sim.state().top && drag.from !== SL.HAND ? -1 : over(p));
    }
    function drop(ev) {
      if (!drag || ev.pointerId !== drag.id) return;
      ['pointermove', 'pointerup', 'pointercancel'].forEach(function (t, i) { document.removeEventListener(t, i ? drop : carry); });
      var d = drag, p = at(ev), to = ev.type === 'pointercancel' ? d.from : over(p);
      lit(-1); box.classList.remove('is-carrying');
      if (!d.up) { drag = null; return; }
      // Let go over the top, or outside, one taken from a place goes back to the hand.
      if (to === -1 || (p.y < sim.state().top && d.from !== SL.HAND)) to = SL.HAND;
      sim.drop(to);
      if (d.from >= 0) mine[d.from] -= 1;
      if (to >= 0) mine[to] += 1;
      redraw();
      if (to !== d.from) o.onChange(mine.slice());
      // The click that follows a drag is not a press.
      setTimeout(function () { drag = null; }, 0);
    }
    if (editing) board.addEventListener('pointerdown', function (ev) {
      if (ev.button > 0 || ev.isPrimary === false || rows || ev.target.closest('.stones-back')) return;
      var p = at(ev), i = over(p);
      drag = { id: ev.pointerId, fx: p.x, fy: p.y, tx: p.x, ty: p.y, up: false, from: p.y < sim.state().top || i < 0 ? (left() ? SL.HAND : null) : i };
      document.addEventListener('pointermove', carry); document.addEventListener('pointerup', drop); document.addEventListener('pointercancel', drop);
    });

    if (root.ResizeObserver) new root.ResizeObserver(function () {
      if (board.clientWidth === W && pic.clientHeight === H) return;
      measure();
      if (!W) return;
      if (!drawn) { drawn = true; redraw(o.enter ? null : 'still'); } else if (quietly) { sim.settle(); paint(); } else { paint(); run(); }
    }).observe(board);
    redraw('still');
    if (o.enter && !quietly) sim.set({ mine: { hand: 0, places: whole(null, n) }, others: { pot: 0, places: whole(null, n) } }, 'still', false);
    return {
      el: box,
      set: function (x) {
        if (x.gathered != null) gathered = x.gathered;
        if ('sent' in x) o.sent = x.sent;
        if ('shown' in x) o.shown = x.shown;
        if ('rows' in x) rows = x.rows;
        if ('before' in x) o.before = x.before;
        // A stone in the hand is never pulled away by an answer arriving.
        if (x.mine && !(drag && drag.up)) mine = whole(x.mine, n);
        if (drag && drag.up) return;
        redraw();
      },
      held: function () { return !!(drag && drag.up); }, left: left,
      resting: function () { return sim.resting(); }, state: function () { return sim.state(); }
    };
  }

  // The panel's way to place them: a row for each place, with one more and one less.
  function field(o) {
    var n = o.places.length, mine = whole(o.mine, n), box = el('div', 'stones-field'), hand = el('p', 'stones-hand'), ul = el('ul', 'stones-rows');
    hand.setAttribute('role', 'status');
    box.append(hand, ul);
    function dots(into, c, of) { var had = into.querySelectorAll('.stones-dot:not(.is-empty)').length; into.replaceChildren(); for (var i = 0; i < of; i++) into.appendChild(el('span', 'stones-dot' + (i < c ? i < had || !drawn ? ' was' : '' : ' is-empty'))); }
    var rows = o.places.map(function (name, i) {
      var li = el('li'), row = el('span', 'stones-row'), pips = el('span', 'stones-pips');
      pips.setAttribute('role', 'img');
      var less = press('stones-step', '−', function () { move(i, -1); }), more = press('stones-step', '+', function () { move(i, 1); });
      less.setAttribute('aria-label', 'Take one back from ' + name); more.setAttribute('aria-label', 'Put one on ' + name);
      // The panel draws this again as others answer; the key stays where it was.
      less.setAttribute('data-keep-focus', 'stones-less-' + i); more.setAttribute('data-keep-focus', 'stones-more-' + i);
      row.append(less, pips, more); li.append(el('span', 'stones-name', name), row); ul.appendChild(li);
      return { less: less, more: more, pips: pips };
    });
    // Out of reach is said with aria-disabled, so the key that got there keeps its place.
    function move(i, by) { if (by > 0 ? sum(mine) >= o.each : !mine[i]) return; mine = mine.slice(); mine[i] += by; draw(); o.onChange(mine.slice()); }
    function draw() {
      var left = o.each - sum(mine);
      hand.textContent = left ? stones(left) + ' left to place' : 'All ' + o.each + ' are placed';
      rows.forEach(function (r, i) {
        dots(r.pips, mine[i], o.each); r.pips.setAttribute('aria-label', stones(mine[i]));
        r.less.setAttribute('aria-disabled', String(!mine[i])); r.more.setAttribute('aria-disabled', String(!left));
      });
    }
    var drawn = false;
    draw(); drawn = true;
    return { el: box };
  }

  function results(r, before) {
    var box = el('ul', 'stones-results'), most = Math.max.apply(null, [1].concat(r.stones.map(function (x) { return x[1]; }), before || []));
    r.places.forEach(function (name, i) {
      var li = el('li'), x = r.stones[i], bar = el('span', 'stones-bar');
      li.append(el('span', 'stones-name', name), el('span', 'stones-num', stones(x[1]) + (x[0] ? ' from ' + people(x[0]) : '') + (before ? ', was ' + before[i] : '')), bar);
      bar.style.setProperty('--share', Math.round(x[1] / most * 100) + '%');
      if (before) { bar.classList.add('has-before'); bar.style.setProperty('--before', Math.round(before[i] / most * 100) + '%'); }
      box.appendChild(li);
    });
    return box;
  }

  root.Stones = { scene: scene, field: field, results: results };
})(typeof globalThis !== 'undefined' ? globalThis : this);
