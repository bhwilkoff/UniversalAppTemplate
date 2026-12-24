"use strict";
const test = require("node:test");
const assert = require("node:assert");
const n = require("../../kit/page/numbers.js");

const DOWNLOADS = { id: "d", name: "Downloads", kind: "sum", digits: 0 };
const cell = (over) => ({ state: "ok", value: 150, prior: 100, days: 28, length: 28, from: "2026-05-01", through: "2026-05-28", ...over });

// MEASURES (copy): a cell with no number says why in words, and only a number read shows a figure
// EXPECTS: fleet-plugin/kit/README.md "A source that was not read is never a zero"
// IF RED (3): stop the release; "not read" and "none" would look the same
// SEEN RED: fleet-plugin/kit/page/numbers.js: `{ off: "Not set up", unread: "Not read"` -> `{ off: "Not set up", unread: "0"`
test("an absent number is written and a zero is drawn", () => {
  assert.deepStrictEqual(n.cellWords({ state: "unread", code: "403" }, DOWNLOADS), { figure: null, note: "Not read (403)" });
  assert.deepStrictEqual(n.cellWords({ state: "off" }, DOWNLOADS), { figure: null, note: "Not set up" });
  assert.deepStrictEqual(n.cellWords(cell({ value: 0, prior: 12 }), DOWNLOADS), { figure: "0", note: "down 100%" });
});

// MEASURES (copy): a change names what it is against, and a number without a whole past gives none
// EXPECTS: fleet-plugin/kit/README.md "A change names the days it is against"
// IF RED (2): hold the merge; a reader could not tell what went up
// SEEN RED: fleet-plugin/kit/page/numbers.js: `if (!span || span.prior == null) return null;` -> `if (!span) return null;`
test("a change is in words with its period", () => {
  assert.match(n.changeWords(cell(), DOWNLOADS), /50%.*28 days/);
  assert.match(n.changeWords(cell({ prior: 4 }), DOWNLOADS), /from 4\b.*28 days/);
  assert.strictEqual(n.changeWords(cell({ prior: undefined }), DOWNLOADS), null);
});

// MEASURES (function): a line breaks at a day that was not read
// IF RED (2): hold the merge; the chart would draw days nobody read
// SEEN RED: fleet-plugin/kit/page/numbers.js: `{ open = false; return; }` -> `{ return; }`
test("a missing day is a gap in the line", () => {
  const { d, alone } = n.linePath([1, 2, null, 4].map((value) => ({ value })), (i) => i, (v) => v);
  assert.strictEqual(d, "M0.0 1.0L1.0 2.0M3.0 4.0");
  assert.deepStrictEqual(alone, [3]);
});

// MEASURES (feature): the first screen compares only what some app has, and names the apps with nothing
// IF RED (2): hold the merge; a fleet with one source would open on a table of empty columns
// SEEN RED: fleet-plugin/kit/page/numbers.js: `.filter((c) => rows.some(` -> `.filter((c) => true || rows.some(`
test("the table holds only columns and apps with a number", () => {
  const app = (id, cells) => ({ id, name: id, kind: "app", numbers: { cells } });
  const data = { number_columns: [{ id: "d" }, { id: "r" }], apps: [app("one", { d: cell(), r: { state: "off" } }), app("two", { d: { state: "off" }, r: { state: "na" } })] };
  const t = n.numbersTable(data);
  assert.deepStrictEqual([t.columns.map((c) => c.id), t.rows.map((a) => a.id), t.none.map((a) => a.id)], [["d"], ["one"], ["two"]]);
  assert.deepStrictEqual(n.numbersTable({ apps: [] }).rows, []);
});

// MEASURES (feature): an app gets a Posts, Stores, and Workflows page only when it has them, and none found still shows
// IF RED (2): hold the merge; a view would vanish, or open empty
// SEEN RED: fleet-plugin/kit/page/numbers.js: `workflows: () => Array.isArray(doc.workflows),` -> `workflows: () => any("workflows"),`
test("the pages an app has", () => {
  const doc = (over) => ({ series: [], groups: ["program", "stores", "workflows"].map((id) => ({ id, name: id })), ...over });
  assert.deepStrictEqual(n.groupsOf(doc({ workflows: [], stores: [{}], posts: [] })).map((g) => g.id), ["stores", "workflows"]);
  assert.deepStrictEqual(n.groupsOf(doc({ workflows: null, posts: [{}] })).map((g) => g.id), ["program"]);
});
