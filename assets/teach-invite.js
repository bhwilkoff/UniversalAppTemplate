// Who can join, in a cohort's Settings (research/cohorts/GOOGLE-COHORT-DESIGN.md,
// B2 and A4; migration 20261216020000). A leader chooses whether people join
// with the link alone or from the cohorts page, copies the invitation link,
// makes a new one when the old one has gone further than intended, and may
// suggest an account. The suggestion is a mark on the join card and the
// account chip, and nothing in the database reads it.
//
//   TeachInvite.mount(host, { db, cohort, onChange })
(function () {
  var L = window.AccountChipLib;
  if (!L) return;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function said(e) { return e && e.message ? e.message : String(e || 'no details'); }

  function mount(host, o) {
    if (!host) return;
    var db = o.db, c = o.cohort;
    host.replaceChildren();
    var status = el('p', 'small');
    status.setAttribute('role', 'status');
    var token = null;

    var group = el('fieldset', 'choice-group');
    group.appendChild(el('legend', 'visually-hidden', 'Who can join'));
    [[false, 'People with the link'], [true, 'Anyone, from the cohorts page']].forEach(function (x) {
      var label = el('label', 'check');
      var input = document.createElement('input');
      input.type = 'radio'; input.name = 'listed-' + c.id; input.checked = c.listed === x[0] || (c.listed == null && x[0] === true);
      input.addEventListener('change', function () {
        db.from('cohorts').update({ listed: x[0] }).eq('id', c.id).select('listed').single().then(function (r) {
          if (r.error) { status.textContent = 'Not saved: ' + said(r.error) + '.'; return; }
          c.listed = r.data.listed;
          status.textContent = 'Saved';
          if (o.onChange) o.onChange(c);
        });
      });
      label.appendChild(input);
      label.appendChild(document.createTextNode(' ' + x[1]));
      group.appendChild(label);
    });
    host.appendChild(group);

    var actions = el('div', 'actions');
    var copy = el('button', 'btn-primary', 'Copy the invitation link');
    copy.type = 'button';
    copy.disabled = true;
    copy.addEventListener('click', function () {
      if (!token) return;
      var url = L.inviteUrl(location.origin, c.slug, token);
      var done = function () { status.textContent = 'Copied'; };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, function () { status.textContent = url; });
      else status.textContent = url;
    });
    var fresh = el('button', 'btn-secondary', 'Make a new link');
    fresh.type = 'button';
    fresh.disabled = true;
    fresh.addEventListener('click', function () {
      var ask = window.UI && window.UI.confirm
        ? window.UI.confirm({ title: 'Make a new link?', body: 'The old link stops working. People already in stay in.', action: 'Make a new link' })
        : Promise.resolve(true);
      ask.then(function (ok) {
        if (!ok) return;
        db.rpc('new_invitation_link', { c: c.id }).then(function (r) {
          if (r.error) { status.textContent = 'No new link: ' + said(r.error) + '.'; return; }
          token = r.data;
          status.textContent = 'New link made';
        });
      });
    });
    actions.appendChild(copy); actions.appendChild(fresh);
    host.appendChild(actions);

    var form = el('form', 'inline-form');
    form.method = 'post';
    var label = el('label', null, 'Suggested account ');
    var input = document.createElement('input');
    input.name = 'suggest'; input.placeholder = 'minerva.edu'; input.maxLength = 100; input.autocomplete = 'off'; input.spellcheck = false;
    input.value = (c.details && c.details.suggest_domain) || '';
    label.appendChild(input);
    form.appendChild(label);
    var save = el('button', 'btn-secondary', 'Save');
    save.type = 'submit';
    form.appendChild(save);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var want = L.normalizeSuggest(input.value);
      if (input.value.trim() && !want) { status.textContent = 'Use a domain such as minerva.edu.'; return; }
      var details = Object.assign({}, c.details || {});
      if (want) details.suggest_domain = want; else delete details.suggest_domain;
      db.from('cohorts').update({ details: details }).eq('id', c.id).select('details').single().then(function (r) {
        if (r.error) { status.textContent = 'Not saved: ' + said(r.error) + '.'; return; }
        c.details = r.data.details;
        input.value = want;
        status.textContent = 'Saved';
      });
    });
    host.appendChild(form);
    host.appendChild(status);

    db.from('cohort_invites').select('token').eq('cohort_id', c.id).maybeSingle().then(function (r) {
      if (r.error || !r.data) { status.textContent = r.error ? 'The link could not be read: ' + said(r.error) + '.' : ''; return; }
      token = r.data.token;
      copy.disabled = false; fresh.disabled = false;
    });
  }

  // The invitation link, copied (or shown when the browser will not copy).
  function copyLink(db, c, say) {
    return db.from('cohort_invites').select('token').eq('cohort_id', c.id).maybeSingle().then(function (r) {
      if (r.error || !r.data) { say('The link could not be read' + (r.error ? ': ' + said(r.error) : '') + '.'); return; }
      var url = L.inviteUrl(location.origin, c.slug, r.data.token);
      var done = function () { say('Copied'); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, function () { say(url); });
      else say(url);
    });
  }

  // Write to everyone: the members' calendar addresses are read only now,
  // and the leader's own mail opens with them in Bcc. Nothing is sent from
  // here. A list too long for one link is copied instead.
  function writeToEveryone(db, c, o, say) {
    var N = window.NoticeLib;
    if (!N) return Promise.resolve();
    return db.from('calendar_contacts').select('email').eq('cohort_id', c.id).then(function (r) {
      if (r.error) { say('The addresses could not be read: ' + said(r.error) + '.'); return; }
      var m = N.message({ addresses: (r.data || []).map(function (x) { return x.email; }), subject: o.subject, body: o.body });
      if (!m.addresses.length) { say('No one has joined with an address yet.'); return; }
      var open = function () { var a = document.createElement('a'); a.href = m.href; a.click(); };
      if (m.fits) { open(); say('Your mail is open.'); return; }
      var text = m.addresses.join(', ');
      var copied = navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(text) : Promise.reject();
      copied.then(function () { say('The addresses are copied. Paste them into Bcc.'); open(); }, function () { say(text); });
    });
  }

  window.TeachInvite = { mount: mount, copyLink: copyLink, writeToEveryone: writeToEveryone };
})();
