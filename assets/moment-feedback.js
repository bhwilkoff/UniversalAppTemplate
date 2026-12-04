// Feedback on a learner's moment, drawn wherever the moment is: the
// Recording's timeline (session-replay.js) and After's moments (session.js).
// One store per page, so a note written in one view is in the other.
// Rules in assets/moment-feedback-lib.js and SESSION-DESIGN.md.
(function () {
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function paras(node, text) { String(text || '').split(/\n{2,}/).forEach(function (p) { node.appendChild(el('p', null, p)); }); return node; }

  // o: { db, cohort, session, me, leading }
  function store(o) {
    var ML = window.MomentFeedbackLib, db = o.db;
    var S = { notes: [], replies: true, fns: [] };
    S.on = function (fn) { S.fns.push(fn); };
    function emit() { S.fns.forEach(function (fn) { fn(); }); }
    S.ready = db.from('moment_feedback').select('*').eq('session_id', o.session.id).then(function (r) {
      if (r.error) throw r.error;
      var notes = r.data || [], ids = notes.map(function (n) { return n.id; });
      if (!ids.length) { S.notes = []; return; }
      return db.from('moment_feedback_replies').select('*').in('feedback_id', ids).then(function (q) {
        // Before the replies table exists, notes still show, without Reply.
        if (q.error) S.replies = false;
        S.notes = ML.seen(ML.withReplies(notes, q.error ? [] : q.data), o.me.id, o.leading);
      });
    });
    S.add = function (row) {
      return db.from('moment_feedback').insert(row).select('*').single().then(function (r) {
        if (r.error) return r.error.message;
        r.data.reply = null; S.notes.push(r.data); emit(); return null;
      });
    };
    S.remove = function (id) {
      return db.from('moment_feedback').delete().eq('id', id).then(function (r) {
        if (r.error) return r.error.message;
        S.notes = S.notes.filter(function (n) { return n.id !== id; }); emit(); return null;
      });
    };
    S.share = function (ids) {
      return db.from('moment_feedback').update({ shared_at: new Date().toISOString() }).in('id', ids).select('*').then(function (r) {
        if (r.error) return r.error.message;
        (r.data || []).forEach(function (x) { S.notes = S.notes.map(function (n) { if (n.id !== x.id) return n; x.reply = n.reply; return x; }); });
        emit(); return null;
      });
    };
    S.reply = function (id, body) {
      return db.from('moment_feedback_replies').insert({ feedback_id: id, body: body.trim() }).select('feedback_id, body, created_at').single().then(function (r) {
        if (r.error) return r.error.message;
        S.notes.forEach(function (n) { if (n.id === id) n.reply = r.data; });
        emit(); return null;
      });
    };
    // The note's author opened the reply: it no longer waits on their home.
    S.read = function (n) {
      if (n.reply.reading) return;
      n.reply.reading = true;
      db.rpc('read_moment_reply', { f: n.id }).then(function (r) { if (!r.error) n.reply.read_at = new Date().toISOString(); n.reply.reading = false; });
    };
    return S;
  }

  // One note, its reply, and for its learner the one Reply.
  // o: { store, me, leading, names, at(note) -> node or null }
  function note(n, o) {
    var U = window.UI, ML = window.MomentFeedbackLib;
    var box = el('div', 'moment-note');
    box.id = 'note-' + n.id;
    var head = el('p', 'moment-note-head');
    if (o.leading) {
      if (n.author_id !== o.me.id) head.appendChild(el('strong', null, o.names[n.author_id] || 'A leader'));
      head.appendChild(U.status('feedback', ML.state(n)));
    } else {
      head.appendChild(el('strong', null, o.names[n.author_id] || 'Your leader'));
    }
    var at = o.at ? o.at(n) : null;
    if (at) { head.appendChild(document.createTextNode(' ')); head.appendChild(at); }
    box.appendChild(head);
    if (n.outcome) box.appendChild(el('p', 'small', '#' + n.outcome));
    box.appendChild(paras(el('div', 'moment-note-body'), n.body));
    if (o.leading && !n.shared_at) box.appendChild(U.button('Remove', 'link-button', function () { o.store.remove(n.id); }));
    if (n.reply) {
      var rep = el('div', 'moment-reply');
      rep.appendChild(el('p', 'moment-note-head', o.leading ? (o.names[n.learner_id] || 'Their') + '’s reply' : 'Your reply'));
      paras(rep, n.reply.body);
      box.appendChild(rep);
      if (o.store.read && ML.unread(n, o.me.id)) o.store.read(n);
    } else if (!o.leading && o.store.replies && ML.canReply(n, o.me.id)) {
      var open = U.button('Reply', 'btn-secondary small', function () { open.hidden = true; box.appendChild(replyForm(n, o, function () { open.hidden = false; })); });
      box.appendChild(open);
    }
    return box;
  }

  function replyForm(n, o, cancelled) {
    var U = window.UI, ML = window.MomentFeedbackLib;
    var f = el('form', 'cohort-form moment-reply-form');
    var lab = el('label', null, 'Your reply ');
    var hint = el('span', 'hint'); hint.appendChild(U.visibility('teachers'));
    hint.appendChild(document.createTextNode(' You can reply once, and it stays as you send it.'));
    lab.appendChild(hint);
    var area = el('textarea'); area.rows = 3; area.maxLength = ML.REPLY_MAX;
    lab.appendChild(area); f.appendChild(lab);
    var said = el('span', 'ui-inline-status'); said.setAttribute('role', 'status');
    var acts = el('div', 'actions');
    var send = el('button', 'btn-primary small', 'Send reply'); send.type = 'submit';
    acts.appendChild(send);
    acts.appendChild(U.button('Cancel', 'btn-secondary small', function () { f.remove(); cancelled(); }));
    acts.appendChild(said); f.appendChild(acts);
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var wrong = ML.replyProblem(area.value);
      if (wrong) return U.say(said, wrong, 'problem');
      U.say(said, 'Sending');
      o.store.reply(n.id, area.value).then(function (err) { if (err) U.say(said, 'Not sent: ' + err, 'problem'); });
    });
    setTimeout(function () { area.focus(); });
    return f;
  }

  // A leader writes one note, kept as a draft until shared.
  // o: { store, cohort, session, learner, name, moment, at_s, label, outcomes, after }
  function write(o) {
    var U = window.UI, ML = window.MomentFeedbackLib;
    var old = document.querySelector('.moment-write'); if (old) old.remove();
    var f = el('form', 'cohort-form replay-feedback-form moment-write');
    f.appendChild(el('p', 'small', 'Feedback for ' + (o.name || 'Someone') + (o.label ? ' ' + o.label : '')));
    var vis = el('p', 'ui-meta-line'); vis.appendChild(U.visibility('them', 'Once shared')); f.appendChild(vis);
    var area = el('textarea'); area.rows = 3; area.maxLength = 4000; area.setAttribute('aria-label', 'Feedback');
    f.appendChild(area);
    var pick = null;
    if (o.outcomes && o.outcomes.length) {
      var lab = el('label', null, 'What it practices ');
      pick = el('select');
      pick.appendChild(new Option('None in particular', ''));
      o.outcomes.forEach(function (x) { pick.appendChild(new Option('#' + x.name, x.name)); });
      lab.appendChild(pick); f.appendChild(lab);
    }
    var said = el('span', 'ui-inline-status'); said.setAttribute('role', 'status');
    var acts = el('div', 'actions');
    var save = el('button', 'btn-primary small', 'Keep as a draft'); save.type = 'submit';
    acts.appendChild(save);
    acts.appendChild(U.button('Cancel', 'btn-secondary small', function () { f.remove(); }));
    acts.appendChild(said); f.appendChild(acts);
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var wrong = ML.noteProblem(area.value);
      if (wrong) return U.say(said, wrong, 'problem');
      var row = ML.row({ cohort: o.cohort.id, session: o.session.id, learner: o.learner, moment: o.moment, at_s: o.at_s, body: area.value, outcome: pick && pick.value ? pick.value : null });
      if (!row) return U.say(said, 'Choose a moment first', 'problem');
      U.say(said, 'Saving');
      o.store.add(row).then(function (err) { if (err) U.say(said, 'Not saved: ' + err, 'problem'); else f.remove(); });
    });
    o.after.after(f);
    area.focus();
  }

  // A leader's notes in this session, each learner's own, and Share.
  // o: { store, me, names, about(note) -> text or null, at(note) -> node or
  // null, compact: where the notes already sit beside their moments, only Share }
  function drafts(mount, o) {
    var U = window.UI, S = o.store;
    mount.replaceChildren();
    var mine = S.notes.slice().sort(function (a, b) { return (a.at_s == null ? Infinity : a.at_s) - (b.at_s == null ? Infinity : b.at_s) || String(a.created_at).localeCompare(String(b.created_at)); });
    var waiting = mine.filter(function (n) { return !n.shared_at; });
    mount.hidden = o.compact ? !waiting.length : !mine.length;
    if (mount.hidden) return;
    mount.appendChild(el('h3', null, o.compact ? 'Drafts' : 'Feedback'));
    var vis = el('p', 'ui-meta-line'); vis.appendChild(U.visibility('them', 'Each note, once shared')); mount.appendChild(vis);
    if (o.compact) {
      var who = {};
      waiting.forEach(function (n) { who[o.names[n.learner_id] || 'Someone'] = true; });
      mount.appendChild(el('p', null, Object.keys(who).sort().join(', ')));
    }
    var ul = el('ul', 'replay-draft-list');
    mine.forEach(function (n) {
      var li = el('li');
      var who = el('p', 'moment-draft-who');
      who.appendChild(el('strong', null, o.names[n.learner_id] || 'Someone'));
      var about = o.about ? o.about(n) : null;
      if (about) who.appendChild(document.createTextNode(', ' + about));
      li.appendChild(who);
      li.appendChild(note(n, { store: S, me: o.me, leading: true, names: o.names, at: o.at }));
      ul.appendChild(li);
    });
    if (!o.compact) mount.appendChild(ul);
    if (!waiting.length) return;
    var said = el('span', 'ui-inline-status'); said.setAttribute('role', 'status');
    var acts = el('div', 'actions');
    acts.appendChild(U.button(waiting.length === 1 ? 'Share this feedback' : 'Share all ' + waiting.length, 'btn-primary', function () {
      var people = {};
      waiting.forEach(function (n) { people[n.learner_id] = true; });
      var k = Object.keys(people).length;
      U.confirm({ title: 'Share ' + (waiting.length === 1 ? 'this feedback' : 'these ' + waiting.length + ' notes') + '?', body: 'Each learner gets only their own, beside the moment and in their private repository. It cannot be taken back.', action: 'Share with ' + (k === 1 ? 'one learner' : k + ' learners') }).then(function (yes) {
        if (!yes) return;
        U.say(said, 'Sharing');
        S.share(waiting.map(function (n) { return n.id; })).then(function (err) { if (err) U.say(said, 'Not shared: ' + err, 'problem'); });
      });
    }));
    acts.appendChild(said);
    mount.appendChild(acts);
  }

  window.MomentFeedback = { store: store, note: note, write: write, drafts: drafts };
})();
