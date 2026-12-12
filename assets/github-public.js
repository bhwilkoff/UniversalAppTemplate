// What a slide shows from a public GitHub repository, read straight from GitHub
// by the leader's own browser, for a session that has no cohort to ask. One
// read a slide; the words ride to every stage inside the deck the leader
// sends (SlidesLib.deck), so nobody else asks GitHub anything. The same shapes
// as the github-read function gives a cohort (supabase/functions/github-read).
(function (root) {
  var REPO = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
  var asking = {};
  function get(path, raw) {
    return fetch('https://api.github.com' + path, { headers: { Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' } })
      .then(function (r) { return r.status === 200 ? (raw ? r.text() : r.json()) : null; });
  }
  function by(x) { return (x && x.user && x.user.login) || 'someone'; }
  function read(spec) {
    var repo = spec.repo, show = spec.show;
    if (!REPO.test(repo)) return Promise.resolve({ error: 'Name a repository like owner/name.' });
    return get('/repos/' + repo).then(function (about) {
      if (!about) return { error: 'That repository could not be found, or it is private.' };
      if (about.private) return { error: 'Only public repositories can be shown here.' };
      if (show === 'issues') return get('/repos/' + repo + '/issues?state=open&per_page=20').then(function (r) {
        return { rows: (Array.isArray(r) ? r : []).filter(function (x) { return !x.pull_request; }).slice(0, 6).map(function (x) { return { n: x.number, title: String(x.title).slice(0, 300), by: by(x), url: x.html_url }; }) };
      });
      if (show === 'pulls') return get('/repos/' + repo + '/pulls?state=open&per_page=8').then(function (r) {
        return { rows: (Array.isArray(r) ? r : []).slice(0, 6).map(function (x) { return { n: x.number, title: String(x.title).slice(0, 300), by: by(x), url: x.html_url }; }) };
      });
      if (show === 'commits') return get('/repos/' + repo + '/commits?per_page=6').then(function (r) {
        return { rows: (Array.isArray(r) ? r : []).map(function (x) {
          return { title: String(x.commit.message).split('\n')[0].slice(0, 300), by: (x.author && x.author.login) || (x.commit.author && x.commit.author.name) || 'someone', url: x.html_url };
        }) };
      });
      if (show === 'readme') return get('/repos/' + repo + '/readme', true).then(function (t) { return { text: t ? String(t).slice(0, 3000) : '' }; });
      return { about: { name: about.full_name, description: about.description || '', stars: about.stargazers_count, issues: about.open_issues_count } };
    });
  }
  // Resolves true when something new arrived, so the caller can send the deck again.
  function preload(text) {
    var L = root.SlidesLib;
    if (!L) return Promise.resolve(false);
    var wanted = L.ghSpecs(text).filter(function (s) { return s.repo && !L.ghHas(s.key) && !asking[s.key]; });
    if (!wanted.length) return Promise.resolve(false);
    return Promise.all(wanted.map(function (s) {
      asking[s.key] = true;
      return read(s).then(function (d) { L.ghHold(s.key, d); }, function () {
        L.ghHold(s.key, { error: 'GitHub could not be read just now.' });
        setTimeout(function () { L.ghDrop(s.key); }, 30000);
      }).then(function () { delete asking[s.key]; });
    })).then(function () { return true; });
  }
  var lib = { preload: preload, read: read };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.GitHubPublic = lib;
})(typeof globalThis !== 'undefined' ? globalThis : this);
