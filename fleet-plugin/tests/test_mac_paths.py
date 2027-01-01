"""fleet-plugin-mac.yml boots its Mac for everything its tests read, and not for the fleet page."""
import ast
import fnmatch
import re
import unittest

from helpers import PLUGIN

REPO = PLUGIN.parent
WORKFLOW = (REPO / ".github/workflows/fleet-plugin-mac.yml").read_text()


class MacPaths(unittest.TestCase):
    def setUp(self):
        block = re.search(r"paths: &mac\n((?:      - '[^']+'\n)+)", WORKFLOW).group(1)
        self.assertIn("paths: *mac", WORKFLOW, "the pull request uses the push's list")
        self.paths = re.findall(r"'([^']+)'", block)

    def boots(self, path):
        return any(fnmatch.fnmatchcase(path, p.replace("**", "*")) for p in self.paths)

    # MEASURES (function): a change to the code the guards' Mac tests run is tested on a Mac
    # IF RED (2): add the file to the workflow's paths; a guard could break on the owner's Mac unseen
    # SEEN RED: .github/workflows/fleet-plugin-mac.yml: `- 'fleet-plugin/scripts/**'` -> `- 'fleet-plugin/scripts/leftovers.py'`
    # SOURCE RULE: GitHub reads the paths list; no run shows a missing entry.
    def test_every_module_the_mac_tests_import_boots_it(self):
        roots = (PLUGIN / "tests", PLUGIN / "scripts", PLUGIN / "scripts/mac")
        todo = [PLUGIN / "tests" / f"{n}.py" for n in re.findall(r"\btest_\w+|ci_real_stop", " ".join(
            line for line in WORKFLOW.splitlines() if "run: python3" in line))]
        self.assertGreaterEqual(len(set(todo)), 3)
        seen = set()
        while todo:
            path = todo.pop()
            if path in seen:
                continue
            seen.add(path)
            for node in ast.walk(ast.parse(path.read_text())):
                names = [a.name for a in node.names] if isinstance(node, (ast.Import, ast.ImportFrom)) else []
                if isinstance(node, ast.ImportFrom) and node.module:
                    names.append(node.module)
                todo += [r / f"{n.split('.')[-1]}.py" for n in names for r in roots
                         if (r / f"{n.split('.')[-1]}.py").is_file()]
        missed = [p.relative_to(REPO).as_posix() for p in seen if not self.boots(p.relative_to(REPO).as_posix())]
        self.assertEqual(missed, [])

    # MEASURES (function): the fleet page changes with no wait for a Mac; the guards' files still get one
    # IF RED (2): fix the paths list
    # SEEN RED: .github/workflows/fleet-plugin-mac.yml: `- 'fleet-plugin/agents/**'` -> `- 'fleet-plugin/**'`
    # SOURCE RULE: GitHub reads the paths list; no run shows a missing entry.
    def test_the_files_they_open_boot_it_and_the_page_does_not(self):
        for path in [*(PLUGIN / "agents").glob("*.md"), PLUGIN / "hooks/hooks.json", PLUGIN / "hooks/table.json", *(PLUGIN / "scripts").rglob("*.py")]:
            self.assertTrue(self.boots(path.relative_to(REPO).as_posix()), path)
        for path in (PLUGIN / "kit").rglob("*"):
            self.assertFalse(self.boots(path.relative_to(REPO).as_posix()), path)


if __name__ == "__main__":
    unittest.main()
