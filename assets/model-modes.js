// The three ways an Ideas at Play model is used in a part (ADDON-DESIGN.md,
// "Interactive models"; research/sessions-loop/R2-ideasatplay.md, section 9).
// Every word for them is here and nowhere else, because Ben has not settled
// the names yet. No DOM and no network, so each rule is tested
// (tools/test/model-modes.test.mjs).
(function (root) {
  var USES = ['lead', 'together', 'own'];
  var WORDS = {
    lead: 'The leader shows it',
    together: 'One model everyone shares',
    own: 'A copy for each person',
    // Under a model a learner cannot move, on their own stage.
    watching: 'The leader is showing this.',
    letGo: 'Let everyone try it',
    takeBack: 'Take it back',
    noCopy: 'This model cannot be shared or saved, so each person has their own copy, unsaved.'
  };
  // Where Let everyone try it goes: each person continues from where the
  // leader stopped, as Ideas at Play's "Continue from a room" does.
  var LET_GO_TO = 'own';
  var MAX = 20000;
  var LICENSE = 'https://creativecommons.org/licenses/by/4.0/';
  var PLAY = /^https:\/\/ideasatplay\.org\/play\/([a-z0-9-]{1,140})\?v=(\d{1,4})$/;

  // A part or a room's page names its use; an older one says only together.
  function useOf(x) {
    if (!x) return 'own';
    if (USES.indexOf(x.use) >= 0) return x.use;
    return x.together === true ? 'together' : 'own';
  }
  function nameOf(use) { return WORDS[USES.indexOf(use) >= 0 ? use : 'own']; }

  // What this person's stage does with the model: send its changes to the
  // room, follow the room's state, refuse every touch, and keep it as work.
  function roleOf(use, leading) {
    if (use === 'lead') return leading ? { send: true, follow: false, lock: false, save: false } : { send: false, follow: true, lock: true, save: false };
    if (use === 'together') return { send: true, follow: true, lock: false, save: false };
    return { send: false, follow: false, lock: false, save: true };
  }

  // Keys that belong to one viewer and never travel or count as work: the
  // text size each person chose, and who is typing right now.
  function personal(k) { return k === 'scale' || /^typing_/.test(k); }
  function parse(s) {
    if (typeof s !== 'string' || !s || s.length > MAX) return null;
    try { var o = JSON.parse(s); return o && typeof o === 'object' && !Array.isArray(o) ? o : null; } catch (e) { return null; }
  }
  function strip(o, keep) {
    var out = {};
    Object.keys(o).forEach(function (k) { if (!personal(k) || (keep && k === 'scale')) out[k] = o[k]; });
    return out;
  }
  // The room's state as a follower takes it in, or null when there is
  // nothing new for this stage (the same sequence it already has).
  function toFollow(role, mstate, seen) {
    if (!role || !role.follow || !mstate || typeof mstate.state !== 'string' || !mstate.state || mstate.seq === seen) return null;
    var o = parse(mstate.state);
    return o ? JSON.stringify(strip(o, false)) : null;
  }

  // A change this stage sends to the room, or null: only in a role that
  // sends, and never a change that differs only in this viewer's own keys,
  // which would bounce between stages forever.
  function toSend(role, stateJson, last) {
    if (!role || !role.send) return null;
    var o = parse(stateJson);
    if (!o) return null;
    var s = JSON.stringify(strip(o, false));
    return s === last ? null : s;
  }

  function modelOf(url) { var x = PLAY.exec(String(url || '')); return x ? { slug: x[1], v: +x[2] } : null; }
  // One person's own copy, as it is saved: the model and version it belongs
  // to, and its state without the viewer's passing keys.
  function record(url, stateJson, now) {
    var m = modelOf(url), o = parse(stateJson);
    if (!m || !o) return null;
    var rec = { slug: m.slug, v: m.v, state: strip(o, true), updated: new Date(now || Date.now()).toISOString() };
    return JSON.stringify(rec).length <= MAX ? rec : null;
  }
  // A saved copy goes back only into the same model at the same version,
  // since a newer version may read the same state differently.
  function restorable(rec, url) {
    var m = modelOf(url);
    if (!m || !rec || rec.slug !== m.slug || rec.v !== m.v || !rec.state || typeof rec.state !== 'object') return null;
    var s = JSON.stringify(rec.state);
    return s.length <= MAX ? s : null;
  }
  function storeKey(url) { var m = modelOf(url); return m ? 'hs-model-copy:' + m.slug + '@' + m.v : null; }

  function savedLine(n) {
    n = Math.max(0, Math.floor(Number(n) || 0));
    return n === 0 ? 'No copies saved yet' : n === 1 ? '1 has their own copy saved' : n + ' have their own copy saved';
  }
  // The leader's one press while a model is up, and where it goes.
  function nextUse(use) { return use === 'lead' ? { label: WORDS.letGo, use: LET_GO_TO } : { label: WORDS.takeBack, use: 'lead' }; }

  // CC BY 4.0's credit: creator, source, the license linked, and whether
  // this copy was changed (every copy carrying our bridge is).
  function credit(c, url, changed) {
    if (!c) return null;
    var m = modelOf(url);
    return { title: c.title, url: c.url, by: (c.author ? ' by ' + c.author : '') + (m ? ', version ' + m.v : '') + ', Ideas at Play, ', license: 'CC BY 4.0', licenseUrl: LICENSE, changed: changed ? ', changed' : '' };
  }

  root.ModelModes = { USES: USES, WORDS: WORDS, LET_GO_TO: LET_GO_TO, MAX: MAX, LICENSE: LICENSE, useOf: useOf, nameOf: nameOf, roleOf: roleOf, toFollow: toFollow, toSend: toSend, modelOf: modelOf, record: record, restorable: restorable, storeKey: storeKey, savedLine: savedLine, nextUse: nextUse, credit: credit };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.ModelModes;
})(typeof window !== 'undefined' ? window : this);
