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
    var value = Array.isArray(a.value) ? a.value : [a.dots, a.marks, a.sorted, a.picks, a.order].filter(Array.isArray)[0] || null;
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

  root.PickList = { draw: draw, rowText: rowText };
})(typeof globalThis !== 'undefined' ? globalThis : this);
