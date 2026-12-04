// Feedback a leader writes on one learner's moment (SESSION-DESIGN.md,
// "Feedback on a moment"; migrations 20261112010000, 20261204030000, and
// 20261204040000).
// A moment is one of the learner's own answers, a build they showed, a
// model they saved, one of their own workbook answers (never a room's), or a
// second of the recording. A note is a leader's
// words, never a score; the learner may reply once. Nothing here counts
// notes or compares people. No page, no network. Tested in
// tools/test/moment-feedback-lib.test.mjs.
(function (root) {
  var KINDS = ['answer', 'shown', 'model', 'workbook'];
  var PATTERN = /^(answer|shown|model|workbook):[A-Za-z0-9-]{1,140}$/;
  var REPLY_MAX = 1000, NOTE_MAX = 4000;

  function key(kind, ref) {
    var k = kind + ':' + String(ref == null ? '' : ref);
    return PATTERN.test(k) ? k : null;
  }
  function parse(k) {
    if (!PATTERN.test(k || '')) return null;
    var i = k.indexOf(':');
    return { kind: k.slice(0, i), ref: k.slice(i + 1) };
  }
  function ms(x) { var t = Date.parse(x); return isFinite(t) ? t : 0; }

  // A workbook answer as words: what they wrote, the choices they picked, or
  // a table's filled cells. Image lines in a question are left out.
  function question(text) {
    return String(text || '').split('\n').filter(function (l) { return !/^!\[\]\([^)]*\)$/.test(l.trim()); }).join('\n').trim();
  }
  function workbookText(block, value) {
    var v = value || {};
    if (!block) return typeof v.text === 'string' ? v.text : '';
    if (block.type === 'choice') return (v.picks || []).map(function (i) { return (block.choices || [])[i]; }).filter(Boolean).join(', ');
    if (block.type === 'table') return (v.cells || []).map(function (r) { return (r || []).filter(function (c) { return c && String(c).trim(); }).join(' / '); }).filter(Boolean).join('; ');
    return typeof v.text === 'string' ? v.text : '';
  }

  // One learner's moments in a session, in the order they happened.
  // o: { learner, checks, answers, queue, copies, workbooks (individual, with
  // blocks), workbookAnswers, answerText(check, answer) }
  function moments(o) {
    var who = o.learner, out = [], checkOf = {};
    var answerText = o.answerText || function (k, a) { return a.body || ''; };
    (o.checks || []).forEach(function (k) { checkOf[k.id] = k; });
    (o.answers || []).forEach(function (a) {
      var k = checkOf[a.check_id];
      if (!k || a.user_id !== who) return;
      var id = key('answer', k.id);
      if (id) out.push({ key: id, kind: 'answer', title: k.prompt || '', text: answerText(k, a) || '', at: a.created_at });
    });
    (o.queue || []).forEach(function (q) {
      if (q.user_id !== who || !q.shown_at) return;
      var id = key('shown', q.id);
      if (id) out.push({ key: id, kind: 'shown', title: q.note || '', url: q.url || null, at: q.shown_at });
    });
    var books = {};
    (o.workbooks || []).forEach(function (w) { if (w.kind !== 'group') books[w.id] = w; });
    (o.workbookAnswers || []).forEach(function (a) {
      var w = books[a.workbook_id];
      if (!w || !a.user_id || a.user_id !== who || !a.id) return;
      var block = (w.blocks || []).filter(function (b) { return b.key === a.block; })[0] || null;
      var text = workbookText(block, a.value);
      var id = key('workbook', a.id);
      if (id && text.trim()) out.push({ key: id, kind: 'workbook', title: question(block && block.text), book: w.title || '', text: text, at: a.updated_at });
    });
    (o.copies || []).forEach(function (c) {
      if (c.user_id !== who) return;
      var id = key('model', c.slug);
      if (id) out.push({ key: id, kind: 'model', title: c.slug, slug: c.slug, v: c.v, at: c.updated_at });
    });
    return out.sort(function (a, b) { return ms(a.at) - ms(b.at); });
  }

  // Notes with their replies (replies are keyed by feedback_id).
  function withReplies(notes, replies) {
    var by = {};
    (replies || []).forEach(function (r) { by[r.feedback_id] = r; });
    return (notes || []).map(function (n) {
      var x = {}; Object.keys(n).forEach(function (k) { x[k] = n[k]; });
      x.reply = by[n.id] || null;
      return x;
    });
  }

  // Each moment with the notes on it, oldest first, and the notes on no
  // moment shown here (a second of the recording, or a moment since gone).
  function attach(list, notes, learner) {
    var mine = (notes || []).filter(function (n) { return !learner || n.learner_id === learner; })
      .sort(function (a, b) { return ms(a.created_at) - ms(b.created_at); });
    var at = {};
    var out = (list || []).map(function (m) { var x = { notes: [] }; Object.keys(m).forEach(function (k) { x[k] = m[k]; }); at[m.key] = x; return x; });
    var loose = [];
    mine.forEach(function (n) { if (n.moment && at[n.moment]) at[n.moment].notes.push(n); else loose.push(n); });
    loose.sort(function (a, b) { return (a.at_s == null ? Infinity : a.at_s) - (b.at_s == null ? Infinity : b.at_s); });
    return { moments: out, loose: loose };
  }

  // What a reader may see: a leader every note in the cohort; a learner
  // only their own, once shared. The database holds the same line.
  function seen(notes, me, leading) {
    return (notes || []).filter(function (n) { return leading || (n.learner_id === me && !!n.shared_at); });
  }

  function canReply(note, me) {
    return !!(note && me && note.learner_id === me && note.shared_at && !note.reply);
  }
  function replyProblem(text) {
    var t = String(text || '').trim();
    if (!t) return 'Write your reply';
    if (t.length > REPLY_MAX) return 'Reply must be 1,000 characters or fewer';
    return null;
  }
  function noteProblem(text) {
    var t = String(text || '').trim();
    if (!t) return 'Write your feedback';
    if (t.length > NOTE_MAX) return 'Feedback must be 4,000 characters or fewer';
    return null;
  }

  // The row a leader writes, from a moment, a second, or both.
  function row(o) {
    var r = { cohort_id: o.cohort, session_id: o.session, learner_id: o.learner, body: String(o.body || '').trim(), outcome: o.outcome || null };
    var m = o.moment ? (PATTERN.test(o.moment) ? o.moment : null) : null;
    if (o.moment && !m) return null;
    if (m) r.moment = m;
    if (o.at_s != null && isFinite(o.at_s) && o.at_s >= 0) r.at_s = Math.round(o.at_s);
    if (!r.moment && r.at_s == null) return null;
    return r;
  }

  // A note's state for its leader: Draft, Shared, In their repository.
  function state(n) { return n.delivered_at ? 'sent' : n.shared_at ? 'shared' : 'draft'; }

  // What a note is on, in a few words, for the learner (you) or a leader.
  // prompts: { checkId: question }. A second alone says nothing here.
  function about(n, prompts, you) {
    var m = parse(n && n.moment);
    if (!m) return null;
    var whose = you ? 'your' : 'their';
    if (m.kind === 'answer' || m.kind === 'workbook') {
      var q = prompts && prompts[m.ref];
      var what = m.kind === 'workbook' ? ' workbook answer' : ' answer';
      return q ? 'on ' + whose + what + ' to “' + cut(question(q), 60) + '”' : 'on ' + whose + what;
    }
    if (m.kind === 'shown') return 'on the build ' + (you ? 'you' : 'they') + ' showed';
    return 'on ' + whose + ' saved model';
  }
  // A reply the note's author has not opened yet (read_at is null only once
  // the database has the column; before it, nothing waits).
  function unread(n, me) {
    return !!(n && me && n.author_id === me && n.reply && n.reply.read_at === null);
  }
  // A reply waiting for its leader, as a row on their home: who, on what,
  // where, and the note on After (my_unread_replies, migration 20261204040000).
  // name(number, cohort) is CohortLib.sessionName.
  function waitingRow(r, name) {
    var m = parse(r && r.moment), prompts = {};
    if (m && r.question) prompts[m.ref] = r.question;
    var on = about({ moment: r.moment }, prompts, false);
    var where = name && r.session_number != null ? name(r.session_number, { schedule: r.schedule }) : null;
    var meta = [on ? on.charAt(0).toUpperCase() + on.slice(1) : null, where].filter(Boolean).join(', ');
    return {
      title: (r.learner_name || 'Someone') + ' replied to your feedback',
      meta: meta || null,
      href: '/session/?c=' + encodeURIComponent(r.slug) + '&s=' + Number(r.session_number) + '&t=after&note=' + encodeURIComponent(r.feedback_id)
    };
  }
  function cut(text, max) {
    var t = String(text || '').replace(/\s+/g, ' ').trim();
    return t.length > max ? t.slice(0, max - 1).trimEnd() + '…' : t;
  }

  var api = { KINDS: KINDS, PATTERN: PATTERN, REPLY_MAX: REPLY_MAX, key: key, workbookText: workbookText, question: question, unread: unread, waitingRow: waitingRow, parse: parse, moments: moments, withReplies: withReplies, attach: attach, seen: seen, canReply: canReply, replyProblem: replyProblem, noteProblem: noteProblem, row: row, state: state, about: about };
  root.MomentFeedbackLib = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
