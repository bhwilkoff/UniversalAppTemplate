// Read the answers, with Pick for discussion (ADDON-DESIGN.md, Pick for
// discussion, rules 1 to 4), drawn the same way in a cohort's panel and an
// open room's (One panel everywhere): each answer as a row, words or a small
// picture with only that person's dots or marks, Put on stage and Pick beside
// it, then Show in order with Previous answer, Next answer, and "2 of 3".
// It draws what it is given; the panel decides who may see a name.
//
// Nothing moves under the pointer (Controls in the panel, rule 14; final
// real-call recheck, December 4, 2026): each row's actions sit in fixed
// places, Show the name's kept unseen while its answer is not up, and the
// pager is there from the first answer that can be picked, Previous answer
// at its start and Next answer at its end, disabled rather than removed.
(function (root) {
  var L, PC;
  function libs() { L = root.LiveLib; PC = root.PanelControls; }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }

  // An answer in the words its row reads: the choice, the order, the piles,
  // "A dot placed". Takes a live_answers row or an open room's answer.
  function rowText(check, a) {
    libs();
    if (!a) return '';
    var value = Array.isArray(a.value) ? a.value : [a.dots, a.marks, a.sorted, a.weighed, a.picks, a.order].filter(Array.isArray)[0] || null;
    var said = L.answerText(check, { choice: a.choice, body: a.body, value: value }) || '';
    var kind = L.kindOf(check);
    // A choice with a reason typed beside it says both.
    if (a.body && kind !== 'short' && kind !== 'words' && said && said !== a.body) said += ': ' + a.body;
    return said;
  }

  // box: where the rows go. o: {
  //   check, rows: [{ id, who (a name, or null to hide it), answer, pickable }],
  //   picks: [id] in pick order, up: { id, named } or null,
  //   canName: whether Show the name is offered, field: the picture a dot or
  //   mark question was answered on ({ svg } or { url, alt }), or null,
  //   onPin(id or null, named), onPick(id, on) }
  function draw(box, o) {
    libs();
    var kind = L.kindOf(o.check), up = o.up || null, picks = o.picks || [];
    var ul = el('ul', 'live-answers');
    o.rows.forEach(function (r) {
      var li = el('li');
      if (r.who) li.appendChild(el('strong', null, r.who + ': '));
      li.appendChild(document.createTextNode(rowText(o.check, r.answer)));
      // A dot or mark answer is chosen by where it is, so its row shows it.
      var seen = (kind === 'dot' || kind === 'mark') && root.QuestionView ? L.pickedView(o.check, r.answer) : null;
      if (seen) {
        var f = o.field || {};
        var make = kind === 'mark' ? root.QuestionView.markField : root.QuestionView.dotField;
        var pic = make({ svg: f.svg || '', url: f.url || null, alt: f.alt || '', mine: kind === 'mark' ? seen.marks : seen.dots, all: [], max: o.check.points });
        pic.el.classList.add('pick-preview');
        pic.el.style.maxWidth = '11rem';
        li.appendChild(pic.el);
      }
      if (r.pickable) {
        var isUp = !!up && up.id === r.id, at = picks.indexOf(r.id);
        var acts = el('div', 'pick-acts');
        acts.appendChild(PC.b(isUp ? 'Take it down' : 'Put on stage', 'text pick-pin', function () { o.onPin(isUp ? null : r.id, false); }));
        var pb = PC.b(at >= 0 ? 'Picked ' + (at + 1) : 'Pick', 'text pick-pick', function () { o.onPick(r.id, at < 0); });
        pb.setAttribute('aria-pressed', String(at >= 0));
        acts.appendChild(pb);
        if (o.canName) {
          var named = isUp && up.named;
          var nb = PC.b(named ? 'Hide the name' : 'Show the name', 'text pick-name', function () { o.onPin(r.id, !named); });
          // Kept in its place, unseen, while this answer is not up.
          if (!isUp) { nb.style.visibility = 'hidden'; nb.disabled = true; nb.tabIndex = -1; nb.setAttribute('aria-hidden', 'true'); }
          acts.appendChild(nb);
        }
        li.appendChild(acts);
      }
      ul.appendChild(li);
    });
    box.appendChild(ul);
    var pickable = o.rows.filter(function (r) { return r.pickable; }).map(function (r) { return r.id; });
    if (!pickable.length) return;
    var steps = L.pickSteps(picks, pickable, up ? up.id : null);
    // A pager: Previous answer, Show in order or "2 of 3", Next answer, each
    // in its own place whatever is up. Named for the answers: the panel's own
    // Back and Next move between parts.
    var row = el('div', 'actions addon-picks');
    row.appendChild(PC.b('Previous answer', 'icon pick-prev', function () { if (steps.prev) o.onPin(steps.prev, false); }, { disabled: !steps.prev }));
    if (steps.at < 0) row.appendChild(PC.b('Show in order' + (steps.of ? ' (' + steps.of + ')' : ''), 'outline small pick-mid', function () { if (steps.first) o.onPin(steps.first, false); }, { disabled: !steps.of }));
    else { var mid = el('span', 'small pick-mid', steps.label); mid.setAttribute('role', 'status'); row.appendChild(mid); }
    row.appendChild(PC.b('Next answer', 'icon pick-next', function () { if (steps.next) o.onPin(steps.next, false); }, { disabled: !steps.next }));
    box.appendChild(row);
  }

  // What people wrote, to use in a question of the leader's own (ADDON-DESIGN.md,
  // Weight and touch): each line once, unnamed, to tick. Nothing is on a stage
  // until the leader asks with it. o: {
  //   from: [{ title, lines: [words] }] newest first, most, min, have: how many are
  //   already there, use: the button's words, fold: behind a row until opened,
  //   picked: the ticked lines, kept by the caller so a redraw keeps them,
  //   own: { label, text } for lines of the leader's own, onUse(lines) } -> element
  function gather(o) {
    libs();
    var box = el('div', 'gather'), picked = o.picked || [], most = o.most - (o.have || 0);
    var body = o.fold ? PC.disclosure({ title: 'Use what people wrote', icon: 'chat-centered-text', cls: 'addon-answers' }) : el('div');
    var said = el('span', 'small'); said.setAttribute('role', 'status');
    var own = o.own ? el('textarea') : null;
    function all() { return own ? picked.concat(L.gathered(own.value.split('\n'))).filter(function (t, i, a) { return a.indexOf(t) === i; }) : picked; }
    function sync() {
      var full = picked.length >= most;
      body.querySelectorAll('input').forEach(function (i) { i.disabled = full && !i.checked; });
      var n = all().length;
      go.disabled = pressed(o.own) || !n || n + (o.have || 0) < (o.min || 0) || n > most;
      said.textContent = n > most ? 'Up to ' + most + '. Leave some out.' : n ? n + ' of up to ' + most : 'Choose up to ' + most + '.';
    }
    // A line that comes in later joins its question's list, and nothing already
    // there is drawn again: a press or a cursor in the list is never lost.
    var sets = [], lists = el('div');
    body.appendChild(lists);
    box.addFrom = function (from) { from.forEach(addSource); sync(); };
    function addSource(src) {
      var lines = L.gathered(src.lines);
      if (!lines.length) return;
      var held = sets.filter(function (x) { return x.title === src.title; })[0], set;
      if (held) set = held.set;
      else {
        set = el('fieldset', 'gather-from'); set.appendChild(el('legend', 'small', src.title));
        sets.push(held = { title: src.title, set: set, has: [] }); lists.appendChild(set);
      }
      lines.forEach(function (t) {
        if (held.has.indexOf(t) >= 0) return;
        held.has.push(t);
        var lab = el('label', 'check'), c = el('input'); c.type = 'checkbox'; c.value = t; c.checked = picked.indexOf(t) >= 0;
        c.addEventListener('change', function () { var at = picked.indexOf(t); if (at >= 0) picked.splice(at, 1); if (c.checked && at < 0) picked.push(t); sync(); });
        lab.appendChild(c); lab.appendChild(document.createTextNode(' ' + t)); set.appendChild(lab);
      });
    }
    o.from.forEach(addSource);
    if (own) {
      own.rows = 2; own.value = o.own.text || '';
      own.addEventListener('input', function () { o.own.text = own.value; sync(); });
      var lab = el('label', 'ctl-field'); lab.appendChild(el('span', 'ctl-field-label', o.own.label)); lab.appendChild(own); body.appendChild(lab);
    }
    var go = PC.b(o.use, o.fold ? 'tonal' : 'primary', function () { once(o.own, sync); o.onUse(all().slice()); });
    var acts = el('div', 'actions'); acts.appendChild(go); acts.appendChild(said);
    body.appendChild(acts); box.appendChild(body);
    sync();
    return box;
  }

  // A planned question whose reasons come from the call: the two sides, what
  // people wrote to choose from, and a press that asks them. o is gather's,
  // with asking (everyone is being asked now) and onAsk().
  // A second press on the way to the first one's answer asks nothing twice. The
  // time is on what the caller keeps, so a redraw keeps it; a press that came
  // to nothing can be made again after it.
  var ONCE_MS = 4000;
  function pressed(own) { return !!own && !!own.pressedAt && Date.now() - own.pressedAt < ONCE_MS; }
  function once(own, then) { if (!own) return; own.pressedAt = Date.now(); then(); setTimeout(then, ONCE_MS + 50); }
  function fill(box, f, o) {
    libs();
    var from = (f.have.length ? [{ title: 'From your plan', lines: f.have }] : []).concat(o.from), sig = JSON.stringify([f.prompt, f.sides, !!o.asking, !!from.length]);
    if (box.__fill && box.__fill.sig === sig && box.contains(box.__fill.list)) return box.__fill.list.addFrom(from);
    var at = document.activeElement, was = at && box.contains(at) ? { v: at.value, tag: at.tagName, end: at.selectionStart } : null;
    box.replaceChildren();
    box.appendChild(el('p', 'open-q', f.prompt));
    box.appendChild(el('p', 'small', f.sides.join(' or ')));
    if (!from.length) box.appendChild(el('p', 'small', o.asking ? 'Reasons appear here as people send them.' : 'Nobody has written anything yet.'));
    var list = gather({ from: from, most: f.max, min: f.min, picked: o.picked, own: o.own, use: 'Weigh these', onUse: o.onUse });
    box.appendChild(list); box.__fill = { sig: sig, list: list };
    if (!o.asking) {
      var ask = PC.b('Ask everyone for reasons', 'outline', function () { once(o.own, held); o.onAsk(); });
      var held = function () { ask.disabled = pressed(o.own); };
      held(); box.appendChild(ask);
    }
    if (was) { var back = Array.prototype.filter.call(box.querySelectorAll('input, textarea'), function (n) { return n.tagName === was.tag && (was.tag === 'TEXTAREA' || n.value === was.v); })[0]; if (back) { back.focus({ preventScroll: true }); if (was.tag === 'TEXTAREA') back.setSelectionRange(was.end, was.end); } }
  }

  root.PickList = { draw: draw, rowText: rowText, gather: gather, fill: fill };
})(typeof globalThis !== 'undefined' ? globalThis : this);
