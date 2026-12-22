#!/usr/bin/env python3
"""What a person sees on the website, measured on the drawn page.

    python3 tools/test_web_screen.py

It serves this folder, draws each screen in the agent's own browser (tools/agentweb.py),
and measures the drawing against what the documents ask for. Nothing is compared with a
saved picture: the design is meant to keep improving. When you add a screen, add it to
SCREENS. The card above each test is explained in docs/TESTING.md.
"""
import functools
import http.server
import re
import sys
import threading
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import agentweb  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
PHONE = (375, 812)

# Each screen: its name, and what to do on the loaded page to reach it.
SCREENS = {
    "sign in": "",
    "home": "document.getElementById('auth-screen').hidden = true; document.getElementById('app-screen').hidden = false;",
}

# What was drawn. A closed menu waits off the left edge and the skip link above the top, so those
# are left out. Anything past the right edge or the bottom stays in.
DRAWN = """(pick) => [...document.querySelectorAll(pick)].map(e => {
  const r = e.getBoundingClientRect();
  return { what: (e.innerText || e.id || e.tagName).trim().slice(0, 40), left: r.left, right: r.right, top: r.top,
           bottom: r.bottom, width: r.width, height: r.height, shown: e.checkVisibility({ visibilityProperty: true }) };
}).filter(b => b.shown && b.width && b.height && b.right > 0 && b.bottom > 0)"""


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


class WebScreen(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=ROOT))
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.addClassCleanup(cls.server.shutdown)
        opened = agentweb.open_page(size=PHONE)
        cls.page = opened.__enter__()
        cls.addClassCleanup(opened.__exit__, None, None, None)

    def each_screen(self):
        for name, reach in SCREENS.items():
            self.page.goto(f"http://127.0.0.1:{self.server.server_port}/index.html")
            if reach:
                self.page.js(f"(() => {{ {reach} }})()")
                self.page.settle()
            yield name

    def drawn(self, pick):
        return self.page.js(f"({DRAWN})({pick!r})")

    # MEASURES (design): on a phone nothing runs off the side of the screen, where a person cannot reach it
    # IF RED (2): hold the merge and fix the layout at phone width
    # SEEN RED: css/styles.css: `max-width: 400px; margin: 80px auto;` -> `min-width: 480px; margin: 80px auto;`
    # EXPECTS: docs/platforms/design-system.md "Test at 375px before 1440px."
    def test_nothing_runs_off_a_phone(self):
        for screen in self.each_screen():
            boxes = self.drawn("body *")
            self.assertGreater(len(boxes), 3, f"{screen}: almost nothing was drawn")
            off = [b["what"] for b in boxes if b["right"] > PHONE[0] + 1 or b["left"] < -1]
            self.assertEqual(off, [], f"{screen}: past the edge of the screen")

    # MEASURES (design): every button and field on a phone is big enough for a thumb
    # IF RED (2): hold the merge and make the control bigger
    # SEEN RED: css/styles.css: `padding: 10px 16px; font-weight: 600;` -> `padding: 2px 16px; font-weight: 600;`
    # EXPECTS: .claude/skills/killer-ui/SKILL.md "44px touch targets."
    def test_controls_fit_a_thumb(self):
        for screen in self.each_screen():
            small = [f"{b['what']} is {b['height']:.0f} px tall" for b in self.drawn("button, input, select, textarea, [role=button]")
                     if b["height"] < 44]
            self.assertEqual(small, [], screen)

    # MEASURES (copy): the words on screen sound like the person who made the app, not like a machine
    # IF RED (2): hold the merge and rewrite the sentence
    # SEEN RED: index.html: `Your first view goes here.` -> `Unlock seamless learning — today.`
    # EXPECTS: docs/maintaining/WRITING.md "Do not use (these are the ones AI writing reaches for first):"
    def test_words_follow_the_writing_guide(self):
        guide = (ROOT / "docs/maintaining/WRITING.md").read_text()
        listed = re.search(r"Do not use \(these.*?\):\s*\*(.*?)\*", guide, re.S)[1]
        refused = [w for w in (re.sub(r"\(.*?\)|[\"“”.]", "", w).strip().lower() for w in re.sub(r"\s+", " ", listed).split(","))
                   if re.fullmatch(r"[a-z-]+", w)] + ["—"]
        self.assertGreater(len(refused), 15, "the guide's list was not read")
        for screen in self.each_screen():
            hints = self.page.js("[...document.querySelectorAll('[placeholder]')].map(e => e.placeholder).join(' ')")
            words = f"{self.page.text()} {hints}".lower()
            found = [w for w in refused if re.search(rf"(?<!\w){re.escape(w)}(?!\w)", words)]
            self.assertEqual(found, [], f"{screen}: the writing guide refuses these")


if __name__ == "__main__":
    unittest.main()
