// Weighing one feature (/practice/weigh/). The balance is
// the claim the page makes: what it leans toward must be what the person's
// own weights say, by hand and from the list alike. The physics runs here
// without a browser; tools/test/weigh-page.test.mjs opens the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as planck from '../../assets/vendor/planck-1.5.1/planck.mjs';
import { createSim, MASS, PAN } from '../../assets/weigh-sim.js';
const L = createRequire(import.meta.url)('../../assets/weigh-lib.js');

const HEFTS = ['light', 'medium', 'heavy'];
const load = (left, right) => {
  const sim = createSim(planck); let n = 0;
  left.forEach((h) => { sim.add('b' + n++, h, 'build'); sim.settle(); });
  right.forEach((h) => { sim.add('l' + n++, h, 'leave'); sim.settle(); });
  return sim;
};
const leans = (sim) => (sim.angle > 0.02 ? 'build' : sim.angle < -0.02 ? 'leave' : 'level');
const stateOf = (left, right) => { const s = L.blank(); [...left.map((h) => [h, 'build']), ...right.map((h) => [h, 'leave'])].forEach(([heft, side], i) => s.reasons.push({ id: 'r' + i, words: 'x', heft, side })); return s; };

test('the balance settles where the words say it leans, for every pair and for sums that match', () => {
  const cases = [];
  HEFTS.forEach((a) => HEFTS.forEach((b) => cases.push([[a], [b]])));
  cases.push([['medium', 'medium'], ['heavy']], [['light', 'light', 'medium'], ['heavy']], [['heavy'], ['medium', 'light']], [[], ['light']], [['light', 'light', 'light', 'light', 'light', 'heavy'], []]);
  for (const [left, right] of cases) {
    const sim = load(left, right);
    assert.ok(sim.resting(), 'comes to rest: ' + left + ' | ' + right);
    assert.equal(leans(sim), L.lean(stateOf(left, right)), left + ' | ' + right + ' at ' + sim.angle.toFixed(3));
    for (const [id] of sim.blocks) assert.equal(sim.sideOf(id), id[0] === 'b' ? 'build' : 'leave', id + ' stayed on its pan');
  }
});
test('any six reasons a person can pile up settle, on their own pans, within the stops', () => {
  let q = 7; const next = () => (q = q * 16807 % 2147483647) / 2147483647;
  for (let n = 0; n < 150; n += 1) {
    const left = [], right = [], many = 1 + Math.floor(next() * L.MOST);
    for (let i = 0; i < many; i += 1) (next() < 0.6 ? left : right).push(HEFTS[Math.floor(next() * 3)]);
    const sim = load(left, right), said = left + ' | ' + right;
    assert.ok(sim.resting(), 'never rests: ' + said);
    assert.ok(Math.abs(sim.angle) < 0.24, 'past its stop at ' + sim.angle.toFixed(3) + ': ' + said);
    assert.equal(leans(sim), L.lean(stateOf(left, right)), said);
    for (const [id] of sim.blocks) assert.equal(sim.sideOf(id), id[0] === 'b' ? 'build' : 'leave', id + ' left its pan: ' + said);
  }
});
test('the words and the physics use the same three weights', () => {
  HEFTS.forEach((h) => assert.equal(L.HEFTS[h].mass, MASS[h]));
});

// A hand that carries a block at a steady pace, as a pointer does.
function carry(sim, id, to, steps = 45) {
  const p = sim.blocks.get(id).p1, from = { x: p.x, y: p.y };
  assert.ok(sim.grab(id, from.x, from.y));
  let behind = 0;
  for (let i = 1; i <= steps; i += 1) {
    const x = from.x + (to.x - from.x) * i / steps, y = from.y + (to.y - from.y) * i / steps;
    sim.moveTo(x, y); sim.step();
    const q = sim.blocks.get(id).p1; behind = Math.max(behind, Math.hypot(x - q.x, y - q.y));
  }
  for (let i = 0; i < 50; i += 1) sim.step();
  sim.release(); sim.settle();
  return behind;
}
test('a reason carried by hand lands on the pan it was let go over, straight up through it', () => {
  for (const [side, s] of [['build', -1], ['leave', 1]]) {
    for (const h of HEFTS) {
      const sim = createSim(planck); sim.add('a', h, null); sim.settle();
      assert.equal(sim.sideOf('a'), null, 'a new reason waits off the scale');
      carry(sim, 'a', { x: s * PAN.x, y: 6 });
      assert.equal(sim.sideOf('a'), side, h); assert.equal(leans(sim), side, h);
      carry(sim, 'a', { x: s * 3, y: 0.6 });
      assert.equal(sim.sideOf('a'), null, h + ' came back off'); assert.equal(leans(sim), 'level', h);
    }
  }
});
test('a hand quicker than the block still puts it where it let go; a flick past the scale does not', () => {
  for (const h of HEFTS) {
    const sim = createSim(planck); sim.add('a', h, null); sim.settle();
    const p = sim.blocks.get('a').p1; sim.grab('a', p.x, p.y); sim.moveTo(PAN.x, 5.6); sim.letGo(); sim.settle();
    assert.equal(sim.held, null); assert.equal(sim.sideOf('a'), 'leave', h);
    const q = sim.blocks.get('a').p1; sim.grab('a', q.x, q.y); sim.moveTo(0, 0.6); sim.letGo(); sim.settle();
    assert.equal(sim.held, null, h + ' was let go at once');
  }
});
test('heft is felt: the same move leaves a heavier block further behind the hand', () => {
  const lag = HEFTS.map((h) => { const sim = createSim(planck); sim.add('a', h, null); sim.settle(); return carry(sim, 'a', { x: -PAN.x, y: 6 }); });
  assert.ok(lag[1] > lag[0] * 1.25 && lag[2] > lag[1] * 1.25, 'behind by ' + lag.map((x) => x.toFixed(2)));
});
test('a finger a little off a thin block still takes it, and a mouse does not', () => {
  const sim = createSim(planck); sim.add('a', 'light', null); sim.settle();
  const p = sim.blocks.get('a').p1;
  assert.equal(sim.pick(p.x, p.y + 0.7), null); assert.equal(sim.pick(p.x, p.y + 0.7, 0.8), 'a');
  assert.equal(sim.pick(p.x, p.y + 0.9, 0.8), null);
});
test('a block thrown hard stays in the scene, and words end the right way up', () => {
  for (const x of [-40, 40]) {
    const sim = createSim(planck); sim.add('a', 'light', null); sim.settle();
    const p = sim.blocks.get('a').p1; sim.grab('a', p.x + 1, p.y);
    for (let i = 0; i < 8; i += 1) { sim.moveTo(x, 9); sim.step(); }
    sim.release(); sim.settle();
    const q = sim.blocks.get('a').p1;
    assert.ok(Math.abs(q.x) < sim.half && q.y > 0 && q.y < 9, JSON.stringify(q));
    assert.ok(Math.abs(Math.sin(q.a)) < 0.1 && Math.cos(q.a) > 0.9, 'upright, at ' + q.a);
  }
});
test('a pile waiting under a pan never holds it up', () => {
  const sim = createSim(planck);
  for (let i = 0; i < 5; i += 1) { sim.add('w' + i, 'heavy', null); sim.settle(); }
  sim.add('a', 'light', 'build'); sim.settle();
  assert.equal(leans(sim), 'build');
});
test('landing makes one sound, louder for a longer fall, and resting makes none', () => {
  const heard = []; const sim = createSim(planck, { onHit: (h, f) => heard.push([h, f]) });
  sim.add('a', 'heavy', 'build'); sim.settle();
  assert.ok(heard.length >= 1 && heard.length <= 3, 'heard ' + heard.length);
  const soft = Math.max(...heard.map((x) => x[1])); heard.length = 0;
  for (let i = 0; i < 120; i += 1) sim.step();
  assert.equal(heard.length, 0);
  sim.grab('a', -PAN.x, 4.4); for (let i = 0; i < 90; i += 1) { sim.moveTo(-PAN.x, 11); sim.step(); }
  sim.release(); sim.settle();
  assert.ok(Math.max(...heard.map((x) => x[1])) > soft * 1.3, 'a long fall is louder');
});

test('a person leaves with their own words, and no number or verdict', () => {
  const s = L.blank(); s.feature = 'Watch a film together';
  const a = L.add(s, 'Two people  asked for it'), b = L.add(s, 'Everyone can already call');
  a.side = 'build'; a.heft = 'heavy'; b.side = 'leave'; s.tips = 'It is only the asking.';
  assert.equal(L.asText(s), 'The feature: Watch a film together\n\nBuild it\n- Two people asked for it (heavy)\n\nLeave it out\n- Everyone can already call (medium)\n\nThe scale leans toward Build it.\nWhat tips it: It is only the asking.');
  assert.ok(!/\d|should|score/i.test(L.leanWords(s)));
});
test('a reason is refused in the field’s own terms', () => {
  const s = L.blank();
  assert.equal(L.refuse(s, '  '), 'Enter a reason');
  assert.match(L.refuse(s, 'x'.repeat(41)), /40 characters or fewer/);
  for (let i = 0; i < 6; i += 1) assert.ok(L.add(s, 'reason ' + i));
  assert.match(L.refuse(s, 'one more'), /Six reasons at most/); assert.equal(L.add(s, 'one more'), null);
});
test('what the browser kept comes back, and anything else is ignored', () => {
  const s = L.blank(); L.add(s, 'One').side = 'leave';
  assert.deepEqual(L.restore(JSON.stringify(s)).reasons, s.reasons);
  assert.equal(L.restore('{'), null); assert.equal(L.restore(null), null);
  assert.deepEqual(L.restore('{"reasons":[{"words":"x","heft":"constructor","side":"toString"},{"words":"y","heft":"light","side":"toString"}]}').reasons, [{ id: 'r1', words: 'y', heft: 'light', side: null }]);
});

const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
test('the practice page is unlisted, sends nothing, and no session uses it', () => {
  assert.match(read('practice/weigh/index.html'), /<meta name="robots" content="noindex, nofollow">/);
  assert.ok(!read('sitemap.xml').includes('/practice/'));
  ['weigh.js', 'weigh-lib.js', 'weigh-scene.js', 'weigh-sound.js', 'weigh-sim.js'].forEach((f) => assert.ok(!/\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|supabase/i.test(read('assets/' + f)), f));
  // Every other page and script on the site, so a link made in code is found too.
  const files = readdirSync(new URL('../../', import.meta.url), { recursive: true }).filter((f) => /\.(html|js|xml|json|webmanifest)$/.test(f) && !/node_modules|^assets\/(vendor\/|weigh|\.stamps)|^practice\/|^tools\/|^\.git/.test(f));
  assert.ok(files.length > 100, 'looked through ' + files.length);
  assert.deepEqual(files.filter((f) => /practice\/weigh|assets\/weigh/.test(read(f))), []);
});
