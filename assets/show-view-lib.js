// The run of show (research/notes/run-of-show-design.md, R1): one way
// to lay out a live session, shared by the Meet add-on's side panel and
// /live/, for the teacher's view and the student's. This file is the
// part with no page in it: the words, the scenes made from the session's
// parts, and which part of the view sits in which scene. assets/show-view.js
// draws it, and tools/test/show-lib.test.mjs tests it.
//
// Each word means one thing everywhere. A session with no run of show of
// its own runs on the five-part hour (CohortLib.agenda), each part given
// the kind of scene it is.
// Words by Claude, awaiting Ben's review.
(function (root) {
  var WORDS = [
    { key: 'show', name: 'Run of show', line: 'The session’s scenes in order. The open one is happening now.' },
    { key: 'scene', name: 'Scene', line: 'One step of the run of show, with its minutes. There is one current scene at a time.' },
    { key: 'cue', name: 'Cue', line: 'Something the leader does in the moment that everyone sees at once, like sending people to their rooms.' },
    { key: 'stage', name: 'Main stage', line: 'The middle of the call, where the current part or a presenter’s work is shown to everyone.' },
    { key: 'presenter', name: 'Presenter', line: 'The person whose work everyone is looking at.' },
    { key: 'audience', name: 'Audience', line: 'Everyone else in that moment, with one thing to do.' },
    { key: 'wings', name: 'Waiting to show work', line: 'Who is ready to present, waiting their turn in the order they asked.' },
    { key: 'rooms', name: 'Rehearsal rooms', line: 'Each trio’s own call, where people present to two partners before anything is shown to the whole class.' },
    { key: 'design', name: 'Design stage', line: 'The part where everyone draws and writes together in one shared space, shown on the main stage.' }
  ];

  // The kinds of scene, each with the one line that says what happens in it.
  var KINDS = {
    talk: { name: 'Talk', line: 'Someone explains, and everyone listens and reads along.' },
    rooms: { name: 'In groups', line: 'Everyone goes to their trio’s room, takes a turn presenting, and comes back when the clock runs out.' },
    'break': { name: 'Break', line: 'A few minutes away from the screen, and then back to the call.' },
    presenter: { name: 'Showing work', line: 'One person shows their work on the main stage, and the audience responds.' },
    design: { name: 'On the board', line: 'Everyone works on the same prompt together, drawing and writing in one shared space.' },
    reflection: { name: 'Writing', line: 'Everyone starts this week’s work before leaving, with help close by.' },
    question: { name: 'Question', line: 'Everyone answers privately, and the leader may show the count.' },
    video: { name: 'Video', line: 'Everyone watches one video together, and the leader plays and pauses it for everyone.' },
    // The six kinds a cohort session gained (migration 20261221010000): the
    // leader's panel puts each on the main stage as the part begins, as a
    // Live presentation does (SessionPlan.messages).
    vote: { name: 'Propose and vote', line: 'Everyone suggests ideas, then votes on them.' },
    site: { name: 'Website', line: 'A website fills the main stage for everyone.' },
    model: { name: 'Interactive model', line: 'An Ideas at Play model that the leader shows, everyone shares, or each person keeps as their own.' },
    card: { name: 'Instructions', line: 'A few words stay on everyone’s screen while they work.' },
    clock: { name: 'Timer', line: 'A countdown on the main stage while people work.' },
    workbook: { name: 'Workbook', line: 'Questions and tables each person fills in on their own screen.' }
  };

  // The five-part hour's parts, as scenes (the same as ShowLib.PART_KIND).
  var PART_KIND = { arrive: 'talk', move: 'talk', show: 'presenter', start: 'reflection', check: 'question' };

  // The parts of a view. Each has its name and one plain line for each
  // side, who may see it (teacher: true means the teacher's view alone),
  // and the kinds of scene it belongs in. One that belongs in no scene,
  // or in a scene that is not happening, waits under "Any time in the
  // show", so nothing is ever out of reach.
  var SLOTS = [
    { key: 'clock', name: 'Now', teacher: false, kinds: '*',
      line: { teacher: 'Its clock, and the cues to start it or move to the next part.', student: 'Where the session is, and how long this part runs.' } },
    { key: 'lead', name: 'Notes for this part', teacher: false, kinds: ['talk', 'rooms'],
      line: { teacher: 'What this part needs from you: last week’s notes while people arrive, and each trio’s order in the rooms.', student: 'What this part asks of you, like your trio’s order and each person’s question.' } },
    { key: 'cue-rooms', name: 'Send to breakouts', teacher: true, kinds: ['rooms'],
      line: { teacher: 'One cue sends every trio to its room with a clock, and one calls them back.' } },
    { key: 'rooms', name: 'The group rooms', teacher: false, kinds: ['rooms'],
      line: { teacher: 'Each room’s turn and step, and which room would like you to visit.', student: 'Whose turn it is in your room, the step you are on, and how to ask for your leader.' } },
    { key: 'brought', name: 'What people built', teacher: false, kinds: ['rooms'],
      line: { teacher: 'Everyone’s build since last session, with what each person wants to know.', student: 'Everyone’s build since last session, so you know what your partners will show.' } },
    { key: 'cue-stage', name: 'Who is presenting', teacher: true, kinds: ['presenter'],
      line: { teacher: 'Name who presents and who responds, so everyone knows whom to watch.' } },
    { key: 'wings', name: 'Waiting to show work', teacher: false, kinds: ['presenter'],
      line: { teacher: 'Who is ready to present, in the order they asked. Put one on the main stage when it is their turn.', student: 'Ask to present here, and see whose turn is next.' } },
    { key: 'design', name: 'The board', teacher: false, kinds: ['design'],
      line: { teacher: 'The shared space for this part, where everyone draws and writes at once.', student: 'The shared space where everyone draws and writes on the same prompt.' } },
    { key: 'cue-card', name: 'A card for everyone', teacher: true, kinds: ['talk', 'design'],
      line: { teacher: 'A few words, and a clock if you want one, on everyone’s view at once.' } },
    { key: 'questions', name: 'Questions', teacher: false, kinds: ['question', 'reflection'],
      line: { teacher: 'Ask everyone a question, see the answers come in, and choose whether to show the count.', student: 'Your leader’s questions.' } },
    { key: 'cue-recording', name: 'Recording', teacher: true, kinds: [],
      line: { teacher: 'Tell everyone the session is being recorded, and when it stops.' } },
    { key: 'cue-talk', name: 'Your own talk', teacher: true, kinds: [],
      line: { teacher: 'Show everyone that the recorder is counting your talk, and keep the share afterwards if you like.' } },
    { key: 'pushed', name: 'Pushed during class', teacher: true, kinds: [],
      line: { teacher: 'What people have pushed to their repositories since the session began.' } },
    { key: 'thread', name: 'The thread', teacher: false, kinds: [],
      line: { teacher: 'This session’s thread on GitHub, for links and questions that should outlast the call.', student: 'This session’s thread on GitHub, for links and questions that should outlast the call.' } },
    { key: 'conversation', name: 'From the conversation', teacher: false, kinds: [],
      line: { teacher: 'The cohort’s newest discussions, so any of them can be opened and shown.', student: 'The cohort’s newest discussions, so any of them can be opened and shown.' } },
    { key: 'path', name: 'Where everyone is in the stages', teacher: false, kinds: [],
      line: { teacher: 'The stages this week’s work comes from.', student: 'The stages this week’s work comes from.' } }
  ];

  function slot(key) { return SLOTS.filter(function (s) { return s.key === key; })[0] || null; }

  // The scenes, from the session's parts ({ key, name, start, minutes,
  // what }), or from its own run of show (fromRows), which already says
  // what kind each scene is.
  function scenes(parts) {
    return (parts || []).map(function (p) {
      var kind = p.kind && KINDS[p.kind] ? p.kind : (PART_KIND[p.key] || 'talk');
      return Object.assign({}, p, { key: p.key, name: p.name, start: p.start, minutes: p.minutes, what: p.what || '', kind: kind, kindName: KINDS[kind].name, kindLine: KINDS[kind].line });
    });
  }

  // ------------------------------------------------------------------
  // Running the show (R3)
  // ------------------------------------------------------------------

  // A session's own run of show (the scenes table, R2) as the view's
  // scenes: each keyed by its id, starting where the one before ends.
  // Rows from the database come in position order; this sorts anyway.
  function fromRows(rows) {
    var at = 0;
    return (rows || []).slice().sort(function (a, b) { return a.position - b.position; }).map(function (r) {
      var m = Number(r.minutes) || 0;
      var s = { key: r.id, id: r.id, name: r.title, kind: r.kind, minutes: m, start: at, what: r.body || '', slides: r.slides || '', config: r.config || {}, goal: r.goal || '', own: true };
      at += m;
      return s;
    });
  }

  // The part each scene stands in for, so the code that knows the hour's
  // parts (what the leader heard while people share their plans, the
  // groups' order, the closing questions) knows a scene of the teacher's
  // own too: a part's own key; the first scene, if it is a talk, as the
  // plans; and otherwise by its kind. Showing work and In groups are both
  // trying each app; the panel tells them apart by kind (AddonLib.panelPlan).
  function partKeyOf(scene, index) {
    if (!scene) return null;
    if (!scene.own) return scene.key;
    if (index === 0 && scene.kind === 'talk') return 'arrive';
    return { rooms: 'show', presenter: 'show', question: 'check', reflection: 'start', 'break': 'break', design: 'move', talk: 'move', video: 'move', vote: 'move', site: 'move', model: 'move', card: 'move', clock: 'move', workbook: 'move' }[scene.kind] || null;
  }

  // The scene happening now, from the show everyone follows: its key, or
  // null before the show begins, or when the scene it names is gone.
  function currentKey(state, list) {
    var key = state && state.current_scene;
    if (!key) return null;
    return (list || []).some(function (s) { return s.key === key; }) ? key : null;
  }

  // The scene before or after this one (delta -1 or 1), staying within
  // the show. With no current scene, forward is the first.
  function step(list, key, delta) {
    list = list || [];
    if (!list.length) return null;
    var i = -1;
    list.forEach(function (s, n) { if (s.key === key) i = n; });
    if (i < 0) return delta > 0 ? list[0].key : null;
    var j = Math.max(0, Math.min(list.length - 1, i + delta));
    return j === i ? null : list[j].key;
  }

  // Seconds left in the current scene, counted from when its clock
  // started (the database's own time), or null when its clock is stopped.
  function secondsLeft(state, scene, nowMs) {
    if (!state || !state.scene_started_at || !scene || !scene.minutes) return null;
    var started = Date.parse(state.scene_started_at);
    if (!isFinite(started)) return null;
    return Math.max(0, Math.ceil((started + scene.minutes * 60000 - nowMs) / 1000));
  }

  // When the current scene's clock runs out, in milliseconds, or null.
  function endsAt(state, scene) {
    if (!state || !state.scene_started_at || !scene || !scene.minutes) return null;
    var started = Date.parse(state.scene_started_at);
    return isFinite(started) ? started + scene.minutes * 60000 : null;
  }

  // What the main stage is told to show, from the show everyone follows,
  // in the panel's own terms (AddonLib.stageView's onStage): null when it
  // follows the current scene.
  function pinOf(state) {
    var stage = state && state.stage;
    if (!stage || stage === 'scene') return null;
    if (stage === 'answers') return { kind: 'check', id: state.stage_ref };
    if (stage === 'presenter') return { kind: 'item', id: state.stage_ref };
    if (stage === 'person') return { kind: 'person', id: state.stage_ref };
    if (stage === 'people') return { kind: 'people', ids: (state.featured || []).slice(0, 8) };
    if (stage === 'apps') return { kind: 'apps', ids: (state.featured || []).slice(0, 3) };
    if (stage === 'room') return { kind: 'room', id: state.stage_ref };
    if (stage === 'answer') return { kind: 'answer', id: state.stage_ref, named: !!state.named };
    if (stage === 'work') return { kind: 'work', id: state.stage_ref, named: !!state.named };
    if (stage === 'welcome' || stage === 'blank' || stage === 'path' || stage === 'rooms' || stage === 'board' || stage === 'doc') return { kind: stage };
    return null;
  }

  // And back: the change to the show for pinning something on the main
  // stage (onStage), or for following the scene again (null).
  function stageChange(onStage) {
    if (!onStage) return { stage: 'scene', stage_ref: null };
    if (onStage.kind === 'check') return { stage: 'answers', stage_ref: onStage.id };
    if (onStage.kind === 'item') return { stage: 'presenter', stage_ref: onStage.id };
    if (onStage.kind === 'person') return { stage: 'person', stage_ref: onStage.id };
    if (onStage.kind === 'people') return { stage: 'people', stage_ref: null, featured: (onStage.ids || []).slice(0, 8) };
    if (onStage.kind === 'apps') return { stage: 'apps', stage_ref: null, featured: (onStage.ids || []).slice(0, 3) };
    if (onStage.kind === 'room') return { stage: 'room', stage_ref: onStage.id };
    if (onStage.kind === 'answer') return { stage: 'answer', stage_ref: onStage.id, named: !!onStage.named };
    if (onStage.kind === 'work') return { stage: 'work', stage_ref: onStage.id, named: !!onStage.named };
    if (['welcome', 'blank', 'path', 'rooms', 'board', 'doc'].indexOf(onStage.kind) >= 0) return { stage: onStage.kind, stage_ref: null };
    return { stage: 'scene', stage_ref: null };
  }

  // While breakout rooms run or are coming back, the main stage keeps the
  // rooms' views (The rooms, a room put up) when the leader moves to a part:
  // Start the session, Next, or a line of the run of show is not a choice of
  // what the stage shows (ADDON-DESIGN.md, The rooms, rule 9; real call,
  // December 4, 2026). phase: 'running', 'back', or null.
  function keepsStage(onStage, phase) {
    return !!(onStage && (onStage.kind === 'rooms' || onStage.kind === 'room') && (phase === 'running' || phase === 'back'));
  }
  // The change to the show for going to a scene: the stage follows it again,
  // unless keep says the stage stays where it is.
  function goChange(key, slide, keep) {
    var change = { current_scene: key, slide: slide || 0 };
    if (!keep) { change.stage = 'scene'; change.stage_ref = null; }
    return change;
  }

  // ------------------------------------------------------------------
  // The wings and the presenter (R7)
  // ------------------------------------------------------------------

  // Whose work is on the main stage, for the person reading: the
  // presenter's name and what they are showing, and, for everyone else,
  // the audience's part from the current presenter scene. Null when no
  // one's work is on the stage. items: live_queue rows; labelOf(item):
  // LiveLib.itemLabel; nameOf(id): a name.
  function onStageNow(state, items, scene, meId, nameOf, labelOf) {
    var pin = pinOf(state);
    if (!pin || pin.kind !== 'item') return null;
    var item = (items || []).filter(function (i) { return i.id === pin.id; })[0];
    if (!item) return null;
    var mine = item.user_id === meId;
    var c = scene && scene.kind === 'presenter' ? scene.config || {} : {};
    var name = mine ? 'You' : nameOf(item.user_id);
    return {
      id: item.id, mine: mine, who: name, what: labelOf ? labelOf(item) : item.url, url: item.url, note: item.note || null,
      line: mine ? 'You are presenting. Everyone sees your work on the main stage.' : name + ' is presenting.',
      audience: !mine && c.prompt ? c.prompt : null
    };
  }

  // Who comes up next from the wings: the first still waiting, in the
  // order they asked, other than whoever is on the stage now.
  function nextFromWings(items, onStageId) {
    return (items || []).filter(function (i) { return i.state !== 'shown' && i.id !== onStageId; })
      .sort(function (a, b) { return String(a.created_at).localeCompare(String(b.created_at)); })[0] || null;
  }

  // The audience's part for the main stage itself, from the current
  // scene when it is a presenter scene.
  function audienceOf(scene) {
    return scene && scene.kind === 'presenter' && scene.config && scene.config.prompt ? String(scene.config.prompt) : null;
  }

  // A scene in the shape the class builder keeps it in (ShowLib's
  // stagePreview and problem read this), for a scene of either kind.
  function asRow(scene) {
    if (!scene) return null;
    return { kind: scene.kind, title: scene.name, minutes: scene.minutes, body: scene.what || null, config: scene.config || {} };
  }

  // The words a teacher edits for a scene in the moment, as the form
  // starts: title, minutes, what the main stage says, the prompt, and a
  // question's choices one to a line.
  function editFields(scene) {
    var c = (scene && scene.config) || {};
    return {
      title: scene ? scene.name || '' : '', minutes: scene ? String(scene.minutes || '') : '',
      body: scene ? scene.what || '' : '', prompt: c.prompt || '', options: (c.options || []).join('\n')
    };
  }

  // Which of those words a kind of scene has: every scene has a title,
  // minutes, and words for the stage; some have a prompt; a question has
  // choices, unless it is of a kind that has none (a scale, a few words,
  // their own words; its kind is changed on the class page).
  function editable(kind, config) {
    var qk = config && config.kind;
    return {
      prompt: ['presenter', 'question', 'rooms', 'reflection'].indexOf(kind) >= 0,
      slides: ['talk', 'reflection'].indexOf(kind) >= 0,
      options: kind === 'question' && (!qk || qk === 'choice' || qk === 'multi' || qk === 'rank')
    };
  }

  // The change to save for a scene from the form's words, and the first
  // problem with it as a sentence (ShowLib.problem, passed in so this
  // stays testable), or null. A prompt or choices the kind does not use
  // are left out; the rest of the scene's configuration (a room's own
  // scenes, a template) is kept as it was.
  function edited(scene, fields, show) {
    var have = editable(scene.kind, scene.config);
    var config = Object.assign({}, scene.config || {});
    if (have.prompt) { var p = String(fields.prompt || '').trim(); if (p) config.prompt = p; else delete config.prompt; }
    if (have.options) {
      var opts = String(fields.options || '').split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
      if (opts.length) config.options = opts; else delete config.options;
    }
    var change = {
      title: String(fields.title || '').trim(),
      minutes: Number(String(fields.minutes || '').trim()),
      body: String(fields.body || '').trim() || null,
      config: config
    };
    var problem = show && show.problem ? show.problem(Object.assign({ kind: scene.kind }, change)) : null;
    return { change: change, problem: problem };
  }

  // A scene with the form's words in place, for the teacher's own main
  // stage while they type, before anyone else sees it.
  function draft(scene, fields) {
    var e = edited(scene, fields, null).change;
    return Object.assign({}, scene, { name: e.title || scene.name, minutes: e.minutes > 0 ? e.minutes : scene.minutes, what: e.body || '', config: e.config });
  }

  // The scenes with where each stands: done, now, next, or later. With no
  // current scene (before the session), the first is next.
  function timeline(parts, currentKey) {
    var list = scenes(parts);
    var at = -1;
    list.forEach(function (s, i) { if (s.key === currentKey) at = i; });
    return list.map(function (s, i) {
      var state = at < 0 ? (i === 0 ? 'next' : 'later') : i < at ? 'done' : i === at ? 'now' : i === at + 1 ? 'next' : 'later';
      return Object.assign({}, s, { state: state });
    });
  }

  // Which parts of the view sit in the current scene, in order, and which
  // wait under "Any time in the show". available: the slot keys this page
  // has; teaching: the teacher's view.
  function layout(parts, currentKey, opts) {
    opts = opts || {};
    var have = opts.available || SLOTS.map(function (s) { return s.key; });
    var current = scenes(parts).filter(function (s) { return s.key === currentKey; })[0] || null;
    var now = [], anytime = [];
    SLOTS.forEach(function (s) {
      if (have.indexOf(s.key) < 0) return;
      if (s.teacher && !opts.teaching) return;
      var here = s.kinds === '*' || (current && s.kinds.indexOf(current.kind) >= 0);
      (here ? now : anytime).push(s.key);
    });
    return { now: now, anytime: anytime, kind: current ? current.kind : null };
  }

  // A part of the view's name and its one line, for this side.
  function slotText(key, teaching) {
    var s = slot(key);
    if (!s) return { name: key, line: '' };
    return { name: s.name, line: (teaching ? s.line.teacher : s.line.student) || s.line.teacher || '' };
  }

  // The scene after this one, or null at the end.
  function nextScene(parts, currentKey) {
    var list = scenes(parts);
    for (var i = 0; i < list.length; i++) if (list[i].key === currentKey) return list[i + 1] || null;
    return list[0] || null;
  }

  // "25 min", "1 min", or "" for none.
  function minutesText(n) { return typeof n === 'number' && n > 0 ? n + ' min' : ''; }

  // "12:30 left" or "Time is up" for a clock, or "" with none.
  function leftText(seconds) {
    if (seconds == null) return '';
    if (seconds <= 0) return 'Time is up';
    var m = Math.floor(seconds / 60), s = seconds % 60;
    return m + ':' + (s < 10 ? '0' : '') + s + ' left';
  }

  var lib = {
    WORDS: WORDS, KINDS: KINDS, PART_KIND: PART_KIND, SLOTS: SLOTS, scenes: scenes, timeline: timeline, layout: layout, slotText: slotText, nextScene: nextScene, minutesText: minutesText,
    fromRows: fromRows, partKeyOf: partKeyOf, currentKey: currentKey, step: step, secondsLeft: secondsLeft, endsAt: endsAt,
    pinOf: pinOf, stageChange: stageChange, keepsStage: keepsStage, goChange: goChange, onStageNow: onStageNow, nextFromWings: nextFromWings, audienceOf: audienceOf, asRow: asRow, editFields: editFields, editable: editable, edited: edited, draft: draft, leftText: leftText
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.ShowViewLib = lib;
})(typeof globalThis !== 'undefined' ? globalThis : this);
