// The cohort page (/cohort/?c=<slug>, or the cohort's id from an older
// link), for its learners and its leaders alike (PAGES.md, "One cohort,
// one page, six sections"). Human Shaped's database says who is in
// the cohort and what they chose to share; everyone's work is read live
// from GitHub, never copied, because it belongs to them.
(function () {
  var root = document.querySelector('[data-cohort-page]');
  if (!root || !window.supabase || !window.HUB || !window.CohortLib) return;
  var db = (window.HUB.client ? window.HUB.client() : window.supabase.createClient(window.HUB.url, window.HUB.key));
  var lib = window.CohortLib;
  var slug = new URLSearchParams(location.search).get('c') || '';
  var me = null, cohort = null, token = null, session = null;
  // Someone with only Google is a member like any other (migration
  // 20261216010000); what lives on GitHub shows them an Add GitHub row instead.
  var noGitHub = false;
  // The teaching tools (M12): whether the database has them yet, who
  // confirmed which bring-back, and who this person's partners are.
  var tools = false, confirmations = [], amTeaching = false, partnerIds = [], week = null;

  function $(sel) { return root.querySelector(sel); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function link(href, text) { var a = el('a', null, text); a.href = href; return a; }
  function show(state) { root.querySelectorAll('.account-state').forEach(function (s) { s.hidden = s.getAttribute('data-state') !== state; }); }
  function fail(m) { $('[data-error-text]').textContent = m; show('error'); }
  // The page could not be read: the kit's error gate, with Try again.
  function broke(error) {
    var box = $('[data-state="error"]');
    window.UI.gate(box, 'error', { retry: load, error: error && error.message ? error.message : String(error || 'no details') });
    box.prepend(el('h1', 'visually-hidden', 'Your cohort'));
    show('error');
  }
  function nowhere() { window.UI.gate($('[data-state="error"]'), 'missing'); show('error'); }
  function safe(u) { return /^https:\/\//.test(u || '') ? u : null; }
  function when(iso) {
    return new Date(iso).toLocaleString(undefined, { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
  }
  function nameOf(p) { return p ? (p.display_name || p.github_login) : 'Someone'; }

  // Commits, read from GitHub with the visitor's own sign-in when there
  // is one, and remembered for ten minutes so a busy cohort page stays
  // under GitHub's limits.
  function commits(repo) {
    var key = 'hs-commits:' + repo;
    try {
      var hit = JSON.parse(sessionStorage.getItem(key) || 'null');
      if (hit && Date.now() - hit.at < 600000) return Promise.resolve(hit.data);
    } catch (e) {}
    var headers = { Accept: 'application/vnd.github+json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    return fetch('https://api.github.com/repos/' + repo + '/commits?per_page=3', { headers: headers })
      .then(function (r) {
        if (r.status === 404) return { missing: true };
        if (r.status === 409) return { empty: true };
        if (!r.ok) return { unavailable: r.status };
        return r.json().then(function (list) {
          return { list: list.map(function (c) { return { message: c.commit.message, date: c.commit.author && c.commit.author.date, url: c.html_url }; }) };
        });
      })
      .catch(function () { return { unavailable: 0 }; })
      .then(function (data) {
        if (data.list) { try { sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), data: data })); } catch (e) {} }
        return data;
      });
  }

  // Which repositories have a page on Human Shaped (/apps/app/), read once:
  // only apps their builders chose to show and nobody kept off
  // (public_apps). A classmate's private app gets no link to a page
  // that would not draw it. It fails quietly to no links.
  var hubPages = null;
  function hubPageSet() {
    if (!hubPages) {
      hubPages = db.rpc('public_apps').then(function (r) {
        var set = {};
        (r.error ? [] : r.data || []).forEach(function (a) { if (a.app_repo) set[a.app_repo.toLowerCase()] = true; });
        return set;
      }, function () { return {}; });
    }
    return hubPages;
  }

  // A cohort on its leaders' own subject shows nothing that only the Human
  // Shaped course has: apps, the path's stages, builds, AI reviews.
  function ownCourse() {
    var own = !lib.course(cohort);
    document.documentElement.toggleAttribute('data-own-course', own);
    if (!own) return;
    var h = document.getElementById('people-title'); if (h) h.textContent = 'People';
    var sh = document.getElementById('share-title'); if (sh) sh.textContent = 'Share with the cohort';
    var kind = $('[data-share-form]') && $('[data-share-form]').elements.kind;
    if (kind) Array.prototype.slice.call(kind.options).forEach(function (o) { if (o.value === 'bring-back' || o.value === 'ai-review') o.remove(); });
  }

  // A learner's own way out sits on their own row (PAGES.md rule 6); the
  // account page's button does the same thing.
  function leaveButton() {
    var holder = el('div', 'person-actions');
    var msg = el('span', 'ui-inline-status'); msg.setAttribute('role', 'status');
    var b = window.UI.button('Leave this cohort', 'btn-danger small person-remove');
    window.UI.confirmStep(b, {
      title: 'Leave ' + cohort.title + '?',
      body: 'You can no longer open this cohort, and what you shared here and your workbook answers are removed. ' +
        'Your poll and survey answers stay. You can join again with the invitation link.',
      action: 'Leave the cohort',
      run: function () {
        b.disabled = true;
        db.rpc('leave_cohort', { c: cohort.id }).then(function (r) {
          if (r.error) { b.disabled = false; window.UI.say(msg, 'You could not leave just now: ' + window.UI.problem(r.error), 'problem'); return; }
          if (window.HS && window.HS.forgetRoles) window.HS.forgetRoles();
          // Waited for, because going at once can cancel it. If it fails, the
          // server's cleanup list takes the GitHub access away.
          db.functions.invoke('cohort-access', { body: { action: 'leave', cohort_id: cohort.id } })
            .catch(function () {}).then(function () { location.assign('/'); });
        });
      }
    });
    holder.appendChild(b);
    holder.appendChild(msg);
    return holder;
  }

  function personCard(e) {
    var card = el('article', 'app');
    var appName = lib.course(cohort) ? e.app_name : null;
    card.appendChild(el('h3', null, appName || nameOf(e.profiles)));
    var by = el('p', 'facts');
    by.appendChild(document.createTextNode((appName ? 'Built by ' + nameOf(e.profiles) + ', ' : '')));
    if (e.profiles && e.profiles.github_login) by.appendChild(link('https://github.com/' + encodeURIComponent(e.profiles.github_login), '@' + e.profiles.github_login));
    else if (e.profiles) by.appendChild(el('span', 'person-fact', 'No GitHub'));
    var role = window.MentorLib ? window.MentorLib.roleLabel(e.role) : '';
    by.appendChild(el('span', 'role-tag', 'Learner'));
    if (role) by.appendChild(el('span', 'role-tag', role));
    card.appendChild(by);
    if (me && e.user_id === me.id) {
      by.appendChild(el('span', 'role-tag', 'You'));
      card.appendChild(leaveButton());
    }
    if ((e.role === 'mentor' && !e.app_repo) || !lib.course(cohort)) {
      return card;
    }
    var repo = lib.repoPath(e.app_repo);
    var links = el('ul', 'links');
    if (safe(e.app_url)) links.appendChild(el('li')).appendChild(link(e.app_url, 'Use it'));
    if (repo) links.appendChild(el('li')).appendChild(link('https://github.com/' + repo, 'Its repository'));
    if (repo) hubPageSet().then(function (set) {
      if (set[repo.toLowerCase()]) links.appendChild(el('li')).appendChild(link('/apps/app/?r=' + encodeURIComponent(repo), 'Its page on Human Shaped'));
    });
    card.appendChild(links);
    var log = el('div', 'commits');
    card.appendChild(log);
    if (!repo) { log.appendChild(el('p', 'small', 'No repository shared yet.')); return card; }
    window.UI.skeleton(log, 'recent work');
    commits(repo).then(function (d) {
      log.replaceChildren();
      if (d.missing) return log.appendChild(el('p', 'small', 'This repository is private or has moved, so its recent work cannot be shown here.'));
      if (d.empty) return log.appendChild(el('p', 'small', 'Nothing has been committed yet.'));
      if (!d.list) return log.appendChild(el('p', 'small', 'GitHub could not be reached just now, so recent work is not shown.'));
      var ul = el('ul', 'commit-list');
      d.list.forEach(function (c) {
        var li = el('li');
        li.appendChild(link(c.url, lib.commitLine(c.message)));
        if (c.date) li.appendChild(el('span', 'small', ' ' + lib.ago(c.date, new Date())));
        ul.appendChild(li);
      });
      log.appendChild(ul);
    });
    return card;
  }

  function drawShares(shares, people) {
    var box = $('[data-shares]');
    box.replaceChildren();
    if (!shares.length) { box.appendChild(window.UI.empty('Nothing shared yet.')); return; }
    var byId = {};
    people.forEach(function (p) { byId[p.user_id] = p.profiles; });
    var KIND = { 'bring-back': 'Build', 'for-feedback': 'Asking for feedback', 'ai-review': 'A review from their AI agent', question: 'A question' };
    shares.forEach(function (s) {
      var card = el('article', 'cohort-card share');
      card.appendChild(el('p', 'kicker', KIND[s.kind] + ' from ' + nameOf(byId[s.user_id]) + ', ' + lib.ago(s.created_at, new Date())));
      if (s.note) card.appendChild(el('p', null, s.note));
      if (safe(s.url)) card.appendChild(el('p')).appendChild(link(s.url, s.url.replace(/^https:\/\//, '')));
      if (s.kind === 'bring-back' && tools) card.appendChild(markBlock(s, byId));
      (s.feedback || []).sort(function (a, b) { return a.created_at.localeCompare(b.created_at); }).forEach(function (f) {
        var q = el('blockquote', 'feedback');
        q.appendChild(el('p', null, f.body));
        q.appendChild(el('p', 'small', nameOf(byId[f.author_id] || (f.author_id === me.id ? { display_name: 'You' } : null))));
        card.appendChild(q);
      });
      var form = el('form', 'inline-form');
      var label = el('label', null, 'Your feedback');
      var input = el('textarea'); input.rows = 2; input.required = true; input.maxLength = 8000;
      label.appendChild(input); form.appendChild(label);
      var b = el('button', 'btn-secondary', 'Send'); b.type = 'submit';
      var a = el('div', 'actions'); a.appendChild(b); form.appendChild(a);
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        db.from('feedback').insert({ share_id: s.id, author_id: me.id, body: input.value.trim() }).then(function (r) {
          if (r.error) { b.textContent = 'Not sent, try again'; return; }
          load();
        });
      });
      card.appendChild(form);
      box.appendChild(card);
    });
  }

  // A bring-back's question, its builder's mark, and who saw it working,
  // with a way for a partner (or a teacher) to confirm, and for the
  // builder to change their mark. The database decides who may do each
  // (migration 20261003100000); this only offers it.
  function markBlock(s, byId) {
    var mine = s.user_id === me.id;
    var box = el('div', 'bring-back-mark');
    if (s.want_to_know) box.appendChild(el('p', 'want', (mine ? 'Your question: ' : 'Their question: ') + s.want_to_know));
    var ready = lib.readinessText(s, mine);
    if (ready) box.appendChild(el('p', 'mark ' + (s.readiness === 'ready' ? 'is-ready' : 'is-not-yet'), ready));
    var mineConfirmed = confirmations.some(function (c) { return c.share_id === s.id && c.user_id === me.id; });
    var seen = lib.seenText(confirmations.filter(function (c) { return c.share_id === s.id; }).map(function (c) {
      return c.user_id === me.id ? 'you' : nameOf(byId[c.user_id]);
    }));
    if (seen) box.appendChild(el('p', 'small', seen));
    var acts = el('div', 'actions');
    var msg = el('span', 'small'); msg.setAttribute('role', 'status');
    if (mineConfirmed) {
      acts.appendChild(button('Take back my confirmation', function () {
        db.from('share_confirmations').delete().eq('share_id', s.id).eq('user_id', me.id).then(function (r) { if (r.error) msg.textContent = 'Not changed: ' + window.UI.problem(r.error); else load(); });
      }));
    } else if (lib.canConfirm(s, me.id, partnerIds, amTeaching)) {
      acts.appendChild(button('I saw it working on a device', function () {
        db.from('share_confirmations').insert({ share_id: s.id, user_id: me.id, cohort_id: cohort.id }).then(function (r) { if (r.error) msg.textContent = 'Not saved: ' + window.UI.problem(r.error); else load(); });
      }));
    }
    if (mine) {
      var change = button(s.readiness ? 'Change your mark' : 'Mark it ready or not yet', function () { change.hidden = true; form.hidden = false; });
      acts.appendChild(change);
      var form = markForm(s, function () { form.hidden = true; change.hidden = false; });
      form.hidden = true;
      box.appendChild(acts);
      box.appendChild(form);
    } else if (acts.children.length) {
      box.appendChild(acts);
    }
    acts.appendChild(msg);
    return box.children.length ? box : el('span');
  }

  function button(label, fn) { var b = el('button', 'btn-secondary', label); b.type = 'button'; b.addEventListener('click', fn); return b; }

  // The builder's own mark, changed in place. Changing it clears what
  // partners confirmed, so that they can look again.
  var markCount = 0;
  function markForm(s, onCancel) {
    var n = ++markCount;
    var f = el('form', 'inline-form ready-mark-form');
    var fs = el('fieldset', 'ready-mark');
    fs.appendChild(el('legend', null, 'Ready to move on, or not yet?'));
    var radios = {};
    [['ready', 'Ready, because it meets the bar'], ['not-yet', 'Not yet']].forEach(function (x) {
      var l = el('label', 'check');
      var r = el('input'); r.type = 'radio'; r.name = 'mark-' + n; r.value = x[0]; r.checked = s.readiness === x[0];
      l.appendChild(r); l.appendChild(document.createTextNode(' ' + x[1]));
      fs.appendChild(l); radios[x[0]] = r;
    });
    var ml = el('label', null, 'What is still missing');
    var missing = el('textarea'); missing.rows = 2; missing.maxLength = 1000; missing.value = s.missing || '';
    ml.appendChild(missing); fs.appendChild(ml);
    function sync() { ml.hidden = !radios['not-yet'].checked; missing.required = radios['not-yet'].checked; }
    radios.ready.addEventListener('change', sync); radios['not-yet'].addEventListener('change', sync); sync();
    f.appendChild(fs);
    var save = el('button', 'btn-secondary', 'Save my mark'); save.type = 'submit';
    var cancel = button('Leave it as it was', onCancel);
    var msg = el('span', 'small'); msg.setAttribute('role', 'status');
    var a = el('div', 'actions'); a.appendChild(save); a.appendChild(cancel); a.appendChild(msg); f.appendChild(a);
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var value = radios.ready.checked ? 'ready' : radios['not-yet'].checked ? 'not-yet' : null;
      if (!value) { msg.textContent = 'Choose ready or not yet first.'; return; }
      var patch = { readiness: value, missing: value === 'not-yet' ? missing.value.trim() : null };
      if (value === 'not-yet' && !patch.missing) { msg.textContent = 'Say what is still missing, so it reads as your next step.'; return; }
      msg.textContent = 'Saving…';
      db.from('shares').update(patch).eq('id', s.id).then(function (r) { if (r.error) msg.textContent = 'Not saved: ' + window.UI.problem(r.error); else load(); });
    });
    return f;
  }

  // The bar for this week's stages, read live from each stage's own file in
  // the template (its "When you are ready to move on" paragraph), and
  // remembered for this visit.
  var RAW = 'https://raw.githubusercontent.com/bhwilkoff/UniversalAppTemplate/main/';
  function stageBar(n) {
    var file = lib.stageFile(n);
    if (!file) return Promise.resolve(null);
    var key = 'hs-bar:' + n;
    try { var hit = sessionStorage.getItem(key); if (hit) return Promise.resolve(hit); } catch (e) {}
    return fetch(RAW + file).then(function (r) { return r.ok ? r.text() : ''; }).then(function (md) {
      var bar = lib.readyBar(md);
      if (bar) { try { sessionStorage.setItem(key, bar); } catch (e) {} }
      return bar;
    }).catch(function () { return null; });
  }
  function drawBars() {
    if (!lib.course(cohort)) return;
    var box = $('[data-ready-bar]');
    box.replaceChildren();
    var stages = week ? lib.stagesForWeek(week) : [];
    if (!stages.length) { box.appendChild(el('p', 'small', 'Each stage ends with a paragraph that begins "When you are ready to move on", and that paragraph is the bar.')); return; }
    Promise.all(stages.map(stageBar)).then(function (bars) {
      box.replaceChildren();
      stages.forEach(function (n, i) {
        var p = el('p', 'small');
        p.appendChild(link('/path/' + n + '/', 'Stage ' + n));
        p.appendChild(document.createTextNode(': ' + (bars[i] || 'its paragraph that begins "When you are ready to move on" is the bar.')));
        box.appendChild(p);
      });
    });
  }
  function syncShareForm() {
    var f = $('[data-share-form]').elements;
    var bring = f.kind.value === 'bring-back';
    $('[data-bb-extras]').hidden = !(bring && tools);
    var notYet = f.readiness.value === 'not-yet';
    $('[data-missing-wrap]').hidden = !notYet;
    f.missing.required = bring && tools && notYet;
  }

  function load() {
    if (!slug) return nowhere();
    show('loading');
    db.auth.getSession().then(function (s) {
      session = s.data && s.data.session;
      if (!session) return show('signed-out');
      me = session.user;
      // The GitHub token lives in this tab only (DiscussionsLib); a tab
      // without one gets a fresh one from the server first, so nothing
      // below asks the person to sign in again (GitHubToken).
      return (window.GitHubToken ? window.GitHubToken.ensure(db, session) : Promise.resolve(null)).then(function () {
      token = window.CohortTalk ? window.CohortTalk.token(db, session) : null;
      var byId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(slug);
      return db.from('cohorts').select('*').eq(byId ? 'id' : 'slug', slug).maybeSingle().then(function (c) {
        if (c.error) return broke(c.error);
        if (!c.data) return show('not-member');
        cohort = c.data;
        ownCourse();
        if (byId) {
          var u = new URL(location.href); u.searchParams.set('c', cohort.slug);
          history.replaceState(history.state, '', u.pathname + u.search);
          slug = cohort.slug;
        }
        return Promise.all([
          db.from('enrollments').select('user_id, role, status, app_name, app_repo, app_url, profiles(github_login, display_name)').eq('cohort_id', cohort.id).neq('status', 'left'),
          db.from('sessions').select('*').eq('cohort_id', cohort.id).order('number'),
          // Every column of groups and shares, so a group's Meet room and a
          // bring-back's question and mark come along once the database has
          // them (migration 20261003100000), and the page works before then.
          db.from('groups').select('*, group_members(user_id)').is('ended_at', null).eq('cohort_id', cohort.id),
          db.from('shares').select('*, feedback(id, author_id, body, created_at)').eq('cohort_id', cohort.id).order('created_at', { ascending: false }).limit(40),
          db.from('calendar_contacts').select('email').eq('cohort_id', cohort.id).eq('user_id', me.id).maybeSingle(),
          db.from('cohort_teachers').select('user_id, profiles(github_login, display_name)').eq('cohort_id', cohort.id),
          db.from('github_access').select('*').eq('cohort_id', cohort.id).eq('user_id', me.id).maybeSingle(),
          // Read on its own: before the table exists, this fails quietly and
          // the ready marks simply do not show.
          db.from('share_confirmations').select('share_id, user_id').eq('cohort_id', cohort.id),
          db.from('teachers').select('*').eq('user_id', me.id).maybeSingle(),
          // Which sessions a leader ended, so this page stops saying one is
          // on. Fails quietly before the table has the column.
          db.from('show_state').select('*').eq('cohort_id', cohort.id)
        ]).then(function (res) {
          var bad = res.slice(0, 7).filter(function (r) { return r.error; })[0];
          if (bad) return broke(bad.error);
          var people = res[0].data;
          var mine = people.filter(function (p) { return p.user_id === me.id; })[0];
          // In the cohort means enrolled, or teaching it (a brand-new cohort
          // has no sessions or people yet, so their absence proves nothing).
          var teaching = res[5].data.some(function (t) { return t.user_id === me.id; });
          if (!mine && !teaching) return show('not-member');
          tools = !res[7].error;
          confirmations = tools ? res[7].data : [];
          amTeaching = teaching;
          partnerIds = lib.partnersOf(me.id, res[2].data);
          noGitHub = !!(mine && mine.profiles && !mine.profiles.github_login);
          drawChip(mine);
          var shows = (!res[9].error && res[9].data) || [];
          res[1].data.forEach(function (s) { s.ended = lib.sessionEnded(s, shows.filter(function (x) { return x.session_id === s.id; })[0]); });
          draw(people, mine, res[1].data, res[2].data, res[3].data, res[4].data, res[5].data);
          drawTalk(res[6].data);
          if (window.Announcements) window.Announcements.draw({ db: db, mount: $('[data-announcements]'), cohort: cohort, me: me, leading: teaching });
          if (window.CohortAsks) window.CohortAsks.mount($('[data-asks]'), { db: db, session: session, cohort: cohort, access: res[6].data, leading: teaching, app: mine && mine.app_url, readOnly: cohort.status === 'finished' });
          if (window.CohortFiles) window.CohortFiles.mount($('[data-files]'), { db: db, session: session, cohort: cohort, sessions: res[1].data.length, access: res[6].data, leading: teaching, readOnly: cohort.status === 'finished' });
          drawFeedback(res[5].data, people, res[3].data, mine);
          drawRecognized(res[5].data);
          drawSetup(mine, res[6].data, res[1].data);
          drawRole(mine, teaching);
          drawSessionList(res[1].data, teaching);
          drawPublicChoice(mine, res[1].data);
          drawShowcase(res[1].data);
          drawCredentialNote();
          if (teaching && window.TeachCohort) window.TeachCohort.open({ db: db, me: me, cohort: cohort, teacher: res[8].data, tabs: cohortTabs, reload: load, fail: function (m) { var n = $('[data-detail-message]'); if (n) n.textContent = m; } });
        });
      });
      });
    }).catch(function (err) { broke(err); });
  }

  // The last week (H5): the cohort's public showing, if its teacher
  // opened one to guests, and the one lesson the cohort sends back to the
  // template. Words by Claude, awaiting Ben's review.
  function drawShowcase(sessions) {
    var S = window.ShowcaseLib;
    if (!lib.course(cohort)) return;
    var box = $('[data-last-week]');
    if (!S || !box) return;
    var open = (sessions || []).filter(function (s) { return s.public_showcase; })[0];
    var guests = $('[data-showcase-line]');
    guests.hidden = !open;
    if (open) $('[data-showcase-page]').href = '/showcase/?c=' + encodeURIComponent(cohort.slug);
    var lesson = S.lessonTime(cohort, sessions, new Date());
    $('[data-lesson-line]').hidden = !lesson;
    if (lesson) $('[data-lesson-link]').href = S.lessonIssueUrl(cohort.title);
    box.hidden = !open && !lesson;
  }

  // Your credential from this cohort, once a teacher has recorded it
  // (the holder reads their own; migration 20261003070000). Words by
  // Claude, awaiting Ben's review (H2).
  function drawCredentialNote() {
    var p = $('[data-credential-note]');
    if (!p) return;
    p.hidden = true;
    db.from('credentials').select('id, signed_at, revoked_at').eq('cohort_id', cohort.id).eq('user_id', me.id)
      .is('revoked_at', null).maybeSingle().then(function (r) {
        if (r.error || !r.data) return;
        p.replaceChildren();
        var U = window.UI;
        p.appendChild(el('span', 'ui-label', 'Your credential '));
        if (r.data.signed_at) {
          p.appendChild(U.status('credential', 'signed'));
          p.appendChild(document.createTextNode(' '));
          p.appendChild(U.link('Open credential', '/credential/?id=' + encodeURIComponent(r.data.id), 'btn-secondary small'));
        } else {
          p.appendChild(U.status('credential', 'waiting'));
        }
        p.hidden = false;
      });
  }

  // Showing your app in public is your own choice (hub-privacy-notes.md).
  // The choice is read on its own, so the rest of the page works before
  // Human Shaped's database has the app_public column.
  var canShow = false;
  function drawPublicChoice(mine, sessions) {
    var wrap = $('[data-app-public-wrap]');
    wrap.hidden = true; canShow = false;
    $('[data-submit-note]').hidden = true;
    $('[data-app-hidden]').hidden = true;
    if (!mine) return;
    db.from('enrollments').select('app_public').eq('cohort_id', cohort.id).eq('user_id', me.id).maybeSingle().then(function (r) {
      if (r.error || !r.data) return;
      canShow = true;
      $('[data-my-app]').elements.app_public.checked = !!r.data.app_public;
      wrap.hidden = false;
      drawSubmitNote(Object.assign({}, mine, { app_public: !!r.data.app_public }), sessions);
    });
    drawHidden();
  }

  // As the cohort nears its end, a student who has not submitted yet
  // reads what their app still needs (SubmitLib.studentNote), once, here,
  // and nowhere else: no reminders, no counts.
  function drawSubmitNote(mine, sessions) {
    var S = window.SubmitLib;
    if (!S) return;
    var win = S.submissionWindow(cohort, sessions, new Date());
    var last = win.lastSessionAt && !win.ended
      ? new Date(win.lastSessionAt).toLocaleDateString(undefined, { timeZone: cohort.time_zone, weekday: 'long', month: 'long', day: 'numeric' })
      : null;
    var note = S.studentNote(mine, win, last);
    var box = $('[data-submit-note]');
    box.textContent = note ? note.text : '';
    box.hidden = !note;
  }

  // A teacher's hide (app_hides) is never hidden from the student: they
  // see that it is in place, and the reason when the teacher gave one.
  // Before the table exists, the read fails quietly and nothing shows.
  function drawHidden() {
    db.from('app_hides').select('reason').eq('cohort_id', cohort.id).eq('user_id', me.id).maybeSingle().then(function (r) {
      var box = $('[data-app-hidden]');
      box.hidden = !!(r.error || !r.data);
      var why = $('[data-app-hidden-reason]');
      why.textContent = r.data && r.data.reason ? 'Their reason: ' + r.data.reason : '';
      why.hidden = !(r.data && r.data.reason);
    });
  }

  // Feedback, from wherever it lives, as one list (FeedbackLib): notes a
  // leader wrote to this person alone (teacher_notes), feedback on what
  // they shared, issues in the cohort's repository that mention them, and
  // their app's open issues. Each row says where it lives and who can see
  // it. GitHub's parts need a GitHub token in this tab and quietly drop
  // out without one; a note can be removed from their page.
  function drawFeedback(teachers, people, shares, mine) {
    var F = window.FeedbackLib, U = window.UI;
    var section = $('[data-notes-section]');
    if (!F || !section) return;
    var names = {};
    (people || []).concat(teachers || []).forEach(function (p) { names[p.user_id] = nameOf(p.profiles); });
    var myLogin = session && session.user && session.user.user_metadata ? session.user.user_metadata.user_name : null;
    var token = window.DiscussionsLib ? window.DiscussionsLib.read((function () { try { return sessionStorage; } catch (e) { return null; } })(), Date.now()) : null;
    function gh(url) {
      if (!url) return Promise.resolve([]);
      var h = { Accept: 'application/vnd.github+json' };
      if (token) h.Authorization = 'Bearer ' + token;
      return fetch(url, { headers: h }).then(function (r) { return r.ok ? r.json() : []; }, function () { return []; })
        .then(function (j) { return Array.isArray(j) ? j : (j && j.items) || []; });
    }
    var repo = cohort.github_repo;
    Promise.all([
      db.from('teacher_notes').select('id, author_id, body, created_at, edited_at').eq('cohort_id', cohort.id).eq('student_id', me.id).order('created_at', { ascending: false }),
      // Feedback on a moment in a session, once shared; it opens beside the moment.
      db.from('moment_feedback').select('id, learner_id, author_id, body, shared_at, sessions(number, title)').eq('cohort_id', cohort.id).eq('learner_id', me.id).not('shared_at', 'is', null),
      token && repo && myLogin ? gh(F.cohortSearchUrl(repo, myLogin)) : Promise.resolve([]),
      gh(F.appIssuesUrl(mine && mine.app_repo))
    ]).then(function (res) {
      var moments = res[1].error ? [] : res[1].data.map(function (m) {
        var s = m.sessions || {};
        return Object.assign({}, m, { session: s.number != null ? lib.sessionTitle(s, cohort) : null, href: s.number != null ? lib.sessionUrl(cohort.slug, s.number) + '&t=after' : null });
      });
      var items = F.merge({
        me: me.id, myLogin: myLogin, names: names, appRepo: mine && mine.app_repo,
        notes: res[0].error ? [] : res[0].data, moments: moments,
        shares: (shares || []).filter(function (x) { return x.user_id === me.id; }),
        cohortIssues: res[2], appIssues: res[3]
      });
      section.hidden = !mine && !items.length;
      var box = $('[data-notes]');
      box.replaceChildren();
      if (!items.length) { box.appendChild(U.empty('No feedback yet')); return; }
      var list = U.rows();
      items.forEach(function (it) {
        var detail = null, actions = [];
        if (!it.href) {
          detail = el('div', 'feedback-body');
          it.text.split(/\n{2,}/).forEach(function (para) { detail.appendChild(el('p', null, para)); });
        }
        if (it.kind === 'note') {
          // Deleting a note ends it for the leader too, so it asks first.
          var del = U.button('Delete', 'btn-danger small');
          U.confirmStep(del, { title: 'Delete this note?', body: 'It is gone for you and your leaders.', action: 'Delete note', run: function () {
            del.disabled = true;
            db.from('teacher_notes').delete().eq('id', it.noteId).select('id').then(function (d) {
              del.disabled = false;
              if (!d.error && d.data.length) drawFeedback(teachers, people, shares, mine);
            });
          } });
          actions.push(del);
        }
        list.appendChild(U.row({
          title: it.href ? it.text : F.where(it),
          href: it.href,
          meta: (it.href ? F.where(it) + ', ' : '') + it.who + ', ' + lib.ago(it.at, new Date()),
          detail: detail,
          visibility: U.visibility(it.audience),
          actions: actions
        }));
      });
      box.appendChild(list);
    });
  }

  // Skills a teacher recognized in class (recognitions, R16). Only this
  // person and the cohort's teachers read them; the person can remove any.
  function drawRecognized(teachers) {
    var RL = window.RecognitionLib, section = $('[data-recognized-section]');
    if (!RL || !section) return;
    db.from('recognitions').select('id, skill, skill_key, moment, given_by, given_at').eq('cohort_id', cohort.id).eq('user_id', me.id).then(function (r) {
      var names = {};
      (teachers || []).forEach(function (t) { names[t.user_id] = nameOf(t.profiles); });
      var lines = r.error ? [] : RL.lines(r.data, function (id) { return names[id] || 'Your leader'; });
      section.hidden = !lines.length;
      var ul = $('[data-recognized]');
      ul.replaceChildren();
      lines.forEach(function (l) {
        var li = el('li', 'recognize-card');
        li.appendChild(el('p', 'recognize-skill', l.skill));
        li.appendChild(el('p', 'small', (l.moment ? l.moment + '. ' : '') + 'From ' + l.by + ', ' + lib.ago(l.at, new Date()) + '.' + (l.principle ? ' It shows principle ' + l.principle + '.' : '')));
        var msg = el('span', 'small'); msg.setAttribute('role', 'status');
        var rm = button('Remove it', function () {
          rm.disabled = true;
          db.from('recognitions').delete().eq('id', l.id).select('id').then(function (d) {
            rm.disabled = false;
            if (d.error || !d.data.length) { msg.textContent = 'Not removed: ' + (d.error ? window.UI.problem(d.error) : 'the database refused') + '.'; return; }
            drawRecognized(teachers);
          });
        });
        var a = el('div', 'actions'); a.appendChild(rm); a.appendChild(msg); li.appendChild(a);
        ul.appendChild(li);
      });
    });
  }

  // Where this person's access to the cohort's private conversation on
  // GitHub stands (github_access, written only by cohort-access).
  function drawChip(mine) {
    var host = $('[data-account-chip]');
    if (!host || !window.AccountChip || !session) return;
    window.AccountChip.mount(host, {
      user: session.user, profile: mine && mine.profiles, db: db,
      suggest: cohort && cohort.details ? cohort.details.suggest_domain : ''
    });
    host.hidden = false;
  }
  function drawTalk(access) {
    var box = $('[data-talk]');
    box.replaceChildren();
    if (noGitHub && !amTeaching && cohort.github_repo && cohort.github_team) {
      var add = link('/account/', 'Add GitHub'); add.className = 'btn-secondary';
      box.appendChild(window.UI.empty('The conversation is on GitHub', add));
      return;
    }
    var repo = cohort.github_repo;
    if (!repo || !cohort.github_team) {
      // A leader makes it from here; a learner waits for them.
      if (amTeaching && window.TeachCohort) {
        var make = window.UI.button('Make the GitHub repository', 'btn-secondary', function () { window.TeachCohort.provision(make); });
        box.appendChild(window.UI.empty('No conversation yet', make));
        var where = el('p', 'ui-meta-line'); where.appendChild(window.UI.visibility('cohort')); where.appendChild(document.createTextNode(' A private repository on GitHub.'));
        box.appendChild(where);
      } else box.appendChild(window.UI.empty('No conversation yet'));
      return;
    }
    var state = access ? access.state : null;
    var actions = el('div', 'actions');
    if (state === 'member') {
      var meta = el('p', 'ui-meta-line'); meta.appendChild(window.UI.visibility('cohort')); box.appendChild(meta);
      var bar = el('div', 'ui-toolbar');
      var go = link('https://github.com/' + repo + '/discussions', 'Open on GitHub'); go.className = 'btn-secondary';
      bar.appendChild(go);
      var end = el('div', 'ui-toolbar-end');
      bar.appendChild(end);
      box.appendChild(bar);
      if (window.CohortWatch) window.CohortWatch.control({ db: db, session: session, repo: repo }).then(function (w) { if (w) end.appendChild(w); });
      // The newest conversations, read and posted here as this person.
      if (window.CohortTalk) window.CohortTalk.full(box, { db: db, session: session, repo: repo, toolbar: bar, readOnly: cohort.status === 'finished' });
      return;
    } else if (state === 'invited') {
      var st = el('p'); st.appendChild(window.UI.status('invitation', 'invited')); box.appendChild(st);
      var inv = link('https://github.com/orgs/humanshaped/invitation', 'Accept the invitation'); inv.className = 'btn-primary';
      window.UI.external(inv);
      actions.appendChild(inv);
      actions.appendChild(askButton('Check again'));
      // Once they accept on GitHub, the page notices on its own: it asks
      // now, and again whenever they come back to this tab (found running
      // a test cohort: "I accepted it" was a step the site could take).
      watchInvitation();
    } else {
      var m2 = el('p', 'ui-meta-line'); m2.appendChild(window.UI.visibility('cohort')); m2.appendChild(document.createTextNode(' GitHub may send you an invitation to accept.')); box.appendChild(m2);
      if (state === 'failed' && access.detail) box.appendChild(el('p', 'small error', access.detail));
      actions.appendChild(askButton(state === 'failed' ? 'Try again' : 'Open the conversation'));
    }
    box.appendChild(actions);
  }
  // Getting ready: only for people in the cohort, before the first session
  // has ended, and only while a step Human Shaped can see is still undone
  // (CohortLib.setupSteps; COHORT-DESIGN.md, rule 7). The record of opening
  // the add-on in Meet is read on its own, so the card works the same
  // before the database has addon_opens.
  function drawSetup(mine, access, sessions) {
    if (!mine) return setupCard(mine, access, sessions, {});
    var login = mine.profiles ? mine.profiles.github_login || null : undefined;
    db.from('addon_opens').select('first_at').eq('user_id', me.id).maybeSingle().then(function (r) {
      setupCard(mine, access, sessions, r.error ? { github: login } : { github: login, addon: r.data ? r.data.first_at : null });
    }, function () { setupCard(mine, access, sessions, { github: login }); });
  }
  function setupCard(mine, access, sessions, more) {
    var box = $('[data-setup]');
    var steps = mine ? lib.setupSteps(mine, access, cohort, more) : [];
    var open = lib.readinessWindow(cohort, sessions, new Date()).open;
    box.hidden = !open || lib.isReady(steps);
    var list = $('[data-setup-steps]');
    list.replaceChildren();
    var needed = steps.filter(function (s) { return s.done !== null; });
    $('[data-setup-count]').textContent = needed.filter(function (s) { return s.done; }).length + ' of ' + needed.length + ' done';
    steps.forEach(function (s) {
      var li = el('li', s.done ? 'done' : s.done === null ? 'optional' : null);
      var a = link(s.href || ('/cohort/?c=' + encodeURIComponent(cohort.slug) + '&t=' + s.tab), s.label);
      if (s.external) { a.target = '_blank'; a.rel = 'noopener'; }
      if (s.tab) a.addEventListener('click', function (e) { if (cohortTabs) { e.preventDefault(); cohortTabs.go(s.tab); } });
      li.appendChild(a);
      if (s.done === null) { li.appendChild(document.createTextNode(' ')); li.appendChild(window.UI.status('task', 'optional')); }
      if (s.done) li.appendChild(el('span', 'visually-hidden', ' (done)'));
      list.appendChild(li);
    });
  }

  var invitationWatch = null;
  function watchInvitation() {
    if (invitationWatch) return;
    var asking = false;
    invitationWatch = function () {
      if (asking || document.visibilityState === 'hidden') return;
      asking = true;
      db.functions.invoke('cohort-access', { body: { action: 'join', cohort_id: cohort.id } }).then(function (r) {
        asking = false;
        if (r.data && r.data.state === 'member') {
          window.removeEventListener('focus', invitationWatch);
          document.removeEventListener('visibilitychange', invitationWatch);
          invitationWatch = null;
          load();
        }
      }, function () { asking = false; });
    };
    window.addEventListener('focus', invitationWatch);
    document.addEventListener('visibilitychange', invitationWatch);
    var accepted = window.GitHubToken && window.GitHubToken.acceptOrg ? window.GitHubToken.acceptOrg(db, session) : Promise.resolve(false);
    accepted.then(function () { if (invitationWatch) invitationWatch(); });
  }

  function askButton(label) {
    var b = el('button', 'btn-secondary', label);
    b.type = 'button';
    b.addEventListener('click', function () {
      b.disabled = true;
      b.textContent = 'Asking GitHub…';
      db.functions.invoke('cohort-access', { body: { action: 'join', cohort_id: cohort.id } }).then(function (r) {
        if (!r.error) return load();
        // GitHub or Human Shaped said no: keep the reason on screen, and let them try again.
        var res = r.error.context;
        return (res && res.json ? res.json() : Promise.resolve({})).catch(function () { return {}; }).then(function (body) {
          b.disabled = false;
          b.textContent = 'Try again';
          $('[data-talk]').appendChild(el('p', 'small error', body.message || 'GitHub could not be reached just now.'));
        });
      });
    });
    return b;
  }

  // The cohort's own background for calls (assets/background.js), drawn
  // in this browser from the brand kit's, with nothing sent anywhere.
  var bgWired = false;
  function drawBackground() {
    var B = window.CohortBackground;
    $('[data-bg-wrap]').hidden = !B;
    if (!B || bgWired) return;
    bgWired = true;
    root.querySelectorAll('[data-bg]').forEach(function (b) {
      b.addEventListener('click', function () {
        var status = $('[data-bg-status]');
        b.disabled = true; status.textContent = 'Drawing it…';
        B.save(cohort.title, b.getAttribute('data-bg')).then(function () {
          status.textContent = 'Saved. In Meet, choose Backgrounds and effects, then Add your own personal background.';
        }, function (err) {
          status.textContent = (err && err.message) || 'The background could not be drawn.';
        }).then(function () { b.disabled = false; });
      });
    });
  }

  // The next session's run of show (R2; migration 20261004050000): its
  // scenes' kinds, titles, and minutes, read-only, so everyone knows how
  // the session will go. The teacher's notes are never readable here.
  // Words by Claude, awaiting Ben's review.
  function drawRunOfShow(next) {
    var box = $('[data-run-of-show]');
    var S = window.ShowLib;
    if (!box || !S) return;
    box.hidden = true;
    if (!next) return;
    db.from('scenes').select('id, position, kind, title, minutes').eq('session_id', next.id).order('position').then(function (r) {
      if (r.error || !r.data.length) return;
      var list = $('[data-run-of-show-list]');
      list.replaceChildren();
      var at = S.startTimes(r.data);
      r.data.forEach(function (sc, i) {
        var k = S.kind(sc.kind);
        var li = el('li', null);
        li.appendChild(el('span', 'scene-at', Math.floor(at[i] / 60) + ':' + ('0' + (at[i] % 60)).slice(-2)));
        li.appendChild(el('span', 'scene-glance', sc.title + (k ? ', ' + k.name.toLowerCase() : '') + ', ' + sc.minutes + ' min'));
        list.appendChild(li);
      });
      box.hidden = false;
    });
  }

  // The move this week leads with, its question, and the stuck library's
  // page for that move (curriculum C7, CurriculumPagesLib). Words by
  // Claude, awaiting Ben's review.
  function drawWeekMove(n) {
    var C = window.CurriculumPagesLib;
    var q = $('[data-week-question]'), st = $('[data-stuck-line]');
    if (!C || !q || !st) return;
    var w = cohort && cohort.schedule === 'custom' ? null : C.weekOf(n);
    q.hidden = !w;
    if (w) q.textContent = 'This week’s question: ' + w.question;
    var s = cohort && cohort.schedule === 'custom' ? null : C.stuckFor(n);
    st.replaceChildren();
    if (!s) { st.hidden = true; return; }
    var a = document.createElement('a'); a.href = s.url; a.textContent = 'If you get stuck';
    st.appendChild(a);
    st.hidden = false;
  }

  // Sessions, for everyone: each session on their own clock, opening its
  // own page (JOURNEYS.md, S1), with the call for the one on now or next.
  function drawSessionList(sessions, leading) {
    var box = $('[data-session-list]');
    if (!box) return;
    // A session with no date reads No date; its leaders poll for a time
    // (GOOGLE-COHORT-DESIGN.md, B5), and see how the poll stands.
    if (leading && cohort.schedule === 'custom' && sessions.some(function (x) { return !x.starts_at; }) && !drawSessionList.polls) {
      db.from('time_polls').select('id, session_id, open, time_poll_answers(host)').eq('cohort_id', cohort.id).eq('kind', 'dates').eq('open', true).then(function (r) {
        drawSessionList.polls = {};
        (r.data || []).forEach(function (p) { drawSessionList.polls[p.session_id] = { id: p.id, answered: (p.time_poll_answers || []).filter(function (a) { return !a.host; }).length }; });
        drawSessionList(sessions, leading);
      }, function () { drawSessionList.polls = {}; });
      return;
    }
    var polls = drawSessionList.polls || {};
    box.replaceChildren();
    if (!sessions.length) { box.appendChild(window.UI.empty('No sessions yet')); return; }
    var t = lib.currentAndNext(sessions, new Date(), cohort.session_minutes);
    var nextNo = t.next ? t.next.number : null;
    var list = window.UI.rows();
    sessions.forEach(function (s) {
      var acts = [];
      var live = t.live && s.number === nextNo;
      if (s.number === nextNo && s.mode !== 'own' && safe(s.meet_url)) { var j = window.UI.link('Join the call', s.meet_url, live ? 'btn-primary small' : 'btn-secondary small'); j.target = '_blank'; j.rel = 'noopener'; acts.push(j); }
      var past = s.ended || (s.starts_at && new Date(s.starts_at) < new Date() && !live);
      var undated = !s.starts_at && cohort.schedule === 'custom';
      if (undated && leading) {
        var p = polls[s.id];
        acts.push(window.UI.link(p ? p.answered + ' answered' : 'Poll for a time', p ? '/teach/times/poll/?p=' + p.id : '/teach/times/new/?s=' + s.id, 'btn-secondary small'));
      }
      list.appendChild(window.UI.row({
        title: lib.sessionTitle(s, cohort), href: lib.sessionUrl(cohort.slug, s.number),
        meta: s.starts_at ? when(s.starts_at) : undated ? 'No date' : 'Not scheduled yet',
        status: window.UI.status('session', s.mode === 'own' && !past ? 'own' : live ? 'live' : past ? 'finished' : s.meet_url ? 'ready' : 'planned'),
        actions: acts
      }));
    });
    box.appendChild(list);
  }

  // A teacher opening the page its people see (PAGES.md rule 5): one line
  // says so and links to the teaching page, and the student's own forms
  // and getting-ready steps are left out.
  var cohortTabs = null;
  function drawRole(mine, teaching) {
    var only = teaching && !mine;
    root.querySelectorAll('[data-student-only]').forEach(function (s) { s.hidden = only; });
    root.querySelectorAll('[data-leader-only]').forEach(function (s) { s.hidden = !teaching; });
    root.querySelectorAll('[data-learner-view]').forEach(function (s) { s.hidden = teaching; });
    if (only) $('[data-setup]').hidden = true;
    if (window.CohortNav && !cohortTabs) cohortTabs = window.CohortNav.draw($('[data-cohort-nav]'), { cohort: cohort, teaching: teaching, member: !!mine, noRepo: !cohort.github_repo && !lib.course(cohort), current: 'home', panels: $('[data-cohort-panels]') });
  }

  // The hour of the session that leads, as the session page draws it.
  function drawHour(s) {
    var bar = $('[data-week-hour]');
    bar.replaceChildren();
    if (!s) return;
    db.from('scenes').select('kind, title, minutes').eq('session_id', s.id).order('position').then(function (r) {
      var fam = { question: 'ask', presenter: 'do', design: 'do', rooms: 'do', 'break': 'rest' };
      (r.data || []).forEach(function (x) {
        var seg = el('a', 'plan-seg fam-' + (fam[x.kind] || 'say'));
        seg.href = lib.sessionUrl(cohort.slug, s.number) + '&t=plan';
        seg.style.flexGrow = x.minutes;
        seg.title = x.title + ', ' + x.minutes + ' min';
        seg.setAttribute('aria-label', x.title + ', ' + x.minutes + ' minutes');
        bar.appendChild(seg);
      });
    });
  }
  // What the next session asks of this learner before it starts.
  function drawDue(next, mine) {
    var box = $('[data-week-due]');
    box.replaceChildren();
    box.hidden = true;
    var items = next && Array.isArray(next.prep_questions) ? next.prep_questions.filter(function (q) { return q && q.kind !== 'exchange' && q.prompt; }) : [];
    var ex = next && Array.isArray(next.prep_questions) ? next.prep_questions.filter(function (q) { return q && q.kind === 'exchange'; }) : [];
    if (!mine || (!items.length && !ex.length)) return;
    db.from('prep_answers').select('question_id').eq('session_id', next.id).eq('user_id', me.id).then(function (r) {
      var done = (r.data || []).length;
      var row = el('div', 'week-due-row');
      var left = items.length - done;
      row.appendChild(el('span', null, left > 0 ? left + (left === 1 ? ' question' : ' questions') + ' to answer before this session' + (ex.length ? ', and an exchange' : '') : ex.length ? 'An exchange to reply to before this session' : 'Your answers are in. You can change them until the session.'));
      var go = link(lib.sessionUrl(cohort.slug, next.number) + '&t=before', left > 0 ? 'Answer them' : 'See them');
      go.className = left > 0 ? 'btn-primary small' : 'btn-secondary small'; go.removeAttribute('target'); go.removeAttribute('rel');
      row.appendChild(go);
      box.appendChild(row);
      box.hidden = false;
    });
  }

  // The end-of-cohort survey, for a learner, until they answer it or it
  // closes (DECISIONS.md, "The end-of-cohort survey").
  function drawSurvey(mine) {
    var box = $('[data-week-survey]');
    box.replaceChildren();
    box.hidden = true;
    if (!mine) return;
    db.from('surveys').select('id, title, closes_at').eq('cohort_id', cohort.id).not('sent_at', 'is', null).gt('closes_at', new Date().toISOString()).then(function (r) {
      var open = r.data || [];
      if (!open.length) return;
      return db.from('survey_answers').select('survey_id').eq('user_id', me.id).in('survey_id', open.map(function (s) { return s.id; })).then(function (a) {
        var done = (a.data || []).map(function (x) { return x.survey_id; });
        box.replaceChildren();
        open.filter(function (s) { return done.indexOf(s.id) < 0; }).forEach(function (s) {
          var row = el('div', 'week-due-row');
          row.appendChild(el('span', null, s.title + ', open until ' + when(s.closes_at)));
          var go = link('/survey/?s=' + encodeURIComponent(s.id), 'Answer the survey');
          go.className = 'btn-primary small';
          row.appendChild(go);
          box.appendChild(row);
          box.hidden = false;
        });
      });
    });
  }

  function draw(people, mine, sessions, groups, shares, contact, teachers) {
    $('[data-title]').textContent = cohort.title;
    document.title = cohort.title + ' | Human Shaped';
    $('[data-lead]').textContent = cohort.description || '';
    $('[data-lead]').hidden = !cohort.description;
    var t = lib.currentAndNext(sessions, new Date(), cohort.session_minutes);
    week = t.current ? t.current.number : null;
    var myGroup = groups.filter(function (g) { return g.group_members.some(function (m) { return m.user_id === me.id; }); })[0];
    var room = myGroup ? safe(myGroup.meet_url) : null;
    // The next session leads, whatever week it is (COHORT-DESIGN.md).
    var lead = t.next || t.current;
    $('[data-week-kicker]').textContent = t.live ? 'Happening now' : t.next ? 'Next' : 'This week';
    // With no session, the heading already says This week.
    $('[data-week-kicker]').hidden = !lead;
    $('[data-week-title]').textContent = lead ? lib.sessionTitle(lead, cohort) : 'This week';
    var scope = (t.next && t.next.scope) || (t.current && t.current.scope) || '';
    $('[data-week-scope]').textContent = scope;
    $('[data-week-scope]').hidden = !scope;
    drawHour(lead);
    drawDue(t.next, mine);
    drawSurvey(mine);
    drawWeekMove(t.current ? t.current.number : null);
    // The plan now lives on the session's own page (JOURNEYS.md, the
    // walk-through audit), so This week links there instead of repeating it.
    var na = $('[data-next-actions]'); na.replaceChildren();
    // A finished cohort has no next session; its recordings stay below.
    if (cohort.status === 'finished') {
      $('[data-next-when]').textContent = 'This cohort has finished.';
    } else if (t.next) {
      // One button: the call. The date is the way to the session's page.
      var page = link(lib.sessionUrl(cohort.slug, t.next.number), (t.live ? 'Happening now: ' : '') + when(t.next.starts_at) + ', for ' + cohort.session_minutes + ' minutes.');
      page.removeAttribute('target'); page.removeAttribute('rel');
      $('[data-next-when]').replaceChildren(page);
      // During the group part, your group's own room comes first.
      var part = t.live ? lib.partNow(lib.agenda(cohort.session_minutes), t.next.starts_at, new Date()) : null;
      if (room && part && part.key === 'show') { var gr = link(room, 'Join your group’s room'); gr.className = 'btn-primary'; na.appendChild(gr); }
      if (t.next.mode !== 'own' && safe(t.next.meet_url)) { var j = link(t.next.meet_url, 'Join the call'); j.className = room && part && part.key === 'show' ? 'btn-secondary' : 'btn-primary'; na.appendChild(j); }
    } else {
      $('[data-next-when]').textContent = !sessions.length ? 'Not scheduled yet' : sessions.some(function (x) { return x.starts_at; }) ? 'All sessions done' : 'Dates to come';
    }

    $('[data-group-section]').hidden = !myGroup;
    if (myGroup) {
      var gb = $('[data-group]'); gb.replaceChildren();
      gb.appendChild(el('p', null, myGroup.name + (myGroup.expectations ? ': ' + myGroup.expectations : '')));
      var names = people.filter(function (p) { return p.user_id !== me.id && myGroup.group_members.some(function (m) { return m.user_id === p.user_id; }); }).map(function (p) { return nameOf(p.profiles); });
      gb.appendChild(el('p', 'small', names.length ? 'With ' + names.join(', ') + '.' : 'No one else yet.'));
      // The group's own Meet room, for the group part of each session
      // (Meet on our Google edition may have no breakout rooms).
      if (room) {
        var rp = el('p', 'actions');
        var rl = link(room, 'Your group\u2019s room'); rl.className = 'btn-secondary';
        rp.appendChild(rl);
        gb.appendChild(rp);
      }
    }

    var form = $('[data-my-app]');
    form.hidden = !mine;
    if (mine) {
      form.elements.app_name.value = mine.app_name || '';
      form.elements.app_repo.value = mine.app_repo || '';
      form.elements.app_url.value = mine.app_url || '';
      drawInviteLine();
    }
    var box = $('[data-people]'); box.replaceChildren();
    people.filter(function (p) { return p.role === 'student' || p.role === 'mentor'; }).forEach(function (p) { box.appendChild(personCard(p)); });
    if (!box.children.length) box.appendChild(el('p', 'small', 'No one has joined yet.'));
    // Teachers share and give feedback too, so their names are known here.
    drawShares(shares, people.concat((teachers || []).filter(function (t) {
      return !people.some(function (p) { return p.user_id === t.user_id; });
    })));
    syncShareForm();
    if (tools) drawBars();
    show('ready');
    if (mine) openBringBack();
  }

  // A stage's "Bring it back" (assets/path-marks.js) opens the form here
  // for that stage, once, with the person's own answer to the stage's
  // bar already chosen if they gave one. They still write it and send it.
  var bringOpened = false;
  function openBringBack() {
    var P = window.PathLib;
    var stage = P && P.bringParam(location.search);
    if (!stage || bringOpened) return;
    bringOpened = true;
    var form = $('[data-share-form]'), f = form.elements;
    f.kind.value = 'bring-back';
    var info = P.stageInfo(stage);
    f.note.placeholder = 'What you built in ' + (stage === 'setup' ? 'getting set up' : 'stage ' + stage + ', ' + info.title) + ', in your own words';
    syncShareForm();
    var go = function () {
      syncShareForm();
      if (cohortTabs) cohortTabs.go('mine');
      $('#share-title').scrollIntoView();
      f.note.focus({ preventScroll: true });
    };
    if (!tools) { go(); return; }
    db.from('stage_marks').select('state').eq('user_id', me.id).eq('stage', stage).eq('item', 'ready').maybeSingle().then(function (r) {
      var state = !r.error && r.data ? r.data.state : null;
      [].forEach.call(f.readiness, function (x) { x.checked = x.value === state; });
      go();
    });
  }

  // Where this cohort's calendar invitations go, set once on /account/
  // for every cohort (migration 20261023010000).
  function drawInviteLine() {
    var line = $('[data-invite-line]');
    if (!line) return;
    db.rpc('my_invite_address', { c: cohort.id }).then(function (r) {
      line.replaceChildren();
      if (r.error || !r.data) return;
      var change = link('/account/#calendar', 'Change');
      line.appendChild(document.createTextNode(r.data.email ? 'Each session’s invitation goes to ' + r.data.email + '. ' : 'Your sessions are not on your calendar. '));
      line.appendChild(change);
    });
  }

  $('[data-my-app]').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var f = ev.target.elements, msg = $('[data-my-app-message]');
    var repo = f.app_repo.value.trim() ? lib.repoPath(f.app_repo.value) : null;
    if (f.app_repo.value.trim() && !repo) { msg.textContent = 'Give the repository as owner/name, for example bea/garden-swap, or paste its GitHub link.'; return; }
    msg.textContent = 'Saving…';
    // The address is checked as it is saved, and the check is kept with it,
    // so a call knows how it can be shown (ADDON-DESIGN.md, "Showing a
    // learner's app").
    var appUrl = f.app_url.value.trim() || null, AL = window.AddonLib;
    Promise.resolve(appUrl && AL ? AL.checkLink(appUrl) : null).then(function (word) {
      return Promise.all([
        db.from('enrollments').update({ app_name: f.app_name.value.trim() || null, app_repo: repo, app_url: appUrl, app_check: word }).eq('cohort_id', cohort.id).eq('user_id', me.id),
        canShow
          ? db.from('enrollments').update({ app_public: f.app_public.checked }).eq('cohort_id', cohort.id).eq('user_id', me.id)
          : Promise.resolve({})
      ]).then(function (res) { return { res: res, word: word }; });
    }).then(function (out) {
      var bad = out.res.filter(function (r) { return r.error; })[0];
      var route = appUrl && AL ? AL.showRoute(appUrl, out.word).route : null;
      msg.textContent = bad ? 'Not saved: ' + window.UI.problem(bad.error) : 'Saved.' + (route === 'tab' ? ' In a call: ' + AL.routeWords('tab').toLowerCase() + '.' : '');
      if (!bad) load();
    });
  });

  $('[data-share-form]').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var f = ev.target.elements, msg = $('[data-share-message]');
    var url = f.url.value.trim();
    if (url && !safe(url)) { msg.textContent = 'Links need to start with https://.'; return; }
    var row = { cohort_id: cohort.id, user_id: me.id, kind: f.kind.value, url: url || null, note: f.note.value.trim() };
    // A bring-back's question and mark, only when given, so a share
    // without them works before the database has the columns.
    if (row.kind === 'bring-back' && tools) {
      var want = f.want_to_know.value.trim();
      if (want) row.want_to_know = want;
      if (f.readiness.value) row.readiness = f.readiness.value;
      if (f.readiness.value === 'not-yet') {
        row.missing = f.missing.value.trim();
        if (!row.missing) { msg.textContent = 'Say what is still missing, so it reads as your next step.'; return; }
      }
    }
    msg.textContent = 'Sharing…';
    db.from('shares').insert(row).then(function (r) {
      if (r.error) { msg.textContent = 'Not shared: ' + window.UI.problem(r.error); return; }
      ev.target.reset(); syncShareForm(); msg.textContent = 'Shared with your cohort.';
      load();
    });
  });
  $('[data-share-form]').addEventListener('change', syncShareForm);

  var again = $('[data-reload]'); if (again) again.addEventListener('click', load);
  load();
})();
