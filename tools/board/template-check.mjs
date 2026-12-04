// Board templates on the real /board/ page (ADDON-DESIGN.md, "Board
// templates"): each one laid on an empty board from its part's setting (&p=),
// on Meet's stage beside a tile (765 by 430), locked, saved once for
// everyone, with notes landing on top; a board that already has anything on
// it keeps it; a breakout part's template reaches each room's own board. Same
// stand-in as sync-check.mjs.
//
//   cd tools/board && npm ci && node template-check.mjs [screenshot folder]
import { hub, check, until, open, shots, browser, server, results, pages, live } from './stand-in.mjs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

const STAGE = { width: 765, height: 430 };
const snap = async (p, n) => { if (shots) await p.screenshot({ path: join(shots, n + '.png') }); };
const els = (p) => p.evaluate(() => window.__board.api.getSceneElements().map((e) => ({ id: e.id, type: e.type, locked: e.locked, text: e.text, x: e.x, y: e.y, w: e.width, h: e.height, data: e.customData })));
const saved = (s, g = null) => (hub.boards.find((b) => b.session_id === s.id && (b.group_id || null) === g) || { scene: { elements: [] } }).scene.elements;
// A fresh session for each case, so each starts with an empty board.
let week = 10;
function session() { const s = { id: randomUUID(), cohort_id: hub.cohort.id, number: ++week, starts_at: new Date(Date.now() + week * 86400000).toISOString(), title: 'Week ' + week }; hub.sessions.push(s); return s; }
function part(s, kind, config) { const sc = { id: randomUUID(), cohort_id: hub.cohort.id, session_id: s.id, kind, title: 'A part', config }; hub.scenes.push(sc); return sc; }
const errors = [];
const close = async (p) => { errors.push(...pages.get(p).errors); pages.delete(p); await p.context().close(); };

const CASES = [
  ['columns', { board: { shape: 'columns', labels: ['Human shaped', 'Computer shaped'], prompt: 'Where does each idea belong?' } }, 5],
  ['timeline', { board: { shape: 'timeline', marks: 6, labels: ['Monday', 'Friday'], prompt: 'When did the bug first show up?' } }, 10],
  ['map', { board: { shape: 'map', labels: ['Slow', 'Fast', 'Easy', 'Hard'], prompt: 'Place each idea' } }, 7],
  ['parts', { board: { shape: 'parts', labels: ['Your plans from last week', 'Try each app', 'Write your next round', 'Your questions'], prompt: 'This week' } }, 9]
];
for (const [name, config, count] of CASES) {
  for (const theme of ['light', 'dark']) {
    const s = session(), sc = part(s, 'design', config);
    const p = await open('ben', `?c=stand-in&s=week-${s.number}&view=stage&p=${sc.id}&${theme}`, STAGE);
    await until(() => live(p), 20000);
    await until(async () => saved(s).length >= count, 9000);
    await p.waitForTimeout(900);
    const e = await els(p);
    const laid = e.filter((x) => x.id.startsWith('tpl-' + name + '-'));
    if (theme === 'light') {
      check(name + ': the template is laid on the empty board', laid.length === count || (console.log(name, laid.length, e.map((x) => x.id)), false));
      check(name + ': every element of it is locked', laid.every((x) => x.locked));
      check(name + ': the prompt is its heading', laid.some((x) => x.type === 'text' && x.text.replace(/\n/g, ' ') === config.board.prompt));
      check(name + ': it is saved for everyone', saved(s).filter((x) => x.id.startsWith('tpl-')).length === count);
      check(name + ': the whole template is in view on the stage', await p.evaluate(() => {
        const st = window.__board.api.getAppState(), c = document.querySelector('[data-canvas]').getBoundingClientRect(), z = st.zoom.value;
        return window.__board.api.getSceneElements().filter((x) => x.id.startsWith('tpl-')).every((x) => { const l = (x.x + st.scrollX) * z, t = (x.y + st.scrollY) * z; return l >= -2 && t >= -2 && l + x.width * z <= c.width + 2 && t + x.height * z <= c.height + 2; });
      }));
    }
    await snap(p, 'stage-' + name + '-' + theme);
    await close(p);
  }
}

// A note goes on top of a template, never under or into it.
{
  const s = session(), sc = part(s, 'design', CASES[0][1]);
  const p = await open('bea', `?c=stand-in&s=week-${s.number}&view=stage&p=${sc.id}&light`, STAGE);
  await until(() => live(p), 20000);
  await until(async () => saved(s).length >= 5, 9000);
  await p.fill('[data-notes] input', 'Learners try it themselves'); await p.press('[data-notes] input', 'Enter'); await p.waitForTimeout(600);
  const e = await els(p), note = e.find((x) => x.type === 'rectangle' && x.data && x.data.note), col = e.find((x) => x.id === 'tpl-columns-1');
  check('a learner who opens the empty board lays it too, and a note starts in the first column', !!note && !!col && note.x >= col.x && note.x + note.w <= col.x + col.w && note.y >= col.y && note.y + note.h <= col.y + col.h);
  check('the note is not locked, and the columns stay where they were', note && !note.locked && col.x === 0);
  await snap(p, 'stage-columns-note');
  await close(p);
}

// A board with anything on it is never drawn over, not even an erased stroke.
for (const [label, existing] of [['a drawing', { isDeleted: false }], ['only an erased stroke', { isDeleted: true }]]) {
  const s = session(), sc = part(s, 'design', CASES[1][1]);
  hub.boards.push({ id: randomUUID(), cohort_id: hub.cohort.id, session_id: s.id, group_id: null, generation: 0, locked: false, scene: { elements: [{ id: 'mine', type: 'rectangle', x: 10, y: 10, width: 80, height: 60, angle: 0, strokeColor: '#1e1e1e', backgroundColor: 'transparent', fillStyle: 'solid', strokeWidth: 2, strokeStyle: 'solid', roughness: 1, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: 1, version: 3, versionNonce: 5, boundElements: null, updated: Date.now(), link: null, locked: false, index: 'a0', ...existing }] } });
  const p = await open('ben', `?c=stand-in&s=week-${s.number}&view=stage&p=${sc.id}&light`, STAGE);
  await until(() => live(p), 20000); await p.waitForTimeout(1500);
  const e = await els(p);
  check('a board with ' + label + ' keeps it, and no template is laid', !e.some((x) => x.id.startsWith('tpl-')) && !saved(s).some((x) => x.id.startsWith('tpl-')));
  await close(p);
}

// Two people opening the same empty board at once make one copy.
{
  const s = session(), sc = part(s, 'design', CASES[3][1]);
  const q = `?c=stand-in&s=week-${s.number}&view=stage&p=${sc.id}&light`;
  const [a, b] = await Promise.all([open('ben', q, STAGE), open('bea', q, STAGE)]);
  await until(async () => await live(a) && await live(b), 20000); await a.waitForTimeout(2500);
  const ids = (await els(a)).map((x) => x.id).filter((x) => x.startsWith('tpl-'));
  check('two people opening it at once make one copy', ids.length === 9 && new Set(ids).size === 9 && JSON.stringify((await els(b)).map((x) => x.id).filter((x) => x.startsWith('tpl-')).sort()) === JSON.stringify([...ids].sort()));
  await close(a); await close(b);
}

// A breakout part's template reaches a room's own board, headed by what the rooms are for.
{
  const s = session(), sc = part(s, 'rooms', { prompt: 'Agree on one change', board: { shape: 'columns', labels: ['Keep', 'Change'] } });
  const g = hub.groups[0].id;
  const p = await open('ben', `?c=stand-in&s=week-${s.number}&g=${g}&view=stage&p=${sc.id}&light`, STAGE);
  await until(() => live(p), 20000);
  await until(async () => saved(s, g).length >= 5, 9000);
  const e = await els(p);
  check('a room’s own board starts from the breakout part’s template', e.filter((x) => x.id.startsWith('tpl-columns-')).length === 5 && e.some((x) => x.text === 'Agree on one change'));
  check('the session’s own board is untouched', saved(s).length === 0);
  await snap(p, 'stage-room-columns');
  await close(p);
}

// A part from another session lays nothing.
{
  const s = session(), other = session(), sc = part(other, 'design', CASES[0][1]);
  const p = await open('ben', `?c=stand-in&s=week-${s.number}&view=stage&p=${sc.id}&light`, STAGE);
  await until(() => live(p), 20000); await p.waitForTimeout(1500);
  check('a part from another session lays nothing', !(await els(p)).length);
  await close(p);
}

// Fitting the stage (rule 6), as a real call found it on December 4, 2026: a
// stage opened small (Meet's panel beside it) and then made larger, a stage
// opened by someone after the template was laid, and one opened before it was,
// all end with the template and its notes whole and readable, never left at 20
// percent in a corner.
const zoomOf = (p) => p.evaluate(() => window.__board.api.getAppState().zoom.value);
const whole = (p) => p.evaluate(() => {
  const st = window.__board.api.getAppState(), c = document.querySelector('[data-canvas]').getBoundingClientRect(), z = st.zoom.value;
  return window.__board.api.getSceneElements().filter((x) => !x.isDeleted && !(x.customData && x.customData.vote)).every((x) => { const l = (x.x + st.scrollX) * z, t = (x.y + st.scrollY) * z; return l >= -2 && t >= -2 && l + x.width * z <= c.width + 2 && t + x.height * z <= c.height + 2; });
});
for (const [label, size] of [['885 by 500', { width: 885, height: 500 }], ['765 by 430', STAGE]]) {
  const s = session(), sc = part(s, 'design', CASES[0][1]);
  const q = `?c=stand-in&s=week-${s.number}&view=stage&p=${sc.id}&dark`;
  const a = await open('ben', q, { width: 500, height: 250 });
  await until(() => live(a), 20000);
  await until(async () => saved(s).length >= 5, 9000);
  await a.waitForTimeout(600);
  await a.setViewportSize(size); await a.waitForTimeout(900);
  const z = await zoomOf(a);
  check('a stage opened small then made ' + label + ' fits the template again (zoom ' + z.toFixed(2) + ')', z >= 0.59 && await whole(a));
  await snap(a, 'fit-resized-' + size.width);
  // Someone who opens it after it was laid, and adds a note.
  const b = await open('bea', q, size);
  await until(() => live(b), 20000); await b.waitForTimeout(900);
  await b.fill('[data-notes] input', 'Search'); await b.press('[data-notes] input', 'Enter'); await b.waitForTimeout(900);
  const zb = await zoomOf(b);
  check('a learner who opens the laid board at ' + label + ' sees it fit, with the note (zoom ' + zb.toFixed(2) + ')', zb >= 0.59 && await whole(b));
  await snap(b, 'fit-learner-' + size.width);
  // Rule 8: zoomed out to 20 percent, the note is only its card, never "b." beside Vote.
  const row = () => b.evaluate(() => { const c = document.querySelector('.board-card'); return c && getComputedStyle(c).visibility; });
  const seen = await row();
  await b.evaluate(() => { const api = window.__board.api; api.updateScene({ appState: { zoom: { value: 0.2 } } }); });
  await b.waitForTimeout(300);
  check('at ' + label + ' the note shows its writer and Vote at the fitted zoom, and neither at 20 percent', seen === 'visible' && await row() === 'hidden');
  await snap(b, 'note-20pct-' + size.width);
  await close(a); await close(b);
}
// Someone already on an empty board when the template arrives from another.
{
  const s = session(), sc = part(s, 'design', CASES[0][1]);
  const b = await open('bea', `?c=stand-in&s=week-${s.number}&view=stage&dark`, { width: 885, height: 500 });
  await until(() => live(b), 20000); await b.waitForTimeout(600);
  const a = await open('ben', `?c=stand-in&s=week-${s.number}&view=stage&p=${sc.id}&dark`, STAGE);
  await until(() => live(a), 20000);
  await until(async () => (await els(b)).filter((x) => x.id.startsWith('tpl-')).length >= 5, 9000);
  await b.waitForTimeout(900);
  const zb = await zoomOf(b);
  check('a stage already open when the template arrives fits it (zoom ' + zb.toFixed(2) + ')', zb >= 0.59 && await whole(b));
  await snap(b, 'fit-arrived-885');
  await close(a); await close(b);
}
// A room's own board on its stage (Put our board on the stage).
{
  const s = session(), sc = part(s, 'rooms', { prompt: 'Agree on one change', board: { shape: 'columns', labels: ['Keep', 'Change'] } });
  const g = hub.groups[0].id;
  // The launching leader's panel made the room's board; a learner in the room opens it.
  hub.boards.push({ id: randomUUID(), cohort_id: hub.cohort.id, session_id: s.id, group_id: g, generation: 0, locked: false, scene: { elements: [] } });
  const p = await open('bea', `?c=stand-in&s=week-${s.number}&g=${g}&view=stage&p=${sc.id}&dark`, { width: 500, height: 250 });
  await until(() => live(p), 20000);
  await until(async () => saved(s, g).length >= 5, 9000);
  await p.waitForTimeout(600);
  await p.setViewportSize(STAGE); await p.waitForTimeout(900);
  const e = await els(p), z = await zoomOf(p);
  check('a room’s board on its stage, opened small, fits 765 by 430 (zoom ' + z.toFixed(2) + ')', e.some((x) => x.id.startsWith('tpl-')) && z >= 0.59 && await whole(p));
  await snap(p, 'fit-room-765');
  await close(p);
}

check('no page threw an error', !errors.length || (console.log(errors), false));
await browser.close(); server.close();
const failed = results.filter((r) => !r[1]);
console.log(`\n${results.length - failed.length} of ${results.length} passed`);
process.exit(failed.length ? 1 : 0);
