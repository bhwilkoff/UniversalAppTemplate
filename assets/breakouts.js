// Breakouts, in the leader's panel. Meet cannot move anyone, so a room is its
// own call: Launch lends the cohort rooms and tells every panel to go, each
// person presses one button and opens the add-on in their room, and Call
// everyone back tells those panels to return. The leader stays in the main call
// and sees it all here. Breakouts.start({ db, mount, cohort, session, people,
// groups(), allGroups(), presence(), signals, reload(), sessionName(id),
// roomPlaces() }) returns { draw() }.
(function () {
  var L = window.BreakoutsLib;
  if (!L) return;
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  // Controls come from PanelControls (ADDON-DESIGN.md, "Controls in the panel").
  var PC = window.PanelControls;
  function button(label, v, fn, extra) { return PC.b(label, v, fn, extra); }
  // Call everyone back and the rooms' time, in one row under the heading.
  // At thirty seconds the button's place becomes words of the same width, so
  // what sits beside it stays put, and Call everyone back now comes on a line
  // of its own under the countdown, never where the pressed button was
  // (ADDON-DESIGN.md, Controls in the panel, rule 14; final real-call
  // recheck, December 4, 2026). -> [the row, the line for now or null]
  function callBackRows(leftMs, onCall, extras) {
    var acts = el('div', 'actions breakouts-acts'), soon = leftMs <= 31000, now = null;
    var words = el('p', 'small breakouts-slot', 'Everyone comes back at zero');
    acts.appendChild(soon ? words : button('Call everyone back', 'tonal breakouts-slot', onCall));
    (extras || []).forEach(function (n) { if (n) acts.appendChild(n); });
    if (soon) { now = el('div', 'actions breakouts-now'); now.appendChild(button('Call everyone back now', 'tonal', onCall)); }
    return [acts, now];
  }

  // One room in the leader's running list, drawn the same for a cohort's
  // rooms and an open room's (ADDON-DESIGN.md, breakouts rules 10 to 17).
  // r: { name, prompt, line, names, notes: [{ kind, text }], back: [name],
  // work, recording: { text, on }, activity: { text, quiet, quietText },
  // help: { who, going, go, done }, visit: url }. A room that asks carries
  // Go to the room and Done on its own line, in place of Visit (rule 17).
  function roomRow(r) {
    var li = el('li');
    var head = li.appendChild(el('span', 'breakouts-room-name', r.name));
    if (r.unread) head.appendChild(el('span', 'room-post-unread', r.unread));
    if (r.prompt) li.appendChild(el('span', 'small breakouts-prompt', r.prompt));
    // What the room was sent last (Sending content into the rooms, rule 5).
    var RS = window.RoomSendsLib, sent = r.sent && RS ? RS.leaderLine(r.sent) : '';
    if (sent) { var sl = li.appendChild(el('span', 'small breakouts-sent')); sl.appendChild(PC.icon(RS.ICONS[r.sent.kind])); sl.appendChild(document.createTextNode(sent)); }
    if (r.line) li.appendChild(el('span', 'small', r.line));
    if (r.names) li.appendChild(el('span', 'small breakouts-names', r.names));
    (r.notes || []).forEach(function (n) { li.appendChild(el('span', 'small breakouts-presence-note is-' + n.kind, n.text)); });
    if (r.back && r.back.length) li.appendChild(el('span', 'small breakouts-back', 'Back in the main call: ' + r.back.join(', ')));
    if (r.work) li.appendChild(el('span', 'small', r.work));
    if (r.recording) li.appendChild(el('span', 'small breakouts-recording' + (r.recording.on ? ' is-on' : ''), r.recording.text));
    if (r.activity) {
      if (r.activity.text) li.appendChild(el('span', 'small breakouts-activity', r.activity.text));
      if (r.activity.quiet) { li.classList.add('is-quiet'); li.appendChild(el('strong', 'small breakouts-quiet', r.activity.quietText)); }
    }
    // A help request is a row like every other post (B3): its icon, the
    // room, who asked, and how long ago, with Go to the room and Done.
    var helpGo = false;
    if (r.help) {
      li.classList.add('is-asking');
      var acts = [];
      if (r.help.go && r.visit && (/[?&](in|from)=zoom(&|$)/.test(location.search) || (window.HSZoomSide && window.HSZoomSide.active))) acts.push(el('span', 'small', 'Join it from Zoom’s Breakout rooms.'));
      else if (r.help.go && r.visit) {
        var g = PC.a('tonal small breakouts-go', 'Go to the room', { aria: 'Go to ' + r.name }); g.href = r.visit; g.target = '_blank'; g.rel = 'noopener';
        g.addEventListener('click', r.help.go); acts.push(g); helpGo = true;
      }
      if (r.help.done) acts.push(PC.b('Done', 'text small', r.help.done));
      var hr = postRow({ icon: 'hand-waving', title: r.name, who: r.help.who, ago: r.help.ago || '', words: 'Asks you to come' }, acts, 'div');
      hr.classList.add('breakouts-help', 'is-wide');
      if (r.help.going) hr.querySelector('.ctl-row-text').appendChild(el('span', 'small breakouts-going', r.help.going));
      li.appendChild(hr);
    }
    // Ask for more time (The rooms, rule 16): Add 5 minutes gives this room
    // its own clock; a room on its own clock says until when.
    if (r.more) {
      var mr = postRow({ icon: 'timer', title: r.name, who: r.more.who, ago: r.more.ago || '', words: 'Asks for more time' },
        [PC.b('Add 5 minutes', 'tonal small', r.more.add), PC.b('Not now', 'text small', r.more.later)], 'div');
      mr.classList.add('breakouts-more', 'is-wide');
      li.appendChild(mr);
    }
    if (r.own) li.appendChild(el('span', 'small breakouts-own', r.own));
    if (r.posts && r.posts.length) li.appendChild(threadBox(r));
    // In a Zoom meeting the host visits a room from Zoom's own Breakout Rooms
    // (ADDON-DESIGN.md, "In Zoom", rule 10); there is no call to link.
    if (r.visit && !helpGo && /[?&](in|from)=zoom(&|$)/.test(location.search)) li.appendChild(el('span', 'small', 'Visit from Zoom’s Breakout Rooms'));
    else if (r.visit && !helpGo) { var v = PC.a('tonal small breakouts-visit', 'Visit', { aria: 'Visit ' + r.name }); v.href = r.visit; v.target = '_blank'; v.rel = 'noopener'; li.appendChild(v); }
    return li;
  }

  // One post as a row (B3): the kind's icon, the room's name, who sent it and
  // how long ago, the question it answers in small type, the words, and a
  // website as a card. p: a RoomPostsLib.rows() row; acts: its action.
  function postRow(p, acts, tag) {
    var row = PC.row({ tag: tag || 'li', icon: p.icon, title: p.title, sub: [p.who, p.ago].filter(Boolean).join(' · '), actions: acts || [], cls: 'room-post is-' + (p.kind || 'help') + (p.kind === 'answer' ? ' is-wide' : '') });
    var text = row.querySelector('.ctl-row-text');
    if (p.question) text.appendChild(el('span', 'small room-post-q', p.question));
    if (p.words) text.appendChild(el('span', 'room-post-words', p.words));
    if (p.site) {
      var card = el('a', 'room-post-site'); card.href = p.site.url; card.target = '_blank'; card.rel = 'noopener';
      card.appendChild(PC.icon('globe-simple')); card.appendChild(el('span', null, p.site.host));
      text.appendChild(card);
    }
    return row;
  }

  // A room's thread in its section (B3, B4): newest first, the three newest
  // in view and the rest under Earlier messages, and one reply field, which
  // Reply on a message opens. r: { name, posts: rows, reply(body) ->
  // Promise<error or null>, stage(row), replying, onReplying(on), onRead() }.
  function threadBox(r) {
    var box = el('div', 'room-thread');
    var list = el('ul', 'room-posts'), more = null;
    var form = null, input = null;
    function openReply() {
      if (r.onReplying) r.onReplying(true);
      if (r.onRead) r.onRead();
      if (form) { form.hidden = false; input.focus(); }
    }
    function actFor(p) {
      if (p.action === 'stage' && r.stage) return [PC.b('Show on the stage', 'text small', function () { r.stage(p); })];
      if (p.action === 'reply' && r.reply) return [PC.b('Reply', 'text small', openReply, { aria: 'Reply to ' + r.name })];
      return [];
    }
    (r.posts || []).forEach(function (p, i) {
      var row = postRow(p, actFor(p));
      if (i < 3) { list.appendChild(row); return; }
      if (!more) { more = PC.disclosure({ title: 'Earlier messages', icon: 'chat-circle-text', cls: 'room-posts-more' }); more.appendChild(el('ul', 'room-posts')); }
      more.lastChild.appendChild(row);
    });
    if (list.childElementCount) box.appendChild(list);
    if (more) { more.addEventListener('toggle', function () { if (more.open && r.onRead) r.onRead(); }); box.appendChild(more); }
    if (r.reply) {
      form = el('form', 'cohort-form room-reply');
      var lab = el('label', 'visually-hidden', 'Reply to ' + r.name);
      input = el('input'); input.type = 'text'; input.maxLength = 200; input.setAttribute('aria-label', 'Reply to ' + r.name);
      var said = el('span', 'ui-inline-status'); said.setAttribute('role', 'status');
      var go = PC.submit('Send', 'icon room-reply-go', { icon: 'paper-plane-right', aria: 'Send to ' + r.name });
      form.appendChild(lab); form.appendChild(input); form.appendChild(go); form.appendChild(said);
      form.hidden = !r.replying;
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var RP = window.RoomPostsLib, m = RP ? RP.message(input.value) : { body: String(input.value || '').trim() };
        if (m.error) { said.textContent = m.error; return; }
        go.disabled = true;
        Promise.resolve(r.reply(m.body)).then(function (err) {
          go.disabled = false;
          said.textContent = err ? 'Not sent: ' + err : '';
          if (!err) { input.value = ''; if (r.onReplying) r.onReplying(false); if (r.onRead) r.onRead(); }
        });
      });
      box.appendChild(form);
    }
    return box;
  }

  // A message every room's panel shows while the rooms run, or one room's
  // alone (K1 row 16). o: { rooms: [{ id, name }], all: body, each: { id:
  // body }, send(body, to, said) -> Promise<ok>, sent() }
  function noteForm(o) {
    var f = el('form', 'cohort-form breakouts-note');
    var lab = el('label', null, 'Message');
    var inp = el('input'); inp.type = 'text'; inp.maxLength = 200;
    lab.appendChild(inp); f.appendChild(lab);
    var open = o.rooms || [];
    var to = el('select'); to.setAttribute('aria-label', 'Send to');
    to.appendChild(new Option('Every room', ''));
    open.forEach(function (g) { to.appendChild(new Option(g.name, g.id)); });
    var acts = el('div', 'actions breakouts-note-send'), said = el('span', 'ui-inline-status'); said.setAttribute('role', 'status');
    var go = PC.submit('Send the message', 'icon breakouts-note-go', { icon: 'paper-plane-right' });
    if (open.length) acts.appendChild(to);
    acts.appendChild(go); acts.appendChild(said); f.appendChild(acts);
    if (o.all) f.appendChild(el('p', 'small', 'Every room sees: \u201c' + o.all + '\u201d'));
    open.forEach(function (g) {
      var n = o.each && o.each[g.id];
      if (n) f.appendChild(el('p', 'small', g.name + ' sees: \u201c' + n + '\u201d'));
    });
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var body = String(inp.value || '').replace(/\s+/g, ' ').trim();
      if (!body) { said.textContent = 'Write the message first.'; return; }
      if (body.length > 200) { said.textContent = 'At most 200 characters.'; return; }
      go.disabled = true;
      Promise.resolve(o.send(body, to.value || null, said)).then(function (ok) { go.disabled = false; if (ok) { inp.value = ''; if (o.sent) o.sent(); } });
    });
    return f;
  }

  // Send to breakouts (ADDON-DESIGN.md, Sending content into the rooms, B5):
  // the kind, the content, and where it goes, the same in a cohort's panel and
  // a Drive session's. o: {
  //   rooms: [{ id, name }] (none at launch: it goes to every room),
  //   state: kept across redraws, sources: { question, board, workbook,
  //   slide }: each [{ label, pick, group }], writeQuestion() -> { el,
  //   read() -> Promise<pick or { error }> } or null, checkSite(url) ->
  //   Promise<{ ok, url, text }>, what(kind, pick) -> what or { error },
  //   send(what, to) -> Promise<error or null>, label (the button at launch) }
  function sendForm(o) {
    var RS = window.RoomSendsLib, st = o.state;
    if (!RS) return null;
    if (RS.KINDS.indexOf(st.kind) < 0) st.kind = 'question';
    var d = PC.disclosure({ title: o.title || 'Send to breakouts', icon: 'paper-plane-right', cls: 'breakouts-send', open: !!st.open });
    d.addEventListener('toggle', function () { st.open = d.open; });
    var inner = el('div', 'breakouts-send-inner');
    d.appendChild(inner);
    function list(kind) { return (o.sources && o.sources[kind]) || []; }
    function radios(label, items, cur, onPick) {
      var g = el('div', 'breakouts-send-pick'); g.setAttribute('role', 'radiogroup'); g.setAttribute('aria-label', label);
      items.forEach(function (it) { g.appendChild(PC.radio({ label: it.label, icon: it.icon, checked: cur === it.key, onClick: function () { onPick(it.key); } })); });
      return g;
    }
    function build() {
      inner.replaceChildren();
      inner.appendChild(PC.segmented({ label: 'What to send', items: RS.KINDS.map(function (k) {
        return { label: RS.NAMES[k], icon: RS.ICONS[k], pressed: st.kind === k, onClick: function () { st.kind = k; st.pick = null; build(); } };
      }) }));
      var f = el('form', 'cohort-form breakouts-send-form'), body = el('div', 'breakouts-send-body');
      f.appendChild(body);
      var said = el('span', 'ui-inline-status'); said.setAttribute('role', 'status'); said.textContent = st.said || '';
      var k = st.kind, items = list(k), go = null;
      if (k === 'question') {
        var qs = items.map(function (x, i) { return { key: i, label: x.label, icon: RS.ICONS.question }; });
        if (o.writeQuestion) qs.push({ key: 'new', label: 'Write a question', icon: 'pencil-simple' });
        if (st.pick == null) st.pick = qs.length ? qs[0].key : null;
        body.appendChild(radios('Which question', qs, st.pick, function (v) { st.pick = v; build(); }));
        if (st.pick === 'new' && o.writeQuestion) { st.qf = st.qf || o.writeQuestion(); if (st.qf) body.appendChild(st.qf.el); }
        body.appendChild(radios('Who answers in each room', [{ key: 'each', label: 'Each person answers', icon: 'user' }, { key: 'room', label: 'The room answers as one', icon: 'users-three' }],
          st.by === 'room' ? 'room' : 'each', function (v) { st.by = v; build(); }));
      } else if (k === 'board' || k === 'workbook') {
        if (!items.length && k === 'workbook') body.appendChild(el('p', 'small', 'This session has no workbooks.'));
        if (st.pick == null && items.length) st.pick = 0;
        if (items.length) body.appendChild(radios(k === 'board' ? 'How the board starts' : 'Which workbook', items.map(function (x, i) { return { key: i, label: x.label, icon: RS.ICONS[k] }; }), st.pick, function (v) { st.pick = v; build(); }));
      } else if (k === 'slide') {
        if (!items.length) body.appendChild(el('p', 'small', 'This session has no slides.'));
        else {
          var sel = el('select'); sel.setAttribute('aria-label', 'Which slide');
          var groups = {};
          items.forEach(function (x, i) {
            var parent = sel;
            if (x.group) { parent = groups[x.group] || (groups[x.group] = sel.appendChild(el('optgroup'))); parent.label = x.group; }
            parent.appendChild(new Option(x.label, String(i)));
          });
          if (st.pick == null) st.pick = 0;
          sel.value = String(st.pick);
          sel.addEventListener('change', function () { st.pick = Number(sel.value); });
          body.appendChild(sel);
        }
      } else if (k === 'site') {
        var u = el('input'); u.type = 'url'; u.inputMode = 'url'; u.autocomplete = 'off'; u.placeholder = 'Paste the website’s address'; u.setAttribute('aria-label', 'Paste a link'); u.value = st.url || '';
        u.addEventListener('input', function () { st.url = u.value; });
        body.appendChild(u);
      } else if (k === 'model' && window.ModelPicker) {
        window.ModelPicker.mount(body, { uses: ['together', 'own'], use: st.use === 'own' ? 'own' : 'together', chose: function (v) { st.use = v; },
          sentWords: '', send: function (m) { submit({ url: m.url, name: m.name, use: m.use }); }, done: function () {} });
      }
      var acts = el('div', 'actions breakouts-send-to');
      if (o.rooms && o.rooms.length) {
        var to = el('select'); to.setAttribute('aria-label', 'Send to');
        to.appendChild(new Option('Every room', ''));
        o.rooms.forEach(function (g) { to.appendChild(new Option(g.name, String(g.id))); });
        to.value = st.to && o.rooms.some(function (g) { return String(g.id) === String(st.to); }) ? String(st.to) : '';
        to.addEventListener('change', function () { st.to = to.value || null; if (go) PC.relabel(go, RS.sendButton(st.to, o.rooms)); });
        acts.appendChild(to);
      }
      if (k !== 'model') {
        go = PC.submit(o.label || RS.sendButton(st.to, o.rooms || []), 'tonal', { icon: 'paper-plane-right' });
        go.disabled = (k === 'workbook' || k === 'slide') && !items.length;
        acts.appendChild(go);
      }
      acts.appendChild(said);
      f.appendChild(acts);
      function say(t) { st.said = t; said.textContent = t; }
      function submit(pick) {
        var w = o.what(k, pick);
        if (w.error) { say(w.error); return; }
        if (go) go.disabled = true;
        say('Sending…');
        Promise.resolve(o.send(w, st.to || null)).then(function (err) {
          if (go) go.disabled = false;
          say(err ? 'Not sent: ' + err : 'Sent.');
          if (!err && k === 'question' && st.pick === 'new' && st.qf && st.qf.reset) st.qf.reset();
        });
      }
      f.addEventListener('submit', function (ev) {
        ev.preventDefault();
        if (k === 'question') {
          var by = st.by === 'room' ? 'room' : 'each';
          if (st.pick === 'new') {
            if (!st.qf) return;
            say('Sending…');
            Promise.resolve(st.qf.read()).then(function (p) { if (p && p.error) say(p.error); else submit(Object.assign({}, p, { by: by })); });
            return;
          }
          var q = items[st.pick];
          if (!q) { say('Choose a question first.'); return; }
          submit(Object.assign({}, q.pick, { by: by }));
          return;
        }
        if (k === 'site') {
          var href = String(st.url || '').trim();
          if (!href) { say('Paste the website’s address first.'); return; }
          say('Checking that it can be shown…');
          Promise.resolve(o.checkSite ? o.checkSite(href) : { ok: true, url: href }).then(function (c) { if (c.ok) submit({ url: c.url || href, name: '' }); else say(c.text); });
          return;
        }
        var it = items[st.pick];
        if (!it) { say(k === 'workbook' ? 'Choose a workbook first.' : 'Choose one first.'); return; }
        submit(it.pick);
      });
      inner.appendChild(f);
    }
    build();
    return d;
  }

  // Show a website's check, for a website sent into the rooms: a GitHub
  // account or repository becomes its Pages site, and any address is asked
  // whether it lets itself be shown inside another page.
  function siteCheck(text) {
    var R = window.RoomLib, x = R ? R.siteOf(text) : null;
    if (!x) return Promise.resolve({ ok: false, text: 'That link could not be read. Paste the whole address.' });
    var href = x.kind === 'url' ? x.url : x.kind === 'repo' ? R.pagesUrl({ owner: x.owner, repo: x.repo }, x.path) : 'https://' + x.owner.toLowerCase() + '.github.io/';
    var rooms = window.MEET_ADDON && window.MEET_ADDON.rooms;
    if (!rooms) return Promise.resolve({ ok: true, url: href });
    return fetch(rooms + '/frame?url=' + encodeURIComponent(href)).then(function (r) { return r.json(); }).then(function (c) {
      if (c.ok) return { ok: true, url: c.url || href };
      return { ok: false, text: c.why === 'address' ? 'That address cannot be shown here.'
        : c.why === 'refuses' ? 'That site does not allow itself to be shown inside another page.' : 'That site did not answer. Check the link and try again.' };
    }, function () { return { ok: false, text: 'The check did not answer. Try again in a minute.' }; });
  }
  // The question builder, for a question written to send into the rooms.
  // ask(parsed) -> Promise<pick or { error }> asks it where the panel keeps questions.
  function questionWriter(ask) {
    var Q = window.QuestionView, LL = window.LiveLib;
    if (!Q || !LL) return null;
    var f = Q.fields({ bank: [] });
    return { el: f.el, reset: f.reset, read: function () {
      var parsed = LL.parseQuestion(f.read());
      return parsed.error ? Promise.resolve({ error: parsed.error }) : ask(parsed);
    } };
  }

  // The question the rooms take with them, and who answers it (B2): each
  // person, as in the main call, or the room as one.
  function askChoice(prompt, by, onPick) {
    var box = el('div', 'breakouts-ask');
    box.setAttribute('role', 'radiogroup'); box.setAttribute('aria-label', 'Who answers in each room');
    box.appendChild(el('p', 'small room-post-q', prompt));
    box.appendChild(PC.radio({ label: 'Each person answers', icon: 'user', checked: by !== 'room', onClick: function () { onPick('each'); } }));
    box.appendChild(PC.radio({ label: 'The room answers as one', icon: 'users-three', checked: by === 'room', onClick: function () { onPick('room'); } }));
    return box;
  }

  function start(o) {
    var overTimer = null, workTimer = null;
    var box = o.mount, count = null, minutes = 10, minutesSet = false, placed = {}, said = '', roomNames = [], roomPrompts = [], backOnOwn = true, recordRooms = false, askBy = 'each', moreOpen = false;
    var S = window.SignalsLib;
    var QUIET_MS = 5 * 60000;

    function everyone() { return o.people(); }
    function stable() { return o.groups().filter(function (g) { return !g.breakout && /^https:/.test(g.meet_url || ''); }); }
    function roomsNow() { return o.groups().filter(function (g) { return g.breakout; }).concat(stable()); }

    // A breakout part can set the number of rooms, the minutes, and random
    // sorting (o.preset, from the current part). The leader can still change each.
    function preset() { return (o.preset && o.preset()) || {}; }
    function plan() {
      var pre = preset();
      var ids = everyone().map(function (p) { return p.id; });
      if (pre.random) ids = L.shuffle(ids, pre.key || o.session.id);
      // A part's room count never makes empty rooms.
      // A part sets the rooms: as many as its group size needs, or its count,
      // and never an empty room.
      var wanted = pre.size ? Math.ceil(ids.length / pre.size) : pre.groups;
      var n = count || (wanted ? Math.max(1, Math.min(wanted, ids.length || 1)) : Math.min(L.roomCount(ids.length), Math.max(1, ids.length)));
      var dealt = L.split(ids, n);
      var rooms = dealt.map(function () { return []; });
      dealt.forEach(function (room, i) {
        room.forEach(function (id) {
          var at = placed[id] != null && placed[id] < n ? placed[id] : i;
          rooms[at].push(id);
        });
      });
      return rooms;
    }

    function status(text) { said = text || ''; var s = box.querySelector('[data-breakout-status]'); if (s) s.textContent = said; }

    // Countdown, then end room calls (ADDON-DESIGN.md, The rooms, rule 16;
    // Ben, December 9, 2026: "Countdown, then end room calls"). At each
    // room's zero this panel ends that room's call if the app made it, with
    // the Meet permission it made the calls with, and never asks Google twice
    // about one room (the rooms tried are kept for this tab).
    var ENDED = 'hs-room-calls-ended', MADE = 'hs-room-calls-made:' + o.cohort.id, endTimer = null, ending = false;
    var tried = {};
    try { tried = JSON.parse(sessionStorage.getItem(ENDED) || '{}') || {}; } catch (e) {}
    function callRooms() {
      return o.groups().filter(function (g) { return g.breakout && !g.ended_at; })
        .map(function (g) { return { id: g.id, url: g.meet_url, appMade: !!g.app_made, own: g.ends_at || null }; });
    }
    function callClock() { var st = o.signals.state() || {}; return { ends: st.rooms ? st.rooms.ends_at : null, called: !!st.together }; }
    function endDue(all) {
      if (practice || ending) return;
      var rooms = callRooms(), clock = callClock(), now = Date.now();
      var due = L.callsToEnd(rooms, clock, tried, now, all === true);
      clearTimeout(endTimer);
      var next = L.nextEnd(rooms, clock, tried, now);
      if (next != null) endTimer = setTimeout(endDue, Math.max(500, next - now + 300));
      if (!due.length) return;
      var D = window.MyDrive, token = D && D.held ? D.held({ meet: true }) : null;
      var madeHere = false;
      try { madeHere = sessionStorage.getItem(MADE) === '1'; } catch (e) {}
      ending = true;
      L.endCalls(D, token, due, tried).then(function (results) {
        ending = false;
        try { sessionStorage.setItem(ENDED, JSON.stringify(tried)); } catch (e) {}
        results.forEach(function (r) { console.log('[breakouts] room call ' + r.id + (r.ended ? ' ended' : ' still open: ' + r.why)); });
        // A co-leader's panel, which did not make the calls, says nothing.
        if (!token && !madeHere) return;
        var words = L.endedWords(results, function (id) { var g = o.groups().filter(function (x) { return x.id === id; })[0]; return g ? g.name : 'A room'; });
        if (words) status(words);
      });
    }
    // Add 5 minutes for one room that asked for more time: the room gets its
    // own end, so its call is not ended at this call back, only at its own zero.
    function moreTime(gid, requestId) {
      var g = o.groups().filter(function (x) { return x.id === gid; })[0], st = o.signals.state() || {};
      if (!g) return Promise.resolve();
      var to = new Date(L.moreFor(st.rooms ? st.rooms.ends_at : null, g.ends_at, Date.now(), 5)).toISOString();
      return o.db.from('groups').update({ ends_at: to }).eq('id', gid).then(function (r) {
        if (r.error) { status(g.name + ' did not get more time: ' + r.error.message); return; }
        return requestId ? o.db.from('live_requests').update({ state: 'done' }).eq('id', requestId) : null;
      }).then(function () { return o.reload(); }).then(function () { draw(); });
    }
    function timeFor(g) { return L.timeAsks([g], o.requests ? o.requests() : [])[0] || null; }

    // What is being set up for the next launch lives with the session, not
    // in this browser (rule 17): every leader's panel reads the same row of
    // breakout_setups and writes it as they change it, so a second leader
    // sees the same rooms, names, prompts, and checkboxes, and can launch.
    var kept = '', keepTimer = null, waitingSetup = null, setupChannel = null;
    function setupNow() { return { count: count, minutes: minutesSet ? minutes : null, placed: placed, names: roomNames, prompts: roomPrompts, back: backOnOwn, record: recordRooms, ask: askBy }; }
    function applySetup(raw) {
      var s = L.setupOf(raw);
      count = s.count; minutesSet = s.minutes != null; if (s.minutes != null) minutes = s.minutes;
      placed = s.placed; roomNames = s.names; roomPrompts = s.prompts; backOnOwn = s.back; recordRooms = s.record; askBy = s.ask;
      kept = JSON.stringify(L.setupOf(setupNow()));
    }
    // Another leader's change waits while this one is typing in the setup,
    // then lands when they leave it.
    function setupArrived(raw) {
      if (JSON.stringify(L.setupOf(raw)) === kept) return;
      if (box.contains(document.activeElement) && /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName)) { waitingSetup = raw; return; }
      applySetup(raw);
      if (!o.signals.state().rooms && !practice) draw(!!box.querySelector('details.breakouts-setup[open]'));
    }
    box.addEventListener('focusout', function () {
      setTimeout(function () {
        if (!waitingSetup || box.contains(document.activeElement)) return;
        var raw = waitingSetup; waitingSetup = null; setupArrived(raw);
      }, 0);
    });
    function keepSetup(soon) {
      clearTimeout(keepTimer);
      keepTimer = setTimeout(function () {
        var now = JSON.stringify(L.setupOf(setupNow()));
        if (now === kept) return;
        kept = now;
        o.db.from('breakout_setups').upsert({ session_id: o.session.id, cohort_id: o.cohort.id, setup: JSON.parse(now) }, { onConflict: 'session_id' })
          .then(function (r) { if (r.error) console.log('[breakouts] setup not kept: ' + r.error.message); });
      }, soon ? 0 : 600);
    }
    function readSetup() {
      return o.db.from('breakout_setups').select('setup').eq('session_id', o.session.id).maybeSingle()
        .then(function (r) { if (!r.error && r.data) setupArrived(r.data.setup); }, function () {});
    }
    function listenSetup() {
      if (setupChannel || !o.db.channel) return;
      setupChannel = o.db.channel('breakout-setup:' + o.session.id)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'breakout_setups', filter: 'session_id=eq.' + o.session.id }, function (p) {
          if (p && p.new && p.new.setup) setupArrived(p.new.setup);
        });
      setupChannel.subscribe();
    }

    // Rooms launched before, read from the kept, ended rooms (not this
    // browser), so any leader on any device can launch them again: the last
    // launch in this session, and the latest earlier session's. Only people
    // still in the cohort go back; anyone new waits to be placed.
    function relaunch() {
      var pick = L.toRelaunch(o.allGroups ? o.allGroups() : [], o.session.id), ids = everyone().map(function (p) { return p.id; });
      return { last: pick.last && L.again(pick.last, ids), earlier: pick.earlier && L.again(pick.earlier, ids), earlierSession: pick.earlier ? pick.earlier.session : null };
    }
    // The cohort's own groups, named once and kept on the cohort.
    function saved() {
      var kept = Array.isArray(o.cohort.groups) ? o.cohort.groups.filter(function (g) { return g && Array.isArray(g.members) && g.members.length; }) : [];
      return kept.length ? kept : L.standingGroups(o.groups ? o.groups() : []);
    }
    // A room's prompt goes with its place in the setup's list, whichever
    // rooms launch, so a prompt typed before Same rooms as last time still goes.
    // useSaved: the leader chose the saved links after a missed sign-in.
    function launch(given, useSaved) {
      var mins = Number(minutesSet ? minutes : preset().minutes || minutes);
      var rooms = given ? given.rooms : plan();
      if (!rooms || !rooms.length) { status('No one to put in rooms yet.'); return; }
      missedSignin = null;
      status('Launching…');
      var lab = L.labels(rooms.length, given ? given.names : roomNames, roomPrompts);
      var args = { session: o.session.id, rooms: rooms, names: lab.names };
      if (lab.prompts) args.prompts = lab.prompts;
      // In a Zoom meeting the rooms are Zoom's own: one per group, made first,
      // each passed as its room's address (research/zoom, Z19d step 3).
      var Zr = o.zoom ? o.zoom() : null, zoomMade = null;
      if (o.inZoom && !Zr) { status('Zoom’s host must also be the one who sends people to breakout rooms. Make this leader co-host in Zoom’s participant list.'); return; }
      var fixedRooms = !Zr && !!stable().length, fellBack = false;
      var calls = Zr ? Zr.breakouts(rooms.length).then(function (m) {
        zoomMade = m;
        return m && m.codes.length === rooms.length ? { links: m.codes.map(function (c) { return 'https://humanshaped.org/room/?' + c + '&in=zoom'; }) } : { zoomless: true };
      }, function (e) { return { zoomless: true, why: e && e.message }; }) : useSaved ? Promise.resolve(null) : freshCalls(rooms.length);
      var ready = fixedRooms ? Promise.resolve({}) : calls.then(function (got) {
        // A sign-in that was closed or timed out launches nothing (C1-a).
        if (got && got.signin) return got;
        if (got && got.zoomless) return { error: { message: 'Zoom did not make the rooms' + (got.why ? ': ' + got.why : '') + '.' } };
        var links = got && got.links;
        // Anything else short of a launch in fresh calls launches from the pool.
        return Promise.resolve(links ? o.db.rpc('launch_breakouts', L.launchArgs(args, links)) : null).then(function (r) {
          if (r && !r.error) return r;
          fellBack = true;
          return o.db.rpc('launch_breakouts', args);
        });
      });
      var back = backOnOwn, rec = recordRooms && !fixedRooms, missed = '', asked = fixedRooms ? null : roomsQuestion(), by = askBy;
      var withRooms = queued;
      Promise.resolve(ready).then(function (r) {
        if (r.signin) { signinMissed(r.signin, given); return null; }
        if (r.error) { status('Not launched: ' + r.error.message); return null; }
        return setBack(back).then(function (e) { missed = [fellBack ? L.SAVED_LINKS : '', e].filter(Boolean).join(' '); return rec ? setRecord() : ''; })
          .then(function (e) { missed = [missed, e].filter(Boolean).join(' '); return asked ? setAsk(asked, by) : ''; })
          .then(function (e) { missed = [missed, e].filter(Boolean).join(' '); return withRooms ? sendNow(withRooms, null).then(function (err) { return err ? 'The rooms did not get what you sent: ' + err : ''; }) : ''; })
          .then(function (e) { missed = [missed, e].filter(Boolean).join(' '); queued = null; return o.reload(); })
          .then(function () {
            if (!Zr || !zoomMade) return;
            // Zoom moves each person into their group's room, matched by the
            // name Zoom shows, then the rooms open.
            var pairs = [];
            rooms.forEach(function (ids, i) { ids.forEach(function (id) { pairs.push({ room: zoomMade.ids[i], name: o.nameOf(id), uuid: o.zoomIdOf ? o.zoomIdOf(id) : null }); }); });
            return Zr.assign(pairs).then(function (nobody) {
              if (nobody.length) missed = [missed, 'Zoom has no one named ' + nobody.join(', ') + '; move them in Zoom’s Breakout rooms.'].filter(Boolean).join(' ');
              return Zr.open();
            }).catch(function (e) { missed = [missed, 'Zoom did not open the rooms: ' + ((e && e.message) || 'refused') + '.'].filter(Boolean).join(' '); });
          }).then(function () {
          return o.signals.send('rooms', { ends_at: new Date(Date.now() + mins * 60000).toISOString() }, { textContent: '' });
        }).then(function () { placed = {}; roomPrompts = []; backOnOwn = true; recordRooms = false; keepSetup(true); status(missed); draw(); if (o.onLaunched) o.onLaunched(); });
      });
    }
    // One Meet call per room in the leader's own Google account (rule 15):
    // { links }, { signin: why } when Google's sign-in was closed or timed
    // out (rule 15a, C1-a), or null for the saved links.
    function freshCalls(n) {
      if (!window.MyDrive) return Promise.resolve(null);
      status(L.MAKING);
      // Google may never answer (a blocked window calls nothing back), so the
      // leader can stop waiting and launch from the saved links at once.
      var skip, stop = new Promise(function (r) { skip = r; });
      clearLaunchRows();
      var line = box.querySelector('[data-breakout-status]'), now = null;
      if (line) {
        now = button('Use the saved links now', 'text', function () { skip(null); });
        now.setAttribute('data-breakout-skip', '');
        line.insertAdjacentElement('afterend', now);
      }
      var made = L.callsFor(window.MyDrive, n, { asking: function () { status(L.ASKING); }, making: function () { status(L.MAKING); } })
        .then(function (r) { return r.calls ? null : r; });
      return Promise.race([made, stop]).then(function (got) {
        if (now && now.parentNode) now.parentNode.removeChild(now);
        if (got && got.links) { try { sessionStorage.setItem(MADE, '1'); } catch (e) {} }
        return got;
      });
    }
    // A missed sign-in (C1-a): the words say no calls were made, with Try
    // again (which asks Google again) and the saved links as a choice.
    var missedSignin = null;
    function signinMissed(why, given) {
      missedSignin = { why: why, given: given };
      clearLaunchRows();
      status(L.signinWords(why));
      var line = box.querySelector('[data-breakout-status]');
      if (line) line.insertAdjacentElement('afterend', retryRow());
    }
    function clearLaunchRows() {
      box.querySelectorAll('[data-breakout-retry], [data-breakout-skip]').forEach(function (n) { n.remove(); });
    }
    function retryRow() {
      var m = missedSignin, row = el('div', 'actions');
      row.setAttribute('data-breakout-retry', '');
      row.appendChild(button('Try again', 'outline', function () { launch(m.given); }));
      row.appendChild(button('Use the saved links', 'text', function () { launch(m.given, true); }));
      return row;
    }
    // Whether learners see Back to the main call before a call back (rule
    // 11), kept on each launched room before the rooms signal goes, so a
    // panel never shows the way back and then takes it away. New rooms keep
    // it by default; a cohort's standing rooms are reset at every launch.
    function setBack(on) {
      var fixed = stable(), q = null;
      if (fixed.length) { if (!on || fixed.some(function (g) { return g.back_on_own === false; })) q = o.db.from('groups').update({ back_on_own: on }).in('id', fixed.map(function (g) { return g.id; })); }
      else if (!on) q = o.db.from('groups').update({ back_on_own: false }).eq('cohort_id', o.cohort.id).eq('breakout', true).is('ended_at', null);
      return q ? q.then(function (r) { return r.error ? 'Learners can still come back early: ' + r.error.message : ''; }) : Promise.resolve('');
    }
    // Record the rooms (rule 14): asked on each newly launched room before the
    // rooms signal goes, so a room's card asks from its first moment. Only
    // rooms lent for this launch, whose Not this time starts fresh.
    function setRecord() {
      return o.db.from('groups').update({ record_asked: true }).eq('cohort_id', o.cohort.id).eq('breakout', true).is('ended_at', null)
        .then(function (r) { return r.error ? 'The rooms are not asked to record: ' + r.error.message : ''; });
    }
    // The session question the rooms answer (B2), the way the setup says it
    // is asked: each person, or the room as one.
    function roomsQuestion() { return L.roomsQuestion(o.checks ? o.checks() : [], o.session.id); }
    function setAsk(q, by) {
      return o.db.rpc('ask_rooms', { session: o.session.id, q: q.id, by_whom: by })
        .then(function (r) { return r.error ? 'The rooms do not have the question: ' + r.error.message : ''; });
    }
    // Where each asked room's recording stands, read with the room's work.
    var recs = { recs: [], declined: [] };
    function readRecordings(ids) {
      if (!ids.length) return;
      Promise.all([
        o.db.from('room_recordings').select('id, group_id, created_by, started_at, stopped_at').in('group_id', ids),
        o.db.from('room_recording_declines').select('group_id').in('group_id', ids)
      ]).then(function (r) {
        if (r[0].error || r[1].error) return;
        var next = { recs: r[0].data || [], declined: r[1].data || [] };
        var changed = JSON.stringify(next) !== JSON.stringify(recs);
        recs = next;
        if (changed && !box.querySelector('input:focus, select:focus')) draw();
      }, function () {});
    }
    // Call everyone back gives the rooms thirty seconds to finish (Meet's own
    // breakouts do the same): the rooms' clock moves to thirty seconds from
    // now, and when it reaches zero every room's panel says come back.
    function callBack() {
      var st = o.signals.state();
      if (!st.rooms) return;
      var left = (Date.parse(st.rooms.ends_at) || Infinity) - Date.now();
      if (left <= 31000) { o.signals.send('together', {}, { textContent: '' }).then(draw); return; }
      o.db.from('live_signals').update({ ends_at: new Date(Date.now() + 30000).toISOString() }).eq('id', st.rooms.id)
        .then(function () { return o.signals.refresh(); }).then(draw);
    }
    function sendNote(text, said, room) {
      var body = String(text || '').replace(/\s+/g, ' ').trim();
      if (!body) { said.textContent = 'Write the message first.'; return Promise.resolve(false); }
      if (body.length > 200) { said.textContent = 'At most 200 characters.'; return Promise.resolve(false); }
      // A message to one room is a reply in its thread (B4); to every room, a note.
      if (room) return reply(room, body).then(function (err) { said.textContent = err ? 'Not sent: ' + err : ''; return !err; });
      var row = { cohort_id: o.cohort.id, session_id: o.session.id, created_by: o.meId, kind: 'note', body: body };
      return o.db.from('live_signals').insert(row)
        .then(function (r) { said.textContent = r.error ? 'Not sent: ' + r.error.message : ''; return o.signals.refresh().then(function () { return !r.error; }); });
    }
    // Each room's thread and answer (room_posts), and what this leader has
    // read, kept for the tab per launch.
    var posts = {}, postChannel = null, replying = {}, readAt = {}, readFor = null;
    function readKey() { var st = o.signals.state() || {}; return 'hs-room-read:' + (st.rooms ? st.rooms.id : o.session.id); }
    function readMap() {
      var k = readKey();
      if (k !== readFor) { readFor = k; try { readAt = JSON.parse(sessionStorage.getItem(k) || '{}') || {}; } catch (e) { readAt = {}; } }
      return readAt;
    }
    function markRead(gid) { readMap()[gid] = Date.now(); try { sessionStorage.setItem(readFor, JSON.stringify(readAt)); } catch (e) {} }
    function readPosts() {
      var ids = o.groups().filter(function (g) { return g.breakout; }).map(function (g) { return g.id; });
      if (!ids.length) return Promise.resolve();
      listenPosts();
      return o.db.from('room_posts').select('id, group_id, kind, user_id, check_id, body, choice, value, created_at, updated_at').in('group_id', ids).order('created_at')
        .then(function (r) {
          if (r.error) return;
          var next = {};
          (r.data || []).forEach(function (p) { (next[p.group_id] = next[p.group_id] || []).push(p); });
          var changed = JSON.stringify(next) !== JSON.stringify(posts);
          posts = next;
          if (changed && !box.querySelector('input:focus, select:focus')) draw();
        }, function () {});
    }
    function listenPosts() {
      if (postChannel || !o.db.channel) return;
      postChannel = o.db.channel('room-posts:' + o.session.id)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'room_posts', filter: 'session_id=eq.' + o.session.id }, function () { readPosts(); });
      postChannel.subscribe();
    }
    function reply(gid, body) {
      return o.db.rpc('room_reply', { room: gid, body: body }).then(function (r) {
        if (r.error) return r.error.message;
        markRead(gid); return readPosts().then(function () { return null; });
      });
    }
    // Send to breakouts (B5): what the session holds, offered with the main
    // call's own pieces, and sent through send_to_rooms(). At launch it waits
    // for the rooms (queued) and goes to every room once they open.
    var sendState = {}, launchState = {}, queued = null, wbList = null;
    function readWorkbooks() {
      if (wbList) return;
      wbList = [];
      o.db.from('workbooks').select('id, title, position').eq('session_id', o.session.id).order('position')
        .then(function (r) { if (!r.error && (r.data || []).length) { wbList = r.data; if (!box.querySelector('input:focus, select:focus, textarea:focus')) draw(true); } }, function () {});
    }
    function sendSources() {
      var RS = window.RoomSendsLib, BL = window.BoardLib, parts = o.parts ? o.parts() || [] : [];
      var out = { question: [], board: [{ label: 'Blank', pick: { name: 'Blank' } }], workbook: [], slide: [] };
      (o.checks ? o.checks() : []).filter(function (k) { return k.session_id === o.session.id; }).forEach(function (k) { out.question.push({ label: k.prompt, pick: { check: k.id } }); });
      (BL ? BL.TEMPLATES : []).forEach(function (t) { if (t.key !== 'blank') out.board.push({ label: t.name, pick: { template: t.key, name: t.name } }); });
      parts.forEach(function (p) { if (p.own && p.id && p.config && p.config.board) out.board.push({ label: 'From ' + p.name, pick: { part: p.id, name: p.name } }); });
      (wbList || []).forEach(function (w) { out.workbook.push({ label: w.title, pick: { workbook: w.id, title: w.title } }); });
      parts.forEach(function (p) {
        if (p.slides && RS) RS.slideChoices(p.slides, window.SlidesLib).forEach(function (x) { out.slide.push({ label: x.label, group: p.name, pick: { title: x.title, text: x.text } }); });
      });
      return out;
    }
    function askForRooms(parsed) {
      // Rooms only (Ben, December 9, 2026): never the main call's question.
      var Q = window.QuestionView, row = Q.askRow({ cohort_id: o.cohort.id, session_id: o.session.id, created_by: o.meId, show_tally: false }, parsed, true);
      return o.db.from('live_checks').insert(window.RoomSendsLib.roomsOnly(row)).select('id').single()
        .then(function (r) { return r.error ? { error: 'Not asked: ' + r.error.message } : { check: r.data.id }; });
    }
    function sendNow(what, to) {
      return o.db.rpc('send_to_rooms', { session: o.session.id, what: what, room: to || null }).then(function (r) {
        if (r.error) return r.error.message;
        readSends();
        return what.kind === 'question' ? Promise.resolve(o.reload()).then(function () { return null; }) : null;
      });
    }
    function sendBox(atLaunch) {
      readWorkbooks();
      var RS = window.RoomSendsLib, open = o.groups().filter(function (g) { return g.breakout && !g.ended_at; });
      var f = sendForm({
        state: atLaunch ? launchState : sendState, sources: sendSources(), checkSite: siteCheck, what: RS ? RS.cohortWhat : null,
        writeQuestion: function () { return questionWriter(askForRooms); },
        rooms: atLaunch ? [] : open.map(function (g) { return { id: g.id, name: g.name }; }),
        title: atLaunch ? 'Send with the rooms' : 'Send to breakouts', label: atLaunch ? 'Send with the rooms' : null,
        send: atLaunch ? function (w) { queued = w; draw(true); return Promise.resolve(null); } : sendNow
      });
      if (!f || !atLaunch || !queued) return f;
      var wrap = document.createDocumentFragment(), row = PC.row({ tag: 'div', icon: RS.ICONS[queued.kind], title: RS.NAMES[queued.kind], sub: RS.titleOf(queued) || 'Goes to every room at launch',
        actions: [PC.b('Remove', 'text small', function () { queued = null; draw(true); })], cls: 'breakouts-queued' });
      wrap.appendChild(row); wrap.appendChild(f);
      return wrap;
    }
    // What each room was sent last, for its row (rule 5).
    var sentRows = [], sendChannel = null;
    function readSends() {
      var ids = o.groups().filter(function (g) { return g.breakout; }).map(function (g) { return g.id; });
      if (!ids.length) return Promise.resolve();
      if (!sendChannel && o.db.channel) {
        sendChannel = o.db.channel('room-sends:' + o.session.id)
          .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'room_sends', filter: 'session_id=eq.' + o.session.id }, function () { readSends(); });
        sendChannel.subscribe();
      }
      return o.db.from('room_sends').select('id, group_id, kind, ref, every, created_at').in('group_id', ids).order('created_at').then(function (r) {
        if (r.error) return;
        var changed = JSON.stringify(r.data || []) !== JSON.stringify(sentRows);
        sentRows = r.data || [];
        if (changed && !box.querySelector('input:focus, select:focus, textarea:focus')) draw();
      }, function () {});
    }
    function sentFor(g) {
      var RS = window.RoomSendsLib, s = RS ? RS.latest(sentRows, g.id) : null;
      return s ? { kind: s.kind, title: RS.titleOf(s), every: s.every } : null;
    }
    // A room's posts as rows (B3), with its question for an answer.
    function postRows(g) {
      var RP = window.RoomPostsLib, list = posts[g.id] || [];
      if (!RP || !list.length) return [];
      var check = o.checkOf && g.room_check ? o.checkOf(g.room_check) : null;
      // Each answer under the question it answers: a room sent a second
      // question keeps its first answer (Sending content into the rooms).
      function checkFor(id) { return id && o.checkOf ? o.checkOf(id) : check; }
      var mine = RP.fromCohort(list, { room: g.name, nameOf: function (id) { return id === o.meId ? 'You' : o.nameOf(id); }, question: check ? check.prompt : null,
        questionOf: function (id) { var k = checkFor(id); return k ? k.prompt : null; },
        textOf: function (row) { var k = checkFor(row.check_id); return k && window.LiveLib ? window.LiveLib.answerText(k, row) : row.body; } });
      return RP.rows(mine, Date.now());
    }
    // Each room's group workbook so far, read at most every fifteen seconds.
    var work = {}, workAt = 0;
    function readWork() {
      var ids = o.groups().filter(function (g) { return g.breakout; }).map(function (g) { return g.id; });
      if (!ids.length || Date.now() - workAt < 10000) return;
      workAt = Date.now();
      readPosts();
      readSends();
      readRecordings(o.groups().filter(function (g) { return g.breakout && g.record_asked; }).map(function (g) { return g.id; }));
      o.db.from('workbook_answers').select('group_id, value, updated_at').in('group_id', ids).then(function (r) {
        if (r.error) return;
        var next = {};
        (r.data || []).forEach(function (a) {
          if (a.value == null || String(typeof a.value === 'string' ? a.value : JSON.stringify(a.value)).replace(/[\s"\[\]{}]/g, '') === '') return;
          var w = next[a.group_id] || (next[a.group_id] = { n: 0, at: 0 });
          w.n++; w.at = Math.max(w.at, Date.parse(a.updated_at) || 0);
        });
        var changed = JSON.stringify(next) !== JSON.stringify(work);
        work = next;
        if (changed && !box.querySelector("input:focus, select:focus")) draw();
      });
    }
    // A room's call for a leader, with its answers: Go to the room says this
    // leader is going, unless another already is (rule 17), and Done.
    function helpRow(h) {
      var q = h.request, going = q ? L.going(q, o.meId) : { kind: 'open' }, act = o.help || {};
      var row = { who: q ? o.nameOf(q.user_id) : 'The room', going: q ? L.goingWords(going, o.nameOf) : null,
        ago: q && q.created_at && window.RoomPostsLib ? window.RoomPostsLib.ago(Date.parse(q.created_at), Date.now()) : '' };
      if (going.kind !== 'other') row.go = function () { if (q && going.kind === 'open' && act.go) act.go(q); else if (!q && act.clear) act.clear(h.group.id); };
      row.done = function () { if (q && act.done) act.done(q); else if (!q && act.clear) act.clear(h.group.id); };
      return row;
    }
    function helpFor(g) {
      return L.helpAsks([g], o.requests ? o.requests() : [], o.roomPlaces ? o.roomPlaces() : {})[0] || null;
    }
    // More time, or less, by whole minutes (the stepper: -1, +1, +5).
    function more(n) {
      var st = o.signals.state();
      if (!st.rooms) return;
      var from = Math.max(Date.parse(st.rooms.ends_at) || 0, Date.now());
      var to = Math.max(Date.now() + 60000, from + (typeof n === 'number' ? n : 5) * 60000);
      // A room's own end the rooms' clock now passes is the rooms' clock again (The rooms, rule 16).
      var own = o.groups().filter(function (g) { return g.breakout && g.ends_at && Date.parse(g.ends_at) <= to; }).map(function (g) { return g.id; });
      o.db.from('live_signals').update({ ends_at: new Date(to).toISOString() }).eq('id', st.rooms.id)
        .then(function () { return own.length ? o.db.from('groups').update({ ends_at: null }).in('id', own).then(function () { return o.reload(); }) : null; })
        .then(function () { return o.signals.refresh(); }).then(draw);
    }
    function finish() {
      var missed = '';
      endDue(true);
      var Zc = o.zoom ? o.zoom() : null;
      if (Zc) Zc.close().catch(function () {});
      Promise.resolve(L.clearOnEnd(o.db, o.session.id)).then(function (r) { if (r && r.error) missed = 'The rooms may still show as running: ' + r.error.message; }, function () {})
        .then(function () { return o.db.rpc('end_breakouts', { c: o.cohort.id }); })
        .then(function (r) { status([r && r.error ? 'Not ended: ' + r.error.message : '', missed].filter(Boolean).join(' ')); return o.reload(); })
        .then(function () { return o.signals.refresh(); }).then(draw);
    }

    function setup() {
      var d = el('details', 'breakouts-setup');
      d.appendChild(el('summary', null, 'Breakouts'));
      var rooms = plan();
      var fixed = stable();
      // Each number box keeps its word beside it on the same line, so a field
      // never relies on a label it scrolls away from (One card, one button).
      var row = el('div', 'breakouts-fields');
      function numField(word, input) { var lab = el('label', 'breakouts-num'), w = el('span', 'breakouts-num-word'); function say() { w.textContent = Number(input.value) === 1 ? word.replace(/s$/, '') : word; } say(); input.addEventListener('input', say); lab.appendChild(input); lab.appendChild(w); return lab; }
      if (!fixed.length) {
        var n = el('input'); n.type = 'number'; n.min = '1'; n.max = '40'; n.value = String(rooms.length);
        n.setAttribute('aria-label', 'Rooms');
        n.addEventListener('change', function () { count = Math.max(1, Math.min(40, Number(n.value) || 1)); placed = {}; keepSetup(true); d.open = true; draw(true); });
        row.appendChild(numField('rooms', n));
      }
      var m = el('input'); m.type = 'number'; m.min = '1'; m.max = '120'; m.value = String(minutesSet ? minutes : preset().minutes || minutes);
      m.setAttribute('aria-label', 'Minutes');
      m.addEventListener('change', function () { minutesSet = true; minutes = Math.max(1, Math.min(120, Number(m.value) || 10)); keepSetup(true); });
      row.appendChild(numField('minutes', m));
      d.appendChild(row);
      // The rarer choices wait under More options, one row that opens in
      // place (Controls in the panel, rule 17), so the rooms and Send to
      // breakouts lead (One card, one button).
      var more = PC.disclosure({ title: 'More options', icon: 'sliders-horizontal', cls: 'breakouts-more', open: moreOpen });
      more.addEventListener('toggle', function () { moreOpen = more.open; });
      var bl = el('label', 'check breakouts-back-own'), bc = el('input'); bc.type = 'checkbox'; bc.checked = backOnOwn;
      bc.addEventListener('change', function () { backOnOwn = bc.checked; keepSetup(true); });
      bl.appendChild(bc); bl.appendChild(document.createTextNode(' Learners can come back early'));
      more.appendChild(bl);
      // The open question goes with the rooms (B2), asked of each person or of the room.
      var openQ = fixed.length ? null : roomsQuestion();
      if (openQ) more.appendChild(askChoice(openQ.prompt, askBy, function (v) { askBy = v; keepSetup(true); d.open = true; draw(true); }));
      if (!fixed.length) {
        var rl = el('label', 'check breakouts-record'), rc = el('input'); rc.type = 'checkbox'; rc.checked = recordRooms;
        rc.addEventListener('change', function () { recordRooms = rc.checked; keepSetup(true); });
        rl.appendChild(rc); rl.appendChild(document.createTextNode(' Record the rooms'));
        more.appendChild(rl);
        // Google's window must open from the Launch press itself.
        if (window.MyDrive && window.MyDrive.prepare) window.MyDrive.prepare().catch(function () {});
      }
      if (fixed.length) {
        var fl = el('ul', 'breakouts-rooms');
        fixed.forEach(function (g) { fl.appendChild(el('li', null, g.name)); });
        d.appendChild(fl);
      } else {
        var list = el('div', 'breakouts-plan');
        rooms.forEach(function (room, i) {
          var r = el('div', 'breakouts-room-setup');
          var nm = el('input', 'breakouts-room-input'); nm.type = 'text'; nm.maxLength = 60;
          nm.value = roomNames[i] != null ? roomNames[i] : 'Room ' + (i + 1);
          nm.setAttribute('aria-label', 'Name of room ' + (i + 1));
          nm.addEventListener('input', function () { roomNames[i] = nm.value; L.relabelRooms(list.querySelectorAll('.breakouts-people select'), roomNames); keepSetup(); });
          var pr = el('input', 'breakouts-room-prompt'); pr.type = 'text'; pr.maxLength = 300;
          pr.value = roomPrompts[i] || ''; pr.placeholder = 'Prompt for this room';
          pr.setAttribute('aria-label', 'Prompt for room ' + (i + 1));
          pr.addEventListener('input', function () { roomPrompts[i] = pr.value; keepSetup(); });
          r.appendChild(nm); r.appendChild(pr);
          var ul = el('ul', 'breakouts-people');
          room.forEach(function (id) {
            var who = everyone().filter(function (p) { return p.id === id; })[0];
            var li = el('li');
            li.appendChild(el('span', null, who ? who.name : 'Someone'));
            var sel = el('select');
            sel.setAttribute('aria-label', 'Room for ' + (who ? who.name : 'this person'));
            rooms.forEach(function (_, k) { sel.appendChild(new Option(L.roomChoiceName(roomNames, k), String(k))); });
            sel.value = String(i);
            sel.addEventListener('change', function () { placed[id] = Number(sel.value); keepSetup(true); d.open = true; draw(true); });
            li.appendChild(sel);
            ul.appendChild(li);
          });
          r.appendChild(ul);
          list.appendChild(r);
        });
        d.appendChild(list);
      }
      var acts = el('div', 'actions');
      acts.appendChild(button('Send to breakouts', 'primary', function () { launch(); }));
      d.appendChild(acts);
      // What the launch is doing sits right under the button that started
      // it, never below More options where a leader cannot see it (H4).
      d.appendChild(statusLine());
      if (missedSignin) d.appendChild(retryRow());
      var others = el('div', 'actions breakouts-other-launch');
      if (!fixed.length && saved().length) others.appendChild(button('Launch the cohort’s groups', 'outline', function () {
        launch(L.fromGroups(saved(), everyone().map(function (p) { return p.id; })));
      }));
      var before = fixed.length ? {} : relaunch();
      if (before.last) others.appendChild(button('Same rooms as last time', 'outline', function () { launch(before.last); }));
      if (before.earlier && o.sessionName) others.appendChild(button('Rooms from ' + o.sessionName(before.earlierSession), 'outline', function () { launch(before.earlier); }));
      others.appendChild(button('Practice with pretend learners', 'outline', startPractice));
      more.appendChild(others);
      if (!fixed.length) { var ws = sendBox(true); if (ws) more.appendChild(ws); }
      if (!fixed.length) more.appendChild(keepForm(rooms, d));
      d.appendChild(more);
      return d;
    }
    // These rooms, kept as the cohort's groups, each with a name, so the
    // same people can build together week to week.
    function keepForm(rooms, d) {
      // A row with its icon and a chevron, never a bare triangle (rule 17).
      var wrap = PC.disclosure({ title: saved().length ? 'Change the cohort’s groups' : 'Keep these rooms as the cohort’s groups', icon: 'floppy-disk', cls: 'breakouts-keep' });
      var f = el('form', 'cohort-form');
      var inputs = rooms.map(function (room, i) {
        var lab = el('label', null, 'Room ' + (i + 1) + ': ' + room.map(function (id) { var w = everyone().filter(function (p) { return p.id === id; })[0]; return w ? w.name : 'Someone'; }).join(', '));
        var inp = el('input'); inp.type = 'text'; inp.maxLength = 60;
        var old = saved()[i]; inp.value = old && old.name ? old.name : 'Group ' + (i + 1);
        lab.appendChild(inp); f.appendChild(lab);
        return inp;
      });
      var said = el('span', 'ui-inline-status'); said.setAttribute('role', 'status');
      var acts = el('div', 'actions');
      var ok = PC.submit('Keep these groups', 'outline small');
      acts.appendChild(ok); acts.appendChild(said); f.appendChild(acts);
      f.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var groups = L.toGroups(rooms, inputs.map(function (i) { return i.value; }));
        said.textContent = 'Saving…';
        o.db.from('cohorts').update({ groups: groups }).eq('id', o.cohort.id).select('groups').single().then(function (r) {
          if (r.error) { said.textContent = 'Not kept: ' + r.error.message; return; }
          o.cohort.groups = r.data.groups;
          d.open = true; draw(true);
        });
      });
      wrap.appendChild(f);
      return wrap;
    }
    // A message every room's panel shows while the rooms run, or one room's
    // alone (K1 row 16).
    function roomNoteForm(st) {
      var open = o.groups().filter(function (g) { return g.breakout; }), each = {};
      open.forEach(function (g) { var n = st.roomNotes && st.roomNotes[g.id]; if (n) each[g.id] = n.body; });
      return noteForm({ rooms: open.map(function (g) { return { id: g.id, name: g.name }; }), all: st.note ? st.note.body : null, each: each,
        send: function (body, to, said) { return sendNote(body, said, to); }, sent: function () { draw(); } });
    }
    function statusLine() { var s = el('p', 'small', said); s.setAttribute('data-breakout-status', ''); s.setAttribute('role', 'status'); return s; }

    // When each person first reached each room this launch, kept for the
    // tab so a redraw or a reload still tells who came back from who never went.
    var been = {}, beenFor = null;
    function track(st, presence) {
      var key = 'hs-breakout-been:' + st.rooms.id;
      if (beenFor !== key) { beenFor = key; been = {}; try { been = JSON.parse(sessionStorage.getItem(key) || '{}') || {}; } catch (e) {} readArrivals(st, key); }
      var next = L.noteArrivals(o.groups().filter(function (g) { return g.breakout; }), presence, been, Date.now());
      if (JSON.stringify(next) !== JSON.stringify(been)) { been = next; try { sessionStorage.setItem(key, JSON.stringify(been)); } catch (e) {} }
    }
    // Who has been in which room this launch, from the minutes every panel
    // keeps (session_events), so a leader who opened late, or a second
    // leader, still knows who came back and who never went (rule 17).
    function readArrivals(st, key) {
      var ids = o.groups().filter(function (g) { return g.breakout; }).map(function (g) { return g.id; });
      if (!ids.length || !st.rooms.created_at) return;
      o.db.from('session_events').select('user_id, detail, at').eq('session_id', o.session.id).eq('kind', 'here').like('detail', 'room:%').gte('at', st.rooms.created_at).limit(5000)
        .then(function (r) {
          if (r.error || beenFor !== key) return;
          var next = L.mergeArrivals(been, L.arrivalsFrom(r.data, ids));
          if (JSON.stringify(next) === JSON.stringify(been)) return;
          been = next; try { sessionStorage.setItem(key, JSON.stringify(been)); } catch (e) {}
          if (!box.querySelector('select:focus, input:focus')) draw();
        }, function () {});
    }
    // What a room has done, from what this panel already reads: its saved
    // work, its help requests, its turns on the room board, and arrivals.
    // Nothing about anyone's microphone or camera.
    function activityOf(g, st) {
      var ids = (g.group_members || []).map(function (m) { return m.user_id; }), ev = [];
      var w = work[g.id]; if (w && w.at) ev.push({ what: 'Saved work', at: w.at });
      (o.requests ? o.requests() : []).forEach(function (r) {
        if (r.kind === 'help' && (ids.indexOf(r.user_id) >= 0 || r.body === g.name)) ev.push({ what: 'Asked for help', at: Date.parse(r.created_at) });
      });
      var place = o.roomPlaces ? (o.roomPlaces() || {})[g.id] : null;
      if (place && place.stepAt) ev.push({ what: 'Took a turn on the room board', at: Date.parse(place.stepAt) });
      if (place && place.helpAt) ev.push({ what: 'Asked for help', at: Date.parse(place.helpAt) });
      var drawn = o.boardWork ? (o.boardWork() || {})[g.id] : null;
      if (drawn) ev.push({ what: 'Worked on their board', at: Date.parse(drawn) });
      Object.keys(been).forEach(function (k) {
        if (k.indexOf(g.id + ':') === 0) ev.push({ what: o.nameOf(k.slice(g.id.length + 1)) + ' arrived', at: been[k] });
      });
      return L.roomActivity(ev, Date.parse(st.rooms.created_at), Date.now(), QUIET_MS);
    }

    function list(presence, st) {
      var ul = el('ul', 'breakouts-rooms');
      var all = roomsNow(), MA = window.MeetAttendance, meetNow = st && st.rooms && o.meet ? o.meet() : null;
      // Arrivals, drops, and wrong breakouts from Meet's own records, for the
      // leader (ADDON-DESIGN.md, Who came, from Meet's own records).
      var came = MA && meetNow && meetNow.attendance ? MA.roomNotes({
        rooms: all.map(function (g) { return { id: g.id, name: g.name, members: (g.group_members || []).map(function (m) { return m.user_id; }) }; }),
        people: meetNow.attendance, tie: function (p) { return p.googleId && meetNow.google ? meetNow.google[p.googleId] || null : null; },
        nameOf: o.nameOf, launchedAt: Date.parse(st.rooms.created_at), now: Date.now()
      }) : {};
      var quiet = MA && meetNow && meetNow.refused ? el('p', 'small breakouts-meet-quiet', MA.QUIET) : null;
      all.forEach(function (g) {
        var a = L.whereNow(g, presence, been);
        var names = (g.group_members || []).map(function (m) { return o.nameOf(m.user_id); }).join(', ');
        // Who is in the room's call, from Meet's own list when the panel can
        // read it (rule 16), else from who has Human Shaped open there.
        var RV = window.RoomsViewLib, meet = st && st.rooms && o.meet ? o.meet() : null;
        var cn = came[g.id], pres = RV ? RV.presenceOf(g, presence, meet && meet.readings ? meet.readings[g.id] : null, meet ? meet.google : null) : null;
        if (pres && cn) pres.visiting = pres.visiting.filter(function (id) { return cn.wrong.indexOf(id) < 0; });
        var pw = RV ? RV.presenceWords(pres, o.nameOf) : { line: a.here.length + ' of ' + a.total + ' there', notes: [] };
        if (cn) pw.notes = pw.notes.concat(cn.notes);
        var w = work[g.id], rec = null;
        if (g.breakout && g.record_asked && S) {
          var rs = S.roomRecording(g, recs.recs, recs.declined);
          rec = { text: S.roomRecordingStatus(rs, o.nameOf), on: rs.kind === 'recording' };
        }
        var h = helpFor(g), tk = g.breakout && !g.ended_at ? timeFor(g) : null;
        var rc = g.breakout ? L.roomClock(st && st.rooms ? st.rooms.ends_at : null, !st || !st.rooms, g.ends_at, Date.now()) : null;
        ul.appendChild(roomRow({
          more: tk ? { who: o.nameOf(tk.request.user_id), ago: L.agoText(Date.now() - Date.parse(tk.request.created_at)),
            add: function () { moreTime(g.id, tk.request.id); },
            later: function () { o.db.from('live_requests').update({ state: 'declined' }).eq('id', tk.request.id).then(function () { draw(); }); } } : null,
          own: rc && rc.own && rc.running ? 'More time, until ' + new Date(rc.ends).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : null,
          name: g.name, prompt: g.prompt, line: pw.line, names: names, notes: pw.notes, back: a.back.map(o.nameOf),
          work: g.breakout && w ? w.n + (w.n === 1 ? ' answer' : ' answers') + ' in their workbook' : null, recording: rec,
          activity: g.breakout && st && st.rooms ? activityOf(g, st) : null,
          help: h ? helpRow(h) : null,
          posts: g.breakout ? postRows(g) : null, sent: g.breakout ? sentFor(g) : null,
          unread: g.breakout && window.RoomPostsLib ? window.RoomPostsLib.unreadWords(window.RoomPostsLib.unread(window.RoomPostsLib.fromCohort(posts[g.id] || [], {}), readMap()[g.id] || 0)) : '',
          reply: g.breakout && !g.ended_at ? function (body) { return reply(g.id, body); } : null,
          replying: !!replying[g.id], onReplying: function (on) { replying[g.id] = on; }, onRead: function () { markRead(g.id); },
          stage: o.showRoom ? function () { o.showRoom(g.id); } : null,
          visit: /^https:/.test(g.meet_url || '') ? g.meet_url : null
        }));
      });
      if (!quiet) return ul;
      var both = document.createDocumentFragment();
      both.appendChild(quiet); both.appendChild(ul);
      return both;
    }

    // Place and Move (research/sessions-loop/K1-breakouts.md rows 13 and 14):
    // someone here with no room goes to the smallest room in one press, and
    // anyone can be moved; their panel shows the new room within seconds,
    // and they change calls themselves, as in Meet's own breakouts.
    function placeBox(presence) {
      var box2 = el('div', 'breakouts-place'), rooms = o.groups().filter(function (g) { return g.breakout; });
      if (!rooms.length) return box2;
      function place(member, room, label) {
        status(label + '…');
        o.db.rpc('place_in_breakout', { room: room, member: member }).then(function (r) {
          if (r.error) { status('Not moved: ' + r.error.message); return; }
          status(o.nameOf(member) + ' is in ' + rooms.filter(function (g) { return g.id === room; })[0].name + ' now.');
          return o.reload();
        });
      }
      var here = everyone().map(function (p) { return p.id; }).filter(function (id) { return presence[id]; });
      var waiting = L.unplaced(rooms, here), best = L.suggestRoom(rooms, presence);
      var bestRoom = rooms.filter(function (g) { return g.id === best; })[0];
      if (waiting.length && bestRoom) {
        box2.appendChild(el('p', 'small', 'Not in a room yet'));
        var ul = el('ul', 'breakouts-waiting');
        waiting.forEach(function (id) {
          var li = el('li');
          li.appendChild(el('span', null, o.nameOf(id)));
          li.appendChild(button('Put in ' + bestRoom.name, 'outline small', function () { place(id, bestRoom.id, 'Putting ' + o.nameOf(id) + ' in ' + bestRoom.name); }));
          ul.appendChild(li);
        });
        box2.appendChild(ul);
      }
      var members = [];
      rooms.forEach(function (g) { (g.group_members || []).forEach(function (m) { members.push({ id: m.user_id, room: g.id }); }); });
      if (members.length && rooms.length > 1) {
        var f = el('form', 'breakouts-move');
        var who = el('select'); who.setAttribute('aria-label', 'Who to move');
        members.forEach(function (m) { var op = el('option', null, o.nameOf(m.id)); op.value = m.id; who.appendChild(op); });
        var to = el('select'); to.setAttribute('aria-label', 'Which room');
        rooms.forEach(function (g) { var op = el('option', null, g.name); op.value = g.id; to.appendChild(op); });
        var go = PC.submit('Move', 'outline small');
        // The room picker starts on a room the person is not in, so a move is one press.
        function elsewhere() { var m = members.filter(function (x) { return x.id === who.value; })[0]; var r = rooms.filter(function (g) { return !m || g.id !== m.room; })[0]; if (r) to.value = r.id; }
        who.addEventListener('change', elsewhere); elsewhere();
        f.appendChild(who); f.appendChild(to); f.appendChild(go);
        f.addEventListener('submit', function (e) {
          e.preventDefault();
          var m = members.filter(function (x) { return x.id === who.value; })[0];
          if (m && m.room === to.value) { status(o.nameOf(m.id) + ' is already there.'); return; }
          place(who.value, to.value, 'Moving ' + o.nameOf(who.value));
        });
        box2.appendChild(f);
      }
      return box2;
    }

    // Practice with pretend learners (Hudek's practice mode): the whole
    // In breakouts view, drawn from rooms that exist only in this panel, so a
    // leader can rehearse launching, a help request, a message, and the call
    // back alone. Nothing is written and no one else sees it.
    var practice = null, practiceTimer = null, nowTimer = null, stepTimer = null;
    function startPractice() {
      var names = ['Ada', 'Bea', 'Cal', 'Dev', 'Eli', 'Fay', 'Gus', 'Hal', 'Ivy'];
      practice = { started: Date.now(), ends: Date.now() + 3 * 60000, note: null, help: null, work: {}, at: {}, rooms: [0, 1, 2].map(function (i) {
        return { id: 'practice-' + i, name: 'Room ' + (i + 1), people: names.slice(i * 3, i * 3 + 3).map(function (n) { return n + ' (pretend)'; }) };
      }) };
      clearInterval(practiceTimer);
      practiceTimer = setInterval(function () {
        if (!practice) { clearInterval(practiceTimer); return; }
        // The third room never saves, so a leader sees a quiet room flagged.
        var r = practice.rooms[Math.floor(Math.random() * 2)];
        practice.work[r.id] = (practice.work[r.id] || 0) + 1;
        practice.at[r.id] = Date.now();
        if (!practice.help && Date.now() > practice.ends - 2.5 * 60000) practice.help = practice.rooms[1].people[0];
        if (!box.querySelector('input:focus')) draw();
      }, 8000);
      draw();
    }
    function drawPractice() {
      var left = practice.ends - Date.now(), over = left <= 0;
      box.appendChild(el('h3', null, over ? 'Practice: coming back' : 'Practice: in breakouts'));
      box.appendChild(el('p', 'small', 'Pretend learners, in this panel only. No one else sees this.'));
      box.appendChild(el('p', 'small', over ? 'Time is up: every room’s panel would say come back now.' : Math.ceil(left / 1000) + ' seconds left in the rooms'));
      var ul = el('ul', 'breakouts-rooms');
      practice.rooms.forEach(function (r) {
        var li = el('li');
        li.appendChild(el('span', 'breakouts-room-name', r.name));
        li.appendChild(el('span', 'small', '3 of 3 there'));
        li.appendChild(el('span', 'small breakouts-names', r.people.join(', ')));
        var n = practice.work[r.id] || 0;
        if (n) li.appendChild(el('span', 'small', n + (n === 1 ? ' answer' : ' answers') + ' in their workbook'));
        // Practice runs three minutes, so a room is quiet after one.
        var act = L.roomActivity(practice.at[r.id] ? [{ what: 'Saved work', at: practice.at[r.id] }] : [], practice.started, Date.now(), 60000);
        if (act.text) li.appendChild(el('span', 'small breakouts-activity', act.text));
        if (act.quiet) { li.classList.add('is-quiet'); li.appendChild(el('strong', 'small breakouts-quiet', act.quietText)); }
        if (practice.help && r.people.indexOf(practice.help) >= 0) {
          li.classList.add('is-asking');
          li.appendChild(el('strong', 'breakouts-help', practice.help + ' asks you to come'));
          li.appendChild(button('Done', 'outline small', function () { practice.help = 'answered'; draw(); }));
        }
        ul.appendChild(li);
      });
      box.appendChild(ul);
      var endIt = button('End practice', 'outline', function () { practice = null; clearInterval(practiceTimer); draw(true); });
      if (!over) {
        var pstep = PC.stepper({ label: 'Time in the rooms', value: S.clock(Math.ceil(left / 1000)) + ' left', steps: [-1, 1, 5], ticking: true, onStep: function (n) { practice.ends = Math.max(Date.now() + 60000, practice.ends + n * 60000); draw(); } });
        var prow = callBackRows(left, function () { practice.ends = practice.ends - Date.now() <= 31000 ? Date.now() : Date.now() + 30000; draw(); }, [pstep, endIt]);
        box.appendChild(prow[0]); if (prow[1]) box.appendChild(prow[1]);
        clearInterval(stepTimer);
        stepTimer = setInterval(function () { if (!pstep.isConnected || !practice) { clearInterval(stepTimer); return; } pstep.value(S.clock(Math.max(0, Math.ceil((practice.ends - Date.now()) / 1000))) + ' left'); }, 1000);
      } else {
        var pacts = el('div', 'actions'); pacts.appendChild(endIt); box.appendChild(pacts);
      }
      if (!over) {
        var f = el('form', 'cohort-form breakouts-note');
        var lab = el('label', null, 'Message every room'), inp = el('input'); inp.type = 'text'; inp.maxLength = 200;
        lab.appendChild(inp); f.appendChild(lab);
        var go = PC.submit('Send to every room', 'outline small');
        f.appendChild(el('div', 'actions')).appendChild(go);
        if (practice.note) f.appendChild(el('p', 'small', 'Every room would see: \u201c' + practice.note + '\u201d'));
        f.addEventListener('submit', function (ev) { ev.preventDefault(); var t = inp.value.replace(/\s+/g, ' ').trim(); if (t) { practice.note = t.slice(0, 200); draw(); } });
        box.appendChild(f);
      }
    }

    function draw(keep) {
      var st = o.signals.state() || {}, presence = o.presence() || {};
      var open = keep === true;
      box.replaceChildren();
      if (practice && !st.rooms && !st.together) { drawPractice(); return; }
      var over = st.rooms && st.rooms.ends_at && Date.parse(st.rooms.ends_at) <= Date.now();
      if (over) clearTimeout(overTimer);
      else if (st.rooms && st.rooms.ends_at) { clearTimeout(overTimer); overTimer = setTimeout(function () { draw(); }, Math.max(1000, Date.parse(st.rooms.ends_at) - Date.now() + 500)); }
      // The actions sit under the heading, above the rooms, in one order, so
      // a room's lines growing never move them, and what takes the place of
      // a pressed button is never room-wide (ADDON-DESIGN.md, Controls in
      // the panel, rule 14; real call, December 4, 2026).
      if (st.rooms && !over) {
        box.appendChild(el('p', 'breakouts-state', 'In breakouts'));
        track(st, presence);
        var leftMs = (Date.parse(st.rooms.ends_at) || Infinity) - Date.now();
        // At thirty seconds left the call back becomes immediate; draw again then
        // (found in the breakout call: the label stayed "Call everyone back").
        clearTimeout(nowTimer);
        if (leftMs > 31000 && leftMs < Infinity) nowTimer = setTimeout(function () { if (!box.querySelector('select:focus, input:focus')) draw(); }, leftMs - 31000 + 300);
        // The stepper shows the time left, ticking, never the word Time (rule 16).
        var ends = Date.parse(st.rooms.ends_at);
        var leftText = function () { return isFinite(ends) ? S.clock(Math.max(0, Math.ceil((ends - Date.now()) / 1000))) + ' left' : 'No end set'; };
        var step = PC.stepper({ label: 'Time in the rooms', value: leftText(), steps: [-1, 1, 5], onStep: more, ticking: true });
        clearInterval(stepTimer);
        stepTimer = setInterval(function () { if (!step.isConnected) { clearInterval(stepTimer); return; } step.value(leftText()); }, 1000);
        var rows = callBackRows(leftMs, callBack, [step]);
        box.appendChild(rows[0]); if (rows[1]) box.appendChild(rows[1]);
        box.appendChild(list(presence, st));
        box.appendChild(placeBox(presence));
        box.appendChild(statusLine());
        box.appendChild(roomNoteForm(st));
        var sb = sendBox(false);
        if (sb) box.appendChild(sb);
        readWork();
        // Nothing tells this panel when a room saves, so it reads again while
        // the rooms run (found in the breakout test: the count never moved).
        // The same beat redraws, so how long ago, and a quiet room, stay true.
        if (!workTimer) workTimer = setInterval(function () {
          if (!o.signals.state().rooms) { clearInterval(workTimer); workTimer = null; return; }
          readWork();
          if (!box.querySelector('select:focus, input:focus')) draw();
        }, 15000);
      } else if (over || st.together || o.groups().some(function (g) { return g.breakout; })) {
        box.appendChild(el('p', 'breakouts-state', over || st.together ? 'Coming back' : 'Breakouts are over'));
        clearInterval(stepTimer);
        // Where Call everyone back was, words; End breakouts at the row's
        // other end, so a second press lands on nothing (rule 14).
        var waiting = roomsNow().reduce(function (n, g) { return n + L.arrived(g, presence).here.length; }, 0);
        var acts2 = el('div', 'actions breakouts-acts is-back');
        acts2.appendChild(el('p', 'small', waiting ? waiting + ' still in a room' : 'No one is in a room'));
        acts2.appendChild(button('End breakouts', 'outline', finish));
        box.appendChild(acts2);
        if (over || st.together) box.appendChild(list(presence, null));
      } else {
        var s = setup();
        s.open = open;
        box.appendChild(s);
      }
      endDue();
    }
    draw();
    readSetup(); listenSetup();
    return { draw: function () { if (!box.querySelector('select:focus, input:focus')) draw(!!box.querySelector('details[open]')); }, moreTime: moreTime };
  }
  window.Breakouts = { start: start, roomRow: roomRow, noteForm: noteForm, sendForm: sendForm, siteCheck: siteCheck, questionWriter: questionWriter, callBackRows: callBackRows, postRow: postRow, threadBox: threadBox, askChoice: askChoice };
})();
