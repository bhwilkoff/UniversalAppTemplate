// Ideas at Play's interactive teaching models as a tool in a call (Ben,
// November 28, 2026; Alexis Diamond approved the use under the site's own
// terms). The host picks a model and how it is used (ModelModes), and it goes
// on the main stage: each stage is its own page, running this site's copy of
// the model with a bridge to the call's room.
// The list is read from Ideas at Play's pages (tools/ideas-at-play/catalog.py),
// each model at its newest version, and every model is CC BY 4.0, so wherever
// one shows, its title, author, source, and licence show with it.
// ModelPicker.mount(box, { send(message), done(), use, uses, chose(use), current, how(use) })
// ModelPicker.controls(box, room, send, copies) the leader's row while a model is up;
//   copies, in a cohort: { list, peek, open(user), back() } (each learner's saved copy)
// ModelPicker.credit(url) -> Promise of { title, author, url } or null
(function (root) {
  var PC = root.PanelControls;
  // The list as Ideas at Play has it today, read daily by a Worker
  // (tools/ideas-at-play/worker; Ben, December 3, 2026), and this site's own
  // copy of it if the Worker does not answer within a few seconds.
  var LIVE = 'https://humanshaped-ideas.benwilkoff.workers.dev';
  var SRC = '/assets/ideas-at-play.json?v=20261203a';
  var PLAY = /^https:\/\/ideasatplay\.org\/play\/([a-z0-9-]{1,140})\?v=(\d{1,4})$/;
  var catalog = null;

  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function load() {
    if (!catalog) catalog = within(LIVE + '/catalog', 5000).then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then(function (d) { if (!d || !Array.isArray(d.models) || d.models.length < 10) throw new Error('short'); return d.models; })
      .catch(function () { return fetch(SRC).then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).then(function (d) { return d.models || []; }); });
    return catalog;
  }
  function within(url, ms) {
    var c = typeof AbortController === 'function' ? new AbortController() : null, t = c && setTimeout(function () { c.abort(); }, ms);
    return fetch(url, c ? { signal: c.signal } : {}).then(function (r) { clearTimeout(t); return r; }, function (e) { clearTimeout(t); throw e; });
  }
  function playUrl(m) { return 'https://ideasatplay.org/play/' + m.slug + '?v=' + m.v; }
  function pageUrl(m) { return 'https://ideasatplay.org/artifacts/' + m.slug; }
  function find(url) {
    var x = PLAY.exec(String(url || ''));
    if (!x) return Promise.resolve(null);
    return load().then(function (list) { return list.filter(function (m) { return m.slug === x[1]; })[0] || null; }, function () { return null; });
  }
  // The copy of a model's own file kept on this site (catalog.py), which a
  // shared model runs so its state can travel through the call's room.
  function copyOf(url) { return find(url).then(function (m) { return m && m.copy ? m.copy : null; }); }
  // A shared model's own file, at the version the session names, so every
  // stage in the call runs the same one: from the Worker, else this site's copy.
  function copyHtml(url) {
    var x = PLAY.exec(String(url || ''));
    return find(url).then(function (m) {
      if (!x || !m || !m.copy) throw new Error('no copy');
      function text(r) { if (!r.ok) throw new Error(String(r.status)); return r.text(); }
      return within(LIVE + '/copy/' + x[1] + '?v=' + x[2], 8000).then(text)
        .catch(function () { return fetch('/assets/ideas-at-play/' + x[1] + '.html').then(text); });
    });
  }
  // The one change our copy of a model gets: a bridge that hands its state
  // (window.artifact, the model's own interface for shared sessions) to the
  // stage, takes a state back, and can lock the page so a learner reads and
  // scrolls but cannot move it, as Ideas at Play's own read-only lock does.
  var BRIDGE = '<script>(function(){var last="";function send(){try{var s=JSON.stringify(window.artifact.getState());if(s!==last){last=s;parent.postMessage({hsModel:"state",state:s},"*");}}catch(e){}}' +
    'var locked=false,mo=null,EV=["pointerdown","pointerup","mousedown","mouseup","touchstart","touchend","click","dblclick","input","beforeinput","change","keydown","keypress","paste","drop","dragstart","contextmenu","submit"];' +
    // Keys that scroll still scroll; the wheel and a finger's scroll are never stopped.
    'function block(e){if(!locked)return;if(e.type==="keydown"&&/^(Arrow|Page|Home|End| $)/.test(e.key))return;e.stopImmediatePropagation();if(e.type!=="touchstart"&&e.type!=="touchend")e.preventDefault();}' +
    'EV.forEach(function(t){window.addEventListener(t,block,true);});' +
    'function dis(){document.querySelectorAll("input,select,textarea,button").forEach(function(n){if(locked){if(!n.disabled){n.disabled=true;n.setAttribute("data-hs-locked","");}}else if(n.hasAttribute("data-hs-locked")){n.disabled=false;n.removeAttribute("data-hs-locked");}});}' +
    'function lock(on){locked=!!on;document.documentElement.classList.toggle("hs-locked",locked);dis();if(locked&&!mo&&window.MutationObserver){mo=new MutationObserver(dis);mo.observe(document.body,{childList:true,subtree:true});}else if(!locked&&mo){mo.disconnect();mo=null;}}' +
    'window.addEventListener("message",function(e){var d=e.data;if(!d||e.source!==parent)return;if(d.hsModel==="lock")return lock(d.on);if(d.hsModel!=="set")return;try{last=d.state;window.artifact.setState(JSON.parse(d.state));last=JSON.stringify(window.artifact.getState());}catch(x){}});' +
    'function hook(n){var a=window.artifact;if(a&&a.onChange){a.onChange(send);parent.postMessage({hsModel:"ready"},"*");return;}' +
    // A model that gives and takes its state but never says it changed is
    // asked every 800 ms instead (two of Ideas at Play's models, measured
    // November 28, 2026).
    'if(n>=10&&a&&a.getState&&a.setState){setInterval(send,800);parent.postMessage({hsModel:"ready"},"*");return;}if(n<50)setTimeout(function(){hook(n+1);},200);}hook(0);})();<\/script>';
  function withBridge(html) {
    html = String(html || '');
    var at = html.toLowerCase().lastIndexOf('</body>');
    return at < 0 ? html + BRIDGE : html.slice(0, at) + BRIDGE + html.slice(at);
  }

  function credit(url) {
    return find(url).then(function (m) { return m ? { title: m.title, author: m.author, url: pageUrl(m) } : null; });
  }
  function matches(m, q) {
    if (!q) return true;
    var hay = (m.title + ' ' + (m.author || '') + ' ' + (m.about || '')).toLowerCase();
    return q.toLowerCase().split(/\s+/).filter(Boolean).every(function (w) { return hay.indexOf(w) >= 0; });
  }

  function mount(box, o) {
    var MM = root.ModelModes;
    var line = el('p', 'small'); line.setAttribute('role', 'status');
    // Who moves the model (ModelModes: the leader alone, everyone in one
    // model, or each person their own copy). A part that already has a model
    // (the session editor) opens on its own choice, and changing it applies
    // at once (o.how).
    var use = MM.useOf(o), current = PLAY.exec(String(o.current || ''));
    var how = el('div', 'model-how'); how.setAttribute('role', 'radiogroup'); how.setAttribute('aria-label', 'Who moves it');
    var group = 'model-how-' + Math.random().toString(36).slice(2, 7);
    // o.uses: the ways offered here (a breakout room has no leader to lead it).
    MM.USES.filter(function (u) { return !o.uses || o.uses.indexOf(u) >= 0; }).forEach(function (u) {
      var lab = el('label', 'check'), r = el('input'); r.type = 'radio'; r.name = group; r.checked = u === use;
      r.addEventListener('change', function () {
        if (!r.checked) return;
        use = u;
        if (o.chose) o.chose(u);
        if (!current || !o.how) return;
        find(o.current).then(function (m) {
          var can = !!(m && m.copy);
          o.how(can ? use : 'own');
          line.textContent = use !== 'own' && !can ? MM.WORDS.noCopy : '';
        });
      });
      lab.appendChild(r); lab.appendChild(document.createTextNode(' ' + MM.nameOf(u))); how.appendChild(lab);
    });
    box.appendChild(how);
    var search = el('input', 'model-search'); search.type = 'search'; search.placeholder = 'Find a model'; search.setAttribute('aria-label', 'Find a model');
    var list = el('ul', 'model-list');
    var credit = el('p', 'small model-source');
    credit.appendChild(document.createTextNode('From '));
    credit.appendChild(link('Ideas at Play', 'https://ideasatplay.org/'));
    credit.appendChild(document.createTextNode(', each '));
    credit.appendChild(link('CC BY 4.0', MM.LICENSE));
    box.appendChild(search); box.appendChild(list); box.appendChild(line); box.appendChild(credit);
    line.textContent = 'Loading the models…';
    load().then(function (models) {
      line.textContent = '';
      function draw() {
        list.replaceChildren();
        var shown = models.filter(function (m) { return matches(m, search.value.trim()); });
        // The part's own model first, marked, so it is clear which one it uses.
        if (current) shown.sort(function (a, b) { return (b.slug === current[1]) - (a.slug === current[1]); });
        if (!shown.length) list.appendChild(el('li', 'small', 'No model matches that.'));
        shown.forEach(function (m) {
          var li = el('li'), b = el('button', 'model-pick'); b.type = 'button';
          var mine = current && m.slug === current[1];
          if (mine) { b.classList.add('is-current'); b.setAttribute('aria-current', 'true'); }
          b.appendChild(el('span', 'model-title', m.title));
          if (mine) b.appendChild(el('span', 'model-by', 'In this part' + (+current[2] < m.v ? ', version ' + current[2] + ' (newest is ' + m.v + ')' : '')));
          if (m.author) b.appendChild(el('span', 'model-by', m.author));
          if (m.about) b.title = m.about;
          b.addEventListener('click', function () {
            var u = m.copy ? use : 'own';
            o.send({ t: 'site', url: playUrl(m), name: m.title.slice(0, 80), use: u, together: u === 'together' });
            line.textContent = u !== use ? MM.WORDS.noCopy : o.sentWords != null ? o.sentWords : 'On everyone’s stage.';
            if (o.done) o.done();
          });
          li.appendChild(b); list.appendChild(li);
        });
      }
      search.addEventListener('input', draw);
      draw();
    }, function () { line.textContent = 'The models could not be loaded. Try again in a minute.'; });
  }
  function link(text, href) { var a = el('a', null, text); a.href = href; a.target = '_blank'; a.rel = 'noopener'; return a; }

  // The leader's row while a model is up: how it is used now, one press to
  // let go or take it back, and, for copies each, how many are saved.
  // room is the call's room as RoomClient has it; send(message) reaches it.
  function controls(box, room, send, copies) {
    var MM = root.ModelModes;
    if (!MM || !room || !room.page || !PLAY.test(String(room.page.url || ''))) return;
    var use = MM.useOf(room.page), next = MM.nextUse(use);
    var row = el('div', 'actions');
    row.appendChild(el('span', 'small', MM.nameOf(use)));
    var b = PC.b(next.label, 'outline small', null, { icon: 'cube' });
    b.addEventListener('click', function () { send({ t: 'muse', use: next.use }); });
    row.appendChild(b);
    box.appendChild(row);
    if (use === 'own' && room.mcopies != null) box.appendChild(el('p', 'small', MM.savedLine(room.mcopies)));
    // A cohort's leaders open each learner's saved copy on their own stage,
    // as they read workbook answers (ADDON-DESIGN.md, Interactive models 6).
    if (use !== 'own' || !copies || !copies.list || !copies.list.length) return;
    var wrap = el('div', 'model-copies');
    if (root.UI && root.UI.visibility) wrap.appendChild(root.UI.visibility('staff', MM.WORDS.theirCopies));
    var names = el('div', 'open-picks is-row');
    copies.list.forEach(function (c) {
      var nb = PC.b(c.name, 'outline small', null, { icon: 'user' });
      nb.setAttribute('aria-pressed', String(copies.peek === c.user));
      if (c.updated) nb.title = 'Saved ' + new Date(c.updated).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
      nb.addEventListener('click', function () { if (copies.peek === c.user) copies.back(); else copies.open(c.user); });
      names.appendChild(nb);
    });
    wrap.appendChild(names);
    if (copies.peek) { var bb = PC.b(MM.WORDS.backToYours, 'outline small', null, { icon: 'arrow-u-up-left' }); bb.addEventListener('click', copies.back); wrap.appendChild(bb); }
    box.appendChild(wrap);
  }

  root.ModelPicker = { mount: mount, controls: controls, credit: credit, copyOf: copyOf, copyHtml: copyHtml, withBridge: withBridge, playUrl: playUrl, isModel: function (url) { return PLAY.test(String(url || '')); } };
})(typeof window !== 'undefined' ? window : this);
