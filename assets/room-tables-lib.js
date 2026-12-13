// Table groups in a room in person (research/inroom, "Table groups"): what a
// phone, the projector, and the leader's form read from what the rooms Worker
// publishes. Only a room that says it is in person has any; a Meet or Zoom room
// reads exactly as it did. The room hears marks and sizes, never names.
(function (root) {
  var MIN = 3, MAX = 6, FIRST = 4;
  function inPerson(room) { return !!(room && room.on && room.inperson === true && room.tables); }

  // The size the leader asks for, kept to 3 to 6.
  function sizeOf(v) {
    var n = Math.floor(Number(v));
    if (!isFinite(n) || String(v).trim() === '') return FIRST;
    return Math.max(MIN, Math.min(MAX, n));
  }

  // What the projector draws: the marks with their sizes and the leader's
  // prompt; or, in a debrief, one group's notes.
  function projector(room) {
    if (!inPerson(room)) return null;
    var t = room.tables;
    if (t.boards === true && t.board) return { mode: 'tablesboard', mark: t.board, prompt: t.prompt || '' };
    if (t.debrief && Array.isArray(t.debrief.notes)) return { mode: 'tablesdebrief', mark: t.debrief.mark, notes: t.debrief.notes.slice(), prompt: t.prompt || '' };
    return { mode: 'tables', prompt: t.prompt || '', marks: (t.marks || []).map(function (m) { return { mark: m.mark, size: m.size }; }) };
  }

  // A quiz question is up (QuizLib): it takes the screen, phone and projector, from the table groups until the leader moves on.
  function quizUp(room) { return !!(room && room.on && room.quiz && room.quiz.current && room.show === 'question'); }

  // Whether a group's phones draw a board in place of the notes list.
  function boards(room) { return inPerson(room) && room.tables.boards === true; }

  // What a phone draws from its own table message; null when it has none, or
  // when the room is not in person.
  function phone(room, table) {
    if (!inPerson(room) || !table || !table.mark) return null;
    return { mark: table.mark, size: table.size, prompt: table.prompt || '', notes: (table.notes || []).slice() };
  }

  // The leader's list: each group's mark, who is in it, and how many notes it has.
  function leader(host, pub) {
    if (!host && pub && pub.marks) return pub.marks.map(function (m, i) { return { index: i, mark: m.mark, names: [], count: m.size, notes: [] }; });
    if (!host) return [];
    return host.groups.map(function (g, i) { return { index: i, mark: g.mark, names: g.names.filter(Boolean), count: g.names.length, notes: g.notes.slice() }; });
  }

  var lib = { quizUp: quizUp, MIN: MIN, MAX: MAX, FIRST: FIRST, sizeOf: sizeOf, inPerson: inPerson, boards: boards, projector: projector, phone: phone, leader: leader };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.RoomTables = lib;
})(typeof window !== 'undefined' ? window : globalThis);
