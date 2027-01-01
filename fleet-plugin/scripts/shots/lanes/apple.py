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

from shots import verify

HERE = Path(__file__).resolve().parents[1]
SIMS = {"iPhone": "iPhone 17 Pro", "iPad": "iPad Pro 13-inch (M5)", "Duo": "iPhone Duo"}
WAIT, STILL, GAP, STRIP = 25, 8, 0.7, 0.07
BOOT = 270      # seconds to start one: 71 to 227 were measured on GitHub's Mac, and one that takes longer has hung
LOSES = 2       # simulators thrown away in a row before the machine is given up
HINGE = (27, 3)  # the first iOS runtime whose Duo simulator takes a hinge angle (XCUIHinge, Xcode 27.3)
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


def settings(config, kind):
    """`app.apple` for one lane: a key it names for itself, such as a Mac app with a scheme of its own, counts over the app's."""
    apple = config["app"]["apple"]
    return {**apple, **apple.get(kind, {})}


def build(root, config, kind):
    """The capture build of HEAD for a lane, from SHOTS_APP (or SHOTS_APP_SIM, for that lane only) when a job already made it."""
    made = os.environ.get(f"SHOTS_APP_{kind.upper()}") or os.environ.get("SHOTS_APP")
    if made:
        return Path(made)
    if not os.environ.get("GITHUB_ACTIONS"):
        raise RuntimeError("capture builds are made on GitHub; on this Mac give SHOTS_APP the app a job made")
    apple = settings(config, kind)
    derived = Path(root) / "build" / f"shots-{kind}"
    destination, folder = PRODUCTS[kind]
    log = Path(root) / "build" / f"shots-{kind}.log"
    log.parent.mkdir(parents=True, exist_ok=True)
    if apple.get("prepare"):
        run("bash", "-c", apple["prepare"], timeout=600, cwd=root)
    extra = ["ARCHS=arm64", "ONLY_ACTIVE_ARCH=NO"] if kind == "sim" else []
    command = ["xcodebuild", "build", "-project", apple["project"], "-scheme", apple["scheme"], "-destination", destination,
               "-derivedDataPath", str(derived), "-configuration", "Debug", "APP_ID_SUFFIX=.shots",
               "SWIFT_ACTIVE_COMPILATION_CONDITIONS=DEBUG SHOTS", "CODE_SIGN_ENTITLEMENTS=", "CODE_SIGNING_ALLOWED=NO", *extra]
    with open(log, "w") as out:
        done = subprocess.run(command, cwd=root, stdout=out, stderr=subprocess.STDOUT, timeout=2400)
    if done.returncode:
        errors = [ln for ln in log.read_text(errors="replace").splitlines() if "error:" in ln][:8]
        raise RuntimeError("the capture build failed: " + (" | ".join(errors) or log.read_text(errors="replace")[-500:]))
    apps = list((derived / "Build" / "Products" / folder).glob("*.app"))
    named = [a for a in apps if a.stem == apple.get("product", apple["scheme"])]
    if not named:
        raise RuntimeError(f"no {apple['scheme']}.app was built")
    if kind in ("sim", "ios"):
        full_screen(named[0])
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
            return "".join(words)

    def stop(self):
        if self.process:
            self.process.kill()
            self.process.wait(timeout=10)
            for pipe in (self.process.stdin, self.process.stdout):
                with contextlib.suppress(OSError, ValueError):
                    pipe.close()
        self.process = None


class Native:
    """What the Apple lanes share: the helpers built from Swift, and waiting for a screen to be drawn. A lane says how a
    screen is shown (`showing`), and photographs it in one of two ways: `take` waits for its words, and `snap` does not."""

    kind = ""

    def __init__(self, root, config):
        self.root, self.config = Path(root), config
        self.build = capture_id(config)
        self.source = ""
        self.spent, self.shot = {}, 0

    def __enter__(self):
        self.out = Path(tempfile.mkdtemp(prefix=f"shots-{self.kind}-"))
        try:
            quiet()
            with self.timed("compiling the reader"):
                self.reader = Reader(self.tool("ocr"))
            with self.timed("building the app"):
                self.app = build(self.root, self.config, self.kind)
                proven(self.app, self.config)
            self.open()
        except BaseException:
            self.__exit__(None, None, None)
            raise
        return self

    def __exit__(self, *exc):
        with contextlib.suppress(Exception):
            self.close()
        with contextlib.suppress(Exception):
            self.reader.stop()
        shutil.rmtree(self.out, ignore_errors=True)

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
    """The Mac app on GitHub's Mac, one window photographed by its id."""

    kind = "mac"

    @property
    def sealed(self):
        return verify.github_hosted()

    def open(self):
        if not os.environ.get("GITHUB_ACTIONS"):
            raise RuntimeError("the Mac pictures are taken on GitHub, so no window opens on the owner's screen")
        self.winid = self.tool("winid")
        plist = plistlib.loads((self.app / "Contents" / "Info.plist").read_bytes())
        self.binary = self.app / "Contents" / "MacOS" / plist["CFBundleExecutable"]
        product = run("sw_vers", "-productVersion").stdout.strip()
        self.source = f"GitHub's Mac, macOS {product}"

    @contextlib.contextmanager
    def showing(self, surface, how, shape):
        env = door(self.config, surface, how, shape)
        process = subprocess.Popen([str(self.binary)], env={**os.environ, **env}, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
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

            def frame(path):
                with self.timed("taking frames"):
                    run("screencapture", "-x", "-o", f"-l{window()}", path, timeout=60)

            def alive(_):
                if process.poll() is not None:
                    raise RuntimeError("the app was not running when its picture was taken (it closed or crashed)")

            time.sleep(2)
            yield frame, alive
        finally:
            process.send_signal(signal.SIGTERM)
            with contextlib.suppress(subprocess.TimeoutExpired):
                process.wait(timeout=10)
            if process.poll() is None:
                process.kill()


class DeviceLane(Native):
    """A bench iPhone, under its lease: the capture build from GitHub, signed here with the team's wildcard profile. Uses
    the app's own tools/bench.py, tools/apple_device.py, and tools/devlease.py."""

    kind = "ios"
    sealed = False      # a phone's screenshot holds whatever is on the phone,
    real = True         # so it takes only the app's own screens (shots/verify.py)
    platform = "ios"
    dialog = False      # set when a picture showed a system prompt: nothing more is opened or photographed

    def __init__(self, root, config, device="iphone"):
        super().__init__(root, config)
        self.device = device

    def open(self):
        sys.path.insert(0, str(self.root / "tools"))
        import apple_device
        import bench
        import devlease
        self.ad = apple_device
        entry = bench.require(self.device, platforms=(self.platform,))     # an owner's personal device is refused here
        if entry.get("role") != "test":
            raise RuntimeError(f"{self.device} is not a test device, so no capture build goes on it")
        self.udid = entry["udid"]
        self.lease = devlease.hold([bench.lease_name(entry)], task="screen pictures", wait=0)
        self.lease.__enter__()
        self.ready(entry)
        self.signed = self.sign()
        done = self.ad.devicectl("device", "install", "app", "--device", self.udid, str(self.signed), timeout=240)
        if done.returncode:
            raise RuntimeError(f"the capture build did not install: {(done.stdout + done.stderr)[-300:]}")
        self.executable = plistlib.loads((self.signed / "Info.plist").read_bytes())["CFBundleExecutable"]
        # The person's own app has the same name. It is closed, so that its data is never on the screen to be photographed.
        closed, said = self.ad.terminate_verified(self.udid, self.executable)
        if not closed:
            raise RuntimeError(f"an app named {self.executable} could not be closed: {said}")
        self.source = f"{entry.get('model') or self.device}, bench"

    def ready(self, entry):
        if getattr(self.ad, "locked", lambda _: False)(self.udid):
            raise RuntimeError(f"{self.device} is locked")

    def close(self):
        with contextlib.suppress(Exception):
            self.ad.terminate_verified(self.udid, self.executable)
        # A prompt outlives the app's process; removing the app takes it down.
        if self.dialog:
            with contextlib.suppress(Exception):
                self.ad.devicectl("device", "uninstall", "app", "--device", self.udid, self.build, timeout=120)
        if getattr(self, "lease", None):
            self.lease.__exit__(None, None, None)

    def sign(self):
        copy = self.out / self.app.name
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

    @contextlib.contextmanager
    def showing(self, surface, how, shape):
        with self.timed("opening screens"):
            pid = self.launch(door(self.config, surface, how, shape))

        def frame(path):
            with self.timed("taking frames"):
                self.ad.capture(self.udid, str(path))
            if not Path(path).is_file():
                self.blank()
            self.blanks = 0
            if shape.endswith("sideways"):
                upright(path)

        def alive(picture):
            # By the number this launch was given: the person's own app has the same name and must not count.
            if pid not in (self.ad.app_pids(self.udid, self.executable) or []):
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
        raise RuntimeError(f"the app did not open: {(done.stderr or done.stdout).strip()[-200:]}")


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


class TvLane(DeviceLane):
    """A bench Apple TV (`SHOTS_TV`, or `atv`), under its lease. It is a household television: one that is playing something is
    left alone, one that was off is turned off again, and the capture build is removed."""

    kind = platform = "tvos"
    unseen = True       # nothing says which app is in front of a television, so a person looks before a picture is published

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
        try:
            super().open()
        except RuntimeError as err:
            err.away = True         # the television, not a screen or the build: nothing is used up
            raise

    def launch(self, env):
        if self.atv.power_state() != "on":
            raise Worn(f"{self.device} is no longer on: someone turned it off, so it takes no more")
        return super().launch(env)

    def close(self):
        try:
            if getattr(self, "executable", None):
                print(f"{self.device}: {self.ad.terminate_verified(self.udid, self.executable)[1]}")
                gone = self.ad.devicectl("device", "uninstall", "app", "--device", self.udid, self.build, timeout=120)
                print(f"{self.device}: the capture build " + ("was NOT removed" if gone.returncode else "was removed"))
            if self.found == "off":
                print(f"{self.device}: power now {self.atv.turn_off_verified()[1]}")
        finally:
            if getattr(self, "lease", None):
                self.lease.__exit__(None, None, None)


def watching(atv):
    """Whether the television is playing or paused on something. One that cannot be asked counts as watched."""
    with contextlib.suppress(OSError, subprocess.SubprocessError, AttributeError):
        said = atv._run("playing", timeout=30).stdout
        if "Device state:" in said:
            return "Device state: Idle" not in said
    return True


LANES = {"sim": SimLane, "mac": MacLane, "ios": DeviceLane, "tvos": TvLane}
