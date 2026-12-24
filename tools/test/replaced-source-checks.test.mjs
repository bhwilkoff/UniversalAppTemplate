// Behavior tests that took the place of source-text tests (TESTING.md in the
// template: a test counts when it has been seen to fail). Page scripts that
// need a signed-in hub run as the one piece under test, cut from the file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { openRoomHost } from './fixtures/open-room-harness.mjs';
import { roomsWorker } from './fixtures/rooms-worker-harness.mjs';

const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const NAMED = { 'hs-room-name': 'Test learner' };
const tick = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
function cut(src, from, to) {
  const a = src.indexOf(from), b = src.indexOf(to, a);
  assert.ok(a >= 0 && b > a, 'found ' + from);
  return src.slice(a, b);
}

// MEASURES (feature): a room address typed without its "?" still reaches the room
// IF RED (2): hold the merge; a typed address would show Page not found
// SEEN RED: 404.html: `location.replace('/room/?' + rm[1].toLowerCase())` -> `void 0`
test('404 forwards /room/<code> to the room', () => {
  const script = read('404.html').match(/<script>([\s\S]*?)<\/script>/)[1];
  const visit = (pathname) => {
    const went = [];
    new Function('location', 'document', 'localStorage', script)(
      { pathname, search: '', replace: (u) => went.push(u) },
      { documentElement: { setAttribute() {} } }, { getItem: () => null });
    return went;
  };
  assert.deepEqual(visit('/room/RAQ-FPVU-JNS/'), ['/room/?raq-fpvu-jns']);
  assert.deepEqual(visit('/room/not-a-code'), []);
  assert.deepEqual(visit('/room/'), []);
});

async function removal(dbError) {
  const calls = [];
  const fn = cut(read('assets/teach-cohort.js'), '  function removeButton(p, people) {', '  // A row\'s role tags');
  let step;
  const node = () => ({ setAttribute() {}, appendChild() {} });
  const env = {
    window: { UI: { problem: (e) => e.message } },
    personName: () => 'Bea', el: node, say() {}, drawRoster() {}, current: { id: 'c1', title: 'T', github_repo: 'o/r' },
    U: { button: node, confirmStep: (b, o) => { step = o; }, say() {} },
    db: {
      rpc: (name) => { calls.push('database ' + name); return Promise.resolve({ error: dbError }); },
      functions: { invoke: (name, o) => { calls.push(name + ' ' + o.body.action); return Promise.resolve({}); } }
    }
  };
  new Function(...Object.keys(env), fn + '\nreturn removeButton;')(...Object.values(env))({ user_id: 'u1' }, []);
  step.run();
  await tick();
  return calls;
}
// MEASURES (feature): removing a learner takes their GitHub access away only after the database removed them
// IF RED (3): stop the release; a person could lose access while still enrolled, or keep it
// SEEN RED: assets/teach-cohort.js: `if (r.error) { rm.disabled = false;` -> `if (false) { rm.disabled = false;`
test('Remove asks the database first, and GitHub only when it agreed', async () => {
  assert.deepEqual(await removal(null), ['database remove_member', 'cohort-access remove']);
  assert.deepEqual(await removal({ message: 'no' }), ['database remove_member']);
});

// MEASURES (feature): a message from Write to everyone can be seen, not written into a hidden line
// IF RED (2): hold the merge; a leader would see nothing after sending
// SEEN RED: assets/teach-cohort.js: `n.hidden = !text` -> `n.hidden = true`
test('a leader\'s status line shows when it has words and hides when it has none', () => {
  const line = { textContent: '', hidden: true, hasAttribute: () => true };
  const say = new Function('$', cut(read('assets/teach-cohort.js'), '  function say(sel, text)', '  function whenText') + 'return say;')(() => line);
  say('[data-detail-message]', 'Sent.');
  assert.deepEqual([line.textContent, line.hidden], ['Sent.', false]);
  say('[data-detail-message]', '');
  assert.equal(line.hidden, true);
});

// MEASURES (feature): a new member goes to the cohort's open time poll, and to the cohort when there is none
// IF RED (2): hold the merge; the member would miss the one choice they came to make
// SEEN RED: assets/hub.js: `poll ? '/times/#' + poll.token :` -> `false ? '' :`
test('joining by link lands on the open poll, or on the cohort', async () => {
  const body = cut(read('assets/hub.js'), '          access.then(function () {', '        });\n      });\n      actions.appendChild(join);');
  const land = async (items) => {
    const went = [];
    new Function('access', 'db', 'j', 'location', body)(Promise.resolve(), { rpc: () => Promise.resolve({ data: items }) },
      { data: { slug: 'no silos' } }, { assign: (u) => went.push(u) });
    await tick();
    return went[0];
  };
  const token = 'a'.repeat(32);
  assert.equal(await land([{ kind: 'poll', slug: 'no silos', token }]), '/times/#' + token);
  assert.equal(await land([{ kind: 'poll', slug: 'other', token }]), '/cohort/?c=no%20silos');
});


// MEASURES (feature): a dot question says Press on a call's panel, where there is a mouse
// IF RED (2): fix before merging; Meet learners would be told to tap
// SEEN RED: assets/open-room.js: `' : 'Press') + (most > 1` -> `' : 'Tap') + (most > 1`
test('a call\'s panel says Press for a dot, never Tap', async () => {
  const h = openRoomHost({ guest: true, storage: NAMED });
  await h.advance(100);
  h.relay.lead({ t: 'start', title: 'Demo' });
  h.relay.lead({ t: 'ask', kind: 'dot', prompt: 'Where?', points: 1 });
  await h.advance(100);
  assert.match(h.text(), /Press the slide/);
  assert.doesNotMatch(h.text(), /Tap the slide/);
});

// MEASURES (feature): when the leader asks for photos, an attendee's phone offers the rear camera and says who sees it
// IF RED (2): hold the merge; nobody in the room could send a photo
// SEEN RED: assets/open-room.js: `if (room.photos && room.photos.open) { photoCard(pane); return; }` -> ``
test('asking for photos puts a camera button on an attendee\'s phone', async () => {
  const h = openRoomHost({ guest: true, inRoom: true, inperson: true, storage: NAMED });
  await h.advance(100);
  h.relay.lead({ t: 'start', title: 'Demo', inperson: true });
  await h.advance(100);
  assert.equal(h.root.querySelector('input[type="file"]'), null);
  h.relay.lead({ t: 'photos', prompt: 'Your sketch' });
  await h.advance(100);
  const input = h.root.querySelectorAll('input').find((i) => i.type === 'file' || i.getAttribute('type') === 'file');
  assert.ok(input, 'a file field');
  assert.equal(input.getAttribute('capture'), 'environment');
  assert.match(h.text(), /Only the leader sees your photo\./);
});

async function live(inperson) {
  const h = openRoomHost({ inperson });
  await h.advance(100);
  h.relay.sockets[0].send(JSON.stringify({ t: 'start', title: 'Demo' }));
  await h.advance(100);
  return h;
}
const askOne = async (h) => {
  h.relay.sockets[0].send(JSON.stringify({ t: 'ask', kind: 'choice', prompt: 'Which?', choices: ['A', 'B'] }));
  await h.advance(100);
  h.relay.sockets[0].send(JSON.stringify({ t: 'close' }));
  await h.advance(1500);
};

// MEASURES (feature): a leader in a room can start Turn to your neighbor and table groups before any question
// IF RED (2): hold the merge; a leader could not open with a conversation
// SEEN RED: assets/open-room.js: `card('users', 'Turn to your neighbor', function (c) {` -> `if (false) card('users', 'Turn to your neighbor', function (c) {`
test('a leader in a room has Turn to your neighbor and table groups before asking anything', async () => {
  const h = await live(true);
  assert.match(h.text(), /Turn to your neighbor/);
  assert.match(h.text(), /Table groups/);
  const call = await live(false);
  assert.doesNotMatch(call.text(), /Turn to your neighbor/, 'a call has no neighbors');
});

// MEASURES (feature): Ask again is offered after a question only in a room in person
// IF RED (2): hold the merge; a leader in a room loses the second round, or a call gains one it cannot use
// SEEN RED: assets/part-card-lib.js: `if (!st.open && st.again) out.push` -> `if (false) out.push`
test('Ask again follows a closed question in a room, never on a call', async () => {
  const again = (h) => h.buttons().filter((b) => b.textContent.trim() === 'Ask again').length;
  const room = await live(true);
  await askOne(room);
  assert.ok(again(room) > 0, room.buttons().map((b) => b.textContent.trim()).join(' | '));
  const call = await live(false);
  await askOne(call);
  assert.equal(again(call), 0);
});

// SOURCE RULE: privacy and Google review: a script asks Google only for the scopes listed here.
// MEASURES (function): no script under assets asks Google for a wider scope
// IF RED (3): stop the release; Google would pull the app's verification
// SEEN RED: assets/leader-calendar.js: `auth/calendar.events.owned` -> `auth/calendar`
test('no script names a Google scope outside the list', () => {
  const dir = new URL('../../assets/', import.meta.url);
  const scopes = readdirSync(dir).filter((f) => f.endsWith('.js'))
    .flatMap((f) => read('assets/' + f).match(/https:\/\/www\.googleapis\.com\/auth\/[\w.]+/g) || []);
  const listed = /\/auth\/(drive\.file|drive\.install|meetings\.space\.created|calendar\.events\.owned|calendar\.freebusy|userinfo\.email|userinfo\.profile)$/;
  assert.ok(scopes.length > 5);
  assert.deepEqual(scopes.filter((x) => !listed.test(x)), []);
});

// SOURCE RULE: privacy: these libraries handle photos, drawings, and names, and no runtime check can show they never send them.
// MEASURES (function): the photo, group board, and pick list libraries reach no network and look nobody up
// IF RED (3): stop the release; a learner's work or name could leave the phone
// SEEN RED: assets/pick-list.js: `function libs() { L = root.LiveLib;` -> `var user_id; function libs() { L = root.LiveLib;`
test('the photo, board, and pick libraries send nothing and look nobody up', () => {
  for (const f of ['photo-lib.js', 'group-board-lib.js']) assert.doesNotMatch(read('assets/' + f), /fetch\(|XMLHttpRequest|WebSocket|localStorage/, f);
  assert.doesNotMatch(read('assets/pick-list.js'), /user_id|display_name/);
  assert.doesNotMatch(read('assets/meet-attendance-lib.js').replace(/\/\/.*$/gm, ''), /talk ?time/i);
});

// SOURCE RULE: security: no database runs in CI, and these guards keep agents out and hold the promise made to respondents.
// MEASURES (function): only a person who leads can reopen a survey, and answers show no sooner than respondents were told
// IF RED (3): stop the release; confidential answers could show early
// SEEN RED: supabase/migrations/20261225010000_survey_when_leaders_see_answers.sql: `n >= v.reveal_after` -> `n >= 1`
test('the survey migrations keep their guards', () => {
  const reopen = read('supabase/migrations/20261224010000_reopen_a_survey.sql');
  assert.match(reopen, /private\.teaches\(v\.cohort_id\) or not private\.not_an_agent\(\)/);
  assert.doesNotMatch(reopen, /update public\.surveys set[^;]*questions/);
  const reveal = read('supabase/migrations/20261225010000_survey_when_leaders_see_answers.sql');
  assert.match(reveal, /reveal_after int not null default 3 check \(reveal_after in \(1, 3\)\)/);
  assert.match(reveal, /set before a survey is sent/);
  assert.match(reveal, /n >= v\.reveal_after/);
});

// SOURCE RULE: brand: Google's Meet mark ships byte for byte as Google serves it.
// MEASURES (feature): the Meet button shows the official mark, unmodified, between 24 and 28 pixels
// IF RED (2): fix before merging; Marketplace review refuses a redrawn mark
// SEEN RED: plan/index.html: `src="/assets/brand/google-meet.svg"` -> `src="/assets/brand/other.svg"`
test('the Meet button holds the official mark', async () => {
  const { createHash } = await import('node:crypto');
  const button = read('plan/index.html').match(/<button[^>]*data-plan-run popovertarget[^>]*>(.*?)<\/button>/)[1];
  const img = button.match(/<img[^>]*src="\/assets\/brand\/google-meet\.svg"[^>]*>/);
  assert.ok(img);
  const size = [+img[0].match(/width="(\d+)"/)[1], +img[0].match(/height="(\d+)"/)[1]];
  assert.ok(size.every((n) => n >= 24 && n <= 28), String(size));
  const bytes = readFileSync(new URL('../../assets/brand/google-meet.svg', import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), 'ae2e86aa009fd7e1952082bff7d4fa9eca8f45ff46d0298800d53c5d6bdcb3b4');
});

// MEASURES (copy): a survey respondent is told when leaders see answers, as that survey was sent
// IF RED (3): stop the release; a confidentiality promise would be wrong
// SEEN RED: assets/survey.js: `survey.reveal_after === 1 ? 'unnamedNow' : 'unnamed'` -> `'unnamed'`
// EXPECTS: DECISIONS.md "confidential"
test('the survey says who sees answers, by when they show and whether a leader may ask', () => {
  const told = (reveal_after, follow) => {
    let said;
    const env = {
      root: { querySelector: () => ({ replaceChildren: (x) => { said = x; } }) },
      form: { querySelector: () => ({ value: follow }) }, U: { visibility: (k) => k }, survey: { reveal_after }
    };
    new Function(...Object.keys(env), cut(read('assets/survey.js'), '  function whoSees()', '  form.addEventListener') + 'whoSees();')(...Object.values(env));
    return said;
  };
  assert.deepEqual([told(1, 'no'), told(3, 'no'), told(3, 'yes')], ['unnamedNow', 'unnamed', 'staff']);
});

// MEASURES (feature): making a call ready sends the plan to the rooms Worker, never the file's past runs
// IF RED (3): stop the release; run records would leave the leader's Drive
// SEEN RED: assets/plan.js: `var body = JSON.stringify({ session: Merge.planOf(whole())` -> `var body = JSON.stringify({ session: whole()`
test('a call made ready receives no run records', async () => {
  const { createRequire } = await import('node:module');
  const Merge = createRequire(import.meta.url)('../../assets/session-merge.js');
  let sent;
  const env = {
    clearTimeout() {}, timer: 0, saveNow() {}, Merge, ROOMS: '', fileId: 'f', sessionTitle: () => 'T',
    whole: () => ({ title: 'T', parts: [], runs: [{ id: 'r1', names: ['Ada'] }] }),
    fetch: (u, o) => { sent = JSON.parse(o.body); return Promise.resolve({ ok: true }); }
  };
  await new Function(...Object.keys(env), cut(read('assets/plan.js'), '  function prepare(code)', '  function codeOf') + 'return prepare;')(...Object.values(env))('abc-defg-hij');
  assert.equal(sent.session.title, 'T');
  assert.equal(sent.session.runs, undefined);
});

// MEASURES (feature): a learner can leave: the database removes them, then GitHub, and they are told what goes and stays
// IF RED (3): stop the release; a person could not leave, or would not know what is deleted
// SEEN RED: assets/cohort.js: `db.rpc('leave_cohort'` -> `db.rpc('leave'`
test('Leave removes the learner from the database, then GitHub', async () => {
  const calls = [];
  let step;
  const node = () => ({ appendChild() {}, setAttribute() {} });
  const env = {
    el: node, cohort: { id: 'c1', title: 'T' }, location: { assign: (u) => calls.push('go ' + u) },
    window: { UI: { button: node, confirmStep: (b, o) => { step = o; }, say() {} } },
    db: {
      rpc: (n) => { calls.push('database ' + n); return Promise.resolve({}); },
      functions: { invoke: (n, o) => { calls.push(n + ' ' + o.body.action); return Promise.resolve({}); } }
    }
  };
  new Function(...Object.keys(env), cut(read('assets/cohort.js'), '  function leaveButton()', '  function personCard') + 'return leaveButton;')(...Object.values(env))();
  assert.match(step.body, /answers are removed\..*survey answers stay/);
  step.run();
  await tick();
  assert.deepEqual(calls, ['database leave_cohort', 'cohort-access leave', 'go /']);
});

// MEASURES (copy): before ending, the leader reads whether the record is kept or erased, and it is true
// IF RED (3): stop the release; a record would be kept or erased against what was said
// SEEN RED: assets/open-room.js: `kept ? W.endKeepLine : W.endEraseLine` -> `kept ? W.endEraseLine : W.endKeepLine`
// EXPECTS: DECISIONS.md "record"
test('the end of a session says what really happens to the record', () => {
  const lines = (kept) => {
    const said = [];
    const env = {
      keepsRecord: () => kept, confirmEnd: true, end: { appendChild() {} }, send() {}, drawPeople() {},
      W: { endKeepLine: 'kept', endEraseLine: 'erased', endKeep: 'keep', endErase: 'erase' },
      el: (t, c, text) => said.push(text), btn: (label) => said.push(label)
    };
    new Function(...Object.keys(env), cut(read('assets/open-room.js'), '      var kept = keepsRecord();', '      pane.appendChild(links());'))(...Object.values(env));
    return said;
  };
  assert.deepEqual(lines(true), ['kept', 'keep']);
  assert.deepEqual(lines(false), ['erased', 'erase']);
});

// MEASURES (feature): a guest is told the answers are kept only while they are, and the line goes when the leader turns it off
// IF RED (3): stop the release; people would answer without knowing it is kept
// SEEN RED: assets/open-room.js: `if (room.keeps) pane.appendChild(` -> `if (false) pane.appendChild(`
test('a guest sees that answers are kept, and stops seeing it when keeping is off', async () => {
  const h = openRoomHost({ guest: true, storage: NAMED });
  await h.advance(100);
  h.relay.lead({ t: 'start', title: 'Demo', keeps: true });
  await h.advance(1500);
  assert.match(h.text(), /keeps this session’s answers/);
  h.relay.lead({ t: 'keeps', on: false });
  await h.advance(1500);
  assert.doesNotMatch(h.text(), /keeps this session’s answers/);
});

// MEASURES (feature): the one-time pairing token is taken out of the phone's address bar
// IF RED (3): stop the release; a copied address could hand someone the leader's controls
// SEEN RED: assets/room-page.js: `if (pair) { try { history.replaceState(` -> `if (false) { try { history.replaceState(`
test('a pairing link leaves no token in the address', () => {
  const line = read('assets/room-page.js').split('\n').find((l) => l.trim().startsWith('if (pair) {'));
  const went = [];
  new Function('pair', 'history', 'location', line)('a1'.repeat(16), { replaceState: (a, b, u) => went.push(u) }, { pathname: '/room/', search: '?abc-defg-hij&in=room' });
  assert.deepEqual(went, ['/room/?abc-defg-hij&in=room']);
});

// MEASURES (feature): where each learner is goes to the host alone
// IF RED (3): stop the release; everyone would learn who is where and what they have open
// SEEN RED: tools/rooms/worker.js: `places && s.who.pid === this.room.host` -> `places`
test('learners never hear where other learners are', async () => {
  const W = await roomsWorker();
  const code = 'abc-defg-hij';
  const host = await W.hello(code, { secret: 'host-secret-1'.padEnd(20, 'x'), name: 'L', role: 'panel' });
  await W.say(code, host, { t: 'start', title: 'T' });
  const bo = await W.hello(code, { secret: 'bo-secret-12'.padEnd(20, 'x'), name: 'Bo', role: 'panel' });
  const cy = await W.hello(code, { secret: 'cy-secret-12'.padEnd(20, 'x'), name: 'Cy', role: 'panel' });
  await W.say(code, bo, { t: 'place', at: 'session' });
  W.flush(code);
  assert.ok(host.last('places'), 'the host hears it');
  assert.equal(cy.last('places'), null);
  W.stop();
});

// MEASURES (feature): in Zoom, a leader who is not the host is told so, and no Meet call is made
// IF RED (2): hold the merge; breakouts in Zoom would try to make Google Meet calls
// SEEN RED: assets/breakouts.js: `if (o.inZoom && !Zr) {` -> `if (false) {`
test('Zoom breakouts stop with the host rule when this leader cannot send people', () => {
  const said = [];
  const body = cut(read('assets/breakouts.js'), '      var Zr = o.zoom ? o.zoom() : null', '      var fixedRooms');
  new Function('o', 'status', body)({ inZoom: true, zoom: () => null }, (t) => said.push(t));
  assert.match(said[0] || '', /Zoom’s host must also be the one/);
});

// MEASURES (feature): in Zoom a repository with no Pages site is refused, with nothing fetched from GitHub's raw files
// IF RED (2): hold the merge; Zoom review refuses the outside fetch, and the leader gets no reason
// SEEN RED: assets/open-room.js: `if (IN_ZOOM) throw new Error(W.linkNoSiteInZoom);` -> ``
test('Zoom refuses a repository with no site before fetching its files', async () => {
  const line = {}, fetched = [];
  const env = {
    api: () => Promise.resolve({ has_pages: false }), showUrl() {}, IN_ZOOM: true, W: { linkNoSiteInZoom: 'No site in Zoom.' },
    R: { pageFile: () => 'index.html' }, latest: () => { fetched.push('latest'); return Promise.resolve('s'); }
  };
  new Function(...Object.keys(env), cut(read('assets/open-room.js'), '    function showRepo(x, line)', '    function siteTool') + 'return showRepo;')(...Object.values(env))({ owner: 'o', repo: 'r' }, line);
  await tick();
  assert.equal(line.textContent, 'No site in Zoom.');
  assert.deepEqual(fetched, []);
});
