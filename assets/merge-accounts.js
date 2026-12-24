// Two accounts of one person become one (research/cohorts/GOOGLE-COHORT-DESIGN.md,
// A5; migration 20261217010000). The proof is holding both sign-ins at once:
// the account a person is in offers a one-time code, the person signs in with
// the other, and the other gives the code back. The database decides which
// side may receive; when it says this one joined after the other, the two
// turn around once, on their own.
//
//   MergeAccounts.choice({ db, theme, github, redirect, onDone, onNotNow, heading })
//     -> the choice row: "Already in this cohort with another account?"
//        with My other Google account, My GitHub account, and Not now.
//   MergeAccounts.otherGoogle({ db, theme, chooser, status, onDone }) -> the same
//     first button for a page that draws its own row (the Meet panel).
//   MergeAccounts.takeSavedCode(db) -> gives back a code kept across GitHub's
//     redirect, once, and accepts it.
(function () {
  var L = window.AccountChipLib;
  var KEY = 'hs-merge-code';
  if (!L) return;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function said(e) { return e && e.message ? e.message : String(e || 'no details'); }

  function useOtherGoogle(o, second) {
    var code = null;
    o.status('');
    return o.db.rpc('offer_account_merge').then(function (r) {
      if (r.error) throw r.error;
      code = r.data;
      return o.db.auth.signOut({ scope: 'local' });
    }).then(function () {
      o.status(second ? 'Now choose the account that joined first.' : 'Choose your other Google account.');
      o.chooser.hidden = false;
      return window.HSGoogle.mount({
        db: o.db, button: o.chooser, prompt: false, theme: o.theme,
        onSession: function (session) {
          o.db.rpc('accept_account_merge', { merge_code: code }).then(function (m) {
            if (m.error && L.wrongSide(m.error) && !second) return useOtherGoogle(o, true);
            o.chooser.hidden = true;
            if (m.error) {
              o.status(L.sameAccount(m.error) ? 'That is the same account. Choose your other one.' : 'The accounts were not combined: ' + said(m.error) + '.');
              return o.onDone({ error: m.error, session: session });
            }
            o.onDone({ session: session, moved: m.data });
          }, function (e) { o.status('The accounts were not combined: ' + said(e) + '.'); o.onDone({ error: e, session: session }); });
        },
        onError: function (e) { o.status('Google sign-in did not finish: ' + said(e) + '.'); }
      });
    }).catch(function (e) { o.status('The accounts were not combined: ' + said(e) + '.'); });
  }

  function useGitHub(o) {
    return o.db.rpc('offer_account_merge').then(function (r) {
      if (r.error) throw r.error;
      try { window.sessionStorage.setItem(KEY, r.data); } catch (e) {}
      return o.db.auth.signInWithOAuth({ provider: 'github', options: { redirectTo: o.redirect || (location.origin + '/account/') } });
    }).catch(function (e) { o.status('GitHub sign-in did not start: ' + said(e) + '.'); });
  }

  function choice(o) {
    var box = el('section', 'merge-choice');
    box.setAttribute('data-merge-choice', '');
    // heading: false when a disclosure around the row already names it.
    if (o.heading !== false) box.appendChild(el('h3', null, o.heading || 'Already in this cohort with another account?'));
    var actions = el('div', 'actions');
    var other = el('button', 'btn-secondary', 'My other Google account');
    other.type = 'button';
    var gh = el('button', 'btn-secondary', 'My GitHub account');
    gh.type = 'button';
    actions.appendChild(other); actions.appendChild(gh);
    if (o.onNotNow) {
      var later = el('button', 'btn-secondary small', 'Not now');
      later.type = 'button';
      later.addEventListener('click', function () { o.onNotNow(); });
      actions.appendChild(later);
    }
    box.appendChild(actions);
    var chooser = el('div', 'google-signin');
    chooser.hidden = true;
    box.appendChild(chooser);
    var status = el('p', 'small');
    status.setAttribute('role', 'status');
    box.appendChild(status);
    var ctx = {
      db: o.db, theme: o.theme, chooser: chooser, onDone: o.onDone || function () {},
      status: function (t) { status.textContent = t || ''; }, redirect: o.redirect
    };
    other.addEventListener('click', function () { other.disabled = true; useOtherGoogle(ctx, false).then(function () { other.disabled = false; }); });
    gh.addEventListener('click', function () { gh.disabled = true; useGitHub(ctx).then(function () { gh.disabled = false; }); });
    return box;
  }

  // Back from GitHub: the code kept before leaving is given to whichever
  // account is signed in now. Returns { error } or { moved }, or null when
  // there was nothing waiting.
  function takeSavedCode(db) {
    var code = null;
    try { code = window.sessionStorage.getItem(KEY); window.sessionStorage.removeItem(KEY); } catch (e) {}
    if (!code) return Promise.resolve(null);
    return db.rpc('accept_account_merge', { merge_code: code }).then(function (m) {
      return m.error ? { error: m.error } : { moved: m.data };
    }, function (e) { return { error: e }; });
  }

  window.MergeAccounts = { choice: choice, takeSavedCode: takeSavedCode, otherGoogle: function (ctx) { return useOtherGoogle(ctx, false); } };
})();
