// Write to everyone: a leader's own mail opens with the members in Bcc and
// the link in the body, in words the leader can change (research/cohorts/
// GOOGLE-COHORT-DESIGN.md, A6 and B7; Ben's decision, December 14, 2026:
// "Write to everyone ... opens the leader's own mail with members in Bcc.
// Nothing is sent by the site"). The addresses are read only when the leader
// presses the button, never kept in the page. Tested in
// tools/test/notice-lib.test.mjs.
(function (root) {
  // Mail programs and browsers cut a mailto link somewhere past 2,000
  // characters, so a longer list is copied instead.
  var LIMIT = 1900;
  var ADDRESS = /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/;

  function clean(list) {
    var seen = {}, out = [];
    (list || []).forEach(function (a) {
      var t = String(a || '').trim().toLowerCase();
      if (ADDRESS.test(t) && t.length <= 254 && !seen[t]) { seen[t] = true; out.push(t); }
    });
    return out;
  }
  function part(s) { return encodeURIComponent(s).replace(/%40/g, '@').replace(/%2C/g, ','); }

  // -> { addresses: [..], href, copyHref, fits }. When every address fits in
  // one link, `href` has them in Bcc. When not, `href` has none, `fits` is
  // false, and the page copies `addresses` for the leader to paste in Bcc.
  function message(o) {
    var addresses = clean(o.addresses);
    var tail = '&subject=' + part(o.subject || '') + (o.body ? '&body=' + part(o.body) : '');
    var full = 'mailto:?bcc=' + addresses.map(part).join(',') + tail;
    var fits = addresses.length > 0 && full.length <= (o.limit || LIMIT);
    return { addresses: addresses, fits: fits, href: fits ? full : 'mailto:?' + tail.slice(1) };
  }

  function inviteBody(title, url) {
    return 'You are invited to ' + title + '. Join with your Google account here:\n\n' + url;
  }
  function pollBody(what, url) {
    return 'When can you meet for ' + what + '? Please answer here:\n\n' + url;
  }

  function surveyBody(title, url) {
    return 'Please tell us what you thought of ' + title + '. It takes a few minutes, and your answers are confidential:\n\n' + url;
  }

  var lib = { clean: clean, message: message, inviteBody: inviteBody, pollBody: pollBody, surveyBody: surveyBody, LIMIT: LIMIT };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.NoticeLib = lib;
})(typeof globalThis !== 'undefined' ? globalThis : this);
