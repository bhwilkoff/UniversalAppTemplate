// Slides from another app, made into Human Shaped slides (research/drive-
// content-type/research-slide-import.md, Ben's answers at its end). Pure:
// pptx-import.js reads the file and hands each slide here as plain data, so
// these rules are tested in tools/test/pptx-import.test.mjs.
//
// A slide is { hidden, texts: [{ ph, x, y, paras: [{ text, lvl }] }], tables: [[[cell]]], notes: [text], picture: alt|null }
//   A SmartArt diagram arrives as a text shape of its words; a table as rows of cells.
//   charts: [{ kind: 'bar'|'line'|'pie', names: [category], series: [{ name, values: [number] }] }]
//   A text shape may be numbered (numbered: true); a paragraph may carry links: [url].
//   ph: the placeholder type ('title', 'ctrTitle', 'subTitle', 'body', ...) or ''.
//
// The rules (Ben, December 2, 2026: "We are attempting to provide better
// teaching and learning practices rather than replicating the overly wordy
// slides of powerpoint or Google Slides"): the title is kept word for word;
// up to four points stay as points; five to eight become a kinetic slide that
// shows them one at a time; past eight, the rest go to the spoken words, as do
// sub-points; the slide's own notes are its spoken words. No words are ever
// rewritten. A slide that changed shape is flagged for a look.
(function (root) {
  var SKIP = { dt: 1, sldNum: 1, ftr: 1, hdr: 1, sldImg: 1 };
  var MOST_POINTS = 4, MOST_KINETIC = 8, MOST_WORDS = 25;

  function clean(t) {
    // Lines that would read as deck syntax keep their words without the marks.
    return String(t || '').replace(/\s+/g, ' ').trim().replace(/^(#+|>+|-{3,}|`{3,})\s*/, '');
  }
  // A picture's description, unless it is only the file it came from.
  function alt(t) {
    t = clean(t).replace(/[\[\]]/g, '');
    return /^([a-z]:)?[\\/]|[\\/].*\.\w{2,4}$|^[\w ().-]+\.(png|jpe?g|gif|bmp|tiff?|emf|wmf|webp)$/i.test(t) ? '' : t;
  }
  function titleOf(s) {
    var t = s.texts.filter(function (x) { return x.ph === 'title' || x.ph === 'ctrTitle'; })[0];
    return t ? clean(t.paras.map(function (p) { return p.text; }).join(' ')) : '';
  }

  // One slide's deck text, and whether it needs a look.
  function slide(s) {
    var title = titleOf(s), isCover = s.texts.some(function (x) { return x.ph === 'ctrTitle'; });
    var sub = s.texts.filter(function (x) { return x.ph === 'subTitle'; }).map(function (x) { return x.paras.map(function (p) { return clean(p.text); }).filter(Boolean).join(' '); }).filter(Boolean);
    var body = s.texts.filter(function (x) { return !SKIP[x.ph] && x.ph !== 'title' && x.ph !== 'ctrTitle' && x.ph !== 'subTitle'; })
      .slice().sort(function (a, b) { return (a.y - b.y) || (a.x - b.x); });
    var points = [], spoken = [], changed = [];
    // Two text boxes side by side (they overlap top to bottom) are two columns.
    var cols = body.filter(function (x) { return x.paras.some(function (p) { return clean(p.text); }); });
    var two = cols.length === 2 && cols[0].ph !== '' && cols[1].ph !== '' && Math.abs(cols[0].x - cols[1].x) > 0 && Math.abs(cols[0].y - cols[1].y) < Math.max(1, Math.abs(cols[0].x - cols[1].x)) ? cols.slice().sort(function (a, b) { return a.x - b.x; }) : null;
    var numbered = body.some(function (x) { return x.numbered; });
    body.forEach(function (x) {
      x.paras.forEach(function (p) {
        var t = clean(p.text); if (!t) return;
        if (p.lvl > 0) { spoken.push(t); if (changed.indexOf('sub') < 0) changed.push('sub'); } else points.push(t);
        (p.links || []).forEach(function (u) { spoken.push(t + ': ' + u); });
      });
    });
    // A slide with no title takes its first line as one, word for word.
    if (!title && points.length) title = points.shift();
    // A paragraph is something to say, not something to read on a slide.
    var said = points.filter(function (t) { return t.split(' ').length > MOST_WORDS; });
    if (said.length) { points = points.filter(function (t) { return said.indexOf(t) < 0; }); spoken = said.concat(spoken); changed.push('long'); }
    var lines = [];
    if (title) lines.push('## ' + title + (isCover && !points.length ? ' {.title}' : ''));
    if (isCover && !points.length) sub.forEach(function (t) { lines.push('', t); });
    else if (sub.length) points = sub.concat(points);
    // A slide holds one block: a table, when it has one, is it, and then
    // only four points stay (the rest are spoken words) rather than a kinetic slide.
    var table = (s.tables || []).filter(function (t) { return t.length && t[0].length; })[0];
    var chart = !table && (s.charts || []).filter(function (c) { return c.names.length && c.series.length; })[0];
    if (two && title && !table && !chart && !isCover) {
      // Each column keeps up to four of its own points; the rest are spoken.
      var side = function (x) {
        var out = x.paras.filter(function (p) { return !p.lvl; }).map(function (p) { return clean(p.text); }).filter(Boolean)
          .filter(function (t) { return t !== title && t.split(' ').length <= MOST_WORDS; });
        if (out.length > MOST_POINTS) { spoken = spoken.concat(out.slice(MOST_POINTS)); changed.push('long'); }
        return out.slice(0, MOST_POINTS);
      };
      var left = side(two[0]), right = side(two[1]);
      if (left.length && right.length) {
        lines[0] = lines[0] + ' {.two}';
        lines.push('');
        left.forEach(function (t) { lines.push('- ' + t); });
        lines.push('', '|', '');
        right.forEach(function (t) { lines.push('- ' + t); });
        points = [];
      }
    }
    if ((table || chart) && points.length > MOST_POINTS) { spoken = points.slice(MOST_POINTS).concat(spoken); points = points.slice(0, MOST_POINTS); changed.push('long'); }
    if (points.length > MOST_KINETIC) { spoken = points.slice(MOST_KINETIC).concat(spoken); points = points.slice(0, MOST_KINETIC); changed.push('long'); }
    if (points.length > MOST_POINTS) {
      // A numbered list is steps in order: a path, stop by stop.
      lines.push('', '```kinetic', '---', 'kind: ' + (numbered ? 'path' : 'stack'), '---');
      points.forEach(function (t) { lines.push('- ' + t); });
      lines.push('```');
      changed.push('kinetic');
    } else if (points.length) {
      lines.push('');
      points.forEach(function (t) { lines.push('- ' + t); });
    }
    if (table) {
      var cell = function (c) { return clean(c).replace(/\|/g, '/') || ' '; }, width = table[0].length;
      lines.push('', '```sheet', table[0].map(cell).join(' | '), table[0].map(function () { return '---'; }).join(' | '));
      table.slice(1).forEach(function (r) { var row = r.slice(0, width); while (row.length < width) row.push(''); lines.push(row.map(cell).join(' | ')); });
      lines.push('```');
      if ((s.tables || []).length > 1) changed.push('tables');
    }
    if (chart) {
      // A chart draws from the numbers saved in the file, its kind kept
      // where the slides can draw it (bars, a line, or a pie).
      var sers = chart.kind === 'pie' ? chart.series.slice(0, 1) : chart.series.slice(0, 4);
      var hc = function (c) { return clean(c).replace(/\|/g, '/').replace(/:/g, ' ') || ' '; };
      lines.push('', '```sheet', '---', 'chart: ' + chart.kind, '---',
        [' '].concat(sers.map(function (x, i) { return hc(x.name || 'Series ' + (i + 1)) + ':number'; })).join(' | ').replace(/^ /, 'Name'),
        ['---'].concat(sers.map(function () { return '---'; })).join(' | '));
      chart.names.forEach(function (n, i) { lines.push([hc(n)].concat(sers.map(function (x) { var v = x.values[i]; return v == null || isNaN(v) ? '' : String(+(+v).toPrecision(6)); })).join(' | ')); });
      lines.push('```');
      if (chart.series.length > sers.length || (s.charts || []).length > 1) changed.push('chart');
    }
    var picture = !chart && s.picture != null ? '![' + alt(s.picture) + '](' + (s.pictureUrl || 'about:blank') + ')' : '';
    // A kinetic slide carries pictures only on its points, so its picture
    // goes on a picture slide of its own just before it, under its title.
    var before = '';
    if (picture && changed.indexOf('kinetic') >= 0) { before = (title ? '## ' + title + '\n\n' : '') + picture + '\n\n---\n\n'; changed.push('picture'); }
    else if (picture) lines.push('', picture);
    var notes = (s.notes || []).map(clean).filter(Boolean).concat(spoken);
    if (notes.length) { lines.push(''); notes.forEach(function (t) { lines.push('> ' + t); }); }
    return { text: (before + lines.join('\n')).trim(), look: changed, count: before ? 2 : 1 };
  }

  // The whole deck: its slides in order, hidden ones left out and counted.
  function deck(slides) {
    var out = [], looks = [], hidden = 0, made = 0;
    (slides || []).forEach(function (s) {
      if (s.hidden) { hidden += 1; return; }
      var r = slide(s);
      if (!r.text) return;
      made += r.count;
      // The slide to look at is the last one this source slide made.
      if (r.look.length) looks.push({ n: made, why: r.look });
      out.push(r.text);
    });
    return { text: out.join('\n\n---\n\n'), slides: made, hidden: hidden, looks: looks };
  }

  var lib = { slide: slide, deck: deck, clean: clean, alt: alt, MOST_POINTS: MOST_POINTS, MOST_KINETIC: MOST_KINETIC };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.PptxImportLib = lib;
})(typeof globalThis !== 'undefined' ? globalThis : this);
