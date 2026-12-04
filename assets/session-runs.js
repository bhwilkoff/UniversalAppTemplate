// One run's record in its session's own .humanshaped file (Ben, December 4,
// 2026: a record "within the single .humanshaped file ... for each time that
// the session has been run"; PLAN-DESIGN.md, The file). The add-on's panel
// owns its own run and nothing else: this upserts that run into `runs` by id
// with a fresh `updatedAt` and leaves the plan and every other key as Drive
// has them, through MyDrive.save's read, merge, write, and check.
//
//   SessionRuns.write(token, fileId, run, { keep }?) -> Promise<{ revision, file }>
//
// Safe to call once a minute: it remembers the file as it last wrote it, so
// an unchanged run costs nothing and an unchanged file is not downloaded;
// calls for one file run one after another. `keep` pins the written revision
// in Drive's version history (the run's final save only).
(function (root) {
  function drive() { return root.MyDrive || (typeof require === 'function' ? require('./my-drive.js').MyDrive : null); }
  var held = {}, queue = {};
  function when(r) { var t = r && r.updatedAt; return typeof t === 'number' ? t : Date.parse(t) || 0; }
  function bare(r) { var c = Object.assign({}, r); delete c.updatedAt; return JSON.stringify(c); }
  function find(file, id) { return ((file && file.runs) || []).filter(function (r) { return r && r.id === id; })[0] || null; }
  function upsert(file, run) {
    var list = Array.isArray(file.runs) ? file.runs.slice() : [], i = -1;
    list.forEach(function (r, n) { if (r && r.id === run.id) i = n; });
    if (i >= 0) list[i] = run; else list.push(run);
    return Object.assign({}, file, { runs: list });
  }
  // The run, stamped later than any copy of it already in the file, so a
  // merge by updatedAt (SessionMerge.runs) always keeps this one.
  function into(file, run) {
    var old = find(file, run.id), t = Math.max(Date.now(), old ? when(old) + 1 : 0);
    return upsert(file, Object.assign({}, run, { updatedAt: new Date(t).toISOString() }));
  }
  function once(token, fileId, run, opts) {
    var h = held[fileId], had = h && find(h.file, run.id);
    if (h && !h.dirty && had && bare(had) === bare(run) && !opts.keep) return Promise.resolve({ revision: h.revision, file: h.file });
    return drive().save(token, fileId, h ? into(h.file, run) : null, {
      knownRevision: h ? h.revision : null, media: true, keep: !!opts.keep,
      merge: function (theirs) { return into(theirs, run); }
    }).then(function (r) {
      held[fileId] = { revision: r.revision, file: r.file };
      return { revision: r.revision, file: r.file };
    }, function (e) {
      // After a conflict, what this tab wrote last is the head and the other
      // copies are merged into e.file: the next call writes them all back.
      if (e && e.conflict) held[fileId] = { revision: e.revision, file: e.file, dirty: true };
      else delete held[fileId];
      throw e;
    });
  }
  function write(token, fileId, run, opts) {
    if (!fileId || !run || !run.id) return Promise.reject(new Error('A run needs its file and an id.'));
    var next = (queue[fileId] || Promise.resolve()).catch(function () {}).then(function () { return once(token, fileId, run, opts || {}); });
    queue[fileId] = next;
    return next;
  }
  function forget(fileId) { if (fileId) delete held[fileId]; else held = {}; }

  var lib = { write: write, forget: forget };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.SessionRuns = lib;
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this);
