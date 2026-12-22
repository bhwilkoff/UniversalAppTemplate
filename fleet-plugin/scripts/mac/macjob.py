#!/usr/bin/env python3
"""macjob: run one agent job on the owner's Mac so that it cannot get in their way.

  macjob.py run [--need NAME[,NAME]] [--task TEXT] [--wait S] [--timeout S]
                [--max-load N] [--min-free PCT] -- command...
  macjob.py status        leases and jobs, live ones only
  macjob.py reap          stop what a dead macjob left (each run does this first)

  * It takes the leases first (devlease.py's, in ~/.device-lease). "mac-browser" means
    either of the two browser turns. The job inherits them, so agentweb.py inside it
    does not queue behind itself.
  * It does not start while the Mac is loaded or short of memory.
  * If a process of the job comes to the front, the whole job is stopped at once. That
    shortens a theft of focus to a fraction of a second; it cannot prevent one.
  * When the job ends, for any reason, everything it started is stopped, and nothing
    else: only processes seen descending from it, checked by start time because process
    numbers are reused. If macjob itself is killed, a sentinel does the same.
  * An app started with `open` belongs to macOS, not to the job, so it is neither
    watched nor stopped. Start the binary inside the .app instead.

Exit: the job's own code, or
  75  skipped: a lease is held or the Mac is busy. Not a pass.
  76  stopped: it came to the front.
  77  stopped: it ran past --timeout.
  78  stopped: the focus watch ended, so nothing was guarding the owner's screen.
"""
import argparse
import contextlib
import json
import os
import signal
import subprocess
import sys
import threading
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import devlease  # noqa: E402

JOBS = devlease.DIR / "jobs"
POOLS = {"mac-browser": ["mac-browser-1", "mac-browser-2"]}
SKIPPED, TOOK_FOCUS, TIMED_OUT, UNWATCHED = 75, 76, 77, 78
WATCHER = [str(HERE / "macwin"), "watch"]


def processes():
    """{pid: (parent, group, start time)}, without the ones that have already ended."""
    out = subprocess.run(["ps", "-axo", "pid=,ppid=,pgid=,stat=,lstart="], capture_output=True, text=True,
                         env={**os.environ, "LC_ALL": "C"}).stdout
    rows = (line.split(None, 4) for line in out.splitlines())
    return {int(r[0]): (int(r[1]), int(r[2]), r[4].strip()) for r in rows if len(r) == 5 and r[3][0] != "Z"}


class Family:
    """The job's processes: its group, and every descendant seen while it ran, including
    ones that left the group or whose parent has since gone."""

    def __init__(self, root, seen=None):
        self.root, self.seen = root, {int(k): v for k, v in (seen or {}).items()}
        self.lock = threading.Lock()         # the focus watch asks from its own thread

    def alive(self):
        with self.lock:
            return self._alive(processes())

    def _alive(self, table):
        mine = {p for p, start in self.seen.items() if p in table and table[p][2] == start}
        # The group is ours while its leader is, or while any member is one we saw.
        if self.root in mine or any(table[p][1] == self.root for p in mine):
            mine |= {p for p, row in table.items() if row[1] == self.root}
        size = -1
        while size != len(mine):
            size = len(mine)
            mine |= {p for p, row in table.items() if row[0] in mine}
        mine.discard(os.getpid())
        self.seen = {**self.seen, **{p: table[p][2] for p in mine}}
        return mine

    def stop(self):
        for sig, patience in ((signal.SIGTERM, 4), (signal.SIGKILL, 2)):
            end = time.time() + patience
            for p in self.alive():
                with contextlib.suppress(ProcessLookupError, PermissionError):
                    os.kill(p, sig)
            while time.time() < end:
                if not self.alive():
                    return
                time.sleep(0.1)


def save(path, record):
    tmp = path.with_suffix(".new")
    tmp.write_text(json.dumps(record))
    os.replace(tmp, path)


def reap(only=None):
    """Finish the jobs whose macjob is gone."""
    table, count = processes(), 0
    for path in [only] if only else JOBS.glob("*.json"):
        try:
            job = json.loads(path.read_text())
        except (OSError, ValueError):
            continue
        if table.get(job["macjob"], (0, 0, None))[2] == job["macjob_started"]:
            continue
        family = Family(job["root"], job["seen"])
        if family.alive():
            family.stop()
            count += 1
            print(f"reaped: {job['task']}", file=sys.stderr)
        path.unlink(missing_ok=True)
    return count


def sentinel(path):
    """Waits for macjob to end, which closes our stdin however it happens."""
    for sig in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
        signal.signal(sig, signal.SIG_IGN)
    sys.stdin.read()
    reap(Path(path))


@contextlib.contextmanager
def leases(names, task, wait, max_load, min_free):
    """All of them, or SystemExit(75) naming what stood in the way."""
    end = time.time() + wait
    while True:
        why = devlease.mac_busy(max_load, min_free)
        with contextlib.ExitStack() as stack:
            for name in () if why else names:
                pool = POOLS.get(name, [name])
                held = next((n for n in pool if devlease._ours(devlease.read(n))), None)
                for n in () if held else pool:
                    try:
                        stack.enter_context(devlease.hold([n], task))
                        held = n
                        break
                    except RuntimeError as e:
                        why = str(e)
                if not held:
                    break
                why = ""
            if not why:
                yield
                return
        if time.time() >= end:
            print(f"SKIPPED: {why}", file=sys.stderr)
            raise SystemExit(SKIPPED)
        time.sleep(3)


def run(a):
    JOBS.mkdir(parents=True, exist_ok=True)
    reap()
    if "DEVICE_LEASE_OWNER" not in os.environ:
        devlease.OWNER = Path.cwd().name.lower()
    for sig in (signal.SIGTERM, signal.SIGHUP):
        signal.signal(sig, lambda s, _: sys.exit(128 + s))
    with leases([n for n in a.need.split(",") if n], a.task, a.wait, a.max_load, a.min_free):
        # Built and answering before the job starts, so no moment goes unwatched.
        watcher = subprocess.Popen([*WATCHER, str(int(a.timeout) + 60)], stdout=subprocess.PIPE, text=True,
                                   start_new_session=True)
        if not watcher.stdout.readline():
            sys.exit("macjob: the focus watcher did not start (run macwin perms to see why)")
        try:
            return supervise(a, watcher)
        finally:
            watcher.kill()
            watcher.wait()


def supervise(a, watcher):
    me = os.getpid()
    record = JOBS / f"{me}.json"
    job = subprocess.Popen(a.cmd, start_new_session=True, env=devlease.child_env())
    family, took_focus, unwatched, guard = Family(job.pid), threading.Event(), threading.Event(), None
    try:
        table = processes()
        if job.pid in table:
            family.seen[job.pid] = table[job.pid][2]

        def note():
            family.alive()
            save(record, {"macjob": me, "macjob_started": table[me][2], "root": job.pid,
                          "task": a.task, "seen": family.seen})
        note()
        guard = subprocess.Popen([sys.executable, __file__, "sentinel", str(record)], stdin=subprocess.PIPE,
                                 start_new_session=True)

        def watch():
            for line in watcher.stdout:
                if int(line.split()[-1]) in family.alive():
                    took_focus.set()
                    family.stop()
                    return
            if job.poll() is None:           # the watcher is gone and the job is not
                unwatched.set()
                family.stop()
        threading.Thread(target=watch, daemon=True).start()
        end, pause = time.time() + a.timeout, 0.1
        while job.poll() is None:
            if time.time() > end:
                print(f"STOPPED: still running after {a.timeout:g} s", file=sys.stderr)
                return TIMED_OUT
            with contextlib.suppress(subprocess.TimeoutExpired):
                job.wait(pause)
            pause = min(pause * 2, 1)
            note()
        if took_focus.is_set():
            print("STOPPED: the job came to the front of the owner's screen", file=sys.stderr)
            return TOOK_FOCUS
        if unwatched.is_set():
            print("STOPPED: the focus watch ended while the job was running", file=sys.stderr)
            return UNWATCHED
        return job.returncode if job.returncode >= 0 else 128 - job.returncode
    finally:
        family.stop()
        record.unlink(missing_ok=True)
        if guard:
            guard.stdin.close()              # nothing left for it to do: it ends
            guard.wait()


def status():
    for name, held in devlease.status():
        if held:
            print(f"{name}: {devlease._refusal(held)}")
    for path in JOBS.glob("*.json"):
        with contextlib.suppress(OSError, ValueError):
            job = json.loads(path.read_text())
            print(f"job {job['root']}: {job['task']}, {len(Family(job['root'], job['seen']).alive())} processes")


def main(argv):
    if argv[:1] == ["sentinel"]:
        return sentinel(argv[1])
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="verb", required=True)
    sub.add_parser("status")
    sub.add_parser("reap")
    r = sub.add_parser("run")
    r.add_argument("--need", default="")
    r.add_argument("--task", default="unnamed work")
    r.add_argument("--wait", type=float, default=0)
    r.add_argument("--timeout", type=float, default=600)
    r.add_argument("--max-load", type=float)
    r.add_argument("--min-free", type=int, default=15)
    r.add_argument("cmd", nargs=argparse.REMAINDER)
    a = ap.parse_args(argv)
    if a.verb == "run":
        a.cmd = a.cmd[1:] if a.cmd[:1] == ["--"] else a.cmd
        if not a.cmd:
            ap.error("no command after --")
        return run(a)
    return status() if a.verb == "status" else print(f"{reap()} reaped")


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
