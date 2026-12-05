// Every control's label reads in every state (real call, December 4, 2026:
// "Send everyone to a room" turned solid light blue with no words while the
// pointer stayed on it, because the card drew it outlined in the accent and
// the panel's hover filled it with the same accent). This draws every
// PanelControls weight in headless Chrome, on the site, in Meet's panel, in a
// part card, and on the room page, light and dark, at rest and hovered,
// focused, and pressed, and fails when the words (or an icon alone) fall
// under 3:1 against the fill they sit on. :hover, :focus, :focus-visible, and
// :active are rewritten as classes so one page shows every state at once.
// Skipped when Chrome is not installed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const MIN = 3;

export function stateCss(css) {
  return css
    .replace(/:focus-visible\b/g, '.is-focus-visible')
    .replace(/:focus(?![-\w])/g, '.is-focus')
    .replace(/:hover\b/g, '.is-hover')
    .replace(/:active\b/g, '.is-active');
}

const VARIANTS = ['primary', 'tonal', 'outline', 'text', 'icon', 'danger', 'primary small', 'tonal small', 'outline small',
  { v: 'tonal', pressed: true }, { v: 'outline', pressed: true }, { v: 'text ctl-item', menu: true }, { v: 'danger ctl-item', menu: true }];
const STATES = [[], ['is-hover'], ['is-focus'], ['is-focus', 'is-focus-visible'], ['is-active'], ['is-hover', 'is-focus'], ['is-hover', 'is-active', 'is-focus']];
const CONTEXTS = {
  site: '<main class="wrap"><div class="actions">@</div></main>',
  panel: '<main class="addon-panel live-page p2-panel"><div class="p2-pane"><div class="actions">@</div></div></main>',
  card: '<main class="addon-panel live-page p2-panel"><div class="p2-pane"><div class="pc"><div class="open-add is-stack">@</div></div></div></main>',
  room: '<main class="addon-panel live-page p2-panel room-panel"><div class="p2-pane"><div class="pc"><div class="actions">@</div></div></div></main>'
};

function page() {
  const css = stateCss(readFileSync(join(root, 'assets/site.css'), 'utf8'));
  const js = readFileSync(join(root, 'assets/panel-controls.js'), 'utf8');
  const blocks = Object.entries(CONTEXTS).map(([k, h]) => `<section data-ctx="${k}">${h.replace('@', '')}</section>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style><style>*,*::before,*::after{transition:none!important;animation:none!important}</style></head><body>${blocks}<script>${js}</script><script>
    var V = ${JSON.stringify(VARIANTS)}, S = ${JSON.stringify(STATES)};
    document.querySelectorAll('section[data-ctx]').forEach(function (sec) {
      var host = sec.querySelector('.actions, .open-add') || sec.querySelector('main');
      V.forEach(function (v) {
        var o = typeof v === 'string' ? { v: v } : v;
        S.forEach(function (st) {
          var b = PanelControls.button({ label: 'Send everyone to a room', variant: o.v, icon: 'users-three', pressed: o.pressed ? true : null });
          st.forEach(function (c) { b.classList.add(c); });
          b.dataset.name = sec.dataset.ctx + ' ' + o.v + (o.pressed ? ' pressed' : '') + ' [' + (st.join('+') || 'rest') + ']';
          if (o.menu) { var pop = document.createElement('div'); pop.className = 'ctl-pop'; pop.style.position = 'static'; pop.appendChild(b); host.appendChild(pop); }
          else host.appendChild(b);
        });
      });
    });
  </script></body></html>`;
}

const MEASURE = `(() => {
  const cv = document.createElement('canvas').getContext('2d');
  const parse = (s) => {
    let m = /^color\\(srgb ([\\d.e-]+) ([\\d.e-]+) ([\\d.e-]+)(?: \\/ ([\\d.e-]+))?\\)$/.exec(s);
    if (m) return [m[1] * 255, m[2] * 255, m[3] * 255, m[4] == null ? 1 : +m[4]];
    m = /^rgba?\\(([\\d.]+),? ([\\d.]+),? ([\\d.]+)(?:[,/] ?([\\d.]+))?\\)$/.exec(s);
    if (m) return [+m[1], +m[2], +m[3], m[4] == null ? 1 : +m[4]];
    cv.fillStyle = '#000'; cv.fillStyle = s; const f = cv.fillStyle;
    if (f[0] === '#') return [parseInt(f.slice(1, 3), 16), parseInt(f.slice(3, 5), 16), parseInt(f.slice(5, 7), 16), 1];
    m = /rgba?\\(([\\d.]+), ([\\d.]+), ([\\d.]+)(?:, ([\\d.]+))?\\)/.exec(f);
    if (m) return [+m[1], +m[2], +m[3], m[4] == null ? 1 : +m[4]];
    throw new Error('Unread color: ' + s);
  };
  const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const fill = (el) => { const chain = []; for (let e = el; e; e = e.parentElement) chain.unshift(parse(getComputedStyle(e).backgroundColor)); return chain.reduce((acc, c) => over(c, acc), [255, 255, 255, 1]); };
  return [...document.querySelectorAll('[data-name]')].map((b) => {
    const words = b.querySelector('.ctl-label') || b.querySelector('svg') || b;
    const bg = fill(b), fg = over(parse(getComputedStyle(words).color), bg);
    return { name: b.dataset.name, ratio: Math.round(ratio(fg, bg) * 100) / 100, fg: getComputedStyle(words).color, bg: getComputedStyle(b).backgroundColor };
  });
})()`;

async function chrome() {
  const dir = mkdtempSync(join(tmpdir(), 'hs-ctl-'));
  const proc = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', '--allow-file-access-from-files', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const ws = await new Promise((res, rej) => {
    let buf = '';
    const t = setTimeout(() => rej(new Error('Chrome did not start in 20 s')), 20000);
    proc.stderr.on('data', (d) => { buf += d; const m = /DevTools listening on (ws:\S+)/.exec(buf); if (m) { clearTimeout(t); res(m[1]); } });
    proc.on('exit', () => { clearTimeout(t); rej(new Error('Chrome exited before it was ready.')); });
  });
  return { ws, dir, async close() { const gone = new Promise((r) => proc.once('exit', r)); proc.kill(); await gone; rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); } };
}

function cdp(url) {
  const sock = new WebSocket(url);
  let id = 0; const wait = new Map(); const listeners = [];
  sock.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && wait.has(m.id)) { const w = wait.get(m.id); wait.delete(m.id); m.error ? w.rej(new Error(m.error.message)) : w.res(m.result); }
    else listeners.forEach((l) => l(m));
  };
  return new Promise((res) => sock.onopen = () => res({
    send(method, params = {}, sessionId) { const n = ++id; sock.send(JSON.stringify({ id: n, method, params, sessionId })); return new Promise((r, j) => wait.set(n, { res: r, rej: j })); },
    on(fn) { listeners.push(fn); },
    close() { sock.close(); }
  }));
}

test('stateCss turns the four state pseudo-classes into classes and leaves :focus-within alone', () => {
  assert.equal(stateCss('.a:hover, .b:focus, .c:focus-visible, .d:active, .e:focus-within'), '.a.is-hover, .b.is-focus, .c.is-focus-visible, .d.is-active, .e:focus-within');
});

test('every control label reads at 3:1 or better in every state, light and dark', { skip: !existsSync(CHROME) && 'Chrome is not installed', timeout: 60000 }, async () => {
  const c = await chrome();
  const file = join(c.dir, 'controls.html');
  writeFileSync(file, page());
  const b = await cdp(c.ws);
  try {
    const { targetId } = await b.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await b.send('Target.attachToTarget', { targetId, flatten: true });
    const s = (m, p) => b.send(m, p, sessionId);
    await s('Page.enable');
    const bad = [];
    for (const scheme of ['light', 'dark']) {
      await s('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
      const loaded = new Promise((r) => b.on((m) => { if (m.sessionId === sessionId && m.method === 'Page.loadEventFired') r(); }));
      await s('Page.navigate', { url: pathToFileURL(file).href });
      await loaded;
      const out = (await s('Runtime.evaluate', { expression: MEASURE, returnByValue: true })).result.value;
      assert.ok(out && out.length > 300, 'the page drew its controls');
      out.filter((r) => r.ratio < MIN).forEach((r) => bad.push(`${scheme} ${r.name}: ${r.ratio}:1 (${r.fg} on ${r.bg})`));
    }
    assert.deepEqual(bad, []);
  } finally { b.close(); await c.close(); }
});
