// A breakout room's recording is for watching only (Ben, December 4, 2026:
// "Watching only, with no talk time or reading"). The session reader (talk
// time, Drive's transcript, words) works from sessions.recording_url alone,
// so it must never read room_recordings, and the recorder in room mode must
// never write a session's recording link or the cohort-wide recording signal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const readers = [
  ...readdirSync(join(ROOT, 'supabase/functions/session-read')).map((f) => 'supabase/functions/session-read/' + f),
  'supabase/functions/_shared/session-read-workflow.js',
  ...readdirSync(join(ROOT, 'tools/session-read')).filter((f) => /\.py$/.test(f)).map((f) => 'tools/session-read/' + f)
];

// SOURCE RULE: privacy: no reader of session recordings may pick up a room recording.
test('nothing that reads a session recording reads a room recording', () => {
  assert.ok(readers.length >= 5, 'the readers were found');
  for (const p of readers) assert.doesNotMatch(read(p), /room_recording|drive_url/, p + ' reads room recordings');
  const index = read('supabase/functions/session-read/index.ts');
  assert.match(index, /from\('sessions'\)\.select\('id, cohort_id, recording_url/, 'the reader picks recordings from sessions');
});

// SOURCE RULE: privacy: a room recording must never signal or overwrite the whole cohort.
test('the recorder in room mode never touches the session recording or the cohort-wide notice', () => {
  const src = read('assets/record.js');
  assert.match(src, /function signal\(on\) \{\n\s*if \(!canSignal\(\)\) return Promise\.resolve\(\);/, 'signal() starts by asking canSignal()');
  assert.match(src, /function canSignal\(\) \{ return !room && /, 'no cohort-wide recording signal from a room');
  const at = src.indexOf("db.from('sessions').update(");
  assert.ok(at > 0);
  assert.match(src.slice(at - 600, at), /if \(m\.groupId\) return roomFile\(/, 'a room recording goes to its room before the session link is written');
});
