// One run's record, as the host's panel sees the room (ADDON-DESIGN.md, Open
// rooms, rule 16; PLAN-DESIGN.md, The file). Ben, December 4, 2026: "a record
// within the single .humanshaped file for each time that the session has been
// run." The panel folds what the room shows it into one compact record, and
// SessionRuns.write puts it into the file's `runs`.
//
// What a record holds: when it ran, the parts as they were run, each question
// with its answers as the room showed them (counts and words, with no names),
// the ideas proposed with their writer's name and their votes, the breakout
// rooms with who was in each and what each marked, calls for help, work
// offered, and who was here by the name they typed, as minute ranges. Never
// audio, words spoken, or talk time.
//
//   RunRecord.start({ id?, title, at }) -> a record (plain JSON, the one written)
//   RunRecord.observe(rec, { room, words, works, rooms, part }, now)
//   RunRecord.out(rec) -> the record to write, under LIMIT bytes
//   RunRecord.keeper({ write(run, { keep }) -> Promise, every? }) -> { tick, finish, on, set }
//   RunRecord.summary(run, now?) / RunRecord.pastRuns(runs, now?) -> what the plan editor lists:
//     its state (ended, running, or unfinished: no end saved) and what was asked
//   RunRecord.nearLimit(kept) -> true from NEAR of Drive's KEEP_MAX kept revisions
//   RunRecord.target({ drive, runs, token, file, onChange }) -> { file, kept, error, write, count, copy }
(function (root) {
  var LIMIT = 100000, EVERY = 60000, KEEP_MAX = 200, NEAR = 180;
  var MIN = 60000;

  function iso(t) { return new Date(t).toISOString(); }
  function when(t) { return typeof t === 'number' ? t : Date.parse(t) || 0; }
  function clip(s, n) { s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
  function r3(v) { return Math.round(v * 1000) / 1000; }
  function minute(rec, now) { return Math.max(0, Math.floor((now - when(rec.startedAt)) / MIN)); }

  function start(o) {
    var at = o.at || Date.now();
    return {
      id: o.id || 'run-' + at.toString(36) + '-' + Math.random().toString(36).slice(2, 6),
      v: 1, title: clip(o.title, 120), startedAt: iso(at),
      names: [], here: [], parts: [], asks: [], boards: [], rooms: [], works: [], workbooks: []
    };
  }

  // A typed name, stored once; its index everywhere else. No name, no entry.
  function who(rec, name) {
    var n = clip(name, 60);
    if (!n) return -1;
    var i = rec.names.indexOf(n);
    if (i < 0) { rec.names.push(n); rec.here.push([]); i = rec.names.length - 1; }
    return i;
  }
  function present(rec, i, m) {
    var list = rec.here[i], last = list[list.length - 1];
    if (last && m >= last[0] && m <= last[1]) return;
    if (last && m === last[1] + 1) last[1] = m;
    else list.push([m, m]);
  }

  function ask(rec, q, room, words, m) {
    var a = rec.asks.filter(function (x) { return x.id === q.id; })[0];
    if (!a) {
      a = { id: q.id, m: m, kind: q.kind, prompt: clip(q.prompt, 500) };
      if (q.round === 2 && q.of) { a.round = 2; a.of = q.of; }
      if (Array.isArray(q.choices)) a.choices = q.choices.map(function (c) { return clip(c, 120); });
      if (q.points) a.points = q.points;
      rec.asks.push(a);
    }
    var s = room.summary || {};
    a.total = s.total || 0;
    if (s.counts) a.counts = s.counts.slice();
    if (s.places) a.places = s.places.slice();
    if (s.piles) a.piles = s.piles.map(function (r) { return r.slice(); });
    if (s.weights) a.weights = s.weights.map(function (r) { return r.slice(); });
    if (s.stones) a.stones = s.stones.map(function (r) { return r.slice(); });
    if (s.ties) a.ties = s.ties.map(function (t) { return t.slice(); });
    if (s.words) a.words = s.words.map(function (w) { return [w.word, w.count]; });
    var w = words && words.id === q.id ? words : null;
    if (w && q.kind === 'short' && Array.isArray(w.words)) a.answers = w.words.map(function (x) { return clip(x, 1000); });
    var dots = (w && w.dots) || s.dots;
    if (dots) a.dots = dots.map(function (d) { return [r3(d.x), r3(d.y)]; });
    var marks = (w && w.marks) || s.marks;
    if (marks) a.marks = marks.map(function (k) { return k.pts.map(function (p) { return [r3(p[0]), r3(p[1])]; }); });
  }

  function board(rec, room, m) {
    if (!room.board) return;
    var b = rec.boards[rec.boards.length - 1];
    if (!b || b.prompt !== clip(room.board, 500)) { b = { m: m, prompt: clip(room.board, 500), ideas: [] }; rec.boards.push(b); }
    var notes = room.notes || [];
    // A board cleared mid-part keeps what it had; only new ideas replace it.
    if (!notes.length) return;
    b.ideas = notes.map(function (n) {
      var by = who(rec, n.name);
      var x = { text: clip(n.text, 280), votes: (n.votes || []).length };
      if (by >= 0) x.by = by;
      return x;
    });
  }

  function breakout(rec, room, hostR, now, m) {
    var bk = room.breakout;
    if (!bk || !bk.rooms) return;
    var at = bk.at, r = rec.rooms.filter(function (x) { return x.at === at; })[0];
    if (!r) { r = { at: at, m: Math.max(0, Math.floor((at - when(rec.startedAt)) / MIN)), rooms: [], help: [] }; rec.rooms.push(r); }
    var end = bk.called || bk.endsAt;
    if (end) r.minutes = Math.max(0, Math.round((Math.min(end, Math.max(now, at)) - at) / MIN));
    r.rooms = bk.rooms.map(function (x, i) {
      var old = r.rooms[i] || {}, o = { name: clip(x.name, 60) };
      if (x.prompt) o.prompt = clip(x.prompt, 300);
      var people = (x.names || []).map(function (n) { return who(rec, n); }).filter(function (k) { return k >= 0; });
      o.people = people.length ? people : old.people || [];
      if (x.mark && x.mark.text) o.mark = clip(x.mark.text, 600);
      else if (old.mark) o.mark = old.mark;
      // The room's answer to what it was asked, and every message both ways
      // (B2 to B4): kept as written, by the names people typed.
      if (x.answer) o.answer = x.answer.body != null ? clip(x.answer.body, 600) : x.answer.a;
      else if (old.answer) o.answer = old.answer;
      if (x.each && x.each.length) o.each = x.each.slice(0, 300);
      else if (old.each) o.each = old.each;
      var thread = hostR && hostR.threads ? hostR.threads[i] || [] : [];
      if (thread.length) o.messages = thread.map(function (msg) {
        var e = { m: Math.max(0, Math.floor((msg.at - when(rec.startedAt)) / MIN)), from: msg.from === 'leader' ? 'leader' : 'room', text: clip(msg.body, 200) }, by = who(rec, msg.name);
        if (by >= 0) e.by = by;
        return e;
      });
      else if (old.messages) o.messages = old.messages;
      return o;
    });
    if (bk.question) r.question = { prompt: clip(bk.question.prompt, 300), kind: bk.question.kind, by: bk.question.by };
    ((hostR && hostR.help) || []).forEach(function (h) {
      var hm = Math.max(0, Math.floor((h.at - when(rec.startedAt)) / MIN));
      if (r.help.some(function (x) { return x.room === h.room && x.t === h.at; })) return;
      var e = { room: h.room, t: h.at, m: hm }, by = who(rec, h.name);
      if (by >= 0) e.by = by;
      r.help.push(e);
    });
  }

  // The room's reactions, counts only: Agree, Disagree, Not sure, and each emoji, for the
  // whole session and for each moment. Nothing here names or identifies a person.
  function n0(v) { v = Math.floor(Number(v)); return v > 0 && v < 1e6 ? v : 0; }
  function counts(c) {
    var o = { a: n0(c.a), d: n0(c.d), u: n0(c.u), e: {} };
    Object.keys(c.e || {}).slice(0, 12).forEach(function (k) { var n = n0(c.e[k]); if (n) o.e[String(k).slice(0, 20)] = n; });
    return o;
  }
  function pulse(p) {
    if (!p || !Array.isArray(p.moments) || !p.moments.length) return null;
    return { whole: counts(p.whole || {}), moments: p.moments.slice(0, 80).map(function (m) { return Object.assign(m.k ? { k: clip(m.k, 40) } : {}, { label: clip(m.label, 80) }, counts(m)); }) };
  }

  function observe(rec, s, now) {
    var room = s && s.room;
    if (!rec || !room || !room.on) return rec;
    var m = minute(rec, now);
    (room.people || []).forEach(function (p) { var i = who(rec, p.name); if (i >= 0) present(rec, i, m); });
    if (room.title && !rec.title) rec.title = clip(room.title, 120);
    var part = s.part, last = rec.parts[rec.parts.length - 1];
    if (part && part.i != null && (!last || last.i !== part.i)) rec.parts.push({ m: m, i: part.i, title: clip(part.title, 120), kind: part.kind || '' });
    if (room.question) ask(rec, room.question, room, s.words, m);
    // The room's reactions as counts, per moment and for the whole session, with no names.
    if (s.pulse) { var pr = pulse(s.pulse); if (pr) rec.pulse = pr; }
    board(rec, room, m);
    // Quiz questions scored, as counts and table letters, from the leader's own view of the quiz (QuizLib).
    if (s.quiz && s.quiz.done) {
      rec.quiz = { done: s.quiz.done.slice(0, 60) };
      if (s.quiz.nicks && s.quiz.nicks.length) rec.quiz.nicks = s.quiz.nicks.length;
    }
    // A room in person: how many phones joined, how many table notes, and how many
    // photos were taken, as counts at their highest. Never who.
    if (s.extra) {
      rec.joined = Math.max(rec.joined || 0, n0(s.extra.phones));
      rec.tableNotes = Math.max(rec.tableNotes || 0, n0(s.extra.notes));
      rec.photos = Math.max(rec.photos || 0, n0(s.extra.photos));
    }
    breakout(rec, room, s.rooms, now, m);
    ((s.works && s.works.works) || []).forEach(function (w) {
      var by = who(rec, w.name);
      if (rec.works.some(function (x) { return x.url === w.url && x.by === by; })) return;
      var e = { m: m, url: String(w.url || '').slice(0, 2000) };
      if (by >= 0) e.by = by;
      rec.works.push(e);
    });
    return rec;
  }

  // Who came, from Meet's own records, for a call this app made (ADDON-DESIGN.md,
  // Who came, from Meet's own records): the name Meet shows and each join's
  // minutes from the run's start; no account IDs. people: MeetAttendance.people().
  function meet(rec, people) {
    if (!rec || !Array.isArray(people)) return rec;
    var t0 = when(rec.startedAt);
    function m(t) { return Math.max(0, Math.floor((t - t0) / MIN)); }
    rec.meet = { people: people.slice(0, 300).map(function (p) {
      return { name: clip(p.name, 60) || 'Someone', joins: (p.spans || []).slice(0, 50).map(function (s) { return [m(s[0]), s[1] == null ? null : m(s[1])]; }) };
    }) };
    return rec;
  }
  // Past runs' Who came: each person with their times, in the reader's clock.
  function came(run, locale, timeZone) {
    var ps = run && run.meet && Array.isArray(run.meet.people) ? run.meet.people : [], t0 = when(run && run.startedAt);
    function at(mn) { return new Date(t0 + mn * MIN).toLocaleTimeString(locale || 'en-US', Object.assign({ hour: 'numeric', minute: '2-digit' }, timeZone ? { timeZone: timeZone } : {})); }
    return ps.map(function (p) {
      var j = (p.joins || []).filter(function (x) { return Array.isArray(x); });
      if (!j.length) return { name: p.name, line: '' };
      var a = j[0][0], b = j[j.length - 1][1];
      return { name: p.name, line: b == null ? 'From ' + at(a) : at(a) + ' to ' + at(b) };
    });
  }


  // A workbook's answers, as the host collected them (a table from
  // SessionPlan.answersTable): kept by the name each person typed, one entry
  // per workbook, replaced when collected again.
  function workbook(rec, id, title, table, now) {
    if (!rec || !table) return rec;
    rec.workbooks = rec.workbooks || [];
    var e = { id: String(id || '').slice(0, 80), title: clip(title, 120), m: minute(rec, now || Date.now()), columns: table.columns.slice(0, 40).map(function (c) { return clip(c, 200); }), people: [] };
    table.rows.slice(0, 300).forEach(function (r) {
      var by = who(rec, r.name);
      e.people.push({ by: by, a: r.cells.slice(0, 40).map(function (c) { return clip(c, 1000); }) });
    });
    var i = -1;
    rec.workbooks.forEach(function (x, k) { if (x.id === e.id) i = k; });
    if (i >= 0) rec.workbooks[i] = e; else rec.workbooks.push(e);
    return rec;
  }


  // ---- the recap ---------------------------------------------------------------
  // What a Live presentation (a room in person) came to, as counts: per question
  // the answers per choice (round one, and round two when it was asked again), the
  // room's reactions per moment (net lean and the emoji most used), the table
  // notes, the photos taken, and how many phones joined. No name is ever in it.
  function topOf(e) {
    var best = null;
    Object.keys(e || {}).forEach(function (k) { if (!best || e[k] > e[best]) best = k; });
    return best;
  }
  function feel(c) {
    var a = n0(c.a), d = n0(c.d), u = n0(c.u), e = c.e || {}, n = a + d + u;
    Object.keys(e).forEach(function (k) { n += n0(e[k]); });
    return n ? { net: a - d, agree: a, disagree: d, unsure: u, top: topOf(e), n: n } : null;
  }
  function roundOf(a) {
    var r = { total: n0(a.total) };
    if (Array.isArray(a.counts)) r.counts = a.counts.map(n0);
    return r;
  }
  function recap(rec) {
    var asks = (rec && rec.asks) || [], p = rec && rec.pulse, used = {};
    var out = { v: 1, title: clip(rec && rec.title, 120), joined: n0(rec && rec.joined), tableNotes: n0(rec && rec.tableNotes), photos: n0(rec && rec.photos), ideas: 0, questions: [], moments: [] };
    ((rec && rec.boards) || []).forEach(function (b) { out.ideas += ((b && b.ideas) || []).length; });
    asks.filter(function (a) { return !a.of; }).forEach(function (a) {
      var q = { kind: a.kind, prompt: clip(a.prompt, 500), rounds: [roundOf(a)] };
      if (Array.isArray(a.choices)) q.choices = a.choices.slice(0, 12).map(function (c) { return clip(c, 120); });
      var two = asks.filter(function (x) { return x.of === a.id; })[0];
      if (two) q.rounds.push(roundOf(two));
      if (rec && rec.quiz && root.QuizLib) root.QuizLib.recapQuestion(q, rec.quiz.done.filter(function (d) { return d.id === a.id; })[0]);
      var mo = p && p.moments && p.moments.filter(function (x) { return x.k === 'q:' + a.id; })[0];
      if (mo) { used[mo.k] = 1; var f = feel(mo); if (f) q.feel = f; }
      out.questions.push(q);
    });
    if (p && p.moments) p.moments.forEach(function (mo) {
      if (used[mo.k]) return;
      var f = feel(mo);
      if (f) out.moments.push({ label: clip(mo.label, 80), feel: f });
    });
    var w = p && p.whole ? feel(p.whole) : null;
    if (w) out.feel = w;
    var tb = rec && rec.quiz && root.QuizLib ? root.QuizLib.recapTables(rec.quiz.done) : [];
    if (tb.length) out.tables = tb;
    if (rec && rec.quiz && rec.quiz.nicks) out.nicknames = n0(rec.quiz.nicks);
    return out;
  }
  function signed(n) { return (n > 0 ? '+' : '') + n; }
  // The recap as a markdown file the leader keeps. say(id) names an emoji in words.
  function recapMarkdown(r, date, say) {
    say = say || function (id) { return id; };
    var out = ['# Recap', ''];
    if (r.title) out.push(r.title, '');
    if (date) out.push(date, '');
    out.push('- Phones joined: ' + r.joined, '- Table notes: ' + r.tableNotes, '- Photos taken: ' + r.photos, '- Ideas proposed: ' + r.ideas, '');
    if (r.nicknames) out.splice(out.length - 1, 0, '- Nicknames chosen: ' + r.nicknames);
    function lean(f) { return 'net lean ' + signed(f.net) + (f.top ? ', most used ' + say(f.top) : ''); }
    if (r.questions.length) {
      out.push('## Questions', '');
      r.questions.forEach(function (q) {
        out.push('### ' + q.prompt, '');
        q.rounds.forEach(function (rd, i) {
          var tag = q.rounds.length > 1 ? 'Round ' + (i + 1) + ': ' : '';
          out.push('- ' + tag + rd.total + (rd.total === 1 ? ' answer' : ' answers'));
          if (rd.counts && q.choices) q.choices.forEach(function (c, k) { out.push('  - ' + c + ': ' + (rd.counts[k] || 0)); });
        });
        if (root.QuizLib) root.QuizLib.recapLines(q).forEach(function (l) { out.push(l); });
        if (q.feel) out.push('- Reactions: ' + lean(q.feel));
        out.push('');
      });
    }
    if (r.moments.length) {
      out.push('## Moments', '');
      r.moments.forEach(function (m) { out.push('- ' + m.label + ': ' + lean(m.feel)); });
      out.push('');
    }
    if (r.feel) out.push('## The whole session', '', '- Reactions: ' + lean(r.feel), '');
    if (r.tables && root.QuizLib) root.QuizLib.tablesMarkdown(r.tables).forEach(function (l) { out.push(l); });
    return out.join('\n');
  }

  function finish(rec, now) { if (rec && !rec.endedAt) rec.endedAt = iso(now || Date.now()); return rec; }

  // The record as written: a copy without the panel's own keys, cut down in
  // steps (marks, then dots, then long answers) only if it passes LIMIT.
  function size(x) { return JSON.stringify(x).length; }
  function out(rec) {
    var o = JSON.parse(JSON.stringify(rec));
    if (rec.joined != null || (rec.pulse && rec.pulse.moments)) o.recap = recap(rec);
    o.asks.forEach(function (a) { delete a.id; delete a.of; });
    o.rooms.forEach(function (r) { delete r.at; r.help.forEach(function (h) { delete h.t; }); });
    if (size(o) <= LIMIT) return o;
    o.asks.forEach(function (a) { if (a.marks) { a.marksLeft = a.marks.length; delete a.marks; } });
    if (size(o) <= LIMIT) return o;
    o.asks.forEach(function (a) { if (a.dots) { a.dotsLeft = a.dots.length; delete a.dots; } });
    if (size(o) <= LIMIT) return o;
    o.asks.forEach(function (a) { if (a.answers) a.answers = a.answers.map(function (x) { return clip(x, 200); }); });
    o.boards.forEach(function (b) { b.ideas = b.ideas.slice(0, 60); });
    while (size(o) > LIMIT && o.asks.some(function (a) { return a.answers && a.answers.length; })) {
      o.asks.forEach(function (a) { if (a.answers && a.answers.length) a.answers = a.answers.slice(0, Math.floor(a.answers.length / 2)); });
    }
    return o;
  }

  // Writing: once at most every `every` ms, only when the record changed, and
  // once at the end with { keep: true }. Off writes nothing.
  function keeper(o) {
    var every = o.every || EVERY, last = null, lastAt = null, busy = null, on = o.on !== false;
    function go(run, opts, s, now) {
      busy = Promise.resolve().then(function () { return o.write(run, opts); }).then(function (r) { last = s; lastAt = now; return r; }, function (e) { lastAt = now; throw e; });
      var mine = busy;
      return busy.then(function (r) { if (busy === mine) busy = null; return r; }, function (e) { if (busy === mine) busy = null; throw e; });
    }
    return {
      on: function () { return on; },
      set: function (v) { on = !!v; },
      busy: function () { return !!busy; },
      tick: function (rec, now) {
        if (!on || busy || !rec) return null;
        if (lastAt == null) lastAt = when(rec.startedAt);
        if (now - lastAt < every) return null;
        var run = out(rec), s = JSON.stringify(run);
        if (s === last) return null;
        return go(run, { keep: false }, s, now);
      },
      finish: function (rec, now) {
        if (!on || !rec) return null;
        finish(rec, now);
        var wait = busy || Promise.resolve();
        return wait.catch(function () {}).then(function () { var run = out(rec); return go(run, { keep: true }, JSON.stringify(run), now); });
      }
    };
  }

  function nearLimit(kept) { return typeof kept === 'number' && kept >= NEAR; }

  // Where a run is written: its file in the host's Drive, through
  // SessionRuns.write with the drive.file token the panel already holds
  // (never asking Google from here). It counts the file's kept revisions,
  // and moves the run to a copy of the file when the host chooses.
  // o: { drive: MyDrive, runs: SessionRuns, token() -> token|null, file, onChange? }
  function target(o) {
    var t = { file: o.file, kept: null, error: null };
    function changed() { if (o.onChange) o.onChange(t); }
    function need() { var tok = o.token(); if (!tok) { var e = new Error('Connect Google Drive to keep the record.'); e.noToken = true; throw e; } return tok; }
    t.count = function () {
      var tok; try { tok = need(); } catch (e) { return Promise.resolve(t.kept); }
      var file = t.file;
      return o.drive.kept(tok, file).then(function (n) { if (file === t.file) { t.kept = n; changed(); } return n; }, function () { return t.kept; });
    };
    t.write = function (run, opts) {
      opts = opts || {};
      return Promise.resolve().then(need).then(function (tok) {
        var file = t.file;
        return o.runs.write(tok, file, run, opts).catch(function (e) {
          // Past Drive's limit a revision cannot be kept forever; the run is
          // still saved, only without its restore point.
          if (opts.keep && !e.conflict && t.kept != null && t.kept >= KEEP_MAX) return o.runs.write(tok, file, run, { keep: false });
          throw e;
        }).then(function (r) {
          t.error = null;
          var counted = t.kept == null || opts.keep ? t.count() : null;
          changed();
          return counted ? counted.then(function () { return r; }) : r;
        });
      }).catch(function (e) { t.error = e.noToken ? null : e.message; changed(); throw e; });
    };
    // Make a copy to keep saving: the copy holds every run so far (it is the
    // file as Drive has it) and none of the old file's kept revisions.
    t.copy = function (run, name) {
      return Promise.resolve().then(need).then(function (tok) {
        var from = t.file;
        return o.drive.copy(tok, from, name).then(function (f) {
          if (!f || !f.id) throw new Error('Google Drive did not make a copy.');
          o.runs.forget(from);
          t.file = f.id; t.kept = 0; t.error = null; changed();
          return (run ? o.runs.write(tok, f.id, run, { keep: false }) : Promise.resolve()).then(function () { return f; });
        });
      });
    };
    return t;
  }

  // ---- reading -------------------------------------------------------------
  function minutesOf(run) {
    var a = when(run.startedAt), b = run.endedAt ? when(run.endedAt) : when(run.updatedAt);
    return a && b > a ? Math.round((b - a) / MIN) : 0;
  }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  // A run with no end saved is running while its panel saved it within the
  // last LIVE ms (a session lasts an hour); older, the panel closed before End.
  var LIVE = 3 * 60 * MIN;
  function stateOf(run, now) {
    if (run.endedAt) return 'ended';
    var last = when(run.updatedAt) || when(run.startedAt);
    return now - last < LIVE ? 'running' : 'unfinished';
  }
  var STATUS = { ended: '', running: 'Running now', unfinished: 'No end saved' };
  // What was asked, in the asker's words: the first one or two, shortened.
  function askedOf(asks) {
    var words = asks.map(function (a) { return clip(a && a.prompt, 60); }).filter(Boolean);
    if (!words.length) return '';
    var q = words.slice(0, 2).map(function (w) { return '“' + w + '”'; }), more = asks.length - q.length;
    return more > 0 ? q.join(', ') + ', and ' + more + ' more' : q.join(' and ');
  }
  function summary(run, now) {
    now = now || Date.now();
    var people = (run.names || []).length;
    var bits = [];
    var list = run.asks || [], asks = list.length, ideas = (run.boards || []).reduce(function (n, b) { return n + ((b && b.ideas) || []).length; }, 0), rooms = (run.rooms || []).reduce(function (n, r) { return n + (r.rooms || []).length; }, 0);
    var asked = askedOf(list);
    if (asks && !asked) bits.push(plural(asks, 'question', 'questions'));
    if (ideas) bits.push(plural(ideas, 'idea proposed', 'ideas proposed'));
    if (rooms) bits.push(plural(rooms, 'breakout room', 'breakout rooms'));
    var d = new Date(when(run.startedAt)), state = stateOf(run, now);
    return {
      id: run.id,
      date: d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }),
      time: d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }),
      minutes: minutesOf(run), people: people, ended: !!run.endedAt,
      state: state, status: STATUS[state],
      asked: asked, line: bits.join(', ')
    };
  }
  // Newest first.
  function pastRuns(runs, now) {
    return (Array.isArray(runs) ? runs : []).filter(function (r) { return r && r.id && r.startedAt; })
      .slice().sort(function (a, b) { return when(b.startedAt) - when(a.startedAt); }).map(function (r) { return summary(r, now); });
  }

  var lib = { LIMIT: LIMIT, EVERY: EVERY, KEEP_MAX: KEEP_MAX, NEAR: NEAR, start: start, observe: observe, workbook: workbook, meet: meet, came: came, finish: finish, out: out, keeper: keeper, target: target, nearLimit: nearLimit, recap: recap, recapMarkdown: recapMarkdown, summary: summary, pastRuns: pastRuns };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.RunRecord = lib;
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this);
