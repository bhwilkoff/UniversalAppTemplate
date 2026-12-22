#!/usr/bin/env python3
"""The checker refuses tests that cannot fail, and a proof is only a proof when the test's own check fails.

    python3 tools/test_testproof.py

Each case plants a small repository with one product file and one test, then runs the real tool on it.
"""
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

TOOL = Path(__file__).resolve().parent / "testproof.py"

PRODUCT = "exports.total = (a, b) => a + b;\nexports.name = 'Shop';\n"
CARD = """// MEASURES (function): the total a person is asked to pay
// IF RED (3): stop the release; people would be charged the wrong amount
// SEEN RED: shop.js: `a + b` -> `a - b`
"""
HEAD = "const test = require('node:test'), assert = require('node:assert'), shop = require('./shop.js');\n"
GOOD = "test('adds the prices', () => { assert.strictEqual(shop.total(2, 3), 5); });\n"


class TestProof(unittest.TestCase):
    def repo(self, test, name="shop.test.js", product=PRODUCT, **files):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        (root / "shop.js").write_text(product)
        (root / "GUIDE.md").write_text("Prices are plain. Say what it costs.\n")
        for args in (["init", "-q"], ["add", "."], ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "start"]):
            subprocess.run(["git", *args], cwd=root, check=True)
        (root / name).write_text(test)
        return root

    def tool(self, root, *args):
        r = subprocess.run([sys.executable, str(TOOL), "--root", str(root), *args], capture_output=True, text=True)
        return r.returncode, r.stdout + r.stderr

    def refused(self, words, test, **kw):
        code, out = self.tool(self.repo(test, **kw), "check")
        self.assertEqual(code, 1, out)
        self.assertIn(words, out)

    # MEASURES (function): a good test is let through, so the check is not in everyone's way
    # IF RED (2): hold the merge; every commit in every app would be stopped
    # SEEN RED: tools/testproof.py: `if n != 1:` -> `if n != 2:`
    def test_a_test_with_its_card_passes(self):
        code, out = self.tool(self.repo(HEAD + CARD + GOOD), "check")
        self.assertEqual(code, 0, out)
        self.assertIn("1 new or changed tests", out)

    # MEASURES (function): a test that checks nothing never counts as a test
    # IF RED (2): hold the merge; suites fill again with tests that cannot fail
    # SEEN RED: tools/testproof.py: `if not states and not FAILS.search(inner) and not called:` -> `if False:`
    def test_a_test_that_checks_nothing_is_refused(self):
        self.refused("checks nothing", HEAD + CARD + "test('adds', () => { console.log(shop.total(2, 3)); });\n")

    # MEASURES (function): a test that only asks whether something exists never counts as a test
    # IF RED (2): hold the merge; suites fill again with tests that cannot fail
    # SEEN RED: tools/testproof.py: `all(weak(*s, lang) for s in states)` -> `False`
    def test_a_test_that_something_exists_is_refused(self):
        self.refused("only checks that something exists", HEAD + CARD + "test('adds', () => { assert(typeof shop.total === 'function'); });\n")

    # MEASURES (function): a test that matches the source, not the behavior, is refused unless it says why
    # IF RED (2): hold the merge; a rename turns tests red and a real break does not
    # SEEN RED: tools/testproof.py: `if "SOURCE RULE" not in (card or {}):` -> `if False:`
    def test_a_test_of_source_text_needs_a_reason(self):
        test = "const src = require('node:fs').readFileSync('shop.js', 'utf8');\n%stest('adds', () => { assert.match(src, /a \\+ b/); });\n"
        self.refused("matches source text", HEAD + test % CARD)
        code, out = self.tool(self.repo(HEAD + test % (CARD + "// SOURCE RULE: the sum is written once\n")), "check")
        self.assertEqual(code, 0, out)

    # MEASURES (function): a new test with no card is named, with what is missing
    # IF RED (2): hold the merge; nobody could say what a red test means
    # SEEN RED: tools/testproof.py: `bad += bool(found)` -> `bad += 0`
    def test_a_test_with_no_card_is_refused(self):
        self.refused("needs `MEASURES", HEAD + GOOD)

    # MEASURES (function): a test nobody would act on is sent to be deleted
    # IF RED (1): fix it when this file is next touched
    # SEEN RED: tools/testproof.py: `elif level[1] == "0":` -> `elif False:`
    def test_level_zero_is_refused(self):
        self.refused("delete it", HEAD + CARD.replace("(3)", "(0)") + GOOD)

    # MEASURES (function): a design or copy test names a document that really says what it checks
    # IF RED (2): hold the merge; tests would hold the app to somebody's guess
    # SEEN RED: tools/testproof.py: `if doc is None or squash(m[2]) not in squash(doc):` -> `if False:`
    def test_a_copy_test_quotes_a_document(self):
        card = CARD.replace("(function)", "(copy)")
        self.refused("needs `EXPECTS", HEAD + card + GOOD)
        self.refused("does not say", HEAD + card + '// EXPECTS: GUIDE.md "Be cheerful"\n' + GOOD)
        code, out = self.tool(self.repo(HEAD + card + '// EXPECTS: GUIDE.md "Say what it costs."\n' + GOOD), "check")
        self.assertEqual(code, 0, out)

    # MEASURES (function): copy can keep improving, because no test pins one whole sentence
    # IF RED (2): hold the merge; better sentences would be blocked by old ones
    # SEEN RED: tools/testproof.py: `if kind[1] == "copy":` -> `if False:`
    def test_a_copy_test_may_not_freeze_a_sentence(self):
        card = CARD.replace("(function)", "(copy)") + '// EXPECTS: GUIDE.md "Say what it costs."\n'
        self.refused("freezes one sentence", HEAD + card + "test('says', () => { assert.strictEqual(shop.name, 'Your basket is empty right now, friend'); });\n")

    # MEASURES (function): an old test nobody touched does not stop a commit
    # IF RED (2): hold the merge; no app could adopt the standard without rewriting every test first
    # SEEN RED: tools/testproof.py: `if (t["name"], without_card(t)) not in old]` -> `if True]`
    def test_an_untouched_test_is_left_alone(self):
        root = self.repo(HEAD + GOOD)
        subprocess.run(["git", "add", "."], cwd=root, check=True)
        subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "old"], cwd=root, check=True)
        (root / "shop.test.js").write_text(HEAD + GOOD + "// a note\n")
        code, out = self.tool(root, "check")
        self.assertEqual(code, 0, out)

    # MEASURES (function): a proof means the test failed at its own check with the feature broken
    # IF RED (3): stop trusting every proof made since; the standard rests on this
    # SEEN RED: tools/testproof.py: `target.write_text(kept.replace(br["old"], br["new"]))` -> `target.write_text(kept)`
    def test_a_good_test_is_seen_red(self):
        root = self.repo(HEAD + CARD + GOOD)
        code, out = self.tool(root, "prove", "shop.test.js")
        self.assertEqual(code, 0, out)
        self.assertIn("1 seen red", out)
        self.assertEqual((root / "shop.js").read_text(), PRODUCT, "the checkout was edited")

    # MEASURES (function): a test that still passes with the feature broken is not proved
    # IF RED (3): stop trusting every proof made since; the standard rests on this
    # SEEN RED: tools/testproof.py: `if not hits:` -> `if False:`
    def test_a_test_that_survives_the_break_is_not_proved(self):
        code, out = self.tool(self.repo(HEAD + CARD + "test('adds', () => { assert.strictEqual(shop.name, 'Shop'); });\n"), "prove", "shop.test.js")
        self.assertEqual(code, 1, out)
        self.assertIn("SURVIVED", out)

    # MEASURES (function): code that no longer loads is not taken for a test that noticed
    # IF RED (3): stop trusting every proof made since; any typo would count as a proof
    # SEEN RED: tools/testproof.py: `if NOT_BUILT.search(out):` -> `if False:`
    def test_a_break_that_does_not_load_is_not_a_proof(self):
        card = CARD.replace("`a - b`", "`a +* b`")
        test = "test('adds the prices', () => { const s = require('./shop.js'); assert.strictEqual(s.total(2, 3), 5); });\n"
        head = HEAD.replace(", shop = require('./shop.js')", "")
        code, out = self.tool(self.repo(head + card + test), "prove", "shop.test.js")
        self.assertEqual(code, 1, out)
        self.assertIn("does not build", out)


if __name__ == "__main__":
    unittest.main()
