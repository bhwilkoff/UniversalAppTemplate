// Two people saving one session file (research/drive-content-type/PLAN.md,
// "Editing together"): a three-way merge of the session both started from
// (base), mine, and the one now in Drive (theirs), part by part and field
// by field. Whatever only one side changed is kept; where both changed the
// same field, mine is kept and the field is named in `both`, so the editor
// can say so. Parts are matched by `id` (SessionMerge.ids gives parts
// without one an id). Tested in tools/test/session-merge.test.mjs.
//
//   SessionMerge.merge(base, mine, theirs) -> { session, both: [labels] }
//   SessionMerge.ids(parts)                -> parts, each with an id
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
    return { session: session, both: both.filter(function (x, i) { return both.indexOf(x) === i; }) };
  }

  var lib = { merge: merge, ids: ids };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.SessionMerge = lib;
})(typeof globalThis !== 'undefined' ? globalThis : this);
