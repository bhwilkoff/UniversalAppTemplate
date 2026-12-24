// Everything a leader leads that they may delete, in one place
// (/teach/clean-up/; migration 20261215010000; PAGES.md). Ben, December 14,
// 2026: "there are still A LOT of 'delete me' components throughout my
// account with almost no way to actually delete them through the interface."
// A queue page: it lists and runs the same deletion each thing's own page
// offers, and holds none of them. Marked "(delete me)" comes first.
(function () {
  var root = document.querySelector('[data-teach-clean-up]');
  if (!root || !window.supabase || !window.HUB || !window.DeleteLib || !window.DeleteFlow || !window.TeachPage || !window.UI) return;
  var L = window.DeleteLib, F = window.DeleteFlow, P = window.TeachPage, U = window.UI;
  var db = null, items = [], picked = {}, working = false;
  function $(sel) { return root.querySelector(sel); }

  function href(i) {
    if (i.kind === 'cohort') return '/cohort/?c=' + encodeURIComponent(i.slug || i.id);
    if (i.kind === 'session') return '/session/?c=' + encodeURIComponent(i.slug) + '&s=' + i.number;
    if (i.kind === 'survey') return '/teach/surveys/survey/?s=' + i.id;
    if (i.kind === 'poll') return '/teach/times/poll/?p=' + i.id;
    return '/exchange/#' + i.token;
  }
  function key(i) { return i.kind + ':' + i.id; }
  function selected() { return items.filter(function (i) { return picked[key(i)]; }); }

  var page = P.start(root, function (client) { db = client; return load(); });

  function load() {
    return db.rpc('things_i_can_delete').then(function (r) {
      if (r.error) return page.fail('Your list could not be loaded: ' + window.UI.problem(r.error));
      items = r.data || [];
      picked = {};
      draw();
    });
  }

  function sync() {
    var chosen = selected();
    var covering = chosen.filter(function (i) { return i.kind === 'cohort'; });
    root.querySelectorAll('[data-pick]').forEach(function (box) {
      var i = items.filter(function (x) { return key(x) === box.getAttribute('data-pick'); })[0];
      var inside = !!i && L.covered(i, covering);
      box.disabled = working || inside;
      if (inside) box.checked = true; else box.checked = !!picked[box.getAttribute('data-pick')];
    });
    $('[data-delete-selected]').disabled = working || !chosen.length;
    $('[data-select-marked]').disabled = working || !L.marks(items).length;
  }

  function draw() {
    var box = $('[data-clean-list]');
    box.replaceChildren();
    $('[data-clean-bar]').hidden = !items.length;
    if (!items.length) { box.appendChild(U.empty('Nothing to clean up')); return; }
    L.sections(items).forEach(function (sec) {
      box.appendChild(P.el('h2', null, sec.heading));
      var list = U.rows();
      sec.items.forEach(function (i) {
        var label = P.el('label', 'ui-pick');
        var input = P.el('input');
        input.type = 'checkbox';
        input.setAttribute('data-pick', key(i));
        input.addEventListener('change', function () { picked[key(i)] = input.checked; $('[data-clean-result]').textContent = ''; sync(); });
        label.appendChild(input);
        label.appendChild(P.el('span', 'visually-hidden', 'Select ' + i.title));
        var row = U.row({ title: i.title, href: href(i), meta: L.factsLine(i), actions: [label] });
        row.setAttribute('data-row', key(i));
        list.appendChild(row);
      });
      box.appendChild(list);
    });
    sync();
  }

  $('[data-select-marked]').addEventListener('click', function () {
    L.marks(items).forEach(function (i) { picked[key(i)] = true; });
    sync();
  });

  function setRow(i, text, problem) {
    var row = root.querySelector('[data-row="' + key(i) + '"]');
    if (!row) return;
    var meta = row.querySelector('.ui-row-meta');
    if (!meta) { meta = P.el('span', 'ui-row-meta'); row.querySelector('.ui-row-main').appendChild(meta); }
    meta.textContent = text;
    meta.classList.toggle('ui-say-problem', !!problem);
  }

  $('[data-delete-selected]').addEventListener('click', function () {
    var chosen = L.dedupe(selected());
    if (!chosen.length || working) return;
    var result = $('[data-clean-result]');
    var words = chosen.length === 1 ? L.confirmFor(chosen[0].kind, chosen[0].title, chosen[0].facts) : L.confirmMany(chosen);
    U.confirm(words).then(function (yes) {
      if (!yes) return;
      working = true; sync();
      var gone = 0, refused = 0, notes = [], failed = [];
      // One at a time; a refusal stops that row only.
      return chosen.reduce(function (chain, i) {
        return chain.then(function () {
          setRow(i, 'Deleting');
          return F.run(db, i.kind, i.id).then(function (r) {
            gone += 1; if (r.note) notes.push(r.note);
            items = items.filter(function (x) { return key(x) !== key(i); });
            delete picked[key(i)];
            var row = root.querySelector('[data-row="' + key(i) + '"]');
            if (row) row.remove();
          }, function (e) {
            refused += 1; failed.push([i, L.refusal(e)]);
            setRow(i, 'Not deleted: ' + L.refusal(e), true);
          });
        });
      }, Promise.resolve()).then(function () {
        working = false;
        // What went inside a deleted cohort leaves the list with it.
        return load().then(function () {
          failed.forEach(function (f) { setRow(f[0], 'Not deleted: ' + f[1], true); });
          result.textContent = (gone ? 'Deleted ' + L.plural(gone, 'thing') + '. ' : '') + (refused ? L.plural(refused, 'thing') + ' not deleted. ' : '') + notes.filter(function (n, k) { return notes.indexOf(n) === k; }).join(' ');
        });
      });
    });
  });
})();
