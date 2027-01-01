"""The set of current pictures of one app: its files, its manifest, and the branch it is published on.

The branch is `screens`, one commit with no history, replaced by a push that names what it replaces. Nothing here can push
anything else."""
from __future__ import annotations

import hashlib
import json
import os
import random
import re
import shutil
import subprocess
import tempfile
import time
from pathlib import Path

BRANCH = "screens"
TRIES = 3
WAITS = (3600, 86400)       # after the first failed try and after the second


class Refused(RuntimeError):
    """The remote would not take the branch. Never worked around."""


def home():
    return Path(os.environ.get("SHOTS_HOME") or Path.home() / ".humanshaped" / "shots")


def slug(surface):
    name = re.sub(r"[^A-Za-z0-9]+", "-", surface).strip("-")[:48] or "screen"
    return f"{name}-{hashlib.sha256(surface.encode()).hexdigest()[:6]}"


def shape_file(shape):
    return re.sub(r"[^a-z0-9]+", "-", shape.lower()).strip("-") + ".webp"


def pair_id(surface, shape):
    return f"{surface}|{shape}"


def seen_at(row):
    """When the row's picture was last taken or found unchanged."""
    return row.get("checked") or row.get("time") or 0


def day(at):
    """"Dec 5". Windows has no %-d, and refuses the whole format."""
    then = time.localtime(at)
    return f"{time.strftime('%b', then)} {then.tm_mday}"


class Set:
    def __init__(self, folder):
        self.folder = Path(folder)
        self.path = self.folder / "manifest.json"
        self.manifest = json.loads(self.path.read_text()) if self.path.is_file() else {"version": 1, "pairs": {}}

    def save(self):
        self.folder.mkdir(parents=True, exist_ok=True)
        temp = self.path.with_suffix(".tmp")
        temp.write_text(json.dumps(self.manifest, indent=1, sort_keys=True) + "\n")
        temp.replace(self.path)

    def get(self, surface, shape):
        return self.manifest["pairs"].get(pair_id(surface, shape))

    def keep(self, surface, shape, picture, *, key, commit, source, build, size, words, hashed, now=None):
        """File a picture that passed. `picture` is a WebP already written beside the set."""
        row = self.get(surface, shape) or {}
        relative = f"p/{slug(surface)}/{shape_file(shape)}"
        target = self.folder / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(picture, target)
        row.update(surface=surface, shape=shape, file=relative, key=key, commit=commit, time=now or time.time(), source=source,
                   build=build, size=list(size), words=words, hash=hashed)
        row.pop("try", None)
        row.pop("bench", None)
        row.pop("checked", None)
        self.manifest["pairs"][pair_id(surface, shape)] = row

    def moved(self, surface, shape, key, commit, now=None):
        """The new picture matched the old: the old file stays, and only its key moves."""
        row = self.get(surface, shape)
        row.update(key=key, commit=commit, checked=now or time.time())     # checked: so that publish keeps this row
        row.pop("try", None)
        row.pop("bench", None)

    def failed(self, surface, shape, key, reason, now=None, real=False):
        """A try that did not give a picture. The last good picture is left as it is. A real device's (`real`) is counted
        by itself, under `bench`, and takes none of a simulator's three."""
        from shots import verify
        reason = verify.publishable(reason)
        row = self.get(surface, shape) or {"surface": surface, "shape": shape}
        where = "bench" if real else "try"
        last = row.get(where) or {}
        count = last.get("count", 0) + 1 if last.get("key") == key else 1
        row[where] = {"key": key, "count": count, "time": now or time.time(), "reason": reason}
        self.manifest["pairs"][pair_id(surface, shape)] = row

    def due(self, surface, shape, key, now=None):
        """Whether to take it now: owed, and not waiting after a failed try."""
        row = self.get(surface, shape)
        if row and row.get("key") == key and row.get("file") and (self.folder / row["file"]).is_file():
            return False
        return self.waited((row or {}).get("try"), key, now)

    def bench_due(self, surface, shape, key, now=None):
        """Whether a real device may try it: its own count of tries."""
        return self.waited((self.get(surface, shape) or {}).get("bench"), key, now)

    @staticmethod
    def waited(last, key, now=None):
        if not last or last["key"] != key:
            return True
        return last["count"] < TRIES and (now or time.time()) - last["time"] >= WAITS[min(last["count"], len(WAITS)) - 1]

    def state(self, surface, shape, key):
        """current, stale, refused, or never."""
        row = self.get(surface, shape)
        if row and row.get("file"):
            return "current" if row.get("key") == key else "stale"
        return "refused" if row and row.get("try") else "never"

    def prune(self, pairs):
        """Drop what the app no longer has, pictures and all."""
        ids = {pair_id(*p) for p in pairs}
        for gone in [k for k in self.manifest["pairs"] if k not in ids]:
            row = self.manifest["pairs"].pop(gone)
            if row.get("file"):
                (self.folder / row["file"]).unlink(missing_ok=True)
            if not any(p[0] == row.get("surface") for p in pairs):       # the whole screen is gone, so its sheets are too
                for sheet in (self.folder / "sheets").glob(f"{slug(row.get('surface', ''))}*.webp"):
                    sheet.unlink()

    def merge(self, other, rank=None):
        """Take from another writer's set each pair whose good picture, or last try, is newer. `rank(name, row)` is asked first:
        a set here is shared by every branch a checkout has been on, so a newer picture is not always the one that counts."""
        rank = rank or (lambda name, row: False)
        for lane, theirs in other.manifest.get("lanes", {}).items():
            mine = self.manifest.setdefault("lanes", {}).get(lane)
            if not mine or theirs.get("time", 0) > mine.get("time", 0):
                self.manifest["lanes"][lane] = dict(theirs)
        if other.manifest.get("absent", {}).get("time", 0) > self.manifest.get("absent", {}).get("time", 0):
            self.manifest["absent"] = dict(other.manifest["absent"])
        for name, theirs in other.manifest["pairs"].items():
            mine = self.manifest["pairs"].get(name)
            tries = [r["try"] for r in (mine, theirs) if r and r.get("try")]
            benched = max((r["bench"] for r in (mine, theirs) if r and r.get("bench")), key=lambda t: t["time"], default=None)
            if theirs.get("file") and (not mine or not mine.get("file")
                                       or (rank(name, theirs), seen_at(theirs)) > (rank(name, mine), seen_at(mine))):
                source = other.folder / theirs["file"]
                if not source.is_file():
                    continue
                target = self.folder / theirs["file"]
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(source, target)
                self.manifest["pairs"][name] = dict(theirs)
            elif not mine:
                self.manifest["pairs"][name] = dict(theirs)
            row = self.manifest["pairs"].get(name)
            last = max(tries, key=lambda t: t["time"], default=None)
            if row and last and last["time"] > seen_at(row):     # a failed try after the newest picture is remembered
                row["try"] = last
            if row and benched and benched["time"] > seen_at(row):
                row["bench"] = benched


# -- the branch -------------------------------------------------------------

def git(folder, *args, env=None, ok=False):
    done = subprocess.run(["git", "-C", str(folder), *args], capture_output=True, text=True, timeout=180,
                          env={**os.environ, **(env or {})}, stdin=subprocess.DEVNULL)
    if done.returncode and not ok:
        raise RuntimeError(f"git {args[0]} failed: {done.stderr.strip()[:400]}")
    return done


def refuse(row, private, public):
    """Why a picture may not be published, or None: it could have come from a person's own data."""
    from shots import verify
    build = row.get("build") or ""
    if not (build == "web:local" or build.endswith(".shots")):
        return f"it is from {build or 'no known build'}, which is not a capture build (an id that ends in .shots, or the local web server)"
    found = verify.private_in(row.get("words", ""), private, public)
    return "it shows a private word" if found else None


def work(folder):
    """A repository that holds only the screens branch, beside the set, so that no app's checkout, hooks, or objects are touched."""
    repo = Path(folder).with_name(Path(folder).name + ".git")
    if not (repo / "HEAD").is_file():
        subprocess.run(["git", "init", "-q", "--bare", str(repo)], check=True, timeout=60)
    return repo


def remote_head(repo, url):
    done = git(repo, "ls-remote", url, f"refs/heads/{BRANCH}")
    return done.stdout.split()[0] if done.stdout.strip() else ""


def pull(folder, url, rank=None):
    """The published set, merged into the one here. Returns the commit it read, or "" when there is none."""
    repo = work(folder)
    head = remote_head(repo, url)
    if not head:
        return ""
    git(repo, "fetch", "-q", "--depth=1", url, f"refs/heads/{BRANCH}")
    with tempfile.TemporaryDirectory() as theirs:
        git(repo, f"--work-tree={theirs}", "checkout", "-f", head, "--", ".", env={"GIT_INDEX_FILE": str(Path(theirs) / ".index")})
        mine = Set(folder)
        mine.merge(Set(theirs), rank)
        mine.save()
    return head


def commit(folder, message):
    """One commit with no parent of everything the set holds: its manifest, the pictures it names, and its sheets."""
    repo, mine = work(folder), Set(folder)
    wanted = ["manifest.json", "README.md", *sorted(r["file"] for r in mine.manifest["pairs"].values() if r.get("file"))]
    wanted += sorted(str(p.relative_to(folder)) for p in (Path(folder) / "sheets").glob("*.webp"))
    with tempfile.TemporaryDirectory() as temp:
        env = {"GIT_INDEX_FILE": str(Path(temp) / "index")}
        git(repo, f"--work-tree={Path(folder).resolve()}", "add", "-f", "--", *[w for w in wanted if (Path(folder) / w).is_file()], env=env)
        tree = git(repo, "write-tree", env=env).stdout.strip()
    who = {"GIT_AUTHOR_NAME": "screens", "GIT_AUTHOR_EMAIL": "screens@users.noreply.github.com",
           "GIT_COMMITTER_NAME": "screens", "GIT_COMMITTER_EMAIL": "screens@users.noreply.github.com"}
    return git(repo, "commit-tree", tree, "-m", message, env=who).stdout.strip()


def publish(folder, url, *, private, public="", message="Current screens", tries=12, before_push=None, index=None, pairs=None, rank=None):
    """Replace the screens branch with the set. Another writer's newer pictures are kept. `pairs`, the screens and devices the
    app has now, drops the rest, so that reading the branch cannot bring back what was removed. Raises Refused when the remote will
    not take it, and RuntimeError, with nothing pushed, when a picture could be from a person's own data."""
    for attempt in range(tries):
        seen = pull(folder, url, rank)
        mine = Set(folder)
        if pairs is not None:
            mine.prune(pairs)
            mine.save()
        from shots import verify
        for name, row in list(mine.manifest["pairs"].items()):
            # An engine without the screening may still have taken one. It leaves the set and the branch.
            if (row.get("file") and verify.real_device(row.get("source") or "") and row.get("time", 0) >= verify.REAL_SINCE
                    and row.get("screened") != verify.SCREENING):
                print(f"dropped  {name}: a real device's picture that was not screened for other people")
                del mine.manifest["pairs"][name]
                mine.save()
        # Reasons an older engine stored hold the words it read. They are cut before the branch is replaced.
        said = [row[k] for row in mine.manifest["pairs"].values() for k in ("try", "bench") if row.get(k)] + list(mine.manifest.get("lanes", {}).values())
        for entry in said:
            entry["reason"] = verify.publishable(entry.get("reason", ""))
        mine.save()
        for name, row in mine.manifest["pairs"].items():
            why = row.get("file") and refuse(row, private, public)
            if why:
                raise RuntimeError(f"nothing was published: {name}: {why}")
        if index:
            index()
        made = commit(folder, message)
        if seen and git(work(folder), "rev-parse", f"{made}^{{tree}}").stdout == git(work(folder), "rev-parse", f"{seen}^{{tree}}").stdout:
            return seen                             # nothing changed, so nothing is pushed
        if before_push:
            before_push(attempt)
        done = git(work(folder), "push", f"--force-with-lease=refs/heads/{BRANCH}:{seen}", url, f"{made}:refs/heads/{BRANCH}", ok=True)
        if not done.returncode:
            return made
        if "stale info" not in done.stderr and "fetch first" not in done.stderr and "non-fast-forward" not in done.stderr:
            raise Refused(f"the push to {BRANCH} was refused: {done.stderr.strip()[:600]}")
        time.sleep(random.uniform(0, min(attempt, 5)))      # several jobs publish at once; do not collide again
    raise RuntimeError(f"another writer got there first {tries} times. The set is kept here; publish again later")
