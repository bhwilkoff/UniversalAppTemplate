// The add-on's frame (ADDON-DESIGN.md): what never scrolls away, a few tabs,
// and the panes the panel's parts live in. The parts stay as they are and are
// moved into a pane, so what each one does does not change.
// PanelFrame.mount({ root, teaching }) returns the frame.
(function () {
  var C = window.PanelControls;
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }

  function mount(o) {
    var ready = o.into || o.root.querySelector('[data-state="ready"]');
    // A learner's panel is one view, with no tabs (Ben, November 12, 2026).
    // Now and Plan are one tab, Session: this part first, then the whole plan
    // (Ben, November 18, 2026: "I still do not understand the difference
    // between now and plan ... It seems like too many things in the sidebar").
    var tabs = o.tabs ? o.tabs : o.teaching ? [['now', 'Session'], ['tools', 'Tools'], ['people', 'People']] : [['now', 'The class']];
    var shell = el('div', 'p2');
    var top = el('header', 'p2-top');
    var row = el('div', 'p2-top-row');
    var title = el('h1', 'p2-title');
    var time = el('span', 'p2-time');
    time.setAttribute('aria-live', 'off');
    row.appendChild(title);
    // Show me around: the panel's tour again, whenever this person asks.
    var help = C.b('Show me around', 'icon p2-help');
    help.hidden = true;
    var onHelp = null;
    help.addEventListener('click', function () { if (onHelp) onHelp(); });
    // Bookmark this moment sits here, an icon beside "?" (ADDON-DESIGN.md, A
    // small window keeps its room for the part). The part's name has the rest
    // of the row and wraps; it is never cut short (Rules 12).
    var markSlot = el('span', 'p2-mark-slot');
    row.appendChild(markSlot);
    row.appendChild(help);
    top.appendChild(row);
    // Under the title: where the session is (Part 3 of 7) and the part's
    // clock, then what the stage shows (A small window ..., rule 2).
    var sub = el('div', 'p2-sub');
    var meta = el('div', 'p2-meta');
    var step = el('p', 'p2-step'); step.hidden = true;
    meta.appendChild(step);
    // The part's clock, one control (Controls in the panel, rule 10): minus,
    // the timer and the time, plus. A leader's running clock moves by half a
    // minute either way; everyone else sees the time alone.
    var clockBox = el('span', 'p2-clock');
    clockBox.setAttribute('role', 'group'); clockBox.setAttribute('aria-label', 'The part\u2019s clock');
    var less = C.b('Take 30 seconds off the clock', 'icon p2-nudge'), more = C.b('Add 30 seconds to the clock', 'icon p2-nudge');
    less.hidden = more.hidden = true;
    var onNudge = null;
    less.addEventListener('click', function () { if (onNudge) onNudge(-30); });
    more.addEventListener('click', function () { if (onNudge) onNudge(30); });
    var clockFace = el('span', 'p2-clock-face');
    var clockIcon = C.icon('timer'); clockIcon.setAttribute('class', 'p2-clock-icon');
    clockFace.appendChild(clockIcon); clockFace.appendChild(time);
    clockBox.appendChild(less); clockBox.appendChild(clockFace); clockBox.appendChild(more);
    clockBox.hidden = true;
    meta.appendChild(clockBox);
    sub.appendChild(meta);
    top.appendChild(sub);
    var chips = el('ul', 'p2-chips');
    top.appendChild(chips);
    // What everyone's main stage shows, in words, with the one way to change
    // it (Week 2: "if I take that down, does it show?").
    var stage = el('p', 'p2-stage'); stage.hidden = true;
    var stageLabel = el('span', 'p2-stage-label', 'On the stage');
    var stageWhat = el('span', 'p2-stage-what');
    // Clear is words, never filled (Controls in the panel, rule 12), and its
    // room is kept when it is not there, so the tabs never move (rule 14).
    var stageBtn = C.b('Open', 'text small p2-stage-btn');
    stage.appendChild(stageLabel); stage.appendChild(stageWhat); stage.appendChild(stageBtn);
    sub.appendChild(stage);
    // An app or a link on the stage opens in a tab of one's own, from every
    // panel (ADDON-DESIGN.md, "Showing a learner's app").
    var stageOpen = null, openKey = '';
    var onStageBtn = null;
    stageBtn.addEventListener('click', function () { if (onStageBtn) onStageBtn(); });
    var nav = el('div', 'p2-tabs');
    nav.setAttribute('role', 'tablist');
    nav.hidden = tabs.length < 2;
    top.appendChild(nav);
    shell.appendChild(top);
    var panes = {}, buttons = {}, current = null;
    var body = el('div', 'p2-body');
    tabs.forEach(function (t) {
      var b = el('button', 'p2-tab', t[1]);
      b.type = 'button'; b.setAttribute('role', 'tab');
      b.appendChild(el('span', 'p2-dot')).hidden = true;
      b.addEventListener('click', function () { show(t[0]); });
      nav.appendChild(b); buttons[t[0]] = b;
      var p = el('section', 'p2-pane');
      p.setAttribute('role', 'tabpanel'); p.setAttribute('aria-label', t[1]); p.setAttribute('data-pane', t[0]);
      body.appendChild(p); panes[t[0]] = p;
    });
    // The plan lives in Session, after everything about this part.
    var plan = null;
    if (o.teaching && !o.tabs) {
      var now = panes.now, nowBox = el('div', 'p2-now');
      plan = el('section', 'p2-plan'); plan.setAttribute('aria-label', 'The plan'); plan.setAttribute('data-pane', 'now');
      now.appendChild(nowBox); now.appendChild(plan);
    }
    function paneOf(key) { return plan ? (key === 'plan' ? plan : key === 'now' ? panes.now.firstChild : panes[key]) : panes[key]; }
    shell.appendChild(body);
    var bar = el('footer', 'p2-bar');
    // Back is the icon every app uses for it; Next names the next step, with
    // its arrow after the words.
    var back = C.b('Back', 'icon p2-back', null, { icon: 'caret-left' });
    // Next is the Session tab's filled button; it yields to a tool's own
    // action in view (rank 0; Controls in the panel, rule 12).
    var next = C.b('Next', 'primary p2-next', null, { trail: true, icon: 'arrow-right', rank: 0 });
    var low = el('div', 'p2-low');
    if (o.teaching) { bar.appendChild(back); bar.appendChild(next); }
    shell.appendChild(low);
    shell.appendChild(bar);
    ready.insertBefore(shell, ready.firstChild);
    o.root.classList.add('p2-panel');
    if (C.watch) C.watch(shell);

    var onNext = null, onBack = null;
    next.addEventListener('click', function () { if (onNext) onNext(); });
    back.addEventListener('click', function () { if (onBack) onBack(); });

    function show(key) {
      if (key === 'plan' && plan) { show('now'); if (plan.scrollIntoView) plan.scrollIntoView({ block: 'start' }); return; }
      if (!panes[key]) return;
      current = key;
      Object.keys(panes).forEach(function (k) {
        panes[k].hidden = k !== key;
        buttons[k].setAttribute('aria-selected', String(k === key));
        buttons[k].classList.toggle('is-on', k === key);
      });
      buttons[key].querySelector('.p2-dot').hidden = true;
      body.scrollTop = 0;
    }
    show('now');

    var drawn = '', onChip = null;
    return {
      el: shell, low: low,
      // What the tour points at, and its own button.
      tab: function (key) { return buttons[key === 'plan' && plan ? 'now' : key] || null; },
      nextButton: function () { return next; },
      stageLine: function () { return stage; },
      markSlot: function () { return markSlot; },
      onHelp: function (fn) { onHelp = fn; help.hidden = !fn; },
      // What a chip's action does, by its words: fn(act).
      onChip: function (fn) { onChip = fn; drawn = null; },
      pane: paneOf,
      show: show,
      current: function () { return current; },
      put: function (key, node) { var p = paneOf(key); if (node && p && node.parentNode !== p) p.appendChild(node); },
      dot: function (key) { if (key === 'plan' && plan) key = 'now'; if (buttons[key] && key !== current) buttons[key].querySelector('.p2-dot').hidden = false; },
      // title, time, chips [{ text, on }], next { label, disabled }, canBack
      draw: function (s) {
        var key = JSON.stringify([s.title, s.step, s.chips, s.next && s.next.label, s.next && s.next.disabled, s.canBack]);
        time.textContent = s.time || '';
        clockBox.classList.toggle('is-over', !!s.over);
        clockBox.hidden = !s.time;
        if (s.clockLabel) clockBox.setAttribute('aria-label', s.clockLabel); else clockBox.setAttribute('aria-label', 'The part\u2019s clock');
        clockBox.title = s.clockLabel || '';
        less.hidden = more.hidden = !(s.nudge && onNudge);
        clockBox.classList.toggle('has-nudge', !less.hidden);
        if (key === drawn) return;
        drawn = key;
        title.textContent = s.title || '';
        step.textContent = s.step || ''; step.hidden = !s.step;
        chips.replaceChildren();
        (s.chips || []).forEach(function (c) {
          var li = el('li', 'p2-chip' + (c.on ? ' is-on' : '') + (c.warn ? ' is-warn' : ''), c.text);
          if (c.tip) li.title = c.tip;
          // A chip's one action (Not recording's Record) sits inside it, at the
          // chip's height, so the line never grows (rule 14).
          if (c.act && onChip) { li.appendChild(document.createTextNode(' ')); li.appendChild(C.b(c.act, 'text p2-chip-act', function () { if (onChip) onChip(c.act); })); }
          chips.appendChild(li);
        });
        // A leader's line of chips keeps its height when empty (rule 14).
        chips.classList.toggle('is-empty', !(s.chips || []).length);
        chips.hidden = !(s.chips || []).length && !o.teaching;
        if (s.next) { C.relabel(next, s.next.label, { icon: s.next.disabled ? false : 'arrow-right' }); next.disabled = !!s.next.disabled; }
        back.hidden = !s.canBack;
      },
      // { what, action: { label, go } | null, open: { label, href, tonal } | null }, or null to hide.
      stage: function (v) {
        stage.hidden = !v;
        var ok = v && v.open && /^https:\/\//.test(v.open.href || '') ? v.open : null;
        var key = ok ? ok.label + '\n' + ok.href + '\n' + !!ok.tonal : '';
        if (key !== openKey) {
          openKey = key;
          if (stageOpen) { stageOpen.remove(); stageOpen = null; }
          if (ok) { stageOpen = C.link(ok.label, ok.href, (ok.tonal ? 'tonal' : 'text') + ' small p2-stage-open'); stage.insertBefore(stageOpen, stageBtn); }
        }
        if (!v) return;
        if (stageWhat.textContent !== v.what) stageWhat.textContent = v.what;
        stageWhat.title = v.full && v.full !== v.what ? v.full : '';
        stageBtn.style.visibility = v.action ? '' : 'hidden';
        stageBtn.disabled = !v.action;
        if (v.action) stageBtn.removeAttribute('aria-hidden'); else stageBtn.setAttribute('aria-hidden', 'true');
        if (v.action) { if (stageBtn.textContent !== v.action.label) C.relabel(stageBtn, v.action.label, { icon: /^Clear/.test(v.action.label) ? 'eraser' : /^(Close|Take)/.test(v.action.label) ? 'eye-slash' : 'projector-screen' }); onStageBtn = v.action.go; }
      },
      on: function (n, b) { onNext = n; onBack = b; },
      onNudge: function (fn) { onNudge = fn; }
    };
  }
  window.PanelFrame = { mount: mount };
})();
