// Sending content into the breakout rooms, in words and shapes, for a
// cohort's rooms and a Drive session's open rooms alike (ADDON-DESIGN.md,
// "Sending content into the rooms (B5, December 9, 2026)"). Ben, December 5,
// 2026: "I'd really like to be able to launch any kind of content into a
// breakout, including workbooks, boards, or other question types."
// The database (room_sends, send_to_rooms, migration 20261209030000) and
// the relay (room-logic.js cleanSend, roomsSend) hold the same limits.
// No DOM and no network: tested in tools/test/room-sends.test.mjs.
(function (root) {
  var KINDS = ['question', 'board', 'workbook', 'slide', 'site', 'model'];
  // The session's parts' own names (DESIGN-KIT.md, the lexicon).
  var NAMES = { question: 'Question', board: 'Board', workbook: 'Workbook', slide: 'Slide', site: 'Website', model: 'Interactive model' };
  var ICONS = { question: 'chats-circle', board: 'pencil-simple-line', workbook: 'book-open-text', slide: 'presentation', site: 'globe-simple', model: 'cube' };
  var THE = { question: 'the question', board: 'our board', workbook: 'the workbook', slide: 'the slide', site: 'the website', model: 'the model' };
  var LIMITS = { slide: 4000, title: 120, name: 80, url: 500 };
  var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  var TEMPLATE = /^[a-z][a-z-]{0,39}$/;
  var PLAY = /^https:\/\/ideasatplay\.org\/play\/[a-z0-9-]{1,140}\?v=\d{1,4}$/;
  var OURS = /(^|\.)humanshaped\.org$|(^|\.)github\.com$/i;

  function squash(t, n) { var s = String(t == null ? '' : t).replace(/\s+/g, ' ').trim(); return n ? s.slice(0, n) : s; }
  function cut(t, n) { t = squash(t); return t.length > n ? t.slice(0, n - 1) + '…' : t; }
  function host(url) { try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return ''; } }
  function firstLine(text) {
    var lines = String(text || '').split('\n').map(function (l) { return l.trim(); }).filter(function (l) { return l && l.charAt(0) !== '>'; });
    return lines.length ? lines[0].replace(/^#+\s*/, '').replace(/\{[^}]*\}\s*$/, '').trim() : '';
  }

  function sendButton(to, rooms) {
    var r = to ? (rooms || []).filter(function (x) { return String(x.id) === String(to); })[0] : null;
    return r ? 'Send to ' + r.name : 'Send to breakouts';
  }
  function stageButton(kind) { return kind === 'board' || !THE[kind] ? 'Put our board on the stage' : 'Put ' + THE[kind] + ' on the stage'; }
  function onStage(kind) {
    if (kind === 'board' || !THE[kind]) return 'Our board is on the stage.';
    return 'The ' + THE[kind].replace(/^the /, '') + ' is on the stage.';
  }

  // What a sent thing is, in a few words: the question, or the thing's name.
  function titleOf(s) {
    if (!s) return '';
    if (s.kind === 'question') return squash((s.q && s.q.prompt) || s.prompt || s.title);
    if (s.kind === 'site') return squash(s.name) || host(s.url);
    if (s.kind === 'model') return squash(s.name) || 'A model';
    if (s.kind === 'board') return squash(s.name) || 'Blank';
    if (s.kind === 'slide') return squash(s.title) || firstLine(s.text) || 'A slide';
    return squash(s.title);
  }
  // On the room card: the kind's icon, its name, and what it is.
  function cardRow(s) {
    if (!s || !NAMES[s.kind]) return null;
    return { icon: ICONS[s.kind], title: NAMES[s.kind], sub: cut(titleOf(s), 120) };
  }
  // On the leader's row for the room: what it was sent last.
  function leaderLine(s) {
    if (!s || !NAMES[s.kind]) return '';
    var t = cut(s.title != null && s.kind !== 'slide' ? s.title : titleOf(s), 60);
    return 'Sent: ' + NAMES[s.kind] + (t ? ', ' + t : '');
  }

  function siteError(url) {
    var u;
    try { u = new URL(String(url || '')); } catch (e) { return 'That address cannot be shown here.'; }
    // Say why, so a leader can pick another site (found live, December 9, 2026).
    if (/(^|\.)humanshaped\.org$/i.test(u.hostname)) return 'Human Shaped’s own pages cannot be shown in a room. Try another website.';
    if (OURS.test(u.hostname)) return 'GitHub pages cannot be shown in a room. Use the website it publishes.';
    if (u.protocol !== 'https:' || u.username || u.password || u.href.length > LIMITS.url || PLAY.test(u.href)) return 'That address cannot be shown here. Use a website that starts with https://.';
    return null;
  }
  function byError(by) { return by === 'each' || by === 'room' ? null : 'A question is asked of each person or of the room.'; }
  function slideOf(p) {
    var t = String(p && p.text || '').trim().slice(0, LIMITS.slide);
    return t ? { kind: 'slide', title: squash(p.title, LIMITS.title), text: t } : { error: 'That slide is empty.' };
  }
  function siteOf(p) {
    var e = siteError(p && p.url);
    return e ? { error: e } : { kind: 'site', url: new URL(p.url).href, name: squash(p.name, LIMITS.name) || host(p.url) };
  }
  function modelOf(p) {
    if (!PLAY.test(String(p && p.url || ''))) return { error: 'Choose a model from Ideas at Play.' };
    return { kind: 'model', url: p.url, name: squash(p.name, LIMITS.name), use: p.use === 'together' ? 'together' : 'own' };
  }
  function unknown() { return { error: 'That cannot be sent to the rooms.' }; }

  // What a cohort's panel hands send_to_rooms(), or { error }.
  function cohortWhat(kind, p) {
    p = p || {};
    if (kind === 'question') {
      if (byError(p.by)) return { error: byError(p.by) };
      return UUID.test(p.check || '') ? { kind: 'question', check: p.check, by: p.by } : { error: 'Choose a question first.' };
    }
    if (kind === 'board') {
      var t = p.template && p.template !== 'blank' && TEMPLATE.test(p.template) ? p.template : null;
      return { kind: 'board', template: t, part: !t && UUID.test(p.part || '') ? p.part : null, name: squash(p.name, LIMITS.name) || 'Blank' };
    }
    if (kind === 'workbook') return UUID.test(p.workbook || '') ? { kind: 'workbook', workbook: p.workbook, title: squash(p.title, LIMITS.title) } : { error: 'Choose a workbook first.' };
    if (kind === 'slide') return slideOf(p);
    if (kind === 'site') return siteOf(p);
    if (kind === 'model') return modelOf(p);
    return unknown();
  }
  // What a Drive session's panel hands the relay (roomsSend), or { error }.
  function relayWhat(kind, p) {
    p = p || {};
    if (kind === 'question') {
      if (byError(p.by)) return { error: byError(p.by) };
      var q = p.q || {};
      if (!squash(q.prompt)) return { error: 'Write the question first.' };
      var out = { kind: q.kind, prompt: squash(q.prompt), choices: q.choices || null, points: q.points == null ? null : q.points };
      if (q.seeAfter === true) out.seeAfter = true;
      return { kind: 'question', by: p.by, q: out };
    }
    if (kind === 'board') return { kind: 'board', name: squash(p.name, LIMITS.name) || 'Blank', board: p.board || null };
    if (kind === 'workbook') return p.blocks && p.blocks.length ? { kind: 'workbook', title: squash(p.title, LIMITS.title), blocks: p.blocks } : { error: 'Choose a workbook first.' };
    if (kind === 'slide') return slideOf(p);
    if (kind === 'site') return siteOf(p);
    if (kind === 'model') return modelOf(p);
    return unknown();
  }

  // A deck as slides to choose from: each slide's own words, notes left out.
  function slideChoices(text, SL) {
    if (!SL || !SL.split) return [];
    return SL.split(text).map(function (lines, i) {
      var own = lines.filter(function (l) { return !/^>/.test(l); }).join('\n').trim();
      var t = firstLine(own);
      return own ? { label: 'Slide ' + (i + 1) + (t ? ': ' + cut(t, 60) : ''), title: cut(t, LIMITS.title), text: own.slice(0, LIMITS.slide) } : null;
    }).filter(Boolean);
  }

  // A cohort room's room_sends rows: the newest one for this room.
  function fromCohort(row) {
    var ref = row && row.ref && typeof row.ref === 'object' ? row.ref : {};
    return Object.assign({}, ref, { id: row.id, kind: row.kind, every: row.every === true, at: Date.parse(row.created_at) || 0 });
  }
  function latest(rows, groupId) {
    var mine = (rows || []).filter(function (r) { return r && r.group_id === groupId; })
      .sort(function (a, b) { return (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0); });
    return mine.length ? fromCohort(mine[0]) : null;
  }

  // Rooms only (Ben, December 9, 2026): a question written to send into
  // the rooms is kept as rooms-only, and the main call leaves it out.
  function roomsOnly(row) { return Object.assign({}, row, { rooms_only: true }); }
  function mainChecks(checks) { return (checks || []).filter(function (k) { return k && k.rooms_only !== true; }); }

  var lib = { KINDS: KINDS, NAMES: NAMES, ICONS: ICONS, LIMITS: LIMITS, sendButton: sendButton, stageButton: stageButton, onStage: onStage, titleOf: titleOf,
    cardRow: cardRow, leaderLine: leaderLine, cohortWhat: cohortWhat, relayWhat: relayWhat, slideChoices: slideChoices, fromCohort: fromCohort, latest: latest,
    roomsOnly: roomsOnly, mainChecks: mainChecks };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.RoomSendsLib = lib;
})(typeof globalThis !== 'undefined' ? globalThis : this);
