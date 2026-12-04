// Board templates (research/sessions-loop/R3-platforms.md, item 5;
// ADDON-DESIGN.md, "Board templates"; PLAN-DESIGN.md, "Draw together, from
// a template"): what a board starts with, so a part's board opens on its
// prompt and a structure instead of an empty field. A part keeps its choice
// as `board` in its settings ({ shape, labels, marks, prompt }); this file
// turns that into locked Excalidraw elements, the same for the cohort's
// board (/board/), an open room's Draw together (SessionPlan.messages), and
// the editors' pictures of it. Nothing here touches the page, the network,
// or Excalidraw. Tested in tools/test/board-templates-lib.test.mjs.
(function (root) {
  // The four parts of a session (the template's docs/teaching/
  // leading-a-session.md, "The four parts").
  var ROUTINE = ['Your plans from last week', 'Try each app', 'Write your next round', 'Your questions'];

  // labels: how many the leader types, and what each field is called.
  var SHAPES = [
    { key: 'blank', name: 'Blank', labels: [] },
    { key: 'columns', name: 'Two columns', labels: ['Left column', 'Right column'] },
    { key: 'timeline', name: 'Timeline', labels: ['Start', 'End'], marks: true },
    { key: 'map', name: 'Map (2×2)', labels: ['Left', 'Right', 'Bottom', 'Top'] },
    { key: 'parts', name: 'Four parts', labels: ['First part', 'Second part', 'Third part', 'Fourth part'] }
  ];
  var MARKS = { least: 2, most: 12, start: 5 };
  var LABEL_MAX = 60, PROMPT_MAX = 300;

  function shape(key) {
    for (var i = 0; i < SHAPES.length; i++) if (SHAPES[i].key === key) return SHAPES[i];
    return null;
  }
  function str(v, n) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n); }

  // A part's setting as kept, or null for a blank board (nothing to keep).
  function clean(v) {
    if (!v || typeof v !== 'object') return null;
    var s = shape(v.shape);
    if (!s || s.key === 'blank') return null;
    var given = Array.isArray(v.labels) ? v.labels : [];
    var labels = s.labels.map(function (x, i) { return str(given[i], LABEL_MAX); });
    var out = { shape: s.key };
    if (labels.some(Boolean)) out.labels = labels;
    if (s.marks) {
      var m = Math.round(Number(v.marks));
      out.marks = m >= MARKS.least && m <= MARKS.most ? m : MARKS.start;
    }
    var p = str(v.prompt, PROMPT_MAX);
    if (p) out.prompt = p;
    return out;
  }

  // The first problem with a setting as typed, in a sentence, or null.
  function problem(v) {
    if (v == null) return null;
    if (typeof v !== 'object' || !shape(v.shape)) return 'Choose how the board starts.';
    var labels = v.labels == null ? [] : v.labels;
    if (!Array.isArray(labels) || labels.length > 4) return 'A board takes at most four labels.';
    for (var i = 0; i < labels.length; i++) if (String(labels[i] == null ? '' : labels[i]).length > LABEL_MAX) return 'Keep each label under 60 characters.';
    if (v.marks != null) {
      var m = Number(v.marks);
      if (!Number.isInteger(m) || m < MARKS.least || m > MARKS.most) return 'A timeline has from 2 to 12 marks.';
    }
    if (v.prompt != null && String(v.prompt).length > PROMPT_MAX) return 'Keep the board’s prompt under 300 characters.';
    return null;
  }

  // Four parts' headings when the leader chooses it: the plan's own four parts
  // (its titles, breaks left out) when it has exactly four, or else the
  // routine's.
  function routineHeadings(titles) {
    var t = (titles || []).map(function (x) { return str(x, LABEL_MAX); }).filter(Boolean);
    return t.length === 4 ? t : ROUTINE.slice();
  }

  // What a cohort part's board starts from: its board setting, headed by its
  // own prompt, or for a breakout part by what the rooms are for.
  function fromScene(scene) {
    var c = (scene && scene.config) || {};
    var b = clean(c.board);
    if (!b) return null;
    if (!b.prompt && scene.kind === 'rooms' && c.prompt) b.prompt = str(c.prompt, PROMPT_MAX);
    return b;
  }

  // ------------------------------------------------------------------
  // The elements. The field (1160 by about 410 with a one-line prompt) is
  // sized for Meet's stage beside a tile (about 765 by 430, less the board's
  // toolbars): the board fits it at 60 percent, the largest of Excalidraw's
  // steps that holds it, so a note's words stay readable. Every element is locked, so
  // drawing and notes never move it (a leader can unlock one from its menu),
  // and every id is fixed and begins tpl-, so two people laying the same
  // template on the same empty board make one copy, and BoardLib.noteSpot
  // reads the rectangles as the frames a note starts in, under their label
  // (noteTop).
  // ------------------------------------------------------------------
  var W = 1160, H = 354, GAP = 20, INK = '#1e1e1e', LABEL = '#1f4d3a', NOTE_TOP = 56;
  var DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

  function wrap(words, width) {
    var lines = [], cur = '';
    String(words || '').split(/\s+/).filter(Boolean).forEach(function (w) {
      if (cur && (cur + ' ' + w).length > width) { lines.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w;
    });
    if (cur) lines.push(cur);
    return lines.length ? lines : [''];
  }

  function elements(v, now) {
    var b = clean(v);
    if (!b) return [];
    var at = now == null ? 0 : now, n = 0, out = [];
    var labels = b.labels || [];
    function base(type, x, y, w, h, extra) {
      var e = {
        id: 'tpl-' + b.shape + '-' + n, type: type, x: x, y: y, width: w, height: h, angle: 0,
        strokeColor: INK, backgroundColor: 'transparent', fillStyle: 'solid', strokeWidth: 2, strokeStyle: 'solid',
        roughness: 1, opacity: 100, groupIds: ['tpl-' + b.shape], frameId: null, roundness: type === 'rectangle' ? { type: 3 } : null,
        seed: 3000 + n, version: 1, versionNonce: 4000 + n, isDeleted: false, boundElements: null, updated: at,
        link: null, locked: true, index: 'a' + DIGITS[n]
      };
      n++;
      return Object.assign(e, extra || {});
    }
    // Text, sized by its letters the way BoardLib's frames are; Excalidraw
    // measures it again in its own lettering when it draws.
    function text(x, y, words, size, color, maxW, align) {
      var lines = wrap(words, Math.max(4, Math.floor(maxW / (size * 0.55))));
      var w = Math.min(maxW, Math.max.apply(null, lines.map(function (l) { return l.length; })) * size * 0.55);
      var e = base('text', align === 'right' ? x - w : align === 'center' ? x - w / 2 : x, y, w, lines.length * size * 1.25);
      return Object.assign(e, {
        strokeColor: color, text: lines.join('\n'), originalText: lines.join('\n'), fontSize: size, fontFamily: 5,
        textAlign: align || 'left', verticalAlign: 'top', containerId: null, autoResize: true, lineHeight: 1.25
      });
    }
    function line(x, y, dx, dy, ends, width) {
      return base(ends ? 'arrow' : 'line', x, y, Math.abs(dx), Math.abs(dy), {
        points: [[0, 0], [dx, dy]], lastCommittedPoint: null, startBinding: null, endBinding: null,
        startArrowhead: ends === 'both' ? 'arrow' : null, endArrowhead: ends ? 'arrow' : null,
        strokeWidth: width || 2, roundness: null, elbowed: false
      });
    }
    var top = 0;
    if (b.prompt) {
      var head = text(0, 0, b.prompt, 32, INK, W);
      out.push(head);
      top = head.height + 16;
    }
    if (b.shape === 'columns') {
      var cw = (W - GAP) / 2;
      [0, 1].forEach(function (i) {
        var x = i * (cw + GAP);
        out.push(base('rectangle', x, top, cw, H, { customData: { noteTop: NOTE_TOP } }));
        if (labels[i]) out.push(text(x + 16, top + 14, labels[i], 24, LABEL, cw - 32));
      });
    } else if (b.shape === 'parts') {
      var pw = (W - GAP) / 2, ph = (H - GAP) / 2;
      [0, 1, 2, 3].forEach(function (i) {
        var x = (i % 2) * (pw + GAP), y = top + Math.floor(i / 2) * (ph + GAP);
        out.push(base('rectangle', x, y, pw, ph, { customData: { noteTop: NOTE_TOP } }));
        if (labels[i]) out.push(text(x + 16, y + 14, labels[i], 24, LABEL, pw - 32));
      });
    } else if (b.shape === 'timeline') {
      var y0 = top + H / 2, left = 30, span = W - 60, marks = b.marks;
      out.push(line(0, y0, W, 0, 'end', 3));
      for (var i = 0; i < marks; i++) out.push(line(left + i * span / (marks - 1), y0 - 18, 0, 36, null, 2));
      if (labels[0]) out.push(text(left, y0 + 30, labels[0], 24, LABEL, W / 2 - 60));
      if (labels[1]) out.push(text(left + span, y0 + 30, labels[1], 24, LABEL, W / 2 - 60, 'right'));
    } else if (b.shape === 'map') {
      var cx = W / 2, cy = top + H / 2;
      out.push(line(0, cy, W, 0, 'both', 3));
      out.push(line(cx, top, 0, H, 'both', 3));
      if (labels[0]) out.push(text(0, cy + 12, labels[0], 24, LABEL, cx - 40));
      if (labels[1]) out.push(text(W, cy + 12, labels[1], 24, LABEL, cx - 40, 'right'));
      if (labels[2]) out.push(text(cx + 14, top + H - 34, labels[2], 24, LABEL, cx - 40));
      if (labels[3]) out.push(text(cx + 14, top + 4, labels[3], 24, LABEL, cx - 40));
    }
    return out;
  }

  function isTemplate(e) { return !!e && /^tpl-/.test(String(e.id)); }

  // Whether a board starts from its template: only one that has never had
  // anything on it (its saved elements, deleted ones included, are none), so
  // nothing anyone drew, and nothing anyone erased, is ever drawn over.
  function needed(saved, laid) {
    return !!(laid && laid.length) && !(saved || []).length;
  }

  // The template as a small picture (SVG markup), for the editors: what the
  // board looks like when the part starts. Lines and words take currentColor.
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function svg(list, label) {
    var els = list || [];
    var maxX = W, maxY = 0;
    els.forEach(function (e) { maxY = Math.max(maxY, e.y + e.height); maxX = Math.max(maxX, e.x + e.width); });
    var pad = 24, vb = [-pad, -pad, maxX + pad * 2, Math.max(maxY, 200) + pad * 2].join(' ');
    var out = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + vb + '" role="img" aria-label="' + esc(label || 'How the board starts') + '" class="board-template-picture">'];
    out.push('<defs><marker id="bt-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="currentColor"/></marker></defs>');
    els.forEach(function (e) {
      if (e.type === 'rectangle') out.push('<rect x="' + e.x + '" y="' + e.y + '" width="' + e.width + '" height="' + e.height + '" rx="16" fill="none" stroke="currentColor" stroke-width="' + e.strokeWidth * 1.5 + '" opacity="0.55"/>');
      else if (e.type === 'line' || e.type === 'arrow') {
        var p = e.points[1];
        out.push('<line x1="' + e.x + '" y1="' + e.y + '" x2="' + (e.x + p[0]) + '" y2="' + (e.y + p[1]) + '" stroke="currentColor" stroke-width="' + e.strokeWidth * 1.5 + '"' +
          (e.endArrowhead ? ' marker-end="url(#bt-arrow)"' : '') + (e.startArrowhead ? ' marker-start="url(#bt-arrow)"' : '') + '/>');
      } else if (e.type === 'text') {
        var anchor = e.textAlign === 'right' ? 'end' : e.textAlign === 'center' ? 'middle' : 'start';
        var x = e.textAlign === 'right' ? e.x + e.width : e.textAlign === 'center' ? e.x + e.width / 2 : e.x;
        var cls = e.fontSize >= 32 ? 'bt-prompt' : 'bt-label';
        out.push('<text class="' + cls + '" x="' + x + '" y="' + e.y + '" font-size="' + e.fontSize + '" text-anchor="' + anchor + '" fill="currentColor"' + (cls === 'bt-label' ? ' opacity="0.8"' : '') + '>' +
          e.text.split('\n').map(function (l, i) { return '<tspan x="' + x + '" dy="' + (i ? e.fontSize * 1.25 : e.fontSize) + '">' + esc(l) + '</tspan>'; }).join('') + '</text>');
      }
    });
    out.push('</svg>');
    return out.join('');
  }

  // A part's setting in a few words, for a stage preview or a run of show.
  function says(v) {
    var b = clean(v);
    if (!b) return null;
    var s = shape(b.shape), l = (b.labels || []).filter(Boolean);
    if (b.shape === 'timeline') return s.name + ', ' + b.marks + ' marks' + (l.length ? ': ' + l.join(' to ') : '');
    return s.name + (l.length ? ': ' + l.join(', ') : '');
  }

  var lib = {
    ROUTINE: ROUTINE, SHAPES: SHAPES, MARKS: MARKS, shape: shape, clean: clean, problem: problem, routineHeadings: routineHeadings,
    fromScene: fromScene, elements: elements, isTemplate: isTemplate, needed: needed, svg: svg, says: says
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.BoardTemplates = lib;
})(typeof globalThis !== 'undefined' ? globalThis : this);
