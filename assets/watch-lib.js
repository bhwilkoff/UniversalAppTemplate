// The weekly watch's pure parts (supabase/functions/watch): what to ask OSV
// about, how to read its answer, what an alert says, and which backups to
// keep. No network and no Deno here, so node's tests run it as it ships.
(function (root) {
  'use strict';
  var LOCKFILES = ['tools/board/package-lock.json', 'tools/credential/package-lock.json'];
  var KEEP_BACKUPS = 8;

  // package-lock.json (v2/v3) to OSV queries: one per installed package.
  function queriesFromLock(lockText) {
    var lock = JSON.parse(lockText), out = [];
    var pk = lock.packages || {};
    Object.keys(pk).forEach(function (path) {
      if (!path) return;
      var p = pk[path], name = p.name || path.split('node_modules/').pop();
      if (!name || !p.version || p.link) return;
      out.push({ package: { ecosystem: 'npm', name: name }, version: p.version });
    });
    return out;
  }

  // OSV's querybatch answer (same order as the queries) to a short finding list.
  function findingsFromOsv(queries, results) {
    var found = [];
    (results || []).forEach(function (r, i) {
      var vulns = (r && r.vulns) || [];
      if (vulns.length) found.push({ name: queries[i].package.name, version: queries[i].version, ids: vulns.map(function (v) { return v.id; }) });
    });
    return found;
  }

  function scanIssue(file, found, when) {
    var lines = found.map(function (f) { return '- ' + f.name + ' ' + f.version + ': ' + f.ids.join(', '); });
    return { title: 'Watch: ' + found.length + ' known vulnerabilit' + (found.length === 1 ? 'y' : 'ies') + ' in ' + file, body: when + '\n\n' + lines.join('\n') + '\n\nSource: OSV, read from the site branch. Fix each package. Run the tests. Push. Close this issue.' };
  }

  function failureIssue(task, message, when) {
    return { title: 'Watch: ' + task + ' failed', body: when + '\n\n' + task + ' did not finish: ' + message + '\n\nNothing was lost by this alone. Read the watch logs in Supabase. Fix the cause. Close this issue.' };
  }

  function backupName(date) { return 'db-' + date.toISOString().slice(0, 10) + '.json.gz'; }

  // Of the files in the bucket, which to delete: all but the newest KEEP_BACKUPS.
  function backupsToDelete(names) {
    var mine = names.filter(function (n) { return /^db-\d{4}-\d{2}-\d{2}\.json\.gz$/.test(n); }).sort();
    return mine.slice(0, Math.max(0, mine.length - KEEP_BACKUPS));
  }

  var api = { LOCKFILES: LOCKFILES, KEEP_BACKUPS: KEEP_BACKUPS, queriesFromLock: queriesFromLock, findingsFromOsv: findingsFromOsv, scanIssue: scanIssue, failureIssue: failureIssue, backupName: backupName, backupsToDelete: backupsToDelete };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.WatchLib = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
