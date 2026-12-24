// A stand-in for supabase-js on the site's own pages (page-harness.mjs):
// window.__SCENE is out (signed out), google (a learner with no GitHub), or
// leader (of one draft cohort). window.__FAIL fails every read with 57014.
(function () {
  var S = window.__SCENE || 'out';
  var calls = window.__calls = [];
  var soon = new Date(Date.now() + 3 * 864e5).toISOString();
  var me = { id: 'u-me', email: 'sam@example.org', user_metadata: S === 'leader' ? { user_name: 'sam' } : { full_name: 'Sam Rivera' }, app_metadata: { providers: [S === 'leader' ? 'github' : 'google'] } };
  var signed = S !== 'out';
  var session = signed ? { user: me, access_token: 'x', expires_at: Math.floor(Date.now() / 1000) + 3600 } : null;
  var open = { id: 'c-open', slug: 'spring', title: 'Spring cohort', status: 'open', schedule: 'weekly', weeks: 5, starts_on: '2027-02-02', session_weekday: 2, session_time: '18:00', session_minutes: 75, time_zone: 'America/Denver', capacity: 12, description: 'Five weeks, one app each.', listed: true, details: {}, outcomes: [] };
  var draft = { id: 'c-draft', slug: 'draft', title: 'Draft cohort', status: 'draft', schedule: 'weekly', weeks: 5, starts_on: null, session_weekday: null, session_time: null, session_minutes: 75, time_zone: 'America/Denver', details: {}, outcomes: [], github_repo: null, listed: true };
  var T = {
    profiles: [{ id: 'u-me', github_login: S === 'leader' ? 'sam' : null, display_name: 'Sam Rivera', avatar_url: null, say_like: null }],
    cohorts: S === 'leader' ? [draft] : [open],
    sessions: S === 'leader' ? [] : [{ id: 's1', cohort_id: 'c-open', number: 1, title: 'Session 1', starts_at: soon }],
    cohort_teachers: S === 'leader' ? [{ cohort_id: 'c-draft', user_id: 'u-me', cohorts: draft, profiles: { github_login: 'sam', display_name: 'Sam Rivera' } }] : [],
    enrollments: S === 'google' ? [{ cohort_id: 'c-open', user_id: 'u-me', role: 'learner', status: 'active', cohorts: open, profiles: { github_login: null, display_name: 'Sam Rivera' } }] : [],
    teachers: S === 'leader' ? [{ user_id: 'u-me' }] : [],
    reach_choices: [], reminder_choices: [], calendar_preferences: []
  };
  function Q(table) {
    var q = { op: 'select', f: [], one: 0, head: false }, api = {};
    function f(t) { q.f.push(t); return api; }
    api.select = function (c, o) { if (o && o.head) q.head = true; return api; };
    api.eq = function (k, v) { return f(function (r) { return !(k in r) || String(r[k]) === String(v); }); };
    api.neq = function (k, v) { return f(function (r) { return r[k] !== v; }); };
    api.in = function (k, v) { return f(function (r) { return !(k in r) || v.indexOf(r[k]) >= 0; }); };
    ['is', 'gt', 'gte', 'lt', 'lte', 'order', 'limit', 'not', 'or', 'filter', 'contains', 'match', 'range', 'ilike', 'like', 'returns'].forEach(function (k) { api[k] = function () { return api; }; });
    api.single = function () { q.one = 1; return api; }; api.maybeSingle = function () { q.one = 2; return api; };
    ['insert', 'upsert', 'update', 'delete'].forEach(function (op) { api[op] = function (p) { q.op = op; q.p = p; return api; }; });
    api.then = function (ok, no) {
      return Promise.resolve().then(function () {
        calls.push([q.op, table, q.p]);
        if (window.__FAIL && q.op === 'select') return { data: null, error: { code: '57014', message: 'canceling statement due to statement timeout' } };
        var hit = (T[table] || []).filter(function (r) { return q.f.every(function (t) { return t(r); }); });
        if (q.op === 'update') hit.forEach(function (r) { Object.assign(r, q.p); });
        var out = JSON.parse(JSON.stringify(hit));
        if (q.head) return { data: null, count: out.length, error: null };
        if (q.one) return { data: out[0] || null, error: null };
        return { data: out, error: null, count: out.length };
      }).then(ok, no);
    };
    api.catch = function (no) { return api.then(null, no); };
    return api;
  }
  var chan = { on: function () { return chan; }, subscribe: function () { return chan; }, send: function () {}, track: function () {}, presenceState: function () { return {}; }, unsubscribe: function () {} };
  var client = {
    from: Q,
    rpc: function (n, a) { calls.push(['rpc', n, a]); return Promise.resolve({ data: n === 'my_open_items' ? [] : null, error: null }); },
    channel: function () { return chan; }, removeChannel: function () {},
    functions: { invoke: function () { return Promise.resolve({ data: null, error: { message: 'offline' } }); } },
    storage: { from: function () { return { list: function () { return Promise.resolve({ data: [] }); } }; } },
    auth: {
      getSession: function () { return Promise.resolve({ data: { session: session } }); },
      getUser: function () { return Promise.resolve({ data: { user: session && me } }); },
      getUserIdentities: function () { return Promise.resolve({ data: { identities: signed ? (S === 'leader' ? [{ provider: 'github', identity_data: { user_name: 'sam' } }] : [{ provider: 'google', identity_data: { email: 'sam@example.org' } }]) : [] } }); },
      onAuthStateChange: function () { return { data: { subscription: { unsubscribe: function () {} } } }; },
      signInWithOAuth: function (o) { calls.push(['oauth', o.provider, o.options.redirectTo]); return Promise.resolve({ data: {} }); },
      signOut: function () { return Promise.resolve({}); },
      signInWithIdToken: function () { calls.push(['idtoken']); session = { user: me, access_token: 'x', expires_at: Math.floor(Date.now() / 1000) + 3600 }; return Promise.resolve({ data: { session: session } }); },
      oauth: { getAuthorizationDetails: function (asked) { calls.push(['authorization', asked]); return Promise.resolve({ data: { authorization_id: 'x', client: { name: 'Claude' }, redirect_uri: 'https://claude.ai/cb', user: {} } }); } }
    }
  };
  if (signed) { try { localStorage.setItem('sb-bifrieqzkihuxfzttgvd-auth-token', JSON.stringify(session)); localStorage.setItem('hs-roles', JSON.stringify({ uid: 'u-me', at: Date.now(), name: 'Sam Rivera', teacher: S === 'leader', cohorts: (S === 'leader' ? [Object.assign({ role: 'teacher' }, draft)] : [Object.assign({ role: 'learner' }, open)]) })); } catch (e) {} }
  else { try { localStorage.clear(); } catch (e) {} }
  window.supabase = { createClient: function () { return client; } };
})();
