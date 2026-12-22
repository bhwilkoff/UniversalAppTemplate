"""The agent's browser stays out of the owner's way, and does what a person's does.

    python3 tools/test_agentweb.py

Headless only, local pages only. The browser tests are skipped, and say so, on a
machine without Chrome for Testing (python3 tools/agentweb.py install).
"""
import json
import os
import plistlib
import re
import signal
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path

TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS.parent
TMP = Path(tempfile.mkdtemp(prefix="test-agentweb-")).resolve()
os.environ.update(DEVICE_LEASE_DIR=str(TMP / "leases"), TMPDIR=str(TMP), AGENT_PROFILE_DIR=str(TMP / "profiles"), AGENT_BROWSER_OFFLINE="1")
os.environ.pop("DEVICE_LEASE_HOLDER_PID", None)
tempfile.tempdir = str(TMP)
sys.path.insert(0, str(TOOLS))
import agentweb  # noqa: E402
import devlease  # noqa: E402

HAVE = bool(agentweb.find()) and os.path.exists(agentweb.find())
needs_browser = unittest.skipUnless(HAVE, "Chrome for Testing is not installed")
PAGE = TMP / "page.html"
PAGE.write_text("""<!doctype html><meta name=viewport content="width=device-width"><h1>Room</h1>
<input id=name><button id=join onclick="out.textContent=name_()+' joined, trusted='+event.isTrusted">Join</button>
<p id=out></p><div style="position:relative"><button id=under>U</button><div style="position:absolute;inset:0;background:red"></div></div>
<script>const name_=()=>document.getElementById('name').value;let frames=0;(function f(){frames++;requestAnimationFrame(f)})();</script>""")


def processes(text):
    out = subprocess.run(["ps", "-axo", "pid=,command="], capture_output=True, text=True).stdout
    return [line for line in out.splitlines() if text in line]


def gone(text, seconds=10):
    end = time.time() + seconds
    while processes(text) and time.time() < end:
        time.sleep(0.1)
    return not processes(text)


class OwnersBrowser(unittest.TestCase):
    def test_no_script_runs_the_owners_chrome(self):
        """If this fails: that script registers a second "Google Chrome" with macOS and
        the owner may not be able to open theirs. Use agentweb there."""
        found = []
        for base in ("tools", ".claude/skills", "fleet-plugin/scripts"):
            for p in (ROOT / base).rglob("*"):
                if p.suffix in (".py", ".mjs", ".js", ".sh") and p.name not in (Path(__file__).name, "focus_rules.py") \
                        and "Google Chrome.app/Contents" in p.read_text(errors="replace"):
                    found.append(str(p.relative_to(ROOT)))
        self.assertEqual(found, [])

    def test_the_owners_chrome_is_refused_even_when_asked_for(self):
        r = subprocess.run([sys.executable, TOOLS / "agentweb.py", "path"], capture_output=True, text=True,
                           env={**os.environ, "AGENT_CHROME": "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"})
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("owner's own browser", r.stderr)


BROWSER = "/x/Chrome for Testing.app/Contents/MacOS/Chrome for Testing"
HELPER = "/x/Chrome for Testing.app/Contents/Frameworks/F.framework/Helpers/Chrome Helper.app/Contents/MacOS/Chrome Helper"


def lulu(*rules):
    """A rules file in LuLu's format: an archive whose values are references into one list."""
    objects = ["$null"]

    def ref(value):
        objects.append(value)
        return plistlib.UID(len(objects) - 1)
    for r in rules:
        full = {"path": HELPER, "action": 1, "endpointAddr": "*", "endpointPort": "*", "isDisabled": "$null",
                "expiration": "$null", "pid": "$null", **r}
        ref({k: ref(v) for k, v in full.items()})
    return plistlib.dumps({"$objects": objects}, fmt=plistlib.FMT_BINARY)


class Firewall(unittest.TestCase):
    """If one fails: any agent page can put a firewall alert in front of the owner."""

    def test_only_lulus_own_allow_rule_for_this_browser_counts(self):
        self.assertTrue(agentweb.lulu_allows(lulu({}), BROWSER))
        for what, rules in {
                "no rule": lulu(), "another app": lulu({"path": "/y/Other Helper.app/Contents/MacOS/Other Helper"}),
                "blocked": lulu({"action": 0}), "blocked as well": lulu({}, {"action": 0, "path": BROWSER}),
                "one address only": lulu({"endpointAddr": "1.2.3.4"}), "one port only": lulu({"endpointPort": "443"}),
                "switched off": lulu({"isDisabled": 1}), "for one process": lulu({"pid": 77}),
                "for a while": lulu({"expiration": 5.0}), "the app, not its helper": lulu({"path": BROWSER}),
                "not a rules file": b"nonsense"}.items():
            with self.subTest(what):
                self.assertFalse(agentweb.lulu_allows(rules, BROWSER))

    def test_an_agent_cannot_grant_it_to_itself(self):
        """The marker file an earlier version trusted, and the variable that hid LuLu, do nothing."""
        home = TMP / "home"
        home.mkdir(exist_ok=True)
        (home / "network-allowed").touch()
        code = ("import sys, pathlib; sys.path.insert(0, %r); import agentweb; agentweb.LULU = pathlib.Path('/')\n"
                "agentweb.LULU_RULES = pathlib.Path(%r); print(agentweb.network_flags())" % (str(TOOLS), str(TMP / "none")))
        env = {k: v for k, v in os.environ.items() if k != "AGENT_BROWSER_OFFLINE"}
        out = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True,
                             env={**env, "AGENT_CHROME_DIR": str(home), "LULU_APP": "/none"}).stdout
        self.assertIn("MAP * ~NOTFOUND", out)

    def test_allow_network_refuses_under_claude(self):
        table = {9: (8, "/usr/bin/python3"), 8: (7, "/bin/zsh"), 7: (1, "/opt/homebrew/bin/claude")}
        self.assertTrue(agentweb.agent_above(table, 9))
        self.assertFalse(agentweb.agent_above({**table, 7: (1, "/Applications/Terminal.app/Contents/MacOS/Terminal")}, 9))


@needs_browser
class LeavesNothingBehind(unittest.TestCase):
    CHILD = ("import sys, time; sys.path.insert(0, %r); import agentweb\n"
             "p = agentweb.spawn(agentweb.temp_profile()); agentweb.page_url(p)\n"
             "print(p.profile, flush=True); time.sleep(60)" % str(TOOLS))

    def killed_with(self, sig):
        child = subprocess.Popen([sys.executable, "-c", self.CHILD], stdout=subprocess.PIPE, text=True)
        profile = child.stdout.readline().strip()
        self.assertGreater(len(processes(profile)), 1, "the browser was not running to begin with")
        child.send_signal(sig)
        child.wait(10)
        child.stdout.close()
        return profile

    def test_kill_9_of_the_script_ends_its_browser(self):
        profile = self.killed_with(signal.SIGKILL)
        self.assertTrue(gone(profile), processes(profile))
        self.assertIsNone(devlease.read("mac-browser-1"), "a dead script still holds a browser turn")
        agentweb.temp_profile()
        self.assertFalse(os.path.exists(profile), "the next run did not delete the dead run's profile")

    def test_an_error_in_the_script_ends_its_browser_and_profile(self):
        with self.assertRaises(ZeroDivisionError):
            with agentweb.open_page() as page:
                profile = page.proc.profile
                1 / 0
        self.assertEqual(processes(profile), [])
        self.assertFalse(os.path.exists(profile))


class TakesTurns(unittest.TestCase):
    def peer(self, name):
        (TMP / "leases").mkdir(exist_ok=True)
        path = TMP / "leases" / f"{name}.json"
        path.write_text(json.dumps({"owner": "peer", "pid": os.getppid(), "task": "a sweep",
                                    "acquired": time.time(), "expires": time.time() + 60}))
        self.addCleanup(path.unlink, missing_ok=True)

    @unittest.skipUnless(HAVE and sys.platform == "darwin", "Mac leases")
    def test_a_third_browser_is_skipped_not_passed(self):
        self.peer("mac-browser-1")
        self.peer("mac-browser-2")
        r = subprocess.run([sys.executable, TOOLS / "agentweb.py", PAGE.as_uri(), "text"], capture_output=True,
                           text=True, env={**os.environ, "AGENT_BROWSER_WAIT": "0", "MAC_MAX_LOAD": "999"})
        self.assertEqual(r.returncode, 75, r.stderr)
        self.assertIn("peer", r.stderr)
        self.assertEqual(r.stdout, "")


@needs_browser
class DrivesAPage(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.opened = agentweb.open_page(PAGE.as_uri(), size=(375, 812, 2))
        cls.page = cls.opened.__enter__()
        cls.addClassCleanup(cls.opened.__exit__, None, None, None)

    def test_typing_and_clicking_are_real_input(self):
        self.page.click("#name")
        self.page.type("Ada")
        self.page.click("#join")
        self.page.wait_text("Ada joined, trusted=true", 3)

    def test_a_covered_button_is_reported_not_clicked(self):
        with self.assertRaisesRegex(RuntimeError, "covered by <div"):
            self.page.click("#under")

    def test_the_layout_is_a_true_phone_width(self):
        self.assertEqual(self.page.js("innerWidth"), 375)
        shot = Path(self.page.shot(str(TMP / "a.png"))).read_bytes()
        self.assertEqual((int.from_bytes(shot[16:20]), int.from_bytes(shot[20:24])), (750, 1624))

    def test_the_page_runs_as_if_someone_were_looking(self):
        """A hidden tab gets no animation frames and never loads video."""
        before = self.page.js("frames")
        time.sleep(0.5)
        self.assertGreater(self.page.js("frames") - before, 10)

    def test_text_that_never_comes_says_what_the_page_shows(self):
        with self.assertRaisesRegex(TimeoutError, "Room"):
            self.page.wait_text("Goodbye", 0.3)


@needs_browser
class KeptProfile(unittest.TestCase):
    def test_a_sign_in_survives_to_the_next_run(self):
        import http.server
        import threading

        class H(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                self.send_response(200)
                if self.path == "/login":
                    self.send_header("Set-Cookie", "s=ada; Max-Age=9999; HttpOnly")
                self.end_headers()
                self.wfile.write(b"cookie: " + (self.headers.get("Cookie") or "none").encode())

            def log_message(self, *a):
                pass
        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        base = f"http://127.0.0.1:{server.server_port}"
        with agentweb.open_page(base + "/login", profile="t"):
            pass
        with agentweb.open_page(base + "/", profile="t") as page:
            self.assertRegex(page.text(), re.escape("s=ada"))


if __name__ == "__main__":
    unittest.main()
