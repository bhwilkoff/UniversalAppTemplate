"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const f = require("../../kit/page/fleet.js");
const template = path.join(__dirname, "..", "..", "..");

// MEASURES (feature): "Get your own" shows on the fleet that offers it and on nobody else's page
// IF RED (2): hold the merge; a stranger's page would advertise the kit as theirs
// SEEN RED: fleet-plugin/kit/page/fleet.js: `data.offer_kit === true` -> `data.offer_kit !== false`
test("only a fleet that offers the kit has the view", () => {
  assert.strictEqual(f.offersKit({ offer_kit: true }), true);
  assert.strictEqual(f.offersKit({ apps: [] }), false);
});

// MEASURES (function): what a person copies from the page runs in a copy of the template
// IF RED (2): hold the merge; the first thing a newcomer types would fail
// SEEN RED: fleet-plugin/kit/page/fleet.js: `command: "python3 tools/new_app.py"` -> `command: "python3 tools/newapp.py"`
test("the copied commands exist in the template and the plugin", () => {
  const [first, second] = f.OFFER.steps.map((s) => s.command);
  assert.ok(fs.existsSync(path.join(template, first.replace("python3 ", ""))), first);
  const [plugin, command] = second.slice(1).split(":");
  const manifest = JSON.parse(fs.readFileSync(path.join(template, "fleet-plugin/.claude-plugin/plugin.json"), "utf8"));
  assert.strictEqual(plugin, manifest.name);
  assert.ok(fs.existsSync(path.join(template, "fleet-plugin/commands", `${command}.md`)), second);
});
