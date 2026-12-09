// Two people saving one session file (research/drive-content-type/PLAN.md,
// "Editing together"): a three-way merge of the session both started from
// (base), mine, and the one now in Drive (theirs), part by part and field
// by field. Whatever only one side changed is kept; where both changed the
// same field, mine is kept and the field is named in `both`, so the editor
// can say so. Parts are matched by `id` (SessionMerge.ids gives parts
// without one an id). The name, the length, and each `about` field merge the
// same way (PLAN-DESIGN.md, The file). Tested in tools/test/session-merge.test.mjs.
//
// A file may carry top-level keys the editor does not own, such as `runs`
// (PLAN-DESIGN.md, The file): merge carries them, taking `runs` by id.
//
//   SessionMerge.merge(base, mine, theirs) -> { session, both: [labels] }
//   SessionMerge.ids(parts)                -> parts, each with an id
//   SessionMerge.extra(file)               -> its keys other than the plan's
//   SessionMerge.samePlan(a, b)            -> true when only other keys differ
//   SessionMerge.planOf(file)              -> the plan fields alone (what the rooms Worker needs)
//   SessionMerge.runs(mine, theirs)        -> runs by id, later updatedAt wins
//   SessionMerge.saveOver(drive, token, body, id) -> Promise of the file id:
//     replaces file `id`'s plan with `body` through MyDrive.save, keeping the
//     file's other keys and runs; a file that cannot be read or written is
//     left alone and `body` saved anew (MyDrive.put); a conflict is reported
(function (root) {
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function newId() { return 'p' + Math.random().toString(36).slice(2, 10); }
  function ids(parts) {
    var seen = {};
    return (parts || []).map(function (p) {
      if (!p.id || seen[p.id]) p = Object.assign({}, p, { id: newId() });
      seen[p.id] = true;
      return p;
    });
  }
  var PLAN = ['kind', 'version', 'title', 'length', 'about', 'parts'];
  function extra(file) {
    var out = {};
    Object.keys(file || {}).forEach(function (k) { if (PLAN.indexOf(k) < 0) out[k] = file[k]; });
    return out;
  }
  function planOf(file) { var out = {}; PLAN.forEach(function (k) { if (file && file[k] !== undefined) out[k] = file[k]; }); return out; }
  function samePlan(a, b) { return same(planOf(a), planOf(b)); }
  function when(r) { var t = r.updatedAt; return typeof t === 'number' ? t : Date.parse(t) || 0; }
  function runs(mine, theirs) {
    var out = [], at = {};
    [].concat(Array.isArray(mine) ? mine : [], Array.isArray(theirs) ? theirs : []).forEach(function (r) {
      if (!r || !r.id) return;
      if (!(r.id in at)) { at[r.id] = out.length; out.push(r); return; }
      if (when(r) > when(out[at[r.id]])) out[at[r.id]] = r;
    });
    return out;
  }
  function saveOver(drive, token, body, id) {
    if (!id) return drive.put(token, body);
    return drive.save(token, id, body).then(function () { return id; }, function (e) {
      if (e && e.conflict) throw e;
      return drive.put(token, body);
    });
  }
  function byId(parts) { var m = {}; (parts || []).forEach(function (p) { if (p && p.id) m[p.id] = p; }); return m; }

  // One value: the side that changed it wins; both changed differently is a clash.
  function pick(b, m, t, label, both) {
    if (same(m, t)) return m;
    if (same(m, b)) return t;
    if (same(t, b)) return m;
    both.push(label);
    return m;
  }

  function mergePart(b, m, t, both) {
    var name = (m.title || t.title || m.kind);
    if (!b) { if (!same(m, t)) both.push(name); return m; }
    var out = {}, keys = {};
    [b, m, t].forEach(function (o) { Object.keys(o).forEach(function (k) { keys[k] = true; }); });
    Object.keys(keys).forEach(function (k) {
      var v = pick(b[k], m[k], t[k], name, both);
      if (v !== undefined) out[k] = v;
    });
    return out;
  }

  // The session's "Before the session" fields, each picked on its own. A side
  // without an about (a file from before it existed) counts as an empty one.
  var ABOUT = { outcomes: ['the outcomes', []], before: ['what to do before', ''], items: ['what to open before', []], purpose: ['the purpose', ''], who: ['who it is for', ''], good: ['what is good to know', ''], notes: ['the notes', ''] };
  function mergeAbout(b, m, t, both) {
    b = b && typeof b === 'object' ? b : {}; m = m && typeof m === 'object' ? m : {}; t = t && typeof t === 'object' ? t : {};
    var out = {}, keys = {};
    Object.keys(ABOUT).concat(Object.keys(b), Object.keys(m), Object.keys(t)).forEach(function (k) { keys[k] = true; });
    Object.keys(keys).forEach(function (k) {
      var d = ABOUT[k], empty = d ? d[1] : undefined;
      var fill = function (v) { return v === undefined ? empty : v; };
      var v = pick(fill(b[k]), fill(m[k]), fill(t[k]), d ? d[0] : 'the ' + k, both);
      // A field no copy has stays absent, so an older file reads as unchanged.
      if (v !== undefined && (k in b || k in m || k in t || !same(v, empty))) out[k] = v;
    });
    return out;
  }

  function merge(base, mine, theirs) {
    base = base || { parts: [] };
    var both = [];
    var B = byId(base.parts), M = byId(mine.parts), T = byId(theirs.parts);
    var title = pick(base.title, mine.title, theirs.title, 'the name', both);
    var kept = {};
    Object.keys(Object.assign({}, B, M, T)).forEach(function (id) {
      var b = B[id], m = M[id], t = T[id];
      if (m && t) kept[id] = mergePart(b, m, t, both);
      else if (m && !t) { if (!b) kept[id] = m; else if (!same(m, b)) { kept[id] = m; both.push(m.title || m.kind); } }
      else if (t && !m) { if (!b) kept[id] = t; else if (!same(t, b)) { kept[id] = t; both.push(t.title || t.kind); } }
    });
    // Order: whoever reordered the parts they share with the base sets it;
    // the other side's new parts go after the part they followed.
    var order = function (s) { return (s.parts || []).map(function (p) { return p.id; }).filter(function (id) { return B[id]; }); };
    var baseOrder = (base.parts || []).map(function (p) { return p.id; });
    var lead = same(order(mine), baseOrder.filter(function (id) { return M[id]; })) ? theirs : mine;
    var other = lead === mine ? theirs : mine;
    var list = (lead.parts || []).map(function (p) { return p.id; }).filter(function (id) { return kept[id]; });
    (other.parts || []).forEach(function (p, i) {
      if (!kept[p.id] || list.indexOf(p.id) >= 0) return;
      var before = i > 0 ? other.parts[i - 1].id : null, at = before ? list.indexOf(before) : -1;
      list.splice(at + 1, 0, p.id);
    });
    var session = Object.assign({}, theirs, mine, { title: title, parts: list.map(function (id) { return kept[id]; }) });
    if (base.length !== undefined || mine.length !== undefined || theirs.length !== undefined) {
      session.length = pick(base.length === undefined ? 60 : base.length, mine.length === undefined ? 60 : mine.length, theirs.length === undefined ? 60 : theirs.length, 'the length', both);
    }
    if (mine.about || theirs.about) session.about = mergeAbout(base.about, mine.about, theirs.about, both);
    if (mine.runs || theirs.runs) session.runs = runs(mine.runs, theirs.runs);
    return { session: session, both: both.filter(function (x, i) { return both.indexOf(x) === i; }) };
  }

  var lib = { merge: merge, ids: ids, extra: extra, samePlan: samePlan, planOf: planOf, runs: runs, saveOver: saveOver };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.SessionMerge = lib;
})(typeof globalThis !== 'undefined' ? globalThis : this);
