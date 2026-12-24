// The hub's connection to its database (Supabase), used by /account/.
// The project address and the publishable key are public by design; the
// rules about who can see and change what live in the database itself
// (supabase/migrations), not here.
(function () {
  var HUB = window.HUB;
  var root = document.querySelector('[data-account]');
  if (!root || !window.supabase || !HUB) return;
  var db = (HUB.client ? HUB.client() : window.supabase.createClient(HUB.url, HUB.key));

  function show(state) {
    root.querySelectorAll('.account-state').forEach(function (s) {
      s.hidden = s.getAttribute('data-state') !== state;
    });
  }
  function fail(message) {
    root.querySelector('[data-error-text]').textContent = message;
    root.querySelector('[data-load-error]').replaceChildren();
    root.querySelector('[data-plain-error]').hidden = false;
    show('error');
  }
  // The account could not be read: the kit's error gate, with Try again.
  function broke(error) {
    root.querySelector('[data-plain-error]').hidden = true;
    window.UI.gate(root.querySelector('[data-load-error]'), 'error', { retry: load, error: error && error.message ? error.message : String(error || 'no details') });
    show('error');
  }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function when(dateText) {
    if (!dateText) return 'Dates to come';
    var d = new Date(dateText + 'T12:00:00');
    return 'Begins ' + d.toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' });
  }

  // Your own app has its own page now (PAGES.md).
  if (location.hash === '#own-app') { location.replace('/apps/mine/'); return; }

  // GitHub sends people back here with an error in the address when
  // something goes wrong (for example, if sign-in is not switched on).
  var params = new URLSearchParams(location.search + '&' + location.hash.replace(/^#/, ''));
  // The cohorts page sends people here with ?join=<slug> for the cohort
  // they chose; they still click Join themselves. An invitation emailed
  // from a time poll adds &invite=<token> (migration 20261023010000): the
  // person asked to join by following it, so once signed in they join at
  // once, and the address they gave on the poll goes with them.
  var joining = params.get('join');
  var invite = /^[0-9a-f-]{36}$/i.test(params.get('invite') || '') ? params.get('invite') : null;
  // A leader's invitation link adds &k=<token>: the cohort is joined by that
  // link alone and is never on the cohorts page (migration 20261216020000).
  var ACL = window.AccountChipLib;
  var linkKey = ACL ? ACL.inviteKey(location.search + (location.hash ? '&' + location.hash.replace(/^#/, '') : '')) : null;
  function joinQuery() { return joining ? '?join=' + encodeURIComponent(joining) + (invite ? '&invite=' + invite : '') + (linkKey ? '&k=' + linkKey : '') : ''; }
  var arrivalError = params.get('error_description')
    ? 'GitHub sign-in did not finish: ' + params.get('error_description') + '. Nothing was saved.'
    : null;

  // The Meet add-on's sign-in window opens /account/?handoff=meet: once
  // signed in, this page hands the session to the panel that opened it
  // (window.opener, this origin only) and closes (assets/addon.js).
  var handoffMode = params.get('handoff') === 'meet';
  // The panel's "Sign in with GitHub" opens /account/?handoff=meet&via=github:
  // straight to GitHub, with no second choice of how to sign in.
  var viaGitHub = handoffMode && params.get('via') === 'github';
  function hasGitHub(session) {
    var p = (session && session.user && session.user.app_metadata && session.user.app_metadata.providers) || [];
    return p.indexOf('github') !== -1;
  }
  function goToGitHub() {
    show('loading');
    try { window.sessionStorage.setItem('hs-handoff', '1'); } catch (e) {}
    db.auth.signInWithOAuth({ provider: 'github', options: { redirectTo: location.origin + '/account/?handoff=meet' } })
      .then(function (r) { if (r.error) fail(window.UI.problem(r.error)); });
  }
  // The add-on's in-class chat (R15) opens /account/?handoff=github: this
  // window signs in with GitHub (at once, when the app is already
  // authorized), and hands only the GitHub token to the panel that opened
  // it, which keeps it in its own tab for the class (ChatLib).
  var githubMode = params.get('handoff') === 'github';
  // A plain sign-in lands on the person's own home (research/notes/
  // signed-in-experience-notes.md); joining a cohort and Meet's windows
  // stay here.
  var welcome = params.has('welcome');
  // ?next= is the page that asked for the sign-in. It is kept in this tab
  // across GitHub's redirect, which comes back with ?welcome.
  var NEXT = 'hs-next', next = null;
  try {
    if (params.has('next')) {
      var asked = ACL && ACL.safeNext(params.get('next'), location.origin);
      if (asked) window.sessionStorage.setItem(NEXT, asked); else window.sessionStorage.removeItem(NEXT);
      if (asked) welcome = true;
    } else if (!welcome) window.sessionStorage.removeItem(NEXT);
    next = window.sessionStorage.getItem(NEXT);
  } catch (e) { next = null; }
  var handoffNote = root.querySelector('[data-handoff-note]');
  if (handoffNote) handoffNote.hidden = !handoffMode;

  // Google sign-in beside GitHub (DECISIONS.md, "Google sign-in beside
  // GitHub"). Google's button signs in with an ID token, never a
  // redirect. The add-on opens /account/?link=github&handoff=meet after a
  // Google sign-in in Meet, to link the person's GitHub once.
  var G = window.GoogleSignInLib, AL = window.AddonLib;
  var linkMode = handoffMode && params.get('link') === 'github';
  function theme() {
    var t = document.documentElement.getAttribute('data-theme');
    if (t) return t;
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  function said(e) { return e && e.message ? e.message : String(e || 'no details'); }
  var googleShown = false;
  function showGoogleSignIn() {
    if (googleShown || !window.HSGoogle) return;
    googleShown = true;
    var status = root.querySelector('[data-google-status]');
    window.HSGoogle.mount({
      db: db, button: root.querySelector('[data-google-signin]'), prompt: false, theme: theme(),
      onSession: function () {
        if (handoffMode) { try { window.sessionStorage.setItem('hs-handoff', '1'); } catch (e) {} }
        else if (!joining) welcome = true;
        load();
      },
      onError: function (e) { status.textContent = 'Google sign-in did not finish: ' + said(e) + '.'; }
    });
  }
  function linkGitHub(redirect) {
    return db.auth.linkIdentity({ provider: 'github', options: { redirectTo: redirect } }).then(function (r) {
      if (r.error) throw r.error;
    });
  }

  // The add-on's window for linking GitHub: it asks the panel that opened
  // it for the panel's sign-in, links GitHub to that account, and, back
  // from GitHub, hands the sign-in (now with GitHub) to the panel.
  function linkFlow() {
    var text = root.querySelector('[data-linking-text]');
    var opener = null;
    try { opener = window.opener && !window.opener.closed ? window.opener : null; } catch (e) { opener = null; }
    show('linking');
    if (params.get('back') === '1' || params.get('error_description')) {
      var err = params.get('error_description');
      if (err) return linkFailed({ message: err, code: params.get('error_code') });
      return load();
    }
    if (!opener || !AL || !G) { text.textContent = 'This window lost track of Meet. Close it, and choose Link my GitHub account in the panel again.'; return; }
    window.addEventListener('message', function onMessage(event) {
      var tokens = AL.acceptHandoff(event, location.origin, opener);
      if (!tokens) return;
      window.removeEventListener('message', onMessage);
      try { window.sessionStorage.setItem('hs-handoff', '1'); } catch (e) {}
      db.auth.setSession(tokens).then(function (r) {
        if (r.error) { text.textContent = 'Your sign-in from Meet could not be used here: ' + window.UI.problem(r.error) + '.'; return; }
        text.textContent = 'Taking you to GitHub…';
        return linkGitHub(location.origin + '/account/?link=github&handoff=meet&back=1');
      }).catch(linkFailed);
    });
    opener.postMessage(G.wantMessage(), location.origin);
  }

  // GitHub refused because that GitHub account already has an account
  // here. If the one signed in now is the empty Google-only account just
  // made, it can go, and the person signs in with their GitHub account.
  function linkFailed(err) {
    if (!G || !G.alreadyLinkedElsewhere(err)) return fail('Linking GitHub did not finish: ' + said(err) + '.');
    show('link-elsewhere');
    var text = root.querySelector('[data-elsewhere-text]');
    var useGitHub = root.querySelector('[data-use-github-account]');
    text.textContent = 'Sign in with GitHub, then link Google from your account.';
    db.auth.getUser().then(function (u) {
      var user = u.data && u.data.user;
      if (!user) return null;
      return db.from('profiles').select('github_login').eq('id', user.id).maybeSingle().then(function (p) {
        if (!G.emptyGoogleOnly(user.identities, p.data)) return;
        text.textContent = 'Google made a new, empty account. Signing in with GitHub removes it; then link Google from your account.';
        useGitHub.hidden = false;
      });
    });
    useGitHub.addEventListener('click', function () {
      useGitHub.disabled = true;
      var status = root.querySelector('[data-elsewhere-status]');
      db.rpc('delete_my_account').then(function (r) {
        if (r.error) { useGitHub.disabled = false; status.textContent = 'The empty account could not be removed: ' + window.UI.problem(r.error) + '.'; return; }
        return db.auth.signOut({ scope: 'local' }).then(function () {
          try { window.sessionStorage.setItem('hs-handoff', '1'); } catch (e) {}
          return db.auth.signInWithOAuth({ provider: 'github', options: { redirectTo: location.origin + '/account/?handoff=meet' } });
        });
      });
    });
  }

  // The ways to sign in to this account, with linking and unlinking. The
  // last one cannot be taken away (Supabase refuses that too).
  var googleLinkShown = false;
  // A Google-only account takes GitHub by signing in with it: the account
  // offers a one-time code, GitHub's sign-in comes back here, and the GitHub
  // account takes the code, so the Google sign-in moves onto it (migration
  // 20261112060000). This works whether or not that GitHub account is new.
  var MERGE = 'hs-merge-code', mergeNote = '';
  function signInWithGitHubKeepingGoogle(status) {
    return db.rpc('offer_account_merge').then(function (r) {
      if (r.error) throw r.error;
      try { window.sessionStorage.setItem(MERGE, r.data); } catch (e) {}
      return db.auth.signInWithOAuth({ provider: 'github', options: { redirectTo: location.origin + '/account/' } });
    }).catch(function (e) { status.textContent = 'GitHub was not added: ' + window.UI.problem(e) + '.'; });
  }
  function drawLinked() {
    var list = root.querySelector('[data-linked]');
    var status = root.querySelector('[data-linked-status]');
    if (!G || !list) return;
    if (mergeNote) { status.textContent = mergeNote; mergeNote = ''; }
    db.auth.getUserIdentities().then(function (r) {
      var ids = (r.data && r.data.identities) || [];
      list.replaceChildren();
      var rows = [];
      var gh = G.identityFor(ids, 'github');
      rows.push(['github', 'GitHub', gh]);
      var googles = ids.filter(function (i) { return i && i.provider === 'google'; });
      if (googles.length) googles.forEach(function (g) { rows.push(['google', 'Google', g]); });
      else rows.push(['google', 'Google', null]);
      rows.forEach(function (pv) {
        var idn = pv[2];
        var data = (idn && idn.identity_data) || {};
        var li = el('li');
        li.appendChild(el('strong', null, pv[1]));
        li.appendChild(document.createTextNode(idn
          ? (pv[0] === 'github' && data.user_name ? ', linked as @' + data.user_name : data.email ? ', linked as ' + data.email : ', linked')
          : ', not linked'));
        if (idn && ids.length >= 2) {
          var b = el('button', 'btn-secondary small', 'Unlink');
          b.type = 'button';
          b.addEventListener('click', function () {
            window.UI.confirm({ title: 'Unlink ' + (data.email || pv[1]) + '?', body: pv[0] === 'github' ? 'Without GitHub, your cohorts cannot reach you.' : 'That Google account will no longer sign you in.', action: 'Unlink' }).then(function (ok) { if (ok) unlink(); });
          });
          function unlink() {
            b.disabled = true;
            db.auth.unlinkIdentity(idn).then(function (u) {
              if (u.error) { b.disabled = false; status.textContent = 'Not unlinked: ' + window.UI.problem(u.error) + '.'; return; }
              status.textContent = (data.email || pv[1]) + ' unlinked';
              load();
            });
          }
          li.appendChild(document.createTextNode(' '));
          li.appendChild(b);
        }
        if (!idn && pv[0] === 'github') {
          var l = el('button', 'btn-secondary small', 'Add GitHub');
          l.type = 'button';
          l.addEventListener('click', function () { l.disabled = true; signInWithGitHubKeepingGoogle(status).then(function () { l.disabled = false; }); });
          li.appendChild(document.createTextNode(' '));
          li.appendChild(l);
        }
        list.appendChild(li);
      });
      // Any number of Google accounts can sign in to one account.
      var googleBox = root.querySelector('[data-google-link]');
      var addLabel = root.querySelector('[data-google-add]');
      googleBox.hidden = false;
      if (addLabel) addLabel.hidden = false;
      if (!googleLinkShown && window.HSGoogle) {
        googleLinkShown = true;
        window.HSGoogle.mount({
          db: db, button: googleBox, link: true, prompt: false, theme: theme(),
          onSession: function () { status.textContent = 'Google account added'; googleLinkShown = false; drawLinked(); },
          onError: function (e) {
            status.textContent = G.alreadyLinkedElsewhere(e)
              ? 'That Google account belongs to another account here. Sign in with it in Meet, then choose Sign in with GitHub.'
              : 'Adding the Google account did not finish: ' + said(e) + '.';
          }
        });
      }
    });
  }

  root.querySelector('[data-sign-in]').addEventListener('click', function () {
    if (handoffMode) { try { window.sessionStorage.setItem('hs-handoff', '1'); } catch (e) {} }
    db.auth.signInWithOAuth({
      provider: 'github',
      options: { redirectTo: location.origin + '/account/' + (handoffMode ? '?handoff=meet' : joining ? joinQuery() : '?welcome') }
    }).then(function (r) { if (r.error) fail(window.UI.problem(r.error)); });
  });
  root.querySelector('[data-retry]').addEventListener('click', function () {
    history.replaceState(null, '', '/account/' + joinQuery());
    arrivalError = null;
    load();
  });
  // GitHub hands over the person's GitHub token once, right after sign-in.
  // Keep it for this tab only, so the cohort page can read the cohort's
  // conversation, and take it out of the long-lived saved session
  // (DiscussionsLib; research/notes/cohort-conversation-notes.md, part 7).
  var stores = {};
  try { stores.session = window.sessionStorage; stores.local = window.localStorage; } catch (e) {}
  // The name others see (migration 20261022010000): typed here, saved on
  // Save, and empty falls back to the GitHub name.
  function drawNameForm(p, uid) {
    var form = root.querySelector('[data-name-form]');
    if (!form) return;
    var input = form.querySelector('[data-name-input]'), say = form.querySelector('[data-say-input]');
    input.value = p.display_name || '';
    if (say) say.value = p.say_like || '';
    input.placeholder = p.github_login || '';
    if (form.dataset.ready) return;
    form.dataset.ready = '1';
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var name = input.value.replace(/\s+/g, ' ').trim() || null;
      var msg = form.querySelector('[data-name-message]');
      var patch = { display_name: name };
      if (say) patch.say_like = say.value.replace(/\s+/g, ' ').trim() || null;
      db.from('profiles').update(patch).eq('id', uid).select('display_name, say_like').single().then(function (r) {
        if (r.error) return window.UI.say(msg, 'Not saved: ' + window.UI.problem(r.error), 'problem');
        input.value = r.data.display_name || '';
        if (say) say.value = r.data.say_like || '';
        root.querySelector('[data-name]').textContent = r.data.display_name || p.github_login || 'You';
        if (window.HS && window.HS.roles) window.HS.roles({ name: r.data.display_name });
        window.UI.say(msg, 'Saved');
      });
    });
  }
  // Right after a GitHub sign-in or link, the refresh token goes to the
  // server (GitHubToken.keep) before the long-lived copy is scrubbed.
  function keepGitHubToken(session) {
    var trading = window.GitHubToken && session && session.provider_refresh_token;
    var kept = trading ? window.GitHubToken.keep(db, session) : Promise.resolve();
    // While the trade runs the session's own token is about to die, so it is not held.
    if (window.DiscussionsLib) window.DiscussionsLib.tokenFrom(trading ? Object.assign({}, session, { provider_token: null }) : session, stores, Date.now(), db.auth.storageKey);
    return kept;
  }
  root.querySelector('[data-sign-out]').addEventListener('click', function () {
    if (window.DiscussionsLib) window.DiscussionsLib.forget(stores.session);
    var gone = window.GitHubToken ? window.GitHubToken.forget(db) : Promise.resolve();
    gone.then(function () { return db.auth.signOut(); }).then(load);
  });

  var deleteDialog = document.querySelector('[data-delete-dialog]');
  root.querySelector('[data-delete-open]').addEventListener('click', function () { deleteDialog.showModal(); });
  deleteDialog.addEventListener('close', function () {
    if (deleteDialog.returnValue !== 'delete') return;
    db.rpc('delete_my_account').then(function (r) {
      if (r.error) return fail('Your account could not be deleted just now: ' + window.UI.problem(r.error));
      if (window.DiscussionsLib) window.DiscussionsLib.forget(stores.session);
      db.auth.signOut().then(function () {
        show('signed-out');
        root.querySelector('[data-state="signed-out"] .small').textContent =
          'Your account and everything you shared here have been deleted.';
      });
    });
  });

  var leaveDialog = document.querySelector('[data-leave-dialog]');
  var leavingCohort = null;
  leaveDialog.addEventListener('close', function () {
    if (leaveDialog.returnValue !== 'leave' || !leavingCohort) return;
    var leaving = leavingCohort;
    db.rpc('leave_cohort', { c: leaving }).then(function (r) {
      if (r.error) return fail('You could not leave just now: ' + window.UI.problem(r.error));
      // Take them off the cohort's GitHub team too, so the conversation
      // closes when membership does.
      db.functions.invoke('cohort-access', { body: { action: 'leave', cohort_id: leaving } }).catch(function () {});
      if (window.HS && window.HS.forgetRoles) window.HS.forgetRoles();
      load();
    });
  });

  var needsLink = false;
  function cohortCard(c, mine) {
    var card = el('article', 'cohort-card');
    card.appendChild(el('h3', null, c.title));
    card.appendChild(el('p', 'small', when(c.starts_on) + (c.schedule === 'custom' ? '' : ', ' + c.weeks + ' weeks') + '.'));
    if (window.TeachLib) card.appendChild(el('p', 'small', window.TeachLib.scheduleText(c, Intl.DateTimeFormat().resolvedOptions().timeZone)));
    if (c.description) card.appendChild(el('p', null, c.description));
    if (mine && c.myRole === 'mentor') card.appendChild(el('p', 'small', 'You are a returning learner in this cohort.'));
    if (!mine) {
      var kept = el('p', 'small', 'Sessions are recorded, and what happens in them is kept. ');
      var why = el('a', null, 'What is kept'); why.href = '/privacy/#google';
      kept.appendChild(why); card.appendChild(kept);
    }
    var actions = el('div', 'actions');
    if (mine) {
      var open = el('a', 'btn-primary', 'Open your cohort');
      open.href = '/cohort/?c=' + encodeURIComponent(c.slug);
      actions.appendChild(open);
      var leave = el('button', 'btn-danger', 'Leave this cohort');
      leave.type = 'button';
      leave.addEventListener('click', function () { leavingCohort = c.id; leaveDialog.showModal(); });
      actions.appendChild(leave);
    } else {
      var join = el('button', 'btn-primary', 'Join this cohort');
      join.type = 'button';
      join.addEventListener('click', function () {
        join.disabled = true;
        db.auth.getUser().then(function (u) {
          return db.from('enrollments').insert({ cohort_id: c.id, user_id: u.data.user.id });
        }).then(function (r) {
          if (r.error) { join.disabled = false; return fail('You could not join just now: ' + window.UI.problem(r.error)); }
          // Open the cohort's conversation on GitHub (if the cohort has no
          // team yet, the cohort page offers it again later), claim the
          // invitation they followed, and land on the cohort they joined.
          var claimed = invite && c.slug === joining ? db.rpc('claim_invitation', { t: invite }).then(function () {}, function () {}) : Promise.resolve();
          var access = db.functions.invoke('cohort-access', { body: { action: 'join', cohort_id: c.id } }).then(function () {}, function () {});
          if (window.HS && window.HS.forgetRoles) window.HS.forgetRoles();
          Promise.all([claimed, access]).then(function () { location.assign('/cohort/?c=' + encodeURIComponent(c.slug)); });
        });
      });
      actions.appendChild(join);
    }
    card.appendChild(actions);
    return card;
  }

  // Hand the session to the Meet panel that opened this window: only the
  // two Supabase tokens (AddonLib.handoff), only to this site's origin.
  // If this window signed in only for the panel, it then forgets the
  // session itself, so the panel and this browser never refresh the same
  // session from two places (Supabase would end it). If someone was
  // already signed in here, they stay signed in here.
  function handOff(session) {
    var msg = window.AddonLib ? window.AddonLib.handoff(session) : null;
    var opener = null;
    try { opener = window.opener && !window.opener.closed ? window.opener : null; } catch (e) { opener = null; }
    var text = root.querySelector('[data-handoff-text]');
    var signedInHere = false;
    try { signedInHere = window.sessionStorage.getItem('hs-handoff') === '1'; window.sessionStorage.removeItem('hs-handoff'); } catch (e) {}
    if (!opener || !msg) {
      text.textContent = 'This window lost track of Meet. In Meet’s panel, choose “Use my humanshaped.org sign-in”.';
      return show('handoff');
    }
    opener.postMessage(msg, location.origin);
    if (signedInHere) {
      try { db.auth.stopAutoRefresh(); window.localStorage.removeItem(db.auth.storageKey); } catch (e) {}
    }
    text.textContent = 'You are signed in inside Meet, and this window can close now.';
    show('handoff');
    setTimeout(function () { window.close(); }, 1500);
  }

  function githubHandOff(session) {
    var text = root.querySelector('[data-handoff-text]');
    var D = window.DiscussionsLib, CL = window.ChatLib;
    var opener = null;
    try { opener = window.opener && !window.opener.closed ? window.opener : null; } catch (e) { opener = null; }
    var token = D && session ? D.tokenFrom(session, stores, Date.now(), db.auth.storageKey) : null;
    if (!token) {
      if (params.get('fresh') === '1') { text.textContent = 'GitHub did not hand over a token. Close this window and choose Connect GitHub in the panel again.'; return show('handoff'); }
      text.textContent = 'Taking you to GitHub…';
      show('handoff');
      return db.auth.signInWithOAuth({ provider: 'github', options: { redirectTo: location.origin + '/account/?handoff=github&fresh=1' } });
    }
    var msg = CL ? CL.tokenMessage(token) : null;
    if (!opener || !msg) { text.textContent = 'This window lost track of Meet. Close it, and choose Connect GitHub in the panel again.'; return show('handoff'); }
    opener.postMessage(msg, location.origin);
    text.textContent = 'The class chat in Meet can post as you now, and this window can close.';
    show('handoff');
    setTimeout(function () { window.close(); }, 1500);
  }

  // The join card for an invitation link (migration 20261216020000): the
  // cohort's own facts, the account chip, and one Join. A Google account
  // with nothing in it also gets the choice row, in case the person is in
  // this cohort already with another account.
  function inviteCard(box, user, profile, enrolledCount, leads) {
    db.rpc('cohort_by_invite', { t: linkKey }).then(function (r) {
      if (r.error || !r.data) { box.appendChild(el('p', 'small error', 'This invitation link does not work. Ask the person who sent it for a new one.')); return; }
      var c = r.data;
      var card = el('article', 'cohort-card chosen');
      var head = ACL ? paintInviteHead(c) : { when: '' };
      if (head.when) card.appendChild(el('p', null, head.when));
      var chipHost = el('div');
      card.appendChild(chipHost);
      if (window.AccountChip) window.AccountChip.mount(chipHost, { user: user, profile: profile, suggest: c.suggest_domain, db: db });
      var line = ACL ? ACL.suggestLine(c.suggest_domain) : '';
      if (line) card.appendChild(el('p', 'small', line));
      var status = el('p', 'small');
      status.setAttribute('role', 'status');
      var actions = el('div', 'actions');
      var join = el('button', 'btn-primary', 'Join this cohort');
      join.type = 'button';
      join.addEventListener('click', function () {
        join.disabled = true;
        db.rpc('join_cohort', { t: linkKey }).then(function (j) {
          if (j.error) { join.disabled = false; status.textContent = 'You could not join just now: ' + window.UI.problem(j.error); return; }
          var access = db.functions.invoke('cohort-access', { body: { action: 'join', cohort_id: j.data.id } }).then(function () {}, function () {});
          if (window.HS && window.HS.forgetRoles) window.HS.forgetRoles();
          // A cohort whose first time is still being decided sends the new member
          // straight to that poll: choosing a time is the one thing they came for.
          access.then(function () {
            return db.rpc('my_open_items').then(function (r) {
              var poll = (r.data || []).filter(function (x) { return x.kind === 'poll' && x.slug === j.data.slug && /^[0-9a-f]{32}$/.test(x.token || ''); })[0];
              location.assign(poll ? '/times/#' + poll.token : '/cohort/?c=' + encodeURIComponent(j.data.slug));
            }, function () { location.assign('/cohort/?c=' + encodeURIComponent(j.data.slug)); });
          });
        });
      });
      actions.appendChild(join);
      card.appendChild(actions);
      card.appendChild(status);
      if (ACL && window.MergeAccounts && ACL.offersMerge({ github: !!profile.github_login, leads: leads, enrollments: enrolledCount })) {
        var more = el('details', 'join-already');
        more.appendChild(el('summary', null, 'Already in this cohort with another account?'));
        var row = window.MergeAccounts.choice({
          db: db, theme: theme(), redirect: location.origin + '/account/' + joinQuery(),
          onDone: function () { load(); }, onNotNow: function () { more.open = false; }
        });
        more.appendChild(row);
        card.appendChild(more);
      }
      box.appendChild(card);
    });
  }
  // Someone with no GitHub may combine this account with another: the one
  // they are in gives itself to the one that joined first, or to GitHub.
  function drawMergeSlot(user, profile) {
    var slot = root.querySelector('[data-merge-slot]');
    if (!slot) return;
    slot.replaceChildren();
    if (!window.MergeAccounts || (profile && profile.github_login)) return;
    var more = el('details', 'ui-disclosure join-already');
    more.appendChild(el('summary', null, 'Combine with another account'));
    more.appendChild(window.MergeAccounts.choice({
      db: db, theme: theme(), heading: false, redirect: location.origin + '/account/',
      onDone: function () { load(); }
    }));
    slot.appendChild(more);
  }
  // An invitation link, seen before signing in: the cohort's name and, when
  // its leader suggests one, the account most people use.
  // The page's own heading and lead become the cohort's, so an invitation
  // says nothing but what is about that cohort.
  function paintInviteHead(c) {
    var h = ACL.inviteHead(c, function (x) { return window.TeachLib ? window.TeachLib.scheduleText(x, Intl.DateTimeFormat().resolvedOptions().timeZone) : ''; });
    var title = document.querySelector('[data-account-title]');
    if (title) title.textContent = h.title;
    var lead = document.querySelector('[data-account-lead]');
    if (lead) lead.textContent = h.lead;
    return h;
  }
  function drawInviteSignedOut() {
    var box = root.querySelector('[data-invite-card]');
    if (!box || !linkKey || !joining) return;
    db.rpc('cohort_by_invite', { t: linkKey }).then(function (r) {
      if (r.error || !r.data) { box.textContent = 'This invitation link does not work. Ask the person who sent it for a new one.'; box.hidden = false; return; }
      var head = ACL ? paintInviteHead(r.data) : { when: '' };
      box.replaceChildren();
      if (head.when) box.appendChild(el('p', null, head.when));
      var line = ACL ? ACL.suggestLine(r.data.suggest_domain) : '';
      if (line) box.appendChild(el('p', 'small', line));
      box.hidden = false;
    });
  }
  // Until the cohort's own words arrive, the generic lead is not shown to someone who came for one cohort.
  if (joining && linkKey) {
    var t0 = document.querySelector('[data-account-title]'), l0 = document.querySelector('[data-account-lead]');
    if (t0) t0.textContent = 'Join';
    if (l0) l0.textContent = '';
    var gh0 = root.querySelector('[data-sign-in]');
    if (gh0) { gh0.className = 'text-button'; gh0.replaceChildren(document.createTextNode('Use GitHub instead')); }
  }
  drawInviteSignedOut();

  function load() {
    show('loading');
    db.auth.getSession().then(function (s) {
      var session = s.data && s.data.session;
      if (githubMode) return githubHandOff(session);
      if (!session) {
        if (arrivalError) fail(arrivalError);
        else if (viaGitHub) goToGitHub();
        else { show('signed-out'); showGoogleSignIn(); }
        return;
      }
      // The panel asked for GitHub, and this window holds a sign-in without it.
      if (handoffMode && viaGitHub && !hasGitHub(session)) return goToGitHub();
      if (handoffMode) return handOff(session);
      // The token goes to the server before the page moves on, or the move cancels
      // the trade and this sign-in is never kept (found November 6, 2026).
      if (welcome) {
        var go = function () {
          try { window.sessionStorage.removeItem(NEXT); } catch (e) {}
          location.replace((ACL && ACL.safeNext(next, location.origin)) || '/');
        };
        return Promise.race([keepGitHubToken(session), new Promise(function (ok) { setTimeout(ok, 4000); })]).then(go, go);
      }
      var uid = session.user.id;
      // Someone signed in is on their account, whatever loads next.
      var head = document.querySelector('[data-account-title]'), sub = document.querySelector('[data-account-lead]');
      if (head && !joining) { head.textContent = 'Your account'; if (sub) sub.textContent = ''; }
      keepGitHubToken(session);
      var mergeCode = null;
      try { mergeCode = window.sessionStorage.getItem(MERGE); window.sessionStorage.removeItem(MERGE); } catch (e) {}
      if (mergeCode) {
        return db.rpc('accept_account_merge', { merge_code: mergeCode }).then(function (m) {
          if (m.error) mergeNote = 'The accounts were not combined: ' + window.UI.problem(m.error) + '.';
          load();
        }, function () { load(); });
      }
      return Promise.all([
        db.from('profiles').select('github_login, display_name, avatar_url, say_like').eq('id', uid).single(),
        db.from('enrollments').select('status, role, cohorts(id, slug, title, starts_on, weeks, schedule, description, status, session_weekday, session_time, session_minutes, time_zone)').eq('user_id', uid).neq('status', 'left'),
        db.from('cohorts').select('id, slug, title, starts_on, weeks, schedule, description, status, session_weekday, session_time, session_minutes, time_zone, details').eq('status', 'open').order('starts_on'),
        db.from('teachers').select('user_id').eq('user_id', uid).maybeSingle()
      ]).then(function (res) {
        var bad = res.filter(function (r) { return r.error; })[0];
        if (bad) return broke(bad.error);
        var p = res[0].data;
        root.querySelector('[data-name]').textContent = p.display_name || p.github_login || 'You';
        drawNameForm(p, uid);
        var title = document.querySelector('[data-account-title]');
        if (title) title.textContent = 'Your account';
        var lead = document.querySelector('[data-account-lead]');
        if (lead) lead.textContent = '';
        var a = root.querySelector('[data-github-link]');
        if (p.github_login) {
          a.textContent = '@' + p.github_login;
          a.href = 'https://github.com/' + encodeURIComponent(p.github_login);
        } else {
          root.querySelector('[data-signed-in-as]').textContent = 'Signed in with Google.';
        }
        needsLink = !!(G && G.needsGitHub(p));
        root.querySelector('[data-needs-github]').hidden = !needsLink;
        drawLinked();
        var chipHost = root.querySelector('[data-account-chip]');
        if (chipHost && window.AccountChip) {
          window.AccountChip.mount(chipHost, { user: session.user, profile: p, db: db });
          var plain = root.querySelector('[data-who-plain]');
          if (plain) plain.hidden = true;
        }
        drawMergeSlot(session.user, p);
        var img = root.querySelector('[data-avatar]');
        if (p.avatar_url && /^https:\/\//.test(p.avatar_url)) img.src = p.avatar_url; else img.hidden = true;

        var mine = res[1].data.filter(function (e) { return e.cohorts; }).map(function (e) {
          return Object.assign({}, e.cohorts, { myRole: e.role });
        });
        var mineIds = mine.map(function (c) { return c.id; });
        var myBox = root.querySelector('[data-my-cohorts]');
        myBox.replaceChildren();
        if (!mine.length) myBox.appendChild(el('p', 'small', 'You are not in a cohort yet.'));
        mine.forEach(function (c) { myBox.appendChild(cohortCard(c, true)); });

        var open = res[2].data.filter(function (c) { return mineIds.indexOf(c.id) === -1; });
        var openBox = root.querySelector('[data-open-cohorts]');
        openBox.replaceChildren();
        var viaLink = !!(linkKey && joining);
        if (viaLink && mine.some(function (c) { return c.slug === joining; })) { location.assign('/cohort/?c=' + encodeURIComponent(joining)); return; }
        if (viaLink) {
          open = [];
          // Someone who came to join a cohort sees that, and nothing else of the account.
          var signedIn = root.querySelector('[data-state="signed-in"]');
          if (signedIn) signedIn.classList.add('is-joining');
          var openHead = root.querySelector('[data-open-heading]');
          if (openHead) openHead.hidden = true;
          inviteCard(openBox, session.user, p, mine.length, !!(res[3] && res[3].data));
        } else if (!open.length) openBox.appendChild(el('p', 'small', 'No cohort is open for sign-up right now. When one opens, it will be here, and on the cohorts page.'));
        var chosen = !viaLink && joining && open.filter(function (c) { return c.slug === joining; })[0];
        if (viaLink) {
          // The card above is the whole choice.
        } else if (chosen) {
          open = [chosen].concat(open.filter(function (c) { return c !== chosen; }));
        } else if (joining && mine.some(function (c) { return c.slug === joining; })) {
          // Already in: an invitation they follow again still brings its
          // address along, and they go straight to the cohort.
          if (invite) {
            db.rpc('claim_invitation', { t: invite }).then(function () {}, function () {}).then(function () { location.assign('/cohort/?c=' + encodeURIComponent(joining)); });
            return;
          }
          myBox.prepend(el('p', 'small', 'You are already in this cohort.'));
        } else if (joining && !viaLink) {
          openBox.appendChild(el('p', 'small', 'The cohort you chose is not open for sign-up any more.'));
        }
        open.forEach(function (c) {
          var card = cohortCard(c, false);
          if (c === chosen) {
            card.classList.add('chosen');
            card.insertBefore(el('p', 'kicker', 'The cohort you chose'), card.firstChild);
            var chosenChip = el('div');
            card.insertBefore(chosenChip, card.querySelector('.actions'));
            if (window.AccountChip) window.AccountChip.mount(chosenChip, { user: session.user, profile: p, db: db, suggest: c.details && c.details.suggest_domain });
            var chosenLine = ACL ? ACL.suggestLine(c.details && c.details.suggest_domain) : '';
            if (chosenLine) card.insertBefore(el('p', 'small', chosenLine), card.querySelector('.actions'));
            card.querySelector('button').className = 'btn-primary';
          }
          openBox.appendChild(card);
        });
        root.querySelector('[data-open-section]').hidden = !joining;
        if (chosen && invite) { var go = openBox.querySelector('.chosen button'); if (go) go.click(); }
        drawNotes(uid);
        drawPath(uid);
        drawReach(uid, p);
        drawCalendar(uid);
        drawCredential(uid);
        show('signed-in');
      });
    }).catch(function (err) {
      fail('Signing in did not finish: ' + (err && err.message ? err.message : 'no details') + '.');
    });
  }

  // Mentoring (DECISIONS.md, "Alumni"; migration 20261003200000): someone
  // who holds the credential can join an open or running cohort as a
  // mentor. The database decides who may (can_mentor, join_as_mentor);
  // this only offers it. Before the migration, can_mentor is missing and
  // the section stays away.
  // How a teacher may reach you when you are not on the site
  // (research/notes/reach-notes.md). Read on its own, so the page works
  // before the hub's database has reach_choices.
  var reachWired = false;
  // Where each session's calendar invitation goes (migration
  // 20261023010000): blank means the sign-in email, shown as the
  // placeholder, and unticking takes the sessions off the calendar.
  var calendarWired = false;
  function drawCalendar(uid) {
    var section = root.querySelector('[data-calendar-section]');
    if (!section) return;
    var form = root.querySelector('[data-calendar-form]'), status = root.querySelector('[data-calendar-status]');
    Promise.all([
      db.from('calendar_preferences').select('email, invites').eq('user_id', uid).maybeSingle(),
      db.rpc('my_sign_in_email')
    ]).then(function (res) {
      if (res[0].error) { section.hidden = true; return; }
      var row = res[0].data || {};
      form.elements.email.value = row.email || '';
      form.elements.email.placeholder = res[1].data || 'you@example.org';
      form.elements.invites.checked = row.invites !== false;
      section.hidden = false;
      if (location.hash === '#calendar') section.scrollIntoView();
      if (calendarWired) return;
      calendarWired = true;
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var email = form.elements.email.value.trim().toLowerCase();
        if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { status.textContent = 'That does not look like an email address.'; return; }
        status.textContent = 'Saving';
        db.from('calendar_preferences').upsert({ user_id: uid, email: email || null, invites: form.elements.invites.checked, updated_at: new Date().toISOString() }).select('user_id').then(function (s) {
          status.textContent = s.error ? 'Not saved: ' + window.UI.problem(s.error) : 'Saved. Your calendar catches up within the hour.';
        });
      });
    });
  }

  function drawReach(uid, profile) {
    var R = window.ReachLib;
    var section = root.querySelector('[data-reach-section]');
    if (!R || !section) return;
    var form = root.querySelector('[data-reach-form]');
    var status = root.querySelector('[data-reach-status]');
    var clear = root.querySelector('[data-reach-clear]');
    // Reminders are on until someone stops them (migration 20261104010000).
    var remind = root.querySelector('[data-reminders]'), remindSaid = root.querySelector('[data-reminders-status]');
    // Reminders are GitHub's emails: with no GitHub there is nothing to switch.
    var noGitHub = !(profile && profile.github_login);
    root.querySelector('[data-reminders-on]').hidden = noGitHub;
    root.querySelector('[data-reminders-off]').hidden = !noGitHub;
    if (noGitHub) remind.checked = false;
    else if (remind) {
      db.from('reminder_choices').select('stopped').eq('user_id', uid).maybeSingle().then(function (r) { remind.checked = !(r.data && r.data.stopped); });
      if (!remind.dataset.wired) {
        remind.dataset.wired = '1';
        remind.addEventListener('change', function () {
          remindSaid.textContent = 'Saving…';
          db.from('reminder_choices').upsert({ user_id: uid, stopped: !remind.checked, updated_at: new Date().toISOString() }).then(function (s) {
            remindSaid.textContent = s.error ? 'Not saved: ' + window.UI.problem(s.error) + '.' : 'Saved';
          });
        });
      }
    }
    db.from('reach_choices').select('email, teachers_may_email').eq('user_id', uid).maybeSingle().then(function (r) {
      if (r.error) { section.hidden = true; return; }
      var row = r.data || {};
      form.elements.email.value = row.email || '';
      form.elements.teachers_may_email.checked = !!row.teachers_may_email;
      clear.hidden = !r.data;
      section.hidden = false;
      if (reachWired) return;
      reachWired = true;
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var checked = R.checkChoice({
          email: form.elements.email.value,
          teachers_may_email: form.elements.teachers_may_email.checked,
          notices: false
        });
        if (checked.error) { status.textContent = checked.error; return; }
        status.textContent = 'Saving…';
        db.from('reach_choices').upsert(Object.assign({ user_id: uid }, checked.row)).select('user_id').then(function (s) {
          if (s.error) { status.textContent = 'Not saved: ' + window.UI.problem(s.error) + '.'; return; }
          var row = checked.row;
          status.textContent = 'Saved';
          clear.hidden = false;
        });
      });
      clear.addEventListener('click', function () {
        status.textContent = 'Forgetting…';
        db.from('reach_choices').delete().eq('user_id', uid).then(function (d) {
          if (d.error) { status.textContent = 'Not forgotten: ' + window.UI.problem(d.error) + '.'; return; }
          form.reset();
          clear.hidden = true;
          status.textContent = 'Address removed';
        });
      });
    });
  }

  // A builder's own app, outside any cohort (G2, BuilderLib). Before the
  // hub's database has builder_apps, the section stays away.
  // The credentials recorded for you (migration 20261003070000; the
  // holder reads their own). Each links to its own page once signed,
  // where the file itself can be downloaded or checked.
  function drawCredential(uid) {
    var C = window.CredentialLib;
    var section = root.querySelector('[data-credential-section]');
    if (!C || !section) return;
    db.from('credentials').select('id, platforms, issued_at, signed_at, revoked_at, revoked_reason, cohorts(title)')
      .eq('user_id', uid).order('issued_at', { ascending: false }).then(function (r) {
        var rows = r.error ? [] : r.data;
        section.hidden = !rows.length;
        var box = root.querySelector('[data-credential-list]');
        box.replaceChildren();
        var U = window.UI, list = U.rows();
        var day = function (iso) { return new Date(iso).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }); };
        rows.forEach(function (c) {
          var state = C.standing({ signed: c.signed_at, revoked_at: c.revoked_at });
          var title = C.levelName(C.levelFor(c.platforms)) + (c.cohorts && c.cohorts.title ? ', ' + c.cohorts.title : '');
          var signed = state === 'signed', waiting = state === 'waiting';
          list.appendChild(U.row({
            title: title, href: signed ? '/credential/?id=' + encodeURIComponent(c.id) : null,
            meta: signed ? day(c.signed_at) : waiting ? 'Recorded ' + day(c.issued_at) : day(c.revoked_at) + (c.revoked_reason ? ', ' + c.revoked_reason : ''),
            status: U.status('credential', signed ? 'signed' : waiting ? 'waiting' : 'revoked')
          }));
        });
        box.appendChild(list);
      });
  }

  // Every note a teacher sent you, in every cohort, including ones you
  // have left or that have finished (DECISIONS.md, "Notes to students").
  // A teacher's name shows when you can still read their profile.
  function drawNotes(uid) {
    var section = root.querySelector('[data-notes-section]');
    var box = root.querySelector('[data-notes]');
    db.from('teacher_notes').select('id, author_id, body, created_at, edited_at, cohorts(title, slug)')
      .eq('student_id', uid).order('created_at', { ascending: false }).then(function (r) {
        var notes = r.error ? [] : r.data;
        section.hidden = !notes.length;
        if (!notes.length) return;
        var ids = notes.map(function (n) { return n.author_id; }).filter(function (v, i, a) { return v && a.indexOf(v) === i; });
        return db.from('profiles').select('id, display_name, github_login').in('id', ids).then(function (pr) {
          var names = {};
          (pr.data || []).forEach(function (p) { names[p.id] = p.display_name || p.github_login; });
          box.replaceChildren();
          notes.forEach(function (n) {
            var q = el('blockquote', 'feedback');
            n.body.split(/\n{2,}/).forEach(function (para) { q.appendChild(el('p', null, para)); });
            var line = (names[n.author_id] || 'Your leader') + ', ' + new Date(n.created_at).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' });
            if (n.cohorts && n.cohorts.title) line += ', in ' + n.cohorts.title;
            if (n.edited_at) line += ' (edited)';
            q.appendChild(el('p', 'small', line));
            var msg = el('span', 'small'); msg.setAttribute('role', 'status');
            var rm = el('button', 'btn-danger', 'Remove this note');
            rm.type = 'button';
            rm.addEventListener('click', function () {
              rm.disabled = true;
              db.from('teacher_notes').delete().eq('id', n.id).select('id').then(function (d) {
                rm.disabled = false;
                if (d.error || !d.data.length) { msg.textContent = 'Not removed: ' + (d.error ? window.UI.problem(d.error) : 'the database refused') + '.'; return; }
                drawNotes(uid);
              });
            });
            var a = el('div', 'actions'); a.appendChild(rm); a.appendChild(msg); q.appendChild(a);
            box.appendChild(q);
          });
        });
      });
  }

  // Your own marks on the path (assets/path-lib.js): the stages you
  // marked ready, and any note you kept of what you would bring back.
  // Nobody else sees this, and it counts nothing.
  function drawPath(uid) {
    var P = window.PathLib;
    var section = root.querySelector('[data-path-section]');
    var box = root.querySelector('[data-path-marks]');
    if (!P || !section) return;
    db.from('stage_marks').select('stage, item, state, note, updated_at').eq('user_id', uid).then(function (r) {
      // Before the database has the table, the section stays away.
      var marks = r.error ? {} : P.fromRows(r.data);
      var ready = P.readyStages(marks);
      var notes = P.STAGES.map(function (s) { return { stage: s, mark: P.get(marks, s.id, 'note') }; }).filter(function (x) { return x.mark; });
      section.hidden = !ready.length && !notes.length;
      box.replaceChildren();
      if (ready.length) {
        var p = el('p', null, 'You marked ' + (ready.length === 1 ? 'this stage' : 'these stages') + ' ready to move on: ');
        ready.forEach(function (s, i) {
          if (i) p.appendChild(document.createTextNode(i === ready.length - 1 ? (ready.length > 2 ? ', and ' : ' and ') : ', '));
          var a = el('a', null, s.title); a.href = s.href;
          p.appendChild(a);
        });
        p.appendChild(document.createTextNode('.'));
        box.appendChild(p);
      }
      notes.forEach(function (x) {
        var q = el('blockquote', 'feedback');
        x.mark.note.split(/\n{2,}/).forEach(function (para) { q.appendChild(el('p', null, para)); });
        var line = el('p', 'small', 'Your note on ');
        var a = el('a', null, x.stage.title); a.href = x.stage.href;
        line.appendChild(a);
        q.appendChild(line);
        var msg = el('span', 'small'); msg.setAttribute('role', 'status');
        var rm = el('button', 'btn-danger', 'Remove this note');
        rm.type = 'button';
        rm.addEventListener('click', function () {
          rm.disabled = true;
          db.from('stage_marks').delete().eq('user_id', uid).eq('stage', x.stage.id).eq('item', 'note').select('item').then(function (d) {
            rm.disabled = false;
            if (d.error || !d.data.length) { msg.textContent = 'Not removed: ' + (d.error ? window.UI.problem(d.error) : 'the database refused') + '.'; return; }
            drawPath(uid);
          });
        });
        var acts = el('div', 'actions'); acts.appendChild(rm); acts.appendChild(msg); q.appendChild(acts);
        box.appendChild(q);
      });
    });
  }

  // The header's account menu signs out through /account/?sign-out, on any
  // page, and lands on the public home.
  if (params.has('sign-out')) {
    if (window.DiscussionsLib) window.DiscussionsLib.forget(stores.session);
    show('loading');
    (window.GitHubToken ? window.GitHubToken.forget(db) : Promise.resolve()).then(function () { return db.auth.signOut(); }).catch(function () {}).then(function () { location.replace('/'); });
  } else if (linkMode) linkFlow(); else load();
})();
