// A Drive session's calendar event (/plan/, Before the session; PLAN-DESIGN.md).
// The event is made through Calendar's API with its own Google Meet call, so
// the call is known and kept in the session file as its call, and Run in Meet
// offers it first (Ben, December 9, 2026).
//   PlanCalendar.event({ title, details, start, minutes, zone, repeat }) -> the event's body
//   PlanCalendar.rrule({ every: 1|2, count }) -> 'RRULE:FREQ=WEEKLY;…' or null
//   PlanCalendar.callOf(event)  -> { meet, code, event, link, start } or null
//   PlanCalendar.make(token, body, fetch) -> Promise<call>
//   PlanCalendar.update(token, call, body, fetch) -> Promise<call>
//   PlanCalendar.whenLine(iso, locale) -> "Tue, Dec 15, 3:00 PM"
(function (root) {
  var API = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';

  function event(o) {
    var start = new Date(o.start), mins = Math.max(5, Math.round(Number(o.minutes) || 60));
    if (isNaN(start)) throw new Error('Choose when the session starts first.');
    var end = new Date(start.getTime() + mins * 60000), zone = o.zone || 'UTC';
    var guests = emails(o.guests), rule = rrule(o.repeat);
    var body = {
      summary: String(o.title || '').trim() || 'Untitled session',
      description: String(o.details || ''),
      start: { dateTime: start.toISOString(), timeZone: zone },
      end: { dateTime: end.toISOString(), timeZone: zone },
      attendees: guests.map(function (e) { return { email: e }; }),
      // A call the app made (Meet's API) is attached by its code: a call that
      // Calendar made for the app could not be joined, even by its organizer
      // (measured December 9, 2026, twice).
      conferenceData: o.meetCode ? { conferenceId: o.meetCode, conferenceSolution: { key: { type: 'hangoutsMeet' } }, entryPoints: [{ entryPointType: 'video', uri: 'https://meet.google.com/' + o.meetCode, label: 'meet.google.com/' + o.meetCode }] }
        : { createRequest: { requestId: 'hs-plan-' + start.getTime().toString(36) + Math.random().toString(36).slice(2, 8), conferenceSolutionKey: { type: 'hangoutsMeet' } } }
    };
    // A series (E1): one event with one call, repeating on the host's clock.
    if (rule) body.recurrence = [rule];
    return body;
  }

  // A session that repeats (E1): every week or every two weeks, 2 to 20 times.
  function repeatOf(r) {
    var every = r && Number(r.every);
    if (every !== 1 && every !== 2) return null;
    return { every: every, count: Math.max(2, Math.min(20, Math.round(Number(r.count) || 2))) };
  }
  function rrule(r) {
    r = repeatOf(r);
    return r ? 'RRULE:FREQ=WEEKLY;INTERVAL=' + r.every + ';COUNT=' + r.count : null;
  }
  // The last session's date, counted on the host's own calendar: "Tue, Jan 19".
  function lastDay(r, startLocal, locale) {
    r = repeatOf(r);
    var d = new Date(startLocal);
    if (!r || !startLocal || isNaN(d)) return '';
    d.setDate(d.getDate() + (r.count - 1) * 7 * r.every);
    return d.toLocaleDateString(locale || undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  }
  // Beside Repeats: "Last on Tue, Jan 19"
  function lastLine(r, startLocal, locale) { var d = lastDay(r, startLocal, locale); return d ? 'Last on ' + d : ''; }
  // "Every week, 6 sessions, the last on Tue, Jan 19"
  function seriesLine(r, startLocal, locale) {
    r = repeatOf(r);
    if (!r) return '';
    var out = (r.every === 1 ? 'Every week' : 'Every two weeks') + ', ' + r.count + ' sessions';
    var d = lastDay(r, startLocal, locale);
    return d ? out + ', the last on ' + d : out;
  }

  // Guests' addresses, each checked, lowercased, and kept once (at most 100).
  var EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[a-z]{2,}$/i;
  function emails(list) {
    var seen = {}, out = [];
    (Array.isArray(list) ? list : String(list || '').split(/[\s,;]+/)).forEach(function (e) {
      e = String(e || '').trim().replace(/^<|>$/g, '').toLowerCase();
      if (EMAIL.test(e) && !seen[e] && out.length < 100) { seen[e] = true; out.push(e); }
    });
    return out;
  }
  function callOf(ev) {
    if (!ev) return null;
    var points = (ev.conferenceData && ev.conferenceData.entryPoints) || [];
    var v = points.filter(function (p) { return p.entryPointType === 'video'; })[0];
    var meet = (v && v.uri) || ev.hangoutLink || '';
    var m = /meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})/.exec(meet);
    if (!m) return null;
    return { meet: 'https://meet.google.com/' + m[1], code: m[1], event: ev.id || null, link: ev.htmlLink || null, start: (ev.start && ev.start.dateTime) || null };
  }

  function send(f, token, method, url, body) {
    return f(url, { method: method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, status: r.status, j: j }; }, function () { return { ok: r.ok, status: r.status, j: null }; }); })
      .then(function (x) {
        if (!x.ok) throw new Error('Google Calendar said ' + ((x.j && x.j.error && x.j.error.message) || x.status));
        // A deleted event still takes a PATCH and stays cancelled.
        if (x.j && x.j.status === 'cancelled') { var g = new Error('That event was deleted in Google Calendar.'); g.gone = true; throw g; }
        var c = callOf(x.j);
        if (!c) throw new Error('The event was made without a Google Meet call.');
        return c;
      });
  }
  function make(token, body, f) { return send(f || root.fetch.bind(root), token, 'POST', API + '?conferenceDataVersion=1&sendUpdates=all', body); }
  // An update keeps the event's call: only its title, invitation, time, and
  // repeats change. It patches the series' own event, so it acts on every
  // session in it; no repeats clears the RRULE.
  function update(token, call, body, f) {
    var b = { summary: body.summary, description: body.description, start: body.start, end: body.end, attendees: body.attendees || [], recurrence: body.recurrence || [] };
    return send(f || root.fetch.bind(root), token, 'PATCH', API + '/' + encodeURIComponent(call.event) + '?conferenceDataVersion=1&sendUpdates=all', b);
  }

  // Canceling the event: Google removes it from guests' calendars and tells them.
  function cancel(token, call, f) {
    f = f || root.fetch.bind(root);
    return f(API + '/' + encodeURIComponent(call.event) + '?sendUpdates=all', { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } })
      .then(function (r) { if (!r.ok && r.status !== 410 && r.status !== 404) throw new Error('Google Calendar said ' + r.status); return true; });
  }
  function whenLine(iso, locale) {
    var d = new Date(iso);
    if (isNaN(d)) return '';
    return d.toLocaleString(locale || undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  }

  var api = { event: event, emails: emails, repeatOf: repeatOf, rrule: rrule, seriesLine: seriesLine, lastLine: lastLine, callOf: callOf, make: make, update: update, cancel: cancel, whenLine: whenLine };
  root.PlanCalendar = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
