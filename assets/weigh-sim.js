// The balance as physics, with nothing drawn: planck.js (Box2D for the web,
// MIT) in the plane the pointer moves in. The scene draws it and the tests run
// it in Node, so a wrong tilt fails without a browser (tools/test/weigh.test.mjs).
// Units are meters of the scene, about 40 CSS pixels each in a side panel.
export const STEP = 1 / 60;
export const BLOCK = { w: 2.64, h: { light: 1.1, medium: 1.32, heavy: 1.7 } };
export const MASS = { light: 1, medium: 2, heavy: 4 };
export const PAN = { x: 2.02, w: 3.2, h: 0.46 };
export const PIVOT = 3.7, FLOOR = 0;
const G = 25, TILT = 0.2;
// The hand has one strength for every block, so a heavy one lags and sags on
// the way up and a light one keeps up with the pointer.
const HAND = 210, KEEN = { light: 6.5, medium: 3.4, heavy: 2.1, pan: 3 };

export function createSim(planck, opts = {}) {
  const { World, Vec2, Box, Circle, Edge, RevoluteJoint, MouseJoint } = planck;
  const world = new World({ gravity: Vec2(0, -G), allowSleep: true });
  const blocks = new Map();
  let onHit = opts.onHit || (() => {});
  let half = opts.half || 4.1;
  let held = null, quiet = 0, clock = 0;
  let slow = 0, turns = 0;

  const ground = world.createBody();
  ground.createFixture({ shape: new Edge(Vec2(-60, FLOOR), Vec2(60, FLOOR)), friction: 0.8 });
  const walls = [-1, 1].map((s) => {
    const b = world.createBody({ type: 'static', position: Vec2(s * half, 0) });
    b.createFixture({ shape: new Edge(Vec2(0, -1), Vec2(0, 60)), friction: 0.1 });
    return b;
  });
  // A round-topped post between the pans, so nothing rests across both.
  const post = world.createBody({ type: 'static', position: Vec2(0, PIVOT) });
  post.createFixture({ shape: new Circle(Vec2(0, 0.95), 0.16), friction: 0.02 });
  post.createFixture({ shape: new Box(0.12, 0.45, Vec2(0, 0.5), 0), friction: 0.02 });

  // The beam and pans weigh about what they carry. A light beam under a heavy
  // stack stretches its joints and never comes to rest.
  const beam = world.createBody({ type: 'dynamic', position: Vec2(0, PIVOT), angularDamping: 1.2 });
  beam.createFixture({ shape: new Box(PAN.x, 0.08), density: 12, filterMaskBits: 0 });
  world.createJoint(new RevoluteJoint({ enableLimit: true, lowerAngle: -TILT, upperAngle: TILT }, ground, beam, Vec2(0, PIVOT)));
  const pans = [['build', -1], ['leave', 1]].map(([side, s]) => {
    const b = world.createBody({ type: 'dynamic', position: Vec2(s * PAN.x, PIVOT), fixedRotation: true });
    b.createFixture({ shape: new Box(PAN.w / 2, PAN.h / 2), density: 4, friction: 0.9, restitution: 0.02 });
    b.setUserData({ pan: side });
    world.createJoint(new RevoluteJoint({}, beam, b, Vec2(s * PAN.x, PIVOT)));
    return { id: 'pan-' + side, side, body: b, p0: { x: s * PAN.x, y: PIVOT, a: 0 }, p1: { x: s * PAN.x, y: PIVOT, a: 0 } };
  });
  const arm = { p0: { x: 0, y: PIVOT, a: 0 }, p1: { x: 0, y: PIVOT, a: 0 } };

  // A pan holds what comes down on it and lets a block rise through it, so
  // nobody has to steer around the scale, and a pile below never lifts it.
  world.on('pre-solve', (c) => {
    const a = c.getFixtureA().getBody(), b = c.getFixtureB().getBody();
    // A block in the hand passes the post; only a dropped one tips off it.
    if (held && (a === post || b === post) && (a === held.body || b === held.body)) { c.setEnabled(false); return; }
    const pan = a.getUserData()?.pan ? a : b.getUserData()?.pan ? b : null;
    if (!pan) return;
    const other = pan === a ? b : a, u = other.getUserData();
    if (!u?.id) return;
    const above = other.getPosition().y - pan.getPosition().y > u.h / 2;
    // Pulled down from the pan by hand, it comes off through it.
    const pulled = held && held.body === other && held.joint.getTarget().y < pan.getPosition().y;
    if (!above || pulled) c.setEnabled(false);
  });
  // How hard something landed: how fast the two were closing as they met.
  world.on('begin-contact', (c) => {
    const a = c.getFixtureA().getBody(), b = c.getFixtureB().getBody(), va = a.getLinearVelocity(), vb = b.getLinearVelocity();
    const speed = Math.hypot(va.x - vb.x, va.y - vb.y);
    if (speed < 1.5) return;
    for (const [own, other] of [[a, b], [b, a]]) {
      const u = own.getUserData();
      if (!u?.id || clock - u.hitAt < 0.12) continue;
      if (other.getUserData()?.pan && own.getPosition().y - other.getPosition().y < u.h / 2) continue;
      u.hitAt = clock; onHit(u.heft, Math.min(1, speed / 16));
    }
  });

  const pose = (b) => ({ x: b.getPosition().x, y: b.getPosition().y, a: b.getAngle() });
  const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const wake = () => { quiet = 0; };

  function shape(b, u) {
    for (let f = b.getFixtureList(); f; ) { const n = f.getNext(); b.destroyFixture(f); f = n; }
    b.createFixture({ shape: new Box(BLOCK.w / 2, u.h / 2), density: MASS[u.heft] / (BLOCK.w * u.h), friction: 0.75, restitution: u.heft === 'light' ? 0.16 : 0.04 });
  }
  const sideX = (side) => (side === 'build' ? -PAN.x : PAN.x);
  // Where a block set down from the list starts its fall: clear of the stack.
  function above(side, id, u) {
    if (side) {
      const x = sideX(side), pan = pans.find((p) => p.side === side);
      return Vec2(x + (turns++ % 3 - 1) * 0.04, Math.max(pan.p1.y + PAN.h / 2, stackTop(side, id)) + u.h / 2 + 0.9);
    }
    // Off the scale: the emptier half of the floor, under the pans.
    const edge = Math.min(half, 4.4) - BLOCK.w / 2 - 0.05, spots = [-edge, edge, 0];
    const low = spots.map((x) => ({ x, top: floorTop(x, id) })).sort((a, b) => a.top - b.top)[0];
    return Vec2(low.x, low.top + u.h / 2 + 0.35);
  }
  function stackTop(side, but) {
    let top = 0;
    for (const [id, k] of blocks) if (id !== but && sideOf(id) === side) top = Math.max(top, k.p1.y + k.u.h / 2);
    return top;
  }
  function floorTop(x, but) {
    let top = FLOOR;
    for (const [id, k] of blocks) if (id !== but && !sideOf(id) && Math.abs(k.p1.x - x) < BLOCK.w * 0.95) top = Math.max(top, k.p1.y + k.u.h / 2);
    return top;
  }
  function sideOf(id) {
    const k = blocks.get(id); if (!k) return null;
    const p = k.body.getPosition(), s = p.x < 0 ? pans[0] : pans[1];
    const on = p.y - k.u.h / 2 > s.body.getPosition().y - 0.05 && Math.abs(p.x - s.body.getPosition().x) < PAN.w / 2 + 0.35;
    return on ? s.side : null;
  }
  function put(id, side) {
    const k = blocks.get(id); if (!k) return;
    if (held?.id === id) release();
    const at = above(side, id, k.u);
    k.body.setTransform(at, 0); k.body.setLinearVelocity(Vec2(0, 0)); k.body.setAngularVelocity(0); k.body.setAwake(true);
    k.p0 = pose(k.body); k.p1 = pose(k.body); wake();
  }
  function add(id, heft, side) {
    const u = { id, heft, h: BLOCK.h[heft], hitAt: -1 };
    const body = world.createBody({ type: 'dynamic', position: Vec2(0, 9), angularDamping: 1.5, linearDamping: 0.05, bullet: true });
    body.setUserData(u); shape(body, u);
    const k = { id, u, body, p0: pose(body), p1: pose(body) };
    blocks.set(id, k); put(id, side);
    return k;
  }
  function remove(id) {
    const k = blocks.get(id); if (!k) return;
    if (held?.id === id) release();
    world.destroyBody(k.body); blocks.delete(id); wakeAll();
  }
  function setHeft(id, heft) {
    const k = blocks.get(id); if (!k || k.u.heft === heft) return;
    const was = k.u.h; k.u.heft = heft; k.u.h = BLOCK.h[heft]; shape(k.body, k.u);
    // Grow from the foot, so a heavier block does not open inside what holds it.
    const p = k.body.getPosition(); k.body.setTransform(Vec2(p.x, p.y + (k.u.h - was) / 2 + 0.02), k.body.getAngle());
    k.p1 = pose(k.body); k.p0 = pose(k.body); wakeAll();
  }
  function wakeAll() { for (const k of blocks.values()) k.body.setAwake(true); beam.setAwake(true); pans.forEach((p) => p.body.setAwake(true)); wake(); }

  // What is under a hand. `reach` is half a finger: a block smaller than that
  // still catches one, and the nearest wins.
  function pick(x, y, reach = 0) {
    let hit = null;
    for (const k of blocks.values()) {
      for (let f = k.body.getFixtureList(); f; f = f.getNext()) if (f.testPoint(Vec2(x, y))) hit = k;
    }
    if (hit) return hit.id;
    let near = Infinity;
    for (const k of blocks.values()) {
      const dx = Math.abs(k.p1.x - x), dy = Math.abs(k.p1.y - y);
      if (dx < Math.max(BLOCK.w / 2, reach) && dy < Math.max(k.u.h / 2, reach) && dy < near) { near = dy; hit = k; }
    }
    if (hit) return hit.id;
    const pan = pans.find((p) => Math.abs(p.p1.x - x) < PAN.w / 2 && Math.abs(p.p1.y - y) < PAN.h);
    return pan ? pan.id : null;
  }
  function grab(id, x, y) {
    release();
    const k = blocks.get(id) || pans.find((p) => p.id === id); if (!k) return false;
    const heft = k.u ? k.u.heft : 'pan';
    const joint = new MouseJoint({ maxForce: HAND, frequencyHz: KEEN[heft], dampingRatio: 0.95 }, ground, k.body, Vec2(x, y));
    world.createJoint(joint); k.body.setAwake(true); wakeAll();
    held = { id, joint, body: k.body, block: !!k.u };
    return true;
  }
  function moveTo(x, y) {
    if (!held) return;
    held.joint.setTarget(Vec2(Math.max(-half + 0.3, Math.min(half - 0.3, x)), Math.max(0.2, Math.min(24, y)))); wake();
  }
  function release() {
    if (!held) return;
    world.destroyJoint(held.joint);
    const v = held.body.getLinearVelocity(), s = Math.hypot(v.x, v.y);
    if (s > 13) held.body.setLinearVelocity(Vec2(v.x / s * 13, v.y / s * 13));
    held = null; wakeAll();
  }

  // A quick hand lets go before a heavy block has caught up. Over a pan the
  // wish is plain, so the pull lasts until the block is there, or 0.8 s.
  const behind = () => { const a = held.joint.getAnchorB(), g = held.joint.getTarget(); return Math.hypot(a.x - g.x, a.y - g.y); };
  function letGo() {
    const g = held?.joint.getTarget();
    const over = held?.block && pans.some((p) => Math.abs(g.x - p.p1.x) < PAN.w / 2 && g.y > p.p1.y);
    if (over && behind() > 0.5) held.until = clock + 0.8; else release();
  }

  function step() {
    clock += STEP;
    if (held?.until && (clock > held.until || behind() < 0.5)) release();
    // The beam's own balance: level when the pans hold the same, and a lean
    // that grows with the difference until the stops.
    const calm = Math.max(0, Math.min(1, (slow - 0.5) / 1.2));
    beam.applyTorque(-850 * beam.getAngle() - (95 + 900 * calm) * beam.getAngularVelocity(), false);
    for (const k of blocks.values()) {
      const b = k.body, i = b.getInertia();
      b.setLinearDamping(5 * calm); b.setAngularDamping(12 * calm);
      // Weighted at the foot, so the words come to rest the right way up.
      if (b.isAwake()) b.applyTorque(i * (-60 * turn(b.getAngle()) - 5 * b.getAngularVelocity()), false);
    }
    world.step(STEP, 20, 10);
    let still = !held, most = Math.abs(beam.getAngularVelocity());
    for (const k of blocks.values()) {
      k.p0 = k.p1; k.p1 = pose(k.body);
      const v = k.body.getLinearVelocity();
      if (!isFinite(k.p1.x) || k.p1.y < -2 || Math.abs(k.p1.x) > half + 2) { put(k.id, null); still = false; continue; }
      if (k.body.isAwake()) most = Math.max(most, Math.hypot(v.x, v.y), Math.abs(k.body.getAngularVelocity()));
      if (k.body.isAwake() && (Math.hypot(v.x, v.y) > 0.05 || Math.abs(k.body.getAngularVelocity()) > 0.05)) still = false;
    }
    for (const p of pans) { p.p0 = p.p1; p.p1 = pose(p.body); }
    arm.p0 = arm.p1; arm.p1 = pose(beam);
    if (Math.abs(beam.getAngularVelocity()) > 0.004) still = false;
    quiet = still ? quiet + STEP : 0;
    // A tall stack on a beam can tremble for good. Once nothing is really
    // moving, the air thickens over a second or so until it stands still.
    slow = !held && most < 0.6 ? slow + STEP : 0;
  }
  const resting = () => quiet > 0.35;
  // Straight to rest, for reduced motion: solved whole, then drawn once.
  function settle(most = 900) { quiet = 0; let n = 0; while (n < most && !resting()) { step(); n += 1; } for (const x of [...blocks.values(), ...pans, arm]) x.p0 = x.p1; return n; }

  let acc = 0;
  // Fixed steps, whatever the screen's rate; the rest is drawn in between.
  function advance(dt) {
    acc = Math.min(acc + dt, STEP * 5);
    while (acc >= STEP) { acc -= STEP; step(); }
    return acc / STEP;
  }
  function widen(h) { half = h; walls.forEach((w, i) => w.setTransform(Vec2((i ? 1 : -1) * h, 0), 0)); wakeAll(); }

  return {
    add, remove, put, setHeft, pick, grab, moveTo, release, letGo, step, settle, advance, resting, sideOf, widen, wakeAll,
    blocks, pans, arm,
    get held() { return held; }, get half() { return half; }, get angle() { return beam.getAngle(); },
    set onHit(f) { onHit = f; }
  };
}
