// C1-a (real call, December 9, 2026): the first Send to breakouts sat on
// "Making a call for each room…" while Google's account chooser waited,
// because the Meet token had expired, then quietly fell back to the paste
// box. The launch now says while Google is asking, and a sign-in that is
// closed or times out makes no calls and offers Try again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const lib = createRequire(import.meta.url)('../../assets/breakouts-lib.js');
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

const A = 'https://meet.google.com/aaa-bbbb-ccc', B = 'https://meet.google.com/ddd-eeee-fff';
function drive(connect, space) {
  let i = 0;
  return { connect, space: space || (() => Promise.resolve({ meetingUri: [A, B][i++] })) };
}

test('while Google asks, the launch says so, then says it is making the calls', async () => {
  const seen = [];
  let answer;
  const d = drive((opt) => { opt.asking(); return new Promise((r) => { answer = r; }); });
  const p = lib.callsFor(d, 2, { asking: () => seen.push(lib.ASKING), making: () => seen.push(lib.MAKING) });
  assert.deepEqual(seen, [lib.ASKING]);
  answer('tok');
  assert.deepEqual(await p, { links: [A, B] });
  assert.deepEqual(seen, [lib.ASKING, lib.MAKING]);
  assert.equal(lib.ASKING, 'Google is asking which account to use. Its window may be behind this one.');
});

test('a held token never says Google is asking', async () => {
  const seen = [];
  const r = await lib.callsFor(drive(() => Promise.resolve('tok')), 2, { asking: () => seen.push('asking'), making: () => seen.push('making') });
  assert.deepEqual(r.links, [A, B]);
  assert.deepEqual(seen, ['making']);
});

test('a closed, blocked, refused, or timed-out sign-in makes no calls and says why', async () => {
  let spaces = 0;
  const space = () => { spaces += 1; return Promise.resolve({ meetingUri: A }); };
  assert.deepEqual(await lib.callsFor(drive(() => Promise.reject(new Error('The Google window closed before Drive was connected.')), space), 2), { signin: 'closed' });
  assert.deepEqual(await lib.callsFor(drive(() => Promise.reject(new Error('The Google window could not open here.')), space), 2), { signin: 'blocked' });
  assert.deepEqual(await lib.callsFor(drive(() => Promise.reject(new Error('Google said access denied')), space), 2), { signin: 'refused' });
  assert.deepEqual(await lib.callsFor(drive(() => { throw new Error('Google is not set up on this site'); }, space), 2), { signin: 'refused' });
  assert.deepEqual(await lib.callsFor(drive(() => new Promise(() => {}), space), 2, null, 50, 40), { signin: 'timeout' });
  assert.equal(spaces, 0, 'no call is made without a sign-in');
});

test('a sign-in that worked but calls that failed are told apart from a sign-in that did not', async () => {
  assert.deepEqual(await lib.callsFor(drive(() => Promise.resolve('tok'), () => Promise.reject(new Error('quota'))), 2), { calls: true });
  assert.equal(await lib.makeCalls(drive(() => Promise.reject(new Error('closed'))), 2), null, 'makeCalls still resolves null');
});

test('the words name what happened and say the calls were not made', () => {
  assert.equal(lib.signinWords('closed'), 'Google’s sign-in was closed, so the rooms’ calls weren’t made.');
  assert.equal(lib.signinWords('timeout'), 'Google’s sign-in timed out, so the rooms’ calls weren’t made.');
  assert.match(lib.signinWords('blocked'), /calls weren’t made/);
  assert.match(lib.signinWords('anything'), /calls weren’t made/);
});

test('MyDrive tells the caller just before Google’s window opens', () => {
  const src = read('assets/my-drive.js');
  assert.match(src, /if \(opt\.asking\) opt\.asking\(\);\s*return ask\(opt\);/);
});

test('the cohort panel says when Google asks, and a missed sign-in offers Try again, never the saved links by itself', () => {
  const src = read('assets/breakouts.js');
  const fn = src.slice(src.indexOf('function freshCalls'), src.indexOf('function setBack'));
  assert.match(fn, /L\.callsFor\(window\.MyDrive, n, \{ asking:/);
  assert.match(src, /if \(r\.signin\) \{ signinMissed\(r\.signin, given\); return null; \}/);
  assert.match(src, /button\('Try again', 'outline'/);
});

test('open rooms say when Google asks, and a missed sign-in offers Try again before the paste box', () => {
  const src = read('assets/open-room.js');
  assert.match(src, /B\.callsFor\(window\.MyDrive, n, \{ asking:/);
  assert.match(src, /if \(r\.signin\) \{ st\.missed = true; st\.said = B\.signinWords\(r\.signin\);/);
  assert.match(src, /btn\('Try again', 'outline'/);
});
