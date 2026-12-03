// The leader's Session tab, drawn (ADDON-DESIGN.md, "The leader's Session tab
// is the part on now"): Before you start, or the part on now as Say, This
// part, and The room, with the run of show under it. One part for every panel
// that leads: the cohort's (addon.js) and the open room's (open-room.js) each
// fill it from their own data, and what goes in it is decided by PartCardLib.
//
// PartCard.mount(box) returns the card. Its sections keep their places; what a
// moment does not need is hidden, never moved (rule 7).
(function () {
  var K = window.PartCardLib;
  if (!K) return;
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function btn(label, cls, fn) { var b = el('button', cls || 'btn-secondary', label); b.type = 'button'; b.addEventListener('click', fn); return b; }
  function section(cls, title) {
    var s = el('section', 'pc-sec ' + cls);
    s.setAttribute('aria-label', title);
    s.appendChild(el('h2', 'pc-head', title));
    return s;
  }
  function shown(n) { return Array.prototype.some.call(n.children, function (c) { return !c.hidden && !c.classList.contains('pc-head'); }); }

  function mount(box) {
    var card = el('div', 'pc');
    var goal = el('p', 'pc-goal'); goal.hidden = true;
    var before = section('pc-before', 'Before you start');
    var beforeRows = el('ul', 'pc-toggles'); before.appendChild(beforeRows);
    var beforeExtra = el('div', 'pc-extra'); before.appendChild(beforeExtra);
    var say = section('pc-say', 'Say');
    var sayBox = el('div', 'pc-say-box'); sayBox.tabIndex = 0; say.appendChild(sayBox);
    var part = section('pc-part', 'This part');
    var acts = el('div', 'actions pc-acts'); part.appendChild(acts);
    var partExtra = el('div', 'pc-extra'); part.appendChild(partExtra);
    var adjust = el('details', 'pc-adjust');
    adjust.appendChild(el('summary', null, 'Adjust'));
    var adjustBody = el('div', 'pc-adjust-body'); adjust.appendChild(adjustBody);
    part.appendChild(adjust);
    var room = section('pc-room', 'The room');
    var roomLines = el('ul', 'pc-lines'); room.appendChild(roomLines);
    var roomBox = el('div', 'pc-extra'); room.appendChild(roomBox);
    var run = section('pc-run', 'Run of show');
    var runList = el('ol', 'pc-run-list'); run.appendChild(runList);
    var confirm = el('div', 'pc-confirm'); confirm.hidden = true; confirm.setAttribute('role', 'status'); run.appendChild(confirm);
    [goal, before, say, part, room].forEach(function (n) { card.appendChild(n); });
    box.appendChild(card);

    var phase = 'part', drawn = { before: '', say: '', acts: '', lines: '', run: '' };

    function sync() {
      before.hidden = phase !== 'before';
      say.hidden = phase === 'before' || !sayBox.children.length;
      part.hidden = phase === 'before' || !(acts.children.length || shown(partExtra) || (adjustBody.children.length && !adjust.hidden));
      room.hidden = !(roomLines.children.length || shown(roomBox));
    }

    var api = {
      el: card, run: run, before: beforeExtra, part: partExtra, room: roomBox, adjust: adjustBody, adjustBox: adjust, sync: sync,
      // 'before' (the session has not begun) or 'part'.
      phase: function (p) { phase = p; sync(); },
      goal: function (text) { if (goal.textContent !== (text || '')) goal.textContent = text || ''; goal.hidden = !text || phase === 'before'; },
      // rows: PartCardLib.beforeRows; onRow(id) when a row's button is pressed.
      beforeRows: function (rows, onRow) {
        var key = JSON.stringify(rows);
        if (key === drawn.before) return;
        drawn.before = key;
        beforeRows.replaceChildren();
        rows.forEach(function (r) {
          var li = el('li', 'pc-toggle');
          li.appendChild(el('span', 'pc-toggle-name', r.label));
          li.appendChild(el('span', 'pc-state' + (r.on ? ' is-on' : ''), r.on ? 'On' : 'Off'));
          if (r.act) li.appendChild(btn(r.act, 'btn-secondary small', function () { onRow(r.id); })).setAttribute('aria-label', r.act + ': ' + r.label);
          beforeRows.appendChild(li);
        });
        sync();
      },
      // The part's notes, as speaker notes, in their own box that scrolls.
      say: function (text) {
        var key = String(text || '');
        if (key === drawn.say) return;
        drawn.say = key;
        sayBox.replaceChildren();
        K.sayParagraphs(text).forEach(function (t) { sayBox.appendChild(el('p', null, t)); });
        sayBox.scrollTop = 0;
        sync();
      },
      // list: PartCardLib.actions; onAct(id). The first is the card's one
      // strong action; the bar's Next stays the view's only filled button.
      actions: function (list, onAct) {
        var key = JSON.stringify(list);
        if (key === drawn.acts) return;
        drawn.acts = key;
        acts.replaceChildren();
        list.forEach(function (a) {
          var b = btn(a.label, 'btn-secondary', function () { onAct(a.id); });
          b.disabled = !!a.disabled;
          acts.appendChild(b);
        });
        sync();
      },
      lines: function (list) {
        var key = JSON.stringify(list);
        if (key === drawn.lines) return;
        drawn.lines = key;
        roomLines.replaceChildren();
        list.forEach(function (x) { roomLines.appendChild(el('li', 'pc-line pc-line-' + x.key, x.text)); });
        sync();
      },
      // rows: PartCardLib.runOfShow; o.onPick(key); o.ask(row) returns the
      // words to ask before going there, or '' to go at once.
      runOfShow: function (rows, o) {
        var key = JSON.stringify(rows);
        if (key === drawn.run) return;
        drawn.run = key;
        runList.replaceChildren();
        confirm.hidden = true;
        rows.forEach(function (r) {
          var li = el('li', 'pc-row is-' + r.state);
          var b = el('button', 'pc-row-btn'); b.type = 'button';
          if (r.state === 'now') b.setAttribute('aria-current', 'step');
          b.appendChild(el('span', 'pc-row-n', r.state === 'done' ? '✓' : String(r.n)));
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
            row.appendChild(btn('Go', 'btn-secondary small', function () { confirm.hidden = true; o.onPick(r.key); }));
            row.appendChild(btn('Stay', 'btn-secondary small', function () { confirm.hidden = true; }));
            confirm.appendChild(row);
            confirm.hidden = false;
            li.appendChild(confirm);
          });
          li.appendChild(b);
          runList.appendChild(li);
        });
        run.hidden = !rows.length;
      }
    };
    sync();
    return api;
  }

  // A video part brings its own controls when its module is here (another
  // part of the build; the card waits for it rather than guessing).
  function video(box, ctx) {
    if (window.VideoPart && typeof window.VideoPart.panelActions === 'function') { window.VideoPart.panelActions(box, ctx); return true; }
    return false;
  }

  window.PartCard = { mount: mount, video: video };
})();
