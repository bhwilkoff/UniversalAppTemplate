"""plugins.py and the kit's defaults: every app gets the fleet plugin and every skill plugin."""
import json
import sys
import unittest
from pathlib import Path

KIT = Path(__file__).resolve().parents[2] / "kit"
sys.path.insert(0, str(KIT / "tools"))
import plugins  # noqa: E402

CFG = json.loads((KIT / "plugins.json").read_text())
OWN = ["fleet", "app-method", "app-platforms", "app-tv", "app-data", "app-shipping", "app-learning", "app-social"]


class Lists(unittest.TestCase):
    # MEASURES (feature): an app whose list forgets the fleet plugin still gets its guards and skills turned on
    # IF RED (2): hold the merge; cloud sessions, other computers, and copies would work without the guards
    # SEEN RED: fleet-plugin/kit/tools/plugins.py: `[*cfg.get("core", []), *wanted]` -> `[*wanted]`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests/kit -p test_plugin_lists.py -k test_a_list_that_omits_the_fleet_plugin_still_turns_it_on
    def test_a_list_that_omits_the_fleet_plugin_still_turns_it_on(self):
        got = plugins.change({}, ["swiftui-skills@swift-ios-skills"], CFG)["enabledPlugins"]
        for name in OWN:
            self.assertIs(got.get(f"{name}@universal-app-skills"), True, name)

    # MEASURES (feature): an app already set up without it is told to add it, and nothing of its own is turned off
    # IF RED (2): hold the merge; existing apps would never be offered the fleet plugin
    # SEEN RED: fleet-plugin/kit/plugins.json: `    "fleet@universal-app-skills",` -> ``
    # RUN: python3 -m unittest discover -s fleet-plugin/tests/kit -p test_plugin_lists.py -k test_an_app_set_up_without_it_is_offered_it
    def test_an_app_set_up_without_it_is_offered_it(self):
        now = {"enabledPlugins": {f"{n}@universal-app-skills": True for n in OWN if n != "fleet"}}
        got = plugins.change(now, list(now["enabledPlugins"]), CFG)
        self.assertEqual(got["enabledPlugins"], {"fleet@universal-app-skills": True})

    # MEASURES (feature): the owner's plugins keep themselves current on another computer, unless the app says not to
    # IF RED (2): fix before merging; a copy would stay on the version it first installed
    # SEEN RED: fleet-plugin/kit/tools/plugins.py: `register[mine] = {**entry, "autoUpdate": True}` -> `register[mine] = entry`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests/kit -p test_plugin_lists.py -k test_the_marketplace_keeps_itself_current
    def test_the_marketplace_keeps_itself_current(self):
        source = {"source": {"source": "github", "repo": CFG["repo"]}}
        for before, after in ((None, True), (source, True), ({**source, "autoUpdate": False}, None)):
            now = {"extraKnownMarketplaces": {"universal-app-skills": before}} if before else {}
            got = plugins.change(now, [], CFG)["extraKnownMarketplaces"].get("universal-app-skills")
            self.assertEqual(got and got.get("autoUpdate"), after, before)


if __name__ == "__main__":
    unittest.main()
