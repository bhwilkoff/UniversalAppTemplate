// A cohort session's scene and a Drive session's part are two shapes of one
// thing (SESSION-DESIGN.md, Every kind of part; Ben, December 14, 2026: "there
// should be no fewer parts that you have access to or a worse experience for
// building the sessions if you are using the sessions from your cohort or from
// drive"). This file maps one to the other, so every kind /plan/ makes can be
// kept in a cohort session (migration 20261221010000) and every scene can be
// read as the part the add-on, the Zoom app, and a Live presentation run
// (SessionPlan.messages). Pure; tested in tools/test/scene-part.test.mjs.
//
//   ScenePart.sceneOf(part)        -> { scene, workbook } the row to keep: { kind, title,
//                                     minutes, body, slides, config }; workbook is
//                                     { title, blocks } for a Workbook part, else null
//   ScenePart.partOf(scene, books) -> the part (a Drive part, with mins) a scene stands for
//   ScenePart.KIND_OF              -> a Drive part's kind to its scene's kind
//   ScenePart.NEW                  -> the scene kinds a cohort session gained
//   ScenePart.MINS                 -> a new part's minutes, by Drive kind
//
// What a cohort session does not keep: the elements drawn on a Draw together
// board ahead of time (the session's board is its own live board), a part's
// Open during, a quiz's right answers, and the older In groups links.
(function (root) {
  var P = root.SessionPlan || (typeof require === 'function' ? require('./session-plan.js') : null);
  var KIND_OF = { talk: 'talk', question: 'question', vote: 'vote', draw: 'design', site: 'site', model: 'model', card: 'card', clock: 'clock', workbook: 'workbook', video: 'video', groups: 'rooms' };
  var NEW = ['vote', 'site', 'model', 'card', 'clock', 'workbook'];
  var MINS = { talk: 5, question: 4, vote: 8, draw: 10, site: 5, model: 10, card: 5, clock: 5, workbook: 10, video: 5, groups: 10 };

  function minutesOf(p) {
    var m = Math.round(Number(p.kind === 'clock' || p.kind === 'groups' ? p.minutes : p.mins));
    return m >= 1 ? Math.min(m, 240) : MINS[p.kind] || 5;
  }
  function str(v, n) { return String(v == null ? '' : v).trim().slice(0, n); }

  function sceneOf(part) {
    var p = part || {}, k = KIND_OF[p.kind];
    if (!k) return null;
    var scene = { kind: k, title: str(p.title, 120) || (p.kind === 'clock' ? 'Timer' : 'Part'), minutes: minutesOf(p), body: null, slides: null, config: {} }, c = scene.config, workbook = null;
    if (p.kind === 'talk') scene.slides = p.slides || '';
    else if (p.kind === 'question') {
      var ask = p.ask || 'short', choices = (p.choices || []).slice();
      c.prompt = str(p.prompt, 500); c.kind = ask;
      if (ask === 'choice' || ask === 'multi' || ask === 'rank') c.options = choices;
      else if (ask === 'scale') { c.points = Number(p.points) || 5; if (p.ends && (p.ends[0] || p.ends[1])) c.options = [p.ends[0] || '', p.ends[1] || '']; }
      else if (ask === 'dot') c.points = Number(p.dots) || 1;
      else if (ask === 'mark') c.points = Number(p.marks) || 1;
      else if (ask === 'sort') { c.options = (p.piles || []).concat(choices); c.points = (p.piles || []).length; }
      else if (ask === 'spend') { c.options = choices; c.points = p.stones || 5; }
      else if (ask === 'tie') c.options = choices;
      else if (ask === 'weigh') { c.options = (p.sides || []).slice(0, 2).concat(choices); c.points = 2; }
      if (p.seeAfter === true && ask !== 'short') c.see_after = true;
    }
    else if (p.kind === 'vote') c.prompt = str(p.prompt, 500);
    else if (p.kind === 'draw') { if (p.board) c.board = p.board; }
    else if (p.kind === 'site') { if (p.url) c.show = { url: p.url, name: scene.title }; }
    else if (p.kind === 'model') { if (p.url) c.show = { url: p.url, name: scene.title }; c.use = p.use || (p.together === true ? 'together' : 'own'); }
    else if (p.kind === 'card') scene.body = str(p.body, 2000) || null;
    else if (p.kind === 'clock') scene.minutes = minutesOf(p);
    else if (p.kind === 'workbook') workbook = { title: scene.title, blocks: Array.isArray(p.blocks) ? p.blocks : [] };
    else if (p.kind === 'video') c.video = p.url;
    else if (p.kind === 'groups') {
      if (p.prompt) c.prompt = str(p.prompt, 500);
      if (p.rooms) c.groups = p.rooms;
      if (p.board) c.board = p.board;
    }
    return { scene: scene, workbook: workbook };
  }

  // The part a scene stands for, as the plan page edits one (with its minutes
  // as mins); its deck, if it has one, is a Slides part of its own in
  // SessionPlan.fromScenes, so a scene that is not Slides leaves it out here.
  function partOf(scene, workbooks) {
    var s = Object.assign({}, scene, { slides: scene.kind === 'talk' ? scene.slides : null });
    var parts = P.fromScenes([s], null, workbooks || []);
    var part = parts[0] || null;
    if (!part) return null;
    if (part.kind !== 'clock' && part.kind !== 'groups') part.mins = scene.minutes;
    return part;
  }

  var api = { KIND_OF: KIND_OF, NEW: NEW, MINS: MINS, sceneOf: sceneOf, partOf: partOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ScenePart = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
