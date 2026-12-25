// The leader's Session tab is the part on now (ADDON-DESIGN.md, December 3,
// 2026). What the card holds is decided here, once, for every panel: a
// cohort's (addon.js) and an open room's (open-room.js) both ask these
// functions, and PartCard (assets/part-card.js) draws the answers.
// Tested in tools/test/part-card-lib.test.mjs.
(function (root) {
  // A part's kind, as the card treats it. A cohort's scenes and an open
  // room's session parts name their kinds differently; the card has one word
  // for each kind of action.
  var CARD_KIND = {
    talk: 'slides', reflection: 'writing', question: 'question', design: 'board', draw: 'board',
    rooms: 'rooms', groups: 'rooms', presenter: 'show', 'break': 'break', video: 'video',
    vote: 'vote', site: 'page', model: 'page', card: 'card', clock: 'clock', workbook: 'workbook'
  };
  function cardKind(part) {
    if (!part) return null;
    var k = CARD_KIND[part.kind] || 'other';
    // A part of another kind that carries slides still steps through them.
    if (k === 'other' && part.slides) return 'slides';
    return k;
  }

  // The kind's word in the run of show: short, one per kind.
  var KIND_WORD = {
    slides: 'Slides', writing: 'Writing', question: 'Question', board: 'Board', rooms: 'Rooms', show: 'Showing',
    'break': 'Break', video: 'Video', vote: 'Vote', page: 'Website', card: 'Instructions', clock: 'Timer', workbook: 'Workbook', other: 'Part'
  };
  // A model shares a website's card but is named for what it is.
  function kindWord(part) { return part && part.kind === 'model' ? 'Model' : KIND_WORD[cardKind(part)] || 'Part'; }

  // The heading over the part's own actions on the leader's card: what the
  // leader sees on now, by its kind, with its icon (ADDON-DESIGN.md, "Controls
  // in the panel"; Ben, December 4, 2026: "Why are we using words like 'this
  // part' ... in the sidebar?"). kind: a card kind; part: the part, when known.
  var KIND_HEAD = {
    slides: ['Slides', 'presentation'], writing: ['Writing', 'pencil-simple'], question: ['Question', 'question'], board: ['Board', 'palette'],
    rooms: ['Breakout rooms', 'users-three'], show: ['Showing work', 'app-window'], 'break': ['Break', 'clock'], video: ['Video', 'play'],
    vote: ['Propose and vote', 'lightbulb'], page: ['Website', 'globe-simple'], card: ['Instructions', 'megaphone'], clock: ['Timer', 'timer'],
    workbook: ['Workbook', 'book-open-text']
  };
  function kindHead(kind, part) {
    if (part && part.kind === 'model') return { text: 'Interactive model', icon: 'cube' };
    var h = KIND_HEAD[kind];
    return h ? { text: h[0], icon: h[1] } : { text: 'On now', icon: 'play' };
  }

  // Which kind heads the card: the part on now, never what an earlier part
  // left behind (Ben's real call, December 4, 2026: after a closed question,
  // In groups was headed "Question"). shown: the kind of what the room shows
  // (or null); part: the planned part on now, if any; o.rooms: rooms or groups
  // are running; o.closed: the question shown has closed. Rooms head the card
  // through their whole part, whatever the stage holds (a closed question's
  // answer, the part's own instructions). A closed question's answer heads it
  // only in its own part; in another part, that part's kind does, and Read the
  // answers stays below.
  function nowKind(shown, part, o) {
    o = o || {};
    var pk = part ? cardKind(part) : null;
    if (o.rooms || pk === 'rooms') return 'rooms';
    if (shown === 'question' && o.closed && pk && pk !== 'question' && pk !== 'writing' && KIND_HEAD[pk]) return pk;
    return shown || null;
  }

  // A part's own actions, by its kind and where it stands now.
  // st: { asked, open, revealed, short, boardUp, slide: { at, count } }.
  // Each action: { id, label }. Ids the panel does not know are skipped there.
  function actions(kind, st) {
    st = st || {};
    if (kind === 'question' || kind === 'writing') {
      if (!st.asked) return [{ id: 'open', label: 'Open the question' }];
      // Closed before it was shown, it can still be shown.
      if (!st.open) return [{ id: 'reopen', label: 'Open it again' }].concat(st.revealed === false && !st.short && kind === 'question' ? [{ id: 'reveal', label: 'Reveal answers' }] : []);
      var out = [];
      if (!st.short && kind === 'question') out.push({ id: 'reveal', label: st.revealed ? 'Hide answers' : 'Reveal answers' });
      out.push({ id: 'close', label: 'Close' });
      return out;
    }
    // Slides step from the bar's Next and the thumbnails (One card, one
    // button): no Previous and Next slide of their own.
    if (kind === 'slides') return [];
    if (kind === 'board') return [st.boardUp ? { id: 'board-down', label: 'Take the board down' } : { id: 'board-up', label: 'Open the board' }];
    // Rooms, a video, and the rest bring their own controls: the breakout
    // tool, VideoPart, the open room's own.
    return [];
  }

  // The run of show, compact: one line per part. at: the current part's index,
  // or -1 before the session. done: keys finished (or, with none given, every
  // part before the current one).
  function runOfShow(parts, at, done) {
    var list = parts || [];
    var finished = done || null;
    return list.map(function (p, i) {
      var state = i === at ? 'now' : (finished ? finished.indexOf(p.key) >= 0 : at >= 0 && i < at) ? 'done' : i === at + 1 ? 'next' : 'later';
      return { key: p.key, n: i + 1, kind: kindWord(p), title: p.name || p.title || 'Part ' + (i + 1), minutes: typeof p.minutes === 'number' && p.minutes > 0 ? p.minutes + ' min' : '', state: state };
    });
  }

  // Whether to ask before leaving the part: its question is open and not
  // everyone who has the panel open has answered.
  function answersComing(st) {
    st = st || {};
    return !!(st.open && st.here > 0 && (st.answered || 0) < st.here);
  }
  function leaveWords(st, title) {
    return (st.answered || 0) + ' of ' + st.here + tabWord(st) + ' answered. Go to ' + (title || 'that part') + '?';
  }
  // An open room counts tabs; its words say the number and a tooltip says what it counts (Ben, December 5, 2026).
  function tabWord() { return ''; }
  var TAB_TIP = 'Counts browser tabs with this session open, not people.';

  // How many have Human Shaped open, said only once someone does (D1: "0 of
  // 0 have Human Shaped open" before anyone arrived read as broken).
  // A call guest with it open is counted in the same words, apart from the
  // members (Controls in the panel, rule 11; final real-call recheck,
  // December 4, 2026: "1 of 1 have Human Shaped open, 1 answered, 1 guest.").
  function openLine(counts, asking, guests) {
    var c = counts || {}, g = Number(guests) || 0;
    var gw = g + (g === 1 ? ' guest' : ' guests');
    if (!c.here && !g) return '';
    var line = !c.here ? gw + (g === 1 ? ' has' : ' have') + ' Human Shaped open'
      : c.here + ' of ' + c.total + (g ? ' members and ' + gw : '') + ' have Human Shaped open';
    if (asking && c.here) line += ', ' + (c.answered || 0) + ' answered';
    return line;
  }

  // The room as this part needs it, as a status (ADDON-DESIGN.md, Controls in
  // the panel, rule 11): each count a meter (n of `of`, drawn with a bar), who
  // has not opened it as faces, and ready and help as badges whose words are
  // their tooltip, since each person is a row of their own below.
  // r: { open, total, guests (call guests with it open), missing (names), asking, answered, here, ready, help,
  // dots (the question is Put a dot on it), marks (Mark it up), sorts (Sort
  // into groups), weighs (Weigh it up), spends (Place your stones), ties (Tie ideas together), tabs (an open room: here counts tabs, not people; see
  // RoomLib.here) }.
  function roomLines(r) {
    r = r || {};
    var out = [];
    if (r.open) out.push({ key: 'open', as: 'meter', icon: 'sidebar-simple', n: r.open, of: r.total || r.open, text: openLine({ here: r.open, total: r.total || r.open }, false, r.guests) });
    if (r.asking && r.here) out.push({ key: 'answers', as: 'meter', icon: 'check-circle', n: r.answered || 0, of: r.here, text: (r.answered || 0) + ' of ' + r.here + tabWord(r) + (r.dots ? ' placed dots' : r.marks ? ' marked' : r.sorts ? ' sorted' : r.weighs ? ' weighed in' : r.spends ? ' placed stones' : r.ties ? ' tied ideas' : ' answered'), tip: r.tabs ? TAB_TIP : '' });
    if (r.open && r.missing && r.missing.length) out.push({ key: 'missing', as: 'faces', icon: null, names: r.missing.slice(), text: 'Not open yet' });
    if (r.ready) out.push({ key: 'ready', as: 'badge', icon: 'hand-palm', n: r.ready, text: 'Ready to show: ' + r.ready });
    if (r.help) out.push({ key: 'help', as: 'badge', icon: 'hand-waving', n: r.help, text: 'Asking for help: ' + r.help });
    return out;
  }

  // Before the session: the stage, and recording, each on or off.
  // b: { stageOn, canStage, recording, canRecord }.
  function beforeRows(b) {
    b = b || {};
    var rows = [];
    if (b.canStage !== false) rows.push({ id: 'stage', label: 'Main stage', icon: 'projector-screen', on: !!b.stageOn, act: b.stageOn ? null : 'Open' });
    if (b.canRecord) rows.push({ id: 'record', label: 'Recording', icon: 'record', on: !!b.recording, act: b.recording ? 'Stop' : 'Start' });
    return rows;
  }

  // The leader's recording chip (ADDON-DESIGN.md, "Say when the session is
  // not recording"; Ben chose "Last session + recording warning", December 9,
  // 2026): from the start of a cohort session until its recorder runs, Not
  // recording with Record; then Recording. A panel with no recorder (an open
  // room, a Drive session) has neither.
  function recordChip(r) {
    r = r || {};
    if (r.recording) return { text: 'Recording', on: true };
    if (!r.canRecord || !r.started) return null;
    // At the chip's compact size (One card, one button): the action alone,
    // its words "Not recording" its tooltip and aria-label.
    return { text: 'Not recording', warn: true, act: 'Record', compact: true };
  }

  // The part on the Plan page, in a new tab: its own address when the part is
  // one of the session's own scenes, or else the session's plan.
  function planHref(slug, number, part) {
    var u = '/session/?c=' + encodeURIComponent(slug || '') + '&s=' + encodeURIComponent(number) + '&t=plan';
    return part && part.own && part.id ? u + '&part=' + encodeURIComponent(part.id) : u;
  }

  // Tools holds only what belongs to no part, grouped: Stage, Unplanned,
  // Session (ADDON-DESIGN.md, rule 6).
  var TOOL_GROUP = {
    'Main stage': 'stage', 'A card for everyone': 'stage', 'Put up instructions': 'stage', 'Instructions': 'stage', 'Clear stage': 'stage',
    'Recording': 'session', 'Record the session': 'session'
  };
  var GROUPS = [{ key: 'stage', title: 'Stage' }, { key: 'unplanned', title: 'Any time' }, { key: 'session', title: 'Session' }];
  function toolGroup(name) { return TOOL_GROUP[name] || 'unplanned'; }
  // items: [{ name, ... }] in the order they come; the groups keep that order
  // inside them, and a group with nothing in it is left out.
  function groupTools(items) {
    return GROUPS.map(function (g) {
      return { key: g.key, title: g.title, items: (items || []).filter(function (x) { return toolGroup(x.name) === g.key; }) };
    }).filter(function (g) { return g.items.length; });
  }

  // The speaker notes, as paragraphs.
  function sayParagraphs(text) {
    return String(text || '').split(/\n{2,}/).map(function (x) { return x.trim(); }).filter(Boolean);
  }

  // Where the breakout tool sits on the leader's card (ADDON-DESIGN.md, The
  // rooms, rule 10): running rooms are always where the leader can reach
  // them, under This part once the session has begun and under Before you
  // start until then (the real call of December 4, 2026 launched from Tools
  // before Start the session, and the running list went nowhere); a rooms
  // part holds the tool ready to launch; otherwise it stays in Tools (null).
  // r: { running, started, roomsPart }.
  function roomsHome(r) {
    r = r || {};
    if (r.running) return r.started ? 'part' : 'before';
    if (r.roomsPart && r.started) return 'part';
    return null;
  }

  // The Session tab: one card, one button (ADDON-DESIGN.md; Ben chose "A:
  // One card, one button", December 9, 2026). The frame's second line says
  // where the session is ("1 of 6") and what the stage holds ("Stage: slide
  // 2 of 3"), in a few words and the lexicon's.
  function stepWords(at, count) {
    var n = Number(count) || 0;
    if (!n) return '';
    if (at == null || at < 0) return n === 1 ? '1 part' : n + ' parts';
    return (at + 1) + ' of ' + n;
  }
  // o: { closed, panels (no main stage; each panel holds it), says (AddonLib.stageSays, short), slide: { at, count } }.
  var OWN = { 'This part\u2019s slides': 'slides', 'This part\u2019s slide': 'the slide', 'This part\u2019s title': 'the title', 'This part\u2019s document': 'the document' };
  function stageWords(o) {
    o = o || {};
    if (o.closed) return 'Stage: closed';
    var says = String(o.says || ''), slides = /^This part\u2019s slides?$/.test(says);
    var w = slides && o.slide && o.slide.count > 0 ? 'slide ' + (o.slide.at + 1) + ' of ' + o.slide.count
      : OWN[says] || says.replace(/^(The|A|An|One|Nothing|Your|Drawing|Apps|Where) /, function (m) { return m.toLowerCase(); }).replace(/^Nothing$/, 'nothing');
    return (o.panels ? 'In panels: ' : 'Stage: ') + (w || 'nothing yet');
  }

  // What a cohort leader's card holds under the part (ADDON-DESIGN.md, "A
  // leader ends the session"): 'end' on the last part, or on any part once
  // the session is past its time; 'ended' once ended; otherwise nothing.
  // o: { teaching, known (the database can record it), started (a part is
  // on), early (more than ten minutes before the session), at, count, over
  // (past its time), rooms (breakouts running), ended }
  function endRow(o) {
    o = o || {};
    if (!o.teaching) return null;
    if (o.ended) return 'ended';
    if (!o.known || !o.started || o.early || o.rooms) return null;
    return o.over || (o.count > 0 && o.at === o.count - 1) ? 'end' : null;
  }

  // The bar's one button always reads Next, with a small line under it that
  // says what the press does. step: the panel's own next step ({ label,
  // disabled }); ctx: { stops (SlidesLib frames), at (the stop on now) }. A
  // part's own action that takes the filled role (Close the question) keeps
  // its exact words, with no line under it (Controls in the panel, rule 12).
  function nextButton(step, ctx) {
    if (!step) return null;
    ctx = ctx || {};
    var label = String(step.label || ''), dis = !!step.disabled, sub = null, m;
    var head = null;
    if ((m = /^Start: (.+)$/.exec(label))) { sub = m[1]; head = 'Start'; }
    else if ((m = /^Next: (.+)$/.exec(label))) sub = m[1];
    else if ((m = /^Show: (.+)$/.exec(label))) sub = m[1];
    else if (label === 'Next slide' || label === 'Next point') {
      var list = ctx.stops || [], i = ctx.at, nx = list[i + 1];
      if (nx && list[i]) {
        if (nx.slide === list[i].slide) {
          var pts = list.filter(function (x) { return x.slide === nx.slide; });
          sub = 'Point ' + (pts.indexOf(nx) + 1) + ' of ' + pts.length;
        } else {
          var count = 0, seen = {};
          list.forEach(function (x) { if (!seen[x.slide]) { seen[x.slide] = 1; count++; } });
          sub = 'Slide ' + (nx.slide + 1) + ' of ' + count;
        }
      } else sub = label === 'Next slide' ? 'The next slide' : 'The next point';
    }
    else if (label === 'Next part') sub = 'The next part';
    else if (['Open the main stage', 'Start the session', 'Start the slides', 'Back to the slides', 'Last part', 'Last slide'].indexOf(label) >= 0) sub = label;
    if (sub == null) return { label: label, sub: '', aria: label, disabled: dis };
    // A part named in the line carries its kind's icon (the run of show's words).
    var icon = step.kind && /^(Start|Next): /.test(label) ? kindHead(cardKind({ kind: step.kind }), { kind: step.kind }).icon : null;
    var out = { label: head || 'Next', sub: sub, aria: (head || 'Next') + ': ' + sub, disabled: dis };
    if (icon) out.icon = icon;
    return out;
  }

  // ------------------------------------------------------------------
  // A Live presentation's leader controls (research/inroom/LEADER-DESIGN.md).
  // Only a room in person asks for these; a Meet or Zoom panel never does.
  // ------------------------------------------------------------------

  // The header's second line: where the session is, in plain words (L1).
  function liveStepWords(at, count, kind, o) {
    o = o || {};
    var n = Number(count) || 0;
    if (o.wrapping) return 'After part ' + n + ' of ' + n;
    if (at == null || at < 0) return n + (n === 1 ? ' part' : ' parts') + ' · Not started';
    return 'Part ' + (at + 1) + ' of ' + n + (kind ? ' · ' + kind : '');
  }
  // "Slides: Plain slides"; a title that is its kind word is said once.
  function kindTitle(kindWord, title) {
    var a = String(kindWord || '').replace(/\s+/g, '').toLowerCase(), b = String(title || '').replace(/\s+/g, '').toLowerCase();
    return !kindWord || a === b ? String(title || '') : kindWord + ': ' + title;
  }

  // The two facts the Now card draws, and the meter (section 6). One home for the words.
  // c: { slide: { at, count }, clock (a clock is running), neighbor (its clock's words), tablesUp, model, answered, quizLive: { right, answered } }
  function liveFacts(room, c) {
    room = room || {}; c = c || {};
    var q = room.question, show = room.show, n = room.phones || 0, now = c.now == null ? Date.now() : c.now;
    var neighbor = !!(room.neighbor && room.neighbor.endsAt > now);
    var proj, pw;
    if (room.codeUp === true) proj = 'The code';
    else if (room.calm === true) proj = 'Look up';
    else if (neighbor) proj = 'Turn to your neighbor' + (c.neighbor ? ', ' + c.neighbor : '');
    else if (room.photos && room.photos.shown > 0) proj = 'Photos';
    else if (c.tablesUp) proj = 'Table groups, until ended';
    else if (show === 'welcome') proj = 'The welcome and the code';
    else if (show === 'slides') proj = c.slide && c.slide.count ? 'Slide ' + (c.slide.at + 1) + ' of ' + c.slide.count : 'Slides';
    else if (show === 'card') proj = c.clock ? 'Instructions and the clock' : 'Instructions';
    else if (show === 'question') proj = q && q.reveal ? 'The question and answers' : 'The question';
    else if (show === 'answer') proj = 'One answer';
    else if (show === 'board') proj = 'Propose and vote';
    else if (show === 'draw') proj = 'Drawing together';
    else if (show === 'page') proj = c.model ? 'A model' : 'A website';
    else if (show === 'workbook') proj = 'Answer on your own screen';
    else if (show === 'video') proj = 'A video';
    else if (show === 'rooms') proj = 'The rooms';
    else proj = 'Nothing';
    var none = !(room.projectors > 0);
    if (room.calm === true) pw = 'calm';
    else if (neighbor) pw = 'talking';
    else if (room.photos && room.photos.open) pw = 'taking photos';
    else if (room.tables) pw = 'their table';
    else if (show === 'question' || show === 'answer') pw = q && q.open ? 'answering' : 'answered';
    else if (show === 'card') pw = 'the instructions';
    else if (show === 'workbook') pw = 'the workbook';
    else if (show === 'board') pw = 'proposing';
    else if (show === 'draw') pw = 'drawing';
    else if (show === 'page') pw = c.model ? 'a model' : 'a website';
    else if (show === 'video') pw = 'a video';
    else pw = 'waiting';
    var meter = null;
    if (n > 0 && c.quizLive && c.quizLive.answered) meter = { n: c.quizLive.right, of: c.quizLive.answered, text: c.quizLive.right + ' of ' + c.quizLive.answered + ' right' };
    else if (n > 0 && (show === 'question' || show === 'answer') && q) meter = { n: c.answered || 0, of: n, text: (c.answered || 0) + ' of ' + n + ' answered' };
    else if (n > 0 && show === 'workbook' && room.workbook) meter = { n: room.wbCount || 0, of: n, text: (room.wbCount || 0) + ' of ' + n + ' answered' };
    return {
      projector: { label: 'Projector', value: none ? 'Not connected' : proj, warn: none, shows: proj },
      phones: { label: 'Phones', value: n ? n + ' joined, ' + pw : 'None joined yet' },
      meter: meter
    };
  }

  // The Now card's actions: the first tonal, the rest outline, three at most (L5, section 6).
  // st: { kind, calm, clock (a clock is running), open, revealed, short, again (round one of a kind that can go round),
  // quizSteps (the non-primary quiz moves), standings, kept (a Drive record is kept), shown (the answer is up) }
  function liveActions(kind, st) {
    st = st || {};
    var out = [], look = st.calm ? null : { id: 'look', label: 'Look up' };
    var reveal = st.short ? null : { id: 'reveal', label: st.revealed ? 'Hide answers' : 'Reveal answers' };
    if (kind === 'card') {
      if (st.clock) out.push({ id: 'stop-clock', label: 'Stop the clock' });
      out.push({ id: 'take-down', label: 'Take it down' });
    } else if (kind === 'question') {
      if (st.quizSteps) (st.quizSteps || []).forEach(function (x) { out.push({ id: 'quiz-' + x.id, label: x.label }); });
      else {
        if (!st.open && st.again) out.push({ id: 'ask-again', label: 'Ask again' });
        if (reveal) out.push(reveal);
      }
    } else if (kind === 'workbook') {
      if (!st.kept) out.push({ id: 'save-answers', label: 'Save answers to my Drive' });
    }
    if (look) out.push(look);
    return out.slice(0, 3);
  }

  // The bar's words in a Live presentation: the exact move, then what it leads to or the count (L2).
  // step: RoomLib.nextStep; c: { answered, phones, quizText }
  function liveBar(step, c) {
    if (!step) return null;
    c = c || {};
    var label = String(step.label || ''), m, out;
    if ((m = /^(Start|Next): (.+)$/.exec(label))) {
      out = { label: m[1], sub: kindTitle(step.kindWord, m[2]), disabled: false };
      out.aria = out.label + ': ' + out.sub;
      if (step.kind) out.icon = kindHead(cardKind({ kind: step.kind }), { kind: step.kind }).icon;
      return out;
    }
    if (step.act === 'close' || step.act === 'quiz') {
      var sub = step.sub != null ? step.sub : (c.quizText || (c.phones > 0 ? (c.answered || 0) + ' of ' + c.phones + ' answered' : ''));
      return { label: label, sub: sub, aria: label + (sub ? ': ' + sub : ''), disabled: false };
    }
    if (step.act === 'wrap') return { label: 'Wrap up', sub: 'Recap and end', aria: 'Wrap up: Recap and end', disabled: false };
    if (step.act === 'arm') return { label: label, sub: 'Ends it for everyone', aria: label + ': Ends it for everyone', disabled: false };
    if (step.act === 'end') return { label: label, sub: 'Press again to end for everyone', aria: label + ': Press again to end for everyone', disabled: false, danger: true };
    return nextButton(step, c);
  }

  // Everyone opens only when it has something to act on: answers coming,
  // someone ready to show, or someone asking for help (or o.more, rows of
  // its own below). Otherwise it is one line: who is here.
  function everyone(lines, o) {
    var list = lines || [], full = !!(o && o.more);
    var open = null;
    list.forEach(function (x) { if (x.key === 'answers' || x.key === 'ready' || x.key === 'help') full = true; if (x.key === 'open') open = x; });
    var line = '';
    if (open) {
      var g = /and (\d+) guests?/.exec(open.text || '');
      line = open.n + ' of ' + open.of + ' here' + (g ? ', ' + g[1] + (g[1] === '1' ? ' guest' : ' guests') : '');
    }
    return { full: full, line: line };
  }

  // Whether the stage shows the board now (the part's own board, or one put
  // up): the board part's controls follow the stage, never only the pin
  // (H1: Take the board down while the stage showed the part's slides).
  function boardOn(view) {
    return !!(view && view.mode === 'scene' && view.scene && view.scene.board);
  }

  var lib = {
    stepWords: stepWords, stageWords: stageWords, liveStepWords: liveStepWords, kindTitle: kindTitle, liveFacts: liveFacts, liveActions: liveActions, liveBar: liveBar, nextButton: nextButton, endRow: endRow, everyone: everyone, boardOn: boardOn,
    cardKind: cardKind, kindWord: kindWord, kindHead: kindHead, nowKind: nowKind, actions: actions, runOfShow: runOfShow, answersComing: answersComing, leaveWords: leaveWords,
    openLine: openLine, roomLines: roomLines, beforeRows: beforeRows, recordChip: recordChip, planHref: planHref, toolGroup: toolGroup, groupTools: groupTools,
    sayParagraphs: sayParagraphs, roomsHome: roomsHome, GROUPS: GROUPS
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.PartCardLib = lib;
})(typeof globalThis !== 'undefined' ? globalThis : this);
