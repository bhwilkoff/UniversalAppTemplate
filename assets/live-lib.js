// Pure helpers for the live session page (/live/): the "show your work"
// queue and checks for understanding, with the question bank's kinds. Tested in tools/test/live-lib.test.mjs.
(function (root) {
  // What a link is, read from its address alone, so a person can paste
  // anything from GitHub and the queue says what it is.
  function classifyLink(url) {
    var u;
    try { u = new URL(String(url || '').trim()); } catch (e) { return null; }
    if (u.protocol !== 'https:') return null;
    var href = u.href;
    if (u.hostname === 'github.com') {
      var p = u.pathname.replace(/\/+$/, '').split('/').filter(Boolean);
      var repo = p.length >= 2 ? p[0] + '/' + p[1] : null;
      if (repo && p[2] === 'commit' && /^[0-9a-f]{7,40}$/i.test(p[3] || '')) {
        return { kind: 'commit', url: href, label: 'Commit ' + p[3].slice(0, 7) + ' in ' + repo };
      }
      if (repo && p[2] === 'issues' && /^\d+$/.test(p[3] || '')) return { kind: 'issue', url: href, label: 'Issue #' + p[3] + ' in ' + repo };
      if (repo && p[2] === 'pull' && /^\d+$/.test(p[3] || '')) return { kind: 'pull', url: href, label: 'Pull request #' + p[3] + ' in ' + repo };
      if (repo && p[2] === 'discussions' && /^\d+$/.test(p[3] || '')) return { kind: 'discussion', url: href, label: 'Discussion #' + p[3] + ' in ' + repo };
      if (repo && p.length === 2) return { kind: 'repo', url: href, label: repo + ' on GitHub' };
    }
    var short = (u.hostname + u.pathname).replace(/\/$/, '');
    return { kind: 'link', url: href, label: short.length > 60 ? short.slice(0, 57) + '…' : short };
  }

  // How an item in the queue reads, from what kind of thing it is.
  function itemLabel(item) {
    if (item.kind === 'app') return 'The app, live at ' + hostOf(item.url);
    if (item.kind === 'share') return 'Shared on the cohort page: ' + hostOf(item.url);
    if (item.kind === 'tab') return 'For everyone to open: ' + hostOf(item.url);
    var c = classifyLink(item.url);
    return c ? c.label : item.url;
  }
  function hostOf(url) { try { return new URL(url).hostname + new URL(url).pathname.replace(/\/$/, ''); } catch (e) { return url; } }

  // The queue in order: still to show, oldest first (the order people
  // asked in), then what has been shown, most recent first.
  function queue(items) {
    var waiting = items.filter(function (i) { return i.state !== 'shown'; })
      .sort(function (a, b) { return a.created_at.localeCompare(b.created_at); });
    var shown = items.filter(function (i) { return i.state === 'shown'; })
      .sort(function (a, b) { return String(b.shown_at || '').localeCompare(String(a.shown_at || '')); });
    return { waiting: waiting, shown: shown };
  }

  // The person who added an item and the cohort's teachers may mark it
  // shown or take it off; nobody else can (the database says the same).
  function canManage(item, meId, teaching) { return !!teaching || item.user_id === meId; }

  // A teacher's question: in their own words (no choices), or two to six
  // choices, one per line.
  function parseCheck(prompt, mode, choicesText) {
    var p = String(prompt || '').trim();
    if (!p) return { error: 'Write the question first.' };
    if (p.length > 500) return { error: 'Keep the question under 500 characters.' };
    if (mode !== 'choices') return { prompt: p, choices: null };
    var list = String(choicesText || '').split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
    if (list.length < 2) return { error: 'Give at least two choices, one on each line.' };
    if (list.length > 6) return { error: 'Six choices is the most a question can have.' };
    if (list.some(function (s) { return s.length > 120; })) return { error: 'Keep each choice under 120 characters.' };
    return { prompt: p, choices: list };
  }

  // The anonymous tally, from check_tally's rows ({ choice, answers }).
  // Every choice is listed, even the ones nobody chose.
  function tally(check, rows) {
    var total = rows.reduce(function (n, r) { return n + Number(r.answers); }, 0);
    if (!check.choices) return { total: total, rows: [] };
    var by = {};
    rows.forEach(function (r) { by[r.choice] = Number(r.answers); });
    return {
      total: total,
      rows: check.choices.map(function (label, i) {
        var n = by[i + 1] || 0;
        return { label: label, count: n, share: total ? Math.round((n / total) * 100) : 0 };
      })
    };
  }

  // ------------------------------------------------------------------
  // The question bank (R4): six kinds of question, each asked the same
  // way, answered in each person's own view, and shown with no names.
  // The database checks the same shapes (migration 20261004080000).
  // ------------------------------------------------------------------

  var QUESTION_KINDS = [
    { key: 'choice', name: 'One choice', line: 'Everyone picks one of a few choices.', choices: true },
    { key: 'multi', name: 'Several choices', line: 'Everyone picks as many of the choices as fit.', choices: true },
    { key: 'scale', name: 'A scale', line: 'Everyone picks a point on a scale, from three to ten points long.', points: true },
    { key: 'words', name: 'A few words', line: 'Everyone gives a word or a few, and the words show together, largest where most people agree.' },
    { key: 'rank', name: 'Put in order', line: 'Everyone puts the choices in their own order, first to last.', choices: true },
    { key: 'dot', name: 'Put a dot on it', line: 'Everyone places a dot on the part’s slide or picture, and the dots show together, with no names.', dots: true },
    { key: 'mark', name: 'Mark it up', line: 'Everyone draws on the part’s slide or picture, and the marks show together, with no names.', marks: true },
    { key: 'sort', name: 'Sort into groups', line: 'Everyone sorts the cards into the piles, and the results show how many put each card in each pile, with no names.', sort: true },
    { key: 'weigh', name: 'Weigh it up', line: 'Everyone puts the reasons on two sides, and one balance leans with all of their weight.', weigh: true },
    { key: 'spend', name: 'Place your stones', line: 'Everyone gets the same number of stones and puts them where they matter most. They all fall when you show the answers.', spend: true },
    { key: 'tie', name: 'Tie ideas together', line: 'Everyone ties the ideas that belong together. When you show the answers, the ones most people tied are pulled close.', tie: true },
    { key: 'short', name: 'In their own words', line: 'Everyone answers in a sentence or a few. Leaders read every answer and may show one, unnamed.' }
  ];
  var KIND_BY = {};
  QUESTION_KINDS.forEach(function (k) { KIND_BY[k.key] = k; });
  function questionKind(key) { return KIND_BY[key] || null; }

  // A dot question's dots: one to three each, at most DOTS.
  var DOTS = 3;
  function dotCount(points) {
    var n = Number(points);
    return Number.isInteger(n) && n >= 1 && n <= DOTS ? n : 1;
  }
  // Dots as the database keeps them: [{ x, y }], each from 0 to 1 across
  // and down the picture, at most `max`, or null when any is not a dot.
  function cleanDots(list, max) {
    var most = Number.isInteger(max) && max > 0 ? max : 1;
    if (!Array.isArray(list) || !list.length || list.length > most) return null;
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var d = list[i];
      if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
      var x = d.x, y = d.y;
      if (typeof x !== 'number' || typeof y !== 'number' || !isFinite(x) || !isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) return null;
      out.push({ x: Math.round(x * 10000) / 10000, y: Math.round(y * 10000) / 10000 });
    }
    return out;
  }

  // A Mark it up question's marks: one to three short strokes each, each
  // stroke 2 to MARK_POINTS points, a point kept only once it is MARK_STEP
  // from the last one kept, so a stroke stays small however long it is drawn.
  var MARKS = 3, MARK_POINTS = 200, MARK_STEP = 0.005;
  function markCount(points) {
    var n = Number(points);
    return Number.isInteger(n) && n >= 1 && n <= MARKS ? n : 1;
  }
  function inside(v) { return typeof v === 'number' && isFinite(v) && v >= 0 && v <= 1; }
  // A stroke being drawn, with the point p = [x, y] added when it is far
  // enough from the last point kept and the stroke has room for it.
  function markPoint(pts, p) {
    pts = Array.isArray(pts) ? pts : [];
    if (!Array.isArray(p) || !inside(p[0]) || !inside(p[1]) || pts.length >= MARK_POINTS) return pts;
    var last = pts[pts.length - 1];
    if (last && Math.sqrt(Math.pow(p[0] - last[0], 2) + Math.pow(p[1] - last[1], 2)) < MARK_STEP) return pts;
    return pts.concat([[p[0], p[1]]]);
  }
  // Marks as the database keeps them: [{ pts: [[x, y], ...] }], each x and y
  // from 0 to 1 across and down the picture, at most `max` strokes of 2 to
  // MARK_POINTS points, or null when any is not a mark.
  function cleanMarks(list, max) {
    var most = Number.isInteger(max) && max > 0 ? max : 1;
    if (!Array.isArray(list) || !list.length || list.length > most) return null;
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (!m || typeof m !== 'object' || Array.isArray(m) || Object.keys(m).some(function (k) { return k !== 'pts'; })) return null;
      var pts = m.pts;
      if (!Array.isArray(pts) || pts.length < 2 || pts.length > MARK_POINTS) return null;
      var kept = [];
      for (var j = 0; j < pts.length; j++) {
        var p = pts[j];
        if (!Array.isArray(p) || p.length !== 2 || !inside(p[0]) || !inside(p[1])) return null;
        kept.push([Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000]);
      }
      out.push({ pts: kept });
    }
    return out;
  }
  // Strokes with nothing to say who drew them or when: sorted by where each
  // starts, so even the order they came in is gone.
  function markOrder(a, b) { return a.pts[0][0] - b.pts[0][0] || a.pts[0][1] - b.pts[0][1]; }

  // Sort into groups: two to four named piles and two to twelve cards, kept
  // as the question's choices, piles first, with points saying how many of
  // them are piles, so every place that carries a question's choices and
  // points carries a sort too. An answer is the pile each card went in.
  var PILES_MIN = 2, PILES_MAX = 4, CARDS_MIN = 2, CARDS_MAX = 12, PILE_LEN = 60, CARD_LEN = 120;
  function sortSize(q) {
    var n = Number(q && q.points), all = (q && (q.choices || q.options)) || [];
    return Number.isInteger(n) && n >= PILES_MIN && n <= PILES_MAX && all.length >= n + CARDS_MIN ? n : 0;
  }
  function sortPiles(q) { var n = sortSize(q); return n ? (q.choices || q.options).slice(0, n) : []; }
  function sortCards(q) { var n = sortSize(q); return n ? (q.choices || q.options).slice(n) : []; }
  // A sort answer as the database keeps it: one pile number (from one) for
  // every card, in the cards' order, or null when any card is left out.
  function cleanSort(list, piles, cards) {
    if (!Array.isArray(list) || list.length !== cards || !(piles >= PILES_MIN)) return null;
    for (var i = 0; i < list.length; i++) if (!Number.isInteger(list[i]) || list[i] < 1 || list[i] > piles) return null;
    return list.slice();
  }

  // Weigh it up (ADDON-DESIGN.md, Weight and touch): two sides, then two to
  // eight reasons, kept as the question's choices with points saying how many
  // are sides (always 2), the way a sort keeps its piles. An answer is one
  // whole number for each reason: below zero on the first side, above zero on
  // the second, 0 for left off, and 1 to 3 for how heavy it is.
  var REASONS_MIN = 2, REASONS_MAX = 8, HEAVIEST = 3;
  var HEFT = ['', 'Light', 'Medium', 'Heavy'];
  function listOf(q) { return (q && (q.choices || q.options)) || []; }
  function weighSides(q) { return listOf(q).slice(0, 2); }
  function weighReasons(q) { return listOf(q).slice(2); }
  function cleanWeigh(list, reasons) {
    if (!Array.isArray(list) || list.length !== reasons) return null;
    for (var i = 0; i < list.length; i++) if (!Number.isInteger(list[i]) || Math.abs(list[i]) > HEAVIEST) return null;
    return list.some(Boolean) ? list.map(function (v) { return v || 0; }) : null;
  }
  // The reasons a leader has taken off everyone's balance, numbered from one.
  function cleanLifted(list, reasons) {
    return (Array.isArray(list) ? list : []).map(Number).filter(function (n, i, a) { return Number.isInteger(n) && n >= 1 && n <= reasons && a.indexOf(n) === i; }).sort(function (a, b) { return a - b; });
  }
  // How the balance leans: rows of [people, weight, people, weight], one for
  // each reason, without the ones taken off. -1 is all the way to the first
  // side, 1 to the second, and level is a lean too small to call.
  function balance(rows, lifted) {
    var off = lifted || [], left = 0, right = 0;
    (rows || []).forEach(function (r, i) { if (off.indexOf(i + 1) < 0) { left += Number(r[1]) || 0; right += Number(r[3]) || 0; } });
    var all = left + right, lean = all ? (right - left) / all : 0;
    return { left: left, right: right, lean: lean, toward: !all ? 'empty' : Math.abs(lean) < 0.05 ? 'level' : lean < 0 ? 'left' : 'right' };
  }
  // The same in words, for anyone who does not see it, and for what a leader
  // finds out by taking a reason off.
  function balanceSays(sides, rows, lifted) {
    var b = balance(rows, lifted), off = (lifted || []).length;
    if (b.toward === 'empty') return off ? 'Nothing is left on the balance.' : 'Nothing is on the balance yet.';
    var was = off ? balance(rows, []) : null;
    var says = b.toward === 'level' ? 'It is level' : 'It leans toward ' + sides[b.toward === 'left' ? 0 : 1];
    if (!was) return says + '.';
    return says + (was.toward === b.toward ? ', the same as with everything on it.' : was.toward === 'level' ? '. With everything on it, it was level.' : '. With everything on it, it leaned toward ' + sides[was.toward === 'left' ? 0 : 1] + '.');
  }
  // One person's answer as the rows balance() reads.
  function ownRows(list) { return (list || []).map(function (v) { return v < 0 ? [1, -v, 0, 0] : v > 0 ? [0, 0, 1, v] : [0, 0, 0, 0]; }); }

  // Place your stones (ADDON-DESIGN.md, Weight and touch): two to six places,
  // kept as the question's choices, and points is how many stones each person
  // gets (three to ten). An answer is how many of them went to each place, and
  // all of them are placed, so everyone has the same say.
  var PLACES_MIN = 2, PLACES_MAX = 6, STONES_MIN = 3, STONES_MAX = 10, STONES = 5;
  function stoneCount(points) { var n = Number(points); return Number.isInteger(n) && n >= STONES_MIN && n <= STONES_MAX ? n : STONES; }
  function cleanSpend(list, places, each) {
    if (!Array.isArray(list) || list.length !== places) return null;
    var all = 0;
    for (var i = 0; i < list.length; i++) { if (!Number.isInteger(list[i]) || list[i] < 0) return null; all += list[i]; }
    return all === each ? list.slice() : null;
  }
  // How many people put stones on each place, and how many stones they put.
  function stoneRows(list, n) {
    var out = [];
    for (var i = 0; i < n; i++) {
      var r = Array.isArray(list) && Array.isArray(list[i]) ? list[i] : [];
      out.push([0, 1].map(function (j) { var v = Number(r[j]); return Number.isInteger(v) && v > 0 ? v : 0; }));
    }
    return out;
  }

  // Tie ideas together (ADDON-DESIGN.md, Weight and touch): three to twelve
  // ideas, kept as the question's choices. An answer is one to twelve ties, each
  // two ideas' numbers, the smaller first, and no pair twice.
  var IDEAS_MIN = 3, IDEAS_MAX = 12, TIES_MAX = 12;
  function cleanTies(list, n) {
    if (!Array.isArray(list) || !list.length || list.length > TIES_MAX) return null;
    var seen = {}, out = [];
    for (var i = 0; i < list.length; i++) {
      var t = list[i];
      if (!Array.isArray(t) || t.length !== 2 || !Number.isInteger(t[0]) || !Number.isInteger(t[1]) || t[0] < 1 || t[1] > n || t[0] >= t[1] || seen[t.join('-')]) return null;
      seen[t.join('-')] = true; out.push([t[0], t[1]]);
    }
    return out;
  }
  // How many people tied each pair: [smaller, larger, people].
  function tieRows(list, n) {
    return (Array.isArray(list) ? list : []).slice(0, 66).filter(function (t) {
      return Array.isArray(t) && t.length === 3 && t.every(Number.isInteger) && t[0] >= 1 && t[0] < t[1] && t[1] <= n && t[2] > 0;
    }).map(function (t) { return t.slice(); });
  }

  // A part planned with its reasons, places, or ideas still to come: the leader fills them in
  // the call from what people wrote. Null when nothing is missing.
  function toFill(config) {
    var c = config || {}, k = KIND_BY[c.kind];
    if (!k || !(k.weigh || k.spend || k.tie) || !c.prompt || fromScene(c)) return null;
    if (k.spend) return { kind: c.kind, prompt: c.prompt, sides: [], points: stoneCount(c.points), have: listOf(c), min: PLACES_MIN, max: PLACES_MAX, noun: 'place' };
    if (k.tie) return { kind: c.kind, prompt: c.prompt, sides: [], points: null, have: listOf(c), min: IDEAS_MIN, max: IDEAS_MAX, noun: 'idea' };
    var sides = weighSides(c);
    return sides.length === 2 ? { kind: c.kind, prompt: c.prompt, sides: sides, points: 2, have: weighReasons(c), min: REASONS_MIN, max: REASONS_MAX, noun: 'reason' } : null;
  }
  // The question that asks everyone for those reasons, places, or ideas.
  var TOLD = 'It may be shown to everyone, with no name.';
  function askFor(fill) { if (fill.noun === 'idea') return 'What is one idea from today that belongs here? ' + TOLD; return [fill.sides.length ? 'What is one reason for “' + fill.sides[0] + '” or “' + fill.sides[1] + '”?' : 'What is one choice we should have here?', fill.prompt.length > 200 ? '' : fill.prompt, TOLD].filter(Boolean).join(' '); }
  // Whether what people wrote to a question may go on the stage in another one:
  // only when they were told so as they wrote. "A few words" says it under
  // its field and the reasons question says it in its prompt. A question in
  // people's own words is planned with "Only your leaders read the answers."
  function mayUse(k) { return !!k && (kindOf(k) === 'words' || (kindOf(k) === 'short' && String(k.prompt || '').slice(-TOLD.length) === TOLD)); }
  // What people wrote, as lines a question can use: each once, whatever its
  // capitals, cut to what a line holds, in the order given.
  function gathered(words) {
    var seen = {}, out = [];
    (words || []).forEach(function (w) {
      var t = String(w == null ? '' : w).replace(/\s+/g, ' ').trim();
      if (t.length > CARD_LEN) t = t.slice(0, CARD_LEN - 1).replace(/\s+\S*$/, '') + '…';
      var key = t.toLowerCase().replace(/[.!]+$/, '');
      if (t && !seen[key]) { seen[key] = true; out.push(t); }
    });
    return out;
  }

  // See the answers after answering: a question can let each person see the
  // results, as a reveal shows them, once they have answered it, before the
  // leader shows them to everyone or without that. mine: their answer, or null.
  function hasAnswer(mine) {
    if (!mine) return false;
    return !!(mine.choice || (mine.body && String(mine.body).trim()) || ['value', 'picks', 'order', 'dots', 'marks', 'sorted', 'weighed', 'spent', 'tied'].some(function (k) { return Array.isArray(mine[k]) && mine[k].length; }));
  }
  // What a stage draws for a sort question view: the field to sort in, the
  // class's results, or, once a learner's sort is in while the results show
  // and the question is open, both: their sort beside the class's (Ben,
  // December 4, 2026). Null for any other kind.
  function sortStage(v) {
    if (!v || v.kind !== 'sort') return null;
    var results = !!(v.count && Array.isArray(v.count.cards) && v.count.cards.length);
    return { field: !results || !!(v.answerable && hasAnswer(v.mine)), results: results };
  }
  // changing: their sent answer has a change not sent yet (changing below),
  // which hides what they saw only by answering until it is sent (ADDON-
  // DESIGN.md, See the answers after answering, rule 7). A reveal never hides.
  function seesResults(check, mine, showing, changing) {
    if (!check || kindOf(check) === 'short') return false;
    return !!(check.show_tally || showing || (check.see_after && hasAnswer(mine) && !changing));
  }
  // Whether a sent answer (given: a saved row, or an open room's answer) has
  // a change not sent yet (draft: what the form holds now). Both are read as
  // the row they would save, so a change that ends where it started is none.
  function changing(check, given, draft) {
    if (!hasAnswer(given) || draft == null) return false;
    return savedAs(check, given) !== savedAs(check, draft);
  }
  function savedAs(check, a) {
    var input = a;
    if (a && Array.isArray(a.value)) {
      var k = kindOf(check);
      input = {};
      input[{ rank: 'order', dot: 'dots', mark: 'marks', sort: 'sorted', weigh: 'weighed', spend: 'spent', tie: 'tied' }[k] || 'picks'] = a.value;
    }
    var r = answerRow(check, input);
    return r.error ? '!' : JSON.stringify([r.choice || null, r.body || null, r.value || null]);
  }

  // A question's kind, for one asked before there were kinds too.
  function kindOf(q) {
    if (q && KIND_BY[q.kind]) return q.kind;
    return q && q.choices ? 'choice' : 'short';
  }

  // A question from the words a teacher typed: { kind, prompt, choices
  // (one per line), points, low, high } becomes { kind, prompt, choices,
  // points }, or { error } as one plain sentence.
  function parseQuestion(f) {
    f = f || {};
    var kind = KIND_BY[f.kind] ? f.kind : null;
    if (!kind) return { error: 'Choose what kind of question it is.' };
    var p = String(f.prompt || '').trim();
    if (!p) return { error: 'Write the question first.' };
    if (p.length > 500) return { error: 'Keep the question under 500 characters.' };
    var k = KIND_BY[kind];
    if (k.choices) {
      var list = (Array.isArray(f.choices) ? f.choices : String(f.choices || '').split('\n'))
        .map(function (x) { return String(x).trim(); }).filter(Boolean);
      if (list.length < 2) return { error: 'Give at least two choices, one on each line.' };
      if (list.length > 8) return { error: 'Eight choices is the most a question can have.' };
      if (list.some(function (x) { return x.length > 120; })) return { error: 'Keep each choice under 120 characters.' };
      return { kind: kind, prompt: p, choices: list, points: null };
    }
    if (k.points) {
      var n = Number(String(f.points == null ? '' : f.points).trim());
      if (!Number.isInteger(n) || n < 3 || n > 10) return { error: 'A scale has from three to ten points.' };
      var low = String(f.low || '').trim(), high = String(f.high || '').trim();
      if (!low !== !high) return { error: 'Give words for both ends of the scale, or for neither.' };
      if (low.length > 60 || high.length > 60) return { error: 'Keep the words for each end under 60 characters.' };
      return { kind: kind, prompt: p, choices: low ? [low, high] : null, points: n };
    }
    if (k.dots) {
      var d = String(f.points == null || f.points === '' ? '1' : f.points).trim();
      if (!/^[1-3]$/.test(d)) return { error: 'Each person places one, two, or three dots.' };
      return { kind: kind, prompt: p, choices: null, points: Number(d) };
    }
    if (k.marks) {
      var m = String(f.points == null || f.points === '' ? '1' : f.points).trim();
      if (!/^[1-3]$/.test(m)) return { error: 'Each person draws one, two, or three marks.' };
      return { kind: kind, prompt: p, choices: null, points: Number(m) };
    }
    if (k.sort) {
      var lines = function (v) { return (Array.isArray(v) ? v : String(v || '').split('\n')).map(function (x) { return String(x).trim(); }).filter(Boolean); };
      var piles = lines(f.piles), cards = lines(f.cards);
      if (piles.length < PILES_MIN || piles.length > PILES_MAX) return { error: 'Give two to four piles, one on each line.' };
      if (piles.some(function (x) { return x.length > PILE_LEN; })) return { error: 'Keep each pile’s name under 60 characters.' };
      if (piles.some(function (x, i) { return piles.indexOf(x) !== i; })) return { error: 'Give each pile its own name.' };
      if (cards.length < CARDS_MIN || cards.length > CARDS_MAX) return { error: 'Give two to twelve cards, one on each line.' };
      if (cards.some(function (x) { return x.length > CARD_LEN; })) return { error: 'Keep each card under 120 characters.' };
      return { kind: kind, prompt: p, choices: piles.concat(cards), points: piles.length };
    }
    if (k.weigh) {
      var row = function (v) { return (Array.isArray(v) ? v : String(v || '').split('\n')).map(function (x) { return String(x).trim(); }).filter(Boolean); };
      var sides = row(f.sides), reasons = row(f.reasons);
      if (sides.length !== 2) return { error: 'Name both sides of the balance.' };
      if (sides.some(function (x) { return x.length > PILE_LEN; })) return { error: 'Keep each side’s name under 60 characters.' };
      if (sides[0] === sides[1]) return { error: 'Give each side its own name.' };
      // A part being planned may leave its reasons to what people write in the call.
      if (f.planning && !reasons.length) return { kind: kind, prompt: p, choices: sides, points: 2 };
      if (reasons.length < REASONS_MIN || reasons.length > REASONS_MAX) return { error: 'Give two to eight reasons, one on each line.' };
      if (reasons.some(function (x) { return x.length > CARD_LEN; })) return { error: 'Keep each reason under 120 characters.' };
      return { kind: kind, prompt: p, choices: sides.concat(reasons), points: 2 };
    }
    if (k.spend) {
      var spots = (Array.isArray(f.choices) ? f.choices : String(f.choices || '').split('\n')).map(function (x) { return String(x).trim(); }).filter(Boolean);
      var each = Number(f.stones == null || f.stones === '' ? STONES : f.stones);
      if (!Number.isInteger(each) || each < STONES_MIN || each > STONES_MAX) return { error: 'Give each person from three to ten stones.' };
      if (!(f.planning && !spots.length) && (spots.length < PLACES_MIN || spots.length > PLACES_MAX)) return { error: 'Give two to six choices, one on each line.' };
      if (spots.some(function (x) { return x.length > CARD_LEN; })) return { error: 'Keep each choice under 120 characters.' };
      if (spots.some(function (x, i) { return spots.indexOf(x) !== i; })) return { error: 'Give each choice its own name.' };
      return { kind: kind, prompt: p, choices: spots, points: each };
    }
    if (k.tie) {
      var ideas = (Array.isArray(f.choices) ? f.choices : String(f.choices || '').split('\n')).map(function (x) { return String(x).trim(); }).filter(Boolean);
      if (!(f.planning && !ideas.length) && (ideas.length < IDEAS_MIN || ideas.length > IDEAS_MAX)) return { error: 'Give three to twelve ideas, one on each line.' };
      if (ideas.some(function (x) { return x.length > CARD_LEN; })) return { error: 'Keep each idea under 120 characters.' };
      if (ideas.some(function (x, i) { return ideas.indexOf(x) !== i; })) return { error: 'Write each idea once.' };
      return { kind: kind, prompt: p, choices: ideas, points: null };
    }
    return { kind: kind, prompt: p, choices: null, points: null };
  }

  // The words a form starts from, for a question in the bank, a question
  // asked, or a question scene's configuration ({ prompt, options, kind,
  // points }).
  function questionFields(q) {
    q = q || {};
    var kind = q.kind && KIND_BY[q.kind] ? q.kind : (q.choices || q.options ? 'choice' : 'short');
    var choices = q.choices || q.options || [];
    var scale = kind === 'scale';
    if (kind === 'sort') {
      var sq = { choices: choices, points: q.points };
      return { kind: kind, prompt: q.prompt || '', choices: '', points: '5', low: '', high: '', piles: sortPiles(sq).join('\n'), cards: sortCards(sq).join('\n'), question_id: q.question_id || null };
    }
    if (kind === 'weigh') return { kind: kind, prompt: q.prompt || '', choices: '', points: '5', low: '', high: '', sides: weighSides(q), reasons: weighReasons(q).join('\n'), question_id: q.question_id || null };
    if (kind === 'spend') return { kind: kind, prompt: q.prompt || '', choices: choices.join('\n'), points: '5', low: '', high: '', stones: String(stoneCount(q.points)), question_id: q.question_id || null };
    return {
      kind: kind, prompt: q.prompt || '',
      choices: scale || kind === 'dot' || kind === 'mark' ? '' : choices.join('\n'),
      points: scale ? String(q.points || 5) : kind === 'dot' ? String(dotCount(q.points)) : kind === 'mark' ? String(markCount(q.points)) : '5',
      low: scale ? choices[0] || '' : '', high: scale ? choices[1] || '' : '',
      question_id: q.question_id || null
    };
  }

  // A question scene's configuration, from a parsed question: the words
  // stay in the scene, so the run of show reads the same everywhere. A
  // scene with choices and no kind is choose one, and with neither, in
  // their own words, as scenes were before there were kinds.
  function sceneQuestion(parsed, questionId) {
    var c = { prompt: parsed.prompt };
    if (parsed.kind !== 'choice' && parsed.kind !== 'short') c.kind = parsed.kind;
    if (parsed.choices) c.options = parsed.choices;
    if (parsed.points) c.points = parsed.points;
    if (questionId) c.question_id = questionId;
    return c;
  }

  // The question a scene asks, as a row to ask (live_checks' columns), or
  // null when the scene has no question written yet.
  function fromScene(config) {
    var c = config || {};
    if (!c.prompt) return null;
    var p = parseQuestion(Object.assign(questionFields(c), { prompt: c.prompt }));
    if (p.error) return null;
    return { kind: p.kind, prompt: p.prompt, choices: p.choices, points: p.points, question_id: c.question_id || null };
  }

  // The points on a scale, each with its words: "1", "2", ... and the two
  // ends' words beside the first and last.
  function scaleLabels(q) {
    var n = Number(q.points) || 0, ends = q.choices || [];
    var out = [];
    for (var i = 1; i <= n; i++) {
      var w = i === 1 ? ends[0] : i === n ? ends[1] : null;
      out.push(w ? i + ' (' + w + ')' : String(i));
    }
    return out;
  }

  // An answer from what a person did in their view, as live_answers'
  // columns { choice, body, value }, or { error }.
  //   choice, scale: { choice: n }; short, words: { body }; multi:
  //   { picks: [n, ...] }; rank: { order: [n, ...] } (choice numbers,
  //   counted from one); dot: { dots: [{ x, y }] }; mark: { marks:
  //   [{ pts: [[x, y], ...] }] }; weigh: { weighed: [n, ...] }; spend: { spent: [n, ...] };
  //   tie: { tied: [[i, j], ...] }.
  function answerRow(q, input) {
    input = input || {};
    var kind = kindOf(q), n = (q.choices || []).length;
    if (kind === 'dot') {
      var max = dotCount(q.points), dots = cleanDots(input.dots, max);
      if (!dots) return { error: Array.isArray(input.dots) && input.dots.length > max ? (max === 1 ? 'Place one dot.' : 'Place up to ' + max + ' dots.') : 'Put your dot on the picture.' };
      return { choice: null, body: null, value: dots };
    }
    if (kind === 'mark') {
      var most = markCount(q.points), marks = cleanMarks(input.marks, most);
      if (!marks) return { error: Array.isArray(input.marks) && input.marks.length > most ? (most === 1 ? 'Draw one mark.' : 'Draw up to ' + most + ' marks.') : 'Draw your mark on the picture.' };
      return { choice: null, body: null, value: marks };
    }
    if (kind === 'sort') {
      var cardsN = sortCards(q).length, sorted = cleanSort(input.sorted, sortSize(q), cardsN);
      if (!sorted) return { error: 'Put every card in a pile.' };
      return { choice: null, body: null, value: sorted };
    }
    if (kind === 'weigh') {
      var weighed = cleanWeigh(input.weighed, weighReasons(q).length);
      return weighed ? { choice: null, body: null, value: weighed } : { error: 'Put at least one reason on the balance.' };
    }
    if (kind === 'spend') {
      var spent = cleanSpend(input.spent, n, stoneCount(q.points));
      return spent ? { choice: null, body: null, value: spent } : { error: 'Place all ' + stoneCount(q.points) + ' of your stones.' };
    }
    if (kind === 'tie') {
      var tied = cleanTies(input.tied, n);
      return tied ? { choice: null, body: null, value: tied } : { error: 'Tie at least two ideas together.' };
    }
    if (kind === 'choice' || kind === 'scale') {
      var max = kind === 'scale' ? Number(q.points) : n;
      var c = Number(input.choice);
      if (!Number.isInteger(c) || c < 1 || c > max) return { error: kind === 'scale' ? 'Choose a point on the scale.' : 'Choose one.' };
      return { choice: c, body: null, value: null };
    }
    if (kind === 'short' || kind === 'words') {
      var b = String(input.body || '').trim();
      if (!b) return { error: kind === 'words' ? 'Write a word or a few.' : 'Write your answer first.' };
      var lim = kind === 'words' ? 60 : 1000;
      if (b.length > lim) return { error: kind === 'words' ? 'Keep it to a few words, under 60 characters.' : 'Keep your answer under 1,000 characters.' };
      return { choice: null, body: b, value: null };
    }
    var list = (kind === 'multi' ? input.picks : input.order) || [];
    list = list.map(Number);
    var fine = list.every(function (x, i) { return Number.isInteger(x) && x >= 1 && x <= n && list.indexOf(x) === i; });
    if (!fine) return { error: 'Choose from the choices given.' };
    if (kind === 'multi' && !list.length) return { error: 'Choose at least one.' };
    if (kind === 'rank' && list.length !== n) return { error: 'Put every choice in your order.' };
    return { choice: null, body: null, value: list };
  }

  // What a person answered, in words: the choice, the point, the choices
  // picked, the order, or their words.
  function answerText(check, answer) {
    if (!answer) return null;
    var kind = kindOf(check), ch = check.choices || [];
    if (kind === 'dot') {
      var placed = Array.isArray(answer.value) ? answer.value.length : 0;
      return placed ? (placed === 1 ? 'A dot placed' : placed + ' dots placed') : null;
    }
    if (kind === 'mark') {
      var drawn = Array.isArray(answer.value) ? answer.value.length : 0;
      return drawn ? (drawn === 1 ? 'A mark drawn' : drawn + ' marks drawn') : null;
    }
    if (kind === 'sort') {
      var sp = sortPiles(check), sc = sortCards(check), sv = cleanSort(answer.value, sp.length, sc.length);
      if (!sv) return null;
      return sp.map(function (pile, i) {
        var in_ = sc.filter(function (c, j) { return sv[j] === i + 1; });
        return in_.length ? pile + ': ' + in_.join(', ') : null;
      }).filter(Boolean).join('; ');
    }
    if (kind === 'weigh') {
      var ws = weighSides(check), wr = weighReasons(check), wv = cleanWeigh(answer.value, wr.length);
      if (!wv) return null;
      return ws.map(function (side, i) {
        var on = wr.map(function (r, j) { return { r: r, w: i ? wv[j] : -wv[j] }; }).filter(function (x) { return x.w > 0; }).sort(function (a, b) { return b.w - a.w; });
        return on.length ? side + ': ' + on.map(function (x) { return x.r + ' (' + HEFT[x.w].toLowerCase() + ')'; }).join(', ') : null;
      }).filter(Boolean).join('; ');
    }
    if (kind === 'spend') {
      var put = cleanSpend(answer.value, ch.length, stoneCount(check.points));
      return put ? ch.map(function (c, i) { return put[i] ? c + ': ' + counted(put[i], 'stone', 'stones') : null; }).filter(Boolean).join('; ') : null;
    }
    if (kind === 'tie') {
      var made = cleanTies(answer.value, ch.length);
      return made ? made.map(function (t) { return ch[t[0] - 1] + ' and ' + ch[t[1] - 1]; }).join('; ') : null;
    }
    if (kind === 'choice') return ch[answer.choice - 1] || null;
    if (kind === 'scale') {
      if (answer.choice == null) return null;
      var label = scaleLabels(check)[answer.choice - 1];
      return label ? label + ' of ' + check.points : null;
    }
    if (kind === 'multi' || kind === 'rank') {
      var v = Array.isArray(answer.value) ? answer.value : [];
      var names = v.map(function (i) { return ch[i - 1]; }).filter(Boolean);
      if (!names.length) return null;
      return kind === 'rank' ? names.map(function (x, i) { return (i + 1) + '. ' + x; }).join('; ') : names.join('; ');
    }
    return answer.body || null;
  }

  // Pick for discussion (ADDON-DESIGN.md): one person's answer as the stage
  // shows it alone, with nothing about who gave it. answer is a live_answers
  // row ({ choice, body, value }) or an open room's ({ choice, picks, order,
  // dots, marks, sorted, body }). Null when it is not an answer to check.
  //   { kind, text?, reason?, dots?, marks?, piles?, cards?, sorted? }
  function pickedView(check, answer) {
    if (!check || !answer) return null;
    var kind = kindOf(check);
    var value = Array.isArray(answer.value) ? answer.value
      : [answer.dots, answer.marks, answer.sorted, answer.weighed, answer.spent, answer.tied, answer.picks, answer.order].filter(Array.isArray)[0] || null;
    var body = typeof answer.body === 'string' ? answer.body.trim() : '';
    if (kind === 'dot') { var d = cleanDots(value, dotCount(check.points)); return d ? { kind: kind, dots: d } : null; }
    if (kind === 'mark') { var m = cleanMarks(value, markCount(check.points)); return m ? { kind: kind, marks: m } : null; }
    if (kind === 'sort') {
      var piles = sortPiles(check), cards = sortCards(check), s = cleanSort(value, piles.length, cards.length);
      return s ? { kind: kind, piles: piles, cards: cards, sorted: s } : null;
    }
    if (kind === 'weigh') {
      var wv = cleanWeigh(value, weighReasons(check).length);
      return wv ? { kind: kind, sides: weighSides(check), reasons: weighReasons(check), weighed: wv } : null;
    }
    if (kind === 'spend') {
      var sp = cleanSpend(value, (check.choices || []).length, stoneCount(check.points));
      return sp ? { kind: kind, places: check.choices.slice(), each: stoneCount(check.points), spent: sp } : null;
    }
    if (kind === 'tie') {
      var tw = cleanTies(value, (check.choices || []).length);
      return tw ? { kind: kind, ideas: check.choices.slice(), tied: tw } : null;
    }
    if (kind === 'short' || kind === 'words') return body ? { kind: kind, text: body } : null;
    var text = answerText(check, { choice: answer.choice, value: value });
    if (!text) return null;
    var out = { kind: kind, text: text };
    // A choice with the reason typed beside it.
    if (body) out.reason = body;
    return out;
  }
  // Show in order: the picks still among the answers, in pick order, and
  // where the answer up now falls among them (at -1 when it is none of them).
  function pickSteps(picks, present, up) {
    var chosen = (picks || []).filter(function (id) { return (present || []).indexOf(id) >= 0; });
    var at = up == null ? -1 : chosen.indexOf(up), n = chosen.length;
    return { chosen: chosen, at: at, of: n, label: at >= 0 ? (at + 1) + ' of ' + n : '', prev: at > 0 ? chosen[at - 1] : null, next: at >= 0 && at < n - 1 ? chosen[at + 1] : null, first: chosen[0] || null };
  }

  // The results with no names, from check_results, ready to draw:
  //   { kind, total, rows: [{ label, count, share, text }], words:
  //     [{ word, count, size }], dots: [{ x, y }], marks: [{ pts }], note }
  // rows are bars (choice, multi, scale, rank, the first place first for
  // rank); words a cloud, sized one to five; note one line about them.
  function results(check, summary) {
    var kind = kindOf(check), ch = check.choices || [];
    summary = summary || {};
    var total = Number(summary.total) || 0;
    var out = { kind: kind, total: total, rows: [], words: [], dots: [], marks: [], piles: [], cards: [], note: '' };
    if (kind === 'choice' || kind === 'multi' || kind === 'scale') {
      var labels = kind === 'scale' ? scaleLabels(check) : ch;
      var counts = summary.counts || [];
      out.rows = labels.map(function (label, i) {
        var n = Number(counts[i]) || 0;
        return { label: label, count: n, share: total ? Math.round((n / total) * 100) : 0, text: String(n) };
      });
      if (kind === 'multi') out.note = 'Each person could choose more than one.';
      if (kind === 'scale' && total) {
        var sum = out.rows.reduce(function (s, r, i) { return s + r.count * (i + 1); }, 0);
        out.note = 'The middle of the answers is ' + (Math.round((sum / total) * 10) / 10) + ' of ' + check.points + '.';
      }
    } else if (kind === 'rank') {
      var places = summary.places || [], n = ch.length;
      out.rows = ch.map(function (label, i) {
        var at = places[i] == null ? null : Number(places[i]);
        var share = at == null || n < 2 ? 0 : Math.round(((n - at) / (n - 1)) * 100);
        return { label: label, count: at == null ? 0 : at, share: share, text: at == null ? '' : 'about ' + (Math.round(at * 10) / 10) };
      }).sort(function (a, b) { return (a.text ? a.count : 99) - (b.text ? b.count : 99); });
      out.note = 'In the order people put them, on average, first at the top.';
    } else if (kind === 'dot') {
      // Every dot, with nothing about who placed it; one that is not a dot is left out.
      out.dots = (Array.isArray(summary.dots) ? summary.dots : []).map(function (d) { return cleanDots([d], 1); }).filter(Boolean).map(function (d) { return d[0]; });
      if (dotCount(check.points) > 1) out.note = 'Each person could place up to ' + dotCount(check.points) + ' dots.';
    } else if (kind === 'mark') {
      // Every stroke, with nothing about who drew it, in no one's order; one that is not a mark is left out.
      out.marks = (Array.isArray(summary.marks) ? summary.marks : []).map(function (m) { return cleanMarks([m && typeof m === 'object' ? { pts: m.pts } : m], 1); }).filter(Boolean).map(function (m) { return m[0]; }).sort(markOrder);
      if (Number(summary.more) > 0) out.more = Math.floor(Number(summary.more));
      if (markCount(check.points) > 1) out.note = 'Each person could draw up to ' + markCount(check.points) + ' marks.';
    } else if (kind === 'sort') {
      // For each card, how many put it in each pile; the cards people split
      // on most come first, since the disagreements are the discussion.
      out.piles = sortPiles(check);
      var given = Array.isArray(summary.piles) ? summary.piles : [];
      out.cards = sortCards(check).map(function (label, i) {
        var row = Array.isArray(given[i]) ? given[i] : [];
        var counts = out.piles.map(function (p, j) { var c = Number(row[j]); return Number.isInteger(c) && c > 0 ? c : 0; });
        var sum = counts.reduce(function (a, b) { return a + b; }, 0), top = Math.max.apply(null, counts);
        return { label: label, counts: counts, total: sum, split: sum ? 1 - top / sum : 0, at: i };
      }).sort(function (a, b) { return b.split - a.split || a.at - b.at; }).map(function (c) { return { label: c.label, counts: c.counts, total: c.total, split: c.split > 0 }; });
      if (total) out.note = 'The cards people split on come first.';
    } else if (kind === 'weigh') {
      // How many people put each reason on each side, and how much weight they
      // gave it there, in the reasons' own order so nothing moves as answers come.
      out.sides = weighSides(check);
      out.reasons = weighReasons(check);
      out.weights = weightRows(summary.weights, out.reasons.length);
      out.lifted = cleanLifted(check.lifted, out.reasons.length);
      if (total) out.note = balanceSays(out.sides, out.weights, out.lifted);
    } else if (kind === 'spend') {
      // In the places' own order, so nothing moves as stones land.
      out.places = ch.slice();
      out.stones = stoneRows(summary.stones, ch.length);
    } else if (kind === 'tie') {
      out.ideas = ch.slice();
      out.ties = tieRows(summary.ties, ch.length);
    } else if (kind === 'words') {
      var ws = (summary.words || []).filter(function (w) { return w && typeof w.word === 'string'; });
      var top = ws.reduce(function (m, w) { return Math.max(m, Number(w.count) || 0); }, 0);
      out.words = ws.map(function (w) {
        var c = Number(w.count) || 0;
        return { word: w.word, count: c, size: top ? Math.max(1, Math.round((c / top) * 5)) : 1 };
      });
    }
    return out;
  }

  function weightRows(list, n) {
    var out = [];
    for (var i = 0; i < n; i++) {
      var r = Array.isArray(list) && Array.isArray(list[i]) ? list[i] : [];
      out.push([0, 1, 2, 3].map(function (j) { var v = Number(r[j]); return Number.isInteger(v) && v > 0 ? v : 0; }));
    }
    return out;
  }
  function counted(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  // The two questions a teacher can ask at the close of every session,
  // answered privately (the notes' 6.1 and 6.2, item 6; awaiting Ben's
  // review). The teacher reads both before the next session.
  var CLOSING_CHECKS = [
    'What can you decide or judge about your app now that you could not last week?',
    'What is still unclear?'
  ];

  // The trio protocol (the notes' 3.3 and 6.1: the Tuning protocol and
  // Liz Lerman's Critical Response Process, in the course's own words):
  // each builder's turn, in steps, with relative lengths that add up to
  // eight. Data, so the steps can change in one place.
  var TURN = [
    { key: 'ask', name: 'Their question', weight: 1, what: 'The builder says, in a line, what they want to know.' },
    { key: 'show', name: 'Show it, and one decision', weight: 3, what: 'On the real device, and then one decision explained with the agent closed.' },
    { key: 'clarify', name: 'One clarifying question', weight: 1, what: 'Partners ask one question to understand it, not to judge it. “What did you give up?” is a good one.' },
    { key: 'three', name: 'The three questions', weight: 2, what: 'Partners answer where it is going, how it is going, and what is next, while the builder listens.' },
    { key: 'next', name: 'What comes next', weight: 1, what: 'The builder says what they will do next.' }
  ];

  // Each step's length in seconds, so that every builder in the group has
  // a whole turn inside the part's minutes, rounded to quarter minutes and
  // never under thirty seconds.
  function turnSteps(partMinutes, builders) {
    var n = Math.max(1, builders || 1);
    var weights = TURN.reduce(function (s, t) { return s + t.weight; }, 0);
    var unit = (partMinutes * 60) / (n * weights);
    return TURN.map(function (t) {
      return { key: t.key, name: t.name, what: t.what, seconds: Math.max(30, Math.round((t.weight * unit) / 15) * 15) };
    });
  }

  // A rehearsal room's own scenes (R6): one turn's steps, from the rooms
  // scene the teacher planned on the class page (its room_scenes, each a
  // title and minutes), or, for a scene with none, the trio protocol's
  // steps fitted to the scene's minutes. A step named like one of the
  // protocol's keeps that step's line about what happens in it.
  function roomTurn(scene, builders) {
    var planned = scene && scene.config && Array.isArray(scene.config.room_scenes) ? scene.config.room_scenes : [];
    if (planned.length) {
      return planned.slice(0, 20).map(function (r, i) {
        var known = TURN.filter(function (t) { return t.name.toLowerCase() === String(r.title || '').trim().toLowerCase(); })[0];
        return { key: known ? known.key : 'scene-' + i, name: String(r.title || 'Step ' + (i + 1)), what: known ? known.what : '', seconds: Math.max(30, Math.round((Number(r.minutes) || 1) * 60)) };
      });
    }
    return turnSteps(scene && scene.minutes ? scene.minutes : 25, builders);
  }

  // The order builders take their turns in a group: by name, moved along
  // by one each week, so a different person goes first every session. It
  // is the same order on every screen, and nobody's partners change.
  function presentingOrder(people, week) {
    var sorted = (people || []).slice().sort(function (a, b) {
      return String(a.name).toLowerCase().localeCompare(String(b.name).toLowerCase()) || String(a.id).localeCompare(String(b.id));
    });
    if (!sorted.length) return sorted;
    var k = ((Math.max(1, week || 1) - 1) % sorted.length + sorted.length) % sorted.length;
    return sorted.slice(k).concat(sorted.slice(0, k));
  }

  // A builder's newest bring-back from a list already limited to this
  // session's window.
  function latestBringBack(shares, userId) {
    return (shares || []).filter(function (s) { return s.user_id === userId && s.kind === 'bring-back'; })
      .sort(function (a, b) { return b.created_at.localeCompare(a.created_at); })[0] || null;
  }

  function clock(seconds) {
    var s = Math.max(0, Math.round(seconds));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  var lib = {
    classifyLink: classifyLink, itemLabel: itemLabel, queue: queue, canManage: canManage, parseCheck: parseCheck, tally: tally, answerText: answerText, counted: counted, pickedView: pickedView, pickSteps: pickSteps,
    QUESTION_KINDS: QUESTION_KINDS, questionKind: questionKind, kindOf: kindOf, parseQuestion: parseQuestion, questionFields: questionFields,
    sceneQuestion: sceneQuestion, fromScene: fromScene, scaleLabels: scaleLabels, answerRow: answerRow, results: results, DOTS: DOTS, dotCount: dotCount, cleanDots: cleanDots,
    MARKS: MARKS, MARK_POINTS: MARK_POINTS, MARK_STEP: MARK_STEP, markCount: markCount, markPoint: markPoint, cleanMarks: cleanMarks, markOrder: markOrder,
    PILES_MAX: PILES_MAX, CARDS_MAX: CARDS_MAX, sortSize: sortSize, sortPiles: sortPiles, sortCards: sortCards, cleanSort: cleanSort,
    REASONS_MAX: REASONS_MAX, HEFT: HEFT, weighSides: weighSides, weighReasons: weighReasons, cleanWeigh: cleanWeigh, cleanLifted: cleanLifted, balance: balance, balanceSays: balanceSays, ownRows: ownRows, weightRows: weightRows, PLACES_MAX: PLACES_MAX, STONES_MIN: STONES_MIN, STONES_MAX: STONES_MAX, STONES: STONES, stoneCount: stoneCount, cleanSpend: cleanSpend, stoneRows: stoneRows, IDEAS_MAX: IDEAS_MAX, TIES_MAX: TIES_MAX, cleanTies: cleanTies, tieRows: tieRows, toFill: toFill, askFor: askFor, mayUse: mayUse, gathered: gathered, hasAnswer: hasAnswer, seesResults: seesResults, changing: changing, sortStage: sortStage,
    CLOSING_CHECKS: CLOSING_CHECKS, TURN: TURN, turnSteps: turnSteps, roomTurn: roomTurn, presentingOrder: presentingOrder, latestBringBack: latestBringBack, clock: clock
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.LiveLib = lib;
})(typeof globalThis !== 'undefined' ? globalThis : this);
