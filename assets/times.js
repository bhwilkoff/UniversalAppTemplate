// Finding a weekly time (/times/#<token>): anyone with the link answers
// without an account. The database checks the token and each answer's
// secret (migration 20261009010000); this page only asks. The answer's id
// and secret stay in this browser, and in the private link the page
// offers, so the person can change or take back what they said.
(function () {
  var root = document.querySelector('[data-times]');
  if (!root || !window.supabase || !window.HUB || !window.TimesLib || !window.TimesGrid) return;
  var T = window.TimesLib, G = window.TimesGrid;
  var db = window.supabase.createClient(window.HUB.url, window.HUB.key, { auth: { persistSession: false } });
  var anon = db;
  // A session's poll, for someone signed in (migration 20261218010000): the
  // answer is theirs by account, with no name or email to type.
  var user = null, profile = null;
  function signedIn() { return !!user; }
  var form = root.querySelector('[data-form]');
  var poll = null, link = null, mine = null, tally = null, invite = null, table = null, dragTo = null;
  var marks = {};
  // Times the person changed by hand, which a calendar check never changes.
  var touched = {};
  var zone = G.myZone();

  function $(sel) { return root.querySelector(sel); }
  function show(state) {
    root.querySelectorAll('.times-state').forEach(function (s) { s.hidden = s.getAttribute('data-state') !== state; });
  }
  function said(e) { return e && e.message ? e.message : String(e || 'no details'); }
  function status(text) { $('[data-say]').textContent = text || ''; }

  var KEY = function () { return 'hs-times-' + link.token; };
  function remembered() {
    try { return JSON.parse(localStorage.getItem(KEY()) || 'null'); } catch (e) { return null; }
  }
  function remember(a) {
    try { if (a) localStorage.setItem(KEY(), JSON.stringify(a)); else localStorage.removeItem(KEY()); } catch (e) { /* private window: the link still works */ }
  }

  function mode() { return form.querySelector('input[name="mode"]:checked').value; }

  function hostAt(slot) {
    if ((poll.host_works || []).indexOf(slot) >= 0) return 'works';
    if ((poll.host_if_need_be || []).indexOf(slot) >= 0) return 'if_need_be';
    return null;
  }
  function cell(slot) {
    var m = marks[slot];
    var c = { pressed: m === 'works' ? 'true' : m === 'if_need_be' ? 'mixed' : 'false', disabled: !poll.open };
    c.cls = m === 'works' ? 'works' : m === 'if_need_be' ? 'maybe' : '';
    c.label = m === 'works' ? 'works for you' : m === 'if_need_be' ? 'if need be' : 'not marked';
    var h = hostAt(slot);
    if (h) {
      c.cls += h === 'works' ? ' host-yes' : ' host-maybe';
      c.label += ', ' + poll.teacher + (h === 'works' ? ' can make it' : ' could if need be');
    }
    var busy = cal.busy();
    if (busy && busy.busy[slot]) {
      c.cls += ' busy';
      c.label += ', busy on your calendar ' + (busy.busy[slot] === busy.weeks ? 'every week' : 'in ' + busy.busy[slot] + ' of ' + busy.weeks + ' weeks');
    }
    if (tally) {
      var n = (tally.works[slot] || 0), k = (tally.if_need_be[slot] || 0);
      c.text = n + k ? String(n + k) : '';
      c.label += ', ' + n + ' can make it' + (k ? ' and ' + k + ' if need be' : '');
    }
    return c;
  }
  function toggle(slot) {
    touched[slot] = true;
    var want = mode();
    marks[slot] = marks[slot] === want ? null : want;
    if (!marks[slot]) delete marks[slot];
    G.refresh(table, cell);
  }
  function drag(slot, first) {
    touched[slot] = true;
    if (first) dragTo = marks[slot] === mode() ? null : mode();
    if (dragTo) marks[slot] = dragTo; else delete marks[slot];
    G.refresh(table, cell);
  }
  function draw() {
    table = G.render($('[data-grid]'), {
      poll: poll, zone: zone, cell: cell, onCell: toggle, onDrag: drag,
      caption: (T.isDates(poll) ? 'Times, in ' : 'Weekly times, in ') + T.zoneName(zone)
    });
    var theirs = zone !== poll.time_zone;
    $('[data-zone-line]').textContent = theirs
      ? 'The leader set these times in ' + T.zoneName(poll.time_zone) + '.'
      : '';
    $('[data-count-line]').hidden = !tally;
    var key = $('[data-host-key]'), hasHost = (poll.host_works || []).length + (poll.host_if_need_be || []).length > 0;
    key.hidden = !hasHost;
    if (hasHost) {
      key.replaceChildren();
      var a = document.createElement('span'), b = document.createElement('span');
      a.innerHTML = '<i class="dot" aria-hidden="true"></i>';
      a.appendChild(document.createTextNode(poll.teacher + ' can make it'));
      key.appendChild(a);
      if ((poll.host_if_need_be || []).length) {
        b.innerHTML = '<i class="dot hollow" aria-hidden="true"></i>';
        b.appendChild(document.createTextNode(poll.teacher + ' could if need be'));
        key.appendChild(b);
      }
    }
  }

  function fill() {
    $('[data-title]').textContent = poll.title;
    document.title = poll.title + ' | Human Shaped';
    var U = window.UI;
    $('[data-from]').replaceChildren(U.facts([
      ['From', poll.teacher],
      ['Sessions', poll.session_minutes + ' minutes'],
      T.isDates(poll) ? ['For', poll.cohort_title ? poll.cohort_title + ', Session ' + poll.session_number : 'Session ' + poll.session_number]
        : ['First week', poll.starts_on ? new Date(poll.starts_on + 'T12:00:00Z').toLocaleDateString(undefined, { timeZone: 'UTC', month: 'long', day: 'numeric' }) : null],
      ['Status', U.status('poll', poll.open ? 'open' : 'closed')]
    ]));
    var note = $('[data-note]');
    note.textContent = poll.note || '';
    note.hidden = !poll.note;
    $('[data-session-line]').textContent = 'Each time is when a session starts.';
    $('[data-pick-title]').textContent = T.isDates(poll) ? 'Which times could you make?' : 'Which weekly times could you make?';
    $('[data-who-fields]').hidden = signedIn();
    form.elements.name.required = !signedIn();
    // A closed poll says so, unless an invitation below says more.
    $('[data-closed]').hidden = !!poll.open;
    form.querySelectorAll('input, textarea, button[type="submit"]').forEach(function (n) {
      if (n.name !== 'zone') n.disabled = !poll.open;
    });
    G.fillZones($('[data-zone]'), zone);
  }

  function keepLink() {
    if (!mine || signedIn()) { $('[data-keep]').hidden = true; return; }
    var url = location.origin + location.pathname + '#' + link.token + '~' + mine.id + '~' + mine.secret;
    $('[data-keep-link]').value = url;
    $('[data-keep]').hidden = false;
  }

  function readMine() {
    if (signedIn()) {
      return db.rpc('my_time_poll_answer_signed_in', { t: link.token }).then(function (r) {
        if (r.error) throw r.error;
        if (!r.data) { mine = null; return; }
        mine = { id: r.data.id, secret: r.data.secret };
        form.elements.comment.value = r.data.comment || '';
        marks = {};
        r.data.works.forEach(function (s) { marks[s] = 'works'; });
        r.data.if_need_be.forEach(function (s) { marks[s] = 'if_need_be'; });
        tally = r.data.tally;
      });
    }
    if (!mine) return Promise.resolve();
    return db.rpc('my_time_poll_answer', { t: link.token, answer: mine.id, secret: mine.secret }).then(function (r) {
      if (r.error) throw r.error;
      if (!r.data) { mine = null; remember(null); return; }
      form.elements.name.value = r.data.name;
      form.elements.contact.value = r.data.contact || '';
      form.elements.comment.value = r.data.comment || '';
      marks = {};
      r.data.works.forEach(function (s) { marks[s] = 'works'; });
      r.data.if_need_be.forEach(function (s) { marks[s] = 'if_need_be'; });
      tally = r.data.tally;
      invite = r.data.cohort || null;
    });
  }

  // The teacher made the poll a cohort and invited this person
  // (migration 20261021010000). They join it themselves, with GitHub.
  function drawInvite() {
    var box = $('[data-invite]');
    box.hidden = !invite;
    if (!invite) return;
    var U = window.UI, TL = window.TeachLib;
    $('[data-invite-title]').textContent = 'Invited: ' + invite.title;
    var facts = U.facts([
      ['Status', U.status('cohort', invite.status)],
      ['Meets', TL ? TL.scheduleText(invite, zone).replace(/\.$/, '').replace(/, for \d+ minutes/, '') : null],
      ['Starts', invite.starts_on ? new Date(invite.starts_on + 'T12:00:00').toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }) : null],
      ['Weeks', String(invite.weeks)]
    ]);
    $('[data-invite-line]').replaceChildren(facts);
    if (invite.status === 'running' || invite.status === 'finished') $('[data-invite-line]').appendChild(U.el('p', 'small', 'Write to ' + poll.teacher + ' about joining.'));
    $('[data-invite-join-box]').hidden = invite.status !== 'open';
    $('[data-invite-join]').href = '/account/?join=' + encodeURIComponent(invite.slug);
    $('[data-closed]').hidden = true;
  }

  function afterAnswer() {
    $('[data-submit]').textContent = mine ? 'Save my changes' : 'Send my answer';
    $('[data-withdraw]').hidden = !mine || !poll.open;
    keepLink();
    drawInvite();
  }

  // Someone signed in answers a session's poll as themselves. Any other
  // poll, and anyone not signed in, is answered as before.
  function account() {
    user = null; profile = null; db = anon;
    var hint = document.documentElement.hasAttribute('data-signed-in');
    if (!T.isDates(poll) || !hint || !window.HUB.client) return Promise.resolve();
    var shared = window.HUB.client();
    return shared.auth.getSession().then(function (s) {
      var session = s.data && s.data.session;
      if (!session) return;
      return shared.from('profiles').select('display_name, github_login, avatar_url').eq('id', session.user.id).maybeSingle().then(function (p) {
        db = shared; user = session.user; profile = p.data || {};
        var C = window.AccountChip;
        if (C) {
          C.mount($('[data-chip]'), { user: user, profile: profile, db: shared });
          C.privacy($('[data-privacy]'), 'named');
        }
        $('[data-account]').hidden = false;
      });
    }, function () { /* signed out in this browser: answer by name */ });
  }

  function load() {
    $('[data-account]').hidden = true;
    link = T.parseHash(location.hash);
    if (!link) return show('missing');
    show('loading');
    db.rpc('time_poll', { t: link.token }).then(function (r) {
      if (r.error) throw r.error;
      if (!r.data) return show('missing');
      poll = r.data;
      return account().then(function () { return r; });
    }).then(function (r) {
      if (!r || !r.data) return;
      mine = signedIn() ? null : (link.answer || remembered());
      if (link.answer && !signedIn()) {
        remember(link.answer);
        history.replaceState(null, '', location.pathname + '#' + link.token);
      }
      return readMine().then(function () {
        fill();
        draw();
        afterAnswer();
        show('poll');
      });
    }).catch(function (e) {
      $('[data-error-text]').textContent = 'The page could not reach Human Shaped: ' + said(e) + '.';
      show('error');
    });
  }

  $('[data-zone]').addEventListener('change', function (e) { zone = e.target.value; draw(); drawInvite(); });
  $('[data-retry]').addEventListener('click', load);
  $('[data-copy-keep]').addEventListener('click', function (e) {
    var input = $('[data-keep-link]');
    var copy = e.target, done = function () { window.UI.copied(copy); };
    if (navigator.clipboard) navigator.clipboard.writeText(input.value).then(done, function () { input.select(); });
    else input.select();
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var name = signedIn() ? '' : form.elements.name.value.trim();
    if (!name && !signedIn()) { status('Add your name, so the leader knows who can come.'); form.elements.name.focus(); return; }
    var works = [], maybe = [];
    Object.keys(marks).forEach(function (s) { (marks[s] === 'works' ? works : maybe).push(+s); });
    if (!works.length && !maybe.length) { status('Mark at least one time you could make.'); return; }
    var btn = $('[data-submit]');
    btn.disabled = true;
    status('Saving…');
    G.within(db.rpc('answer_time_poll', {
      t: link.token, name: name || null, works: works, if_need_be: maybe,
      contact: signedIn() ? null : form.elements.contact.value.trim() || null,
      comment: form.elements.comment.value.trim() || null,
      answer: !signedIn() && mine ? mine.id : null, secret: !signedIn() && mine ? mine.secret : null
    }), db).then(function (r) {
      if (r.error) throw r.error;
      var first = !mine;
      mine = r.data;
      if (!signedIn()) remember(mine);
      return readMine().then(function () {
        draw();
        afterAnswer();
        status('');
        var saved = $('[data-saved]');
        saved.textContent = first
          ? 'Thank you' + (name ? ', ' + name : '') + '. Your answer is saved, and the numbers now show how many people can make each time so far.'
          : 'Your changes are saved.';
        saved.hidden = false;
        saved.focus();
      });
    }).catch(function (err) {
      status('Your answer was not saved: ' + said(err) + '.');
    }).then(function () { btn.disabled = !poll.open; });
  });

  $('[data-withdraw]').addEventListener('click', function () {
    if (!mine) return;
    G.within(db.rpc('withdraw_time_poll_answer', { t: link.token, answer: mine.id, secret: mine.secret }), db).then(function (r) {
      if (r.error) throw r.error;
      mine = null; tally = null; invite = null; marks = {}; touched = {}; cal.reset();
      if (!signedIn()) remember(null);
      form.reset();
      $('[data-zone]').value = zone;
      draw();
      afterAnswer();
      var saved = $('[data-saved]');
      saved.textContent = 'Your answer has been taken back, and the leader no longer sees it.';
      saved.hidden = false;
      saved.focus();
    }).catch(function (err) { status('Your answer was not taken back: ' + said(err) + '.'); });
  });

  // ---- checking a Google Calendar (times-calendar.js) ----------------
  var cal = window.TimesCalendar ? window.TimesCalendar.mount($('[data-calendar]'), {
    poll: function () { return poll; },
    marks: function () { return marks; },
    touched: function () { return touched; },
    canMark: function () { return poll.open; },
    refresh: function () { G.refresh(table, cell); },
    after: 'Look them over before you send.'
  }) : { busy: function () { return null; }, reset: function () {} };

  window.addEventListener('hashchange', load);
  load();
})();
