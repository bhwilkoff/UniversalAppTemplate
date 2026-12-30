// An open room's side panel (ADDON-DESIGN.md, "Open rooms"): any Meet call that
// is not a cohort's. OpenRoom.mount({ root, code, side, name, member, signIn })
// draws into [data-state="open"]. The room itself lives in tools/rooms; what
// stays here is the host's own talk, notes, and repository, in this browser.
(function () {
  var R = window.RoomLib, SL = window.SlidesLib, L = window.LiveLib, RX = window.ReactLib, A = window.AddonLib;
  // The open room's words (PanelWords): no app, GitHub, cohort, or repository.
  var W = window.PanelWords.words('open');
  // A room in a Zoom meeting (ADDON-DESIGN.md, "In Zoom"): Zoom moves people
  // between its rooms, so no link to a Meet call is ever drawn.
  var IN_ZOOM = /[?&](in|from)=zoom(&|$)/.test(location.search);
  var TALK = 'hs-room-talk', REPO = 'hs-room-repo', EDIT = 'hs-room-edit', GH = 'hs-room-github', DRIVE = 'hs-room-drive', PLAN = 'hs-room-plan', AUTO = 'hs-room-start';
  // A Drive session's run record (Open rooms, rule 16): the file the session
  // was opened from, the run in progress, and a run whose keeping was turned off.
  var RUNF = 'hs-room-runfile', RUN = 'hs-room-run', KEEPOFF = 'hs-room-keepoff', RECAP = 'hs-room-recap';
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  // Controls come from PanelControls (ADDON-DESIGN.md, "Controls in the panel").
  var PC = window.PanelControls, RM = window.RoomMoves, RT = window.RoomTables;
  // Which part's video controls stay folded after the rooms (Controls in the panel, rule 15).
  var videoFoldAt = null, videoFoldOpen = { at: null, open: false };
  function btn(label, v, fn, extra) { return PC.b(label, v, fn, extra); }
  function out(label, href, v, extra) { return PC.link(label, href, v || 'text', extra); }
  function field(tag, label, value) { var n = el(tag); n.setAttribute('aria-label', label); n.placeholder = label; if (value != null) n.value = value; return n; }
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function put(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function icon(name) { return '<svg aria-hidden="true" focusable="false"><use href="/assets/icons.svg?v=20261022j#' + name + '"/></svg>'; }

  // A session file made ready to run in this browser's open room: its slides,
  // its parts, and which Drive file it came from. start: the room starts it as
  // soon as the panel opens (the cohort panel hands a session over this way).
  // What people will be able to do (the session's Before the session page),
  // shown on everyone's welcome as they arrive.
  function purposeOf(sess) { var a = sess && sess.about; return String((a && a.purpose) || '').replace(/\s+/g, ' ').trim().slice(0, 300); }
  function goalsOf(sess) { var a = sess && sess.about; return (a && Array.isArray(a.outcomes) ? a.outcomes : []).map(function (x) { return String(x || '').trim(); }).filter(Boolean).slice(0, 8); }
  // The parts that can run, each keeping its minutes, which a showing part
  // shares among its builders (ADDON-DESIGN.md, "Each builder's slice").
  function timed(P, list) {
    return (Array.isArray(list) ? list : []).slice(0, 60).map(function (p) {
      var c = P.clean([p])[0], m = Math.round(Number(p && p.minutes) || 0);
      if (c && !c.minutes && m >= 1 && m <= 240) c.minutes = m;
      return c;
    }).filter(Boolean);
  }
  function keep(sess, file, start) {
    var P = window.SessionPlan, parts = P ? timed(P, sess.parts) : [], talk = window.MyDrive ? window.MyDrive.talkOf(sess) : '';
    // A session without slides of its own clears the last session's, so it
    // never shows someone else's slides (seen in a real call, December 3).
    put(TALK, talk || '');
    put(DRIVE, JSON.stringify({ id: file.id, name: sess.title || file.name }));
    put(RUNF, file.id || '');
    var call = window.MyDrive ? window.MyDrive.callOf(sess) : null;
    var reacts = !!(sess && sess.about && sess.about.reactions === true);
    var plan = parts.length > 1 || (parts[0] && parts[0].kind !== 'talk') || reacts ? { title: sess.title || '', purpose: purposeOf(sess), goals: goalsOf(sess), when: (call && window.MyDrive.nextStart(call, Date.now())) || '', parts: parts, at: null, reactions: reacts } : null;
    put(PLAN, plan ? JSON.stringify(plan) : '');
    if (start) put(AUTO, JSON.stringify({ t: Date.now() }));
    return { plan: plan, talk: talk };
  }

  function mount(o) {
    var box = o.root.querySelector('[data-state="open"]');
    var room = null, you = null, F = null, frameRole = null, online = true, ended = false, stageOn = false;
    // The moves only a room in person allows (research/inroom): a calm screen
    // the leader turns on, a step put away by this person alone, and the page
    // this device keeps from what its person did (MyPage).
    var calmEl = null, calmTick = null, leftNeighbor = null, pageRec = null, wasInPerson = false;
    // Photo to the board: the leader's own photos (sent to the leader alone), the ones chosen to put up, and how many this phone has sent.
    var leaderPhotos = [], photoPick = [], photoNote = '', photoBusy = false, myPhotos = 0;
    // A Live presentation's first run and its end: the recap the leader reads, the one press that
    // ends it, and what this screen is holding while the room is not yet on its first moment.
    var recapOpen = false, lastRecap = null, endedAsLeader = false, recapRec = null, confirmLive = false, confirmLiveT = null, photosSaved = false, checklistEl = null, checklistList = null, awakeAsked = false;
    // A Live presentation's last step is Wrap up: a step of the leader's controls alone, kept for this tab (LEADER-DESIGN.md).
    var wrapping = (function () { try { return sessionStorage.getItem('hs-wrap:' + o.code) === '1'; } catch (e) { return false; } })();
    function setWrap(on) {
      wrapping = !!on; confirmLive = false; clearTimeout(confirmLiveT);
      try { if (wrapping) sessionStorage.setItem('hs-wrap:' + o.code, '1'); else sessionStorage.removeItem('hs-wrap:' + o.code); } catch (e) {}
      if (wrapping) observe();
      nowKey = null; drawNow(); drawTop();
    }
    function codeAway() { if (room && room.codeUp) send({ t: 'code', on: false }); }
    var myBoard = null, boardsLead = null, gbDrawing = true, gbPaint = null, gbNote = '', gbLeadPaint = [];
    var words = null, works = null, myWork = null, wbMine = null, wbSaved = null, wbFinal = null, rankDraft = null, markDraft = null, sortDraft = null, weighDraft = null, spendDraft = null, tieDraft = null, fillHeld = null, lastWb = null, mine = null, qmine = null, quizLead = null, nickMine = null, sureMine = null, myTable = null, tablesLead = null, pairedHere = false, pulseData = null, pulseCard = null, tool = null, newSha = null, confirmEnd = false, watching = false;
    var plan = (function () { try { var x = JSON.parse(get(PLAN) || 'null'); return x && Array.isArray(x.parts) && x.parts.length ? x : null; } catch (e) { return null; } })();
    // The starter slides are for a room with no session in hand; a session's
    // file has only its own (Open rooms, rule 17; real call, December 4, 2026).
    var talk = get(TALK) || (plan ? '' : R.STARTER), repo = R.repoOf(get(REPO) || ''), lobby = null, person = { name: o.name, member: o.member, github: o.github || '' };
    var status = el('p', 'small'); status.setAttribute('role', 'status');
    var name = o.name || window.RoomClient.savedName();
    // A session handed over to start here, a moment ago (keep()).
    var auto = (function () { try { var a = JSON.parse(get(AUTO) || 'null'); return a && Date.now() - a.t < 120000 ? a : null; } catch (e) { return null; } })(), switching = false;
    put(AUTO, '');
    var handed = false;
    // Breakout rooms (ADDON-DESIGN.md, Open rooms, rule 12): the host's reading
    // of who is where (hostRooms), and, in a breakout room's own call, the
    // main call's room joined as role 'breakout' and this room's part of it.
    var hostR = null, parent = null, parentFor = null, bview = null, meetP = null, bTick = '';
    // See what each learner sees (ADDON-DESIGN.md): the host's reading of where
    // each panel is and what its person chose to show (hostPlaces), and what
    // this panel last sent of its own.
    var places = [], placeSent = null, myWorkTab = false, myScreen = false;

    var wait = el('p', 'small open-wait', 'Opening the room…');
    box.replaceChildren(wait);
    // Zoom's rooms wait, assigned by hand and not open, until this room has
    // formed its groups; then each group's people are assigned by name and
    // the rooms open (ADDON-DESIGN.md, "In Zoom", rule 11). Anyone Zoom has
    // no one for by that name stays where Zoom has them.
    var zoomPending = null;
    function zoomAssign() {
      var ids = zoomPending, Z = window.HSZoom;
      if (!ids || !Z || !room || !room.groups || !room.groups.length) return;
      zoomPending = null;
      var pairs = [];
      room.groups.forEach(function (g, i) {
        if (!ids[i]) return;
        g.members.forEach(function (id, k) { var n = (g.names && g.names[k]) || personName(id); if (n && n !== 'Someone') pairs.push({ room: ids[i], name: n }); });
      });
      Z.assign(pairs).then(function (missed) {
        if (missed.length) console.log('[open-room] Zoom had no one named: ' + missed.join(', '));
        return Z.open();
      }).catch(function (e) { console.log('[open-room] Zoom rooms not opened: ' + (e && e.message)); return Z.open().catch(function () {}); });
    }
    var client = window.RoomClient.connect({ code: o.code, role: 'panel', name: name, key: o.key || undefined, on: {
      welcome: function (m) {
        you = m.you; mine = m.mine; placeSent = null;
        if (m.lead === true) becameLeader();
        // A second device's one-time link, presented once on its first connection.
        if (o.pair && m.lead !== true) { send({ t: 'pair', token: o.pair }); o.pair = null; }
      },
      // The room made a one-time link for a second device, or took this one in.
      paired: function () { pairedHere = true; becameLeader(); },
      // Table groups (room in person): this phone's own group, and, for the leader alone, every group with its names.
      table: function (t) { myTable = t; keepGroupNotes(); drawNow(); },
      tablesHost: function (t) { tablesLead = t; drawNow(); },
      // Quiz mode (room in person): the leader's key, live count, and table points; a phone's own result.
      quizHost: function (qz) { quizLead = qz; observe(); drawNow(); },
      quizMine: function (m) { qmine = m; keepPage(); drawNow(); },
      // Nicknames and How sure? (room in person): this phone's own, and nothing about anyone else.
      nickMine: function (m) { nickMine = m; drawNow(); },
      nickResult: function (m) { if (window.QuizView) window.QuizView.nickResult(m); nowKey = null; drawNow(); },
      sureMine: function (m) { sureMine = m; drawNow(); },
      // Group boards: this phone's own group's drawing; for the leader alone, every group's.
      gboard: function (b) { myBoard = b; if (gbPaint) gbPaint(); },
      gboardsHost: function (b) { boardsLead = b; gbLeadPaint.forEach(function (f) { f(); }); },
      // The room's reactions as counts, for the leader alone (the pulse).
      pulse: function (p) { pulseData = p; paintPulse(); observe(); },
      photo: function (it) { if (it && it.id && !leaderPhotos.some(function (x) { return x.id === it.id; })) { leaderPhotos.push(it); photosSaved = false; if (F && F.dot && liveLead()) F.dot('now'); } drawNow(); },
      photoGone: function (id) { leaderPhotos = leaderPhotos.filter(function (x) { return x.id !== id; }); photoPick = photoPick.filter(function (x) { return x !== id; }); drawNow(); },
      photoOk: function (n) { myPhotos = n; photoBusy = false; photoNote = ''; drawNow(); },
      room: function (r) {
        if (!r.photos && (leaderPhotos.length || myPhotos)) { leaderPhotos = []; photoPick = []; myPhotos = 0; photoNote = ''; photoBusy = false; }
        room = r; if (r.host === you) pairedHere = false; if (r.on) { ended = false; endedAsLeader = false; } if (r.inperson) wasInPerson = true; linkUp(r.link); zoomAssign(); draw(); keepPage(); drawCalm();
        if (r.on && r.host === you && !rk) startRun();
        observe();
        // A session handed over from a cohort's run: Meet's activity is
        // running already, and its stage comes over by itself (RoomLib 'go').
        if (auto && you) { auto = null; handed = true; if (!r.on) startRoom(); else if (r.host === you) begin(); }
      },
      // A session made ready for this call by Run in Meet (the rooms Worker's
      // /ready): the first panel to open here starts it, with nothing to choose.
      ready: function (sess, file) {
        if (!sess || (room && room.on)) return;
        var k = keep(sess, file || { id: '', name: sess.title || '' }, false);
        plan = k.plan; talk = k.talk || (plan ? '' : R.STARTER); slidesKey = null; nowKey = null;
        readAt = Date.now();
        if (you) startRoom(); else auto = { t: Date.now() };
      },
      words: function (w) { words = w; observe(); drawNow(); },
      rooms: function (h) { hostR = h; observe(); drawNow(); },
      works: function (w) { works = w; observe(); drawNow(); },
      myWork: function (u) { myWork = u; if (!u) myWorkTab = false; drawNow(); },
      places: function (p) { places = p || []; if (F && F.current() === 'people') drawPeople(); },
      wbMine: function (m) { wbMine = m; if (room && room.workbook && room.workbook.id === m.id) lastWb = { w: room.workbook, a: m.a }; keepPage(); drawNow(); },
      wbAll: function (all) {
        if (rk && rk.keeper.on() && window.SessionPlan && window.SessionPlan.answersTable) {
          RR.workbook(rk.rec, all.id, all.title, window.SessionPlan.answersTable(all), Date.now());
          wbSaved = { id: all.id, record: true };
        } else keepAnswers(all);
      },
      talk: function (t) { roomDeck = t; drawNow(); drawTop(); drawSlides(); },
      mine: function (m) { mine = m; keepPage(); drawNow(); },
      ended: function () {
        // The last counts are folded in before the record is finished, and the recap is kept
        // for the leader to read after the room has gone from memory.
        observe();
        var fin = liveRec();
        endedAsLeader = !!(fin && room && room.inperson);
        if (endedAsLeader) lastRecap = RR.recap(fin);
        recapRec = null; put(RECAP, ''); confirmLive = false; clearTimeout(confirmLiveT);
        endRun();
        drawCalm(true);
        ended = true; myBoard = null; boardsLead = null; pulseData = null; leaderPhotos = []; photoPick = []; myPhotos = 0; roomDeck = null; mine = null; qmine = null; quizLead = null; nickMine = null; sureMine = null; myTable = null; tablesLead = null; words = null; works = null; myWork = null; wbMine = null; tool = null;
        // Switching sessions ends this one and starts the next, for everyone.
        if (switching) { switching = false; ended = false; setTimeout(startRoom, 0); }
      },
      error: function (t) {
        if (myBoard) { myBoard.strokes = myBoard.strokes.filter(function (x) { return !x.local; }); if (gbPaint) gbPaint(); }
        // A refused press shows in the card of the tool that was pressed, until the next press or ten seconds.
        if (pressed && room && liveLead() && Date.now() - pressed.at < 4000) {
          toolErr = { key: pressed.key, text: t }; pressed = null;
          clearTimeout(toolErrTimer); toolErrTimer = setTimeout(function () { toolErr = null; nowKey = null; drawNow(); }, 10000);
          nowKey = null; drawNow(); return;
        }
        say(t);
      },
      status: function (s) {
        online = s === 'on'; drawTop();
        if (!room) wait.textContent = online ? 'Opening the room…' : 'The room cannot be reached right now. Still trying.';
      }
    } });
    // The tool a host message belongs to, so a refusal lands in that tool's card.
    var TOOL_KEY = { neighbor: 'neighbor', tables: 'tables', tablesPrompt: 'tables', tableDebrief: 'tables', tableBoards: 'tables', photos: 'photos', photoShow: 'photos', photoRemove: 'photos', photosClear: 'photos', lookup: 'look', reactions: 'phones', stances: 'phones', pulseShow: 'phones', quiz: 'quiz', quizBoard: 'quiz', quizShow: 'quiz', again: 'now', close: 'now', reveal: 'now', clock: 'now', clockAdd: 'now', card: 'now', code: 'now' };
    var pressed = null, toolErr = null, toolErrTimer = null;
    function send(m) {
      if (TOOL_KEY[m.t] && room && liveLead()) {
        pressed = { key: TOOL_KEY[m.t], at: Date.now() };
        if (toolErr) { toolErr = null; clearTimeout(toolErrTimer); nowKey = null; }
      }
      client.send(m);
    }
    function errLine(key) {
      if (!toolErr || toolErr.key !== key) return null;
      var p = el('p', 'open-move-error', toolErr.text); p.setAttribute('role', 'status');
      return p;
    }
    // A device that holds the room's key, or was paired with a leader's: the
    // room says so (welcome.lead), never this page. It keeps the screen on.
    var leadHere = !!o.key, awake = window.RoomLib && window.RoomLib.keepAwake ? window.RoomLib.keepAwake(navigator, document) : null;
    function becameLeader() { leadHere = true; if (awake) awake.start(); if (room) draw(); }
    // Pairing a phone starts from the plan page's Live presentation menu, never here: this page is already the phone.
    if (leadHere && awake) awake.start();
    if (window.HSDiag) window.HSDiag.state('room', function () {
      return { role: frameRole, you: you, online: online, room: room && { on: room.on, host: room.host === you, title: room.title, show: room.show, at: room.at, shown: room.shown, people: (room.people || []).length, stages: (room.stages || []).length },
        plan: plan && { title: plan.title, at: plan.at, parts: plan.parts.length }, editing: editing(), picking: picking, switching: switching, talkLength: talk.length };
    });
    function say(t) { status.textContent = t || ''; }
    function isHost() { return !!room && room.on && room.host === you; }
    if (IN_ZOOM) window.addEventListener('hs-zoom-stage', function () { nowKey = null; drawNow(); });

    // The room's own slides decide where Next goes, so a host who took over
    // moves through the slides everyone sees; notes show only for one's own.
    var roomDeck = null;
    // The deck the room sends has the point-by-point marks cleaned out of it, so the host's own deck is counted from its own text.
    function shown() { return roomDeck != null && roomDeck !== deck() ? R.deckBody(roomDeck) : talk; }
    function stops() { return R.stops(SL.frames(shown())); }
    function mineOnStage() { return roomDeck == null || roomDeck === deck(); }
    // This person's own stage is open, or Meet has just said it is opening.
    var mountSide = o.side;
    function stageUp() { if (o.side && o.side.stageState) return o.side.stageState(); return stageOn || (!!room && (room.stages || []).indexOf(you) >= 0); }
    function deck() { return SL.deck(SL.withoutNotes(talk)); }
    // A GitHub slide reads its public repository once, in the leader's browser (GitHubPublic); the words ride to every stage inside the deck, sent again once they arrive, where the room is.
    function ghKick() {
      if (!window.GitHubPublic || !isHost()) return;
      window.GitHubPublic.preload(talk).then(function (changed) {
        if (!changed) return;
        if (room && room.show === 'slides' && deck() !== roomDeck) send({ t: 'talk', text: deck(), title: (plan && plan.title) || R.titleOf(talk), show: true, at: room.at || 0, shown: room.shown || 0 });
        slidesKey = null; drawSlides();
      });
    }
    function sendTalk(show) { ghKick(); send({ t: 'talk', text: deck(), title: (plan && plan.title) || R.titleOf(talk), show: !!show, at: 0, shown: 0 }); }

    function openStage() {
      // The room's own page holds its stage already; in Zoom the side still
      // starts Collaborate, which brings everyone's copy into the session
      // (ADDON-DESIGN.md, "In Zoom", model rule 2).
      if (o.stageHere && !(o.side && o.side.collaborate)) return;
      if (!o.side) return say('Open this in Google Meet to use the main stage.');
      say('');
      Promise.resolve(o.side.startActivity({ mainStageUrl: location.origin + '/addon/stage/?room=' + o.code, sidePanelUrl: location.origin + '/addon/' })).then(function () {
        stageOn = true; drawTop();
        setTimeout(function () { stageOn = false; drawTop(); }, 15000);
      }, function (err) { say(A.stageError(err)); });
    }
    // A session kept in this browser from its Drive file is read again before
    // it starts, so edits made in the plan since run, never an older copy
    // (seen in a real call, December 9, 2026). With no Drive token held, or a
    // file read in the last minute, it starts as kept.
    var readAt = 0;
    function startRoom() {
      var f = runFile(), D = window.MyDrive, token = D && D.held && D.held();
      if (!f || !token || Date.now() - readAt < 60000) return startNow();
      readAt = Date.now();
      D.open(token, f).then(function (sess) {
        var k = keep(sess, { id: f, name: sess.title || '' }, false);
        plan = k.plan; talk = k.talk || (plan ? '' : R.STARTER); slidesKey = null; nowKey = null;
      }, function () {}).then(startNow);
    }
    function startNow() {
      if (lobby && lobby.input.value.trim() !== client.name()) client.setName(lobby.input.value);
      // A new session runs its plan from the top, not from where the last one stopped.
      // Its first slides go to the room, not the ones the last session ended on.
      if (plan) {
        plan.at = null; put(PLAN, JSON.stringify(plan));
        var first = plan.parts.filter(function (p) { return p.kind === 'talk'; })[0];
        talk = first ? first.slides : ''; put(TALK, talk); slidesKey = null;
      }
      var chosen = (function () { try { return JSON.parse(get(DRIVE) || 'null'); } catch (e) { return null; } })();
      var startTitle = (plan && plan.title) || (chosen && chosen.name) || R.titleOf(talk);
      send({ t: 'start', title: startTitle, goals: (plan && plan.goals) || [], purpose: (plan && plan.purpose) || '', when: (plan && plan.when) || '', keeps: !!runFile() && canKeep(), reactions: !!(plan && plan.reactions) });
      sendTalk(false);
      if (!stageUp() && !handed) openStage();
    }

    // Starts the session now in this browser's plan: in a room already on,
    // the session running ends first, so everyone moves to the new one.
    function begin() {
      picking = false;
      if (room && room.on && isHost()) { switching = true; send({ t: 'end', next: true }); return; }
      startRoom();
    }

    // --------------------------------------------------------------
    // A Drive session's run record (ADDON-DESIGN.md, Open rooms, rule 16)
    // --------------------------------------------------------------
    // Ben, December 4, 2026: a record "within the single .humanshaped file for
    // each time that the session has been run", the host deciding whether to
    // save it, on unless they say otherwise. Only the host's panel writes,
    // with the drive.file token it already holds; a session with no file
    // writes nothing and offers nothing.
    var RR = window.RunRecord, rk = null;
    function runFile() { return get(RUNF) || ''; }
    function canKeep() { return !!(RR && window.SessionRuns && window.MyDrive); }
    function startRun() {
      var f = runFile();
      if (!f || !canKeep() || !room || !room.on) return;
      // A panel opened again mid-run carries on with the same run.
      var was = (function () { try { return JSON.parse(get(RUN) || 'null'); } catch (e) { return null; } })();
      var same = was && was.code === o.code && was.file === f && was.rec && !was.rec.endedAt && Date.now() - Date.parse(was.rec.startedAt) < 12 * 3600 * 1000;
      var rec = same ? was.rec : recapRec || RR.start({ title: room.title, at: Date.now() });
      recapRec = null;
      var on = get(KEEPOFF) !== rec.id;
      var t = RR.target({ drive: window.MyDrive, runs: window.SessionRuns, file: f, token: function () { return window.MyDrive.held(); }, onChange: function () { nowKey = null; drawNow(); } });
      rk = { rec: rec, target: t, keeper: RR.keeper({ on: on, write: t.write }) };
      if (room.keeps !== on) send({ t: 'keeps', on: on });
      t.count();
      watchRunMeet();
    }
    function partNow() { var p = plan && plan.at != null && plan.parts[plan.at]; return p ? { i: plan.at, title: p.title, kind: p.kind } : null; }
    // A room in person keeps its counts for the recap even when no Drive file keeps the record.
    function liveRec() {
      if (rk) return rk.rec;
      if (!recapRec && RR && room && room.on && room.inperson && isHost() && !IN_ZOOM) {
        var was = (function () { try { return JSON.parse(get(RECAP) || 'null'); } catch (e) { return null; } })();
        recapRec = was && was.code === o.code && was.rec && !was.rec.endedAt && Date.now() - Date.parse(was.rec.startedAt) < 12 * 3600 * 1000 ? was.rec : RR.start({ title: room.title, at: Date.now() });
      }
      return recapRec;
    }
    function tableNotes() { var n = 0; ((tablesLead && tablesLead.groups) || []).forEach(function (g) { n += (g.notes || []).length; }); return n; }
    function liveExtras() { return room && room.inperson && isHost() ? { phones: room.phones || 0, notes: tableNotes(), photos: room.photos ? room.photos.count || 0 : 0 } : null; }
    function currentRecap() { var r = liveRec(); return r && RR ? RR.recap(r) : lastRecap; }
    function observe() {
      var rec = liveRec();
      if (!rec || !room || !room.on) return;
      RR.observe(rec, { room: room, words: words, works: works, rooms: hostR, part: partNow(), pulse: window.PulseLib ? window.PulseLib.record(pulseData) : null, extra: liveExtras(), quiz: quizLead }, Date.now());
    }
    function keepTick() {
      if (!rk) { if (recapRec) { observe(); put(RECAP, JSON.stringify({ code: o.code, rec: recapRec })); } return; }
      observe();
      // A workbook's answers go into the run's record as they come in, and
      // once more after it closes, so the one file holds them (Ben, December
      // 11, 2026: not a separate file, and no button to press).
      var wb0 = room && room.workbook;
      if (isHost() && wb0 && room.wbCount && rk.keeper.on() && (wb0.open || wbFinal !== wb0.id)) {
        if (!wb0.open) wbFinal = wb0.id;
        send({ t: 'wbCollect', auto: true });
      }
      put(RUN, JSON.stringify({ code: o.code, file: runFile(), rec: rk.rec }));
      var w = rk.keeper.tick(rk.rec, Date.now());
      if (w) w.catch(function () {});
    }
    setInterval(keepTick, 15000);
    // Who came, from Meet's own records of this call, when this app made it
    // (ADDON-DESIGN.md, Who came, from Meet's own records, rule 4): once a
    // minute while the run lasts, through MyDrive, with the Meet token the
    // panel already holds, never asking. A refusal, or no record after ten
    // minutes, stops it and leaves one line in the keep box.
    var runMeet = { timer: null, run: null, failures: 0, reads: 0, found: false, quiet: false, joins: {} };
    function meetKey() { return [runMeet.found, runMeet.quiet]; }
    function watchRunMeet() {
      var MA = window.MeetAttendance;
      if (!rk || !MA || !window.MyDrive || !window.MyDrive.meetGet || runMeet.timer) return;
      if (runMeet.run !== rk.rec.id) runMeet = { timer: null, run: rk.rec.id, failures: 0, reads: 0, found: false, quiet: false, joins: {} };
      var ms = MA.runNext({ stopped: runMeet.quiet, found: runMeet.found, failures: runMeet.failures, startedAt: Date.parse(rk.rec.startedAt), now: Date.now() });
      if (ms == null) { if (!runMeet.found && !runMeet.quiet) { runMeet.quiet = true; nowKey = null; drawNow(); } return; }
      runMeet.timer = setTimeout(readRunMeet, runMeet.reads++ ? ms : 5000);
    }
    function readRunMeet() {
      var MA = window.MeetAttendance, D = window.MyDrive, tok = D.held({ meet: true }), mine = rk, url = MA.recordsForCodeUrl(o.code);
      runMeet.timer = null;
      if (!mine || !isHost()) return;
      if (!tok || !url) { runMeet.timer = setTimeout(readRunMeet, 60000); return; }
      var started = Date.parse(mine.rec.startedAt);
      D.meetGet(tok, url).then(function (b) {
        var recs = MA.recordsDuring(b, started - 60 * 60000).slice(0, 5);
        if (!recs.length) return null;
        return Promise.all(recs.map(function (r) { return D.meetGet(tok, MA.allParticipantsUrl(r)); })).then(function (bodies) {
          var all = { participants: [] };
          bodies.forEach(function (x) { all.participants = all.participants.concat((x && x.participants) || []); });
          return Promise.all(MA.needSessions(all, runMeet.joins).slice(0, 60).map(function (n) {
            return D.meetGet(tok, MA.sessionsUrl(n)).then(function (sb) { MA.keepSessions(runMeet.joins, all, n, sb); });
          })).then(function () { return MA.people(all, runMeet.joins); });
        });
      }).then(function (people) {
        runMeet.failures = 0;
        if (people && rk === mine) { RR.meet(mine.rec, people); if (!runMeet.found) { runMeet.found = true; nowKey = null; drawNow(); } }
        watchRunMeet();
      }, function (e) {
        runMeet.failures += 1;
        if (MA.afterError(e && e.status) === 'stop') { runMeet.quiet = true; nowKey = null; drawNow(); return; }
        watchRunMeet();
      });
    }
    function stopRunMeet() { clearTimeout(runMeet.timer); runMeet.timer = null; }
    function endRun() {
      if (!rk) return;
      stopRunMeet();
      var r = rk; rk = null;
      put(RUN, '');
      var w = r.keeper.finish(r.rec, Date.now());
      if (w) w.catch(function (e) { if (!e.noToken) say(e.message); });
    }
    function setKeep(on) {
      if (!rk) return;
      rk.keeper.set(on);
      put(KEEPOFF, on ? '' : rk.rec.id);
      send({ t: 'keeps', on: on });
      nowKey = null; drawNow();
      if (confirmEnd) drawPeople();
    }
    // What the end keeps: the record, while the choice is on and Drive is
    // connected; without a token the record waits in the panel and goes.
    function keepsRecord() { return !!(rk && rk.keeper.on() && window.MyDrive.held()); }
    function keepKey() { return rk ? [rk.keeper.on(), rk.target.kept, rk.target.error, rk.target.file, !!window.MyDrive.held()] : null; }
    // Keep this session's record in the file: visible from the moment the
    // session starts, before its first save a minute in, and all through it.
    function keepBox(pane, live) {
      if (!rk) return;
      var t = rk.target, on = rk.keeper.on(), box = el('div', 'open-keep');
      var lab = el('label', 'check open-check'), cb = el('input');
      cb.type = 'checkbox'; cb.checked = on;
      cb.addEventListener('change', function () { setKeep(cb.checked); });
      lab.appendChild(cb); lab.appendChild(el('span', null, IN_ZOOM ? 'Record in Drive' : 'Keep this session’s record in its Drive file'));
      if (live) lab = null;
      // In Zoom the record switch sits in the session's own bar, so the name, the switch and the menu are one row (audit L6).
      var zoomBar = IN_ZOOM ? pane.querySelector('.open-session-bar') : null;
      if (lab) { if (zoomBar) zoomBar.insertBefore(lab, zoomBar.children[1] || null); else box.appendChild(lab); }
      // Drive keeps the record and Meet says who came (Ben, December 9, 2026:
      // ask for both at once, so every run can record who came).
      // In Zoom the record is Drive's alone (Zoom says who came, not Meet).
      var needMeet = !IN_ZOOM;
      if (on && !window.MyDrive.held(needMeet ? { meet: true } : {})) {
        box.appendChild(btn(needMeet ? 'Connect Google Drive and Meet' : 'Connect Google Drive', 'tonal', function () {
          window.MyDrive.connect(needMeet ? { meet: true } : {}).then(function () { t.count(); nowKey = null; drawNow(); if (confirmEnd) drawPeople(); }, function (e) { say(e.message); });
        }));
      } else if (on && t.error) box.appendChild(el('p', 'small', t.error));
      if (on && runMeet.quiet && runMeet.run === rk.rec.id && window.MeetAttendance) box.appendChild(el('p', 'small', window.MeetAttendance.QUIET));
      // Drive keeps at most 200 revisions of a file forever, and each run's
      // final save keeps one: near the limit, the run can move to a copy.
      if (on && RR.nearLimit(t.kept)) {
        box.appendChild(el('p', 'small', 'Drive keeps 200 versions of a file, and this one has kept ' + t.kept + '.'));
        // Named as Drive names its own copies, and its progress under the
        // button rather than at the panel's foot (ADDON-DESIGN.md, Open rooms; H8).
        var copying = el('p', 'small'); copying.setAttribute('role', 'status');
        box.appendChild(btn('Make a copy to keep saving', 'tonal', function () {
          if (!rk) { copying.textContent = 'Start the session first, then make the copy.'; return; }
          copying.textContent = 'Making a copy…';
          var was = (function () { try { return JSON.parse(get(DRIVE) || 'null'); } catch (e) { return null; } })();
          var base = (was && was.name) || (plan && plan.title) || 'this session';
          var name = 'Copy of ' + (/\.humanshaped$/i.test(base) ? base : base + '.humanshaped');
          t.copy(RR.out(rk.rec), name).then(function (f) {
            put(RUNF, f.id);
            put(DRIVE, JSON.stringify({ id: f.id, name: window.MyDrive.title(f) || name }));
            copying.textContent = '';
          }, function (e) { copying.textContent = e.message; });
        }));
        box.appendChild(copying);
      }
      if (box.children.length) pane.appendChild(box);
    }

    // --------------------------------------------------------------
    // The frame
    // --------------------------------------------------------------

    function draw() {
      if (!room) return;
      var role = !room.on ? (inBreakout() ? 'breakout' : 'lobby') : isHost() ? 'host' : 'guest';
      if (o.onMoment) o.onMoment(role === 'guest' && attendee() && !room.calm && !(room.neighbor && room.neighbor.endsAt > Date.now()) ? room.show === 'draw' ? 'draw' : ownModel() ? 'model' : '' : '');
      if (role !== frameRole) build(role);
      if (role === 'lobby') return;
      if (role === 'breakout') return drawBreakout();
      drawTop(); drawNow(); drawReact();
      if (role === 'host') drawSlides();
      if (F.current() === 'people') drawPeople();
      if (role === 'host') liveToolsRedraw();
      sendPlace(role);
      watch();
    }
    // Only this person's own choices, and only when they change.
    // A model each person moves for themselves, or one the room shares, fills a phone as Draw together does; one the leader drives stays on the projector.
    function ownModel() { var pg = room && room.show === 'page' && room.page; return !!(pg && room.inperson && window.ModelPicker && window.ModelPicker.isModel(pg.url) && pg.use !== 'lead'); }
    function sendPlace(role) {
      if (role !== 'guest' || !room || !room.on) return;
      var on = !!(myWork && room.show === 'page' && room.page && room.page.url === myWork);
      var p = A.cleanPlace(A.panelAt({ tab: F ? F.current() : 'now' }), myWork ? A.showingOf({ url: myWork, tab: myWorkTab, onStage: on }) : myScreen ? A.showingOf({ route: 'screen' }) : null);
      var k = JSON.stringify(p);
      if (!p || k === placeSent) return;
      placeSent = k;
      send({ t: 'place', at: p.at, showing: p.showing });
    }
    function build(role) {
      frameRole = role;
      if (F) { F.el.remove(); F = null; }
      box.replaceChildren();
      tool = null;
      if (role === 'lobby') return buildLobby();
      // The same frame as a cohort's panel (ADDON-DESIGN.md; Ben, December 3,
      // 2026: "Why does this look so much different than when I'm running a
      // cohort session?"): a host's Session (this part, then the plan, then the
      // slides), Tools, and People; everyone else one view with no tabs.
      reactKey = null;
      var mine_ = role === 'guest' && attendee();
      F = mine_ ? momentFrame() : window.PanelFrame.mount({ root: o.root, into: box, teaching: role === 'host' });
      if (role !== 'host') { var one = F.pane('now'); guestBox = el('div', 'open-class'); moreBox = el('div', 'open-more'); one.appendChild(guestBox); one.appendChild(moreBox); }
      F.on(next, back);
      if (role === 'breakout') return;
      if (role === 'host') { drawSlides(); drawTools(); peopleTab(); }
      else if (mine_) { yoursName = null; drawReact(); }
      else { buildYours(); buildReactions(); }
    }
    function peopleTab() {
      var t = F.tab('people');
      if (t) t.addEventListener('click', drawPeople);
    }
    // Where each part of the panel lives in the shared frame.
    var guestBox = null, moreBox = null;
    function paneFor(key) {
      if (!F) return null;
      if (frameRole !== 'host') return key === 'now' ? guestBox : key === 'yours' ? moreBox : null;
      return F.pane(key === 'kit' ? 'tools' : key === 'slides' ? 'plan' : key);
    }
    function drawTop() {
      if (!F || !room || !room.on) return;
      if (frameRole === 'guest' && attendee()) return F.draw();
      var bk = room.breakout, bEnds = bk && R.roomsPhase(bk, Date.now()).phase === 'running' ? bk.endsAt : null;
      var host = isHost(), lclock = R.clockLive(room), left = lclock ? A.timeLeft(lclock.endsAt, Date.now()) : bEnds ? A.timeLeft(bEnds, Date.now()) : null;
      var on = stageUp(), step = host ? stepNow(on) : null, K = window.PartCardLib;
      var chips = [], live = liveLead();
      o.root.classList.toggle('is-live-lead', live);
      // The frame is two lines, as in a cohort's panel (One card, one
      // button): the part's title, then where the session is and what the
      // stage holds, which says whether it is open.
      var pnow = plan && plan.at != null ? plan.parts[plan.at] : null;
      if (host && K && !live) {
        var list = stops(), at = R.stopAt(list, room.at, room.shown);
        // In a room in person the projector is the stage: its line says whether one is connected, and never waits on one.
        if (room.inperson) F.stage({ what: (room.projectors || 0) > 0 ? K.stageWords({ closed: false, says: STAGE_SAYS[room.show] || 'Nothing yet', slide: room.show === 'slides' && list.length ? { at: room.at, count: SL.count(shown()) } : null }).replace(/^Stage: /, 'Projector: ') : 'Projector: not connected', action: null });
        else F.stage({ what: K.stageWords({ closed: !on, says: STAGE_SAYS[room.show] || 'Nothing yet', slide: room.show === 'slides' && list.length ? { at: room.at, count: SL.count(shown()) } : null }),
          action: on ? null : { label: 'Open', go: openStage } });
        if (F.onSee) F.onSee(function (sbox) { sbox.replaceChildren(); everyoneSees(sbox); });
      }
      // A Live presentation's leader: the projector is a fact in the Now card, not a line here.
      if (live) { F.stage(null); if (F.onNudge) F.onNudge(function (d) { send({ t: 'clockAdd', seconds: d }); }); if (F.onSee) F.onSee(function (sbox) { sbox.replaceChildren(); everyoneSees(sbox); }); liveMenu(); }
      // The count is the host's alone, and counts what the answer meter does.
      var tabs = host ? R.here(Math.max(0, (room.here || 1) - 1)) : '';
      // In Zoom the People tab lists who is here, so the count is not repeated under the title (it wrapped to a line of its own).
      if (tabs && !IN_ZOOM) chips.push({ text: tabs, on: false, tip: R.HERE_TIP });
      if (live) chips = chips.filter(function (c) { return c.tip !== R.HERE_TIP; });
      if (!online) chips.push({ text: 'Reconnecting', on: false });
      F.draw({
        title: live ? (wrapping ? 'Wrap up' : (pnow && pnow.title) || (plan && plan.title) || room.title || 'Your session') : (host && pnow && pnow.title) || room.title || 'Your session', time: left == null ? '' : left ? L.clock(left) : 'Time is up', over: left === 0, nudge: live && left > 0, chips: chips,
        step: live && plan && K ? K.liveStepWords(plan.at == null ? -1 : plan.at, plan.parts.length, pnow ? K.kindWord(pnow) : null, { wrapping: wrapping }) : host && plan && K ? K.stepWords(plan.at == null ? -1 : plan.at, plan.parts.length) : '',
        next: step ? (K ? (live ? K.liveBar(step, liveCounts()) : K.nextButton(step, { stops: stops(), at: R.stopAt(stops(), room.at, room.shown) })) : { label: step.label, disabled: !!step.disabled }) : null,
        canBack: host && canBackNow(),
        code: live ? { on: room.codeUp === true, go: function () { send({ t: 'code', on: room.codeUp !== true }); } } : null
      });
    }
    A.everySecond(function () {
      if (room && (room.clock || room.breakout)) drawTop();
      tickMomentClock();
      if (frameRole === 'breakout' && bview) drawBreakout();
      breakoutBeat();
    });

    // A presentation clicker sends PageDown and PageUp, and a keyboard the arrows: they press the bar and Back
    // for the leader of a Live presentation, never while a field or a control has the keys.
    document.addEventListener('keydown', function (e) {
      if (!liveLead() || !F || e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
      var t = e.target, tag = t && t.tagName;
      if (/^(INPUT|TEXTAREA|SELECT|BUTTON|A|SUMMARY)$/.test(tag) || (t && t.isContentEditable) || (t && t.closest && t.closest('[role="tablist"]'))) return;
      var go = e.key === 'PageDown' || e.key === 'ArrowRight' || e.key === ' ', goBack = e.key === 'PageUp' || e.key === 'ArrowLeft';
      if (!go && !goBack) return;
      var b = go ? F.nextButton() : o.root.querySelector('.p2-back');
      if (!b || b.hidden || b.disabled) return;
      e.preventDefault(); b.click();
    });
    // A planned session's next part, for the button at the foot.
    function planNext() {
      if (!plan) return null;
      var n = plan.at == null ? 0 : plan.at + 1;
      return n < plan.parts.length ? { title: plan.parts[n].title, part: n, kind: plan.parts[n].kind, kindWord: window.PartCardLib ? window.PartCardLib.kindWord(plan.parts[n]) : '' } : null;
    }
    // A Live presentation's leader: the controls that follow the session's path (LEADER-DESIGN.md).
    function liveLead() { return !!(room && room.inperson && room.on && isHost() && !IN_ZOOM); }
    function answeredNow() {
      var q = room && room.question;
      return asking() && q ? L.results({ kind: q.kind, choices: q.choices, points: q.points }, room.summary || {}).total : 0;
    }
    function liveCounts() { return { answered: answeredNow(), phones: room.phones || 0 }; }
    // The quiz's moves for the question on now, or null when it has no correct answer.
    function quizSteps() {
      var q = room && room.question, qz = quizLead, QL = window.QuizLib;
      if (!QL || !q || !qz || qz.id !== q.id || !qz.key || (room.show !== 'question' && room.show !== 'answer')) return null;
      return QL.steps({ open: q.open, shown: qz.shown, round: q.round, live: qz.live, hasTables: !!room.tables, board: qz.board, done: (qz.done || []).length > 0 });
    }
    function endRisk() { return !!((leaderPhotos.length && !photosSaved) || (room.workbook && room.wbCount && !(rk && rk.keeper.on()) && !(wbSaved && wbSaved.id === room.workbook.id))); }
    // The host's one button. A session in hand follows its own parts.
    function stepNow(on) {
      var p = plan && plan.at != null ? plan.parts[plan.at] : null, live = liveLead(), qs = live ? quizSteps() : null;
      return R.nextStep(room, { stageOn: on, inperson: !!room.inperson, live: live, wrapping: live && wrapping, armed: confirmLive, risk: live && endRisk(), quizStep: qs ? qs.filter(function (x) { return x.primary; })[0] || null : null, stops: stops(), planNext: planNext(), planned: !!plan, partKind: p ? p.kind : null });
    }
    function armEnd() {
      clearTimeout(confirmLiveT);
      confirmLive = true;
      confirmLiveT = setTimeout(function () { confirmLive = false; nowKey = null; drawNow(); drawTop(); }, 6000);
      nowKey = null; drawNow(); drawTop();
    }
    function next() {
      var step = stepNow(stageUp());
      // A Live presentation's projector is its stage; nothing waits on opening one.
      if (step.act === 'stage' && room.inperson) return;
      if (liveLead()) codeAway();
      if (step.act === 'wrap') return setWrap(true);
      if (step.act === 'arm') return armEnd();
      if (step.act === 'end') { confirmLive = false; clearTimeout(confirmLiveT); return send({ t: 'end' }); }
      if (step.act === 'quiz') return send(step.id === 'lock' ? { t: 'close' } : step.id === 'again' ? { t: 'again' } : step.id === 'show' ? { t: 'quizShow' } : { t: 'quizBoard', show: quizLead && quizLead.board === 'teams' ? null : 'teams' });
      if (step.act === 'part') return runPart(step.part);
      if (step.act === 'stage') return openStage();
      if (step.act === 'close') return send({ t: 'close' });
      if (step.act === 'talk') return F.show('plan');
      if (step.act === 'slides') {
        // Starting fresh lands on the first stop, so a slide that builds starts
        // with its first point rather than whole (found with a kinetic slide).
        var first = stops()[0], fresh = !(room.at > 0 || room.shown);
        if (fresh && first && first.shown) return send({ t: 'go', at: first.slide, shown: first.shown });
        return send({ t: 'show', show: 'slides' });
      }
      if (step.act === 'next') send({ t: 'go', at: step.to.slide, shown: step.to.shown });
    }
    function back() {
      if (liveLead()) { codeAway(); if (wrapping) return setWrap(false); }
      var list = stops(), i = R.stopAt(list, room.at, room.shown);
      if (i > 0 && room.show === 'slides') return send({ t: 'go', at: list[i - 1].slide, shown: list[i - 1].shown });
      // In a room in person Back also leaves a part for the one before it.
      if (room.inperson && plan && plan.at != null && plan.at > 0) runPart(plan.at - 1);
      else if (i > 0) send({ t: 'go', at: list[i - 1].slide, shown: list[i - 1].shown });
    }
    function canBackNow() {
      if (!room) return false;
      if (liveLead() && wrapping) return true;
      if (room.show === 'slides' && R.stopAt(stops(), room.at, room.shown) > 0) return true;
      return !!(room.inperson && plan && plan.at != null && plan.at > 0);
    }
    var menuKey = '';
    function liveMenu() {
      var key = JSON.stringify([recapOpen, heldFile(), !!window.MyDrive]);
      if (key === menuKey) return;
      menuKey = key;
      var items = [{ label: 'What everyone sees', icon: 'eye', onClick: function () { if (F.seeOpen) F.seeOpen(true); } },
        { label: recapOpen ? 'Hide the recap' : 'Recap so far', icon: 'chart-bar', onClick: function () { observe(); recapOpen = !recapOpen; nowKey = null; drawNow(); menuKey = ''; drawTop(); } }];
      items = items.concat(fileItems());
      items.push({ label: 'End early', icon: 'stop-circle', onClick: function () { setWrap(true); } });
      F.menu({ items: items });
    }

    // --------------------------------------------------------------
    // Before anyone has started
    // --------------------------------------------------------------

    // An attendee who arrived by a code or a QR has joined a room; it is not
    // theirs to start (Ben, December 12, 2026: "Why does the interface for the
    // audience say start my own session rather than joining a session?"), and
    // nothing here is outside the presentation they came to: the brand, one
    // moment, and nothing else ("There is no reason to add additional things
    // that are outside of the presentation you are attending right now").
    // A leader's controller (the host key) and the call's own room page keep
    // the lobby below.
    var BRAND = '<span class="visually-hidden">Human Shaped</span><span class="w" aria-hidden="true">human</span><svg class="arch" aria-hidden="true" focusable="false"><use href="/assets/logo.svg#arch"/></svg><span class="w" aria-hidden="true">shaped</span>';
    var NAMESKIP = 'hs-room-nameskip';
    function inPerson() { return !IN_ZOOM && (!!o.inRoom || !!(room && room.inperson)); }
    function attendee() { return inPerson() && !isHost(); }
    // The main action of a question stays above the foot, in the flow, never under it.
    function sendBar(node) { if (!attendee()) return node; var w = el('div', 'moment-send'); w.appendChild(node); return w; }
    function nameSettled() { return !!client.name() || get(NAMESKIP) === '1'; }
    // The one first moment: a name for the leader alone, or none.
    function nameMoment(parent, done) {
      var f = el('form', 'moment-name');
      var lab = el('label'); lab.appendChild(el('span', null, 'What should we call you?'));
      var input = el('input');
      input.maxLength = 60; input.autocomplete = 'name'; input.setAttribute('autocapitalize', 'words'); input.setAttribute('enterkeyhint', 'done');
      lab.appendChild(input); f.appendChild(lab);
      f.appendChild(el('p', 'small', 'Only the leader sees it.'));
      var go = PC.submit('Continue', 'primary');
      var skip = btn('Skip', 'text', function () { put(NAMESKIP, '1'); done(); });
      var acts = el('div', 'actions'); acts.appendChild(go); acts.appendChild(skip); f.appendChild(acts);
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        if (input.value.trim()) client.setName(input.value); else put(NAMESKIP, '1');
        done();
      });
      parent.appendChild(f);
      return input;
    }
    function hasPage() { var MP = window.MyPage; return !!(MP && MP.isEmpty && !MP.isEmpty(keepRec())); }
    function buildJoined() {
      var s = el('div', 'open-lobby is-joined');
      var mark = el('p', 'addon-mark moment-brand'); mark.innerHTML = BRAND; s.appendChild(mark);
      if (!nameSettled() && !ended) {
        nameMoment(s, function () { build('lobby'); });
        box.appendChild(s);
        lobby = null;
        return;
      }
      s.appendChild(el('h1', null, ended ? 'The session has ended.' : 'You have joined the room.'));
      if (ended || hasPage()) s.appendChild(pageRow());
      if (!ended) {
        var wait = el('p', 'open-waiting');
        wait.setAttribute('role', 'status');
        wait.innerHTML = '<span class="open-pulse" aria-hidden="true"><i></i><i></i><i></i></span>';
        wait.appendChild(el('span', null, 'Waiting for the leader to open the room.'));
        s.appendChild(wait);
      }
      box.appendChild(s);
      lobby = null;
    }
    // The audience's frame in a room in person: the brand, then one moment
    // at a time, and a quiet word only while the room cannot be reached.
    function momentFrame() {
      var shell = el('div', 'p2 moment');
      var mark = el('p', 'addon-mark moment-brand'); mark.innerHTML = BRAND; shell.appendChild(mark);
      var off = el('p', 'moment-offline', 'Reconnecting'); off.setAttribute('role', 'status'); off.hidden = true; shell.appendChild(off);
      var body = el('div', 'p2-body moment-body'), pane = el('section', 'p2-pane moment-pane');
      body.appendChild(pane); shell.appendChild(body);
      var low = el('div', 'p2-low'); shell.appendChild(low);
      box.appendChild(shell);
      o.root.classList.add('p2-panel');
      if (PC.watch) PC.watch(shell);
      var none = function () {};
      return { el: shell, low: low, pane: function () { return pane; }, draw: function () { off.hidden = online; }, current: function () { return 'now'; }, on: none, show: none, stage: none, onSee: none, tab: function () { return null; } };
    }
    var reactKey = null;
    // One icon, quiet while closed; it opens the reaction control the leader turned on.
    function drawReact() {
      if (!F || frameRole !== 'guest' || !attendee()) return;
      var r = !!(room && room.reactsOpen), st = !!(room && room.stancesOpen), k = (r ? 1 : 0) + '' + (st ? 1 : 0);
      if (k === reactKey) return;
      reactKey = k;
      F.low.replaceChildren();
      if (!r && !st) return;
      var d = el('details', 'moment-react'), sum = el('summary', 'moment-react-icon');
      sum.setAttribute('aria-label', 'React'); sum.setAttribute('role', 'button');
      sum.appendChild(PC.icon('smiley')); sum.appendChild(PC.icon('x'));
      d.appendChild(sum);
      var sheet = el('div', 'moment-react-sheet');
      if (r) {
        var bar = el('div', 'moment-emoji');
        RX.REACTIONS.forEach(function (x) {
          var b = btn(x.emoji, 'react-btn', function () { react(x.id); });
          b.setAttribute('aria-label', x.label); bar.appendChild(b);
        });
        sheet.appendChild(bar);
      }
      if (st) {
        var row = el('div', 'moment-stances');
        RX.STANCES.forEach(function (x) { row.appendChild(btn(x.label, 'outline', function () { send({ t: 'stance', stance: x.id }); keepReact('s', x.id); })); });
        sheet.appendChild(row);
      }
      d.appendChild(sheet);
      F.low.appendChild(d);
    }
    function react(id) { send({ t: 'react', r: id }); keepReact('e', id); }
    // This person's own reactions per moment, on their device alone (Your page from today).
    function momentLabel(mo) {
      if (mo && /^s:\d+$/.test(mo.k)) {
        var t = R.titleOf(SL.split(shown())[Number(mo.k.slice(2))]);
        if (t) return t;
      }
      return mo ? mo.label : '';
    }
    function keepReact(kind, id) {
      var MP = window.MyPage;
      if (!MP || !MP.noteReact || !room || !inPerson() || isHost() || !room.moment) return;
      var rec = keepRec();
      if (MP.noteReact(rec, room.moment.k, momentLabel(room.moment), kind, id)) MP.save(store(), rec);
    }
    // The leader's end of a Live presentation: the recap, then their sessions.
    function buildLeaderEnd() {
      var s = el('div', 'open-lobby open-ended');
      var mark = el('p', 'addon-mark moment-brand'); mark.innerHTML = BRAND; s.appendChild(mark);
      s.appendChild(el('h1', null, 'The session has ended.'));
      if (lastRecap) recapCard(s, lastRecap);
      s.appendChild(sessionsPick());
      box.appendChild(s);
      lobby = null;
    }
    function buildLobby() {
      if (ended && endedAsLeader && lastRecap) return buildLeaderEnd();
      if (inPerson() && !leadHere && !isHost()) return buildJoined();

      var s = el('div', 'open-lobby');
      s.innerHTML = '<p class="addon-mark"><span class="visually-hidden">Human Shaped</span><span class="w" aria-hidden="true">human</span><svg class="arch" aria-hidden="true" focusable="false"><use href="/assets/logo.svg#arch"/></svg><span class="w" aria-hidden="true">shaped</span></p>';
      // On the room's own page, most people came to join a session, not run one.
      var joining = !!o.stageHere && !ended;
      s.appendChild(el('h1', null, ended ? 'That session has ended.' : joining ? 'The session has not started yet.' : 'Teach this call together.'));
      // Outside Meet and Zoom the code was typed, so it is shown and can be changed.
      if (joining && !o.side) {
        var was = el('p', 'small room-code-line', 'Code ' + o.code + ' ');
        var change = el('a', null, 'Change the code'); change.href = '/room/'; was.appendChild(change);
        s.appendChild(was);
      }
      if (ended && lastWb) closedWorkbook(s, lastWb.w, lastWb.a, true);
      if (ended && wasInPerson) s.appendChild(pageRow());
      // Ended: the open room's invitation to use the tools in your own call
      // (ADDON-DESIGN.md, Words for the session in the call, rule 8).
      if (ended) { var own = el('p', 'small'); own.appendChild(out(W.endLink, W.endHref)); s.appendChild(own); }
      // In Zoom a leader who has run a session here before sees their sessions first and no pitch (audit L13).
      var returning = IN_ZOOM && !joining && !ended && !!get(DRIVE);
      var lede = el('p', 'small', joining ? 'It appears here when someone in the call starts it.' : W.lobbyLine);
      lede.hidden = returning;
      s.appendChild(lede);
      var input = field('input', 'Your name', client.name());
      input.maxLength = 60; input.autocomplete = 'name';
      var sessionsBox = sessionsPick();
      if (returning) s.appendChild(sessionsBox);
      s.appendChild(input);
      s.appendChild(btn(joining ? 'Start one myself' : 'Start a session', joining ? 'outline' : 'primary', startRoom));
      var freeLine = el('p', 'small', (o.inRoom || wasInPerson) ? W.lobbyFree.replace('after the call', 'after the session') : W.lobbyFree); freeLine.hidden = returning;
      s.appendChild(freeLine);
      s.appendChild(status);
      if (!returning) s.appendChild(sessionsBox);
      s.appendChild(links());
      box.appendChild(s);
      lobby = { input: input };
    }
    // Every session this person has made, in one list, to start or to switch
    // to without leaving the call (ADDON-DESIGN.md, "One call, many
    // sessions"): the session files in their Drive and, for a leader, their
    // cohorts' sessions, which make this call that cohort's (call_runs).
    var leads = [], drive = null, picking = false;
    function sessionsPick() {
      var wrap = el('section', 'open-sessions');
      wrap.appendChild(el('h2', null, 'Your sessions'));
      var said = el('p', 'small'); said.setAttribute('role', 'status');
      var ul = el('ul', 'open-session-list'), held = (function () { try { return JSON.parse(get(DRIVE) || 'null'); } catch (e) { return null; } })();
      function row(title, where, current, fn) {
        var li = el('li'), b = el('button', 'open-session-row'); b.type = 'button';
        b.innerHTML = icon(current ? 'check-circle' : 'play-fill');
        var t = el('span', 'open-session-text');
        t.appendChild(el('span', 'open-session-title', title));
        t.appendChild(el('span', 'open-session-where', current ? 'Running now' : where));
        b.appendChild(t);
        if (current) b.setAttribute('aria-current', 'true');
        b.addEventListener('click', fn);
        li.appendChild(b); ul.appendChild(li);
      }
      var on = !!room && room.on;
      // The session's own call (ADDON-DESIGN.md, E5): This call first, else Your call: <time>.
      if (drive) window.MyDrive.callFirst(drive.list, drive.calls || {}, o.code).forEach(function (f) {
        var title = window.MyDrive.title(f), current = on && held && held.id === f.id && !!plan;
        var callLine = window.MyDrive.callWhere((drive.calls || {})[f.id], o.code, Date.now());
        row(title, callLine || window.MyDrive.where(f), current, function () {
          said.textContent = 'Opening ' + title + '…';
          window.MyDrive.open(drive.token, f.id).then(function (sess) {
            var k = keep(sess, f, false);
            plan = k.plan; talk = k.talk || (plan ? '' : R.STARTER); slidesKey = null;
            readAt = Date.now();
            said.textContent = '';
            begin();
          }, function (e) { said.textContent = e.message; });
        });
      });
      if (ul.childNodes.length) wrap.appendChild(ul);
      // A leader's cohorts, each folded under its name, so a long course does
      // not push the Drive's sessions out of sight.
      if (o.runSession) leads.forEach(function (c) {
        var fold = el('details', 'open-session-cohort'), sum = el('summary');
        sum.appendChild(el('span', 'open-session-title', c.title));
        sum.appendChild(el('span', 'open-session-where', c.sessions.length === 1 ? '1 session' : c.sessions.length + ' sessions'));
        fold.appendChild(sum);
        var inner = el('ul', 'open-session-list');
        c.sessions.forEach(function (x) {
          var li = el('li'), b2 = el('button', 'open-session-row'); b2.type = 'button';
          b2.innerHTML = icon('play-fill');
          var t2 = el('span', 'open-session-text'); t2.appendChild(el('span', 'open-session-title', x.label)); b2.appendChild(t2);
          b2.addEventListener('click', function () { said.textContent = 'Opening ' + x.label + '…'; o.runSession(x.id, function (m) { said.textContent = m; }); });
          li.appendChild(b2); inner.appendChild(li);
        });
        fold.appendChild(inner);
        wrap.appendChild(fold);
      });
      // In Zoom the host's cohorts are one step away, in the add-on's panel,
      // where they sign in and pick (ADDON-DESIGN.md, "In Zoom"); Meet lists
      // them here.
      if (IN_ZOOM && !o.runSession && window.HSZoomRoom && window.HSZoomRoom.isHost()) {
        var li3 = el('li'), b3 = el('button', 'open-session-row'); b3.type = 'button';
        b3.innerHTML = icon('play-fill');
        var t3 = el('span', 'open-session-text'); t3.appendChild(el('span', 'open-session-title', 'Sessions I lead')); b3.appendChild(t3);
        b3.addEventListener('click', function () { location.href = '/addon/?in=zoom&lead=1'; });
        var ul3 = el('ul', 'open-session-list'); li3.appendChild(b3); ul3.appendChild(li3); wrap.appendChild(ul3);
      }
      // The session this device opened last, one tap away (Drive connects in the
      // browser, then it opens: no list to read). In Zoom this is the quick path
      // (Ben, December 11, 2026).
      if (IN_ZOOM && window.MyDrive && !drive && held && held.id && window.HSZoomRoom && window.HSZoomRoom.isHost()) {
        wrap.insertBefore(btn('Open ' + (held.name ? held.name.replace(/\.humanshaped$/i, '') : 'my last session'), 'primary', function () {
          said.textContent = 'Opening ' + (held.name || 'your session') + '…';
          window.MyDrive.connect().then(function (token) {
            return window.MyDrive.open(token, held.id).then(function (sess) {
              var f = { id: held.id, name: held.name || '' }, k = keep(sess, f, false);
              plan = k.plan; talk = k.talk || (plan ? '' : R.STARTER); slidesKey = null;
              readAt = Date.now(); said.textContent = ''; begin();
            });
          }).then(null, function (e) { said.textContent = (e && e.message) || 'The session did not open.'; });
        }), wrap.children[1] || null);
      }
      if (window.MyDrive && !drive) wrap.insertBefore(btn('Show my Drive sessions', 'outline', function () {
        said.textContent = 'Reading your Drive…';
        window.MyDrive.connect().then(function (token) { return window.MyDrive.list(token).then(function (l) {
          drive = { token: token, list: l, calls: {} };
          readCalls(drive);
          said.textContent = l.length ? '' : 'No sessions in your Drive yet. Plan one at humanshaped.org/plan.';
          if (frameRole === 'lobby') { var typed = lobby && lobby.input.value; build('lobby'); if (typed != null) lobby.input.value = typed; }
          else { nowKey = null; drawNow(); }
        }); }, function (e) { said.textContent = e.message; });
      }), wrap.children[1] || null);
      // In Zoom, the leader's planning page can send the session here (Run in
      // Zoom): this panel shows a code, the page asks for it, and the session
      // opens already loaded (ZOOM-PARITY.md 7.7).
      if (IN_ZOOM && window.MyDrive && window.HSZoomHandoff && window.HSZoomRoom && window.HSZoomRoom.isHost()) {
        wrap.insertBefore(btn('Open the session from my planning page', 'outline', function () {
          said.textContent = '';
          window.HSZoomHandoff.launch().then(function (j) {
            var token = window.MyDrive.accept(j.google), f = { id: j.file.id, name: j.file.name || '' };
            said.textContent = 'Opening ' + (f.name || 'your session') + '…';
            return window.MyDrive.open(token, f.id).then(function (sess) {
              var k = keep(sess, f, false);
              plan = k.plan; talk = k.talk || (plan ? '' : R.STARTER); slidesKey = null;
              readAt = Date.now();
              said.textContent = '';
              begin();
            });
          }).then(null, function (e) { said.textContent = (e && e.message) || 'The session did not open.'; });
        }), wrap.children[1] || null);
      }
      // A session someone shared reaches Human Shaped once its person chooses
      // it in Google's picker, which is wider than this panel: its own window.
      if (window.MyDrive) {
        var find = PC.a('text open-session-find', 'Find a session shared with you');
        find.href = 'https://humanshaped.org/plan/?pick=1'; find.target = '_blank'; find.rel = 'noopener';
        wrap.appendChild(find);
      }
      // Most likely first: this device's last session, then the Drive list, then the code step.
      var rank = function (c) { var t = c.textContent || ''; return /^Open the session from/.test(t) ? 3 : /^Show my Drive/.test(t) ? 2 : /^Open /.test(t) ? 1 : 0; };
      var lobbyBtns = Array.prototype.filter.call(wrap.children, function (c) { return c.tagName === 'BUTTON' && rank(c) > 0; }).sort(function (a, b) { return rank(a) - rank(b); });
      lobbyBtns.forEach(function (b) { b.remove(); });
      lobbyBtns.forEach(function (b, i) { wrap.insertBefore(b, wrap.children[1 + i] || null); });
      // In Zoom's narrow sidebar the rarer ways to open sit in one folded row, so the
      // last session and the Drive list are all that show (Ben, December 11, 2026).
      if (IN_ZOOM) {
        var more = el('details', 'open-more');
        more.appendChild(el('summary', null, 'More ways to open'));
        Array.prototype.slice.call(wrap.children).forEach(function (c) {
          var tx = c.textContent || '';
          if ((c.tagName === 'BUTTON' && /^Open the session from/.test(tx)) || (c.tagName === 'UL' && /^Sessions I lead/.test(tx)) || (c.tagName === 'A' && /^Find a session shared/.test(tx))) more.appendChild(c);
        });
        if (more.children.length > 1) wrap.appendChild(more);
      }
      wrap.appendChild(said);
      return wrap;
    }
    // Each listed session's own call, read from its file (MyDrive.open), the
    // first twelve, three at a time; the list draws again once they are in.
    function readCalls(d) {
      var calls = d.calls, queue = d.list.slice(0, 12);
      function one() {
        var f = queue.shift();
        if (!f) return Promise.resolve();
        return window.MyDrive.open(d.token, f.id).then(function (s) { calls[f.id] = window.MyDrive.callOf(s); }, function () {}).then(one);
      }
      Promise.all([one(), one(), one()]).then(function () {
        if (drive !== d || !Object.keys(calls).some(function (k) { return calls[k]; })) return;
        if (frameRole === 'lobby') { var typed = lobby && lobby.input.value; build('lobby'); if (typed != null) lobby.input.value = typed; }
        else { nowKey = null; drawNow(); }
      });
    }
    // The running session's name, and the way to every other.
    function sessionBar(pane) {
      var bar = el('div', 'open-session-bar');
      var t = el('p', 'open-session-now');
      t.appendChild(el('span', 'open-label', 'Session'));
      t.appendChild(el('span', 'open-session-name', (plan && plan.title) || room.title || 'Your session'));
      bar.appendChild(t);
      // The session file's rarer actions sit in one menu on the session's name,
      // never on the Session tab while it runs (ADDON-DESIGN.md, The session file).
      if (picking) {
        var b = btn('Close', 'text small', function () { picking = false; nowKey = null; drawNow(); });
        b.setAttribute('aria-expanded', 'true');
        bar.appendChild(b);
      } else if (isHost()) bar.appendChild(fileMenu());
      pane.appendChild(bar);
      if (picking) pane.appendChild(sessionsPick());
    }
    function links() {
      var p = el('p', 'open-links small');
      if (person.member) p.appendChild(out(W.home, '/'));
      else if (o.signIn) { var b = btn('Sign in', 'text', o.signIn); p.appendChild(b); }
      return p;
    }

    // --------------------------------------------------------------
    // Now
    // --------------------------------------------------------------

    var nowKey = null, videoKey = null, lastPartAt = null;
    // iOS can leave the page scrolled after a field's keyboard or a new screen, which puts the brand mark
    // under the status bar. The page itself never scrolls (the moment does), so it goes back to the top
    // whenever no field has focus and the person has not pinched in.
    function pageToTop() {
      if (!attendee()) return;
      var a = document.activeElement, vv = window.visualViewport;
      if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
      if (vv && vv.scale > 1.01) return;
      var de = document.documentElement;
      if ((window.scrollY || window.pageYOffset || (de && de.scrollTop) || 0) > 0 || (vv && vv.offsetTop > 0)) window.scrollTo(0, 0);
    }
    function settleTop() { pageToTop(); setTimeout(pageToTop, 120); }
    if (window.visualViewport && window.visualViewport.addEventListener) {
      window.visualViewport.addEventListener('resize', settleTop);
      window.visualViewport.addEventListener('scroll', settleTop);
    }
    o.root.addEventListener('focusout', function () { setTimeout(settleTop, 80); });
    var lastMoment = null;
    // A new moment is a new screen; the same one drawn again (a count moved) keeps where the person scrolled to.
    function momentKey() {
      return JSON.stringify([room.moment && !/^q:/.test(room.moment.k) ? room.moment.k : null, room.question && room.question.id, room.show, !!room.calm, !!(room.photos && room.photos.open), !!room.tables, myTable && myTable.mark, nameSettled(), !!ended]);
    }
    function drawNow() {
      if (!F || !room || !room.on) return;
      liveToolsRedraw();
      var vk = JSON.stringify([room.show, room.video && room.video.src, room.video && room.video.playing, room.video && room.video.pos]);
      if (vk !== videoKey) { videoKey = vk; if (tool === 'video') drawTools(); }
      var host = isHost();
      var key = JSON.stringify([picking, drive && drive.list.length, plan && plan.title, plan && plan.at, plan && plan.parts.length, host, room.show, room.at, room.shown, room.question, room.summary, room.first, room.pin, room.notes, room.board, editing(), room.page, room.card, room.clock && room.clock.endsAt, room.canTakeOver, room.worksOpen, room.groups, room.people, room.workbook && room.workbook.id, room.workbook && room.workbook.open, room.wbCount, wbMine, wbSaved, works, myWork, mine, words, newSha, talk.length, roomDeck && roomDeck.length, stageUp(), room.stages, room.hostName, room.title, room.video, room.breakout, hostR, bview, meetP && meetP.readings(), meetP && meetP.attendance(), meetP && meetP.refused(), meetKey(), keepKey(), room.keeps, room.open, room.calm, room.neighbor, room.photos, leaderPhotos.length, photoPick, myPhotos, photoNote, photoBusy, room.inperson, room.reactsOpen, room.stancesOpen, room.pulseShow, nameSettled(), room.keyed, leadHere, room.tables, myTable, tablesLead, room.quiz, qmine, quizLead, nickMine, sureMine, pairedHere, gbDrawing, gbNote, room.phones, room.projectors, recapOpen, confirmLive, photosSaved, room.codeUp, wrapping, toolErr && toolErr.text, recapOpen && JSON.stringify(currentRecap())]);
      if (key === nowKey) return;
      var pane = paneFor('now');
      // A half-written note or answer stays while the room changes around it.
      var active = document.activeElement;
      var filling = fillHeld && active && fillHeld.box.contains(active) ? active : null, partIs = plan && plan.at != null ? plan.parts[plan.at] : null;
      if (filling && partIs && fillHeld.at === plan.at) fillNow(null, partIs);
      else if (active && pane.contains(active) && /^(INPUT|TEXTAREA)$/.test(active.tagName) && active.value) return;
      // So does a mark being drawn, and the room is drawn again once it is done.
      if (pane.querySelector('.mark-field.is-drawing')) { window.addEventListener('pointerup', function () { setTimeout(drawNow, 0); }, { once: true }); return; }
      nowKey = key;
      // A box that keeps its state across a redraw keeps the cursor too.
      var keepFocus = active && pane.contains(active) && active.getAttribute ? active.getAttribute('data-keep-focus') : null;
      var partAt = plan ? plan.at : null, newPart = partAt !== lastPartAt; lastPartAt = partAt;
      var mk = attendee() ? momentKey() : null, newMoment = mk !== lastMoment; lastMoment = mk;
      pane.replaceChildren();
      if (newPart) { var scroller = pane.closest && pane.closest('.p2-body'); if (scroller) scroller.scrollTop = 0; }
      if (mk && newMoment) { var momentScroller = pane.closest && pane.closest('.p2-body'); if (momentScroller) momentScroller.scrollTop = 0; }
      if (mk && newMoment) settleTop();
      if (inBreakout()) breakoutCard(pane);
      if (host) hostNow(pane); else { guestNow(pane); openDuring(pane, room.open, 'h2'); }
      pane.appendChild(status);
      if (filling && pane.contains(filling)) filling.focus({ preventScroll: true });
      if (keepFocus) { var kf = pane.querySelector('[data-keep-focus="' + keepFocus + '"]'); if (kf && !kf.hidden) kf.focus(); }
    }

    // --------------------------------------------------------------
    // Moves only a room in person allows (research/inroom)
    // --------------------------------------------------------------

    function store() { try { return window.localStorage; } catch (e) { return { getItem: function () { return null; }, setItem: function () {} }; } }
    function keepRec() { return pageRec || (pageRec = window.MyPage.load(store(), o.code)); }
    // What this person did, kept on this device alone: their answers (both
    // rounds), the workbook they filled in, and the ideas they proposed.
    function keepPage() {
      var MP = window.MyPage;
      if (!MP || !room || !room.on || !room.inperson || isHost()) return;
      var rec = keepRec(), q = room.question, ch = false;
      if (MP.noteTitle(rec, room.title)) ch = true;
      if (mine && q && mine.id === q.id && mine.answer && MP.noteAnswer(rec, q, mine.answer)) ch = true;
      if (mine && q && q.round === 2 && mine.id === q.id && mine.first && MP.noteAnswer(rec, q, mine.first, 1)) ch = true;
      if (wbMine && room.workbook && wbMine.id === room.workbook.id && MP.noteWorkbook(rec, room.workbook, wbMine.a)) ch = true;
      if (qmine && window.QuizLib && MP.noteQuiz && MP.noteQuiz(rec, qmine.first, qmine)) ch = true;
      if (qmine && MP.noteTable && MP.noteTable(rec, qmine.table && qmine.table.mark, qmine.table && qmine.table.pts, !!(room.quiz && room.quiz.board === 'teams'))) ch = true;
      if (ch) MP.save(store(), rec);
    }
    // The notes this person wrote for their own table group, from what the room sent this phone.
    function keepGroupNotes() {
      var MP = window.MyPage;
      if (!MP || !MP.noteGroup || !room || !room.inperson || isHost() || !myTable) return;
      var rec = keepRec(), ch = false;
      (myTable.notes || []).forEach(function (n) { if (n.mine && MP.noteGroup(rec, n.id, n.text)) ch = true; });
      if (ch) MP.save(store(), rec);
    }
    function forgetGroupNote(id) {
      var MP = window.MyPage;
      if (!MP || !MP.forgetGroup) return;
      var rec = keepRec();
      if (MP.forgetGroup(rec, id)) MP.save(store(), rec);
    }
    function keepIdea(board, text) {
      var MP = window.MyPage;
      if (!MP || !room || !room.inperson || isHost()) return;
      var rec = keepRec();
      if (MP.noteIdea(rec, board, text)) MP.save(store(), rec);
    }
    function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
    // The page is built here, from this device's own record, and handed over
    // by the browser; nothing is sent anywhere.
    function giveMyPage() {
      var MP = window.MyPage, rec = keepRec(), date = today();
      var res = MP.give({ document: document, URL: window.URL, Blob: window.Blob, open: function (u, t) { return window.open(u, t); }, later: function (f) { setTimeout(f, 4000); } }, MP.toMarkdown(rec, date), MP.fileName(date));
      if (res.how === 'blocked') say('Your browser kept the page from opening.');
    }
    function pageRow() {
      var row = el('div', 'actions open-mypage');
      row.appendChild(btn('Your page from today', 'outline', giveMyPage));
      return row;
    }
    // What the room came to, as counts: per question and moment, and nothing about anyone.
    function recapCard(parent, r, bare) {
      var sec = el('section', 'open-recap'); sec.setAttribute('aria-label', 'Recap');
      var stats = el('ul', 'open-recap-stats');
      [['device-mobile', r.joined, 'Phones'], ['table', r.tableNotes, 'Notes'], ['image', r.photos, 'Photos'], ['lightbulb', r.ideas, 'Ideas']].forEach(function (x) {
        var li = el('li'); li.appendChild(PC.icon(x[0])); li.appendChild(el('strong', null, String(x[1]))); li.appendChild(el('span', null, x[2]));
        li.setAttribute('aria-label', x[2] + ' ' + x[1]);
        stats.appendChild(li);
      });
      sec.appendChild(stats);
      function feel(f, label) {
        var p = el('p', 'open-recap-feel');
        p.appendChild(PC.icon('smiley'));
        var top = f.top ? RX.reaction(f.top) : null;
        p.appendChild(el('span', 'open-recap-lean', (f.net > 0 ? '+' : '') + f.net));
        if (top) p.appendChild(el('span', 'open-recap-top', top.emoji));
        p.setAttribute('aria-label', (label ? label + ': ' : '') + 'net lean ' + (f.net > 0 ? '+' : '') + f.net + (top ? ', most used ' + top.label : ''));
        return p;
      }
      r.questions.forEach(function (q) {
        var card = el('div', 'open-recap-q');
        card.appendChild(el('h3', null, q.prompt));
        if (q.choices && q.rounds[0].counts) {
          var ul = el('ul', 'open-recap-rows');
          q.choices.forEach(function (c, i) {
            var li = el('li'); li.appendChild(el('span', 'open-recap-label', c));
            var rounds = el('span', 'open-recap-rounds');
            q.rounds.forEach(function (rd, k) {
              var n = (rd.counts && rd.counts[i]) || 0, line = el('span', 'open-recap-round'), bar = el('span', 'open-recap-bar is-r' + (k + 1)), fill = el('i');
              fill.style.width = (rd.total ? Math.round(n * 100 / rd.total) : 0) + '%'; bar.appendChild(fill);
              if (q.rounds.length > 1) line.appendChild(el('span', 'open-recap-r', String(k + 1)));
              line.appendChild(bar); line.appendChild(el('span', 'open-recap-n', String(n)));
              line.setAttribute('aria-label', (q.rounds.length > 1 ? 'Round ' + (k + 1) + ': ' : '') + n);
              rounds.appendChild(line);
            });
            li.appendChild(rounds);
            ul.appendChild(li);
          });
          card.appendChild(ul);
        } else card.appendChild(el('p', 'open-recap-total', q.rounds.map(function (rd) { return rd.total; }).join(' then ') + ' answers'));
        if (q.feel) card.appendChild(feel(q.feel, 'Reactions'));
        sec.appendChild(card);
      });
      r.moments.forEach(function (m) {
        var card = el('div', 'open-recap-q is-moment');
        card.appendChild(el('h3', null, m.label)); card.appendChild(feel(m.feel, 'Reactions'));
        sec.appendChild(card);
      });
      if (r.feel) { var all = el('div', 'open-recap-q is-whole'); all.appendChild(el('h3', null, 'The whole session')); all.appendChild(feel(r.feel, 'Reactions')); sec.appendChild(all); }
      if (!bare) sec.appendChild(btn('Download the recap', 'outline', function () { exportRecap(r); }, { icon: 'floppy-disk' }));
      parent.appendChild(sec);
    }
    function exportRecap(r) {
      var MP = window.MyPage, date = today();
      var text = RR.recapMarkdown(r, date, function (id) { var x = RX.reaction(id); return x ? x.label : id; });
      MP.give({ document: document, URL: window.URL, Blob: window.Blob, open: function (u, t) { return window.open(u, t); }, later: function (f) { setTimeout(f, 4000); } }, text, 'recap-' + date + '.md');
    }
    // Table groups for the leader: make them, send a prompt to every group,
    // debrief one group at a time on the projector, and end them. Names show
    // here and nowhere else.
    // The room's reactions over time, for the leader: a smoothed trace of Agree and Disagree,
    // how much was said, and the emoji of the moment on now. Counts only.
    function paintPulse() {
      var PU = window.PulseLib;
      if (!PU || !pulseCard || !pulseCard.getClientRects().length) return;
      pulseCard.replaceChildren();
      var v = PU.view(pulseData, Date.now(), { emoji: 4 });
      pulseCard.appendChild(el('p', 'open-pulse-moment', 'Reactions: ' + (v.label || (room && room.moment && room.moment.label) || 'this moment')));
      var host = el('div', 'open-pulse-trace'); pulseCard.appendChild(host);
      PU.draw(document, host, v);
      if (v.emoji.length) {
        var ul = el('ul', 'open-pulse-emoji');
        v.emoji.forEach(function (x) { var r = RX.reaction(x.id); var li = el('li', null, (r ? r.emoji : '') + ' ' + x.n); li.setAttribute('aria-label', (r ? r.label : x.id) + ' ' + x.n); ul.appendChild(li); });
        pulseCard.appendChild(ul);
      }
    }
    setInterval(function () { if (pulseCard && room && (room.reactsOpen || room.stancesOpen)) paintPulse(); }, 5000);
    // The trace is drawn only while its tab shows, so it is drawn again the moment the tab does.
    o.root.addEventListener('click', function (e) { var t = e.target && e.target.closest && e.target.closest('[role="tab"]'); if (t) setTimeout(paintPulse, 0); });
    function tablesControls(box, mode) {
      if (!RT) return;
      var sec = el('div', 'open-tables');
      if (!room.tables) {
        if (mode === 'running') return;
        var sf = el('div', 'open-move');
        var n = PC.numStepper({ id: 'live-group-size', label: 'People per group', value: RT.FIRST, min: RT.MIN, max: RT.MAX });
        var go = btn('Make groups', 'tonal', function () { send({ t: 'tables', size: RT.sizeOf(n.value()) }); });
        var row = el('div', 'open-move-row'); row.appendChild(n); row.appendChild(go); sf.appendChild(row);
        sec.appendChild(sf);
        box.appendChild(sec);
        return;
      }
      if (mode === 'start') return;
      var list = RT.leader(tablesLead, room.tables), ul = el('ul', 'open-tables-groups'), debriefing = room.tables.debrief != null;
      var boardsOn = room.tables.boards === true, GB = window.GroupBoard, shownMark = boardsOn ? room.tables.board : null;
      gbLeadPaint = [];
      list.forEach(function (g) {
        var li = el('li');
        li.appendChild(el('span', 'open-tables-mark', g.mark));
        li.appendChild(el('span', 'small', (g.names.length ? g.names.join(', ') : L.counted(g.count, 'person', 'people')) + (g.notes.length ? ' · ' + L.counted(g.notes.length, 'note', 'notes') : '')));
        var b = btn('Debrief ' + g.mark, 'outline', function () { send(boardsOn ? { t: 'tableBoards', show: g.index } : { t: 'tableDebrief', group: g.index }); });
        if ((boardsOn ? shownMark === g.mark : debriefing && room.tables.debrief.mark === g.mark)) b.setAttribute('aria-pressed', 'true');
        li.appendChild(b);
        ul.appendChild(li);
        if (g.notes.length) {
          var nl = el('ul', 'small');
          g.notes.forEach(function (n) { nl.appendChild(el('li', null, (n.name || 'Someone') + ': ' + n.text)); });
          li.appendChild(nl);
        }
        if (boardsOn && GB) {
          var cv = el('canvas', 'open-board-thumb'); cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'Board of group ' + g.mark);
          li.appendChild(cv);
          var paint = function () {
            var mine = boardsLead && boardsLead.filter(function (x) { return x.index === g.index; })[0];
            var w = 320, h = Math.round(w * GB.H / GB.W);
            if (cv.width !== w) { cv.width = w; cv.height = h; }
            GB.draw(cv.getContext('2d'), w, h, mine ? mine.strokes : [], { line: 5 });
          };
          gbLeadPaint.push(paint); paint();
          li.appendChild(btn('Save ' + g.mark + ' to my Drive', 'text small', function () { saveBoard(g); }, { icon: 'cloud-arrow-up' }));
          li.appendChild(btn('Download ' + g.mark, 'text small', function () { downloadBoard(g); }, { icon: 'arrow-down' }));
        }
      });
      sec.appendChild(ul);
      var pf = el('form', 'open-add'), pi = labeled('input', 'live-group-prompt', 'Prompt for every table', room.tables.prompt || '', 'Say what each table does'); pi.input.maxLength = 200;
      pf.appendChild(pi.box);
      var ps = btn('Send to groups', 'outline', function () { pf.requestSubmit(); }); ps.type = 'submit'; pf.appendChild(ps);
      pf.addEventListener('submit', function (e) { e.preventDefault(); send({ t: 'tablesPrompt', text: pi.input.value }); });
      sec.appendChild(pf);
      if (debriefing && !boardsOn) sec.appendChild(btn('Back to groups', 'outline', function () { send({ t: 'tableDebrief', group: null }); }));
      if (GB) {
        sec.appendChild(btn(boardsOn ? 'Stop group boards' : 'Group boards', 'outline', function () { send({ t: 'tableBoards', on: !boardsOn }); }, { icon: boardsOn ? 'stop' : 'pencil-simple' }));
        if (boardsOn) {
          var at = shownMark == null ? -1 : list.map(function (g) { return g.mark; }).indexOf(shownMark);
          var prev = btn('Previous group', 'outline', function () { send({ t: 'tableBoards', show: at - 1 }); }, { icon: 'caret-left' });
          var next = btn('Next group', 'outline', function () { send({ t: 'tableBoards', show: at + 1 }); }, { icon: 'caret-right' });
          prev.disabled = at <= 0; next.disabled = at >= list.length - 1;
          sec.appendChild(prev); sec.appendChild(next);
          if (shownMark != null) sec.appendChild(btn('Back to groups', 'outline', function () { send({ t: 'tableBoards', show: null }); }));
          if (gbNote) { var gn = el('p', 'small', gbNote); gn.setAttribute('role', 'status'); sec.appendChild(gn); }
        }
      }
      if (window.QuizView && window.QuizView.scoring && quizLead) window.QuizView.scoring(sec, { quiz: quizLead, send: send, btn: btn });
      if (mode !== 'running') sec.appendChild(btn('End table groups', 'outline', function () { send({ t: 'tables', open: false }); }));
      box.appendChild(sec);
    }
    // A group's board as a PNG, kept only by the leader pressing Save or Download.
    function boardPicture(g) {
      var GB = window.GroupBoard, mine = boardsLead && boardsLead.filter(function (x) { return x.index === g.index; })[0];
      return GB && mine ? GB.toBlob(document, mine.strokes) : Promise.reject(new Error('That board is not here yet.'));
    }
    function saveBoard(g) {
      var D = window.MyDrive, GB = window.GroupBoard;
      if (!D || !D.photos || !GB) return;
      gbNote = 'Saving'; nowKey = null; drawNow();
      Promise.all([D.connect(), boardPicture(g)]).then(function (r) {
        return D.photos(r[0], [{ name: GB.fileName(g.mark), blob: r[1], type: 'image/png' }], 'Group boards ' + new Date().toISOString().slice(0, 10));
      }).then(function () { gbNote = 'Saved group ' + g.mark + ' in your Drive.'; nowKey = null; drawNow(); }, function (e) { gbNote = e.message; nowKey = null; drawNow(); });
    }
    function downloadBoard(g) {
      var GB = window.GroupBoard;
      boardPicture(g).then(function (blob) {
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = GB.fileName(g.mark);
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
      }, function (e) { gbNote = e.message; nowKey = null; drawNow(); });
    }
    // Photo to the board (research/inroom): the leader asks, each phone may send a
    // few photos to the leader alone, the leader chooses what goes on the
    // projector, and keeps the photos only by pressing Save or Download.
    function photoControls(box, mode) {
      var PL = window.PhotoLib;
      if (!PL) return;
      var p = room.photos, sec = el('div', 'open-photos');
      if (!p) {
        if (mode === 'running') return;
        var f = el('form', 'open-move'), lf = labeled('input', 'live-photo-prompt', 'What to photograph', '', 'Your table\u2019s poster'); lf.input.maxLength = 200;
        f.appendChild(lf.box);
        var go = btn('Ask for photos', 'tonal', function () { f.requestSubmit(); }); go.type = 'submit'; f.appendChild(go);
        f.addEventListener('submit', function (e) { e.preventDefault(); send({ t: 'photos', prompt: lf.input.value }); });
        sec.appendChild(f);
        box.appendChild(sec);
        return;
      }
      if (mode === 'start') return;
      sec.appendChild(el('p', 'small', L.counted(p.count, 'photo', 'photos') + ' of ' + PL.LIMITS.photos));
      if (!(mode === 'running' && p.open)) sec.appendChild(btn(p.open ? 'Stop taking photos' : 'Take photos again', 'outline', function () { send(p.open ? { t: 'photos', open: false } : { t: 'photos', prompt: p.prompt }); }));
      var ul = el('ul', 'open-photos-grid');
      leaderPhotos.forEach(function (it, n) {
        var li = el('li'), img = document.createElement('img');
        img.src = it.data; img.alt = 'Photo ' + (n + 1) + (it.name ? ' from ' + it.name : '');
        li.appendChild(img);
        if (it.name) li.appendChild(el('span', 'small', it.name));
        var on = photoPick.indexOf(it.id) >= 0;
        var pick = btn(on ? 'Chosen' : 'Choose', 'outline small', function () {
          photoPick = on ? photoPick.filter(function (x) { return x !== it.id; }) : photoPick.concat([it.id]).slice(-PL.LIMITS.grid);
          nowKey = null; drawNow();
        });
        pick.setAttribute('aria-pressed', String(on));
        li.appendChild(pick);
        li.appendChild(btn('Show on the board', 'outline small', function () { send({ t: 'photoShow', ids: [it.id] }); }));
        li.appendChild(btn('Remove', 'text small', function () { send({ t: 'photoRemove', id: it.id }); }));
        ul.appendChild(li);
      });
      if (leaderPhotos.length) sec.appendChild(ul);
      if (photoPick.length > 1) sec.appendChild(btn('Show ' + photoPick.length + ' together', 'outline', function () { send({ t: 'photoShow', ids: photoPick }); }, { icon: 'projector-screen' }));
      if (p.shown) sec.appendChild(btn('Take down', 'outline', function () { send({ t: 'photoShow', ids: [] }); }));
      if (leaderPhotos.length) {
        sec.appendChild(btn('Save to my Drive', 'outline', savePhotos));
        sec.appendChild(btn('Download a zip', 'outline', downloadPhotos));
      }
      var note = el('p', 'small', photoNote); note.setAttribute('role', 'status'); sec.appendChild(note);
      sec.appendChild(btn('Clear the photos', 'text', function () { send({ t: 'photosClear' }); }));
      box.appendChild(sec);
    }
    function savePhotos() {
      var D = window.MyDrive, PL = window.PhotoLib;
      if (!D || !D.photos || !PL || !leaderPhotos.length) return;
      photoNote = 'Saving'; nowKey = null; drawNow();
      D.connect().then(function (token) {
        var list = PL.files(leaderPhotos).map(function (f) { return { name: f.name, blob: new Blob([f.bytes], { type: 'image/jpeg' }) }; });
        return D.photos(token, list, 'Photo to the board ' + new Date().toISOString().slice(0, 10));
      }).then(function (r) { photosSaved = true; photoNote = 'Saved ' + L.counted(r.count, 'photo', 'photos') + ' in your Drive.'; nowKey = null; drawNow(); }, function (e) { photoNote = e.message; nowKey = null; drawNow(); });
    }
    function downloadPhotos() {
      var PL = window.PhotoLib;
      if (!PL || !leaderPhotos.length) return;
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([PL.zip(PL.files(leaderPhotos))], { type: 'application/zip' }));
      a.download = 'photo-to-the-board.zip';
      document.body.appendChild(a); a.click(); a.remove();
      photosSaved = true;
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
    }
    // A photo a phone took, shrunk on the phone before anything is sent.
    function decodePhoto(file) {
      function viaImage() {
        return new Promise(function (resolve, reject) {
          var url = URL.createObjectURL(file), img = new Image();
          img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
          img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('image')); };
          img.src = url;
        });
      }
      return window.createImageBitmap ? createImageBitmap(file, { imageOrientation: 'from-image' }).catch(viaImage) : viaImage();
    }
    function sendPhoto(file) {
      var PL = window.PhotoLib;
      if (!PL) return;
      photoBusy = true; photoNote = ''; nowKey = null; drawNow();
      var src = null;
      function failed() { photoBusy = false; photoNote = 'That photo could not be used.'; nowKey = null; drawNow(); }
      PL.fit(function (edge, q) {
        return (src || (src = decodePhoto(file))).then(function (img) {
          var d = PL.scale(img.width, img.height, edge), c = document.createElement('canvas');
          c.width = d.w; c.height = d.h;
          c.getContext('2d').drawImage(img, 0, 0, d.w, d.h);
          return c.toDataURL('image/jpeg', q);
        });
      }).then(function (data) { if (!data) return failed(); send({ t: 'photo', data: data }); }, failed);
    }
    // One big button, and one fact: only the leader sees the photo.
    function photoCard(pane) {
      var PL = window.PhotoLib, p = room.photos;
      var card = el('section', 'room-photo');
      card.setAttribute('aria-label', 'Photo to the board');
      if (p.prompt) card.appendChild(el('h2', null, p.prompt));
      if (PL && myPhotos < PL.LIMITS.each) {
        var word = myPhotos ? 'Take another photo' : 'Take a photo';
        var pick = el('label', PC.spec({ label: word, variant: 'primary', icon: 'image' }).cls + ' file-pick room-photo-pick');
        pick.innerHTML = '<svg aria-hidden="true" focusable="false"><use href="' + PC.SPRITE + 'image"/></svg>';
        pick.appendChild(el('span', 'ctl-label', word));
        var input = el('input'); input.type = 'file'; input.accept = 'image/*'; input.setAttribute('capture', 'environment');
        input.addEventListener('change', function () { var f = input.files && input.files[0]; input.value = ''; if (f) sendPhoto(f); });
        pick.appendChild(input);
        card.appendChild(pick);
      }
      var line = el('p', 'small', photoBusy ? 'Sending' : photoNote || (myPhotos ? 'Sent to the leader.' : ''));
      line.setAttribute('role', 'status');
      card.appendChild(line);
      card.appendChild(el('p', 'small', 'Only the leader sees your photo.'));
      pane.appendChild(card);
    }
    // A calm full screen on a phone: one word for Look up, or the prompt and
    // a quiet count for Turn to your neighbor. It draws itself again from a
    // local timer, so the phone says nothing to the room while it runs, and
    // it never vibrates or flashes.
    // What a screen reader hears from the calm screens: a word when one starts and when the clock ends, never the seconds between.
    var announcer = null, calmEnds = 0;
    function announce(text) {
      if (!announcer) { announcer = el('p', 'visually-hidden'); announcer.setAttribute('role', 'status'); announcer.setAttribute('aria-live', 'polite'); document.body.appendChild(announcer); }
      announcer.textContent = text;
    }
    function spoken(s) {
      var m = Math.floor(s / 60), r = s % 60, out = [];
      if (m) out.push(m + (m === 1 ? ' minute' : ' minutes'));
      if (r || !m) out.push(r + (r === 1 ? ' second' : ' seconds'));
      return out.join(' ');
    }
    function drawCalm(gone) {
      var c = gone || !RM || !room || isHost() || frameRole === 'host' ? null : RM.calm(room, Date.now(), leftNeighbor);
      clearTimeout(calmTick);
      if (!c) {
        if (calmEl) {
          if (calmEl.getAttribute('data-calm-kind') === 'neighbor' && !gone && !calmEl.getAttribute('data-left') && Date.now() >= calmEnds) announce('The time is up.');
          calmEl.remove(); calmEl = null;
        }
        return;
      }
      var key = c.kind + '|' + (c.prompt || '') + '|' + (c.kind === 'neighbor' ? c.key : (c.text || ''));
      if (calmEl && calmEl.getAttribute('data-calm') === key) {
        if (c.kind === 'neighbor') {
          var clock = calmEl.querySelector('.room-calm-clock');
          if (clock && clock.textContent !== c.text) clock.textContent = c.text;
          calmTick = setTimeout(function () { drawCalm(); }, 500);
        }
        return;
      }
      if (calmEl) calmEl.remove();
      calmEl = el('div', 'room-calm is-' + c.kind);
      calmEl.setAttribute('data-calm', key);
      calmEl.setAttribute('data-calm-kind', c.kind);
      calmEl.setAttribute('role', 'group');
      calmEl.setAttribute('aria-label', c.kind === 'look' ? 'Look up' : 'Turn to your neighbor');
      if (c.kind === 'look') { calmEl.appendChild(el('p', 'room-calm-word', c.word)); announce('Look up.'); }
      else {
        calmEl.appendChild(el('p', 'room-calm-prompt', c.prompt));
        var ck = el('p', 'room-calm-clock', c.text);
        ck.setAttribute('role', 'timer'); ck.setAttribute('aria-live', 'off');
        calmEl.appendChild(ck);
        var leave = btn('Leave', 'outline', function () { leftNeighbor = c.key; calmEl.setAttribute('data-left', '1'); drawCalm(); });
        leave.classList.add('room-calm-leave');
        calmEl.appendChild(leave);
        calmEnds = c.key;
        announce((/^turn to your neighbou?r/i.test(c.prompt) ? '' : 'Turn to your neighbor. ') + c.prompt + ' ' + spoken(c.seconds) + '.');
        calmTick = setTimeout(function () { drawCalm(); }, 500);
      }
      document.body.appendChild(calmEl);
    }
    function bars(pane, live) {
      var q = room.question, r = L.results({ kind: q.kind, choices: q.choices, points: q.points }, room.summary || {});
      var list = el('ul', 'open-bars');
      r.rows.forEach(function (x) {
        var li = el('li');
        li.appendChild(el('span', 'open-bar-label', x.label));
        li.appendChild(el('span', 'open-bar-n', x.text));
        var b = el('span', 'open-bar'); b.style.setProperty('--share', x.share + '%');
        li.appendChild(b); list.appendChild(li);
      });
      if (r.rows.length) pane.appendChild(list);
      if (q.kind === 'sort' && window.QuestionView && window.QuestionView.sortResults && r.cards.length) pane.appendChild(window.QuestionView.sortResults(r));
      if (q.kind === 'weigh' && window.Heft) pane.appendChild(window.Heft.results(L.results(Object.assign({}, q), room.summary || {}), { onLift: isHost() ? function (n, on) { send({ t: 'lift', n: n, on: on }); } : null }));
      // The host sees where the stones went before revealing them; everyone else, after.
      if (q.kind === 'spend' && window.Stones) {
        var fell = L.results(q, words && words.id === q.id && words.stones ? { stones: words.stones } : room.summary || {});
        if (isHost() || (room.summary || {}).stones) pane.appendChild(window.Stones.results(fell, room.first && room.first.id === q.of && room.first.summary && room.first.summary.stones ? L.stoneRows(room.first.summary.stones, q.choices.length).map(function (x) { return x[1]; }) : null));
      }
      // Which ideas people tied: the host before revealing them; everyone else, after.
      if (q.kind === 'tie' && window.Ties) {
        var tw = L.results(q, words && words.id === q.id && words.ties ? { ties: words.ties, total: r.total } : room.summary || {});
        if (isHost() || (room.summary || {}).ties) pane.appendChild(window.Ties.results(tw));
      }
      // The host sees the dots before revealing them (the relay's words
      // message); everyone else, once they are revealed.
      if (q.kind === 'dot' && window.QuestionView) {
        var dots = words && words.id === q.id && words.dots ? words.dots : r.dots;
        pane.appendChild(window.QuestionView.dotField({ svg: roomSlide(), all: dots, max: L.DOTS }).el);
      }
      if (q.kind === 'mark' && window.QuestionView) {
        var marked = words && words.id === q.id && words.marks ? words : r;
        pane.appendChild(window.QuestionView.markField({ svg: roomSlide(), all: marked.marks, max: L.MARKS }).el);
        if (marked.more) pane.appendChild(el('p', 'small', 'Showing ' + marked.marks.length + ' of ' + (marked.marks.length + marked.more) + ' marks.'));
      }
      if (q.kind === 'weigh' && r.total) pane.appendChild(el('p', 'small', L.results(q, room.summary || {}).note));
      if (live) return;
      pane.appendChild(el('p', 'small', q.kind === 'dot' ? L.counted(r.total, 'person', 'people') + ' placed dots, with no names.' : q.kind === 'mark' ? L.counted(r.total, 'person', 'people') + ' marked, with no names.' : q.kind === 'sort' ? L.counted(r.total, 'person', 'people') + ' sorted, with no names.' : q.kind === 'weigh' ? L.counted(r.total, 'person', 'people') + ' weighed in, with no names.' : q.kind === 'spend' ? L.counted(r.total, 'person', 'people') + ' placed stones, with no names.' : q.kind === 'tie' ? L.counted(r.total, 'person', 'people') + ' tied ideas, with no names.' : L.counted(r.total, 'answer', 'answers') + ', with no names.'));
      if (q.kind === 'sort' && r.note) pane.appendChild(el('p', 'small', r.note));
    }
    // The slide the room is on, as the picture a dot or mark question is answered on.
    function roomSlide() { return window.QuestionView ? window.QuestionView.slideSvg({ text: shown(), at: room.at, shown: room.shown }) : ''; }
    var cameFrom = null;
    // A session from the host's Drive, run part by part (SessionPlan).
    function runPart(i) {
      var P = window.SessionPlan, part = plan && plan.parts[i];
      if (!P || !part) return;
      plan.at = i; put(PLAN, JSON.stringify(plan));
      // The question before this part: a room in person closes it just below.
      cameFrom = { at: i, id: room && room.question && (room.inperson || !room.question.open) ? room.question.id : null };
      if (fillHeld && fillHeld.at === i) fillHeld.from = cameFrom.id; // here again, with what was ticked and typed
      if (liveLead()) { codeAway(); wrapping = false; confirmLive = false; try { sessionStorage.removeItem('hs-wrap:' + o.code); } catch (e) {} }
      // In a room in person a part starts at once: an open question closes first (it stays for the leader to show), and a timer that ran out goes.
      if (room && room.inperson) {
        if (room.question && room.question.open !== false) send({ t: 'close' });
        if (room.clock && !R.clockLive(room)) send({ t: 'clock', seconds: 0 });
      }
      if (part.kind === 'talk') {
        talk = part.slides; put(TALK, talk); slidesKey = null; ghKick();
        // A first slide that builds starts with its first point, as Start the slides does.
        var first = R.stops(SL.frames(talk))[0];
        if (first && first.shown) send({ t: 'talk', text: deck(), title: (plan && plan.title) || R.titleOf(talk), show: true, at: first.slide, shown: first.shown });
        else sendTalk(true);
      }
      else {
        var ms = P.messages(part, i, { inperson: !!(room && room.inperson) });
        // In a room in person the phones hold one moment: a workbook left open follows no further than its own part.
        if (room && room.inperson && room.workbook && room.workbook.open && part.kind !== 'workbook') send({ t: 'workbook', close: true });
        // In Zoom, a site Zoom's frame would show blank goes up as a link card, as Show a website does.
        ms.forEach(function (m) {
          if (IN_ZOOM && m && m.t === 'site' && window.HSZoomLinks && window.HSZoomLinks.frames && !window.HSZoomLinks.frames(m.url)) m.tab = true;
          // In a room in person a page that refuses a frame goes up as a card each person opens on their own screen, never a blank projector.
          if (room && room.inperson && m && m.t === 'site' && part.kind === 'site') return framed(m.url).then(function (ok) { if (!ok) m.tab = true; send(m); });
          send(m);
        });
      }
      // What this part asks people to open in their own tab; a part without
      // any takes the last part's away (ADDON-DESIGN.md, Open during this part).
      var items = part.open || [];
      if (items.length || (room && room.open && room.open.length)) send({ t: 'open', items: items });
      nowKey = null; drawNow(); drawTop();
    }
    // Open during this part: one row an item (PreworkLib.row), no count or caption.
    function openDuring(box, items, head) {
      var W = window.PreworkLib;
      if (!W || !items || !items.length) return;
      var g = el('section', 'p2-group open-during');
      g.appendChild(el(head, head === 'h3' ? 'open-label' : null, 'Open during this part'));
      var ul = el('ul', 'open-items');
      items.forEach(function (it) { ul.appendChild(W.row(it)); });
      g.appendChild(ul);
      box.appendChild(g);
    }
    // The session from the host's Drive, as the card's run of show: one line
    // a part, the current one marked; the bar's Next names the next part.
    function planNow(C, total, here) {
      var K = window.PartCardLib, live = liveLead();
      var rows = K.runOfShow(plan.parts.map(function (p, i) { return { key: String(i), name: p.title, kind: p.kind, minutes: p.minutes }; }), plan.at == null ? -1 : plan.at);
      // The next row says what is in it, in a few words (a question's prompt, how many slides).
      if (live) rows.forEach(function (r, i) {
        var p = plan.parts[i];
        if (r.state === 'next' || r.state === 'later') r.peek = p.kind === 'question' && p.prompt ? p.prompt : p.kind === 'talk' ? L.counted(SL.count(p.slides), 'slide', 'slides') : p.kind === 'card' || p.kind === 'clock' ? 'A card on the projector' : '';
        if (r.state === 'later') r.peek = '';
        r.kind = K.kindWord(p);
      });
      C.runOfShow(rows, {
        window: IN_ZOOM || live,
        shape: !!(room && room.inperson),
        onPick: function (key) { runPart(Number(key)); },
        ask: function (row) {
          if (room && room.inperson && !live) return '';
          var st = { open: asking() && !!(room.question && room.question.open), here: here, answered: total, tabs: true };
          return K.answersComing(st) ? K.leaveWords(st, row.title) : '';
        }
      });
    }
    // Show your work: the offers, by name, each one a button that puts it on
    // the stage (room-logic.js 'works', 'work', 'feature').
    // Each builder's slice (ADDON-DESIGN.md, "Each builder's slice of the
    // time"): the minutes of the session's part on now, shared by the people
    // here who offered work; the slice each was given is kept in this tab.
    function slicesKey() { return 'hs-slices:' + o.code + ':' + (plan && plan.at != null ? plan.at : ''); }
    function slicesGiven() { try { return JSON.parse(sessionStorage.getItem(slicesKey()) || '{}') || {}; } catch (e) { return {}; } }
    function slicesNow() {
      var p = plan && plan.at != null ? plan.parts[plan.at] : null;
      if (!room.worksOpen || !p || !p.minutes) return null;
      var ids = Array.isArray(room.people) ? room.people.map(function (x) { return x.id; }) : null;
      var people = (Array.isArray(works) ? works : []).map(function (w) { return { id: w.id, here: !ids || ids.indexOf(w.id) >= 0, queued: true }; });
      return A.showSlices({ minutes: p.minutes, people: people, given: slicesGiven() });
    }
    // Bringing a builder up starts their own clock on every stage; it runs
    // out to Time is up and cuts no one.
    function startTurn(w) {
      var s = slicesNow(), m = s && (s.of[w.id] || s.each), c = m ? A.turnClock(w.name || 'Someone', m) : null;
      if (!c) return;
      var given = slicesGiven();
      if (!given[w.id]) { given[w.id] = m; try { sessionStorage.setItem(slicesKey(), JSON.stringify(given)); } catch (e) {} }
      send(c);
    }
    function worksNow(pane) {
      var box = el('section', 'p2-group open-works');
      box.appendChild(el('h2', null, 'Work to show'));
      var list = Array.isArray(works) ? works : [];
      var slice = list.length ? A.sliceWords(slicesNow()) : '';
      if (slice) box.appendChild(el('p', 'small p2-slice', slice));
      if (!list.length) box.appendChild(el('p', 'small', 'No one has offered yet.'));
      var ul = el('ul', 'open-notes');
      list.forEach(function (w) {
        var li = el('li'), on = room.show === 'page' && room.page && room.page.url === w.url && room.page.name === (w.name ? w.name + '’s work' : 'Someone’s work');
        var who = el('span'); who.appendChild(el('strong', null, w.name || 'Someone'));
        who.appendChild(el('span', 'small open-work-url', ' ' + w.url.replace(/^https:\/\//, '')));
        if (w.tab) who.appendChild(el('span', 'small', ' ' + W.routeTab));
        li.appendChild(who);
        var b = btn(on ? 'On the stage' : 'Show it', 'outline small', function () {
          if (w.tab) { send({ t: 'feature', id: w.id }); return startTurn(w); }
          canFrame(w.url).then(function (c) { if (c.ok) { send({ t: 'feature', id: w.id }); startTurn(w); } else say(c.text); });
        });
        b.setAttribute('aria-pressed', String(!!on));
        li.appendChild(b); ul.appendChild(li);
      });
      if (list.length) box.appendChild(ul);
      box.appendChild(btn('Stop asking', 'text', function () { send({ t: 'works', open: false }); }));
      pane.appendChild(box);
    }
    // Show my work, the same as a cohort's panel (ADDON-DESIGN.md, "Showing a
    // learner's app"; Ben chose it December 9, 2026): the route that fits a
    // link is chosen as soon as the link is in, before anyone tries it, and
    // the person may choose another. An open room has no screen sharing of its
    // own in the main call, so its screen is Meet's.
    var workDraft = '', workPick = null, workSays = {}, workSaid = '';
    function workCheck(href) {
      if (!href || Object.prototype.hasOwnProperty.call(workSays, href)) return;
      workSays[href] = null;
      canFrame(href).then(function (c) { workSays[href] = c.word || null; nowKey = null; drawNow(); });
    }
    function offerWork(pane) {
      var box = el('section', 'p2-group open-works');
      box.appendChild(el('h2', null, W.work));
      if (myWork) {
        var line = el('p', 'small', W.workOffered);
        box.appendChild(line);
        box.appendChild(el('p', 'small open-work-url', myWork.replace(/^https:\/\//, '')));
        box.appendChild(btn('Take it back', 'text', function () { send({ t: 'work', url: '' }); }));
        pane.appendChild(box);
        return;
      }
      var href = /^https:\/\//.test(workDraft) ? workDraft : '';
      var fit = A.showRoute(href, href ? workSays[href] : null);
      var route = workPick && workPick.url === href && (workPick.route === 'screen' || fit[workPick.route]) ? workPick.route : fit.route;
      var f = el('form', 'open-add is-stack'), i = field('input', W.workAddress, workDraft);
      i.type = 'url'; i.placeholder = 'https://'; i.maxLength = 2000;
      i.addEventListener('input', function () { workDraft = i.value.trim(); });
      // Checked when the link is in: on leaving the box, or on Enter.
      i.addEventListener('change', function () { workDraft = i.value.trim(); workSaid = ''; if (/^https:\/\//.test(workDraft)) workCheck(workDraft); nowKey = null; setTimeout(drawNow, 0); });
      f.appendChild(i);
      box.appendChild(f);
      f.appendChild(PC.routes({ label: W.work, current: route, items: [
        { key: 'stage', label: W.routeStage, off: !fit.stage },
        { key: 'tab', label: W.routeTab, off: !fit.tab },
        { key: 'screen', label: W.routeScreen }
      ], onPick: function (k) { workPick = { url: href, route: k }; nowKey = null; drawNow(); } }));
      var why = href && fit.route === 'tab' ? W.whyTab(workSays[href]) : '';
      if (why) f.appendChild(el('p', 'small', why));
      var said = el('p', 'small', workSaid); said.setAttribute('role', 'status');
      var go = PC.submit(W.workGo, 'primary');
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var h = workDraft = i.value.trim();
        // The link may be newer than the routes drawn: its own route, then.
        var now = A.showRoute(h, workSays[h] || null), r = h === href ? route : now.route;
        if (r === 'screen') { workSaid = IN_ZOOM ? 'Use Share at the foot of the Zoom window.' : 'Use Share screen at the foot of the Meet window.'; myScreen = true; nowKey = null; drawNow(); sendPlace(frameRole); return; }
        if (!/^https:\/\//.test(h)) { said.textContent = 'That address cannot be shown here. Use a page that starts with https://.'; return; }
        if (r === 'tab') { workSaid = ''; myWorkTab = true; myScreen = false; send({ t: 'work', url: h, tab: true }); i.blur(); return; }
        said.textContent = 'Checking that it can be shown…';
        canFrame(h).then(function (c) {
          workSays[h] = c.word || null;
          // The check says no after all: the tab is chosen, and nothing is offered.
          if (!A.showRoute(h, c.word || null).stage) { workPick = null; workSaid = ''; nowKey = null; drawNow(); return; }
          if (!c.ok && c.word !== 'slow' && c.word !== 'unreachable') { said.textContent = c.text; return; }
          workSaid = ''; myWorkTab = false; myScreen = false; send({ t: 'work', url: c.url || h }); i.blur();
        });
      });
      f.appendChild(go);
      box.appendChild(said);
      pane.appendChild(box);
    }
    // Breakout rooms (room-logic.js 'groups'): who is in which Meet call.
    function personName(id) { var p = (room.people || []).filter(function (x) { return x.id === id; })[0]; return (p && p.name) || 'Someone'; }
    function groupsNow(pane, host) {
      var bk = room.breakout, ph = bk ? R.roomsPhase(bk, Date.now()) : null;
      // Called back: everyone in this call is where they should be.
      if (!host && ph && ph.phase !== 'running') return;
      var box = el('section', 'p2-group open-groups');
      var mineAt = -1;
      room.groups.forEach(function (g, i) { if (g.members.indexOf(you) >= 0) mineAt = i; });
      var mineRoom = bk && mineAt >= 0 ? bk.rooms[mineAt] : null;
      box.appendChild(el('h2', null, host ? 'Breakout rooms' : mineAt >= 0 ? 'Go to your room' : 'Choose a room'));
      if (mineRoom && !host) {
        var named = el('p', 'signal-room');
        named.appendChild(document.createTextNode('Your room: '));
        named.appendChild(el('strong', null, mineRoom.name));
        box.appendChild(named);
        if (mineRoom.prompt) box.appendChild(el('p', 'signal-prompt', mineRoom.prompt));
      }
      // The card's clock ticks from the rooms' own end time, as the stage's
      // does (Open rooms, rule 19; real call, December 4, 2026: it froze at
      // 9:59 while the stage said 9:50). The words suit where it is drawn:
      // the room's own page is not a call (PanelWords roomGoPage).
      if (!host && bk && bk.endsAt) { var tl = el('p', 'signal-time'); tl.setAttribute('data-ends-at', String(bk.endsAt)); tickLeft(tl); box.appendChild(tl); }
      var goLine = IN_ZOOM ? '' : o.stageHere ? W.roomGoPage : W.roomGo;
      if (!host && goLine) box.appendChild(el('p', 'small', goLine));
      var ol = el('ol', 'open-group-list');
      room.groups.forEach(function (g, i) {
        if (!host && mineAt >= 0 && i !== mineAt) return;
        var li = el('li');
        li.appendChild(el('strong', null, bk && bk.rooms[i] ? bk.rooms[i].name : 'Room ' + (i + 1)));
        var names = g.members.map(function (id, k) { return id === you ? null : (g.names && g.names[k]) || personName(id); }).filter(function (x) { return x !== null; });
        li.appendChild(el('span', 'small', names.length ? (host ? '' : 'With ') + names.join(', ') : !host && i === mineAt ? 'Just you' : 'No one yet'));
        if (IN_ZOOM) li.appendChild(el('span', 'small', host ? 'Visit from Zoom’s Breakout Rooms' : window.HSZoomMobile ? 'Zoom moves you there and closes this; reopen Human Shaped Dev in your room.' : 'Zoom moves you there'));
        else li.appendChild(out(host ? 'Visit' : i === mineAt ? 'Join your room' : 'Join ' + (bk && bk.rooms[i] ? bk.rooms[i].name : 'room ' + (i + 1)), g.link, host ? 'tonal small' : 'primary', host ? null : { rank: 3 }));
        ol.appendChild(li);
      });
      box.appendChild(ol);
      if (host) box.appendChild(btn('End breakouts', 'outline', function () {
        endRoomCalls(true);
        send({ t: 'groups', open: false });
        // A planned In groups part started the rooms' clock; coming back ends it.
        var gp = plan && plan.at != null && plan.parts[plan.at] && plan.parts[plan.at].kind === 'groups';
        if (gp && room.clock) send({ t: 'clock', seconds: 0 });
      }));
      pane.appendChild(box);
    }
    // ------------------------------------------------------------------
    // Breakout rooms reach the rooms (ADDON-DESIGN.md, Open rooms, rules 12
    // to 15). The main call's room links each room's call to it; a panel in
    // a room's call joins the main call's room as role 'breakout' and draws
    // the cohort's own room card (LiveSignals.roomCard). The host's running
    // list is the cohort's (Breakouts.roomRow), and the stage's The rooms is
    // RoomsViewLib.cards (RoomLib.roomsStage).
    // ------------------------------------------------------------------
    function linkUp(link) {
      var code = link && link.parent && link.parent !== o.code ? link.parent : null;
      if (code === parentFor) return;
      if (parent) { parent.close(); parent = null; }
      parentFor = code; bview = null;
      if (!code) return;
      parent = window.RoomClient.connect({ code: code, role: 'breakout', from: o.code, name: client.name(), on: {
        breakout: function (b) { bview = b; draw(); },
        error: function (t) { say(t); }
      } });
    }
    function inBreakout() { return !!(bview && bview.on); }
    function bPhase(now) {
      var b = bview;
      if (b.phase !== 'running') return { phase: b.phase, because: b.because };
      return b.endsAt != null && b.endsAt <= now ? { phase: 'back', because: 'time' } : { phase: 'running', because: null };
    }
    function iso(t) { return t ? new Date(t).toISOString() : null; }
    function sendUp(m) { if (parent) parent.send(m); }
    // In a breakout room's call with no session of its own: the room card is the panel.
    function drawBreakout() {
      var b = bview, now = Date.now(), ph = bPhase(now), left = ph.phase === 'running' && b.endsAt ? A.timeLeft(b.endsAt, now) : null;
      F.draw({ title: b.name || 'Your room', time: left == null ? '' : left ? L.clock(left) : 'Time is up', over: left === 0, chips: online ? [] : [{ text: 'Reconnecting', on: false }], next: null, canBack: false });
      roomToStage(false);
      var key = JSON.stringify([b, ph, client.name(), room.show, stageUp(), (room.stages || []).length, stageSaid]);
      if (key === nowKey) return;
      var active = document.activeElement;
      if (active && guestBox.contains(active) && /^(INPUT|TEXTAREA)$/.test(active.tagName) && active.value) return;
      nowKey = key;
      guestBox.replaceChildren();
      if (o.stageHere && !client.name()) {
        var who = el('div', 'p2-group');
        who.appendChild(el('h2', null, 'Your name'));
        nameField(who, function () { if (parent) parent.setName(client.name()); });
        guestBox.appendChild(who);
      }
      breakoutCard(guestBox);
      guestBox.appendChild(status);
    }
    function breakoutCard(pane) {
      var b = bview, S = window.LiveSignals, now = Date.now(), ph = bPhase(now), mainUrl = IN_ZOOM ? '' : 'https://meet.google.com/' + parentFor;
      var box = el('section', 'signal-where open-breakout'); box.setAttribute('aria-label', 'Your breakout room');
      if (!S) return;
      if (ph.phase !== 'running') {
        box.classList.add('is-back');
        S.backCard(box, { because: ph.because, mainUrl: mainUrl, inRoom: true });
        pane.appendChild(box);
        return;
      }
      var c = b.endsAt && window.SignalsLib ? window.SignalsLib.countdown(iso(b.endsAt), now, false) : null;
      box.classList.toggle('is-warn', !!(c && c.warn));
      // The host's notes and the room's own thread, as one set of messages (B4).
      var RP = window.RoomPostsLib, thread = (b.notes || []).map(function (n) { return { from: 'leader', name: b.host || '', body: n.body, at: n.at }; }).concat(b.thread || []);
      S.roomCard(box, {
        name: b.name, prompt: b.prompt, endsAt: iso(b.endsAt),
        messages: RP ? RP.roomMessages(thread, b.host || 'Your leader') : null,
        extra: [sentBox(b), stageBox(), answerBox(b), screenBox(b), helpBox(b), timeBox(b, c)], wayBack: b.back ? mainUrl : null,
        mainUrl: mainUrl, endsCall: !!b.appMade,
        say: function (body) { sendUp({ t: 'roomsSay', body: body }); return Promise.resolve(null); },
        sayFull: RP ? (b.thread || []).length >= RP.LIMITS.thread : false
      });
      pane.appendChild(box);
    }
    // A room shows its screen (C5): Share our screen opens /share/, and the
    // stream's id is the room's screen in the main call's room until it stops.
    function screenBox(b) {
      var SL = window.RoomScreenLib;
      if (!SL) return null;
      return SL.box({
        sharing: b.screen, canShare: true, inZoom: IN_ZOOM,
        // In Zoom the room uses Zoom's own Share (Ben, December 11, 2026: "Are we not going to use the built in screen sharing of Zoom?"); the key-based share page stays built but off.
        offer: null,
        url: function (id, key) { return SL.shareUrl(location.origin, { screen: id, name: b.name, code: parentFor, key: key }); },
        set: function (id) { sendUp({ t: 'roomsScreen', screen: id }); },
        clear: function (id) { sendUp({ t: 'roomsScreen', screen: id, on: false }); },
        redraw: function () {}
      });
    }
    // The room's drawing on its own call's stage (The rooms, rule 8): anyone
    // in the room puts it up, and Meet's activity starts from that press.
    var stageSaid = null, stageElsewhere = false, roomSent = '';
    function stageBox() {
      var sent = bview && bview.sent ? bview.sent.kind : null, other = sent && sent !== 'board';
      // A board is up once its drawing is; anything else the room was sent is up once a stage is open.
      var wrap = el('div', 'room-stage-offer'), up = other ? (room.stages || []).length > 0 || stageOn : room.show === 'draw', mine = !!o.stageHere || !!(o.side && o.side.zoom) || stageUp();
      var offer = A.roomStageOffer({ inRoom: true, phase: 'running', stageOn: up && mine, othersOn: (up && !mine && (room.stages || []).length > 0) || stageElsewhere, said: stageElsewhere ? null : stageSaid, sent: sent });
      if (!offer) return null;
      if (offer.button) wrap.appendChild(el('div', 'actions')).appendChild(btn(offer.button, 'primary', putBoardUp));
      if (offer.line) { var p = el('p', 'small', offer.line); p.setAttribute('role', 'status'); wrap.appendChild(p); }
      return wrap;
    }
    function putBoardUp() {
      var started = null;
      stageSaid = null;
      if (o.side && !o.stageHere && !o.side.zoom) {
        try { started = o.side.startActivity({ mainStageUrl: location.origin + '/addon/stage/?room=' + o.code, sidePanelUrl: location.origin + '/addon/' }); } catch (e) { started = Promise.reject(e); }
      }
      // The launch's board template, or the one the room was sent, laid only
      // on a drawing nothing was ever on (Board templates, rule 7). Anything
      // else the room was sent needs only the stage (Sending content into the rooms).
      var sent = bview && bview.sent, other = !!(sent && sent.kind !== 'board'), shape = sent && sent.kind === 'board' ? sent.board : bview && bview.board;
      var lay = bview && window.SessionPlan && !other ? window.SessionPlan.layMessages(shape, bview.prompt) : [];
      if (!other) { if (lay.length) lay.forEach(function (m) { send(m); }); else send({ t: 'draw' }); }
      if (!started) { nowKey = null; draw(); return; }
      Promise.resolve(started).then(function () {
        stageOn = true; nowKey = null; draw();
        setTimeout(function () { stageOn = false; nowKey = null; draw(); }, 15000);
      }, function (err) {
        console.log('[open-room] room stage: ' + (err && (err.errorType || err.name || err.message) || err));
        stageSaid = A.roomStageError(err); stageElsewhere = A.roomStageElsewhere(err); nowKey = null; draw();
      });
    }
    // This person's stage hears where the rooms stand from this panel, since
    // the room's call keeps no clock of its own.
    function roomToStage(force) {
      if (!bview) return;
      var ph = bPhase(Date.now()), q = bview.question || null;
      var data = { phase: ph.phase === 'running' ? 'running' : 'back', endsAt: bview.endsAt || null };
      data.name = bview.name || ''; data.prompt = bview.prompt || ''; data.ask = (q && q.prompt) || '';
      // What the room was sent, for its stage; a workbook is answered in the panel, so only its title goes.
      var sv = bview.sent || null;
      data.sent = sv && sv.kind === 'workbook' ? { kind: 'workbook', id: sv.id, title: sv.title } : sv;
      var k = JSON.stringify(data);
      if (!force && k === roomSent) return;
      roomSent = k;
      toStage('room', data);
    }
    // What the room was sent (Sending content into the rooms, rule 3): a row
    // with the kind's icon and what it is, and a workbook to fill in together.
    function sentBox(b) {
      var RS = window.RoomSendsLib, row = RS && b.sent ? RS.cardRow(b.sent) : null;
      if (!row) return null;
      var box = el('div', 'room-sent');
      box.appendChild(PC.row({ tag: 'div', icon: row.icon, title: row.title, sub: row.sub }));
      if (b.sent.kind === 'workbook' && b.wb) {
        var sec = el('section', 'open-workbook room-sent-workbook');
        wbBlocks(sec, b.wb, b.wb.a || {}, function (key, value) { sendUp({ t: 'roomsWb', key: key, value: value }); });
        box.appendChild(sec);
      }
      return box;
    }
    // Ask your leader to come: one call a room, taken back only by who asked.
    function helpBox(b) {
      var wrap = el('div', 'actions signal-help');
      if (b.help) {
        wrap.appendChild(el('p', 'small' + (b.help.going ? ' signal-going' : ''), b.help.going ? b.help.going + ' is on the way.' : 'Your leader has been asked to come to your room.'));
        if (b.help.mine) wrap.appendChild(btn('Take it back', 'text small', function () { sendUp({ t: 'roomsHelp', on: false }); }));
        return wrap;
      }
      wrap.appendChild(btn('Ask your leader to come', 'tonal', function () { sendUp({ t: 'roomsHelp', on: true }); }));
      return wrap;
    }
    // Ask for more time (Open rooms, rule 21), in the room's last two
    // minutes: one ask a room, taken back only by who asked. The host's Add 5
    // minutes for this room gives it its own clock.
    function timeBox(b, c) {
      if (!c || c.done || c.left > 120) return null;
      var wrap = el('div', 'actions signal-more-time');
      if (b.time) {
        wrap.appendChild(el('p', 'small', 'Your leader has been asked for more time.'));
        if (b.time.mine) wrap.appendChild(btn('Take it back', 'text small', function () { sendUp({ t: 'roomsTime', on: false }); }));
        return wrap;
      }
      wrap.appendChild(btn('Ask for more time', 'tonal', function () { sendUp({ t: 'roomsTime', on: true }); }));
      return wrap;
    }
    // The room answers what it was asked, the way it was asked (B2; it
    // replaces the mark): asked of each person, everyone answers; asked of
    // the room, one answer anyone in it changes until the call back; with only
    // a prompt, "Our answer" in the room's own words, up to 400 characters,
    // where a website shows as a card at the debrief.
    function answerBox(b) {
      var RP = window.RoomPostsLib, Q = window.QuestionView, q = b.question, open = b.canAnswer !== false && b.canMark !== false;
      var box = el('div', 'room-answer');
      if (q && Q && RP) {
        var check = { id: 'room-' + (q.id || 'q'), kind: q.kind, prompt: q.prompt, choices: q.choices, points: q.points };
        var each = q.by === 'each', given = each ? RP.toRow(q.kind, b.myAnswer) : b.answer ? RP.toRow(q.kind, b.answer.a) : null;
        var card = el('article', 'cohort-card live-check room-answer-card');
        if (!each) card.appendChild(el('p', 'p2-label', 'Our answer'));
        card.appendChild(el('h3', null, q.prompt));
        var said = given && window.LiveLib ? window.LiveLib.answerText(check, given) : null;
        if (said) card.appendChild(el('p', 'small', (each ? 'You' : b.answer && b.answer.name || 'Someone in your room') + ' answered: ' + said));
        if (open) card.appendChild(Q.answer(check, given, { label: each ? 'Your answer' : 'Our answer', field: q.kind === 'dot' || q.kind === 'mark' ? { svg: roomSlide() } : null,
          onSend: function (row) { sendUp(Object.assign({ t: 'roomsAnswer' }, RP.toRelay(q.kind, row))); return Promise.resolve(null); } }));
        box.appendChild(card);
        return box;
      }
      var f = el('form', 'cohort-form room-answer-words');
      f.appendChild(el('p', 'p2-label', 'Our answer'));
      var t = field('textarea', 'Our answer', b.answer && b.answer.body || ''); t.rows = 3; t.maxLength = 400; t.disabled = !open;
      f.appendChild(t);
      if (b.answer && b.answer.body) f.appendChild(el('p', 'small', (b.answer.name || 'Someone in your room') + ' wrote it.'));
      var acts = el('div', 'actions'), st = el('span', 'ui-inline-status'); st.setAttribute('role', 'status');
      if (open) acts.appendChild(PC.submit(b.answer ? 'Change our answer' : 'Send our answer', 'outline', { rank: 2 }));
      acts.appendChild(st); f.appendChild(acts);
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var a = RP ? RP.answerWords(t.value) : { body: t.value.trim() };
        if (a.error) { st.textContent = a.error; return; }
        sendUp({ t: 'roomsAnswer', body: a.body }); t.blur();
      });
      box.appendChild(f);
      return box;
    }
    // Once a second: clocks move, and the card or list is drawn again when the
    // two-minute or thirty-second words, the call back, or Call everyone back
    // now are due, and every fifteen seconds so how long ago stays true.
    // A room clock drawn in the panel, said again each second.
    function tickLeft(n) { n.textContent = L.clock(A.timeLeft(Number(n.getAttribute('data-ends-at')), Date.now())) + ' left'; }
    function breakoutBeat() {
      var now = Date.now(), k = '';
      if (F && frameRole === 'guest') Array.prototype.forEach.call(F.el.querySelectorAll('[data-ends-at]'), tickLeft);
      if (inBreakout()) { var ph = bPhase(now), left = bview.endsAt ? bview.endsAt - now : Infinity; k = ph.phase + (left <= 30000 ? 't' : left <= 120000 ? 'w' : ''); }
      var bk = room && room.breakout;
      if (bk && isHost()) { endRoomCalls(); var l2 = bk.endsAt ? bk.endsAt - now : Infinity; k += '|' + R.roomsPhase(bk, now).phase + (l2 <= 31000 ? 'n' : '') + Math.floor(now / 15000); }
      // Everyone else's card follows the rooms coming back when their time
      // runs out, which no message from the room says.
      else if (bk && room.on) k += '|' + R.roomsPhase(bk, now).phase;
      if (k !== bTick) { bTick = k; nowKey = null; draw(); return; }
      if (window.LiveSignals && F) window.LiveSignals.tick(F.el, now, false);
    }
    // Each room's thread, unread since the host last read it, Reply to that
    // room alone, and an answer's Show on the stage (B3, B4).
    var readAt = {}, replying = {};
    function roomRowsNow() {
      var bk = room.breakout, readings = meetP ? meetP.readings() : null, RP = window.RoomPostsLib, LL = window.LiveLib;
      var rows = R.runRows(bk, hostR, readings ? R.meetTies(readings, bk) : null, Date.now(), { view: window.RoomsViewLib, breakouts: window.BreakoutsLib, hostName: room.hostName,
        attendanceLib: window.MeetAttendance, attendance: meetP && meetP.attendance ? meetP.attendance() : null,
        posts: RP, textOf: function (q, a) { return RP && LL ? LL.answerText(q, RP.toRow(q.kind, a)) : ''; } });
      return rows.map(function (r, i) {
        var key = bk.at + ':' + i, thread = (r.thread || []).map(function (m) { return { kind: m.from === 'leader' ? 'reply' : 'say', at: m.at }; });
        // Ask for more time, and a room on its own clock (Open rooms, rule 21).
        var tk = ((hostR && hostR.time) || []).filter(function (x) { return x.room === i; })[0], own = bk.rooms[i] && bk.rooms[i].ownEnds, BL = window.BreakoutsLib;
        return Object.assign({}, r, {
          more: tk ? { who: tk.name || 'Someone', ago: BL ? BL.agoText(Date.now() - tk.at) : '',
            add: function () { send({ t: 'roomsMore', room: i }); }, later: function () { send({ t: 'roomsTimeNo', room: i }); } } : null,
          own: own && own > Date.now() ? 'More time, until ' + new Date(own).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : null,
          unread: RP ? RP.unreadWords(RP.unread(thread, readAt[key] || 0)) : '',
          reply: R.roomsPhase(bk, Date.now()).phase !== 'ended' ? function (body) { send({ t: 'roomsReply', room: i, body: body }); readAt[key] = Date.now(); return Promise.resolve(null); } : null,
          replying: !!replying[key], onReplying: function (on) { replying[key] = on; }, onRead: function () { readAt[key] = Date.now(); },
          stage: function () { send({ t: 'roomsUp', room: i }); }
        });
      });
    }
    // Countdown, then end room calls (Open rooms, rule 21; Ben, December 9,
    // 2026): at each room's zero the host's panel ends that room's call if
    // this panel made it, with the token that made it, once per room. The
    // relay only keeps which calls the app made.
    var callsTried = null, callsFor = null, callsEnding = false;
    function endRoomCalls(all) {
      var bk = room && room.breakout, B = window.BreakoutsLib;
      if (!isHost() || !bk || bk.ended || !B || callsEnding) return;
      // In Zoom, the rooms' end closes Zoom's own rooms, once (ADDON-DESIGN.md,
      // "In Zoom", rule 10); Zoom's countdown then brings everyone back.
      if (window.HSZoom && window.HSZoom.host && (all === true || bk.called || (bk.endsAt && Date.now() >= bk.endsAt))) {
        var zk = 'hs-zoom-rooms-closed:' + o.code + ':' + bk.at, zdone = false;
        try { zdone = !!sessionStorage.getItem(zk); sessionStorage.setItem(zk, '1'); } catch (e) {}
        if (!zdone) window.HSZoom.close().catch(function (e) { console.log('[open-room] Zoom rooms not closed: ' + (e && e.message)); });
      }
      var key = 'hs-open-room-calls-ended:' + o.code + ':' + bk.at;
      if (callsFor !== key) { callsFor = key; callsTried = {}; try { callsTried = JSON.parse(sessionStorage.getItem(key) || '{}') || {}; } catch (e) {} }
      var rooms = bk.rooms.map(function (r, i) { return { id: String(i), url: r.link, appMade: !!r.appMade, own: r.ownEnds || null }; });
      var due = B.callsToEnd(rooms, { ends: bk.endsAt, called: !!bk.called }, callsTried, Date.now(), all === true);
      if (!due.length) return;
      var D = window.MyDrive, token = D && D.held ? D.held({ meet: true }) : null;
      callsEnding = true;
      B.endCalls(D, token, due, callsTried).then(function (results) {
        callsEnding = false;
        try { sessionStorage.setItem(key, JSON.stringify(callsTried)); } catch (e) {}
        results.forEach(function (r) { console.log('[open-room] room call ' + r.id + (r.ended ? ' ended' : ' still open: ' + r.why)); });
        var words = B.endedWords(results, function (id) { return (bk.rooms[Number(id)] || {}).name || 'A room'; });
        if (words) say(words);
      });
    }
    // Meet's own list of who is in each room's call, read with the token
    // that made the calls (breakouts rule 16), while the rooms run.
    function watchMeet() {
      var bk = room && room.breakout;
      if (!isHost() || !bk || !window.MeetPresence || !window.MyDrive || !window.MyDrive.held) return;
      if (!meetP) meetP = window.MeetPresence.start({
        groups: function () { return room && room.breakout && !room.breakout.ended ? R.roomsAsGroups(room.breakout) : []; },
        running: function () { return !!(room && room.breakout && R.roomsPhase(room.breakout, Date.now()).phase === 'running'); },
        launchedAt: function () { return room && room.breakout ? room.breakout.at : null; },
        token: function () { return window.MyDrive.held({ meet: true }); },
        onChange: function () { drawNow(); }
      });
      meetP.wake(bk.at);
    }
    // Send to breakouts (B5): the plan's own questions, boards, workbooks, and
    // slides, a website, or a model, to every room or to one, through the
    // relay (roomsSend). At launch it waits and goes to every room with them.
    var sendState = {}, launchSendState = {}, queuedSend = null;
    function relaySources() {
      var SP = window.SessionPlan, RS = window.RoomSendsLib, BT = window.BoardTemplates, parts = plan ? plan.parts : [];
      var out = { question: [], board: [{ label: 'Blank', pick: { name: 'Blank', board: null } }], workbook: [], slide: [] };
      var q = room && room.question && room.question.open ? room.question : null;
      if (q) out.question.push({ label: q.prompt, pick: { q: q } });
      parts.forEach(function (p) {
        var m = p.kind === 'question' && SP ? SP.messages(p)[0] : null;
        if (m && m.prompt && !(q && q.prompt === m.prompt)) out.question.push({ label: m.prompt, pick: { q: m } });
        if ((p.kind === 'draw' || p.kind === 'groups') && p.board) out.board.push({ label: 'From ' + p.title, pick: { name: p.title, board: p.board } });
        if (p.kind === 'workbook') out.workbook.push({ label: p.title, pick: { title: p.title, blocks: p.blocks } });
        if (p.kind === 'talk' && RS) RS.slideChoices(p.slides, window.SlidesLib).forEach(function (x) { out.slide.push({ label: x.label, group: p.title, pick: { title: x.title, text: x.text } }); });
      });
      (BT ? BT.SHAPES : []).forEach(function (x) { if (x.key !== 'blank') out.board.push({ label: x.name, pick: { name: x.name, board: { shape: x.key } } }); });
      return out;
    }
    function relaySendBox(atLaunch, bk) {
      var BR = window.Breakouts, RS = window.RoomSendsLib;
      if (!BR || !BR.sendForm || !RS) return null;
      var f = BR.sendForm({
        state: atLaunch ? launchSendState : sendState, sources: relaySources(), checkSite: BR.siteCheck, what: RS.relayWhat,
        writeQuestion: function () { return BR.questionWriter(function (parsed) { return Promise.resolve({ q: parsed }); }); },
        rooms: atLaunch || !bk ? [] : bk.rooms.map(function (r, i) { return { id: String(i), name: r.name }; }),
        title: atLaunch ? 'Send with the rooms' : 'Send to breakouts', label: atLaunch ? 'Send with the rooms' : null,
        send: function (w, to) {
          if (atLaunch) { queuedSend = w; nowKey = null; drawNow(); return Promise.resolve(null); }
          send({ t: 'roomsSend', to: to == null ? null : Number(to), what: w });
          return Promise.resolve(null);
        }
      });
      if (!f || !atLaunch || !queuedSend) return f;
      var wrap = el('div', 'open-send-launch');
      wrap.appendChild(PC.row({ tag: 'div', icon: RS.ICONS[queuedSend.kind], title: RS.NAMES[queuedSend.kind], sub: RS.titleOf(queuedSend),
        actions: [btn('Remove', 'text small', function () { queuedSend = null; nowKey = null; drawNow(); })], cls: 'breakouts-queued' }));
      wrap.appendChild(f);
      return wrap;
    }
    // What was set to go with the rooms goes right after the launch.
    function sendQueued() { if (queuedSend) { send({ t: 'roomsSend', to: null, what: queuedSend }); queuedSend = null; } }
    // The host's list (breakouts rules 10 to 13), and the debrief (The rooms).
    function breakoutHost(pane) {
      var bk = room.breakout, BR = window.Breakouts, now = Date.now(), ph = R.roomsPhase(bk, now);
      var box = el('section', 'p2-group open-breakouts');
      if (ph.phase === 'running' && BR) {
        watchMeet();
        box.appendChild(el('p', 'breakouts-state', 'In breakouts'));
        // The actions sit under the heading, above the rooms, in one order
        // (ADDON-DESIGN.md, Controls in the panel, rule 14), as in a cohort's.
        var leftMs = bk.endsAt ? bk.endsAt - now : Infinity;
        // At thirty seconds Call everyone back now comes on a line of its own,
        // never where the pressed button was (Open rooms, rule 14).
        var rows = BR.callBackRows(leftMs, function () { send({ t: 'roomsBack' }); }, [btn('Add 5 minutes', 'outline', function () { send({ t: 'roomsMore' }); })]);
        box.appendChild(rows[0]); if (rows[1]) box.appendChild(rows[1]);
        helpRows(box);
        if (meetP && meetP.refused && meetP.refused() && window.MeetAttendance) box.appendChild(el('p', 'small breakouts-meet-quiet', window.MeetAttendance.QUIET));
        var ul = el('ul', 'breakouts-rooms');
        roomRowsNow().forEach(function (r) { ul.appendChild(BR.roomRow(r)); });
        box.appendChild(ul);
        var each = {};
        Object.keys(bk.notes.each || {}).forEach(function (k) { if (bk.notes.each[k]) each[k] = bk.notes.each[k].body; });
        box.appendChild(BR.noteForm({ rooms: bk.rooms.map(function (r, i) { return { id: String(i), name: r.name }; }), all: bk.notes.all ? bk.notes.all.body : null, each: each,
          send: function (body, to) { send(to == null ? { t: 'roomsNote', body: body, to: null } : { t: 'roomsReply', room: Number(to), body: body }); return Promise.resolve(true); } }));
        var sf = relaySendBox(false, bk);
        if (sf) box.appendChild(sf);
      } else if (ph.phase === 'back' && BR) {
        box.appendChild(el('p', 'breakouts-state', 'Coming back'));
        // Where Call everyone back was, words; End breakouts at the row's other end.
        var still = ((hostR && hostR.here) || []).reduce(function (n, ids) { return n + ids.length; }, 0);
        var a2 = el('div', 'actions breakouts-acts is-back');
        a2.appendChild(el('p', 'small', still ? still + ' still in a room' : 'No one is in a room'));
        a2.appendChild(btn('End breakouts', 'outline', function () { endRoomCalls(true); send({ t: 'groups', open: false }); }));
        box.appendChild(a2);
        var ul2 = el('ul', 'breakouts-rooms');
        roomRowsNow().forEach(function (r) { ul2.appendChild(BR.roomRow(Object.assign({}, r, { activity: null, help: null }))); });
        box.appendChild(ul2);
      }
      if (ph.phase !== 'running') debriefList(box, ph.phase === 'ended' && room.show !== 'rooms');
      if (box.childElementCount) pane.appendChild(box);
    }
    // Calls for the host, oldest first: Go to the room says the host is going,
    // and the room's card says so.
    function helpRows(box) {
      var bk = room.breakout;
      ((hostR && hostR.help) || []).forEach(function (h) {
        var r = bk.rooms[h.room];
        if (!r) return;
        var row = PC.row({ tag: 'div', icon: 'hand-waving', title: h.name || 'Someone', sub: 'Asks you to come to ' + r.name, cls: 'p2-ask is-request is-wide' }), acts = row.acts;
        if (h.going) row.appendChild(el('span', 'small p2-going', 'You are going'));
        if (IN_ZOOM) acts.appendChild(el('span', 'small', 'Join it from Zoom’s Breakout rooms.'));
        else {
          var go = out('Go to the room', r.link, 'tonal small');
          if (!h.going) go.addEventListener('click', function () { send({ t: 'roomsGoing', room: h.room }); });
          acts.appendChild(go);
        }
        acts.appendChild(btn('Done', 'text small', function () { send({ t: 'roomsDone', room: h.room }); }));
        box.appendChild(row);
      });
    }
    // Each room's work, at the debrief: rooms that marked something first,
    // Put on stage beside each, and one button for the next room not shown.
    function debriefList(box, folded) {
      var bk = room.breakout, RV = window.RoomsViewLib;
      if (!RV) return;
      var rooms = bk.rooms.map(function (r, i) { return { id: String(i), name: r.name, pick: r.screen || R.answered(R.roomAnswer(bk, r)) ? true : null, r: r }; });
      var order = RV.debriefOrder(rooms);
      function linkOf(r) { var rep = R.roomAnswer(bk, r); return rep && rep.a && !bk.question ? R.markLink(rep.a) : null; }
      function isUp(i) {
        var r = bk.rooms[i], u = linkOf(r);
        if (u && room.show === 'page' && room.page && room.page.url === u) return true;
        return room.show === 'rooms' && bk.up === i;
      }
      // A room sharing its screen goes up as its screen, by this press alone (C5).
      var SL = window.RoomScreenLib;
      function screenUp(i) { return bk.up === i && !!bk.upScreen && bk.upScreen === bk.rooms[i].screen; }
      function putUp(i) {
        var r = bk.rooms[i], u = linkOf(r);
        if (r.screen) return send({ t: 'roomsUp', room: i, screen: true });
        send({ t: 'roomsUp', room: i });
        if (u) canFrame(u).then(function (c) { if (c.ok) send({ t: 'site', url: c.url, name: r.name + '’s work' }); else say(c.text); });
      }
      var upNow = null;
      bk.rooms.forEach(function (r, i) { if (isUp(i)) upNow = String(i); });
      var wrap = box, list = el('ul', 'p2-run-list');
      // A row that opens in place, or the section's heading (Controls in the panel, rule 17).
      if (folded) { var fold = PC.disclosure({ title: 'Each room’s work', icon: 'squares-four', cls: 'p2-rooms-fold' }); box.appendChild(fold); wrap = fold; }
      else { var rh = el('h3', 'roster-head p2-rooms-head'); rh.appendChild(PC.icon('squares-four')); rh.appendChild(el('span', null, 'Each room’s work')); box.appendChild(rh); }
      // Each room is put up from its own row; the section keeps only Back to
      // the rooms, in a place held while the stage shows them, so a press
      // never moves the rows under the pointer (Controls in the panel, 14).
      var nav = el('div', 'actions p2-rooms-nav'), all = room.show === 'rooms' && bk.up == null;
      var back = btn(upNow != null ? 'Back to the rooms' : 'Put up the rooms', 'outline small', function () { send({ t: 'roomsUp', room: null }); });
      if (all) { back.style.visibility = 'hidden'; back.disabled = true; back.setAttribute('aria-hidden', 'true'); }
      nav.appendChild(back);
      wrap.appendChild(nav);
      order.forEach(function (id) {
        var i = Number(id), r = bk.rooms[i], up = isUp(i);
        var li = el('li', 'p2-room-row');
        li.appendChild(el('span', null, r.name + ' (' + r.members.length + ')'));
        var rep = R.roomAnswer(bk, r), cut60 = function (t) { return t.length > 60 ? t.slice(0, 59) + '…' : t; };
        li.appendChild(el('span', 'small p2-room-shows', r.screen ? 'Their screen' : !R.answered(rep) ? 'No answer' : rep.a ? (linkOf(r) ? 'Their link: ' + R.markWords({ text: rep.a }) : 'Their answer: ' + cut60(rep.a)) : rep.each.length + ' of ' + r.members.length + ' answered'));
        var words = r.screen && SL && !screenUp(i) ? SL.upLabel(r.name, r.screen) : up ? 'Take it down' : 'Put on stage';
        li.appendChild(btn(words, 'text', function () { if (words === 'Take it down') send({ t: 'roomsUp', room: null }); else putUp(i); }));
        list.appendChild(li);
      });
      wrap.appendChild(list);
    }

    // A workbook (room-logic.js 'workbook'): each person answers in their own
    // panel; the host sees how many have, and keeps everyone's answers in
    // their own Drive as a CSV.
    function workbookHost(pane) {
      var w = room.workbook, box = el('section', 'p2-group open-workbook');
      box.appendChild(el('h2', null, w.title));
      box.appendChild(el('p', 'small', L.counted(room.wbCount || 0, 'person has answered', 'people have answered') + (w.open ? '' : '. Closed.')));
      if (!(rk && rk.keeper.on())) box.appendChild(btn('Save everyone’s answers to my Drive', 'outline', function () { say('Collecting the answers…'); send({ t: 'wbCollect' }); }));
      if (wbSaved && wbSaved.file && wbSaved.id === w.id) box.appendChild(out('Open the answers in Drive', 'https://drive.google.com/file/d/' + wbSaved.file + '/view', 'text'));
      box.appendChild(btn(w.open ? 'Close it' : 'Open it again', 'text', function () { send(w.open ? { t: 'workbook', close: true } : { t: 'workbook', open: true }); }));
      pane.appendChild(box);
    }
    function keepAnswers(all) {
      var P = window.SessionPlan, D = window.MyDrive;
      if (!P || !D) return say('Drive is not available here.');
      var csv = P.answersCsv(all), name = all.title + ' answers ' + new Date().toISOString().slice(0, 10) + '.csv';
      D.connect().then(function (token) { return D.file(token, name, csv, 'text/csv'); }).then(function (file) {
        wbSaved = { id: all.id, file: file }; say('Saved in your Drive: ' + L.counted(all.people.length, 'person', 'people') + '.'); nowKey = null; drawNow(); if (F && F.current() === 'people') drawPeople();
      }, function (e) { say(e.message); });
    }
    function workbookGuest(pane) {
      var w = room.workbook, a = (wbMine && wbMine.id === w.id && wbMine.a) || {};
      var box = el('section', 'p2-group open-workbook');
      wbBlocks(box, w, a, function (key, value) { send({ t: 'wbAnswer', id: w.id, key: key, value: value }); });
      box.appendChild(btn('Keep a copy', 'outline', function () { keepCopy(w, a, box); }));
      pane.appendChild(box);
    }
    // A workbook's title and blocks, each answer saved as it is given: a
    // person's own (wbAnswer) or, sent into a breakout room, the room's (roomsWb).
    function wbBlocks(box, w, a, save) {
      box.appendChild(el('h2', null, w.title));
      w.blocks.forEach(function (b) {
        var part = el('div', 'open-wb-block');
        if (b.type === 'text') { part.appendChild(el('p', 'open-wb-words', b.text)); box.appendChild(part); return; }
        part.appendChild(el('p', 'open-wb-q', b.text));
        if (b.type === 'free') {
          var t = field('textarea', 'Your answer', a[b.key] || ''); t.rows = 3; t.maxLength = 4000;
          var timer = null;
          t.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(function () { save(b.key, t.value); }, 800); });
          t.addEventListener('change', function () { clearTimeout(timer); save(b.key, t.value); });
          part.appendChild(t);
        }
        if (b.type === 'choice') {
          var picks = a[b.key] || [], row = el('div', 'open-picks');
          b.choices.forEach(function (c, i) {
            var on = picks.indexOf(i) >= 0;
            var x = btn(c, 'outline', function () { save(b.key, b.multiple ? (on ? picks.filter(function (n) { return n !== i; }) : picks.concat([i])) : [i]); });
            x.setAttribute('aria-pressed', String(on)); row.appendChild(x);
          });
          part.appendChild(row);
        }
        if (b.type === 'table') {
          var mine = Object.assign({}, a[b.key] || {}), table = el('table', 'open-wb-table');
          b.rows.forEach(function (r, i) {
            var tr = el('tr');
            r.forEach(function (c, j) {
              var td = el('td');
              if (!c.fill) td.textContent = c.text;
              else {
                var head = [r[0] && !r[0].fill ? r[0].text : '', b.rows[0] && b.rows[0][j] && !b.rows[0][j].fill ? b.rows[0][j].text : ''].filter(Boolean).join(', ');
                var k = i + ',' + j, inp = field('input', head || 'Row ' + (i + 1) + ', column ' + (j + 1), mine[k] || ''); inp.maxLength = 500;
                inp.addEventListener('change', function () { mine[k] = inp.value; save(b.key, mine); });
                td.appendChild(inp);
              }
              tr.appendChild(td);
            });
            table.appendChild(tr);
          });
          part.appendChild(table);
        }
        box.appendChild(part);
      });
    }
    // Meet's panel frame cannot download, so the copy opens in its own
    // window, where it can be saved or copied (found in a real call).
    function keepCopy(w, a, box) {
      (function () {
        var md = window.SessionPlan ? window.SessionPlan.myCopy(w, a) : '';
        // Zoom's embedded browser saves no downloads (measured December 11,
        // 2026: nothing reached the guest's Downloads folder), so the copy
        // appears in the panel, selected and copied, for the person to paste
        // where they keep notes.
        if (box && o.side && o.side.zoom) {
          var old = box.querySelector('.open-copy'); if (old) old.remove();
          var wrap = el('div', 'open-copy'), ta = el('textarea', 'open-copy-text');
          ta.readOnly = true; ta.rows = 8; ta.value = md; ta.setAttribute('aria-label', 'Your copy of ' + w.title);
          wrap.appendChild(ta);
          box.appendChild(wrap);
          ta.focus(); ta.select();
          try { document.execCommand('copy'); } catch (e) {}
          return;
        }
        var name = w.title.replace(/[^A-Za-z0-9 ._-]+/g, '').trim().slice(0, 80) + '.md';
        // Outside Meet (the room's own page, often on a phone) the file
        // downloads at once; Meet's panel cannot download, so it opens a window.
        if (!o.side || o.side.canDownload) {
          var dl = document.createElement('a');
          dl.href = URL.createObjectURL(new Blob([md], { type: 'text/markdown;charset=utf-8' }));
          dl.download = name; document.body.appendChild(dl); dl.click(); dl.remove();
          setTimeout(function () { URL.revokeObjectURL(dl.href); }, 60000);
          return;
        }
        var win = window.open('', '_blank');
        if (!win) return say('The copy could not open. Allow pop-ups for this call and try again.');
        var d = win.document;
        d.title = w.title;
        var css = d.createElement('style');
        css.textContent = 'body{font:16px/1.5 system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem;color:#1b1b1b}pre{white-space:pre-wrap;background:#f4f4f2;padding:1rem;border-radius:8px}a{display:inline-block;margin:0 0 1rem;padding:.5rem 1rem;border:1px solid #1b1b1b;border-radius:999px;color:inherit;text-decoration:none}';
        d.head.appendChild(css);
        var h = d.createElement('h1'); h.textContent = w.title; d.body.appendChild(h);
        var link = d.createElement('a'); link.textContent = 'Download ' + name; link.download = name;
        link.href = 'data:text/markdown;charset=utf-8,' + encodeURIComponent(md);
        d.body.appendChild(link);
        var pre = d.createElement('pre'); pre.textContent = md; d.body.appendChild(pre);
      })();
    }
    // A closed workbook, or one from a session that ended, can still be kept
    // by the person who answered it: answers live only in the room.
    function closedWorkbook(pane, w, a, gone) {
      var box = el('section', 'p2-group open-workbook');
      box.appendChild(el('h2', null, w.title));
      box.appendChild(el('p', 'small', gone ? 'The room is erased. This panel holds the last of your answers until you close it.' : (room.keeps ? 'Closed. The leader keeps the answers. Keep a copy to have your own.' : 'Closed. Your answers leave with the room when the call ends.')));
      box.appendChild(btn('Keep a copy', 'outline', function () { keepCopy(w, a, box); }));
      pane.appendChild(box);
    }
    // The host's Session tab is the part on now, drawn by the same card as a
    // cohort's leader (PartCard; ADDON-DESIGN.md, "The leader's Session tab is
    // the part on now"): Before you start, or Speaker notes, the part under its kind, and Everyone,
    // then the run of show. What the room shows now decides the part's kind.
    // A question is the part while it is up, and while one of its answers is (Pick for discussion).
    function asking() { return room.show === 'question' || room.show === 'answer'; }
    // What the room's stage holds, in the words of AddonLib.stageSays, for the
    // frame's stage line (PartCardLib.stageWords).
    var STAGE_SAYS = { slides: 'This part\u2019s slides', question: 'The question', answer: 'One answer', board: 'Propose and vote', page: 'A website', draw: 'Drawing together',
      card: 'A card', blank: 'Nothing', welcome: 'The welcome', rooms: 'The rooms', workbook: 'The workbook', video: 'A video' };
    var answersOpen = null;
    var SHOWN = ['slides', 'question', 'answer','board', 'page', 'workbook', 'draw', 'card', 'blank'];
    var SHOW_KIND = { slides: 'slides', question: 'question', answer: 'question', board: 'vote', page: 'page', workbook: 'workbook', draw: 'board', card: 'card' };
    // Pick for discussion (ADDON-DESIGN.md, rule 4): the same rows as a
    // cohort's, with no names; the relay holds the picks for the call. The
    // question just closed keeps them until the next one is asked.
    function readAnswers(box, q) {
      if (!(words && words.id === q.id && words.answers && words.answers.length && window.PickList)) return;
      var rd = PC.disclosure({ title: 'Read the answers', icon: 'chat-centered-text', sub: words.answers.length + (words.answers.length === 1 ? ' answer' : ' answers'), cls: 'addon-answers', open: answersOpen === q.id });
      rd.addEventListener('toggle', function () { answersOpen = rd.open ? q.id : null; });
      window.PickList.draw(rd, {
        check: q, picks: words.picks || [], canName: false,
        field: q.kind === 'dot' || q.kind === 'mark' ? { svg: roomSlide() } : null,
        up: room.show === 'answer' && room.pin ? { id: room.pin.id, named: false } : null,
        rows: words.answers.map(function (a) { return { id: a.id, who: null, answer: a, pickable: !!L.pickedView(q, a) }; }),
        onPin: function (id) { send({ t: 'pin', id: id }); },
        onPick: function (id, on) { send({ t: 'pick', id: id, on: on }); }
      });
      if (words.answersMore) rd.appendChild(el('p', 'small', L.counted(words.answersMore, 'more answer is', 'more answers are') + ' too long to list here.'));
      box.appendChild(rd);
    }

    // A field with its name above it, in words, never a placeholder alone (L6). Returns { box, input }.
    function labeled(tag, id, label, value, example) {
      var box = el('div', 'open-labeled'), lab = el('label', 'ctl-field-label', label), i = el(tag);
      i.id = id; lab.setAttribute('for', id);
      if (value != null) i.value = value;
      if (example) i.placeholder = example;
      box.appendChild(lab); box.appendChild(i);
      return { box: box, input: i };
    }
    // What people wrote to the question up or just closed, and to Propose and vote.
    function whatPeopleWrote() {
      var q = room.question, out = [];
      if (room.board && room.notes) out.push({ id: 'board ' + room.board, title: room.board, lines: room.notes.map(function (n) { return n.text; }) });
      if (q && L.mayUse(q) && words && words.id === q.id && words.words.length) out.unshift({ id: q.id, title: q.prompt, lines: words.words });
      return out;
    }
    // A planned Weigh it up, Place your stones, or Tie ideas together whose words come from the call (PickList.fill).
    function fillOf(part) { return part.kind === 'question' && (part.ask === 'weigh' || part.ask === 'spend' || part.ask === 'tie') && window.PickList ? L.toFill({ kind: part.ask, prompt: part.prompt, options: (part.ask === 'weigh' ? part.sides || [] : []).concat(part.choices || []), points: part.ask === 'weigh' ? 2 : part.ask === 'tie' ? null : part.stones }) : null; }
    // On now, unless the leader has since asked something else: that keeps its own
    // actions, and the reasons sit under it.
    function fillsNow(part) {
      var f = part ? fillOf(part) : null, q = room.question;
      return !!f && !(asking() && q && plan && fillHeld && fillHeld.at === plan.at && q.id !== fillHeld.from && q.prompt !== L.askFor(f));
    }
    function fillNow(box, part) {
      var f = fillOf(part);
      if (!f) return;
      var asked = L.askFor(f), at = plan.at;
      // The same element each time the panel is drawn, so what is typed, ticked, and in hand stays.
      if (!fillHeld || fillHeld.at !== at) fillHeld = { at: at, from: cameFrom && cameFrom.at === at ? cameFrom.id : room.question && !room.question.open ? room.question.id : null, box: el('div', 'p2-group'), picked: f.have.slice(), own: { label: 'Or write your own, one on each line', text: '' } };
      window.PickList.fill(fillHeld.box, f, {
        from: whatPeopleWrote(), picked: fillHeld.picked, own: fillHeld.own, asking: !!(room.question && room.question.open && room.question.prompt === asked),
        onAsk: function () { send({ t: 'ask', kind: 'short', prompt: asked, choices: null, points: null }); },
        onUse: function (lines) { fillHeld = null; part.choices = lines; runPart(at); }
      });
      if (box) box.appendChild(fillHeld.box);
    }
    function hostNow(pane) {
      if (liveLead()) return hostLive(pane);
      sessionBar(pane);
      keepBox(pane);
      if (picking) return;
      var K = window.PartCardLib, C = window.PartCard.mount(pane), list = stops();
      var started = (plan && plan.at != null) || SHOWN.indexOf(room.show) >= 0 || !!room.breakout;
      var before = K.beforeRows({ stageOn: stageUp(), canStage: !!o.side && (!o.side.hostOnly || isHost()), canRecord: false });
      // In Zoom the header "Before you start" over a finished row is dropped (nothing is left to do).
      C.phase(started || (IN_ZOOM && before.every(function (r) { return r.on; })) ? 'part' : 'before');
      C.beforeRows(before, function (id) { if (id === 'stage') openStage(); });
      var q = room.question, pnow = plan && plan.at != null ? plan.parts[plan.at] : null;
      var kind = K.nowKind(SHOW_KIND[room.show] || null, pnow, { rooms: !!(room.breakout || room.groups), closed: !!(q && !q.open) });
      C.kind(kind, room.show === 'page' && room.page && window.ModelPicker && window.ModelPicker.isModel(room.page.url) ? { kind: 'model' } : null);
      var here = Math.max(0, (room.here || 1) - 1), total = 0;
      if (asking() && q) total = L.results({ kind: q.kind, choices: q.choices, points: q.points }, room.summary || {}).total;
      // Speaker notes: this slide's notes, which never leave the panel.
      var notes = room.show === 'slides' && mineOnStage() ? SL.notes(talk) : [];
      C.say(notes[room.at] || '');
      // The part's own actions, by what it is.
      var at = R.stopAt(list, room.at, room.shown), st = {};
      if (kind === 'slides') st.slide = { at: at, count: list.length, last: at >= list.length - 1 };
      if (kind === 'question') st = { asked: true, open: true, revealed: !!(q && q.reveal), short: !!(q && q.kind === 'short') };
      if (kind === 'board') st.boardUp = true;
      // A closed question's answer on the stage: no Close or Reveal answers.
      // A kind the stage does not hold (the part's, over a closed answer) brings no stage actions.
      // The bar's Close the question is the question's Close, so the card has
      // none of its own; a closed question offers Ask it again (rule 6; H7).
      var acts = kind === 'question' && q && !q.open
        // Dots, marks, stones, and ties stay hidden through a close, so they can still be shown.
        ? (['dot', 'mark', 'spend', 'tie'].indexOf(q.kind) >= 0 && !q.reveal ? [{ id: 'reveal', label: 'Reveal answers' }] : []).concat(q.kind !== 'sort' ? [{ id: 'again', label: 'Ask it again' }] : [])
        : kind !== (SHOW_KIND[room.show] || null) ? [] : K.actions(kind, st).filter(function (a) { return !(kind === 'question' && a.id === 'close'); });
      // In a room in person, a question asked can go round again: the same
      // question as round two, with round one's answers kept.
      if (kind === 'question' && room.inperson && R.goesAgain(q)) acts = acts.filter(function (a) { return a.id !== 'again'; }).concat([{ id: 'ask-again', label: 'Ask again' }]);
      if (kind === 'question' && q && quizLead && quizLead.id === q.id && quizLead.key) acts = acts.filter(function (a) { return a.id !== 'ask-again' && a.id !== 'again'; });
      // Choosing a planned balance's reasons is the part on now, not the question before it.
      if (fillsNow(pnow)) acts = [];
      C.actions(acts, function (id) {
        if (id === 'ask-again') return send({ t: 'again' });
        if (id === 'again') return send({ t: 'ask', kind: q.kind, prompt: q.prompt, choices: q.choices, points: q.points, reveal: !!q.reveal, seeAfter: !!q.seeAfter });
        if (id === 'back') return back();
        if (id === 'forward' && list[at + 1]) return send({ t: 'go', at: list[at + 1].slide, shown: list[at + 1].shown });
        if (id === 'reveal') return send({ t: 'reveal', on: !q.reveal });
        if (id === 'close') return send({ t: 'close' });
        if (id === 'board-down') return send({ t: 'show', show: 'blank' });
      });
      var part = C.part, roomBox = C.room;
      if (kind === 'question' && q && room.inperson && window.QuizView) window.QuizView.leaderCard(roomBox, { q: q, quiz: quizLead, choices: q.choices || [], phones: room.phones || 0, room: room, send: send, btn: btn });
      if (editing()) part.appendChild(editRow());
      if (pnow) fillNow(part, pnow);
      // Where the slides are is the frame's stage line (One card, one button).
      if (room.show === 'slides') { /* the bar's Next steps them */ }
      else if (asking() && q) {
        roomBox.appendChild(el('h3', 'open-q', q.prompt));
        bars(roomBox);
        if (words && words.id === q.id && words.words.length) {
          var ul = el('ul', 'open-words');
          words.words.slice(-50).reverse().forEach(function (w) { ul.appendChild(el('li', null, w)); });
          roomBox.appendChild(ul);
        }
        readAnswers(roomBox, q);
      } else if (room.show === 'board') {
        part.appendChild(el('p', 'open-q', room.board));
        if (room.notes.length) part.appendChild(btn(R.isQuestions(room.board) ? 'Remove every question' : 'Remove every idea', 'outline', function () { send({ t: 'clear' }); }));
        roomBox.appendChild(el('p', 'small', L.counted(room.notes.length, 'idea', 'ideas')));
        noteList(roomBox, true);
      } else if (room.show === 'page' && room.page) {
        part.appendChild(el('p', 'open-q', room.page.name || 'A page you pasted'));
        if (room.page.url) {
          // A page each person opens in their own tab is never framed, so there is nothing to reload.
          if (room.page.tab !== true) part.appendChild(btn('Reload it for everyone', 'outline', function () { send({ t: 'site', url: room.page.url, name: room.page.name, use: room.page.use, tab: room.page.tab === true }); }));
          part.appendChild(out('Open it in a new tab', room.page.url));
          // A model: how it is used, and one press to change that (ModelModes).
          if (window.ModelPicker) window.ModelPicker.controls(part, room, send);
          // A model the leader drives is moved in the projector's own window; the controls here cannot reach it.
          if (room.inperson && room.page.use === 'lead' && window.ModelPicker && window.ModelPicker.isModel(room.page.url)) part.appendChild(el('p', 'small', 'Move it in the projector window.'));
        }
        if (newSha) part.appendChild(btn('Show the new version', 'outline', function () { var r = room.page; send({ t: 'page', owner: r.owner, repo: r.repo, sha: newSha, path: r.path }); newSha = null; }));
      } else if (room.show === 'draw') {
        part.appendChild(btn('Start a new drawing', 'outline', function () { send({ t: 'draw', clear: true }); }));
      } else if (room.show === 'card') {
        part.appendChild(el('div', 'p2-notes', room.card));
        part.appendChild(btn('Take it down', 'outline', function () { send({ t: 'card', body: '' }); }));
        // A question from Questions for everyone, answered now: the list stays.
        if (room.notes.some(function (n) { return n.text === room.card; })) noteList(roomBox, true);
      } else if (started) {
        if (room.show !== 'rooms') roomBox.appendChild(el('p', 'small', window.PanelWords.stageLine(room.show, stageUp())));
      }
      if (!asking() && q && !q.open) readAnswers(roomBox, q);
      // Video together: the host's controls (VideoPart), for a planned video
      // part or a video already up.
      var vpart = plan && plan.at != null && plan.parts[plan.at] && plan.parts[plan.at].kind === 'video' ? plan.parts[plan.at] : null;
      if (window.VideoPart && (room.video || vpart)) {
        var vb = el('div');
        // A video left up from an earlier part is one folded row, so this part's own controls (Send to breakouts, say) are the ones in view.
        if (!vpart && room.video && pnow && pnow.kind !== 'video') {
          var vFold = el('details', 'open-tool-fold');
          vFold.appendChild(el('summary', null, 'Still open: the video'));
          vFold.appendChild(vb); part.appendChild(vFold);
        } else part.appendChild(vb);
        // Folded while the rooms run and after them in this part (Controls in the panel, rule 15).
        if (room.breakout) videoFoldAt = plan ? plan.at : -1;
        if (videoFoldOpen.at !== videoFoldAt) videoFoldOpen = { at: videoFoldAt, open: false };
        vb.__vpOpen = videoFoldOpen.open;
        vb.addEventListener('toggle', function () { var d = vb.querySelector('details.vp-fold'); if (d) videoFoldOpen.open = d.open; }, true);
        window.VideoPart.panelActions(vb, { part: vpart || {}, leading: true, fold: videoFoldAt != null && videoFoldAt === (plan ? plan.at : -1), room: function () { return room; }, send: function (t, d) { send(Object.assign({ t: t }, d || {})); } });
      }
      // A planned In groups part: everyone to a room in one press, with the
      // plan's links (or links pasted now) and its minutes on the clock.
      var gpart = plan && plan.at != null && plan.parts[plan.at] && plan.parts[plan.at].kind === 'groups' ? plan.parts[plan.at] : null;
      if (gpart && !room.groups) part.appendChild(groupsLaunch(gpart));
      if (room.workbook) {
        // A workbook from an earlier part stays one folded row, so this part's controls are the ones in view.
        if (pnow && pnow.kind !== 'workbook') {
          var stillOpen = el('details', 'open-tool-fold');
          stillOpen.appendChild(el('summary', null, (room.workbook.open ? 'Still open: ' : 'Closed: ') + (room.workbook.title || 'A workbook')));
          workbookHost(stillOpen); part.appendChild(stillOpen);
        } else workbookHost(part);
      }
      if (room.breakout) breakoutHost(part);
      else if (room.groups) groupsNow(part, true);
      if (room.clock && A.timeLeft(room.clock.endsAt, Date.now()) != null) part.appendChild(btn('Stop the clock', 'outline', function () { send({ t: 'clock', seconds: 0 }); }));
      if (pnow) openDuring(part, pnow.open, 'h3');
      // Everyone: answers, who is ready to show (Show is beside each), and
      // what everyone else sees.
      C.lines(K.roomLines({ asking: asking(), dots: !!(q && q.kind === 'dot'), marks: !!(q && q.kind === 'mark'), weighs: !!(q && q.kind === 'weigh'), spends: !!(q && q.kind === 'spend'), ties: !!(q && q.kind === 'tie'), sorts: !!(q && q.kind === 'sort'), answered: total, here: here, tabs: true, ready: room.worksOpen && Array.isArray(works) ? works.length : 0 }));
      if (room.worksOpen) worksNow(roomBox);
      // Everyone else sees is one press away, in What everyone sees, opened
      // from the frame's stage line (One card, one button).
      if (F.seeing && F.seeing()) { var sb = F.seeBox(); sb.replaceChildren(); everyoneSees(sb); }
      C.adjustBox.hidden = true;
      if (plan) planNow(C, total, here);
      pane.appendChild(C.run);
      C.sync();
    }
    // --------------------------------------------------------------
    // A Live presentation's leader (research/inroom/LEADER-DESIGN.md): the Session tab answers where am I,
    // what is the room seeing, and what do I do now, with the one filled button in the bar.
    // --------------------------------------------------------------
    var NEIGHBOR_SAY = 'Turn to your neighbor and tell them what you noticed.';
    function neighborLeft() { var n = room.neighbor; return n && n.endsAt > Date.now() ? RM.clockText(Math.ceil((n.endsAt - Date.now()) / 1000)) : ''; }
    function liveFactsNow(list, qs) {
      var q = room.question, clockOn = !!(room.clock && A.timeLeft(room.clock.endsAt, Date.now()) != null);
      var lock = quizLead && q && quizLead.id === q.id && !q.open && quizLead.live && quizLead.live.answered ? { right: quizLead.live.right, answered: quizLead.live.answered } : null;
      return window.PartCardLib.liveFacts(room, {
        slide: room.show === 'slides' && list.length ? { at: room.at, count: SL.count(shown()) } : null, clock: clockOn, neighbor: neighborLeft(),
        tablesUp: !!(RT && !(RT.quizUp && RT.quizUp(room)) && RT.projector && RT.projector(room)), model: !!(room.page && window.ModelPicker && window.ModelPicker.isModel(room.page.url)),
        answered: answeredNow(), quizLive: lock
      });
    }
    // What is running, one row each with its one stop (L4).
    function liveRunning() {
      var rows = [], n = room.neighbor && room.neighbor.endsAt > Date.now();
      if (room.calm === true) rows.push({ id: 'calm', icon: 'eye', name: 'Look up', state: 'Phones are calm', act: { label: 'Phones back', go: function () { send({ t: 'lookup', on: false }); } } });
      if (n) rows.push({ id: 'neighbor', icon: 'users', name: 'Turn to your neighbor', state: neighborLeft() + ' left', stateKey: 'neighbor', act: { label: 'End', go: function () { send({ t: 'neighbor', clear: true }); } } });
      if (room.tables && RT) {
        var ex = el('div', 'pc-runrow-extra'), dis = PC.disclosure({ title: 'Debrief', icon: 'chats-circle', open: tablesOpen });
        dis.addEventListener('toggle', function () { tablesOpen = dis.open; });
        var inner = el('div', 'pc-runrow-body'); tablesControls(inner, 'running'); dis.appendChild(inner); ex.appendChild(dis);
        rows.push({ id: 'tables', icon: 'squares-four', name: 'Table groups', state: L.counted(RT.leader(tablesLead, room.tables).length, 'group', 'groups') + (room.calm === true || n || (room.photos && room.photos.shown > 0) || (RT.quizUp && RT.quizUp(room)) ? '' : ', on the projector'), act: { label: 'End', go: function () { send({ t: 'tables', open: false }); } }, extra: ex });
      }
      if (room.photos) {
        var p = room.photos, px = el('div', 'pc-runrow-extra'), pd = PC.disclosure({ title: 'See photos', icon: 'image', open: photosOpen });
        pd.addEventListener('toggle', function () { photosOpen = pd.open; });
        var pin = el('div', 'pc-runrow-body'); photoControls(pin, 'running'); pd.appendChild(pin); px.appendChild(pd);
        rows.push({ id: 'photos', icon: 'image', name: 'Photos', state: L.counted(p.count, 'photo in', 'photos in').replace(/ in$/, '') + (p.open ? '' : ', closed'), act: p.open ? { label: 'Stop', go: function () { send({ t: 'photos', open: false }); } } : { label: 'Clear', go: function () { send({ t: 'photosClear' }); } }, extra: px });
      }
      var rOn = room.reactsOpen === true, sOn = room.stancesOpen === true;
      if (rOn || sOn) {
        pulseCard = el('section', 'open-pulse-card'); pulseCard.setAttribute('aria-label', 'Reactions over time');
        rows.push({ id: 'pulse', icon: 'hand-waving', name: rOn && sOn ? 'Reactions and Agree and disagree' : rOn ? 'Reactions' : 'Agree and disagree', state: 'On', act: { label: 'Turn off', go: function () { if (rOn) send({ t: 'reactions', open: false }); if (sOn) send({ t: 'stances', open: false }); } }, extra: pulseCard });
        setTimeout(paintPulse, 0);
      } else pulseCard = null;
      rows.forEach(function (r) {
        var e = errLine({ calm: 'look', pulse: 'phones' }[r.id] || r.id);
        if (e) { if (!r.extra) r.extra = el('div', 'pc-runrow-extra'); r.extra.appendChild(e); }
      });
      return rows;
    }
    var tablesOpen = true, photosOpen = true, liveRunCount = -1, moreOpen = null;
    setInterval(function () {
      if (!room || !liveLead()) return;
      var n = room.neighbor && room.neighbor.endsAt > Date.now() ? neighborLeft() + ' left' : null;
      var st = n && F && document.querySelector('.pc-runrow-state[data-state="neighbor"]');
      if (st && st.textContent !== n) st.textContent = n;
      if (!n && room.neighbor && liveRunCount > 0) { nowKey = null; drawNow(); }
    }, 1000);
    function liveAct(id) {
      var q = room.question;
      if (id === 'ask-again') return send({ t: 'again' });
      if (id === 'reveal') return send({ t: 'reveal', on: !(q && q.reveal) });
      if (id === 'take-down') return send({ t: 'card', body: '' });
      if (id === 'stop-clock') return send({ t: 'clock', seconds: 0 });
      if (id === 'look') return send({ t: 'lookup', on: true });
      if (id === 'save-answers') { say('Collecting the answers…'); return send({ t: 'wbCollect' }); }
      if (/^quiz-/.test(id)) {
        var k = id.slice(5);
        return send(k === 'lock' ? { t: 'close' } : k === 'again' ? { t: 'again' } : k === 'show' ? { t: 'quizShow' } : { t: 'quizBoard', show: quizLead && quizLead.board === 'teams' ? null : 'teams' });
      }
    }
    function hostLive(pane) {
      if (picking) { sessionBar(pane); return; }
      var C = window.PartCard.mount(el('div')), here = room.phones || 0;
      var before = !wrapping && room.show === 'welcome' && !room.question && (!plan || plan.at == null);
      if (before) liveBefore(pane); else if (wrapping) liveWrap(pane); else liveNow(pane);
      if (plan) { C.phase('part'); planNow(C, answeredNow(), here); pane.appendChild(C.run); C.sync(); }
    }
    function liveNow(pane) {
      var K = window.PartCardLib, q = room.question, pnow = plan && plan.at != null ? plan.parts[plan.at] : null, list = stops(), qs = quizSteps();
      var qkind = room.show === 'card' ? 'card' : asking() && q ? 'question' : room.show === 'workbook' ? 'workbook' : 'other';
      var clockOn = !!(room.clock && A.timeLeft(room.clock.endsAt, Date.now()) != null);
      var acts = K.liveActions(qkind, {
        clock: clockOn, calm: room.calm === true, open: !!(q && q.open), revealed: !!(q && q.reveal), short: !!(q && q.kind === 'short'),
        again: R.goesAgain(q), quizSteps: qs ? qs.filter(function (x) { return !x.primary; }) : null,
        kept: !!((rk && rk.keeper.on()) || (wbSaved && room.workbook && wbSaved.id === room.workbook.id))
      });
      // Choosing a planned balance's reasons is the part on now, not the question before it.
      var filling = fillsNow(pnow);
      if (filling) acts = acts.filter(function (a) { return ['ask-again', 'reveal'].indexOf(a.id) < 0 && !/^quiz-/.test(a.id); });
      var running = liveRunning();
      var card = window.PartCard.liveCard({ facts: liveFactsNow(list, qs), onProjector: function () { if (F.seeOpen) F.seeOpen(true); }, running: running, acts: acts, onAct: liveAct });
      pane.appendChild(card.el);
      ['look', 'quiz', 'now'].forEach(function (k) { var ke = errLine(k); if (ke && !(k === 'look' && room.calm === true)) card.content.appendChild(ke); });
      if (liveRunCount >= 0 && running.length > liveRunCount && F.current() !== 'now') F.dot('now');
      liveRunCount = running.length;
      var content = card.content, more = el('div', 'pc-more-body');
      // The part's words for the leader: speaker notes for slides, the card's words, the question and its bars.
      if (filling) fillNow(content, pnow);
      else if (room.show === 'slides') {
        var notes = mineOnStage() ? SL.notes(talk) : [];
        K.sayParagraphs(notes[room.at] || '').forEach(function (t) { content.appendChild(el('p', 'pc-notes', t)); });
      } else if (asking() && q) {
        content.appendChild(el('h3', 'open-q', q.prompt));
        if (qkind === 'question' && room.inperson && window.QuizView) window.QuizView.leaderCard(content, { q: q, quiz: quizLead, choices: q.choices || [], phones: room.phones || 0, room: room, send: send, btn: btn, bare: true });
        bars(content, true);
        if (words && words.id === q.id && words.words.length) {
          var ul = el('ul', 'open-words');
          words.words.slice(-50).reverse().forEach(function (w) { ul.appendChild(el('li', null, w)); });
          content.appendChild(ul);
        }
      } else if (room.show === 'board') {
        content.appendChild(el('p', 'open-q', room.board));
        content.appendChild(el('p', 'small', L.counted(room.notes.length, 'idea', 'ideas')));
        noteList(content, true);
        if (room.notes.length) more.appendChild(btn(R.isQuestions(room.board) ? 'Remove every question' : 'Remove every idea', 'outline', function () { send({ t: 'clear' }); }));
        more.appendChild(btn('Take the board down', 'outline', function () { send({ t: 'show', show: 'blank' }); }, { icon: 'eye-slash' }));
      } else if (room.show === 'page' && room.page) {
        content.appendChild(el('p', 'open-q', room.page.name || 'A page you pasted'));
        if (room.page.url) {
          if (room.page.tab !== true) more.appendChild(btn('Reload it for everyone', 'outline', function () { send({ t: 'site', url: room.page.url, name: room.page.name, use: room.page.use, tab: room.page.tab === true }); }));
          more.appendChild(out('Open it in a new tab', room.page.url));
          if (window.ModelPicker) window.ModelPicker.controls(more, room, send);
          if (room.page.use === 'lead' && window.ModelPicker && window.ModelPicker.isModel(room.page.url)) more.appendChild(el('p', 'small', 'Move it in the projector window.'));
        }
        if (newSha) more.appendChild(btn('Show the new version', 'outline', function () { var r = room.page; send({ t: 'page', owner: r.owner, repo: r.repo, sha: newSha, path: r.path }); newSha = null; }));
      } else if (room.show === 'draw') {
        more.appendChild(btn('Start a new drawing', 'outline', function () { send({ t: 'draw', clear: true }); }));
      } else if (room.show === 'card') {
        content.appendChild(el('div', 'p2-notes', room.card));
        if (room.notes.some(function (n) { return n.text === room.card; })) noteList(content, true);
      }
      if (!filling && pnow) fillNow(content, pnow);
      if (editing()) content.appendChild(editRow());
      if (!asking() && q && !q.open) { var rdBox = el('div', 'pc-read'); readAnswers(rdBox, q); if (rdBox.children.length) card.el.appendChild(rdBox); }
      if (asking() && q) { var rd2 = el('div', 'pc-read'); readAnswers(rd2, q); if (rd2.children.length) pane.appendChild(rd2); }
      // Video together, groups, a workbook, and the rooms bring their own controls, and keep them in this card.
      var vpart = pnow && pnow.kind === 'video' ? pnow : null;
      if (window.VideoPart && (room.video || vpart)) {
        var vb = el('div');
        if (!vpart && room.video && pnow && pnow.kind !== 'video') {
          var vFold = el('details', 'open-tool-fold');
          vFold.appendChild(el('summary', null, 'Still open: the video'));
          vFold.appendChild(vb); more.appendChild(vFold);
        } else content.appendChild(vb);
        if (room.breakout) videoFoldAt = plan ? plan.at : -1;
        if (videoFoldOpen.at !== videoFoldAt) videoFoldOpen = { at: videoFoldAt, open: false };
        vb.__vpOpen = videoFoldOpen.open;
        vb.addEventListener('toggle', function () { var d = vb.querySelector('details.vp-fold'); if (d) videoFoldOpen.open = d.open; }, true);
        window.VideoPart.panelActions(vb, { part: vpart || {}, leading: true, fold: videoFoldAt != null && videoFoldAt === (plan ? plan.at : -1), room: function () { return room; }, send: function (t, d) { send(Object.assign({ t: t }, d || {})); } });
      }
      var gpart = pnow && pnow.kind === 'groups' ? pnow : null;
      if (gpart && !room.groups) content.appendChild(groupsLaunch(gpart));
      if (room.workbook) {
        var w = room.workbook, wbox = el('div', 'open-workbook-more');
        if (wbSaved && wbSaved.file && wbSaved.id === w.id) wbox.appendChild(out('Open the answers in Drive', 'https://drive.google.com/file/d/' + wbSaved.file + '/view', 'text'));
        wbox.appendChild(btn(w.open ? 'Close the workbook now' : 'Open it again', 'outline', function () { send(w.open ? { t: 'workbook', close: true } : { t: 'workbook', open: true }); }));
        if (pnow && pnow.kind !== 'workbook') {
          var stillOpen = el('details', 'open-tool-fold');
          stillOpen.appendChild(el('summary', null, (w.open ? 'Still open: ' : 'Closed: ') + (w.title || 'A workbook')));
          stillOpen.appendChild(wbox); more.appendChild(stillOpen);
        } else more.appendChild(wbox);
      }
      if (room.breakout) breakoutHost(content);
      else if (room.groups) groupsNow(content, true);
      if (room.worksOpen) worksNow(content);
      if (pnow) openDuring(content, pnow.open, 'h3');
      if (more.children.length) {
        var md = PC.disclosure({ title: 'More for this part', icon: 'dots-three', cls: 'pc-more', open: moreOpen === (plan ? plan.at : -1) });
        md.addEventListener('toggle', function () { moreOpen = md.open ? (plan ? plan.at : -1) : null; });
        md.appendChild(more); pane.appendChild(md);
      }
      if (recapOpen) { var rc = currentRecap(); if (rc) recapCard(pane, rc); }
      if (F.seeing && F.seeing()) { var sb = F.seeBox(); sb.replaceChildren(); everyoneSees(sb); }
    }
    // Before the first part: what is in place, each a live state, and nothing here blocks Start.
    function liveBefore(pane) {
      if (awake && !awakeAsked) { awakeAsked = true; awake.start(); }
      // What the leader started before the start (groups, photos, a neighbor round) is here, with its stop.
      var run = liveRunning();
      liveRunCount = run.length;
      if (run.length) pane.appendChild(window.PartCard.liveCard({ facts: liveFactsNow(stops(), null), noFacts: true, running: run, acts: [], onAct: function () {} }).el);
      var sec = el('section', 'pc-sec pc-before open-before'); sec.setAttribute('aria-label', 'Before you start');
      var h = el('h2', 'pc-head'); h.appendChild(PC.icon('check-circle')); h.appendChild(el('span', 'pc-head-text', 'Before you start')); sec.appendChild(h);
      checklistEl = sec; checklistList = el('ul', 'open-before-list'); sec.appendChild(checklistList);
      paintChecklist();
      if (rk) {
        var on = rk.keeper.on(), ul = el('ul', 'open-before-list');
        ul.appendChild(PC.switchRow({ icon: 'cloud-arrow-up', label: 'Keep a record in Drive', on: on, onChange: function (v) { setKeep(v); } }));
        sec.appendChild(ul);
        var kb = el('div', 'open-keep-more'); keepBox(kb, true); if (kb.children.length) sec.appendChild(kb);
      }
      pane.appendChild(sec);
    }
    function paintChecklist() {
      var ul = checklistList;
      if (!ul || !room) return;
      var phones = room.phones || 0, pr = (room.projectors || 0) > 0, aw = !!(awake && awake.held());
      var steps = [['projector-screen', 'Projector', pr, pr ? 'Connected' : 'Not connected'], ['device-mobile', 'Phones', phones > 0, phones ? phones + ' joined' : 'None yet'], ['eye', 'Screen awake', aw, aw ? 'On' : 'Not yet']];
      ul.replaceChildren();
      steps.forEach(function (st) {
        var mark = el('span', 'open-before-state ' + (st[2] ? 'is-done' : 'is-todo'));
        mark.appendChild(PC.icon(st[2] ? 'check-circle' : 'circle-dashed')); mark.appendChild(el('span', null, st[3]));
        var li = PC.row({ icon: st[0], title: st[1], actions: [mark], cls: 'open-before-row' });
        li.setAttribute('aria-label', st[1] + ', ' + st[3]);
        ul.appendChild(li);
      });
    }
    setInterval(function () { if (checklistList && checklistList.isConnected !== false && room && room.show === 'welcome') paintChecklist(); }, 2000);
    // The last step: what the room came to, and what would be lost, with its actions.
    function liveWrap(pane) {
      var K = window.PartCardLib, rec = currentRecap(), acts = [], PL = window.PhotoLib;
      var unsaved = leaderPhotos.length && !photosSaved;
      if (unsaved) acts.push({ id: 'save-photos', label: 'Save photos to my Drive' });
      acts.push({ id: 'recap', label: 'Download the recap' });
      if (leaderPhotos.length && PL) acts.push({ id: 'zip', label: 'Download a zip' });
      var card = window.PartCard.liveCard({
        facts: liveFactsNow(stops(), null), running: liveRunning(), acts: acts, onProjector: function () { if (F.seeOpen) F.seeOpen(true); },
        onAct: function (id) { if (id === 'save-photos') savePhotos(); else if (id === 'zip') downloadPhotos(); else { var r = currentRecap(); if (r) exportRecap(r); } }
      });
      pane.appendChild(card.el);
      var lost = [];
      if (unsaved) lost.push(L.counted(leaderPhotos.length, 'photo', 'photos') + ' not saved');
      if (room.workbook && room.wbCount && !(rk && rk.keeper.on()) && !(wbSaved && wbSaved.id === room.workbook.id)) lost.push('Workbook answers not saved');
      lost.forEach(function (t) { var p = el('p', 'pc-warning'); var ic = PC.icon('warning-circle'); ic.setAttribute('class', 'pc-warning-icon'); p.appendChild(ic); p.appendChild(document.createTextNode(t)); card.content.appendChild(p); });
      if (rec) recapCard(card.content, rec, true);
      if (photoNote) { var pn = el('p', 'small', photoNote); pn.setAttribute('role', 'status'); card.content.appendChild(pn); }
    }
    // Tools: each move started on purpose, labeled, with one button; settings as switches (L4, L6).
    function liveTools(pane) {
      var moves = el('section', 'open-live-tools'); moves.setAttribute('aria-label', 'Room moves');
      function card(icon, title, build) { var c = el('section', 'open-move-card'); var h = el('h3', 'open-move-head'); h.appendChild(PC.icon(icon)); h.appendChild(el('span', null, title)); c.appendChild(h); build(c); moves.appendChild(c); }
      card('users', 'Turn to your neighbor', function (c) {
        var running = room.neighbor && room.neighbor.endsAt > Date.now();
        if (running) {
          c.appendChild(el('p', 'small', room.neighbor.prompt));
          c.appendChild(btn('End', 'outline', function () { send({ t: 'neighbor', clear: true }); }));
        } else {
          var pf = labeled('textarea', 'live-neighbor-prompt', 'What to say', NEIGHBOR_SAY); pf.input.maxLength = 200; pf.input.rows = 3;
          c.appendChild(pf.box);
          var mins = PC.numStepper({ id: 'live-neighbor-minutes', label: 'Minutes', value: 2, min: 1, max: 30 });
          var go = btn('Start', 'tonal', function () { send({ t: 'neighbor', prompt: pf.input.value, whole: true, seconds: mins.value() * 60 }); });
          var row = el('div', 'open-move-row'); row.appendChild(mins); row.appendChild(go); c.appendChild(row);
        }
        var ne = errLine('neighbor'); if (ne) c.appendChild(ne);
      });
      card('squares-four', 'Table groups', function (c) {
        if (room.tables) {
          c.appendChild(el('p', 'small', L.counted(RT ? RT.leader(tablesLead, room.tables).length : 0, 'group', 'groups') + ' running'));
          c.appendChild(btn('End table groups', 'outline', function () { send({ t: 'tables', open: false }); }));
        } else tablesControls(c, 'start');
        var te = errLine('tables'); if (te) c.appendChild(te);
      });
      card('image', 'Photo to the board', function (c) {
        var p = room.photos;
        if (p) {
          c.appendChild(el('p', 'small', L.counted(p.count || 0, 'photo', 'photos') + (p.open ? '' : ', closed')));
          c.appendChild(btn('See the photos', 'outline', function () { F.show('now'); }));
          c.appendChild(btn(p.open ? 'Stop taking photos' : 'Clear the photos', 'outline', function () { send(p.open ? { t: 'photos', open: false } : { t: 'photosClear' }); }));
        } else photoControls(c, 'start');
        var pe = errLine('photos'); if (pe) c.appendChild(pe);
      });
      pane.appendChild(moves);
      var can = el('section', 'open-live-tools'); can.setAttribute('aria-label', 'Phones can');
      can.appendChild(el('h3', 'p2-tools-head', 'Phones can'));
      var rOn = room.reactsOpen === true, sOn = room.stancesOpen === true, ul = el('ul', 'open-switch-list');
      ul.appendChild(PC.switchRow({ icon: 'hand-waving', label: 'React', on: rOn, onChange: function (v) { send({ t: 'reactions', open: v }); } }));
      ul.appendChild(PC.switchRow({ icon: 'check', label: 'Agree and disagree', on: sOn, onChange: function (v) { send({ t: 'stances', open: v }); } }));
      if (rOn || sOn) ul.appendChild(PC.switchRow({ icon: 'projector-screen', label: 'Show the trace on the projector', on: room.pulseShow === true, onChange: function (v) { send({ t: 'pulseShow', on: v }); } }));
      can.appendChild(ul); var phe = errLine('phones'); if (phe) can.appendChild(phe); pane.appendChild(can);
      var qz = quizLead, st = (qz && qz.settings) || {}, quiz = el('section', 'open-live-tools'); quiz.setAttribute('aria-label', 'Quiz');
      quiz.appendChild(el('h3', 'p2-tools-head', 'Quiz'));
      var ql = el('ul', 'open-switch-list');
      ql.appendChild(PC.switchRow({ icon: 'user', label: 'Nicknames', on: st.nicknames === true, onChange: function (v) { send({ t: 'quiz', nicknames: v }); } }));
      if (st.nicknames) ql.appendChild(PC.switchRow({ icon: 'list-numbers', label: 'Show the nickname board', on: !!qz && qz.board === 'nicks', onChange: function () { send({ t: 'quizBoard', show: qz.board === 'nicks' ? null : 'nicks' }); } }));
      ql.appendChild(PC.switchRow({ icon: 'question', label: 'How sure?', on: st.sure === true, onChange: function (v) { send({ t: 'quiz', sure: v }); } }));
      if (qz) ql.appendChild(PC.switchRow({ icon: 'users-three', label: 'Score by table', on: qz.teams !== false, onChange: function (v) { send({ t: 'quiz', teams: v }); } }));
      quiz.appendChild(ql); var qe = errLine('quiz'); if (qe) quiz.appendChild(qe); pane.appendChild(quiz);
      pane.appendChild(el('h3', 'p2-tools-head', 'Put up something unplanned'));
    }
    var toolsKey = '';
    function liveToolsRedraw() {
      if (!liveLead() || !F || tool) return;
      var key = JSON.stringify([room.reactsOpen, room.stancesOpen, room.pulseShow, room.tables && 1, room.photos && 1, room.neighbor && room.neighbor.endsAt > Date.now(), quizLead && [quizLead.settings, quizLead.board, quizLead.teams], room.inperson, toolErr && toolErr.text, room.photos && room.photos.open, room.photos && room.photos.count, room.tables && room.tables.boards]);
      if (key === toolsKey) return;
      var pane = paneFor('kit'), a = document.activeElement;
      if (pane && a && pane.contains(a) && /^(INPUT|TEXTAREA)$/.test(a.tagName)) return;
      toolsKey = key; drawTools();
    }
    // What everyone else's panel and stage show now, from the same answers
    // their panel and stage are drawn from (ADDON-DESIGN.md, "Learners see").
    function everyoneSees(pane) {
      if (!window.LearnerGlance) return;
      var q = room.question, on = !!room.inperson || stageUp() || (room.stages || []).some(function (id) { return id !== room.host; });
      // Called back, nobody is sent to a room any more.
      var seen = room.breakout && R.roomsPhase(room.breakout, Date.now()).phase !== 'running' ? Object.assign({}, room, { groups: null }) : room;
      var g = A.guestSees(seen, { stageOn: on, view: R.toView(room, { addon: A, talk: shown(), you: null, mine: null }), labels: q && q.kind === 'scale' ? L.scaleLabels(q) : null });
      var closed = on && !room.inperson ? A.stagesNotOpen(room) : [];
      var who = closed.length ? [{ label: 'Stage not open', names: closed }] : [];
      var box = el('section', 'p2-glance'); box.setAttribute('aria-label', 'What everyone else sees now');
      pane.appendChild(window.LearnerGlance.draw(box, g, who, 'Everyone else sees'));
    }
    function editRow() {
      var row = el('div', 'p2-ask');
      row.appendChild(el('span', null, 'Editing slides on your stage'));
      row.appendChild(btn('Done', 'outline small', stopEditing));
      return row;
    }
    // Privacy stays on screen as a one-line row; in Zoom's narrow sidebar the full sentence opens under it (audit S4).
    function keepsFold(line) {
      var kf = el('details', 'open-keeps-fold');
      kf.appendChild(el('summary', null, 'Answers kept by the leader'));
      kf.appendChild(el('p', 'small open-keeps', line));
      return kf;
    }
    // This phone's own group, as one large mark, with its notes. The notes are
    // shared with this group and read by the leader with names; the room sees none.
    // This group's board in place of its notes: pen, Undo, Clear mine, and a
    // Draw and Done toggle like Mark it up (T8), so a finger on the canvas
    // draws and never scrolls the page while Draw is on. Each member's strokes
    // have a color and a shape; the board is sent only to this group.
    function groupBoard(card, t) {
      var GB = window.GroupBoard, ui = el('div', 'room-board'), cv = el('canvas', 'room-board-canvas'), you = el('span', 'room-board-you');
      card.classList.add('is-board');
      var head = el('div', 'room-board-head');
      var shape = card.querySelector('.room-table-shape');
      if (shape) head.appendChild(shape);
      head.appendChild(el('p', 'room-table-mark', t.mark));
      you.setAttribute('aria-label', 'Your pen'); head.appendChild(you);
      card.appendChild(head);
      if (t.prompt) card.appendChild(el('p', 'room-table-prompt', t.prompt));
      cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'Your group’s board');
      ui.classList.toggle('is-drawing-on', gbDrawing);
      var live = null, pointer = null, undo, clear, mineSlot = -1, localN = 0;
      function slot() { return myBoard && myBoard.you >= 0 ? myBoard.you : 0; }
      function own() { return myBoard ? myBoard.strokes.filter(function (x) { return x.k === slot(); }) : []; }
      function flat(pts) { var f = []; pts.forEach(function (p) { f.push(p[0], p[1]); }); return f; }
      function paint() {
        var w = Math.max(240, Math.round(cv.clientWidth * (window.devicePixelRatio || 1))), h = Math.round(w * GB.H / GB.W);
        if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
        var strokes = myBoard ? myBoard.strokes.slice() : [];
        if (live) strokes.push({ k: slot(), p: flat(live) });
        GB.draw(cv.getContext('2d'), w, h, strokes, { line: 5 });
        if (mineSlot !== slot()) { mineSlot = slot(); you.replaceChildren(GB.swatch(document, mineSlot, 32)); }
        if (undo) undo.disabled = clear.disabled = !own().length;
      }
      gbPaint = paint;
      function at(ev) {
        var r = cv.getBoundingClientRect();
        if (!r.width || !r.height) return null;
        return [Math.min(GB.W, Math.max(0, (ev.clientX - r.left) / r.width * GB.W)), Math.min(GB.H, Math.max(0, (ev.clientY - r.top) / r.height * GB.H))];
      }
      cv.addEventListener('pointerdown', function (ev) {
        if (!gbDrawing || live || ev.isPrimary === false || ev.button > 0) return;
        var p = at(ev); if (!p) return;
        ev.preventDefault(); pointer = ev.pointerId;
        try { cv.setPointerCapture(ev.pointerId); } catch (e) {}
        live = [p]; paint();
      });
      cv.addEventListener('pointermove', function (ev) {
        if (!live || ev.pointerId !== pointer) return;
        var p = at(ev); if (!p) return;
        var q = live[live.length - 1];
        if (Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) < 2) return;
        live.push(p); paint();
      });
      cv.addEventListener('pointerup', function (ev) {
        if (!live || ev.pointerId !== pointer) return;
        var pts = live; live = null;
        var f = GB.simplify(pts);
        if (f.length >= 2 && myBoard) {
          localN += 1;
          myBoard.strokes.push({ id: 'l' + localN, k: slot(), p: f, local: true });
          send({ t: 'tableStroke', p: f });
        }
        paint();
      });
      // A touch the browser took for a scroll or a system gesture saves nothing.
      cv.addEventListener('pointercancel', function (ev) { if (ev.pointerId !== pointer || !live) return; live = null; paint(); });
      var bar = el('div', 'room-board-tools'), toggle;
      toggle = btn(gbDrawing ? 'Done' : 'Draw', 'tonal', function () {
        gbDrawing = !gbDrawing; live = null;
        ui.classList.toggle('is-drawing-on', gbDrawing);
        PC.relabel(toggle, gbDrawing ? 'Done' : 'Draw', { icon: gbDrawing ? 'check' : 'pencil-simple' });
        toggle.setAttribute('aria-pressed', String(gbDrawing));
      }, { icon: gbDrawing ? 'check' : 'pencil-simple' });
      toggle.setAttribute('aria-pressed', String(gbDrawing));
      undo = btn('Undo', 'outline', function () {
        if (!myBoard) return;
        var mine = own(); if (!mine.length) return;
        var last = mine[mine.length - 1];
        myBoard.strokes = myBoard.strokes.filter(function (x) { return x !== last; });
        send({ t: 'tableStroke', undo: true }); paint();
      }, { icon: 'arrow-counter-clockwise' });
      clear = btn('Clear mine', 'text', function () {
        if (!myBoard) return;
        myBoard.strokes = myBoard.strokes.filter(function (x) { return x.k !== slot(); });
        send({ t: 'tableStroke', clear: true }); paint();
      }, { icon: 'eraser' });
      bar.appendChild(toggle); bar.appendChild(undo); bar.appendChild(clear);
      ui.appendChild(bar); ui.appendChild(cv);
      card.appendChild(ui);
      setTimeout(paint, 0);
      if (typeof ResizeObserver === 'function') new ResizeObserver(function () { if (gbPaint === paint) paint(); }).observe(cv);
    }
    function tableCard(pane) {
      var t = RT && RT.phone(room, myTable);
      if (!t) return false;
      var card = el('section', 'room-table');
      card.setAttribute('aria-label', 'Your group');
      // The projector's own shape for this group, so the mark is never only a color.
      var PL = window.ProjectorLib;
      if (PL && PL.SHAPES) {
        var gi = PL.groupIndex(t.mark), NS = 'http://www.w3.org/2000/svg', gs = document.createElementNS(NS, 'svg'), gp = document.createElementNS(NS, 'path');
        gs.setAttribute('class', 'room-table-shape'); gs.setAttribute('viewBox', '0 0 100 100'); gs.setAttribute('aria-hidden', 'true'); gs.setAttribute('focusable', 'false');
        gp.setAttribute('d', PL.SHAPES[gi]); gs.appendChild(gp); card.appendChild(gs);
      }
      if (RT.boards(room) && window.GroupBoard) { groupBoard(card, t); pane.appendChild(card); return true; }
      card.appendChild(el('p', 'room-table-mark', t.mark));
      card.appendChild(el('p', 'room-table-size', String(t.size)));
      if (t.prompt) card.appendChild(el('p', 'room-table-prompt', t.prompt));
      if (t.notes.length) {
        var ul = el('ul', 'room-table-notes');
        t.notes.forEach(function (n) {
          var li = el('li'); li.appendChild(el('span', null, n.text));
          if (n.mine) li.appendChild(btn('Remove', 'text small', function () { forgetGroupNote(n.id); send({ t: 'tableNote', remove: n.id }); }));
          ul.appendChild(li);
        });
        card.appendChild(ul);
      }
      var f = el('form', 'open-add'), i = field('input', 'Add a note for your group'); i.maxLength = 160;
      f.appendChild(i);
      var go = btn('Add', 'outline', function () { f.requestSubmit(); }, { icon: 'plus' }); go.type = 'submit'; f.appendChild(go);
      f.addEventListener('submit', function (e) { e.preventDefault(); if (i.value.trim()) send({ t: 'tableNote', text: i.value }); i.value = ''; });
      card.appendChild(f);
      pane.appendChild(card);
      return true;
    }
    function guestNow(pane) {
      // A phone just paired with the leader's offers the whole controls, as one tap (Ben, December 12, 2026).
      if (pairedHere && room.keyed && room.on && !isHost()) pane.appendChild(btn('Use this phone for the controls', 'primary', function () { send({ t: 'claim' }); }));
      // A group is the moment: on a phone it replaces the question, never stacks above it.
      // A photo or a nickname the leader asked for comes before the groups: it is the one thing asked of this phone now.
      if (attendee() && nameSettled()) {
        if (room.photos && room.photos.open) { photoCard(pane); return; }
        if (room.inperson && nickMine && nickMine.ask && window.QuizView && window.QuizView.nickPause(room)) { window.QuizView.nickMoment(pane, { send: send, btn: btn, submit: PC.submit }); return; }
      }
      if (!(RT && RT.quizUp && RT.quizUp(room)) && tableCard(pane) && attendee()) return;
      // On the room's own page nobody's name comes from Meet, so a person
      // without one is asked first; the host and the room see it. The name
      // box under Yours waits until then (it showed twice on the room page).
      if (attendee() && !nameSettled()) { nameMoment(pane, function () { nowKey = null; drawNow(); }); return; }
      if (yoursName) {
        yoursName.hidden = !!(o.stageHere && !client.name());
        drawYoursName();
      }
      if (!attendee() && o.stageHere && !client.name()) {
        var who = el('div', 'p2-group');
        who.appendChild(el('h2', null, 'Your name'));
        nameField(who);
        pane.appendChild(who);
      }
      if (room.keeps) pane.appendChild(IN_ZOOM ? keepsFold(W.keepsLine) : el('p', 'small open-keeps', W.keepsLine));
      // A keyed room's leader, on any device with the key, takes it back at once.
      if (room.canTakeOver || (room.keyed && leadHere && room.on && !isHost() && !pairedHere)) pane.appendChild(btn(W.takeOver, 'outline', function () { send({ t: 'claim' }); }));
      // What is on the stage opens in a tab of one's own, from every panel
      // (ADDON-DESIGN.md, "Showing a learner's app").
      if ((!attendee() || room.page && room.page.tab === true) && room.show === 'page' && room.page && /^https:\/\//.test(room.page.url || '')) {
        var openRow = el('div', 'actions');
        openRow.appendChild(room.page.tab ? out('Open ' + (A.hostName(room.page.url) || 'it'), room.page.url, 'tonal') : out('Open in a new tab', room.page.url));
        pane.appendChild(openRow);
      }
      // The host's Everyone else sees card is drawn from the same list.
      var parts = A.guestParts(room);
      function has(k) { return parts.indexOf(k) >= 0; }
      if (has('groups')) groupsNow(pane, false);
      // A workbook still open when a question is live waits under it, folded, so the
      // question is the first thing in the panel.
      var wbFold = null;
      if (has('workbook')) {
        if (has('question')) { wbFold = el('details', 'open-tool-fold'); wbFold.appendChild(el('summary', null, 'Workbook, still open: ' + (room.workbook.title || 'A workbook'))); workbookGuest(wbFold); }
        else workbookGuest(pane);
      }
      else if (!(attendee() && room.inperson) && room.workbook && wbMine && wbMine.id === room.workbook.id) closedWorkbook(pane, room.workbook, wbMine.a);
      if (has('works')) offerWork(pane);
      if (has('question')) { answer(pane); if (wbFold) pane.appendChild(wbFold); return; }
      if (has('board')) {
        pane.appendChild(el('h2', null, room.board));
        var f = el('form', 'open-add'), i = field('input', R.isQuestions(room.board) ? 'Ask a question' : 'Propose an idea'); i.maxLength = 280;
        f.appendChild(i); f.appendChild(btn('Propose', 'outline', function () { f.requestSubmit(); }));
        f.lastChild.type = 'submit';
        f.addEventListener('submit', function (e) { e.preventDefault(); if (i.value.trim()) { keepIdea(room.board, i.value); send({ t: 'note', text: i.value }); } i.value = ''; });
        pane.appendChild(f);
        return noteList(pane, false);
      }
      if (attendee() && room.inperson && window.QuizView && room.question && window.QuizView.phone(pane, { room: room, q: room.question, mine: mine && mine.id === room.question.id ? mine.answer : null, qmine: qmine, choices: room.question.choices || [] })) return;
      if (attendee() && room.inperson && inPersonWords(pane)) return;
      pane.appendChild(el('p', 'small', window.PanelWords.followLine(room.show) || A.followLine(room)));
    }
    // What a phone holds for a moment that lives on the projector: instructions to read, and a timer's time, so the back of the room has them too.
    var momentClock = null, momentClockLabel = null;
    function inPersonWords(pane) {
      momentClock = null; momentClockLabel = null;
      var card = room.show === 'card' && room.card;
      if (card) pane.appendChild(el('h2', 'moment-card', room.card));
      if (room.clock) {
        momentClockLabel = room.clock.label ? el('p', 'moment-clock-label', room.clock.label) : null;
        if (momentClockLabel) pane.appendChild(momentClockLabel);
        var c = el('p', 'moment-clock'); c.setAttribute('role', 'timer'); c.setAttribute('aria-live', 'off');
        pane.appendChild(c); momentClock = c; tickMomentClock();
      }
      return !!card;
    }
    // A timer that ran out half a minute ago is not the moment any more.
    function tickMomentClock() {
      if (!momentClock || !room || !room.clock) return;
      var left = A.timeLeft(room.clock.endsAt, Date.now()), gone = !left && Date.now() - room.clock.endsAt > (room.inperson ? R.CLOCK_GRACE : 30000);
      momentClock.hidden = gone; if (momentClockLabel) momentClockLabel.hidden = gone;
      momentClock.textContent = left ? L.clock(left) : 'Time is up';
    }
    function answer(pane) {
      var q = room.question, a = mine && mine.id === q.id ? mine.answer : null;
      pane.appendChild(el('h2', null, q.prompt));
      // Round two: this person's own first answer stays beside the new one.
      if (RM) { var own = RM.ownRounds(room, mine); if (own.length) { var ol = el('ul', 'open-rounds'); own.forEach(function (r) { var li = el('li'); li.appendChild(el('span', null, r.label)); li.appendChild(el('strong', null, r.text)); ol.appendChild(li); }); pane.appendChild(ol); } }
      var kind = q.kind;
      // The results, once revealed, or once this person has answered a
      // question that lets each person see the answers after answering.
      // The room sends the results only once it has this person's answer.
      var sees = !!a && (q.reveal || q.seeAfter === true && Object.keys(room.summary || {}).length > 1);
      // A change not sent yet hides what answering showed until it is sent
      // (See the answers after answering, rule 7). Choices, dots, and marks
      // send as they are pressed, so only words, an order, and a sort hold one.
      var afterOnly = sees && !q.reveal, shown = [], held = null, isChanging = false;
      function changed() {
        var c = !!held && L.changing(q, a, held());
        if (c === isChanging) return;
        isChanging = c;
        shown.forEach(function (n) { n.hidden = c; });
      }
      if (kind === 'dot' && window.QuestionView) {
        var most = L.dotCount(q.points);
        pane.appendChild(el('p', 'small', (inPerson() ? 'Tap' : 'Press') + (most > 1 ? ' the slide to place up to ' + most + ' dots. ' + (inPerson() ? 'Tap' : 'Press') + ' again to move the nearest.' : ' the slide to place your dot. ' + (inPerson() ? 'Tap' : 'Press') + ' again to move it.')));
        pane.appendChild(window.QuestionView.dotField({ svg: roomSlide(), mine: a && a.dots, all: sees ? L.results(q, room.summary || {}).dots : [], max: most, onChange: function (d) { send({ t: 'answer', id: q.id, dots: d }); } }).el);
        if (sees) pane.appendChild(el('p', 'small', L.counted(L.results(q, room.summary || {}).total, 'person', 'people') + ' placed dots, with no names.'));
        return;
      } else if (kind === 'mark' && window.QuestionView) {
        var allowed = L.markCount(q.points), shownMarks = sees ? L.results(q, room.summary || {}) : null;
        if (!markDraft || markDraft.id !== q.id) markDraft = { id: q.id, marks: a && a.marks ? a.marks : [] };
        pane.appendChild(el('p', 'small', allowed > 1 ? 'Draw on the slide, up to ' + allowed + ' marks. Another replaces your oldest.' : 'Draw your mark on the slide. Drawing again replaces it.'));
        var mf = window.QuestionView.markField({ svg: roomSlide(), mine: markDraft.marks, all: shownMarks ? shownMarks.marks : [], max: allowed, onChange: function (m) { markDraft = { id: q.id, marks: m }; send({ t: 'answer', id: q.id, marks: m }); } });
        pane.appendChild(mf.el);
        var clear = btn('Clear my marks', 'text-button', function () { markDraft = { id: q.id, marks: [] }; mf.set([], shownMarks ? shownMarks.marks : []); });
        if (!(window.QuestionView.touchy && window.QuestionView.touchy())) pane.appendChild(clear);
        if (shownMarks) pane.appendChild(el('p', 'small', L.counted(shownMarks.total, 'person', 'people') + ' marked, with no names.'));
        return;
      } else if (kind === 'sort' && window.QuestionView && window.QuestionView.sortField) {
        // The sort being made survives the room redrawing as others answer.
        var cardsN = L.sortCards(q).length;
        var sortedAs = JSON.stringify(a && a.sorted || []);
        if (!sortDraft || sortDraft.id !== q.id || sortDraft.sent !== sortedAs) sortDraft = { id: q.id, sent: sortedAs, sorted: JSON.parse(sortedAs) };
        pane.appendChild(el('p', 'small', 'Choose a pile for each card.'));
        held = function () { return { sorted: sortDraft.sorted }; };
        pane.appendChild(window.QuestionView.sortField({ piles: L.sortPiles(q), cards: L.sortCards(q), mine: sortDraft.sorted, layout: 'rows', onChange: function (s) { sortDraft.sorted = s; if (afterOnly) changed(); } }).el);
        var sortLine = el('p', 'small'); sortLine.setAttribute('role', 'status');
        pane.appendChild(sendBar(btn(a ? 'Change my answer' : 'Send my answer', 'outline', function () {
          var s = L.cleanSort(sortDraft.sorted, L.sortSize(q), cardsN);
          if (!s) { sortLine.textContent = 'Put every card in a pile.'; return; }
          sortLine.textContent = '';
          send({ t: 'answer', id: q.id, sorted: s });
        })));
        pane.appendChild(sortLine);
      } else if (kind === 'tie' && window.Ties) {
        // Kept as the room redraws, with the idea already pressed; ties made on this person's stage show here next.
        var tiedAs = JSON.stringify(a && a.tied || []);
        if (!tieDraft || tieDraft.id !== q.id || tieDraft.sent !== tiedAs) tieDraft = { id: q.id, sent: tiedAs, tied: JSON.parse(tiedAs), from: 0 };
        held = function () { return { tied: tieDraft.tied }; };
        pane.appendChild(window.Ties.field({ ideas: q.choices, mine: tieDraft.tied, from: tieDraft.from, onFrom: function (i) { tieDraft.from = i; }, onChange: function (v) { tieDraft.tied = v; tieLine.textContent = ''; if (afterOnly) changed(); } }).el);
        var tieLine = el('p', 'small'); tieLine.setAttribute('role', 'status');
        pane.appendChild(sendBar(btn(a ? 'Change my answer' : 'Send my answer', 'outline', function () {
          var row = L.answerRow(q, { tied: tieDraft.tied });
          tieLine.textContent = row.error || '';
          if (!row.error) send({ t: 'answer', id: q.id, tied: row.value });
        })));
        pane.appendChild(tieLine);
      } else if (kind === 'spend' && window.Stones) {
        // Kept as the room redraws; one sent from this person's stage shows here next.
        var spentAs = JSON.stringify(a && a.spent || []);
        if (!spendDraft || spendDraft.id !== q.id || spendDraft.sent !== spentAs) spendDraft = { id: q.id, sent: spentAs, spent: JSON.parse(spentAs) };
        held = function () { return { spent: spendDraft.spent }; };
        pane.appendChild(window.Stones.field({ places: q.choices, each: L.stoneCount(q.points), mine: spendDraft.spent, onChange: function (v) { spendDraft.spent = v; spendLine.textContent = ''; if (afterOnly) changed(); } }).el);
        var spendLine = el('p', 'small'); spendLine.setAttribute('role', 'status');
        pane.appendChild(sendBar(btn(a ? 'Change my answer' : 'Send my answer', 'outline', function () {
          var row = L.answerRow(q, { spent: spendDraft.spent });
          spendLine.textContent = row.error || '';
          if (!row.error) send({ t: 'answer', id: q.id, spent: row.value });
        })));
        pane.appendChild(spendLine);
      } else if (kind === 'weigh' && window.Heft) {
        // The weighing under way survives the room redrawing as others answer.
        // One sent from this person's own stage is what the panel shows next.
        var sentAs = JSON.stringify(a && a.weighed || []);
        if (!weighDraft || weighDraft.id !== q.id || weighDraft.sent !== sentAs) weighDraft = { id: q.id, sent: sentAs, weighed: JSON.parse(sentAs) };
        pane.appendChild(el('p', 'small', 'Put each reason on a side, and say how heavy it is. Leave off any that do not matter.'));
        held = function () { return { weighed: weighDraft.weighed }; };
        pane.appendChild(window.Heft.field({ sides: L.weighSides(q), reasons: L.weighReasons(q), mine: weighDraft.weighed, onChange: function (v) { weighDraft.weighed = v; if (afterOnly) changed(); } }).el);
        var weighLine = el('p', 'small'); weighLine.setAttribute('role', 'status');
        pane.appendChild(sendBar(btn(a ? 'Change my answer' : 'Send my answer', 'outline', function () {
          var v = L.cleanWeigh(weighDraft.weighed, L.weighReasons(q).length);
          if (!v) { weighLine.textContent = 'Put at least one reason on the balance.'; return; }
          weighLine.textContent = '';
          send({ t: 'answer', id: q.id, weighed: v });
        })));
        pane.appendChild(weighLine);
      } else if (kind === 'rank' && window.QuestionView && window.QuestionView.rankList) {
        // The order being made survives the room redrawing as others answer.
        var n = q.choices.length;
        if (!rankDraft || rankDraft.id !== q.id) rankDraft = { id: q.id, order: a && a.order && a.order.length === n ? a.order.slice() : q.choices.map(function (c, i) { return i + 1; }) };
        var order = rankDraft.order;
        held = function () { return { order: rankDraft.order }; };
        pane.appendChild(window.QuestionView.rankList(q, order.slice(), function (o) { order = o; rankDraft.order = o; if (afterOnly) changed(); }));
        pane.appendChild(sendBar(btn(a ? 'Change my order' : 'Send my order', 'outline', function () { send({ t: 'answer', id: q.id, order: order }); })));
      } else if (kind === 'short' || kind === 'words') {
        // The few words' hint needs its own line: beside the box it squashed it.
        var f = el('form', kind === 'words' ? 'open-add is-stack' : 'open-add'), i = field(kind === 'words' ? 'input' : 'textarea', 'Your answer', a ? a.body : '');
        i.maxLength = kind === 'words' ? 60 : 1000;
        f.appendChild(i);
        if (kind === 'words') f.appendChild(el('p', 'small', 'Shown with everyone’s, with no names, if your leader shows them.'));
        // Outlined until there is a new answer to send, then filled (Controls in the panel, rule 12).
        var sendLabel = a ? 'Change my answer' : 'Send my answer';
        var s = PC.submit(sendLabel, 'outline', { rank: 2 }); f.appendChild(sendBar(s));
        held = function () { return { body: i.value }; };
        i.addEventListener('input', function () {
          if (afterOnly) changed();
          var ready = !!i.value.trim() && i.value !== (a ? a.body : '');
          if (ready !== (s.classList.contains('ctl-primary') || s.classList.contains('ctl-yield'))) PC.relabel(s, sendLabel, { variant: ready ? 'primary' : 'outline' });
        });
        f.addEventListener('submit', function (e) { e.preventDefault(); if (i.value.trim()) { send({ t: 'answer', id: q.id, body: i.value }); i.blur(); } });
        pane.appendChild(f);
      } else {
        var labels = kind === 'scale' ? L.scaleLabels(q) : q.choices, picks = a ? (a.picks || [a.choice]) : [];
        var wrap = el('div', 'open-picks' + (kind === 'multi' ? ' is-multi' : kind === 'scale' ? ' is-scale' : ' is-single'));
        // A scale on the audience's own device is one row of numbers, with its two end words under it.
        var onScale = kind === 'scale' && attendee();
        labels.forEach(function (label, n) {
          var b = btn(onScale ? String(n + 1) : label, 'outline', function () {
            if (kind !== 'multi') return send({ t: 'answer', id: q.id, choice: n + 1 });
            var on = picks.indexOf(n + 1) >= 0;
            send({ t: 'answer', id: q.id, picks: on ? picks.filter(function (x) { return x !== n + 1; }) : picks.concat([n + 1]) });
          });
          b.setAttribute('aria-pressed', String(picks.indexOf(n + 1) >= 0));
          if (onScale) { b.setAttribute('aria-label', label); wrap.style.setProperty('--points', String(labels.length)); }
          wrap.appendChild(b);
        });
        pane.appendChild(wrap);
        if (a && q.open && room.inperson && attendee() && window.QuizView && room.quiz && room.quiz.current && room.quiz.sure && (kind === 'choice' || kind === 'multi')) window.QuizView.sureRow(pane, { id: q.id, level: sureMine && sureMine.id === q.id ? sureMine.level : 0, send: send, btn: btn });
        if (onScale && q.choices && (q.choices[0] || q.choices[1])) {
          var ends = el('p', 'open-scale-ends');
          ends.appendChild(el('span', null, q.choices[0] || '')); ends.appendChild(el('span', null, q.choices[1] || ''));
          pane.appendChild(ends);
        }
      }
      if (sees) {
        var before = pane.childNodes.length;
        bars(pane);
        shown = Array.prototype.slice.call(pane.childNodes, before);
        if (afterOnly) changed();
      }
    }
    function noteList(pane, host) {
      var ul = el('ul', 'open-notes');
      room.notes.slice().sort(function (a, b) { return b.votes.length - a.votes.length; }).forEach(function (n) {
        var li = el('li');
        li.appendChild(el('span', null, n.text));
        var v = btn(n.votes.length ? String(n.votes.length) : 'Vote', 'open-vote', function () { send({ t: 'vote', id: n.id }); });
        v.setAttribute('aria-pressed', String(n.votes.indexOf(you) >= 0));
        v.setAttribute('aria-label', 'Vote for this. ' + n.votes.length + ' so far.');
        li.appendChild(v);
        if (host || n.by === you) li.appendChild(btn('Remove', 'text', function () { send({ t: 'unnote', id: n.id }); }));
        // Questions for everyone (ADDON-DESIGN.md): the host answers one at a
        // time, its words alone on every stage.
        if (host) {
          var up = room.show === 'card' && room.card === n.text;
          if (!up) li.appendChild(btn('Answer now', 'text', function () { send({ t: 'card', body: n.text }); }));
          else {
            li.appendChild(btn('Back to the questions', 'text', function () { send({ t: 'show', show: 'board' }); }));
            li.appendChild(btn('Done', 'text', function () { send({ t: 'unnote', id: n.id }); send({ t: 'show', show: 'board' }); }));
          }
        }
        ul.appendChild(li);
      });
      pane.appendChild(ul);
    }

    // --------------------------------------------------------------
    // Slides: the host's own deck, edited on their own stage, and kept
    // --------------------------------------------------------------

    function latest(r) {
      return fetch(R.commitUrl(r), { cache: 'no-cache', headers: { Accept: 'application/vnd.github+json' } }).then(function (res) {
        if (res.status === 404) throw new Error(W.linkNotFound);
        if (!res.ok) throw new Error(W.linkNoAnswer);
        return res.json();
      }).then(function (c) { return c.sha; });
    }
    // The slides are edited where they are seen: on the host's own stage.
    // Inside Meet the two frames do not share storage, so they talk through
    // Meet's frame messages (RoomLib.frameMessage); two plain tabs share
    // storage, and the storage events below cover them.
    function editing() { return get(EDIT) === o.code; }
    // With no Meet (the room page), the page that holds the stage hands it on (o.toStage).
    function toStage(k, data) { if (o.side && o.side.zoom && o.toStage) o.toStage(k, data); else if (o.side && !o.stageHere) try { Promise.resolve(o.side.notifyMainStage(R.frameMessage(k, data))).catch(function () {}); } catch (e) {} else if (o.toStage) o.toStage(k, data); }
    function fromStage(payload) {
      var f = R.readFrame(payload);
      if (!f) return false;
      if (f.k === 'hello') { toStage('you', { secret: client.secret(), edit: editing() && isHost(), text: talk }); roomToStage(true); }
      if ((f.k === 'deck' || f.k === 'done') && f.text != null) {
        talk = f.text; put(TALK, talk);
        if (f.k === 'done' && editing()) return stopEditing(), true;
        // A last change can arrive after Done.
        if (!editing() && SL.count(SL.withoutNotes(talk)) && deck() !== roomDeck) sendTalk(room && room.show === 'slides');
        drawSlides();
      }
      return true;
    }
    function startEditing() {
      if (!stageUp()) return openStage();
      put(EDIT, o.code); toStage('edit', { on: true, text: talk }); drawSlides(); drawNow();
    }
    function stopEditing() {
      put(EDIT, ''); toStage('edit', { on: false }); talk = get(TALK) || talk;
      if (SL.count(SL.withoutNotes(talk))) sendTalk(room && room.show === 'slides');
      drawSlides(); drawNow();
    }
    window.addEventListener('storage', function (e) {
      if (e.key === TALK && e.newValue != null) { talk = e.newValue; drawSlides(); }
      if (e.key === EDIT && e.oldValue === o.code && e.newValue !== o.code) return stopEditing();
      if (e.key === EDIT) { drawSlides(); drawNow(); }
    });

    var slidesKey = null, slideLine = el('p', 'small');
    slideLine.setAttribute('role', 'status');
    function drawSlides() {
      var pane = paneFor('slides');
      if (!pane || !isHost()) return;
      var text = roomDeck != null ? roomDeck : deck();
      var key = JSON.stringify([text.length, text.slice(0, 200), room.show, room.at, editing(), stageUp(), repo && repo.name]);
      if (key === slidesKey) return;
      var active = document.activeElement;
      if (active && pane.contains(active) && active.tagName === 'INPUT') return;
      slidesKey = key;
      pane.replaceChildren();
      if (editing()) pane.appendChild(editRow());
      else if (!room.inperson) pane.appendChild(btn(stageUp() ? 'Edit on your stage' : 'Open the stage to edit', 'outline', startEditing));
      var pics = [];
      try { pics = window.DeckKit ? window.SlidesLib.render(window.SlidesLib.kit(window.DeckKit), text) : []; } catch (e) { pics = []; }
      var grid = el('ol', 'open-film');
      grid.setAttribute('aria-label', 'Your slides');
      pics.forEach(function (svg, n) {
        var li = el('li');
        var b = el('button', 'open-thumb'); b.type = 'button';
        b.innerHTML = svg;
        // A kinetic slide shows its last step, as it will look once said.
        if (window.KineticKit) window.KineticKit.thumb(b, text, n);
        b.setAttribute('aria-label', 'Show slide ' + (n + 1));
        if (room.show === 'slides' && room.at === n) b.setAttribute('aria-current', 'true');
        // A slide that builds opens on its first point, as Next would arrive at it.
        b.addEventListener('click', function () { var f = stops().filter(function (x) { return x.slide === n; })[0]; send({ t: 'go', at: n, shown: f && f.shown !== Infinity ? f.shown : 0 }); });
        li.appendChild(b);
        li.appendChild(el('span', 'open-thumb-n', String(n + 1)));
        grid.appendChild(li);
      });
      if (pics.length) pane.appendChild(grid);
      pane.appendChild(slideLine);
    }
    // Keep them in your Drive (MyDrive): a file you own in a "Human Shaped
    // sessions" folder, through the Google account you already use in Meet.
    // No GitHub and no account here.
    function firstTalk() { var i = -1; (plan ? plan.parts : []).some(function (p, n) { if (p.kind === 'talk') { i = n; return true; } return false; }); return i; }
    function heldFile() { try { return JSON.parse(get(DRIVE) || 'null'); } catch (e) { return null; } }
    function fileItems() {
      var held = heldFile(), D = window.MyDrive;
      var items = [{ label: 'Run another session', icon: 'folder-open', onClick: function () { picking = true; nowKey = null; drawNow(); } }];
      items.push(held && held.id ? { label: 'Edit the plan', icon: 'pencil-simple', href: '/plan/?file=' + encodeURIComponent(held.id) } : { label: 'Plan a whole session', icon: 'pencil-simple', href: '/plan/' });
      if (D) items.push({ label: 'Save to my Drive', icon: 'cloud-arrow-up', onClick: saveToDrive });
      return items;
    }
    function fileMenu() {
      var held = heldFile(), items = fileItems();
      var m = PC.menu({ label: 'Session file', icon: 'folder-open', title: held && held.name ? 'In your Drive as ' + held.name : 'Kept in this browser only', items: items, cls: 'open-file-menu' });
      m.querySelectorAll('a').forEach(function (x) { x.target = '_blank'; x.rel = 'noopener'; });
      return m;
    }
    function saveToDrive() {
      var D = window.MyDrive, line = slideLine, held = heldFile();
      line.textContent = 'Saving to your Drive…'; nowKey = null; drawNow();
      var title = (room && room.title) || R.titleOf(talk) || 'A session';
      var P = window.SessionPlan, body = plan && P ? P.session(plan.title || title, plan.parts.map(function (p, i) { return p.kind === 'talk' && i === firstTalk() ? Object.assign({}, p, { slides: talk }) : p; })) : D.session(title, talk);
      if (plan) title = body.title;
      D.connect().then(function (token) { return window.SessionMerge.saveOver(D, token, body, held && held.id); })
        .then(function (id) { put(DRIVE, JSON.stringify({ id: id, name: title })); line.textContent = 'Saved in your Drive.'; slidesKey = null; nowKey = null; drawSlides(); drawNow(); }, function (e) { line.textContent = e.message; });
    }
    // --------------------------------------------------------------
    // Tools
    // --------------------------------------------------------------

    var TOOLS = [['question', 'Ask a question', 'chats-circle'], ['board', 'Propose and vote', 'check-circle'], ['site', 'Show a website', 'globe-simple'], ['model', 'Give everyone a model', 'book-open-text'], ['video', 'Show a video', 'play'], ['work', 'Ask for work', 'hand-tap'], ['groups', 'Send to breakouts', 'door-open'], ['draw', 'Draw together', 'pencil-simple-line'], ['workbook', 'Workbook', 'book-open-text'], ['clock', 'Start a timer', 'clock'], ['message', 'Put up instructions', 'megaphone-simple'], ['clear', 'Clear stage', 'eye-slash']];
    function drawTools() {
      var pane = paneFor('kit');
      if (!pane) return;
      pane.replaceChildren();
      // The shared frame shows an open tool only on a pane that names it.
      if (tool) pane.setAttribute('data-tool', tool); else pane.removeAttribute('data-tool');
      if (!tool) {
        if (liveLead()) liveTools(pane);
        var grid = el('div', 'p2-tiles');
        // Grouped as a cohort's Tools are (PartCardLib.groupTools).
        var items = TOOLS.map(function (t) { return { name: t[1], t: t }; });
        window.PartCardLib.groupTools(items).forEach(function (g) {
          grid.appendChild(el('h3', 'p2-tools-head', g.title));
          g.items.forEach(function (x) { tile(x.t); });
        });
        function tile(t) {
          var b = el('button', 'p2-tile'); b.type = 'button';
          b.innerHTML = icon(t[2]);
          b.appendChild(el('span', null, t[1]));
          b.addEventListener('click', function () {
            if (t[0] === 'clear') { send({ t: 'show', show: 'blank' }); return F.show('now'); }
            tool = t[0]; drawTools();
          });
          grid.appendChild(b);
        }
        pane.appendChild(grid);
        return;
      }
      // In one .is-tool box: the shared frame hides anything else on a pane
      // with data-tool (site.css), which left every open tool blank.
      var box = el('div', 'is-tool open-tool');
      pane.appendChild(box);
      var head = el('div', 'open-toolback');
      head.appendChild(btn('All tools', 'icon', function () { tool = null; drawTools(); }, { icon: 'arrow-left' }));
      head.appendChild(el('h2', null, TOOLS.filter(function (t) { return t[0] === tool; })[0][1]));
      box.appendChild(head);
      var line = el('p', 'small'); line.setAttribute('role', 'status');
      ({ workbook: workbookTool, draw: drawTool, groups: groupsTool, work: workTool, question: questionTool, board: boardTool, site: siteTool, model: modelTool, clock: clockTool, message: messageTool, video: videoTool })[tool](box, line);
      box.appendChild(line);
    }
    function done() { tool = null; drawTools(); F.show('now'); }
    // Show a video: any link, played for everyone from the room's one clock
    // (VideoPart; ADDON-DESIGN.md, "Video together").
    function videoTool(pane) {
      if (!window.VideoPart) return;
      var vb = el('div'); pane.appendChild(vb);
      window.VideoPart.panelActions(vb, { part: {}, leading: true, room: function () { return room; }, send: function (t, d) { send(Object.assign({ t: t }, d || {})); } });
    }
    // Everyone gets a box for the address of something they made; the offers
    // come to the host's Now, by name, and the host puts one on the stage.
    // A workbook from the session in hand, or a quick one written here: a
    // question per line, each answered in words.
    function workbookTool(pane, line) {
      var mine = plan ? plan.parts.filter(function (p) { return p.kind === 'workbook'; }) : [];
      if (room && room.workbook && !room.workbook.open) pane.appendChild(btn('Open ' + room.workbook.title + ' again', 'outline', function () { send({ t: 'workbook', open: true }); done(); }, { icon: 'arrow-counter-clockwise' }));
      if (mine.length) {
        var g = el('div', 'p2-group'); g.appendChild(el('h3', 'open-label', 'From this session'));
        mine.forEach(function (p) { g.appendChild(btn(p.title, 'outline', function () { send({ t: 'workbook', title: p.title, blocks: p.blocks }); done(); })); });
        pane.appendChild(g);
      }
      var f = el('form', 'open-add is-stack');
      var t = field('input', 'The workbook’s name'); t.maxLength = 120;
      var qs = field('textarea', 'Questions, one per line'); qs.rows = 4;
      f.appendChild(t); f.appendChild(qs);
      var s = PC.submit('Give everyone this workbook', 'primary'); f.appendChild(s);
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var blocks = qs.value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 30).map(function (x) { return { type: 'free', text: x }; });
        if (!blocks.length) return (line.textContent = 'Write at least one question.');
        send({ t: 'workbook', title: t.value.trim() || 'A workbook', blocks: blocks }); done();
      });
      pane.appendChild(f);
    }
    // One drawing on every stage that anyone in the call adds to.
    function drawTool(pane) {
      pane.appendChild(btn(room && room.show === 'draw' ? 'The drawing is up' : 'Put the drawing up', 'primary', function () { send({ t: 'draw' }); done(); }));
      pane.appendChild(btn('Start a new drawing', 'outline', function () { send({ t: 'draw', clear: true }); done(); }));
    }
    // Breakout rooms are fresh Meet calls (ADDON-DESIGN.md, open rooms rule
    // 11): the press makes one call per room in the host's Google account and
    // everyone here but the host is dealt into them. An older plan's links
    // win; with no pool behind an open room, a failure shows the paste box.
    // A launch's own state lives outside its card (Open rooms, rule 18): the
    // card is drawn again whenever the room changes, and a card drawn again
    // keeps the paste box, its words, what is typed in it, and a wait on
    // Google's chooser (real call, December 4, 2026: the box vanished when
    // clicked into, and the plain button came back where it had been).
    // Only a press asks Google, and never while it is already asking.
    var senders = {};
    function roomsSender(o) {
      var B = window.BreakoutsLib, box = el('div', 'open-add is-stack open-groups-send');
      var st = senders[o.key] || (senders[o.key] = { open: false, text: '', said: '', busy: false, view: null, missed: false });
      var paste = field('textarea', 'A Meet link for each room, one per line'); paste.rows = 3;
      paste.setAttribute('data-keep-focus', 'rooms-paste-' + o.key);
      paste.value = st.text;
      paste.addEventListener('input', function () { st.text = paste.value; });
      var said = el('p', 'small'); said.setAttribute('role', 'status');
      var zhost = el('p', 'small', 'Zoom’s host sends people to breakout rooms. Ask the host to send them, or to make you co-host in Zoom’s participant list.'); zhost.hidden = true;
      if (o.count) box.appendChild(o.count);
      box.appendChild(paste);
      // What the state says, on the card drawn last.
      function paint() {
        var v = st.view;
        if (!v) return;
        zhost.hidden = !(IN_ZOOM && !(window.HSZoom && window.HSZoom.host));
        v.paste.hidden = !st.open; v.said.textContent = st.said; v.go.disabled = st.busy;
        v.retry.hidden = !st.missed || st.busy;
      }
      // While Google asks, the line says so; a sign-in that was closed or
      // timed out says the calls weren't made and offers Try again, with
      // the paste box only as a choice (Open rooms, rule 11a; C1-a).
      function makeCalls(n) {
        st.missed = false; st.said = B ? B.MAKING : 'Making a call for each room…'; st.busy = true; paint();
        var asked = B && window.MyDrive ? B.callsFor(window.MyDrive, n, { asking: function () { st.said = B.ASKING; paint(); }, making: function () { st.said = B.MAKING; paint(); } })
          : Promise.resolve({ calls: true });
        asked.then(function (r) {
          st.busy = false;
          // A launch that went some other way meanwhile is not sent again.
          if (senders[o.key] !== st || (room && room.groups)) return;
          if (r.links) return launch(r.links, true);
          if (r.signin) { st.missed = true; st.said = B.signinWords(r.signin); return paint(); }
          st.open = true; st.said = B ? B.NO_CALLS : 'Paste a Meet link for each room.';
          paint();
        });
      }
      var go = btn('Send to breakouts', 'primary', function () {
        if (st.busy) return;
        var planned = window.SessionPlan.meetLinks(o.links || []), pasted = window.SessionPlan.meetLinks(st.text), n = o.rooms();
        // In Zoom the rooms are Zoom's own; a Meet link or a leader who is not the host never reaches the Meet path.
        if (IN_ZOOM && !(window.HSZoom && window.HSZoom.host)) { st.said = 'Only the Zoom host can send people to Zoom’s breakout rooms.'; return paint(); }
        if (planned.length && !IN_ZOOM) return launch(planned);
        var got = st.open && B && !IN_ZOOM ? B.pastedRooms(pasted, n) : null;
        if (got && got.links) return launch(got.links);
        if (got) { st.said = got.line; return paint(); }
        // In Zoom, Zoom's own rooms (ADDON-DESIGN.md, "In Zoom", rule 10):
        // their codes stand where call links stand; not made by this panel,
        // so no Meet call is ever ended for them.
        if (window.HSZoom && window.HSZoom.host) {
          st.busy = true; st.said = 'Opening Zoom’s breakout rooms…'; paint();
          return window.HSZoom.breakouts(n).then(function (made) {
            st.busy = false;
            if (!made.codes.length) { st.said = 'Zoom made no rooms.'; return paint(); }
            zoomPending = made.ids;
            // No groups formed (no one else's panel in the room): open anyway.
            setTimeout(function () { if (zoomPending === made.ids) { zoomPending = null; window.HSZoom.open().catch(function () {}); } }, 8000);
            launch(made.codes.map(function (c) { return 'https://meet.google.com/' + c; }), false);
          }, function (e) {
            // Zoom makes rooms only while the stage is not shared (measured December 11,
            // 2026: "Api is not supported in collaborateSidecar"): end it, then ask once more.
            if (!st.retried && e && /sidecar|not supported/i.test(String(e.message || '')) && mountSide && mountSide.endActivity) {
              st.retried = true; st.said = 'Zoom makes rooms only when the stage is not shared. Ending it first…'; paint();
              return Promise.resolve(mountSide.endActivity()).then(function () { setTimeout(function () { st.busy = false; go.click(); }, 4000); }, function () { st.busy = false; st.retried = false; st.said = 'Press Stop above to end the shared stage, then send to breakouts again.'; paint(); });
            }
            st.retried = false;
            st.busy = false; st.said = 'Zoom did not make the rooms: ' + ((e && e.message) || 'refused'); paint();
          });
        }
        makeCalls(n);
      });
      var retry = el('div', 'actions');
      retry.appendChild(btn('Try again', 'outline', function () { if (!st.busy) makeCalls(o.rooms()); }));
      retry.appendChild(btn('Paste links instead', 'text', function () {
        st.missed = false; st.open = true; st.said = ''; paint();
        if (st.view) st.view.paste.focus();
      }));
      function launch(links, made) { delete senders[o.key]; st.said = ''; st.view = null; o.sent(links, made === true); }
      if (IN_ZOOM) box.appendChild(zhost);
      box.appendChild(go); box.appendChild(said); box.appendChild(retry);
      st.view = { paste: paste, said: said, go: go, retry: retry };
      paint();
      if (window.MyDrive && window.MyDrive.prepare) window.MyDrive.prepare().catch(function () {});
      return box;
    }
    function hereNow() { return Math.max(0, (room && room.here || 1) - 1); }
    function roomsFor(planned) { var B = window.BreakoutsLib; return B ? B.openRooms(planned, hereNow()) : 2; }
    function groupsLaunch(gp) {
      var box = el('div', 'p2-group open-groups-launch');
      box.appendChild(el('p', 'small', gp.minutes + ' minutes in the rooms, then everyone comes back.'));
      var back = backCheck(), ask = askRow();
      box.appendChild(roomsSender({ key: 'part' + plan.at, links: gp.links, rooms: function () { return roomsFor(gp.rooms); }, sent: function (links, made) {
        // The part's board goes with it, for every room's drawing to start from (Board templates, rule 7).
        send({ t: 'groups', links: links, made: made, minutes: gp.minutes, back: back.input.checked, board: window.SessionPlan.launchBoard(gp), ask: askNow() });
        sendQueued();
      } }));
      // The rarer choices wait under More options, as in a cohort's rooms
      // part (One card, one button).
      var more = PC.disclosure({ title: 'More options', icon: 'sliders-horizontal', cls: 'breakouts-more', open: groupsMoreOpen });
      more.addEventListener('toggle', function () { groupsMoreOpen = more.open; });
      more.appendChild(back.label);
      if (ask) more.appendChild(ask);
      var ls = relaySendBox(true, null);
      if (ls) more.appendChild(ls);
      box.appendChild(more);
      return box;
    }
    // The question open now goes with the rooms (B2), asked of each person or
    // of the room; with none open, the rooms answer in their own words.
    var askBy = 'each', groupsMoreOpen = false;
    function askNow() { return room && room.question && room.question.open ? askBy : null; }
    function askRow() {
      var BR = window.Breakouts;
      if (!askNow() || !BR || !BR.askChoice) return null;
      return BR.askChoice(room.question.prompt, askBy, function (v) { askBy = v; nowKey = null; drawNow(); });
    }
    // Learners can come back early (breakouts rule 11), checked for every launch.
    function backCheck() {
      var c = el('input'); c.type = 'checkbox'; c.checked = true;
      var lab = el('label', 'check open-check'); lab.appendChild(c); lab.appendChild(document.createTextNode(' Learners can come back early'));
      return { input: c, label: lab };
    }
    // The setup (breakouts rule 10): how many rooms, for how long, each room's
    // name and optional prompt, and whether learners can come back early.
    var setupNames = [], setupPrompts = [];
    function numWord(input, word) {
      var w = el('span', 'breakouts-num-word');
      function say() { w.textContent = Number(input.value) === 1 ? word.replace(/s$/, '') : word; }
      say(); input.addEventListener('input', say); input.addEventListener('change', say);
      return w;
    }
    function groupsTool(pane) {
      var bk = room && room.breakout;
      if (bk && R.roomsPhase(bk, Date.now()).phase !== 'ended') { breakoutHost(pane); return; }
      var form = el('div', 'open-groups-setup');
      var n = el('input'); n.type = 'number'; n.min = 1; n.max = 20; n.value = roomsFor(null); n.setAttribute('aria-label', 'Rooms');
      // Each number box keeps its word beside it (One card, one button).
      var count = el('label', 'open-groups-count breakouts-num'); count.appendChild(n); count.appendChild(numWord(n, 'rooms'));
      var m = el('input'); m.type = 'number'; m.min = 1; m.max = 120; m.value = 10; m.setAttribute('aria-label', 'Minutes');
      var mins = el('label', 'open-groups-count breakouts-num'); mins.appendChild(m); mins.appendChild(numWord(m, 'minutes'));
      var back = backCheck(), boxes = el('ol', 'open-room-boxes');
      function drawBoxes() {
        boxes.replaceChildren();
        for (var i = 0; i < roomsFor(n.value); i++) (function (i) {
          var li = el('li');
          var nm = field('input', 'Room ' + (i + 1), setupNames[i] || ''); nm.maxLength = 60;
          nm.addEventListener('input', function () { setupNames[i] = nm.value; });
          var pr = field('input', 'Its prompt, if it has one', setupPrompts[i] || ''); pr.maxLength = 300;
          pr.addEventListener('input', function () { setupPrompts[i] = pr.value; });
          li.appendChild(nm); li.appendChild(pr); boxes.appendChild(li);
        })(i);
      }
      n.addEventListener('change', function () { n.value = roomsFor(n.value); drawBoxes(); }); drawBoxes();
      [count, mins, boxes, back.label, askRow()].forEach(function (x) { if (x) form.appendChild(x); });
      pane.appendChild(roomsSender({ key: 'tool', count: form, rooms: function () { return roomsFor(n.value); }, sent: function (links, made) {
        var c = links.length;
        send({ t: 'groups', links: links, made: made, minutes: Math.max(1, Math.min(120, Number(m.value) || 10)), back: back.input.checked, names: setupNames.slice(0, c), prompts: setupPrompts.slice(0, c), ask: askNow() });
        sendQueued();
        setupPrompts = [];
        done();
      } }));
      var ls = relaySendBox(true, null);
      if (ls) pane.appendChild(ls);
    }
    function workTool(pane) {
      if (room && room.worksOpen) return pane.appendChild(btn('Stop asking', 'outline', function () { send({ t: 'works', open: false }); done(); }));
      pane.appendChild(btn(W.askWorkButton, 'primary', function () { send({ t: 'works', open: true }); done(); }));
    }
    // A model from Ideas at Play on every stage, used one of three ways (ModelPicker, ModelModes).
    // While a model is up its radios show how it is used now; before, the host's last pick.
    var modelUse = null;
    function modelTool(pane) {
      var up = room && room.on && room.show === 'page' && room.page && window.ModelPicker && window.ModelModes && window.ModelPicker.isModel(room.page.url);
      if (window.ModelPicker) window.ModelPicker.mount(pane, { send: send, done: done, use: window.ModelModes ? window.ModelModes.pickerUse(up ? room.page : null, modelUse) : null, chose: function (u) { modelUse = u; } });
    }
    // One choice from a few, as a row of buttons, so every choice is in sight.
    function choose(list, at, fn) {
      var row = el('div', 'open-picks is-row');
      list.forEach(function (x) {
        var b = btn(x[1], 'outline', function () {
          row.querySelectorAll('button').forEach(function (n) { n.setAttribute('aria-pressed', String(n === b)); });
          fn(x[0]);
        });
        b.setAttribute('aria-pressed', String(x[0] === at));
        row.appendChild(b);
      });
      return row;
    }

    function questionTool(pane, line) {
      // One name for each way to answer, the Plan page's and the panel's (LiveLib.QUESTION_KINDS).
      var kinds = ['choice', 'multi', 'scale', 'words', 'short', 'rank', 'dot', 'mark', 'sort', 'weigh', 'spend', 'tie'].map(function (k) { return [k, L.questionKind(k).name]; }), kind = 'choice';
      var prompt = field('textarea', 'Your question'); prompt.rows = 2; prompt.maxLength = 500;
      var choices = field('textarea', 'Choices, one on each line'); choices.rows = 3;
      var low = field('input', 'Low end, optional'), high = field('input', 'High end, optional');
      var ends = el('div', 'open-ends'); ends.appendChild(low); ends.appendChild(high);
      var dots = 1, dotRow = choose([[1, 'One dot'], [2, 'Up to two'], [3, 'Up to three']], dots, function (d) { dots = d; });
      var marks = 1, markRow = choose([[1, 'One mark'], [2, 'Up to two'], [3, 'Up to three']], marks, function (d) { marks = d; });
      var piles = field('textarea', 'Piles, two to four, one on each line'); piles.rows = 3;
      var cards = field('textarea', 'Cards, up to twelve, one on each line'); cards.rows = 4;
      var side1 = field('input', 'One side'), side2 = field('input', 'The other side'), sides = el('div', 'open-ends'); side1.maxLength = side2.maxLength = 60; sides.appendChild(side1); sides.appendChild(side2);
      var reasons = field('textarea', 'Reasons, two to eight, one on each line'); reasons.rows = 4;
      // Place your stones: how many each person gets.
      var eachLab = el('label', 'ctl-field'), each = el('select'); eachLab.append(el('span', 'ctl-field-label', 'Each person gets'), each);
      for (var sn = L.STONES_MIN; sn <= L.STONES_MAX; sn++) { var so = el('option', null, sn + ' stones'); so.value = String(sn); each.appendChild(so); }
      each.value = String(L.STONES);
      // What people already wrote, to use as the reasons, cards, or choices.
      var from = el('div'), ticked = [];
      function wrote(k) {
        var into = k === 'weigh' ? reasons : k === 'sort' ? cards : k === 'choice' || k === 'multi' || k === 'rank' || k === 'spend' || k === 'tie' ? choices : null, src = into ? whatPeopleWrote() : [], most = k === 'sort' ? L.CARDS_MAX : k === 'tie' ? L.IDEAS_MAX : k === 'spend' ? L.PLACES_MAX : 8;
        from.replaceChildren();
        if (!src.some(function (x) { return x.lines.length; }) || !window.PickList) return;
        from.appendChild(window.PickList.gather({ from: src, most: most, picked: ticked, use: 'Use these', fold: true, onUse: function (lines) {
          ticked.length = 0;
          into.value = L.gathered(into.value.split('\n').concat(lines)).slice(0, most).join('\n');
          into.dispatchEvent(new Event('input', { bubbles: true })); into.focus(); wrote(k);
        } }));
      }
      var reveal = el('input'); reveal.type = 'checkbox';
      var lab = el('label', 'check open-check'); lab.appendChild(reveal); lab.appendChild(document.createTextNode(' Show results as answers come in'));
      var after = el('input'); after.type = 'checkbox';
      var afterLab = el('label', 'check open-check'); afterLab.appendChild(after); afterLab.appendChild(document.createTextNode(' Each person sees the answers after answering'));
      function fit(k) {
        kind = k;
        if (qa) qa.update(k);
        choices.hidden = !(k === 'choice' || k === 'multi' || k === 'rank' || k === 'spend' || k === 'tie'); ends.hidden = k !== 'scale'; lab.hidden = k === 'short' || k === 'mark' || k === 'dot';
        dotRow.hidden = k !== 'dot';
        markRow.hidden = k !== 'mark';
        piles.hidden = cards.hidden = k !== 'sort';
        sides.hidden = reasons.hidden = k !== 'weigh';
        eachLab.hidden = k !== 'spend';
        wrote(k);
        afterLab.hidden = k === 'short';
      }
      var qa = window.QuizView && room.inperson ? window.QuizView.askFields({ choices: choices, btn: btn }) : null;
      var g = el('div', 'p2-group');
      g.appendChild(el('h3', 'open-label', 'People answer with'));
      g.appendChild(choose(kinds, kind, fit));
      fit(kind);
      [prompt, g, choices].concat(qa ? [qa.el] : [], [ends, dotRow, markRow, piles, cards, sides, reasons, eachLab, from, lab, afterLab]).forEach(function (n) { pane.appendChild(n); });
      pane.appendChild(btn('Ask everyone', 'primary', function () {
        var q = L.parseQuestion({ kind: kind, prompt: prompt.value, choices: choices.value, points: kind === 'dot' ? dots : kind === 'mark' ? marks : 5, low: low.value, high: high.value, piles: piles.value, cards: cards.value, sides: [side1.value, side2.value], reasons: reasons.value, stones: each.value });
        if (q.error) return (line.textContent = q.error);
        send(Object.assign({ t: 'ask', kind: q.kind, prompt: q.prompt, choices: q.choices, points: q.points, reveal: reveal.checked && q.kind !== 'mark' && q.kind !== 'dot', seeAfter: after.checked && q.kind !== 'short' }, qa ? qa.values() : {}));
        done();
      }));
    }
    // Propose and vote: the host asks for ideas, everyone proposes them, and
    // everyone votes for the ones they would choose. (Not a board: nothing on
    // it is placed or moved.)
    function boardTool(pane, line) {
      var p = field('input', 'What should everyone propose?', room.board || ''); p.maxLength = 500;
      pane.appendChild(p);
      pane.appendChild(btn(room.board && p.value === room.board ? 'Put it back on the stage' : 'Ask for ideas', 'primary', function () {
        if (!p.value.trim()) return (line.textContent = 'Say what everyone should propose first.');
        send({ t: 'board', prompt: p.value }); done();
      }));
      pane.appendChild(btn('Ask for questions', 'outline small', function () { send({ t: 'board', prompt: R.QUESTIONS }); done(); }));
    }
    // Show a website: the host's own sites to choose from, or any link pasted
    // whole. A link is read the way it was meant (RoomLib.siteOf): a GitHub
    // account lists its sites, a repository shows its GitHub Pages site or
    // else its page, and any other address is checked and shown.
    var sites = { owner: null, list: null, error: '' };
    function api(path) {
      return fetch('https://api.github.com/' + path, { headers: { Accept: 'application/vnd.github+json' } }).then(function (res) {
        if (res.status === 404) throw new Error(W.linkNotFound);
        if (!res.ok) throw new Error(W.linkNoAnswer);
        return res.json();
      });
    }
    function githubName() { return get(GH) || person.github || (repo && repo.owner) || ''; }
    function loadSites(owner, then) {
      sites = { owner: owner, list: null, error: '' };
      api('users/' + encodeURIComponent(owner) + '/repos?per_page=100&sort=pushed').then(function (list) {
        sites.list = list.filter(function (x) { return x.has_pages && !x.private; }).map(function (x) {
          return { name: x.name, url: R.pagesUrl({ owner: x.owner.login, repo: x.name, homepage: x.homepage }) };
        });
        put(GH, owner); then();
      }, function (e) { sites.error = e.message; then(); });
    }
    // Whether a page lets itself be shown inside another (the room's /frame
    // check), in words a person can act on.
    function canFrame(href) {
      return fetch(window.MEET_ADDON.rooms + '/frame?url=' + encodeURIComponent(href)).then(function (r) { return r.json(); }).then(function (c) {
        if (c.ok) return { ok: true, url: c.url || href, word: 'ok' };
        return { ok: false, word: A.checkWord(c), text: c.why === 'address' ? 'That address cannot be shown here. Use a page that starts with https://.'
          : c.why === 'refuses' ? 'That page does not allow itself to be shown inside another page. Share your screen to show it instead.'
          : 'That page did not answer. Check the link and try again.' };
      }, function () { return { ok: false, text: 'The check did not answer. Try again in a minute.' }; });
    }
    // Whether a page can be shown inside this one, for a room in person: unknown or slow counts as yes.
    function framed(href) {
      var ask = fetch(window.MEET_ADDON.rooms + '/frame?url=' + encodeURIComponent(href)).then(function (r) { return r.json(); }).then(function (c) {
        return c.ok || c.why === 'address' || A.showRoute(href, A.checkWord(c)).route !== 'tab';
      }, function () { return true; });
      return Promise.race([ask, new Promise(function (y) { setTimeout(function () { y(true); }, 3000); })]);
    }
    function showUrl(href, name, line) {
      line.textContent = 'Checking that it can be shown…';
      return fetch(window.MEET_ADDON.rooms + '/frame?url=' + encodeURIComponent(href)).then(function (r) { return r.json(); }).then(function (c) {
        if (c.ok) { send({ t: 'site', url: c.url || href, name: name }); return done(); }
        if (A.showRoute(href, A.checkWord(c)).route === 'tab' && c.why !== 'address') { send({ t: 'site', url: href, name: name, tab: true }); return done(); }
        line.textContent = c.why === 'address' ? 'That address cannot be shown here.'
          : c.why === 'refuses' ? 'That site does not allow itself to be shown inside another page. Share your screen to show it instead.'
          : 'That site did not answer. Check the link and try again.';
      }, function () { line.textContent = 'The check did not answer. Try again in a minute.'; });
    }
    function showRepo(x, line) {
      line.textContent = 'Looking…';
      api('repos/' + x.owner + '/' + x.repo).then(function (info) {
        if (info.has_pages) return showUrl(R.pagesUrl({ owner: info.owner.login, repo: info.name, homepage: info.homepage }, x.path), info.name, line);
        if (IN_ZOOM) throw new Error(W.linkNoSiteInZoom);
        var file = R.pageFile(x.path);
        return latest(x).then(function (sha) {
          return fetch(R.rawUrl(x, sha, file), { method: 'HEAD' }).then(function (h) {
            if (!h.ok) throw new Error(x.path ? W.linkNoFile(file) : W.linkNoSite);
            newSha = null; send({ t: 'page', owner: x.owner, repo: x.repo, sha: sha, path: file }); done();
          });
        });
      }).catch(function (e) { line.textContent = e.message; });
    }
    function siteTool(pane, line) {
      var f = el('form', 'open-add'), u = field('input', 'Paste the website’s address'); u.inputMode = 'url'; u.autocomplete = 'off';
      var go = PC.submit('Show', 'outline');
      f.appendChild(u); f.appendChild(go);
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var x = R.siteOf(u.value);
        if (!x) return (line.textContent = 'That link could not be read. Paste the whole address.');
        if (x.kind === 'user') return loadSites(x.owner, function () { drawTools(); });
        if (x.kind === 'repo') return showRepo(x, line);
        showUrl(x.url, '', line);
      });
      pane.appendChild(f);
      var g = el('div', 'p2-group');
      var owner = githubName();
      if (owner && sites.owner !== owner && !sites.error) { loadSites(owner, function () { if (tool === 'site') drawTools(); }); }
      if (!owner) return;
      g.appendChild(el('h2', null, owner === person.github ? 'Your sites' : 'Sites by ' + owner));
      if (sites.owner === owner && sites.list) {
        if (!sites.list.length) g.appendChild(el('p', 'small', W.noSites));
        var ul = el('ul', 'open-sites');
        sites.list.forEach(function (x) {
          var li = el('li'), b = el('button', 'open-site'); b.type = 'button';
          b.appendChild(el('span', 'open-site-name', x.name));
          b.appendChild(el('span', 'open-site-url', x.url.replace(/^https:\/\//, '').replace(/\/$/, '')));
          b.addEventListener('click', function () { showUrl(x.url, x.name, line); });
          li.appendChild(b); ul.appendChild(li);
        });
        g.appendChild(ul);
      } else if (!sites.error) {
        g.appendChild(el('p', 'small', 'Looking…'));
      }
      if (sites.error) g.appendChild(el('p', 'small', sites.error));
      pane.appendChild(g);
    }
    function clockTool(pane) {
      var label = field('input', 'What it is for, optional'); label.maxLength = 80;
      pane.appendChild(label);
      var row = el('div', 'open-picks is-row');
      [1, 2, 3, 5, 10].forEach(function (m) {
        row.appendChild(btn(m + ' min', 'outline', function () { send({ t: 'clock', seconds: m * 60, label: label.value }); done(); }));
      });
      pane.appendChild(row);
      if (room && room.clock) {
        var run = el('div', 'open-picks is-row');
        run.appendChild(btn('−30 sec', 'outline small', function () { send({ t: 'clockAdd', seconds: -30 }); }));
        run.appendChild(btn('+30 sec', 'outline small', function () { send({ t: 'clockAdd', seconds: 30 }); }));
        pane.appendChild(run);
      }
    }
    function messageTool(pane, line) {
      var m = field('textarea', 'What everyone should see'); m.rows = 3; m.maxLength = 400;
      pane.appendChild(m);
      pane.appendChild(btn('Put it on the stage', 'primary', function () {
        if (!m.value.trim()) return (line.textContent = 'Write it first.');
        send({ t: 'card', body: m.value }); done();
      }));
    }

    // --------------------------------------------------------------
    // People, Yours, and reactions
    // --------------------------------------------------------------

    function nameField(pane, saved) {
      var f = el('form', 'open-add'), lf = liveLead() ? labeled('input', 'live-your-name', 'Your name', client.name()) : null, i = lf ? lf.input : field('input', 'Your name', client.name()); i.maxLength = 60; i.autocomplete = 'name';
      var s = PC.submit('Save', 'outline');
      f.appendChild(lf ? lf.box : i); f.appendChild(s);
      f.addEventListener('submit', function (e) { e.preventDefault(); client.setName(i.value); s.textContent = 'Saved'; i.blur(); if (saved) saved(); });
      // In Zoom nothing needs a Save button: the name keeps itself a moment after it is typed (audit L11).
      if (IN_ZOOM && !saved) {
        s.hidden = true;
        var nameTimer = null;
        i.addEventListener('input', function () { clearTimeout(nameTimer); nameTimer = setTimeout(function () { if (i.value.trim()) client.setName(i.value); }, 700); });
        i.addEventListener('blur', function () { clearTimeout(nameTimer); if (i.value.trim() && i.value !== client.name()) client.setName(i.value); });
      }
      pane.appendChild(f);
      return i;
    }
    // A guest's name is a box until it is set, then the name with Change
    // (ADDON-DESIGN.md, December 4, 2026; AddonLib.nameAsk, as in a cohort's panel).
    var nameOpen = false;
    function drawYoursName() {
      var typing = yoursName.querySelector('input');
      if (typing && document.activeElement === typing) return;
      yoursName.replaceChildren();
      var ask = A.nameAsk({ name: client.name(), begun: true, opened: nameOpen, changeHere: true, group: 'room' });
      if (ask.kind === 'form') { nameField(yoursName, function () { nameOpen = false; drawYoursName(); }); return; }
      var p = el('p', 'small p2-name-line');
      if (ask.kind === 'line') { p.appendChild(el('strong', null, ask.text)); p.appendChild(document.createTextNode(' ')); }
      else p.appendChild(document.createTextNode(ask.text + ' '));
      p.appendChild(btn(ask.button, 'text', function () { nameOpen = true; drawYoursName(); var i = yoursName.querySelector('input'); if (i) i.focus(); }));
      yoursName.appendChild(p);
    }
    function drawPeople() {
      var pane = paneFor('people');
      if (!pane || !room) return;
      var active = document.activeElement;
      if (active && pane.contains(active) && active.tagName === 'INPUT') return;
      pane.replaceChildren();
      var me = el('div', 'p2-group');
      me.appendChild(el('h2', null, 'Your name'));
      nameField(me);
      pane.appendChild(me);
      // In Zoom, bringing people in (ADDON-DESIGN.md, "In Zoom", rules 5 and
      // 9): the host sends Zoom's own invitation; anyone can copy the link a
      // browser guest opens, since Zoom's browser has no apps.
      var ZR = IN_ZOOM && window.HSZoomRoom;
      if (ZR) {
        var bring = el('div', 'p2-group');
        bring.appendChild(el('h2', null, 'Bring people in'));
        var acts = el('div', 'actions');
        if (ZR.isHost()) {
          var inv = btn('Invite everyone in Zoom', 'outline small', function () {
            inv.disabled = true;
            ZR.invite().then(function () { say('Zoom sent the invitation.'); }, function (e) { say('Zoom did not send it: ' + ((e && e.message) || 'refused')); }).then(function () { inv.disabled = false; });
          });
          acts.appendChild(inv);
        }
        if (acts.childNodes.length) { bring.appendChild(acts); pane.appendChild(bring); }
      }
      var inRoom = el('div', 'p2-group');
      inRoom.appendChild(el('h2', null, 'In the room'));
      var ul = el('ul', 'open-people');
      room.people.forEach(function (p) {
        var li = el('li');
        li.appendChild(el('span', null, (p.name || 'Guest') + (p.id === you ? ' (you)' : '')));
        var at = places.filter(function (x) { return x.id === p.id; })[0];
        if (at && window.PanelControls.placePieces) li.appendChild(window.PanelControls.placePieces(A.placeLine({ open: true, at: at.at, roomName: at.room, showing: at.showing })));
        if (p.id !== you) li.appendChild(btn(W.makeLeader, 'text', function () {
          send({ t: 'hand', to: p.id, name: p.name });
          if (IN_ZOOM) say('Zoom’s host must also be the one who sends people to breakout rooms. Make ' + (p.name || 'them') + ' co-host in Zoom’s participant list.');
        }));
        ul.appendChild(li);
      });
      inRoom.appendChild(ul);
      pane.appendChild(inRoom);
      if (liveLead() && quizLead && quizLead.settings && quizLead.settings.nicknames && window.QuizView && window.QuizView.nickList) {
        var nk = el('div', 'p2-group'); nk.appendChild(el('h2', null, 'Nicknames'));
        window.QuizView.nickList(nk, { quiz: quizLead, send: send, btn: btn });
        pane.appendChild(nk);
      }
      var g = el('div', 'p2-group');
      g.appendChild(el('h2', null, W.withoutAddon));
      // In Zoom this page is served from the Zoom host's own address; a guest
      // opens humanshaped.org's, which names Zoom (ADDON-DESIGN.md, "In Zoom", rule 5).
      var url = IN_ZOOM ? 'https://humanshaped.org/room/?' + o.code + '&from=zoom' : R.link(location.origin, o.code);
      if (!IN_ZOOM) g.appendChild(el('p', 'small open-link', url));
      var copy = btn('Copy the link', 'outline', function () {
        if (IN_ZOOM && window.HSZoomRoom) return window.HSZoomRoom.copyLink(copy);
        Promise.resolve(navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { window.UI.copied(copy); }, function () { window.UI.copied(copy, 'Select the link above to copy it.', 'problem'); });
      });
      g.appendChild(copy);
      pane.appendChild(g);
      var end = el('div', 'p2-group open-end');
      pane.appendChild(end);
      var wb = room && room.workbook;
      if (wb && room.wbCount && !(rk && rk.keeper.on()) && !(wbSaved && wbSaved.id === wb.id)) {
        end.appendChild(el('p', 'small', L.counted(room.wbCount, 'person’s', 'people’s') + ' answers to ' + wb.title + ' are not saved. Ending erases them.'));
        end.appendChild(btn('Save everyone’s answers to my Drive', 'outline', function () { say('Collecting the answers…'); send({ t: 'wbCollect' }); }));
      }
      var kept = keepsRecord();
      if (confirmEnd) end.appendChild(el('p', 'small', kept ? W.endKeepLine : W.endEraseLine));
      end.appendChild(btn(confirmEnd ? (kept ? W.endKeep : W.endErase) : 'End the session', 'outline', function () {
        if (!confirmEnd) { confirmEnd = true; return drawPeople(); }
        confirmEnd = false; send({ t: 'end' });
      }));
      pane.appendChild(links());
    }
    var yoursName = null;
    function buildYours() {
      var pane = paneFor('yours');
      yoursName = el('div'); pane.appendChild(yoursName); drawYoursName();
      // No promotion while someone is here to learn (Ben, December 11, 2026:
      // "not a good look"): Run your own lives on the end card only.
      pane.appendChild(links());
    }
    function buildReactions() {
      var bar = el('div', 'open-reacts');
      RX.REACTIONS.forEach(function (r) {
        var b = btn(r.emoji, 'react-btn', function () { react(r.id); });
        b.setAttribute('aria-label', r.label); b.title = r.label;
        bar.appendChild(b);
      });
      var st = el('div', 'open-stances');
      RX.STANCES.forEach(function (s) { st.appendChild(btn(s.label, 'outline', function () { send({ t: 'stance', stance: s.id }); })); });
      // In Zoom's narrow sidebar eleven controls were a permanent 100 px; they are one React row that opens the rest (audit S3).
      if (IN_ZOOM) {
        var fold = el('details', 'open-react-fold');
        fold.appendChild(el('summary', null, 'React'));
        fold.appendChild(bar); fold.appendChild(st);
        F.low.appendChild(fold);
        return;
      }
      F.low.appendChild(bar); F.low.appendChild(st);
    }
    document.addEventListener('keydown', function (e) {
      if (frameRole !== 'guest') return;
      var k = RX.keyFor(e);
      if (attendee() && !(room && room.reactsOpen)) return;
      if (k && k.reaction) react(k.reaction);
      if (k && k.stance) send({ t: 'stance', stance: k.stance });
    });

    // A repository's new commit is noticed, and the host decides when it shows.
    // A question GitHub can answer "nothing new" to costs none of its allowance.
    function watch() {
      var on = isHost() && room.show === 'page' && room.page && room.page.owner;
      if (!on || watching) return;
      watching = true;
      (function look() {
        setTimeout(function () {
          if (!(isHost() && room.show === 'page' && room.page && room.page.owner)) { watching = false; return; }
          latest(room.page).then(function (sha) { newSha = sha !== room.page.sha ? sha : null; drawNow(); }, function () {}).then(look);
        }, 20000);
      })();
    }

    return {
      frame: fromStage,
      cohorts: function (l) {
        leads = l || [];
        if (frameRole === 'lobby') { var typed = lobby && lobby.input.value; build('lobby'); if (typed != null) lobby.input.value = typed; }
      },
      person: function (p) {
        person = p;
        if (p.name && !client.name()) client.setName(p.name);
        frameRole = null; draw();
      }
    };
  }
  window.OpenRoom = { mount: mount, keep: keep };
})();
