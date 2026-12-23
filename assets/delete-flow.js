// Deleting what you lead, from each thing's own page and from /teach/clean-up/
// (migration 20261215010000; words in delete-lib.js). Two steps: ask() counts
// what goes and shows the confirm; run() does the deletion. A cohort's
// pictures and board files are removed first, since once the cohort is gone
// nobody could, and its GitHub repository is archived, never deleted.
(function () {
  var L = window.DeleteLib, U = window.UI;
  if (!L || !U) return;

  function cohortRow(db, id) {
    return db.from('cohorts').select('github_repo').eq('id', id).maybeSingle().then(function (r) { return r.data || null; });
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

  // Deletes. The database writes down what is left to do outside it (files,
  // the repository, calendar events) as the rows go, so nothing is touched
  // unless the deletion happened. Resolves { counts }.
  function run(db, kind, id) {
    var rpc = L.RPC[kind];
    var args = {}; args[rpc.arg] = id;
    return db.rpc(rpc.fn, args).then(function (r) {
      if (r.error) throw r.error;
      if (kind === 'cohort' && window.HS && window.HS.forgetRoles) window.HS.forgetRoles();
      return { counts: r.data, note: null };
    });
  }

  window.DeleteFlow = { ask: ask, run: run, preview: preview };
})();
