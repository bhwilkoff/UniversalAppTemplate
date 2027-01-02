"""The Windows lane: a capture build of the app, opened screen by screen, each photographed from its own window.

Where it runs decides what it is:
- on a GitHub Windows machine, made for the job (`sealed`);
- from another computer, over SSH, on a PC of the bench (`real`: a person may use it). Only the capture build's own window is
  read (PrintWindow), never the desktop; only the process the lane starts is touched; no setting of the PC is changed; the
  folder it copies over is removed at the end. The PC is `WIN_HOST` and `WIN_KEY`, or the `ssh` and `key` of the `windows`
  row of this Mac's bench, which it must have. It is leased for the whole run.

The capture build is another app: the product is published with `props` (a `SHOTS` build), its program is named `id`, which
ends in `.shots`, and it is read before anything opens it.

    "windows": {"project": "windows/App/App.csproj", "exe": "App.exe", "id": "App.shots", "props": ["-p:Shots=true"],
                "env": {"APP_SKIP_ONBOARD": "1"}, "never_built": ["the-real-server-host"]}

A route is `{"windows": {"door": {...}, "do": ["press:Name"], "window": "Title"}, "expect": "Your shelf"}`: each door an
environment variable, each `do` a control pressed by the start of its name through UI Automation, and `window` for a screen
that opens a window of its own. `SHOTS_WINDOWS_BUILD` names a folder that already holds the published build."""
from __future__ import annotations

import base64
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

from shots import benchrow, built, left, verify
from shots.lanes.web import committed

SHAPES = {"windows": ("Windows",)}
SCRIPT = Path(__file__).resolve().parents[1] / "windows.ps1"
WAIT = 20               # seconds a screen has to say its words
BUILD_SECONDS = 900


def settings(config):
    made = config.get("app", {}).get("windows")
    if not made:
        raise RuntimeError("app.windows is not set in tools/shots.json")
    if not made.get("id", "").endswith(".shots"):
        raise RuntimeError("app.windows.id must end in .shots")
    if not made.get("never_built"):
        raise RuntimeError("app.windows.never_built is empty: name the real server's address, so a build that holds it is refused")
    return made


def proven(folder, config):
    """Read the published build: it must be a capture build, and hold no address of the real server."""
    made = settings(config)
    program = Path(folder) / f"{made['id']}.exe"
    if not program.is_file():
        raise RuntimeError(f"{folder} holds no {program.name}")
    marked = False
    for path in Path(folder).rglob("*"):
        if path.suffix.lower() not in (".dll", ".exe", ".json"):
            continue
        data = path.read_bytes()
        marked = marked or made["id"].encode("utf-16-le") in data       # the folder its data goes to
        for word in made["never_built"]:
            if word.encode() in data or word.encode("utf-16-le") in data:
                raise RuntimeError(f"the capture build holds {word} (in {path.name}), so it could reach real data")
    if not marked:
        raise RuntimeError(f"the build does not keep its data as {made['id']}: it is not a capture build")
    return program


def build(root, config, into=None):
    """Publish the committed code, ready to run on 64-bit Windows with nothing installed."""
    made = settings(config)
    out = Path(into or tempfile.mkdtemp(prefix="shots-windows-"))
    ready = os.environ.get("SHOTS_WINDOWS_BUILD")
    if ready:
        shutil.copytree(ready, out, dirs_exist_ok=True)
        return out
    commit = built.head(root)
    with committed(root) as tree:
        done = subprocess.run(["dotnet", "publish", str(tree / made["project"]), "-c", "Release", "-r", "win-x64",
                               "--self-contained", "true", "-o", str(out), *made.get("props", [])],
                              capture_output=True, text=True, timeout=BUILD_SECONDS)
        if done.returncode:
            errors = [ln for ln in done.stdout.splitlines() if ": error " in ln]
            raise RuntimeError("the capture build failed: " + (errors[0] if errors else done.stdout[-600:])[-600:])
    program = out / made["exe"]
    if not program.is_file():
        raise RuntimeError(f"the build made no {made['exe']}")
    program.replace(out / f"{made['id']}.exe")       # a .NET program still finds its own library under another name
    built.stamp(out / f"{made['id']}.exe", commit)
    return out


class Local:
    """This computer is the Windows machine."""

    def __init__(self):
        self.folder = Path(tempfile.mkdtemp(prefix=f"shots-run-{os.getpid()}-"))

    def send(self, built):
        self.app = Path(built)

    def screen(self, job, frame):
        job = {**job, "exe": str(self.app / f"{job['id']}.exe"), "a": str(self.folder / "a.png"),
               "b": str(self.folder / "b.png"), "result": str(self.folder / "result.json")}
        (self.folder / "job.json").write_text(json.dumps(job), encoding="utf-8")
        for name in ("a.png", "b.png", "result.json"):
            (self.folder / name).unlink(missing_ok=True)
        subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", str(SCRIPT),
                        "-Job", str(self.folder / "job.json")], capture_output=True, timeout=180)
        answer = self.folder / "result.json"
        if not answer.is_file():
            raise RuntimeError("the capture script gave no answer")
        said = json.loads(answer.read_text(encoding="utf-8-sig"))
        for name in ("a.png", "b.png"):
            if (self.folder / name).is_file():
                shutil.copyfile(self.folder / name, frame(name))
        return said

    def close(self):
        shutil.rmtree(self.folder, ignore_errors=True)


class Remote:
    """A PC of the bench, over SSH. SSH lands in a session with no desktop, so each screen is a scheduled task that runs in the
    signed-in person's session, and is removed when it ends."""
    TASK = "ShotsCapture"

    def __init__(self, host, key, name):
        options = ["-i", os.path.expanduser(key), "-o", "BatchMode=yes", "-o", "ConnectTimeout=8", "-o", "LogLevel=ERROR"]
        self.ssh, self.scp, self.host = ["ssh", *options, host], ["scp", "-q", *options], host
        self.name, self.folder, self.id = f"shots-run-{name}", None, None

    def ps(self, script, timeout=120):
        # On standard input: the PC's shell is cmd, which cuts a command line at 8,191 characters.
        done = subprocess.run(self.ssh + ["powershell -NoProfile -NonInteractive -Command -"],
                              input="[Console]::OutputEncoding = [Text.Encoding]::UTF8\n" + script + "\n",
                              capture_output=True, encoding="utf-8", errors="replace", timeout=timeout)
        if done.returncode and not done.stdout.strip():
            raise RuntimeError(f"the PC did not answer: {done.stderr.strip()[-200:]}")
        return done.stdout.strip()

    def copy(self, source, target, timeout=600):
        done = subprocess.run(self.scp + [str(source), str(target)], capture_output=True, text=True, timeout=timeout)
        if done.returncode:
            raise RuntimeError(f"copying failed: {done.stderr.strip()[-200:]}")

    def send(self, built):
        said = self.ps(f"$d = Join-Path $env:USERPROFILE '{self.name}'; Remove-Item -Recurse -Force $d -ErrorAction SilentlyContinue; "
                       "New-Item -ItemType Directory -Force -Path $d | Out-Null; $d")
        self.folder = said.splitlines()[-1].strip().replace("\\", "/")
        self.id = next(Path(built).glob("*.shots.exe")).stem
        with tempfile.TemporaryDirectory() as temp:
            packed = shutil.make_archive(str(Path(temp) / "app"), "zip", built)
            self.copy(packed, f"{self.host}:{self.name}/app.zip")
        self.copy(SCRIPT, f"{self.host}:{self.name}/capture.ps1")
        said = self.ps(f"$ProgressPreference='SilentlyContinue'; Expand-Archive -Force '{self.folder}/app.zip' '{self.folder}/app'; "
                       f"Remove-Item '{self.folder}/app.zip'; Test-Path '{self.folder}/app/{self.id}.exe'", 600)
        if not said.endswith("True"):
            raise RuntimeError(f"the build did not arrive: {said[-200:]}")

    def screen(self, job, frame):
        d = self.folder
        job = {**job, "exe": f"{d}/app/{job['id']}.exe", "a": f"{d}/a.png", "b": f"{d}/b.png", "result": f"{d}/result.json"}
        packed = base64.b64encode(json.dumps(job).encode()).decode()
        said = self.ps(f"""
$d = '{d}'
Remove-Item "$d/a.png","$d/b.png","$d/result.json" -ErrorAction SilentlyContinue
[IO.File]::WriteAllBytes("$d/job.json", [Convert]::FromBase64String('{packed}'))
$a = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ('-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + "$d/capture.ps1" + '" -Job "' + "$d/job.json" + '"')
$p = New-ScheduledTaskPrincipal -UserId (whoami) -LogonType Interactive
Register-ScheduledTask -TaskName '{self.TASK}' -Action $a -Principal $p -Force | Out-Null
Start-ScheduledTask -TaskName '{self.TASK}'
$end = (Get-Date).AddSeconds(150)
do {{ Start-Sleep -Milliseconds 700 }} while (-not (Test-Path "$d/result.json") -and (Get-Date) -lt $end)
Start-Sleep -Milliseconds 500
Stop-ScheduledTask -TaskName '{self.TASK}' -ErrorAction SilentlyContinue
Unregister-ScheduledTask -TaskName '{self.TASK}' -Confirm:$false
if (Test-Path "$d/result.json") {{ Get-Content -Raw -Encoding UTF8 "$d/result.json" }}
""", 200)
        if not said:
            raise RuntimeError("the capture task gave no answer (is anyone signed in to the PC?)")
        answer = json.loads(said.lstrip("﻿").splitlines()[-1].lstrip("﻿"))
        for name in ("a.png", "b.png"):
            if not answer.get("error"):
                self.copy(f"{self.host}:{self.name}/{name}", frame(name), 120)
        return answer

    def close(self):
        """Nothing of the lane's stays on the PC: its process, its task, its folder, and the app's capture data."""
        if not self.folder:
            return
        said = self.ps(f"""
Get-Process '{self.id}' -ErrorAction SilentlyContinue | Stop-Process -Force
Unregister-ScheduledTask -TaskName '{self.TASK}' -Confirm:$false -ErrorAction SilentlyContinue
Start-Sleep -Seconds 1
Remove-Item -Recurse -Force '{self.folder}' -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force (Join-Path $env:LOCALAPPDATA '{self.id}'),(Join-Path $env:LOCALAPPDATA 'Tidbits.shots') -ErrorAction SilentlyContinue
"left: $(@(Get-Process '{self.id}' -ErrorAction SilentlyContinue).Count) processes, folder $(Test-Path '{self.folder}'), task $(@(Get-ScheduledTask -TaskName '{self.TASK}' -ErrorAction SilentlyContinue).Count), data $(Test-Path (Join-Path $env:LOCALAPPDATA '{self.id}'))"
""", 120)
        print(f"the PC after the run: {said}", flush=True)
        if "left: 0 processes, folder False, task 0, data False" not in said:
            raise RuntimeError(f"the PC was not cleaned: {said or 'it did not answer'}")


def bench():
    """The bench PC's SSH address and key, or (None, None). `WIN_HOST` may name the PC, and it must be one with a row: the
    `windows` row, or another row whose `ssh` is that address. A PC the bench marks, or does not list, is refused."""
    named, found = os.environ.get("WIN_HOST"), benchrow.rows()
    name = "windows"
    if named and (found.get(name) or {}).get("ssh", named) != named:
        name = next((n for n, row in found.items() if row.get("ssh") == named), None)
    if name not in found:
        if named:
            raise benchrow.Refused(f"{named} is not on this Mac's bench")
        return None, None
    row = benchrow.may(name, benchrow.LANE_ACTS["windows"], "windows")
    return named or row.get("ssh"), os.environ.get("WIN_KEY") or row.get("key")


class Away(RuntimeError):
    away = True         # no screen's try is used up, and the lane is not broken


class Lane:
    def __init__(self, root, config, name="windows"):
        self.root, self.config, self.made = Path(root), config, settings(config)
        self.local = os.name == "nt"
        self.lease = self.link = self.out = None
        self.build = self.made["id"]
        self.spent = {}

    # A GitHub machine's screen is made for the job. A PC is a person's: the engine screens what comes from it.
    @property
    def sealed(self):
        return self.local and verify.github_hosted()

    @property
    def real(self):
        return not self.local

    def __enter__(self):
        try:
            if self.local:
                if not self.sealed:
                    raise Away("on Windows this lane runs only on a machine GitHub made for the job")
                self.link, self.source = Local(), "GitHub, Windows"
            else:
                host, key = bench()
                if not host or not key:
                    raise Away("no Windows PC: set WIN_HOST and WIN_KEY, or `ssh` and `key` on `windows` on this Mac's bench")
                sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "mac"))
                import devlease
                self.lease = devlease.hold(["windows"], task=f"screen pictures: {self.build}")
                try:
                    self.lease.__enter__()
                except RuntimeError as err:
                    self.lease = None
                    raise Away(str(err))
                self.link = Remote(host, key, self.build.lower().replace(".", "-"))
                if not self.link.ps("'ok'", 30).endswith("ok"):
                    raise Away("the PC is not reachable")
                self.source = "Windows PC, bench"
            self.out = Path(tempfile.mkdtemp(prefix=f"shots-windows-frames-{os.getpid()}-"))
            started = time.time()
            try:
                folder = build(self.root, self.config, self.out / "build")
                program = proven(folder, self.config)
            except Exception as err:
                err.build = not getattr(err, "away", False)     # counted for this commit; an absent device never is
                raise
            self.commit = built.checked(self.root, program, "windows")
            self.link.send(folder)
            self.spent["building and copying"] = time.time() - started
            return self
        except BaseException:
            self.__exit__(*sys.exc_info())
            raise

    def __exit__(self, *exc):
        wrong = None
        try:
            if self.link:
                try:
                    self.link.close()
                    self.link = None
                except Exception as err:
                    wrong = str(err)
        finally:
            if self.lease:
                self.lease.__exit__(None, None, None)
                self.lease = None
            if self.out:                                   # the published build is over 100 MB
                shutil.rmtree(self.out, ignore_errors=True)
                self.out = None
        if wrong:
            left(wrong, exc)

    @property
    def public(self):
        """The app's committed C# and XAML, where its invented data is: names a picture may show."""
        folder = str(Path(self.made["project"]).parent.parent)
        said = subprocess.run(["git", "-C", str(self.root), "grep", "-h", "-I", "-e", "", "HEAD", "--",
                               f"{folder}/*.cs", f"{folder}/*.axaml"], capture_output=True, text=True, timeout=60)
        return said.stdout

    def take(self, surface, how, shape, expect):
        """-> (picture, words, errors, moving)."""
        started = time.time()
        pressed = [step.removeprefix("press:") for step in how.get("do", [])]
        job = {"id": self.build, "env": {**self.made.get("env", {}), **how.get("door", {})}, "do": pressed,
               "window": how.get("window", ""), "expect": expect, "wait": WAIT}
        frames = {name: self.out / name for name in ("a.png", "b.png")}
        for path in frames.values():
            path.unlink(missing_ok=True)
        said = self.link.screen(job, lambda name: frames[name])
        self.spent["screens"] = self.spent.get("screens", 0) + time.time() - started
        if said.get("left"):
            raise RuntimeError("the app did not close")
        if said.get("error"):
            raise RuntimeError(said["error"])
        last = frames["b.png"] if frames["b.png"].is_file() else frames["a.png"]
        picture = self.out / "screen.png"
        shutil.copyfile(last, picture)
        moving = bool(said.get("moving")) and verify.same(frames["a.png"], last) < verify.SETTLED
        return picture, said.get("words", ""), [], moving


LANES = {"windows": Lane}
