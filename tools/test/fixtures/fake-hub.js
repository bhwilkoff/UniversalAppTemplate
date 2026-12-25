// A stand-in for Supabase and Meet's add-on SDK, for drawing a cohort's
// leader panel (assets/addon.js) offline in headless Chrome
// (panel-render.mjs). The database is a few tables in memory: reads filter
// them, writes change them and wake the channels that watch them, so the
// panel's own presses (Start the session, Next, the run of show) move it the
// way a leader's do. Nothing leaves the page. ?scene= picks the moment.
(function () {
  var scene = new URLSearchParams(location.search).get('scene') || 'slides';
  // ?role=learner: the same call, seen by a learner (Ana) rather than its leader.
  var learner = new URLSearchParams(location.search).get('role') === 'learner';
  var ME = learner ? { id: 'u-0', email: 'ana@example.org', is_anonymous: false, user_metadata: {} } : { id: 'u-ben', email: 'ben@example.org', is_anonymous: false, user_metadata: {} };
  var CID = 'c-demo', SID = 's-1';
  var NOW = new Date().toISOString();
  function prof(name) { return { github_login: name.toLowerCase(), display_name: name, say_like: null }; }
  var learners = ['Ana', 'Bo', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ivy'];
  var SLIDES = '# Everyone in this call takes part\n\nThree places to act\n\n---\n\n# Your panel\n\n---\n\n# The stage';
  var DECK = '# Everyone in this call takes part\n\nThree places to act\n\nNotes: Point at each place as it appears. Anyone who joined after you opened the stage presses the activity icon at the top right of Meet, then Join activity.\n\n---\n\n# Your panel\n\nNotes: The panel is where each person answers.\n\n---\n\n# The stage\n\nNotes: The stage is what everyone sees.';
  var T = {
    profiles: [{ id: ME.id, github_login: 'ben', display_name: 'Ben' }],
    cohorts: [{ id: CID, slug: 'human-shaped-demo', title: 'Human Shaped demo', name: 'Human Shaped demo', session_minutes: 60, schedule: 'weekly', details: { panel: 'new' }, starts_on: NOW.slice(0, 10) }],
    sessions: [{ id: SID, cohort_id: CID, number: 1, title: 'An hour of Human Shaped', starts_at: new Date(Date.now() - 5 * 60000).toISOString(), meet_url: 'https://meet.google.com/abc-defg-hij' }],
    cohort_teachers: [{ cohort_id: CID, user_id: 'u-ben', profiles: prof('Ben') }],
    enrollments: learners.map(function (n, i) { return { cohort_id: CID, user_id: 'u-' + i, status: 'active', app_url: null, app_check: null, app_name: null, profiles: prof(n) }; }),
    groups: [], call_guests: [], call_runs: [], shares: [], scene_notes: [], scene_decks: [], show_state: [], live_checks: [], live_answers: [], live_queue: [], live_requests: [], session_marks: [],
    scenes: [
      { id: 'sc-1', cohort_id: CID, session_id: SID, position: 0, kind: 'talk', title: 'Everyone in this call takes part', minutes: 4, body: 'Everyone finds the three places they can act in this call.', slides: SLIDES, config: {}, goal: 'Everyone finds the three places they can act in this call.' },
      { id: 'sc-2', cohort_id: CID, session_id: SID, position: 1, kind: 'question', title: 'Who would you build for?', minutes: 2, body: '', config: { prompt: 'Who would you build for?', options: ['A friend', 'A classmate', 'Someone in my family'] } },
      { id: 'sc-3', cohort_id: CID, session_id: SID, position: 2, kind: 'reflection', title: 'Write your first prompt', minutes: 5, body: '', config: { prompt: 'What is the first thing your app should do?' } },
      { id: 'sc-4', cohort_id: CID, session_id: SID, position: 3, kind: 'presenter', title: 'Two people read their sentence', minutes: 6, body: '', config: { prompt: 'Listen for who it is for.' } },
      { id: 'sc-5', cohort_id: CID, session_id: SID, position: 4, kind: 'design', title: 'Draw the first screen', minutes: 6, body: '', config: {} },
      { id: 'sc-6', cohort_id: CID, session_id: SID, position: 5, kind: 'rooms', title: 'Test one idea in a room of three', minutes: 10, body: '', config: { prompt: 'Each person shows their first screen.' } }
    ]
  };
  T.scene_decks.push({ cohort_id: CID, scene_id: 'sc-1', body: DECK });
  T.scene_notes.push({ cohort_id: CID, scene_id: 'sc-2', body: 'Ask it, wait for most answers, then reveal them.' });
  T.scene_notes.push({ cohort_id: CID, scene_id: 'sc-6', body: 'Send everyone to rooms of three, then visit each room once.' });
  var at = { slides: 'sc-1', question: 'sc-2', writing: 'sc-3', showing: 'sc-4', board: 'sc-5', rooms: 'sc-6' }[scene];
  // weigh-fill: a planned balance waiting for its reasons, after a question three
  // people wrote to. weigh: the same balance asked, with five people's answers.
  // ties: Tie ideas together asked, with four other people's in.
  if (scene === 'ties') {
    var IDEAS = ['Finish the shared list', 'Try it on a phone', 'Rest', 'Ask the neighbors what they need', 'Help each other'];
    T.scenes.splice(2, 0, { id: 'sc-t', cohort_id: CID, session_id: SID, position: 1.5, kind: 'question', title: 'What goes with what', minutes: 5, body: '', config: { prompt: 'What belongs together?', kind: 'tie', options: IDEAS } });
    at = 'sc-t';
    T.live_checks.push({ id: 'k-t', cohort_id: CID, session_id: SID, state: 'open', kind: 'tie', points: null, show_tally: false, see_after: false, lifted: [], prompt: 'What belongs together?', choices: IDEAS, created_at: NOW, created_by: 'u-ben' });
    if (!learner) [[[1, 2], [4, 5]], [[1, 2]], [[1, 2], [3, 5]], [[4, 5], [1, 4]]].forEach(function (v, i) { T.live_answers.push({ id: 't-' + i, check_id: 'k-t', cohort_id: CID, user_id: 'u-' + i, choice: null, body: null, value: v, created_at: NOW, updated_at: NOW }); });
  }
  // stones: Place your stones asked, with four other people's in. stones-fill: planned with its choices still to come.
  if (scene === 'stones' || scene === 'stones-fill') {
    var TO = ['Finish the shared list', 'Try it on a phone', 'Plan next week'];
    T.scenes.splice(2, 0, { id: 'sc-s', cohort_id: CID, session_id: SID, position: 1.5, kind: 'question', title: 'Our last hour', minutes: 5, body: '', config: { prompt: 'Where should our last hour go?', kind: 'spend', points: 5, options: scene === 'stones' ? TO : [] } });
    at = 'sc-s';
    if (scene === 'stones') {
      T.live_checks.push({ id: 'k-s', cohort_id: CID, session_id: SID, state: 'open', kind: 'spend', points: 5, show_tally: false, see_after: false, lifted: [], prompt: 'Where should our last hour go?', choices: TO, created_at: NOW, created_by: 'u-ben' });
      if (!learner) [[3, 2, 0], [0, 5, 0], [3, 0, 2], [0, 2, 3]].forEach(function (v, i) { T.live_answers.push({ id: 's-' + i, check_id: 'k-s', cohort_id: CID, user_id: 'u-' + i, choice: null, body: null, value: v, created_at: NOW, updated_at: NOW }); });
    }
  }
  if (scene === 'weigh' || scene === 'weigh-fill') {
    var SIDES = ['Keep it', 'Leave it out'], WHY = ['My sister asked for it', 'It costs a whole day', 'It breaks on phones'];
    T.scenes.splice(2, 0, { id: 'sc-w', cohort_id: CID, session_id: SID, position: 1.5, kind: 'question', title: 'Does the list stay?', minutes: 5, body: '', config: { prompt: 'Does the shared list stay?', kind: 'weigh', points: 2, options: SIDES } });
    at = 'sc-w';
    T.live_checks.push({ id: 'k-r', cohort_id: CID, session_id: SID, state: 'closed', kind: 'short', show_tally: false, prompt: 'What would make you keep it, or cut it?', choices: null, created_at: NOW, created_by: 'u-ben' });
    if (!learner) WHY.forEach(function (w, i) { T.live_answers.push({ id: 'r-' + i, check_id: 'k-r', cohort_id: CID, user_id: 'u-' + i, choice: null, body: w, value: null, created_at: NOW, updated_at: NOW }); });
    if (scene === 'weigh') {
      T.live_checks.push({ id: 'k-w', cohort_id: CID, session_id: SID, state: 'open', kind: 'weigh', points: 2, show_tally: !learner, see_after: false, lifted: [], prompt: 'Does the shared list stay?', choices: SIDES.concat(WHY), created_at: NOW, created_by: 'u-ben' });
      if (!learner) [[-3, 1, 0], [-3, 0, 1], [-2, 2, 1], [0, 1, 3], [-1, 2, 0]].forEach(function (v, i) { T.live_answers.push({ id: 'w-' + i, check_id: 'k-w', cohort_id: CID, user_id: 'u-' + i, choice: null, body: null, value: v, created_at: NOW, updated_at: NOW }); });
    }
  }
  if (at) T.show_state.push({ session_id: SID, cohort_id: CID, current_scene: at, slide: 1, ended_at: null, scene_started_at: new Date(Date.now() - 60000).toISOString(), clock_started_at: new Date(Date.now() - 60000).toISOString(), updated_at: NOW });
  if (scene === 'question') {
    T.live_checks.push({ id: 'k-1', cohort_id: CID, session_id: SID, state: 'open', show_tally: false, prompt: 'Who would you build for?', choices: ['A friend', 'A classmate', 'Someone in my family'], created_at: NOW, created_by: ME.id });
    ['u-0', 'u-1', 'u-2', 'u-3'].forEach(function (u, i) { T.live_answers.push({ id: 'a-' + i, check_id: 'k-1', cohort_id: CID, user_id: u, choice: i % 2, body: null, created_at: NOW, updated_at: NOW }); });
  }
  if (scene === 'writing') T.live_checks.push({ id: 'k-2', cohort_id: CID, session_id: SID, state: 'open', show_tally: false, prompt: 'What is the first thing your app should do?', choices: null, created_at: NOW, created_by: ME.id });
  // ?fake=session: a custom cohort's Session 1, for drawing /session/ offline
  // (session-render.mjs). poll=none|0|3 (an open poll and how many answered),
  // parts=0|5, dated=1.
  var Q = new URLSearchParams(location.search), FS = Q.get('fake') === 'session', POLL = Q.get('poll') || 'none';
  if (FS) {
    T.cohorts = [{ id: CID, slug: 'nosilos-minerva-university', title: '#NoSilos', name: '#NoSilos', session_minutes: 60, schedule: 'custom', time_zone: 'America/Denver', status: 'open', details: {}, outcomes: [] }];
    T.sessions = [{ id: SID, cohort_id: CID, number: 1, title: 'What does it mean to ensure #NoSilos?', scope: 'Why silos form, and what we can do about them this month.', starts_at: Q.get('dated') ? new Date(Date.now() + 2 * 864e5).toISOString() : null, meet_url: Q.get('dated') ? 'https://meet.google.com/abc-defg-hij' : null, mode: 'call', prep_questions: [], readings: [], before: null, after: null }];
    var P5 = [
      { kind: 'talk', title: 'Welcome and why we are here', minutes: 6, slides: '# Welcome\n\nWhy we are here', config: {} },
      { kind: 'question', title: 'Where do silos show up for you?', minutes: 5, config: { prompt: 'Where do silos show up for you?', kind: 'short' } },
      { kind: 'rooms', title: 'Map one handoff', minutes: 15, config: { prompt: 'Draw one handoff that goes wrong.' } },
      { kind: 'vote', title: 'What should we try first?', minutes: 8, config: { prompt: 'What should we try first?' } },
      { kind: 'reflection', title: 'What will you try?', minutes: 9, config: { prompt: 'What will you try this month?' } }
    ];
    T.scenes = Q.get('parts') === '5' ? P5.map(function (x, i) { return Object.assign({ id: 'sc-' + (i + 1), cohort_id: CID, session_id: SID, position: i, body: null }, x); }) : [];
    T.cohort_teachers = learner ? [{ cohort_id: CID, user_id: 'u-ben', profiles: prof('Ben') }] : [{ cohort_id: CID, user_id: 'u-ben', profiles: prof('Ben') }];
    T.show_state = [];
    T.time_polls = POLL === 'none' ? [] : [{ id: 'p-1', session_id: SID, cohort_id: CID, open: true, kind: 'dates', token: 'tok', time_poll_answers: Array.from({ length: Number(POLL) || 0 }, function () { return { host: false }; }) }];
  }
  window.FAKE_HUB = { tables: T, scene: scene };

  var watchers = [];
  function wake(table) { setTimeout(function () { watchers.forEach(function (w) { if (w.table === table || w.table === '*') try { w.fn({ eventType: 'UPDATE', new: {}, old: {} }); } catch (e) {} }); }, 0); }
  function get(row, key) {
    if (key.indexOf('->>') > 0) { var p = key.split('->>'); var o = row[p[0]] || {}; return o[p[1]] == null ? null : String(o[p[1]]); }
    return row[key];
  }
  function like(v, pat) { var re = new RegExp('^' + String(pat).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*') + '$', 'i'); return re.test(String(v == null ? '' : v)); }
  function Query(table) {
    var q = { op: 'select', filters: [], payload: null, one: 0, n: null, wantRows: false };
    var api = {};
    function f(test) { q.filters.push(test); return api; }
    api.select = function () { if (q.op !== 'select') q.wantRows = true; return api; };
    api.eq = function (k, v) { return f(function (r) { var x = get(r, k); return x === v || (x != null && String(x) === String(v)) || (r[k] === undefined && !(k in r)); }); };
    api.neq = function (k, v) { return f(function (r) { return get(r, k) !== v; }); };
    api.gt = api.gte = api.lt = api.lte = function () { return api; };
    api.in = function (k, vs) { return f(function (r) { return (vs || []).indexOf(get(r, k)) >= 0 || !(k in r); }); };
    api.is = function (k, v) { return f(function (r) { return get(r, k) == v; }); };
    api.ilike = api.like = function (k, pat) { return f(function (r) { return like(get(r, k), pat); }); };
    api.not = api.or = api.filter = api.contains = api.overlaps = api.textSearch = api.match = api.order = api.range = api.abortSignal = api.returns = api.throwOnError = function () { return api; };
    api.limit = function (n) { q.n = n; return api; };
    api.single = function () { q.one = 1; return api; };
    api.maybeSingle = function () { q.one = 2; return api; };
    api.insert = function (rows) { q.op = 'insert'; q.payload = rows; return api; };
    api.upsert = function (rows) { q.op = 'upsert'; q.payload = rows; return api; };
    api.update = function (obj) { q.op = 'update'; q.payload = obj; return api; };
    api.delete = function () { q.op = 'delete'; return api; };
    function run() {
      var all = T[table] || (T[table] = []);
      var hit = all.filter(function (r) { return q.filters.every(function (t) { return t(r); }); });
      var out = hit;
      if (q.op === 'insert' || q.op === 'upsert') {
        out = [].concat(q.payload).map(function (r) { var row = Object.assign({ id: table + '-' + Math.random().toString(36).slice(2, 8), created_at: new Date().toISOString() }, r); all.push(row); return row; });
        wake(table);
      } else if (q.op === 'update') { hit.forEach(function (r) { Object.assign(r, q.payload); }); wake(table); }
      else if (q.op === 'delete') { T[table] = all.filter(function (r) { return hit.indexOf(r) < 0; }); wake(table); }
      if (q.n != null) out = out.slice(0, q.n);
      out = JSON.parse(JSON.stringify(out));
      if (q.one) return { data: out[0] || null, error: q.one === 1 && !out[0] ? { message: 'no rows' } : null };
      return { data: q.op === 'select' || q.wantRows ? out : null, error: null, count: out.length };
    }
    api.then = function (res, rej) { return Promise.resolve().then(run).then(res, rej); };
    api.catch = function (rej) { return api.then(null, rej); };
    return api;
  }
  function channel() {
    var ch = {
      on: function (type, filter, fn) { if (type === 'postgres_changes') watchers.push({ table: (filter && filter.table) || '*', fn: fn }); return ch; },
      subscribe: function (cb) { setTimeout(function () { if (cb) cb('SUBSCRIBED'); }, 0); return ch; },
      send: function () { return Promise.resolve('ok'); }, track: function () { return Promise.resolve('ok'); }, untrack: function () { return Promise.resolve('ok'); },
      presenceState: function () { return {}; }, unsubscribe: function () { return Promise.resolve('ok'); }
    };
    return ch;
  }
  var session = { user: ME, access_token: 'offline', refresh_token: 'offline', expires_at: Math.floor(Date.now() / 1000) + 3600 };
  var client = {
    from: function (t) { return Query(t); },
    rpc: function (name, args) {
      if (args && args.c === 'k-t' && name === 'check_results') {
        var all = T.live_answers.filter(function (a) { return a.check_id === 'k-t'; }), by = {}, tk = T.live_checks.filter(function (x) { return x.id === 'k-t'; })[0];
        all.forEach(function (a) { a.value.forEach(function (t) { by[t.join('-')] = (by[t.join('-')] || 0) + 1; }); });
        return Promise.resolve({ data: learner && !tk.show_tally ? null : { kind: 'tie', total: all.length, ties: Object.keys(by).sort().map(function (x) { return x.split('-').map(Number).concat(by[x]); }) }, error: null });
      }
      if (args && args.c === 'k-s') {
        var put = T.live_answers.filter(function (a) { return a.check_id === 'k-s'; }), k = T.live_checks.filter(function (x) { return x.id === 'k-s'; })[0];
        // What other people did reaches a learner as a count, and as places once shown.
        if (name === 'stones_in') return Promise.resolve({ data: put.length + (learner ? 4 : 0), error: null });
        if (name === 'check_results') return Promise.resolve({ data: learner && !k.show_tally ? null : { kind: 'spend', total: put.length + (learner ? 4 : 0), stones: k.choices.map(function (c, i) {
          var rest = learner ? [[2, 6], [3, 9], [2, 5]][i] : [0, 0];
          return put.reduce(function (n, a) { return [n[0] + (a.value[i] ? 1 : 0), n[1] + a.value[i]]; }, rest);
        }) }, error: null });
      }
      if (name === 'check_results' && args && args.c === 'k-w') {
        var sums = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], said = T.live_answers.filter(function (a) { return a.check_id === 'k-w'; });
        said.forEach(function (a) { a.value.forEach(function (v, i) { if (v) { var j = v < 0 ? 0 : 2; sums[i][j] += 1; sums[i][j + 1] += Math.abs(v); } }); });
        return Promise.resolve({ data: { kind: 'weigh', total: said.length, weights: sums }, error: null });
      }
      if (FS && name === 'my_open_items') return Promise.resolve({ data: POLL === 'none' ? [] : [{ kind: 'poll', slug: 'nosilos-minerva-university', session_number: 1, token: 'tok' }], error: null });
      return Promise.resolve({ data: name === 'is_cohort_call' ? true : null, error: null });
    },
    channel: channel, removeChannel: function () { return Promise.resolve('ok'); }, removeAllChannels: function () { return Promise.resolve('ok'); },
    auth: {
      storageKey: 'fake', getSession: function () { return Promise.resolve({ data: { session: session }, error: null }); },
      getUser: function () { return Promise.resolve({ data: { user: ME }, error: null }); },
      refreshSession: function () { return Promise.resolve({ data: { session: session }, error: null }); },
      onAuthStateChange: function () { return { data: { subscription: { unsubscribe: function () {} } } }; },
      setSession: function () { return Promise.resolve({ data: { session: session }, error: null }); }, stopAutoRefresh: function () {}, startAutoRefresh: function () {}
    },
    functions: { invoke: function () { return Promise.resolve({ data: null, error: { message: 'offline' } }); } },
    storage: { from: function () { return { createSignedUrl: function () { return Promise.resolve({ data: null, error: { message: 'offline' } }); }, upload: function () { return Promise.resolve({ data: null, error: { message: 'offline' } }); }, list: function () { return Promise.resolve({ data: [], error: null }); } }; } }
  };
  window.supabase = { createClient: function () { return client; } };
  window.HUB = { url: 'https://offline.invalid', key: 'offline', client: function () { return client; }, freshToken: function () { return Promise.resolve('offline'); } };
  window.MEET_ADDON = { cloudProjectNumber: '1', rooms: 'https://rooms.invalid' };
  window.WebSocket = function () { this.send = function () {}; this.close = function () {}; };
  var side = {
    on: function () {}, getMeetingInfo: function () { return Promise.resolve({ meetingCode: 'abc-defg-hij', meetingId: 'm1' }); },
    startActivity: function () { return Promise.resolve(); }, endActivity: function () { return Promise.resolve(); },
    notifyMainStage: function () { return Promise.resolve(); }, getActivityStartingState: function () { return Promise.resolve({}); },
    setActivityStartingState: function () { return Promise.resolve(); }, getFrameOpenReason: function () { return Promise.resolve('OPEN_ADDON'); }
  };
  window.meet = { addon: { createAddonSession: function () { return Promise.resolve({ createSidePanelClient: function () { return Promise.resolve(side); }, createMainStageClient: function () { return Promise.resolve(side); } }); } } };
})();
// The moment: once the panel is drawn, open the main stage (every scene but
// the closed-stage start), then say so for the renderer.
(function () {
  var scene = window.FAKE_HUB.scene, tries = 0;
  function q(s) { return document.querySelector(s); }
  function step() {
    tries++;
    var ready = q('.p2-pane') && q('[data-state="ready"]') && !q('[data-state="ready"]').hidden;
    if (!ready && tries < 60) return setTimeout(step, 200);
    var open = q('[data-open-stage]');
    if (scene !== 'closed' && open) open.click();
    setTimeout(function () {
      var scroll = Number(new URLSearchParams(location.search).get('scroll') || 0);
      var body = q('.p2-body'); if (body && scroll) body.scrollTop = scroll;
      // ?see=1: What everyone sees, opened from the frame's stage line.
      if (new URLSearchParams(location.search).get('see') && q('.p2-stage-what')) q('.p2-stage-what').click();
      document.documentElement.setAttribute('data-ready', '1');
    }, 1200);
  }
  document.addEventListener('DOMContentLoaded', function () {
    // No tour or first-time hints in a picture of the panel.
    if (window.Coach) window.Coach.show = function () {};
    setTimeout(step, 300);
  });
})();
