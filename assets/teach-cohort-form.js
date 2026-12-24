// Planning a new cohort (/teach/new/) or changing one's details
// (/teach/cohort/edit/?c=<id>; PAGES.md). Saving opens the cohort.
(function () {
  var root = document.querySelector('[data-teach-cohort-form]');
  if (!root || !window.supabase || !window.HUB || !window.TeachLib || !window.TeachPage) return;
  var P = window.TeachPage;
  var editId = new URLSearchParams(location.search).get('c');
  var db = null, me = null;

  function $(sel) { return root.querySelector(sel); }
  function say(sel, text) { $(sel).textContent = text || ''; }

  // Offer every time zone the browser knows.
  try {
    var zones = Intl.supportedValuesOf('timeZone');
    var list = $('[data-zones]');
    zones.forEach(function (z) { var o = document.createElement('option'); o.value = z; list.appendChild(o); });
  } catch (e) { /* older browsers: the field still takes typed text */ }

  // ---- the form -----------------------------------------------------
  // Every answer changes how the cohort runs. The address is made from the
  // name until the teacher changes it, and a preview shows the cohort as
  // /cohorts/ will list it.
  var form = $('[data-cohort-form]');
  var editing = null, slugTouched = false, oldOutcomes = [];
  var outcomesEdit = window.UI && window.UI.editRows ? window.UI.editRows($('[data-outcomes-edit]'), {
    fields: [{ key: 'name', label: 'Outcome', max: 120, placeholder: 'Explain how plants make food' }, { key: 'text', label: 'What it means', long: true, max: 600 }],
    add: 'Add an outcome', most: 300
  }) : null;
  var TL = window.TeachLib;
  function showSlug() {
    var f = form.elements, slug = f.slug.value;
    $('[data-slug-show]').textContent = slug || '…';
  }
  function drawPreview() {
    var f = form.elements;
    var c = {
      title: f.title.value.trim(), description: f.description.value.trim(), starts_on: f.starts_on.value || null,
      weeks: Number(f.weeks.value) || 5, schedule: f.schedule.value, capacity: f.capacity.value ? Number(f.capacity.value) : null,
      session_weekday: f.session_weekday.value === '' ? null : Number(f.session_weekday.value),
      session_time: f.session_time.value || null, session_minutes: Number(f.session_minutes.value) || 60, time_zone: f.time_zone.value
    };
    $('[data-preview-title]').textContent = c.title || 'Your cohort’s name';
    $('[data-preview-line]').textContent = TL.openingLine(c);
    var when;
    try { new Intl.DateTimeFormat('en-US', { timeZone: c.time_zone }); when = TL.scheduleText(c, null); }
    catch (e) { when = 'The weekly session time is still to come.'; }
    $('[data-preview-time]').textContent = when;
    $('[data-preview-desc]').textContent = c.description || 'Say who it is for.';
    $('[data-preview-desc]').classList.toggle('placeholder', !c.description);
    var st = f.status.value;
    $('[data-preview-note]').textContent = st === 'open' ? 'This is how it is listed on the cohorts page now.'
      : st === 'draft' ? 'People see it here once it is Open.' : 'It is not listed on the cohorts page while it is ' + (st === 'running' ? 'running.' : 'finished.');
  }
  function fillForm(c) {
    editing = c ? c.id : null;
    slugTouched = !!c;
    say('[data-form-message]', '');
    var f = form.elements;
    f.schedule.value = c ? (c.schedule === 'custom' ? 'custom' : 'weekly') : '';
    drawSchedule();
    f.title.value = c ? c.title : '';
    f.slug.value = c ? c.slug : '';
    f.slug.readOnly = !!c;
    $('[data-slug-field]').hidden = true;
    $('[data-slug-edit]').hidden = !!c;
    f.description.value = c && c.description ? c.description : '';
    f.starts_on.value = c && c.starts_on ? c.starts_on : '';
    f.weeks.value = c ? c.weeks : 5;
    f.session_weekday.value = c && c.session_weekday != null ? String(c.session_weekday) : '';
    f.session_time.value = c && c.session_time ? c.session_time.slice(0, 5) : '';
    f.session_minutes.value = String(c ? c.session_minutes : 60);
    f.time_zone.value = c ? c.time_zone : Intl.DateTimeFormat().resolvedOptions().timeZone;
    f.capacity.value = c && c.capacity ? c.capacity : '';
    f.status.value = c ? c.status : 'draft';
    startedAs = c ? c.status : null;
    f.conversations_open.checked = c ? c.conversations_open : false;
    f.github_repo.value = c && c.github_repo ? c.github_repo : '';
    f.github_team.value = c && c.github_team ? c.github_team : '';
    form.querySelector('.by-hand').open = !!(c && (c.github_repo || c.github_team));
    oldOutcomes = c && Array.isArray(c.outcomes) ? c.outcomes : [];
    if (outcomesEdit) outcomesEdit.set(oldOutcomes);
    showSlug();
    drawPreview();
    f.title.focus({ preventScroll: true });
  }
  form.elements.title.addEventListener('input', function () {
    if (!slugTouched && !editing) { form.elements.slug.value = TL.slugFrom(form.elements.title.value); showSlug(); }
  });
  form.elements.slug.addEventListener('input', function () { slugTouched = true; showSlug(); });
  form.elements.slug.addEventListener('blur', function () {
    if (!editing) { form.elements.slug.value = TL.slugFrom(form.elements.slug.value); showSlug(); }
  });
  $('[data-slug-edit]').addEventListener('click', function () {
    $('[data-slug-field]').hidden = false;
    form.elements.slug.focus();
  });
  // A weekly cohort asks for its weekday and time; a custom one for its length.
  function drawSchedule() {
    // Nothing is chosen for a new cohort: the leader decides what kind of
    // course it is before its dates are asked for.
    var how = form.elements.schedule.value;
    form.querySelectorAll('[data-when]').forEach(function (n) { n.hidden = n.getAttribute('data-when') !== how; });
    // A new cohort of your own is five questions (GOOGLE-COHORT-DESIGN.md,
    // B3); changing one, and the Human Shaped course, keep the whole form.
    var mode = how === 'custom' ? (editing ? 'edit-custom' : 'new-custom') : 'weekly';
    form.querySelectorAll('[data-modes]').forEach(function (n) { n.hidden = n.getAttribute('data-modes').split(' ').indexOf(mode) < 0; });
    var go = form.querySelector('.builder-actions button[type="submit"]');
    if (go) go.textContent = mode === 'new-custom' ? 'Make the cohort' : 'Save the cohort';
  }
  function newCustom() { return !editing && form.elements.schedule.value === 'custom'; }
  form.addEventListener('input', drawPreview);
  form.addEventListener('change', function () { drawSchedule(); drawPreview(); });

  // What is wrong with the answers, in plain words, or null.
  function formProblem(f) {
    if (!f.title.value.trim()) return { field: f.title, text: 'Enter a name' };
    if (!f.schedule.value) return { field: form.querySelector('[name=schedule]'), text: 'Choose which kind of course it is.' };
    if (!editing) {
      var slugWrong = TL.slugProblem(f.slug.value);
      if (slugWrong) { $('[data-slug-field]').hidden = false; return { field: f.slug, text: slugWrong }; }
    }
    if (!f.time_zone.value.trim()) return { field: f.time_zone, text: 'Choose the time zone the class meets in, such as America/Denver.' };
    try { new Intl.DateTimeFormat('en-US', { timeZone: f.time_zone.value.trim() }); }
    catch (e) { return { field: f.time_zone, text: 'That time zone is not one the calendar knows. Choose one from the list, such as America/Denver.' }; }
    if (newCustom() && f.first.value === 'date') {
      if (!f.first_date.value) return { field: f.first_date, text: 'Choose the date of the first session, or choose Not decided yet.' };
      if (!f.first_time.value) return { field: f.first_time, text: 'Choose the time of the first session.' };
    }
    if (newCustom() && f.suggest.value.trim() && !window.AccountChipLib.normalizeSuggest(f.suggest.value)) return { field: f.suggest, text: 'Use a domain such as minerva.edu, or leave it blank.' };
    if (f.schedule.value === 'custom' && !(Number(f.session_minutes.value) >= 15 && Number(f.session_minutes.value) <= 240)) return { field: f.session_minutes, text: 'A session runs between 15 and 240 minutes.' };
    if (f.capacity.value && !(Number(f.capacity.value) >= 1)) return { field: f.capacity, text: 'Enter 1 or more, or leave it blank for no limit.' };
    var repo = f.github_repo.value.trim(), team = f.github_team.value.trim();
    if (repo && !/^humanshaped\/[A-Za-z0-9._-]+$/.test(repo)) return { field: f.github_repo, text: 'The repository should be written as humanshaped/its-name.' };
    if (team && !/^[a-z0-9-]+$/.test(team)) return { field: f.github_team, text: 'The team’s name can only use lowercase letters, numbers, and hyphens.' };
    return null;
  }
  function removeBoardFiles(cohortId) {
    var store = db.storage.from('board-files');
    return db.from('boards').select('id').eq('cohort_id', cohortId).then(function (b) {
      return Promise.all(((b && b.data) || []).map(function (board) {
        var folder = cohortId + '/' + board.id;
        return store.list(folder, { limit: 1000 }).then(function (l) {
          var names = ((l && l.data) || []).map(function (f) { return folder + '/' + f.name; });
          return names.length ? store.remove(names) : null;
        });
      }));
    }).catch(function () {});
  }

  var startedAs = null, archiveIt = false;
  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var f = form.elements;
    var wrong = formProblem(f);
    if (wrong) { say('[data-form-message]', ''); window.UI.fieldError(wrong.field, wrong.text); return; }
    var row = {
      title: f.title.value.trim(),
      schedule: f.schedule.value === 'custom' ? 'custom' : 'weekly',
      description: f.description.value.trim() || null,
      starts_on: f.starts_on.value || null,
      weeks: Number(f.weeks.value) || 5,
      session_weekday: f.session_weekday.value === '' ? null : Number(f.session_weekday.value),
      session_time: f.session_time.value || null,
      session_minutes: Number(f.session_minutes.value) || 60,
      time_zone: f.time_zone.value.trim(),
      capacity: f.capacity.value ? Number(f.capacity.value) : null,
      status: f.status.value,
      conversations_open: f.conversations_open.checked,
      github_repo: f.github_repo.value.trim() || null,
      github_team: f.github_team.value.trim() || null
    };
    // A new cohort of your own: open at once, joined by its link unless the
    // leader chose the cohorts page, with the first session made undated or
    // dated as chosen.
    var fresh = newCustom();
    var firstAt = null;
    if (fresh) {
      var want = f.first.value === 'date';
      if (want) firstAt = TL.zonedToUtc(f.first_date.value, f.first_time.value, row.time_zone).toISOString();
      row.starts_on = want ? f.first_date.value : null;
      row.status = 'open';
      row.capacity = null;
      row.conversations_open = false;
      row.github_repo = null;
      row.github_team = null;
      row.listed = f.who.value === 'listed';
      var suggest = window.AccountChipLib.normalizeSuggest(f.suggest.value);
      row.details = suggest ? { suggest_domain: suggest } : {};
    } else if (outcomesEdit) row.outcomes = TL.outcomesFrom(outcomesEdit.get(), oldOutcomes);
    // Finishing a cohort deletes its boards (migration 20261003150000), so
    // the pages placed on them go first (R13): a file in storage cannot be
    // removed from SQL.
    var before = editing && row.status === 'finished' ? removeBoardFiles(editing) : Promise.resolve();
    // Finishing asks about the repository (JOURNEYS.md, Ben's decision 9):
    // archive it now, or leave it open for the cohort to keep talking.
    var finishing = editing && row.status === 'finished' && startedAs !== 'finished' && !!row.github_repo;
    var archive = finishing && window.UI ? window.UI.confirm({
      title: 'Archive the repository now?',
      body: 'Everyone in the cohort can still read it. Nothing new can be added.',
      action: 'Archive it', cancel: 'Leave it open', danger: false
    }) : Promise.resolve(false);
    before = Promise.all([before, archive]).then(function (r) { archiveIt = !!r[1]; });
    var q = editing
      ? before.then(function () { return db.from('cohorts').update(row).eq('id', editing).select().single(); })
      : db.from('cohorts').insert(Object.assign({ slug: f.slug.value.trim(), created_by: me.id }, row)).select().single();
    say('[data-form-message]', 'Saving…');
    q.then(function (r) {
      if (r.error) {
        var dup = /duplicate|unique/i.test(r.error.message);
        return say('[data-form-message]', dup ? 'Another cohort already uses that short name. Try another.' : 'It could not be saved: ' + window.UI.problem(r.error));
      }
      var go = function () { if (window.HS && window.HS.forgetRoles) window.HS.forgetRoles(); location.assign('/cohort/?c=' + r.data.id); };
      if (fresh) {
        return db.from('sessions').insert({ cohort_id: r.data.id, number: 1, title: 'Session 1', starts_at: firstAt }).then(function (m) {
          if (m.error) { say('[data-form-message]', 'The cohort is made, but its first session was not: ' + window.UI.problem(m.error) + '. Add it from the cohort’s page.'); setTimeout(go, 3000); return; }
          go();
        });
      }
      if (!archiveIt) return go();
      say('[data-form-message]', 'Archiving the repository…');
      // If GitHub says no, the leader hears why instead of the page moving on.
      db.functions.invoke('cohort-access', { body: { action: 'archive', cohort_id: r.data.id } }).then(function (a) {
        if (!a.error) return go();
        var res = a.error.context;
        return (res && res.json ? res.json() : Promise.resolve({})).catch(function () { return {}; }).then(function (b) {
          say('[data-form-message]', 'Saved as finished, but the repository was not archived: ' + (b.message || 'GitHub did not answer') + '. You can archive it on GitHub.');
        });
      });
    });
  });


  var page = P.start(root, function (client, user, name, teacher) {
    db = client; me = user;
    // The database lets only an admin name these by hand.
    form.querySelector('.by-hand').hidden = !teacher.can_admin;
    if (!editId) { fillForm(null); return; }
    return db.from('cohorts').select('*').eq('id', editId).maybeSingle().then(function (r) {
      if (r.error) return page.fail('This cohort could not be loaded: ' + window.UI.problem(r.error));
      if (!r.data) return page.show('missing');
      document.title = 'Edit ' + r.data.title + ' | Human Shaped';
      document.querySelector('[data-form-title]').textContent = r.data.title;
      var back = document.querySelectorAll('[data-back-to-cohort]');
      back.forEach(function (a) { a.href = '/cohort/?c=' + r.data.id; if (a.hasAttribute('data-name')) a.textContent = r.data.title; });
      fillForm(r.data);
    });
  });
})();
