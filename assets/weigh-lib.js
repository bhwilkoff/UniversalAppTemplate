// Weighing one feature (/practice/weigh/): the reasons, which side each is on,
// how heavy each is to the person weighing, and the words to keep. No page and
// no physics, so each rule is tested (tools/test/weigh.test.mjs).
(function (root) {
  var SIDES = { build: 'Build it', leave: 'Leave it out' };
  var HEFTS = { light: { name: 'Light', mass: 1 }, medium: { name: 'Medium', mass: 2 }, heavy: { name: 'Heavy', mass: 4 } };
  var MOST = 6, LONG = 40;

  function blank() { return { feature: '', reasons: [], tips: '', next: 1 }; }
  function tidy(s, most) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, most); }
  // Why a reason cannot go in, in the field's own terms, or null.
  function refuse(state, words) {
    if (!tidy(words, 999)) return 'Enter a reason';
    if (tidy(words, 999).length > LONG) return 'Reason must be ' + LONG + ' characters or fewer';
    if (state.reasons.length >= MOST) return 'Six reasons at most. Remove one first';
    return null;
  }
  function add(state, words) {
    if (refuse(state, words)) return null;
    var r = { id: 'r' + state.next, words: tidy(words, LONG), heft: 'medium', side: null };
    state.next += 1; state.reasons.push(r);
    return r;
  }
  function find(state, id) { return state.reasons.filter(function (r) { return r.id === id; })[0] || null; }
  function remove(state, id) { state.reasons = state.reasons.filter(function (r) { return r.id !== id; }); }
  function weightOn(state, side) {
    return state.reasons.reduce(function (n, r) { return n + (r.side === side ? HEFTS[r.heft].mass : 0); }, 0);
  }
  function placed(state) { return state.reasons.filter(function (r) { return r.side; }).length; }
  // The side it leans to, 'level', or null with nothing on it. Never a number:
  // the person decides what the lean is worth.
  function lean(state) {
    if (!placed(state)) return null;
    var d = weightOn(state, 'build') - weightOn(state, 'leave');
    return d > 0 ? 'build' : d < 0 ? 'leave' : 'level';
  }
  function leanWords(state) {
    var l = lean(state);
    return l === null ? 'Nothing is on the scale' : l === 'level' ? 'The scale is level' : 'The scale leans toward ' + SIDES[l];
  }
  function placeWords(r) { return HEFTS[r.heft].name + ', ' + (r.side ? 'on ' + SIDES[r.side] : 'off the scale'); }

  // What a person takes with them: their own words, for their notes or agent.
  function asText(state) {
    var out = ['The feature: ' + (tidy(state.feature, 200) || 'not named yet')];
    ['build', 'leave', null].forEach(function (side) {
      var on = state.reasons.filter(function (r) { return r.side === side; });
      if (!on.length) return;
      out.push('', side ? SIDES[side] : 'Off the scale');
      on.forEach(function (r) { out.push('- ' + r.words + ' (' + HEFTS[r.heft].name.toLowerCase() + ')'); });
    });
    out.push('', leanWords(state) + '.');
    if (state.tips.trim()) out.push('What tips it: ' + state.tips.trim());
    return out.join('\n');
  }

  // What this browser kept, read back only when every piece is what we wrote.
  function restore(json) {
    try {
      var s = JSON.parse(json), out = blank();
      if (!s || !Array.isArray(s.reasons)) return null;
      out.feature = String(s.feature || '').slice(0, 200); out.tips = String(s.tips || '').slice(0, 600);
      s.reasons.slice(0, MOST).forEach(function (r) {
        if (!r || !tidy(r.words, LONG) || !HEFTS.hasOwnProperty(r.heft)) return;
        out.reasons.push({ id: 'r' + out.next, words: tidy(r.words, LONG), heft: r.heft, side: SIDES.hasOwnProperty(r.side) ? r.side : null });
        out.next += 1;
      });
      return out;
    } catch (e) { return null; }
  }

  var api = { SIDES: SIDES, HEFTS: HEFTS, MOST: MOST, LONG: LONG, blank: blank, refuse: refuse, add: add, find: find, remove: remove, placed: placed, lean: lean, leanWords: leanWords, placeWords: placeWords, asText: asText, restore: restore };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.WeighLib = api;
})(typeof window !== 'undefined' ? window : globalThis);
