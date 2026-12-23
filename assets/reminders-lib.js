// Reminders: the words and the timing, for the home page and the
// reminders function alike, so an email never says what the site does not
// (research/notes/notifications-notes.md). Tested in
// tools/test/reminders-lib.test.mjs. Words by Claude, awaiting Ben's review.
(function (root) {
  var SITE = 'https://humanshaped.org';
  var ACCOUNT = SITE + '/account/#reminders';
  var HOUR = 8;      // the digest goes out from this hour, on the cohort's clock
  var WINDOW = 3;    // days before a session that the digest starts

  function sessionName(n, schedule) {
    if (schedule === 'custom') return 'Session ' + Number(n);
    return Number(n) === 0 ? 'Prep' : 'Week ' + n;
  }
  function sessionUrl(slug, n) { return '/session/?c=' + encodeURIComponent(slug) + '&s=' + Number(n); }
  function cohortUrl(slug, tab) { return '/cohort/?c=' + encodeURIComponent(slug) + (tab ? '&t=' + tab : ''); }

  function withSchedule(i, schedule) { return schedule && !i.schedule ? Object.assign({}, i, { schedule: schedule }) : i; }

  // One open item as a sentence that starts with what to do, and where.
  function line(i) {
    var by = i.session_number == null ? '' : ' before ' + sessionName(i.session_number, i.schedule);
    if (i.kind === 'prep') return { text: 'Answer ' + (i.amount === 1 ? '1 question' : i.amount + ' questions') + by, href: sessionUrl(i.slug, i.session_number) };
    if (i.kind === 'exchange') return { text: 'Reply to the exchange' + by + (i.label ? ': ' + i.label : ''), href: '/exchange/#' + i.token };
    if (i.kind === 'repo') return { text: 'Add your repository and address', href: cohortUrl(i.slug, 'mine') };
    if (i.kind === 'calendar') return { text: 'Update your calendar invitations', href: cohortUrl(i.slug) };
    if (i.kind === 'invite') return { text: 'Accept your GitHub invitation', href: 'https://github.com/orgs/humanshaped/invitation' };
    if (i.kind === 'survey') return { text: 'Answer the survey' + (i.label ? ': ' + i.label : ''), href: '/survey/?s=' + encodeURIComponent(i.token) };
    // A session's poll (migration 20261218010000): the member answers it, the
    // leader makes it, then chooses from the answers. Rows by session number.
    if (i.kind === 'poll') return { text: 'Answer the poll for ' + sessionName(i.session_number, i.schedule || 'custom'), href: '/times/#' + i.token };
    if (i.kind === 'undated') return { text: 'Poll for a time for ' + sessionName(i.session_number, i.schedule || 'custom'), href: '/teach/times/new/?s=' + encodeURIComponent(i.token) };
    if (i.kind === 'choose') return { text: 'Choose a time for ' + sessionName(i.session_number, i.schedule || 'custom') + ', ' + i.amount + ' answered', href: '/teach/times/poll/?p=' + encodeURIComponent(i.token) };
    return null;
  }

  // A learner's reply to a leader's note names the session and links to the
  // note on After; the reply's words stay on the site (Ben, December 4, 2026:
  // "A learner's reply reaches the leader beside the note, on What waits for
  // you, and through GitHub").
  function eventLine(e, slug, schedule) {
    if (e.kind === 'note') return { text: 'Read the note a leader wrote you', href: '/account/#notes' };
    if (e.kind === 'feedback') return { text: 'Read the feedback on what you shared', href: cohortUrl(slug, 'mine') };
    if (e.kind === 'video') return { text: 'Watch the new video in your exchange', href: '/exchange/#' + e.token };
    if (e.kind === 'reply') return { text: 'Watch the reply to your video', href: '/exchange/#' + e.token };
    if (e.kind === 'moment_reply' && e.session_number != null && e.token) return { text: 'Read the reply to your feedback in ' + sessionName(e.session_number, schedule), href: sessionUrl(slug, e.session_number) + '&t=after&note=' + encodeURIComponent(e.token) };
    return null;
  }

  // Dated items first, the nearest first; nothing else about order.
  function sorted(items) {
    return (items || []).slice().sort(function (a, b) {
      var x = a.starts_at ? Date.parse(a.starts_at) : Infinity, y = b.starts_at ? Date.parse(b.starts_at) : Infinity;
      return x === y ? 0 : x - y;
    });
  }

  function parts(date, zone) {
    var o = {};
    new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
      .formatToParts(date).forEach(function (p) { o[p.type] = p.value; });
    return o;
  }
  function localDay(date, zone) { var p = parts(date, zone); return p.year + '-' + p.month + '-' + p.day; }
  function localHour(date, zone) { return Number(parts(date, zone).hour); }
  function daysBetween(a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5); }

  // At most once a day, from the morning on, in the days before a session.
  function digestDue(o) {
    if (!o.hasItems || !o.nextStart) return false;
    var today = localDay(o.now, o.zone);
    if (o.lastOn === today || localHour(o.now, o.zone) < HOUR) return false;
    var left = daysBetween(today, localDay(new Date(o.nextStart), o.zone));
    return left >= 0 && left <= WINDOW;
  }

  function when(iso, zone) {
    return new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(iso));
  }
  function full(href) { return /^https:/.test(href) ? href : SITE + href; }
  function md(l) { return '[' + l.text.replace(/[\[\]]/g, '') + '](' + full(l.href) + ')'; }
  function footer() { return '[Stop these reminders](' + ACCOUNT + ')'; }

  // What a learner reads. Null when there is nothing to do.
  function learnerMessage(o) {
    var todo = sorted(o.items).map(function (i) { return line(withSchedule(i, o.schedule)); }).filter(Boolean);
    var fresh = (o.events || []).map(function (e) { return eventLine(e, o.slug, o.schedule); }).filter(Boolean);
    if (!todo.length && !fresh.length) return null;
    var out = ['@' + o.login];
    if (todo.length) {
      if (o.nextStart) out.push(sessionName(o.nextNumber, o.schedule) + ' is ' + when(o.nextStart, o.zone) + '.');
      out.push(todo.map(function (l, i) { return (i + 1) + '. ' + md(l); }).join('\n'));
    }
    if (fresh.length) out.push(fresh.map(function (l) { return '- ' + md(l); }).join('\n'));
    out.push(footer());
    return out.join('\n\n');
  }

  // What a leader reads: who has what open, by name, and what waits on them.
  function leaderMessage(o) {
    var out = ['@' + o.login];
    var people = o.people || [], issues = o.issues || [];
    var fresh = (o.events || []).map(function (e) { return eventLine(e, o.slug, o.schedule); }).filter(Boolean);
    if (!people.length && !issues.length && !o.feedback && !o.calendar && !fresh.length) return null;
    if (o.nextStart) out.push(sessionName(o.nextNumber, o.schedule) + ' is ' + when(o.nextStart, o.zone) + '.');
    if (people.length) {
      out.push('**Still open**\n\n' + people.map(function (p) {
        return '- ' + p.name + ': ' + sorted(p.items).map(function (i) { return line(Object.assign({}, withSchedule(i, o.schedule), { label: null })); }).filter(Boolean).map(function (l) { return l.text.charAt(0).toLowerCase() + l.text.slice(1); }).join('; ');
      }).join('\n'));
    }
    if (o.calendar) out.push(md(line({ kind: 'calendar', slug: o.slug })));
    if (o.feedback) out.push('[Give feedback on ' + (o.feedback === 1 ? '1 piece of shared work' : o.feedback + ' pieces of shared work') + '](' + SITE + '/teach/feedback/)');
    if (issues.length) out.push('**Open issues in your cohort repository**\n\n' + issues.map(function (i) { return '- [' + String(i.title).replace(/[\[\]]/g, '') + '](' + i.html_url + ')'; }).join('\n'));
    if (fresh.length) out.push(fresh.map(function (l) { return '- ' + md(l); }).join('\n'));
    out.push('[Open your cohort](' + SITE + cohortUrl(o.slug) + ')');
    out.push(footer());
    return out.join('\n\n');
  }

  // A leader's feedback on one moment, into the learner's own thread. It is
  // their repository, so the words go in whole (Ben, November 11, 2026:
  // "Feedback that is given directly to the learner should be private to them").
  function clock(seconds) {
    var s = Math.max(0, Math.floor(Number(seconds) || 0)), two = function (n) { return (n < 10 ? '0' : '') + n; };
    var h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
    return h ? h + ':' + two(m) + ':' + two(s % 60) : m + ':' + two(s % 60);
  }
  // A note on an answer, a build shown, a saved model, or a workbook answer (o.moment, as
  // moment_feedback.moment) says so, and opens beside it on After.
  var ON = { answer: 'your answer', shown: 'the build you showed', model: 'your saved model', workbook: 'your workbook answer' };
  function feedbackMessage(o) {
    var kind = String(o.moment || '').split(':')[0], on = ON[kind] || null;
    var head = '**Feedback from ' + (o.author || 'your leader') + (on ? ' on ' + on + ' in ' : ' on ') + sessionName(o.number, o.schedule) + (o.at != null ? ', at ' + clock(o.at) : '') + '**';
    var out = [head, String(o.body || '').split('\n').map(function (l) { return '> ' + l; }).join('\n')];
    if (o.outcome) out.push('#' + o.outcome);
    var href = sessionUrl(o.slug, o.number) + (on ? '&t=after' : '&t=recording' + (o.at != null ? '&at=' + Math.floor(o.at) : ''));
    out.push('[' + (on ? 'Read it and reply' : o.at != null ? 'Watch that moment' : 'Open the session') + '](' + SITE + href + ')');
    return out.join('\n\n');
  }
  // A leader's announcement, as an issue in the cohort repository.
  function announcementBody(o) {
    return String(o.body || '').trim() + '\n\n' + '_From ' + (o.author || 'a leader') + ', for ' + (o.cohort || 'this cohort') + ', on [humanshaped.org](' + SITE + cohortUrl(o.slug) + ')._';
  }

  // The end-of-cohort survey (migration 20261209070000): a notice when a
  // leader sends it (stage 0), then a reminder on day 2 (1) and day 5 (2),
  // each only to a member who has not answered, and nothing once it closes.
  // Someone missed earlier gets one message, for the latest stage.
  var SURVEY_DAYS = [0, 2, 5];
  function surveyStage(sentAt, now) {
    var days = (now.getTime() - Date.parse(sentAt)) / 864e5, stage = 0;
    SURVEY_DAYS.forEach(function (d, i) { if (days >= d) stage = i; });
    return stage;
  }
  function surveyDue(o) {
    if (!o.sentAt || !o.closesAt || o.now.getTime() >= Date.parse(o.closesAt)) return null;
    var stage = surveyStage(o.sentAt, o.now);
    return o.last == null || stage > o.last ? stage : null;
  }
  function surveyMessage(o) {
    var href = SITE + '/survey/?s=' + encodeURIComponent(o.id);
    var until = new Intl.DateTimeFormat('en-US', { timeZone: o.zone, weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(o.closesAt));
    return ['@' + o.login, md({ text: 'Answer the survey: ' + o.title, href: href }), (o.stage ? 'Still open until ' : 'Open until ') + until + '.', footer()].join('\n\n');
  }

  function issueTitle(cohortTitle) { return 'What is open for you: ' + cohortTitle; }
  // An open thread with this title that no cohort has on record: it was made
  // and then not saved. taken: the issue numbers this person's threads use.
  function unsavedThread(issues, title, taken) {
    return (Array.isArray(issues) ? issues : []).find(function (i) { return i.title === title && taken.indexOf(i.number) < 0; }) || null;
  }
  function repoFor(login) { return 'reminders-' + String(login).toLowerCase(); }

  var lib = { line: line, eventLine: eventLine, sorted: sorted, digestDue: digestDue, localDay: localDay, learnerMessage: learnerMessage, leaderMessage: leaderMessage, issueTitle: issueTitle, unsavedThread: unsavedThread, repoFor: repoFor, feedbackMessage: feedbackMessage, announcementBody: announcementBody, clock: clock, surveyStage: surveyStage, surveyDue: surveyDue, surveyMessage: surveyMessage, HOUR: HOUR, WINDOW: WINDOW };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else if (typeof globalThis !== 'undefined') globalThis.ReminderLib = lib;
  if (root && root !== globalThis) root.ReminderLib = lib;
})(typeof window !== 'undefined' ? window : globalThis);
