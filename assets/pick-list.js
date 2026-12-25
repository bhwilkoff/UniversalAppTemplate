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
    var value = Array.isArray(a.value) ? a.value : [a.dots, a.marks, a.sorted, a.weighed, a.spent, a.tied, a.picks, a.order].filter(Array.isArray)[0] || null;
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
      go.disabled = left(o.own, 'use') > 0 || !n || n + (o.have || 0) < (o.min || 0) || n > most;
      said.textContent = n > most ? 'Up to ' + most + '. Leave some out.' : n ? n + ' of up to ' + most : 'Choose up to ' + most + '.';
    }
    // The lists follow what people write, in place, so a press or a cursor here
    // is never lost. A line its writer changed, or an idea the leader removed,
    // goes. A question no longer at hand keeps the lines it gave.
    var sets = [], lists = el('div');
    body.appendChild(lists);
    function sameAs(src) { return function (x) { return x.id === (src.id || src.title); }; }
    function untick(t) { var at = picked.indexOf(t); if (at >= 0) picked.splice(at, 1); }
    function follow(from) {
      from.forEach(function (src) {
        var held = sets.filter(sameAs(src))[0], now = L.gathered(src.lines);
        if (held) held.rows = held.rows.filter(function (r) { if (now.indexOf(r.t) >= 0) return true; r.el.remove(); untick(r.t); return false; });
      });
      from.forEach(function (src) {
        var fresh = L.gathered(src.lines).filter(function (t) { return !sets.some(function (x) { return x.rows.some(function (r) { return r.t === t; }); }); });
        var held = sets.filter(sameAs(src))[0];
        if (!fresh.length) return;
        if (!held) {
          held = { id: src.id || src.title, set: el('fieldset', 'gather-from'), rows: [] };
          held.set.appendChild(el('legend', 'small', src.title)); sets.push(held); lists.appendChild(held.set);
        }
        fresh.forEach(function (t) {
          var lab = el('label', 'check'), c = el('input'); c.type = 'checkbox'; c.value = t; c.checked = picked.indexOf(t) >= 0;
          c.addEventListener('change', function () { untick(t); if (c.checked) picked.push(t); sync(); });
          lab.appendChild(c); lab.appendChild(document.createTextNode(' ' + t)); held.set.appendChild(lab); held.rows.push({ t: t, el: lab });
        });
      });
      sets.forEach(function (x) { x.set.hidden = !x.rows.length; });
    }
    box.follow = function (from) { follow(from); sync(); };
    box.any = function () { return sets.some(function (x) { return x.rows.length; }); };
    follow(o.from);
    // Whatever is ticked can be seen and unticked, though its question is gone.
    var alone = picked.filter(function (t) { return !sets.some(function (x) { return x.rows.some(function (r) { return r.t === t; }); }); });
    if (alone.length) follow([{ id: 'chosen', title: 'Already chosen', lines: alone }]);
    if (own) {
      own.rows = 2; own.value = o.own.text || '';
      own.addEventListener('input', function () { o.own.text = own.value; sync(); });
      var lab = el('label', 'ctl-field'); lab.appendChild(el('span', 'ctl-field-label', o.own.label)); lab.appendChild(own); body.appendChild(lab);
    }
    var go = PC.b(o.use, o.fold ? 'tonal' : 'primary', function () { once(o.own, 'use', sync); o.onUse(all().slice()); });
    var acts = el('div', 'actions'); acts.appendChild(go); acts.appendChild(said);
    body.appendChild(acts); box.appendChild(body);
    sync();
    return box;
  }

  // A planned question whose reasons or choices come from the call: its sides, what
  // people wrote to choose from, and a press that asks them. o is gather's,
  // with asking (everyone is being asked now) and onAsk().
  // A second press on the way to the first one's answer asks nothing twice. The
  // time is kept with what the caller holds, one for each button, and the
  // button comes back by itself if nothing came of the press.
  var ONCE_MS = 4000;
  function left(own, which) { var at = own && own.pressed && own.pressed[which]; return at ? Math.max(0, at + ONCE_MS - Date.now()) : 0; }
  function once(own, which, then) {
    if (!own) return;
    own.pressed = own.pressed || {}; own.pressed[which] = Date.now();
    then(); setTimeout(then, ONCE_MS + 50);
  }
  // Drawn once for a part and then kept up to date in place.
  function fill(box, f, o) {
    libs();
    var from = (f.have.length ? [{ id: 'plan', title: 'From your plan', lines: f.have }] : []).concat(o.from), k = box.__fill;
    if (!k || k.own !== o.own || k.prompt !== f.prompt || !box.contains(k.list)) {
      box.replaceChildren();
      box.appendChild(el('p', 'open-q', f.prompt));
      if (f.sides.length) box.appendChild(el('p', 'small', f.sides.join(' or ')));
      k = box.__fill = { own: o.own, prompt: f.prompt, now: o, note: el('p', 'small') };
      k.list = gather({ from: from, most: f.max, min: f.min, picked: o.picked, own: o.own, use: f.sides.length ? 'Weigh these' : 'Ask with these', onUse: function (lines) { k.now.onUse(lines); } });
      k.show = function () { k.ask.hidden = !!k.now.asking; k.ask.disabled = left(o.own, 'ask') > 0; };
      k.ask = PC.b(f.sides.length ? 'Ask everyone for reasons' : f.noun === 'idea' ? 'Ask everyone for ideas' : 'Ask everyone for choices', 'outline', function () { once(o.own, 'ask', k.show); k.now.onAsk(); });
      box.append(k.note, k.list, k.ask);
    }
    k.now = o;
    k.note.textContent = o.asking ? (f.sides.length ? 'Reasons' : f.noun === 'idea' ? 'Ideas' : 'Choices') + ' appear here as people send them.' : 'Nobody has written anything yet.';
    k.show();
    k.list.follow(from);
    k.note.hidden = k.list.any();
  }

  root.PickList = { draw: draw, rowText: rowText, gather: gather, fill: fill };
})(typeof globalThis !== 'undefined' ? globalThis : this);
