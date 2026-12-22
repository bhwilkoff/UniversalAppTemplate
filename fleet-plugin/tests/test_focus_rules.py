"""Which commands are refused because they would take the owner's screen.

    python3 fleet-plugin/tests/test_focus_rules.py

Each refused command here was allowed before the rule beside it existed. The allowed
ones matter as much: a rule that blocks ordinary work gets switched off.
"""
import shlex
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent.parent / "scripts"
sys.path.insert(0, str(SCRIPTS))
from mac import focus_rules  # noqa: E402

CHROME = "'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'"
CFT = "'/x/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'"


def split(command):
    """The programs of a simple line, the way device_guard.commands() hands them over."""
    out = [([], {})]
    for word in shlex.split(command.split("\n")[0].split("<<")[0].replace("; ", " ; ")):
        argv, env = out[-1]
        if word in ("|", "&&", ";"):
            out.append(([], {}))
        elif not argv and "=" in word and "/" not in word.split("=")[0]:
            env.update([word.split("=", 1)])
        elif word != "xargs":
            argv.append(word)
    return out


def why(command, **kw):
    return focus_rules.reason(split(command), command, **kw)


# (command, a word its refusal must contain). front: the mac-front lease lifts it.
NEVER = [
    ("cliclick c:100,200", "pointer"),
    ("screencapture out.png", "owner's screen"),
    ("screencapture -x -R0,0,100,100 out.png", "owner's screen"),
    ("screencapture -i out.png", "owner's screen"),
    (f"{CHROME} --headless=new --screenshot=a.png http://x", "owner's own Chrome"),
    (f"{CHROME} --user-data-dir=/tmp/p", "owner's own Chrome"),
    (f"TV_CHROME={CHROME} node tools/tv_glass.mjs", "owner's own Chrome"),
    (f"{CFT} --user-data-dir=/tmp/p", "browser window"),
    ("open -g -a 'Google Chrome for Testing' --args --user-data-dir=/tmp/p", "Chrome window"),
    ("open -na 'Google Chrome' http://localhost:8080", "Chrome window"),
    ("npx playwright test --headed", "browser window"),
    ("npx playwright show-report", "browser window"),
    ("npx -y @playwright/test@1.50 show-trace t.zip", "browser window"),
    ("npx playwright screenshot --channel=chrome http://x a.png", "owner's own browser"),
    ("npx playwright screenshot --channel chrome http://x a.png", "owner's own browser"),
    ("node shoot.mjs --user-data-dir='/Users/o/Library/Application Support/Google/Chrome'", "sign-ins"),
    ("node shoot.mjs --user-data-dir '/Users/o/Library/Application Support/Google/Chrome/Default'", "sign-ins"),
    ("osascript -e 'tell application \"Google Chrome\" to quit'", "controls the owner's own browser"),
    ("osascript -e 'quit app \"Google Chrome\"'", "controls the owner's own browser"),
    ("osascript -e 'tell application \"Google Chrome\" to set URL of active tab of window 1 to \"http://x\"'", "controls"),
    ("osascript -l JavaScript -e 'Application(\"Safari\").quit()'", "controls the owner's own browser"),
    ("pkill -f 'Google Chrome'", "ends one of the owner's own apps"),
    ("pkill -9 -f Chrome", "ends one of the owner's own apps"),
    ("killall 'Google Chrome'", "ends one of the owner's own apps"),
    ("pgrep -f 'Google Chrome' | xargs kill", "to end it"),
    ("screencapture -iWl out.png", "owner's screen"),
    ("screencapture -iWl 4312 out.png", "owner's screen"),
    ("screencapture -l out.png", "owner's screen"),
    ("npx playwright codegen example.com", "browser window"),
]
FRONT = [
    ("open -a Safari", "-g"),
    ("open build/App.app", "-g"),
    ("open report.html", "owner's own browser"),
    ("open report.pdf", "-g"),
    ("open -W build/App.app", "-g"),
    ("open -R build/App.app", "Finder"),
    ("open https://example.com", "owner's own browser"),
    ("open -g http://localhost:8080", "owner's own browser"),
    ("open -g report.html", "owner's own browser"),
    ("open -g file:///tmp/report.html", "owner's own browser"),
    ("open -g -a Safari report.html", "owner's own browser"),
    ("gh pr view 12 --web", "owner's own browser"),
    ("gh issue view 3 -w", "owner's own browser"),
    ("gh browse", "owner's own browser"),
    ("say done", "aloud"),
    ("afplay ding.aiff", "aloud"),
    ("osascript <<< 'tell application \"Notes\" to activate'", "activates"),
    ("echo 'tell application \"Notes\" to activate' | osascript", "activates"),
    ("python3 -m webbrowser http://localhost:8080", "owner's own browser"),
    ("xed Project.xcodeproj", "Xcode"),
    ("osascript -e 'tell application \"Notes\" to activate'", "activates"),
    ("osascript -l JavaScript -e 'Application(\"Notes\").activate()'", "activates"),
    ("osascript -e 'tell application \"System Events\" to keystroke \"a\"'", "types"),
    ("osascript -e 'tell application \"System Events\" to key code 36'", "types"),
    ("osascript -e 'tell application \"System Events\" to set frontmost of process \"X\" to true'", "front"),
    ("osascript -e 'tell process \"X\" to perform action \"AXRaise\" of window 1'", "raises"),
    ("osascript -e 'tell application \"System Events\" to click at {10, 20}'", "clicks at"),
    ("osascript -e 'open location \"https://example.com\"'", "browser"),
    ("osascript -e 'display dialog \"hi\"'", "dialog"),
    ("build/Debug/App.app/Contents/MacOS/App", "by its program"),
    ("/Applications/TextEdit.app/Contents/MacOS/TextEdit notes.txt", "by its program"),
    ("./Contents/MacOS/App --demo", "by its program"),
    ("vite --open", "owner's own browser"),
    ("npx vite@5 preview --open=/docs", "owner's own browser"),
    ("npm run dev -- --open", "owner's own browser"),
    ("node_modules/.bin/webpack serve --open", "owner's own browser"),
    ("npx http-server -o", "owner's own browser"),
    ("npx live-server dist", "owner's own browser"),
    ("npx storybook dev -p 6006", "owner's own browser"),
    ("jupyter lab", "owner's own browser"),
    ("osascript <<'EOF'\ntell application \"Notes\"\n  activate\nend tell\nEOF", "activates"),
]
FINE = [
    "open -g build/App.app", "open -gj -a Notes", "open -ga Notes file.txt", "open -g 'myapp://item/3'",
    "open --background build/App.app", "screencapture -x -o -l 4312 out.png", "screencapture -l4312 out.png",
    "screencapture -xol 4312 out.png", f"{CHROME} --version", f"{CFT} --headless=new --user-data-dir=/tmp/p",
    "osascript -e 'output volume of (get volume settings)'",
    "osascript -e 'tell application \"System Events\" to get name of first process whose frontmost is true'",
    "osascript -e 'display notification \"done\"'", "xed --background Project.xcodeproj",
    "source venv/bin/activate && osascript x.scpt", ". venv/bin/activate; osascript -e 'get volume settings'",
    "osascript -e 'display notification \"activate the key, then keystroke\"'", "npx playwright test -g open",
    "npx playwright test tests/open.spec.ts", "open -g -a TextEdit page.html", "open -g report.pdf",
    "osascript -e 'application \"Google Chrome\" is running'", "say -o a.aiff done", "say -v '?'",
    "echo --channel=chrome", "killall Chrome",       # killall wants the whole name, so this ends nothing
    "gh pr view 12", "gh run list -w pulse.yml", "gh browse -n", "pgrep -f 'Google Chrome'", "kill 4312",
    "pkill -f remote-debugging-port=9230", "node shoot.mjs --user-data-dir=/tmp/p",
    "git commit -m 'say it with --channel=chrome'", "screencapture -x -T 2 -l 4312 out.png",
    "/Applications/Blender.app/Contents/MacOS/Blender --background x.blend", "build/App.app/Contents/MacOS/App --version",
    "/x/Python.app/Contents/MacOS/Python tool.py", "ls build/App.app/Contents/MacOS/App",
    "vite", "npx vite --port 5173", "vite --open=false", "BROWSER=none npx vite --open", "npm install live-server",
    "npx live-server --no-browser", "npx storybook dev --ci", "npx storybook build", "jupyter nbconvert a.ipynb",
    "npx webpack -o dist", "git commit -m 'vite --open'", "mytool --open",
    "npx playwright test", "grep -rn 'activate' tools", "git commit -m 'open Safari and activate it'",
    "python3 tools/agentweb.py http://localhost:8080 shot:a.png", "TV_CHROME=/opt/chrome node tools/tv_glass.mjs",
]


class Rules(unittest.TestCase):
    def test_refused_with_the_reason(self):
        for command, word in NEVER + FRONT:
            with self.subTest(command):
                self.assertIn(word, why(command) or "ALLOWED")

    def test_ordinary_work_is_let_through(self):
        for command in FINE:
            with self.subTest(command):
                self.assertIsNone(why(command))

    def test_what_the_owner_asked_to_see_may_come_forward(self):
        for command, _ in FRONT:
            with self.subTest(command):
                self.assertIn("mac-front", why(command))
                self.assertIsNone(why(command, front_held=True))

    def test_nothing_lifts_the_rest(self):
        for command, _ in NEVER:
            with self.subTest(command):
                self.assertIsNotNone(why(command, front_held=True))
                self.assertNotIn("mac-front", why(command))

    def test_a_script_file_is_read(self):
        with tempfile.NamedTemporaryFile("w", suffix=".applescript") as f:
            f.write('tell application "Notes" to activate')
            f.flush()
            self.assertIn("activates", why(f"osascript {f.name}") or "ALLOWED")

    def test_a_later_command_in_the_line_is_checked(self):
        cmds = split("ls") + split("open -a Safari")
        self.assertIsNotNone(focus_rules.reason(cmds, "ls; open -a Safari"))

    def test_every_tool_a_refusal_recommends_exists(self):
        for name in ("agentweb.py", "macwin"):
            self.assertTrue((SCRIPTS / "mac" / name).is_file(), name)


class Twins(unittest.TestCase):
    def test_the_plugins_copies_match_the_templates(self):
        """If this fails: copy tools/<name> over fleet-plugin/scripts/mac/<name>. Two
        versions of the lease protocol are how two sessions both win a device."""
        tools = SCRIPTS.parent.parent / "tools"
        for name in ("agentweb.py", "devlease.py"):
            self.assertEqual((SCRIPTS / "mac" / name).read_bytes(), (tools / name).read_bytes(), name)


if __name__ == "__main__":
    unittest.main()
