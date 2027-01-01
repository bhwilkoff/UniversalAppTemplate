"""The web and TV web lanes: the committed site, served from this computer to a browser of the agent's own, with invented data.

The browser reaches only this computer unless the app's shots.json says `"network": true` (public data it cannot ship). Before a
page's own scripts run, storage is emptied, the clock is set to the fixture's `now`, motion is off, no service worker starts,
and the app's `stub` script, when it has one, stands in for its server."""
from __future__ import annotations

import contextlib
import functools
import http.server
import json
import platform
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from datetime import datetime
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "mac"))
import roster  # noqa: E402
from shots import routes, verify  # noqa: E402

SIZES = {"web, 375 wide": (375, 812, 2), "web, 1440 wide": (1440, 900, 1), "TV web": (1920, 1080, 1)}
SETTLE_SECONDS = 12
FRAME_GAP = 0.7

BEFORE = """(() => {
  try { localStorage.clear(); sessionStorage.clear(); } catch (e) {}
  if (navigator.serviceWorker) navigator.serviceWorker.register = () => new Promise(() => {});
  const at = %s;
  if (at) {
    const Real = Date, shift = at - Real.now();
    class Fixed extends Real {
      constructor(...a) { if (a.length) super(...a); else super(Real.now() + shift); }
      static now() { return Real.now() + shift; }
    }
    window.Date = Fixed;
  }
  if (window.Document) Document.prototype.startViewTransition = undefined;
  const still = () => {
    const s = document.createElement('style');
    s.textContent = '*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition:none!important;scroll-behavior:auto!important;caret-color:transparent!important}';
    (document.head || document.documentElement).appendChild(s);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', still); else still();
})();
"""

# What the picture's words are: the open dialog when there is one, else what the page shows.
WORDS = """(() => {
  const open = [...document.querySelectorAll('dialog[open]')].pop();
  const from = open || document.body;
  if (!from) return '';
  const extra = [...from.querySelectorAll('input, textarea')]
    .filter(e => e.getClientRects().length && e.type !== 'password').map(e => e.value || e.placeholder);
  return [from.innerText, ...extra].join('\\n');
})()"""


class Site(http.server.SimpleHTTPRequestHandler):
    """A folder, served as GitHub Pages serves it: a missing path gets 404.html."""

    def log_message(self, *args):
        pass

    def send_error(self, code, message=None, explain=None):
        page = Path(self.directory) / "404.html"
        if code != 404 or not page.is_file():
            return super().send_error(code, message, explain)
        body = page.read_bytes()
        self.send_response(404)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


class Server(http.server.ThreadingHTTPServer):
    daemon_threads = True

    def handle_error(self, request, client_address):
        pass                    # the browser drops a request when it moves on


@contextlib.contextmanager
def serve(folder):
    server = Server(("127.0.0.1", 0), functools.partial(Site, directory=str(folder)))
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{server.server_address[1]}"
    finally:
        server.shutdown()
        server.server_close()


@contextlib.contextmanager
def committed(root):
    """The files of HEAD, so that a picture is of what was committed."""
    # Windows holds a just-built file open for a moment (WinError 32); a leftover temp folder is not a failed run.
    with tempfile.TemporaryDirectory(prefix="shots-site-", ignore_cleanup_errors=True) as folder:
        tar = subprocess.Popen(["git", "-C", str(root), "archive", "HEAD"], stdout=subprocess.PIPE)
        subprocess.run(["tar", "-x", "-C", folder], stdin=tar.stdout, check=True, timeout=600)
        tar.stdout.close()
        if tar.wait(timeout=60):
            raise RuntimeError("git archive failed")
        yield Path(folder)


def address(base, config, surface, how, shape):
    """The URL a screen is opened at."""
    web = config.get("app", {}).get("web", {})
    path = how.get("open")
    if not path:
        if surface.startswith("page "):
            path = routes.web_page(surface)
        elif surface.startswith("view "):
            path = web.get("views", "/#/{view}").replace("{view}", surface.removeprefix("view "))
        else:
            raise ValueError(f"{surface} needs an `open` and its steps")
    parts = urlsplit(base + path)
    if shape == "TV web":
        query = web.get("tv", "?tv=1").lstrip("?")
        parts = parts._replace(query="&".join(x for x in (parts.query, query) if x))
    return urlunsplit(parts)


class Lane:
    """One browser for a run. `take` returns (the PNG's path, its words, script errors, whether it kept moving)."""

    sealed = True       # a headless browser draws the page and nothing else

    def __init__(self, root, config):
        self.root, self.config = Path(root), config
        self.web = config.get("app", {}).get("web", {})

    def __enter__(self):
        self._site = self._serve = self._page = None
        self.out = Path(tempfile.mkdtemp(prefix="shots-web-"))
        try:
            return self._open()
        except BaseException:
            self.__exit__(None, None, None)
            raise

    def _open(self):
        if not self.web.get("network"):
            os.environ["AGENT_BROWSER_OFFLINE"] = "1"
        import agentweb
        self._site = committed(self.root)
        folder = self._site.__enter__()
        self._serve = serve(folder / self.web.get("root", "."))
        self.base = self._serve.__enter__()
        self._page = agentweb.open_page()
        self.page = self._page.__enter__()
        self.page.call("Emulation.setEmulatedMedia", {"features": [{"name": "prefers-reduced-motion", "value": "reduce"}]})
        now = self.config.get("fixture", {}).get("now")
        stamp = int(datetime.fromisoformat(now).timestamp() * 1000) if now else 0
        script = BEFORE % json.dumps(stamp)
        stub = self.web.get("stub")
        if stub:
            script += (folder / stub).read_text()
        self.page.call("Page.addScriptToEvaluateOnNewDocument", {"source": script})
        if self.web.get("block"):               # addresses a picture does without, such as a sync that refuses this computer
            self.page.call("Network.setBlockedURLs", {"urls": self.web["block"]})
        version = self.page.call("Browser.getVersion")
        self.agent = version.get("userAgent", "")
        # The system's fonts draw the page, so a picture is compared only with one made on the same system (compare.py).
        self.source = f"headless Chrome {version.get('product', '').split('/')[-1]} on {platform.system()}"
        return self

    def __exit__(self, *exc):
        for part in (self._page, self._serve, self._site):
            with contextlib.suppress(Exception):
                part.__exit__(None, None, None)
        shutil.rmtree(self.out, ignore_errors=True)

    def take(self, surface, how, shape, expect):
        page = self.page
        width, height, scale = SIZES[shape]
        page.goto("about:blank")
        page.size(width, height, scale)
        # A page that reads which TV it is on is told so, for this screen only.
        page.call("Emulation.setUserAgentOverride", {"userAgent": how.get("ua") or self.agent})
        page.goto(address(self.base, self.config, surface, how, shape))
        for step in how.get("do", []):
            verb, _, arg = step.partition(":")
            if verb == "wait":
                page.wait_text(arg, SETTLE_SECONDS)
            elif verb == "js":
                page.js(arg)
            elif verb in ("click", "type", "key"):
                getattr(page, verb)(arg)
            else:
                raise ValueError(f"unknown step {step!r}")
        with contextlib.suppress(TimeoutError):          # what it says instead is judged and recorded
            end = time.time() + SETTLE_SECONDS
            import re
            while not re.search(expect, verify.flat(page.js(WORDS) or ""), re.I):
                if time.time() > end:
                    raise TimeoutError
                time.sleep(0.2)
        with contextlib.suppress(Exception):
            page.js("Promise.race([Promise.all([...document.images].filter(i => i.loading !== 'lazy').map(i => i.complete ? 1 : "
                    "new Promise(r => { i.onload = i.onerror = r; }))), new Promise(r => setTimeout(r, 8000))])", 12)
        page.settle()
        before, after = self.out / "a.png", self.out / "b.png"
        end, moving = time.time() + SETTLE_SECONDS, True
        page.shot(before)
        while True:
            time.sleep(FRAME_GAP)
            page.shot(after)
            if verify.same(before, after) >= verify.SETTLED:
                moving = False
                break
            if time.time() > end:
                break
            after.replace(before)
        errors = [(e["params"]["exceptionDetails"].get("exception") or {}).get("description")
                  or e["params"]["exceptionDetails"].get("text", "")
                  for e in page.events if e.get("method") == "Runtime.exceptionThrown"]
        return after, page.js(WORDS) or "", errors, moving
