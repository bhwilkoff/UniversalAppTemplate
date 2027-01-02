"""The Android lanes: a capture build of the app, opened screen by screen on a bench phone or TV, or on GitHub's emulators.

A capture build is another app. Its id ends in `.shots`, and it is read from the APK itself before anything is installed, so the
app a person keeps on a device is never opened, replaced, or read. The build is made on GitHub; this Mac never builds it and
never runs an emulator.

A bench device is leased for the whole run and put back as it was found: its size, density, rotation, screen timeout, heads-up
notices, the full-screen notice, demo mode, volume, and sleep. What it was is written down before anything changes, so a run that dies is undone by the
next one. The capture build is removed at the end.

    "android": {"id": "com.example.app.shots", "build": "assembleShots", "gallery": "com.example.app.shots.GalleryActivity",
                "extras": {"app_mute": true}, "never_built": ["the-real-server-host"]}

Without `build`, the debug build is made with its id changed to end in `.shots` (`shots.gradle`)."""
from __future__ import annotations

import contextlib
import json
import os
import re
import shlex
import shutil
import signal
import struct
import subprocess
import sys
import tempfile
import time
import zipfile
from pathlib import Path
from xml.etree import ElementTree

from shots import benchrow, built, left, reading, store, verify

HERE = Path(__file__).resolve().parents[1]
SHAPES = {"android": ("Android phone", "Android phone sideways", "Android tablet"), "androidtv": ("Android TV",)}
BENCH = {"android": ("pixel",), "androidtv": ("androidtv", "firetv")}
ARTIFACT = "shots-apk"
WAIT, STILL, GAP, STRIP = 25, 8, 0.6, 0.05
TABLET = ("1600x2560", "320")
# Told no before the app first runs, so no prompt covers a screen and no capture build looks around the home.
DENIED = ("ACCESS_LOCAL_NETWORK", "NEARBY_WIFI_DEVICES", "POST_NOTIFICATIONS", "CAMERA", "RECORD_AUDIO")
INIT = """allprojects {
    plugins.withId('com.android.application') {
        extensions.getByName('androidComponents').finalizeDsl { android ->
            android.buildTypes.getByName('debug').applicationIdSuffix = '.shots'
        }
    }
}
"""


class Away(RuntimeError):
    """The device cannot be had now. No screen's try is used up, and the lane is not counted as broken."""
    away = True


class Sick(RuntimeError):
    """GitHub's emulator stopped working, which says nothing about a screen: no try is used up, and it takes no more."""
    stuck = over = True


def run(*cmd, timeout=60, check=True, binary=False, **kw):
    done = subprocess.run([str(c) for c in cmd], capture_output=True, text=not binary, timeout=timeout, stdin=subprocess.DEVNULL, **kw)
    if check and done.returncode:
        said = done.stderr or done.stdout
        said = said.decode(errors="replace") if binary else said
        raise RuntimeError(f"{Path(str(cmd[0])).name} {cmd[1] if len(cmd) > 1 else ''} failed: {said.strip()[-400:]}")
    return done


# -- the capture build ------------------------------------------------------

def capture_id(config):
    ident = config["app"]["android"]["id"]
    return ident if ident.endswith(".shots") else ident + ".shots"


def package_of(apk):
    """The application id written in an APK's own binary manifest."""
    with zipfile.ZipFile(apk) as z:
        data = z.read("AndroidManifest.xml")

    def u16(at):
        return struct.unpack_from("<H", data, at)[0]

    def u32(at):
        return struct.unpack_from("<I", data, at)[0]

    strings, at = [], 8
    while at < len(data):
        kind, head, size = u16(at), u16(at + 2), u32(at + 4)
        if kind == 0x0001 and not strings:
            utf8, start = u32(at + 16) & 0x100, at + u32(at + 20)
            for i in range(u32(at + 8)):
                p = start + u32(at + head + 4 * i)
                if utf8:
                    p += 2 if data[p] & 0x80 else 1
                    n = data[p]
                    if n & 0x80:
                        n, p = ((n & 0x7F) << 8) | data[p + 1], p + 1
                    strings.append(data[p + 1:p + 1 + n].decode(errors="replace"))
                else:
                    n = u16(p)
                    if n & 0x8000:
                        n, p = ((n & 0x7FFF) << 16) | u16(p + 2), p + 2
                    strings.append(data[p + 2:p + 2 + 2 * n].decode("utf-16-le", errors="replace"))
        elif kind == 0x0102 and strings[u32(at + 20)] == "manifest":
            first, each = at + 16 + u16(at + 24), u16(at + 26)
            for i in range(u16(at + 28)):
                a = first + each * i
                if strings[u32(a + 4)] == "package":
                    return strings[u32(a + 8)]
            break
        at += max(size, 8)
    raise RuntimeError(f"{Path(apk).name} names no package")


def packed(apk, most=20_000_000):
    """The words the capture build ships as data (assets and raw resources), for a real device's screening: they are the
    app's own, to everyone who installs it."""
    out, size = [], 0
    with zipfile.ZipFile(apk) as z:
        for name in sorted(z.namelist()):
            if name.startswith(("assets/", "res/raw/")) and name.endswith((".json", ".txt", ".csv", ".xml", ".md", ".html")) and size < most:
                out.append(z.read(name)[:most - size].decode(errors="replace"))
                size += len(out[-1])
    return "\n".join(out)


def proven(apk, config):
    """Read the built APK, and raise unless it is the capture build."""
    built = package_of(apk)
    if built != capture_id(config) or not built.endswith(".shots"):
        raise RuntimeError(f"{built} is not a capture build: its id must be {capture_id(config)}")
    never = [word.encode() for word in config["app"]["android"].get("never_built", [])]
    with zipfile.ZipFile(apk) as z:
        for name in z.namelist() if never else []:
            found = next((word for word in never if word in z.read(name)), None)
            if found:
                raise RuntimeError(f"the capture build holds {found.decode()} (in {name}), so it could reach real data")
    return built


def invented(apk, config):
    """Whether this build can show only invented data: it holds none of the real server's addresses the app names, for Android or,
    when it names none there, for its other platforms. An app that names none anywhere has proven nothing."""
    apps = config["app"]
    never = apps["android"].get("never_built") or [word for made in apps.values() for word in made.get("never_built", [])]
    with zipfile.ZipFile(apk) as z:
        return bool(never) and not any(word.encode() in data for data in map(z.read, z.namelist()) for word in never)


def fetch(root, into, folder="android"):
    """The capture build a GitHub job made for this code: for HEAD, or for a commit whose Android folder is the same."""
    def git(*args):
        return run("git", "-C", root, *args, check=False).stdout.strip()

    url = os.environ.get("SHOTS_REMOTE") or git("remote", "get-url", "origin")
    repo = "/".join(url.rstrip("/").removesuffix(".git").replace(":", "/").split("/")[-2:])
    head = git("rev-parse", "HEAD")
    found = json.loads(run("gh", "api", f"repos/{repo}/actions/artifacts?name={ARTIFACT}&per_page=20").stdout)["artifacts"]
    for artifact in found:
        made = artifact["workflow_run"]["head_sha"]
        if artifact["expired"] or (made != head and run("git", "-C", root, "diff", "--quiet", made, head, "--", folder,
                                                        check=False).returncode):
            continue
        run("gh", "run", "download", artifact["workflow_run"]["id"], "-R", repo, "-n", ARTIFACT, "-D", into, timeout=600)
        apk = next(Path(into).rglob("*.apk"), None)
        if apk and built.stamped(apk) and not built.differs(root, built.stamped(apk), "android", folder):
            return apk
    raise Away("GitHub has no capture APK for this code yet")


def invented_services(folder, ident):
    """Firebase's config for the capture build: the app's own shape, its id, and invented values.
    The real file names no `.shots` id, so the build fails; and the copy must not reach the real project."""
    for path in Path(folder, "app").rglob("google-services.json"):
        data = json.loads(path.read_text())
        made = {"project_number": "0" * 12, "project_id": "shots-invented", "storage_bucket": "shots-invented.appspot.com",
                "firebase_url": "https://shots-invented-default-rtdb.firebaseio.com"}
        data["project_info"] = {key: made.get(key, "invented") for key in data["project_info"]}
        client = data["client"][0]
        client["client_info"] = {"mobilesdk_app_id": "1:" + "0" * 12 + ":android:" + "0" * 16,
                                 "android_client_info": {"package_name": ident}}
        client["api_key"] = [{"current_key": "AIza" + "0" * 35}]
        others = client.get("services", {}).get("appinvite_service", {}).get("other_platform_oauth_client", [])
        for oauth in client.get("oauth_client", []) + others:
            oauth["client_id"] = "0" * 12 + "-invented.apps.googleusercontent.com"
            if "android_info" in oauth:
                oauth["android_info"] = {"package_name": ident, "certificate_hash": "0" * 40}
        data["client"] = [client]
        path.write_text(json.dumps(data))


def lent():
    """Whether this Mac is lent to builds right now."""
    from shots import benchjob
    return benchjob.runner_on()


def copy_of_head(root, into, commit="HEAD"):
    tree = Path(into) / "head"
    tree.mkdir(parents=True, exist_ok=True)
    packed = Path(into) / "head.tar"
    run("git", "-C", root, "archive", "-o", packed, commit, timeout=300)
    run("tar", "-xf", packed, "-C", tree, timeout=300)
    packed.unlink()
    return tree


def build(root, config, into=None):
    """The capture APK of HEAD: SHOTS_APP when a job made it, else built here when this Mac is lent to builds (through its one
    build slot) or on GitHub, else fetched from GitHub."""
    if os.environ.get("SHOTS_APP"):
        return Path(os.environ["SHOTS_APP"])
    here = not os.environ.get("GITHUB_ACTIONS")
    commit = built.head(root)
    if here and not lent():
        return fetch(root, into or tempfile.mkdtemp(prefix="shots-apk-"), config["app"]["android"].get("folder", "android"))
    android = config["app"]["android"]
    if here:        # a copy of HEAD: the build writes invented service files, and a person's checkout is not written to
        root = copy_of_head(root, into or tempfile.mkdtemp(prefix="shots-apk-"), commit or "HEAD")
    folder = Path(root) / android.get("folder", "android")
    task = android.get("build")
    extra = []
    if not task:
        script = Path(tempfile.mkdtemp()) / "shots.gradle"
        script.write_text(INIT)
        task, extra = "assembleDebug", ["--init-script", str(script)]
    invented_services(folder, capture_id(config))      # GitHub's checkout only; thrown away after
    log = Path(root) / "build" / "shots-apk.log"
    log.parent.mkdir(parents=True, exist_ok=True)
    began = time.time()
    command = ["./gradlew", f":app:{task}", "--no-daemon", "--console=plain", *extra]
    env = dict(os.environ)
    if here:
        command = [sys.executable, str(HERE.parent / "mac" / "devlease.py"), "build", "--picture", "--minutes", "45", "--wait", "900", "--",
                   "bash", "-c", 'cd "$1" && shift && exec "$@"', "build", str(folder), *command]
        env.setdefault("ANDROID_HOME", str(Path.home() / "Library/Android/sdk"))
    with open(log, "w") as out:
        done = subprocess.run(command, cwd=folder, env=env, stdout=out, stderr=subprocess.STDOUT, timeout=3600)
    if here and done.returncode == 75:
        raise Away("this Mac had no room to build: " + log.read_text(errors="replace").strip()[-200:])
    if done.returncode:
        text = log.read_text(errors="replace")
        errors = [ln for ln in text.splitlines() if ln.startswith(("e: ", "FAILURE", "* What went wrong", "> "))][:8]
        raise RuntimeError("the capture build failed: " + (" | ".join(errors) or text[-500:]))
    for apk in sorted((folder / "app/build/outputs/apk").rglob("*.apk"), key=lambda p: -p.stat().st_mtime):
        if apk.stat().st_mtime >= began - 1 and package_of(apk) == capture_id(config):
            built.stamp(apk, commit)
            return apk
    raise RuntimeError(f"no APK with the id {capture_id(config)} was built")


# -- the device -------------------------------------------------------------

def adb_path():
    found = shutil.which("adb")
    home = os.environ.get("ANDROID_HOME") or str(Path.home() / "Library/Android/sdk")
    return found or str(Path(home) / "platform-tools" / "adb")


def extras(values):
    """`am start` arguments for intent extras, each with its type, quoted for the device's shell."""
    out = []
    for key, value in values.items():
        flag = "--ez" if isinstance(value, bool) else "--ei" if isinstance(value, int) else "--es"
        out += [flag, shlex.quote(key), shlex.quote(str(value).lower() if isinstance(value, bool) else str(value))]
    return out


def said_by(xml, package):
    """The words of one app's own nodes in a `uiautomator dump`. Another app's, or the system's, are not the screen."""
    words = []
    for node in ElementTree.fromstring(xml).iter("node"):
        if node.get("package") == package:
            words += [w for w in (node.get("text"), node.get("content-desc")) if w]
    return "\n".join(dict.fromkeys(words))


# A screen reader's own service, by package. Even one of these counts unless A11Y_WE_TURNED_ON names it.
SCREEN_READERS = ("com.google.android.marvin.talkback", "com.android.talkback", "com.amazon.logan")


# What the system draws around an app: the bars, the screen's rounded corners and back gesture, and what lies behind it all.
FRAME = ("STATUS_BAR", "NAVIGATION_BAR", "NAVIGATION_BAR_PANEL", "WALLPAPER")


def floating(said, ours):
    """What else has a window showing on the device's own screen, from `dumpsys window windows`: picture-in-picture, a banner,
    an alert, a keyboard, an overlay. None when the list cannot be read or does not hold the app, so nothing can be told."""
    shown, found = set(), False
    for block in re.split(r"(?m)^\s*Window #\d+ ", said)[1:]:
        own = re.search(r"mDisplayId=(\d+)", block)       # the first: the last block carries the rest of the dump
        if not own or own[1] != "0" or "isVisible=true" not in block:
            continue
        package, kind = re.search(r"\bpackage=([\w.]+)", block), re.search(r"\bty=(\w+)", block)
        if package and package[1] == ours:
            found = True
        elif not kind or kind[1] not in FRAME:
            shown.add(package[1] if package else "an unnamed window")
    return shown if found else None


def hub(said, ours=""):
    """The job a device does through accessibility services, or None. `said` is what `settings get secure
    enabled_accessibility_services` printed, or None when it could not be asked. `uiautomator` suspends every accessibility
    service while it runs (a garage door would not close, January 1, 2027), so a device with one is never asked for its tree:
    its words are read from the picture, and taps, keys, and `am start` suspend nothing. `ours` is the screen reader we turned
    on ourselves."""
    if said is None or not said.strip():
        return "it did not say which accessibility services are on"
    on = [s for s in said.strip().split(":") if s and s != "null"]
    others = [s for s in on if not (s == ours and s.split("/")[0] in SCREEN_READERS)]
    return f"an accessibility service is on ({', '.join(others)})" if others else None


def focused(said):
    """The window in front on the device's own screen, from `dumpsys window`. A virtual display (what a service drives) has
    its own, which is not what a person sees."""
    for part in said.split("Display: mDisplayId=")[1:]:
        if re.match(r"0\b", part):
            said = part
            break
    return "\n".join(re.findall(r"mCurrentFocus=.*", said))


class Lane:
    def __init__(self, root, config, lane):
        self.root, self.config, self.lane = Path(root), config, lane
        self.android = config.get("app", {}).get("android", {})
        if not self.android.get("id"):
            raise RuntimeError("tools/shots.json has no app.android.id")
        self.build = capture_id(config)
        self.emulator = bool(os.environ.get("GITHUB_ACTIONS"))
        self.source, self.serial, self.key, self.was, self.shape = "", None, None, None, None
        self.lease = self.ocr = None
        self.job = self.services = None     # a bench device that does a job through accessibility services

    @property
    def sealed(self):
        return self.emulator and verify.github_hosted()

    @property
    def real(self):
        return not self.emulator

    def only_ours(self):
        """On a bench device: raise when the window in front is not the capture build's, the keyboard is up (it suggests the
        person's words), or another app has a window on the screen."""
        windows = self.shell("dumpsys window")
        if f" {self.build}/" not in focused(windows):
            raise RuntimeError("something else was in front of the app")
        if "mInputShown=true" in self.shell("dumpsys input_method | grep mInputShown"):
            raise RuntimeError("the keyboard was up")
        others = floating(self.shell("dumpsys window windows", check=True), self.build)
        if others is None:
            raise RuntimeError("the window list could not be read, so nothing says what floats over the app")
        if others:
            raise RuntimeError(f"another app was on the screen ({', '.join(sorted(others))})")

    def adb(self, *args, **kw):
        return run(adb_path(), "-s", self.serial, *args, **kw)

    def shell(self, command, **kw):
        kw.setdefault("check", False)
        return self.adb("shell", command, **kw).stdout.strip()

    def __enter__(self):
        self.out = Path(tempfile.mkdtemp(prefix=f"shots-android-{os.getpid()}-"))
        try:
            try:
                self.apk = build(self.root, self.config, self.out / "apk")
                proven(self.apk, self.config)
                self.invented = invented(self.apk, self.config)
                self.public = packed(self.apk)
            except Exception as err:
                err.build = not getattr(err, "away", False)     # counted for this commit; an absent device never is
                raise
            self.commit = built.checked(self.root, self.apk, "android", self.android.get("folder", "android"))
            if threading_main():
                self.old_term = signal.signal(signal.SIGTERM, stopped)
            self.find()
            self.open()
        except BaseException:
            self.__exit__(*sys.exc_info())
            raise
        return self

    def attached(self):
        out = run(adb_path(), "devices").stdout
        return [ln.split()[0] for ln in out.splitlines()[1:] if ln.strip().endswith("device")]

    def find(self):
        """The serial to drive, and its lease. On GitHub, the job's emulator. On this Mac, a bench device and never an emulator."""
        if self.emulator:
            self.serial = next((s for s in self.attached() if s.startswith("emulator-")), None)
            if not self.serial:
                raise RuntimeError("no emulator is running")
            return
        sys.path.insert(0, str(HERE.parent / "mac"))
        import devlease
        gone = []
        for key in BENCH[self.lane]:
            try:        # before anything is sent to it
                row = benchrow.may(key, benchrow.LANE_ACTS[self.lane], self.lane)
            except benchrow.Refused as err:
                gone.append(str(err))
                continue
            serial = row.get("serial")
            if not serial or serial.startswith("emulator-"):
                continue
            lease = devlease.hold([key], task=f"screen pictures: {self.build}")
            try:
                lease.__enter__()
            except RuntimeError as err:
                gone.append(str(err))
                continue
            if serial not in self.attached() and re.match(r"[\d.]+:\d+$", serial):
                run(adb_path(), "connect", serial, check=False, timeout=20)
            why = f"{key} is not connected"
            if serial in self.attached():
                # Asked before anything else touches it. `self.serial` stays unset for a hub, so nothing is cleaned up on it.
                asked = run(adb_path(), "-s", serial, "shell", "settings get secure enabled_accessibility_services",
                            check=False, timeout=30)
                said = "" if asked.returncode else asked.stdout.strip()
                job = hub(said, os.environ.get("A11Y_WE_TURNED_ON", ""))
                if not said:
                    left = job
                elif job and sys.platform != "darwin":
                    left = f"{job}, so its words can only be read from pictures, which takes a Mac"
                else:
                    left = self.in_use(serial)
                if not left:
                    self.serial, self.key, self.lease = serial, key, lease
                    self.job, self.services = job, said
                    if job:
                        print(f"{key}: {job}, so it is never asked for its tree; words are read from the pictures", flush=True)
                    return
                why = f"{key}: {left}"
            lease.__exit__(None, None, None)
            gone.append(why)
        raise Away("no bench device for this: " + ("; ".join(gone) or "none is on this Mac's bench"))

    def in_use(self, serial):
        """Why somebody is using the device now, or None. Reads only; an answer that cannot be had counts as somebody. A phone
        is in use when its screen is on with an app in front that is not its launcher, or something is playing; a television
        when something is playing."""
        def ask(command):       # None: no answer
            done = run(adb_path(), "-s", serial, "shell", command, check=False, timeout=30)
            return done.stdout if done.returncode == 0 and done.stdout.strip() else None

        playing = ask("dumpsys media_session")
        if playing is None:
            return "it did not say whether something is playing"
        if re.search(r"state=PlaybackState ?\{state=(?:PLAYING|BUFFERING|3\b|6\b)", playing):
            return "somebody is using it: something is playing"
        if self.lane != "android":
            return None
        lit = re.search(r"mWakefulness=(\w+)", ask("dumpsys power") or "")
        if not lit:
            return "it did not say whether its screen is on"
        if lit[1] != "Awake":
            return None
        windows = ask("dumpsys window") or ""
        if "isKeyguardShowing=true" in windows:
            return None
        home = ask("cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.HOME")
        focus = re.search(r"mCurrentFocus=.*?\s([\w.]+)/", focused(windows))
        launcher = re.findall(r"^([\w.]+)/", home or "", re.M)
        if not focus or not launcher:
            return "it did not say what is in front"
        if focus[1] in (launcher[-1], self.build):
            return None
        return f"somebody is using it: {focus[1]} is in front"

    # What a device is, read before it is changed and put back after.
    def state(self):
        said = self.shell("wm size; wm density")
        over = dict(re.findall(r"Override (size|density): (\S+)", said))
        get = lambda where, name: self.shell(f"settings get {where} {name}")
        return {"size": over.get("size"), "density": over.get("density"),
                "system accelerometer_rotation": get("system", "accelerometer_rotation"),
                "system user_rotation": get("system", "user_rotation"),
                "system screen_off_timeout": get("system", "screen_off_timeout"),
                "global heads_up_notifications_enabled": get("global", "heads_up_notifications_enabled"),
                "global sysui_demo_allowed": get("global", "sysui_demo_allowed"),
                "secure immersive_mode_confirmations": get("secure", "immersive_mode_confirmations"),
                "volume": next(iter(re.findall(r"volume is (\d+)", self.shell("cmd media_session volume --stream 3 --get"))), None),
                "asleep": "mWakefulness=Awake" not in self.shell("dumpsys power | grep mWakefulness=")}

    def saved(self):
        return store.home() / f"android-was-{self.key}.json"

    def put_back(self, was):
        """Returns what did not come back."""
        if self.lane == "android":
            self.shell("am broadcast -a com.android.systemui.demo -e command exit")
            self.shell("cmd statusbar send-disable-flag none")
            for what in ("size", "density"):
                self.shell(f"wm {what} {was[what] or 'reset'}")
        for name, value in was.items():
            if " " in name:
                self.shell(f"settings delete {name}" if value == "null" else f"settings put {name} {shlex.quote(value)}")
        if was["volume"] is not None:
            self.shell(f"cmd media_session volume --stream 3 --set {was['volume']}")
        now = self.state()
        wrong = [name for name in was if name not in ("asleep", "volume") and now[name] != was[name]]
        if was["asleep"]:
            self.shell("input keyevent 223")
        return wrong

    def open(self):
        if not self.emulator:
            if self.saved().is_file():                  # a run that died left the device changed
                self.put_back(json.loads(self.saved().read_text()))
                self.saved().unlink()
            self.was = self.state()
            self.saved().parent.mkdir(parents=True, exist_ok=True)
            self.saved().write_text(json.dumps(self.was))
            self.shell("input keyevent 224")
            time.sleep(1)
            if "isKeyguardShowing=true" in self.shell("dumpsys window | grep -i keyguard"):
                self.shell("wm dismiss-keyguard")
                time.sleep(2)
                if "isKeyguardShowing=true" in self.shell("dumpsys window | grep -i keyguard"):
                    raise Away(f"{self.key} is locked")
        model, release = self.shell("getprop ro.product.model"), self.shell("getprop ro.build.version.release")
        self.source = f"GitHub, Android emulator, Android {release}" if self.emulator else f"{model}, Android {release}"
        if self.emulator:      # a slow emulator's "isn't responding" box covers every screen after it
            self.shell("settings put global hide_error_dialogs 1")
            self.shell("am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS")
        self.shell("settings put global heads_up_notifications_enabled 0")
        # A fresh device covers an app's first full-screen view with "Viewing full screen"; this says it has been read.
        self.shell("settings put secure immersive_mode_confirmations confirmed")
        self.shell("cmd media_session volume --stream 3 --set 0")
        if self.lane == "android":
            if self.shell("settings get system screen_off_timeout").isdigit() and \
                    int(self.shell("settings get system screen_off_timeout")) < 600000:
                self.shell("settings put system screen_off_timeout 600000")
            self.shell("settings put system accelerometer_rotation 0; settings put global sysui_demo_allowed 1")
            demo = "am broadcast -a com.android.systemui.demo -e command "
            for command in ("enter", "clock -e hhmm 0941", "notifications -e visible false", "battery -e level 100 -e plugged false",
                            "network -e wifi show -e level 4 -e mobile hide"):
                self.shell(demo + command)
            # Newer Android ignores demo mode's "hide notifications", and the icons name the apps on a person's phone.
            self.shell("cmd statusbar send-disable-flag notification-icons")
        self.adb("install", "-r", *(["-g"] if self.emulator else []), self.apk, timeout=600)
        if f"package:{self.build}" not in self.shell(f"pm list packages {self.build}").split():
            raise RuntimeError(f"{self.build} did not install")
        for name in DENIED:     # the capture package alone; one it never asks for only answers with an error
            self.shell(f"pm revoke {self.build} android.permission.{name} 2>&1")
            self.shell(f"pm set-permission-flags {self.build} android.permission.{name} user-set user-fixed 2>&1")

    def __exit__(self, *exc):
        exc = exc if exc else (None, None, None)
        wrong = []
        try:
            if self.serial:
                wrong += self.remove()
                if self.job:        # what the device is there to do is as it was
                    if self.shell("settings get secure enabled_accessibility_services") != self.services:
                        wrong.append("its accessibility services are not the ones it had")
                    for name in self.services.split(":"):
                        if name not in ("", "null") and not self.shell(f"pidof {name.split('/')[0]}"):
                            wrong.append(f"{name.split('/')[0]} is no longer running")
                if self.was:
                    wrong += self.put_back(self.was)
                    if not wrong:
                        self.saved().unlink(missing_ok=True)
                        self.was = None
        except Exception as err:
            wrong.append(str(err))
        finally:
            if self.lease:
                self.lease.__exit__(None, None, None)
                self.lease = None
            if getattr(self, "old_term", None) is not None:
                signal.signal(signal.SIGTERM, self.old_term)
            shutil.rmtree(self.out, ignore_errors=True)
        if wrong:
            left(f"{self.key or self.serial} was not put back as it was: {', '.join(wrong)}", exc)

    def remove(self):
        """Stop the capture build, remove it, and ask whether it is gone. -> what is wrong"""
        wrong = []
        with contextlib.suppress(Exception):
            self.shell(f"am force-stop {self.build}")
        try:
            self.adb("uninstall", self.build, check=False, timeout=120)
            self.shell("rm -f /sdcard/shots-ui.xml")
            # `check`: a device that does not answer lists nothing, which must not read as gone.
            if f"package:{self.build}" in self.shell(f"pm list packages {self.build}", check=True).split():
                wrong.append(f"{self.build} is still installed")
            if self.shell(f"pidof {self.build}"):
                wrong.append(f"{self.build} is still running")
        except Exception as err:
            wrong.append(f"{self.build} may still be installed: {err}")
        return wrong

    def arrange(self, shape):
        if self.lane != "android" or shape == self.shape:
            return
        self.shell(f"am force-stop {self.build}")
        was = self.was or {}
        size, density = TABLET if shape == "Android tablet" else (was.get("size") or "reset", was.get("density") or "reset")
        self.shell(f"wm size {size}; wm density {density}")
        self.shell(f"settings put system user_rotation {1 if shape.endswith('sideways') else 0}")
        if self.emulator:      # an emulator does not turn for the setting alone
            self.shell(f"cmd window user-rotation lock {1 if shape.endswith('sideways') else 0}")
        time.sleep(3)
        if shape.endswith("sideways"):
            self.widen()
        self.shape = shape

    def widen(self):
        """An emulator can stay upright when asked to turn (Android 14, no window): give it the wide screen itself."""
        probe = self.out / "turned.png"
        self.frame(probe)
        wide, tall = struct.unpack(">II", probe.read_bytes()[16:24])
        if wide < tall:
            self.shell("settings put system user_rotation 0")
            if self.emulator:
                self.shell("cmd window user-rotation lock 0")
            self.shell(f"wm size {tall}x{wide}")
            time.sleep(3)

    def activity(self):
        if self.android.get("activity"):
            return self.android["activity"]
        category = "LEANBACK_LAUNCHER" if self.lane == "androidtv" else "LAUNCHER"
        found = self.shell("cmd package resolve-activity --brief -a android.intent.action.MAIN "
                           f"-c android.intent.category.{category} {self.build}").splitlines()
        if not found or not found[-1].startswith(self.build + "/"):
            if self.emulator and f"package:{self.build}" not in self.shell(f"pm list packages {self.build}").split():
                raise Sick(f"the emulator no longer lists {self.build}")
            raise RuntimeError(f"{self.build} has no {category} activity")
        return found[-1].split("/", 1)[1]

    def launch(self, surface, how):
        """Open one screen. The component always belongs to the capture build, so no other app can be opened by this."""
        values = {**self.android.get("extras", {}), **how.get("door", {})}
        if how.get("gallery"):
            activity = self.android.get("gallery")
            if not activity:
                raise RuntimeError("app.android.gallery is not set")
            values["APP_SHOW"] = how["gallery"] if isinstance(how["gallery"], str) else surface
        else:
            activity = self.activity()
        self.shell(f"am force-stop {self.build}")
        component = shlex.quote(f"{self.build}/{activity}")
        screen = ["--display", "0"] if self.job else []     # never onto the screen a service drives
        said = self.shell(" ".join(["am", "start", "-W", *screen, "-n", component, *extras(values)]), timeout=60)
        if "Error" in said:
            raise RuntimeError(said[-200:])

    def front(self):
        said = self.shell("dumpsys activity activities | grep -E 'topResumedActivity|mResumedActivity'")
        return f" {self.build}/" in said

    def frame(self, path):
        Path(path).write_bytes(self.adb("exec-out", "screencap", "-p", binary=True, timeout=60).stdout)

    def nothing(self, said):
        """Why a screen gave no words, in place of "it says: nothing"."""
        focus = focused(self.shell("dumpsys window"))
        if "Application Not Responding" in focus or "Application Error" in focus:
            raise Sick(f"the emulator showed an error box: {focus[-90:]}")
        if f" {self.build}/" not in focus:
            raise RuntimeError(f"not in front, this was: {focus[-90:] or 'no window'}")
        if "dumped to" not in said and sys.platform != "darwin":
            raise RuntimeError(f"its words could not be read: {said[-90:] or 'no answer from uiautomator'}")

    def read(self, picture):
        return self.words(picture)

    def words(self, picture):
        self.said, self.dumped = "", False
        for _ in range(0 if self.job else 2):
            said = self.said = self.shell("uiautomator dump /sdcard/shots-ui.xml 2>&1", timeout=60)
            self.dumped = "dumped to" in said
            if self.dumped:
                xml = self.adb("exec-out", "cat", "/sdcard/shots-ui.xml", binary=True).stdout
                return said_by(xml, self.build)
        if sys.platform != "darwin":
            return ""
        # A screen that never rests (video) gives no tree: the Mac reads the picture instead.
        if not self.ocr:
            self.ocr = self.out / "ocr"
            run("swiftc", "-O", HERE / "ocr.swift", "-o", self.ocr, timeout=300)
        return reading.text(run(self.ocr, picture, timeout=180).stdout)

    def take(self, surface, how, shape, expect):
        """-> (picture, words, errors, moving). Frames until two match and the screen's words are on it, for WAIT seconds at most."""
        self.arrange(shape)
        self.launch(surface, how)
        if not self.front():
            time.sleep(2)
            if not self.front():
                raise RuntimeError("not in front")
        if self.real:       # asked before the frames and after them, so that nothing came or went between
            self.only_ours()
        before, after = self.out / "before.png", self.out / "after.png"
        end, since = time.time() + WAIT, None
        self.frame(before)
        while True:
            time.sleep(GAP)
            self.frame(after)
            still = verify.same(before, after, top=STRIP) >= verify.SETTLED
            late = time.time() > end
            if (still and not verify.blind(after)) or late:
                words = self.words(after)
                since = since or time.time()
                if late or time.time() - since >= STILL or re.search(expect, verify.flat(words), re.I):
                    # reading the words takes seconds, and an app can go on to another screen
                    again = before
                    self.frame(again)
                    held = verify.same(after, before, top=STRIP) >= verify.SETTLED
                    shutil.copyfile(before, after)
                    if held or late:
                        still = still and held
                        break
                    since = None
                    continue
            else:
                since = None
            shutil.copyfile(after, before)
        if not self.front():
            raise RuntimeError("not in front")
        if self.emulator and not words.strip():
            self.nothing("dumped to" if self.dumped else self.said)
        if self.real:
            self.only_ours()
        kept = self.out / "picture.png"
        shutil.copyfile(after, kept)
        return kept, words, [], not still


def threading_main():
    import threading
    return threading.current_thread() is threading.main_thread()


def stopped(signum, frame):
    signal.signal(signum, signal.SIG_IGN)       # a second one must not cut the cleanup short
    raise KeyboardInterrupt("stopped")


LANES = {name: (lambda root, config, name=name: Lane(root, config, name)) for name in SHAPES}
