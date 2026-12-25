"use strict";
const test = require("node:test");
const assert = require("node:assert");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const f = require("../../kit/page/fleet.js");

const NOW = new Date("2026-06-30T18:00:00Z");
const repo = (name, ours, top) => ({ repository: `a/${name.toLowerCase()}`, name, app: name.toLowerCase(), ours, not_started: 0, top });
const data = (ours, extra = {}) => ({ apps: [], week_config: { time_zone: "America/Denver" },
  failed_runs: { target: 5, days: [{ date: "2026-06-29", ours, not_started: 1,
    repositories: [repo("One", 1, "Tests"), repo("Two", ours - 1, "Android Build")] }] }, ...extra });
/* The first screen as the page draws it, on a document that only remembers what was put in it. */
function drawnText(d) {
  const node = (tag) => ({ nodeType: 1, tag, children: [], attrs: {}, textContent: "", className: "",
    append(...k) { this.children.push(...k); }, replaceChildren(...k) { this.children = k; },
    setAttribute(k, v) { this.attrs[k] = v; }, addEventListener() {}, querySelector: () => null });
  const byId = {};
  const context = { Date: class extends Date { constructor(...a) { super(...(a.length ? a : [NOW.getTime()])); } static now() { return NOW.getTime(); } },
    console, location: { hash: "#/" }, setTimeout, window: { addEventListener() {}, scrollTo() {} },
    document: { getElementById: (id) => (byId[id] = byId[id] || node(id)), createElement: node, createElementNS: (_, t) => node(t),
      createTextNode: (t) => ({ nodeType: 3, textContent: String(t), children: [] }), querySelector: () => null },
    fetch: async (url) => ({ ok: url.endsWith("fleet.json"), status: url.endsWith("fleet.json") ? 200 : 404, json: async () => d }),
    FleetNumbers: () => ({ fleetNumbers: () => null }) };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "..", "kit", "page", "fleet.js"), "utf8"), context);
  return new Promise((done) => setImmediate(() => {
    const read = (n) => (typeof n === "string" ? n : n ? [n.textContent || "", ...(n.children || []).map(read)].join(" ") : "");
    done(read(byId.main));
  }));
}
const items = (d) => f.attention(d, NOW).filter((i) => i.rule === "failed-runs");

// MEASURES (feature): one failure over the target is named with where most came from, and at the target nothing is said
// IF RED (2): hold the merge; a regression would pass unnoticed, or the page would nag at a met target
// SEEN RED: fleet-plugin/kit/page/fleet.js: `got <= f.target` -> `got < f.target`
// EXPECTS (copy): fleet-plugin/kit/README.md "6 failed runs yesterday, over the target of 5. Most: Two, Android Build."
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

// MEASURES (copy): a number read before the day ended says until when, and a whole day says no time
// IF RED (3): stop the release; a morning's count would pass as the whole day's
// SEEN RED: fleet-plugin/kit/page/fleet.js: `<= yesterday.date;` -> `< yesterday.date;`
// EXPECTS (copy): fleet-plugin/kit/README.md "as of 8:59 PM"
test("a part day says as of", () => {
  const at = (read_at) => { const d = data(3); d.failed_runs.read_at = read_at; return f.failedRunsSentence(f.failedRuns(d, NOW)); };
  assert.match(at("2026-06-30T02:59:00Z"), /: 3, as of 8:59 PM\./);       // 8:59 PM on the 29th in Denver
  assert.doesNotMatch(at("2026-06-30T12:00:00Z"), /as of/);
});

// MEASURES (feature): with one repository unread, the rest being over the target is still said, as a floor
// IF RED (2): hold the merge; one broken repository would silence the alert
// SEEN RED: fleet-plugin/kit/page/fleet.js: `const got = y.ours == null ? y.at_least : y.ours;` -> `const got = y.ours;`
// EXPECTS (copy): fleet-plugin/kit/README.md "At least"
test("a gap still raises the alert at its floor", () => {
  const d = data(3);
  // Two could not be read, so One is not known to have failed most.
  d.failed_runs.days[0] = { date: "2026-06-29", ours: null, at_least: 12, repositories: [repo("One", 6, "Lint"), repo("Two", null, null)] };
  assert.deepStrictEqual(items(d).map((i) => i.message), ["At least 12 failed runs yesterday, over the target of 5."]);
});

// MEASURES (feature): opening the block on the first screen says the over-target sentence, even when the fleet's own repository, which has no page, failed most
// IF RED (2): hold the merge; the alert would be shown nowhere
// SEEN RED: fleet-plugin/kit/page/fleet.js: `failedRunsAttention(data).map(` -> `[].map(`
// EXPECTS (copy): fleet-plugin/kit/README.md "opening it says so"
test("the first screen's block says the sentence", async () => {
  const d = data(8, { apps: [{ id: "one", name: "One", kind: "app" }], collected_at: NOW.toISOString() });
  d.failed_runs.days[0].repositories = [{ repository: "a/fleet", name: "Fleet", app: "fleet", ours: 8, not_started: 0, top: "Collect" }];
  const text = await drawnText(d);
  assert.ok(text.includes("8 failed runs yesterday, over the target of 5. Most: Fleet, Collect."), text);
});
