"""The native Apple lanes: a capture build of the app, opened screen by screen on GitHub's simulators, GitHub's Mac, or a
bench iPhone.

A capture build is another app. Its id ends in `.shots`, it has no entitlement that reaches a person's data, and it must not
hold any of the addresses in `app.apple.never_built` (the real server). All three are read off the built product before it is
opened, so a picture of anyone's own data cannot be taken. Each lane is used as the web lane is: `take` returns the picture,
its words, errors, and whether it kept moving."""
from __future__ import annotations

import contextlib
import json
import os
import plistlib
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import time
from pathlib import Path

from shots import verify

HERE = Path(__file__).resolve().parents[1]
SIMS = {"iPhone": "iPhone 17 Pro", "iPad": "iPad Pro 13-inch (M5)", "Duo": "iPhone Duo"}
WAIT, STILL, GAP, STRIP = 25, 8, 0.7, 0.07
PRODUCTS = {"sim": ("generic/platform=iOS Simulator", "Debug-iphonesimulator"), "mac": ("generic/platform=macOS", "Debug"),
            "ios": ("generic/platform=iOS", "Debug-iphoneos")}
# Entitlements that would let a capture build read what a person's own app keeps.
REACHES = ("com.apple.security.application-groups", "com.apple.developer.icloud", "com.apple.developer.ubiquity",
           "com.apple.developer.financekit", "com.apple.developer.applesignin")


def run(*cmd, timeout=120, check=True, **kw):
    done = subprocess.run([str(c) for c in cmd], capture_output=True, text=True, timeout=timeout, stdin=subprocess.DEVNULL, **kw)
    if check and done.returncode:
        raise RuntimeError(f"{Path(str(cmd[0])).name} {cmd[1] if len(cmd) > 1 else ''} failed: {(done.stderr or done.stdout).strip()[-400:]}")
    return done


def family(shape):
    return "Duo" if shape.startswith("Duo") else "iPad" if shape.startswith("iPad") else "iPhone"


def door(config, surface, how, shape):
    """The launch environment that opens a screen."""
    apple = config.get("app", {}).get("apple", {})
    env = {"APP_MUTE": "1", "APP_APPEARANCE": "light", "APP_SKIP_ONBOARD": "1", **apple.get("env", {}), **how.get("door", {})}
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


def build(root, config, kind):
    """The capture build of HEAD for a lane, from SHOTS_APP when a job already made it."""
    if os.environ.get("SHOTS_APP"):
        return Path(os.environ["SHOTS_APP"])
    if not os.environ.get("GITHUB_ACTIONS"):
        raise RuntimeError("capture builds are made on GitHub; on this Mac give SHOTS_APP the app a job made")
    apple = config["app"]["apple"]
    derived = Path(root) / "build" / f"shots-{kind}"
    destination, folder = PRODUCTS[kind]
    log = Path(root) / "build" / f"shots-{kind}.log"
    log.parent.mkdir(parents=True, exist_ok=True)
    if apple.get("prepare"):
        run("bash", "-c", apple["prepare"], timeout=600, cwd=root)
    extra = ["ARCHS=arm64", "ONLY_ACTIVE_ARCH=NO"] if kind == "sim" else []
    command = ["xcodebuild", "build", "-project", apple["project"], "-scheme", apple["scheme"], "-destination", destination,
               "-derivedDataPath", str(derived), "-configuration", "Debug", "APP_ID_SUFFIX=.shots",
               "SWIFT_ACTIVE_COMPILATION_CONDITIONS=DEBUG SHOTS", "CODE_SIGN_ENTITLEMENTS=", "CODE_SIGNING_ALLOWED=NO",
               "INFOPLIST_KEY_UIRequiresFullScreen=YES", *extra]
    with open(log, "w") as out:
        done = subprocess.run(command, cwd=root, stdout=out, stderr=subprocess.STDOUT, timeout=2400)
    if done.returncode:
        errors = [ln for ln in log.read_text(errors="replace").splitlines() if "error:" in ln][:8]
        raise RuntimeError("the capture build failed: " + (" | ".join(errors) or log.read_text(errors="replace")[-500:]))
    apps = list((derived / "Build" / "Products" / folder).glob("*.app"))
    named = [a for a in apps if a.stem == apple.get("product", apple["scheme"])]
    if not named:
        raise RuntimeError(f"no {apple['scheme']}.app was built")
    return named[0]


class Native:
    """What the Apple lanes share: the helpers built from Swift, and waiting for a screen to be drawn."""

    kind = ""

    def __init__(self, root, config):
        self.root, self.config = Path(root), config
        self.build = capture_id(config)
        self.source = ""

    def __enter__(self):
        self.out = Path(tempfile.mkdtemp(prefix=f"shots-{self.kind}-"))
        try:
            self.ocr = self.tool("ocr")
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
        shutil.rmtree(self.out, ignore_errors=True)

    def open(self):
        pass

    def close(self):
        pass

    def tool(self, name):
        binary = self.out / name
        run("swiftc", "-O", HERE / f"{name}.swift", "-o", binary, timeout=300)
        return binary

    def read(self, picture):
        quick = ["fast"] if getattr(self, "said", "").startswith("ocr read with fast") else []
        read = run(self.ocr, picture, *quick, timeout=180)
        said = getattr(self, "said", "")
        if read.stderr.strip() and read.stderr.strip() != said:          # once for each way it fell back
            self.said = read.stderr.strip()
            print(self.said)
        return read.stdout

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
    """GitHub's simulators. One is made for each kind of device when it is first asked for, and deleted at the end."""

    kind = "sim"

    @property
    def sealed(self):
        return verify.github_hosted()

    def open(self):
        if not os.environ.get("GITHUB_ACTIONS"):
            raise RuntimeError("simulators run on GitHub only, never on the owner's Mac")
        self.sims = {}
        runtimes = json.loads(run("xcrun", "simctl", "list", "runtimes", "-j").stdout)["runtimes"]
        self.runtimes = sorted((r for r in runtimes if r["isAvailable"] and r["platform"] == "iOS"),
                               key=lambda r: [int(x) for x in r["version"].split(".")], reverse=True)

    def close(self):
        for udid, _ in getattr(self, "sims", {}).values():
            run("xcrun", "simctl", "delete", udid, check=False, timeout=180)

    def sim(self, name):
        if name in self.sims:
            udid, said = self.sims[name]
            self.source = said
            return udid
        runtime, kind = next(((r, d["identifier"]) for r in self.runtimes for d in r["supportedDeviceTypes"] if d["name"] == name), (None, None))
        if not kind:
            raise RuntimeError(f"GitHub's image has no {name} simulator")
        for attempt in (1, 2):                  # one fresh simulator when the first boots badly
            udid = run("xcrun", "simctl", "create", f"shots {name}", kind, runtime["identifier"]).stdout.strip()
            try:
                run("xcrun", "simctl", "bootstatus", udid, "-b", timeout=480)
                with contextlib.suppress(subprocess.TimeoutExpired):     # it hangs on the Duo, and is only the clock
                    run("xcrun", "simctl", "status_bar", udid, "override", "--time", "9:41", "--batteryState", "charged",
                        "--batteryLevel", "100", check=False, timeout=60)
                run("xcrun", "simctl", "install", udid, self.app, timeout=300)
                break
            except (RuntimeError, subprocess.TimeoutExpired):
                run("xcrun", "simctl", "delete", udid, check=False, timeout=180)
                if attempt == 2:
                    raise
        said = f"GitHub, {name} simulator, {runtime['name']}"
        self.sims[name] = (udid, said)
        self.source = said
        return udid

    def arrange(self, udid, shape):
        """Turn the device into the shape. Returns the arguments that pick the display to photograph. The Duo has two,
        and a screenshot that names neither fails: 1 is the outer one, which is what a closed Duo shows."""
        return ["--display=1"] if shape.startswith("Duo") else []

    def take(self, surface, how, shape, expect):
        udid = self.sim(self.config["app"]["apple"].get("sims", {}).get(family(shape), SIMS[family(shape)]))
        display = self.arrange(udid, shape)
        env = {**os.environ, **{f"SIMCTL_CHILD_{k}": v for k, v in door(self.config, surface, how, shape).items()}}
        said = run("xcrun", "simctl", "launch", "--terminate-running-process", udid, self.build, env=env, timeout=120).stdout
        pid = int(said.strip().split()[-1])

        def frame(path):
            run("xcrun", "simctl", "io", udid, "screenshot", *display, path, timeout=60)
            if shape.endswith("sideways"):
                upright(path)

        picture, words, moving = self.settle(frame, expect)
        try:
            os.kill(pid, 0)
        except OSError:
            raise RuntimeError("the app was not running when its picture was taken (it closed or crashed)")
        run("xcrun", "simctl", "terminate", udid, self.build, check=False, timeout=60)
        return picture, words, [], moving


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

    def take(self, surface, how, shape, expect):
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
                run("screencapture", "-x", "-o", f"-l{window()}", path, timeout=60)

            time.sleep(2)
            picture, words, moving = self.settle(frame, expect)
            if process.poll() is not None:
                raise RuntimeError("the app was not running when its picture was taken (it closed or crashed)")
            return picture, words, [], moving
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

    def __init__(self, root, config, device="iphone"):
        super().__init__(root, config)
        self.device = device

    def open(self):
        sys.path.insert(0, str(self.root / "tools"))
        import apple_device
        import bench
        import devlease
        self.ad = apple_device
        entry = bench.require(self.device, platforms=("ios",))     # an owner's personal device is refused here
        if entry.get("role") != "test":
            raise RuntimeError(f"{self.device} is not a test device, so no capture build goes on it")
        self.udid = entry["udid"]
        self.lease = devlease.hold([bench.lease_name(entry)], task="screen pictures", wait=0)
        self.lease.__enter__()
        if getattr(self.ad, "locked", lambda _: False)(self.udid):
            raise RuntimeError(f"{self.device} is locked")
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

    def close(self):
        with contextlib.suppress(Exception):
            self.ad.terminate_verified(self.udid, self.executable)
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

    def take(self, surface, how, shape, expect):
        pid = self.launch(door(self.config, surface, how, shape))

        def frame(path):
            self.ad.capture(self.udid, str(path))
            if not Path(path).is_file():
                raise RuntimeError("the device gave no picture")
            if shape.endswith("sideways"):
                upright(path)

        picture, words, moving = self.settle(frame, expect)
        # By the number this launch was given: the person's own app has the same name and must not count.
        if pid not in (self.ad.app_pids(self.udid, self.executable) or []):
            Path(picture).unlink(missing_ok=True)       # whatever is on the phone now is not ours to keep
            raise RuntimeError("the app was not running when its picture was taken (it closed or crashed)")
        return picture, words, [], moving

    def launch(self, env):
        """Open the capture build, by its own id. -> its process number"""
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


LANES = {"sim": SimLane, "mac": MacLane, "ios": DeviceLane}
