// The editors a part shares wherever it is kept: a Drive session on /plan/
// and a cohort session on /session/ (SESSION-DESIGN.md, Every kind of part;
// Ben, December 14, 2026). One function per kind, written against a plain
// part ({ title, prompt, url, body, use }), so the same words and the same
// controls build the part in either place.
//
//   PartFields.has(kind)                          -> whether this file edits that kind
//   PartFields.mount(part, box, changed, ctx)     -> fills box with the kind's fields
//     changed(): called after any edit
//     ctx.keep(): called after any edit, to save (the plan page's own)
//     ctx.redraw(): called when the stage picture should change (a model chosen)
(function (root) {
  var KINDS = ['vote', 'site', 'card', 'model'];
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function field(label, input, cls) { var l = el('label', 'plan-field' + (cls ? ' ' + cls : '')); l.appendChild(el('span', 'plan-label', label)); l.appendChild(input); return l; }
  function modelUse(p, u) { p.use = u; p.together = u === 'together'; }

  function mount(p, box, changed, ctx) {
    ctx = ctx || {};
    var keep = ctx.keep || function () {}, redraw = ctx.redraw || function () {};
    function t(label, key, max, opt) {
      opt = opt || {};
      var input = el(opt.long ? 'textarea' : 'input');
      if (opt.long) input.rows = opt.rows || 3;
      input.maxLength = max; input.value = p[key] || '';
      if (opt.placeholder) input.placeholder = opt.placeholder;
      if (opt.type) input.type = opt.type;
      input.addEventListener('input', function () { p[key] = input.value; changed(); keep(); });
      box.appendChild(field(label, input));
    }
    if (p.kind === 'vote') {
      t('What people propose', 'prompt', 300, { long: true, rows: 2, placeholder: 'What should we try next?' });
    } else if (p.kind === 'site') {
      t('Website', 'url', 2000, { type: 'url', placeholder: 'https://' });
      var warn = el('p', 'plan-warn'); warn.setAttribute('data-plan-site-warn', ''); warn.setAttribute('role', 'status');
      box.appendChild(warn);
      box.addEventListener('input', function () { warn.textContent = ''; });
    } else if (p.kind === 'card') {
      t('What everyone sees', 'body', 400, { long: true, rows: 3, placeholder: 'Pair up and compare your first drafts' });
    } else if (p.kind === 'model') {
      // The picker holds its own choice of who moves the model (ModelModes).
      var pick = el('div', 'plan-model-pick'); box.appendChild(pick);
      if (root.ModelPicker) root.ModelPicker.mount(pick, {
        use: p.use, together: p.together === true, current: p.url,
        how: function (u) { modelUse(p, u); keep(); changed(); redraw(); },
        send: function (mm) { p.url = mm.url; if (!p.title || p.title === (ctx.kindName || 'Interactive model')) p.title = mm.name; modelUse(p, mm.use); keep(); changed(); redraw(); }
      });
    }
  }

  var api = { KINDS: KINDS, has: function (k) { return KINDS.indexOf(k) >= 0; }, mount: mount };
  root.PartFields = api;
})(window);
