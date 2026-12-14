// Open rooms' tools in a cohort's call (ADDON-DESIGN.md, "Open rooms' tools in
// cohort sessions"): Show a website, a clock, Propose and vote, and stances.
// They ride the call's own room (RoomClient, keyed to the Meet code), as in an
// open room, while everything else in the session stays with the cohort. Each
// person's panel sends its own stage what the room shows.
// CohortRoom.start({ code, teaching, name, onChange }) -> { state, send, siteTool, clockTool, voteTool, learnerNow, stanceRow, close }
(function () {
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  // Controls come from PanelControls (ADDON-DESIGN.md, "Controls in the panel").
  var PC = window.PanelControls;
  function btn(label, v, fn, extra) { return PC.b(label, v, fn, extra); }
  function field(tag, label, value) { var i = el(tag); i.setAttribute('aria-label', label); i.placeholder = label; if (value) i.value = value; return i; }

  function start(o) {
    var R = window.RoomLib, room = null, you = null, started = false;
    var client = window.RoomClient.connect({ code: o.code, role: o.teaching ? 'host' : 'guest', name: o.name || '', on: {
      welcome: function (m) { you = m.you; },
      room: function (r) {
        room = r;
        // A leader's panel opens the call's room as it arrives, so stances
        // count from the start, and takes it back if no host is here.
        if (o.teaching && !r.on && !started) { started = true; client.send({ t: 'start', title: o.title || '' }); }
        if (o.teaching && r.canTakeOver) client.send({ t: 'claim' });
        if (typeof pressStances === 'function') pressStances();
        if (o.onChange) o.onChange();
      }
    } });
    function isHost() { return !!(room && room.on && room.host === you); }
    function send(m) {
      if (o.teaching && (!room || !room.on)) { started = true; client.send({ t: 'start', title: o.title || '' }); }
      client.send(m);
    }
    function showing() { return room && room.on && (room.show === 'page' || room.show === 'board' || (room.show === 'video' && room.video) || (room.show === 'card' && room.card)) ? room.show : null; }
    function takeDown() { client.send({ t: 'show', show: 'welcome' }); }

    // A model from Ideas at Play on every stage, used one of three ways
    // (ModelModes), and while it is up the leader's row to change that.
    // The choice of how a model is used outlives every redraw: while one is
    // up, the radios show how it is used now; before, the leader's last pick.
    var modelUse = null;
    function modelTool(box, done) {
      var up = room && room.on && room.show === 'page' && room.page && window.ModelPicker && window.ModelPicker.isModel(room.page.url);
      var use = window.ModelModes ? window.ModelModes.pickerUse(up ? room.page : null, modelUse) : null;
      if (up) {
        var row = el('div', 'actions');
        row.appendChild(el('span', 'small', 'Showing ' + (room.page.name || 'a model')));
        row.appendChild(btn('Take it down', 'outline small', takeDown));
        box.appendChild(row);
        window.ModelPicker.controls(box, room, send, o.copies ? o.copies(room) : null);
      }
      if (window.ModelPicker) window.ModelPicker.mount(box, { send: send, done: done, use: use, chose: function (u) { modelUse = u; } });
    }
    // Show a website: any link pasted whole, worked out as open rooms do.
    function siteTool(box, done) {
      var line = el('p', 'small'); line.setAttribute('role', 'status');
      var f = el('form', 'open-add'), u = field('input', 'Paste the website’s address'); u.inputMode = 'url'; u.autocomplete = 'off';
      var go = PC.submit('Show', 'outline');
      f.appendChild(u); f.appendChild(go);
      function showUrl(href, name) {
        line.textContent = 'Checking that it can be shown…';
        return fetch(window.MEET_ADDON.rooms + '/frame?url=' + encodeURIComponent(href)).then(function (r) { return r.json(); }).then(function (c) {
          if (c.ok) { send({ t: 'site', url: c.url || href, name: name || '' }); line.textContent = 'On everyone’s stage.'; u.value = ''; if (done) done(); return; }
          // In Zoom a site off the app's allow list is refused here (zoom-links.js):
          // it goes up as a tab, as an open room's does, which each person opens.
          if (c.why === 'refuses' && c.zoom) { send({ t: 'site', url: href, name: name || '', tab: true }); line.textContent = 'Zoom can’t show it here, so everyone has its link.'; u.value = ''; if (done) done(); return; }
          line.textContent = c.why === 'address' ? 'That address cannot be shown here.'
            : c.why === 'refuses' ? 'That site does not allow itself to be shown inside another page. Share your screen to show it instead.'
            : 'That site did not answer. Check the link and try again.';
        }, function () { line.textContent = 'The check did not answer. Try again in a minute.'; });
      }
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var x = R.siteOf(u.value);
        if (!x) { line.textContent = 'That link could not be read. Paste the whole address.'; return; }
        if (x.kind === 'repo' || x.kind === 'user') {
          line.textContent = 'Looking…';
          var path = x.kind === 'repo' ? 'repos/' + x.owner + '/' + x.repo : 'users/' + encodeURIComponent(x.owner) + '/repos?per_page=100&sort=pushed';
          fetch('https://api.github.com/' + path, { headers: { Accept: 'application/vnd.github+json' } }).then(function (r) {
            if (r.status === 404) throw new Error('GitHub cannot find that. It needs to be public.');
            if (!r.ok) throw new Error('GitHub did not answer. Try again in a minute.');
            return r.json();
          }).then(function (info) {
            var list = Array.isArray(info) ? info.filter(function (s) { return s.has_pages && !s.private; }) : [info];
            var site = list.filter(function (s) { return s.has_pages; })[0];
            if (!site) throw new Error(x.kind === 'repo' ? 'That repository has no website yet.' : 'No GitHub Pages sites yet.');
            showUrl(R.pagesUrl({ owner: site.owner.login, repo: site.name, homepage: site.homepage }, x.path), site.name);
          }).catch(function (err) { line.textContent = err.message; });
          return;
        }
        showUrl(x.url, '');
      });
      box.appendChild(f);
      box.appendChild(line);
      if (room && room.on && room.show === 'page' && room.page) {
        var row = el('div', 'actions');
        row.appendChild(el('span', 'small', 'Showing ' + (room.page.name || 'a website')));
        row.appendChild(btn('Take it down', 'outline small', takeDown));
        box.appendChild(row);
      }
    }

    // A clock: the whole stage when it is clear, a small pill over anything else.
    function clockTool(box) {
      var label = field('input', 'What it is for, optional'); label.maxLength = 80;
      box.appendChild(label);
      var row = el('div', 'open-picks is-row');
      [1, 2, 3, 5, 10].forEach(function (m) {
        row.appendChild(btn(m + ' min', 'outline', function () { send({ t: 'clock', seconds: m * 60, label: label.value }); }));
      });
      box.appendChild(row);
      if (room && room.clock) {
        var run = el('div', 'open-picks is-row');
        run.appendChild(btn('−30 sec', 'outline small', function () { send({ t: 'clockAdd', seconds: -30 }); }));
        run.appendChild(btn('+30 sec', 'outline small', function () { send({ t: 'clockAdd', seconds: 30 }); }));
        run.appendChild(btn('Stop the clock', 'outline small', function () { send({ t: 'clock', seconds: 0 }); }));
        box.appendChild(run);
      }
    }

    function noteList(box, host) {
      var ul = el('ul', 'open-notes');
      (room.notes || []).slice().sort(function (a, b) { return b.votes.length - a.votes.length; }).forEach(function (n) {
        var li = el('li');
        li.appendChild(el('span', null, n.text));
        var v = btn(n.votes.length ? String(n.votes.length) : 'Vote', 'open-vote', function () { send({ t: 'vote', id: n.id }); });
        v.setAttribute('aria-pressed', String(n.votes.indexOf(you) >= 0));
        v.setAttribute('aria-label', 'Vote for this. ' + n.votes.length + ' so far.');
        li.appendChild(v);
        if (host || n.by === you) li.appendChild(btn('Remove', 'text', function () { send({ t: 'unnote', id: n.id }); }));
        // Questions for everyone (ADDON-DESIGN.md): the host answers one at a
        // time, its words alone on every stage.
        if (host) {
          var up = room.show === 'card' && room.card === n.text;
          if (!up) li.appendChild(btn('Answer now', 'text', function () { send({ t: 'card', body: n.text }); }));
          else {
            li.appendChild(btn('Back to the questions', 'text', function () { send({ t: 'show', show: 'board' }); }));
            li.appendChild(btn('Done', 'text', function () { send({ t: 'unnote', id: n.id }); send({ t: 'show', show: 'board' }); }));
          }
        }
        ul.appendChild(li);
      });
      box.appendChild(ul);
    }
    function proposeForm(box) {
      var q = room && R.isQuestions(room.board);
      var f = el('form', 'open-add'), i = field('input', q ? 'Ask a question' : 'Propose an idea'); i.maxLength = 280;
      var s = PC.submit(q ? 'Ask' : 'Propose', 'outline');
      f.appendChild(i); f.appendChild(s);
      f.addEventListener('submit', function (e) { e.preventDefault(); if (i.value.trim()) send({ t: 'note', text: i.value }); i.value = ''; });
      box.appendChild(f);
    }

    // Propose and vote: the leader's prompt opens it; everyone proposes ideas
    // and votes for the ones they would choose.
    function voteTool(box) {
      var open = room && room.on && room.show === 'board';
      var f = el('form', 'open-add'), p = field('input', 'What should everyone propose?', room && room.board ? room.board : ''); p.maxLength = 500;
      var s = PC.submit(open ? 'Change the prompt' : 'Open it', 'outline', { icon: open ? 'pencil-simple' : 'paper-plane-right' });
      f.appendChild(p); f.appendChild(s);
      f.addEventListener('submit', function (e) { e.preventDefault(); if (p.value.trim()) send({ t: 'board', prompt: p.value }); });
      box.appendChild(f);
      if (!open) box.appendChild(btn('Ask for questions', 'outline small', function () { send({ t: 'board', prompt: R.QUESTIONS }); }));
      if (room && room.board && !open) box.appendChild(btn('Show it again', 'outline small', function () { send({ t: 'show', show: 'board' }); }));
      // While a question from the list is answered on the stage, the list stays.
      var answering = !!(room && room.on && room.show === 'card' && (room.notes || []).some(function (n) { return n.text === room.card; }));
      if (answering) noteList(box, true);
      if (open) {
        proposeForm(box);
        noteList(box, true);
        var row = el('div', 'actions');
        row.appendChild(btn('Take it off the stage', 'outline small', takeDown));
        row.appendChild(btn(R.isQuestions(room.board) ? 'Clear the questions' : 'Clear the ideas', 'text', function () { send({ t: 'clear' }); }));
        box.appendChild(row);
      }
    }

    // What a learner does while Propose and vote is open.
    function learnerNow(box) {
      if (!room || !room.on || room.show !== 'board') return false;
      box.appendChild(el('p', 'p2-label', room.board));
      proposeForm(box);
      noteList(box, false);
      return true;
    }

    function stanceRow(box) {
      var R2 = window.ReactLib;
      if (!R2 || !R2.STANCES) return;
      var row = el('div', 'p2-stances');
      R2.STANCES.forEach(function (st) {
        var b = btn(st.label, 'outline small', function () { mineStance = mineStance === st.id ? null : st.id; send({ t: 'stance', stance: st.id }); pressStances(); });
        b.setAttribute('data-stance-id', st.id);
        row.appendChild(b);
      });
      stanceRows.push(row);
      box.appendChild(row);
      pressStances();
    }
    // Stances are the leader's to open, and each opening starts at zero
    // (Week 2: "Agree 1" stayed on the stage for the whole session).
    function stancesOpen() { return !!(room && room.on && room.stancesOpen); }
    // Which stance this person chose, so their button stays pressed; a new
    // opening starts everyone at none.
    var mineStance = null, stanceRows = [], wasOpen = false;
    function pressStances() {
      var open = stancesOpen();
      if (open !== wasOpen) { mineStance = null; wasOpen = open; }
      stanceRows.forEach(function (r) { r.querySelectorAll('[data-stance-id]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-stance-id') === mineStance)); }); });
    }
    function setStances(open) { send({ t: 'stances', open: !!open }); }

    // What this person's stage shows from the room, or null to show the cohort's own view.
    function view(part) {
      if (!room || !room.on) return null;
      var clockPart = room.clock ? { key: 'clock', name: room.clock.label || '', endsAt: room.clock.endsAt } : null;
      // A page for everyone to open in their own tab is a card, never framed
      // (open rooms do the same, room-lib.js; in Zoom, sites off the allow list).
      if (room.show === 'page' && room.page && room.page.tab && /^https:\/\//.test(room.page.url || '')) {
        var th = ''; try { th = new URL(room.page.url).hostname.replace(/^www\./, ''); } catch (e) {}
        return { mode: 'tab', part: clockPart || part, who: room.page.name || th, url: room.page.url, name: th };
      }
      if (room.show === 'page' && room.page && room.page.url) return { mode: 'page', part: clockPart || part, page: { url: room.page.url, v: room.page.v || 0, name: room.page.name || '', together: room.page.together === true, use: room.page.use || null, lead: isHost() }, mstate: room.mstate || null, html: null };
      // Video together: the stage reaches the call's room itself, for the
      // room's clock and to report how it is following (video-stage.js).
      if (room.show === 'video' && room.video) return { mode: 'video', part: clockPart || part, video: room.video, room: o.code, lead: isHost() };
      var asking = R.isQuestions(room.board);
      if (room.show === 'board') return { mode: 'roomboard', part: clockPart || part, prompt: room.board || '', questions: asking, notes: (room.notes || []).map(function (n) { return { id: n.id, text: n.text, name: asking ? '' : n.name || '', votes: n.votes.length, mine: n.votes.indexOf(you) >= 0, by: n.by === you }; }), host: isHost() };
      // A question answered now (Questions for everyone), or any card the room puts up.
      if (room.show === 'card' && room.card) return { mode: 'card', part: clockPart || part, card: { body: room.card } };
      return null;
    }
    function clockPart() { return room && room.on && room.clock ? { key: 'clock', name: room.clock.label || '', endsAt: room.clock.endsAt } : null; }
    function stance() { return stancesOpen() ? Object.assign({ open: true }, room.stance || {}) : null; }

    // A part of a kind a Live presentation also runs (a website, a model,
    // instructions, a timer, Propose and vote) goes up on the stage when the
    // leader arrives at it, through the same messages (SessionPlan.messages),
    // so a cohort session and a Drive session run alike.
    function runPart(scene) {
      var SP = window.SessionPlan, SC = window.ScenePart;
      if (!o.teaching || !SP || !SC || !scene || ['vote', 'site', 'model', 'card', 'clock'].indexOf(scene.kind) < 0) return;
      var p = SC.partOf(scene, []), msgs = p ? SP.messages(p, scene.id) : [];
      if (!msgs.length) return;
      var m = msgs[0];
      if (m.t !== 'site') return msgs.forEach(send);
      fetch(window.MEET_ADDON.rooms + '/frame?url=' + encodeURIComponent(m.url)).then(function (r) { return r.json(); }).then(function (c) {
        if (c.ok) send(Object.assign({}, m, { url: c.url || m.url }));
        else if (c.why === 'refuses' && c.zoom) send(Object.assign({}, m, { tab: true }));
      }, function () {});
    }

    return { runPart: runPart, state: function () { return room; }, you: function () { return you; }, send: send, showing: showing, takeDown: takeDown,
      siteTool: siteTool, modelTool: modelTool, clockTool: clockTool, voteTool: voteTool, learnerNow: learnerNow, stanceRow: stanceRow, stancesOpen: stancesOpen, setStances: setStances, mineStance: function () { return mineStance; },
      view: view, clockPart: clockPart, stance: stance, close: function () { client.close(); } };
  }
  window.CohortRoom = { start: start };
})();
