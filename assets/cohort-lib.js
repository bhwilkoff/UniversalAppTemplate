// Pure helpers for the cohort page, tested in tools/test/cohort-lib.test.mjs.
(function (root) {
  // The week the cohort is in: the most recent session that has started,
  // or the first one if none has. "next" is the first session still to
  // come (a session counts as still to come until it has ended).
  // A session a leader ended carries ended (sessionEnded, below) and is no
  // longer still to come, whatever its hour says.
  function currentAndNext(sessions, now, minutes) {
    var sorted = sessions.filter(function (s) { return s.starts_at; })
      .slice().sort(function (a, b) { return a.starts_at.localeCompare(b.starts_at); });
    var length = (minutes || 60) * 60000;
    var t = now.getTime();
    var started = sorted.filter(function (s) { return Date.parse(s.starts_at) <= t; });
    var upcoming = sorted.filter(function (s) { return !s.ended && Date.parse(s.starts_at) + length > t; });
    return {
      current: started.length ? started[started.length - 1] : (sorted[0] || null),
      next: upcoming[0] || null,
      live: !!(upcoming[0] && Date.parse(upcoming[0].starts_at) <= t)
    };
  }

  // A leader ended this session (show_state ended_at). An end from before the
  // session's ten minutes of arriving does not count, so a session run ahead
  // of its day, or moved later, is still to come.
  function sessionEnded(session, state) {
    var at = Date.parse(state && state.ended_at);
    if (!isFinite(at)) return false;
    var begins = Date.parse(session && session.starts_at);
    return !isFinite(begins) || at >= begins - 10 * 60000;
  }

  // A commit as a person reads it: the first line of its message, cut to
  // a sensible length, and how long ago it happened.
  function commitLine(message) {
    var first = String(message || '').split('\n')[0].trim();
    return first.length > 90 ? first.slice(0, 87).trimEnd() + '…' : first;
  }

  function ago(iso, now) {
    var s = Math.max(0, (now.getTime() - Date.parse(iso)) / 1000);
    if (s < 90) return 'just now';
    var m = Math.round(s / 60); if (m < 60) return m + ' minutes ago';
    var h = Math.round(m / 60); if (h < 36) return h + (h === 1 ? ' hour ago' : ' hours ago');
    var d = Math.round(h / 24); if (d < 14) return d + (d === 1 ? ' day ago' : ' days ago');
    var w = Math.round(d / 7); return w + ' weeks ago';
  }

  function repoPath(text) {
    var m = String(text || '').trim().replace(/^https:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/$/, '')
      .match(/^([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)$/);
    return m ? m[1] + '/' + m[2] : null;
  }

  // The live session's agenda: the five-part hour the site teaches
  // everywhere (/meet/#show, /teach/guide/, Ben's approval of the December 7
  // audit on December 8, 2026; DECISIONS.md, "The default session is the
  // five-part hour"). Built for 60 minutes and scaled to the cohort's own
  // session length. The page finds its tools by each part's key, never by
  // its name or place, so names, minutes, and order can change here alone:
  //   arrive  your plans from last week (the panel leads with what the
  //           leader heard)
  //   move    one lesson from the method, this week's stage
  //   show    try each app, the whole call with the queue (a cohort's leader
  //           can make it In groups for groups of three)
  //   start   write your next round, which the clock protects
  //   check   your questions, in the panel
  var PARTS = [
    { key: 'arrive', name: 'Your plans from last week', minutes: 6, what: 'Each person says what they set out to do and what actually happened. Your commits already know, so this part stays short.' }, // kit: content
    { key: 'move', name: 'One lesson from the method', minutes: 8, what: 'Your leader teaches the lesson from this week\u2019s stage of the method, with one real moment from an app that taught it, and ends on the week\u2019s challenge.' }, // kit: content
    { key: 'show', name: 'Try each app', minutes: 30, what: 'Open one another\u2019s apps on your own devices, as the person each one is for. The builder says the one thing they want to know, and you say what you did before you say what you think.' }, // kit: content
    { key: 'start', name: 'Plan your next week', minutes: 10, what: 'Before the call ends, write what you will try, what you will change, and how you will know it worked, in your own words, and then hand it to your agent. The clock protects this part.' }, // kit: content
    { key: 'check', name: 'Your questions', minutes: 6, what: 'Whatever you still wonder about, out loud or in your panel, with no grade attached.' }
  ];
  function agenda(minutes, parts) {
    parts = parts || PARTS;
    var total = parts.reduce(function (n, p) { return n + p.minutes; }, 0);
    var want = minutes || total, scale = want / total, start = 0;
    return parts.map(function (p, i) {
      var len = i === parts.length - 1 ? Math.max(1, Math.round(want - start)) : Math.max(1, Math.round(p.minutes * scale));
      var part = { key: p.key, name: p.name, start: start, minutes: len, what: p.what };
      start += len;
      return part;
    });
  }

  // Which part of the session it is, from the clock: the first part from
  // an hour before the start (people arrive early), each part in its
  // minutes, and none once the session is over or more than an hour away.
  // A part someone started a timer for wins over the clock, because
  // sessions run late and the room knows where it is better than a clock.
  function partNow(parts, startsAt, now, chosenKey) {
    if (chosenKey) {
      var chosen = parts.filter(function (p) { return p.key === chosenKey; })[0];
      if (chosen) return chosen;
    }
    if (!startsAt || !parts.length) return null;
    var m = (now.getTime() - Date.parse(startsAt)) / 60000;
    if (m < -60) return null;
    if (m < 0) return parts[0];
    for (var i = 0; i < parts.length; i++) {
      if (m < parts[i].start + parts[i].minutes) return parts[i];
    }
    return null;
  }

  // Which stages of the path each week works on (COURSE.md's week table,
  // October 7, 2026): each session opens its week and starts these; the
  // stages before them are shown at that session (WEEK_SHOWS). Week 5
  // shows 06 and 07 at the showing, and stage 08 is written after.
  var WEEK_STAGES = { 1: ['00', '01'], 2: ['02', '03'], 3: ['04', '05'], 4: ['06', '07'], 5: ['08'] };
  var WEEK_SHOWS = { 2: ['00', '01'], 3: ['02', '03'], 4: ['04', '05'], 5: ['06', '07'] };
  function stagesForWeek(n) { return WEEK_STAGES[n] || []; }
  function stagesShownAt(n) { return WEEK_SHOWS[n] || []; }

  // Each stage's file in the template, read live the way render.js does.
  var STAGE_FILES = {
    '00': 'docs/path/00-why-we-build.md', '01': 'docs/path/01-first-prototype.md',
    '02': 'docs/path/02-shape-of-an-app.md', '03': 'docs/path/03-going-native.md',
    '04': 'docs/path/04-seeing-it-work.md', '05': 'docs/path/05-shipping.md',
    '06': 'docs/path/06-keeping-it-running.md', '07': 'docs/path/07-raising-the-ceiling.md',
    '08': 'docs/path/08-working-with-ai.md'
  };
  function stageFile(n) { return STAGE_FILES[n] || null; }

  // A stage's bar: the first sentence of its "When you are ready to move
  // on" paragraph, as plain words. The rest of that paragraph points at
  // the next stage, which is not part of the bar. Null when a stage has
  // none (stage 08 does not, today).
  function readyBar(markdown) {
    var lines = String(markdown || '').split('\n');
    var at = -1;
    for (var i = 0; i < lines.length; i++) { if (/^\*\*When you are ready to move on,\*\*/.test(lines[i])) { at = i; break; } }
    if (at < 0) return null;
    var para = [];
    for (var j = at; j < lines.length && lines[j].trim(); j++) para.push(lines[j].trim());
    var text = para.join(' ')
      .replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\*([^*]+)\*/g, '$1').replace(/`([^`]+)`/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ');
    var end = text.search(/\.(\s|$)/);
    return end < 0 ? text : text.slice(0, end + 1);
  }

  // How a bring-back's mark reads, in the builder's own terms. Never a
  // score: ready, or not yet with what is missing, or nothing at all.
  function readinessText(share, isMine) {
    if (!share || !share.readiness) return null;
    if (share.readiness === 'ready') return isMine ? 'You marked it ready to move on.' : 'Ready to move on, by their own reading.';
    return (isMine ? 'You marked it not yet' : 'Not yet, by their own reading') + (share.missing ? ': ' + share.missing : '.');
  }

  // Who saw it working on a device, as one line with names.
  function seenText(names) {
    if (!names || !names.length) return null;
    var list = names.length < 3 ? names.join(' and ') : names.slice(0, -1).join(', ') + ', and ' + names[names.length - 1];
    return 'Seen working on a device by ' + list + '.';
  }

  // Whether this person may confirm a bring-back: it is marked ready, it
  // is not theirs, and they are in a group with its builder or teach the
  // cohort (the database checks the same, in private.can_confirm).
  function canConfirm(share, meId, partnerIds, teaching) {
    if (!share || share.kind !== 'bring-back' || share.readiness !== 'ready' || share.user_id === meId) return false;
    return !!teaching || (partnerIds || []).indexOf(share.user_id) >= 0;
  }

  // The people in my groups in this cohort, not counting me.
  function partnersOf(meId, groups) {
    var out = [];
    (groups || []).forEach(function (g) {
      var ids = (g.group_members || []).map(function (m) { return m.user_id; });
      if (ids.indexOf(meId) < 0) return;
      ids.forEach(function (id) { if (id !== meId && out.indexOf(id) < 0) out.push(id); });
    });
    return out;
  }

  // The steps a new member takes before week 1, each one's state read
  // from what the hub already knows, so nobody ticks a box by hand.
  // "unknown" means the hub cannot see it (a connected agent lives with
  // the person, not here), so it is offered as a link and never marked.
  // In the order a learner meets them (JOURNEYS.md, J2 to J4): GitHub's
  // invitation, which arrives as they join; getting set up, which ends
  // with the app live at an address; telling the cohort where it is; and
  // the Meet add-on, which the hub cannot see either.
  // Whether a cohort runs the Human Shaped course (weekly) rather than its
  // leaders' own course on any subject (custom), where nothing assumes an
  // app, the path's stages, or the course's five-part hour.
  function course(cohort) { return !cohort || cohort.schedule !== 'custom'; }

  // `more` carries what the site has recorded beyond the enrollment, each
  // left undefined when it could not be read (so the step stays unmarked
  // rather than wrong): `github`, the person's GitHub login or null, and
  // `addon`, when they first opened the add-on in a Meet call, or null
  // (addon_opens, migration 20261203090000). Ben, December 3, 2026: "They
  // would have to have the add-on installed in order to access the
  // breakout." Each step's `fact` is how a leader reads it when undone.
  var LISTING = 'https://workspace.google.com/marketplace/app/human_shaped/1086485459450';
  function setupSteps(mine, access, cohort, more) {
    var steps = [];
    more = more || {};
    // GitHub is never a step: a Google account is enough to be in a cohort
    // (December 14, 2026). Someone with only Google also has no invitation to
    // accept, because the cohort's team is made of GitHub names.
    var googleOnly = more.github === null;
    if (cohort && cohort.github_team && !googleOnly) {
      steps.push({ key: 'talk', label: 'Accept the GitHub invitation', tab: 'talk', done: !!(access && access.state === 'member'), fact: access && access.state === 'invited' ? 'Invitation not accepted' : 'Not in the conversation' });
    }
    var hs = course(cohort);
    var url = !!(mine && mine.app_url), repo = !!(mine && mine.app_repo);
    if (hs) steps.push({ key: 'setup', label: 'Get set up', href: '/path/setup/', done: url, fact: 'No app address' });
    if (hs) steps.push({ key: 'app', label: 'Add your app', tab: 'mine', done: repo && url, fact: url && !repo ? 'No app repository' : null });
    if (!hs) {
      // Your own course: nothing to set up before a time is chosen. The Meet
      // steps stay offered, never required, so no checklist greets a new member.
      steps.push({ key: 'meet', label: 'Add Human Shaped to Google Meet', href: '/meet/#add', done: null });
    } else if (more.addon === undefined) {
      steps.push({ key: 'meet', label: 'Add Human Shaped to Google Meet', href: '/meet/#add', done: null });
    } else {
      // Installing cannot be seen from here, only opening it in a call, which
      // proves both, so the two steps are marked together.
      steps.push({ key: 'meet', label: 'Add Human Shaped to Google Meet', href: LISTING, external: true, done: !!more.addon, fact: 'Add-on not seen in Meet' });
      steps.push({ key: 'try', label: 'Open it in a Meet call', href: '/meet/before/', done: !!more.addon, fact: null });
    }
    if (hs) steps.push({ key: 'agent', label: 'Connect your agent', href: '/connect/', done: null });
    return steps;
  }

  // Ready means no step the site can see is still undone.
  function isReady(steps) { return !(steps || []).some(function (s) { return s.done === false; }); }
  // What a leader reads for one learner who is not ready, once each.
  function notReadyFacts(steps) {
    var out = [];
    (steps || []).forEach(function (s) { if (s.done === false && s.fact && out.indexOf(s.fact) < 0) out.push(s.fact); });
    return out;
  }

  // The getting-ready check belongs before the first session: it shows
  // until the first dated session has ended, and never in a finished
  // cohort. `first` is that session, for naming it.
  function readinessWindow(cohort, sessions, now) {
    if (!cohort || cohort.status === 'finished') return { open: false, first: null };
    var dated = (sessions || []).filter(function (s) { return s.starts_at; })
      .slice().sort(function (a, b) { return a.starts_at.localeCompare(b.starts_at); });
    var first = dated[0] || null;
    if (!first) return { open: true, first: null };
    var ends = Date.parse(first.starts_at) + (cohort.session_minutes || 60) * 60000;
    return { open: ends > now.getTime(), first: first };
  }

  // For a cohort's leaders: each learner's readiness, from the same steps the
  // learner sees. `people` are enrollments with profiles(github_login);
  // `accessBy` and `openedBy` are keyed by user id, either left undefined
  // when it could not be read.
  function readinessFor(people, cohort, accessBy, openedBy) {
    var learners = (people || []).filter(function (p) { return p.status !== 'left' && (p.role === 'student' || p.role === 'mentor'); });
    var notReady = [];
    learners.forEach(function (p) {
      var steps = setupSteps(p, accessBy ? accessBy[p.user_id] || null : null, cohort, {
        github: p.profiles ? p.profiles.github_login || null : undefined,
        addon: openedBy ? openedBy[p.user_id] || null : undefined
      });
      if (!isReady(steps)) notReady.push({ user_id: p.user_id, name: p.profiles ? p.profiles.display_name || p.profiles.github_login || 'Someone' : 'Someone', facts: notReadyFacts(steps) });
    });
    notReady.sort(function (a, b) { return a.name.localeCompare(b.name); });
    return { total: learners.length, ready: learners.length - notReady.length, notReady: notReady };
  }

  // What a shared screen shows as people arrive (the add-on's main stage
  // and /card/, research/notes/meet-classroom-design.md, C9): the cohort,
  // the week and its title, this week's challenge in the teacher's words,
  // and the first part of the agenda, so the first minutes need no one to
  // say where we are. Only what the whole cohort may already see.
  function welcome(cohort, session, parts) {
    function cut(x, n) { x = String(x == null ? '' : x).trim(); return x.length > n ? x.slice(0, n - 1) + '\u2026' : x; }
    if (!cohort || !session) return null;
    var n = session.number, first = (parts || [])[0] || null;
    var title = session.title && session.title !== 'Week ' + n && session.title !== sessionName(n, cohort) ? cut(session.title, 120) : null;
    return {
      cohort: cut(cohort.title, 120), week: n, name: sessionName(n, cohort), title: title,
      challenge: session.scope ? cut(session.scope, 400) : null,
      first: first ? { name: cut(first.name, 80), what: cut(first.what, 300) } : null
    };
  }

  // A session's one name everywhere (JOURNEYS.md, S1). A weekly cohort's
  // prep session is number 0, then Week 1 onward; a custom cohort's sessions
  // are Session 1 onward (cohorts.schedule). A leader's own title follows it.
  function custom(cohort) { return !!cohort && cohort.schedule === 'custom'; }
  function sessionName(n, cohort) {
    if (custom(cohort)) return 'Session ' + Number(n);
    return Number(n) === 0 ? 'Prep' : 'Week ' + Number(n);
  }
  function sessionTitle(session, cohort) {
    if (!session) return '';
    var name = sessionName(session.number, cohort), t = session.title ? String(session.title).trim() : '';
    return t && t !== name && t !== 'Week ' + session.number && t !== 'Session ' + session.number ? name + ': ' + t : name;
  }
  // The session's own page, before, during, and after it.
  function sessionUrl(slug, n) { return '/session/?c=' + encodeURIComponent(slug) + '&s=' + Number(n); }

  // What a session's page says about when it is, as one status and at most one
  // action (SESSION-DESIGN.md, The header). poll: a leader's { id, answers } for
  // the session's open poll, or a learner's { token } when it waits on them;
  // answered: the learner has answered it; st: { live, finished } as the page
  // works them out. Returns { status: [thing, state], at: the start or null,
  // count: answers so far (0 is left out), action: { label, href, filled } or null }.
  function whenState(session, cohort, poll, now, leading, answered, st) {
    st = st || {};
    var out = { status: ['session', 'planned'], at: null, count: 0, action: null };
    if (!session) return out;
    if (session.starts_at) {
      out.at = new Date(session.starts_at);
      out.status = ['session', session.mode === 'own' && !st.finished ? 'own' : st.live ? 'live' : st.finished ? 'finished' : /^https:\/\//.test(session.meet_url || '') ? 'ready' : 'planned'];
      return out;
    }
    if (!custom(cohort)) return out;
    out.status = ['date', 'undecided'];
    if (leading) {
      if (!poll) out.action = { label: 'Poll for a time', href: '/teach/times/new/?s=' + session.id, filled: false };
      else {
        out.status = ['date', 'polling'];
        out.count = Math.max(0, Number(poll.answers) || 0);
        out.action = { label: out.count ? 'Choose a time' : 'Open the poll', href: '/teach/times/poll/?p=' + poll.id, filled: false };
      }
      return out;
    }
    if (poll && poll.token) {
      out.status = ['date', 'polling'];
      if (!answered) out.action = { label: 'Answer the poll', href: '/times/#' + poll.token, filled: true };
    }
    return out;
  }
  // Join the call is the page's one filled button only from 15 minutes before
  // the start to the end of the session (SESSION-DESIGN.md, rule 13).
  function joinFilled(session, cohort, now, live) {
    if (!session || session.mode === 'own') return false;
    if (live) return true;
    if (!session.starts_at) return false;
    var start = Date.parse(session.starts_at), end = start + (cohort.session_minutes || 60) * 60000, t = now instanceof Date ? now.getTime() : Number(now);
    return t >= start - 15 * 60000 && t < end;
  }

  // A session's own words before it (sessions.before, often brought from
  // Course Builder) as blocks the page builds with text nodes, never HTML:
  // paragraphs, lists, bold, italic, and https links.
  function runs(line) {
    var out = [], re = /\*\*([^*]+)\*\*|\*([^*]+)\*|\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, at = 0, m;
    while ((m = re.exec(line))) {
      if (m.index > at) out.push({ text: line.slice(at, m.index) });
      if (m[1]) out.push({ text: m[1], bold: true });
      else if (m[2]) out.push({ text: m[2], italic: true });
      else out.push({ text: m[3], href: m[4] });
      at = re.lastIndex;
    }
    if (at < line.length) out.push({ text: line.slice(at) });
    return out;
  }
  function blocks(text) {
    var out = [], cur = null;
    String(text || '').replace(/\u200b/g, '').split('\n').forEach(function (raw) {
      var line = raw.trim();
      var item = /^([-*]|\d+\.)\s+(.*)$/.exec(line);
      if (!line) { cur = null; return; }
      line = line.replace(/^#{1,6}\s+/, '');
      if (item) {
        var type = /\d/.test(item[1]) ? 'ol' : 'ul';
        if (!cur || cur.type !== type) { cur = { type: type, items: [] }; out.push(cur); }
        cur.items.push(runs(item[2]));
        return;
      }
      if (cur && cur.type === 'p') { cur.items[0] = cur.items[0].concat([{ text: ' ' }], runs(line)); return; }
      cur = { type: 'p', items: [runs(line)] }; out.push(cur);
    });
    return out;
  }

  // A cohort's learning outcomes (cohorts.outcomes): what its sessions
  // practice, never scored. Course Builder's export names each only by
  // number; names come from its catalog file ([{ id, name, description }]).
  // An outcome's text drops the catalog's trailing area code, "(H) MC".
  function outcomeText(d) { return String(d == null ? '' : d).replace(/\s*\([A-Z]\)\s*[A-Z]{2,3}\s*$/, '').trim().slice(0, 600); }
  function nameOutcomes(outcomes, catalog) {
    var by = {}, named = 0;
    (Array.isArray(catalog) ? catalog : []).forEach(function (x) { if (x && Number.isInteger(x.id) && typeof x.name === 'string') by[x.id] = x; });
    var out = (outcomes || []).map(function (o) {
      var c = by[o.ref];
      if (!c || o.name) return o;
      named += 1;
      return Object.assign({}, o, { name: c.name.trim().slice(0, 120), text: outcomeText(c.description) || null });
    });
    return { outcomes: out, named: named };
  }
  // The named outcomes a session practices, in its own order.
  function sessionOutcomes(session, cohort) {
    var all = (cohort && Array.isArray(cohort.outcomes)) ? cohort.outcomes : [];
    return ((session && session.outcomes) || []).map(function (id) { return all.filter(function (o) { return o.id === id && o.name; })[0]; }).filter(Boolean);
  }

  var lib = {
    course: course, outcomeText: outcomeText, nameOutcomes: nameOutcomes, sessionOutcomes: sessionOutcomes,
    welcome: welcome, blocks: blocks, sessionName: sessionName, sessionTitle: sessionTitle, sessionUrl: sessionUrl,
    setupSteps: setupSteps, isReady: isReady, notReadyFacts: notReadyFacts, readinessWindow: readinessWindow, readinessFor: readinessFor, LISTING: LISTING, agenda: agenda, partNow: partNow, stagesForWeek: stagesForWeek, stagesShownAt: stagesShownAt, stageFile: stageFile,
    readyBar: readyBar, readinessText: readinessText, seenText: seenText, canConfirm: canConfirm, partnersOf: partnersOf,
    whenState: whenState, joinFilled: joinFilled, currentAndNext: currentAndNext, sessionEnded: sessionEnded, commitLine: commitLine, ago: ago, repoPath: repoPath, PARTS: PARTS
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.CohortLib = lib;
})(typeof globalThis !== 'undefined' ? globalThis : this);
