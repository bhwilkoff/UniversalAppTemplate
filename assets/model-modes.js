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
    noCopy: 'This model cannot be shared or saved, so each person has their own copy, unsaved.',
    // A learner's saved copy, under the visibility marker (ui.js), and the
    // leader's list of everyone's (Ben, December 3, 2026: "Yes, like workbooks").
    yourCopy: 'Your copy',
    theirCopies: 'Everyone’s copies',
    backToYours: 'Back to yours'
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
  // A leader opening a learner's saved copy reads it on their own stage
  // alone: nothing is sent, followed, or saved, and it is locked.
  function roleOf(use, leading, peeking) {
    if (peeking) return { send: false, follow: false, lock: true, save: false };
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
  // Which use the picker's radios show: how the model up now is used (page,
  // the room's page while a model is up), else the host's last pick, else
  // the default. A redraw must never show another use than the one running.
  function pickerUse(page, remembered) { return page ? useOf(page) : USES.indexOf(remembered) >= 0 ? remembered : 'own'; }
  // Whether this person's panel tells the call's room, again, that they have
  // a copy saved (the room counts each person once, so telling it twice is
  // harmless). room: the room as RoomClient has it; last: { key, at } from
  // the last time. Not only once per model: a room that ended and started
  // again forgets its count while the model's version stays the same, so a
  // panel that told it once would never be counted (seen in a real call,
  // December 3, 2026: "1 has their own copy saved" never came).
  var RECOUNT_MS = 20000;
  function countDue(room, url, hasCopy, last, now) {
    var m = modelOf(url), up = room && room.page ? modelOf(room.page.url) : null;
    if (!m || !hasCopy || !room || room.mcopies == null || !up || up.slug !== m.slug || up.v !== m.v || useOf(room.page) !== 'own') return null;
    var key = m.slug + '@' + m.v + '#' + (room.page.v || 0);
    if (last && last.key === key && now - last.at < RECOUNT_MS) return null;
    return { key: key, at: now };
  }
  // The mark under a learner's copy open on a leader's stage.
  function theirs(name) { return (String(name || '').trim() || 'Someone') + '’s copy.'; }
  // Saved copies (model_copies rows: user_id, value, updated_at) as named
  // rows, by name. With a url, only the copies of that model at that
  // version, the ones a stage can open (restorable).
  function copies(rows, nameOf, url) {
    var m = url ? modelOf(url) : null;
    if (url && !m) return [];
    return (rows || []).filter(function (r) {
      var c = r && r.value;
      return c && typeof c.slug === 'string' && (!m || (c.slug === m.slug && c.v === m.v && restorable(c, url) !== null));
    }).map(function (r) {
      return { user: r.user_id, name: (nameOf && nameOf(r.user_id)) || 'Someone', slug: r.value.slug, v: r.value.v, updated: r.updated_at || r.value.updated || null, copy: r.value };
    }).sort(function (a, b) { return a.name.toLowerCase().localeCompare(b.name.toLowerCase()) || a.slug.localeCompare(b.slug); });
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

  root.ModelModes = { USES: USES, WORDS: WORDS, LET_GO_TO: LET_GO_TO, MAX: MAX, LICENSE: LICENSE, useOf: useOf, nameOf: nameOf, roleOf: roleOf, theirs: theirs, copies: copies, pickerUse: pickerUse, countDue: countDue, RECOUNT_MS: RECOUNT_MS, toFollow: toFollow, toSend: toSend, modelOf: modelOf, record: record, restorable: restorable, storeKey: storeKey, savedLine: savedLine, nextUse: nextUse, credit: credit };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.ModelModes;
})(typeof window !== 'undefined' ? window : this);
