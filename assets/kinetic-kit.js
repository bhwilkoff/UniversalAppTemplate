// Kinetic slides (DECISIONS.md, "Kinetic slides"). A slide holding a kinetic
// fence is drawn here in 3D, on everyone's own stage, from the same text and
// the same step every stage already follows, so nothing new is sent through a
// call. Each point of the fence arrives as one step. Where WebGL 2 is missing,
// or the drawing fails, the deck kit's own slide stays in its place.
//
// KineticKit.show(box, text, at, shown, svg) takes over box when slide `at` of
// the deck text is kinetic, and returns false otherwise; `svg` is the still
// slide, shown until the first frame is drawn. KineticKit.clear(box) gives the
// box back, and KineticKit.drop(box) frees its 3D context for good.
// three.js is vendored (assets/vendor/three-0.170.0, MIT) and loaded only when
// a kinetic slide is on the stage. A new kind is a function in KINDS below and a
// row in SlidesLib.KINETIC_KINDS; look at it with tools/motion/look.mjs.
(function () {
  var L = window.SlidesLib;
  if (!L || !L.kineticAt) return;
  var SRC = '/assets/vendor/three-0.170.0/three.module.min.js';
  var W = 960, H = 600;
  var PAPER = '#131916', INK = '#E8EDEA', DARK = '#131916', MUTED = '#3A4540', SIDE = '#cfd6d2';
  var ACCENTS = ['#DCC4F0', '#8FD6B4', '#F2C879', '#9CC7F0', '#F2A79C'];
  var FONT = 'Commissioner, system-ui, -apple-system, "Segoe UI", sans-serif';
  var STEP = 0.9;

  var loading = null, threeNow = null;
  function three() { return loading || (loading = import(SRC)); }
  function fonts() {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    var wait = new Promise(function (ok) { setTimeout(ok, 1500); });
    return Promise.race([Promise.all([document.fonts.load('600 64px Commissioner'), document.fonts.load('400 64px Commissioner')]), wait]).catch(function () {});
  }
  // A point's picture, read so WebGL may draw it: only from a host that allows
  // it (CORS), and given four seconds. A picture that fails leaves the words.
  var pictures = {};
  function picture(url) {
    if (!pictures[url]) pictures[url] = new Promise(function (ok) {
      var img = new Image(), done = false;
      var end = function (v) { if (!done) { done = true; ok(v); } };
      img.crossOrigin = 'anonymous';
      img.onload = function () { end(img); };
      img.onerror = function () { console.log('[kinetic] a picture did not load: ' + url); end(null); };
      setTimeout(function () { end(null); }, 4000);
      img.src = url;
    });
    return pictures[url];
  }
  var able = null;
  function canMove() {
    if (able !== null) return able;
    try {
      var g = document.createElement('canvas').getContext('webgl2');
      able = !!g;
      var x = g && g.getExtension('WEBGL_lose_context');
      if (x) x.loseContext();
    } catch (e) { able = false; }
    return able;
  }
  function calm() { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function hash(n) { var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function easeOut(x) { return 1 - Math.pow(1 - x, 3); }
  function easeInOut(x) { return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function bump(q) { return Math.sin(q * Math.PI) * (1 - q); }
  function accent(i) { return ACCENTS[i % ACCENTS.length]; }

  // Words on a face, drawn on a canvas and fitted: the largest size that keeps
  // them within `most` lines and inside the face. A picture takes the top of
  // the face, cropped to fill it, and the words go under it.
  function lines(ctx, words, width) {
    var out = [], line = '';
    String(words).split(/\s+/).forEach(function (w) {
      var next = line ? line + ' ' + w : w;
      if (line && ctx.measureText(next).width > width) { out.push(line); line = w; } else line = next;
    });
    if (line) out.push(line);
    return out;
  }
  // A face is drawn unlit, at its true colors (MeshBasicMaterial, no tone
  // mapping), so a point's words never darken under a light's angle or another
  // piece's shadow (Ben, 2026-11-30: "many of the individual cards on a slide
  // are now darker than they should be"). Bodies, edges, and shadows stay lit.
  function face(T, words, o, img) {
    var c = document.createElement('canvas');
    c.width = o.w; c.height = o.h;
    var ctx = c.getContext('2d');
    if (o.radius != null) {
      // A pill or a rounded label: its own shape, with nothing drawn outside it.
      var rr = Math.min(o.h / 2, o.radius * o.h), lw = o.border ? Math.max(4, Math.round(o.h * 0.07)) : 0;
      ctx.beginPath(); ctx.roundRect(lw / 2 + 1, lw / 2 + 1, o.w - lw - 2, o.h - lw - 2, rr);
      if (o.bg && o.bg !== 'transparent') { ctx.fillStyle = o.bg; ctx.fill(); }
      if (o.border) { ctx.lineWidth = lw; ctx.strokeStyle = o.border; ctx.stroke(); }
    } else if (o.bg !== 'transparent') { ctx.fillStyle = o.bg; ctx.fillRect(0, 0, o.w, o.h); }
    var band = o.stripe ? Math.round(o.h * 0.07) : 0;
    if (o.stripe) { ctx.fillStyle = o.stripe; ctx.fillRect(0, 0, o.w, band); }
    var pad = o.pad == null ? 0.08 : o.pad, top = band, tall = o.h - band, most = o.most || 3;
    if (img && img.naturalWidth) {
      var gap = Math.round(o.w * 0.04), bx = gap, by = band + gap, bw = o.w - 2 * gap, bh = Math.round((o.h - band) * 0.6) - gap;
      var s = Math.max(bw / img.naturalWidth, bh / img.naturalHeight), sw = bw / s, sh = bh / s;
      try { ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, bx, by, bw, bh); } catch (e) {}
      top = by + bh; tall = o.h - top; most = Math.min(most, 2);
    }
    var room = o.w * (1 - 2 * pad), fit = tall * (1 - 2 * Math.min(pad, 0.12)), size = o.size, set = [];
    for (; size > 16; size -= 3) {
      ctx.font = (o.weight || 600) + ' ' + size + 'px ' + FONT;
      set = lines(ctx, words, room);
      if (set.length <= most && set.length * size * 1.18 <= fit && set.every(function (l) { return ctx.measureText(l).width <= room; })) break;
    }
    ctx.fillStyle = o.fg; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
    var mid = top + tall / 2 - (set.length - 1) * size * 0.59;
    set.forEach(function (l, i) { ctx.fillText(l, o.w / 2, mid + i * size * 1.18); });
    var tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }
  function rounded(T, w, h, d, r) {
    var s = new T.Shape(), x = -w / 2 + r, y = -h / 2 + r, iw = w - 2 * r, ih = h - 2 * r;
    s.moveTo(x, y - r); s.lineTo(x + iw, y - r); s.quadraticCurveTo(x + iw + r, y - r, x + iw + r, y);
    s.lineTo(x + iw + r, y + ih); s.quadraticCurveTo(x + iw + r, y + ih + r, x + iw, y + ih + r);
    s.lineTo(x, y + ih + r); s.quadraticCurveTo(x - r, y + ih + r, x - r, y + ih);
    s.lineTo(x - r, y); s.quadraticCurveTo(x - r, y - r, x, y - r);
    var b = Math.min(r, d / 3);
    var g = new T.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b * 0.6, bevelSegments: 3, curveSegments: 5 });
    g.center();
    return g;
  }
  // A card: light paper, the point's words (and picture) on its front, a
  // colored stripe across the top, and optionally its number on the back.
  function card(T, point, i, o) {
    o = o || {};
    var w = o.w || 3.6, h = o.h || 2.25, d = o.d || 0.05, px = o.px || 200;
    var side = new T.MeshStandardMaterial({ color: SIDE, roughness: 0.8 });
    // A kind dresses its cards in its own material: a sticky note (bg the
    // accent, no stripe), a dark tag, a cream plant label, an outlined card.
    var look = function (k) { return { w: Math.round(w * px), h: Math.round(h * px), bg: k.bg || INK, fg: k.fg || DARK, stripe: k.stripe === false ? null : (k.stripe || accent(i)), border: k.border, radius: k.border ? 0.06 : undefined, size: o.size || 78, most: o.most || 4, pad: 0.1 }; };
    var front = new T.MeshBasicMaterial({ toneMapped: false, map: face(T, point.words, look(o), point.img) });
    var back = o.back ? new T.MeshBasicMaterial({ toneMapped: false, map: face(T, String(i + 1), { w: Math.round(w * 100), h: Math.round(h * 100), bg: accent(i), fg: DARK, size: 120, most: 1 }) }) : side;
    var mats = o.flat ? [side, side, front, side, side, side] : [side, side, side, side, front, back];
    var m = new T.Mesh(o.flat ? new T.BoxGeometry(w, d, h) : new T.BoxGeometry(w, h, d), mats);
    // A card throws a shadow onto the floor and stands, never takes one onto its
    // words (Ben, 2026-11-30: One at a time darkened the cards waiting below).
    m.castShadow = true; m.receiveShadow = false;
    m.userData.words = true;
    // A second face to swap in (the spotlight's lit tag).
    if (o.alt) { m.userData.main = front; m.userData.alt = new T.MeshBasicMaterial({ toneMapped: false, map: face(T, point.words, look(o.alt), point.img) }); }
    return m;
  }

  // Where a piece falls on the stage, as a box from -1 to 1 each way, so a
  // kind can keep its words clear of each other and of the headline, and the
  // check (tools/motion/look.mjs) can measure that they are.
  function onScreen(T, camera, obj) {
    obj.updateWorldMatrix(true, true);
    var box = new T.Box3().setFromObject(obj), v = new T.Vector3(), r = { x0: 9, y0: 9, x1: -9, y1: -9 };
    if (box.isEmpty()) return null;
    for (var k = 0; k < 8; k++) {
      v.set(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z).project(camera);
      if (v.z > 1) return null;
      r.x0 = Math.min(r.x0, v.x); r.x1 = Math.max(r.x1, v.x); r.y0 = Math.min(r.y0, v.y); r.y1 = Math.max(r.y1, v.y);
    }
    r.x0 = Math.max(-1, r.x0); r.x1 = Math.min(1, r.x1); r.y0 = Math.max(-1, r.y0); r.y1 = Math.min(1, r.y1);
    return r.x0 < r.x1 && r.y0 < r.y1 ? r : null;
  }
  function crosses(a, b, pad) { pad = pad || 0; return a.x0 < b.x1 + pad && b.x0 < a.x1 + pad && a.y0 < b.y1 + pad && b.y0 < a.y1 + pad; }
  // The headline's foot, as the same -1 to 1: words drawn above it would sit
  // on the headline.
  var CEILING = 0.5;
  function aim(camera) { camera.aspect = W / H; camera.updateProjectionMatrix(); camera.updateMatrixWorld(true); }

  // The room every kind is drawn in: a soft key light, a fill in the site's
  // lilac, a light from the front for the words, and a floor that shows only
  // shadows, so the slide's paper shows through.
  function world(T, dark) {
    var scene = new T.Scene();
    scene.fog = new T.Fog(PAPER, 24, 48);
    scene.add(new T.HemisphereLight('#ffffff', '#1d2622', dark ? 0.35 : 1.5));
    var key = new T.DirectionalLight('#ffffff', dark ? 0.35 : 2.2);
    // High and nearly overhead, so a piece's shadow stays under it and never
    // stretches back across the pieces behind (Ben, 2026-11-30: "the shadows
    // on some of the kinetic slides get in the way of the other content").
    key.position.set(-2.5, 16, 5);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    var sc = key.shadow.camera; sc.left = -14; sc.right = 14; sc.top = 14; sc.bottom = -14; sc.near = 1; sc.far = 50;
    key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
    scene.add(key);
    var fill = new T.DirectionalLight('#DCC4F0', dark ? 0.15 : 0.55);
    fill.position.set(9, 4, 6);
    scene.add(fill);
    var front = new T.DirectionalLight('#ffffff', dark ? 0.12 : 0.7);
    front.position.set(0, 3, 12);
    scene.add(front);
    var floor = new T.Mesh(new T.PlaneGeometry(120, 120), new T.ShadowMaterial({ opacity: 0.28 }));
    floor.userData.floor = true;
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
    var camera = new T.PerspectiveCamera(30, W / H, 0.1, 140);
    return { scene: scene, camera: camera, key: key };
  }
  // A camera that eases toward where the step wants it.
  function rig(T, camera, pos, look) {
    var at = new T.Vector3().fromArray(pos), see = new T.Vector3().fromArray(look), goal = at.clone(), aim = see.clone();
    camera.position.copy(at); camera.lookAt(see);
    return {
      to: function (p, l, now) { goal.fromArray(p); aim.fromArray(l); if (now) { at.copy(goal); see.copy(aim); } },
      step: function (dt, still) {
        var k = still ? 1 : 1 - Math.exp(-dt * 3);
        at.lerp(goal, k); see.lerp(aim, k);
        camera.position.copy(at); camera.lookAt(see);
        return at.distanceTo(goal) > 0.01 || see.distanceTo(aim) > 0.01;
      }
    };
  }

  // Each piece moves from where it is toward where its step puts it, so going
  // back a step plays the same move in reverse, and a late joiner's stage
  // simply starts with the pieces already in place.
  function piece(apply) { return { p: 0, to: 0, apply: apply }; }
  function settle(items, dt, still) {
    var busy = false;
    items.forEach(function (it) {
      if (still) it.p = it.to;
      else if (it.p !== it.to) { var d = dt / STEP; it.p = it.to > it.p ? Math.min(it.to, it.p + d) : Math.max(it.to, it.p - d); }
      if (it.p !== it.to) busy = true;
    });
    return busy;
  }
  // The usual shape of a kind: pieces with a target from the step, applied
  // every frame, plus anything else the kind moves (a camera, a light).
  function kind(w, items, onSet, onUpdate) {
    return {
      scene: w.scene, camera: w.camera,
      set: function (b, now) { onSet(b, now); if (now) items.forEach(function (it) { it.p = it.to; }); },
      update: function (dt, t, still) {
        var busy = settle(items, dt, still);
        items.forEach(function (it) { if (it.apply) it.apply(it.p, t, still); });
        var more = onUpdate ? onUpdate(dt, t, still) : false;
        return busy ? true : more;
      }
    };
  }
  function upto(items, b) { items.forEach(function (it, i) { it.to = i < b ? 1 : 0; }); }
  function only(items, b) { items.forEach(function (it, i) { it.to = i === b - 1 ? 1 : 0; }); }

  var KINDS = {};

  // Blocks stack up: each point is a block that drops onto the one before.
  KINDS.stack = function (T, points) {
    var w = world(T), items = [], mats = [], h = 0.95, beat = 0, dim = new T.Color(MUTED);
    points.forEach(function (point, i) {
      var bw = 6.2 - i * 0.28, color = accent(i);
      var mat = new T.MeshStandardMaterial({ color: color, roughness: 0.55, transparent: true });
      var block = new T.Mesh(rounded(T, bw, h, 2.3, 0.12), mat);
      block.castShadow = true; block.receiveShadow = true;
      var label = new T.Mesh(new T.PlaneGeometry(bw - 0.3, h - 0.12), new T.MeshBasicMaterial({ toneMapped: false, map: face(T, point.words, { w: Math.round((bw - 0.3) * 200), h: Math.round((h - 0.12) * 200), bg: color, fg: DARK, size: 66, most: 2, pad: 0.04 }), transparent: true }));
      label.position.z = 1.151; label.userData.words = true;
      block.add(label);
      var g = new T.Group(); g.add(block); w.scene.add(g);
      var y = h / 2 + i * (h + 0.02), x = (hash(i + 1) - 0.5) * 0.3, ry = (hash(i + 9) - 0.5) * 0.12;
      items.push(piece(function (p) {
        g.visible = p > 0;
        var fall = Math.min(1, p / 0.72), q = clamp((p - 0.72) / 0.28);
        // A short drop that fades in, so a falling block never crosses the headline.
        g.position.set(x, y + 1.5 * (1 - fall * fall) + 0.32 * bump(q), 0);
        g.rotation.y = ry + (1 - easeOut(p)) * 0.5;
        block.scale.set(1 + 0.05 * bump(q), 1 - 0.1 * bump(q), 1);
        mat.opacity = label.material.opacity = clamp(p / 0.4);
        mat.color.set(color).lerp(dim, i < beat - 1 ? 0.18 : 0);
      }));
      mats.push(mat);
    });
    var cam = rig(T, w.camera, [0, 4, 16], [0, 1, 0]);
    return kind(w, items, function (b, now) {
      beat = b; upto(items, b);
      var top = Math.max(1, b) * (h + 0.02), d = 12 + top * 1.25;
      cam.to([0, top * 0.5 + d * 0.22, d], [0, top * 0.5 + d * 0.035 + 0.8, 0], now);
    }, function (dt, t, still) { return cam.step(dt, still); });
  };

  // Cards land in a pile: each point is a card that falls onto the others.
  KINDS.pile = function (T, points) {
    // A card is tossed in from the side, low across the table, so it never
    // passes over the headline; the cards under the newest one dim, so the
    // edges of their words read as the pile and not as the point.
    var w = world(T), items = [], beat = 0;
    points.forEach(function (point, i) {
      var c = card(T, point, i, { flat: true, w: 3.0, h: 2.6, d: 0.03, size: 80, bg: accent(i), stripe: false });
      w.scene.add(c);
      var a = hash(i + 3) * Math.PI * 2, r = i ? 0.3 + hash(i + 5) * 0.45 : 0, side = i % 2 ? 1 : -1;
      var land = { x: Math.cos(a) * r, y: 0.03 + i * 0.05, z: Math.sin(a) * r * 0.55, ry: (hash(i + 7) - 0.5) * (i === points.length - 1 ? 0.25 : 0.6) };
      var from = { x: land.x + side * 9, y: land.y + 0.9, z: land.z + 0.6, rx: 0, rz: side * 0.5, ry: land.ry - side * 1.2 };
      items.push(piece(function (p) {
        c.visible = p > 0;
        c.material[2].color.setScalar(i < beat - 1 ? 0.66 : 1);
        var f = clamp(p / 0.82), q = clamp((p - 0.82) / 0.18), e = easeOut(f);
        c.position.set(lerp(from.x, land.x, e), lerp(from.y, land.y, f * f) + 0.12 * bump(q), lerp(from.z, land.z, e));
        c.rotation.set(lerp(from.rx, 0, e), lerp(from.ry, land.ry, e), lerp(from.rz, 0, e) + 0.03 * Math.sin(q * Math.PI));
      }));
    });
    w.camera.position.set(0, 8.2, 6.6);
    w.camera.lookAt(0, 0, -0.9);
    return kind(w, items, function (b) { beat = b; upto(items, b); });
  };

  // Cards come forward: the points wait face down in a row, and each step
  // turns one over and brings it to the front; the ones already said go back
  // to the row face up.
  KINDS.forward = function (T, points) {
    var w = world(T), n = points.length, items = [];
    // The row waits behind the front card, and a card leaves the front before
    // the next one arrives, so the two never pass through each other.
    var front = { x: 0, y: 2.55, z: 1.8 }, span = Math.min(1.75, 10 / Math.max(1, n - 1)), small = Math.min(0.42, span * 0.94 / 3.8);
    var cards = points.map(function (point, i) {
      var g = new T.Group(); g.add(card(T, point, i, { w: 3.8, h: 2.4, size: 80, back: true })); w.scene.add(g);
      // The row's cards stand on the floor, not half through it, where the
      // floor's shadow darkened their lower halves.
      var c = { g: g, out: piece(), up: piece(), row: { x: (i - (n - 1) / 2) * span, y: 2.4 * small / 2 + 0.03, z: 0.2 } };
      items.push(c.out, c.up);
      return c;
    });
    w.camera.position.set(0, 3.2, 12.6);
    w.camera.lookAt(0, 2.15, 0);
    return kind(w, items, function (b) {
      cards.forEach(function (c, i) { c.out.to = i === b - 1 ? 1 : 0; c.up.to = i < b ? 1 : 0; });
    }, function (dt, t, still) {
      cards.forEach(function (c, i) {
        var o = easeInOut(clamp((c.out.p - 0.4) / 0.6)), u = easeInOut(clamp((c.up.p - 0.4) / 0.6)), bob = still ? 0 : Math.sin(t * 1.3 + i * 1.7) * 0.05;
        var up = 1 - (1 - o) * (1 - o);
        c.g.position.set(lerp(c.row.x, front.x, o), lerp(c.row.y, front.y, up) + Math.sin(o * Math.PI) * 0.5 + bob * o, lerp(c.row.z, front.z, up));
        // It rises out of the row first and grows on the way, so a card
        // leaving or arriving never spreads over its neighbors in the row.
        var s = lerp(small, 1, o * o); c.g.scale.set(s, s, s);
        c.g.rotation.set(-0.05 * (1 - o), Math.PI * (1 - u), 0);
      });
      return still ? false : 'idle';
    });
  };

  // A spotlight moves: the points stand in a row on a dark stage, and the
  // light finds each in turn, which steps forward into it.
  KINDS.spotlight = function (T, points) {
    var w = world(T, true), n = points.length, items = [];
    // Room enough between them that the one in the light, a little larger and
    // a step forward, still clears its neighbors.
    var cw = Math.min(3.2, 12 / n), span = cw * 1.26;
    var spot = new T.SpotLight('#fff6e8', 300, 30, 0.22, 0.5, 1.6);
    spot.castShadow = true; spot.shadow.mapSize.set(1024, 1024);
    spot.position.set(0, 10, 6); w.scene.add(spot); w.scene.add(spot.target);
    var beam = new T.Mesh(new T.ConeGeometry(1, 1, 40, 1, true), new T.MeshBasicMaterial({ color: '#fff6e8', transparent: true, opacity: 0.045, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending }));
    w.scene.add(beam);
    var xs = points.map(function (p, i) { return (i - (n - 1) / 2) * span; });
    var cards = points.map(function (point, i) {
      var c = card(T, point, i, { w: cw, h: cw * 0.66, size: 84, most: 4, bg: '#252D29', fg: '#9AA59F', stripe: '#3A4540', alt: { bg: '#FFF8EC', fg: DARK, stripe: accent(i) } });
      var base = new T.Mesh(new T.CylinderGeometry(cw * 0.32, cw * 0.36, 0.25, 32), new T.MeshStandardMaterial({ color: '#2b3430', roughness: 0.9 }));
      base.receiveShadow = true; base.position.set(xs[i], 0.125, 0); w.scene.add(base);
      var g = new T.Group(); g.add(c); w.scene.add(g);
      var it = piece(function (p) {
        var e = easeInOut(p);
        g.position.set(xs[i], 0.25 + cw * 0.33 + e * 0.35, e * 0.9);
        var s = 1 + e * 0.12; g.scale.set(s, s, s);
        g.rotation.y = (1 - e) * -xs[i] * 0.04;
        c.material[4] = e > 0.5 ? c.userData.alt : c.userData.main;
      });
      items.push(it);
      return it;
    });
    var aim = { x: xs[0] }, goal = xs[0];
    w.camera.position.set(0, 4.6, 19.5);
    w.camera.lookAt(0, 1.5, 0);
    return kind(w, items, function (b, now) { only(cards, b); goal = xs[Math.max(0, b - 1)]; if (now) aim.x = goal; }, function (dt, t, still) {
      aim.x = still ? goal : lerp(aim.x, goal, 1 - Math.exp(-dt * 3.5));
      spot.position.set(aim.x * 0.6, 10, 6);
      spot.target.position.set(aim.x, 0.9, 1.1);
      var top = spot.position, bottom = new T.Vector3(aim.x, 0, 1.1), len = top.distanceTo(bottom), r = Math.tan(0.22) * len;
      beam.scale.set(r, len, r);
      beam.position.copy(top).add(bottom).multiplyScalar(0.5);
      beam.lookAt(bottom); beam.rotateX(-Math.PI / 2);
      return Math.abs(aim.x - goal) > 0.01;
    });
  };

  // A path, stop by stop: stepping stones lead across the floor, a marker
  // hops along them, and each stop's sign rises as it is reached.
  KINDS.path = function (T, points) {
    var w = world(T), n = points.length, items = [];
    var curve = new T.CatmullRomCurve3([new T.Vector3(-5.3, 0, 3.0), new T.Vector3(-2.6, 0, 0.6), new T.Vector3(0, 0, 2.2), new T.Vector3(2.7, 0, -0.4), new T.Vector3(5.2, 0, 1.4)]);
    var stops = points.map(function (p, i) { return n === 1 ? 0.5 : 0.12 + 0.76 * i / (n - 1); });
    var stones = [], count = 34, stoneMat = new T.MeshStandardMaterial({ color: '#3d4842', roughness: 0.95 });
    for (var k = 0; k < count; k++) {
      var t = k / (count - 1), at = curve.getPoint(t);
      var s = new T.Mesh(new T.CylinderGeometry(0.26, 0.3, 0.08, 20), stoneMat.clone());
      s.position.set(at.x, 0.04, at.z); s.receiveShadow = true; w.scene.add(s);
      stones.push({ m: s, t: t });
    }
    w.camera.position.set(0, 7.6, 16.6);
    w.camera.lookAt(0, 3.4, 0.6);
    aim(w.camera);
    // Each sign stands on the lowest post that keeps its words off every sign
    // already placed and under the headline, measured as the stage sees them;
    // where no height clears, the signs are made smaller and placed again.
    var sw = n > 5 ? 2.4 : n > 4 ? 2.9 : 3.3, placed;
    var posts = [], cards = [], groups = [];
    points.forEach(function (point, i) {
      var at = curve.getPoint(stops[i]), g = new T.Group();
      var post = new T.Mesh(new T.CylinderGeometry(0.05, 0.05, 1, 10), new T.MeshStandardMaterial({ color: '#8a958f' }));
      post.castShadow = true; g.add(post);
      var c = card(T, point, i, { w: sw, h: sw * 0.56, d: 0.06, size: 74, most: 3, bg: accent(i), stripe: false });
      g.add(c); g.position.set(at.x, 0, at.z - 0.35); w.scene.add(g);
      posts.push(post); cards.push(c); groups.push(g);
    });
    function stand(i, tall, s) {
      posts[i].scale.y = tall; posts[i].position.y = tall / 2;
      cards[i].scale.setScalar(s); cards[i].position.y = tall + sw * 0.28 * s;
    }
    for (var shrink = 1; shrink > 0.55; shrink -= 0.08) {
      placed = [];
      var ok = groups.every(function (g, i) {
        for (var tall = 1.2; tall < 6; tall += 0.15) {
          stand(i, tall, shrink);
          var r = onScreen(T, w.camera, cards[i]);
          if (!r) return true;
          if (r.y1 > CEILING) return false;
          if (!placed.some(function (q) { return crosses(q, r, 0.02); })) { placed.push(r); return true; }
        }
        return false;
      });
      if (ok) break;
    }
    // The post grows and the sign opens where it stands, so a rising sign
    // never sweeps across the signs below it.
    var signs = groups.map(function (g, i) {
      var c = cards[i], post = posts[i], tall = post.scale.y, s0 = c.scale.x;
      var it = piece(function (p) {
        var e = easeOut(clamp(p * 1.6)), o = easeOut(clamp((p - 0.45) / 0.55));
        g.visible = p > 0;
        post.scale.y = Math.max(0.001, tall * e); post.position.y = post.scale.y / 2;
        c.visible = o > 0; c.scale.set(s0 * Math.max(0.001, o), s0 * Math.max(0.001, o), s0);
        c.material[4].color.setScalar(i < beat - 1 ? 0.86 : 1);
      });
      items.push(it);
      return it;
    });
    var beat = 0;
    var walker = new T.Mesh(new T.SphereGeometry(0.28, 28, 20), new T.MeshStandardMaterial({ color: ACCENTS[0], roughness: 0.4 }));
    walker.castShadow = true; w.scene.add(walker);
    var trav = { t: 0, from: 0, to: 0, p: 1 };
    return kind(w, items, function (b, now) {
      beat = b; upto(signs, b);
      var goal = stops[Math.max(0, b - 1)];
      if (now) { trav.t = trav.from = trav.to = goal; trav.p = 1; } else if (goal !== trav.to) { trav.from = trav.t; trav.to = goal; trav.p = 0; }
    }, function (dt, t, still) {
      trav.p = still ? 1 : Math.min(1, trav.p + dt / (STEP * 1.1));
      var e = easeInOut(trav.p);
      trav.t = lerp(trav.from, trav.to, e);
      var at = curve.getPoint(trav.t), hops = Math.max(1, Math.round(Math.abs(trav.to - trav.from) * 12));
      walker.position.set(at.x, 0.28 + (trav.p < 1 ? Math.abs(Math.sin(trav.p * Math.PI * hops)) * 0.45 : 0), at.z);
      stones.forEach(function (s) { s.m.material.color.set(s.t <= trav.t + 0.005 ? '#8FD6B4' : '#3d4842'); });
      return trav.p < 1;
    });
  };

  // Around a loop: the points stand around a ring, a marker travels it, and
  // the ring lights up behind the marker until the loop closes.
  KINDS.loop = function (T, points) {
    // The stations sit half a turn off the front, so none stands right before
    // the camera covering the ring and the stations behind it.
    var w = world(T), n = points.length, items = [], R = 4.3;
    var ang = function (i) { return Math.PI / 2 + ((i + (n > 1 ? 0.5 : 0)) / n) * Math.PI * 2; };
    var pos = function (a) { return { x: Math.cos(a) * R, z: Math.sin(a) * R * 0.78 }; };
    var beads = [];
    for (var k = 0; k < 72; k++) {
      var a = Math.PI / 2 + k / 72 * Math.PI * 2, p = pos(a);
      var bead = new T.Mesh(new T.SphereGeometry(0.09, 10, 8), new T.MeshStandardMaterial({ color: '#3d4842' }));
      bead.position.set(p.x, 0.09, p.z); w.scene.add(bead); beads.push({ m: bead, a: a });
    }
    var cw = Math.min(3.0, 12.5 / n);
    var stations = points.map(function (point, i) {
      var p = pos(ang(i)), g = new T.Group(), c = card(T, point, i, { w: cw, h: cw * 0.7, size: 80, most: 4, stripe: false, border: accent(i) });
      c.position.y = cw * 0.35 + 0.15; g.add(c); g.position.set(p.x, 0, p.z); w.scene.add(g);
      var it = piece(function (q) { var e = easeOut(q); g.position.y = e * 0.35; var s = 0.92 + e * 0.12; g.scale.set(s, s, s); c.material[4].color.setScalar(lerp(0.82, 1, Math.min(1, q * 2 + (it.seen ? 1 : 0)))); });
      it.seen = false;
      items.push(it);
      return it;
    });
    beads.forEach(function (bd) { if (bd.a < ang(0)) bd.a += Math.PI * 2; });
    var marker = new T.Mesh(new T.SphereGeometry(0.24, 24, 16), new T.MeshStandardMaterial({ color: ACCENTS[2], roughness: 0.35 }));
    marker.castShadow = true; w.scene.add(marker);
    var trav = { a: ang(0), from: ang(0), to: ang(0), p: 1 }, lit = ang(0);
    w.camera.position.set(0, 9.2, 14.2);
    w.camera.lookAt(0, 1.3, -0.2);
    return kind(w, items, function (b, now) {
      only(stations, b);
      stations.forEach(function (s, i) { s.seen = i < b - 1; });
      var goal = ang(Math.max(0, b - 1)) + (b === n && n > 1 ? 0 : 0);
      if (now) { trav.a = trav.from = trav.to = goal; trav.p = 1; } else if (goal !== trav.to) { trav.from = trav.a; trav.to = goal; trav.p = 0; }
      lit = b === n ? ang(0) + Math.PI * 2 : goal;
    }, function (dt, t, still) {
      trav.p = still ? 1 : Math.min(1, trav.p + dt / (STEP * 1.2));
      trav.a = lerp(trav.from, trav.to, easeInOut(trav.p));
      var p = pos(trav.a);
      marker.position.set(p.x, 0.24 + (trav.p < 1 ? Math.sin(trav.p * Math.PI) * 0.4 : 0), p.z);
      var reach = trav.p < 1 ? trav.a : lit;
      beads.forEach(function (bd) { bd.m.material.color.set(bd.a <= reach + 0.001 ? '#F2C879' : '#3d4842'); });
      return trav.p < 1;
    });
  };

  // Dominoes fall: the points stand in a line going away, and each step tips
  // the front one over, face up, to show the one behind it.
  KINDS.dominoes = function (T, points) {
    var w = world(T), n = points.length, items = [], dh = 3.0, dw = 2.9, dd = 0.34, gap = 3.25;
    // A domino shows its words only once it is the one standing in front, so
    // the edges of the next point never peek out beside this one.
    var doms = points.map(function (point, i) {
      var side = new T.MeshStandardMaterial({ color: '#2b3430', roughness: 0.6 });
      var front = new T.MeshBasicMaterial({ toneMapped: false, map: face(T, point.words, { w: Math.round(dw * 200), h: Math.round(dh * 200), bg: INK, fg: DARK, stripe: accent(i), size: 88, most: 4, pad: 0.09 }, point.img) });
      var blank = new T.MeshBasicMaterial({ toneMapped: false, map: face(T, '', { w: 120, h: 124, bg: INK, fg: DARK, stripe: accent(i), size: 20, most: 1 }) });
      var m = new T.Mesh(new T.BoxGeometry(dw, dh, dd), [side, side, side, side, blank, side]);
      m.castShadow = true; m.receiveShadow = false; m.userData.words = true;
      m.position.set(0, dh / 2, dd / 2);
      var pivot = new T.Group(); pivot.add(m);
      var x = (i % 2 ? 0.35 : -0.35), z = -i * gap;
      pivot.position.set(x, 0, z - dd / 2); w.scene.add(pivot);
      var it = piece(function (p) {
        var f = clamp(p / 0.8), q = clamp((p - 0.8) / 0.2);
        pivot.rotation.x = -(Math.PI / 2) * f * f + 0.06 * bump(q);
      });
      items.push(it);
      return { it: it, z: z, x: x, m: m, front: front, blank: blank };
    });
    var cam = rig(T, w.camera, [3, 5.6, 10], [0, 1.5, 0]), reach = 1;
    return kind(w, items, function (b, now) {
      reach = Math.max(1, b);
      doms.forEach(function (d, i) { d.it.to = i < b - 1 ? 1 : 0; d.front.color.setScalar(i < b - 1 ? 0.72 : 1); });
      var c = doms[Math.max(0, b - 1)];
      cam.to([c.x + 3.3, 5.6, c.z + 10.6], [c.x, 2.3, c.z - 0.5], now);
    }, function (dt, t, still) {
      // The words appear as the domino in front of it falls past halfway.
      doms.forEach(function (d, i) { d.m.material[4] = i < reach && (i === 0 || doms[i - 1].it.p > 0.55) ? d.front : d.blank; });
      return cam.step(dt, still);
    });
  };

  // Stairs climb: a marker climbs a stair a step at a time, and each step's
  // sign stands up as it is reached.
  KINDS.stairs = function (T, points) {
    var beat = 0, w = world(T), n = points.length, items = [], run = Math.min(2.1, 14 / n), rise = 0.6, depth = 2.6;
    var x0 = -run * n / 2 + run / 2, steps = [];
    points.forEach(function (point, i) {
      var top = (i + 1) * rise, mat = new T.MeshStandardMaterial({ color: '#3d4842', roughness: 0.7 });
      var blk = new T.Mesh(new T.BoxGeometry(run, top, depth), mat);
      blk.position.set(x0 + i * run, top / 2, 0); blk.castShadow = true; blk.receiveShadow = true; w.scene.add(blk);
      var c = card(T, point, i, { w: run * 0.94, h: run * 0.62, d: 0.05, size: 80, most: 3, bg: '#222A26', fg: accent(i), stripe: false, border: accent(i) });
      // The sign stands a little above the step's back half, so the climber,
      // rolling along the front edge, passes under it in plain sight
      // (Ben, 2026-11-30: the ball "gets entirely lost as it goes up the steps").
      var g = new T.Group(); g.add(c); c.position.y = run * 0.31 + 0.42; g.position.set(x0 + i * run, top, -depth * 0.12); w.scene.add(g);
      var post = new T.Mesh(new T.CylinderGeometry(0.03, 0.03, 0.42, 8), new T.MeshStandardMaterial({ color: '#8a958f' }));
      post.position.y = 0.21; g.add(post);
      var it = piece(function (p) {
        c.material[4].color.setScalar(i < beat - 1 ? 0.86 : 1);
        var e = easeOut(p); g.visible = p > 0; g.scale.set(1, Math.max(0.001, e), 1);
        mat.color.set('#3d4842').lerp(new T.Color(accent(i)), e * 0.85);
      });
      items.push(it); steps.push({ x: x0 + i * run, y: top });
    });
    var climber = new T.Mesh(new T.SphereGeometry(0.24, 24, 16), new T.MeshStandardMaterial({ color: ACCENTS[2], emissive: ACCENTS[2], emissiveIntensity: 0.25, roughness: 0.35 }));
    climber.castShadow = true; w.scene.add(climber);
    var trav = { from: 0, to: 0, at: 0, p: 1 };
    // Far enough back that the whole stair, first step to last, is on the stage.
    var mid = n * rise / 2, back = Math.max(14.5, (run * n + 2.5) / 0.86);
    w.camera.position.set(1.2, mid + 3.6 + back * 0.05, back);
    w.camera.lookAt(0, mid + 0.2, 0);
    return kind(w, items, function (b, now) {
      beat = b; upto(items, b);
      var goal = Math.max(0, b - 1);
      if (now) { trav.at = trav.from = trav.to = goal; trav.p = 1; } else if (goal !== trav.to) { trav.from = trav.at; trav.to = goal; trav.p = 0; }
    }, function (dt, t, still) {
      trav.p = still ? 1 : Math.min(1, trav.p + dt / STEP);
      trav.at = lerp(trav.from, trav.to, easeInOut(trav.p));
      var i = Math.round(trav.at), s = steps[Math.max(0, Math.min(n - 1, i))], f = trav.at - Math.floor(trav.at);
      var lo = steps[Math.max(0, Math.floor(trav.at))], hi = steps[Math.min(n - 1, Math.ceil(trav.at))];
      climber.position.set(lerp(lo.x, hi.x, f), lerp(lo.y, hi.y, f) + 0.24 + Math.sin(f * Math.PI) * 0.5, depth * 0.36);
      return trav.p < 1 || !s;
    });
  };

  // Rings close in: a target's rings run from the broad to the point; each
  // step lights the next ring in and a dart lands in it, and the point's words
  // join the list beside it.
  KINDS.target = function (T, points) {
    var w = world(T), n = points.length, items = [], R = 2.35, cx = -3.0, cy = 2.55;
    var board = new T.Group(); board.position.set(cx, cy, 0); w.scene.add(board);
    var back = new T.Mesh(new T.CylinderGeometry(R + 0.12, R + 0.12, 0.3, 64), new T.MeshStandardMaterial({ color: '#28302C', roughness: 0.8 }));
    back.rotation.x = Math.PI / 2; back.position.z = -0.16; back.castShadow = true; board.add(back);
    var stand = new T.Mesh(new T.BoxGeometry(0.25, cy, 0.25), new T.MeshStandardMaterial({ color: '#2b3430' }));
    stand.position.set(cx, cy / 2, -0.4); w.scene.add(stand);
    var rings = points.map(function (p, i) {
      var outer = R * (1 - i / n), inner = R * (1 - (i + 1) / n);
      var mat = new T.MeshStandardMaterial({ color: accent(i), roughness: 0.6, side: T.DoubleSide });
      var ring = new T.Mesh(new T.RingGeometry(inner, outer, 64), mat); ring.position.z = 0.001 * i; board.add(ring);
      return { mat: mat, r: (outer + inner) / 2, color: new T.Color(accent(i)) };
    });
    var dim = new T.Color('#2f3833');
    var tagW = 4.6, tagH = Math.min(1.3, 4.4 / n);
    var tags = [], darts = [];
    points.forEach(function (point, i) {
      var c = card(T, point, i, { w: tagW, h: tagH, d: 0.04, size: 78, most: 2, px: 220, bg: accent(i), stripe: false });
      var y = cy + (n - 1) * tagH * 0.58 - i * tagH * 1.16;
      c.position.set(3.2, y, 0.2); w.scene.add(c);
      var a = hash(i + 21) * Math.PI * 2, rr = rings[i].r;
      var dart = new T.Group();
      var shaft = new T.Mesh(new T.CylinderGeometry(0.035, 0.035, 1.1, 10), new T.MeshStandardMaterial({ color: '#d9dedb', metalness: 0.4, roughness: 0.3 }));
      shaft.rotation.x = Math.PI / 2; shaft.position.z = 0.55; dart.add(shaft);
      var fin = new T.Mesh(new T.ConeGeometry(0.16, 0.34, 4), new T.MeshStandardMaterial({ color: accent(i + 2) }));
      fin.rotation.x = -Math.PI / 2; fin.position.z = 1.05; dart.add(fin);
      dart.scale.setScalar(1.7); dart.castShadow = true; w.scene.add(dart);
      var land = new T.Vector3(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, 0.02), from = new T.Vector3(cx + 7, cy + 2.5, 9);
      var it = piece(function (p) {
        var e = easeOut(clamp(p / 0.75));
        dart.visible = p > 0; dart.position.lerpVectors(from, land, e); dart.position.y += Math.sin(e * Math.PI) * 0.8;
        dart.rotation.set(0.12 * (1 - e), 0.35 * (1 - e), 0);
        c.visible = p > 0; c.scale.set(1, Math.max(0.001, easeOut(p)), 1);
      });
      items.push(it); tags.push(c); darts.push(dart);
    });
    w.camera.position.set(0, 3.4, 16.5);
    w.camera.lookAt(0.2, 2.9, 0);
    var beat = 0;
    return kind(w, items, function (b) { beat = b; upto(items, b); }, function () {
      rings.forEach(function (r, i) { r.mat.color.copy(r.color).lerp(dim, i < beat ? (i === beat - 1 ? 0 : 0.35) : 0.75); r.mat.emissive = r.mat.emissive || new T.Color(); r.mat.emissive.set(i === beat - 1 ? r.color : '#000000').multiplyScalar(0.18); });
      tags.forEach(function (c, i) { c.material[4].color.setScalar(i === beat - 1 ? 1 : 0.84); });
      return false;
    });
  };

  // Plants grow: each point is a pot whose stem rises, leaves open, and the
  // point's words bloom at the top.
  KINDS.grow = function (T, points) {
    var beat = 0, w = world(T), n = points.length, items = [], span = Math.min(3.3, 13 / n), tw = Math.min(3.0, span * 0.9);
    points.forEach(function (point, i) {
      var x = (i - (n - 1) / 2) * span, hgt = 1.3 + (n > 1 ? i / (n - 1) : 0) * 1.1;
      var pot = new T.Mesh(new T.CylinderGeometry(0.55, 0.42, 0.75, 28), new T.MeshStandardMaterial({ color: '#B98A6E', roughness: 0.85 }));
      pot.position.set(x, 0.375, 0); pot.castShadow = true; pot.receiveShadow = true; w.scene.add(pot);
      var soil = new T.Mesh(new T.CylinderGeometry(0.5, 0.5, 0.05, 28), new T.MeshStandardMaterial({ color: '#3b2f27' }));
      soil.position.set(x, 0.73, 0); w.scene.add(soil);
      var stem = new T.Mesh(new T.CylinderGeometry(0.05, 0.07, 1, 10), new T.MeshStandardMaterial({ color: '#5f9a72', roughness: 0.6 }));
      stem.castShadow = true; w.scene.add(stem);
      var leafMat = new T.MeshStandardMaterial({ color: '#8FD6B4', roughness: 0.55 });
      var leaves = [-1, 1].map(function (s) { var l = new T.Mesh(new T.SphereGeometry(0.3, 16, 10), leafMat); l.scale.set(1, 0.18, 0.5); l.castShadow = true; w.scene.add(l); return { m: l, s: s }; });
      var c = card(T, point, i, { w: tw, h: tw * 0.62, d: 0.05, size: 80, most: 3, bg: '#F1EAD6', fg: '#2F4A3A', stripe: '#6FAF7E' }); w.scene.add(c);
      items.push(piece(function (p, t, still) {
        c.material[4].color.setScalar(i < beat - 1 ? 0.86 : 1);
        var sp = easeOut(clamp(p / 0.6)), lp = easeOut(clamp((p - 0.3) / 0.4)), bp = easeOut(clamp((p - 0.55) / 0.45));
        var h = Math.max(0.001, hgt * sp), sway = still ? 0 : Math.sin(t * 1.1 + i) * 0.03 * sp;
        stem.visible = p > 0; stem.scale.set(1, h, 1); stem.position.set(x, 0.75 + h / 2, 0); stem.rotation.z = sway;
        leaves.forEach(function (l) { l.m.visible = lp > 0; l.m.scale.set(lp, 0.18 * lp, 0.5 * lp); l.m.position.set(x + l.s * 0.3 * lp, 0.75 + hgt * 0.45 * sp, 0); l.m.rotation.z = -l.s * 0.5; });
        c.visible = bp > 0; c.scale.setScalar(Math.max(0.001, bp)); c.position.set(x - sway * h, 0.75 + h + tw * 0.31 * bp, 0.05); c.rotation.z = sway;
      }));
    });
    w.camera.position.set(0, 4.2, 16);
    w.camera.lookAt(0, 2.8, 0);
    return kind(w, items, function (b) { beat = b; upto(items, b); }, function (dt, t, still) { return still ? false : 'idle'; });
  };

  // A timeline: a rail runs across the floor, and each step drops a marker on
  // it and raises the point's card; the camera moves along with the time.
  // A point written "When: what" puts its "when" on the rail.
  KINDS.timeline = function (T, points) {
    var beat = 0, w = world(T), n = points.length, items = [], gap = 4.2;
    var x0 = -gap * (n - 1) / 2, len = gap * (n - 1) + 6;
    var rail = new T.Mesh(new T.BoxGeometry(len, 0.08, 0.16), new T.MeshStandardMaterial({ color: '#56625b' }));
    rail.position.set(0, 0.04, 0.6); rail.receiveShadow = true; w.scene.add(rail);
    var xs = [];
    points.forEach(function (point, i) {
      var x = x0 + i * gap, m = /^([^:]{1,18}):\s+(.+)$/.exec(point.words), when = m ? m[1] : '', words = m ? m[2] : point.words;
      var dot = new T.Mesh(new T.CylinderGeometry(0.22, 0.22, 0.12, 24), new T.MeshStandardMaterial({ color: accent(i), roughness: 0.4 }));
      dot.castShadow = true; w.scene.add(dot);
      var c = card(T, { words: words, img: point.img }, i, { w: 3.6, h: 2.2, d: 0.05, size: 78, most: 4, bg: '#232B27', fg: INK, stripe: false, border: accent(i) }); w.scene.add(c);
      var tag = null;
      if (when) {
        // The when lies on the floor in front of the rail, so it reads below
        // its marker rather than over it.
        tag = new T.Mesh(new T.PlaneGeometry(3.0, 0.62), new T.MeshBasicMaterial({ map: face(T, when, { w: 600, h: 124, bg: 'transparent', fg: '#E8EDEA', size: 72, most: 1, pad: 0.02, weight: 600 }), transparent: true, toneMapped: false, depthWrite: false }));
        tag.rotation.x = -Math.PI / 2 + 0.6; tag.position.set(x, 0.2, 1.45); w.scene.add(tag);
      }
      items.push(piece(function (p) {
        c.material[4].color.setScalar(i < beat - 1 ? 0.86 : 1);
        var d = easeOut(clamp(p / 0.5)), r = easeOut(clamp((p - 0.35) / 0.65));
        dot.visible = p > 0; dot.position.set(x, 0.1 + (1 - d) * 3, 0.6);
        c.visible = r > 0; c.scale.set(1, Math.max(0.001, r), 1); c.position.set(x, 0.25 + 1.05 * r + 0.3, 0.1);
        if (tag) tag.visible = d > 0.5;
      }));
      xs.push(x);
    });
    var cam = rig(T, w.camera, [0, 3.4, 11], [0, 1.5, 0]);
    return kind(w, items, function (b, now) {
      beat = b; upto(items, b);
      // The point just said and the one before it are both whole on the stage.
      var x = n <= 3 ? 0 : xs[Math.max(0, b - 1)] - (b > 1 ? gap / 2 : 0);
      cam.to([x + 0.6, 3.6, n <= 3 ? 15 : 13.5], [x, 1.2, 0], now);
    }, function (dt, t, still) { return cam.step(dt, still); });
  };

  // Words gather: a swarm of pieces flies together to spell each point, then
  // scatters and gathers again into the next.
  KINDS.gather = function (T, points) {
    var w = world(T), N = 3600, items = [];
    var geo = new T.IcosahedronGeometry(0.052, 0), mat = new T.MeshStandardMaterial({ roughness: 0.5 });
    var mesh = new T.InstancedMesh(geo, mat, N); w.scene.add(mesh);
    var col = new T.Color();
    for (var i = 0; i < N; i++) { col.set(hash(i * 3.1) < 0.9 ? INK : accent(i)); mesh.setColorAt(i, col); }
    function shape(words) {
      var c = document.createElement('canvas'), cw = 1200, ch = 440; c.width = cw; c.height = ch;
      var ctx = c.getContext('2d'), size = 150, set = [];
      for (; size > 40; size -= 6) { ctx.font = '700 ' + size + 'px ' + FONT; set = lines(ctx, words, cw * 0.94); if (set.length <= 3 && set.length * size * 1.1 <= ch * 0.96) break; }
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      set.forEach(function (l, k) { ctx.fillText(l, cw / 2, ch / 2 + (k - (set.length - 1) / 2) * size * 1.1); });
      var data = ctx.getImageData(0, 0, cw, ch).data, filled = [];
      for (var y = 0; y < ch; y += 2) for (var x = 0; x < cw; x += 2) if (data[(y * cw + x) * 4 + 3] > 128) filled.push([x, y]);
      var out = [], step = Math.max(1, filled.length / N);
      for (var k = 0; k < N; k++) {
        var f = filled[Math.floor((((k * 7) % N) * step) % Math.max(1, filled.length))] || [cw / 2, ch / 2];
        out.push(new T.Vector3((f[0] / cw - 0.5) * 11.6 + (hash(k + 5) - 0.5) * 0.03, 2.75 - (f[1] / ch - 0.5) * 4.25, (hash(k + 7) - 0.5) * 0.08));
      }
      return out;
    }
    var shapes = points.map(function (p) { return shape(p.words); });
    var rest = [];
    for (var r = 0; r < N; r++) rest.push(new T.Vector3((hash(r + 1) - 0.5) * 16, 0.05 + hash(r + 2) * 0.1, (hash(r + 3) - 0.5) * 6));
    var from = rest.map(function (v) { return v.clone(); }), to = rest, now = rest.map(function (v) { return v.clone(); });
    var prog = { p: 1 }, dummy = new T.Object3D();
    function draw(t, still) {
      for (var i = 0; i < N; i++) {
        var d = hash(i + 0.5) * 0.35, q = clamp((prog.p - d) / (1 - 0.35)), e = easeInOut(q);
        now[i].lerpVectors(from[i], to[i], e);
        // A low flight, out toward the room rather than up, so the swarm stays under the headline.
        var lift = Math.sin(q * Math.PI) * (0.3 + hash(i + 4) * 0.6);
        dummy.position.set(now[i].x + Math.sin(q * Math.PI) * (hash(i + 9) - 0.5) * 2, now[i].y + lift + (still ? 0 : Math.sin(t * 1.4 + i) * 0.012), now[i].z + Math.sin(q * Math.PI) * 2.6);
        dummy.rotation.set(i + t * (q < 1 ? 3 : 0.3), i * 2.1, 0);
        dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
    w.camera.position.set(0, 3.6, 15.5);
    w.camera.lookAt(0, 2.7, 0);
    var at = -1;
    return {
      scene: w.scene, camera: w.camera,
      low: function () { mesh.count = Math.round(N * 0.5); },
      set: function (b, quick) {
        var goal = b > 0 ? shapes[b - 1] : rest;
        if (b - 1 === at) return;
        at = b - 1;
        for (var i = 0; i < N; i++) from[i].copy(quick ? goal[i] : now[i]);
        to = goal; prog.p = quick ? 1 : 0;
      },
      update: function (dt, t, still) {
        prog.p = still ? 1 : Math.min(1, prog.p + dt / 1.5);
        draw(t, still);
        return prog.p < 1 || (still ? false : 'idle');
      }
    };
  };


  // ---- Kinds that show how things relate, not one thing after another. ----
  // Each takes the slide's parsed points (with their halves, "left | right")
  // and its labels, and counts steps as SlidesLib.beatsOf does.

  // Words on a flat label of their own shape, unlit: a pill (radius 0.5, a
  // fill and maybe a border), a rounded label, or bare words (bg
  // 'transparent'). For kinds laid out like a page, where a card is too heavy.
  function label(T, words, o) {
    var px = o.px || 220, w = o.w, h = o.h, NONE = 'transparent';
    var tex = face(T, words, { w: Math.round(w * px), h: Math.round(h * px), bg: o.bg || NONE, fg: o.fg || INK, size: o.size || 80, most: o.most || 2, pad: o.pad == null ? 0.07 : o.pad, weight: o.weight, radius: o.radius == null && o.bg && o.bg !== NONE ? 0.5 : o.radius, border: o.border });
    var m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, depthWrite: false }));
    m.userData.words = true;
    return m;
  }
  // A flat sign of one color with words on its front, for labels and headings.
  function chip(T, words, color, w, h, o) {
    o = o || {};
    var side = new T.MeshStandardMaterial({ color: SIDE, roughness: 0.8 });
    var front = new T.MeshBasicMaterial({ toneMapped: false, map: face(T, words, { w: Math.round(w * (o.px || 200)), h: Math.round(h * (o.px || 200)), bg: color, fg: o.fg || DARK, size: o.size || 66, most: o.most || 1, pad: o.pad == null ? 0.06 : o.pad }) });
    var m = new T.Mesh(new T.BoxGeometry(w, h, o.d || 0.04), [side, side, side, side, front, side]);
    m.castShadow = true; m.userData.words = true;
    return m;
  }
  // A card that pops open where it stands: no sweep across its neighbors.
  function pop(obj, e, s) { s = s || 1; obj.visible = e > 0.001; obj.scale.setScalar(Math.max(0.001, e) * s); }
  // The camera straight on a layout width across and height tall, centered
  // at (x, mid): far enough back that all of it shows, and aimed so it fills
  // the stage under the headline. With no camera, it gives the place and aim.
  function front(cam, width, height, mid, x) {
    x = x || 0;
    var d = Math.max(7, width / 0.8, height / 0.34), look = mid + 0.05 * d;
    var at = [x, look + 0.12 * d, d], aim = [x, look, 0];
    if (cam) { cam.position.fromArray(at); cam.lookAt(aim[0], aim[1], aim[2]); }
    return { at: at, aim: aim };
  }

  // Side by side, as a comparison table: two tinted columns, each headed by
  // its name in its own color, and each step writes one row across both,
  // sliding in from the outer edges, with a rule under each row.
  KINDS.versus = function (T, points, m) {
    var w = world(T), n = points.length, items = [], beat = 0, labels = m.labels || [];
    var colW = 4.9, gap = 0.18, rowH = Math.min(1.0, 4.0 / n), has = !!(labels[0] || labels[1]), headH = has ? 0.9 : 0.25;
    var top = 0.35 + n * rowH + headH, tints = ['#2E2838', '#22312A'];
    [0, 1].forEach(function (s) {
      var x = (s ? 1 : -1) * (colW / 2 + gap);
      var plate = new T.Mesh(rounded(T, colW, top - 0.15, 0.12, 0.14), new T.MeshStandardMaterial({ color: tints[s], roughness: 0.9 }));
      plate.position.set(x, (top - 0.15) / 2 + 0.05, -0.12); plate.receiveShadow = true; w.scene.add(plate);
      if (labels[s]) { var hd = label(T, labels[s], { w: colW - 0.4, h: 0.7, fg: accent(s), size: 110, most: 1, weight: 700 }); hd.position.set(x, top - 0.5, 0.02); w.scene.add(hd); }
    });
    points.forEach(function (point, i) {
      var y = top - headH - rowH * (i + 0.5);
      var cells = [0, 1].map(function (s) {
        if (!point.parts[s]) return null;
        var c = label(T, point.parts[s], { w: colW - 0.5, h: rowH * 0.86, fg: INK, size: 96, most: 2 });
        w.scene.add(c); return c;
      });
      var rule = new T.Mesh(new T.PlaneGeometry(2 * colW + 2 * gap - 0.6, 0.02), new T.MeshBasicMaterial({ color: '#56625b', toneMapped: false }));
      rule.position.set(0, y - rowH / 2, 0.01); w.scene.add(rule);
      items.push(piece(function (p) {
        var e = easeOut(p);
        rule.visible = p > 0.5 && i < n - 1; rule.scale.x = Math.max(0.001, easeOut(clamp(p * 2 - 1)));
        cells.forEach(function (c, s) {
          if (!c) return;
          c.visible = p > 0; c.material.opacity = clamp(p * 1.6) * (i < beat - 1 ? 0.82 : 1);
          c.position.set((s ? 1 : -1) * (colW / 2 + gap) + (s ? 1 : -1) * 2.2 * (1 - e), y, 0.03);
        });
      }));
    });
    front(w.camera, 2 * colW + 2 * gap + 0.4, top, top / 2 + 0.05);
    return kind(w, items, function (b) { beat = b; upto(items, b); });
  };

  // Cards turn over: every "before" is on the stage first, dark and quiet,
  // and each step turns one over to its bright "after".
  KINDS.flip = function (T, points, m) {
    var w = world(T), n = points.length, items = [], labels = m.labels || [];
    var cols = n > 3 ? Math.ceil(n / 2) : n, rows = n > 3 ? 2 : 1, tw = Math.min(4.4, 12.4 / cols), th = tw * 0.56, gx = tw * 1.06, gy = th * 1.18;
    // The heading is the leader's own labels, and nothing when there are none.
    var top = 0.5 + rows * gy + 0.4;
    if (labels[0] || labels[1]) { var title = chip(T, (labels[0] || '') + '  →  ' + (labels[1] || ''), '#C9D0CC', 4.2, 0.62, { size: 92 }); title.position.set(0, top + 0.1, 0); w.scene.add(title); }
    points.forEach(function (point, i) {
      var r = rows === 2 ? (i < cols ? 0 : 1) : 0, cIdx = rows === 2 ? i % cols : i, inRow = rows === 2 && r === 1 ? n - cols : cols;
      var side = new T.MeshStandardMaterial({ color: SIDE, roughness: 0.8 });
      var before = new T.MeshBasicMaterial({ toneMapped: false, map: face(T, point.parts[0], { w: Math.round(tw * 200), h: Math.round(th * 200), bg: '#28312D', fg: '#AEB7B2', stripe: '#3D4842', size: 116, most: 3, pad: 0.09 }) });
      var after = new T.MeshBasicMaterial({ toneMapped: false, map: face(T, point.parts[1] || point.parts[0], { w: Math.round(tw * 200), h: Math.round(th * 200), bg: INK, fg: DARK, stripe: accent(i), size: 116, most: 3, pad: 0.09 }, point.img) });
      var tile = new T.Mesh(new T.BoxGeometry(tw, th, 0.06), [side, side, side, side, before, after]);
      tile.castShadow = true; tile.userData.words = true;
      tile.position.set((cIdx - (inRow - 1) / 2) * gx, top - 0.35 - (r + 0.5) * gy, 0); w.scene.add(tile);
      items.push(piece(function (p) {
        var e = easeInOut(p), over = Math.sin(clamp((p - 0.7) / 0.3) * Math.PI) * 0.12;
        tile.rotation.y = Math.PI * e + over * (p > 0.7 ? 1 : 0);
        tile.position.z = Math.sin(p * Math.PI) * 0.6;
      }));
    });
    front(w.camera, cols * gx + 0.4, top + 0.6, (top + 0.5) / 2);
    return kind(w, items, function (b) { items.forEach(function (it, i) { it.to = i < b - 1 ? 1 : 0; }); });
  };

  // A question, then its answer: the question comes to the middle and waits
  // for the room; the next step turns it over to its answer; the next
  // question sends the answered card to a row along the bottom.
  KINDS.ask = function (T, points) {
    var w = world(T), n = points.length, items = [], cw = 5.4, ch = 2.6;
    var small = Math.min(0.36, 10.4 / Math.max(1, n - 1) / cw), center = { x: 0, y: 3.0, z: 1.0 };
    var cards = points.map(function (point, i) {
      var side = new T.MeshStandardMaterial({ color: SIDE, roughness: 0.8 });
      var q = new T.MeshBasicMaterial({ toneMapped: false, map: face(T, point.parts[0], { w: Math.round(cw * 200), h: Math.round(ch * 200), bg: INK, fg: DARK, stripe: accent(i), size: 92, most: 3, pad: 0.08 }, point.img) });
      var a = new T.MeshBasicMaterial({ toneMapped: false, map: face(T, point.parts[1] || '…', { w: Math.round(cw * 200), h: Math.round(ch * 200), bg: accent(i), fg: DARK, size: 92, most: 3, pad: 0.08 }) });
      var mesh = new T.Mesh(new T.BoxGeometry(cw, ch, 0.06), [side, side, side, side, q, a]);
      mesh.castShadow = true; mesh.userData.words = true; w.scene.add(mesh);
      var slot = { x: n > 1 ? (i - (n - 2) / 2) * cw * small * 1.08 : 0, y: ch * small / 2 + 0.25, z: 0.6 };
      var c = { mesh: mesh, come: piece(), go: piece(), turn: piece(), slot: slot };
      items.push(c.come, c.go, c.turn);
      return c;
    });
    front(w.camera, 11.4, 4.4, 2.2);
    return kind(w, items, function (b) {
      var at = Math.ceil(b / 2) - 1, answered = b > 0 && b % 2 === 0;
      cards.forEach(function (c, i) { c.come.to = i <= at ? 1 : 0; c.go.to = i < at ? 1 : 0; c.turn.to = i < at || (i === at && answered) ? 1 : 0; });
    }, function () {
      cards.forEach(function (c) {
        var e = easeInOut(c.come.p), g = easeInOut(c.go.p), m = c.mesh;
        m.visible = c.come.p > 0;
        if (g > 0) { m.position.set(lerp(center.x, c.slot.x, g), lerp(center.y, c.slot.y, g) + Math.sin(g * Math.PI) * 0.4, lerp(center.z, c.slot.z, g)); m.scale.setScalar(lerp(1, small, g)); }
        else { m.position.set(lerp(9, center.x, e), center.y, center.z); m.scale.setScalar(lerp(0.6, 1, e)); }
        m.rotation.y = Math.PI * easeInOut(c.turn.p);
      });
      return false;
    });
  };

  // Sorted into groups: a tray for each group along the floor; each thing
  // waits above them while the room decides, then drops into its tray.
  KINDS.sort = function (T, points) {
    var w = world(T), items = [], groups = [];
    points.forEach(function (p) { var g = p.parts[1] || 'Other'; if (groups.map(function (x) { return x.toLowerCase(); }).indexOf(g.toLowerCase()) < 0 && groups.length < 4) groups.push(g); });
    var k = groups.length, bw = Math.min(3.3, 12.6 / k), counts = groups.map(function () { return 0; });
    var most = 0, where = points.map(function (p) {
      var j = groups.map(function (x) { return x.toLowerCase(); }).indexOf((p.parts[1] || 'Other').toLowerCase());
      if (j < 0) j = k - 1;
      var s = counts[j]++; most = Math.max(most, counts[j]); return { j: j, s: s };
    });
    var step = Math.min(0.74, 3.3 / Math.max(1, most)), ih = step * 0.86;
    var xs = groups.map(function (g, j) { return (j - (k - 1) / 2) * bw * 1.08; });
    groups.forEach(function (g, j) {
      var tray = new T.Mesh(rounded(T, bw, 0.28, 1.6, 0.08), new T.MeshStandardMaterial({ color: '#2b3430', roughness: 0.85 }));
      tray.position.set(xs[j], 0.14, -0.2); tray.receiveShadow = true; w.scene.add(tray);
      var lab = chip(T, g, accent(j), bw * 0.94, 0.62, { size: 66 });
      lab.position.set(xs[j], 0.31, 0.62); lab.rotation.x = -0.25; w.scene.add(lab);
    });
    var hover = { x: 0, y: 3.5 + Math.max(0, most * step - 2.2), z: 1.6 };
    var cards = points.map(function (point, i) {
      // It waits as a white pill and takes its group's color as it lands.
      var c = new T.Group(), plain = label(T, point.parts[0], { w: bw * 0.92, h: ih, bg: INK, fg: DARK, size: 84, most: 2 });
      var tinted = label(T, point.parts[0], { w: bw * 0.92, h: ih, bg: accent(where[i].j), fg: DARK, size: 84, most: 2 });
      c.add(plain); c.add(tinted); w.scene.add(c);
      var at = { x: xs[where[i].j], y: 0.62 + ih / 2 + where[i].s * step, z: -0.1 }, it = { c: c, plain: plain, tinted: tinted, come: piece(), drop: piece(), at: at };
      items.push(it.come, it.drop);
      return it;
    });
    front(w.camera, k * bw * 1.08 + 0.4, hover.y + 0.9, (hover.y + 0.6) / 2);
    return kind(w, items, function (b) {
      cards.forEach(function (it, i) { it.come.to = b >= 2 * i + 1 ? 1 : 0; it.drop.to = b >= 2 * i + 2 ? 1 : 0; });
    }, function () {
      cards.forEach(function (it) {
        var e = easeOut(it.come.p), d = easeInOut(it.drop.p), c = it.c, big = 1.35;
        c.visible = it.come.p > 0;
        c.position.set(lerp(hover.x, it.at.x, d), lerp(hover.y, it.at.y, d) + Math.sin(d * Math.PI) * 0.5, lerp(hover.z, it.at.z, d));
        c.scale.setScalar(Math.max(0.001, e) * lerp(big, 1, d));
        it.plain.visible = d < 0.6; it.tinted.visible = d >= 0.6;
      });
      return false;
    });
  };

  // A balance tips: each step sets one weight on its side, and the beam
  // swings to where the weights put it, so the room sees which way it leans.
  KINDS.scale = function (T, points, m) {
    var w = world(T), items = [], labels = m.labels || [], weights = [];
    points.forEach(function (p) { if (p.parts[0]) weights.push({ s: 0, words: p.parts[0] }); if (p.parts[1]) weights.push({ s: 1, words: p.parts[1] }); });
    var per = [0, 0]; weights.forEach(function (x) { x.k = per[x.s]++; });
    var L = 3.3, pivotY = 1.7, bh = Math.min(0.56, 2.6 / Math.max(1, per[0], per[1])), bw = 2.9;
    var stand = new T.Mesh(new T.CylinderGeometry(0.12, 0.5, pivotY, 4), new T.MeshStandardMaterial({ color: '#56625b', roughness: 0.6 }));
    stand.position.set(0, pivotY / 2, 0); stand.castShadow = true; w.scene.add(stand);
    var beam = new T.Group(); beam.position.set(0, pivotY, 0); w.scene.add(beam);
    var bar = new T.Mesh(rounded(T, 2 * L + 0.4, 0.16, 0.3, 0.06), new T.MeshStandardMaterial({ color: '#8a958f', roughness: 0.5 }));
    bar.castShadow = true; beam.add(bar);
    var pans = [0, 1].map(function (s) {
      var g = new T.Group(); w.scene.add(g);
      var plate = new T.Mesh(new T.CylinderGeometry(bw * 0.58, bw * 0.5, 0.1, 40), new T.MeshStandardMaterial({ color: '#3d4842', roughness: 0.7 }));
      plate.receiveShadow = true; plate.castShadow = true; g.add(plate);
      if (labels[s]) { var lab = chip(T, labels[s], accent(s), bw * 0.9, 0.56, { size: 64 }); lab.position.set(0, -0.42, bw * 0.5); lab.rotation.x = -0.2; g.add(lab); }
      return g;
    });
    var blocks = weights.map(function (x) {
      var color = accent(x.s), h = bh * 0.94;
      var blk = new T.Mesh(rounded(T, bw, h, 1.1, 0.06), new T.MeshStandardMaterial({ color: color, roughness: 0.55 }));
      blk.castShadow = true;
      var lab = new T.Mesh(new T.PlaneGeometry(bw - 0.2, h - 0.06), new T.MeshBasicMaterial({ toneMapped: false, map: face(T, x.words, { w: Math.round((bw - 0.2) * 200), h: Math.round((h - 0.06) * 200), bg: color, fg: DARK, size: 62, most: 2, pad: 0.03 }) }));
      lab.position.z = 0.551; lab.userData.words = true; blk.add(lab);
      pans[x.s].add(blk);
      var y = 0.05 + h / 2 + x.k * bh;
      items.push(piece(function (p) {
        var f = Math.min(1, p / 0.75), q = clamp((p - 0.75) / 0.25);
        blk.visible = p > 0; blk.position.set(0, y + 1.1 * (1 - f * f) + 0.15 * bump(q), 0);
      }));
      return x;
    });
    var tilt = { a: 0, v: 0, goal: 0 };
    var tallest = pivotY + 0.5 + Math.max(per[0], per[1], 1) * bh;
    front(w.camera, 2 * L + bw + 2.2, tallest + 0.4, tallest / 2);
    function place() {
      beam.rotation.z = tilt.a;
      [0, 1].forEach(function (s) { var x = (s ? 1 : -1) * L; pans[s].position.set(x * Math.cos(tilt.a), pivotY + x * Math.sin(tilt.a) + 0.14, 0); });
    }
    place();
    return kind(w, items, function (b, now) {
      upto(items, b);
      var on = [0, 0]; blocks.forEach(function (x, i) { if (i < b) on[x.s]++; });
      tilt.goal = Math.max(-0.2, Math.min(0.2, (on[0] - on[1]) * 0.06));
      if (now) { tilt.a = tilt.goal; tilt.v = 0; }
    }, function (dt, t, still) {
      if (still) { tilt.a = tilt.goal; tilt.v = 0; }
      else { tilt.v += (tilt.goal - tilt.a) * 40 * dt; tilt.v *= Math.exp(-5 * dt); tilt.a += tilt.v * dt; }
      place();
      return Math.abs(tilt.v) > 0.002 || Math.abs(tilt.goal - tilt.a) > 0.002;
    });
  };

  // Words placed so none covers another: each card tries the places it may
  // stand, in order, and takes the first that clears every card already
  // placed and the headline, as the camera sees them.
  function settleCards(T, camera, cards, places) {
    aim(camera);
    var placed = [];
    cards.forEach(function (c, i) {
      var tries = places(i), pick = tries[tries.length - 1];
      for (var k = 0; k < tries.length; k++) {
        c.position.copy(tries[k]);
        var r = onScreen(T, camera, c);
        if (r && r.y1 <= CEILING && !placed.some(function (q) { return crosses(q, r, 0.015); })) { pick = tries[k]; break; }
      }
      c.position.copy(pick);
      var got = onScreen(T, camera, c); if (got) placed.push(got);
    });
  }

  // Placed on a line: a bar runs between two ends, and each step drops a
  // pin where its thing sits, with its words above.
  KINDS.spectrum = function (T, points, m) {
    var w = world(T), n = points.length, items = [], labels = m.labels || [], half = 5.4, y0 = 1.1;
    for (var k = 0; k < 24; k++) {
      var seg = new T.Mesh(new T.BoxGeometry(2 * half / 24 + 0.005, 0.2, 0.3), new T.MeshStandardMaterial({ color: new T.Color(ACCENTS[0]).lerp(new T.Color(ACCENTS[1]), k / 23), roughness: 0.5 }));
      seg.position.set(-half + (k + 0.5) * 2 * half / 24, y0, 0); seg.castShadow = true; w.scene.add(seg);
    }
    [0, 1].forEach(function (s) {
      if (!labels[s]) return;
      var c = chip(T, labels[s], s ? ACCENTS[1] : ACCENTS[0], 2.9, 0.6, { size: 64 });
      c.position.set((s ? 1 : -1) * (half - 1.45), y0 - 0.62, 0.35); w.scene.add(c);
    });
    var at = points.map(function (p, i) { var v = parseFloat(p.parts[1]); return isFinite(v) ? Math.max(0, Math.min(100, v)) : (i + 1) / (n + 1) * 100; });
    var cw = n > 5 ? 2.3 : 2.9;
    // Each thing is a pill outlined in its own color, pinned to its place.
    var cards = points.map(function (point, i) { var c = label(T, point.parts[0], { w: cw, h: cw * 0.5, bg: INK, fg: DARK, border: accent(i), radius: 0.32, size: 84, most: 3 }); w.scene.add(c); return c; });
    front(w.camera, 2 * half + 0.8, 4.6, 2.6);
    settleCards(T, w.camera, cards, function (i) {
      var x = Math.max(-half - 0.4 + cw / 2, Math.min(half + 0.4 - cw / 2, -half + at[i] / 100 * 2 * half)), out = [];
      for (var h = 0; h < 22; h++) out.push(new T.Vector3(x, y0 + 0.5 + cw * 0.25 + h * 0.17, 0.2));
      return out;
    });
    points.forEach(function (point, i) {
      var c = cards[i], x = -half + at[i] / 100 * 2 * half, top = c.position.y - cw * 0.25;
      if (Math.abs(c.position.x - x) > cw * 0.4) c.position.x = x + Math.sign(c.position.x - x) * cw * 0.4;
      var post = new T.Mesh(new T.CylinderGeometry(0.03, 0.03, 1, 8), new T.MeshStandardMaterial({ color: '#c3cbc6' }));
      w.scene.add(post);
      var pin = new T.Mesh(new T.SphereGeometry(0.17, 20, 14), new T.MeshStandardMaterial({ color: accent(i), roughness: 0.35 }));
      pin.castShadow = true; w.scene.add(pin);
      var s0 = 1;
      items.push(piece(function (p) {
        var d = easeOut(clamp(p / 0.5)), o = easeOut(clamp((p - 0.4) / 0.6)), len = Math.max(0.001, (top - y0) * o);
        pin.visible = p > 0; pin.position.set(x, y0 + 0.17 + (1 - d) * 2.2, 0.2);
        post.visible = o > 0; post.scale.y = len; post.position.set(x, y0 + len / 2, 0.2);
        pop(c, o, s0);
      }));
    });
    return kind(w, items, function (b) { upto(items, b); });
  };

  // Circles overlap: two circles, each with its name inside its top, and
  // each step writes a thing straight onto its region: one circle's own part
  // or the overlap both share. Each row is as wide as its region is at that
  // height, so the words stay inside the circles.
  KINDS.venn = function (T, points, m) {
    var w = world(T), items = [], labels = m.labels || [], R = 2.9, cx = 1.45, cy = 2.95, step = 0.72, rowH = 0.62;
    [0, 1].forEach(function (s) {
      var x = (s ? 1 : -1) * cx;
      var disc = new T.Mesh(new T.CircleGeometry(R, 96), new T.MeshBasicMaterial({ color: accent(s), transparent: true, opacity: 0.16, depthWrite: false, toneMapped: false }));
      disc.position.set(x, cy, -0.2 - s * 0.01); w.scene.add(disc);
      var ring = new T.Mesh(new T.RingGeometry(R - 0.045, R, 128), new T.MeshBasicMaterial({ color: accent(s), toneMapped: false }));
      ring.position.set(x, cy, -0.18); w.scene.add(ring);
      if (labels[s]) { var c = label(T, labels[s], { w: 2.3, h: 0.56, fg: accent(s), size: 104, most: 1, weight: 700 }); c.position.set(x + (s ? 1 : -1) * 0.55, cy + R * 0.66, 0); w.scene.add(c); }
    });
    var low = labels.map(function (x) { return String(x || '').toLowerCase(); }), slots = [0, 0, 0];
    var where = points.map(function (p) {
      var g = (p.parts[1] || '').toLowerCase(), r = g === 'both' || g === 'shared' ? 2 : g === 'right' || (g && g === low[1]) ? 1 : 0;
      return { r: r, s: slots[r]++ };
    });
    // Rows are spread down the middle of the circles, the same rows in each region.
    var most = Math.max(1, slots[0], slots[1], slots[2]), first = cy + (most - 1) * step / 2;
    // One size for every row: the largest at which each row's words fit on
    // one line in its own region, so a longer phrase is not set smaller.
    var spans = points.map(function (point, i) {
      var r = where[i].r, y = first - where[i].s * step, dy = Math.abs(y - cy) + rowH / 2, half = Math.sqrt(Math.max(0.01, R * R - dy * dy));
      var sp = r === 0 ? [-cx - half, cx - half] : r === 1 ? [-cx + half, cx + half] : [cx - half, -cx + half];
      return Math.max(0.8, sp[1] - sp[0] - 0.2);
    });
    var meas = document.createElement('canvas').getContext('2d'), even = 110;
    points.forEach(function (point, i) {
      meas.font = '600 100px ' + FONT;
      var wide = meas.measureText(point.parts[0]).width / 100, room = spans[i] * 260 * 0.96;
      even = Math.min(even, Math.max(64, Math.floor(room / Math.max(1, wide))));
    });
    points.forEach(function (point, i) {
      var r = where[i].r, y = first - where[i].s * step, dy = Math.abs(y - cy) + rowH / 2, half = Math.sqrt(Math.max(0.01, R * R - dy * dy));
      // The region's edges at this height: [left, right].
      var span = r === 0 ? [-cx - half, cx - half] : r === 1 ? [-cx + half, cx + half] : [cx - half, -cx + half];
      var width = Math.max(0.8, span[1] - span[0] - 0.2), x = (span[0] + span[1]) / 2;
      var c = label(T, point.parts[0], { w: width, h: rowH, fg: INK, size: even, most: 2, pad: 0.02, px: 260 });
      w.scene.add(c);
      items.push(piece(function (p) { var e = easeOut(p); c.visible = p > 0; c.material.opacity = clamp(p * 1.5); c.position.set(x, y + (1 - e) * 0.35, 0.05); }));
    });
    front(w.camera, 2 * (cx + R) + 0.4, 2 * R + 0.2, cy);
    return kind(w, items, function (b) { upto(items, b); });
  };

  // Four corners: a field with a scale across and a scale up, and each step
  // sets a pin where its idea sits, its words beside the pin.
  KINDS.matrix = function (T, points, m) {
    var w = world(T), items = [], labels = m.labels || [], BW = 9.4, BH = 4.4, cy = 2.9, x0 = -BW / 2, y0 = cy - BH / 2;
    var tints = ['#2c3a35', '#33313d', '#2c3340', '#3a3430'];
    [[0, 1], [1, 1], [0, 0], [1, 0]].forEach(function (q, k) {
      var t = new T.Mesh(new T.PlaneGeometry(BW / 2 - 0.04, BH / 2 - 0.04), new T.MeshStandardMaterial({ color: tints[k], roughness: 0.95 }));
      t.position.set(x0 + BW / 4 + q[0] * BW / 2, y0 + BH / 4 + q[1] * BH / 2, -0.12); t.receiveShadow = true; w.scene.add(t);
    });
    function axis(len, horiz) {
      var g = new T.Group(), mat = new T.MeshStandardMaterial({ color: '#c3cbc6' });
      var rod = new T.Mesh(new T.CylinderGeometry(0.035, 0.035, len, 8), mat); rod.position.y = len / 2; g.add(rod);
      var tip = new T.Mesh(new T.ConeGeometry(0.12, 0.3, 12), mat); tip.position.y = len + 0.1; g.add(tip);
      if (horiz) g.rotation.z = -Math.PI / 2;
      g.position.set(x0, y0, -0.05); w.scene.add(g);
    }
    axis(BW + 0.1, true); axis(BH + 0.1, false);
    if (labels[0]) { var lx = chip(T, labels[0] + '  →', '#C9D0CC', 3.0, 0.5, { size: 84 }); lx.position.set(x0 + BW - 1.5, y0 - 0.4, 0.05); w.scene.add(lx); }
    if (labels[1]) { var ly = chip(T, '↑  ' + labels[1], '#C9D0CC', 3.0, 0.5, { size: 84 }); ly.position.set(x0 + 1.6, y0 + BH + 0.38, 0.05); w.scene.add(ly); }
    var spots = [[25, 75], [75, 75], [25, 25], [75, 25], [50, 50], [40, 60], [60, 40], [50, 15]];
    var at = points.map(function (p, i) {
      var v = String(p.parts[1] || '').split(/[,\s]+/).map(parseFloat).filter(isFinite);
      var s = v.length >= 2 ? v : spots[i];
      return { x: x0 + Math.max(0, Math.min(100, s[0])) / 100 * BW, y: y0 + Math.max(0, Math.min(100, s[1])) / 100 * BH };
    });
    var cw = 2.5, ch = 0.58;
    // Each idea is a pill outlined in its pin's color, set beside its pin.
    var cards = points.map(function (point, i) { var c = label(T, point.parts[0], { w: cw, h: ch, bg: INK, fg: DARK, border: accent(i), size: 88, most: 2 }); w.scene.add(c); return c; });
    front(w.camera, BW + 1.6, BH + 1.3, cy + 0.05);
    settleCards(T, w.camera, cards, function (i) {
      var p = at[i], o = [[cw / 2 + 0.25, 0], [-cw / 2 - 0.25, 0], [0, ch + 0.1], [0, -ch - 0.1], [cw / 2 + 0.25, ch], [cw / 2 + 0.25, -ch], [-cw / 2 - 0.25, ch], [-cw / 2 - 0.25, -ch]];
      return o.map(function (d) { return new T.Vector3(p.x + d[0], p.y + d[1], 0.1); });
    });
    points.forEach(function (point, i) {
      var c = cards[i], pin = new T.Mesh(new T.SphereGeometry(0.16, 20, 14), new T.MeshStandardMaterial({ color: accent(i), roughness: 0.35 }));
      pin.position.set(at[i].x, at[i].y, 0.05); pin.castShadow = true; w.scene.add(pin);
      items.push(piece(function (p) { var e = easeOut(clamp(p / 0.5)), o = easeOut(clamp((p - 0.3) / 0.7)); pop(pin, e); pop(c, o); }));
    });
    var k = kind(w, items, function (b) { upto(items, b); });
    // Where the field is, so the editor can turn a drag into "across, up".
    k.field = { x0: x0, y0: y0, w: BW, h: BH, z: 0.05 };
    return k;
  };

  // An arrow from one point to another, grown along its length by e.
  function arrow(T, color) {
    var g = new T.Group(), mat = new T.MeshStandardMaterial({ color: color, roughness: 0.5 });
    var rod = new T.Mesh(new T.CylinderGeometry(0.04, 0.04, 1, 8), mat); g.add(rod);
    var tip = new T.Mesh(new T.ConeGeometry(0.13, 0.32, 12), mat); g.add(tip);
    return {
      g: g,
      set: function (a, b, e) {
        var dx = b.x - a.x, dy = b.y - a.y, len = Math.max(0.001, Math.sqrt(dx * dx + dy * dy) * e);
        g.visible = e > 0.001; g.position.set(a.x, a.y, a.z || 0); g.rotation.z = Math.atan2(dy, dx) - Math.PI / 2;
        rod.scale.y = Math.max(0.001, len - 0.3); rod.position.y = rod.scale.y / 2; tip.position.y = Math.max(0.15, len - 0.15);
      }
    };
  }

  // Causes branch: a point's indent is how far down the chain it is; each
  // step grows an arrow from its cause and opens it at the arrow's end.
  KINDS.cause = function (T, points) {
    var w = world(T), items = [], n = points.length, parent = [], kids = points.map(function () { return []; });
    points.forEach(function (p, i) {
      var d = i === 0 ? 0 : Math.min(p.depth, (points[i - 1].depth || 0) + 1), par = -1;
      p.d = d;
      for (var j = i - 1; j >= 0 && d > 0; j--) if (points[j].d === d - 1) { par = j; break; }
      if (par < 0 && i > 0) { par = 0; p.d = d = 1; }
      parent.push(par); if (par >= 0) kids[par].push(i);
    });
    var deep = Math.max.apply(null, points.map(function (p) { return p.d; })) + 1;
    var leaves = 0, slot = [];
    (function lay(i) { if (!kids[i].length) slot[i] = leaves++; else { kids[i].forEach(lay); slot[i] = kids[i].reduce(function (s, k) { return s + slot[k]; }, 0) / kids[i].length; } })(0);
    points.forEach(function (p, i) { if (slot[i] == null) slot[i] = leaves++; });
    var cw = Math.min(3.0, 12.5 / deep - 0.7), gapX = cw + 0.95, rowH = Math.min(1.2, 4.6 / Math.max(1, leaves)), ch = Math.min(0.95, rowH * 0.82);
    var top = 0.6 + leaves * rowH;
    var pos = points.map(function (p, i) { return { x: -((deep - 1) * gapX) / 2 + p.d * gapX, y: top - (slot[i] + 0.5) * rowH, z: 0 }; });
    var cards = points.map(function (point, i) {
      // A cause and what follows are pills colored by how far down the chain they are.
      var c = label(T, point.words, { w: cw, h: ch, bg: accent(point.d), fg: DARK, radius: 0.3, size: 96, most: 2 });
      c.position.set(pos[i].x, pos[i].y, 0); w.scene.add(c);
      var a = parent[i] >= 0 ? arrow(T, '#c3cbc6') : null; if (a) w.scene.add(a.g);
      var from = parent[i] >= 0 ? { x: pos[parent[i]].x + cw / 2 + 0.05, y: pos[parent[i]].y, z: 0.05 } : null, to = { x: pos[i].x - cw / 2 - 0.08, y: pos[i].y };
      items.push(piece(function (p) {
        var ea = easeInOut(clamp(p / 0.5)), ec = easeOut(clamp((p - (a ? 0.4 : 0)) / (a ? 0.6 : 1)));
        if (a) a.set(from, to, ea);
        pop(c, ec);
      }));
      return c;
    });
    front(w.camera, (deep - 1) * gapX + cw + 0.6, top - 0.2, top / 2 + 0.2);
    return kind(w, items, function (b) { upto(items, b); });
  };

  // Zoom into the parts: the whole first, its name over its parts. Each step
  // brings one part forward, lit and a little larger, as the camera leans
  // toward it, and opens what it does beneath it. A part's note stays once
  // said, so nothing shown is ever taken away, and the last step is the whole
  // explained (Ben, 2026-11-30: it "seems to reveal and hide content in ways
  // that don't fully make sense").
  KINDS.zoom = function (T, points) {
    var w = world(T), items = [], whole = points[0], parts = points.slice(1), k = parts.length, BW = 9.2, cy = 2.85;
    var cols0 = k <= 2 ? Math.max(1, k) : k <= 4 ? 2 : k <= 6 ? 3 : 4, rows0 = Math.max(1, Math.ceil(k / cols0)), BH = Math.max(4.9, 1.6 + rows0 * 1.95);
    var board = new T.Mesh(rounded(T, BW, BH, 0.2, 0.3), new T.MeshStandardMaterial({ color: '#202925', roughness: 0.92 }));
    board.position.set(0, cy, -0.15); board.receiveShadow = true; w.scene.add(board);
    var name = label(T, whole.parts[0], { w: BW - 1, h: 0.7, fg: ACCENTS[0], size: 112, most: 1, weight: 700 });
    name.position.set(0, cy + BH / 2 - 0.55, 0.02); w.scene.add(name);
    var cols = k <= 2 ? Math.max(1, k) : k <= 4 ? 2 : k <= 6 ? 3 : 4, rows = Math.max(1, Math.ceil(k / cols));
    var tw = Math.min(3.0, (BW - 0.8) / cols - 0.35), th = Math.min(0.8, ((BH - 1.3) / rows - 0.3) * 0.5), nh = th * 1.0, rowStep = th + nh + 0.5;
    var meas = document.createElement('canvas').getContext('2d'), even = 100;
    meas.font = '600 100px ' + FONT;
    parts.forEach(function (p) { even = Math.min(even, Math.max(56, Math.floor(tw * 220 * 0.94 / Math.max(0.01, meas.measureText(p.parts[0]).width / 100)))); });
    var tiles = parts.map(function (p, i) {
      var r = Math.floor(i / cols), c = i % cols, inRow = Math.min(cols, k - r * cols);
      var x = (c - (inRow - 1) / 2) * (tw + 0.35), y = cy + BH / 2 - 1.25 - r * rowStep - th / 2;
      var g = new T.Group(); g.position.set(x, y, 0.05); w.scene.add(g);
      var dim = label(T, p.parts[0], { w: tw, h: th, bg: '#3A4641', fg: '#DCE3DF', radius: 0.28, size: even, most: 2 });
      var lit = label(T, p.parts[0], { w: tw, h: th, bg: INK, fg: DARK, border: accent(i + 1), radius: 0.28, size: even, most: 2 });
      g.add(dim); g.add(lit);
      var note = p.parts[1] ? label(T, p.parts[1], { w: tw + 0.2, h: nh, fg: '#C9D0CC', size: 84, most: 2, pad: 0.02 }) : null;
      if (note) { note.position.set(x, y - th / 2 - 0.2 - nh / 2, 0.06); w.scene.add(note); }
      return { g: g, dim: dim, lit: lit, note: note, front: piece(), told: piece() };
    });
    var shown = piece();
    items.push(shown); tiles.forEach(function (t) { items.push(t.front, t.told); });
    var whole0 = front(null, BW + 0.6, BH + 0.9, cy - 0.1), cam = rig(T, w.camera, whole0.at, whole0.aim);
    return kind(w, items, function (b, now) {
      shown.to = b >= 1 ? 1 : 0;
      tiles.forEach(function (t, i) { t.front.to = b === i + 2 ? 1 : 0; t.told.to = b >= i + 2 ? 1 : 0; });
      var at = b >= 2 ? tiles[b - 2] : null;
      if (at) { var p = at.g.position; cam.to([whole0.at[0] + p.x * 0.3, whole0.at[1] + Math.min(0, p.y - cy) * 0.3, whole0.at[2] * 0.9], [whole0.aim[0] + p.x * 0.3, whole0.aim[1] + Math.min(0, p.y - cy) * 0.3, 0], now); }
      else cam.to(whole0.at, whole0.aim, now);
    }, function (dt, t, still) {
      var e = easeOut(shown.p);
      board.visible = name.visible = shown.p > 0; board.scale.setScalar(Math.max(0.001, lerp(0.9, 1, e)));
      tiles.forEach(function (x, i) {
        var f = easeInOut(x.front.p), seen = x.told.p > 0.5;
        pop(x.g, easeOut(clamp(shown.p * 1.4 - i * 0.06)), 1 + 0.06 * f);
        x.g.position.z = 0.05 + 0.25 * f;
        x.lit.visible = f > 0.5 || seen; x.dim.visible = !x.lit.visible;
        if (x.note) { var n = easeOut(x.told.p); x.note.visible = n > 0.01; x.note.material.opacity = n; }
      });
      return cam.step(dt, still);
    });
  };

  // Sizes to scale: a column for each thing, its height in honest proportion
  // to the largest, its amount on top and its name in front.
  KINDS.size = function (T, points) {
    var w = world(T), n = points.length, items = [], tall = 4.0;
    var val = points.map(function (p) { var m = /-?[\d,]*\.?\d+/.exec(p.parts[1] || p.words); return m ? Math.abs(parseFloat(m[0].replace(/,/g, ''))) : 0; });
    var most = Math.max.apply(null, val.concat([1e-9])), span = Math.min(2.6, 12 / n), cw = span * 0.62;
    points.forEach(function (point, i) {
      var x = (i - (n - 1) / 2) * span, h = Math.max(0.03, tall * val[i] / most);
      var col = new T.Mesh(new T.BoxGeometry(cw, 1, cw), new T.MeshStandardMaterial({ color: accent(i), roughness: 0.5 }));
      col.castShadow = true; col.receiveShadow = true; w.scene.add(col);
      var amt = chip(T, point.parts[1] || String(val[i]), '#E8EDEA', span * 0.92, 0.5, { size: 64 });
      w.scene.add(amt);
      var lab = chip(T, point.parts[0], accent(i), span * 0.94, 0.62, { size: 60, most: 2, px: 230 });
      lab.position.set(x, 0.36, cw / 2 + 0.45); lab.rotation.x = -0.35; w.scene.add(lab);
      items.push(piece(function (p) {
        var e = easeInOut(clamp(p / 0.85)), hh = Math.max(0.001, h * e);
        col.visible = p > 0; col.scale.y = hh; col.position.set(x, hh / 2, 0);
        lab.visible = p > 0;
        pop(amt, easeOut(clamp((p - 0.7) / 0.3))); amt.position.set(x, Math.max(hh + 0.4, 1.15), 0);
      }));
    });
    front(w.camera, n * span + 0.3, tall + 0.9, (tall + 0.7) / 2);
    return kind(w, items, function (b) { upto(items, b); });
  };

  // A word comes apart: the term whole first; each step pulls one piece
  // away and sets its meaning under it; a last point written without a bar
  // is the whole meaning, and the pieces come back together above it.
  KINDS.define = function (T, points) {
    var w = world(T), items = [], pieces = points.filter(function (p) { return p.parts[1]; }), plain = points.filter(function (p) { return !p.parts[1]; })[0];
    if (!pieces.length) pieces = [points[0]];
    var k = pieces.length, chars = pieces.map(function (p) { return Math.max(2, p.parts[0].length); }), sum = chars.reduce(function (a, b) { return a + b; }, 0);
    var unit = Math.min(0.62, 9.6 / sum), gap = Math.min(1.0, (12.4 - unit * sum) / Math.max(1, k - 1)), ph = 1.5, py = 3.4;
    var widths = chars.map(function (c) { return c * unit + 0.3; });
    function xs(split) { var total = widths.reduce(function (a, b) { return a + b; }, 0) + split * gap * (k - 1), x = -total / 2; return widths.map(function (wd) { var c = x + wd / 2; x += wd + split * gap; return c; }); }
    var cards = pieces.map(function (p, i) {
      var c = chip(T, p.parts[0], INK, widths[i], ph, { size: 150, px: 160, pad: 0.04 });
      var stripe = new T.Mesh(new T.BoxGeometry(widths[i], 0.1, 0.06), new T.MeshStandardMaterial({ color: accent(i) }));
      stripe.position.y = ph / 2 - 0.05; c.add(stripe);
      c.position.set(0, py, 0); w.scene.add(c); return c;
    });
    var notes = pieces.map(function (p, i) {
      var c = card(T, { words: p.parts[1] || '' }, i, { w: Math.max(2.3, widths[i]), h: 0.8, d: 0.04, size: 66, most: 2 });
      c.visible = false; w.scene.add(c); return c;
    });
    var whole = plain ? card(T, { words: plain.words }, 3, { w: 9.5, h: 1.1, d: 0.05, size: 74, most: 2 }) : null;
    if (whole) { whole.position.set(0, 1.25, 0.1); whole.visible = false; w.scene.add(whole); }
    var apart = piece(), meant = pieces.map(function () { return piece(); }), joined = piece();
    items.push(apart, joined); items.push.apply(items, meant);
    front(w.camera, 12.6, py + ph / 2 - 0.5, (py + ph / 2 + 0.6) / 2);
    return kind(w, items, function (b) {
      var done = whole && b >= k + 2;
      apart.to = b >= 2 && !done ? 1 : 0;
      meant.forEach(function (m, i) { m.to = b >= i + 2 && !done ? 1 : 0; });
      joined.to = done ? 1 : 0;
    }, function () {
      var split = easeInOut(apart.p), at = xs(split);
      cards.forEach(function (c, i) { c.position.x = at[i]; c.position.y = py + Math.sin(apart.p * Math.PI) * 0.15; });
      notes.forEach(function (c, i) { var e = joined.to ? easeOut(clamp(meant[i].p * 2 - 1)) : easeOut(meant[i].p); c.visible = e > 0.001; c.position.set(at[i], py - ph / 2 - 0.65 - (1 - e) * 0.6, 0.1); c.scale.setScalar(Math.max(0.001, e)); });
      if (whole) { var j = easeOut(clamp((joined.p - 0.5) / 0.5)); whole.visible = j > 0.001; whole.position.y = 1.25 - (1 - j) * 0.8; whole.scale.setScalar(Math.max(0.001, j)); }
      return false;
    });
  };

  // Kinds laid out face on, like a page or a board: where things stand is the
  // meaning, so they cast no shadows to darken what is behind them.
  var FLAT = ['versus', 'flip', 'ask', 'sort', 'spectrum', 'venn', 'matrix', 'cause', 'zoom', 'size', 'define', 'target'];
  function flat(scene) {
    scene.traverse(function (o) { o.castShadow = false; if (o.userData.floor) o.visible = false; });
  }

  function dispose(scene) {
    scene.traverse(function (o) {
      if (o.geometry) o.geometry.dispose();
      var m = o.material;
      (Array.isArray(m) ? m : m ? [m] : []).forEach(function (x) { if (x.map) x.map.dispose(); x.dispose(); });
      if (o.isLight && o.shadow && o.shadow.dispose) o.shadow.dispose();
    });
  }

  function make(box) {
    var el = document.createElement('div'); el.className = 'kinetic';
    var frame = document.createElement('div'); frame.className = 'kinetic-frame';
    var still = document.createElement('div'); still.className = 'kinetic-still';
    var canvas = document.createElement('canvas'); canvas.className = 'kinetic-canvas'; canvas.hidden = true;
    canvas.setAttribute('aria-hidden', 'true');
    var said = document.createElement('p'); said.className = 'visually-hidden'; said.setAttribute('aria-live', 'polite');
    var top = document.createElement('div'); top.className = 'kinetic-top'; top.setAttribute('aria-hidden', 'true');
    frame.appendChild(still); frame.appendChild(canvas); frame.appendChild(top); el.appendChild(frame); el.appendChild(said);
    var st = { el: el, frame: frame, still: still, top: top, canvas: canvas, said: said, times: [], low: false, idle: false, renderer: null, kind: null, key: null, want: null, raf: 0, broken: false, last: 0 };
    st.fit = function () {
      var r = box.getBoundingClientRect(), fw = Math.min(r.width, r.height * W / H), fh = fw * H / W;
      if (!fw) return;
      frame.style.width = fw + 'px'; frame.style.height = fh + 'px';
      if (st.renderer) { st.renderer.setSize(fw, fh, false); if (st.kind) draw(st, 0); }
    };
    if (window.ResizeObserver) { st.watch = new ResizeObserver(st.fit); st.watch.observe(box); }
    window.addEventListener('resize', st.fit);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) run(st); });
    canvas.addEventListener('webglcontextlost', function (ev) { ev.preventDefault(); st.broken = true; canvas.hidden = true; st.still.innerHTML = st.svg || ''; });
    box.__kinetic = st;
    return st;
  }

  function draw(st, dt) {
    var busy = st.kind.update(dt, performance.now() / 1000, calm());
    st.renderer.render(st.kind.scene, st.kind.camera);
    return busy;
  }
  // A computer that cannot keep up while pieces move (most of 24 frames
  // slower than 45 ms) draws from then on at its own pixel size, without
  // shadows, with half the gathering pieces, and with nothing moving between
  // steps, so the class sees every step rather than a stutter.
  function slow(st) {
    if (st.low) return;
    st.low = true;
    console.log('[kinetic] this computer is slow here, so the slides draw lighter');
    st.renderer.setPixelRatio(1);
    st.renderer.shadowMap.enabled = false;
    lighter(st);
    st.fit();
  }
  function lighter(st) {
    if (!st.kind) return;
    st.kind.scene.traverse(function (o) { var m = o.material; (Array.isArray(m) ? m : m ? [m] : []).forEach(function (x) { x.needsUpdate = true; }); });
    if (st.kind.low) st.kind.low();
  }
  function run(st) {
    if (st.raf || !st.kind || st.broken) return;
    st.last = performance.now();
    st.raf = requestAnimationFrame(function tick(now) {
      st.raf = 0;
      if (!st.kind || !st.el.isConnected || document.hidden) return;
      var gap = (now - st.last) / 1000;
      if (st.idle && gap < 1 / 30) { st.raf = requestAnimationFrame(tick); return; }
      var dt = Math.min(0.05, gap);
      st.last = now;
      var busy = draw(st, dt);
      st.idle = busy === 'idle';
      if (busy === true && KineticKit.quality === 'auto') {
        st.times.push(gap); if (st.times.length > 24) st.times.shift();
        if (st.times.length === 24 && st.times.filter(function (x) { return x > 0.045; }).length > 16) slow(st);
      }
      if (busy && !calm() && !(st.idle && st.low)) st.raf = requestAnimationFrame(tick);
    });
  }

  function apply(st, T, imgs) {
    var want = st.want;
    if (!want || st.broken) return;
    if (!st.renderer) {
      try {
        st.renderer = new T.WebGLRenderer({ canvas: st.canvas, antialias: true, alpha: true });
        st.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        st.renderer.setClearColor(0x000000, 0);
        st.renderer.outputColorSpace = T.SRGBColorSpace;
        st.renderer.toneMapping = T.NeutralToneMapping;
        st.renderer.shadowMap.enabled = KineticKit.quality !== 'low';
        st.renderer.shadowMap.type = T.PCFSoftShadowMap;
        if (KineticKit.quality === 'low') { st.low = true; st.renderer.setPixelRatio(1); }
      } catch (e) { console.log('[kinetic] no 3D here: ' + (e && e.message)); st.broken = true; st.still.innerHTML = st.svg || ''; return; }
      st.fit();
    }
    if (st.key !== want.key) {
      if (st.kind) dispose(st.kind.scene);
      var points = want.m.points.map(function (p, i) { return { words: p.words, parts: p.parts || [p.words, ''], depth: p.depth || 0, img: imgs[i] || null }; });
      try { st.kind = (KINDS[want.m.kind] || KINDS.stack)(T, points, want.m); }
      catch (e) { console.log('[kinetic] the ' + want.m.kind + ' slide did not build: ' + (e && e.message)); st.kind = null; st.key = null; st.broken = true; st.still.innerHTML = st.svg || ''; return; }
      st.key = want.key;
      if (FLAT.indexOf(want.m.kind) >= 0) flat(st.kind.scene);
      if (st.low) lighter(st);
      st.kind.set(Math.max(0, want.beat - 1), true);
      st.kind.update(0, 0, true);
    }
    st.kind.set(want.beat, false);
    st.said.textContent = want.m.beats[want.beat - 1] || '';
    st.canvas.hidden = false;
    run(st);
  }

  function show(box, text, at, shown, svg) {
    var m = L.kineticAt(text, at);
    if (!m || !m.points.length || !canMove() || (box.__kinetic && box.__kinetic.broken)) { clear(box); return false; }
    var st = box.__kinetic || make(box);
    if (box.firstChild !== st.el || box.childNodes.length !== 1) box.replaceChildren(st.el);
    st.svg = svg || '';
    st.still.innerHTML = headline(text, at, m) || st.svg;
    st.top.innerHTML = words(st.still);
    st.fit();
    var beat = shown && shown !== Infinity ? Math.min(shown, m.beats.length) : m.beats.length;
    st.want = { key: m.kind + '\n' + m.labels.join('|') + '\n' + m.points.map(function (p) { return p.depth + p.words + (p.picture ? ' ' + p.picture.url : ''); }).join('\n'), m: m, beat: beat };
    var imgs = Promise.all(m.points.map(function (p) { return p.picture ? picture(p.picture.url) : null; }));
    Promise.all([three(), fonts(), imgs]).then(function (r) { threeNow = r[0]; if (box.__kinetic === st && st.el.isConnected) apply(st, r[0], r[2]); })
      .catch(function (e) { console.log('[kinetic] three.js did not load: ' + (e && e.message)); st.broken = true; st.still.innerHTML = st.svg; });
    return true;
  }
  // The slide's paper and headline, drawn by the deck kit from the slide with
  // its points taken out, so the headline sits where every other slide's does.
  function headline(text, at, m) {
    var K = L.kit(window.DeckKit);
    if (!K) return '';
    try {
      var slides = L.split(L.still(text).slice(L.HEAD.length)), lines = slides[at] || [];
      var only = lines.filter(function (l) { return /^#{1,2}\s/.test(l); });
      return K.render(L.HEAD + (only[0] || '## ' + m.title) + '\n\n' + '​' + '\n')[0] || '';
    } catch (e) { return ''; }
  }
  // The headline's words alone, laid over the 3D with a rim of the paper's
  // color, so a tall piece passing behind never hides them.
  function words(still) {
    var svg = still.querySelector('svg');
    if (!svg) return '';
    var copy = svg.cloneNode(true);
    Array.prototype.forEach.call(copy.querySelectorAll('rect, path, circle, ellipse, line, polyline, polygon, image, use'), function (n) { n.remove(); });
    Array.prototype.forEach.call(copy.querySelectorAll('text'), function (t) { t.setAttribute('paint-order', 'stroke'); t.setAttribute('stroke', PAPER); t.setAttribute('stroke-width', '7'); t.setAttribute('stroke-linejoin', 'round'); });
    return copy.outerHTML;
  }
  function clear(box) {
    var st = box && box.__kinetic;
    if (!st) return;
    if (st.raf) cancelAnimationFrame(st.raf);
    st.raf = 0;
    if (st.kind) { dispose(st.kind.scene); st.kind = null; st.key = null; }
    st.canvas.hidden = true;
    if (st.el.parentNode === box) box.removeChild(st.el);
  }
  // For a box that is going away: its 3D context goes with it, since a page
  // may hold only a few at once.
  function drop(box) {
    var st = box && box.__kinetic;
    if (!st) return;
    clear(box);
    if (st.renderer) { st.renderer.dispose(); st.renderer.forceContextLoss(); st.renderer = null; }
    if (st.watch) st.watch.disconnect();
    window.removeEventListener('resize', st.fit);
    box.__kinetic = null;
  }

  // A kinetic slide's last step as a picture, for thumbnails (Go to a slide,
  // the film): drawn one at a time in one offscreen renderer shared by every
  // picture, since a page may hold only a few 3D contexts, and kept by its
  // words. Resolves { url, top } (top: the headline's words to lay over the
  // picture, as the stage does), or null where 3D cannot draw it.
  var shot = null, shots = Promise.resolve(), snaps = {};
  function snapshot(text, at) {
    var m = L.kineticAt(text, at);
    if (!m || !m.points.length || !canMove()) return Promise.resolve(null);
    var key = at + '\n' + m.kind + '\n' + m.labels.join('|') + '\n' + m.points.map(function (p) { return p.depth + p.words + (p.picture ? ' ' + p.picture.url : ''); }).join('\n');
    if (snaps[key]) return snaps[key];
    var imgs = Promise.all(m.points.map(function (p) { return p.picture ? picture(p.picture.url) : null; }));
    snaps[key] = shots = shots.then(function () { return Promise.all([three(), fonts(), imgs]); }).then(function (r) {
      var T = threeNow = r[0];
      if (!shot) {
        var c = document.createElement('canvas');
        shot = { c: c, r: new T.WebGLRenderer({ canvas: c, antialias: true, alpha: false, preserveDrawingBuffer: true }) };
        shot.r.setPixelRatio(1); shot.r.outputColorSpace = T.SRGBColorSpace; shot.r.toneMapping = T.NeutralToneMapping;
        shot.r.shadowMap.enabled = true; shot.r.shadowMap.type = T.PCFSoftShadowMap; shot.r.setClearColor(PAPER, 1);
        shot.r.setSize(480, 300, false);
      }
      var points = m.points.map(function (p, i) { return { words: p.words, parts: p.parts || [p.words, ''], depth: p.depth || 0, img: r[2][i] || null }; });
      var k = (KINDS[m.kind] || KINDS.stack)(T, points, m);
      if (FLAT.indexOf(m.kind) >= 0) flat(k.scene);
      k.set(m.beats.length, true); k.update(0, 0, true);
      shot.r.render(k.scene, k.camera);
      var url = shot.c.toDataURL('image/webp', 0.86);
      dispose(k.scene);
      var tmp = document.createElement('div'); tmp.innerHTML = headline(text, at, m);
      return { url: url, top: words(tmp) };
    }).catch(function (e) { console.log('[kinetic] a thumbnail did not draw: ' + (e && e.message)); return null; });
    return snaps[key];
  }
  // Puts a kinetic slide's last step into a thumbnail's box in place of its
  // still slide, when it is ready.
  function thumb(box, text, at) {
    return snapshot(text, at).then(function (r) {
      if (!r || !box.isConnected) return false;
      box.classList.add('kinetic-thumb');
      box.innerHTML = '<img alt="" src="' + r.url + '">' + r.top;
      return true;
    });
  }

  // Where a slide's field lies on the stage, as its four corners in the
  // box's own pixels (Four corners: the editor drags a pin there and reads
  // back "across, up" from 0 to 100). Null for a kind with no field.
  function field(box) {
    var st = box && box.__kinetic;
    if (!st || !st.kind || !st.kind.field || !threeNow) return null;
    var T = threeNow, f = st.kind.field, cam = st.kind.camera, r = st.canvas.getBoundingClientRect(), b = box.getBoundingClientRect();
    aim(cam);
    function at(x, y) { var v = new T.Vector3(x, y, f.z).project(cam); return { x: r.left - b.left + (v.x + 1) / 2 * r.width, y: r.top - b.top + (1 - v.y) / 2 * r.height }; }
    return { bl: at(f.x0, f.y0), br: at(f.x0 + f.w, f.y0), tl: at(f.x0, f.y0 + f.h), tr: at(f.x0 + f.w, f.y0 + f.h) };
  }

  // Where each piece of words is on the stage now, for the check: boxes from
  // -1 to 1 for every shown mesh that carries a point's words.
  function boxes(box) {
    var st = box && box.__kinetic, out = [];
    if (!st || !st.kind || !threeNow) return out;
    var T = threeNow;
    aim(st.kind.camera);
    st.kind.scene.traverse(function (o) {
      if (!o.userData.words) return;
      for (var p = o; p; p = p.parent) if (!p.visible) return;
      var s = new T.Vector3(); o.getWorldScale(s);
      if (Math.min(s.x, s.y, s.z) < 0.2) return;
      var r = onScreen(T, st.kind.camera, o);
      if (r) out.push(r);
    });
    return out;
  }

  // quality: 'auto' steps down on a slow computer; 'low' and 'high' are for checks.
  var KineticKit = window.KineticKit = { show: show, clear: clear, drop: drop, canMove: canMove, boxes: boxes, CEILING: CEILING, snapshot: snapshot, thumb: thumb, field: field, KINDS: Object.keys(KINDS), quality: 'auto' };
})();
