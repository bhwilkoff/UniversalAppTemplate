// The moves only a room in person allows (research/inroom): Answer, talk,
// answer again; Turn to your neighbor; Look up. Drawn from what the rooms
// Worker publishes, and only when the room says it is in person, so a Meet
// or Zoom room reads exactly as it did.
(function (root) {
  function inPerson(room) { return !!(room && room.on && room.inperson === true); }

  // m:ss from seconds, never negative.
  function clockText(sec) {
    var s = Math.max(0, Math.ceil(Number(sec) || 0));
    return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
  }

  // What a phone is turned into, if anything: one plain word for Look up, or
  // the prompt and a quiet clock for Turn to your neighbor. left is the
  // endsAt of a neighbor step this person has put away.
  function calm(room, now, left) {
    if (!inPerson(room)) return null;
    if (room.calm === true) return { kind: 'look', word: 'Look up' };
    var n = room.neighbor;
    if (n && n.endsAt > now && n.endsAt !== left) {
      var s = Math.ceil((n.endsAt - now) / 1000);
      return { kind: 'neighbor', prompt: n.prompt, seconds: s, text: clockText(s), key: n.endsAt };
    }
    return null;
  }

  // The same moves as the projector draws them: Look up wins over a clock.
  function projector(room, now) {
    if (!inPerson(room)) return null;
    if (room.calm === true) return { mode: 'calm', word: 'Look up' };
    var n = room.neighbor;
    if (n && n.endsAt > now) return { mode: 'neighbor', prompt: n.prompt, endsAt: n.endsAt, seconds: Math.ceil((n.endsAt - now) / 1000), text: clockText((n.endsAt - now) / 1000) };
    return null;
  }

  // What a choice, a scale point, or a set of picks said, in words.
  function answerText(q, a) {
    if (!q || !a) return '';
    if (q.kind === 'multi') return (a.picks || []).map(function (c) { return (q.choices || [])[c - 1]; }).filter(Boolean).join(', ');
    if (q.kind === 'scale') return String(a.choice);
    if (q.kind === 'choice') return (q.choices || [])[a.choice - 1] || '';
    if (q.kind === 'spend') return (q.choices || []).map(function (c, i) { return (a.spent || [])[i] ? c + ' ' + a.spent[i] : null; }).filter(Boolean).join(', ');
    return typeof a.body === 'string' ? a.body : '';
  }

  // Round one beside round two for the projector: a share for each, with no
  // names, once the leader reveals round two. Null when there is nothing to
  // set side by side (the room draws the question as usual).
  function rounds(room) {
    var q = room && room.question, f = room && room.first;
    if (!inPerson(room) || !q || q.round !== 2 || !q.reveal || !f || !f.summary || !f.summary.counts || !room.summary || !room.summary.counts) return null;
    var one = f.summary.counts, two = room.summary.counts;
    var labels = q.kind === 'scale' ? one.map(function (_, i) { return String(i + 1); }) : (q.choices || []);
    function share(c, i) { var t = c.reduce(function (a, b) { return a + b; }, 0) || 1; return Math.round((c[i] / t) * 100); }
    return {
      prompt: q.prompt, totalOne: f.summary.total, totalTwo: room.summary.total,
      rows: labels.map(function (label, i) { return { label: label, one: share(one, i), two: share(two, i), countOne: one[i], countTwo: two[i] }; })
    };
  }

  // This person's own answers to the question up: first, then second, from
  // what the room sent them and what this device already knew.
  function ownRounds(room, mine) {
    var q = room && room.question;
    if (!inPerson(room) || !q || !mine) return [];
    var out = [], first = null, second = null;
    if (q.round === 2) {
      first = mine.id === q.id ? mine.first : mine.id === q.of ? mine.answer : null;
      second = mine.id === q.id ? mine.answer : null;
      if (first) out.push({ label: 'First answer', text: answerText(q, first) });
      if (second) out.push({ label: 'Second answer', text: answerText(q, second) });
    }
    return out.filter(function (r) { return r.text; });
  }

  var lib = { inPerson: inPerson, clockText: clockText, calm: calm, projector: projector, answerText: answerText, rounds: rounds, ownRounds: ownRounds };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.RoomMoves = lib;
})(typeof window !== 'undefined' ? window : globalThis);
