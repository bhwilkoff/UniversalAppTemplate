// Pure helpers for the run of show (research/notes/run-of-show-design.md,
// milestone R2): a session's plan as scenes in order, each of one kind,
// with its minutes, title, the words the main stage shows, and a little
// configuration that depends on the kind. The database checks the same
// rules (migration 20261004050000); they are checked here first so a
// teacher reads a plain sentence instead of a refusal. Used by the class
// builder on /teach/ and the run of show on /cohort/, and tested in
// tools/test/show-lib.test.mjs. Words by Claude, awaiting Ben's review.
(function (root) {
  // The kinds of scene, in the design's own words. `keys` is what each
  // kind may carry in its configuration; anything else is dropped.
  // The kinds of scene, named as Build a session names them (/plan/), one
  // list for the picker, the rows, and the checks. `fam` is the color family
  // (what a part asks of people), `icon` is from the site's sprite, and `what`
  // is the one sentence the picker shows. `keys` is what a kind may carry in
  // its configuration; anything else is dropped. Six kinds (vote to workbook)
  // are the ones a cohort session gained so it offers every kind a Drive
  // session does (migration 20261221010000); assets/scene-part.js maps a
  // Drive part to a scene and back.
  var KINDS = [
    { key: 'talk', name: 'Slides', icon: 'squares-four', fam: 'say', what: 'You present, and everyone sees your slides.', keys: [] },
    { key: 'question', name: 'Question', icon: 'chats-circle', fam: 'ask', what: 'Everyone answers on their own screen, and you choose when to show the answers.', keys: ['prompt', 'options', 'kind', 'points', 'question_id'] },
    { key: 'vote', name: 'Propose and vote', icon: 'check-circle', fam: 'ask', what: 'Everyone suggests ideas, then votes on them.', keys: ['prompt'], drive: true },
    { key: 'design', name: 'Draw together', icon: 'pencil-simple-line', fam: 'do', what: 'A shared whiteboard on the main stage that anyone can draw on.', keys: ['template', 'board'] },
    { key: 'site', name: 'Website', icon: 'globe-simple', fam: 'do', what: 'A website fills the main stage for everyone.', keys: [], drive: true },
    { key: 'model', name: 'Interactive model', icon: 'cube', fam: 'do', what: 'An Ideas at Play model that you show, everyone shares, or each person keeps as their own.', keys: ['use'], drive: true },
    { key: 'card', name: 'Instructions', icon: 'megaphone-simple', fam: 'say', what: 'A few words stay on everyone’s screen while they work.', keys: [], drive: true },
    { key: 'clock', name: 'Timer', icon: 'clock', fam: 'rest', what: 'A countdown on the main stage while people work.', keys: [], drive: true },
    { key: 'workbook', name: 'Workbook', icon: 'book-open-text', fam: 'do', what: 'Questions and tables each person fills in, and you can read everyone’s.', keys: ['workbooks'], drive: true },
    { key: 'video', name: 'Video', icon: 'play', fam: 'say', what: 'Everyone watches one video together, and you play and pause it for everyone.', keys: ['video'] },
    { key: 'rooms', name: 'In groups', icon: 'users-three', fam: 'do', what: 'Everyone goes to a small group’s own room for a set time, then comes back.', keys: ['prompt', 'room_scenes', 'board'] },
    { key: 'presenter', name: 'Showing work', icon: 'presentation', fam: 'do', what: 'Each person in turn shows their work.', keys: ['prompt'] },
    { key: 'reflection', name: 'Writing', icon: 'pencil-simple', fam: 'do', what: 'One closing question each person writes to.', keys: ['prompt'] },
    { key: 'break', name: 'Break', icon: 'clock', fam: 'rest', what: 'A pause, with the clock on the main stage.', keys: [] }
  ];
  var BY_KEY = {};
  KINDS.forEach(function (k) { BY_KEY[k.key] = k; });

  function kind(key) { return BY_KEY[key] || null; }

  // The five-part hour (CohortLib.PARTS) as the default run of show: each
  // part's kind of scene. Try each app is the whole call, with the queue;
  // a leader who wants groups of three makes it In groups.
  var PART_KIND = { arrive: 'talk', move: 'talk', show: 'presenter', start: 'reflection', check: 'question' };

  // The room's own scenes for the trio protocol: each builder's turn, in
  // its steps, with whole minutes that add up to about the rooms scene.
  function roomScenes(turn, partMinutes, builders) {
    if (!turn || !turn.length) return [];
    var n = Math.max(1, builders || 3);
    var weights = turn.reduce(function (s, t) { return s + (t.weight || 1); }, 0);
    var unit = partMinutes / (n * weights);
    return turn.map(function (t) {
      return { title: t.name, minutes: Math.max(1, Math.round((t.weight || 1) * unit)) };
    });
  }

  // agendaParts: CohortLib.agenda(session minutes), so the default fits
  // the cohort's own session length. turn: LiveLib's trio steps, for a part
  // that runs in groups.
  function defaultShow(agendaParts, turn) {
    return (agendaParts || []).map(function (p) {
      var k = PART_KIND[p.key] || 'talk';
      var config = {};
      if (k === 'rooms') {
        config.prompt = 'Try each app as the person it is for, and say what you did before you say what you think.';
        var rs = roomScenes(turn, p.minutes, 3);
        if (rs.length) config.room_scenes = rs;
      }
      if (k === 'presenter') config.prompt = 'Try it as the person it is for, and say what you did before you say what you think.';
      if (k === 'reflection') config.prompt = 'What will you try, what will you change, and how will you know it worked?';
      if (k === 'question') config.prompt = 'What questions do you still have?';
      return { kind: k, title: p.name, minutes: p.minutes, body: p.what || null, config: config };
    });
  }

  function total(scenes) {
    return (scenes || []).reduce(function (n, s) { return n + (Number(s.minutes) || 0); }, 0);
  }

  // How the planned minutes sit against the session's length, in a line.
  function fitText(scenes, sessionMinutes) {
    var t = total(scenes);
    if (!sessionMinutes) return t + ' minutes planned.';
    if (t === sessionMinutes) return t + ' minutes planned, the whole session.';
    if (t < sessionMinutes) return t + ' minutes planned, ' + (sessionMinutes - t) + ' to spare in a ' + sessionMinutes + '-minute session.';
    return t + ' minutes planned, ' + (t - sessionMinutes) + ' more than the ' + sessionMinutes + '-minute session.';
  }

  // Where each scene starts, in minutes from the top of the session.
  function startTimes(scenes) {
    var at = 0;
    return (scenes || []).map(function (s) { var here = at; at += Number(s.minutes) || 0; return here; });
  }

  // A new order of ids with the scene at `index` moved by `delta`, or
  // null when it cannot move that way.
  function moved(ids, index, delta) {
    var to = index + delta;
    if (index < 0 || index >= ids.length || to < 0 || to >= ids.length || delta === 0) return null;
    var out = ids.slice();
    var x = out.splice(index, 1)[0];
    out.splice(to, 0, x);
    return out;
  }

  // Options typed one per line become a clean list.
  function optionsFromText(text) {
    return String(text || '').split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
  }

  // A room's scenes typed one per line, "Their question, 2" (a title,
  // then its minutes after the last comma; one minute when none is given).
  function roomScenesFromText(text) {
    return String(text || '').split('\n').map(function (line) {
      line = line.trim();
      if (!line) return null;
      var m = line.match(/^(.*?)[,\s]+(\d{1,3})\s*(?:min(?:ute)?s?)?$/i);
      var title = (m ? m[1] : line).trim().replace(/[,\s]+$/, '');
      var minutes = m ? parseInt(m[2], 10) : 1;
      return title ? { title: title, minutes: minutes } : null;
    }).filter(Boolean);
  }

  function roomScenesToText(list) {
    return (list || []).map(function (r) { return r.title + ', ' + r.minutes; }).join('\n');
  }

  // Keep only what the kind may carry, trimmed, with empty values left out.
  function cleanConfig(k, config) {
    var allowed = (kind(k) || { keys: [] }).keys;
    var out = {};
    config = config || {};
    allowed.forEach(function (key) {
      var v = config[key];
      if (v == null) return;
      if (typeof v === 'string') { v = v.trim(); if (!v) return; }
      if (Array.isArray(v) && !v.length) return;
      out[key] = v;
    });
    return out;
  }

  // What a part keeps that its form does not edit, for the kind it is now:
  // any part's document, featuring, and earlier question; a breakout's
  // groups and workbooks; a question's count setting and rerun.
  var CARRIED = { any: ['show', 'results_of', 'feature', 'feature_count'], rooms: ['groups', 'group_size', 'sorting', 'group_docs', 'workbooks'], question: ['show_tally', 'see_after', 'rerun_of'] };
  function carriedConfig(k, config) {
    var out = {};
    config = config || {};
    CARRIED.any.concat(CARRIED[k] || []).forEach(function (key) { if (config[key] != null) out[key] = config[key]; });
    return out;
  }

  // The settings a leader sets for how a part runs in the call, from the
  // builder's "In the call" fields, as config keys for the part's kind:
  // a page or document on the stage, whom to feature, an earlier question's
  // answers, a question's counts and rerun, and how breakout rooms are made.
  function callConfig(k, v) {
    v = v || {};
    var out = {}, url = String(v.show_url || '').trim();
    if (/^https:\/\/\S+$/.test(url)) {
      out.show = { url: url.slice(0, 2000) };
      var nm = String(v.show_name || '').trim();
      if (nm) out.show.name = nm.slice(0, 200);
    }
    if (['teacher', 'random', 'quiet', 'group'].indexOf(v.feature) >= 0) {
      out.feature = v.feature;
      var n = parseInt(v.feature_count, 10);
      if (n >= 1 && n <= 8 && v.feature !== 'group') out.feature_count = n;
    }
    if (/^[0-9a-f-]{36}$/.test(v.results_of || '')) out.results_of = v.results_of;
    if (k === 'question') {
      if (v.show_tally) out.show_tally = true;
      if (v.see_after) out.see_after = true;
      if (/^[0-9a-f-]{36}$/.test(v.rerun_of || '')) out.rerun_of = v.rerun_of;
    }
    if (k === 'rooms') {
      var count = parseInt(v.count, 10);
      if (count >= 1 && count <= 40) out[v.by === 'size' ? 'group_size' : 'groups'] = count;
      if (v.sorting === 'random' || v.sorting === 'roster') out.sorting = v.sorting;
      var docs = (v.group_docs || []).map(function (d) { return { name: String((d && d.name) || '').trim().slice(0, 120), url: String((d && d.url) || '').trim() }; })
        .filter(function (d) { return d.name && /^https:\/\/\S+$/.test(d.url) && d.url.length <= 2000; }).slice(0, 40);
      if (docs.length) out.group_docs = docs;
      var wbs = (v.workbooks || []).filter(function (id) { return /^[0-9a-f-]{36}$/.test(id); }).slice(0, 40);
      if (wbs.length) out.workbooks = wbs;
    }
    return out;
  }
  // A typed setting that cannot be kept, in a sentence, or null.
  function callProblem(v) {
    v = v || {};
    var url = String(v.show_url || '').trim();
    if (url && !/^https:\/\/\S+$/.test(url)) return 'The page to show starts with https:// and has no spaces.';
    var bad = (v.group_docs || []).filter(function (d) { return d && (d.name || d.url) && !(String(d.name || '').trim() && /^https:\/\/\S+$/.test(String(d.url || '').trim())); })[0];
    if (bad) return 'Each room document needs a name and a link that starts with https://.';
    return null;
  }

  // The first problem with a scene as a sentence, or null when it fits.
  function problem(scene) {
    var k = kind(scene && scene.kind);
    if (!k) return 'Choose what kind of scene this is.';
    var title = String(scene.title || '').trim();
    if (!title) return 'Give the scene a title, so everyone knows where they are.';
    if (title.length > 120) return 'Keep the title under 120 characters.';
    var m = Number(scene.minutes);
    if (!Number.isInteger(m) || m < 1 || m > 240) return 'Give it a whole number of minutes, from 1 to 240.';
    if (scene.body && String(scene.body).length > 2000) return 'Keep what the stage shows under 2,000 characters.';
    var c = scene.config || {};
    for (var key in c) if (Object.prototype.hasOwnProperty.call(c, key) && k.keys.indexOf(key) === -1) return 'A ' + k.name.toLowerCase() + ' scene does not use ' + key + '.';
    if (c.prompt && String(c.prompt).length > 500) return 'Keep the prompt under 500 characters.';
    if (c.template && String(c.template).length > 60) return 'Keep the template’s name under 60 characters.';
    // How the part's board starts (BoardTemplates): one shape, its labels,
    // and a timeline's marks.
    if (c.board != null) {
      var BT = boardTemplates(), bp = BT ? BT.problem(c.board) : null;
      if (bp) return bp;
    }
    if (k.key === 'video' && !c.video) return 'Paste the video’s link: YouTube, archive.org, or a video file.';
    if (c.video != null && (typeof c.video !== 'string' || !/^https:\/\//.test(c.video) || c.video.length > 2000)) return 'Use the video’s whole https address.';
    // Sort into groups keeps its piles, then its cards, as its options, and
    // points says how many are piles (LiveLib.sortPiles).
    if (c.kind === 'sort') {
      if (!(Number.isInteger(c.points) && c.points >= 2 && c.points <= 4)) return 'Give two to four piles.';
      var all = c.options || [];
      if (all.length < c.points + 2 || all.length > c.points + 12) return 'Give two to twelve cards.';
      for (var s = 0; s < all.length; s++) {
        var w = String(all[s] || '');
        if (!w || w.length > (s < c.points ? 60 : 120)) return s < c.points ? 'Keep each pile’s name under 60 characters.' : 'Keep each card to one line, under 120 characters.';
      }
    } else if (c.kind === 'tie') {
      // Tie ideas together: three to twelve ideas, or none until the call.
      var them = c.options || [];
      if (them.length && (them.length < 3 || them.length > 12)) return 'Give three to twelve ideas.';
      if (them.some(function (x) { return !x || String(x).length > 120; })) return 'Keep each idea under 120 characters.';
    } else if (c.kind === 'spend') {
      // Place your stones: two to six choices, or none until the call.
      var to = c.options || [];
      if (!(Number.isInteger(c.points) && c.points >= 3 && c.points <= 10)) return 'Give each person from three to ten stones.';
      if (to.length > 6) return 'Give up to six choices.';
      if (to.some(function (x) { return !x || String(x).length > 120; })) return 'Keep each choice under 120 characters.';
    } else if (c.kind === 'weigh') {
      // Weigh it up: two sides, then up to eight reasons, or none until the call.
      var on = c.options || [];
      if (c.points !== 2 || on.length < 2 || !on[0] || !on[1] || on[0] === on[1]) return 'Name both sides of the balance.';
      if (on.length > 10) return 'Give up to eight reasons.';
      if (on[0].length > 60 || on[1].length > 60) return 'Keep each side’s name under 60 characters.';
      if (on.some(function (x) { return !x || String(x).length > 120; })) return 'Keep each reason under 120 characters.';
    } else if (c.options) {
      if (c.options.length < 2 || c.options.length > 8) return 'A question with choices needs two to eight of them.';
      for (var i = 0; i < c.options.length; i++) {
        var o = String(c.options[i] || '');
        if (!o || o.length > 120) return 'Keep each choice to one line, under 120 characters.';
      }
    }
    // A question's kind (R4): the ones with choices need them, a scale
    // needs its points, and its two ends are the only options it takes.
    if (c.kind != null) {
      if (['choice', 'multi', 'short', 'scale', 'words', 'rank', 'dot', 'mark', 'sort', 'weigh', 'spend', 'tie'].indexOf(c.kind) === -1) return 'Choose what kind of question it is.';
      if (['multi', 'rank'].indexOf(c.kind) >= 0 && !c.options) return 'A question with choices needs two to eight of them.';
      if (c.kind === 'scale' && !(Number.isInteger(c.points) && c.points >= 3 && c.points <= 10)) return 'A scale has from three to ten points.';
      if (c.kind === 'scale' && c.options && c.options.length !== 2) return 'A scale takes words for its two ends, or none.';
      if (c.kind === 'words' && c.options) return 'A words question has no choices.';
      if (c.kind === 'dot' && c.options) return 'A dot question has no choices.';
      if (c.kind === 'dot' && c.points != null && !(Number.isInteger(c.points) && c.points >= 1 && c.points <= 3)) return 'Each person places one, two, or three dots.';
      if (c.kind === 'mark' && c.options) return 'A Mark it up question has no choices.';
      if (c.kind === 'mark' && c.points != null && !(Number.isInteger(c.points) && c.points >= 1 && c.points <= 3)) return 'Each person draws one, two, or three marks.';
    }
    if (c.points != null && c.kind !== 'scale' && c.kind !== 'dot' && c.kind !== 'mark' && c.kind !== 'sort' && c.kind !== 'weigh' && c.kind !== 'spend') return 'Only a scale has points.';
    if (c.room_scenes) {
      if (c.room_scenes.length > 12) return 'A room can run at most twelve scenes.';
      for (var j = 0; j < c.room_scenes.length; j++) {
        var r = c.room_scenes[j];
        if (!r || !r.title || String(r.title).length > 120) return 'Give each of the room’s scenes a title.';
        if (!Number.isFinite(r.minutes) || r.minutes < 1 || r.minutes > 120) return 'Give each of the room’s scenes its minutes, from 1 to 120.';
      }
    }
    return null;
  }

  // The session to copy from: the latest earlier session that has a run
  // of show. sessions: [{ id, number }]; withScenes: ids that have one.
  function copySource(sessions, session, withScenes) {
    var have = withScenes || [];
    var earlier = (sessions || []).filter(function (s) { return s.number < session.number && have.indexOf(s.id) >= 0; })
      .sort(function (a, b) { return b.number - a.number; });
    return earlier[0] || null;
  }

  // What the main stage shows for a scene, before anyone acts on it: the
  // same few lines the stage will draw, for the class builder's preview.
  function stagePreview(scene) {
    var k = kind(scene.kind) || KINDS[0];
    var c = scene.config || {};
    var p = { eyebrow: k.key === 'break' ? k.name : '', title: String(scene.title || ''), lines: [], items: [], minutes: Number(scene.minutes) || 0 };
    if (scene.body) p.lines = String(scene.body).split(/\n{2,}/).map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 4);
    if (k.key === 'question') {
      if (c.prompt) p.lines = [c.prompt];
      var qk = c.kind || (c.options && c.options.length ? 'choice' : 'short');
      if (qk === 'scale') {
        var n = Number(c.points) || 0, ends = c.options || [];
        for (var i = 1; i <= n && i <= 10; i++) p.items.push(i === 1 && ends[0] ? '1 (' + ends[0] + ')' : i === n && ends[1] ? i + ' (' + ends[1] + ')' : String(i));
      } else if (qk === 'sort') {
        // A sort's options are its piles and then its cards (LiveLib.sortPiles).
        var np = Number(c.points) || 0;
        p.items = (c.options || []).slice(np, np + 12);
      } else if (qk === 'weigh') p.items = (c.options || []).slice(2, 10);
      else if (qk !== 'words' && qk !== 'short') p.items = (c.options || []).slice(0, 8);
      // The room reads this on the main stage, so it speaks to learners.
      p.note = qk === 'short' ? 'Only your leaders read the answers.' : qk === 'sort' ? 'Piles: ' + (c.options || []).slice(0, Number(c.points) || 0).join(', ') + '. No names are shown.' : qk === 'weigh' ? (c.options || []).slice(0, 2).join(' or ') + '. ' + ((c.options || []).length > 2 ? 'No names are shown.' : 'The reasons come from what people write.') : qk === 'tie' ? ((c.options || []).length ? 'No names are shown.' : 'The ideas come from what people write.') : qk === 'spend' ? (Number(c.points) || 5) + ' stones each. ' + ((c.options || []).length ? 'No names are shown.' : 'The choices come from what people write.') : 'No names are shown.';
    } else if (k.key === 'presenter') {
      p.note = c.prompt || 'The work being shown fills the stage.';
    } else if (k.key === 'design') {
      var BL = root.BoardLib, t = c.template && BL ? BL.template(c.template) : null, BT = boardTemplates(), says = BT && c.board ? BT.says(c.board) : null;
      p.note = says ? 'The board, starting as ' + says + ', live on the main stage.' : c.template ? 'The board, from the ' + (t ? t.name : c.template) + ' template, live on the main stage.' : 'The board, blank, live on the main stage.';
      if (says && c.board.prompt) p.lines = [c.board.prompt];
      else if (t) p.items = t.frames.map(function (f) { return f.title; });
    } else if (k.key === 'rooms') {
      p.note = 'Everyone is in their room for ' + p.minutes + ' minutes.';
      p.items = (c.room_scenes || []).map(function (r) { return r.title + ', ' + r.minutes + ' min'; });
      if (c.prompt) p.lines = [c.prompt];
    } else if (k.key === 'reflection') {
      // A writing part's words say what to write; its prompt follows them
      // (found in the live Meet test: the stage dropped the words).
      if (c.prompt && p.lines.length) p.note = c.prompt;
      else if (c.prompt) p.lines = [c.prompt];
    } else if (k.key === 'break') {
      p.note = 'Back in ' + p.minutes + ' minutes.';
    } else if (k.key === 'clock') {
      p.note = p.minutes + ' minutes on the main stage.';
    } else if (k.key === 'vote') {
      if (c.prompt) p.lines = [c.prompt];
      p.note = 'Everyone proposes ideas, then votes.';
    } else if (k.key === 'site' || k.key === 'model') {
      var shown = c.show && c.show.url ? c.show : null;
      if (shown) { try { p.lines = [new URL(shown.url).hostname.replace(/^www\./, '')]; } catch (e) {} }
      p.note = shown ? 'On the main stage for everyone.' : 'Choose what goes on the stage.';
    } else if (k.key === 'workbook') {
      p.note = 'Each person answers on their own screen.';
    }
    return p;
  }

  // Board templates, from the page or, under Node, beside this file.
  function boardTemplates() {
    return root.BoardTemplates || (typeof require === 'function' ? require('./board-templates-lib.js') : null);
  }

  var lib = {
    KINDS: KINDS, PART_KIND: PART_KIND, kind: kind, roomScenes: roomScenes, defaultShow: defaultShow, total: total,
    fitText: fitText, startTimes: startTimes, moved: moved, optionsFromText: optionsFromText,
    roomScenesFromText: roomScenesFromText, roomScenesToText: roomScenesToText, cleanConfig: cleanConfig, carriedConfig: carriedConfig, callConfig: callConfig, callProblem: callProblem,
    problem: problem, copySource: copySource, stagePreview: stagePreview
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.ShowLib = lib;
})(typeof globalThis !== 'undefined' ? globalThis : this);
