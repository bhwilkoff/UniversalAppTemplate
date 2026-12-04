// Learners see (ADDON-DESIGN.md): a miniature of a learner's panel at this
// moment, and of where their stage is, in the leader's Session view. One part
// for every panel: the cohort's (addon.js) and the open room's (open-room.js)
// both draw it from AddonLib.learnerSees / guestSees, the same answers the
// learner's own panel is drawn from.
// LearnerGlance.draw(box, glance, who, label) -> box. who: [{ label, names } | { text }].
(function () {
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  var MAX_CHOICES = 4;

  function mock(label, filled) { return el('span', 'p2-glance-btn' + (filled ? ' is-filled' : ''), label); }
  function section(s) {
    var box = el('div', 'p2-glance-part');
    if (s.kind === 'follow') { box.appendChild(el('p', 'p2-glance-what', s.title)); return box; }
    box.appendChild(el('p', s.kind === 'question' ? 'p2-glance-q' : 'p2-glance-sub', s.title));
    var row = el('div', 'p2-glance-row');
    if (s.kind === 'question' && s.piles) {
      // A sort: its piles as the buttons, and how many cards go into them.
      row.appendChild(el('span', 'p2-glance-key', 'Piles'));
      s.piles.forEach(function (c) { row.appendChild(mock(c, false)); });
      box.appendChild(row);
      var cards = el('p', 'p2-glance-line');
      cards.appendChild(el('span', 'p2-glance-key', 'Cards'));
      cards.appendChild(el('span', null, s.cards.length + ' to sort: ' + s.cards.slice(0, 3).join(', ') + (s.cards.length > 3 ? ', and ' + (s.cards.length - 3) + ' more' : '')));
      box.appendChild(cards);
      return box;
    }
    if (s.kind === 'question' && s.writes) row.appendChild(el('span', 'p2-glance-field', 'Your answer'));
    else if (s.kind === 'question') {
      s.choices.slice(0, MAX_CHOICES).forEach(function (c) { row.appendChild(mock(c, false)); });
      if (s.choices.length > MAX_CHOICES) row.appendChild(el('span', 'p2-glance-extra', '+' + (s.choices.length - MAX_CHOICES) + ' more'));
    }
    else if (s.kind === 'work') s.choices.forEach(function (c) { row.appendChild(mock(c.label, c.filled)); });
    else if (s.kind === 'room') row.appendChild(mock(s.button, true));
    else if (s.kind === 'board') row.appendChild(el('span', 'p2-glance-field', s.title || 'Propose an idea'));
    else if (s.kind === 'ask') row.appendChild(el('span', 'p2-glance-field', 'Your question'));
    else if (s.kind === 'workbook') row.appendChild(el('span', 'p2-glance-field', 'Their answers'));
    if (row.children.length) box.appendChild(row);
    return box;
  }

  function draw(box, g, who, label) {
    var key = JSON.stringify([g, who || [], label]);
    if (box.getAttribute('data-glance') === key) return box;
    box.setAttribute('data-glance', key);
    box.replaceChildren();
    box.appendChild(el('h3', 'p2-label', label || 'Learners see'));
    var panel = el('div', 'p2-glance-panel');
    if (g.stage.where === 'panel') {
      var st = el('div', 'p2-glance-stage');
      st.appendChild(el('span', 'p2-glance-key', 'Stage, in their panel'));
      st.appendChild(el('span', null, g.stage.says));
      panel.appendChild(st);
    }
    panel.appendChild(el('p', 'p2-glance-title', g.title));
    if (g.head) panel.appendChild(el('p', 'p2-glance-head', g.head));
    if (g.what) panel.appendChild(el('p', 'p2-glance-what', g.what));
    var rest = [];
    g.sections.forEach(function (s) { if (s.full) panel.appendChild(section(s)); else rest.push(s.title); });
    if (rest.length) panel.appendChild(el('p', 'p2-glance-more', 'Then ' + rest.join(', then ')));
    box.appendChild(panel);
    var lines = [];
    if (g.stage.where !== 'panel') lines.push({ label: g.stage.where === 'main' ? 'Main stage' : 'Stage', text: g.stage.says });
    (who || []).forEach(function (w) { lines.push(w.names ? { label: w.label, text: w.names.join(', ') } : w); });
    lines.forEach(function (l) {
      var p = el('p', 'p2-glance-line');
      if (l.label) p.appendChild(el('span', 'p2-glance-key', l.label));
      p.appendChild(el('span', null, l.text));
      box.appendChild(p);
    });
    return box;
  }

  window.LearnerGlance = { draw: draw };
})();
