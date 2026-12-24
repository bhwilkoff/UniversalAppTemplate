// /practice/weigh/: weigh one feature before building it (PAGES.md, its row).
// The list of reasons is the whole tool. The balance above it is the same
// reasons drawn and touched, and the page works without it. Nothing leaves
// this page: what a person writes stays in this browser until they clear it,
// since closing a call's side panel ends its tab.
import { createSound } from 'weigh/sound';

const L = window.WeighLib, C = window.PanelControls, UI = window.UI;
const $ = (s) => document.querySelector('[data-' + s + ']');
const KEY = 'hs-practice-weigh';
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

let state = null, scene = null, sound = null, undo = null;
try { state = L.restore(localStorage.getItem(KEY)); } catch (e) {}
state = state || L.blank();
function keep() { fresh(); try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }

const box = $('scene'), list = $('reasons'), form = $('add'), field = $('reason'), feature = $('feature'), tips = $('tips');
feature.value = state.feature; tips.value = state.tips;
$('kept').appendChild(UI.visibility('device'));

function say(text) { UI.say($('said'), text); }
function el(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }

// ---- the list ---------------------------------------------------------------
const rows = new Map();
function row(r) {
  const d = el('details', 'weigh-reason'); d.name = 'reason';
  const s = el('summary'), words = el('span', 'weigh-words', r.words), at = el('span', 'weigh-at');
  s.append(el('span', 'weigh-mark'), words, at, UI.icon('caret-down')); d.appendChild(s);
  const box = el('div', 'weigh-choices');
  const seg = (label, items, press) => {
    const g = C.segmented({ label, items: items.map(([key, name]) => ({ label: name, onClick: () => press(key) })) });
    [...g.children].forEach((b, i) => { b.dataset.key = items[i][0] || 'off'; });
    return g;
  };
  const side = seg('Side for ' + r.words, [['build', L.SIDES.build], [null, 'Off'], ['leave', L.SIDES.leave]], (k) => change(r.id, { side: k }));
  const heft = seg('Weight of ' + r.words, Object.keys(L.HEFTS).map((k) => [k, L.HEFTS[k].name]), (k) => change(r.id, { heft: k }));
  box.append(side, heft, C.button({ label: 'Remove', variant: 'text', aria: 'Remove ' + r.words, onClick: () => take(r.id) }));
  d.appendChild(box);
  const out = { d, at, side, heft };
  rows.set(r.id, out); list.appendChild(d);
  return out;
}
function draw() {
  for (const [id, x] of rows) if (!L.find(state, id)) { x.d.remove(); rows.delete(id); }
  for (const r of state.reasons) {
    const x = rows.get(r.id) || row(r);
    x.at.textContent = L.placeWords(r); x.d.dataset.heft = r.heft;
    x.side.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.key === (r.side || 'off'))));
    x.heft.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.key === r.heft)));
  }
  const any = state.reasons.length > 0, ready = L.placed(state) > 1;
  list.hidden = !any; $('after').hidden = !ready; $('clear').hidden = !any;
  // One filled button in view: Add until there is something to keep.
  addBtn.className = C.parse(ready ? 'tonal' : 'primary').classes;
  $('lean').textContent = L.leanWords(state);
  keep();
}
// Words shown because the clipboard was refused stay the words as they are now.
function fresh() { const t = $('words'); if (!t.hidden) t.value = L.asText(state); }
function change(id, to) {
  const r = L.find(state, id); if (!r) return;
  Object.assign(r, to); draw(); scene?.sync(state.reasons);
  say(r.words + ': ' + L.placeWords(r) + '. ' + L.leanWords(state));
}
function take(id) {
  const at = state.reasons.findIndex((r) => r.id === id), gone = state.reasons[at]; if (!gone) return;
  L.remove(state, id); draw(); scene?.sync(state.reasons);
  say('Removed ' + gone.words + '. ' + L.leanWords(state));
  const next = state.reasons[Math.min(at, state.reasons.length - 1)];
  if (next) rows.get(next.id).d.querySelector('summary').focus(); else field.focus();
}
function open(id) { const x = rows.get(id); if (x && !x.d.open) x.d.open = true; }

const addBtn = C.button({ label: 'Add', icon: 'plus', variant: 'primary', type: 'submit' });
form.querySelector('.weigh-line').appendChild(addBtn);
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const no = L.refuse(state, field.value); if (no) { UI.fieldError(field, no); return; }
  const r = L.add(state, field.value); field.value = ''; undo = null; $('undo').hidden = true;
  draw(); open(r.id); scene?.sync(state.reasons); say('Added ' + r.words + ': ' + L.placeWords(r));
  field.focus({ preventScroll: true });
});
feature.addEventListener('input', () => { state.feature = feature.value; keep(); });
tips.addEventListener('input', () => { state.tips = tips.value; keep(); });

// ---- keeping and clearing ---------------------------------------------------
const copy = C.button({ label: 'Copy your words', icon: 'copy', variant: 'primary', onClick: async () => {
  try { await navigator.clipboard.writeText(L.asText(state)); UI.copied(copy, 'Copied'); } catch (e) {
    // A framed panel may refuse the clipboard; the words are shown to take by hand.
    const t = $('words'); t.hidden = false; t.value = L.asText(state); t.focus(); t.select(); UI.copied(copy, 'Not copied: copy the words below', 'problem');
  }
} });
$('copy').prepend(copy);
$('clear').appendChild(C.button({ label: 'Clear reasons', icon: 'eraser', variant: 'text', onClick: () => {
  undo = JSON.stringify(state); const f = state.feature; state = L.blank(); state.feature = f; tips.value = ''; draw(); scene?.sync(state.reasons);
  $('undo').hidden = false; $('words').hidden = true; UI.say($('copy').querySelector('.ui-copied'), ''); back.focus(); say('Cleared');
} }));
const back = C.button({ label: 'Put it back as it was', variant: 'text', onClick: () => {
  const was = L.restore(undo); if (!was) return;
  state = was; undo = null; feature.value = state.feature; tips.value = state.tips; draw(); scene?.sync(state.reasons); $('undo').hidden = true; field.focus(); say(L.leanWords(state));
} });
$('undo').appendChild(back);

// ---- the balance ------------------------------------------------------------
function flat() { box.hidden = true; $('lean').classList.remove('visually-hidden'); }
async function balance() {
  try {
    const g = document.createElement('canvas').getContext('webgl2');
    if (!g) return flat();
    g.getExtension('WEBGL_lose_context')?.loseContext();
    const { openScene } = await import('weigh/scene');
    scene = await openScene(box, {
      calm: calm.matches,
      onHit: (heft, force) => sound?.hit(heft, force),
      onPick: open,
      onPlaced: (id, side) => { const r = L.find(state, id); if (r) { r.side = side; draw(); say(r.words + ': ' + L.placeWords(r) + '. ' + L.leanWords(state)); } },
      onLost: flat, onBack: () => { box.hidden = false; $('lean').classList.add('visually-hidden'); }
    });
    calm.addEventListener('change', () => { scene.calm = calm.matches; });
    box.classList.add('is-ready');
    scene.sync(state.reasons);
    window.__weigh = scene;
  } catch (e) { console.log('[weigh] the balance did not draw: ' + (e && e.message)); flat(); }
}
$('sound').addEventListener('change', async (e) => {
  // Made inside the press itself, which is when a browser allows sound.
  try { if (!sound) sound = createSound(); await sound.set(e.target.checked); } catch (x) { e.target.checked = false; }
});

draw(); balance();
