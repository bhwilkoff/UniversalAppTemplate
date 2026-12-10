// What people open before a session (PLAN-DESIGN.md, Before the session):
// Drive items chosen in Google's picker and links typed in, each a row with
// its kind's icon. Pure, so the plan page and the stage read it the same way.
// A part's Open during this part (PLAN-DESIGN.md) is the same list, at most 6.
//   PreworkLib.clean(items, most?) -> at most 12 (or most) { kind, title, url, id?, type? }
//   PreworkLib.link(text)   -> an item from a typed address, or null
//   PreworkLib.icon(item)   -> an icon name from the site's sprite
//   PreworkLib.lines(items) -> the invitation's lines
//   PreworkLib.row(item)    -> the one row every page draws: its kind's icon
//                              and its name, opening it in a new tab (a <li>)
(function (root) {
  var MAX = 12, PART_MAX = 6;
  function safeUrl(u) {
    var s = String(u || '').trim();
    if (!/^https?:\/\//i.test(s)) s = /^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(s) ? 'https://' + s : '';
    try { var x = new URL(s); return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : ''; } catch (e) { return ''; }
  }
  function clean(items, most) {
    return (Array.isArray(items) ? items : []).map(function (it) {
      if (!it || typeof it !== 'object') return null;
      var url = safeUrl(it.url);
      if (!url) return null;
      var out = { kind: it.kind === 'drive' ? 'drive' : 'link', title: String(it.title || '').replace(/\s+/g, ' ').trim().slice(0, 120) || hostOf(url), url: url };
      if (out.kind === 'drive') { if (it.id) out.id = String(it.id).slice(0, 80); if (it.type) out.type = String(it.type).slice(0, 120); }
      return out;
    }).filter(Boolean).slice(0, most > 0 ? Math.min(most, MAX) : MAX);
  }
  function hostOf(url) { try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return url; } }
  function link(text) { var url = safeUrl(text); return url ? { kind: 'link', title: hostOf(url), url: url } : null; }
  function icon(it) {
    var t = (it && it.type) || '';
    if (!it || it.kind !== 'drive') return 'link';
    if (/presentation/.test(t)) return 'presentation';
    if (/spreadsheet|csv|excel/.test(t)) return 'table';
    if (/^image\//.test(t)) return 'image';
    if (/^video\//.test(t)) return 'video-camera';
    if (/folder/.test(t)) return 'folder-open';
    return 'book-open-text';
  }
  function lines(items) { return clean(items).map(function (it) { return '• ' + it.title + ': ' + it.url; }); }
  function row(it) {
    var doc = root.document, li = doc.createElement('li'), a = doc.createElement('a');
    li.className = 'open-item';
    if (root.UI) li.appendChild(root.UI.icon(icon(it)));
    a.className = 'open-item-name'; a.textContent = it.title; a.href = it.url; a.target = '_blank'; a.rel = 'noopener';
    li.appendChild(a);
    return li;
  }
  var api = { MAX: MAX, PART_MAX: PART_MAX, clean: clean, link: link, icon: icon, lines: lines, row: row };
  root.PreworkLib = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
