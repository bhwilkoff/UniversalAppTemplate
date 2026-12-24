// Tie ideas together, drawn (ADDON-DESIGN.md, Weight and touch): the stage
// where a person ties ideas and the class's ties pull them into place, the
// panel's list, and the results. Where things sit is TiesLib's. Every idea is
// a button with its own words, and a press or a key does what a hand can.
//
//   Ties.scene({ ideas, editing, mine, rows, total, enter, onChange })
//     -> { el, set({ mine, rows, total }), held() }
//     mine: this person's ties, [[1, 2], ...], the smaller number first.
//     rows: everyone's, [[1, 2, people], ...]; null keeps the person's own.
//     far: a projector, which nobody presses.
//   Ties.field({ ideas, mine, from, onChange, onFrom }) -> { el }
//   Ties.results({ ideas, ties, total }) -> element
(function (root) {
  var L = root.LiveLib, TL = root.TiesLib, SVG = 'http://www.w3.org/2000/svg';
  if (!L || !TL) return;
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function press(cls, text, fn) { var b = el('button', cls, text); b.type = 'button'; if (fn) b.addEventListener('click', fn); return b; }
  function calm() { return !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function people(n) { return L.counted(n, 'person', 'people'); }
  function list(words) { return words.length < 3 ? words.join(' and ') : words.slice(0, -1).join(', ') + ', and ' + words[words.length - 1]; }
  function has(ties, a, b) { return ties.some(function (t) { return t[0] === Math.min(a, b) && t[1] === Math.max(a, b); }); }
  // The same pair again takes the tie away. Past the most there can be, nothing.
  function turned(ties, a, b) {
    var i = Math.min(a, b), j = Math.max(a, b);
    if (i === j) return ties;
    if (has(ties, i, j)) return ties.filter(function (t) { return t[0] !== i || t[1] !== j; });
    return ties.length >= L.TIES_MAX ? null : ties.concat([[i, j]]).sort(function (x, y) { return x[0] - y[0] || x[1] - y[1]; });
  }
  var FULL = 'That is all ' + L.TIES_MAX + ' of your ties. Untie two ideas to tie others.';

  function scene(o) {
    var ideas = o.ideas, n = ideas.length, mine = (o.mine || []).slice(), rows = o.rows || null, total = o.total || 0, from = 0, quietly = calm();
    var box = el('div', 'ties' + (o.editing ? ' is-tying' : '')), room = el('div', 'ties-room'), pic = document.createElementNS(SVG, 'svg'), says = el('p', 'ties-says');
    pic.setAttribute('viewBox', '0 0 ' + TL.WIDE + ' ' + TL.TALL); pic.setAttribute('aria-hidden', 'true'); pic.setAttribute('class', 'ties-pic');
    says.setAttribute('role', 'status');
    var loose = document.createElementNS(SVG, 'path'); loose.setAttribute('class', 'tie is-loose');
    room.appendChild(pic); box.append(room, says);
    var to = [], at = [], threads = [], running = 0, last = 0, drag = null, late = false, pressed = 0;
    function name(i) { return ideas[i - 1]; }
    var chips = ideas.map(function (text, k) {
      var b = press('ties-idea'), w = el('span', null, text);
      b.title = text; b.appendChild(w); room.appendChild(b);
      b.addEventListener('click', function () { if (!drag) choose(k + 1); });
      b.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape' && from) { ev.preventDefault(); from = 0; tell(); mark(); return; }
        var way = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[ev.key];
        if (!way) return;
        ev.preventDefault();
        var best = null, least = Infinity;
        to.forEach(function (p, j) {
          var dx = p.x - to[k].x, dy = p.y - to[k].y, on = dx * way[0] + dy * way[1], off = Math.abs(dx * way[1]) + Math.abs(dy * way[0]);
          if (j !== k && on > 1 && on + off * 2 < least) { least = on + off * 2; best = j; }
        });
        if (best != null) chips[best].focus();
      });
      return b;
    });
    function choose(i) {
      pressed = Date.now();
      if (rows || !o.editing) { from = from === i ? 0 : i; tell(); mark(); return; }
      if (!from || from === i) { from = from === i ? 0 : i; tell(); mark(); return; }
      var a = from; from = 0; tie(a, i);
    }
    function tie(a, b) {
      var next = turned(mine, a, b), cut = has(mine, a, b);
      if (!next) { mark(); says.textContent = FULL; return; }
      mine = next; redraw();
      says.textContent = cut ? 'Untied.' : mine.length === 1 ? 'Tied. Press the same two again to untie them.' : 'Tied.';
      o.onChange(mine.map(function (t) { return t.slice(); }));
    }
    function shown() { return rows || mine.map(function (t) { return [t[0], t[1], 1]; }); }
    // What one idea is tied to, in words, for everyone and for a screen reader.
    function tiedTo(i) {
      return shown().filter(function (t) { return t[0] === i || t[1] === i; }).sort(function (a, b) { return b[2] - a[2]; })
        .map(function (t) { return name(t[0] === i ? t[1] : t[0]) + (rows ? ', ' + people(t[2]) : ''); });
    }
    function tell() {
      var with_ = from ? tiedTo(from) : [];
      if (rows) says.textContent = from ? name(from) + ': ' + (with_.length ? with_.join('; ') + '.' : 'nobody tied it to anything.') : rows.length && !o.far ? 'Press an idea to see what it is tied to.' : '';
      else if (o.editing) says.textContent = from ? 'Now press an idea that belongs with it.' : mine.length ? '' : 'Drag from one idea to another that belongs with it. Or press one, then the other.';
      else says.textContent = '';
    }
    function mark() {
      chips.forEach(function (b, k) {
        var i = k + 1, near = from && (i === from || shown().some(function (t) { return (t[0] === from && t[1] === i) || (t[1] === from && t[0] === i); })), w = tiedTo(i);
        b.classList.toggle('is-from', from === i);
        b.classList.toggle('is-far', !!(rows && from && !near));
        b.setAttribute('aria-pressed', String(from === i));
        b.setAttribute('aria-label', name(i) + '. ' + (w.length ? 'Tied to ' + w.join('; ') : 'Not tied yet') + '.');
      });
      threads.forEach(function (t) { t.el.classList.toggle('is-far', !!(rows && from && t.a !== from && t.b !== from)); });
    }
    function redraw(still) {
      var ties = shown(), plan = TL.layout(ideas, ties, rows ? total : 1);
      to = plan.at;
      box.style.setProperty('--idea', plan.font / TL.WIDE * 100 + 'cqw');
      if (!at.length || still) at = to.map(function (p) { return { x: p.x, y: p.y, vx: 0, vy: 0 }; });
      chips.forEach(function (b, k) { b.style.width = to[k].w / TL.WIDE * 100 + '%'; b.style.height = to[k].h / TL.TALL * 100 + '%'; b.firstChild.style.setProperty('-webkit-line-clamp', to[k].lines); });
      var had = {}; threads.forEach(function (t) { had[t.key] = t; });
      threads = ties.map(function (t) {
        var key = t[0] + '-' + t[1], th = had[key]; delete had[key];
        if (!th) { th = { key: key, a: t[0], b: t[1], bow: null, el: document.createElementNS(SVG, 'path') }; pic.appendChild(th.el); }
        th.off = TL.bend(to[t[0] - 1], to[t[1] - 1], to.filter(function (p, k) { return k !== t[0] - 1 && k !== t[1] - 1; }));
        // A new tie starts slack and pulls straight.
        if (th.bow == null || still) th.bow = still ? th.off : th.off + 46;
        th.el.setAttribute('class', 'tie' + (!rows || has(mine, t[0], t[1]) ? ' is-mine' : ''));
        th.el.style.strokeWidth = rows ? 2 + 9 * Math.min(1, t[2] / Math.max(1, total)) : 5;
        return th;
      });
      Object.keys(had).forEach(function (k) { had[k].el.remove(); });
      mark(); tell(); paint(); run();
    }
    function paint() {
      chips.forEach(function (b, k) { b.style.left = at[k].x / TL.WIDE * 100 + '%'; b.style.top = at[k].y / TL.TALL * 100 + '%'; });
      threads.forEach(function (t) { t.el.setAttribute('d', path(at[t.a - 1], at[t.b - 1], t.bow)); });
      if (drag && drag.up) loose.setAttribute('d', path(at[drag.from - 1], drag, 0, 30));
    }
    // bow bends it to the side; hang lets a loose one sag.
    function path(a, b, bow, hang) {
      var dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1, cx = (a.x + b.x) / 2 - dy / len * bow * 2, cy = (a.y + b.y) / 2 + dx / len * bow * 2 + (hang || 0) * 2;
      function r(v) { return Math.round(v * 10) / 10; }
      return 'M' + r(a.x) + ' ' + r(a.y) + 'Q' + r(cx) + ' ' + r(cy) + ' ' + r(b.x) + ' ' + r(b.y);
    }
    function settle() { at = to.map(function (p) { return { x: p.x, y: p.y, vx: 0, vy: 0 }; }); threads.forEach(function (t) { t.bow = t.off; }); paint(); }
    // Fixed steps whatever the screen's speed, and no frames at all at rest.
    var STEP = 1 / 60, acc = 0, frames = 0, slow = 0, rest = true;
    function run() { rest = false; if (quietly || !root.requestAnimationFrame) return settle(); if (!running) { last = 0; frames = slow = 0; running = root.requestAnimationFrame(tick); } }
    function tick(t) {
      running = 0;
      if (!box.isConnected) { settle(); return; }
      var gone = last ? (t - last) / 1000 : STEP; last = t; frames += 1;
      if (frames > 10) slow += gone;
      acc = Math.min(acc + gone, STEP * 5);
      while (acc >= STEP) {
        acc -= STEP; rest = true;
        at.forEach(function (p, k) { if (!TL.spring(p, to[k], STEP)) rest = false; });
        threads.forEach(function (th) { th.bow += (th.off - th.bow) * 0.14; if (Math.abs(th.off - th.bow) > 0.4) rest = false; else th.bow = th.off; });
      }
      // A computer too busy to draw it gets the result without the movement.
      if (frames === 40 && slow / 30 > 0.055) { quietly = true; return settle(); }
      paint();
      // A quick screen draws frames with no step in them, and those are not rest.
      if (!rest) running = root.requestAnimationFrame(tick);
    }

    function spot(ev) { var r = room.getBoundingClientRect(); return { x: (ev.clientX - r.left) / r.width * TL.WIDE, y: (ev.clientY - r.top) / r.height * TL.TALL }; }
    function under(p) { for (var k = 0; k < n; k++) if (Math.abs(p.x - at[k].x) <= to[k].w / 2 + 8 && Math.abs(p.y - at[k].y) <= to[k].h / 2 + 8) return k + 1; return 0; }
    function carry(ev) {
      if (!drag || ev.pointerId !== drag.id) return;
      var p = spot(ev);
      if (!drag.up) {
        if (Math.abs(ev.clientX - drag.fx) + Math.abs(ev.clientY - drag.fy) < 7) return;
        drag.up = true; from = 0; mark(); pic.appendChild(loose); box.classList.add('is-carrying');
      }
      drag.x = p.x; drag.y = p.y; paint();
      var i = under(p); chips.forEach(function (b, k) { b.classList.toggle('is-over', k + 1 === i && i !== drag.from); });
    }
    function drop(ev) {
      if (!drag || ev.pointerId !== drag.id) return;
      ['pointermove', 'pointerup', 'pointercancel'].forEach(function (t, i) { document.removeEventListener(t, i ? drop : carry); });
      var d = drag, i = d.up && ev.type !== 'pointercancel' ? under(spot(ev)) : 0;
      loose.remove(); box.classList.remove('is-carrying'); chips.forEach(function (b) { b.classList.remove('is-over'); });
      if (!d.up) { drag = null; return; }
      // The click that follows a drag is not a press.
      setTimeout(function () { drag = null; }, 0);
      d.up = false;
      if (late) { late = false; redraw(); }
      if (i && !rows && i !== d.from && !has(mine, d.from, i)) tie(d.from, i); else tell();
    }
    if (o.editing) room.addEventListener('pointerdown', function (ev) {
      var b = ev.target.closest('.ties-idea');
      if (!b || ev.button > 0 || ev.isPrimary === false || rows) return;
      drag = { id: ev.pointerId, fx: ev.clientX, fy: ev.clientY, x: 0, y: 0, up: false, from: chips.indexOf(b) + 1 };
      document.addEventListener('pointermove', carry); document.addEventListener('pointerup', drop); document.addEventListener('pointercancel', drop);
    });

    // Shown for the first time, ideas start in their rows and are pulled from there.
    if (o.enter && !quietly) { var was = [rows, mine]; rows = null; mine = []; redraw(true); rows = was[0]; mine = was[1]; setTimeout(function () { redraw(); }, 350); }
    else redraw(true);
    return {
      el: box,
      set: function (x) {
        var turnedOver = 'rows' in x && !rows !== !x.rows, before = JSON.stringify([rows, mine, total]);
        if ('rows' in x) rows = x.rows;
        if (x.total != null) total = x.total;
        if (x.mine) mine = x.mine.slice();
        if (turnedOver) from = 0;
        if (JSON.stringify([rows, mine, total]) === before) return;
        // A thread in the hand is never pulled away: what came is drawn once it is let go.
        if (drag && drag.up) late = true; else redraw();
      },
      held: function () { return !!(drag && drag.up) || (!rows && from > 0 && Date.now() - pressed < 5000); }
    };
  }

  // The panel's way to tie them: press one idea, then another.
  function field(o) {
    var mine = (o.mine || []).slice(), from = o.from || 0, box = el('div', 'ties-field'), says = el('p', 'ties-hand'), ul = el('ul', 'ties-list'), done = el('ul', 'ties-done');
    says.setAttribute('role', 'status');
    box.append(says, ul, done);
    var rows = o.ideas.map(function (text, k) {
      var li = el('li'), b = press('ties-pick', null, function () { choose(k + 1); });
      b.setAttribute('data-keep-focus', 'ties-' + k);
      b.append(el('span', null, text)); li.appendChild(b); ul.appendChild(li);
      return b;
    });
    function held(i) { from = i; if (o.onFrom) o.onFrom(i); }
    function put(next, words) { mine = next; draw(); says.textContent = words; o.onChange(mine.map(function (t) { return t.slice(); })); }
    function choose(i) {
      if (!from || from === i) { held(from === i ? 0 : i); draw(); return; }
      var a = from, cut = has(mine, a, i), next = turned(mine, a, i);
      held(0);
      if (!next) { draw(); says.textContent = FULL; return; }
      put(next, cut ? 'Untied.' : 'Tied. Press another idea to go on.');
    }
    function draw() {
      says.textContent = from ? 'Now press an idea that belongs with it.' : 'Press an idea, then one that belongs with it.';
      rows.forEach(function (b, k) { b.setAttribute('aria-pressed', String(from === k + 1)); b.classList.toggle('is-tied', !!from && has(mine, from, k + 1)); });
      done.hidden = !mine.length; done.replaceChildren();
      mine.forEach(function (t) {
        var li = el('li'), both = o.ideas[t[0] - 1] + ' and ' + o.ideas[t[1] - 1];
        var b = press('ties-cut', 'Untie', function () { held(0); put(turned(mine, t[0], t[1]), 'Untied.'); (rows[t[0] - 1]).focus({ preventScroll: true }); });
        b.setAttribute('aria-label', 'Untie ' + both);
        li.append(el('span', null, both), b); done.appendChild(li);
      });
    }
    draw();
    return { el: box };
  }

  function results(r) {
    var box = el('div', 'ties-results'), sets = TL.groups(r.ideas.length, r.ties, r.total).filter(function (g) { return g.length > 2; }), all = r.ties.slice().sort(function (a, b) { return b[2] - a[2] || a[0] - b[0] || a[1] - b[1]; });
    if (sets.length && r.total > 1) {
      box.appendChild(el('p', 'ties-label', 'Tied by at least half'));
      var ul = el('ul', 'ties-sets'); sets.forEach(function (g) { ul.appendChild(el('li', null, list(g.map(function (i) { return r.ideas[i - 1]; })))); }); box.appendChild(ul);
    }
    function rows(some) {
      var u = el('ul', 'ties-counts');
      some.forEach(function (t) { var li = el('li'), bar = el('span', 'ties-bar'); bar.style.setProperty('--share', Math.round(t[2] / Math.max(1, r.total) * 100) + '%'); li.append(el('span', null, r.ideas[t[0] - 1] + ' and ' + r.ideas[t[1] - 1]), el('span', 'ties-num', people(t[2])), bar); u.appendChild(li); });
      return u;
    }
    if (all.length) box.appendChild(rows(all.slice(0, 8)));
    if (all.length > 8) { var more = el('details'); more.append(el('summary', null, L.counted(all.length - 8, 'more tie', 'more ties')), rows(all.slice(8))); box.appendChild(more); }
    return box;
  }

  root.Ties = { scene: scene, field: field, results: results };
})(typeof globalThis !== 'undefined' ? globalThis : this);
