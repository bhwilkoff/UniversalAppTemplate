"""The native Apple lanes: a capture build of the app, opened screen by screen on GitHub's simulators, GitHub's Mac, or a
bench iPhone or Apple TV.

A capture build is another app. Its id ends in `.shots`, it has no entitlement that reaches a person's data, and it must not
hold any of the addresses in `app.apple.never_built` (the real server). All three are read off the built product before it is
opened, so a picture of anyone's own data cannot be taken. Each lane is used as the web lane is: `take` returns the picture,
its words, errors, and whether it kept moving."""
from __future__ import annotations

import contextlib
import json
import os
import plistlib
import queue
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path
from urllib.parse import unquote

import roster
from shots import benchrow, built, cover, firewall, floating, installed, left, lent as loan, reading, store, verify

HERE = Path(__file__).resolve().parents[1]
SIMS = {"iPhone": "iPhone 17 Pro", "iPad": "iPad Pro 13-inch (M5)", "Duo": "iPhone Duo"}
WAIT, STILL, GAP, STRIP = 25, 8, 0.7, 0.07
BOOT = 270      # seconds to start one: 71 to 227 were measured on GitHub's Mac, and one that takes longer has hung
LOSES = 2       # simulators thrown away in a row before the machine is given up
HINGE = (27, 3)  # the first iOS runtime whose Duo simulator takes a hinge angle (XCUIHinge, Xcode 27.3)
BARE = 12       # seconds for the bare screen to show with nothing on it (shots/floating.py)
FRESH = 60      # a clean bare screen this recent stands for "before" the next picture
SNAP = 8        # the first, quick look at a screen gives up here, and leaves a slow one for the patient look
PRODUCTS = {"sim": ("generic/platform=iOS Simulator", "Debug-iphonesimulator"), "mac": ("generic/platform=macOS", "Debug"),
            "ios": ("generic/platform=iOS", "Debug-iphoneos"), "tvos": ("generic/platform=tvOS", "Debug-appletvos")}
# Entitlements that would let a capture build read what a person's own app keeps.
REACHES = ("com.apple.security.application-groups", "com.apple.developer.icloud", "com.apple.developer.ubiquity",
           "com.apple.developer.financekit", "com.apple.developer.applesignin")


class Stuck(RuntimeError):
    """The machine stopped answering, which says nothing about the screen: its try is not used up, and it stays owed."""
    stuck, over = True, False       # over: this machine will take no more pictures


class Worn(Stuck):
    over = True


def run(*cmd, timeout=120, check=True, **kw):
    done = subprocess.run([str(c) for c in cmd], capture_output=True, text=True, timeout=timeout, stdin=subprocess.DEVNULL, **kw)
    if check and done.returncode:
        raise RuntimeError(f"{Path(str(cmd[0])).name} {cmd[1] if len(cmd) > 1 else ''} failed: {(done.stderr or done.stdout).strip()[-400:]}")
    return done


def quiet():
    """Stop Spotlight and the hang reporter on GitHub's own Mac: a new simulator keeps both busy, and the Mac has 3 processors.
    The first app took over 75 seconds to open on one Mac with them, and 3 on one without. That is one Mac each, not proof.
    The owner's Mac runs GitHub's jobs too, and there `GITHUB_ACTIONS` is also set: only a machine GitHub hosts is changed."""
    if not verify.github_hosted():
        return
    for cmd in (["mdutil", "-a", "-i", "off"], ["launchctl", "bootout", "system/com.apple.metadata.mds"],
                ["launchctl", "bootout", "system/com.apple.spindump"]):
        with contextlib.suppress(subprocess.TimeoutExpired, OSError):
            run("sudo", "-n", *cmd, check=False, timeout=30)


def version(runtime):
    return tuple(int(x) for x in runtime["version"].split("."))


def family(shape):
    return "Duo" if shape.startswith("Duo") else "iPad" if shape.startswith("iPad") else "iPhone"


def door(config, surface, how, shape):
    """The launch environment that opens a screen."""
    apple = config.get("app", {}).get("apple", {})
    env = {"APP_MUTE": "1", "APP_APPEARANCE": "dark" if shape == "Apple TV" else "light", "APP_SKIP_ONBOARD": "1", **apple.get("env", {}), **how.get("door", {})}
    now = config.get("fixture", {}).get("now")
    if now:
        env["APP_NOW"] = now
    if how.get("gallery"):
        env["APP_SHOW"] = how["gallery"] if isinstance(how["gallery"], str) else surface
    if shape.endswith("sideways"):
        env["APP_LANDSCAPE"] = "1"
    return {k: str(v) for k, v in env.items()}


def capture_id(config):
    return config["app"]["apple"]["id"] + ".shots"


# All a Mac capture build is signed with on the owner's Mac: a sandbox, so that it cannot read or write their files, and the
# network. Nothing here names a folder, a device, or a keychain group.
MAC_RIGHTS = {"com.apple.security.app-sandbox": True, "com.apple.security.network.client": True}


def firewall_key(app):
    """What LuLu keeps this build's rule under, or None when it is signed with no certificate (its rule would follow its path)."""
    said = run("codesign", "-dvv", app, check=False).stderr
    signer = re.search(r"^Authority=(.+)$", said, re.M)
    if not signer:
        return None
    return f"{plistlib.loads((Path(app) / 'Contents' / 'Info.plist').read_bytes())['CFBundleIdentifier']}:{signer[1]}"


def sandbox(app, identity=None, network=True):
    """Sign a Mac capture build so that it runs in a sandbox of its own id, `.shots`. Code inside it is signed first, with no
    rights; extensions and login items are removed, since a capture needs none and each would need rights of its own. With a
    team's identity the sandbox's folder stays this build's from one run to the next, and macOS asks nothing."""
    app = Path(app)
    for extra in ("PlugIns", "Extensions", "Library/LoginItems"):
        shutil.rmtree(app / "Contents" / extra, ignore_errors=True)
    if identity is None:
        found = run("security", "find-identity", "-v", "-p", "codesigning", check=False).stdout
        who = re.search(r"\b([0-9A-F]{40})\b \"Apple Development", found)
        identity = who[1] if who else "-"
    rights = app.parent / "mac-rights.plist"
    rights.write_bytes(plistlib.dumps({k: v for k, v in MAC_RIGHTS.items() if network or "network" not in k}))
    inside = [p for p in app.rglob("*") if p.suffix in (".framework", ".dylib", ".xpc", ".app", ".bundle") and not p.is_symlink()
              and (p.suffix != ".bundle" or (p / "Contents" / "MacOS").is_dir())]
    for inner in sorted(inside, key=lambda p: len(p.parts), reverse=True):
        run("codesign", "--force", "--sign", identity, inner, timeout=120)
    run("codesign", "--force", "--sign", identity, "--entitlements", rights, app, timeout=120)
    sandboxed(app)


def sandboxed(app):
    """Raise unless the app's own signature puts it in a sandbox and gives it nothing but the two rights."""
    said = run("codesign", "-d", "--entitlements", "-", "--xml", app, check=False).stdout
    rights = {}
    with contextlib.suppress(Exception):
        rights = plistlib.loads(said.encode())
    if rights.get("com.apple.security.app-sandbox") is not True:
        raise RuntimeError("the Mac capture build has no sandbox, so it could read and write the owner's files: it is not opened")
    extra = sorted(set(rights) - set(MAC_RIGHTS))
    if extra:
        raise RuntimeError(f"the Mac capture build is signed with {', '.join(extra)} besides its sandbox: it is not opened")


def front_pid():
    """The process number of the app in front, or None. Asks nothing of any app, and needs no permission."""
    said = run("lsappinfo", "front", check=False, timeout=15).stdout.strip()
    if not said:
        return None
    found = re.search(r"\bpid\W+(\d+)", run("lsappinfo", "info", "-only", "pid", said, check=False, timeout=15).stdout)
    return int(found[1]) if found else None


def may_photograph():
    """Whether this Mac already lets this process photograph a window. Asking this way shows no prompt."""
    import ctypes
    import ctypes.util
    try:
        graphics = ctypes.CDLL(ctypes.util.find_library("CoreGraphics"))
        graphics.CGPreflightScreenCaptureAccess.restype = ctypes.c_bool
        return bool(graphics.CGPreflightScreenCaptureAccess())
    except (OSError, AttributeError, TypeError):
        return False


def proven(bundle, config):
    """Read the built product, and raise unless it is a capture build that cannot reach anyone's data."""
    bundle = Path(bundle)
    plist = bundle / "Contents" / "Info.plist" if (bundle / "Contents").is_dir() else bundle / "Info.plist"
    built = plistlib.loads(plist.read_bytes())["CFBundleIdentifier"]
    if built != capture_id(config) or not built.endswith(".shots"):
        raise RuntimeError(f"{built} is not a capture build: its id must be {capture_id(config)}")
    signed = run("codesign", "-d", "--entitlements", "-", "--xml", bundle, check=False).stdout if shutil.which("codesign") else ""
    reaching = next((key for key in REACHES if key in signed), None)
    if reaching:
        raise RuntimeError(f"the capture build is signed with {reaching}, which reaches a person's own data")
    never = [word.encode() for word in config["app"]["apple"].get("never_built", [])]
    if not never:
        raise RuntimeError("app.apple.never_built is empty: name the real server's address, so a build that holds it is refused")
    for path in bundle.rglob("*"):
        if path.is_file() and not path.is_symlink():
            data = path.read_bytes()
            found = next((word for word in never if word in data), None)
            if found:
                raise RuntimeError(f"the capture build holds {found.decode()} (in {path.name}), so it could reach real data")
    return built


BUILT = {}      # a build made here in this run: the iPhone, the iPad, and the Duo take the same one


def lent():
    """Whether this Mac is lent to builds right now."""
    from shots import benchjob
    return benchjob.runner_on()


def source_copy(root, into, commit="HEAD"):
    """A commit of the app, unpacked afresh into a folder of the engine's own."""
    shutil.rmtree(into, ignore_errors=True)
    into.mkdir(parents=True)
    packed = into.parent / "head.tar"
    run("git", "-C", root, "archive", "-o", packed, commit, timeout=300)
    run("tar", "-xf", packed, "-C", into, timeout=300)
    packed.unlink(missing_ok=True)
    return into


def in_the_slot(root, command):
    """The build command, run through the Mac's one build slot (mac/devlease.py build): one at a time, and only with room."""
    return [sys.executable, str(HERE.parent / "mac" / "devlease.py"), "build", "--picture", "--minutes", "45", "--wait", "900", "--",
            "bash", "-c", 'cd "$1" && shift && exec "$@" -jobs "${MAC_BUILD_JOBS:-2}"', "build", str(root), *command]


def settings(config, kind):
    """`app.apple` for one lane: a key it names for itself, such as a Mac app with a scheme of its own, counts over the app's."""
    apple = config["app"]["apple"]
    return {**apple, **apple.get(kind, {})}


def build(root, config, kind):
    """The capture build of HEAD for a lane, from SHOTS_APP (or SHOTS_APP_SIM, for that lane only) when a job already made it."""
    made = os.environ.get(f"SHOTS_APP_{kind.upper()}") or os.environ.get("SHOTS_APP")
    if made:
        return Path(made)
    here = not os.environ.get("GITHUB_ACTIONS")
    if here:
        if kind == "sim":
            raise RuntimeError("simulators run on GitHub only, never on the owner's Mac")
        if not lent():
            raise away("this Mac is not lent to builds (`mac-runner status`), so give SHOTS_APP the app a GitHub job made")
        asked = (str(root), kind)
        if asked in BUILT:
            return BUILT[asked]
    commit = built.head(root)       # before anything is copied or built, so the stamp names what was compiled
    if not here:
        return made_app(root, Path(root) / "build", config, kind, commit, None)
    kept = store.home() / "build" / Path(root).name
    # Two checkouts of one folder name share this copy, so it is held from the unpacking to the built app.
    with store.locked(kept / "src", wait=5400):
        # A copy of HEAD, as GitHub's checkout is: a prepare step may rewrite files, and a person's are not touched.
        tree = source_copy(root, kept / "src", commit or "HEAD")
        BUILT[asked] = made_app(tree, kept, config, kind, commit, {**os.environ, "SHOTS_COPY": "1"})
    return BUILT[asked]


def made_app(root, kept, config, kind, commit, env):
    """Compile the capture build of `root`, and stamp it with the commit it is from."""
    here, apple = env is not None, settings(config, kind)
    derived = kept / f"shots-{kind}"
    destination, folder = PRODUCTS[kind]
    log = kept / f"shots-{kind}.log"
    log.parent.mkdir(parents=True, exist_ok=True)
    if apple.get("prepare"):
        run("bash", "-c", apple["prepare"], timeout=900, cwd=root, env=env)
    extra = ["ARCHS=arm64", "ONLY_ACTIVE_ARCH=NO"] if kind == "sim" else []
    command = ["xcodebuild", "build", "-project", apple["project"], "-scheme", apple["scheme"], "-destination", destination,
               "-derivedDataPath", str(derived), "-configuration", "Debug", "APP_ID_SUFFIX=.shots",
               "SWIFT_ACTIVE_COMPILATION_CONDITIONS=DEBUG SHOTS", "CODE_SIGN_ENTITLEMENTS=", "CODE_SIGNING_ALLOWED=NO", *extra]
    if here:
        command = in_the_slot(root, command)
    with open(log, "w") as out:
        done = subprocess.run(command, cwd=root, stdout=out, stderr=subprocess.STDOUT, timeout=3600 if here else 2400)
    if here and done.returncode == 75:
        raise away("this Mac had no room to build: " + log.read_text(errors="replace").strip()[-200:])
    if done.returncode:
        errors = [ln for ln in log.read_text(errors="replace").splitlines() if "error:" in ln][:8]
        raise RuntimeError("the capture build failed: " + (" | ".join(errors) or log.read_text(errors="replace")[-500:]))
    apps = list((derived / "Build" / "Products" / folder).glob("*.app"))
    named = [a for a in apps if a.stem == apple.get("product", apple["scheme"])]
    if not named:
        raise RuntimeError(f"no {apple['scheme']}.app was built")
    if kind in ("sim", "ios"):
        full_screen(named[0])
    built.stamp(named[0], commit)
    return named[0]


def full_screen(app):
    """An iPad app that shares the screen is never turned when it asks. Written into the built app, because the
    `INFOPLIST_KEY_` build setting reaches only a project that generates its Info.plist (GENERATE_INFOPLIST_FILE).
    For iPad alone: the unfolded iPhone Duo boxes a portrait-only app that carries the plain key, with black at both sides."""
    path = Path(app) / "Info.plist"
    data = plistlib.loads(path.read_bytes())
    data["UIRequiresFullScreen~ipad"] = True
    path.write_bytes(plistlib.dumps(data, fmt=plistlib.FMT_BINARY))


class Reader:
    """One `ocr serve` for a whole run. Starting a reader for each picture, and trying each way of reading again, cost more
    than the reading did. One that dies or stops answering is replaced, and only that picture has no words."""

    def __init__(self, binary, wait=90):
        self.binary, self.wait, self.process, self.said, self.lock = binary, wait, None, "", threading.Lock()

    def start(self):
        self.process = subprocess.Popen([str(self.binary), "serve"], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                        stderr=subprocess.DEVNULL, text=True, bufsize=1)
        self.lines = queue.Queue()
        threading.Thread(target=self.listen, args=(self.process.stdout, self.lines), daemon=True).start()

    @staticmethod
    def listen(out, lines):
        for line in out:
            lines.put(line)
        lines.put(None)

    def __call__(self, picture):
        with self.lock:
            if not self.process or self.process.poll() is not None:
                self.start()
            words, end = [], time.time() + self.wait
            try:
                self.process.stdin.write(f"{picture}\n")
                while True:
                    line = self.lines.get(timeout=max(0.1, end - time.time()))
                    if line is None:
                        raise RuntimeError("the reader of words closed")
                    if line.startswith("\x04"):
                        break
                    words.append(line)
            except (OSError, queue.Empty) as err:
                # Its late answer must not be taken for the next picture's.
                self.stop()
                raise RuntimeError(f"the reader of words did not answer in {self.wait}s") from err
            how, _, said = line[1:].strip().partition(" ")
            if how != "ok":
                raise RuntimeError(f"the words could not be read: {said}")
            if said and said != self.said:          # once for each way it fell back
                self.said = said
                print(said, flush=True)
            return reading.text("".join(words))

    def stop(self):
        if self.process:
            self.process.kill()
            self.process.wait(timeout=10)
            for pipe in (self.process.stdin, self.process.stdout):
                with contextlib.suppress(OSError, ValueError):
                    pipe.close()
        self.process = None


def bundled(app, most=20_000_000):
    """The words the capture build itself ships as data (a bundled catalog, its strings), for a real device's screening: they
    are the app's own, to everyone who installs it."""
    out, size = [], 0
    for path in sorted(Path(app).rglob("*")) if Path(app).is_dir() else []:
        if path.suffix in (".json", ".txt", ".csv", ".xml", ".md", ".html") and path.is_file() and size < most:
            out.append(path.read_text(errors="replace")[:most - size])
            size += len(out[-1])
    return "\n".join(out)


def reader(folder):
    """The reader of words, built into `folder`. Whoever asks stops it."""
    binary = Path(folder) / "ocr"
    run("swiftc", "-O", HERE / "ocr.swift", "-o", binary, timeout=300)
    return Reader(binary)


class Native:
    """What the Apple lanes share: the helpers built from Swift, and waiting for a screen to be drawn. A lane says how a
    screen is shown (`showing`), and photographs it in one of two ways: `take` waits for its words, and `snap` does not."""

    kind = ""
    # `proven` refused the real server's address, and a copy for a device or this Mac is signed with no right to anything of the
    # owner's (`DeviceLane.sign`, `sandbox`): what the app draws is its invented data (shots/cover.py).
    invented = True

    def __init__(self, root, config):
        self.root, self.config = Path(root), config
        self.build = capture_id(config)
        self.source = ""
        self.spent, self.shot = {}, 0

    def __enter__(self):
        self.out = Path(tempfile.mkdtemp(prefix=f"shots-{self.kind}-{os.getpid()}-"))
        try:
            quiet()
            with self.timed("compiling the reader"):
                self.reader = Reader(self.tool("ocr"))
            with self.timed("building the app"):
                try:
                    self.app = build(self.root, self.config, self.kind)
                    proven(self.app, self.config)
                except Exception as err:
                    err.build = not getattr(err, "away", False)     # counted for this commit; an absent device never is
                    raise
                self.commit = built.checked(self.root, self.app)
            self.public = bundled(self.app)
            self.open()
        except BaseException:
            self.__exit__(*sys.exc_info())
            raise
        return self

    def __exit__(self, *exc):
        wrong = None
        try:
            self.close()
        except Exception as err:        # what is left on a device is said, whatever else went wrong
            wrong = str(err)
        finally:
            with contextlib.suppress(Exception):
                self.reader.stop()
            shutil.rmtree(self.out, ignore_errors=True)
        if wrong:
            left(wrong, exc)

    def open(self):
        pass

    def close(self):
        pass

    def tool(self, name):
        binary = self.out / name
        run("swiftc", "-O", HERE / f"{name}.swift", "-o", binary, timeout=300)
        return binary

    @contextlib.contextmanager
    def timed(self, what):
        """Where a run's seconds go; the run prints the sums."""
        began = time.time()
        try:
            yield
        finally:
            self.spent[what] = self.spent.get(what, 0) + time.time() - began

    def read(self, picture):
        with self.timed("reading words"):
            return self.reader(picture)

    def take(self, surface, how, shape, expect):
        with self.showing(surface, how, shape) as (frame, alive):
            picture, words, moving = self.settle(frame, expect)
            alive(picture)
        return picture, words, [], moving

    def snap(self, surface, how, shape):
        """The screen as soon as it is drawn and still, its words not read yet. -> (path, moving). Whoever reads it judges it;
        one that was still too early lacks its words, and is taken again by `take`, which waits for them."""
        with self.showing(surface, how, shape) as (frame, alive):
            self.shot += 1
            now, before = (self.out / f"snap-{self.shot}-{n}.png" for n in "ab")
            frame(before)
            end = time.time() + SNAP
            while True:
                time.sleep(GAP)
                frame(now)
                still = verify.same(before, now, top=STRIP) >= verify.SETTLED
                if (still and not verify.blind(now)) or time.time() > end:
                    break
                now, before = before, now
            alive(now)
            before.unlink(missing_ok=True)
        return now, not still

    def settle(self, frame, expect):
        """Frames until two match and the screen's words are on it, for WAIT seconds at most. -> (path, words, moving)"""
        before, after = self.out / "before.png", self.out / "after.png"
        end, still, since = time.time() + WAIT, False, None
        frame(before)
        while True:
            time.sleep(GAP)
            frame(after)
            still = verify.same(before, after, top=STRIP) >= verify.SETTLED
            late = time.time() > end
            if (still and not verify.blind(after)) or late:
                words = self.read(after)
                since = since or time.time()
                # A screen that has sat still this long without its words is not going to show them.
                if late or time.time() - since >= STILL or re.search(expect, verify.flat(words), re.I):
                    return after, words, not still
            else:
                since = None
            shutil.copyfile(after, before)


class SimLane(Native):
    """GitHub's simulators. One is made for each kind of device when it is first asked for, and the one before it is deleted:
    a runner has 7 GB, and two booted devices slow each other."""

    kind = "sim"

    @property
    def sealed(self):
        return verify.github_hosted()

    def open(self):
        if not os.environ.get("GITHUB_ACTIONS"):
            raise RuntimeError("simulators run on GitHub only, never on the owner's Mac")
        self.sims, self.lost, self.woken, self.opened, self.hinged = {}, 0, set(), set(), set()
        self.simctl = run("xcrun", "-f", "simctl").stdout.strip()      # asking xcrun again for every frame is a third of a frame
        self.list_runtimes()

    def list_runtimes(self):
        runtimes = json.loads(run("xcrun", "simctl", "list", "runtimes", "-j").stdout)["runtimes"]
        self.runtimes = sorted((r for r in runtimes if r["isAvailable"] and r["platform"] == "iOS"),
                               key=lambda r: version(r), reverse=True)

    def pick(self, name):
        """(the newest runtime that takes this device, the device type), or (None, None)"""
        return next(((r, d["identifier"]) for r in self.runtimes for d in r["supportedDeviceTypes"] if d["name"] == name), (None, None))

    def fetch_hinge_runtime(self, name):
        """GitHub's image lacks the runtime whose Duo opens (Dec 31, 2026: 9 GB, about two minutes). Without it the closed
        Duo is still taken, on what the image has."""
        runtime = self.pick(name)[0]
        if runtime and version(runtime) >= HINGE:
            return
        with self.timed("getting the runtime a Duo opens on"):
            try:
                run("xcodebuild", "-downloadPlatform", "iOS", timeout=1200)
            except (RuntimeError, subprocess.TimeoutExpired) as err:
                print(f"the iOS runtime did not download, so no open Duo here: {err}", flush=True)
            self.list_runtimes()

    def close(self):
        for udid, _ in getattr(self, "sims", {}).values():
            with contextlib.suppress(subprocess.TimeoutExpired):        # the machine is thrown away after the job
                run("xcrun", "simctl", "delete", udid, check=False, timeout=60)
        self.sims = {}

    def sim(self, name):
        if name in self.sims:
            udid, said = self.sims[name]
            self.source = said
            return udid
        self.close()
        if self.lost >= LOSES:
            raise Worn(f"{self.lost} simulators in a row stopped answering, so this machine takes no more")
        with self.timed("starting simulators"):
            return self.started(name)

    def ask(self, *args, timeout, **kw):
        """simctl, about the simulator that is running. One that does not answer in time is thrown away, and the next screen gets a
        new one. Waiting on it cost four minutes a screen, for as long as the job ran."""
        try:
            done = run(self.simctl, *args, timeout=timeout, **kw)
        except subprocess.TimeoutExpired:
            self.lost += 1
            print(f"the simulator did not answer `{args[0]}` in {timeout}s, and is thrown away", flush=True)
            self.close()
            raise Stuck(f"the simulator did not answer `{args[0]}` in {timeout}s")
        return done

    def started(self, name):
        if "Duo" in name:
            self.fetch_hinge_runtime(name)
        runtime, kind = self.pick(name)
        if not kind:
            raise RuntimeError(f"GitHub's image has no {name} simulator")
        for attempt in (1, 2):                  # one fresh simulator when the first boots badly
            udid = run("xcrun", "simctl", "create", f"shots {name}", kind, runtime["identifier"]).stdout.strip()
            try:
                run("xcrun", "simctl", "bootstatus", udid, "-b", timeout=BOOT)
                with contextlib.suppress(subprocess.TimeoutExpired):     # it hangs on the Duo, and is only the clock
                    run("xcrun", "simctl", "status_bar", udid, "override", "--time", "9:41", "--batteryState", "charged",
                        "--batteryLevel", "100", check=False, timeout=60)
                run("xcrun", "simctl", "install", udid, self.app, timeout=300)
                break
            except (RuntimeError, subprocess.TimeoutExpired) as err:
                with contextlib.suppress(subprocess.TimeoutExpired):
                    run("xcrun", "simctl", "delete", udid, check=False, timeout=180)
                if attempt == 2 and isinstance(err, subprocess.TimeoutExpired):
                    raise Worn(f"two {name} simulators did not start in time, so this machine takes no more") from err
                if attempt == 2:
                    raise
        said = f"GitHub, {name} simulator, {runtime['name']}"
        if version(runtime) >= HINGE:
            self.hinged.add(udid)
        self.sims[name] = (udid, said)
        self.source = said
        return udid

    def arrange(self, udid, shape):
        """Turn the device into the shape. Returns the arguments that pick the display to photograph. The Duo has two,
        and a screenshot that names neither fails: 1 is the outer one, which is what a closed Duo shows, and 3 is the
        inner one. A simulator starts closed and stays as the last test left it."""
        if not shape.startswith("Duo"):
            return []
        wanted = shape == "Duo open"
        if wanted != (udid in self.opened):
            self.hinge(udid, "open" if wanted else "closed")
            self.opened ^= {udid}
        return ["--display=3" if wanted else "--display=1"]

    def hinge(self, udid, pose):
        """Only XCUITest can move the hinge, so a test of our own (shots/hinge) is run, and the pictures follow it."""
        if udid not in self.hinged:
            raise RuntimeError(f"this simulator's runtime is older than iOS {HINGE[0]}.{HINGE[1]}, and its Duo does not open")
        with self.timed("moving the hinge"):
            done = run("xcodebuild", "test", "-project", HERE / "hinge" / "Hinge.xcodeproj", "-scheme", "Hinge", "-destination",
                       f"id={udid}", "-derivedDataPath", self.out / "hinge", "CODE_SIGNING_ALLOWED=NO", timeout=900, check=False,
                       env={**os.environ, "TEST_RUNNER_HINGE": pose})
        if done.returncode:
            said = [line for line in (done.stdout + done.stderr).splitlines() if "error:" in line]
            raise RuntimeError(f"the Duo did not go {pose}: {' | '.join(said[:4]) or (done.stderr or done.stdout)[-300:]}")

    @contextlib.contextmanager
    def showing(self, surface, how, shape):
        udid = self.sim(self.config["app"]["apple"].get("sims", {}).get(family(shape), SIMS[family(shape)]))
        display = self.arrange(udid, shape)
        env = {**os.environ, **{f"SIMCTL_CHILD_{k}": v for k, v in door(self.config, surface, how, shape).items()}}
        with self.timed("opening screens"):         # a simulator that has just started is slow to open its first app
            said = self.ask("launch", "--terminate-running-process", udid, self.build, env=env, timeout=150 if udid in self.woken else 300).stdout
        pid = int(said.strip().split()[-1])

        def frame(path):
            with self.timed("taking frames"):
                self.ask("io", udid, "screenshot", *display, path, timeout=60)
            self.lost = 0           # only a picture shows that it works: one that opens apps and never draws would be replaced for ever
            self.woken.add(udid)
            if shape.endswith("sideways"):
                upright(path)

        def alive(_):
            try:
                os.kill(pid, 0)
            except OSError:
                raise RuntimeError("the app was not running when its picture was taken (it closed or crashed)")

        yield frame, alive          # the next launch closes this one


def upright(path, turn=90):
    """A simulator photographs its panel, so a screen turned sideways can come out standing."""
    from PIL import Image
    with Image.open(path) as im:
        if im.height <= im.width:
            return
        turned = im.rotate(turn, expand=True)
    turned.save(path)


class MacLane(Native):
    """The Mac app on GitHub's Mac, or here in a sandbox, one window photographed by its id."""

    kind = "mac"
    alone = True        # one window is photographed: no status bar or banner is in it
    stole = False       # it took the owner's focus, so it is not opened again

    @property
    def sealed(self):
        return verify.github_hosted()

    @property
    def real(self):
        """On the owner's Mac one window of the capture build is photographed, never the screen, and it is screened as a
        real device's picture is."""
        return not os.environ.get("GITHUB_ACTIONS")

    def open(self):
        self.winid = self.tool("winid")
        plist = plistlib.loads((self.app / "Contents" / "Info.plist").read_bytes())
        self.binary = self.app / "Contents" / "MacOS" / plist["CFBundleExecutable"]
        product = run("sw_vers", "-productVersion").stdout.strip()
        self.here = not os.environ.get("GITHUB_ACTIONS")
        self.source = f"this Mac, macOS {product}, bench" if self.here else f"GitHub's Mac, macOS {product}"
        if self.here:
            # A run that was killed can leave the capture build open. Only a process of this very build is stopped.
            run("pkill", "-f", re.escape(str(self.binary)), check=False)
            if not may_photograph():        # `screencapture` would put a prompt on the owner's screen
                raise away("this process may not record the screen (System Settings, Privacy & Security, Screen Recording)")
            sandbox(self.app)
            asking = firewall.asking()      # it would put an alert on the owner's screen and wait for them
            key = firewall_key(self.app) if asking else None
            if asking and not (asking == "LuLu" and key and firewall.allowed(key)):
                if not self.config["app"]["apple"].get("mac_offline"):
                    raise away(f"{asking} has no rule that lets {key or self.build} connect, and it would ask on the owner's "
                               "screen. Once for good: `shots.py mac-approve` in this app's folder, then Allow. An app whose Mac "
                               "screens need no network says `mac_offline` instead")
                sandbox(self.app, network=False)
            proven(self.app, self.config)

    def approve(self, minutes=10):
        """Open this app's capture build once, behind, so that the owner can answer the firewall for good. -> whether LuLu now
        lets it connect"""
        if os.environ.get("GITHUB_ACTIONS") or not lent():
            raise away("this Mac is not lent out (`mac-runner status`), so no window opens on the owner's screen")
        app = build(self.root, self.config, self.kind)
        sandbox(app)
        proven(app, self.config)
        key = firewall_key(app)
        if not key:
            raise away("this Mac has no Apple Development identity, so a rule would not last past the next build")
        if firewall.asking() != "LuLu":
            print(f"{self.build}: no LuLu runs here that would have to be told", flush=True)
            return True
        if firewall.allowed(key):
            print(f"{self.build}: LuLu already allows {key}", flush=True)
            return True
        binary = app / "Contents" / "MacOS" / plistlib.loads((app / "Contents" / "Info.plist").read_bytes())["CFBundleExecutable"]
        print(f"{self.build}: opening it once. Click Allow in the LuLu alert (leave its duration as it is); waiting {minutes} "
              "minutes", flush=True)
        # With a screen's own door, as a capture opens it: without one the app starts as a person's copy would.
        ways = [(s, r.get("mac") or r.get("apple")) for s, r in self.config.get("routes", {}).items()]
        surface, how = next(((s, r) for s, r in ways if r), ("", {}))
        run("open", "-g", "-n", *[part for key, value in door(self.config, surface, how, "Mac").items()
                                  for part in ("--env", f"{key}={value}")], app)
        try:
            end = time.time() + minutes * 60
            while time.time() < end:
                if firewall.allowed(key):
                    print(f"{self.build}: allowed. Every later build with this id and certificate is covered", flush=True)
                    return True
                time.sleep(3)
            print(f"{self.build}: no Allow was seen for {key}. If no alert came up, the app connects to nothing: give its "
                  "tools/shots.json `app.apple.mac_offline` instead", flush=True)
            return False
        finally:
            run("pkill", "-f", re.escape(str(binary)), check=False)

    @contextlib.contextmanager
    def showing(self, surface, how, shape):
        env = door(self.config, surface, how, shape)
        if self.stole:
            raise Worn("the capture build came to the front, and no more screens are opened here")
        # Here, `open -g` starts it behind what the owner is doing and it is never brought forward.
        before = front_pid() if self.here else None
        process = Background(self.app, self.binary, env) if self.here else \
            subprocess.Popen([str(self.binary)], env={**os.environ, **env}, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        # Settings is a second window, smaller than the main one: the frontmost is taken, not the largest.
        front = ["front"] if env.get("APP_OPEN_SETTINGS") == "1" else []
        try:
            def window():
                end = time.time() + WAIT
                while time.time() < end:
                    found = run(self.winid, process.pid, *front, check=False).stdout.strip()
                    if found:
                        return found
                    time.sleep(GAP)
                raise RuntimeError("the app showed no window")

            def behind():
                if self.here and before != process.pid and front_pid() == process.pid:
                    self.stole = True       # a fault in the capture build: it must never take the owner's focus
                    raise Worn("it came to the front, over what the owner was doing")

            def frame(path):
                behind()
                with self.timed("taking frames"):
                    run("screencapture", "-x", "-o", f"-l{window()}", path, timeout=60)

            def alive(_):
                if process.poll() is not None:
                    raise RuntimeError("the app was not running when its picture was taken (it closed or crashed)")
                behind()

            time.sleep(2)
            yield frame, alive
        finally:
            process.send_signal(signal.SIGTERM)
            with contextlib.suppress(subprocess.TimeoutExpired):
                process.wait(timeout=10)
            if process.poll() is None:
                process.kill()


class Background:
    """An app opened without taking focus (`open -g -n`), found by the path of its binary, and stopped by its own number.
    Answers as a Popen does."""

    def __init__(self, app, binary, env):
        self.match = re.escape(str(binary))
        before = self.found()
        # Light whatever the owner's Mac is set to, as every other picture is: for this launch only, nothing of theirs changes.
        run("open", "-g", "-n", "-F", *[w for k, v in env.items() for w in ("--env", f"{k}={v}")], app,
            "--args", "-NSRequiresAquaSystemAppearance", "YES")
        end = time.time() + WAIT
        while not (new := self.found() - before):
            if time.time() > end:
                raise RuntimeError("the app did not start")
            time.sleep(0.3)
        self.pid = max(new)

    def found(self):
        return {int(x) for x in run("pgrep", "-f", self.match, check=False).stdout.split()}

    def poll(self):
        return None if self.pid in self.found() else 0

    def send_signal(self, sig):
        with contextlib.suppress(ProcessLookupError):
            os.kill(self.pid, sig)

    def kill(self):
        self.send_signal(signal.SIGKILL)

    def wait(self, timeout=10):
        end = time.time() + timeout
        while self.poll() is None:
            if time.time() > end:
                raise subprocess.TimeoutExpired("the app", timeout)
            time.sleep(0.2)


def test_device(name, platform, lane="ios"):
    """The row of a test device on this Mac's own bench. Anything marked as a person's is refused."""
    entry = benchrow.may(name, benchrow.LANE_ACTS[lane], lane)
    if entry.get("role") != "test" or entry.get("use"):
        raise RuntimeError(f"{name} is not a test device, so no capture build goes on it")
    if platform == "tvos" or platform == entry.get("platform"):
        return entry
    raise RuntimeError(f"{name} is a {entry.get('platform')} device, not {platform}")


class Devicectl:
    """What the iPhone and iPad lane asks a test device, with no code of the app's: not every app carries the tools."""

    def devicectl(self, *args, timeout=90):
        return run("xcrun", "devicectl", *args, check=False, timeout=timeout)

    def capture(self, udid, path):
        Path(path).unlink(missing_ok=True)
        self.devicectl("device", "capture", "screenshot", "--device", udid, "--destination", str(path), timeout=45)

    def app_pids(self, udid, executable):
        """PIDs of the app's main executable, or None when the device could not be asked."""
        with tempfile.TemporaryDirectory() as temp:
            said = Path(temp) / "p.json"
            self.devicectl("device", "info", "processes", "--device", udid, "-j", str(said))
            if not said.is_file():
                return None
            found = json.loads(said.read_text()).get("result", {}).get("runningProcesses", [])
        # The phone gives each as a file: address, so a space is written %20.
        paths = [(p["processIdentifier"], unquote(str(p.get("executable", ""))).rstrip("/")) for p in found]
        # The person's app and our copy of it (`-shots.app`) alike.
        ends = (f"{executable}.app/{executable}", f"{executable}-shots.app/{executable}")
        return [pid for pid, path in paths if path.endswith(ends) and "/PlugIns/" not in path]

    def lying(self, udid):
        """`landscapeLeft`, `portrait`, and so on: how the device is held, or "" when it does not say."""
        with tempfile.TemporaryDirectory() as temp:
            said = Path(temp) / "d.json"
            self.devicectl("device", "info", "displays", "--device", udid, "-j", str(said))
            if not said.is_file():
                return ""
            return json.loads(said.read_text()).get("result", {}).get("orientation", {}).get("currentDeviceNonFlatOrientation", "")

    def orientation(self, udid):
        """How the device says it is turned (`portrait`, `landscapeLeft`), or "" when it cannot say."""
        said = self.devicectl("device", "orientation", "get", "--device", udid, timeout=60)
        found = re.search(r"Orientation:\s*(\w+)", said.stdout or "")
        return found[1] if not said.returncode and found else ""

    def turn(self, udid, to):
        """Turn it, and say whether it then says so."""
        done = self.devicectl("device", "orientation", "set", "--device", udid, to, timeout=60)
        return not done.returncode and self.orientation(udid) == to

    def terminate_verified(self, udid, executable):
        pids = self.app_pids(udid, executable)
        if pids is None:
            return False, "could not list processes on the device"
        for pid in pids:
            self.devicectl("device", "process", "terminate", "--device", udid, "--pid", str(pid), timeout=60)
        if pids:
            time.sleep(3)
        still = self.app_pids(udid, executable)
        if still:
            return False, f"still running: pids {still}"
        if still is None:
            return False, "could not list processes to check"
        return True, f"stopped {pids}, and the device says it is gone" if pids else "not running"


def removed(ctl, udid, build, folder):
    """Uninstall our capture copy and ask whether it is gone. Only an id ending `.shots` is ever removed. -> (gone, what was said)"""
    if not build.endswith(".shots"):
        raise RuntimeError(f"REFUSED: {build} is not a capture build, so it is not removed")
    ctl.devicectl("device", "uninstall", "app", "--device", udid, build, timeout=120)
    said = Path(folder) / "apps.json"
    said.unlink(missing_ok=True)
    done = ctl.devicectl("device", "info", "apps", "--device", udid, "--bundle-id", build, "-j", str(said), timeout=90)
    return gone_from(done, said, build)


def gone_from(done, said, build):
    """(whether `devicectl device info apps` said the app is not there, what it said)"""
    try:
        if done.returncode:
            raise ValueError
        apps = json.loads(said.read_text())["result"]["apps"]
    except (OSError, ValueError, KeyError):
        return False, f"the device did not say whether {build} is still on it"
    return (False, f"{build} is still on it") if apps else (True, f"{build} was removed")


class DeviceLane(Native):
    """A bench iPhone, under its lease: the capture build, signed here with the team's wildcard profile."""

    kind = "ios"
    sealed = False      # a phone's screenshot holds whatever is on the phone,
    real = True         # so it takes only the app's own screens (shots/verify.py)
    platform = "ios"
    dialog = False      # set when a picture showed a system prompt: nothing more is opened or photographed

    def __init__(self, root, config, device="iphone"):
        super().__init__(root, config)
        self.device = device

    def open(self):
        from mac import devlease
        # The owner's own phone is refused here.
        self.ad, entry = Devicectl(), test_device(self.device, self.platform, "ipad" if self.platform == "ipados" else "ios")
        self.procs = self.ad
        self.udid = entry["udid"]
        self.lease = devlease.hold([self.device], task="screen pictures", wait=0)
        try:
            self.lease.__enter__()
        except RuntimeError as err:
            self.lease = None
            raise away(str(err))
        self.cleared()
        self.put_on(entry)

    installed = False

    def uninstall(self, build):
        return removed(self.procs, self.udid, build, self.out)

    def cleared(self):
        """Remove what a run that was killed left here, before anything is put on the device."""
        for build in installed.owed(self.device):
            try:
                gone, said = self.uninstall(build)
            except (OSError, RuntimeError, subprocess.SubprocessError) as err:
                gone, said = False, f"{build} could not be removed: {err}"
            if gone:
                installed.clear(self.device, build)
            print(f"{self.device}: an earlier run left {build}. {said}", flush=True)

    def put_on(self, entry):
        self.ready(entry)
        self.signed = self.sign()
        self.installed = True       # said before it is asked, so a run stopped half way still removes it
        installed.note(self.device, self.build)
        done = self.ad.devicectl("device", "install", "app", "--device", self.udid, str(self.signed), timeout=240)
        if done.returncode:
            raise RuntimeError(f"the capture build did not install: {(done.stdout + done.stderr)[-300:]}")
        self.executable = plistlib.loads((self.signed / "Info.plist").read_bytes())["CFBundleExecutable"]
        # The person's own app has the same name. It is closed, so that its data is never on the screen to be photographed.
        closed, said = self.procs.terminate_verified(self.udid, self.executable)
        if not closed:
            raise RuntimeError(f"an app named {self.executable} could not be closed: {said}")
        self.source = f"{entry.get('model') or self.device}, bench"
        self.find_turn()

    # A bench iPhone or iPad is turned from here and left as it was found. What it was is written down first, so that a run
    # that died is put right by the next one. The owner's phone is never turned.
    lay = now = ""       # how it was found and how it is now; `found` is a television's power and the Duo's processes

    def turned_file(self):
        return store.home() / f"turned-{self.device}.json"

    def find_turn(self):
        if getattr(self, "personal", False) or self.platform not in ("ios", "ipados"):
            return
        self.lay = self.now = self.ad.orientation(self.udid)
        left = self.turned_file()
        if left.is_file():      # a run that died left it turned: what it had found is what it goes back to
            with contextlib.suppress(OSError, ValueError, KeyError):
                self.lay = json.loads(left.read_text())["found"]

    def turn_for(self, shape):
        """Turn the device the shape's way. A device that cannot say how it is turned is left as it lies."""
        to = "landscapeLeft" if shape.endswith("sideways") else "portrait"
        if not self.lay or self.now.startswith(to[:8]):
            return
        left = self.turned_file()
        if not left.is_file():
            left.parent.mkdir(parents=True, exist_ok=True)
            left.write_text(json.dumps({"found": self.lay}))
        if not self.ad.turn(self.udid, to):
            raise Stuck(f"{self.device} would not turn to {to}")
        self.now = to

    def turn_back(self):
        if not self.lay or not self.turned_file().is_file():
            return
        if self.ad.turn(self.udid, self.lay):
            self.turned_file().unlink(missing_ok=True)
        else:
            print(f"{self.device}: NOT PUT BACK: it is still turned, and was {self.lay}", flush=True)

    def ready(self, entry):
        if getattr(self.ad, "locked", lambda _: False)(self.udid):
            raise RuntimeError(f"{self.device} is locked")

    def close(self):
        """Stop the capture copy and remove it. Removing it also takes down a system prompt it left."""
        try:
            with contextlib.suppress(Exception):
                self.turn_back()
            if self.installed:
                if getattr(self, "executable", None):
                    try:
                        print(f"{self.device}: the capture build is {self.procs.terminate_verified(self.udid, self.executable)[1]}")
                    except Exception as err:        # the removal below still ends it
                        print(f"{self.device}: it could not be stopped: {err}")
                gone, said = removed(self.procs, self.udid, self.build, self.out)
                if not gone:
                    raise RuntimeError(f"{self.device}: {said}")
                self.installed = False
                installed.clear(self.device, self.build)
                print(f"{self.device}: {said}")
        finally:
            if getattr(self, "lease", None):
                self.lease.__exit__(None, None, None)

    def sign(self):
        copy = self.out / f"{self.app.stem}-shots.app"      # our copy's processes are told from the owner's app by this
        shutil.copytree(self.app, copy, symlinks=True)
        for extra in ("Extensions", "PlugIns"):                    # they need entitlements a capture build must not have
            shutil.rmtree(copy / extra, ignore_errors=True)
        found = run("security", "find-identity", "-v", "-p", "codesigning").stdout
        who = re.search(r"\b([0-9A-F]{40})\b \"Apple Development", found)
        if not who:
            raise RuntimeError("this Mac has no Apple Development identity")
        profile, entitled = wildcard(self.udid)
        (copy / "embedded.mobileprovision").write_bytes(profile.read_bytes())
        prefix = entitled["application-identifier"].partition(".")[0]
        if self.platform in ("ios", "ipados"):
            (copy / "Frameworks").mkdir(exist_ok=True)
            run(*floating.command(copy / "Frameworks" / floating.NAME), timeout=120)
        wanted = {"application-identifier": f"{prefix}.{self.build}", "get-task-allow": True,
                  "com.apple.developer.team-identifier": entitled.get("com.apple.developer.team-identifier", prefix)}
        rights = self.out / "rights.plist"
        rights.write_bytes(plistlib.dumps(wanted))
        for inner in sorted(copy.rglob("*"), key=lambda p: len(p.parts), reverse=True):
            if inner.suffix in (".framework", ".dylib"):
                run("codesign", "--force", "--sign", who[1], inner)
        run("codesign", "--force", "--sign", who[1], "--entitlements", rights, copy)
        proven(copy, self.config)
        return copy

    blanks = 0

    def blank(self):
        """A device that gives no picture says nothing about the screen. LOSES in a row, and it is left."""
        self.blanks += 1
        raise (Worn if self.blanks > LOSES else Stuck)("the device gave no picture")

    # A picture is kept only between two looks at the app's bare screen with nothing on it (shots/floating.py).
    clean = (0, "")

    def shoot(self, shape, path):
        with self.timed("taking frames"):
            self.ad.capture(self.udid, str(path))
        if not Path(path).is_file():
            self.blank()
        self.blanks = 0
        if shape.endswith("sideways"):
            upright(path)

    def bare(self, shape):
        """Open the app bare and see that nothing else is on the screen, or take no more."""
        self.clean = (0, "")
        with self.timed("looking for floating windows"):
            self.turn_for(shape)
            self.launch(floating.ENV)
            frame, end = self.out / "bare.png", time.time() + BARE
            while True:
                time.sleep(GAP)
                self.shoot(shape, frame)
                why = floating.over(frame, self.always_covered(shape, frame))
                frame.unlink(missing_ok=True)
                if not why:
                    break
                if time.time() > end:
                    self.floated(why)
        self.clean = (time.time(), shape)

    def floated(self, why):
        raise Worn(f"{why} on {self.device}, and it takes no more")

    def always_covered(self, shape, frame):
        from PIL import Image
        with Image.open(frame) as image:
            size = image.size
        # The Duo's column is as deep as its clock stands, here as in the picture that is kept.
        pieces = self.read(frame).pieces if shape in cover.DUO else ()
        return cover.status(size, shape, pieces)

    def before(self, shape):
        when, last = self.clean
        if last != shape or time.time() - when > FRESH:
            self.bare(shape)

    def between(self, shape, took):
        """What `took` gives, its picture first, kept only if the screen was clean before it and after it."""
        self.before(shape)
        result = took()
        try:
            self.bare(shape)
        except BaseException:
            Path(result[0]).unlink(missing_ok=True)
            raise
        return result

    def take(self, surface, how, shape, expect):
        return self.between(shape, lambda: Native.take(self, surface, how, shape, expect))

    def snap(self, surface, how, shape):
        return self.between(shape, lambda: Native.snap(self, surface, how, shape))

    @contextlib.contextmanager
    def showing(self, surface, how, shape):
        with self.timed("opening screens"):
            self.turn_for(shape)
            pid = self.launch(door(self.config, surface, how, shape))

        def frame(path):
            self.shoot(shape, path)

        def alive(picture):
            # By the number this launch was given: the person's own app has the same name and must not count.
            if pid not in (self.procs.app_pids(self.udid, self.executable) or []):
                Path(picture).unlink(missing_ok=True)       # whatever is on the phone now is not ours to keep
                raise RuntimeError("the app was not running when its picture was taken (it closed or crashed)")

        yield frame, alive

    def launch(self, env):
        """Open the capture build, by its own id. -> its process number"""
        if self.dialog:
            raise Worn(f"a system dialog is on {self.device}, and it takes no more until the capture build is removed")
        said = self.out / "launch.json"
        said.unlink(missing_ok=True)
        done = self.ad.devicectl("device", "process", "launch", "--terminate-existing", "--device", self.udid,
                                 "-e", json.dumps(env), "-j", str(said), self.build, timeout=90)
        with contextlib.suppress(OSError, ValueError, KeyError):
            if not done.returncode:
                return json.loads(said.read_text())["result"]["process"]["processIdentifier"]
        said = (done.stderr or done.stdout).strip()
        if re.search(r"FBSOpenApplication.*\b7\b|\bLocked\b", said, re.S):
            raise Worn(f"{self.device} is locked")
        raise RuntimeError(f"the app did not open: {said[-200:]}")


def wildcard(udid):
    """(path, entitlements) of a development profile for any id that includes this device."""
    folders = (Path.home() / "Library/Developer/Xcode/UserData/Provisioning Profiles",
               Path.home() / "Library/MobileDevice/Provisioning Profiles")
    for path in (p for folder in folders if folder.is_dir() for p in folder.glob("*.mobileprovision")):
        data = run("security", "cms", "-D", "-i", path, check=False).stdout
        with contextlib.suppress(Exception):
            profile = plistlib.loads(data.encode())
            entitled = profile["Entitlements"]
            if (entitled["application-identifier"].endswith(".*") and entitled.get("get-task-allow")
                    and udid in profile.get("ProvisionedDevices", []) and profile["ExpirationDate"].timestamp() > time.time()):
                return path, entitled
    raise RuntimeError("no development profile for any id includes this device")


class PadLane(DeviceLane):
    """The bench iPad, under its lease. It is used as the iPhone is; only its shapes differ."""

    platform = "ipados"
    held = ""       # how it is lying, read when the lane opens

    def __init__(self, root, config, device=None):
        super().__init__(root, config, device or "ipad")

    def put_on(self, entry):
        super().put_on(entry)
        self.held = self.ad.lying(self.udid)

    def takes(self, shape):
        """An app fills the screen as the iPad lies. One that can be turned from here takes both ways."""
        if self.lay or not self.held or self.held.startswith("landscape") == shape.endswith("sideways"):
            return None
        how = "sideways" if self.held.startswith("landscape") else "upright"
        return f"the iPad is lying {how}; turn it to take this one"


# The only things the Duo is ever asked. It is the owner's own phone. Removing is only ever our own capture build, which the
# owner allowed (January 1, 2027): the tools clean up after themselves.
DUO_VERBS = (("install", "app"), ("process", "launch"), ("process", "terminate"), ("capture", "screenshot"),
             ("info", "processes"), ("info", "displays"), ("uninstall", "app"), ("info", "apps"))


def duo_row():
    """The app-only phone's row of this Mac's own bench, inside the owner's loan. Only the owner's file says what may run on it."""
    row = benchrow.may("duo", benchrow.LANE_ACTS["duo"], "duo")
    if row.get("use") != "app-only":
        raise away("this Mac's bench names no app-only `duo`")
    return row


def unlisted(row, build):
    """Why the capture build may not go on the phone, or None. The id with `.shots` must be listed itself: listing the app's
    own id does not allow it."""
    if build.endswith(".shots") and build in row.get("apps", []):
        return None
    return f"{build} is not in `apps` of `duo` on this Mac's bench. Only the owner adds it"


def active_display(said):
    """(pose, display id, orientation) of the screen that is lit, from `devicectl device info displays -j`. A pose is
    `Duo open`, `Duo closed`, or None when no screen is lit or it is neither."""
    result = said["result"]
    lit = [d for d in result["displays"] if d.get("active") and d.get("backlightState") != "off"]
    if len(lit) != 1:
        return None, None, None
    width, height = lit[0]["bounds"][1]
    ratio = max(width, height) / max(1, min(width, height))
    pose = next((name for name, r in roster.DUO.items() if abs(ratio - r) < 0.002), None)
    return pose, lit[0]["uniqueId"], result.get("orientation", {}).get("currentDeviceNonFlatOrientation")


class Spoiled(RuntimeError):
    """The frame may not be of our app: the owner may be using the phone. It is deleted, and nothing more is done."""


class DuoLane(DeviceLane):
    """The owner's iPhone Duo. Our capture build is installed, opened, photographed, and closed, and nothing else: every
    devicectl call goes through `ctl`. Only the pose the phone is in can be taken. At the first sign of another hand the lane
    stops."""

    personal = True

    def __init__(self, root, config):
        super().__init__(root, config, "duo")
        self.pid = self.udid = self.lease = self.spoiled = None
        self.found = set()          # processes of our copy that this run did not open by number

    def lent(self):
        """Raise unless the owner's loan is in force."""
        if not loan.until("duo"):
            raise away("the Duo is not lent: `shots.py lend duo --minutes 60`, only after the owner says it is set down")

    def ctl(self, group, verb, *args, timeout=90):
        if (group, verb) not in DUO_VERBS:
            raise RuntimeError(f"REFUSED: the Duo is never asked `device {group} {verb}`")
        if (group, verb) == ("process", "launch") and args[-1] != self.build:
            raise RuntimeError(f"REFUSED: only {self.build} is opened on the Duo")
        if (group, verb) == ("process", "terminate") and str(args[-1]) not in {str(p) for p in {self.pid, *self.found} if p}:
            raise RuntimeError("REFUSED: only the process this run opened is stopped on the Duo")
        # This run's own copy, or one an earlier run wrote down that it installed. Never an id that is no capture build.
        mine = [b for b in (self.build, *installed.owed("duo")) if b.endswith(".shots")]
        if (group, verb) == ("uninstall", "app") and not (len(args) == 1 and args[0] in mine):
            raise RuntimeError(f"REFUSED: only {self.build} is removed from the Duo")
        if (group, verb) == ("info", "apps") and not (tuple(args[:1]) == ("--bundle-id",) and args[1] in mine):
            raise RuntimeError(f"REFUSED: the Duo is only asked about {self.build}")
        return run("xcrun", "devicectl", "device", group, verb, "--device", self.udid, *args, check=False, timeout=timeout)

    def asked(self, group, verb, *args):
        said = self.out / f"{verb}.json"
        said.unlink(missing_ok=True)
        done = self.ctl(group, verb, *args, "-j", str(said))
        if done.returncode or not said.is_file():
            raise Worn(f"the Duo did not answer `{group} {verb}`: {(done.stderr or done.stdout).strip()[-200:]}")
        return json.loads(said.read_text())

    def uninstall(self, build):
        """Remove a capture copy and ask whether it is gone. -> (gone, what was said)"""
        try:
            self.ctl("uninstall", "app", build, timeout=120)
            said = self.out / "apps.json"
            said.unlink(missing_ok=True)
            done = self.ctl("info", "apps", "--bundle-id", build, "-j", str(said))
        except (OSError, subprocess.SubprocessError) as err:
            return False, f"the phone did not answer the removal: {err}"
        return gone_from(done, said, build)

    def display(self):
        return active_display(self.asked("info", "displays"))

    def alive_now(self):
        return any(p.get("processIdentifier") == self.pid for p in self.asked("info", "processes")["result"]["runningProcesses"])

    def open(self):
        from mac import devlease
        self.lent()
        row = duo_row()
        why = unlisted(row, self.build)
        if why:
            raise away(why)
        self.udid = row["udid"]
        try:
            self.lease = devlease.hold(["duo"], task="screen pictures", wait=0)
            self.lease.__enter__()
        except RuntimeError as err:
            self.lease = None
            raise away(str(err))
        try:
            self.pose, self.screen, self.turned = self.display()
        except RuntimeError as err:
            raise away(str(err))
        if not self.pose:
            raise away("the Duo's screen is off or it is not open or closed, so it is left alone")
        self.cleared()
        self.signed = self.sign()
        self.executable = plistlib.loads((self.signed / "Info.plist").read_bytes())["CFBundleExecutable"]
        self.lent()
        self.installed = True       # said before it is asked, so a run stopped half way still removes it
        installed.note("duo", self.build)
        done = self.ctl("install", "app", str(self.signed), timeout=240)
        if done.returncode:
            raise away(f"the capture build did not install on the Duo: {(done.stdout + done.stderr).strip()[-300:]}")
        self.source = "iPhone Duo, bench"

    def takes(self, shape):
        return None if shape == self.pose else f"the Duo is {self.pose.split()[1]}, and its pose cannot be set from here"

    def ours(self):
        """The numbers of our copy's processes: the one this run opened, and any under our copy's own folder name. The
        owner's app of the same name is under another."""
        found = self.asked("info", "processes")["result"]["runningProcesses"]
        mine = f"{self.executable}-shots.app/{self.executable}"
        return {p["processIdentifier"] for p in found if p["processIdentifier"] == self.pid
                or unquote(str(p.get("executable", ""))).rstrip("/").endswith(mine)}

    def stop_ours(self):
        """Stop every process of our copy, ask again, and try twice. -> those left"""
        for _ in range(2):
            self.found = self.ours()
            if not self.found:
                return set()
            for pid in self.found:
                self.ctl("process", "terminate", "--pid", str(pid))
        return self.ours()

    def close(self):
        wrong = []
        try:
            if self.installed:
                try:
                    running_still = self.stop_ours()
                except RuntimeError as err:     # the removal below still ends it
                    running_still = str(err)
                gone, what = self.uninstall(self.build)
                if gone:
                    installed.clear("duo", self.build)
                else:
                    wrong.append(what)
                if running_still:
                    try:
                        if self.ours():
                            wrong.append(f"our app is still running ({running_still})")
                    except RuntimeError as err:
                        wrong.append(str(err))
                if not wrong:
                    self.installed = False
                    print("duo: the capture build was stopped and removed, and the phone says it is gone")
        finally:
            if self.lease:
                self.lease.__exit__(None, None, None)
        if wrong:
            raise RuntimeError(f"duo: {'; '.join(wrong)}")

    def launch(self, env):
        self.pid = None         # a launch that fails must not leave the last, dead number standing for it
        said = self.out / "launch.json"
        said.unlink(missing_ok=True)
        done = self.ctl("process", "launch", "--terminate-existing", "-e", json.dumps(env), "-j", str(said), self.build)
        with contextlib.suppress(OSError, ValueError, KeyError):
            if not done.returncode:
                self.pid = json.loads(said.read_text())["result"]["process"]["processIdentifier"]
                return self.pid
        raise Worn(f"the app did not open on the Duo (is it locked?): {(done.stderr or done.stdout).strip()[-200:]}")

    def spoil(self, picture, why):
        for path in [picture, *self.out.glob("*.png")]:
            if path:
                Path(path).unlink(missing_ok=True)
        self.spoiled = why
        raise Spoiled(why)

    def untouched(self, picture):
        """The frame is kept only while our process lives and the phone is as it was."""
        if not self.alive_now():
            self.spoil(picture, "our app was no longer running")
        if self.display() != (self.pose, self.screen, self.turned):
            self.spoil(picture, "the phone was turned, folded, or its screen went off")

    def shoot(self, shape, path):
        with self.timed("taking frames"):
            self.ctl("capture", "screenshot", "--display-unique-id", self.screen, "--destination", str(path), timeout=45)
        if not Path(path).is_file():
            self.spoil(None, "the phone gave no picture")
        if shape == "Duo open":
            upright(path)

    def floated(self, why):
        for path in self.out.glob("*.png"):
            path.unlink(missing_ok=True)
        raise Worn(f"{why} on the Duo, and it is left alone from here")

    def take(self, surface, how, shape, expect):
        self.lent()             # a loan that ended takes no more
        self.before(shape)
        with self.timed("opening screens"):
            self.launch(door(self.config, surface, how, shape))
        self.untouched(None)

        picture, words, moving = self.settle(lambda path: self.shoot(shape, path), expect)
        self.untouched(picture)
        if verify.DIALOG.search(words) or not re.search(expect, verify.flat(words), re.I):
            self.spoil(picture, "the frame does not show the screen that was asked for")
        self.bare(shape)        # and nothing floated over it (a failure deletes every frame)
        self.untouched(picture)
        return picture, words, [], moving


def away(why):
    """The device cannot be had now: no screen's try is used up, and the lane is not counted as broken."""
    err = RuntimeError(why)
    err.away = True
    return err


class TvLane(DeviceLane):
    """A bench Apple TV (`SHOTS_TV`, or `atv`), under its lease. It is a household television: one that is playing something is
    left alone, one that was off is turned off again, and the capture build is removed."""

    kind = platform = "tvos"
    unseen = True       # nothing says which app is in front of a television, so a person looks before a picture is published

    def between(self, shape, took):
        return took()       # that person sees what floats, too

    def __init__(self, root, config, device=None):
        super().__init__(root, config, device or os.environ.get("SHOTS_TV", "atv"))
        self.found = self.atv = None

    def ready(self, entry):
        self.atv = self.ad.ATV(entry)
        state = self.atv.power_state()
        if state is None:
            raise RuntimeError(f"{self.device} does not say whether it is on, so it is left alone")
        if state == "on" and watching(self.atv):
            raise RuntimeError(f"someone may be watching {self.device}")
        self.found = state
        if state == "off" and not self.atv.wake():
            raise RuntimeError(f"{self.device} did not wake")

    def open(self):
        sys.path.insert(0, str(self.root / "tools"))
        try:
            import apple_device
            import bench
            import devlease
            self.ad = apple_device
            benchrow.may(self.device, benchrow.LANE_ACTS["tvos"], "tvos")
            self.procs = Devicectl()        # the engine's own: an app's older copy does not know our copy's folder name
            entry = bench.require(self.device, platforms=(self.platform,))     # an owner's personal device is refused here
            if entry.get("role") != "test":
                raise RuntimeError(f"{self.device} is not a test device, so no capture build goes on it")
            self.udid = entry["udid"]
            self.lease = devlease.hold([bench.lease_name(entry)], task="screen pictures", wait=0)
            self.lease.__enter__()
            self.cleared()
            self.put_on(entry)
        except ImportError as err:
            raise away(f"this app has no tools/{err.name}.py, which a television needs")
        except RuntimeError as err:
            err.away = True         # the television, not a screen or the build: nothing is used up
            raise

    def launch(self, env):
        if self.atv.power_state() != "on":
            raise Worn(f"{self.device} is no longer on: someone turned it off, so it takes no more")
        return super().launch(env)

    def close(self):
        wrong = None
        try:
            if self.installed:
                if getattr(self, "executable", None):
                    try:
                        print(f"{self.device}: {self.procs.terminate_verified(self.udid, self.executable)[1]}")
                    except Exception as err:        # the removal below still ends it
                        print(f"{self.device}: it could not be stopped: {err}")
                gone, said = removed(self.procs, self.udid, self.build, self.out)
                wrong = None if gone else said
                self.installed = not gone
                if gone:
                    installed.clear(self.device, self.build)
                print(f"{self.device}: {said}")
            if self.found == "off":
                # Said here, not in the app's tools/apple_device.py, which never powers a test device off.
                self.atv._run("turn_off", timeout=40)
                time.sleep(4)
                print(f"{self.device}: power now {self.atv.power_state() or 'unknown'}")
        finally:
            if getattr(self, "lease", None):
                self.lease.__exit__(None, None, None)
        if wrong:
            raise RuntimeError(f"{self.device}: {wrong}")


def tidy():
    """Remove every capture copy the tools wrote down and have not seen gone. Each device passes the same gate as its lane, and
    is held for the removal. -> the lines to say, and whether any copy is still there"""
    from mac import devlease
    said, remain = [], False
    for device, build in installed.owed():
        name = "duo" if device == "duo" else "tvos" if device.startswith("atv") else "ipad" if device.startswith("ipad") else "ios"
        try:
            row = benchrow.may(device, ("query", "install"), name)
            with devlease.hold([device], task="removing a capture build", wait=0), tempfile.TemporaryDirectory() as folder:
                if name == "duo":
                    lane = DuoLane.__new__(DuoLane)
                    lane.build, lane.udid, lane.out, lane.pid, lane.found = build, row["udid"], Path(folder), None, set()
                    gone, what = lane.uninstall(build)
                else:
                    gone, what = removed(Devicectl(), row["udid"], build, folder)
        except (OSError, KeyError, RuntimeError, subprocess.SubprocessError) as err:
            gone, what = False, str(err)
        if gone:
            installed.clear(device, build)
        remain = remain or not gone
        said.append(f"{device}: {what}" if gone else f"{device}: {build} is still written down. {what}")
    return said or ["Nothing the tools installed is left on a device."], remain


def watching(atv):
    """Whether the television is playing or paused on something. One that cannot be asked counts as watched."""
    with contextlib.suppress(OSError, subprocess.SubprocessError, AttributeError):
        said = atv._run("playing", timeout=30).stdout
        if "Device state:" in said:
            return "Device state: Idle" not in said
    return True


LANES = {"sim": SimLane, "mac": MacLane, "ios": DeviceLane, "ipad": PadLane, "duo": DuoLane, "tvos": TvLane}
