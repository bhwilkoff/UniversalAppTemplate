// Pure helpers for live signals (migration 20261003140000): which signal
// shows, how much time is left, whose room comes first, who is on stage,
// and the teacher's saved cards. No DOM and no network, so /live/, /card/,
// and the Meet add-on can all load it. Tested in
// tools/test/signals-lib.test.mjs.
//
// Every clock here is worked out from a stored end time and the reader's
// own "now", so someone who opens the page late sees the same countdown
// as everyone else, whatever their time zone.
(function (root) {
  var MINUTE = 60000;
  // Longer than any session can run (sessions are at most 240 minutes),
  // so a signal the teacher forgot to clear never leaks into next week.
  var STALE_MS = 4 * 60 * MINUTE;
  // How long "come back to the main room" stays up after it is sent, and
  // after the rooms' time runs out, when nobody takes it down.
  var BACK_FOR_MS = 10 * MINUTE;
  // The warning before the rooms' time is up.
  var WARN_S = 120;
  // How often a page reads the signals again when Realtime cannot connect.
  var POLL_MS = 15000;

  function ms(iso) { var t = Date.parse(iso); return isNaN(t) ? null : t; }
  function at(now) { return typeof now === 'number' ? now : now.getTime(); }
  function newestFirst(a, b) { return (ms(b.created_at) || 0) - (ms(a.created_at) || 0); }

  // What is showing now, one signal of each kind at most.
  //   rooms      until the teacher calls everyone back, or ten minutes
  //              after its time runs out
  //   together   for ten minutes, unless the teacher sends people to
  //              their rooms again or takes it down
  //   card, stage, recording, talk   until the teacher clears them or sends a
  //              newer one of the same kind; a timed card also goes a
  //              minute after its time runs out
  // Nothing older than four hours shows.
  var CARD_AFTER_MS = 60 * 1000;
  function state(rows, now) {
    var t = at(now);
    var fresh = (rows || []).filter(function (r) {
      var c = ms(r.created_at);
      // A signal stamped a little in the future only means this device's
      // clock runs behind the database's, so it still counts.
      return c != null && t - c < STALE_MS;
    }).sort(newestFirst);
    function newest(kind, alsoCleared) {
      return fresh.filter(function (r) { return r.kind === kind && (alsoCleared || !r.cleared_at); })[0] || null;
    }
    var out = { rooms: null, together: null, card: newest('card'), stage: newest('stage'), recording: newest('recording'), talk: newest('talk') };
    var lastRooms = newest('rooms', true), lastBack = newest('together', true);
    var roomsNewer = lastRooms && (!lastBack || ms(lastRooms.created_at) >= ms(lastBack.created_at));
    if (roomsNewer && !lastRooms.cleared_at) {
      var end = ms(lastRooms.ends_at);
      if (end == null || t - end < BACK_FOR_MS) out.rooms = lastRooms;
    }
    if (!roomsNewer && lastBack && !lastBack.cleared_at && t - ms(lastBack.created_at) < BACK_FOR_MS) out.together = lastBack;
    // A note to every room shows only while those rooms run, and only one
    // sent after they launched, so last week's never reaches this week's.
    // A note naming a room (group_id) reaches that room alone.
    var since = out.rooms ? ms(out.rooms.created_at) : null;
    var notes = out.rooms ? fresh.filter(function (r) { return r.kind === 'note' && !r.cleared_at && ms(r.created_at) >= since; }) : [];
    out.note = notes.filter(function (r) { return !r.group_id; })[0] || null;
    out.roomNotes = {};
    notes.forEach(function (r) { if (r.group_id && !out.roomNotes[r.group_id]) out.roomNotes[r.group_id] = r; });
    // A timed card goes a minute after its time runs out, so its words
    // ("5 minutes left") never sit beside Time is up for long (found in
    // the loop's live Meet test).
    if (out.card && ms(out.card.ends_at) != null && t - ms(out.card.ends_at) > CARD_AFTER_MS) out.card = null;
    return out;
  }

  // The time left on a countdown. Fine: minutes and seconds, ticking.
  // Coarse (for people who ask for reduced motion): whole minutes, which
  // change at most once a minute.
  function countdown(endsAt, now, coarse) {
    var end = ms(endsAt);
    if (end == null) return null;
    var left = Math.max(0, Math.ceil((end - at(now)) / 1000));
    var text;
    if (!left) text = 'Time is up';
    else if (coarse) text = left <= 60 ? 'Less than a minute left' : 'About ' + Math.ceil(left / 60) + ' minutes left';
    else text = clock(left) + ' left';
    return { left: left, done: !left, warn: left > 0 && left <= WARN_S, text: text };
  }

  function clock(seconds) {
    var s = Math.max(0, Math.round(seconds));
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(r).padStart(2, '0');
  }

  // Where everyone should be, which is the banner that wins at the top of
  // the page: in the rooms (with the clock, if there is one), or back in
  // the main room, because the teacher called everyone back or because
  // the rooms' time is up.
  function where(st, now, coarse) {
    if (st.rooms) {
      var c = countdown(st.rooms.ends_at, now, coarse);
      if (c && c.done) return { kind: 'back', because: 'time', signal: st.rooms };
      return { kind: 'rooms', signal: st.rooms, clock: c, warn: !!(c && c.warn) };
    }
    if (st.together) return { kind: 'back', because: 'called', signal: st.together };
    return null;
  }

  // The one thing a shared screen (/card/, the add-on's main stage) shows
  // large: a card first, then where people should be, then who is on stage.
  function screen(st, now, coarse) {
    if (st.card) return { kind: 'card', signal: st.card, clock: countdown(st.card.ends_at, now, coarse) };
    var w = where(st, now, coarse);
    if (w) return w;
    if (st.stage) return { kind: 'stage', signal: st.stage };
    return null;
  }

  // How long until the page needs drawing again, so a clock ticks once a
  // second only while one is showing.
  function nextTick(st, now, coarse) {
    var t = at(now), soonest = null;
    [st.rooms, st.card].forEach(function (s) {
      var end = s && ms(s.ends_at);
      if (end != null && end > t) soonest = soonest == null ? end : Math.min(soonest, end);
    });
    if (soonest != null) return coarse ? Math.min(15000, Math.max(1000, soonest - t)) : 1000;
    return 30000;
  }

  // The rooms a person sees when everyone goes to their rooms: their own
  // group's first. A student sees only their own; a teacher sees every
  // group, to visit each in turn.
  function roomsFor(groups, meId, teaching) {
    var list = (groups || []).map(function (g) {
      var mine = (g.group_members || []).some(function (m) { return m.user_id === meId; });
      return { id: g.id, name: g.name, prompt: g.prompt || null, url: /^https:\/\//.test(g.meet_url || '') ? g.meet_url : null, mine: mine };
    }).filter(function (r) { return teaching || r.mine; });
    return list.sort(function (a, b) {
      return (b.mine - a.mine) || String(a.name).toLowerCase().localeCompare(String(b.name).toLowerCase());
    });
  }

  // The leader's notes a room's panel shows: one to this room and one to
  // every room, the newest first.
  function notesFor(st, groupId) {
    var mine = groupId && st && st.roomNotes ? st.roomNotes[groupId] || null : null;
    return [mine, st && st.note].filter(Boolean).sort(newestFirst);
  }

  // Whether a learner inside a room sees Back to the main room before the
  // leader calls everyone back (ADDON-DESIGN.md, breakouts rule 11): always,
  // unless the leader unchecked it for this launch. A room from before the
  // choice existed has no answer, and keeps the way back.
  function wayBack(group) { return !(group && group.back_on_own === false); }

  // Where a breakout room's recording stands (ADDON-DESIGN.md, breakouts
  // rule 14), from the room's rows alone: off unless the leader asked at
  // launch; a recording running wins; a Not this time means it never
  // started; pieces that all stopped are recorded; otherwise it is asked and
  // waiting for someone to press Record this room.
  //   group: { id, record_asked }; recordings: room_recordings rows (any
  //   rooms); declined: room_recording_declines rows (any rooms)
  function roomRecording(group, recordings, declined) {
    if (!group || !group.record_asked) return { kind: 'off', by: null, id: null };
    var mine = (recordings || []).filter(function (r) { return r.group_id === group.id; })
      .sort(function (a, b) { return (ms(b.started_at) || 0) - (ms(a.started_at) || 0); });
    var running = mine.filter(function (r) { return !r.stopped_at; })[0];
    if (running) return { kind: 'recording', by: running.created_by || null, id: running.id };
    if ((declined || []).some(function (d) { return d.group_id === group.id; })) return { kind: 'declined', by: null, id: null };
    if (mine.length) return { kind: 'recorded', by: mine[0].created_by || null, id: mine[0].id };
    return { kind: 'asked', by: null, id: null };
  }
  // The line every panel in the room shows while it records, naming who.
  function roomRecordingLine(rs, nameOf, meId) {
    if (!rs || rs.kind !== 'recording') return '';
    if (rs.by && rs.by === meId) return 'You are recording this room, for your leaders and this room.';
    return 'This room is being recorded by ' + (rs.by ? nameOf(rs.by) : 'someone in it') + ', for your leaders and this room.';
  }
  // Each room's state in the leader's running list.
  function roomRecordingStatus(rs, nameOf) {
    if (!rs) return '';
    return { off: '', asked: 'Not recorded', declined: 'Recording declined', recorded: 'Recorded',
      recording: 'Recording' + (rs.by ? ', by ' + nameOf(rs.by) : '') }[rs.kind] || '';
  }

  // Who is on stage: the first person presents, and the rest respond.
  function stageRoles(signal) {
    return ((signal && signal.people) || []).map(function (id, i) { return { id: id, role: i ? 'responding' : 'presenting' }; });
  }

  function list(names) {
    if (names.length < 2) return names.join('');
    if (names.length === 2) return names[0] + ' and ' + names[1];
    return names.slice(0, -1).join(', ') + ', and ' + names[names.length - 1];
  }

  // "Bea is presenting, and Cal and Eve are responding." nameOf turns an
  // id into a name ("You" for the reader).
  function stageText(signal, nameOf) {
    var roles = stageRoles(signal);
    if (!roles.length) return '';
    var lead = nameOf(roles[0].id);
    var rest = roles.slice(1).map(function (r) { var n = nameOf(r.id); return n === 'You' ? 'you' : n; });
    var first = lead + (lead === 'You' ? ' are presenting' : ' is presenting');
    if (!rest.length) return first + '.';
    return first + ', and ' + list(rest) + (rest.length === 1 && rest[0] !== 'you' ? ' is' : ' are') + ' responding.';
  }

  // Who the teacher chose, in order, without blanks or repeats.
  function stagePeople(ids) {
    var out = [];
    (ids || []).forEach(function (id) { if (id && out.indexOf(id) < 0) out.push(id); });
    if (!out.length) return { error: 'Choose who is presenting first.' };
    if (out.length > 3) return { error: 'Three people is the most the stage holds, as many as Meet can pin for everyone.' };
    return { people: out };
  }

  // Minutes typed into a box: empty means no countdown.
  function parseMinutes(text) {
    var s = String(text == null ? '' : text).trim();
    if (!s) return { minutes: null };
    if (!/^\d+$/.test(s)) return { error: 'Minutes are a whole number, like 5.' };
    var n = Number(s);
    if (n < 1 || n > 240) return { error: 'A countdown runs from 1 to 240 minutes.' };
    return { minutes: n };
  }

  // A card's words and its optional countdown.
  function parseCard(body, minutesText) {
    var b = String(body || '').trim().replace(/\s+/g, ' ');
    if (!b) return { error: 'Write the card’s words first.' };
    if (b.length > 200) return { error: 'Keep a card under 200 characters, so it reads from across the room.' };
    var m = parseMinutes(minutesText);
    if (m.error) return m;
    return { body: b, minutes: m.minutes };
  }

  // The end time to store for a countdown of so many minutes.
  function endsAt(minutes, now) {
    return minutes ? new Date(at(now) + minutes * MINUTE).toISOString() : null;
  }

  // Five more minutes: from the current end, or from now if it has passed.
  function extend(ends, minutes, now) {
    var t = at(now), end = ms(ends);
    return new Date(Math.max(end == null ? t : end, t) + minutes * MINUTE).toISOString();
  }

  // Cards a teacher can reuse until they save their own (words by Claude,
  // awaiting Ben's review; the first is Ben's own example).
  var DEFAULT_CARDS = [
    { body: 'You have 5 minutes of worktime left', minutes: 5 },
    { body: 'Take a ten-minute break, and come back when the clock runs out', minutes: 10 }
  ];

  function norm(s) { return String(s || '').trim().replace(/\s+/g, ' ').toLowerCase(); }

  // The saved cards first, oldest first so they keep their places, then
  // any default the teacher has not saved in the same words.
  function presets(saved, defaults) {
    var mine = (saved || []).slice().sort(function (a, b) { return String(a.created_at || '').localeCompare(String(b.created_at || '')); })
      .map(function (p) { return { id: p.id, body: p.body, minutes: p.minutes == null ? null : p.minutes, saved: true }; });
    var seen = mine.map(function (p) { return norm(p.body); });
    var rest = (defaults || DEFAULT_CARDS).filter(function (d) { return seen.indexOf(norm(d.body)) < 0; })
      .map(function (d) { return { id: null, body: d.body, minutes: d.minutes == null ? null : d.minutes, saved: false }; });
    return mine.concat(rest);
  }

  // Whether a card is already saved, so the page offers "Save it" only
  // for new words.
  function isSaved(saved, body) {
    var n = norm(body);
    return (saved || []).some(function (p) { return norm(p.body) === n; });
  }

  function presetLabel(p) { return p.body + (p.minutes ? ' (' + p.minutes + ' min)' : ''); }

  // Which session a page is about, from CohortLib.currentAndNext's answer:
  // the one happening now, or else the next one, or else the latest. The
  // same rule on /live/ and /card/, so both read the same signals.
  function sessionFor(t) {
    if (!t) return null;
    return t.live ? t.next : (t.next || t.current || null);
  }

  // The teacher's own talk share (migration 20261003190000), which the
  // session recorder counts on their computer and shows as a whole
  // percent. The teacher types that percent on /live/ to keep it; the
  // database keeps a share between 0 and 1.
  function parseShare(text) {
    var t = String(text == null ? '' : text).trim().replace(/\s*(%|percent)$/i, '');
    if (!t) return { error: 'Write the percent the recorder showed you, such as 41.' };
    if (!/^\d{1,3}(\.\d+)?$/.test(t)) return { error: 'Write it as a number from 0 to 100, such as 41.' };
    var n = Number(t);
    if (n > 100) return { error: 'A share is at most 100 percent.' };
    return { share: Math.round(n * 10) / 1000 };
  }
  function percent(share) {
    if (share == null || share === '') return null;
    var n = Number(share);
    return isFinite(n) ? Math.round(n * 100) : null;
  }
  // The line the cohort reads on /live/ once the teacher has saved it.
  function shareText(share, teaching) {
    var p = percent(share);
    if (p == null) return '';
    return (teaching ? 'You' : 'Your leader') + ' talked ' + p + ' percent of the time anyone was talking in this session, counted on '
      + (teaching ? 'your' : 'their') + ' own computer from the sound alone, without anyone’s words and without who else spoke.';
  }

  // The teacher's controls (rooms, a card, on stage, recording, and their
  // own talk) as one piece of markup that /live/ and the Meet add-on's
  // panel both mount, so the two never drift apart (H4). It holds no data:
  // assets/signals.js fills it in and wires it up. Copy by Claude,
  // awaiting Ben's review.
  var CONTROLS_HTML = [
    "<div class=\"signal-control\" data-cue=\"rooms\">",
    "  <h3>Rehearsal rooms</h3>",
    "  <div data-sig-rooms-idle>",
    "    <div class=\"inline-form\">",
    "      <label>Minutes in the rehearsal rooms, if you want a clock",
    "        <input type=\"text\" inputmode=\"numeric\" pattern=\"[0-9]*\" maxlength=\"3\" data-sig-rooms-minutes>",
    "      </label>",
    "    </div>",
    "    <div class=\"actions\"><button class=\"ctl\" type=\"button\" data-sig-rooms-send>Send everyone to their rooms</button></div>",
    "    <div class=\"live-confirm\" data-sig-rooms-ask hidden>",
    "      <p data-sig-rooms-ask-text></p>",
    "      <div class=\"actions\"><button class=\"ctl\" type=\"button\" data-sig-rooms-yes>Send them</button><button class=\"ctl\" type=\"button\" data-sig-rooms-no>Not yet</button></div>",
    "    </div>",
    "  </div>",
    "  <div data-sig-rooms-live hidden>",
    "    <p class=\"signal-now\" data-sig-rooms-now></p>",
    "    <div class=\"actions\"><button class=\"ctl\" type=\"button\" data-sig-rooms-back>Call everyone back now</button><button class=\"ctl\" type=\"button\" data-sig-rooms-more>Five more minutes</button></div>",
    "  </div>",
    "  <div data-sig-back-live hidden>",
    "    <p class=\"signal-now\">Everyone sees “Come back to the main room” for ten minutes.</p>",
    "    <div class=\"actions\"><button class=\"ctl\" type=\"button\" data-sig-back-clear>Take it down now</button></div>",
    "  </div>",
    "  <p class=\"small\" role=\"status\" data-sig-rooms-status></p>",
    "</div>",
    "",
    "<div class=\"signal-control\" data-cue=\"card\">",
    "  <h3>A card for everyone</h3>",
    "  <div data-sig-card-live hidden>",
    "    <p class=\"signal-now\" data-sig-card-now></p>",
    "    <div class=\"actions\"><button class=\"ctl\" type=\"button\" data-sig-card-clear>Take the card down</button></div>",
    "  </div>",
    "  <form class=\"inline-form\" data-sig-card-form>",
    "    <label>The card’s words",
    "      <textarea rows=\"2\" maxlength=\"200\" data-sig-card-words></textarea>",
    "    </label>",
    "    <label>Minutes to count down, if any",
    "      <input type=\"text\" inputmode=\"numeric\" pattern=\"[0-9]*\" maxlength=\"3\" data-sig-card-minutes>",
    "    </label>",
    "    <div class=\"actions\"><button class=\"ctl\" type=\"submit\" data-sig-card-show>Show the card</button><button class=\"ctl\" type=\"button\" data-sig-card-save hidden>Save it for next time</button></div>",
    "  </form>",
    "  <p class=\"small signal-presets-label\">Saved cards, to fill in with one press</p>",
    "  <ul class=\"signal-presets\" data-sig-presets></ul>",
    "  <p class=\"small\" role=\"status\" data-sig-card-status></p>",
    "</div>",
    "",
    "<div class=\"signal-control\" data-cue=\"stage\">",
    "  <h3>Presenter and audience</h3>",
    "  <div data-sig-stage-live hidden>",
    "    <p class=\"signal-now\" data-sig-stage-now></p>",
    "    <div class=\"actions\"><button class=\"ctl\" type=\"button\" data-sig-stage-clear>Clear the stage</button></div>",
    "  </div>",
    "  <div class=\"inline-form\">",
    "    <label>Presenter <select data-sig-stage-pick></select></label>",
    "    <label>From the audience <select data-sig-stage-pick></select></label>",
    "    <label>Also from the audience <select data-sig-stage-pick></select></label>",
    "  </div>",
    "  <div class=\"actions\"><button class=\"ctl\" type=\"button\" data-sig-stage-send>Put them on stage</button></div>",
    "  <p class=\"small\">Then pin the same people for everyone in Meet: open the menu on each person’s tile and choose “Pin for everyone.” Meet pins up to three tiles, and only people on a computer see them.</p>",
    "  <p class=\"small\" role=\"status\" data-sig-stage-status></p>",
    "</div>",
    "",
    "<div class=\"signal-control\" data-cue=\"recording\">",
    "  <h3>Recording</h3>",
    "  <p class=\"small\">The recorder opens in its own window, because Meet does not let this panel record. It shows the notice to read aloud, records the Meet tab you choose, and puts the recording in Drive and on the session page.</p>",
    "  <div class=\"actions\"><button class=\"ctl\" type=\"button\" data-sig-rec-open>Open the recorder</button></div>",
    "  <div data-sig-rec-live hidden>",
    "    <p class=\"signal-now\">Everyone sees that you are recording.</p>",
    "    <div class=\"actions\"><button class=\"ctl\" type=\"button\" data-sig-rec-off>Take the recording notice down</button></div>",
    "  </div>",
    "  <p class=\"small\" role=\"status\" data-sig-rec-status></p>",
    "</div>",
    "",
    "<div class=\"signal-control\" data-cue=\"talk\">",
    "  <h3>Your own talk</h3>",
    "  <p class=\"small\">If you turn it on in the recorder, it counts how much you talk compared with everyone else in the call, from the sound alone, never who else talks and never anyone’s words. Say aloud that it is counting, and show everyone here too.</p>",
    "  <div class=\"actions\"><button class=\"ctl\" type=\"button\" data-sig-talk-on>Tell everyone I am counting my talk</button></div>",
    "  <div data-sig-talk-live hidden>",
    "    <p class=\"signal-now\">Everyone sees that you are counting your talk.</p>",
    "    <div class=\"actions\"><button class=\"ctl\" type=\"button\" data-sig-talk-off>It has stopped counting</button></div>",
    "  </div>",
    "  <div data-sig-share-wrap hidden>",
    "    <p class=\"small\">When the session ends, the recorder shows you your share. It is yours: keep it to yourself, or save it here, where the cohort can read it on this page.</p>",
    "    <form class=\"inline-form\" data-sig-share-form>",
    "      <label>The percent the recorder showed",
    "        <input type=\"text\" inputmode=\"decimal\" maxlength=\"12\" data-sig-share>",
    "      </label>",
    "      <div class=\"actions\"><button class=\"ctl\" type=\"submit\">Save it for this session</button></div>",
    "    </form>",
    "    <div data-sig-share-saved hidden>",
    "      <p class=\"signal-now\" data-sig-share-now></p>",
    "      <div class=\"actions\"><button class=\"ctl\" type=\"button\" data-sig-share-remove>Take it back</button></div>",
    "    </div>",
    "  </div>",
    "  <p class=\"small\" role=\"status\" data-sig-talk-status></p>",
    "</div>"
  ].join('\n');
  // Each button is a PanelControls control: an icon and its words, in the
  // panel's weights (ADDON-DESIGN.md, "Controls in the panel").
  var PCL = root.PanelControls || (typeof require === 'function' ? require('./panel-controls.js') : null);
  if (PCL) CONTROLS_HTML = CONTROLS_HTML.replace(/<button class="ctl" type="(\w+)"([^>]*)>([^<]+)<\/button>/g, function (m, type, at, label) {
    return PCL.html({ label: label, variant: 'outline', type: type, attrs: at.trim() });
  });
  function controlsHtml() { return CONTROLS_HTML; }

  var lib = {
    STALE_MS: STALE_MS, BACK_FOR_MS: BACK_FOR_MS, WARN_S: WARN_S, POLL_MS: POLL_MS, DEFAULT_CARDS: DEFAULT_CARDS,
    state: state, countdown: countdown, clock: clock, where: where, screen: screen, nextTick: nextTick,
    roomsFor: roomsFor, notesFor: notesFor, wayBack: wayBack, roomRecording: roomRecording, roomRecordingLine: roomRecordingLine, roomRecordingStatus: roomRecordingStatus, stageRoles: stageRoles, stageText: stageText, stagePeople: stagePeople, list: list,
    parseMinutes: parseMinutes, parseCard: parseCard, endsAt: endsAt, extend: extend,
    presets: presets, isSaved: isSaved, presetLabel: presetLabel, sessionFor: sessionFor,
    parseShare: parseShare, percent: percent, shareText: shareText, controlsHtml: controlsHtml
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.SignalsLib = lib;
})(typeof globalThis !== 'undefined' ? globalThis : this);
