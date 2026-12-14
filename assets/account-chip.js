// The account chip: which account am I in? One component for the join card,
// /account/, a cohort's pages, and the Meet panel (research/cohorts/
// GOOGLE-COHORT-DESIGN.md, A3). The Google or GitHub mark, the picture, the
// name, and the address, with Switch account beside it, and a quiet
// "Not minerva.edu" when the cohort suggests an account and this is another.
// The suggestion never stops anyone.
//
//   AccountChip.mount(host, { user, profile, suggest, db, onSwitch })
//
// Switch account signs out of this site only (scope: local), never every
// device, and the page then offers Google's own chooser again.
(function () {
  var L = window.AccountChipLib;
  if (!L) return;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function defaultSwitch(db) {
    try { if (window.google && window.google.accounts && window.google.accounts.id) window.google.accounts.id.disableAutoSelect(); } catch (e) {}
    return Promise.resolve(db && db.auth ? db.auth.signOut({ scope: 'local' }) : null).then(function () { location.reload(); });
  }

  function mount(host, o) {
    if (!host) return null;
    o = o || {};
    var f = L.facts(o.user, o.profile);
    host.replaceChildren();
    var chip = el('div', 'account-chip');
    chip.setAttribute('data-provider', f.provider);
    if (f.picture) {
      var img = el('img', 'chip-picture');
      img.src = f.picture; img.alt = ''; img.width = 40; img.height = 40;
      img.referrerPolicy = 'no-referrer';
      chip.appendChild(img);
    } else {
      chip.appendChild(el('span', 'chip-picture chip-initial', (f.name || '?').charAt(0).toUpperCase()));
    }
    var mark = el('span', 'chip-mark', f.provider === 'google' ? 'G' : '');
    mark.setAttribute('role', 'img');
    mark.setAttribute('aria-label', f.provider === 'google' ? 'Google account' : 'GitHub account');
    if (f.provider === 'github') {
      var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
      var use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
      use.setAttribute('href', '/assets/icons.svg#github');
      svg.appendChild(use); mark.appendChild(svg);
    }
    chip.appendChild(mark);
    var text = el('div', 'chip-text');
    text.appendChild(el('strong', 'chip-name', f.name));
    if (f.address) text.appendChild(el('span', 'chip-address', f.address));
    chip.appendChild(text);
    var flag = L.mark(f.email, o.suggest);
    if (flag) chip.appendChild(el('span', 'chip-flag', flag));
    if (o.switchable !== false) {
      var b = el('button', 'btn-secondary small', 'Switch account');
      b.type = 'button';
      b.addEventListener('click', function () {
        b.disabled = true;
        Promise.resolve(o.onSwitch ? o.onSwitch() : defaultSwitch(o.db)).then(function () { b.disabled = false; }, function () { b.disabled = false; });
      });
      chip.appendChild(b);
    }
    host.appendChild(chip);
    return chip;
  }

  // The privacy badge: AccountChip.privacy(host, 'confidential' | 'named').
  function privacy(host, state) {
    var f = L.privacy(state);
    if (!host || !f) return null;
    host.replaceChildren();
    var b = el('span', 'privacy-badge');
    b.setAttribute('data-privacy-state', state);
    b.title = f.means;
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
    var use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', '/assets/icons.svg#' + f.icon);
    svg.appendChild(use); b.appendChild(svg);
    b.appendChild(el('span', null, f.label));
    var say = el('span', 'visually-hidden', '. ' + f.means);
    b.appendChild(say);
    host.appendChild(b);
    return b;
  }

  window.AccountChip = { mount: mount, privacy: privacy };
})();
