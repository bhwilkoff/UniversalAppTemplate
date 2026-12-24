// The in-person audience page's touch sizes (DESIGN-KIT.md, "Touch and any
// screen"; research/inroom/TOUCH-DESIGN.md, T1 to T3): a control is at least
// 44 CSS px, 48 for one used during the session; a field's text is at least
// 16 px; targets sit at least 8 px apart. A rule analysis of the real
// site.css rules that name .in-room (the audit's browser measure,
// research/inroom/touch-measure.js, is the second look, on a device).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../assets/site.css', import.meta.url), 'utf8');

// Flatten rules (one level of @media), keeping what each declares.
export function rulesOf(text) {
  const src = text.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  let i = 0;
  function block(from, media) {
    let k = from;
    while (k < src.length) {
      const open = src.indexOf('{', k), close = src.indexOf('}', k);
      if (open < 0 || (close >= 0 && close < open)) return close < 0 ? src.length : close + 1;
      const head = src.slice(k, open).trim();
      if (head.startsWith('@media') || head.startsWith('@supports')) { k = block(open + 1, head); continue; }
      const end = src.indexOf('}', open);
      if (head.startsWith('@')) { let depth = 1, j = open + 1; while (j < src.length && depth) { if (src[j] === '{') depth++; else if (src[j] === '}') depth--; j++; } k = j; continue; }
      const decls = {};
      src.slice(open + 1, end).split(';').forEach((d) => { const c = d.indexOf(':'); if (c > 0) decls[d.slice(0, c).trim()] = d.slice(c + 1).trim(); });
      out.push({ sel: head, media, decls });
      k = end + 1;
    }
    return k;
  }
  block(i, null);
  return out;
}

// T7 on every page: the three button classes each have a pressed look, and no
// hover color of theirs applies where nothing can hover.
export function pressProblems(text) {
  const rules = rulesOf(text);
  const out = [];
  for (const c of ['btn-primary', 'btn-secondary', 'btn-danger']) {
    if (!rules.some((r) => r.sel.split(',').some((s) => s.trim().startsWith('.' + c + ':active')))) out.push('.' + c + ' has no :active look');
  }
  for (const r of rules) {
    const hovers = r.sel.split(',').map((s) => s.trim()).filter((s) => /^(\.band |\.account )?\.btn-(primary|secondary|danger)[^ ]*:hover/.test(s));
    if (hovers.length && !/hover:\s*hover/.test(r.media || '') && (r.decls.color || r.decls.background)) out.push(hovers[0] + ' colors on hover without (hover: hover)');
  }
  return out;
}
test('every site button has a pressed look, and no hover color that sticks', () => {
  assert.deepEqual(pressProblems(css), []);
  assert.deepEqual(pressProblems('.btn-primary:hover { color: red; }').length, 4);
});

// A length in px: px, rem, var() from the tokens, max(), calc(x * n); null when it is not one.
export function px(v, vars) {
  v = String(v == null ? '' : v).trim();
  for (let n = 0; n < 5 && /var\(/.test(v); n++) v = v.replace(/var\((--[\w-]+)(?:,\s*([^)]+))?\)/g, (_, name, fb) => (vars[name] != null ? vars[name] : fb != null ? fb : 'NaN'));
  let m;
  if ((m = /^max\((.+)\)$/.exec(v))) { const xs = splitTop(m[1]).map((x) => px(x, vars)); return xs.some((x) => x == null) ? null : Math.max(...xs); }
  if ((m = /^calc\((.+)\)$/.exec(v))) { const t = m[1].split('*').map((x) => x.trim()); if (t.length === 2) { const a = px(t[0], vars), b = Number(t[1]); return a == null || Number.isNaN(b) ? null : a * b; } return null; }
  if ((m = /^(-?[\d.]+)px$/.exec(v))) return Number(m[1]);
  if ((m = /^(-?[\d.]+)rem$/.exec(v))) return Number(m[1]) * 16;
  return null;
}
function splitTop(s) { const out = []; let d = 0, cur = ''; for (const c of s) { if (c === '(') d++; if (c === ')') d--; if (c === ',' && !d) { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out; }

const CONTROL = /\.ctl|\.btn-|\.sort-chip|\.open-vote|\.react-btn|\.open-picks|\.rank-num|\.rank-grip|summary|\.ctl-icon/;
const NOT_A_TARGET = /svg|::before|::after|\.dot-ring|\.open-pulse|\.moment-brand|\.p2-chip|\.p2-dot|\bi\b/;
const SESSION = /\.ctl\.btn-|\.ctl-text|\.ctl\.small|\.sort-chip|\.open-vote|\.react-btn|\.open-picks|\.rank-num|\.rank-grip|\.ctl-icon|summary/;
const FIELD = /input|textarea|select/;

// Every violation in a style sheet's .in-room rules.
export function violations(text) {
  const rules = rulesOf(text).filter((r) => /\.in-room|\.is-live-lead/.test(r.sel));
  const vars = {};
  rules.forEach((r) => Object.entries(r.decls).forEach(([k, v]) => { if (k.startsWith('--')) vars[k] = v; }));
  Object.keys(vars).forEach((k) => { const n = px(vars[k], vars); if (n != null) vars[k] = n + 'px'; });
  const bad = [];
  rules.forEach((r) => {
    r.sel.split(',').map((x) => x.trim()).forEach((sel) => {
      const d = r.decls;
      if (CONTROL.test(sel) && !NOT_A_TARGET.test(sel)) {
        ['min-height', 'height', 'min-width', 'width'].forEach((p) => {
          if (d[p] == null) return;
          const n = px(d[p], vars);
          if (n == null) return;
          const floor = SESSION.test(sel) && /height/.test(p) ? 48 : 44;
          if (n < floor) bad.push(sel + ' { ' + p + ': ' + d[p] + ' } is ' + n + ' px, under ' + floor);
        });
      }
      if (FIELD.test(sel) && d['font-size'] != null) {
        const n = px(d['font-size'], vars);
        if (n != null && n < 16) bad.push(sel + ' { font-size: ' + d['font-size'] + ' } is under 16 px');
      }
      if (FIELD.test(sel) && d['min-height'] != null) {
        const n = px(d['min-height'], vars);
        if (n != null && n < 44) bad.push(sel + ' { min-height: ' + d['min-height'] + ' } is under 44');
      }
      ['gap', 'column-gap', 'row-gap'].forEach((p) => {
        if (d[p] == null || /^\s*0\s*$/.test(d[p])) return;
        const n = px(String(d[p]).trim().split(/\s+/)[0], vars);
        if (n != null && n < 8 && !NOT_A_TARGET.test(sel) && !/\.moment-brand/.test(sel)) bad.push(sel + ' { ' + p + ': ' + d[p] + ' } is under 8 px');
      });
    });
  });
  return bad;
}

test('the in-person audience page: no control under 44 px, no session control under 48, no field under 16 px, no gap under 8 px', () => {
  assert.deepEqual(violations(css), []);
});

test('the sizes are really there: the groups the audit measured are set to 48 and 44', () => {
  const rules = rulesOf(css).filter((r) => /\.in-room/.test(r.sel));
  const vars = { '--tap': '48px', '--tap-min': '44px', '--field-font': '16px', '--tap-gap': '8px' };
  const has = (re, prop, min) => rules.some((r) => re.test(r.sel) && px(r.decls[prop], vars) >= min);
  assert.ok(has(/\.ctl\.btn-primary/, 'min-height', 48), 'buttons 48 tall');
  assert.ok(has(/\.sort-chip/, 'min-height', 48), 'pile chips 48 tall');
  assert.ok(has(/\.react-btn/, 'min-height', 48), 'reactions 48 tall');
  assert.ok(has(/\.open-picks \.ctl/, 'min-height', 48), 'choices 48 tall');
  assert.ok(has(/\.ctl-icon/, 'height', 48), 'icon buttons 48');
  assert.ok(has(/\.rank-grip/, 'height', 48), 'the drag handle 48');
  assert.ok(has(/input/, 'min-height', 48), 'fields 48 tall');
  assert.ok(has(/input/, 'font-size', 16), 'fields 16 px');
  assert.ok(has(/\.open-picks, /, 'gap', 8), 'gaps 8');
});

test('negative controls: a 36 px button, a 14 px field, a 2 px gap, and a 44 px session control are each flagged', () => {
  const flagged = (rule) => violations(rule).length;
  assert.equal(flagged('.in-room .p2-panel .ctl.btn-primary { min-height: 36px; }'), 1, 'a 36 px button');
  assert.equal(flagged('.in-room .open-picks .ctl { min-height: 44px; }'), 1, 'a session control at 44');
  assert.equal(flagged('.in-room .p2-pane input { font-size: 14px; }'), 1, 'a 14 px field');
  assert.equal(flagged('.in-room .react-bar { gap: 2px; }'), 1, 'a 2 px gap');
  assert.equal(flagged('.in-room .sort-chip { min-height: 32px; }'), 1, 'the old 32 px chip');
  assert.equal(flagged('.in-room .ctl-icon { width: 36px; height: 36px; }'), 2, 'the old 36 px icon');
  assert.equal(flagged('.in-room .ctl.btn-primary { min-height: var(--tap); } .in-room { --tap: 48px; }'), 0, 'and a good one passes');
});

test('the touch behavior is in the sheet: safe areas on four sides, dvh, no sticky hover, reduced motion, touch-action', () => {
  const block = css.slice(css.indexOf('BEGIN touch-first in-person audience'), css.indexOf('END touch-first in-person audience'));
  ['left', 'right', 'bottom', 'top'].forEach((side) => assert.match(block, new RegExp('env\\(safe-area-inset-' + side + '\\)'), side));
  assert.match(block, /100dvh/);
  assert.match(block, /@media \(hover: none\)/);
  assert.match(block, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(block, /touch-action: manipulation/);
  assert.match(block, /overscroll-behavior/);
  assert.match(block, /@media \(max-height: 30rem\)/);
  assert.match(block, /@media \(min-width: 48rem\)/);
  // Nothing in the audience's page moves the Meet or Zoom panels: every rule names .in-room.
  const mine = rulesOf(block.replace(/^[\s\S]*?\*\//, ''));
  assert.ok(mine.length > 40, 'the block was read: ' + mine.length + ' rules');
  mine.forEach((r) => r.sel.split(',').forEach((x) => assert.match(x.trim(), /^(html:has\(body\.in-room\)|\.in-room)\b|^html:has\(body\.in-room\)/, 'scoped: ' + x.trim())));
  assert.ok(rulesOf(css).length > 1000, 'the parser reads the whole sheet');
});

test('Put in order is one 56 px row of five columns, and Send is sticky with room under the content', () => {
  const rules = rulesOf(css).filter((r) => /\.in-room/.test(r.sel));
  const li = rules.find((r) => /question-rank\.is-touch li$/.test(r.sel));
  assert.ok(li, 'the row rule');
  assert.equal(li.decls['grid-template-columns'].split(' ').filter((x) => x.startsWith('var(') || x.startsWith('minmax(')).length, 5, 'number, words, handle, up, down');
  assert.ok(px(li.decls['min-height'], {}) === 56);
  const send = rules.find((r) => /\.moment-send$/.test(r.sel));
  assert.equal(send.decls.position, 'sticky');
  assert.equal(send.decls.bottom, '0');
  assert.match(send.decls.padding, /--inset-b/, 'the bar itself takes the safe area, so its background fills to the bottom');
  const pane = rules.find((r) => /\.moment-pane$/.test(r.sel) && r.decls['padding-bottom']);
  assert.match(pane.decls['padding-bottom'], /--inset-b/, 'the safe area under the last of a moment with no bar');
});
