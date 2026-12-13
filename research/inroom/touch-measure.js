// Touch measurement for any page (research/inroom/TOUCH-DESIGN.md).
//
// Paste this whole file into the DevTools console of the page you want to
// check (or run it as a DevTools Snippet), then read the tables it prints.
// It changes nothing on the page unless you ask for the overlay.
//
//   TouchMeasure.run()                       this page, as it is now
//   TouchMeasure.run({ overlay: true })      also outline each problem in red
//   TouchMeasure.run({ group: '[data-kind]' })  name each target's section
//   TouchMeasure.clear()                     take the outlines away
//   TouchMeasure.widths('/room/?K7M2&in=room', [320, 375, 390, 430, 768, 1024])
//       loads the address in a same-origin iframe of each width, waits, and
//       measures inside each (a desktop or headless Chrome window cannot be
//       made narrower than about 500 px, but an iframe can). Returns a
//       promise of every report; the tables print as each one finishes.
//
// What it reports, and the line it holds each to:
//   - every visible interactive element's rendered size in CSS pixels;
//     under 44 x 44 is flagged (Apple HIG 44 pt; WCAG 2.5.5 AAA 44 px),
//     under 24 x 24 is flagged as failing WCAG 2.5.8 AA, unless it is a
//     link inside a sentence (2.5.8's inline exception);
//   - any two interactive elements closer than 8 px edge to edge
//     (web.dev and Material: about 8 px between targets), nested ones and
//     ones scrolled out of their scrolling box excepted (scrolledAway);
//   - text inputs, textareas, and selects whose font size is under 16 px
//     (iOS Safari zooms the page when one of these is focused);
//   - horizontal overflow: the page scrolling sideways, and the elements
//     that poke past the right edge;
//   - what the device says it is: hover, any-hover, pointer, any-pointer,
//     reduced motion, color scheme, the viewport meta tag;
//   - from the page's own style sheets (same-origin only): rules that use
//     100vh, :hover rules not guarded by (hover: hover), and fixed or sticky
//     elements, with whether any rule mentions safe-area insets.
(function (root) {
  var MIN = 44, AA = 24, GAP = 8, INPUT_PX = 16;
  var SEL = [
    'a[href]', 'button', 'input:not([type="hidden"])', 'select', 'textarea', 'summary',
    '[role="button"]', '[role="link"]', '[role="tab"]', '[role="checkbox"]', '[role="radio"]',
    '[role="switch"]', '[role="menuitem"]', '[role="option"]', '[role="slider"]',
    '[tabindex]:not([tabindex="-1"])', '[contenteditable="true"]', 'label[for]'
  ].join(',');
  var marks = [];

  function visible(el, win) {
    if (!el.getClientRects().length) return false;
    var cs = win.getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) return false;
    var r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    var d = el.closest('details:not([open])');
    if (d && !(el.tagName === 'SUMMARY' && el.parentElement === d)) return false;
    return true;
  }
  // Clickable things that are not semantic controls: a cursor that says so.
  function pointy(el, win) {
    var c = win.getComputedStyle(el).cursor;
    return c === 'pointer' || c === 'crosshair' || c === 'grab' || c === 'move';
  }
  function name(el) {
    var t = (el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('placeholder') || el.textContent || el.value || '').replace(/\s+/g, ' ').trim();
    var id = el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).slice(0, 3).join('.') : '');
    return { tag: id, text: t.slice(0, 40) };
  }
  // A link inside running text (WCAG 2.5.8's inline exception).
  function inline(el, win) {
    if (el.tagName !== 'A' && !el.classList.contains('text-button')) return false;
    var p = el.parentElement;
    if (!p) return false;
    var disp = win.getComputedStyle(el).display;
    if (disp !== 'inline') return false;
    var txt = Array.prototype.some.call(p.childNodes, function (n) { return n.nodeType === 3 && n.textContent.trim().length > 2; });
    return txt;
  }
  // The part of an element its scrolling ancestors let show; null when none.
  function shown(el, win) {
    var r = el.getBoundingClientRect(), box = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    for (var p = el.parentElement; p && p !== win.document.body; p = p.parentElement) {
      var cs = win.getComputedStyle(p);
      if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
      var c = p.getBoundingClientRect();
      box = { left: Math.max(box.left, c.left), top: Math.max(box.top, c.top), right: Math.min(box.right, c.right), bottom: Math.min(box.bottom, c.bottom) };
    }
    return box.right - box.left > 0.5 && box.bottom - box.top > 0.5 ? box : null;
  }
  function gap(a, b) {
    var dx = Math.max(0, Math.max(a.left, b.left) - Math.min(a.right, b.right));
    var dy = Math.max(0, Math.max(a.top, b.top) - Math.min(a.bottom, b.bottom));
    return Math.round(Math.sqrt(dx * dx + dy * dy) * 10) / 10;
  }
  function media(win) {
    var q = function (m) { try { return win.matchMedia(m).matches; } catch (e) { return null; } };
    var vp = win.document.querySelector('meta[name="viewport"]');
    return {
      width: win.innerWidth, height: win.innerHeight, dpr: win.devicePixelRatio,
      visualViewport: win.visualViewport ? Math.round(win.visualViewport.width) + ' x ' + Math.round(win.visualViewport.height) + ' at ' + win.visualViewport.scale : 'none',
      'hover: hover': q('(hover: hover)'), 'hover: none': q('(hover: none)'), 'any-hover: hover': q('(any-hover: hover)'),
      'pointer: coarse': q('(pointer: coarse)'), 'pointer: fine': q('(pointer: fine)'), 'any-pointer: coarse': q('(any-pointer: coarse)'),
      'prefers-reduced-motion: reduce': q('(prefers-reduced-motion: reduce)'), 'prefers-color-scheme: dark': q('(prefers-color-scheme: dark)'),
      'orientation: landscape': q('(orientation: landscape)'),
      viewportMeta: vp ? vp.getAttribute('content') : 'MISSING'
    };
  }
  function sheets(doc, win) {
    var out = { vh100: [], hoverUnguarded: [], safeArea: 0, unreadable: 0 };
    function walk(rules, guarded) {
      Array.prototype.forEach.call(rules, function (r) {
        if (r.cssRules && r.media) return walk(r.cssRules, guarded || /hover:\s*hover|any-hover:\s*hover/.test(r.media.mediaText));
        if (r.cssRules && r.conditionText !== undefined) return walk(r.cssRules, guarded);
        var t = r.cssText || '';
        if (/(^|[^d\w])100vh/.test(t)) out.vh100.push(t.slice(0, 120));
        if (/safe-area-inset/.test(t)) out.safeArea++;
        if (!guarded && r.selectorText && /:hover/.test(r.selectorText)) out.hoverUnguarded.push(r.selectorText.slice(0, 120));
      });
    }
    Array.prototype.forEach.call(doc.styleSheets, function (s) {
      try { walk(s.cssRules, false); } catch (e) { out.unreadable++; }
    });
    var stuck = [];
    doc.querySelectorAll('body *').forEach(function (el) {
      var p = win.getComputedStyle(el).position;
      if ((p === 'fixed' || p === 'sticky') && visible(el, win)) {
        var r = el.getBoundingClientRect();
        stuck.push({ el: name(el).tag, position: p, top: Math.round(r.top), bottom: Math.round(win.innerHeight - r.bottom), height: Math.round(r.height) });
      }
    });
    out.fixedOrSticky = stuck;
    return out;
  }

  function run(opts) {
    opts = opts || {};
    var win = opts.win || root, doc = win.document, label = opts.label || (win.innerWidth + ' px');
    var seen = new Set(), els = [];
    doc.querySelectorAll(SEL).forEach(function (el) { if (visible(el, win)) { seen.add(el); els.push(el); } });
    doc.querySelectorAll('body *').forEach(function (el) {
      if (seen.has(el) || !pointy(el, win) || !visible(el, win)) return;
      // Only the outermost of a run of pointer-cursor elements counts.
      if (el.parentElement && pointy(el.parentElement, win) && el.parentElement.closest(SEL)) return;
      if (el.closest(SEL)) return;
      seen.add(el); els.push(el);
    });
    var rows = els.map(function (el) {
      var r = el.getBoundingClientRect(), n = name(el), cs = win.getComputedStyle(el);
      var isInline = inline(el, win), vis = shown(el, win);
      var g = opts.group ? el.closest(opts.group) : null;
      var row = { group: g ? (g.getAttribute('data-kind') || g.id || g.className) : '', el: n.tag, text: n.text, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, font: cs.fontSize, inline: isInline, offscreen: !vis, _r: vis || r, _el: el, problems: [] };
      if (!isInline && (r.width < MIN || r.height < MIN)) row.problems.push(r.width < AA || r.height < AA ? 'under 24 (fails WCAG 2.5.8)' : 'under 44');
      var typing = (el.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|reset|range|color|file|image)$/i.test(el.type)) || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable;
      if (typing && parseFloat(cs.fontSize) < INPUT_PX) row.problems.push('input font ' + cs.fontSize + ' (iOS zooms under 16px)');
      if (r.right > win.innerWidth + 0.5) row.problems.push('past the right edge');
      return row;
    });
    for (var i = 0; i < rows.length; i++) {
      for (var j = i + 1; j < rows.length; j++) {
        var a = rows[i], b = rows[j];
        if (a._el.contains(b._el) || b._el.contains(a._el)) continue;
        if (a.inline || b.inline || a.offscreen || b.offscreen) continue;
        var g = gap(a._r, b._r);
        if (g < GAP) {
          var overlap = g === 0 && !(a._r.right <= b._r.left || b._r.right <= a._r.left || a._r.bottom <= b._r.top || b._r.bottom <= a._r.top);
          var w = (overlap ? 'overlaps ' : g + ' px from ');
          a.problems.push(w + b.el + ' "' + b.text.slice(0, 16) + '"');
          b.problems.push(w + a.el + ' "' + a.text.slice(0, 16) + '"');
        }
      }
    }
    var de = doc.documentElement, body = doc.body;
    var sideways = Math.max(de.scrollWidth, body ? body.scrollWidth : 0) - de.clientWidth;
    var poking = [];
    doc.querySelectorAll('body *').forEach(function (el) {
      if (!visible(el, win)) return;
      var r = el.getBoundingClientRect();
      if (r.right > win.innerWidth + 1 && r.left < win.innerWidth) {
        var clipped = false, p = el.parentElement;
        while (p && p !== body) { var o = win.getComputedStyle(p).overflowX; if (o !== 'visible') { clipped = true; break; } p = p.parentElement; }
        if (!clipped) poking.push({ el: name(el).tag, right: Math.round(r.right), text: name(el).text });
      }
    });
    var report = {
      label: label,
      media: media(win),
      targets: rows.map(function (r) { return { group: r.group, el: r.el, text: r.text, w: r.w, h: r.h, font: r.font, inline: r.inline, scrolledAway: r.offscreen, problems: r.problems.join('; ') }; }),
      failing: rows.filter(function (r) { return r.problems.length; }).length,
      total: rows.length,
      overflow: { scrollsSideways: sideways > 0 ? sideways + ' px' : false, poking: poking.slice(0, 20) },
      sheets: sheets(doc, win)
    };
    if (opts.overlay) rows.forEach(function (r) {
      if (!r.problems.length) return;
      var m = doc.createElement('div');
      m.setAttribute('data-touch-measure', '');
      m.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483647;outline:2px solid #d00;background:rgba(221,0,0,.12);font:10px/1.1 system-ui;color:#d00;';
      m.style.left = r._r.left + 'px'; m.style.top = r._r.top + 'px'; m.style.width = r._r.width + 'px'; m.style.height = r._r.height + 'px';
      m.textContent = Math.round(r.w) + 'x' + Math.round(r.h);
      doc.body.appendChild(m); marks.push(m);
    });
    if (!opts.quiet && root.console) {
      console.group('TouchMeasure ' + label + ': ' + report.failing + ' of ' + report.total + ' targets with problems');
      console.table(report.media);
      console.table(report.targets);
      console.log('Sideways scroll:', report.overflow.scrollsSideways, report.overflow.poking);
      console.log('100vh rules:', report.sheets.vh100.length, report.sheets.vh100);
      console.log(':hover rules not inside (hover: hover):', report.sheets.hoverUnguarded.length);
      console.log('Rules naming a safe-area inset:', report.sheets.safeArea, ' Unreadable sheets:', report.sheets.unreadable);
      console.table(report.sheets.fixedOrSticky);
      console.groupEnd();
    }
    return report;
  }
  function clear() { marks.forEach(function (m) { m.remove(); }); marks = []; }

  // Each width in an iframe of its own, measured once the page settles.
  function widths(url, list, o) {
    o = o || {};
    list = list || [320, 375, 390, 430, 768, 1024];
    var height = o.height || 800, wait = o.wait || 4000, out = [];
    return list.reduce(function (p, w) {
      return p.then(function () {
        return new Promise(function (done) {
          var f = document.createElement('iframe');
          f.style.cssText = 'position:fixed;left:0;top:0;border:0;background:#fff;z-index:2147483646;width:' + w + 'px;height:' + height + 'px;';
          f.src = url;
          f.onload = function () {
            setTimeout(function () {
              try { out.push(run({ win: f.contentWindow, label: w + ' px', overlay: o.overlay, quiet: o.quiet })); }
              catch (e) { out.push({ label: w + ' px', error: String(e) }); }
              if (!o.keep) f.remove();
              done();
            }, wait);
          };
          document.body.appendChild(f);
        });
      });
    }, Promise.resolve()).then(function () { return out; });
  }

  root.TouchMeasure = { run: run, clear: clear, widths: widths, MIN: MIN, GAP: GAP };
})(typeof window !== 'undefined' ? window : this);
