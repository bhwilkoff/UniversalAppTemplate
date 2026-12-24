// Pure calculations for the teacher page, kept apart from the page so
// they can be tested on their own (tools/test/teach-lib.test.mjs).
(function (root) {
  // What someone answered, in words, for every kind of question (R4):
  // LiveLib knows them all; without it, a choice or their own words.
  function answerText(k, a) {
    var L = root.LiveLib || (typeof require === 'function' ? require('./live-lib.js') : null);
    if (L) return L.answerText(k, a) || '';
    return k.choices ? (k.choices[a.choice - 1] || '') : (a.body || '');
  }

  var WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

  // The UTC instant for a wall-clock date and time in a time zone, so a
  // 5pm session in Denver stays 5pm in Denver across a daylight saving
  // change, whatever time zone the teacher's own computer is in.
  function zonedToUtc(dateStr, timeStr, timeZone) {
    var d = dateStr.split('-').map(Number);
    var t = (timeStr || '00:00').split(':').map(Number);
    var wall = Date.UTC(d[0], d[1] - 1, d[2], t[0], t[1]);
    var fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit',
      day: '2-digit', hour: '2-digit', minute: '2-digit'
    });
    function offsetAt(instant) {
      var p = {};
      fmt.formatToParts(new Date(instant)).forEach(function (x) { p[x.type] = x.value; });
      return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - instant;
    }
    var guess = wall - offsetAt(wall);
    return new Date(wall - offsetAt(guess));
  }

  // A moment as a date and a wall time in a zone, for filling a form.
  function zonedParts(iso, zone) {
    var f = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    var p = {};
    f.formatToParts(new Date(iso)).forEach(function (x) { p[x.type] = x.value; });
    return { date: p.year + '-' + p.month + '-' + p.day, time: p.hour + ':' + p.minute };
  }

  // The first session falls on the first chosen weekday on or after the
  // cohort's first day, then one a week.
  function sessionDates(startsOn, weekday, weeks) {
    var d = startsOn.split('-').map(Number);
    var day = new Date(Date.UTC(d[0], d[1] - 1, d[2]));
    while (day.getUTCDay() !== Number(weekday)) day.setUTCDate(day.getUTCDate() + 1);
    var out = [];
    for (var i = 0; i < weeks; i++) {
      var s = new Date(day.getTime() + i * 7 * 86400000);
      out.push(s.toISOString().slice(0, 10));
    }
    return out;
  }

  // The prep session comes first, on the first meeting day, and the
  // weeks follow it (COURSE.md: Cohort Prep, then weeks 1 to 5), so a
  // five-week cohort has six sessions, numbered 0 to 5.
  function sessionRows(cohort) {
    if (cohort.schedule === 'custom') return null;
    if (!cohort.starts_on || cohort.session_weekday == null || !cohort.session_time) return null;
    return sessionDates(cohort.starts_on, cohort.session_weekday, cohort.weeks + 1).map(function (date, i) {
      return {
        cohort_id: cohort.id,
        number: i,
        starts_at: zonedToUtc(date, cohort.session_time.slice(0, 5), cohort.time_zone).toISOString(),
        title: i === 0 ? 'Prep' : 'Week ' + i
      };
    });
  }

  // The cohort in the shape tools/meet-events/Code.gs reads. Groups, when
  // given ({ id, name, emails }), ask the script for one Meet room each,
  // because Meet on Workspace for Education Fundamentals has no breakout
  // rooms; a group's key is the start of its id, so the script can find
  // the room it made last time even if the group is renamed.
  function meetSetup(cohort, emails, teacherEmails, groups) {
    var first = cohort.starts_on && cohort.session_weekday != null
      ? sessionDates(cohort.starts_on, cohort.session_weekday, 1)[0] : null;
    var out = {
      id: cohort.slug,
      title: cohort.title,
      startDate: first,
      weekday: cohort.session_weekday != null ? WEEKDAYS[cohort.session_weekday] : null,
      startTime: cohort.session_time ? cohort.session_time.slice(0, 5) : null,
      timeZone: cohort.time_zone,
      minutes: cohort.session_minutes,
      sessions: cohort.weeks,
      members: emails.join(', '),
      teachers: (teacherEmails || []).join(', '),
      sessionUrl: 'https://humanshaped.org/session/?c=' + encodeURIComponent(cohort.slug)
    };
    if (groups && groups.length) {
      out.groups = groups.map(function (g) {
        return { key: 'g-' + String(g.id).replace(/-/g, '').slice(0, 8), name: g.name, members: (g.emails || []).join(', ') };
      });
    }
    return out;
  }

  // The session that started most recently, or null before the first.
  function lastStarted(sessions, now) {
    var t = now.getTime();
    return (sessions || []).filter(function (s) { return s.starts_at && Date.parse(s.starts_at) <= t; })
      .sort(function (a, b) { return b.starts_at.localeCompare(a.starts_at); })[0] || null;
  }

  // A session's checks with their answers, for the teacher: each question
  // in the order it was asked, and each answer in the person's words (or
  // the choice they picked), in the order they answered. Nothing is
  // scored, because a check has no right answer.
  function checkAnswers(checks, answers, nameOf) {
    return (checks || []).slice().sort(function (a, b) { return a.created_at.localeCompare(b.created_at); }).map(function (k) {
      var rows = (answers || []).filter(function (a) { return a.check_id === k.id; })
        .sort(function (a, b) { return String(a.updated_at || a.created_at).localeCompare(String(b.updated_at || b.created_at)); })
        .map(function (a) {
          var text = answerText(k, a);
          return { user_id: a.user_id, name: nameOf(a.user_id), text: text };
        });
      return { id: k.id, kind: k.kind || null, prompt: k.prompt, choices: k.choices || null, points: k.points || null, answers: rows };
    });
  }

  // What is waiting for a teacher: every share that asks for feedback or
  // asks a question, with no answer yet from anyone who teaches its
  // cohort, oldest first so nobody's request sinks under newer ones.
  // A classmate's feedback is welcome, and it does not take the request
  // off the teacher's list.
  function waitingForFeedback(shares, teachersByCohort) {
    return shares.filter(function (s) {
      if (s.kind !== 'for-feedback' && s.kind !== 'question') return false;
      var teachers = teachersByCohort[s.cohort_id] || [];
      return !(s.feedback || []).some(function (f) { return teachers.indexOf(f.author_id) >= 0; });
    }).sort(function (a, b) { return a.created_at.localeCompare(b.created_at); });
  }

  // A cohort's weekly session in words, in the cohort's own time zone,
  // and in the reader's when that is a different clock time:
  // "Tuesdays at 5:00 PM MDT, for 75 minutes (7:00 PM EDT where you are)."
  var DAY_NAMES = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
  function scheduleText(c, viewerZone, locale, now) {
    if (c.schedule === 'custom') return 'Each session on its own date, for ' + c.session_minutes + ' minutes.';
    if (c.session_weekday == null || !c.session_time) return 'The weekly session time is still to come.';
    // Today once it has begun: a time zone's name changes in the middle of a cohort.
    var today = (now || new Date()).toISOString().slice(0, 10);
    var day = c.starts_on && c.starts_on > today ? c.starts_on : today;
    var at = zonedToUtc(day, c.session_time.slice(0, 5), c.time_zone);
    function clock(zone) {
      return new Intl.DateTimeFormat(locale, { timeZone: zone, hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(at);
    }
    var theirs = clock(c.time_zone);
    var text = DAY_NAMES[c.session_weekday] + ' at ' + theirs + ', for ' + c.session_minutes + ' minutes';
    if (viewerZone && viewerZone !== c.time_zone) {
      var yours = clock(viewerZone);
      var sameDay = new Intl.DateTimeFormat('en-US', { timeZone: viewerZone, weekday: 'long' }).format(at) ===
        new Intl.DateTimeFormat('en-US', { timeZone: c.time_zone, weekday: 'long' }).format(at);
      if (yours !== theirs) {
        text += ' (' + (sameDay ? '' : new Intl.DateTimeFormat(locale, { timeZone: viewerZone, weekday: 'long' }).format(at) + 's at ') + yours + ' where you are)';
      }
    }
    return text + '.';
  }

  // A leader's setup before a cohort's first session (JOURNEYS.md, L4):
  // only what a leader decides or presses. What the site does on its own
  // (each session's calendar event and Meet link, the invitations) is a
  // note beside the step it follows, never a step of its own, because
  // nobody should have to ask for mechanical work. Groups wait until a
  // cohort has eight learners or more (Ben's decision 8), so they are not
  // a step. `meetRequest` and `more` are kept for older callers.
  // A cohort of your own that people join by its link (research/cohorts/
  // GOOGLE-COHORT-DESIGN.md, B4): invite, poll for the next session without
  // a date, choose the time, send the invitations. `more` is
  // { joined: people in it, polls: [{ session_id, open, answered }] }.
  function invitationSteps(cohort, sessions, more) {
    var slug = encodeURIComponent(cohort.slug || '');
    var polls = (more && more.polls) || [];
    var joined = (more && more.joined) || 0;
    var ordered = sessions.slice().sort(function (a, b) { return a.number - b.number; });
    var target = ordered.filter(function (s) { return !s.starts_at; })[0] || null;
    var poll = target ? polls.filter(function (p) { return p.session_id === target.id && p.open; })[0] || null : null;
    var steps = [{ key: 'invite', label: 'Invite people', action: 'invite', done: joined > 0,
      note: joined ? joined + ' joined' : null }];
    if (target) {
      steps.push({ key: 'poll', label: 'Poll for Session ' + target.number, href: poll ? '/teach/times/poll/?p=' + poll.id : '/teach/times/new/?s=' + target.id,
        done: !!poll, note: poll ? (poll.answered ? poll.answered + ' answered' : 'No answers yet') : 'No poll' });
      if (poll && poll.answered) steps.push({ key: 'choose', label: 'Choose the time', href: '/teach/times/poll/?p=' + poll.id, done: false });
    } else {
      steps.push({ key: 'sessions', label: 'Add the sessions', action: 'sessions', done: ordered.length > 0 });
    }
    var dated = ordered.filter(function (s) { return !!s.starts_at; });
    if (cohort.calendar_by === 'leader' && dated.length) {
      steps.push({ key: 'calendar', label: 'Send calendar invitations', action: 'calendar',
        done: dated.every(function (s) { return !!s.calendar_event_id || Date.parse(s.starts_at) < Date.now(); }) });
    }
    steps.push({ key: 'meet', label: 'Add Human Shaped to Google Meet', href: '/meet/#add', done: false, optional: true });
    if (ordered[0]) steps.push({ key: 'plan', label: 'Read the first session’s plan', href: '/session/?c=' + slug + '&s=' + ordered[0].number, done: false, optional: true });
    return steps;
  }

  function cohortSetupSteps(cohort, sessions, myAccess, meetRequest, more) {
    sessions = sessions || [];
    if (cohort.schedule === 'custom' && cohort.listed === false) return invitationSteps(cohort, sessions, more);
    var slug = encodeURIComponent(cohort.slug || '');
    // A custom cohort has no weekly time: its sessions are its schedule.
    var steps = cohort.schedule === 'custom' ? [
      { key: 'sessions', label: 'Add the sessions', action: 'sessions', done: sessions.length > 0 && sessions.every(function (s) { return !!s.starts_at; }),
        note: calendarNote(cohort, sessions) },
      { key: 'repo', label: 'Make the GitHub repository', action: 'provision',
        done: !!(cohort.github_repo && cohort.github_team) }
    ] : [
      { key: 'schedule', label: 'Set the day and time', action: 'edit',
        done: !!(cohort.starts_on && cohort.session_weekday != null && cohort.session_time) },
      { key: 'sessions', label: 'Make the sessions', action: 'sessions', done: sessions.length > 0,
        note: calendarNote(cohort, sessions) },
      { key: 'repo', label: 'Make the GitHub repository', action: 'provision',
        done: !!(cohort.github_repo && cohort.github_team) }
    ];
    if (cohort.github_repo && cohort.github_team) {
      steps.push({ key: 'talk', label: 'Open the conversation', href: '/cohort/?c=' + slug + '&t=talk',
        done: !!(myAccess && myAccess.state === 'member') });
    }
    steps.push({ key: 'open', label: 'Open the cohort', action: 'open', done: cohort.status !== 'draft' });
    if (cohort.calendar_by === 'leader' && sessions.length) {
      steps.push({ key: 'calendar', label: 'Send calendar invitations', action: 'calendar',
        done: sessions.every(function (s) { return !!s.calendar_event_id || (s.starts_at && Date.parse(s.starts_at) < Date.now()); }) });
    }
    steps.push({ key: 'meet', label: 'Add Human Shaped to Google Meet', href: '/meet/#add',
      done: false, optional: true });
    var first = sessions.slice().sort(function (a, b) { return a.number - b.number; })[0];
    if (first) {
      steps.push({ key: 'plan', label: 'Read the ' + (first.number === 0 && cohort.schedule !== 'custom' ? 'prep session' : 'first session') + '’s plan',
        href: '/session/?c=' + slug + '&s=' + first.number, done: false, optional: true });
    }
    steps.push({ key: 'agent', label: 'Connect your agent', href: '/connect/',
      done: false, optional: true });
    return steps;
  }

  // Whether the sessions to come are on everyone's calendar yet, from
  // what meet@'s script last said about each (migration 20261023010000).
  function calendarNote(cohort, sessions, now) {
    var t = (now || new Date()).getTime();
    var ahead = (sessions || []).filter(function (s) { return s.starts_at && Date.parse(s.starts_at) > t; });
    if (!ahead.length) return null;
    var failed = ahead.filter(function (s) { return s.calendar_error; })[0];
    if (failed) return 'The calendar said: ' + failed.calendar_error;
    if (cohort.status === 'draft') return 'They go on everyone’s calendar once the cohort is open.';
    if (cohort.calendar_by === 'leader') return null;
    if (ahead.every(function (s) { return !!s.calendar_event_id; })) return 'On everyone’s calendar, each with its own Meet link.';
    return 'Going on everyone’s calendar within the hour, each with its own Meet link.';
  }

  // Where a request to meet@ stands, in a line beside its step.
  function meetRequestNote(r) {
    if (!r) return null;
    if (r.state === 'waiting' || r.state === 'working') return 'Asked. meet@ picks it up within the hour, and the links appear on each week by themselves.';
    if (r.state === 'failed') return 'It did not work: ' + (r.detail || 'no reason given') + ' Fix that, and ask again.';
    if (r.state === 'done') return 'Done' + (r.detail ? ': ' + r.detail : '.') + ' If a week is still missing its link, make the weekly sessions first and ask again.';
    return null;
  }

  // Which part of the request to teach a signed-in person sees.
  function requestState(isTeacher, request) {
    if (isTeacher) return 'teacher';
    if (!request) return 'ask';
    return request.state === 'declined' ? 'declined' : 'waiting';
  }

  // Requests still waiting for an answer, oldest first.
  function waitingRequests(requests) {
    return (requests || []).filter(function (r) { return r.state === 'waiting'; })
      .sort(function (a, b) { return a.created_at.localeCompare(b.created_at); });
  }

  // A cohort's short name for its address, made from its title:
  // lowercase letters, numbers, and single hyphens, as the database
  // requires (cohorts_slug_check). "Fall 2026: Evenings!" -> "fall-2026-evenings".
  function slugFrom(text) {
    return String(text || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
      .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
  }
  // Why a short name cannot be used, in plain words, or null when it can.
  function slugProblem(slug) {
    if (!slug) return 'Give the cohort a short name for its address.';
    if (!/^[a-z0-9-]+$/.test(slug)) return 'The short name can only use lowercase letters, numbers, and hyphens.';
    if (slug.length > 60) return 'The short name can be at most 60 characters.';
    return null;
  }
  // The line under a cohort's title on /cohorts/, and in the teacher's
  // preview of it.
  function openingLine(c, locale) {
    var first = c.starts_on
      ? 'Begins ' + new Date(c.starts_on + 'T12:00:00').toLocaleDateString(locale, { month: 'long', day: 'numeric', year: 'numeric' })
      : 'Dates to come';
    var length = c.schedule === 'custom' ? (c.session_count ? ', ' + c.session_count + ' sessions' : '') : ', for ' + c.weeks + ' weeks';
    return first + length + (c.capacity ? ', with room for ' + c.capacity + ' people' : '') + '.';
  }

  // A leader's outcomes (cohorts.outcomes) from the rows they typed: an
  // existing outcome keeps its id and Course Builder ref, a new one gets an
  // "o:" id, and an empty row is dropped. Names stay short; text is optional.
  function outcomesFrom(rows, old) {
    var kept = {}, out = [], seen = {};
    (Array.isArray(old) ? old : []).forEach(function (o) { if (o && o.id) kept[o.id] = o; });
    (rows || []).forEach(function (r) {
      var name = String((r && r.name) || '').trim().slice(0, 120), text = String((r && r.text) || '').trim().slice(0, 600);
      if (!name) return;
      var id = r.id && kept[r.id] ? r.id : 'o:' + Math.random().toString(36).slice(2, 10);
      if (seen[id]) return;
      seen[id] = true;
      out.push(Object.assign({}, kept[id] || {}, { id: id, name: name, text: text || null }));
    });
    return out.slice(0, 300);
  }
  // A session's readings (sessions.readings) from typed rows: a title is
  // needed, a link must be https, a note is optional.
  function readingsFrom(rows) {
    var out = [];
    (rows || []).forEach(function (r) {
      var title = String((r && r.title) || '').trim().slice(0, 300);
      if (!title) return;
      var url = String(r.url || '').trim(), note = String(r.note || '').trim().slice(0, 1000);
      var item = { title: title };
      if (/^https:\/\/\S+$/.test(url)) item.url = url;
      if (note) item.note = note;
      out.push(item);
    });
    return out.slice(0, 60);
  }
  // A reading's link problem in plain words, or null.
  function readingProblem(r) {
    var url = String((r && r.url) || '').trim();
    if (!url) return null;
    if (!/^https:\/\/\S+$/.test(url)) return 'A link starts with https:// and has no spaces.';
    if (!String(r.title || '').trim()) return 'Give each link a title people will recognize.';
    return null;
  }

  var lib = { outcomesFrom: outcomesFrom, readingsFrom: readingsFrom, readingProblem: readingProblem, zonedToUtc: zonedToUtc, zonedParts: zonedParts, sessionDates: sessionDates, sessionRows: sessionRows, meetSetup: meetSetup, lastStarted: lastStarted, checkAnswers: checkAnswers, waitingForFeedback: waitingForFeedback, scheduleText: scheduleText, slugFrom: slugFrom, slugProblem: slugProblem, openingLine: openingLine, cohortSetupSteps: cohortSetupSteps, calendarNote: calendarNote, meetRequestNote: meetRequestNote, requestState: requestState, waitingRequests: waitingRequests, WEEKDAYS: WEEKDAYS };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.TeachLib = lib;
})(typeof globalThis !== 'undefined' ? globalThis : this);
