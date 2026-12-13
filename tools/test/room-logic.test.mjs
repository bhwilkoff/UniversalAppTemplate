import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apply, blank, publicRoom, summary, hostWords, hostWorks, cleanDots, cleanMarks, meetOk, workbookBlocks, repoOk, siteOk, stanceCounts, videoSrc, videoAt, watchCounts, TAKE_OVER_MS, LIMITS } from '../rooms/room-logic.js';

const A = { pid: 'a', name: 'Ana', isHere: () => true }, B = { pid: 'b', name: 'Bo', isHere: () => true };
function started() { const r = blank(); apply(r, A, { t: 'start', title: 'Hello' }, 1); return r; }

test('the first to start is the host, and nobody else can start over them', () => {
  const r = started();
  assert.equal(r.host, 'a');
  assert.match(apply(r, B, { t: 'start' }, 2).error, /already/);
  assert.equal(r.host, 'a');
});

test('only the host runs the room', () => {
  const r = started();
  ['talk', 'go', 'show', 'ask', 'reveal', 'close', 'clear', 'page', 'site', 'board', 'pasted', 'card', 'clock', 'clockAdd', 'hand', 'title', 'works', 'feature', 'groups', 'draw', 'workbook', 'wbCollect', 'video'].forEach((t) => {
    assert.match(apply(r, B, { t }, 2).error, /Only the host/, t);
  });
});

test('nobody can run a room that has not started', () => {
  assert.match(apply(blank(), A, { t: 'ask', kind: 'short', prompt: 'x' }, 1).error, /Only the host/);
});

test('anyone can take over a minute after the host left, and not before', () => {
  const r = started();
  r.hostLeft = 1000;
  assert.match(apply(r, { ...B, hostHere: true }, { t: 'claim' }, 1000 + TAKE_OVER_MS).error, /still here/);
  assert.match(apply(r, B, { t: 'claim' }, 1000 + TAKE_OVER_MS - 1).error, /still here/);
  apply(r, B, { t: 'claim' }, 1000 + TAKE_OVER_MS);
  assert.equal(r.host, 'b');
});

test('a host hands the room only to someone still in it', () => {
  const r = started();
  assert.match(apply(r, { ...A, isHere: () => false }, { t: 'hand', to: 'b' }, 2).error, /left/);
  apply(r, A, { t: 'hand', to: 'b', name: 'Bo' }, 2);
  assert.equal(r.host, 'b'); assert.equal(r.hostName, 'Bo');
});

test('answers are counted with no names, and one person counts once', () => {
  const r = started();
  apply(r, A, { t: 'ask', kind: 'choice', prompt: 'Which?', choices: ['One', 'Two'] }, 2);
  const id = r.question.id;
  apply(r, B, { t: 'answer', id, choice: 1 }, 3);
  apply(r, B, { t: 'answer', id, choice: 2 }, 3);
  apply(r, { pid: 'c' }, { t: 'answer', id, choice: 2 }, 3);
  assert.deepEqual(summary(r), { total: 2, counts: [0, 2] });
  const out = JSON.stringify(publicRoom(r));
  assert.ok(!out.includes('"answers"'));
});

test('an answer outside the question is refused', () => {
  const r = started();
  apply(r, A, { t: 'ask', kind: 'choice', prompt: 'Which?', choices: ['One', 'Two'] }, 2);
  assert.ok(apply(r, B, { t: 'answer', id: r.question.id, choice: 3 }, 3).error);
  assert.ok(apply(r, B, { t: 'answer', id: 'nope', choice: 1 }, 3).error);
  apply(r, A, { t: 'close' }, 4);
  assert.ok(apply(r, B, { t: 'answer', id: r.question.id, choice: 1 }, 5).error);
});

test('a new question starts with no answers', () => {
  const r = started();
  apply(r, A, { t: 'ask', kind: 'short', prompt: 'Why?' }, 2);
  apply(r, B, { t: 'answer', id: r.question.id, body: 'Because' }, 3);
  assert.deepEqual(hostWords(r).words, ['Because']);
  apply(r, A, { t: 'ask', kind: 'short', prompt: 'And?' }, 4);
  assert.deepEqual(hostWords(r).words, []);
});

test('several picks, a scale, and words are counted the way the stage reads them', () => {
  const r = started();
  apply(r, A, { t: 'ask', kind: 'multi', prompt: 'Any?', choices: ['One', 'Two', 'Three'] }, 2);
  apply(r, B, { t: 'answer', id: r.question.id, picks: [1, 3, 3, 9] }, 3);
  assert.deepEqual(summary(r), { total: 1, counts: [1, 0, 1] });
  apply(r, A, { t: 'ask', kind: 'scale', prompt: 'How?', choices: ['Low', 'High'], points: 5 }, 4);
  apply(r, B, { t: 'answer', id: r.question.id, choice: 5 }, 5);
  assert.deepEqual(summary(r).counts, [0, 0, 0, 0, 1]);
  apply(r, A, { t: 'ask', kind: 'words', prompt: 'One word?' }, 6);
  apply(r, A, { t: 'answer', id: r.question.id, body: 'Calm' }, 7);
  apply(r, B, { t: 'answer', id: r.question.id, body: ' calm' }, 7);
  assert.deepEqual(summary(r).words, [{ word: 'calm', count: 2 }]);
});

test('a question needs words, and choices when it has them', () => {
  const r = started();
  assert.ok(apply(r, A, { t: 'ask', kind: 'choice', prompt: '', choices: ['a', 'b'] }, 2).error);
  assert.ok(apply(r, A, { t: 'ask', kind: 'choice', prompt: 'x', choices: ['a'] }, 2).error);
  assert.ok(apply(r, A, { t: 'ask', kind: 'nonsense', prompt: 'x' }, 2).error);
});

test('anyone adds notes and votes, a vote toggles, and a note comes down only for its writer or the host', () => {
  const r = started();
  apply(r, B, { t: 'note', text: '  A   thought ' }, 2);
  const id = r.notes[0].id;
  assert.equal(r.notes[0].text, 'A thought');
  apply(r, A, { t: 'vote', id }, 3); apply(r, B, { t: 'vote', id }, 3);
  assert.equal(r.notes[0].votes.length, 2);
  apply(r, B, { t: 'vote', id }, 4);
  assert.deepEqual(r.notes[0].votes, ['a']);
  assert.ok(apply(r, { pid: 'c' }, { t: 'unnote', id }, 5).error);
  apply(r, A, { t: 'unnote', id }, 5);
  assert.equal(r.notes.length, 0);
});

test('the board has a limit for each person and for the room', () => {
  const r = started();
  for (let i = 0; i < LIMITS.notesEach; i++) apply(r, B, { t: 'note', text: 'n' + i }, 2);
  assert.match(apply(r, B, { t: 'note', text: 'more' }, 2).error, /as many/);
  for (let i = r.notes.length; i < LIMITS.notes; i++) r.notes.push({ id: 'x' + i, by: 'x' + i, votes: [] });
  assert.match(apply(r, A, { t: 'note', text: 'more' }, 2).error, /full/);
});

test('a page must be a real repository at one commit, and not a blocked one', () => {
  const r = started(), sha = 'a'.repeat(40);
  assert.ok(apply(r, A, { t: 'page', owner: 'x/y', repo: 'z', sha }, 2).error);
  assert.ok(apply(r, A, { t: 'page', owner: 'x', repo: '..', sha }, 2).error);
  assert.ok(apply(r, A, { t: 'page', owner: 'x', repo: 'z', sha: 'main' }, 2).error);
  assert.match(apply(r, A, { t: 'page', owner: 'Bad', repo: 'Page', sha }, 2, { blocked: ['bad/page'] }).error, /cannot be shown/);
  apply(r, A, { t: 'page', owner: 'x', repo: 'z', sha }, 2);
  assert.equal(r.show, 'page');
  assert.equal(publicRoom(r).page.name, 'x/z');
  assert.ok(repoOk('humanshaped', 'stage-template'));
});

test('a pasted page is sent apart from the room, with a limit', () => {
  const r = started();
  assert.ok(apply(r, A, { t: 'pasted', html: '   ' }, 2).error);
  assert.ok(apply(r, A, { t: 'pasted', html: 'x'.repeat(LIMITS.html + 1) }, 2).error);
  const did = apply(r, A, { t: 'pasted', html: '<p>Hi</p>' }, 2);
  assert.ok(did.html);
  assert.ok(!JSON.stringify(publicRoom(r)).includes('<p>Hi'));
});

test('moving to a slide clears where people stand, and a stance can be taken back', () => {
  const r = started();
  apply(r, B, { t: 'stance', stance: 'agree' }, 2);
  assert.equal(stanceCounts(r).agree, 1);
  apply(r, B, { t: 'stance', stance: 'agree' }, 3);
  assert.equal(stanceCounts(r).total, 0);
  apply(r, B, { t: 'stance', stance: 'unsure' }, 3);
  apply(r, A, { t: 'go', at: 1 }, 4);
  assert.equal(stanceCounts(r).total, 0);
});

test('a clock counts from now, and zero takes it away', () => {
  const r = started();
  apply(r, A, { t: 'clock', seconds: 120, label: 'Talk' }, 1000);
  assert.deepEqual(r.clock, { endsAt: 121000, label: 'Talk' });
  apply(r, A, { t: 'clock', seconds: 0 }, 2000);
  assert.equal(r.clock, null);
});

test('a talk reaches the room without changing what it means, and a closed question stays up until the host moves on', () => {
  const r = started();
  apply(r, A, { t: 'talk', text: '# One', show: true }, 2);
  assert.equal(r.talkV, 1); assert.equal(r.show, 'slides');
  apply(r, A, { t: 'ask', kind: 'short', prompt: 'x' }, 3);
  apply(r, A, { t: 'close' }, 4);
  assert.equal(r.show, 'question', 'Close only ends answering (Ben, December 9, 2026)');
  apply(r, A, { t: 'show', show: 'slides' }, 5);
  assert.equal(r.show, 'slides');
});

test('nothing unknown changes a room', () => {
  const r = started(), before = JSON.stringify(r);
  assert.ok(apply(r, A, { t: 'hello' }, 2).error);
  assert.ok(apply(r, A, null, 2).error);
  assert.equal(JSON.stringify(r), before);
});

test('a board opens with what everyone should add, and a new prompt starts it clean', () => {
  const r = started();
  assert.match(apply(r, A, { t: 'show', show: 'board' }, 2).error, /add first/);
  assert.match(apply(r, A, { t: 'board', prompt: '  ' }, 2).error, /add first/);
  apply(r, A, { t: 'board', prompt: 'What should we build?' }, 2);
  assert.equal(r.show, 'board');
  apply(r, B, { t: 'note', text: 'A map' }, 3);
  apply(r, A, { t: 'board', prompt: 'What should we build?' }, 4);
  assert.equal(r.notes.length, 1, 'the same prompt keeps its notes');
  apply(r, A, { t: 'board', prompt: 'What worries you?' }, 5);
  assert.equal(r.notes.length, 0);
  assert.equal(publicRoom(r).board, 'What worries you?');
});

test('a website is shown by an https address that is not this site', () => {
  assert.equal(siteOk('https://ana.github.io/app/'), 'https://ana.github.io/app/');
  ['http://ana.github.io/', 'javascript:alert(1)', 'https://humanshaped.org/x', 'https://www.humanshaped.org/', 'https://humanshaped-rooms.benwilkoff.workers.dev/', 'https://u:p@example.com/', 'not a url', 'https://example.com/' + 'a'.repeat(LIMITS.url)].forEach((u) => assert.equal(siteOk(u), null, u));
  const r = started();
  assert.match(apply(r, A, { t: 'site', url: 'https://humanshaped.org/' }, 2).error, /cannot be shown/);
  apply(r, A, { t: 'site', url: 'https://ana.github.io/app/' }, 2);
  assert.equal(r.show, 'page');
  assert.deepEqual(publicRoom(r).page, { owner: null, repo: null, sha: null, htmlV: 0, url: 'https://ana.github.io/app/', path: null, v: 0, name: 'ana.github.io', together: false, use: null });
});

test('showing the same site again reloads it, and a page in a repository is a file that stays inside it', () => {
  const r = started();
  apply(r, A, { t: 'site', url: 'https://ana.github.io/app/' }, 2);
  apply(r, A, { t: 'site', url: 'https://ana.github.io/app/' }, 3);
  assert.equal(publicRoom(r).page.v, 1);
  const sha = 'a'.repeat(40);
  apply(r, A, { t: 'page', owner: 'ana', repo: 'app', sha, path: 'game/play.html' }, 4);
  assert.equal(publicRoom(r).page.path, 'game/play.html');
  apply(r, A, { t: 'page', owner: 'ana', repo: 'app', sha }, 5);
  assert.equal(publicRoom(r).page.path, 'index.html');
  ['../x.html', 'game/../../x.html', 'a//b.html', 'x.js', '/abs.html'].forEach((path) => assert.match(apply(r, A, { t: 'page', owner: 'ana', repo: 'app', sha, path }, 6).error, /could not be read/, path));
});

test('the emoji row is off until the leader turns it on, and only the leader does', () => {
  const r = started();
  assert.equal(publicRoom(r).reactsOpen, false);
  assert.match(apply(r, B, { t: 'reactions', open: true }, 2).error, /Only the host/);
  assert.equal(publicRoom(r).reactsOpen, false);
  apply(r, A, { t: 'reactions', open: true }, 3);
  assert.equal(publicRoom(r).reactsOpen, true);
  apply(r, A, { t: 'reactions', open: false }, 4);
  assert.equal(publicRoom(r).reactsOpen, false);
});

test('a leader opens and closes stances, and each opening starts at zero', () => {
  const r = started();
  assert.equal(publicRoom(r).stancesOpen, false);
  assert.match(apply(r, B, { t: 'stances', open: true }, 2).error, /Only the host/);
  apply(r, B, { t: 'stance', stance: 'agree' }, 3);
  assert.equal(stanceCounts(r).agree, 1);
  apply(r, A, { t: 'stances', open: true }, 4);
  assert.equal(publicRoom(r).stancesOpen, true);
  assert.equal(stanceCounts(r).total, 0);
  apply(r, A, { t: 'stances', open: false }, 5);
  assert.equal(publicRoom(r).stancesOpen, false);
});

test('a running clock moves by half a minute, and never into the past', () => {
  const r = started();
  apply(r, A, { t: 'clock', seconds: 60, label: '' }, 1000);
  apply(r, A, { t: 'clockAdd', seconds: 30 }, 2000);
  assert.equal(r.clock.endsAt, 91000);
  apply(r, A, { t: 'clockAdd', seconds: -300 }, 3000);
  assert.equal(r.clock.endsAt, 3000);
  apply(r, A, { t: 'clock', seconds: 0 }, 4000);
  assert.ok(apply(r, A, { t: 'clockAdd', seconds: 30 }, 5000).error);
});

test('a model shown together carries one shared state anyone in the call can change', () => {
  const r = started(), url = 'https://ideasatplay.org/play/do-random-events-cluster-9f6544?v=4';
  assert.deepEqual(apply(r, A, { t: 'site', url, name: 'Do Random Events Cluster?', together: true }, 2), { room: true });
  assert.equal(publicRoom(r).page.together, true);
  assert.deepEqual(publicRoom(r).mstate, { state: '', seq: 0, by: null });
  assert.deepEqual(apply(r, B, { t: 'mstate', state: '{"pick":"A"}' }, 3), { room: true });
  assert.deepEqual(publicRoom(r).mstate, { state: '{"pick":"A"}', seq: 1, by: 'b' });
  assert.deepEqual(apply(r, A, { t: 'mstate', state: '{"pick":"A"}' }, 4), {});
  assert.match(apply(r, A, { t: 'mstate', state: 'not json' }, 5).error, /could not be shared/);
  assert.match(apply(r, A, { t: 'mstate', state: JSON.stringify({ x: 'y'.repeat(LIMITS.mstate) }) }, 6).error, /too much/);
});

test('only an Ideas at Play model can be shared, and a page shown alone shares nothing', () => {
  const r = started();
  apply(r, A, { t: 'site', url: 'https://example.org/', together: true }, 2);
  assert.equal(publicRoom(r).page.together, false);
  assert.equal(publicRoom(r).mstate, null);
  assert.match(apply(r, B, { t: 'mstate', state: '{}' }, 3).error, /No shared model/);
  apply(r, A, { t: 'site', url: 'https://ideasatplay.org/play/x-1a2b3c?v=1' }, 4);
  assert.match(apply(r, B, { t: 'mstate', state: '{}' }, 5).error, /No shared model/);
});

test('a model the leader shows moves only from the host, and everyone else follows its state', () => {
  const r = started(), url = 'https://ideasatplay.org/play/praise-or-yell-5ad08e?v=4';
  apply(r, A, { t: 'site', url, name: 'Praise or Yell?', use: 'lead' }, 2);
  assert.equal(publicRoom(r).page.use, 'lead');
  assert.equal(publicRoom(r).page.together, false);
  assert.deepEqual(publicRoom(r).mstate, { state: '', seq: 0, by: null });
  assert.match(apply(r, B, { t: 'mstate', state: '{"step":2}' }, 3).error, /Only the host/);
  assert.deepEqual(apply(r, A, { t: 'mstate', state: '{"step":2}' }, 4), { room: true });
  assert.deepEqual(publicRoom(r).mstate, { state: '{"step":2}', seq: 1, by: 'a' });
  assert.equal(publicRoom(r).mcopies, null);
});

test('letting everyone try it keeps the model and its state, and only the host can change how it is used', () => {
  const r = started(), url = 'https://ideasatplay.org/play/praise-or-yell-5ad08e?v=4';
  apply(r, A, { t: 'site', url, use: 'lead' }, 2);
  apply(r, A, { t: 'mstate', state: '{"step":3}' }, 3);
  assert.match(apply(r, B, { t: 'muse', use: 'own' }, 4).error, /Only the host/);
  assert.deepEqual(apply(r, A, { t: 'muse', use: 'own' }, 5), { room: true });
  assert.equal(publicRoom(r).page.use, 'own');
  assert.equal(publicRoom(r).page.v, 0);
  assert.equal(publicRoom(r).mstate, null);
  assert.match(apply(r, A, { t: 'mstate', state: '{"step":4}' }, 6).error, /No shared model/);
  apply(r, A, { t: 'muse', use: 'together' }, 7);
  assert.deepEqual(publicRoom(r).mstate, { state: '{"step":3}', seq: 1, by: 'a' });
  assert.deepEqual(apply(r, B, { t: 'mstate', state: '{"step":5}' }, 8), { room: true });
  assert.match(apply(r, A, { t: 'muse', use: 'mine' }, 9).error, /not a way/);
  apply(r, A, { t: 'site', url: 'https://example.org/' }, 10);
  assert.match(apply(r, A, { t: 'muse', use: 'lead' }, 11).error, /No model/);
});

test('a copy for each person counts who has one saved, once each, and never says who', () => {
  const r = started(), url = 'https://ideasatplay.org/play/praise-or-yell-5ad08e?v=4';
  apply(r, A, { t: 'site', url, together: false }, 2);
  assert.equal(publicRoom(r).page.use, 'own');
  assert.equal(publicRoom(r).mcopies, 0);
  assert.deepEqual(apply(r, B, { t: 'mcopy' }, 3), { room: true });
  assert.deepEqual(apply(r, B, { t: 'mcopy' }, 4), {});
  assert.equal(publicRoom(r).mcopies, 1);
  assert.ok(!JSON.stringify(publicRoom(r)).includes('"b":true'));
  apply(r, A, { t: 'site', url, use: 'own' }, 5);
  assert.equal(publicRoom(r).mcopies, 0);
  apply(r, A, { t: 'muse', use: 'lead' }, 6);
  assert.deepEqual(apply(r, B, { t: 'mcopy' }, 7), {});
  assert.equal(publicRoom(r).mcopies, null);
});

test('show your work: the host asks, each person offers one address, and only the host sees the list', () => {
  const r = started();
  assert.match(apply(r, B, { t: 'work', url: 'https://bo.example/' }, 2).error, /not asking/);
  assert.equal(hostWorks(r), null);
  apply(r, A, { t: 'works', open: true }, 3);
  assert.equal(publicRoom(r).worksOpen, true);
  assert.deepEqual(apply(r, B, { t: 'work', url: 'https://bo.example/' }, 4), { room: true, myWork: 'https://bo.example/' });
  assert.deepEqual(apply(r, B, { t: 'work', url: 'https://bo.example/v2' }, 5), { room: true, myWork: 'https://bo.example/v2' });
  assert.deepEqual(hostWorks(r), { works: [{ id: 'b', name: 'Bo', url: 'https://bo.example/v2', at: 5 }] });
  assert.match(apply(r, B, { t: 'work', url: 'http://bo.example/' }, 6).error, /https/);
  assert.match(apply(r, B, { t: 'work', url: 'https://humanshaped.org/x' }, 6).error, /cannot be shown/);
  assert.equal(JSON.stringify(publicRoom(r)).includes('bo.example'), false);
  assert.deepEqual(apply(r, B, { t: 'work', url: '' }, 7), { room: true, myWork: null });
  assert.deepEqual(hostWorks(r), { works: [] });
});

test('the host features one offer on the stage under its maker’s name, and stopping erases every offer', () => {
  const r = started();
  apply(r, A, { t: 'works', open: true }, 2);
  apply(r, B, { t: 'work', url: 'https://bo.example/' }, 3);
  assert.deepEqual(apply(r, A, { t: 'feature', id: 'b' }, 4), { room: true });
  assert.equal(r.show, 'page');
  assert.deepEqual(publicRoom(r).page.url, 'https://bo.example/');
  assert.equal(publicRoom(r).page.name, 'Bo’s work');
  assert.match(apply(r, A, { t: 'feature', id: 'nobody' }, 5).error, /taken back/);
  apply(r, A, { t: 'works', open: false }, 6);
  assert.equal(hostWorks(r), null);
  assert.deepEqual(r.works, {});
  assert.match(apply(r, B, { t: 'work', url: 'https://bo.example/' }, 7).error, /not asking/);
});

test('breakout rooms deal everyone but the host into the Meet links, and the host brings them back', () => {
  const r = started(), same = (a) => a;
  const who = { ...A, present: ['a', 'b', 'c', 'd'] };
  assert.match(apply(r, who, { t: 'groups', links: [] }, 2).error, /a Meet link for each room/);
  assert.match(apply(r, who, { t: 'groups', links: ['https://zoom.us/j/1', 'https://example.org/'] }, 2).error, /a Meet link for each room/);
  assert.deepEqual(apply(r, who, { t: 'groups', links: ['https://meet.google.com/abc-defg-hij?pli=1', 'meet.google.com/xyz', 'https://meet.google.com/klm-nopq-rst'] }, 3, { shuffle: same }), { room: true });
  assert.deepEqual(publicRoom(r).groups, [
    { link: 'https://meet.google.com/abc-defg-hij', members: ['b', 'd'], names: ['', ''] },
    { link: 'https://meet.google.com/klm-nopq-rst', members: ['c'], names: [''] }
  ]);
  assert.deepEqual(apply(r, A, { t: 'groups', open: false }, 4), { room: true });
  assert.equal(publicRoom(r).groups, null);
});

test('only a Meet call address counts as a breakout room', () => {
  assert.equal(meetOk(' https://meet.google.com/abc-defg-hij#x '), 'https://meet.google.com/abc-defg-hij');
  assert.equal(meetOk('http://meet.google.com/abc-defg-hij'), null);
  assert.equal(meetOk('https://meet.google.com.evil.example/abc-defg-hij'), null);
  assert.equal(meetOk('https://meet.google.com/abc-defg-hijk'), null);
});

test('drawing together: anyone adds to the drawing, a newer version wins, and the host can start over', () => {
  const r = started(), el = (id, version, versionNonce, x) => ({ id, version, versionNonce, type: 'rectangle', x });
  assert.match(apply(r, B, { t: 'strokes', elements: [el('e1', 1, 5, 0)] }, 2).error, /Nothing is being drawn/);
  assert.deepEqual(apply(r, A, { t: 'draw' }, 3), { room: true, drawing: false });
  assert.equal(r.show, 'draw');
  assert.deepEqual(apply(r, B, { t: 'strokes', elements: [el('e1', 1, 5, 0)] }, 4), { strokes: [el('e1', 1, 5, 0)] });
  assert.deepEqual(apply(r, A, { t: 'strokes', elements: [el('e1', 1, 9, 1)] }, 5), {});
  assert.deepEqual(apply(r, A, { t: 'strokes', elements: [el('e1', 1, 2, 2)] }, 6), { strokes: [el('e1', 1, 2, 2)] });
  assert.deepEqual(apply(r, B, { t: 'strokes', elements: [el('e1', 3, 7, 3), { id: 'bad id!', version: 1, versionNonce: 1 }, { id: 'e2' }] }, 7), { strokes: [el('e1', 3, 7, 3)] });
  assert.equal(Object.keys(r.drawing).length, 1);
  assert.equal(r.drawing.e1.e.x, 3);
  apply(r, A, { t: 'card', body: 'Back soon' }, 8);
  assert.match(apply(r, B, { t: 'strokes', elements: [el('e9', 1, 1, 0)] }, 9).error, /Nothing is being drawn/);
  apply(r, A, { t: 'draw' }, 10);
  assert.equal(r.drawing.e1.e.x, 3);
  assert.deepEqual(apply(r, A, { t: 'draw', clear: true }, 11), { room: true, drawing: true });
  assert.deepEqual(r.drawing, {});
});

test('each part its own drawing: a part opens fresh, going back brings its drawing back, and a clear clears only the one up', () => {
  const r = started(), el = (id, v) => ({ id, version: v, versionNonce: 1, type: 'rectangle' });
  assert.deepEqual(apply(r, A, { t: 'draw', part: '1' }, 2), { room: true, drawing: true });
  apply(r, B, { t: 'strokes', elements: [el('one', 1)] }, 3);
  assert.deepEqual(apply(r, A, { t: 'draw', part: '4' }, 4), { room: true, drawing: true });
  assert.deepEqual(r.drawing, {}, 'a second Draw together part starts fresh');
  apply(r, B, { t: 'strokes', elements: [el('four', 1)] }, 5);
  assert.deepEqual(apply(r, A, { t: 'draw', part: '1' }, 6), { room: true, drawing: true });
  assert.deepEqual(Object.keys(r.drawing), ['one'], 'going back brings the first part’s drawing back');
  assert.deepEqual(apply(r, A, { t: 'draw', part: '1' }, 7), { room: true, drawing: false }, 'running the same part again keeps its drawing');
  assert.deepEqual(Object.keys(r.drawing), ['one']);
  apply(r, A, { t: 'draw', clear: true }, 8);
  apply(r, A, { t: 'draw', part: '4' }, 9);
  assert.deepEqual(Object.keys(r.drawing), ['four'], 'Start a new drawing clears only the drawing that is up');
  assert.equal(r.drawingBytes, JSON.stringify(el('four', 1)).length);
  apply(r, A, { t: 'draw' }, 10);
  assert.deepEqual(Object.keys(r.drawing), ['four'], 'Put the drawing up, with no part, keeps the one up');
  assert.equal(publicRoom(r).drawn, undefined, 'the other parts’ drawings never go out with the room');
});

test('each part its own drawing: a call keeps at most drawParts drawings, dropping the one used longest ago', () => {
  const r = started(), el = (id) => ({ id, version: 1, versionNonce: 1, type: 'rectangle' });
  for (let i = 0; i <= LIMITS.drawParts; i++) { apply(r, A, { t: 'draw', part: 'p' + i }, 2 + i); apply(r, A, { t: 'strokes', elements: [el('e' + i)] }, 2 + i); }
  assert.equal(Object.keys(r.drawn).length + 1, LIMITS.drawParts);
  apply(r, A, { t: 'draw', part: 'p0' }, 50);
  assert.deepEqual(r.drawing, {}, 'the oldest part’s drawing was dropped');
  apply(r, A, { t: 'draw', part: 'p2' }, 51);
  assert.deepEqual(Object.keys(r.drawing), ['e2']);
  assert.deepEqual(apply(r, A, { t: 'draw', part: 'bad key!' }, 52), { room: true, drawing: true }, 'a key that is not one is the call’s own drawing');
  assert.deepEqual(r.drawing, {});
});

test('each part its own drawing: a breakout room’s call cannot change the part', () => {
  const r = blank(), el = (id) => ({ id, version: 1, versionNonce: 1, type: 'rectangle' });
  apply(r, B, { t: 'draw' }, 1, { linked: true });
  apply(r, B, { t: 'strokes', elements: [el('ours')] }, 2, { linked: true });
  assert.deepEqual(apply(r, B, { t: 'draw', part: '3' }, 3, { linked: true }), { room: true, drawing: false });
  assert.deepEqual(Object.keys(r.drawing), ['ours']);
});

test('a drawing has a size, and one element too large to carry is left out', () => {
  const r = started();
  apply(r, A, { t: 'draw' }, 2);
  const big = { id: 'big', version: 1, versionNonce: 1, points: 'x'.repeat(LIMITS.element) };
  assert.deepEqual(apply(r, B, { t: 'strokes', elements: [big] }, 3), {});
  r.drawingBytes = LIMITS.drawingBytes - 10;
  assert.match(apply(r, B, { t: 'strokes', elements: [{ id: 'a1', version: 1, versionNonce: 1, x: 12345 }] }, 4).error, /full/);
});

const WB = [
  { type: 'text', text: 'Read the passage.' },
  { type: 'free', text: 'What do you notice?' },
  { type: 'choice', text: 'Which is random?', choices: ['Left', 'Right', ''] },
  { type: 'table', text: 'Fill in the table.', rows: [[{ text: 'Guess' }, { text: '' }], [{ text: 'Count' }, { text: '' }]] },
  { type: 'choice', text: 'Only one choice', choices: ['A'] },
  { type: 'file', text: 'Upload' }
];

test('a workbook keeps the blocks a room can run, numbered again', () => {
  const b = workbookBlocks(WB);
  assert.deepEqual(b.map((x) => x.key + ':' + x.type), ['b1:text', 'b2:free', 'b3:choice', 'b4:table']);
  assert.deepEqual(b[2].choices, ['Left', 'Right']);
  assert.deepEqual(b[3].rows, [[{ text: 'Guess', fill: false }, { text: '', fill: true }], [{ text: 'Count', fill: false }, { text: '', fill: true }]]);
});

test('each person answers their own workbook, sees only their own, and the host collects them all', () => {
  const r = started();
  assert.match(apply(r, A, { t: 'workbook', title: 'Empty', blocks: [{ type: 'text', text: '' }] }, 2).error, /nothing to answer/);
  assert.deepEqual(apply(r, A, { t: 'workbook', title: 'Random (delete me)', blocks: WB }, 3), { room: true });
  const id = r.workbook.id;
  assert.equal(r.show, 'workbook');
  assert.deepEqual(apply(r, B, { t: 'wbAnswer', id, key: 'b2', value: 'Clumps' }, 4), { room: true, wbMine: { id, a: { b2: 'Clumps' } } });
  assert.deepEqual(apply(r, B, { t: 'wbAnswer', id, key: 'b3', value: [1, 0] }, 5).wbMine.a.b3, [0]);
  assert.deepEqual(apply(r, B, { t: 'wbAnswer', id, key: 'b4', value: { '0,1': '12', '0,0': 'not a blank', '9,9': 'x' } }, 6).wbMine.a.b4, { '0,1': '12' });
  assert.match(apply(r, B, { t: 'wbAnswer', id, key: 'b1', value: 'x' }, 7).error, /could not be read/);
  assert.match(apply(r, B, { t: 'wbAnswer', id: 'old', key: 'b2', value: 'x' }, 7).error, /closed/);
  const pub = JSON.stringify(publicRoom(r));
  assert.equal(pub.includes('Clumps'), false);
  assert.equal(publicRoom(r).wbCount, 1);
  assert.match(apply(r, B, { t: 'wbCollect' }, 8).error, /Only the host/);
  const all = apply(r, A, { t: 'wbCollect' }, 9).reply;
  assert.equal(all.t, 'wbAll');
  assert.deepEqual(all.people, [{ name: 'Bo', a: { b2: 'Clumps', b3: [0], b4: { '0,1': '12' } }, at: 4 }]);
  apply(r, A, { t: 'workbook', close: true }, 10);
  assert.match(apply(r, B, { t: 'wbAnswer', id, key: 'b2', value: 'y' }, 11).error, /closed/);
  assert.equal(apply(r, A, { t: 'wbCollect' }, 12).reply.people.length, 1);
});

test('a ranking question takes each person’s whole order and shows each choice’s average place', () => {
  const r = started(), C = { pid: 'c', name: 'Cy', isHere: () => true };
  assert.match(apply(r, A, { t: 'ask', kind: 'rank', prompt: 'Order these', choices: ['Only one'] }, 2).error, /two choices/);
  apply(r, A, { t: 'ask', kind: 'rank', prompt: 'Order these', choices: ['Fast', 'Kind', 'Cheap'] }, 3);
  const id = r.question.id;
  assert.match(apply(r, B, { t: 'answer', id, order: [1, 2] }, 4).error, /could not be read/);
  assert.match(apply(r, B, { t: 'answer', id, order: [1, 1, 2] }, 4).error, /could not be read/);
  assert.deepEqual(apply(r, B, { t: 'answer', id, order: [2, 1, 3] }, 5).mine.answer, { order: [2, 1, 3] });
  apply(r, C, { t: 'answer', id, order: [2, 3, 1] }, 6);
  assert.deepEqual(summary(r), { total: 2, places: [2.5, 1, 2.5] });
});

test('breakout rooms keep everyone’s name from when they were dealt, for after they leave', () => {
  const r = started();
  apply(r, { ...A, present: [{ id: 'a', name: 'Ana' }, { id: 'b', name: 'Bo' }, { id: 'c', name: 'Cy' }] }, { t: 'groups', links: ['https://meet.google.com/abc-defg-hij', 'https://meet.google.com/klm-nopq-rst'] }, 2, { shuffle: (x) => x });
  assert.deepEqual(publicRoom(r).groups.map((g) => g.names), [['Bo'], ['Cy']]);
});

test('a planned session brings what people will be able to do to the welcome, and only the host changes it', () => {
  const r = blank();
  apply(r, A, { t: 'start', title: 'Base rates', goals: ['  Read a test result ', '', 'Spot regression', 7] }, 1);
  assert.deepEqual(publicRoom(r).goals, ['Read a test result', 'Spot regression', '7']);
  assert.match(apply(r, B, { t: 'goals', goals: ['x'] }, 2).error, /Only the host/);
  apply(r, A, { t: 'goals', goals: Array.from({ length: 12 }, (_, i) => 'g' + i) }, 3);
  assert.equal(publicRoom(r).goals.length, 8);
  assert.deepEqual(publicRoom(blank()).goals, []);
});

// Video together (ADDON-DESIGN.md): the room keeps one state, stamped by its
// own clock, and every stage steers toward it.
const FILM = { kind: 'archive', id: 'Popeye_forPresident', url: 'https://archive.org/download/Popeye_forPresident/Popeye_forPresident_512kb.mp4' };

test('a host puts a video up, and the room stamps it with its own clock', () => {
  const r = started();
  assert.equal(apply(r, A, { t: 'video', src: FILM, name: 'Popeye', at: 5, seq: 99 }, 1000).room, true);
  assert.equal(r.show, 'video');
  assert.deepEqual(r.video, { src: { ...FILM, file: 'Popeye_forPresident_512kb.mp4' }, name: 'Popeye', playing: false, pos: 0, rate: 1, at: 1000, seq: 1 });
});

test('play, pause, and a jump are worked out on the room clock', () => {
  const r = started();
  apply(r, A, { t: 'video', src: FILM }, 1000);
  apply(r, A, { t: 'video', playing: true }, 2000);
  assert.equal(r.video.pos, 0); assert.equal(r.video.at, 2000); assert.equal(r.video.playing, true);
  assert.equal(videoAt(r.video, 12000), 10);
  apply(r, A, { t: 'video', playing: false }, 12500);
  assert.equal(r.video.pos, 10.5); assert.equal(videoAt(r.video, 99999), 10.5);
  apply(r, A, { t: 'video', by: -10 }, 13000);
  assert.equal(r.video.pos, 0.5);
  apply(r, A, { t: 'video', by: -10 }, 13001);
  assert.equal(r.video.pos, 0, 'never before the start');
  apply(r, A, { t: 'video', pos: 90, playing: true, rate: 9 }, 14000);
  assert.equal(r.video.pos, 90); assert.equal(r.video.rate, 2, 'rate is held to 0.25 to 2');
  assert.equal(r.video.seq, 6);
});

test('a video message that is not a video is refused, and nothing changes', () => {
  const r = started();
  assert.match(apply(r, A, { t: 'video', playing: true }, 1).error, /video up first/);
  for (const src of [
    { kind: 'file', url: 'http://example.com/a.mp4' },
    { kind: 'file', url: 'https://example.com/page.html' },
    { kind: 'file', url: 'https://example.com/' + 'a'.repeat(LIMITS.url) + '.mp4' },
    { kind: 'archive', id: 'bad id' },
    { kind: 'archive', id: 'item', url: 'https://elsewhere.example/download/item/a.mp4' },
    { kind: 'youtube', id: 'short' },
    { kind: 'site', url: 'https://example.com/a.mp4' },
    'https://example.com/a.mp4'
  ]) assert.match(apply(r, A, { t: 'video', src }, 1).error, /cannot be played/, JSON.stringify(src).slice(0, 80));
  assert.equal(r.video, null);
  assert.notEqual(r.show, 'video');
});

test('a new video starts its own counts; the same one keeps its place', () => {
  const r = started();
  apply(r, A, { t: 'video', src: FILM }, 1000);
  apply(r, A, { t: 'video', playing: true }, 1000);
  apply(r, B, { t: 'vreport', s: 'sync', off: 0.1 }, 2000);
  apply(r, A, { t: 'video', src: FILM }, 3000);
  assert.equal(r.video.pos, 2, 'the same video keeps going');
  assert.equal(Object.keys(r.vreports).length, 1);
  apply(r, A, { t: 'video', src: { kind: 'youtube', id: 'dQw4w9WgXcQ' } }, 4000);
  assert.equal(r.video.pos, 0); assert.equal(r.video.playing, false);
  assert.deepEqual(r.vreports, {});
});

test('a late joiner gets the video with the room, with its counts and no names', () => {
  const r = started();
  apply(r, A, { t: 'video', src: FILM }, 1000);
  apply(r, B, { t: 'vreport', s: 'press' }, 1100);
  r.watch = watchCounts(r, 1200, new Set(['b']));
  const pub = publicRoom(r);
  assert.equal(pub.video.src.id, FILM.id);
  assert.deepEqual(pub.video.watch, { sync: 0, catching: 0, own: 0, press: 1, buffer: 0, ended: 0, total: 1 });
  assert.ok(!JSON.stringify(pub).includes('vreports'));
  pub.video.src.id = 'changed';
  assert.equal(r.video.src.id, FILM.id, 'what goes out is a copy');
});

test('stage reports count only while fresh, connected, and not the leader\'s own', () => {
  const r = started();
  assert.deepEqual(apply(r, B, { t: 'vreport', s: 'sync' }, 1), {}, 'no video, nothing kept');
  apply(r, A, { t: 'video', src: FILM }, 1000);
  apply(r, B, { t: 'vreport', s: 'sync', off: 0.1 }, 1000);
  apply(r, { pid: 'c' }, { t: 'vreport', s: 'catching', off: 1.4 }, 1000);
  apply(r, { pid: 'd' }, { t: 'vreport', s: 'own' }, 1000);
  apply(r, { pid: 'e' }, { t: 'vreport', s: 'sync', lead: true }, 1000);
  assert.deepEqual(apply(r, { pid: 'f' }, { t: 'vreport', s: 'asleep' }, 1000), {});
  apply(r, { pid: 'g' }, { t: 'vreport', s: 'ended' }, 1000);
  assert.deepEqual(watchCounts(r, 2000), { sync: 1, catching: 1, own: 1, press: 0, buffer: 0, ended: 1, total: 4 });
  assert.equal(watchCounts(r, 2000, new Set(['b', 'c'])).total, 2, 'a stage that left is not counted');
  assert.equal(watchCounts(r, 1000 + LIMITS.reportMs + 1).total, 0, 'an old report is not counted');
});

test('taking the video down clears it and its counts, and it cannot be shown again', () => {
  const r = started();
  apply(r, A, { t: 'talk', text: '# Hi' }, 1);
  apply(r, A, { t: 'video', src: FILM }, 2);
  apply(r, B, { t: 'vreport', s: 'sync' }, 3);
  apply(r, A, { t: 'video', off: true }, 4);
  assert.equal(r.video, null); assert.deepEqual(r.vreports, {}); assert.equal(r.show, 'slides');
  assert.ok(apply(r, A, { t: 'show', show: 'video' }, 5).error);
});

test('a timed ping is answered with the room clock', () => {
  const r = blank();
  assert.deepEqual(apply(r, B, { t: 'time', c: 123.5 }, 777).reply, { t: 'time', c: 123.5, s: 777 });
  assert.deepEqual(apply(r, B, { t: 'time', c: 'x' }, 778).reply, { t: 'time', c: null, s: 778 });
});

test('videoSrc keeps the file of an archive.org item and refuses everything else (negative control)', () => {
  assert.equal(videoSrc(FILM).file, 'Popeye_forPresident_512kb.mp4');
  assert.equal(videoSrc({ kind: 'archive', id: 'x' }).url, null);
  assert.equal(videoSrc({ kind: 'youtube', id: 'dQw4w9WgXcQ', url: 'https://elsewhere' }).url, null);
  assert.equal(videoSrc(null), null);
  assert.equal(videoSrc({ kind: 'file', url: 'https://user:pw@example.com/a.mp4' }), null);
});

test('a dot is two numbers from 0 to 1, and a person places no more dots than the question allows', () => {
  assert.deepEqual(cleanDots([{ x: 0.123456, y: 1 }], 1), [{ x: 0.1235, y: 1 }]);
  assert.deepEqual(cleanDots([{ x: 0, y: 0 }, { x: 0.5, y: 0.5 }], 3), [{ x: 0, y: 0 }, { x: 0.5, y: 0.5 }]);
  assert.equal(cleanDots([{ x: 0.2, y: 0.2 }, { x: 0.3, y: 0.3 }], 1), null);
  assert.equal(cleanDots([], 1), null);
  assert.equal(cleanDots('dots', 3), null);
  for (const bad of [{ x: -0.01, y: 0.5 }, { x: 0.5, y: 1.01 }, { x: '0.5', y: 0.5 }, { x: NaN, y: 0.5 }, { x: 0.5 }, [0.5, 0.5], null]) {
    assert.equal(cleanDots([bad], 3), null, JSON.stringify(bad));
  }
});

test('a dot question takes one to three dots each, and shows them only when revealed, with no names', () => {
  const r = started(), C = { pid: 'c', name: 'Cy', isHere: () => true };
  apply(r, A, { t: 'ask', kind: 'dot', prompt: 'Where do you stand?', points: 9, choices: ['ignored'] }, 2);
  assert.equal(r.question.points, 3);
  assert.equal(r.question.choices, null);
  apply(r, A, { t: 'ask', kind: 'dot', prompt: 'Where is the bug?' }, 3);
  assert.equal(r.question.points, 1);
  const id = r.question.id;
  assert.match(apply(r, B, { t: 'answer', id, dots: [{ x: 0.1, y: 0.1 }, { x: 0.2, y: 0.2 }] }, 4).error, /could not be read/);
  assert.match(apply(r, B, { t: 'answer', id, dots: [{ x: 2, y: 0.1 }] }, 4).error, /could not be read/);
  assert.deepEqual(apply(r, B, { t: 'answer', id, dots: [{ x: 0.9, y: 0.25 }] }, 5).mine.answer, { dots: [{ x: 0.9, y: 0.25 }] });
  apply(r, C, { t: 'answer', id, dots: [{ x: 0.1, y: 0.75 }] }, 6);
  assert.deepEqual(summary(r), { total: 2 });
  assert.deepEqual(hostWords(r), { id, words: [], dots: [{ x: 0.1, y: 0.75 }, { x: 0.9, y: 0.25 }] });
  apply(r, A, { t: 'reveal', on: true }, 7);
  const pub = publicRoom(r);
  assert.deepEqual(pub.summary, { total: 2, dots: [{ x: 0.1, y: 0.75 }, { x: 0.9, y: 0.25 }] });
  assert.equal(JSON.stringify(pub).includes('Bo'), false);
  assert.equal(JSON.stringify(pub.summary).includes('"b"'), false);
});

test('a mark is a stroke of 2 to 200 points from 0 to 1, and a person draws no more marks than the question allows', () => {
  assert.deepEqual(cleanMarks([{ pts: [[0.123456, 1], [0, 0.5]] }], 1), [{ pts: [[0.123, 1], [0, 0.5]] }]);
  assert.equal(cleanMarks([{ pts: [[0, 0], [1, 1]] }, { pts: [[0, 0], [1, 1]] }], 1), null);
  assert.equal(cleanMarks([], 1), null);
  assert.equal(cleanMarks('marks', 3), null);
  assert.equal(cleanMarks([{ pts: Array.from({ length: 201 }, () => [0.5, 0.5]) }], 1), null);
  assert.equal(cleanMarks([{ pts: Array.from({ length: 200 }, () => [0.5, 0.5]) }], 1).length, 1);
  for (const bad of [{ pts: [[0.5, 0.5]] }, { pts: [[0.5, 0.5], [1.01, 0]] }, { pts: [[0.5, 0.5], [-0.01, 0]] }, { pts: [[0.5, 0.5], ['0.5', 0]] },
    { pts: [[0.5, 0.5], [0.5]] }, { pts: [[0.5, 0.5], [NaN, 0]] }, { pts: [[0.5, 0.5], [0.6, 0.6]], who: 'b' }, { pts: 'x' }, [[0.5, 0.5], [0.6, 0.6]], null]) {
    assert.equal(cleanMarks([bad], 3), null, JSON.stringify(bad));
  }
});

test('a mark question takes one to three marks each, shows them only when revealed, with no names and in no order, and to the host early', () => {
  const r = started(), C = { pid: 'c', name: 'Cy', isHere: () => true };
  apply(r, A, { t: 'ask', kind: 'mark', prompt: 'Circle what you would cut', points: 9, choices: ['ignored'] }, 2);
  assert.equal(r.question.points, 3);
  assert.equal(r.question.choices, null);
  apply(r, A, { t: 'ask', kind: 'mark', prompt: 'Underline the claim you doubt', reveal: false }, 3);
  assert.equal(r.question.points, 1);
  const id = r.question.id;
  const line = (x, y) => ({ pts: [[x, y], [x + 0.1, y]] });
  assert.match(apply(r, B, { t: 'answer', id, marks: [line(0.1, 0.1), line(0.2, 0.2)] }, 4).error, /could not be read/);
  assert.match(apply(r, B, { t: 'answer', id, marks: [{ pts: [[0.1, 0.1]] }] }, 4).error, /could not be read/);
  assert.deepEqual(apply(r, B, { t: 'answer', id, marks: [line(0.8, 0.25)] }, 5).mine.answer, { marks: [line(0.8, 0.25)] });
  apply(r, C, { t: 'answer', id, marks: [line(0.1, 0.75)] }, 6);
  assert.deepEqual(summary(r), { total: 2 });
  assert.deepEqual(hostWords(r), { id, words: [], marks: [line(0.1, 0.75), line(0.8, 0.25)] });
  apply(r, A, { t: 'reveal', on: true }, 7);
  const pub = publicRoom(r);
  assert.deepEqual(pub.summary, { total: 2, marks: [line(0.1, 0.75), line(0.8, 0.25)] });
  assert.equal(JSON.stringify(pub).includes('Bo'), false);
  assert.equal(JSON.stringify(pub.summary).includes('"b"'), false);
});

test('a room carries at most 200 marks and 8,000 points to everyone, and says how many more there are', () => {
  const r = started();
  apply(r, A, { t: 'ask', kind: 'mark', prompt: 'Draw the path', points: 3, reveal: true }, 2);
  const id = r.question.id;
  for (let i = 0; i < 90; i++) {
    const P = { pid: 'p' + i, name: 'P' + i, isHere: () => true };
    const s = (k) => ({ pts: [[(i * 3 + k) / 300, 0.5], [(i * 3 + k) / 300, 0.6]] });
    apply(r, P, { t: 'answer', id, marks: [s(0), s(1), s(2)] }, 3 + i);
  }
  const sum = summary(r);
  assert.equal(sum.total, 90);
  assert.equal(sum.marks.length, 200);
  assert.equal(sum.more, 70);
  assert.ok(sum.marks.every((m, i) => i === 0 || sum.marks[i - 1].pts[0][0] <= m.pts[0][0]));
  assert.equal(hostWords(r).more, 70);
  const big = started();
  apply(big, A, { t: 'ask', kind: 'mark', prompt: 'Draw the path', points: 3, reveal: true }, 2);
  for (let i = 0; i < 20; i++) {
    const P = { pid: 'q' + i, name: 'Q' + i, isHere: () => true };
    const s = { pts: Array.from({ length: 200 }, (_, j) => [i / 20, j / 200]) };
    apply(big, P, { t: 'answer', id: big.question.id, marks: [s, s, s] }, 3 + i);
  }
  const bs = summary(big);
  assert.equal(bs.marks.reduce((n, m) => n + m.pts.length, 0), 8000);
  assert.equal(bs.marks.length + bs.more, 60);
});
