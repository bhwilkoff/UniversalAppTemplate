// What a breakout room sends up and what its leader sends back, in words, for
// a cohort's rooms and an open room's alike (ADDON-DESIGN.md, "What travels
// between the rooms and the main call (B2 to B4, December 9, 2026)"). Ben,
// December 5, 2026: "Rooms should be able to send as many messages back as
// they want. The session question should be answered in the way that it has
// been asked." The panels draw what this returns; the database
// (room_posts, migration 20261209020000) and the relay (room-logic.js,
// roomsAnswer, roomsSay, roomsReply) hold the same limits.
//
// A post: { kind: 'answer' | 'say' | 'reply' | 'help', room, by (a name or
// null), at (ms), body, question }.
(function (root) {
  var LIMITS = { say: 200, answer: 400, thread: 50 };
  var ICONS = { answer: 'check-circle', say: 'chat-circle-text', reply: 'paper-plane-right', help: 'hand-waving' };
  var URL_RE = /https:\/\/[^\s<>"]{1,2000}/;

  function squash(t) { return String(t == null ? '' : t).replace(/\s+/g, ' ').trim(); }
  function when(t) { return typeof t === 'number' ? t : Date.parse(t) || 0; }

  function ago(at, now) {
    var m = Math.floor(Math.max(0, now - at) / 60000);
    return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : Math.floor(m / 60) + ' h ago';
  }
  // The first website in the words, without the sentence's last stop.
  function site(text) {
    var m = URL_RE.exec(String(text || ''));
    if (!m) return null;
    var url = m[0].replace(/[.,;:!?)\]]+$/, '');
    var host;
    try { host = new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return null; }
    return { url: url, host: host };
  }
  // The words with the website taken out, since the card shows it.
  function words(text) {
    var s = site(text), t = String(text || '');
    if (s) { var at = t.indexOf(s.url); t = t.slice(0, at) + t.slice(at + s.url.length).replace(/^[.,;:!?)\]]+/, ''); }
    return squash(t);
  }

  // Each post as a row, newest first: the kind's icon, the room's name, who
  // sent it, how long ago, the question it answers, the words, a website as a
  // card, and its one action (an answer's is Show on the stage, a message's
  // Reply; a reply and a help request carry their own).
  function rows(posts, now) {
    return (posts || []).filter(Boolean).slice().sort(function (a, b) { return when(b.at) - when(a.at); }).map(function (p) {
      var help = p.kind === 'help';
      return {
        kind: p.kind, icon: ICONS[p.kind] || 'chat-circle-text', title: p.room || 'A room',
        who: p.by || 'Someone in ' + (p.room || 'the room'), ago: ago(when(p.at), now),
        question: p.kind === 'answer' && p.question ? squash(p.question) : null,
        words: help ? 'Asks you to come' : words(p.body), site: help ? null : site(p.body),
        action: p.kind === 'answer' ? 'stage' : p.kind === 'say' ? 'reply' : null, at: when(p.at), id: p.id || null
      };
    });
  }

  // Messages from the room since the leader last read its thread.
  function unread(posts, seenAt) {
    var s = Number(seenAt) || 0;
    return (posts || []).filter(function (p) { return p && p.kind === 'say' && when(p.at) > s; }).length;
  }
  function unreadWords(n) { return n > 0 ? n + ' new' : ''; }

  // In the room: the leader's latest message stays on the card, and earlier
  // ones fold into Earlier messages. thread: [{ from, name, body, at }].
  function leaderCard(thread, fallback) {
    var mine = (thread || []).filter(function (m) { return m && m.from === 'leader'; }).sort(function (a, b) { return when(b.at) - when(a.at); })
      .map(function (m) { return { from: 'From ' + (m.name || fallback || 'your leader'), body: m.body, at: when(m.at) }; });
    return mine.length ? { latest: mine[0], earlier: mine.slice(1) } : null;
  }
  // The room card's messages: the leader's latest on the card, and the rest
  // of the thread, both ways, newest first, under Earlier messages.
  function roomMessages(thread, fallback) {
    var all = (thread || []).filter(Boolean).slice().sort(function (a, b) { return when(b.at) - when(a.at); });
    var latest = null;
    all.some(function (m) { if (m.from === 'leader') { latest = m; return true; } return false; });
    function out(m) {
      var lead = m.from === 'leader';
      return { from: lead ? 'From ' + (m.name || fallback || 'your leader') : m.name || 'Someone in your room', body: m.body, at: when(m.at), icon: lead ? ICONS.reply : ICONS.say };
    }
    return { latest: latest ? out(latest) : null, earlier: all.filter(function (m) { return m !== latest; }).map(out) };
  }
  function clock(at, locale) {
    try { return new Date(at).toLocaleTimeString(locale || [], { hour: 'numeric', minute: '2-digit' }); } catch (e) { return ''; }
  }
  // An open room's answer (room-logic.js cleanAnswer) as the row the main
  // call's answer form reads (live_answers: choice, body, value), and back.
  var LIST = { multi: 'picks', rank: 'order', dot: 'dots', mark: 'marks', sort: 'sorted', weigh: 'weighed', spend: 'spent', tie: 'tied' };
  function toRow(kind, a) {
    if (!a) return null;
    if (kind === 'choice' || kind === 'scale') return { choice: a.choice, body: null, value: null };
    if (LIST[kind]) return { choice: null, body: null, value: a[LIST[kind]] };
    return { choice: null, body: a.body, value: null };
  }
  function toRelay(kind, row) {
    var out = {};
    if (kind === 'choice' || kind === 'scale') out.choice = row.choice;
    else if (LIST[kind]) out[LIST[kind]] = row.value;
    else out.body = row.body;
    return out;
  }
  // What the room itself sent, oldest first, so the room sees its own side.
  function sent(thread) { return (thread || []).filter(function (m) { return m && m.from === 'room'; }); }

  function message(text) {
    var t = squash(text);
    if (!t) return { error: 'Write the message first.' };
    if (t.length > LIMITS.say) return { error: 'At most 200 characters.' };
    return { body: t };
  }
  function answerWords(text) {
    var t = String(text == null ? '' : text).replace(/[ \t]+/g, ' ').trim();
    if (!t) return { error: 'Write your room’s answer first.' };
    if (t.length > LIMITS.answer) return { error: 'At most 400 characters.' };
    return { body: t };
  }
  function full(posts) { return (posts || []).filter(function (p) { return p && (p.kind === 'say' || p.kind === 'reply'); }).length >= LIMITS.thread; }

  // A cohort room's room_posts rows. o: { room, nameOf(id) -> name or null,
  // question (the prompt the room answers), questionOf(checkId) -> the prompt
  // of the question an answer answers, textOf(row) -> the answer's words }.
  function fromCohort(list, o) {
    o = o || {};
    return (list || []).map(function (r) {
      var answer = r.kind === 'answer';
      return {
        id: r.id, kind: r.kind, room: o.room, by: r.user_id && o.nameOf ? o.nameOf(r.user_id) || null : null,
        at: when(answer ? r.updated_at || r.created_at : r.created_at),
        body: answer && r.check_id && o.textOf ? o.textOf(r) || '' : r.body || '',
        question: answer && r.check_id ? (o.questionOf ? o.questionOf(r.check_id) : o.question) || null : null
      };
    });
  }
  // An open room's thread and answer (room-logic.js breakoutView or hostRooms
  // and publicBreakout). r: { name, answer, answerBy }; q: the question asked
  // of the room, or null; o.textOf(q, a) -> an answer's words.
  function fromRelay(r, thread, q, o) {
    o = o || {};
    var out = (thread || []).map(function (m, i) { return { id: 'm' + i, kind: m.from === 'leader' ? 'reply' : 'say', room: r.name, by: m.name || null, at: m.at, body: m.body }; });
    var a = r.answer;
    if (a) out.push({ id: 'answer', kind: 'answer', room: r.name, by: r.answerBy || null, at: a.at, body: a.body != null ? a.body : o.textOf && q ? o.textOf(q, a.a) || '' : '', question: q && q.prompt ? q.prompt : null });
    return out;
  }

  var lib = { LIMITS: LIMITS, ICONS: ICONS, ago: ago, site: site, words: words, rows: rows, unread: unread, unreadWords: unreadWords,
    leaderCard: leaderCard, roomMessages: roomMessages, clock: clock, toRow: toRow, toRelay: toRelay, sent: sent, message: message, answerWords: answerWords, full: full, fromCohort: fromCohort, fromRelay: fromRelay };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.RoomPostsLib = lib;
})(typeof globalThis !== 'undefined' ? globalThis : this);
