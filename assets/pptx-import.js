// Reading a PowerPoint file (.pptx) in the browser, with nothing sent
// anywhere but the person's own Drive (for pictures). A .pptx is a zip of
// XML: the zip is read here with the browser's own DecompressionStream and
// the XML with DOMParser, and each slide is handed to PptxImportLib as plain
// data (research/drive-content-type/research-slide-import.md).
//
//   PptxImport.read(file, { upload(blob, name) -> Promise<url> }) -> Promise<{ text, slides, hidden, looks }>
(function (root) {
  // ---- the zip: its central directory, then each wanted entry -------------
  function u16(v, o) { return v.getUint16(o, true); }
  function u32(v, o) { return v.getUint32(o, true); }
  function entries(buf) {
    var v = new DataView(buf), end = -1;
    for (var i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) if (u32(v, i) === 0x06054b50) { end = i; break; }
    if (end < 0) {
      var head = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
      // An older PowerPoint file (.ppt) is not a zip at all.
      if (head[0] === 0xD0 && head[1] === 0xCF && head[2] === 0x11 && head[3] === 0xE0) throw new Error('That is an older PowerPoint file (.ppt). Open it in PowerPoint, Keynote, or Google Slides, save it as .pptx, and import that.');
      throw new Error(head[0] === 0x50 && head[1] === 0x4B ? 'That file could not be opened. It may be damaged; try saving it again as .pptx.' : 'That file is not a PowerPoint file.');
    }
    var count = u16(v, end + 10), at = u32(v, end + 16), map = {}, dec = new TextDecoder();
    for (var n = 0; n < count; n++) {
      if (u32(v, at) !== 0x02014b50) break;
      var method = u16(v, at + 10), size = u32(v, at + 20), nameLen = u16(v, at + 28), extra = u16(v, at + 30), comment = u16(v, at + 32), local = u32(v, at + 42);
      var name = dec.decode(new Uint8Array(buf, at + 46, nameLen));
      map[name] = { method: method, size: size, local: local };
      at += 46 + nameLen + extra + comment;
    }
    return map;
  }
  function bytes(buf, e) {
    var v = new DataView(buf), start = e.local + 30 + u16(v, e.local + 26) + u16(v, e.local + 28);
    var data = new Uint8Array(buf, start, e.size);
    if (e.method === 0) return Promise.resolve(data);
    if (e.method !== 8) return Promise.reject(new Error('Part of that file is packed in a way this cannot read.'));
    var s = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Response(s).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }

  function read(file, o) {
    o = o || {};
    var L = root.PptxImportLib;
    if (/\.key$/i.test(file.name || '')) return Promise.reject(new Error('Keynote files cannot be read here. In Keynote, choose File, Export To, PowerPoint, then import that file.'));
    if (/\.pdf$/i.test(file.name || '') || file.type === 'application/pdf') return pdf(file, o);
    return file.arrayBuffer().then(function (buf) {
      var zip = entries(buf), dec = new TextDecoder();
      function text(name) { return zip[name] ? bytes(buf, zip[name]).then(function (b) { return dec.decode(b); }) : Promise.resolve(''); }
      function xml(name) { return text(name).then(function (t) { return t ? new DOMParser().parseFromString(t, 'application/xml') : null; }); }
      function rels(name) {
        var dir = name.replace(/[^/]*$/, ''), relName = dir + '_rels/' + name.slice(dir.length) + '.rels';
        return xml(relName).then(function (d) {
          var out = {};
          if (d) Array.prototype.forEach.call(d.getElementsByTagName('Relationship'), function (r) {
            var t = r.getAttribute('Target') || '', path = r.getAttribute('TargetMode') === 'External' ? t : /^\//.test(t) ? t.slice(1) : resolve(dir, t);
            out[r.getAttribute('Id')] = { type: (r.getAttribute('Type') || '').split('/').pop(), path: path };
          });
          return out;
        });
      }
      if (!zip['ppt/presentation.xml']) throw new Error('That file is not a PowerPoint file.');
      return Promise.all([xml('ppt/presentation.xml'), rels('ppt/presentation.xml')]).then(function (x) {
        var order = Array.prototype.map.call(all(x[0], 'sldId'), function (s) { var r = x[1][s.getAttribute('r:id') || attrNS(s, 'id')]; return r && r.path; }).filter(Boolean);
        return order.reduce(function (p, path, i) {
          return p.then(function (list) { return oneSlide(path, i).then(function (s) { list.push(s); return list; }); });
        }, Promise.resolve([]));
      }).then(function (slides) { return L.deck(slides); });

      function oneSlide(path, i) {
        return Promise.all([xml(path), rels(path)]).then(function (x) {
          var d = x[0], r = x[1], s = { hidden: d.documentElement.getAttribute('show') === '0', texts: [], tables: [], charts: [], notes: [], picture: null };
          // Charts, from the numbers each chart part keeps for itself.
          var charts = all(d, 'chart').filter(function (c) { return c.namespaceURI && /chart$/.test(c.namespaceURI); }).map(function (c) {
            var rel = r[c.getAttribute('r:id') || attrNS(c, 'id')];
            return rel ? xml(rel.path).then(function (cd) { var g = chartOf(cd); if (g) s.charts.push(g); }) : Promise.resolve();
          });
          // Tables, as rows of cell words.
          Array.prototype.forEach.call(all(d, 'tbl'), function (t) {
            s.tables.push(Array.prototype.map.call(all(t, 'tr'), function (tr) {
              // A cell merged into the one before it is null; merged from above, empty.
              return Array.prototype.map.call(all(tr, 'tc'), function (tc) { return tc.getAttribute('hMerge') === '1' ? null : tc.getAttribute('vMerge') === '1' ? '' : Array.prototype.map.call(all(tc, 't'), function (n) { return n.textContent; }).join(' '); });
            }));
          });
          // SmartArt keeps its words in a diagram part: they come in as points.
          var diagrams = Array.prototype.map.call(all(d, 'relIds'), function (ri) {
            var rel = r[ri.getAttribute('r:dm') || attrNS(ri, 'dm')];
            return rel ? xml(rel.path).then(function (dd) {
              if (!dd) return;
              var words = Array.prototype.filter.call(all(dd, 'pt'), function (pt) { var ty = pt.getAttribute('type'); return !ty || ty === 'node'; })
                .map(function (pt) { return Array.prototype.map.call(all(pt, 't'), function (n) { return n.textContent; }).join(' '); }).filter(function (w) { return w.trim(); });
              if (words.length) s.texts.push({ ph: '', x: 0, y: 1e12, paras: words.map(function (w) { return { text: w, lvl: 0 }; }) });
            }) : Promise.resolve();
          });
          Array.prototype.forEach.call(all(d, 'sp'), function (sp) {
            var ph = all(sp, 'ph')[0], off = all(sp, 'off')[0];
            var paras = [];
            Array.prototype.forEach.call(all(sp, 'p'), function (p) {
              var pPr = all(p, 'pPr')[0], t = Array.prototype.map.call(all(p, 't'), function (n) { return n.textContent; }).join('');
              var links = all(p, 'hlinkClick').map(function (h) { var q = r[h.getAttribute('r:id') || attrNS(h, 'id')]; return q && /^https?:\/\//i.test(q.path) ? q.path : null; }).filter(Boolean)
                .filter(function (u, k, arr) { return arr.indexOf(u) === k; });
              paras.push({ text: t, lvl: pPr && pPr.getAttribute('lvl') ? +pPr.getAttribute('lvl') : 0, links: links });
            });
            if (paras.some(function (p) { return p.text.trim(); })) s.texts.push({ ph: ph ? (ph.getAttribute('type') || 'body') : '', x: off ? +off.getAttribute('x') : 0, y: off ? +off.getAttribute('y') : 0, paras: paras, numbered: all(sp, 'buAutoNum').length > 0 });
          });
          // The largest picture on the slide, if it is one a browser can show.
          var best = null;
          Array.prototype.forEach.call(all(d, 'pic'), function (pic) {
            var blip = all(pic, 'blip')[0], ext = all(pic, 'ext')[0], pr = all(pic, 'cNvPr')[0];
            var rid = blip && (blip.getAttribute('r:embed') || attrNS(blip, 'embed')), rel = rid && r[rid];
            if (!rel || !/\.(png|jpe?g|gif|webp)$/i.test(rel.path)) return;
            var area = ext ? (+ext.getAttribute('cx')) * (+ext.getAttribute('cy')) : 0;
            if (!best || area > best.area) best = { area: area, path: rel.path, alt: (pr && (pr.getAttribute('descr') || pr.getAttribute('title'))) || '' };
          });
          var notesRel = Object.keys(r).map(function (k) { return r[k]; }).filter(function (q) { return q.type === 'notesSlide'; })[0];
          var notes = notesRel ? xml(notesRel.path).then(function (nd) {
            if (!nd) return;
            Array.prototype.forEach.call(all(nd, 'sp'), function (sp) {
              var ph = all(sp, 'ph')[0];
              if (!ph || ph.getAttribute('type') !== 'body') return;
              Array.prototype.forEach.call(all(sp, 'p'), function (p) { var t = Array.prototype.map.call(all(p, 't'), function (n) { return n.textContent; }).join(''); if (t.trim()) s.notes.push(t); });
            });
          }) : Promise.resolve();
          var pic = best && !s.hidden && o.upload ? bytes(buf, zip[best.path] || { size: 0 }).then(function (b) {
            var type = /\.png$/i.test(best.path) ? 'image/png' : /\.gif$/i.test(best.path) ? 'image/gif' : /\.webp$/i.test(best.path) ? 'image/webp' : 'image/jpeg';
            return o.upload(new Blob([b], { type: type }), 'Slide ' + (i + 1) + ' ' + best.path.split('/').pop());
          }).then(function (url) { s.picture = best.alt; s.pictureUrl = url; }, function () {}) : Promise.resolve();
          return Promise.all([notes, pic].concat(diagrams, charts)).then(function () { return s; });
        });
      }
    });
  }
  // A chart part's kind, category names, and series of numbers.
  var KIND = { barChart: 'bar', bar3DChart: 'bar', lineChart: 'line', line3DChart: 'line', areaChart: 'line', area3DChart: 'line', scatterChart: 'line', radarChart: 'line', pieChart: 'pie', pie3DChart: 'pie', doughnutChart: 'pie', ofPieChart: 'pie' };
  function chartOf(cd) {
    if (!cd) return null;
    var plot = all(cd, 'plotArea')[0]; if (!plot) return null;
    var kindEl = Array.prototype.filter.call(plot.children, function (n) { return KIND[n.localName]; })[0]; if (!kindEl) return null;
    function cache(n) {
      var out = [];
      if (n) all(n, 'pt').forEach(function (pt) { var v = all(pt, 'v')[0]; out[+pt.getAttribute('idx') || 0] = v ? v.textContent : ''; });
      return out;
    }
    var names = [], series = [];
    all(kindEl, 'ser').forEach(function (ser) {
      var kids = function (local) { return Array.prototype.filter.call(ser.children, function (n) { return n.localName === local; })[0]; };
      var cat = cache(kids('cat') || kids('xVal')), val = cache(kids('val') || kids('yVal')), tx = kids('tx');
      if (cat.length > names.length) names = cat;
      series.push({ name: tx ? Array.prototype.map.call(all(tx, 'v').concat(all(tx, 't')), function (n) { return n.textContent; }).join(' ').trim() : '', values: val.map(function (v) { return v === '' || v == null ? null : +v; }) });
    });
    if (!names.length && series.length) names = series[0].values.map(function (_, i) { return String(i + 1); });
    return series.length ? { kind: KIND[kindEl.localName], names: names.map(function (n) { return n == null ? '' : n; }), series: series } : null;
  }
  // A PDF: each page a picture slide, its description the page's own words
  // (the author's, never ours). pdf.js is the version the board loads.
  var PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js';
  var PDFJS_WORKER = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
  var MOST_PAGES = 60, pdfReady = null;
  function loadPdfJs() {
    if (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions.workerSrc) return Promise.resolve(window.pdfjsLib);
    if (pdfReady) return pdfReady;
    pdfReady = new Promise(function (yes, no) {
      var s = document.createElement('script');
      s.src = PDFJS; s.crossOrigin = 'anonymous';
      s.onload = function () {
        fetch(PDFJS_WORKER).then(function (r) { return r.blob(); }).then(function (b) {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(b);
          yes(window.pdfjsLib);
        }, no);
      };
      s.onerror = function () { pdfReady = null; no(new Error('The PDF reader did not load. Try again.')); };
      document.head.appendChild(s);
    });
    return pdfReady;
  }
  function pdf(file, o) {
    if (!o.upload) return Promise.reject(new Error('A PDF needs Google Drive to keep its pages.'));
    return loadPdfJs().then(function (lib) {
      return file.arrayBuffer().then(function (buf) { return lib.getDocument({ isEvalSupported: false, data: buf }).promise; });
    }).then(function (doc) {
      // Pages render one after another; up to four go to Drive at once.
      var n = Math.min(doc.numPages, MOST_PAGES), out = [], texts = [], i = 1, flying = [], done = 0;
      function next() {
        if (i > n) return Promise.all(flying);
        return doc.getPage(i).then(function (page) {
          var base = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: Math.min(3, 1600 / base.width) });
          var c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
          var ctx = c.getContext('2d'); ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height);
          return Promise.all([
            page.render({ canvasContext: ctx, viewport: vp }).promise.then(function () { return new Promise(function (y) { c.toBlob(y, 'image/jpeg', 0.85); }); }),
            page.getTextContent().then(function (t) { return t.items.map(function (x) { return x.str; }).join(' '); }, function () { return ''; })
          ]).then(function (got) {
            var at = i - 1; texts[at] = got[1];
            var up = o.upload(got[0], 'Page ' + i + ' of ' + String(file.name || 'slides').replace(/\.pdf$/i, '') + '.jpg', true).then(function (url) {
              out[at] = root.PptxImportLib.pageSlide(got[1], url);
              done += 1; if (o.progress) o.progress(done, n);
            });
            flying.push(up); i++;
            return (flying.length >= 4 ? flying.shift() : Promise.resolve()).then(next);
          });
        });
      }
      return next().then(function () {
        var looks = doc.numPages > n ? [{ n: n, why: ['pages'] }] : [];
        return { text: out.join('\n\n---\n\n'), slides: out.length, minutes: root.PptxImportLib.pdfSlides(texts), hidden: 0, looks: looks, pages: doc.numPages > n ? doc.numPages - n : 0 };
      });
    });
  }
  function all(d, local) { return d ? Array.prototype.slice.call(d.getElementsByTagNameNS('*', local)) : []; }
  function attrNS(n, local) { for (var i = 0; i < n.attributes.length; i++) if (n.attributes[i].localName === local) return n.attributes[i].value; return null; }
  function resolve(dir, t) {
    var parts = (dir + t).split('/'), out = [];
    parts.forEach(function (p) { if (p === '..') out.pop(); else if (p && p !== '.') out.push(p); });
    return out.join('/');
  }

  root.PptxImport = { read: read };
})(typeof window !== 'undefined' ? window : this);
