// Pure rules for the account chip and for joining with Google (research/
// cohorts/GOOGLE-COHORT-DESIGN.md, A2 to A5). Used by assets/account-chip.js,
// assets/merge-accounts.js, /account/, the cohort's pages, and the Meet panel,
// and tested in tools/test/account-chip.test.mjs.
//
// Ben, December 14, 2026: "This cohort should login to their Minerva Google
// accounts and that should serve as their entry point and identity for the
// cohort. However, I don't want to make that exclusive if someone wanted to
// use a personal google account or is signed into multiple google accounts at
// once. I don't want to create any barriers for them joining a meeting or the
// cohort in general." So a suggested account is only ever a mark.
(function (root) {
  function domainOf(address) {
    var m = /^[^@\s]+@([^@\s]+)$/.exec(String(address || '').trim());
    return m ? m[1].toLowerCase() : '';
  }

  // What a leader typed for "Suggested account": a bare domain such as
  // minerva.edu, or an empty string (never an error, because it blocks nothing).
  function normalizeSuggest(text) {
    var t = String(text || '').trim().toLowerCase().replace(/^@/, '');
    return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(t) && t.length <= 100 ? t : '';
  }

  // True when a domain is suggested and this address is somewhere else.
  function notSuggested(address, suggest) {
    var want = normalizeSuggest(suggest), have = domainOf(address);
    if (!want || !have) return false;
    return have !== want && !have.endsWith('.' + want);
  }
  function mark(address, suggest) { return notSuggested(address, suggest) ? 'Not ' + normalizeSuggest(suggest) : ''; }
  function suggestLine(suggest) {
    var want = normalizeSuggest(suggest);
    return want ? 'Most people here use a ' + want + ' account.' : '';
  }

  // What an invitation page says: the cohort's own name and words, and one
  // line on when it meets. Nothing about GitHub, apps, or Meet: a person who
  // came for one cohort is told about that cohort only. `scheduleLine` is
  // TeachLib.scheduleText, passed in so this stays a pure function.
  function inviteHead(c, scheduleLine) {
    var when = '';
    if (c && c.schedule === 'custom' && !c.starts_on) when = 'You will choose the first session\u2019s time together in a short poll.';
    else if (c && typeof scheduleLine === 'function') when = scheduleLine(c);
    return { title: (c && c.title) || '', lead: (c && c.description) || '', when: when };
  }

  // Which account the chip shows: the Google one when there is one (it is the
  // person's identity in a cohort), otherwise GitHub. `user` is Supabase's
  // user (identities optional), `profile` the profiles row.
  function facts(user, profile) {
    var u = user || {}, p = profile || {};
    var ids = Array.isArray(u.identities) ? u.identities : [];
    var google = ids.filter(function (i) { return i && i.provider === 'google'; })
      .sort(function (a, b) { return String(b.last_sign_in_at || '').localeCompare(String(a.last_sign_in_at || '')); })[0] || null;
    var meta = u.user_metadata || {};
    var gd = (google && google.identity_data) || {};
    var useGoogle = !!google || (!p.github_login && !ids.length);
    var address = useGoogle ? (gd.email || (!ids.length ? u.email : '') || meta.email || '') : (u.email || meta.email || '');
    var name = p.display_name || (useGoogle ? (gd.full_name || gd.name || meta.full_name || meta.name) : '') || p.github_login || (address ? address.split('@')[0] : '') || 'You';
    var picture = p.avatar_url || (useGoogle ? (gd.avatar_url || gd.picture || meta.avatar_url || meta.picture) : meta.avatar_url) || '';
    if (!/^https:\/\//.test(picture)) picture = '';
    return {
      provider: useGoogle ? 'google' : 'github',
      name: name,
      address: useGoogle ? address : (p.github_login ? '@' + p.github_login : address),
      email: address,
      picture: picture
    };
  }

  // The choice row, "Already in this cohort with another account?", is for an
  // account with nothing in it: no cohort, no leading, and no GitHub name.
  function offersMerge(o) {
    o = o || {};
    return !o.github && !o.leads && !(o.enrollments > 0);
  }

  // The database refuses the wrong side of a merge in these words (migration
  // 20261217010000); the page then turns the two accounts around.
  function wrongSide(error) { return !!error && /joined after the other/i.test(String(error.message || error)); }
  function sameAccount(error) { return !!error && /your other account/i.test(String(error.message || error)); }

  // The link a leader sends: the join page, the cohort's slug, and the token.
  function inviteUrl(origin, slug, token) {
    return String(origin || '').replace(/\/$/, '') + '/account/?join=' + encodeURIComponent(slug) + '&k=' + encodeURIComponent(token);
  }
  function inviteKey(search) {
    var k = new URLSearchParams(search || '').get('k') || '';
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(k) ? k.toLowerCase() : null;
  }

  // Who sees a person's name with what they give (A7): a survey is
  // Confidential, a poll is Named. One component, two states, the same
  // everywhere. The words for a reader of the screen are in `means`.
  var PRIVACY = {
    confidential: { label: 'Confidential', icon: 'lock-simple', means: 'Leaders read answers without names.' },
    named: { label: 'Named', icon: 'user', means: 'Leaders see your name with your answer.' }
  };
  function privacy(state) { return PRIVACY[state] || null; }

  // Where to go after signing in: a path on this site, or null. Refuses
  // //other.site, full addresses, and anything that resolves elsewhere.
  function safeNext(value, origin) {
    var v = String(value || '');
    if (v.charAt(0) !== '/' || v.charAt(1) === '/' || v.charAt(1) === '\\') return null;
    var u;
    try { u = new URL(v, origin); } catch (e) { return null; }
    if (u.origin !== origin || u.pathname.slice(0, 2) === '//' || /^\/account(\/|$)/.test(u.pathname)) return null;
    return u.pathname + u.search + u.hash;
  }
  var lib = {
    safeNext: safeNext, privacy: privacy, domainOf: domainOf, normalizeSuggest: normalizeSuggest, notSuggested: notSuggested, mark: mark, suggestLine: suggestLine, inviteHead: inviteHead,
    facts: facts, offersMerge: offersMerge, wrongSide: wrongSide, sameAccount: sameAccount, inviteUrl: inviteUrl, inviteKey: inviteKey
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.AccountChipLib = lib;
})(typeof globalThis !== 'undefined' ? globalThis : this);
