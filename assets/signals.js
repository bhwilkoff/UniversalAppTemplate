// Live signals on a page (migration 20261003140000): the banner that says
// where everyone should be, the card, who is on stage, the "recording
// now" and "measuring my talk" notices, the teacher's saved talk share
// (migration 20261003190000), and, for a teacher, the controls that send
// them. Used by
// /live/ and /card/; the Meet add-on can mount the same view. The logic
// (which signal shows, the clock, the order of rooms) is SignalsLib's.
//
// Live updates: Supabase Realtime nudges the page when a signal in this
// cohort changes, and the page reads the session's signals again through
// the cohort's read rule. If Realtime cannot connect, it reads them every
// fifteen seconds instead.
//
// Copy by Claude, awaiting Ben's review.
(function (root) {
  var K = root.SignalsLib;
  if (!K) return;

  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  // Controls come from PanelControls (ADDON-DESIGN.md, "Controls in the panel").
  var PC = window.PanelControls;
  function button(label, v, fn, extra) { return PC.b(label, v, fn, extra); }
  function link(label, v, href, extra) { return PC.link(label, href, v, extra); }
  function safe(u) { return /^https:\/\//.test(u || '') ? u : null; }
  function reduced() { return !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  // A clock that updates every second is not read aloud each time.
  function clockSpan(c) { var s = el('span', 'signal-clock', c ? c.text : ''); s.setAttribute('aria-live', 'off'); s.setAttribute('role', 'timer'); return s; }
  function clockFor(endsAt, now, coarse, prefix) {
    var c = K.countdown(endsAt, now, coarse);
    var s = clockSpan(c);
    if (c) { s.setAttribute('data-ends', endsAt); if (prefix) { s.setAttribute('data-prefix', prefix); s.textContent = prefix + c.text; } }
    return s;
  }
  // Every clock in a box, moved on without drawing it again.
  function tick(box, now, coarse) {
    if (!box) return;
    box.querySelectorAll('[data-ends]').forEach(function (s) {
      var c = K.countdown(s.getAttribute('data-ends'), now, coarse);
      if (c) s.textContent = s.hasAttribute('data-bare') ? K.clock(c.left) : (s.getAttribute('data-prefix') || '') + c.text;
    });
  }
  // The way back to the main call, through /back/, which asks the room's tab
  // to move to the main call so the person is in one call; Meet refuses, and
  // then it opens the call in a new tab (C2, measured December 9, 2026). The
  // opener must stay, so no noopener.
  function wayBackLink(url, primary) {
    // In Zoom, Zoom brings people back; Leave room is its own control.
    if (root.HSZoomSide && root.HSZoomSide.active) { var z = el('div', 'actions'); z.appendChild(el('p', 'small', 'Choose Leave room in Zoom to come back now.')); return z; }
    var back = primary ? link('Back to the main call', 'primary', url, { rank: 3 }) : link('Back to the main call', 'outline', url);
    var code = (/meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})/.exec(url) || [])[1];
    if (code) back.addEventListener('click', function (e) { if (root.open('/back/?to=' + code, 'hs-back')) e.preventDefault(); });
    var way = el('div', 'actions');
    way.appendChild(back);
    return way;
  }
  // "Back to the main call in 0:30. This room's call ends then." (The rooms,
  // rule 16). The time ticks with the card's clock, and the second sentence
  // is there only when it is true.
  function countdownLine(endsAt, left, endsCall) {
    var BL = root.BreakoutsLib, p = el('p', 'signal-countdown');
    var time = BL ? BL.countdownTime(left) : K.clock(left);
    var words = BL ? BL.countdownWords(left, endsCall) : 'Back to the main call in ' + time + '.';
    var at = words.indexOf(time), span = el('span', 'signal-clock', time);
    span.setAttribute('data-ends', endsAt); span.setAttribute('data-bare', '');
    p.appendChild(document.createTextNode(words.slice(0, at)));
    p.appendChild(span);
    p.appendChild(document.createTextNode(words.slice(at + time.length)));
    return p;
  }

  // A breakout room's card, in the room's own call (ADDON-DESIGN.md,
  // breakouts rules 10 to 12, and Open rooms): its name, its prompt, its
  // clock with the two-minute and thirty-second words, the leader's notes,
  // what the panel adds (recording, help, what the room shows), and the way
  // back. A cohort's panel and an open room's panel both draw it here.
  // v: { name, prompt, endsAt (ISO), notes: [{ label, body }], extra: [node],
  // wayBack: url or null, mainUrl: the main call, endsCall: the app ends
  // this room's call at zero }
  function roomCard(box, v) {
    var now = Date.now(), coarse = reduced(), c = v.endsAt ? K.countdown(v.endsAt, now, coarse) : null;
    // The thirty seconds before the call back (The rooms, rule 16): the
    // countdown's words, and the way back as the card's one filled button,
    // whether or not learners could come back early.
    var soon = !!(c && !c.done && c.left <= 30 && v.mainUrl);
    if (v.name) box.appendChild(el('p', 'p2-label', 'Your room'));
    box.appendChild(el('p', 'signal-title', v.name || 'You are in your room'));
    if (v.prompt) box.appendChild(el('p', 'signal-prompt', v.prompt));
    if (v.endsAt) box.appendChild(el('p', 'signal-time')).appendChild(clockFor(v.endsAt, now, coarse, ''));
    if (soon) { box.appendChild(countdownLine(v.endsAt, c.left, !!v.endsCall)); box.appendChild(wayBackLink(v.mainUrl, true)); }
    else if (c && c.left <= 30) box.appendChild(el('p', null, 'Finish your sentence: everyone goes back to the main call when the clock reaches zero.'));
    else if (c && c.warn) box.appendChild(el('p', null, 'Two minutes left: finish the thought you are on, and save what your room made.'));
    (v.notes || []).forEach(function (note) {
      var n = el('div', 'signal-note');
      n.appendChild(el('p', 'p2-label', note.label));
      n.appendChild(el('p', null, note.body));
      box.appendChild(n);
    });
    // The leader's latest message as a card, and the rest of the thread
    // folded under Earlier messages (B4). v.messages: RoomPostsLib.roomMessages.
    if (v.messages && v.messages.latest) box.appendChild(messageCard(v.messages.latest, 'div', 'signal-note room-message'));
    if (v.messages && v.messages.earlier.length) {
      var fold = PC.disclosure({ title: 'Earlier messages', icon: 'chat-circle-text', cls: 'room-messages-earlier' });
      var ul = el('ul', 'room-messages');
      v.messages.earlier.forEach(function (m) { ul.appendChild(messageCard(m, 'li', 'room-message')); });
      fold.appendChild(ul); box.appendChild(fold);
    }
    (v.extra || []).forEach(function (x) { if (x) box.appendChild(x); });
    if (v.say) box.appendChild(sayForm(v.say, v.sayFull));
    if (v.wayBack && !soon) box.appendChild(wayBackLink(v.wayBack, false));
  }
  // A message in the room: its icon, who it is from and when, and its words.
  function messageCard(m, tag, cls) {
    var RP = root.RoomPostsLib, n = el(tag, cls);
    var head = el('p', 'p2-label room-message-head');
    head.appendChild(PC.icon(m.icon || 'paper-plane-right'));
    head.appendChild(el('span', null, m.from));
    if (RP && m.at) head.appendChild(el('time', 'small', RP.clock(m.at)));
    n.appendChild(head);
    n.appendChild(el('p', 'room-message-body', m.body));
    return n;
  }
  // Message your leader (B4): up to 200 characters, as many as the room wants.
  // send(body) -> Promise<error or null>.
  function sayForm(send, full) {
    var f = el('form', 'cohort-form room-say');
    var lab = el('label', null, 'Message your leader');
    var inp = el('input'); inp.type = 'text'; inp.maxLength = 200; inp.disabled = !!full;
    lab.appendChild(inp); f.appendChild(lab);
    var acts = el('div', 'actions'), said = el('span', 'ui-inline-status'); said.setAttribute('role', 'status');
    var go = PC.submit('Send', 'icon room-say-go', { icon: 'paper-plane-right', aria: 'Send to your leader' });
    go.disabled = !!full;
    acts.appendChild(go); acts.appendChild(said); f.appendChild(acts);
    if (full) said.textContent = 'Your room has sent 50 messages, the most a room keeps.';
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var RP = root.RoomPostsLib, m = RP ? RP.message(inp.value) : { body: String(inp.value || '').trim() };
      if (m.error) { said.textContent = m.error; return; }
      go.disabled = true; said.textContent = 'Sending…';
      Promise.resolve(send(m.body)).then(function (err) {
        go.disabled = false;
        said.textContent = err ? 'Not sent: ' + err : 'Sent.';
        if (!err) inp.value = '';
      });
    });
    return f;
  }
  // Everyone called back: the time is up, or the leader called. v: { because:
  // 'time' | 'called', mainUrl, inRoom }
  function backCard(box, v) {
    box.appendChild(el('p', 'signal-title', 'Come back to the main call'));
    box.appendChild(el('p', null, v.because === 'time' ? 'The time in the rooms is up.' : 'Your leader is calling everyone back.'));
    var acts = el('div', 'actions');
    // Where to be outranks every other filled button (Controls in the panel, rule 12).
    if (v.mainUrl && !(root.HSZoomSide && root.HSZoomSide.active)) acts.appendChild(link('Back to the main call', 'primary', v.mainUrl, { rank: 3 }));
    // In Zoom, Zoom closes its rooms and brings everyone back itself
    // (ADDON-DESIGN.md, "In Zoom", rule 10); a person can also leave early.
    else if (/[?&](in|from)=zoom(&|$)/.test(location.search)) acts.appendChild(el('p', 'small', window.HSZoomMobile ? 'Zoom brings everyone back when the rooms close, and closes this; reopen Human Shaped Dev there.' : 'Zoom brings everyone back when the rooms close, or choose Leave room in Zoom.'));
    else acts.appendChild(el('p', 'small', 'Go back to the session’s own Meet call.'));
    box.appendChild(acts);
    if (v.inRoom && !/[?&](in|from)=zoom(&|$)/.test(location.search)) box.appendChild(el('p', 'small', 'Then leave this room.'));
  }

  // opts: db, cohort, session, meId, teaching, groups, nameOf(id),
  // people [{ id, name }] (for choosing the stage), roomMinutes, and
  // mounts { recording, where, card, stage, controls, screen } (any may be
  // left out; /card/ uses only screen).
  function start(opts) {
    var db = opts.db, m = opts.mounts || {};
    var rows = [], saved = [], note = null, seen = null, roomRec = { recs: [], declined: [] }, st = K.state([], Date.now()), sig = '', tickTimer = null, channel = null, poller = null, nudgeTimer = null;
    var mainUrl = safe(opts.session.meet_url);
    // /live/ and the add-on's panel each leave an empty body for the
    // controls, and both fill it from the same markup (SignalsLib.controlsHtml).
    var body = m.controls && m.controls.querySelector('[data-sig-controls-body]');
    if (body && !body.firstElementChild) {
      var t = document.createElement('template');
      t.innerHTML = K.controlsHtml();
      body.appendChild(t.content);
    }
    var C = m.controls ? controls() : null;

    function refresh() {
      var reads = [db.from('live_signals').select('*').eq('session_id', opts.session.id).order('created_at'),
        // On its own: before the table exists, this fails quietly.
        db.from('session_notes').select('teacher_talk_share, saved_at').eq('session_id', opts.session.id).maybeSingle()];
      if (C) reads.push(db.from('card_presets').select('*').order('created_at'));
      // Inside a breakout room, where its recording stands (breakouts rule 14).
      var here = opts.roomGroup ? opts.roomGroup() : null;
      // And whether a leader is on the way to a call for help (rule 17).
      var roomReads = here ? Promise.all([
        db.from('room_recordings').select('id, group_id, created_by, started_at, stopped_at').eq('group_id', here.id),
        db.from('room_recording_declines').select('group_id').eq('group_id', here.id),
        opts.teaching ? Promise.resolve({ data: [] }) : db.from('live_requests').select('id, user_id, going_by').eq('session_id', opts.session.id).eq('kind', 'help').eq('state', 'waiting').eq('body', String(here.name || 'A room').slice(0, 200)),
        // The room's thread (B4): what it sent its leaders, and their replies.
        db.from('room_posts').select('id, kind, user_id, body, created_at').eq('group_id', here.id).in('kind', ['say', 'reply']).order('created_at'),
        // The room's Ask for more time, while it waits (The rooms, rule 16).
        opts.teaching ? Promise.resolve({ data: [] }) : db.from('live_requests').select('id, user_id').eq('session_id', opts.session.id).eq('kind', 'time').eq('state', 'waiting').eq('body', String(here.name || 'A room').slice(0, 200))
      ]).then(function (r) { return { recs: r[0].error ? [] : r[0].data || [], declined: r[1].error ? [] : r[1].data || [], help: r[2].error ? [] : r[2].data || [], thread: r[3].error ? [] : r[3].data || [], time: r[4].error ? [] : r[4].data || [] }; }, function () { return { recs: [], declined: [], help: [], thread: [], time: [] }; })
        : Promise.resolve({ recs: [], declined: [], help: [], thread: [], time: [] });
      return Promise.all([Promise.all(reads), roomReads]).then(function (both) {
        var res = both[0];
        if (res[0].error) return;
        var before = seen;
        rows = res[0].data || [];
        note = res[1].error ? undefined : res[1].data;
        if (res[2] && !res[2].error) saved = res[2].data || [];
        roomRec = both[1];
        if (timeAsked && !(roomRec.time || []).some(function (x) { return x.id === timeAsked.id; })) timeAsked = null;
        seen =JSON.stringify([rows, saved, note, roomRec]);
        // Redraw in full only when something changed, so a nudge that
        // changed nothing never moves anyone's focus.
        draw(seen !== before);
      });
    }

    // ------------------------------------------------------------------
    // Everyone's view
    // ------------------------------------------------------------------

    // Drawn again in full only when what shows changes; in between, the
    // clocks alone are updated, so nothing jumps and no button loses focus.
    function draw(force) {
      var now = Date.now(), coarse = reduced();
      st = K.state(rows, now);
      var w = K.where(st, now, coarse), sc = K.screen(st, now, coarse);
      var next = [w && w.kind, w && w.because, w && w.warn, w && w.signal.id, st.card && st.card.id, st.note && st.note.id, Object.keys(st.roomNotes || {}).map(function (k) { return st.roomNotes[k].id; }).join(','), asked && asked.id, st.stage && st.stage.id,
        st.recording && st.recording.id, st.talk && st.talk.id, note && note.teacher_talk_share, sc && sc.kind, sc && sc.clock && sc.clock.done, coarse, roomRecSig(), roomSig(now)].join('|');
      if (force || next !== sig) {
        sig = next;
        if (m.recording) drawRecording();
        if (m.where) drawWhere(w);
        if (m.card) drawCard(st.card, now, coarse);
        if (m.stage) drawStage(st.stage);
        if (m.screen) drawScreen(sc);
        if (C) C.sync();
        if (opts.onChange) { try { opts.onChange(st); } catch (e) {} }
      } else {
        updateClocks(now, coarse);
      }
      clearTimeout(tickTimer);
      var rc = roomClock(now);
      tickTimer = setTimeout(function () { draw(false); }, rc && rc.own && rc.running ? 1000 : K.nextTick(st, now, coarse));
    }
    // This room's clock, in a room's own call (The rooms, rule 16): a room
    // its leader gave more time keeps its own end. null outside a room.
    function roomClock(now) {
      var here = opts.inRoom && opts.inRoom() && opts.roomGroup ? opts.roomGroup() : null, BL = root.BreakoutsLib;
      if (!here || !BL) return null;
      return BL.roomClock(st.rooms ? st.rooms.ends_at : null, !!st.together, here.ends_at, now);
    }
    // Changes when the room card must be drawn again: its own clock starts
    // or runs out, the last thirty seconds begin, or a time request changes.
    function roomSig(now) {
      var rc = roomClock(now), here = rc && opts.roomGroup();
      if (!rc) return '';
      return [rc.own, rc.running, rc.ends, rc.left != null && rc.left <= 30, rc.left != null && rc.left <= 120, here.app_made, (roomRec.time || []).map(function (x) { return x.id; }).join(','), timeAsked && timeAsked.id].join(',');
    }

    function updateClocks(now, coarse) {
      [m.where, m.card, m.screen, m.controls].forEach(function (box) { tick(box, now, coarse); });
    }

    function drawRecording() {
      m.recording.replaceChildren();
      var share = note ? K.shareText(note.teacher_talk_share, opts.teaching) : '';
      m.recording.hidden = !st.recording && !st.talk && !share;
      if (st.recording) m.recording.appendChild(el('p', null, opts.teaching
        ? 'You are recording now, and everyone in the cohort sees this line until you say it has stopped.'
        : 'Your leader is recording this session for your cohort.'));
      if (st.talk) m.recording.appendChild(el('p', null, opts.teaching
        ? 'You are counting how much you talk, and everyone in the cohort sees this line until you say it has stopped.'
        : 'Your leader is counting their own talk time. No one’s words are kept.'));
      if (share) m.recording.appendChild(el('p', 'small', share));
    }

    // A room asks its leader to come (Meet's own "Ask for help"): one
    // request per room at a time, and the leader's room list says which.
    var asked = null;
    function helpControl() {
      var wrap = el('div', 'actions signal-help');
      var group = opts.roomGroup ? opts.roomGroup() : null;
      if (!group) return wrap;
      // The room's call, whoever in it asked; only the one who asked takes it back.
      var who0 = opts.memberId ? opts.memberId() : opts.meId;
      var open = (roomRec.help || [])[0] || null;
      var mine = asked && asked.groupId === group.id ? (roomRec.help || []).filter(function (x) { return x.id === asked.id; })[0] || { id: asked.id, user_id: who0 } : null;
      var call = mine || open;
      if (call) {
        var BL = window.BreakoutsLib, gw = BL ? BL.goingWords(BL.going(call, opts.meId), opts.nameOf, true) : null;
        wrap.appendChild(el('p', 'small' + (gw ? ' signal-going' : ''), gw ? gw + '.' : 'Your leader has been asked to come to your room.'));
        if (call.user_id === who0) wrap.appendChild(button('Take it back', 'text small', function () {
          db.from('live_requests').delete().eq('id', call.id).then(function () { asked = null; refresh(); });
        }));
        return wrap;
      }
      wrap.appendChild(button('Ask your leader to come', 'tonal', function () {
        var who = opts.memberId ? opts.memberId() : opts.meId;
        db.from('live_requests').insert({ cohort_id: opts.cohort.id, session_id: opts.session.id, user_id: who, kind: 'help', body: String(group.name || 'A room').slice(0, 200) })
          .select('id').single().then(function (r) { if (!r.error) { asked = { id: r.data.id, groupId: group.id }; draw(true); } });
      }));
      return wrap;
    }
    // Ask for more time (The rooms, rule 16): a request to the leader, offered
    // in the room's last two minutes. A leader who answers with Add 5 minutes
    // gives this room its own clock, and its call is not ended at this call back.
    var timeAsked = null;
    function timeControl(rc) {
      var group = opts.roomGroup ? opts.roomGroup() : null;
      if (!group || opts.teaching || !rc || !rc.running || rc.left == null || rc.left > 120) return null;
      var wrap = el('div', 'actions signal-more-time');
      var who0 = opts.memberId ? opts.memberId() : opts.meId;
      var waiting = (roomRec.time || [])[0] || (timeAsked && timeAsked.groupId === group.id ? { id: timeAsked.id, user_id: who0 } : null);
      if (waiting) {
        wrap.appendChild(el('p', 'small', 'Your leader has been asked for more time.'));
        if (waiting.user_id === who0) wrap.appendChild(button('Take it back', 'text small', function () {
          db.from('live_requests').delete().eq('id', waiting.id).then(function () { timeAsked = null; refresh(); });
        }));
        return wrap;
      }
      wrap.appendChild(button('Ask for more time', 'tonal', function () {
        db.from('live_requests').insert({ cohort_id: opts.cohort.id, session_id: opts.session.id, user_id: who0, kind: 'time', body: String(group.name || 'A room').slice(0, 200) })
          .select('id').single().then(function (r) { if (!r.error) { timeAsked = { id: r.data.id, groupId: group.id }; refresh(); } });
      }));
      return wrap;
    }
    // A breakout room's recording (ADDON-DESIGN.md, breakouts rule 14; Ben,
    // December 4, 2026): when the leader asked at launch, everyone in the room
    // sees Not this time, and anyone on a computer sees Record this room, until
    // it starts; then every panel in the room names who is recording. A phone
    // cannot record a Meet tab, so it only offers Not this time.
    var roomRecWin = null;
    function roomRecState() { return K.roomRecording(opts.roomGroup ? opts.roomGroup() : null, roomRec.recs, roomRec.declined); }
    function roomRecSig() { var rs = roomRecState(); return rs.kind + ':' + (rs.by || '') + ':' + (rs.id || ''); }
    function canCapture() {
      var coarse = !!(root.matchMedia && root.matchMedia('(pointer: coarse)').matches);
      return window.RecordLib ? window.RecordLib.canCapture(!!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia), coarse) : false;
    }
    function roomRecordControl(group) {
      var rs = roomRecState(), wrap = el('div', 'signal-room-record');
      if (rs.kind === 'off') return wrap;
      var said = el('p', 'small'); said.setAttribute('role', 'status');
      function record() {
        var url = window.RecordLib.recordUrl(location.origin, opts.cohort.slug, opts.session.number, group.id);
        roomRecWin = window.open(url, 'hs-record-room', 'popup,width=480,height=760');
        said.textContent = roomRecWin ? 'The recorder is open in its own window. Read its notice aloud before you start.' : 'Your browser blocked the recorder’s window.';
      }
      if (rs.kind === 'recording') {
        wrap.appendChild(el('p', 'signal-room-record-line', K.roomRecordingLine(rs, opts.nameOf, opts.meId)));
        return wrap;
      }
      if (rs.kind === 'declined') { wrap.appendChild(el('p', 'small', 'Not recorded: someone in this room chose Not this time.')); return wrap; }
      var acts = el('div', 'actions');
      if (rs.kind === 'recorded') {
        wrap.appendChild(el('p', 'small', 'Recorded by ' + (rs.by === opts.meId ? 'you' : rs.by ? opts.nameOf(rs.by) : 'someone in this room') + ', for your leaders and this room.'));
        if (canCapture()) acts.appendChild(button('Record again', 'outline small', record));
      } else {
        wrap.appendChild(el('p', null, 'Your leader has asked for this room to be recorded, for your leaders and this room only.'));
        if (canCapture()) acts.appendChild(button('Record this room', 'outline small', record));
        acts.appendChild(button('Not this time', 'text small', function (e) {
          var b = e.currentTarget; b.disabled = true;
          db.rpc('decline_room_recording', { room: group.id }).then(function (r) {
            if (r.error) { b.disabled = false; said.textContent = r.error.message; return; }
            return refresh();
          });
        }));
      }
      if (acts.childElementCount) wrap.appendChild(acts);
      wrap.appendChild(said);
      return wrap;
    }
    // The recorder asks this panel for its sign-in, as the leader's does.
    window.addEventListener('message', function (event) {
      if (!roomRecWin || !window.GoogleSignInLib || !window.GoogleSignInLib.isWant(event, location.origin, roomRecWin)) return;
      db.auth.getSession().then(function (s) {
        var se = s.data && s.data.session;
        if (se && window.AddonLib) roomRecWin.postMessage(window.AddonLib.handoff(se), location.origin);
      });
    });
    // When everyone is called back, a room's recorder stops on its own.
    function stopRoomRecorder() {
      if (!roomRecWin || roomRecWin.closed) return;
      try { roomRecWin.postMessage({ type: 'hs-record-stop' }, location.origin); } catch (e) { /* the window went away */ }
    }

    function findAsked() {
      var group = opts.roomGroup ? opts.roomGroup() : null;
      if (!group || opts.teaching) return;
      var who = opts.memberId ? opts.memberId() : opts.meId;
      db.from('live_requests').select('id, body').eq('session_id', opts.session.id).eq('kind', 'help').eq('state', 'waiting').eq('user_id', who).then(function (r) {
        var mine = (r.data || []).filter(function (x) { return x.body === String(group.name || 'A room').slice(0, 200); })[0];
        asked = mine ? { id: mine.id, groupId: group.id } : null; draw(true);
      });
    }

    function drawWhere(w) {
      // A message or an answer half typed in the room card waits for the next
      // draw until its field is left, so a reply arriving never erases it.
      var typing = document.activeElement;
      if (typing && m.where.contains(typing) && /^(INPUT|TEXTAREA)$/.test(typing.tagName) && typing.value) {
        typing.addEventListener('blur', function () { setTimeout(function () { draw(true); }, 0); }, { once: true });
        return;
      }
      var box = m.where; box.replaceChildren();
      box.hidden = !w;
      box.classList.toggle('is-warn', !!(w && w.warn));
      box.classList.toggle('is-back', !!(w && w.kind === 'back'));
      if (!w) return;
      var now = Date.now(), coarse = reduced();
      // A room its leader gave more time keeps running on its own clock after
      // the call back, until its own zero (The rooms, rule 16).
      var rc = roomClock(now), ownTime = !!(rc && rc.own && rc.running);
      if (ownTime) { box.classList.remove('is-back'); box.classList.toggle('is-warn', rc.left <= 120); }
      if (w.kind === 'back' && !ownTime) {
        stopRoomRecorder();
        backCard(box, { because: w.because, mainUrl: mainUrl, inRoom: !!(opts.inRoom && opts.inRoom()) });
        return;
      }
      // In a room's own call its name, its prompt, and its time are what
      // matter, and the way back is always there (K1 row 15), as in Meet's own.
      if (opts.inRoom && opts.inRoom()) {
        var here = opts.roomGroup ? opts.roomGroup() : null;
        // What the room will show at the debrief (ADDON-DESIGN.md, The rooms):
        // the panel that mounted this view draws it and keeps it current.
        var shows = here && opts.roomShows ? opts.roomShows(here) : null;
        // The room's answer to what it was asked (B2).
        var answerBox = here && opts.roomAnswer ? opts.roomAnswer(here) : null;
        // The room's board on its own call's stage (The rooms, rule 8).
        var stage = here && opts.roomStage ? opts.roomStage(here) : null;
        // The leader's notes to every room and the room's own thread, as one
        // set of messages (B4).
        var RP = root.RoomPostsLib, nm = opts.nameOf || function () { return null; };
        var thread = K.notesFor(st, here && here.id).map(function (note) { return { from: 'leader', name: note.created_by ? nm(note.created_by) : null, body: note.body, at: Date.parse(note.created_at) }; })
          .concat((roomRec.thread || []).map(function (p) { return { from: p.kind === 'reply' ? 'leader' : 'room', name: p.user_id ? (p.user_id === opts.meId ? 'You' : nm(p.user_id)) : null, body: p.body, at: Date.parse(p.created_at) }; }));
        roomCard(box, {
          name: here && here.name, prompt: here && here.prompt, endsAt: rc && rc.ends != null ? new Date(rc.ends).toISOString() : w.signal.ends_at,
          mainUrl: mainUrl, endsCall: !!(here && here.app_made),
          messages: RP ? RP.roomMessages(thread, 'Your leader') : null,
          extra: [stage, answerBox, here ? roomRecordControl(here) : null, helpControl(), timeControl(rc), shows],
          say: here && !opts.teaching ? function (body) {
            return db.rpc('room_say', { room: here.id, body: body }).then(function (r) { if (r.error) return r.error.message; refresh(); return null; });
          } : null,
          sayFull: RP ? RP.full(roomRec.thread || []) : false,
          wayBack: mainUrl && K.wayBack(here) ? mainUrl : null
        });
        return;
      }
      var who = opts.memberId ? opts.memberId() : opts.meId;
      var rooms = K.roomsFor(opts.groups, who, opts.teaching);
      var mine = rooms.filter(function (r) { return r.mine; })[0];
      var title = el('p', 'signal-title', opts.teaching ? 'Everyone is in their rooms' : 'Go to your room');
      box.appendChild(title);
      if (w.signal.ends_at) {
        var line = el('p', 'signal-time');
        line.appendChild(clockFor(w.signal.ends_at, now, coarse, ''));
        box.appendChild(line);
        if (w.warn) box.appendChild(el('p', null, 'Finish the thought you are on, and then come back to the main call.'));
      }
      if (!opts.teaching && !mine) {
        title.textContent = 'Everyone is going to their groups’ rooms';
        box.appendChild(el('p', null, 'You are not in a group yet, so stay in the main call, and your leader will say where to go.'));
        return;
      }
      if (!opts.teaching && !mine.url) {
        title.textContent = 'Everyone is going to their groups’ rooms';
        box.appendChild(el('p', null, 'Your group has no room of its own yet, so stay in the main call.'));
        return;
      }
      if (!opts.teaching && mine.name) {
        var named = el('p', 'signal-room');
        named.appendChild(document.createTextNode('Your room: '));
        named.appendChild(el('strong', null, mine.name));
        box.appendChild(named);
        if (mine.prompt) box.appendChild(el('p', 'signal-prompt', mine.prompt));
      }
      var acts2 = el('div', 'actions');
      // In Zoom the rooms are Zoom's own: Zoom moves each person, and its
      // Breakout rooms button is the way in if it doesn't (research/zoom).
      var inZoomRooms = !!(window.HSZoomSide && window.HSZoomSide.active);
      rooms.forEach(function (r) {
        if (!r.url || inZoomRooms) return;
        acts2.appendChild(link(opts.teaching && !r.mine ? 'Visit ' + r.name : 'Join ' + (opts.teaching ? r.name + '’s' : 'your') + ' room', r.mine ? 'primary' : 'outline', r.url, { rank: 3 }));
      });
      if (mainUrl && opts.teaching) acts2.appendChild(link('The main call', 'outline', mainUrl));
      box.appendChild(acts2);
      // Meet cannot leave a call for anyone, and two calls at once echo.
      if (!opts.teaching) box.appendChild(el('p', 'small', inZoomRooms ? 'Zoom moves you there. If it doesn’t, choose Breakout rooms in Zoom.' : 'Then leave this call, and open Human Shaped in your room.'));
      var none = rooms.filter(function (r) { return !r.url; }).map(function (r) { return r.name; });
      if (opts.teaching && none.length) box.appendChild(el('p', 'small', K.list(none) + (none.length === 1 ? ' has' : ' have') + ' no room yet, so ' + (none.length === 1 ? 'it stays' : 'they stay') + ' in the main call.'));
    }


    // Web addresses in a card's words are links (research/zoom: a site Zoom
    // can't show goes up as a card everyone opens); everything else stays text.
    function linkedText(node, text) {
      node.textContent = '';
      String(text || '').split(/(https:\/\/[^\s<>"]+)/).forEach(function (part, i) {
        if (i % 2) { var a = document.createElement('a'); a.href = part.replace(/[.,;:!?)]+$/, ''); a.textContent = a.href; a.target = '_blank'; a.rel = 'noopener'; node.appendChild(a); node.appendChild(document.createTextNode(part.slice(a.href.length))); }
        else if (part) node.appendChild(document.createTextNode(part));
      });
      return node;
    }

    function drawCard(card, now, coarse) {
      var box = m.card; box.replaceChildren();
      box.hidden = !card;
      if (!card) return;
      box.appendChild(linkedText(el('p', 'signal-card-text'), card.body));
      if (card.ends_at) box.appendChild(el('p', 'signal-time')).appendChild(clockFor(card.ends_at, now, coarse, ''));
    }

    function drawStage(stage) {
      var box = m.stage; box.replaceChildren();
      box.hidden = !stage;
      if (!stage) return;
      box.appendChild(el('p', 'kicker', 'On stage'));
      box.appendChild(el('p', 'signal-stage-text', K.stageText(stage, opts.nameOf)));
      var onIt = stage.people.indexOf(opts.meId) >= 0;
      box.appendChild(el('p', 'small', opts.teaching ? 'Everyone else is watching.' : onIt
        ? 'Everyone else is watching, so take your time.'
        : (root.HSZoomSide && root.HSZoomSide.active ? 'These are the people talking.' : 'Meet on a phone does not show pins, so these are the people talking.')));
    }

    // The one thing a shared screen shows, large (/card/).
    function drawScreen(sc) {
      var box = m.screen, now = Date.now(), coarse = reduced();
      box.replaceChildren();
      box.setAttribute('data-kind', sc ? sc.kind : 'idle');
      if (!sc) {
        // The welcome, as people arrive (CohortLib.welcome, the twin of the
        // add-on stage's welcome): the cohort, the week, its challenge,
        // and how we begin.
        var w = opts.welcome;
        if (w) box.appendChild(el('p', 'screen-sub', 'Welcome'));
        box.appendChild(el('p', 'screen-title', opts.cohort.title));
        var C = window.CohortLib;
        box.appendChild(el('p', 'screen-sub', C && C.sessionTitle ? C.sessionTitle(opts.session, opts.cohort) : (opts.session.number === 0 ? 'Prep' : 'Week ' + opts.session.number) + (opts.session.title && opts.session.title !== 'Week ' + opts.session.number && opts.session.title !== 'Prep' ? ': ' + opts.session.title : '')));
        if (w && w.challenge) box.appendChild(el('p', 'screen-note', w.challenge));
        if (w && w.first) box.appendChild(el('p', 'screen-sub', 'First: ' + w.first.name + '.'));
      } else if (sc.kind === 'card') {
        box.appendChild(el('p', 'screen-card', sc.signal.body));
        if (sc.signal.ends_at) box.appendChild(el('p', 'screen-clock')).appendChild(clockFor(sc.signal.ends_at, now, coarse, ''));
      } else if (sc.kind === 'rooms') {
        box.appendChild(el('p', 'screen-title', 'Everyone is in their groups’ rooms'));
        if (sc.signal.ends_at) box.appendChild(el('p', 'screen-clock')).appendChild(clockFor(sc.signal.ends_at, now, coarse, ''));
      } else if (sc.kind === 'back') {
        box.appendChild(el('p', 'screen-title', 'Come back to the main call'));
        box.appendChild(el('p', 'screen-sub', sc.because === 'time' ? 'The time in the rooms is up.' : 'Your leader is calling everyone back.'));
      } else if (sc.kind === 'stage') {
        box.appendChild(el('p', 'screen-sub', 'On stage'));
        box.appendChild(el('p', 'screen-title', K.stageText(sc.signal, opts.nameOf)));
      }
      if (m.screenRecording) {
        m.screenRecording.hidden = !st.recording;
        m.screenRecording.textContent = st.recording ? 'Recording now, for this cohort only' : '';
      }
    }

    // ------------------------------------------------------------------
    // The teacher's controls
    // ------------------------------------------------------------------

    function send(kind, fields, status) {
      var me = opts.meId, sid = opts.session.id;
      // Sending clears what it replaces, so the database says what shows.
      var clears = { rooms: ['rooms', 'together'], together: ['rooms', 'together'], card: ['card'], stage: ['stage'], recording: ['recording'], talk: ['talk'] }[kind];
      status.textContent = 'Sending…';
      return db.from('live_signals').update({ cleared_at: new Date().toISOString() }).eq('session_id', sid).in('kind', clears).is('cleared_at', null)
        .then(function () {
          return db.from('live_signals').insert(Object.assign({ cohort_id: opts.cohort.id, session_id: sid, created_by: me, kind: kind }, fields || {}));
        }).then(function (r) {
          status.textContent = r.error ? 'Not sent: ' + r.error.message : '';
          return refresh();
        });
    }
    function clear(signal, status) {
      status.textContent = '';
      return db.from('live_signals').update({ cleared_at: new Date().toISOString() }).eq('id', signal.id).then(function (r) {
        if (r.error) status.textContent = 'Not cleared: ' + r.error.message;
        return refresh();
      });
    }

    function controls() {
      var box = m.controls;
      function q(s) { return box.querySelector(s) || document.createElement('span'); }  // a control this view leaves out (rooms without groups) is skipped
      var status = {
        rooms: q('[data-sig-rooms-status]'), card: q('[data-sig-card-status]'),
        stage: q('[data-sig-stage-status]'), rec: q('[data-sig-rec-status]'), talk: q('[data-sig-talk-status]')
      };

      // Rooms: send, with an optional clock, or call everyone back.
      var minutes = q('[data-sig-rooms-minutes]');
      // The current rooms scene's own minutes (R6), when the page knows it.
      var rm = typeof opts.roomMinutes === 'function' ? opts.roomMinutes() : opts.roomMinutes;
      if (rm && !minutes.value) minutes.value = String(rm);
      // Until the teacher types their own, the minutes follow the run of
      // show to whichever rooms scene is current when they press send.
      var typedMinutes = false;
      minutes.addEventListener('input', function () { typedMinutes = true; });
      q('[data-sig-rooms-send]').addEventListener('click', function () {
        if (typedMinutes) return;
        var now = typeof opts.roomMinutes === 'function' ? opts.roomMinutes() : opts.roomMinutes;
        if (now) minutes.value = String(now);
      });
      var ask = q('[data-sig-rooms-ask]');
      function sendRooms() {
        var parsed = K.parseMinutes(minutes.value);
        if (parsed.error) { status.rooms.textContent = parsed.error; return; }
        ask.hidden = true;
        send('rooms', { ends_at: K.endsAt(parsed.minutes, Date.now()) }, status.rooms);
      }
      q('[data-sig-rooms-send]').addEventListener('click', function () {
        var none = K.roomsFor(opts.groups, opts.meId, true).filter(function (r) { return !r.url; }).map(function (r) { return r.name; });
        if (!opts.groups.length) none = null;
        if (none === null || none.length) {
          q('[data-sig-rooms-ask-text]').textContent = none === null
            ? 'This cohort has no groups yet, so everyone will stay in the main call. Send the signal anyway?'
            : K.list(none) + (none.length === 1 ? ' has' : ' have') + ' no room of its own yet, so ' + (none.length === 1 ? 'its people stay' : 'their people stay') + ' in the main call. Send everyone anyway?';
          ask.hidden = false;
          return;
        }
        sendRooms();
      });
      q('[data-sig-rooms-yes]').addEventListener('click', sendRooms);
      q('[data-sig-rooms-no]').addEventListener('click', function () { ask.hidden = true; });
      q('[data-sig-rooms-back]').addEventListener('click', function () { send('together', {}, status.rooms); });
      q('[data-sig-rooms-more]').addEventListener('click', function () {
        if (!st.rooms) return;
        db.from('live_signals').update({ ends_at: K.extend(st.rooms.ends_at, 5, Date.now()) }).eq('id', st.rooms.id).then(function (r) {
          status.rooms.textContent = r.error ? 'Not changed: ' + r.error.message : '';
          refresh();
        });
      });
      q('[data-sig-back-clear]').addEventListener('click', function () { if (st.together) clear(st.together, status.rooms); });

      // A card, typed or chosen from the saved ones.
      var words = q('[data-sig-card-words]'), cardMinutes = q('[data-sig-card-minutes]');
      var saveBtn = q('[data-sig-card-save]');
      function syncSave() { var p = K.parseCard(words.value, ''); saveBtn.hidden = !!p.error || K.isSaved(saved, p.body); }
      words.addEventListener('input', syncSave);
      q('[data-sig-card-form]').addEventListener('submit', function (ev) {
        ev.preventDefault();
        var p = K.parseCard(words.value, cardMinutes.value);
        if (p.error) { status.card.textContent = p.error; return; }
        send('card', { body: p.body, ends_at: K.endsAt(p.minutes, Date.now()) }, status.card);
      });
      saveBtn.addEventListener('click', function () {
        var p = K.parseCard(words.value, cardMinutes.value);
        if (p.error) { status.card.textContent = p.error; return; }
        db.from('card_presets').insert({ user_id: opts.meId, body: p.body, minutes: p.minutes }).then(function (r) {
          status.card.textContent = r.error ? 'Not saved: ' + r.error.message : 'Saved.';
          refresh();
        });
      });
      q('[data-sig-card-clear]').addEventListener('click', function () { if (st.card) clear(st.card, status.card); });

      // On stage: one presenter and up to two responding.
      var picks = box.querySelectorAll('[data-sig-stage-pick]');
      picks.forEach(function (sel, i) {
        var none = el('option', null, i ? 'Nobody' : 'Choose someone'); none.value = ''; sel.appendChild(none);
        opts.people.forEach(function (p) { var o = el('option', null, p.name); o.value = p.id; sel.appendChild(o); });
      });
      q('[data-sig-stage-send]').addEventListener('click', function () {
        var chosen = K.stagePeople(Array.prototype.map.call(picks, function (s) { return s.value; }));
        if (chosen.error) { status.stage.textContent = chosen.error; return; }
        send('stage', { people: chosen.people }, status.stage);
      });
      q('[data-sig-stage-clear]').addEventListener('click', function () { if (st.stage) clear(st.stage, status.stage); });

      // Recording: the recorder (/record/) opens in its own window, since
      // Meet frames the panel without capture, and sends the notice for
      // everyone itself. It asks this page for its sign-in, which the
      // panel needs to hand over because Meet keeps its storage apart.
      var recWin = null;
      q('[data-sig-rec-open]').addEventListener('click', function () {
        // In Zoom an app can't open a window: the recorder opens in the
        // leader's own browser (humanshaped.org, signed in there), where it
        // can capture the Zoom window and save to their Drive.
        if (window.HSZoomSide && window.HSZoomSide.active && window.zoomSdk) {
          var ru = 'https://humanshaped.org' + (window.RecordLib ? window.RecordLib.recordUrl('', opts.cohort.slug, opts.session.number) : '/record/?c=' + encodeURIComponent(opts.cohort.slug) + '&s=' + opts.session.number);
          Promise.resolve(window.zoomSdk.openUrl({ url: ru })).then(function () { status.rec.textContent = 'The recorder opened in your browser.'; }, function () { status.rec.textContent = 'Zoom did not open the recorder. Zoom’s own Record works too.'; });
          return;
        }
        recWin = window.open(window.RecordLib ? window.RecordLib.recordUrl(location.origin, opts.cohort.slug, opts.session.number) : '/record/?c=' + encodeURIComponent(opts.cohort.slug) + '&s=' + opts.session.number, 'hs-record', 'popup,width=480,height=760');
        status.rec.textContent = recWin ? 'The recorder is open in its own window.' : 'Your browser blocked the recorder’s window.';
      });
      window.addEventListener('message', function (event) {
        if (!recWin || !window.GoogleSignInLib || !window.GoogleSignInLib.isWant(event, location.origin, recWin)) return;
        db.auth.getSession().then(function (s) {
          var se = s.data && s.data.session;
          if (se && window.AddonLib) recWin.postMessage(window.AddonLib.handoff(se), location.origin);
        });
      });
      q('[data-sig-rec-off]').addEventListener('click', function () { if (st.recording) clear(st.recording, status.rec); });

      // Measuring the teacher's own talk: a notice while the recorder
      // counts, and afterwards the share it showed, kept only if the
      // teacher saves it here, and taken back whenever they like.
      q('[data-sig-talk-on]').addEventListener('click', function () { send('talk', {}, status.talk); });
      q('[data-sig-talk-off]').addEventListener('click', function () { if (st.talk) clear(st.talk, status.talk); });
      q('[data-sig-share-form]').addEventListener('submit', function (ev) {
        ev.preventDefault();
        var p = K.parseShare(q('[data-sig-share]').value);
        if (p.error) { status.talk.textContent = p.error; return; }
        status.talk.textContent = 'Saving…';
        db.from('session_notes').upsert({ session_id: opts.session.id, cohort_id: opts.cohort.id, teacher_talk_share: p.share }).then(function (r) {
          status.talk.textContent = r.error ? 'Not saved: ' + r.error.message : 'Saved. The cohort sees it on this page.';
          if (!r.error) q('[data-sig-share]').value = '';
          refresh();
        });
      });
      q('[data-sig-share-remove]').addEventListener('click', function () {
        db.from('session_notes').delete().eq('session_id', opts.session.id).then(function (r) {
          status.talk.textContent = r.error ? 'Not removed: ' + r.error.message : 'Removed. Nobody sees it now.';
          refresh();
        });
      });

      function drawPresets() {
        var list = q('[data-sig-presets]'); list.replaceChildren();
        K.presets(saved).forEach(function (p) {
          var li = el('li', 'signal-preset');
          li.appendChild(button(K.presetLabel(p), 'outline', function () {
            words.value = p.body; cardMinutes.value = p.minutes ? String(p.minutes) : '';
            syncSave();
            status.card.textContent = 'Ready to show.';
            q('[data-sig-card-show]').focus();
          }));
          if (p.saved) {
            var rm = button('Remove', 'danger', function () { rm.hidden = true; confirm.hidden = false; });
            rm.setAttribute('aria-label', 'Remove the saved card: ' + p.body);
            var confirm = el('span', 'signal-confirm'); confirm.hidden = true;
            confirm.appendChild(el('span', null, 'Remove it? '));
            confirm.appendChild(button('Keep it', 'outline', function () { confirm.hidden = true; rm.hidden = false; }));
            confirm.appendChild(button('Remove', 'danger final', function () {
              db.from('card_presets').delete().eq('id', p.id).then(function () { refresh(); });
            }));
            li.appendChild(rm); li.appendChild(confirm);
          }
          list.appendChild(li);
        });
        syncSave();
      }

      // What is showing now, beside each control.
      function sync() {
        var now = Date.now(), coarse = reduced();
        var w = K.where(st, now, coarse);
        q('[data-sig-rooms-idle]').hidden = !!(w && w.kind === 'rooms');
        q('[data-sig-rooms-live]').hidden = !(w && w.kind === 'rooms');
        q('[data-sig-rooms-more]').hidden = !(st.rooms && st.rooms.ends_at);
        q('[data-sig-back-live]').hidden = !st.together;
        var rnow = q('[data-sig-rooms-now]'); rnow.replaceChildren();
        if (w && w.kind === 'rooms') {
          rnow.appendChild(document.createTextNode('Everyone is in their rooms' + (st.rooms.ends_at ? ', with ' : '.')));
          if (st.rooms.ends_at) { rnow.appendChild(clockFor(st.rooms.ends_at, now, coarse, '')); rnow.appendChild(document.createTextNode('.')); }
        }
        q('[data-sig-card-live]').hidden = !st.card;
        q('[data-sig-card-now]').textContent = st.card ? 'Showing now: “' + st.card.body + '”' : '';
        q('[data-sig-stage-live]').hidden = !st.stage;
        q('[data-sig-stage-now]').textContent = st.stage ? K.stageText(st.stage, opts.nameOf) : '';
        q('[data-sig-rec-open]').hidden = !!st.recording;
        q('[data-sig-rec-live]').hidden = !st.recording;
        q('[data-sig-talk-on]').hidden = !!st.talk;
        q('[data-sig-talk-live]').hidden = !st.talk;
        // Before the database has session_notes, the share is not offered.
        q('[data-sig-share-wrap]').hidden = note === undefined;
        q('[data-sig-share-saved]').hidden = !note;
        q('[data-sig-share-now]').textContent = note ? 'Saved for this session: ' + K.percent(note.teacher_talk_share) + ' percent.' : '';
        drawPresets();
      }
      return { sync: sync };
    }

    // ------------------------------------------------------------------
    // Hearing about changes
    // ------------------------------------------------------------------

    function poll(on) {
      if (on && !poller) poller = setInterval(refresh, K.POLL_MS);
      if (!on && poller) { clearInterval(poller); poller = null; }
    }
    function listen() {
      if (!db.channel) return poll(true);
      channel = db.channel('signals:' + opts.cohort.id);
      function nudge() { clearTimeout(nudgeTimer); nudgeTimer = setTimeout(refresh, 200); }
      channel.on('postgres_changes', { event: '*', schema: 'public', table: 'live_signals', filter: 'cohort_id=eq.' + opts.cohort.id }, nudge);
      channel.on('postgres_changes', { event: '*', schema: 'public', table: 'session_notes', filter: 'cohort_id=eq.' + opts.cohort.id }, nudge);
      channel.on('postgres_changes', { event: '*', schema: 'public', table: 'room_recordings', filter: 'cohort_id=eq.' + opts.cohort.id }, nudge);
      channel.on('postgres_changes', { event: '*', schema: 'public', table: 'room_recording_declines', filter: 'cohort_id=eq.' + opts.cohort.id }, nudge);
      // A room's thread (B4): its own messages and its leaders' replies.
      channel.on('postgres_changes', { event: '*', schema: 'public', table: 'room_posts', filter: 'cohort_id=eq.' + opts.cohort.id }, function () { if (opts.roomGroup && opts.roomGroup()) nudge(); });
      // A leader's answer to Ask for more time also gives the room its own
      // end, so the room's row is read again with it (The rooms, rule 16).
      if (!opts.teaching) channel.on('postgres_changes', { event: '*', schema: 'public', table: 'live_requests', filter: 'cohort_id=eq.' + opts.cohort.id }, function () {
        if (opts.roomGroup && opts.roomGroup()) { nudge(); if (opts.reloadRoom) opts.reloadRoom(); }
      });
      poll(true);
      channel.subscribe(function (s) {
        if (s === 'SUBSCRIBED') { poll(false); refresh(); }
        else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED') poll(true);
      });
    }
    // A page that comes back from the background reads again at once.
    document.addEventListener('visibilitychange', function () { if (!document.hidden) refresh(); });
    if (root.matchMedia) {
      var mq = root.matchMedia('(prefers-reduced-motion: reduce)');
      if (mq.addEventListener) mq.addEventListener('change', function () { draw(true); });
    }

    refresh().then(listen).then(findAsked);
    return { refresh: refresh, state: function () { return st; }, send: send, redraw: function () { draw(true); },
      clearKind: function (kind) { return st[kind] ? clear(st[kind], { textContent: '' }) : Promise.resolve(); } };
  }

  root.LiveSignals = { start: start, roomCard: roomCard, backCard: backCard, tick: tick };
})(typeof globalThis !== 'undefined' ? globalThis : this);
