// The run of show, drawn (research/notes/run-of-show-design.md, R1).
// One component for the Meet add-on's side panel and /live/, and for the
// teacher's view and the student's: the session as a timeline of scenes,
// the current scene open with what it needs, and everything else under
// "Any time in the show". The layout comes from ShowViewLib (assets/show-view-lib.js).
//
// It draws no data of its own. Each page keeps drawing its parts (the
// wings, the questions, the rooms, the cues) with the code it already
// has, and hands each part's element here with slot(key, element); this
// moves the element to where it belongs as the scenes change, so nothing
// a person was typing is redrawn or lost.
//
// ShowView.mount({ mount, parts, teaching, onPick(key), tools(key), stuck })
// returns { slot(key, element), count(key, n), update(currentKey),
// cues(container, { cardHref }) }.
// onPick is the teacher's "make this the current scene"; tools(key), if
// given, returns extra controls for a scene (the /live/ timers).
// Words by Claude, awaiting Ben's review.
(function () {
  var K = window.ShowViewLib;
  if (!K) return;

  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }

  function mount(opts) {
    var box = opts.mount, teaching = !!opts.teaching, parts = opts.parts || [];
    var slots = {}, wraps = {}, counts = {}, current = null;
    box.replaceChildren();
    box.classList.add('show');

    var head = el('div', 'show-head');
    var h = el('h2', null, 'The plan');
    head.appendChild(h);
    box.appendChild(head);

    var ol = el('ol', 'show-timeline');
    box.appendChild(ol);
    var items = {};
    var run = opts.run || null, info = {};

    // The scenes, drawn again whenever the run of show changes (a scene
    // edited, added, or moved). Each part of the view is moved out first
    // and put back by place(), so nothing a person was typing is lost.
    var notesOpenFor;
    function build(list) {
      notesOpenFor = undefined;
      Object.keys(wraps).forEach(function (k) { var w = wraps[k].box; if (w.parentNode) w.parentNode.removeChild(w); });
      ol.replaceChildren();
      items = {};
      K.scenes(list).forEach(function (s) {
        var li = el('li', 'show-scene');
        li.setAttribute('data-scene', s.key);
        var top = el('div', 'show-scene-head');
        var kind = el('p', 'show-kind', s.kindName);
        var mins = K.minutesText(s.minutes);
        if (mins) kind.appendChild(el('span', 'show-mins', mins));
        top.appendChild(kind);
        top.appendChild(el('h3', 'show-name', s.name));
        li.appendChild(top);
        // The part's own words, in plain view (JOURNEYS.md, the
        // walk-through audit); the kind's general line only when it has none.
        var words = String(s.what || '').split(/\n{2,}/).map(function (x) { return x.trim(); }).filter(Boolean);
        if (words.length) words.forEach(function (w) { li.appendChild(el('p', 'show-line', w)); });
        else li.appendChild(el('p', 'small show-line', s.kindLine));
        if (s.config && s.config.prompt) li.appendChild(el('p', 'show-prompt', s.config.prompt));
        // The current scene's clock, and the teacher's moves through the show.
        var bar = run ? runBar(s) : null;
        if (bar) li.appendChild(bar.box);
        // The leader's own notes for the part, which the stage leaves out:
        // open on the part that is on, and folded on the rest.
        var note = teaching && opts.notes ? opts.notes(s.key) : null, notes = null, slideNote = null;
        var deckNotes = teaching && s.slides;
        if (note || deckNotes) {
          notes = el('details', 'show-notes');
          notes.appendChild(el('summary', null, 'Your notes'));
          slideNote = el('p', 'show-slide-note');
          slideNote.hidden = true;
          notes.appendChild(slideNote);
          String(note || '').split(/\n{2,}/).map(function (x) { return x.trim(); }).filter(Boolean).forEach(function (w) { notes.appendChild(el('p', null, w)); });
          notes.hidden = !note;
          li.appendChild(notes);
        }
        var body = el('div', 'show-body');
        li.appendChild(body);
        var tools = el('div', 'actions show-tools');
        if (teaching && opts.onPick) {
          var pick = window.PanelControls.b(opts.nowBox ? 'Go' : 'Go to this part', 'outline small show-pick');
          if (opts.nowBox) pick.setAttribute('aria-label', 'Go to ' + s.name);
          pick.type = 'button';
          pick.addEventListener('click', function () { opts.onPick(s.key); });
          tools.appendChild(pick);
        }
        if (teaching && opts.tools) { var extra = opts.tools(s.key); if (extra) tools.appendChild(extra); }
        if (tools.children.length) li.appendChild(tools);
        if (teaching && run && run.canEdit) { var ed = editor(s); if (ed) li.appendChild(ed); }
        items[s.key] = { li: li, body: body, bar: bar, notes: notes, slideNote: slideNote, hasNote: !!note };
        ol.appendChild(li);
      });
    }

    // ------------------------------------------------------------------
    // Running the show (R3)
    // ------------------------------------------------------------------

    function btn(label, v, fn, extra) { return window.PanelControls.b(label, v, fn, extra); }

    // Shown on the current scene: its clock for everyone; for a teacher,
    // back and next, the clock's start and stop, and, when something else
    // is pinned on the main stage, the way back to following the scene.
    function runBar(s) {
      var box = el('div', 'show-run');
      box.hidden = true;
      var clock = el('p', 'show-clock');
      clock.setAttribute('aria-live', 'off');
      box.appendChild(clock);
      var place = el('p', 'small show-slide-place');
      place.hidden = true;
      box.appendChild(place);
      var pinned = el('p', 'small show-pinned');
      pinned.hidden = true;
      box.appendChild(pinned);
      var follow = null, clockBtn = null, nextBtn = null;
      if (teaching) {
        follow = btn('Show this part on the main stage again', 'outline show-follow', function () { if (run.onFollow) run.onFollow(); });
        follow.hidden = true;
        box.appendChild(follow);
        var acts = el('div', 'actions show-moves');
        acts.appendChild(btn('Back', 'outline show-back', function () { if (run.onStep) run.onStep(-1); }));
        nextBtn = btn('Next part', 'primary show-next', function () { if (run.onStep) run.onStep(1); });
        acts.appendChild(nextBtn);
        // The clock's own switch sits beside it, small, so Back and Next
        // keep one row in Meet's narrow panel.
        clockBtn = btn('Start', 'outline small show-clock-btn', function () { if (run.onClock) run.onClock(!info.clockOn); });
        var row = el('div', 'show-clock-row');
        box.insertBefore(row, clock);
        row.appendChild(clock); row.appendChild(clockBtn);
        // A running clock moves by half a minute either way.
        var less = btn('−30 sec', 'outline small show-clock-nudge', function () { if (run.onNudge) run.onNudge(-30); });
        var more = btn('+30 sec', 'outline small show-clock-nudge', function () { if (run.onNudge) run.onNudge(30); });
        less.setAttribute('aria-label', 'Take 30 seconds off the clock'); more.setAttribute('aria-label', 'Add 30 seconds to the clock');
        row.appendChild(less); row.appendChild(more);
        box.appendChild(acts);
      }
      return { box: box, clock: clock, pinned: pinned, place: place, next: nextBtn, follow: follow, clockBtn: clockBtn, nudges: clockBtn ? [less, more] : [], key: s.key };
    }

    function drawRun() {
      if (notesOpenFor !== current) {
        notesOpenFor = current;
        Object.keys(items).forEach(function (key) { if (items[key].notes) items[key].notes.open = key === current; });
      }
      Object.keys(items).forEach(function (key) {
        var b = items[key].bar;
        if (!b) return;
        var here = key === current;
        b.box.hidden = !here;
        if (!here) return;
        b.clock.textContent = info.left || (info.clockOn ? '' : (teaching ? 'Clock stopped' : ''));
        b.clock.classList.toggle('is-stopped', !info.left);
        b.clock.hidden = !b.clock.textContent;
        b.pinned.hidden = !info.pinned;
        b.pinned.textContent = info.pinned ? 'The main stage shows ' + info.pinned + ' instead of this part.' : '';
        if (b.follow) b.follow.hidden = !info.pinned;
        if (b.clockBtn) b.clockBtn.textContent = info.clockOn ? 'Stop' : 'Start';
        (b.nudges || []).forEach(function (n) { n.hidden = !info.clockOn || !run.onNudge; });
        var sl = info.slide;
        b.place.hidden = !sl;
        b.place.textContent = sl ? 'Slide ' + (sl.at + 1) + ' of ' + sl.count : '';
        if (b.next) b.next.textContent = sl ? sl.next : 'Next part';
        var it = items[key];
        if (it.slideNote) {
          var said = sl && sl.note ? sl.note : '';
          it.slideNote.textContent = said;
          it.slideNote.hidden = !said;
          it.notes.hidden = !said && !it.hasNote;
        }
      });
    }

    // Editing a scene in the moment: its title, minutes, the words the main
    // stage shows, and, for the kinds that have them, the prompt and a
    // question's choices. The teacher's own main stage shows the words as
    // they type; saving shows them to everyone at once. A session running
    // on the five-part hour first makes a run of show of its own.
    function editor(s) {
      var mode = run.canEdit(s.key);
      if (!mode) return null;
      var d = el('details', 'show-edit');
      d.appendChild(el('summary', null, 'Edit this part'));
      if (mode === 'parts') {
        d.appendChild(el('p', 'small', 'Running on the five-part hour.'));
        var msg0 = el('p', 'small'); msg0.setAttribute('role', 'status');
        var make = btn('Give this week its own run of show', 'outline', function () {
          make.disabled = true; msg0.textContent = 'Making it…';
          Promise.resolve(run.onStartOwn()).then(function (err) { make.disabled = false; msg0.textContent = err ? 'Not made: ' + err : ''; });
        });
        d.appendChild(el('div', 'actions')).appendChild(make);
        d.appendChild(msg0);
        return d;
      }
      // Slides are edited on the slide, in a window wide enough for it.
      if (opts.editSlides && ['talk', 'reflection'].indexOf(s.kind) >= 0) {
        d.appendChild(el('div', 'actions')).appendChild(btn('Edit the slides', 'outline', function () { opts.editSlides(s.key); }));
      }
      var f = el('form', 'show-edit-form');
      var start = K.editFields(s), have = K.editable(s.kind, s.config);
      function field(name, label, kind, hint) {
        var l = el('label');
        l.appendChild(document.createTextNode(label));
        if (hint) l.appendChild(el('span', 'hint', hint));
        var input = kind === 'area' ? el('textarea') : el('input');
        if (kind === 'area') input.rows = name === 'body' ? 3 : 4;
        if (kind === 'number') { input.type = 'number'; input.min = '1'; input.max = '240'; input.inputMode = 'numeric'; }
        input.name = name;
        input.value = start[name];
        l.appendChild(input);
        f.appendChild(l);
      }
      field('title', 'Title', 'text');
      field('minutes', 'Minutes', 'number');
      if (have.slides) field('body', 'What the plan says', 'area', 'The main stage shows the slides, once there are any.');
      else field('body', 'What the main stage says', 'area', 'A few lines, with a blank line between them.');
      if (have.slides) {
        start.slides = (opts.deck && opts.deck(s.key)) || s.slides || '';
        field('slides', 'Slides', 'area');
        f.elements.slides.rows = 10;
        if (window.SlideEditor) window.SlideEditor.attach({ input: f.elements.slides });
      }
      if (have.prompt) field('prompt', s.kind === 'question' ? 'The question' : 'The prompt', 'area');
      if (have.options) field('options', 'Choices', 'area', 'One to a line, two to eight. Leave empty for an answer in their own words.');
      var msg = el('p', 'small'); msg.setAttribute('role', 'status');
      var acts = el('div', 'actions');
      var save = PC.submit('Show it to everyone', 'primary');
      acts.appendChild(save);
      acts.appendChild(btn('Put it back as it was', 'outline', function () {
        Object.keys(start).forEach(function (k) { if (f.elements[k]) f.elements[k].value = start[k]; });
        if (run.onDraft) run.onDraft(s.key, null);
        msg.textContent = '';
      }));
      f.appendChild(acts);
      f.appendChild(msg);
      function values() {
        var v = {};
        Object.keys(start).forEach(function (k) { v[k] = f.elements[k] ? f.elements[k].value : start[k]; });
        // The leader's own stage shows the slide being written.
        if (f.elements.slides && window.SlidesLib) v.slide_at = window.SlidesLib.slideAt(f.elements.slides.value, f.elements.slides.selectionStart);
        return v;
      }
      f.addEventListener('input', function () { if (run.onDraft) run.onDraft(s.key, values()); msg.textContent = 'Your own main stage shows this as you type. Everyone else sees it when you choose Show it to everyone.'; });
      f.addEventListener('submit', function (ev) {
        ev.preventDefault();
        save.disabled = true; msg.textContent = 'Saving…';
        Promise.resolve(run.onSave(s.key, values())).then(function (err) {
          save.disabled = false;
          msg.textContent = err ? 'Not shown yet: ' + err : 'Everyone sees it now.';
          if (!err && run.onDraft) run.onDraft(s.key, null);
        });
      });
      d.appendChild(f);
      return d;
    }

    // Before the first scene, or when the parts are not known, the
    // current scene's parts wait in a box of their own above the list.
    var before = el('div', 'show-body show-before');
    box.insertBefore(before, ol);

    var any = el('section', 'show-anytime');
    any.appendChild(el('h2', null, 'Also in this session'));
    var anyList = el('div', 'show-anytime-list');
    any.appendChild(anyList);
    box.appendChild(any);

    // A student's way out when stuck (curriculum C7): the stuck library's
    // page for the move this week leads with (CurriculumPagesLib.stuckFor).
    if (!teaching && opts.stuck && opts.stuck.url) {
      var stuck = el('p', 'small show-stuck');
      stuck.appendChild(document.createTextNode('Stuck? Ask yourself one question first, then try what '));
      var sa = el('a', null, 'the stuck pages');
      sa.href = opts.stuck.url;
      sa.target = '_blank';
      sa.rel = 'noopener';
      stuck.appendChild(sa);
      stuck.appendChild(document.createTextNode(' suggest, and bring it to your group if it is still stuck after twenty minutes.'));
      box.appendChild(stuck);
    }


    // Each part of the view is wrapped once, in a details whose summary is
    // its name (and count) and whose first line says what it is for.
    function wrapFor(key) {
      if (wraps[key]) return wraps[key];
      var t = K.slotText(key, teaching);
      var d = el('details', 'show-slot');
      d.setAttribute('data-slot', key);
      var sum = el('summary');
      sum.appendChild(el('span', 'show-slot-name', t.name));
      var badge = el('span', 'show-count'); badge.hidden = true;
      sum.appendChild(badge);
      d.appendChild(sum);
      wraps[key] = { box: d, badge: badge, name: t.name };
      return wraps[key];
    }

    // A part hidden by its own page (no rooms yet, no thread) hides here
    // too, and comes back when its page shows it.
    var watch = window.MutationObserver ? new MutationObserver(function (list) {
      list.forEach(function (m) {
        var key = m.target.getAttribute && m.target.getAttribute('data-show-slot');
        if (key && wraps[key]) wraps[key].box.hidden = !!m.target.hidden;
      });
      sync();
    }) : null;

    function slot(key, element) {
      if (!element) return;
      slots[key] = element;
      element.setAttribute('data-show-slot', key);
      var w = wrapFor(key);
      if (element.parentNode !== w.box) w.box.appendChild(element);
      w.box.hidden = !!element.hidden;
      if (watch) watch.observe(element, { attributes: true, attributeFilter: ['hidden'] });
      place();
    }

    function count(key, n) {
      var had = counts[key] || 0;
      counts[key] = n || 0;
      if (key === 'questions' && !had !== !counts[key]) place();
      var w = wraps[key];
      if (!w) return;
      w.badge.hidden = !counts[key];
      w.badge.textContent = counts[key] ? String(counts[key]) : '';
      w.box.querySelector('summary').setAttribute('aria-label', w.name + (counts[key] ? ', ' + counts[key] : ''));
    }

    build(parts);

    function place() {
      // A page can say a part does not apply (no groups, so no rooms).
      var off = opts.unavailable ? opts.unavailable() : [];
      var l = K.layout(parts, current || null, { teaching: teaching, available: Object.keys(slots).filter(function (k) { return off.indexOf(k) < 0; }) });
      off.forEach(function (k) { if (wraps[k]) wraps[k].box.hidden = true; });
      var target = opts.nowBox || (current && items[current] ? items[current].body : before);
      // In the new frame a leader's cues are tools, not part of the moment.
      if (opts.nowBox) {
        var cues = l.now.filter(function (k) { return k.indexOf('cue-') === 0 && k !== 'cue-stage'; });
        l.now = l.now.filter(function (k) { return cues.indexOf(k) < 0; });
        l.anytime = cues.concat(l.anytime);
      }
      // A learner's open question leads Now whatever the part, never a closed
      // heading under Mine (Week 2: nobody could find where to answer).
      // A leader's too: the answers coming in belong to this moment, not Tools.
      if (opts.nowBox && counts.questions > 0 && slots.questions && off.indexOf('questions') < 0) {
        l.anytime = l.anytime.filter(function (k) { return k !== 'questions'; });
        l.now = ['questions'].concat(l.now.filter(function (k) { return k !== 'questions'; }));
      }
      l.now.forEach(function (key) {
        var w = wraps[key].box;
        if (key === 'questions' && opts.nowBox && !teaching) { if (target.firstChild !== w) target.insertBefore(w, target.firstChild); w.open = true; return; }
        // A leader's cue (a card, rooms, the presenter) waits closed until
        // it is wanted; what the part itself needs opens.
        // Who presents is the Showing part's own control: on a leader's card
        // it leads the part's section (opts.partBox), never Everyone.
        if (key === 'cue-stage' && opts.partBox) { if (opts.partBox.firstChild !== w) opts.partBox.insertBefore(w, opts.partBox.firstChild); w.open = true; return; }
        if (w.parentNode !== target) { target.appendChild(w); w.open = !!opts.nowBox || key.indexOf('cue-') !== 0; }
        else target.appendChild(w);
      });
      l.anytime.forEach(function (key) {
        var w = wraps[key].box, side = opts.anyBox || anyList;
        if (w.parentNode !== side) { side.appendChild(w); w.open = false; }
        else side.appendChild(w);
      });
      sync();
    }

    // The empty "Any time" box and the empty before-box stay out of sight.
    function sync() {
      any.hidden = !Array.prototype.some.call(anyList.children, function (c) { return !c.hidden; });
      before.hidden = !Array.prototype.some.call(before.children, function (c) { return !c.hidden; });
    }

    // update(key) marks the current scene; with the show running (R3),
    // update(key, { left, clockOn, pinned }) also says its clock and what
    // the main stage shows instead of it, if anything.
    function update(key, more) {
      current = key || null;
      if (more) info = more;
      drawRun();
      K.timeline(parts, current).forEach(function (s) {
        var it = items[s.key];
        if (!it) return;
        it.li.classList.toggle('is-done', s.state === 'done');
        it.li.classList.toggle('is-now', s.state === 'now');
        it.li.classList.toggle('is-next', s.state === 'next');
        it.li.classList.toggle('is-later', s.state === 'later');
        if (s.state === 'now') it.li.setAttribute('aria-current', 'step'); else it.li.removeAttribute('aria-current');
        var pick = it.li.querySelector('.show-pick');
        if (pick) pick.hidden = s.state === 'now';
      });
      place();
    }

    // The teacher's cues (SignalsLib.controlsHtml), each to the scene it
    // belongs to, with the card's way onto everyone's main stage.
    function cues(container, o) {
      if (!container) return;
      container.querySelectorAll('[data-cue]').forEach(function (cue) {
        var key = cue.getAttribute('data-cue');
        if (key === 'card' && o && o.cardHref && !cue.querySelector('[data-card-page]')) {
          var p = el('p', 'small');
          p.appendChild(document.createTextNode('To put the card on the main stage of everyone’s Meet, open '));
          var a = el('a', null, 'the card page'); a.href = o.cardHref; a.target = '_blank'; a.rel = 'noopener'; a.setAttribute('data-card-page', '');
          p.appendChild(a); p.appendChild(document.createTextNode(' and present that tab.'));
          cue.appendChild(p);
        }
        slot('cue-' + key, cue);
      });
    }

    // The run of show changed (R3): draw its scenes again, keep each part
    // of the view, and mark the current scene.
    function setScenes(list, key, more) {
      parts = list || [];
      build(parts);
      update(key === undefined ? current : key, more);
    }

    // Just the clock, once a second, without moving anything.
    function tick(more) {
      if (more) info = Object.assign({}, info, more);
      drawRun();
    }

    return { slot: slot, count: count, update: update, cues: cues, setScenes: setScenes, tick: tick };
  }

  window.ShowView = { mount: mount };
})();
