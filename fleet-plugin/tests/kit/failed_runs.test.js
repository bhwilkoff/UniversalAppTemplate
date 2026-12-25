"use strict";
const test = require("node:test");
const assert = require("node:assert");
const f = require("../../kit/page/fleet.js");

const NOW = new Date("2026-06-30T18:00:00Z");
const repo = (name, ours, top) => ({ repository: `a/${name.toLowerCase()}`, name, app: name.toLowerCase(), ours, not_started: 0, top });
const data = (ours, extra = {}) => ({ apps: [], week_config: { time_zone: "America/Denver" },
  failed_runs: { target: 5, days: [{ date: "2026-06-29", ours, not_started: 1,
    repositories: [repo("One", 1, "Tests"), repo("Two", ours - 1, "Android Build")] }] }, ...extra });
const items = (d) => f.attention(d, NOW).filter((i) => i.rule === "failed-runs");

// MEASURES (feature): one failure over the target is named with where most came from, and at the target nothing is said
// IF RED (2): hold the merge; a regression would pass unnoticed, or the page would nag at a met target
// SEEN RED: fleet-plugin/kit/page/fleet.js: `y.ours <= f.target` -> `y.ours < f.target`
// EXPECTS (copy): fleet-plugin/kit/README.md, "6 failed runs yesterday, over the target of 5. Most: Two, Android Build."
test("the rule fires at target + 1 and not at target", () => {
  assert.deepStrictEqual(items(data(6)).map((i) => [i.app, i.message]),
    [["two", "6 failed runs yesterday, over the target of 5. Most: Two, Android Build."]]);
  assert.deepStrictEqual(items(data(5)), []);
});

// MEASURES (feature): a fresh fleet, and a day nobody read, say "Not measured" and never 0
// IF RED (3): stop the release; a fleet with no reading would claim no failures
// SEEN RED: fleet-plugin/kit/page/fleet.js: `got == null ? "Not measured" : got` -> `got || 0`
test("a fresh fleet draws Not measured", () => {
  const fresh = f.failedRuns({ apps: [], failed_runs: { target: 5 } }, NOW);
  assert.strictEqual(f.failedRunsSentence(fresh), "Failed runs yesterday: Not measured. Target: 5 or fewer.");
  assert.strictEqual(fresh.bars.length, 14);
  assert.deepStrictEqual(fresh.bars.filter((b) => b.ours !== null || b.over), []);
});

// MEASURES (function): yesterday is the reader's yesterday, so old data is not passed off as yesterday's
// IF RED (2): hold the merge; a stopped collector would keep showing one good day
// SEEN RED: fleet-plugin/kit/page/fleet.js: `const yesterday = day(addDays(today, -1));` -> `const yesterday = (f.days || []).at(-1) || day(today);`
test("yesterday is by the clock, not the newest day held", () => {
  const later = f.failedRuns(data(3), new Date("2026-07-02T18:00:00Z"));
  assert.strictEqual(later.yesterday.ours, null);
  assert.strictEqual(f.failedRuns(data(3), NOW).yesterday.ours, 3);
});
