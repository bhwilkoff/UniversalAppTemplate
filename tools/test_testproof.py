#!/usr/bin/env python3
"""The checker refuses tests that cannot fail, and a proof is only a proof when the test's own check fails.

    python3 tools/test_testproof.py

Each case plants a small repository with one product file and one test, then runs the real tool on it.
"""
import os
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

    def tool(self, root, *args, env=None):
        r = subprocess.run([sys.executable, str(TOOL), "--root", str(root), *args], capture_output=True, text=True,
                           env={**os.environ, **(env or {})})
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

    # MEASURES (function): deleting a test file is allowed, not crashed on
    # IF RED (2): hold the merge; nobody could remove a useless test file
    # SEEN RED: tools/testproof.py: `if s is not None else []` -> `if s else tests_in(p, "")`
    def test_a_deleted_test_file_is_not_a_new_test(self):
        root = self.repo("assert(1)\n", name="old.test.js")
        for args in (["add", "."], ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "test"], ["rm", "-q", "old.test.js"]):
            subprocess.run(["git", *args], cwd=root, check=True)
        code, out = self.tool(root, "check")
        self.assertEqual(code, 0, out)
        self.assertIn("no new or changed tests", out)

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
    # SEEN RED: tools/testproof.py: `            if not same:` -> `            if True:`
    def test_an_untouched_test_is_left_alone(self):
        root = self.repo(HEAD + GOOD)
        subprocess.run(["git", "add", "."], cwd=root, check=True)
        subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "old"], cwd=root, check=True)
        (root / "shop.test.js").write_text(HEAD + GOOD + "// a note\n")
        code, out = self.tool(root, "check")
        self.assertEqual(code, 0, out)
        self.assertIn("no new or changed tests", out)

    def committed(self, test):
        root = self.repo(test)
        self.save(root)
        return root

    def save(self, root):
        subprocess.run(["git", "add", "-A"], cwd=root, check=True)
        subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "old"], cwd=root, check=True)

    # MEASURES (function): moving old tests, one file or a folder, asks nobody for cards
    # IF RED (2): hold the merge; tidying a folder would cost a card for every test in it
    # SEEN RED: tools/testproof.py: `for o in was[path] + left if without_card(o)` -> `for o in was[path] if without_card(o)`
    def test_a_moved_test_is_not_a_new_test(self):
        root = self.committed(HEAD + GOOD)
        (root / "tests").mkdir()
        subprocess.run(["git", "mv", "shop.test.js", "tests/basket.test.js"], cwd=root, check=True)
        for how in ([], ["--staged"]):
            code, out = self.tool(root, "check", *how)
            self.assertEqual(code, 0, out)
            self.assertIn("no new or changed tests", out)
        self.save(root)
        code, out = self.tool(root, "check", "--base", "HEAD~1")
        self.assertIn("no new or changed tests", out)

    # MEASURES (function): editing an old test asks for no card, but may not empty it
    # IF RED (2): hold the merge; old tests would cost paperwork, or be hollowed out unseen
    # SEEN RED: tools/testproof.py: `return [why for code, why in found if code not in had]` -> `return []`
    def test_an_old_test_may_change_but_not_go_hollow(self):
        root = self.committed(HEAD + GOOD)
        (root / "shop.test.js").write_text(HEAD + GOOD.replace("2, 3), 5", "2, 4), 6"))
        code, out = self.tool(root, "check")
        self.assertEqual(code, 0, out)
        (root / "shop.test.js").write_text(HEAD + "test('adds the prices', () => { shop.total(2, 3); });\n")
        code, out = self.tool(root, "check")
        self.assertEqual(code, 1, out)
        self.assertIn("checks nothing", out)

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

    # MEASURES (function): a test that only notices a crash is not proved, in JavaScript or Python
    # IF RED (3): stop trusting every proof made since; "it does not throw" would count as a test
    # SEEN RED: tools/testproof.py: `    if not own:` -> `if False:`
    def test_a_thrown_error_is_not_a_proof(self):
        card = CARD.replace("`a - b`", "`{ throw new Error('it failed') }`").replace("`a + b`", "`a + b;`")
        thrown = card.replace("{ throw new Error('it failed') }", "(() => { throw new Error('it failed') })();")
        for body in ("const sum = shop.total(2, 3); assert.ok(sum);", "assert.doesNotThrow(() => shop.total(2, 3)); assert.ok(shop.name);"):
            code, out = self.tool(self.repo(HEAD + thrown + "test('adds', () => { %s });\n" % body), "prove", "shop.test.js")
            self.assertEqual(code, 1, out)
            self.assertIn("thrown before any assertion", out)
        for body in ("assert.ok(shop.total(2, -1) > 0)", "if (shop.total(2, 3) !== 5) throw new Error('wrong sum')"):
            code, out = self.tool(self.repo(HEAD + CARD.replace("a - b", "a * b") + "test('adds', () => { %s });\n" % body), "prove", "shop.test.js")
            self.assertEqual(code, 0, out)
        # The product loaded through a sandbox, so the error comes from no file at all.
        loaded = HEAD.replace("require('./shop.js')", "{}") + "require('node:vm').runInNewContext(require('node:fs').readFileSync('shop.js', 'utf8'), { exports: shop });\n"
        test = loaded + thrown + "test('adds', async () => { const sum = await shop.total(2, 3); assert.ok(sum); });\n"
        for reporter in ("spec", "tap"):
            run = f"// RUN: node --test-reporter={reporter} shop.test.js\n"
            code, out = self.tool(self.repo(test.replace("test('adds'", run + "test('adds'")), "prove", "shop.test.js")
            self.assertEqual(code, 1, out)
            self.assertIn("thrown before any assertion", out)
            own = HEAD + CARD + run + "test('adds', () => { if (shop.total(2, 3) !== 5) throw new Error('wrong sum'); });\n"
            code, out = self.tool(self.repo(own), "prove", "shop.test.js")
            self.assertEqual(code, 0, out)
        python = "import unittest, shop\nclass T(unittest.TestCase):\n%s    def test_adds(self):\n        self.assertEqual(shop.total(2, 3), 5)\nunittest.main()\n"
        for broken, want in (("a - b", 0), ("int('failed')", 1), ("a + b; assert False", 1)):
            mark = "".join("    " + l + "\n" for l in CARD.replace("//", "#").replace("shop.js", "shop.py").replace("a - b", broken).splitlines())
            root = self.repo(python % mark, name="test_shop.py")
            (root / "shop.py").write_text("def total(a, b):\n    sum = a + b\n    return sum\n")
            code, out = self.tool(root, "prove", "test_shop.py")
            self.assertEqual(code, want, out)

    # MEASURES (function): proving one Python test runs that test, and not the rest of its file each time
    # IF RED (2): fix before merging; a change to a much-tested script would outlast CI's time limit
    # SEEN RED: tools/testproof.py: `and "unittest.main(" in src:` -> `and False:`
    def test_a_python_proof_runs_only_its_test(self):
        card = CARD.replace("//", "    #").replace("shop.js", "shop.py")
        root = self.repo("import unittest, shop\nclass T(unittest.TestCase):\n" + card + "    def test_adds(self):\n"
                         "        self.assertEqual(shop.total(2, 3), 5)\n    def test_adds_slowly(self):\n"
                         "        self.fail('another test ran')\nunittest.main()\n", name="test_shop.py")
        (root / "shop.py").write_text("def total(a, b):\n    return a + b\n")
        code, out = self.tool(root, "prove", "test_shop.py", "test_adds")
        self.assertEqual(code, 0, out)
        self.assertIn("1 seen red", out)

    # MEASURES (function): each runner's own words for a failed assertion are known from those for a crash
    # IF RED (3): stop trusting Swift, Kotlin, and C# proofs made since
    # SEEN RED: tools/testproof.py: `return not re.search(r"^\s*(?!Xunit` -> `return True or not re.search(r"^\s*(?!Xunit`
    def test_swift_kotlin_and_csharp_crashes_are_told_apart(self):
        sys.path.insert(0, str(TOOL.parent))
        import testproof
        for lang, asserted, crashed in (
            ("swift", "✘ Test opens() recorded an issue at A.swift:9:9: Expectation failed: a == b\n✘ Test opens() failed after 0.1 seconds.",
                      "✘ Test opens() recorded an issue at A.swift:9:9: Caught error: boom\n✘ Test opens() failed after 0.1 seconds."),
            ("swift", "/A.swift:9: error: -[T.A opens] : XCTAssertEqual failed: (1) is not equal to (2)\nTest Case '-[T.A opens]' failed",
                      "/A.swift:9: error: -[T.A opens] : failed: caught error: boom\nTest Case '-[T.A opens]' failed"),
            ("kt", "A > opens FAILED\n    java.lang.AssertionError at A.kt:9", "A > opens FAILED\n    java.lang.IllegalStateException at P.kt:3\n\nA > shuts FAILED\n    java.lang.AssertionError at A.kt:12"),
            ("cs", "  Failed A.opens [1 s]\n  Error Message:\n   the title is cut off", "  Failed A.opens [1 s]\n  Error Message:\n   System.InvalidOperationException : boom"),
        ):
            test = {"name": "opens", "lang": lang, "whole": False}
            self.assertTrue(testproof.own_check(asserted, test, "A"), asserted)
            self.assertFalse(testproof.own_check(crashed, test, "A"), crashed)

    # MEASURES (function): changing a line that an old card quotes does not turn CI red, and is said
    # IF RED (2): hold the merge; product edits would be blocked by a comment in a test
    # SEEN RED: tools/testproof.py: `if fresh is not None and (path, test["name"]) not in fresh and` -> `if False and`
    def test_an_old_break_is_a_warning(self):
        root = self.committed(HEAD + CARD + GOOD)
        (root / "shop.js").write_text(PRODUCT.replace("a + b", "b + a"))
        code, out = self.tool(root, "prove")
        self.assertEqual(code, 0, out)
        self.assertIn("1 with an old break", out)

    # MEASURES (function): a test this machine cannot prove is named, not passed over
    # IF RED (2): hold the merge; Swift and Kotlin tests would look proved when nothing ran them
    # SEEN RED: tools/testproof.py: `{sum(map(len, left.values())) + len(not_here)} NOT PROVED HERE` -> `all good`
    def test_what_was_not_proved_is_said(self):
        code, out = self.tool(self.repo(HEAD + CARD + GOOD), "prove", "--runner", "python3")
        self.assertEqual(code, 0, out)
        self.assertIn("1 NOT PROVED HERE", out)
        self.assertIn("need `node shop.test.js`", out)

    # MEASURES (function): a test that cannot run on this computer does not hold a push, and is named; CI still fails it
    # IF RED (2): hold the merge; a new owner with no test browser could not push a change to a page
    # SEEN RED: tools/testproof.py: `green[cmd][0] == NOT_HERE and not` -> `False and not`
    # RUN: python3 tools/test_testproof.py -k test_a_test_this_computer_cannot_run_is_left_to_ci
    def test_a_test_this_computer_cannot_run_is_left_to_ci(self):
        root = self.repo(HEAD + CARD + GOOD + "console.log('no browser here'); process.exit(75);\n")
        code, out = self.tool(root, "prove", env={"CI": ""})
        self.assertEqual(code, 0, out)
        self.assertIn("1 NOT PROVED HERE", out)
        self.assertRegex(out, r"(?m)^SKIP .*no browser here")
        self.assertEqual(self.tool(root, "prove", env={"CI": "true"})[0], 1)

    # MEASURES (function): code that no longer loads is not taken for a test that noticed
    # IF RED (3): stop trusting every proof made since; any typo would count as a proof
    # SEEN RED: tools/testproof.py: `if NOT_BUILT.search(out) and (test["whole"] or not own):` -> `if False:`
    def test_a_break_that_does_not_load_is_not_a_proof(self):
        card = CARD.replace("`a - b`", "`a +* b`")
        test = "test('adds the prices', () => { const s = require('./shop.js'); assert.strictEqual(s.total(2, 3), 5); });\n"
        head = HEAD.replace(", shop = require('./shop.js')", "")
        code, out = self.tool(self.repo(head + card + test), "prove", "shop.test.js")
        self.assertEqual(code, 1, out)
        self.assertIn("does not build", out)


if __name__ == "__main__":
    unittest.main()
