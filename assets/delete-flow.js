// Deleting what you lead, from each thing's own page and from /teach/clean-up/
// (migration 20261215010000; words in delete-lib.js). Two steps: ask() counts
// what goes and shows the confirm; run() does the deletion. A cohort's
// pictures and board files are removed first, since once the cohort is gone
// nobody could, and its GitHub repository is archived, never deleted.
(function () {
  var L = window.DeleteLib, U = window.UI;
  if (!L || !U) return;

  function removeBoardFiles(db, column, value) {
    var store = db.storage.from('board-files');
    return db.from('boards').select('id, cohort_id').eq(column, value).then(function (b) {
      return Promise.all(((b && b.data) || []).map(function (board) {
        var folder = board.cohort_id + '/' + board.id;
        return store.list(folder, { limit: 1000 }).then(function (l) {
          var names = ((l && l.data) || []).map(function (f) { return folder + '/' + f.name; });
          return names.length ? store.remove(names) : null;
        });
      }));
    }).catch(function () {});
  }

  function cohortRow(db, id) {
    return db.from('cohorts').select('github_repo, status').eq('id', id).maybeSingle().then(function (r) { return r.data || null; });
  }

  function preview(db, kind, id) {
    return db.rpc('deletion_preview', { kind: kind, thing: id }).then(function (r) {
      if (r.error) throw r.error;
      return r.data;
    });
  }

  // Counts what goes and asks. Resolves true or false; rejects when the
  // person may not delete it.
  function ask(db, kind, id, title) {
    return preview(db, kind, id).then(function (counts) {
      return (kind === 'cohort' ? cohortRow(db, id) : Promise.resolve(null)).then(function (row) {
        return U.confirm(L.confirmFor(kind, title, counts, { archived: !!(row && row.github_repo) }));
      });
    });
  }

  function archive(db, id, row) {
    var finished = row.status === 'finished' ? Promise.resolve() : db.from('cohorts').update({ status: 'finished' }).eq('id', id).then(function (r) { if (r.error) throw r.error; });
    return finished.then(function () {
      return db.functions.invoke('cohort-access', { body: { action: 'archive', cohort_id: id } });
    }).then(function (a) { return a && a.error ? 'The repository was not archived.' : null; }, function () { return 'The repository was not archived.'; });
  }

  // Deletes. Resolves { counts, note }, note being anything that did not go
  // as asked (the repository not archived).
  function run(db, kind, id) {
    var rpc = L.RPC[kind];
    return preview(db, kind, id).then(function () {
      if (kind === 'cohort') {
        return Promise.all([
          cohortRow(db, id),
          window.DeckPictures ? window.DeckPictures.forgetCohort(db, id) : null,
          removeBoardFiles(db, 'cohort_id', id)
        ]).then(function (x) { return x[0] && x[0].github_repo ? archive(db, id, x[0]) : null; });
      }
      if (kind === 'session') return removeBoardFiles(db, 'session_id', id).then(function () { return null; });
      return null;
    }).then(function (note) {
      var args = {}; args[rpc.arg] = id;
      return db.rpc(rpc.fn, args).then(function (r) {
        if (r.error) throw r.error;
        if (kind === 'cohort' && window.HS && window.HS.forgetRoles) window.HS.forgetRoles();
        return { counts: r.data, note: note || null };
      });
    });
  }

  window.DeleteFlow = { ask: ask, run: run, preview: preview };
})();
