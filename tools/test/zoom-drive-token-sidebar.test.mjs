// December 11, 2026 (tick 85): in Zoom, Collaborate runs a second copy of the
// app in the sidebar with its own session storage, so the Drive token the first
// copy was handed was missing there ("Connect Google Drive" showed again).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../../assets/my-drive.js', import.meta.url), 'utf8');
const store = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
function copy(local, zoom) {
  const w = { sessionStorage: store(), localStorage: local, HUB: {}, HSZoomHandoff: zoom ? { active: () => true } : undefined, top: null, location: { href: 'https://x/' } };
  w.window = w; w.parent = {}; w.self = w; w.top = {};
  vm.runInNewContext(src, w);
  return w.MyDrive;
}
const G = 'https://www.googleapis.com/auth/drive.file';

test('in Zoom a second copy of the app finds the token the first was handed', () => {
  const local = store();
  const a = copy(local, true);
  a.accept({ token: 'ya29.t', expires_in: 3000, scope: G, email: 'x@y.z' });
  const b = copy(local, true);
  assert.equal(b.held(), 'ya29.t');
});

test('outside Zoom the token stays in that tab only', () => {
  const local = store();
  copy(local, false).accept({ token: 'ya29.t', expires_in: 3000, scope: G });
  assert.equal(copy(local, false).held(), null);
});
