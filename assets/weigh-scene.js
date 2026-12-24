// Draws the balance (weigh-sim.js) with three.js and gives it to a pointer.
// Nothing here is the only way to do anything: every action is also in the
// list of reasons under it, so the canvas is hidden from assistive technology.
//
//   const scene = await openScene(box, { calm, onPick, onPlaced, onHit });
//   scene.sync(reasons)   the reasons as they are now: added, moved, removed
//   scene.close()
//
// It draws only while something moves, only while it is on the screen, and
// lighter on a slow computer. See the template's tactile-web-interfaces skill.
import { createSim, BLOCK, PAN, PIVOT } from 'weigh/sim';

const THREE_SRC = '/assets/vendor/three-0.170.0/three.module.min.js';
const PLANCK_SRC = '/assets/vendor/planck-1.5.1/planck.mjs';
const FONT = 'Commissioner, system-ui, -apple-system, "Segoe UI", sans-serif';
// Heavier is darker, denser, and taller, so heft never rests on color alone:
// thistle felt, mint glaze, forest iron, and a brass balance.
const LOOK = {
  light: { color: '#DCC4F0', ink: '#162019', roughness: 1, metalness: 0, clearcoat: 0 },
  medium: { color: '#8FD6B4', ink: '#162019', roughness: 0.42, metalness: 0, clearcoat: 0.7 },
  heavy: { color: '#1F4D3A', ink: '#FFFFFF', roughness: 0.5, metalness: 0.55, clearcoat: 0 }
};
const BRASS = '#E2B45C';

export async function openScene(box, opts) {
  const [T, planck] = await Promise.all([import(THREE_SRC), import(PLANCK_SRC)]);
  if (document.fonts?.load) await Promise.race([document.fonts.load('600 32px Commissioner'), new Promise((ok) => setTimeout(ok, 1500))]).catch(() => {});

  const canvas = document.createElement('canvas');
  canvas.className = 'weigh-canvas'; canvas.setAttribute('aria-hidden', 'true');
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap;
  // Neutral keeps the brand's colors as they are on the page.
  renderer.toneMapping = T.NeutralToneMapping;
  box.appendChild(canvas);

  const scene = new T.Scene(), camera = new T.PerspectiveCamera(24, 1, 1, 120);
  scene.environment = room(T, renderer); scene.environmentIntensity = 0.85;
  const sun = new T.DirectionalLight('#ffffff', 1.5);
  sun.position.set(-3, 16, 7); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.radius = 7; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 14, bottom: -4, near: 1, far: 40 });
  scene.add(sun);
  const floor = new T.Mesh(new T.PlaneGeometry(60, 24), new T.ShadowMaterial({ opacity: 0.16 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

  // ---- the balance -------------------------------------------------------
  const brass = new T.MeshStandardMaterial({ color: BRASS, metalness: 0.9, roughness: 0.3 });
  const mesh = (g, m, shade = true) => { const x = new T.Mesh(g, m); x.castShadow = shade; x.receiveShadow = true; return x; };
  const BACK = -1.35;
  const foot = mesh(lathe(T, [[0, 0], [1.05, 0], [1.05, 0.12], [0.9, 0.24], [0.34, 0.34], [0.2, 0.62], [0.15, 1.2], [0.13, PIVOT - 0.2], [0, PIVOT - 0.2]]), brass);
  foot.position.z = BACK; scene.add(foot);
  const beam = new T.Group(); scene.add(beam);
  beam.add(mesh(slab(T, PAN.x * 2 + 0.3, 0.2, 0.22, 0.08), brass));
  const hub = mesh(new T.CylinderGeometry(0.3, 0.3, 0.36, 40), brass); hub.rotation.x = Math.PI / 2; beam.add(hub);
  // The needle points up when the scale is level and leans when it does not.
  const needle = mesh(new T.ConeGeometry(0.07, 0.95, 20), brass); needle.position.y = 0.72; beam.add(needle);
  beam.position.z = BACK;
  const pans = { build: pan('Build it'), leave: pan('Leave it out') };
  function pan(words) {
    const g = new T.Group();
    g.add(mesh(slab(T, PAN.w, PAN.h, 1.9, 0.1), brass));
    const post = mesh(new T.CylinderGeometry(0.09, 0.09, 0.8, 20), brass); post.rotation.x = Math.PI / 2; post.position.z = -1.2; g.add(post);
    const lab = words2d(T, words, PAN.w - 0.2, PAN.h - 0.04, '#162019', 0.33, 1); lab.position.z = 0.956; g.add(lab);
    scene.add(g); return g;
  }

  // ---- the reasons -------------------------------------------------------
  const sim = createSim(planck, { onHit: opts.onHit });
  const drawn = new Map(), geos = {}, mats = {};
  for (const h of Object.keys(LOOK)) {
    const l = LOOK[h];
    geos[h] = slab(T, BLOCK.w, BLOCK.h[h], 1.5, h === 'light' ? 0.2 : h === 'medium' ? 0.12 : 0.05);
    mats[h] = new T.MeshPhysicalMaterial({ color: l.color, roughness: l.roughness, metalness: l.metalness, clearcoat: l.clearcoat, clearcoatRoughness: 0.2, sheen: h === 'light' ? 0.6 : 0, sheenRoughness: 0.6 });
  }
  function dress(d, r) {
    if (d.label) { d.g.remove(d.label); drop(d.label); }
    d.body.geometry = geos[r.heft]; d.body.material = mats[r.heft];
    d.label = words2d(T, r.words, BLOCK.w - 0.3, BLOCK.h[r.heft] - 0.12, LOOK[r.heft].ink, 0.36, 3);
    d.label.position.z = 0.756; d.g.add(d.label); d.heft = r.heft;
  }
  function drop(m) { m.geometry.dispose(); m.material.map?.dispose(); m.material.dispose(); }
  function sync(reasons) {
    const keep = new Set(reasons.map((r) => r.id));
    for (const [id, d] of drawn) if (!keep.has(id)) { sim.remove(id); scene.remove(d.g); drop(d.label); drawn.delete(id); }
    for (const r of reasons) {
      let d = drawn.get(r.id);
      if (!d) {
        d = { g: new T.Group(), body: mesh(geos[r.heft], mats[r.heft]), side: r.side };
        d.g.add(d.body); scene.add(d.g); drawn.set(r.id, d); dress(d, r);
        sim.add(r.id, r.heft, r.side);
      } else {
        if (d.heft !== r.heft) { sim.setHeft(r.id, r.heft); dress(d, r); }
        if (d.side !== r.side) { d.side = r.side; sim.put(r.id, r.side); }
      }
    }
    go();
  }

  // ---- drawing, only while something moves -------------------------------
  let low = false, calm = !!opts.calm, seen = true, raf = 0, last = 0, tall = 0, slow = 0, count = 0, closed = false, lost = false;
  function high() { let y = PIVOT + 2.9; for (const k of sim.blocks.values()) if (k.id !== sim.held?.id) y = Math.max(y, k.p1.y + k.u.h / 2 + 0.5); return y; }
  function frame(now) {
    // Fit the scale's width and the tallest stack, whichever is larger.
    const goal = Math.max(high(), 6.6);
    tall = tall && !now ? tall + (goal - tall) * 0.12 : goal;
    const v = Math.tan((camera.fov / 2) * Math.PI / 180), h = tall + 0.55;
    const dist = Math.max(h / 2 / v, 8.35 / 2 / v / camera.aspect) + 0.95;
    const mid = (Math.max(h, 8.35 / camera.aspect)) / 2 - 0.45;
    camera.position.set(0, mid + dist * 0.09, dist); camera.lookAt(0, mid, 0);
    return Math.abs(goal - tall) > 0.02;
  }
  function pose(o, p, f) {
    o.position.x = p.p0.x + (p.p1.x - p.p0.x) * f; o.position.y = p.p0.y + (p.p1.y - p.p0.y) * f;
    o.rotation.z = p.p0.a + (p.p1.a - p.p0.a) * f;
  }
  function paint(f) {
    for (const [id, d] of drawn) { const k = sim.blocks.get(id); if (k) pose(d.g, k, f); }
    pose(beam, sim.arm, f);
    for (const p of sim.pans) pose(pans[p.side], p, f);
    renderer.render(scene, camera);
  }
  // At rest the list is told where everything really is. One reason can push
  // another off its pan, and the list must never say otherwise.
  function settled() {
    for (const [id, d] of drawn) { const side = sim.sideOf(id); if (side !== d.side) { d.side = side; opts.onPlaced?.(id, side); } }
  }
  function tick(t) {
    raf = 0; if (closed || lost) return;
    const dt = last ? Math.min(0.1, (t - last) / 1000) : 1 / 60;
    // The first frames compile shaders; judge the computer by the ones after.
    if (last && count < 90) { count += 1; if (count > 20) slow += t - last; if (count === 50 && slow / 30 > 28) { lighter(); slow = 0; } if (count === 89 && low && slow / 39 > 55) calm = true; }
    last = t;
    const f = sim.advance(dt), moving = frame();
    paint(f);
    if (sim.resting() && !moving) { settled(); last = 0; return; }
    // Changing the quality or size above may have asked for the next frame already.
    if (!raf) raf = requestAnimationFrame(tick);
  }
  function lighter() { low = true; renderer.shadowMap.enabled = false; scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; }); size(); }
  // Reduced motion: solve the fall whole and draw where it ends.
  function go() {
    if (closed || lost) return;
    if (calm && !sim.held) { sim.settle(); frame(true); paint(1); settled(); return; }
    if (!raf && seen && !document.hidden) { last = 0; raf = requestAnimationFrame(tick); }
  }
  function size() {
    const w = box.clientWidth, h = box.clientHeight; if (!w || !h) return;
    // A side panel is few pixels, so its words stay sharp even when drawing is light.
    renderer.setPixelRatio(Math.min(low ? (w * h < 150000 ? 1.5 : 1) : 2, window.devicePixelRatio || 1)); renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    frame(true);
    const wide = Math.tan((camera.fov / 2) * Math.PI / 180) * (camera.position.z - 0.75) * camera.aspect;
    sim.widen(Math.max(4.1, Math.min(7.5, wide - 0.1)));
    paint(1); go();
  }
  const ro = new ResizeObserver(size); ro.observe(box);
  const io = new IntersectionObserver((e) => { seen = e[e.length - 1].isIntersecting; if (seen) go(); else if (raf) { cancelAnimationFrame(raf); raf = 0; } }); io.observe(box);
  const onHide = () => { if (document.hidden) { if (raf) cancelAnimationFrame(raf); raf = 0; hand = null; box.classList.remove('is-holding'); sim.release(); } else go(); };
  document.addEventListener('visibilitychange', onHide);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; opts.onLost?.(); });
  canvas.addEventListener('webglcontextrestored', () => { lost = false; scene.environment = room(T, renderer); size(); opts.onBack?.(); });

  // ---- the hand ----------------------------------------------------------
  const ray = new T.Raycaster(), plane = new T.Plane(new T.Vector3(0, 0, 1), 0), at = new T.Vector3(), spot = new T.Vector2();
  // The pointer on the plane of the blocks' faces, which is what a hand touches.
  function where(e) {
    const r = canvas.getBoundingClientRect();
    spot.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2);
    plane.constant = -0.75; ray.setFromCamera(spot, camera);
    return ray.ray.intersectPlane(plane, at) ? { x: at.x, y: at.y } : null;
  }
  // Half of 44 pixels, in the scale's own units, for a finger.
  const reach = (h = canvas.clientHeight) => 22 * 2 * Math.tan((camera.fov / 2) * Math.PI / 180) * (camera.position.z - 0.75) / (h || 1);
  let hand = null;
  canvas.addEventListener('pointerdown', (e) => {
    if (hand !== null || (e.pointerType === 'mouse' && e.button)) return;
    const p = where(e), id = p && sim.pick(p.x, p.y, e.pointerType === 'touch' ? reach() : 0); if (!id) return;
    hand = e.pointerId;
    try { canvas.setPointerCapture(hand); } catch (x) {}
    sim.grab(id, p.x, p.y); box.classList.add('is-holding');
    if (drawn.has(id)) opts.onPick?.(id);
    go();
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = where(e); if (!p) return;
    if (hand === null) { if (e.pointerType === 'mouse') canvas.style.cursor = sim.pick(p.x, p.y) ? 'grab' : ''; return; }
    if (e.pointerId !== hand) return;
    sim.moveTo(p.x, p.y); go();
  });
  const let_go = (e) => {
    if (e.pointerId !== hand) return;
    hand = null; box.classList.remove('is-holding');
    sim.letGo(); if (calm) while (sim.held) sim.step();
    go();
  };
  canvas.addEventListener('pointerup', let_go); canvas.addEventListener('pointercancel', let_go); canvas.addEventListener('lostpointercapture', let_go);
  // A finger on a block moves it; a finger anywhere else scrolls the panel.
  canvas.addEventListener('touchstart', (e) => { const t = e.changedTouches[0], p = t && where(t); if (p && sim.pick(p.x, p.y, reach())) e.preventDefault(); }, { passive: false });

  size();
  return {
    sync, sim, canvas,
    set calm(v) { calm = !!v; go(); },
    get state() { return { low, calm, running: !!raf, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }; },
    // Where a block or a pan is on the page, for tests that use a real pointer.
    at(id) { const k = sim.blocks.get(id) || sim.pans.find((p) => p.id === id); const v = new T.Vector3(k.p1.x, k.p1.y, 0.75).project(camera), r = canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; },
    close() { closed = true; if (raf) cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', onHide); renderer.dispose(); canvas.remove(); }
  };
}

// ---- pieces ---------------------------------------------------------------
function slab(T, w, h, d, r) {
  const s = new T.Shape(), x = w / 2 - r, y = h / 2 - r;
  s.moveTo(-x, -y - r); s.lineTo(x, -y - r); s.absarc(x, -y, r, -Math.PI / 2, 0); s.lineTo(x + r, y); s.absarc(x, y, r, 0, Math.PI / 2);
  s.lineTo(-x, y + r); s.absarc(-x, y, r, Math.PI / 2, Math.PI); s.lineTo(-x - r, -y); s.absarc(-x, -y, r, Math.PI, Math.PI * 1.5);
  const b = Math.min(0.06, r);
  const g = new T.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 4, curveSegments: 8 });
  g.center(); return g;
}
function lathe(T, pts) { return new T.LatheGeometry(pts.map((p) => new T.Vector2(p[0], p[1])), 48); }
// Words on a face, as large as fits, drawn at twice their size on the screen.
function words2d(T, words, w, h, ink, size, most) {
  const px = 170, c = document.createElement('canvas'); c.width = Math.round(w * px); c.height = Math.round(h * px);
  const g = c.getContext('2d'); let set = [], s = size * px;
  for (; s > 26; s -= 2) {
    g.font = '600 ' + s + 'px ' + FONT;
    const within = (room) => { const out = []; let line = ''; for (const word of words.split(' ')) { const next = line ? line + ' ' + word : word; if (line && g.measureText(next).width > room) { out.push(line); line = word; } else line = next; } out.push(line); return out; };
    set = within(c.width);
    // The narrowest lines that take no more of them, so no word sits alone.
    for (let room = c.width * 0.95, n = set.length; room > c.width * 0.5; room -= c.width * 0.05) { const even = within(room); if (even.length > n || even.some((l) => g.measureText(l).width > c.width)) break; set = even; }
    if (set.length <= most && set.length * s * 1.12 <= c.height && set.every((l) => g.measureText(l).width <= c.width)) break;
  }
  g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
  set.forEach((l, i) => g.fillText(l, c.width / 2, c.height / 2 + (i - (set.length - 1) / 2) * s * 1.12, c.width));
  const map = new T.CanvasTexture(c); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 4;
  const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map, transparent: true, toneMapped: false, depthWrite: false }));
  return m;
}
// A small lit room for metal to reflect: a window above, one at each side.
function room(T, renderer) {
  const s = new T.Scene(); s.background = new T.Color('#b9bfb9');
  const pane = (w, h, x, y, z, k) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(k, k, k), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  pane(9, 5, 0, 8, 3, 7); pane(3, 8, -8, 2, 4, 3.4); pane(2, 8, 8, 3, 2, 2.2); pane(12, 4, 0, 2.5, 9, 2.4); pane(14, 5, 0, -7, 0, 0.5);
  const p = new T.PMREMGenerator(renderer), t = p.fromScene(s, 0.03).texture; p.dispose();
  return t;
}
