// The leader's Session tab, drawn (ADDON-DESIGN.md, "The leader's Session tab
// is the part on now"): Before you start, or the part on now as Speaker
// notes, the part's own actions under its kind (Question, Slides, Board ...)
// with Change this part in that heading's menu, and Everyone, with the run of
// show under it. Headings name what the leader sees, never the code's own
// sections ("This part", "Adjust"; Ben, December 4, 2026), and every control
// comes from PanelControls (ADDON-DESIGN.md, "Controls in the panel"). One
// part for every panel that leads: the cohort's (addon.js) and the open
// room's (open-room.js) each fill it from their own data, and what goes in it
// is decided by PartCardLib.
//
// PartCard.mount(box) returns the card. Its sections keep their places; what a
// moment does not need is hidden, never moved (rule 7).
(function () {
  var K = window.PartCardLib, C = window.PanelControls;
  if (!K || !C) return;
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  // A section: its heading is an icon and the words for what is in it, with
  // room at the end of the heading's row for the section's own menu.
  function section(cls, title, icon) {
    var s = el('section', 'pc-sec ' + cls);
    s.setAttribute('aria-label', title);
    var row = el('div', 'pc-head-row');
    var h = el('h2', 'pc-head');
    h.appendChild(C.icon(icon));
    h.appendChild(el('span', 'pc-head-text', title));
    row.appendChild(h);
    s.appendChild(row);
    s.headRow = row; s.heading = h;
    return s;
  }
  function retitle(s, title, icon) {
    var t = s.heading.querySelector('.pc-head-text');
    if (t.textContent === title) return;
    t.textContent = title;
    s.heading.replaceChild(C.icon(icon), s.heading.firstChild);
    s.setAttribute('aria-label', title);
  }
  // Everyone's status (ADDON-DESIGN.md, Controls in the panel, rule 11): a
  // count is an icon, its words, and a bar filled to its share; who has not
  // opened it is faces; ready and help are badges with their words as a
  // tooltip. x: a PartCardLib.roomLines entry.
  function initials(name) { return String(name || '').split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join(''); }
  function line(x) {
    var li = el('li', 'pc-line pc-line-' + x.key + (x.as ? ' is-' + x.as : ''));
    if (x.as === 'faces') {
      li.appendChild(el('span', 'pc-faces-label', x.text));
      var faces = el('span', 'pc-faces');
      (x.names || []).forEach(function (n) { var f = el('span', 'pc-face'); f.appendChild(el('span', 'pc-face-mark', initials(n))); f.appendChild(el('span', 'pc-face-name', n)); faces.appendChild(f); });
      li.appendChild(faces);
      return li;
    }
    if (x.icon) { var ic = C.icon(x.icon); ic.setAttribute('class', 'pc-line-icon'); li.appendChild(ic); }
    li.appendChild(el('span', 'pc-line-text', x.text));
    if (x.tip) li.title = x.tip;
    if (x.as === 'meter' && x.of) {
      var bar = el('span', 'pc-meter'); bar.setAttribute('aria-hidden', 'true');
      var fill = el('span', 'pc-meter-fill'); fill.style.width = Math.max(0, Math.min(100, Math.round(100 * x.n / x.of))) + '%';
      if (x.n >= x.of) li.classList.add('is-all');
      bar.appendChild(fill); li.appendChild(bar);
    }
    return li;
  }
  function badge(x) {
    var b = el('span', 'pc-badge pc-badge-' + x.key);
    b.setAttribute('role', 'img'); b.setAttribute('aria-label', x.text); b.title = x.text;
    b.appendChild(C.icon(x.icon));
    b.appendChild(el('span', null, String(x.n)));
    return b;
  }
  function shown(n) { return Array.prototype.some.call(n.children, function (c) { return !c.hidden && !c.classList.contains('pc-head-row'); }); }
  // Something to see or press, not only an empty box that is not hidden:
  // a control, or words of its own, with nothing between it and n hidden by
  // its attribute or its style (ShowView leaves slots there that CSS hides).
  function gone(e, n) {
    for (var x = e; x && x !== n; x = x.parentNode) {
      if (x.hidden) return true;
      if (typeof getComputedStyle === 'function' && x.nodeType === 1 && getComputedStyle(x).display === 'none') return true;
    }
    return false;
  }
  var CONTROL = /^(BUTTON|INPUT|SELECT|TEXTAREA|IFRAME|IMG|CANVAS)$/;
  function filled(n) {
    var all = n.querySelectorAll ? n.querySelectorAll('*') : [];
    for (var i = 0; i < all.length; i++) {
      var e = all[i], own = CONTROL.test(e.tagName);
      if (!own) for (var c = e.firstChild; c; c = c.nextSibling) if (c.nodeType === 3 && String(c.nodeValue != null ? c.nodeValue : c.textContent || "").trim()) { own = true; break; }
      if (own && !gone(e, n)) return true;
    }
    return false;
  }

  function mount(box) {
    var card = el('div', 'pc');
    var goal = el('p', 'pc-goal'); goal.hidden = true;
    var before = section('pc-before', 'Before you start', 'check-circle');
    var beforeRows = el('ul', 'pc-toggles'); before.appendChild(beforeRows);
    var beforeExtra = el('div', 'pc-extra'); before.appendChild(beforeExtra);
    // The notes, in the page's own flow and larger type, under the part's
    // purpose; no box that scrolls on its own, so the wheel scrolls the panel
    // (One card, one button; H1: the notes box trapped the wheel).
    var say = el('section', 'pc-sec pc-say'); say.setAttribute('aria-label', 'Speaker notes');
    var sayBox = el('div', 'pc-say-box'); say.appendChild(sayBox);
    // The part's own actions, under its kind's name: Question, Slides, Board.
    var part = section('pc-part', 'On now', 'play');
    var acts = el('div', 'actions pc-acts'); part.appendChild(acts);
    var partExtra = el('div', 'pc-extra'); part.appendChild(partExtra);
    // Change this part (its minutes, its clock, what the stage shows, the Plan
    // page) is a rare job, so it is the heading's menu.
    var adjustBody = el('div', 'pc-adjust-body');
    var adjust = C.menu({ label: 'Change this part', title: 'Change this part', body: adjustBody, cls: 'pc-adjust' });
    part.headRow.appendChild(adjust);
    var room = section('pc-room', 'Everyone', 'users');
    // Who is ready to show and who asks for help: a badge each at the
    // heading's end, since each person is a row of their own below.
    var badges = el('span', 'pc-badges'); room.headRow.appendChild(badges);
    var roomLines = el('ul', 'pc-lines'); room.appendChild(roomLines);
    var roomBox = el('div', 'pc-extra'); room.appendChild(roomBox);
    // With nothing to act on, Everyone is one line: who is here.
    var here = el('p', 'pc-here'); here.hidden = true;
    here.appendChild(C.icon('users'));
    var hereText = el('span', null); here.appendChild(hereText);
    var lastLines = [];
    var run = section('pc-run', 'Run of show', 'list-numbers');
    var runList = el('ol', 'pc-run-list'); run.appendChild(runList);
    var confirm = el('div', 'pc-confirm'); confirm.hidden = true; confirm.setAttribute('role', 'status'); run.appendChild(confirm);
    [goal, before, say, part, room, here].forEach(function (n) { card.appendChild(n); });
    box.appendChild(card);

    var phase = 'part', drawn = { before: '', say: '', acts: '', lines: '', run: '' };

    function sync() {
      before.hidden = phase !== 'before';
      say.hidden = phase === 'before' || !sayBox.children.length;
      part.hidden = phase === 'before' || !(acts.children.length || shown(partExtra) || (adjustBody.children.length && !adjust.hidden));
      var ev = K.everyone(lastLines, { more: filled(roomBox) });
      room.hidden = !ev.full;
      here.hidden = ev.full || !ev.line || phase === 'before';
      if (hereText.textContent !== ev.line) hereText.textContent = ev.line;
    }

    var api = {
      el: card, run: run, before: beforeExtra, part: partExtra, room: roomBox, adjust: adjustBody, adjustBox: adjust, sync: sync,
      // 'before' (the session has not begun) or 'part'.
      phase: function (p) { phase = p; sync(); },
      // The part's kind (PartCardLib.cardKind) names its section.
      kind: function (kind, p) { var h = K.kindHead(kind, p); retitle(part, h.text, h.icon); },
      goal: function (text) { if (goal.textContent !== (text || '')) goal.textContent = text || ''; goal.hidden = !text || phase === 'before'; },
      // rows: PartCardLib.beforeRows; onRow(id) when a row's button is pressed.
      beforeRows: function (rows, onRow) {
        var key = JSON.stringify(rows);
        if (key === drawn.before) return;
        drawn.before = key;
        beforeRows.replaceChildren();
        rows.forEach(function (r) {
          var b = r.act ? C.b(r.act, 'tonal small', function () { onRow(r.id); }, { icon: r.icon && r.act !== 'Stop' ? r.icon : null, aria: r.act + ': ' + r.label }) : null;
          var li = C.row({ icon: r.icon, title: r.label, sub: r.on ? 'On' : 'Off', actions: [b], cls: 'pc-toggle' + (r.on ? ' is-on' : '') });
          beforeRows.appendChild(li);
        });
        sync();
      },
      // The part's notes, as speaker notes.
      say: function (text) {
        var key = String(text || '');
        if (key === drawn.say) return;
        drawn.say = key;
        sayBox.replaceChildren();
        K.sayParagraphs(text).forEach(function (t) { sayBox.appendChild(el('p', null, t)); });
        sync();
      },
      // list: PartCardLib.actions; onAct(id). Each is tonal, with its icon.
      // The bar's Next stays the view's only filled button, and steps the
      // slides, so a slides part has no buttons of its own here.
      actions: function (list, onAct) {
        var key = JSON.stringify(list);
        if (key === drawn.acts) return;
        drawn.acts = key;
        acts.replaceChildren();
        list.forEach(function (a, i) {
          var b = C.b(a.label, i === 0 ? 'tonal' : 'outline', function () { onAct(a.id); });
          b.disabled = !!a.disabled;
          acts.appendChild(b);
        });
        sync();
      },
      lines: function (list) {
        var key = JSON.stringify(list);
        if (key === drawn.lines) return;
        drawn.lines = key;
        lastLines = list.slice();
        roomLines.replaceChildren();
        badges.replaceChildren();
        list.forEach(function (x) { if (x.as === 'badge') badges.appendChild(badge(x)); else roomLines.appendChild(line(x)); });
        sync();
      },
      // rows: PartCardLib.runOfShow; o.onPick(key); o.ask(row) returns the
      // words to ask before going there, or '' to go at once.
      runOfShow: function (rows, o) {
        var key = JSON.stringify(rows) + (o.window ? 'w' : '') + (o.shape ? 's' : '');
        if (key === drawn.run) return;
        drawn.run = key;
        runList.replaceChildren();
        confirm.hidden = true;
        // o.window (a narrow panel): the part before, this one and the next two, with every part under one fold.
        var windowed = !!o.window && rows.length > 6, nowAt = Math.max(0, rows.map(function (r) { return r.state; }).indexOf('now'));
        var from = Math.max(0, nowAt - 1), upTo = Math.min(rows.length, from + 4);
        function drawRow(r, host) {
          var li = el('li', 'pc-row is-' + r.state);
          var b = el('button', 'pc-row-btn'); b.type = 'button';
          if (r.state === 'now') b.setAttribute('aria-current', 'step');
          var n = el('span', 'pc-row-n');
          if (r.state === 'done') n.appendChild(C.icon('check')); else if (r.state === 'now' && o.shape) n.appendChild(C.icon('play')); else n.textContent = String(r.n);
          b.appendChild(n);
          var text = el('span', 'pc-row-text');
          var top = el('span', 'pc-row-top');
          top.appendChild(el('span', 'pc-row-kind', r.kind));
          if (r.minutes) top.appendChild(el('span', 'pc-row-min', r.minutes));
          text.appendChild(top);
          text.appendChild(el('span', 'pc-row-title', r.title));
          if (r.peek) text.appendChild(el('span', 'pc-row-peek', r.peek));
          b.appendChild(text);
          b.setAttribute('aria-label', 'Part ' + r.n + ', ' + r.kind + ', ' + r.title + (r.state === 'now' ? ', on now' : r.state === 'done' ? ', done' : '') + (r.state === 'now' ? '' : '. Go to it'));
          b.addEventListener('click', function () {
            if (r.state === 'now') return;
            var words = o.ask ? o.ask(r) : '';
            if (!words) return o.onPick(r.key);
            confirm.replaceChildren(el('span', null, words));
            var row = el('span', 'actions');
            row.appendChild(C.b('Go', 'tonal small', function () { confirm.hidden = true; o.onPick(r.key); }));
            row.appendChild(C.b('Stay', 'text small', function () { confirm.hidden = true; }, { icon: false }));
            confirm.appendChild(row);
            confirm.hidden = false;
            li.appendChild(confirm);
          });
          li.appendChild(b);
          host.appendChild(li);
        }
        (windowed ? rows.slice(from, upTo) : rows).forEach(function (r) { drawRow(r, runList); });
        if (windowed) {
          var all = el('li', 'pc-run-all'), fold = el('details');
          fold.appendChild(el('summary', null, 'All ' + rows.length + ' parts'));
          var inner = el('ol', 'pc-run-list');
          rows.forEach(function (r) { drawRow(r, inner); });
          fold.appendChild(inner); all.appendChild(fold); runList.appendChild(all);
        }
        run.hidden = !rows.length;
      }
    };
    sync();
    return api;
  }


  // A Live presentation's Now card (research/inroom/LEADER-DESIGN.md, section 2): what the projector and the
  // phones show, the count when there is one, what is running with its one stop, the part's words, and at
  // most three actions. d: { facts (PartCardLib.liveFacts), onProjector, running: [{ icon, name, state, act: { label, go }, extra }], acts: [{ id, label }], onAct }.
  function liveCard(d) {
    var sec = el('section', 'pc-sec pc-now'); sec.setAttribute('aria-label', 'Now');
    var facts = el('ul', 'pc-facts');
    [['projector', d.facts.projector, 'projector-screen'], ['phones', d.facts.phones, 'device-mobile']].forEach(function (x) {
      var f = x[1], li = el('li', 'pc-fact pc-fact-' + x[0] + (f.warn ? ' is-warn' : ''));
      var ic = C.icon(x[2]); ic.setAttribute('class', 'pc-fact-icon'); li.appendChild(ic);
      li.appendChild(el('span', 'pc-fact-label', f.label));
      if (x[0] === 'projector' && d.onProjector) { var b = el('button', 'pc-fact-value pc-fact-btn', f.value); b.type = 'button'; b.addEventListener('click', d.onProjector); li.appendChild(b); }
      else li.appendChild(el('span', 'pc-fact-value', f.value));
      facts.appendChild(li);
    });
    if (!d.noFacts) sec.appendChild(facts);
    if (d.facts.meter && !d.noFacts) { var m = d.facts.meter, ul = el('ul', 'pc-lines'); ul.appendChild(line({ key: 'answers', as: 'meter', icon: 'check-circle', n: m.n, of: m.of, text: m.text })); sec.appendChild(ul); }
    var running = el('ul', 'pc-running');
    (d.running || []).forEach(function (r) {
      var li = el('li', 'pc-runrow'), head = el('div', 'pc-runrow-head');
      var ic = C.icon(r.icon); ic.setAttribute('class', 'pc-runrow-icon'); head.appendChild(ic);
      var t = el('span', 'pc-runrow-text'); t.appendChild(el('span', 'pc-runrow-name', r.name)); var st = el('span', 'pc-runrow-state', r.state); if (r.stateKey) st.setAttribute('data-state', r.stateKey); t.appendChild(st);
      head.appendChild(t);
      if (r.act) head.appendChild(C.b(r.act.label, 'text pc-runrow-act', r.act.go, { icon: false }));
      li.appendChild(head);
      if (r.extra) li.appendChild(r.extra);
      running.appendChild(li);
    });
    running.hidden = !running.children.length;
    sec.appendChild(running);
    var content = el('div', 'pc-now-content'); sec.appendChild(content);
    var acts = el('div', 'actions pc-now-acts');
    (d.acts || []).forEach(function (a, i) { acts.appendChild(C.b(a.label, i === 0 ? 'tonal' : 'outline', function () { d.onAct(a.id); })); });
    acts.hidden = !acts.children.length;
    sec.appendChild(acts);
    return { el: sec, content: content, acts: acts };
  }

  // A video part brings its own controls when its module is here (another
  // part of the build; the card waits for it rather than guessing).
  function video(box, ctx) {
    if (window.VideoPart && typeof window.VideoPart.panelActions === 'function') { window.VideoPart.panelActions(box, ctx); return true; }
    return false;
  }

  window.PartCard = { mount: mount, video: video, liveCard: liveCard };
})();
