"""routes.json: every skill has a row, and the rows name what the work needs."""
import json
import re
import subprocess
import sys
import unittest
from pathlib import Path

from helpers import PLUGIN, SCRIPTS, Case

sys.path.insert(0, str(SCRIPTS))
import skill_routes  # noqa: E402

TEMPLATE = PLUGIN.parent
SKILLS = TEMPLATE / ".claude" / "skills"
DATA = json.loads((PLUGIN / "routes.json").read_text())
ROUTER = skill_routes.Router(DATA)
KUI = {"screen", "review", "system"}         # the killer-ui commands that do a design skill's job
OLDER_APPLE_NAMES = {"callkit-voip", "cloudkit-sync", "codable-patterns", "eventkit-calendar", "homekit-matter",
                     "ios-security", "live-activities", "mapkit-location", "metrickit-diagnostics", "musickit-audio",
                     "passkit-wallet", "pencilkit-drawing", "photos-camera-media", "realitykit-ar"}


def own_skills():
    """(name, description) of each skill of the owner's that a model may load by itself."""
    sys.path.insert(0, str(TEMPLATE / "tools"))
    from test_skill_descriptions import description
    outside = json.loads((SKILLS / "OUTSIDE-SKILLS.json").read_text())
    theirs = set(re.findall(r'"([\w-]+)"', json.dumps(outside)))
    for path in sorted(SKILLS.glob("*/SKILL.md")):
        if "disable-model-invocation: true" not in path.read_text() and path.parent.name not in theirs:
            yield path.parent.name, description(path)


def routed_names():
    """Every name the table answers to: a row, another name for one, or an Apple bundle's skill."""
    return {r["skill"] for r in DATA["routes"]} | set(ROUTER.home)


@unittest.skipUnless(SKILLS.is_dir(), "the plugin build has no skills beside it")
class EverySkill(unittest.TestCase):
    # MEASURES (function): a skill added without a row, which no agent would ever be told about, is caught
    # IF RED (2): add the row in the same pull request
    # SEEN RED: fleet-plugin/routes.json: `{"skill": "app-sunset-playbook",` -> `{"skill": "app-sunset-playbok",`
    def test_every_skill_has_a_route(self):
        routed = {r["skill"] for r in DATA["routes"]}
        missing = [p.parent.name for p in sorted(SKILLS.glob("*/SKILL.md"))
                   if "disable-model-invocation: true" not in p.read_text() and p.parent.name not in routed]
        self.assertEqual(missing, [])

    # MEASURES (function): a brief that uses a skill's own trigger words is told about that skill
    # IF RED (2): widen that row's words; the skill would sit unused for the work it was written for
    # SEEN RED: fleet-plugin/routes.json: `"words": ["roku", "brightscript", "scenegraph"]` -> `"words": ["zzz"]`
    def test_each_route_answers_to_its_own_skill(self):
        missed = []
        for name, text in own_skills():
            triggers = text.split("Triggers:")[-1] if "Triggers:" in text else ""
            if triggers and name not in [s for s, _ in ROUTER.for_brief("", triggers)]:
                missed.append(name)
        self.assertEqual(missed, [])

    # MEASURES (function): an Apple skill the template once held a copy of, and now installs from its author, still has a row
    # IF RED (2): add it to `swift.plugins` or as a `same_as` row in the same pull request
    # SEEN RED: fleet-plugin/routes.json: `"ios-hardware-skills@swift-ios-skills": ["accessorysetupkit",` -> `"ios-hardware-skills@swift-ios-skills": [`
    def test_every_outside_skill_has_a_route(self):
        sources = json.loads((SKILLS / "OUTSIDE-SKILLS.json").read_text())["sources"].values()
        named = {s for source in sources for s in source.get("formerly_copied", [])}
        self.assertEqual(sorted(named - routed_names()), [])

    # MEASURES (function): a skill installed here from a marketplace the template uses, or a name all-ios-skills
    # 2.0.0 installs under, has a row. CI has nothing installed, so there the older names are what it checks.
    # IF RED (2): give it a row: its own, or `same_as` when it is another name for a routed skill
    # SEEN RED: fleet-plugin/routes.json: `{"skill": "callkit-voip",` -> `{"skill": "callkit-voipx",`
    def test_every_installed_skill_has_a_route(self):
        ours = json.loads((TEMPLATE / ".claude" / "settings.json").read_text())["extraKnownMarketplaces"]
        present = {p.parent.name for key, folder in skill_routes.installs().items() if key.split("@")[-1] in ours
                   for p in folder.glob("skills/*/SKILL.md") if "disable-model-invocation: true" not in p.read_text()}
        self.assertEqual(sorted((present | OLDER_APPLE_NAMES) - routed_names()), [])


class Table(unittest.TestCase):
    # MEASURES (function): a write to a real file calls for the skill that holds that file's lessons, and no other
    # IF RED (2): fix the row or the matching; agents would be refused for the wrong skill, or not at all
    # SEEN RED: fleet-plugin/routes.json: `"need": ["worker/src/**",` -> `"need": ["workerx/src/**",`
    def test_real_files(self):
        for path, text, need, hint in (
                ("roku/components/Home.brs", "", ["roku-brightscript-app"], []),
                ("apple/tvOS/ContentView_tvOS.swift", "import SwiftUI\nvar body: some View {",
                 ["tvos-platform-patterns", "ten-foot-detail-design", "swiftui-patterns"], []),
                ("apple/iOS/Health.swift", "import HealthKit", ["ios-production-gotchas", "healthkit"], []),
                ("js/app.js", "x.innerHTML = y", ["web-platform-patterns", "mobile-first-density-design"], []),
                ("css/styles.css", "", ["web-platform-patterns", "mobile-first-density-design"], []),
                ("js/read-ui.js", "const f = el('input', {});",
                 ["web-platform-patterns", "mobile-first-density-design"], []),
                ("js/list.js", "row = document.createElement('li')",
                 ["web-platform-patterns", "mobile-first-density-design"], []),
                ("about/index.html", "", ["web-platform-patterns", "mobile-first-density-design"], []),
                ("js/join.js", "return `<input value=${link}>`", ["web-platform-patterns", "mobile-first-density-design"], []),
                ("windows/App/Views/Board.cs", "", ["windows-production-gotchas", "mobile-first-density-design"], []),
                ("tools/find.py", "re.search(': some View', s); x = '<button>'", [], []),
                ("worker/src/index.js", "", ["zero-cost-hosted-backend"], []),
                (".github/workflows/ci.yml", "", ["ci-fleet-engineering"], []),
                ("android/app/src/main/java/x/ui/HomeScreen.kt", "@Composable fun",
                 ["android-production-gotchas", "mobile-first-density-design"], []),
                ("DECISIONS.md", "", [], ["architectural-decision-log"]),
                ("assets/vendor/three.min.js", "", [], []),
                ("README.md", "", [], [])):
            self.assertEqual(ROUTER.for_path(path, text), (need, hint), path)

    # MEASURES (function): a brief or a person's words call for the skill of that work, and everyday words call for none
    # IF RED (2): tighten or widen the row's words
    # SEEN RED: fleet-plugin/routes.json: `"prompt_words": ["\\bdesign(ed|ing)?\\b",` -> `"prompt_words": ["\\bzzz\\b",`
    def test_briefs_and_prompts(self):
        for title, text, want in (
                ("Fix the Roku home row focus", "In roku/components/Home.brs the focus jumps.", ["roku-brightscript-app"]),
                ("Restyle the settings screen", "The layout looks cluttered. Edit css/settings.css.",
                 ["mobile-first-density-design"]),
                ("Add sign-in", "Google OAuth with PKCE and a refresh token in the iPhone app.", ["installed-app-oauth"]),
                ("Play release", "Upload the AAB to the internal track and start a staged rollout.", ["play-cli-submission"]),
                ("Summarize yesterday", "Read the log and list the errors.", [])):
            self.assertEqual([s for s, _ in ROUTER.for_brief(title, text)], want, title)
        for words, want in (("This looks terrible on my phone", ["mobile-first-density-design"]),
                            ("Can you work on the design here", ["mobile-first-density-design"]),
                            ("What time is it?", []), ("Ship it", [])):
            self.assertEqual([s for s, _ in ROUTER.for_brief(words, words, prompt=True, limit=2)], want, words)

    # MEASURES (function): an agent is told at most three skills, and never two that do the same job
    # IF RED (2): hold the release; agents would be handed a pile of design skills and load none
    # SEEN RED: fleet-plugin/scripts/skill_routes.py: `if score >= 4 and group not in groups and ` -> `if score >= 4 and `
    def test_at_most_one_of_a_group_and_at_most_three(self):
        brief = ("Redesign the layout: cluttered hierarchy and density. New app icon, accent color, and brand colors. "
                 "An empty state, a loading state, and offline. A Cloudflare worker with a D1 migration and Supabase. "
                 "Play Console staged rollout of the AAB. A Roku channel in BrightScript.")
        named = [s for s, _ in ROUTER.for_brief(brief, brief)]
        groups = [next(r["group"] for r in ROUTER.rows if r["skill"] == s) for s in named]
        self.assertEqual(len(named), 3, named)
        self.assertEqual(len(set(groups)), 3, named)

    # MEASURES (function): the table holds no pattern that cannot be read, no doubled row, and no unknown stand-in
    # IF RED (2): fix the row; one bad pattern turns the whole skill guard off
    # SEEN RED: fleet-plugin/routes.json: `"satisfied_by": ["store-submission-playbook"]` -> `"satisfied_by": ["store-playbook"]`
    def test_the_table_is_whole(self):
        skills = [r["skill"] for r in DATA["routes"]]
        self.assertEqual(sorted(skills), sorted(set(skills)))
        for r in DATA["routes"]:
            for other in [*r.get("satisfied_by", []), *([r["same_as"]] if "same_as" in r else [])]:
                self.assertIn(other, set(skills) | set(ROUTER.home) | KUI, r["skill"])
            for pattern in [*r.get("words", []), *r.get("prompt_words", []), *r.get("code", [])]:
                re.compile(pattern)

    # MEASURES (function): loading a skill by its author's older name counts as loading the current one
    # IF RED (2): fix the `same_as` row; an agent that loaded the skill would still be refused
    # SEEN RED: fleet-plugin/routes.json: `"same_as": "callkit"` -> `"same_as": "cloudkit"`
    def test_older_names_count(self):
        self.assertTrue(ROUTER.met("callkit", {ROUTER.name("all-ios-skills:callkit-voip")}))

    # MEASURES (function): every Apple framework skill the table can name has the bundle that loads it
    # IF RED (2): add the skill to its bundle; agents would be told a name that does not load
    # SEEN RED: fleet-plugin/routes.json: `"cloudkit", "contacts-framework", "eventkit", "financekit", "healthkit",` -> `"cloudkit", "contacts-framework", "eventkit", "financekit",`
    def test_the_swift_map_is_whole(self):
        swift = DATA["swift"]
        home = {s for names in swift["plugins"].values() for s in names}
        named = {*swift["imports"].values(), *swift["code"].values(), *swift["words"].values()}
        self.assertEqual(named - home, set())


class ForDiff(Case):
    # MEASURES (feature): a reviewer asking about a branch is given the skill its changes need and where to read it
    # IF RED (2): fix before release; reviewers would judge a diff without the skill
    # SEEN RED: fleet-plugin/scripts/skill_routes.py: `        out(f"{skill}: {found[1] if found and found[1] else 'not installed here'}")` -> `        out(skill)`
    def test_for_diff_names_the_skill_and_its_file(self):
        repo = self.tmp / "repo"
        skill = repo / ".claude" / "skills" / "roku-brightscript-app" / "SKILL.md"
        skill.parent.mkdir(parents=True)
        skill.write_text("x")

        def git(*args):
            subprocess.run(["git", "-C", str(repo), *args], check=True, env=self.env, capture_output=True)
        git("init", "-q", "-b", "main")
        git("add", "-A")
        git("commit", "-qm", "one")
        base = subprocess.run(["git", "-C", str(repo), "rev-parse", "HEAD"], capture_output=True, text=True,
                              env=self.env).stdout.strip()
        (repo / "roku" / "components").mkdir(parents=True)
        (repo / "roku" / "components" / "A.brs").write_text("sub x()\nend sub\n")
        git("add", "-A")
        git("commit", "-qm", "two")
        r = subprocess.run([sys.executable, str(SCRIPTS / "skill_routes.py"), "for-diff", base], cwd=repo, env=self.env,
                           capture_output=True, text=True, timeout=60)
        self.assertIn(f"roku-brightscript-app: {skill}", r.stdout, r.stderr)
        self.assertIn("roku/components/A.brs", r.stdout)


if __name__ == "__main__":
    unittest.main()
