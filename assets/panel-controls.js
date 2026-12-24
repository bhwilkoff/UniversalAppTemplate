// The panel's controls (ADDON-DESIGN.md, "Controls in the panel", December 4,
// 2026). Ben: "Why aren't we leveraging icons with short text or other design
// patterns for interface design that are literally used by every app in
// existence?" Every button, link that acts like one, menu, and stepper in a
// panel in Meet is made here, so the hierarchy is decided once:
//
//   primary  filled, icon and label; one per view (the bar's Next, or the
//            one thing a learner does now)
//   tonal    tinted, icon and label; a part's own actions, the frequent ones
//   outline  outlined, icon and label; a second choice beside a tonal one
//   text     words in the accent color, an icon when it helps; rare or
//            trailing actions in a row (Not now, Change, Open in a new tab)
//   icon     icon only, for what every app shows the same way (back, close,
//            more, send, bookmark), always with a tooltip and an aria-label
//   danger   red words; the last item in a row or a menu
//
// One filled button per view (rules 12 to 14, after the real call of
// December 4, 2026): each primary has a rank (where to be 3, an answer to send
// 2, a tool's action 1, the bar's Next 0), and settle() draws every other
// primary in view as tonal. A control drawn in answer to a press ignores a
// click within SETTLE_MS of it, so a reflow never turns a double press into a
// different action.
//
// A verb keeps one icon everywhere (ICONS below), so "Take it down" looks the
// same in every card. Tested in tools/test/panel-controls.test.mjs.
(function (root) {
  var SPRITE = '/assets/icons.svg?v=20261212sm#';

  // One icon per verb, by the button's words.
  var ICONS = {
    // Moving through the session
    'Show the code': 'qr-code', 'Close the workbook now': 'x', 'Hide the code': 'qr-code', 'Wrap up': 'chart-bar', 'Make groups': 'squares-four', 'Ask for photos': 'image', 'Save answers to my Drive': 'cloud-arrow-up', 'Save photos to my Drive': 'cloud-arrow-up', 'End early': 'stop-circle', 'Debrief': 'chats-circle', 'See photos': 'image', 'Stop the trace': 'eye-slash',
    'Next': 'arrow-right', 'Next part': 'arrow-right', 'Previous slide': 'caret-left', 'Next slide': 'caret-right', 'Back': 'caret-left', 'Forward': 'caret-right', 'Previous part': 'caret-left',
    'Start the session': 'play', 'Start a session': 'play', 'Start one myself': 'play', 'Go': 'arrow-right', 'Go to this part': 'arrow-right', 'Stay': 'x',
    'All tools': 'caret-left', 'Done': 'check', 'Close': 'x', 'Close it': 'x', 'Cancel': 'x', 'Not now': 'x', 'Not yet': 'x', 'Not this time': 'x', 'Turn off': 'x', 'Close it for everyone': 'x', 'Stop': 'stop', 'Start': 'play',
    // The main stage
    'Open': 'projector-screen', 'Open it': 'projector-screen', 'Open the main stage': 'projector-screen', 'Close the main stage': 'x',
    'Open everyone’s panel, without a main stage': 'sidebar-simple', 'Put it on the main stage': 'projector-screen', 'Put it on the stage': 'projector-screen',
    'Put on stage': 'projector-screen', 'Show on the stage': 'projector-screen', 'Put them on stage': 'projector-screen', 'Show it': 'projector-screen', 'Show': 'projector-screen', 'On the stage': 'check',
    'Take it off': 'minus-circle', 'Put it back': 'plus', 'Put them back': 'plus', 'Use these': 'plus', 'Weigh these': 'play', 'Ask everyone for reasons': 'chat-centered-text', 'Ask everyone for choices': 'chat-centered-text', 'Ask everyone for ideas': 'chat-centered-text', 'Ask with these': 'play',
    'Take it down': 'eye-slash', 'Take it down now': 'eye-slash', 'Take them down': 'eye-slash', 'Take it off the stage': 'eye-slash', 'Take the card down': 'eye-slash',
    'Clear the stage': 'eraser', 'Thank them, and clear the stage': 'eraser', 'Show this part on the main stage again': 'arrow-counter-clockwise',
    'Show them side by side': 'squares-four', 'Back to the slides': 'presentation', 'Show the document': 'book-open-text', 'Show the video again': 'arrow-counter-clockwise',
    'Show it again': 'arrow-counter-clockwise', 'Put it back on the stage': 'arrow-counter-clockwise', 'Put it back as it was': 'arrow-counter-clockwise',
    'Share my screen': 'screencast', 'Share my screen on the stage': 'screencast', 'Open the sharing window': 'screencast', 'Share our screen': 'screencast', 'Stop sharing': 'stop',
    'Show a website': 'globe-simple', 'Connect Google Drive': 'cloud-arrow-up', 'Connect Google Drive and Meet': 'cloud-arrow-up', 'Make a copy to keep saving': 'copy', 'Show my app to everyone': 'globe-simple', 'Show it to everyone': 'megaphone', 'Show the card': 'megaphone',
    'Show the name': 'eye', 'Hide the name': 'eye-slash', 'Reload it for everyone': 'arrows-clockwise', 'Show the new version': 'arrows-clockwise',
    'Back to the rooms': 'squares-four', 'Put up the rooms': 'squares-four', 'Put the video up': 'play', 'Put the drawing up': 'pencil-simple', 'The drawing is up': 'check',
    'Put the board on the main stage': 'projector-screen', 'Take the board down': 'eye-slash', 'Open the board': 'palette',
    // Questions
    'Open the question': 'play', 'Open it again': 'arrow-counter-clockwise', 'Reveal answers': 'eye', 'Hide answers': 'eye-slash', 'Ask it now': 'play', 'Ask it again': 'arrow-counter-clockwise', 'Ask again': 'arrow-counter-clockwise',
    'Pair a phone': 'device-mobile', 'Group boards': 'pencil-simple', 'Stop group boards': 'stop', 'Previous group': 'caret-left', 'Next group': 'caret-right', 'Clear mine': 'eraser', 'Make table groups': 'squares-four', 'Send to groups': 'paper-plane-right', 'Back to groups': 'arrow-u-up-left', 'End table groups': 'stop', 'Use this phone for the controls': 'device-mobile', 'Add': 'plus', 'Look up': 'eye', 'Phones back': 'arrow-counter-clockwise', 'Turn to your neighbor': 'users', 'End Turn to your neighbor': 'stop', 'Leave': 'sign-out', 'Your page from today': 'floppy-disk', 'Lock answers': 'lock-simple', 'Show the answer': 'check-circle', 'Team standings': 'list-numbers', 'Take down the standings': 'x', 'Photo to the board': 'image', 'Stop taking photos': 'stop', 'Show on the board': 'projector-screen', 'See the photos': 'image', 'Clear the photos': 'x', 'End': 'stop', 'Take photos again': 'arrow-counter-clockwise', 'Chosen': 'check', 'Choose': 'plus', 'Take down': 'eye-slash', 'Download a zip': 'arrow-down',
    'Show everyone the results': 'chart-bar', 'Hide the results': 'eye-slash', 'Ask everyone': 'paper-plane-right', 'Ask the two closing questions': 'chat-centered-text',
    'Send my answer': 'paper-plane-right', 'Change my answer': 'pencil-simple', 'Send our answer': 'paper-plane-right', 'Change our answer': 'pencil-simple', 'Send my order': 'paper-plane-right', 'Change my order': 'pencil-simple',
    'Move up': 'arrow-up', 'Move down': 'arrow-down', 'Continue': 'arrow-right', 'Draw': 'pencil-simple', 'Undo': 'arrow-counter-clockwise', 'Turn on reactions': 'hand-waving', 'Turn off reactions': 'x', 'Turn on Agree and Disagree': 'check', 'Turn off Agree and Disagree': 'x', 'Pick': 'push-pin', 'Pick again': 'shuffle', 'Feature them': 'user-focus',
    'Previous answer': 'caret-left', 'Next answer': 'caret-right', 'Save the change': 'floppy-disk', 'Answer now': 'megaphone', 'Back to the questions': 'arrow-u-up-left',
    'Ask for questions': 'question', 'Ask for ideas': 'lightbulb', 'Propose': 'paper-plane-right', 'Ask': 'paper-plane-right', 'Change the prompt': 'pencil-simple',
    'Remove every question': 'trash-simple', 'Remove every idea': 'trash-simple', 'Clear the questions': 'eraser', 'Clear the ideas': 'eraser', 'Remove': 'trash-simple',
    // Showing work
    'Bring up': 'user-focus', 'I have shown it': 'check', 'They have shown it': 'check', 'Ask to show my work': 'hand-palm', 'Take my name off the list': 'x',
    'Offer it': 'paper-plane-right', 'Change it': 'pencil-simple', 'Change': 'pencil-simple', 'Add one': 'plus', 'Add your name': 'pencil-simple', 'Try it': 'app-window', 'Trying it': 'check',
    'Open in a new tab': 'arrow-up-right', 'Open it in a new tab': 'arrow-up-right', 'Back to the class': 'arrow-u-up-left', 'Ask everyone for their work': 'hand-palm', 'Stop asking': 'stop',
    // Asking the leader
    'Send': 'paper-plane-right', 'Take it back': 'arrow-counter-clockwise', 'I answered it': 'check', 'Do it': 'check', 'Go to the room': 'door-open',
    'Ask your leader to come': 'hand-waving', 'I am here': 'check', 'We are fine now': 'check',
    // Rooms
    'Send to breakouts': 'users-three', 'Launch breakouts': 'users-three', 'Set up breakout rooms': 'users-three', 'Send everyone to a room': 'users-three', 'Send everyone to their rooms': 'users-three', 'Send them': 'paper-plane-right',
    'Launch the cohort’s groups': 'users-three', 'Same rooms as last time': 'arrow-counter-clockwise', 'Practice with pretend learners': 'users',
    'Keep these groups': 'check', 'Move': 'arrows-left-right', 'Visit': 'door-open', 'Join your room': 'door-open', 'Join your group’s room': 'door-open', 'Visit its room': 'door-open',
    'Call everyone back': 'megaphone', 'Call everyone back now': 'megaphone', 'Add 5 minutes': 'plus',
    'End breakouts': 'stop-circle', 'End Live presentation': 'stop-circle', 'End now': 'stop-circle', 'End and erase': 'stop-circle', 'Recap': 'chart-bar', 'Hide the recap': 'chart-bar', 'Download the recap': 'floppy-disk', 'End practice': 'stop-circle', 'Send to every room': 'paper-plane-right', 'Use the saved links now': 'link',
    'Back to the main call': 'arrow-u-up-left', 'Ask for more time': 'timer', 'The main call': 'arrow-u-up-left', 'Put our board on the stage': 'projector-screen', 'Mark it to show': 'push-pin',
    'Start the first turn': 'play', 'Next step': 'arrow-right', 'Start the turns again': 'arrow-counter-clockwise', 'Make its board': 'palette', 'The room’s board': 'palette',
    'Record this room': 'record', 'Record again': 'record', 'Record': 'record',
    // Instructions, timers, video, models
    'Put up instructions': 'megaphone', 'Save it for next time': 'floppy-disk', 'Save it for this session': 'floppy-disk', 'Stop the clock': 'stop',
    'Start this part’s clock': 'timer', '−30 sec': 'minus', '+30 sec': 'plus', 'Take 30 seconds off the clock': 'minus', 'Add 30 seconds to the clock': 'plus', 'Play': 'play', 'Pause': 'pause', 'Back 10 s': 'clock-counter-clockwise',
    'Open the recorder': 'record', 'Take the recording notice down': 'eye-slash', 'Tell everyone I am counting my talk': 'timer', 'It has stopped counting': 'stop',
    'Start a new drawing': 'pencil-simple', 'Edit on your stage': 'pencil-simple', 'Open the stage to edit': 'projector-screen',
    'Give everyone this workbook': 'book-open-text', 'Save everyone’s answers to my Drive': 'cloud-arrow-up', 'Open the answers in Drive': 'arrow-up-right',
    'Save to my Drive': 'cloud-arrow-up', 'Open from my Drive': 'folder-open', 'Show my Drive sessions': 'folder-open', 'Keep a copy': 'copy', 'Copy the link': 'copy',
    'Give it': 'seal-check', 'Recognize': 'seal-check',
    // The session and the panel
    'Save': 'floppy-disk', 'Sign out': 'sign-out', 'The session’s page': 'arrow-up-right', 'Open on the Plan page': 'arrow-up-right', 'Run another session': 'arrows-clockwise',
    'Back to the schedule': 'arrow-u-up-left', 'Find a session shared with you': 'folder-open', 'Invite everyone in Zoom': 'paper-plane-right', 'Copy link for browser guests': 'link', 'Open it again': 'arrow-square-out', 'Sign in': 'sign-in',
    'Take over as leader': 'user-focus', 'Make leader': 'user-focus', 'End the session': 'stop-circle', 'Yes, end it': 'stop-circle', 'Carry on': 'arrow-u-up-left', 'Yes, end it and erase everything': 'trash-simple', 'Yes, end it and keep the record': 'stop-circle',
    'Keep it': 'check', 'Edit the slides': 'pencil-simple', 'Give this week its own run of show': 'plus', 'Open the thread on GitHub': 'arrow-up-right',
    'Connect GitHub': 'github', 'Connect GitHub first': 'github', 'Open the class chat': 'chat-circle-text', 'Reply': 'paper-plane-right',
    'Bookmark this moment': 'bookmark-simple', 'Show me around': 'question', 'More': 'dots-three-vertical', 'Try again': 'arrows-clockwise',
    'Show my work': 'hand-palm', 'On everyone’s stage': 'projector-screen', 'Everyone opens it in their own tab': 'arrow-square-out'
  };
  // Words that change with a name or a number, by how they begin.
  var PATTERNS = [
    [/^Next: /, 'arrow-right'], [/^Put up /, 'projector-screen'], [/^Put the rooms on/, 'squares-four'], [/^Put .+ on (the )?(main )?stage$/, 'projector-screen'], [/^Take .+ (off|down)/, 'eye-slash'], [/^Bring up /, 'user-focus'], [/^Thank them, and bring up /, 'user-focus'],
    [/^Debrief /, 'projector-screen'], [/^Join /, 'door-open'], [/^Visit /, 'door-open'], [/^Put in /, 'arrows-left-right'], [/^Rooms from /, 'arrow-counter-clockwise'],
    [/^Open .+ again$/, 'arrow-counter-clockwise'], [/^Show in order/, 'list-numbers'], [/^Picked \d/, 'check'], [/^\d+ min$/, 'timer'],
    [/^Our answer to /, 'chat-centered-text'], [/^Our (whole )?workbook/, 'book-open-text'], [/^Our board/, 'palette'], [/’s app$/, 'app-window'], [/’s work$/, 'app-window'], [/^Our screen$/, 'screencast'], [/^Open \S.* in a new tab$/, 'arrow-up-right'], [/^Open \S/, 'arrow-square-out']
  ];
  function iconFor(label) {
    var t = String(label == null ? '' : label).trim();
    if (ICONS[t]) return ICONS[t];
    for (var i = 0; i < PATTERNS.length; i++) if (PATTERNS[i][0].test(t)) return PATTERNS[i][1];
    return null;
  }

  var VARIANTS = { primary: 'btn-primary ctl ctl-primary', tonal: 'btn-secondary ctl ctl-tonal', outline: 'btn-secondary ctl ctl-outline', text: 'ctl ctl-text', icon: 'ctl ctl-icon', danger: 'btn-danger ctl ctl-danger' };
  var PILL = { primary: 1, tonal: 1, outline: 1, danger: 1 };
  // "tonal small p2-next" -> { variant: 'tonal', classes: 'btn-secondary ctl ctl-tonal small p2-next' }
  function parse(v) {
    var words = String(v || 'outline').split(/\s+/).filter(Boolean), variant = 'outline', rest = [];
    words.forEach(function (w) { if (VARIANTS[w]) variant = w; else rest.push(w); });
    return { variant: variant, classes: (VARIANTS[variant] + (rest.length ? ' ' + rest.join(' ') : '')).trim() };
  }
  // What a control is, before it is drawn: { variant, cls, label, icon, iconOnly, trail, aria, title }.
  // o: { label, variant, icon, trail (icon after the words), aria, title }.
  function spec(o) {
    var p = parse(o.variant);
    var icon = o.icon === false ? null : o.icon || iconFor(o.label);
    var iconOnly = p.variant === 'icon';
    if (iconOnly && !o.label && !o.aria) throw new Error('An icon-only control needs words for its aria-label');
    if (iconOnly && !icon) throw new Error('An icon-only control needs an icon: ' + o.label);
    return {
      variant: p.variant, cls: p.classes + (PILL[p.variant] && !icon ? ' ctl-noicon' : ''), label: String(o.label == null ? '' : o.label), icon: icon,
      iconOnly: iconOnly, trail: !!o.trail, aria: o.aria || (iconOnly ? o.label : null), title: o.title || (iconOnly ? o.label : null),
      rank: o.rank == null ? null : Number(o.rank)
    };
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function svgHtml(name) { return '<svg aria-hidden="true" focusable="false"><use href="' + SPRITE + name + '"/></svg>'; }
  // The same control as markup, for parts drawn from strings. attrs: extra
  // attributes as a string (data-*, hidden, type).
  function html(o) {
    var s = spec(o), at = o.attrs || '';
    var inner = s.iconOnly ? svgHtml(s.icon) : (s.icon && !s.trail ? svgHtml(s.icon) : '') + '<span class="ctl-label">' + esc(s.label) + '</span>' + (s.icon && s.trail ? svgHtml(s.icon) : '');
    var aria = (s.aria ? ' aria-label="' + esc(s.aria) + '"' : '') + (s.rank != null ? ' data-rank="' + s.rank + '"' : ''), title = s.title ? ' title="' + esc(s.title) + '"' : '';
    if (o.href) return '<a class="' + s.cls + '" href="' + esc(o.href) + '"' + (o.newTab ? ' target="_blank" rel="noopener"' : '') + aria + title + (at ? ' ' + at : '') + '>' + inner + '</a>';
    return '<button class="' + s.cls + '" type="' + (o.type || 'button') + '"' + aria + title + (at ? ' ' + at : '') + '>' + inner + '</button>';
  }

  // Which visible primary stays filled: the highest rank, the first on ties.
  // A primary with no rank counts as a tool's action (1).
  function rankOf(r) { return r == null || r === '' || isNaN(Number(r)) ? 1 : Number(r); }
  function pick(ranks) {
    var best = -1;
    ranks.forEach(function (r, i) { if (best < 0 || rankOf(r) > rankOf(ranks[best])) best = i; });
    return best;
  }
  var SETTLE_MS = 700;

  // Where a menu's card opens (rule 4; final real-call recheck, December 4,
  // 2026: Who is this? opened under the panel's fold): under its icon when it
  // fits, above it when it does not and there is room there, else under it,
  // scrolled into view. anchor: the icon's box; cardH: the card's height;
  // clip: { top, bottom } of what the panel shows.
  function menuSide(anchor, cardH, clip) {
    var gap = 4;
    if (anchor.bottom + gap + cardH <= clip.bottom) return 'down';
    if (anchor.top - gap - cardH >= clip.top) return 'up';
    return 'scroll';
  }

  var lib = { ICONS: ICONS, PATTERNS: PATTERNS, VARIANTS: VARIANTS, iconFor: iconFor, parse: parse, spec: spec, html: html, SPRITE: SPRITE, rankOf: rankOf, pick: pick, SETTLE_MS: SETTLE_MS, menuSide: menuSide };

  if (typeof document !== 'undefined' && document.createElement) {
    var svgNS = 'http://www.w3.org/2000/svg';
    var icon = function (name) {
      var svg = document.createElementNS(svgNS, 'svg'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
      var use = document.createElementNS(svgNS, 'use'); use.setAttribute('href', SPRITE + name); svg.appendChild(use);
      return svg;
    };
    // Fill a control with its icon and words. Keeps the element, so a label
    // that changes (Start, Stop) is set again with relabel().
    var paint = function (n, s) {
      n.className = s.cls;
      n.replaceChildren();
      if (s.iconOnly) n.appendChild(icon(s.icon));
      else {
        if (s.icon && !s.trail) n.appendChild(icon(s.icon));
        var span = document.createElement('span'); span.className = 'ctl-label'; span.textContent = s.label; n.appendChild(span);
        if (s.icon && s.trail) n.appendChild(icon(s.icon));
      }
      if (s.aria) n.setAttribute('aria-label', s.aria); else n.removeAttribute('aria-label');
      if (s.title) n.title = s.title; else n.removeAttribute('title');
      if (s.rank != null) n.setAttribute('data-rank', String(s.rank)); else n.removeAttribute('data-rank');
      n.__ctl = s;
      return n;
    };
    // o: { label, variant, icon, trail, aria, title, onClick, href, newTab, type, disabled, pressed }.
    lib.button = function (o) {
      var n = document.createElement(o.href ? 'a' : 'button');
      if (o.href) { n.href = o.href; if (o.newTab !== false) { n.target = '_blank'; n.rel = 'noopener'; } }
      else n.type = o.type || 'button';
      paint(n, spec(o));
      n.__ctlOpts = o;
      n.__born = Date.now();
      if (o.onClick) n.addEventListener('click', o.onClick);
      if (o.disabled) n.disabled = true;
      if (o.pressed != null) n.setAttribute('aria-pressed', String(!!o.pressed));
      return n;
    };
    // The short form every panel uses: C.b('Reveal answers', 'tonal', fn).
    lib.b = function (label, variant, onClick, extra) { return lib.button(Object.assign({ label: label, variant: variant, onClick: onClick }, extra || {})); };
    lib.link = function (label, href, variant, extra) { return lib.button(Object.assign({ label: label, href: href, variant: variant || 'text' }, extra || {})); };
    // See what each learner sees (ADDON-DESIGN.md): a person's row in the
    // leader's People, as the kit's status pieces (UI.status, registry panel
    // and shown) from AddonLib.placeLine, with the room's or the app's name.
    lib.placePieces = function (line) {
      var box = document.createElement('span');
      box.className = 'p2-place';
      var U = root.UI;
      if (!U || !line || !line.at) return box;
      box.appendChild(U.status('panel', line.at.state, line.at.name));
      if (line.shown) {
        if (line.shown.name) { var n = document.createElement('span'); n.className = 'p2-place-app'; n.textContent = line.shown.name; box.appendChild(n); }
        box.appendChild(U.status('shown', line.shown.state));
      }
      return box;
    };
    lib.submit = function (label, variant, extra) { return lib.button(Object.assign({ label: label, variant: variant, type: 'submit' }, extra || {})); };
    // A link that looks like a control, its address set after: C.a('tonal small', 'Visit').
    lib.a = function (variant, label, extra) { var n = lib.button(Object.assign({ label: label, variant: variant, href: '#', newTab: false }, extra || {})); n.removeAttribute('href'); return n; };
    // A button written in the page's markup, given its icon and weight.
    lib.upgrade = function (n, variant, extra) { var o = Object.assign({ label: n.textContent.trim(), variant: variant }, extra || {}); n.__ctlOpts = o; return paint(n, spec(o)); };
    // A new label on the same control (its click stays).
    lib.relabel = function (n, label, extra) { var o = Object.assign({}, n.__ctlOpts || {}, { label: label }, extra || {}); n.__ctlOpts = o; return paint(n, spec(o)); };
    lib.icon = icon;

    // An overflow menu: an icon-only button that opens a small card of rarer
    // actions, and, when given, a body of its own (a stepper, a segmented
    // control). Native <details>, closed by a press outside it or Escape.
    // o: { label (its tooltip and aria-label), icon, title (a heading in the
    // card), items: [{ label, icon, onClick, href, danger }], body: node }.
    lib.menu = function (o) {
      var d = document.createElement('details'); d.className = 'ctl-menu' + (o.cls ? ' ' + o.cls : '');
      var sum = document.createElement('summary');
      paint(sum, spec({ label: o.label || 'More', variant: 'icon', icon: o.icon || 'dots-three-vertical' }));
      d.appendChild(sum);
      var card = document.createElement('div'); card.className = 'ctl-pop';
      if (o.title) { var h = document.createElement('p'); h.className = 'ctl-pop-title'; h.textContent = o.title; card.appendChild(h); }
      if (o.body) card.appendChild(o.body);
      var list = document.createElement('div'); list.className = 'ctl-pop-items';
      d.items = function (items) {
        list.replaceChildren();
        (items || []).forEach(function (it) {
          var b = lib.button({ label: it.label, icon: it.icon, href: it.href, variant: (it.danger ? 'danger' : 'text') + ' ctl-item', onClick: function (e) { d.open = false; if (it.onClick) it.onClick(e); } });
          list.appendChild(b);
        });
        list.hidden = !list.children.length;
      };
      d.items(o.items);
      card.appendChild(list);
      d.appendChild(card);
      d.addEventListener('toggle', function () {
        d.classList.remove('ctl-up');
        if (!d.open || typeof getComputedStyle !== 'function') return;
        var side = menuSide(sum.getBoundingClientRect(), card.getBoundingClientRect().height, clipOf(d));
        if (side === 'up') d.classList.add('ctl-up');
        else if (side === 'scroll' && card.scrollIntoView) card.scrollIntoView({ block: 'nearest' });
      });
      return d;
    };
    // What the panel shows of a node: the window, cut by every scrolling box around it.
    var clipOf = function (n) {
      var top = 0, bottom = window.innerHeight || document.documentElement.clientHeight;
      for (var p = n.parentElement; p; p = p.parentElement) {
        var oy = getComputedStyle(p).overflowY;
        if (oy === 'auto' || oy === 'scroll' || oy === 'hidden') { var r = p.getBoundingClientRect(); top = Math.max(top, r.top); bottom = Math.min(bottom, r.bottom); }
      }
      return { top: top, bottom: bottom };
    };
    // A stepper for time: minus and plus buttons around a value.
    // o: { value (words), label (what it changes, for aria), steps: [-1, 1, 5], unit, onStep(n), ticking (a clock, not read aloud each second) }.
    lib.stepper = function (o) {
      var g = document.createElement('div'); g.className = 'ctl-stepper'; g.setAttribute('role', 'group'); if (o.label) g.setAttribute('aria-label', o.label);
      var unit = o.unit || 'minute', val = document.createElement('span'); val.className = 'ctl-step-value'; val.setAttribute('aria-live', o.ticking ? 'off' : 'polite');
      var steps = o.steps || [-1, 1, 5];
      // Each step is the minus or plus icon and its amount, its words in the
      // tooltip and aria-label (rule 16).
      steps.forEach(function (n, i) {
        var words = (n < 0 ? 'Take ' : 'Add ') + Math.abs(n) + ' ' + unit + (Math.abs(n) === 1 ? '' : 's') + (n < 0 ? ' off' : '');
        var b = lib.button({ label: String(Math.abs(n)), icon: n < 0 ? 'minus' : 'plus', variant: 'text ctl-step', aria: words, title: words, onClick: function () { o.onStep(n); } });
        if (n > 0 && i > 0 && steps[i - 1] < 0) g.appendChild(val);
        g.appendChild(b);
      });
      if (!val.parentNode) g.insertBefore(val, g.firstChild);
      g.value = function (t) { val.textContent = t; };
      g.value(o.value || '');
      return g;
    };
    // A switch as a row (a Live presentation's Tools): its icon, its name, and a switch that says on or off.
    // o: { icon, label, on, onChange(next) }.
    lib.switchRow = function (o) {
      var sw = document.createElement('button'); sw.type = 'button'; sw.className = 'ctl-switch'; sw.setAttribute('role', 'switch');
      sw.setAttribute('aria-checked', String(!!o.on)); sw.setAttribute('aria-label', o.label);
      sw.appendChild(document.createElement('span')).className = 'sw-knob';
      sw.addEventListener('click', function () { if (o.onChange) o.onChange(!o.on); });
      return lib.row({ icon: o.icon, title: o.label, actions: [sw], cls: 'ctl-switch-row' + (o.on ? ' is-on' : '') });
    };
    // A labeled number with minus and plus, never a bare number field: the label is above it and its unit in the words.
    // o: { id, label, value, min, max, onChange(n) }. Returns the group; .value() reads the number.
    lib.numStepper = function (o) {
      var g = document.createElement('div'); g.className = 'ctl-numfield';
      var lab = document.createElement('label'); lab.className = 'ctl-field-label'; lab.textContent = o.label; lab.id = o.id + '-label'; g.appendChild(lab);
      var wrap = document.createElement('div'); wrap.className = 'ctl-numstep'; wrap.setAttribute('role', 'group'); wrap.setAttribute('aria-labelledby', lab.id);
      var n = o.value, val = document.createElement('output'); val.className = 'ctl-numstep-value'; val.id = o.id; lab.setAttribute('for', o.id);
      function paint() { val.textContent = String(n); less.disabled = n <= o.min; more.disabled = n >= o.max; }
      function move(d) { n = Math.max(o.min, Math.min(o.max, n + d)); paint(); if (o.onChange) o.onChange(n); }
      var less = lib.button({ label: 'Fewer', icon: 'minus', variant: 'icon ctl-numstep-btn', aria: o.label + ', one less', title: 'One less', onClick: function () { move(-1); } });
      var more = lib.button({ label: 'More', icon: 'plus', variant: 'icon ctl-numstep-btn', aria: o.label + ', one more', title: 'One more', onClick: function () { move(1); } });
      wrap.appendChild(less); wrap.appendChild(val); wrap.appendChild(more); g.appendChild(wrap);
      g.value = function () { return n; };
      paint();
      return g;
    };
    // A list row: a leading icon, a title and a line under it, and trailing
    // actions. o: { icon, title, sub, actions: [nodes], cls }.
    lib.row = function (o) {
      var r = document.createElement(o.tag || 'li'); r.className = 'ctl-row' + (o.cls ? ' ' + o.cls : '');
      if (o.icon) { var lead = icon(o.icon); lead.setAttribute('class', 'ctl-row-icon'); r.appendChild(lead); }
      var text = document.createElement('span'); text.className = 'ctl-row-text';
      var t = document.createElement('span'); t.className = 'ctl-row-title'; if (o.title && o.title.nodeType) t.appendChild(o.title); else t.textContent = o.title || ''; text.appendChild(t);
      if (o.sub) { var s = document.createElement('span'); s.className = 'ctl-row-sub'; s.textContent = o.sub; text.appendChild(s); }
      r.appendChild(text);
      var acts = document.createElement('span'); acts.className = 'ctl-row-acts';
      (o.actions || []).forEach(function (a) { if (a) acts.appendChild(a); });
      r.appendChild(acts);
      r.acts = acts;
      return r;
    };
    // A segmented control for modes: one pressed at a time.
    // o: { label, items: [{ label, icon, pressed, onClick }] }.
    lib.segmented = function (o) {
      var g = document.createElement('div'); g.className = 'ctl-seg'; g.setAttribute('role', 'group'); if (o.label) g.setAttribute('aria-label', o.label);
      (o.items || []).forEach(function (it) {
        var b = lib.button({ label: it.label, icon: it.icon, variant: 'text ctl-seg-item', onClick: it.onClick, pressed: !!it.pressed });
        g.appendChild(b);
      });
      return g;
    };

    // A section that opens in place (rule 17): a row with a leading icon, its
    // title (and a line under it), and a chevron at its end that turns when
    // it opens. Native <details>; what it holds is appended to it as before.
    // o: { title, icon, sub, cls, open }.
    lib.disclosure = function (o) {
      var d = document.createElement('details'); d.className = 'ctl-disc' + (o.cls ? ' ' + o.cls : '');
      var sum = document.createElement('summary'); sum.className = 'ctl-disc-row';
      if (o.icon) { var lead = icon(o.icon); lead.setAttribute('class', 'ctl-disc-icon'); sum.appendChild(lead); }
      var text = document.createElement('span'); text.className = 'ctl-disc-text';
      var t = document.createElement('span'); t.className = 'ctl-disc-title'; t.textContent = o.title || ''; text.appendChild(t);
      var sb = document.createElement('span'); sb.className = 'ctl-disc-sub'; sb.textContent = o.sub || ''; sb.hidden = !o.sub; text.appendChild(sb);
      sum.appendChild(text);
      var chev = icon('caret-down'); chev.setAttribute('class', 'ctl-disc-chev'); sum.appendChild(chev);
      d.appendChild(sum);
      if (o.open) d.open = true;
      d.retitle = function (words, sub) { if (t.textContent !== words) t.textContent = words; sb.textContent = sub || ''; sb.hidden = !sub; };
      d.row = sum;
      return d;
    };
    // A choice of one, as a row (rule 18): a radio mark, the choice's icon and
    // words. o: { label, icon, checked, onClick }.
    lib.radio = function (o) {
      var b = lib.button({ label: o.label, icon: o.icon, variant: 'text ctl-radio', onClick: o.onClick });
      b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(!!o.checked));
      var mark = document.createElement('span'); mark.className = 'ctl-radio-mark'; mark.setAttribute('aria-hidden', 'true');
      b.insertBefore(mark, b.firstChild);
      return b;
    };
    // Show my work's routes (ADDON-DESIGN.md, "Showing a learner's app"):
    // a choice of one, the fitting route chosen, a route that cannot work
    // shown and not pressable. o: { label, items: [{ key, label, off }], current, onPick }.
    lib.routes = function (o) {
      var g = document.createElement('div'); g.className = 'ctl-routes'; g.setAttribute('role', 'radiogroup'); if (o.label) g.setAttribute('aria-label', o.label);
      (o.items || []).forEach(function (it) {
        var r = lib.radio({ label: it.label, checked: o.current === it.key, onClick: function () { if (!it.off && o.onPick) o.onPick(it.key); } });
        r.setAttribute('data-route', it.key);
        if (it.off) { r.disabled = true; r.setAttribute('aria-disabled', 'true'); }
        g.appendChild(r);
      });
      if (window.UI && window.UI.roving) window.UI.roving(g);
      return g;
    };
    // One filled button in view (rule 12): the highest rank stays filled and
    // every other visible primary is drawn tonal until it is alone again.
    var yieldTo = function (b, on) {
      if (on) { b.classList.remove('ctl-primary', 'btn-primary'); b.classList.add('ctl-tonal', 'btn-secondary', 'ctl-yield'); }
      else { b.classList.remove('ctl-tonal', 'btn-secondary', 'ctl-yield'); b.classList.add('ctl-primary', 'btn-primary'); }
    };
    // In view: drawn, and not inside a closed <details> (Chrome lays out a
    // closed details' contents, so a box alone does not say it shows).
    var inView = function (n) {
      if (n.checkVisibility && !n.checkVisibility({ visibilityProperty: true })) return false;
      for (var p = n; p && p.nodeType === 1; p = p.parentNode) {
        var d = p.parentNode;
        if (d && d.localName === 'details' && !d.open && p.localName !== 'summary') return false;
      }
      return n.getClientRects().length > 0;
    };
    lib.inView = inView;
    lib.settle = function (scope) {
      var all = Array.prototype.slice.call(scope.querySelectorAll('.ctl-primary, .ctl-yield'));
      var seen = all.filter(inView);
      var keep = seen[pick(seen.map(function (b) { return b.getAttribute('data-rank'); }))] || null;
      all.forEach(function (b) {
        var want = seen.indexOf(b) >= 0 && b !== keep;
        if (want !== b.classList.contains('ctl-yield')) yieldTo(b, want);
      });
      return keep;
    };
    // Settles a panel whenever what is in view changes.
    lib.watch = function (scope) {
      if (scope.__ctlWatch) return;
      var soon = null;
      var go = function () { soon = null; lib.settle(scope); };
      scope.__ctlWatch = typeof MutationObserver === 'function' ? new MutationObserver(function () {
        if (soon == null) soon = (typeof requestAnimationFrame === 'function' ? requestAnimationFrame : setTimeout)(go);
      }) : true;
      if (scope.__ctlWatch.observe) scope.__ctlWatch.observe(scope, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'open', 'class', 'style'] });
      lib.settle(scope);
    };

    // Nothing moves under the pointer (rule 14): a control drawn after a press
    // ignores a click within SETTLE_MS of that press. Only a person's own
    // presses count; a click the code makes is never held.
    var lastPress = 0;
    document.addEventListener('click', function (e) {
      if (e.isTrusted === false) return;
      var now = Date.now(), t = e.target && e.target.closest ? e.target.closest('button, a, summary') : null;
      if (t && t.__born && lastPress && t.__born >= lastPress && now - lastPress < SETTLE_MS) { e.stopPropagation(); e.preventDefault(); return; }
      lastPress = now;
    }, true);

    // One listener closes any open menu on a press outside it, or Escape.
    document.addEventListener('click', function (e) {
      Array.prototype.forEach.call(document.querySelectorAll('details.ctl-menu[open]'), function (d) { if (!d.contains(e.target)) d.open = false; });
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      Array.prototype.forEach.call(document.querySelectorAll('details.ctl-menu[open]'), function (d) { d.open = false; var s = d.querySelector('summary'); if (s) s.focus(); });
    });
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.PanelControls = lib;
})(typeof globalThis !== 'undefined' ? globalThis : this);
