"""The Roku lane: the committed channel, sideloaded on a bench Roku, opened screen by screen by deep link.

The capture build is the developer channel built from HEAD with " (shots)" after its title, so a channel installed from the
store is never opened or replaced, and a picture is kept only while that channel is in front. Roku's screenshot service
captures the developer channel alone: never another channel, the system's screens, or the video plane (black). The device is
leased for the run, left on the Roku home screen, and the sideloaded channel is deleted.

    "roku": {"folder": "roku", "extras": [["shared/words.json", "data/words.json"]], "first": {"contentId": "selftest:mute"},
             "ready": "Popular", "no_people": "no sign-in and no account; its data is the public catalog", "never_built": []}

`first` is the link every launch opens with (a mute, a fixture), before the screen's own `door` arrives as a second link.
`ready` is a word that says the first screen has loaded. A screenshot of a real device can hold other people's information,
so their names are refused unless `no_people` says why this channel can hold none. A route's `keys` are pressed after it
opens, once a film it opened is running. The developer password comes from ROKU_DEV_PASS, or the Keychain: the
generic item `roku-dev` (read without a prompt), else an internet password for the device's address."""
from __future__ import annotations

import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.parse
import zipfile
from pathlib import Path

from shots import benchrow, built, left, reading, verify

HERE = Path(__file__).resolve().parents[1]
SHAPES = {"roku": ("Roku",)}
USER = os.environ.get("ROKU_DEV_USER", "rokudev")
MARK = " (shots)"
WAIT, BOOT, GAP = 30, 60, 1.0
KEYS = ("Home", "Rev", "Fwd", "Play", "Select", "Left", "Right", "Down", "Up", "Back", "InstantReplay", "Info")


class Away(RuntimeError):
    """The device cannot be had now. No screen's try is used up, and the lane is not counted as broken."""
    away = True


def run(*cmd, timeout=60, **kw):
    if "input" not in kw:
        kw["stdin"] = subprocess.DEVNULL
    return subprocess.run([str(c) for c in cmd], capture_output=True, timeout=timeout, **kw)


def quoted(value):
    return '"' + value.replace("\\", "\\\\").replace('"', '\\"') + '"'


def messages(html):
    """The developer installer's own verdicts, [(type, text)]. The page's scripts hold the words "error" and "success", so only
    these say what happened."""
    return [(kind, text) for text, kind in re.findall(r'\{"text":"((?:[^"\\]|\\.)*)","text_type":"[^"]*","type":"([a-z]+)"\}', html)]


def installed(html):
    """(whether it installed, what it said). An answer with no message is not a pass."""
    said = messages(html)
    text = "; ".join(t for _, t in said)[:300]
    ok = bool(said) and not any(k == "error" for k, _ in said) and "identical" not in text.lower() \
        and ("success" in text.lower() or "received" in text.lower())
    return ok, text or "the installer returned no message"


def package(root, config, into):
    """The capture channel of HEAD, never of the working tree: a zip with the manifest at its root."""
    roku = config.get("app", {}).get("roku", {})
    folder = roku.get("folder", "roku")

    def committed(path):
        done = run("git", "-C", root, "show", f"HEAD:{path}")
        if done.returncode:
            raise RuntimeError(f"{path} is not committed")
        return done.stdout

    names = run("git", "-C", root, "ls-tree", "-r", "--name-only", "-z", "HEAD", "--", folder).stdout.decode().split("\0")
    files = {n[len(folder) + 1:]: committed(n) for n in names if n and not n.endswith(".md") and "/." not in n}
    if "manifest" not in files:
        raise RuntimeError(f"no {folder}/manifest is committed")
    for source, to in roku.get("extras", []):
        files[to] = committed(source)
    manifest, found = re.subn(rb"(?m)^(title=[^\r\n]*)", lambda m: m[1] + MARK.encode(), files["manifest"], count=1)
    if not found:
        raise RuntimeError(f"{folder}/manifest has no title")
    files["manifest"] = manifest
    for word in roku.get("never_built", []):
        held = next((name for name, data in files.items() if word.encode() in data), None)
        if held:
            raise RuntimeError(f"the capture build holds {word} (in {held}), so it could reach real data")
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as z:
        for name, data in files.items():
            z.writestr(name, data)
    path = Path(into) / "roku-shots.zip"
    path.write_bytes(buffer.getvalue())
    return path


class Lane:
    sealed = False
    real = True

    def __init__(self, root, config):
        self.root, self.config = Path(root), config
        self.roku = config.get("app", {}).get("roku", {})
        self.no_people = self.roku.get("no_people", "")
        self.invented = bool(self.no_people)        # so a name on it is a film's or an actor's, and is not covered
        self.source, self.lease, self.host, self.ocr, self.deployed, self.password = "", None, None, None, False, None
        name = re.sub(r"[^a-z0-9]+", "-", self.root.name.lower()).strip("-")
        self.build = f"{name}.roku.shots"
        self.spent = {}

    def __enter__(self):
        if os.environ.get("GITHUB_ACTIONS"):
            raise Away("GitHub has no Roku")
        self.out = Path(tempfile.mkdtemp(prefix=f"shots-roku-{os.getpid()}-"))
        try:
            self.find()
            self.commit = built.head(self.root)         # the channel is zipped from this commit, here and now
            zipped = package(self.root, self.config, self.out)
            self.ocr = self.out / "ocr"
            done = run("swiftc", "-O", HERE / "ocr.swift", "-o", self.ocr, timeout=300)
            if done.returncode:
                raise RuntimeError(f"the word reader did not build: {done.stderr.decode(errors='replace')[-300:]}")
            self.press("Home")
            time.sleep(3)
            self.install(zipped)
        except BaseException:
            self.__exit__(*sys.exc_info())
            raise
        return self

    def __exit__(self, *exc):
        wrong = []
        try:
            if self.deployed:       # only once this run sent the channel
                wrong = self.remove()
        finally:
            if self.lease:
                self.lease.__exit__(None, None, None)
                self.lease = None
            shutil.rmtree(self.out, ignore_errors=True)
        if wrong:
            left(f"the Roku was not left as it should be: {', '.join(wrong)}", exc)

    def remove(self):
        """Go to the home screen, delete the channel this run sideloaded, and ask whether it is gone. -> what is wrong"""
        wrong = []
        try:
            self.press("Home")
            time.sleep(3)
            if 'id="dev"' in self.get("query/active-app"):
                wrong.append("the capture channel is still in front")
            elif 'state="play"' in self.get("query/media-player"):
                wrong.append("something is still playing")
        except Exception as err:        # it is still deleted
            wrong.append(f"it did not go home: {err}")
        try:
            self.installer("plugin_install", ("mysubmit=Delete", "archive="), timeout=180)
            apps = self.get("query/apps")
            if "<apps" not in apps:
                wrong.append("it did not say whether the channel is still on it")
            elif 'id="dev"' in apps:
                wrong.append("the capture channel is still on it")
            else:
                self.deployed = False
                print("Roku: the capture channel is removed, and the home screen is in front.")
        except Exception as err:
            wrong.append(f"the capture channel may still be on it: {err}")
        return wrong

    def find(self):
        key = self.roku.get("device", "roku")
        entry = benchrow.may(key, benchrow.LANE_ACTS["roku"], "roku")
        if entry.get("platform") != "roku" or not entry.get("address") or entry.get("role") not in ("test", "floor"):
            raise Away(f"{key} is no test Roku on this Mac's bench")
        sys.path.insert(0, str(HERE.parent / "mac"))
        import devlease
        lease = devlease.hold([key], task=f"screen pictures: {self.build}")
        try:
            lease.__enter__()
        except RuntimeError as err:
            raise Away(str(err))
        self.lease, self.host = lease, entry["address"]
        info = self.get("query/device-info")
        said = dict(re.findall(r"<([\w-]+)>([^<]*)</", info))
        if not said:
            raise Away(f"{key} does not answer")
        if said.get("ecp-setting-mode") != "permissive":
            raise Away(f"{key} refuses remote keys: set Control by mobile apps to Permissive")
        playing = self.get("query/media-player")
        if "<player" not in playing:
            raise Away(f"{key} does not say whether something is playing")
        if re.search(r'state="(?:play|pause|buffer|startup)', playing):
            raise Away(f"somebody is using {key}: something is playing")
        self.source = f"{said.get('model-name', 'Roku')}, Roku OS {said.get('software-version', '?')}, bench"

    # -- the device ---------------------------------------------------------

    def get(self, path):
        return run("curl", "-s", "--max-time", "15", f"http://{self.host}:8060/{path}").stdout.decode(errors="replace")

    def post(self, path):
        done = run("curl", "-s", "--max-time", "15", "-o", os.devnull, "-w", "%{http_code}", "-d", "",
                   f"http://{self.host}:8060/{path}")
        code = done.stdout.decode().strip()
        if not code.startswith("2"):
            raise RuntimeError(f"the Roku answered {code or 'nothing'} to {path.split('?')[0]}")

    def press(self, key):
        if key not in KEYS:     # Roku answers 200 for a name it does not know, and does nothing
            raise RuntimeError(f"{key} is no Roku key")
        self.post(f"keypress/{key}")

    def secret(self):
        if self.password is None:
            self.password = os.environ.get("ROKU_DEV_PASS")
            # `security` reads an item it made itself without asking; one another program saved asks on screen, and
            # nobody may be there, so that one comes second.
            for kind, name in (("generic", "roku-dev"), ("internet", self.host)):
                if self.password:
                    break
                try:
                    self.password = run("security", f"find-{kind}-password", "-s", name, "-a", USER, "-w",
                                        timeout=20).stdout.decode().strip()
                except subprocess.TimeoutExpired:
                    self.password = ""
            if not self.password:
                raise Away(f"no developer password: set ROKU_DEV_PASS, or run "
                           f"`security add-generic-password -U -s roku-dev -a {USER} -w`")
        return self.password

    def installer(self, path, forms=(), timeout=90):
        """The developer web server. The password goes to curl on stdin, never on a command line."""
        config = f"user = {quoted(f'{USER}:{self.secret()}')}\n"
        if forms:
            config += "".join(f"form = {quoted(f)}\n" for f in (*forms, f"passwd={self.secret()}"))
        done = run("curl", "-s", "--max-time", str(timeout), "--digest", "-K", "-", f"http://{self.host}/{path}",
                   input=config.encode(), timeout=timeout + 15)
        return done.stdout

    def install(self, zipped):
        def post(submit, archive):
            return self.installer("plugin_install", (f"mysubmit={submit}", archive), timeout=180).decode(errors="replace")

        self.secret()               # before anything is said to have been sent
        self.deployed = True        # said before it is sent, so a run stopped half way still deletes it
        ok, said = installed(post("Replace", f"archive=@{zipped}"))
        if not ok:      # "identical" is judged against the last upload, not the last install: start afresh
            post("Delete", "archive=")
            ok, said = installed(post("Install", f"archive=@{zipped}"))
        if not ok:
            raise RuntimeError(f"the capture channel did not install: {said}")

    # -- a screen -----------------------------------------------------------

    def front(self):
        active = self.get("query/active-app")
        return 'id="dev"' in active and MARK in active and "<screensaver" not in active

    def frame(self, path):
        from PIL import Image
        if "Screenshot ok" not in self.installer("plugin_inspect", ("mysubmit=Screenshot", "archive=")).decode(errors="replace"):
            raise RuntimeError("the Roku took no screenshot: the capture channel is not on screen")
        raw = self.installer("pkgs/dev.jpg")
        if len(raw) < 4000:
            raise RuntimeError("the screenshot came back empty")
        with Image.open(io.BytesIO(raw)) as im:
            im.save(path)

    alone = True        # the channel's own picture: no status bar or banner is in it

    def read(self, picture):
        return self.words(picture)

    def words(self, picture):
        done = run(self.ocr, picture, timeout=180)
        return reading.text(done.stdout.decode(errors="replace"))

    def settle(self, expect, wait):
        """Frames until two match and `expect` is on them, or the time is up. -> (picture, words, moving)"""
        before, after = self.out / "before.png", self.out / "after.png"
        end = time.time() + wait
        self.frame(before)
        words = None
        while True:
            time.sleep(GAP)
            self.frame(after)
            still = verify.same(before, after) >= verify.SETTLED
            late = time.time() > end
            if (still and not verify.blind(after)) or late:
                words = self.words(after)
                if late or re.search(expect, verify.flat(words), re.I):
                    return after, words, not still
            shutil.copyfile(after, before)

    def link(self, path, door):
        self.post(f"{path}?{urllib.parse.urlencode(door)}" if door else path)

    def launch(self, how):
        """A cold start each time, so that no screen is drawn over the last one's state."""
        self.press("Home")
        time.sleep(2.5)
        first = self.roku.get("first", {})
        self.link("launch/dev", first)
        end = time.time() + 20
        while not self.front():
            if time.time() > end:
                raise RuntimeError("the capture channel did not come to the front")
            time.sleep(1)
        time.sleep(3)
        if first:       # a second start-up link: the mute must be in place before anything can play
            self.link("input", first)
        self.settle(self.roku.get("ready", "."), BOOT)
        if how.get("door"):
            self.link("input", how["door"])
        if how.get("keys"):
            self.playing()
        for key in how.get("keys", []):
            time.sleep(3)
            self.press(key)

    def playing(self, wait=40):
        """A film that is opening has no length yet, and a key pressed then pauses it at 0:00. Wait until it runs; a screen
        with no player is left after a few seconds."""
        began = time.time()
        while time.time() < began + wait:
            said = self.get("query/media-player")
            if 'state="play"' in said and re.search(r"<position>[1-9]", said):
                return
            if 'state="close"' in said and time.time() > began + 8:
                return
            time.sleep(2)

    def take(self, surface, how, shape, expect):
        started = time.time()
        self.launch(how)
        self.spent["launch"] = self.spent.get("launch", 0) + time.time() - started
        started = time.time()
        time.sleep(2)
        picture, words, moving = self.settle(expect, how.get("wait", WAIT))
        if not self.front():
            raise RuntimeError("the capture channel is not in front")
        kept = self.out / "picture.png"
        shutil.copyfile(picture, kept)
        self.spent["screen"] = self.spent.get("screen", 0) + time.time() - started
        return kept, words, [], moving


LANES = {"roku": Lane}
