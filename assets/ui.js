// The hub's shared interface parts (DESIGN-KIT.md). Pages build their
// state, privacy, lists, empty places, confirmations, and results from
// these, so one idea always looks and reads the same, and a new feature
// starts from parts people already know instead of a sentence explaining
// itself. Research: research/notes/design-kit-research.md.
(function (root) {
  var ICONS = '/assets/icons.svg?v=20261022j#';
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function icon(name) {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    var use = document.createElementNS(ns, 'use');
    use.setAttribute('href', ICONS + name);
    svg.appendChild(use);
    return svg;
  }
  var uid = 0;
  function nextId(prefix) { uid += 1; return prefix + '-' + uid; }

  // ---- status: the registry is the only source of status words ---------
  var TONES = { done: 'check-circle', active: 'circle-fill', waiting: 'circle-dashed', off: 'minus-circle', problem: 'warning-circle' };
  var STATUS = {
    cohort: { draft: ['off', 'Draft'], open: ['active', 'Open'], running: ['active', 'Running'], finished: ['done', 'Finished'] },
    session: { planned: ['waiting', 'Planned'], ready: ['active', 'Ready'], live: ['active', 'Live now'], finished: ['done', 'Finished'], own: ['active', 'On your own'] },
    poll: { open: ['active', 'Open'], closed: ['off', 'Closed'], answered: ['done', 'Answered'] },
    date: { undecided: ['waiting', 'Not decided yet'], polling: ['waiting', 'Poll open'] },
    survey: { draft: ['off', 'Draft'], open: ['active', 'Open'], closed: ['off', 'Closed'], answered: ['done', 'Answered'] },
    request: { waiting: ['waiting', 'Waiting'], approved: ['done', 'Approved'], declined: ['off', 'Declined'] },
    credential: { none: ['off', 'Not earned yet'], waiting: ['waiting', 'Waiting to be signed'], signed: ['done', 'Signed'], revoked: ['problem', 'Revoked'] },
    app: { submitted: ['done', 'Submitted'], notyet: ['waiting', 'Not submitted'], hidden: ['off', 'Hidden'] },
    invitation: { notyet: ['off', 'Not joined'], invited: ['waiting', 'Invited'], joined: ['done', 'Joined'], failed: ['problem', 'Failed'] },
    exchange: { open: ['active', 'Open'], closed: ['off', 'Closed'] },
    task: { done: ['done', 'Done'], todo: ['waiting', 'To do'], optional: ['waiting', 'Optional'], blocked: ['off', 'Cannot start yet'] },
    watch: { on: ['active', 'Watching'] },
    connection: { live: ['active', 'Live'], checking: ['waiting', 'Checking'], offline: ['problem', 'Offline'] },
    key: { ready: ['done', 'Ready'], none: ['waiting', 'Not chosen'] },
    work: { ready: ['done', 'Ready'], notyet: ['waiting', 'Not yet'], confirmed: ['done', 'Confirmed'] },
    showing: { open: ['active', 'Open to guests'] },
    right: { held: ['done', 'Held'], none: ['off', 'Not held'] },
    action: { saving: ['waiting', 'Saving'], signing: ['waiting', 'Signing'], failed: ['problem', 'Failed'] },
    feedback: { draft: ['waiting', 'Draft'], shared: ['done', 'Shared'], sent: ['done', 'In their repository'] },
    file: { saving: ['waiting', 'Saving'], saved: ['done', 'Saved to Drive'], unsaved: ['problem', 'Not saved'] },
    announcement: { scheduled: ['waiting', 'Scheduled'], sending: ['waiting', 'Posting'], posted: ['done', 'Posted'], failed: ['problem', 'Not posted'] },
    panel: { session: ['active', 'Session'], tools: ['active', 'Tools'], room: ['active', 'In a room'], closed: ['off', 'Not open'] },
    shown: { asking: ['waiting', 'Asking to show'], stage: ['active', 'On the stage'], tab: ['active', 'In their own tab'], screen: ['active', 'Their screen'] }
  };
  // name: a thing's own name in place of the word (a breakout room's), with
  // the registry's word kept as its tooltip.
  function status(thing, state, name) {
    var s = STATUS[thing] && STATUS[thing][state];
    if (!s) throw new Error('No status ' + thing + '.' + state + ' in DESIGN-KIT.md');
    var span = el('span', 'ui-status ui-status-' + s[0]);
    span.appendChild(icon(TONES[s[0]]));
    span.appendChild(el('span', null, name || s[1]));
    if (name) span.title = s[1];
    return span;
  }

  // ---- visibility: who can see this, the same words everywhere ---------
  var AUDIENCES = {
    device: ['device-mobile', 'On this device', 'It is kept in this browser and never sent anywhere.'],
    me: ['lock-simple', 'Only you', 'No one else, including your leaders.'],
    teachers: ['user', 'You and your leaders', 'You and the leaders of this cohort.'],
    staff: ['user', 'Only leaders', 'The leaders of this cohort, and no one in it.'],
    unnamed: ['user', 'Leaders, without your name', 'The leaders of this cohort see them once three people have answered, never with your name.'],
    unnamedNow: ['user', 'Leaders, without your name', 'The leaders of this cohort see them as they come in, never with your name.'],
    approvers: ['user', 'You and approvers', 'You and the people who decide requests to lead.'],
    them: ['user', 'Them and leaders', 'The person it is written to, and this cohort’s leaders.'],
    cohort: ['users', 'Your cohort', 'The people in this cohort and its leaders.'],
    members: ['users-three', 'Human Shaped members', 'People in a cohort, now or before, and leaders.'],
    editors: ['lock-simple', 'Only editors', 'You and the people you share this file with to edit. It never reaches the main stage.'],
    link: ['link', 'Anyone with the link', 'Anyone you give the address to, signed in or not.'],
    public: ['globe-simple', 'Everyone', 'Anyone on the web.']
  };
  function visibility(audience, what) {
    var a = AUDIENCES[audience];
    if (!a) throw new Error('No audience ' + audience + ' in DESIGN-KIT.md');
    var wrap = el('span', 'ui-visibility');
    if (what) wrap.appendChild(el('span', 'ui-visibility-what', what));
    var id = nextId('aud');
    var b = el('button', 'ui-visibility-button');
    b.type = 'button';
    b.appendChild(icon(a[0]));
    b.appendChild(el('span', null, a[1]));
    var pop = el('span', 'ui-popover', a[2]);
    pop.id = id;
    if ('popover' in HTMLElement.prototype) {
      pop.setAttribute('popover', '');
      b.setAttribute('popovertarget', id);
      // Opened beside its marker, inside the window.
      pop.addEventListener('toggle', function (e) {
        if (e.newState !== 'open') return;
        var r = b.getBoundingClientRect(), w = pop.offsetWidth;
        pop.style.top = Math.round(r.bottom + 6) + 'px';
        pop.style.left = Math.round(Math.max(8, Math.min(r.left, window.innerWidth - w - 8))) + 'px';
      });
    } else {
      pop.hidden = true;
      b.addEventListener('click', function () { pop.hidden = !pop.hidden; });
    }
    b.setAttribute('aria-describedby', id);
    wrap.appendChild(b);
    wrap.appendChild(pop);
    return wrap;
  }

  // ---- facts, counts, tags ----------------------------------------------
  function facts(pairs) {
    var dl = el('dl', 'ui-facts');
    pairs.forEach(function (p) {
      if (p == null || p[1] == null || p[1] === '') return;
      var d = el('div');
      d.appendChild(el('dt', null, p[0]));
      var dd = el('dd');
      if (p[1] instanceof Node) dd.appendChild(p[1]); else dd.textContent = p[1];
      d.appendChild(dd);
      dl.appendChild(d);
    });
    return dl;
  }
  // A number of things waiting, beside its noun; nothing at all for zero.
  function count(n, noun) {
    if (!n) return document.createTextNode('');
    var s = el('span', 'ui-count', n > 999 ? '999+' : String(n));
    s.setAttribute('aria-label', n + ' ' + (noun || 'waiting'));
    return s;
  }
  // A kind or a role, never a state: the week's move (Write, Play,
  // Publish), what a share is, a role (Teacher, Mentor).
  function tag(word) { return el('span', 'ui-tag', word); }

  // ---- rows, empty places, disclosures, buttons --------------------------
  function row(o) {
    var li = el('li', 'ui-row');
    var main = el('div', 'ui-row-main');
    var title = o.href ? el('a', 'ui-row-title', o.title) : el('span', 'ui-row-title', o.title);
    if (o.href) title.href = o.href;
    main.appendChild(title);
    if (o.meta) main.appendChild(el('span', 'ui-row-meta', o.meta));
    if (o.detail) main.appendChild(o.detail);
    li.appendChild(main);
    var side = el('div', 'ui-row-side');
    [o.status, o.visibility].concat(o.actions || []).forEach(function (x) { if (x) side.appendChild(x); });
    li.appendChild(side);
    return li;
  }
  // A field's label with who will see the answer, as a marker beside it
  // (DESIGN-KIT.md, Field): the label at the start, the marker at the end.
  function fieldHead(label, audience, forId) {
    var head = el('div', 'ui-field-head');
    var l = el('label', null, label);
    if (forId) l.setAttribute('for', forId);
    head.appendChild(l);
    if (audience) head.appendChild(visibility(audience));
    return head;
  }
  function rows() { return el('ul', 'ui-rows'); }
  function empty(text, action) {
    var d = el('div', 'ui-empty');
    d.appendChild(el('p', null, text));
    if (action) d.appendChild(action);
    return d;
  }
  function disclosure(summary, content) {
    var d = el('details', 'ui-disclosure');
    d.appendChild(el('summary', null, summary));
    if (content instanceof Node) d.appendChild(content); else d.appendChild(el('p', null, content));
    return d;
  }
  function button(label, cls, onClick) {
    var b = el('button', cls || 'btn-secondary', label);
    b.type = 'button';
    if (onClick) b.addEventListener('click', onClick);
    return b;
  }
  function link(label, href, cls) {
    var a = el('a', cls || 'btn-secondary', label);
    a.href = href;
    return a;
  }

  // A link that opens a new tab says so (DESIGN-KIT.md).
  function external(a) {
    a.target = '_blank'; a.rel = 'noopener';
    var i = icon('arrow-square-out'); i.classList.add('ext-icon');
    a.appendChild(i);
    a.appendChild(el('span', 'visually-hidden', ' (opens in a new tab)'));
    return a;
  }

  // A menu or a radio group is one tab stop, and the arrow keys, Home, and
  // End move within it, as screen readers say they do.
  function roving(group) {
    function items() {
      return Array.prototype.filter.call(group.querySelectorAll('[role="menuitem"], [role="radio"]'), function (x) { return !x.disabled; });
    }
    function stop(on, list) { list.forEach(function (x) { x.setAttribute('tabindex', x === on ? '0' : '-1'); }); }
    var list = items();
    if (list.length) stop(list.filter(function (x) { return x.getAttribute('aria-checked') === 'true'; })[0] || list[0], list);
    group.addEventListener('keydown', function (e) {
      var by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (!by && e.key !== 'Home' && e.key !== 'End') return;
      var now = items(), at = now.indexOf(e.target);
      if (at < 0) return;
      e.preventDefault();
      var next = now[e.key === 'Home' ? 0 : e.key === 'End' ? now.length - 1 : (at + by + now.length) % now.length];
      stop(next, now);
      next.focus();
    });
    return group;
  }

  // What a copy button did is said beside it; its label stays (DESIGN-KIT.md,
  // Inline status).
  function copied(button, text, tone) {
    var line = button.nextElementSibling;
    if (!line || !line.classList.contains('ui-copied')) {
      line = el('span', 'ui-inline-status ui-copied'); line.setAttribute('role', 'status');
      button.parentNode.insertBefore(line, button.nextSibling);
    }
    // The line must be on the page before its words for them to be spoken.
    setTimeout(function () { say(line, text || 'Link copied', tone); }, 50);
    return line;
  }

  // ---- edit rows: a list a leader types, one row per thing -------------
  // UI.editRows(mount, { fields: [{ key, label, long, max, type }], rows,
  // add: 'Add a reading', most: 60 }) draws each row's fields with Move up
  // and Remove, and an add button below; .get() returns the typed rows,
  // each keeping any keys it came with (an id) that it has no field for.
  function editRows(mount, o) {
    var list = el('ol', 'ui-edit-rows'), data = [], most = o.most || 60;
    var add = button(o.add || 'Add', 'btn-secondary small');
    mount.replaceChildren(list, add);
    function draw(focusAt) {
      list.replaceChildren();
      data.forEach(function (r, i) {
        var li = el('li', 'ui-edit-row'), box = el('div', 'ui-edit-fields');
        o.fields.forEach(function (f, n) {
          var lab = el('label', f.long ? 'is-long' : null), inp = el(f.long ? 'textarea' : 'input');
          lab.appendChild(el('span', 'ui-edit-label', f.label));
          if (f.long) inp.rows = 2; else inp.type = f.type || 'text';
          if (f.max) inp.maxLength = f.max;
          if (f.placeholder) inp.placeholder = f.placeholder;
          inp.value = r[f.key] == null ? '' : r[f.key];
          inp.addEventListener('input', function () { r[f.key] = inp.value; });
          lab.appendChild(inp);
          box.appendChild(lab);
          if (focusAt === i && n === 0) setTimeout(function () { inp.focus(); });
        });
        li.appendChild(box);
        var side = el('div', 'ui-edit-side');
        var up = button('', 'ui-edit-button', function () { data.splice(i - 1, 0, data.splice(i, 1)[0]); draw(); });
        up.appendChild(icon('arrow-up')); up.setAttribute('aria-label', 'Move up'); up.title = 'Move up'; up.disabled = i === 0;
        var rm = button('', 'ui-edit-button', function () { data.splice(i, 1); draw(); add.disabled = data.length >= most; });
        rm.appendChild(icon('trash')); rm.setAttribute('aria-label', 'Remove'); rm.title = 'Remove';
        side.appendChild(up); side.appendChild(rm);
        li.appendChild(side);
        list.appendChild(li);
      });
      list.hidden = !data.length;
    }
    add.addEventListener('click', function () {
      if (data.length >= most) return;
      data.push({}); draw(data.length - 1); add.disabled = data.length >= most;
    });
    function set(rows) { data = (rows || []).map(function (r) { return Object.assign({}, r); }); draw(); add.disabled = data.length >= most; }
    set(o.rows);
    return { get: function () { return data.map(function (r) { return Object.assign({}, r); }); }, set: set };
  }

  // ---- results: beside the control, kept until the next action ----------
  function say(target, text, tone) {
    if (!target) return;
    target.textContent = text || '';
    target.classList.toggle('ui-say-problem', tone === 'problem');
  }

  // ---- a failure in plain words, never the database's (DESIGN-KIT.md) ----
  function problem(e) {
    var m = String((e && e.message != null ? e.message : e) || ''), code = String((e && e.code) || '');
    if (code === '57014' || /timeout|timed out|abort/i.test(m)) return 'Human Shaped took too long to answer';
    if (/failed to fetch|networkerror|load failed|network request|offline/i.test(m)) return 'You appear to be offline';
    if (code === '42501' || /row-level security|permission denied/i.test(m)) return 'You do not have permission to do that';
    // P0001 is a sentence one of our own database functions wrote for people.
    if (code !== 'P0001' && (/^([0-9A-Z]{5}|PGRST\d+)$/.test(code) || /violates|constraint|relation|column|syntax|schema cache|jwt/i.test(m))) return 'Try again in a moment';
    return m.replace(/\.\s*$/, '') || 'Try again in a moment';
  }

  // ---- a field's error: under the field, said with it, gone on typing ----
  function fieldError(input, text) {
    var doc = input.ownerDocument || document;
    var id = 'error-' + (input.id || input.name || input.getAttribute('data-field') || 'field');
    var old = doc.getElementById(id);
    if (old) old.remove();
    var p = el('p', 'ui-field-error', text);
    p.id = id;
    var box = input.closest('label') || input;
    // Any choice in a group answers it, not only the first one.
    var heard = input;
    if (input.type === 'radio' || input.type === 'checkbox') heard = box = input.closest('fieldset') || box;
    box.after(p);
    // A second error on the same field keeps the hint's id and not its own.
    var before = (input.getAttribute('aria-describedby') || '').split(' ').filter(function (x) { return x && x !== id; }).join(' ');
    input.setAttribute('aria-invalid', 'true');
    input.setAttribute('aria-describedby', (before ? before + ' ' : '') + id);
    input.scrollIntoView({ block: 'center' });
    input.focus({ preventScroll: true });
    function clear() {
      p.remove();
      input.removeAttribute('aria-invalid');
      if (before) input.setAttribute('aria-describedby', before); else input.removeAttribute('aria-describedby');
      heard.removeEventListener('input', clear);
      heard.removeEventListener('change', clear);
    }
    heard.addEventListener('input', clear);
    heard.addEventListener('change', clear);
  }

  // ---- confirm: a native dialog before something hard to undo -----------
  // UI.confirm({ title: 'Delete this poll?', body: 'Its answers go too.',
  // action: 'Delete poll' }) resolves true or false. Focus starts on
  // Cancel; Esc cancels; focus goes back where it was.
  var dlg = null;
  function confirm(o) {
    if (!dlg) {
      dlg = el('dialog', 'ui-dialog');
      dlg.setAttribute('aria-labelledby', 'ui-dialog-title');
      dlg.setAttribute('aria-describedby', 'ui-dialog-body');
      var form = el('form');
      form.method = 'dialog';
      var h = el('h2', null); h.id = 'ui-dialog-title';
      var p = el('p', null); p.id = 'ui-dialog-body';
      var acts = el('div', 'actions');
      var cancel = el('button', 'btn-secondary', 'Cancel'); cancel.value = 'cancel';
      var ok = el('button', 'btn-danger final', ''); ok.value = 'go';
      acts.appendChild(cancel); acts.appendChild(ok);
      form.appendChild(h); form.appendChild(p); form.appendChild(acts);
      dlg.appendChild(form);
      document.body.appendChild(dlg);
    }
    var back = document.activeElement;
    dlg.querySelector('#ui-dialog-title').textContent = o.title;
    var body = dlg.querySelector('#ui-dialog-body');
    body.textContent = o.body || '';
    body.hidden = !o.body;
    var go = dlg.querySelector('button[value="go"]');
    go.textContent = o.action;
    // The other choice can be named when it is not simply going back.
    dlg.querySelector('button[value="cancel"]').textContent = o.cancel || 'Cancel';
    go.className = o.danger === false ? 'btn-primary' : 'btn-danger final';
    dlg.returnValue = '';
    return new Promise(function (resolve) {
      dlg.addEventListener('close', function done() {
        dlg.removeEventListener('close', done);
        if (back && back.focus) back.focus();
        resolve(dlg.returnValue === 'go');
      });
      dlg.showModal();
      dlg.querySelector('button[value="cancel"]').focus();
    });
  }
  // A button that confirms before it runs: { title, body, action, run }.
  function confirmStep(btn, o) {
    btn.addEventListener('click', function () {
      confirm({ title: o.title, body: o.body, action: o.action, danger: o.danger }).then(function (ok) { if (ok) o.run(); });
    });
  }

  // ---- page gates: a whole page closed or empty --------------------------
  var GATES = {
    'signed-out': ['Sign in to open this', ['Sign in', '/account/', 'btn-primary']],
    'not-member': ['Only people in this cohort can open this', ['Go to your home', '/', 'btn-secondary']],
    'not-teacher': ['Only leaders can open this', ['Ask to lead', '/teach/', 'btn-secondary']],
    'not-admin': ['Only admins can open this', ['Go to your home', '/', 'btn-secondary']],
    missing: ['Nothing is at this address', ['Go to your home', '/', 'btn-secondary']],
    error: ['This could not load', null]
  };
  function returnHere(a) {
    function set() {
      var l = root.location;
      if (!l || !l.pathname || l.pathname === '/' || l.pathname === '/account/') return;
      a.href = '/account/?next=' + encodeURIComponent(l.pathname + (l.search || '') + (l.hash || ''));
    }
    set();
    a.addEventListener('click', set);
  }
  function gate(container, kind, o) {
    o = o || {};
    var g = GATES[kind];
    if (!g) throw new Error('No page gate ' + kind);
    container.replaceChildren();
    var box = el('div', 'ui-gate');
    box.appendChild(el('p', 'ui-gate-line', g[0]));
    var acts = el('div', 'actions');
    if (g[1]) acts.appendChild(link(g[1][0], g[1][1], g[1][2]));
    // Signing in brings the person back to the page they opened.
    if (kind === 'signed-out') returnHere(acts.firstChild);
    if (kind === 'error' && o.retry) acts.appendChild(button('Try again', 'btn-secondary', o.retry));
    if (acts.children.length) box.appendChild(acts);
    if (o.error) box.appendChild(disclosure('Error details', String(o.error)));
    container.appendChild(box);
  }

  // ---- loading: nothing for a second, then the shape of what is coming --
  function skeleton(container, what) {
    container.replaceChildren();
    var s = el('div', 'ui-skeleton');
    s.setAttribute('aria-busy', 'true');
    var st = el('span', 'visually-hidden', 'Loading' + (what ? ' ' + what : ''));
    st.setAttribute('role', 'status');
    s.appendChild(st);
    for (var i = 0; i < 3; i++) s.appendChild(el('i'));
    container.appendChild(s);
  }

  // ---- tabs: sections of one thing, each with its own address -----------
  // items: [{ key, label, count }] for panels here ([data-tab=key] under
  // panelsRoot), or { key, label, href } for another page in the row.
  // Items that do not fit fold into "More". Returns { go, current, link }.
  function tabs(mount, items, panelsRoot, opts) {
    opts = opts || {};
    var nav = el('nav', 'area-nav ui-tabs');
    nav.setAttribute('aria-label', opts.label || 'Sections');
    var ul = el('ul'), links = {}, lis = [];
    // The first of this page's own sections is its default; items with an
    // href are sections of the same thing on another page.
    var first = (items.filter(function (it) { return !it.href; })[0] || items[0]).key;
    items.forEach(function (it) {
      var li = el('li'), a = el('a', null, it.label);
      if (it.href) {
        a.href = it.href;
      } else {
        var u = new URL(location.href);
        u.searchParams.delete('t');
        if (it.key !== first) u.searchParams.set('t', it.key);
        a.href = u.pathname + u.search;
        if (it.count) { a.appendChild(document.createTextNode(' ')); a.appendChild(count(it.count, 'waiting')); }
        a.addEventListener('click', function (e) {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
          e.preventDefault();
          go(it.key, true);
        });
        links[it.key] = a;
      }
      li.appendChild(a); ul.appendChild(li); lis.push(li);
    });
    var more = el('li', 'ui-tabs-more');
    var moreBtn = el('button', 'ui-tabs-more-button', 'More');
    moreBtn.type = 'button';
    moreBtn.setAttribute('aria-expanded', 'false');
    var moreList = el('ul', 'ui-tabs-more-list');
    moreList.hidden = true;
    moreBtn.addEventListener('click', function () {
      moreList.hidden = !moreList.hidden;
      moreBtn.setAttribute('aria-expanded', String(!moreList.hidden));
    });
    function closeMore() { moreList.hidden = true; moreBtn.setAttribute('aria-expanded', 'false'); }
    document.addEventListener('click', function (e) { if (!more.contains(e.target)) closeMore(); });
    more.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !moreList.hidden) { closeMore(); moreBtn.focus(); } });
    more.addEventListener('focusout', function (e) { if (e.relatedTarget && !more.contains(e.relatedTarget)) closeMore(); });
    more.appendChild(moreBtn); more.appendChild(moreList);
    ul.appendChild(more);
    nav.appendChild(ul);
    mount.replaceChildren(nav);
    function fit() {
      lis.forEach(function (li) { ul.insertBefore(li, more); });
      more.hidden = true;
      var avail = nav.clientWidth;
      if (!avail || ul.scrollWidth <= avail + 1) return;
      more.hidden = false;
      for (var i = lis.length - 1; i > 0 && ul.scrollWidth > avail + 1; i--) {
        if (lis[i].querySelector('[aria-current]')) continue;
        moreList.insertBefore(lis[i], moreList.firstChild);
      }
    }
    var now = null;
    function go(key, push) {
      if (!links[key]) key = first;
      now = key;
      Object.keys(links).forEach(function (k) {
        if (k === key) links[k].setAttribute('aria-current', 'page'); else links[k].removeAttribute('aria-current');
      });
      if (panelsRoot) panelsRoot.querySelectorAll('[data-tab]').forEach(function (p) { p.hidden = p.getAttribute('data-tab') !== key; });
      if (push) history.pushState({ t: key }, '', links[key].getAttribute('href'));
      moreList.hidden = true;
      fit();
      if (opts.onChange) opts.onChange(key);
    }
    window.addEventListener('popstate', function () { go(new URLSearchParams(location.search).get('t') || first, false); });
    window.addEventListener('resize', fit);
    go(new URLSearchParams(location.search).get('t') || first, false);
    return { go: function (k) { go(k, true); }, current: function () { return now; }, link: function (k) { return links[k] && links[k].getAttribute('href'); } };
  }

  // Static pages mark where a part goes, and ui.js draws it, so markup and
  // script make the same thing: <span data-vis="cohort"></span>,
  // <span data-vis="link" data-vis-what="Video file"></span>,
  // <span data-status="exchange.closed"></span>.
  function hydrate(scope) {
    (scope || document).querySelectorAll('[data-vis]').forEach(function (n) {
      n.replaceWith(visibility(n.getAttribute('data-vis'), n.getAttribute('data-vis-what')));
    });
    (scope || document).querySelectorAll('[data-gate]').forEach(function (n) {
      gate(n, n.getAttribute('data-gate'));
      n.removeAttribute('data-gate');
    });
    // A marker the kit does not know is left alone, so one bad attribute
    // never stops a page (October 23, 2026: the poll page's own
    // data-status hook threw here and took the page down with it).
    (scope || document).querySelectorAll('[data-status]').forEach(function (n) {
      var k = String(n.getAttribute('data-status') || '').split('.');
      if (!STATUS[k[0]] || !STATUS[k[0]][k[1]]) { if (window.console) console.warn('Unknown status marker', k.join('.')); return; }
      n.replaceWith(status(k[0], k[1]));
    });
  }

  root.UI = {
    el: el, icon: icon, status: status, visibility: visibility, facts: facts, count: count, tag: tag,
    fieldHead: fieldHead, external: external, roving: roving, copied: copied, row: row, rows: rows, editRows: editRows, empty: empty, disclosure: disclosure, button: button, link: link,
    say: say, problem: problem, fieldError: fieldError, confirm: confirm, confirmStep: confirmStep, gate: gate, skeleton: skeleton, tabs: tabs, hydrate: hydrate,
    STATUS: STATUS, AUDIENCES: AUDIENCES, GATES: GATES
  };
  // Defined before the page is filled in, so the kit is there for every
  // script even if filling in fails.
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { hydrate(); });
    else hydrate();
  }
})(typeof window !== 'undefined' ? window : this);
