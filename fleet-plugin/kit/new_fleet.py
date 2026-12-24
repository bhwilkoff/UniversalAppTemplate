#!/usr/bin/env python3
"""Make your own fleet: one public repository that holds your data and publishes your page.

    python3 new_fleet.py                                     # asks, then makes it
    python3 new_fleet.py list                                # your public repositories
    python3 new_fleet.py create --app you/one --app you/two  # shows the plan; creates nothing
    python3 new_fleet.py create --app you/one --app you/two --yes

It uses your own `gh` sign-in and never sees a token. Run it again at any time:
a fleet that is already there is left as it is, and nothing at all changes
without --yes.
"""
from __future__ import annotations

import argparse
import json
import os
import random
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

KIT = Path(__file__).resolve().parent
sys.path.insert(0, str(KIT.parent / "scripts"))
import common  # noqa: E402

TEMPLATE = "bhwilkoff/UniversalAppTemplate"
# A fleet follows the released kit. The variable is for testing a commit before its release.
REF = os.environ.get("FLEET_KIT_REF") or "v1"
PAGE_WARNING = ("The fleet repository and its page are public: your apps' names, what is waiting on you, "
                "agent work hours, failing checks, pull request titles, low store reviews, and your time zone.")
ON_THIS_MACHINE = ("On this machine: the session brief will read that checkout, and Claude Code gets the "
                   "core skills ({skills}).")
CALLER = """name: Collect and publish
on:
  schedule:
    - cron: "{minute} 6,18 * * *"
  workflow_dispatch:
permissions:
  contents: write
  pages: write
  id-token: write
concurrency:
  group: fleet
  cancel-in-progress: false
jobs:
  fleet:
    uses: {template}/.github/workflows/reusable-fleet.yml@{ref}
"""
WEEKLY = """name: Weekly digest and sync plan
on:
  schedule:
    - cron: "{minute} 7 * * 1"
  workflow_dispatch:
permissions:
  contents: write
  actions: write
concurrency:
  group: fleet-weekly
  cancel-in-progress: false
jobs:
  weekly:
    uses: {template}/.github/workflows/reusable-fleet-weekly.yml@{ref}
"""


class Stop(Exception):
    pass


def run(args, cwd=None, timeout=120, check=True, env=None) -> subprocess.CompletedProcess:
    try:
        r = subprocess.run(args, cwd=cwd, capture_output=True, text=True, timeout=timeout,
                           env={**os.environ, "GIT_TERMINAL_PROMPT": "0", "GH_PROMPT_DISABLED": "1", **(env or {})})
    except FileNotFoundError:
        raise Stop(f"`{args[0]}` is not installed.") from None
    except subprocess.TimeoutExpired:
        raise Stop(f"`{' '.join(args[:3])}` did not finish in {timeout} seconds.") from None
    if check and r.returncode != 0:
        raise Stop(f"`{' '.join(args[:3])}` failed: {(r.stderr or r.stdout).strip()[-300:]}")
    return r


ACCOUNT: dict = {}        # the signed-in GitHub account, as sign_in() read it


def sign_in() -> str:
    """The signed-in login, after checking that the sign-in can make repositories and workflows."""
    r = run(["gh", "api", "-i", "user"], check=False)
    if r.returncode != 0:
        raise Stop("`gh` is not signed in. Run `gh auth login` yourself, then run this again.")
    head, _, body = r.stdout.replace("\r\n", "\n").partition("\n\n")
    scopes = re.search(r"^x-oauth-scopes:(.*)$", head, re.I | re.M)
    if scopes:
        missing = {"repo", "workflow"} - {s.strip() for s in scopes[1].split(",")}
        if missing:
            raise Stop(f"Your `gh` sign-in lacks: {', '.join(sorted(missing))}. Run "
                       f"`gh auth refresh -s {','.join(sorted(missing))}` yourself, then run this again.")
    ACCOUNT.update(json.loads(body))
    return ACCOUNT["login"]


def author() -> dict:
    """The first commit is public, so it is made as the GitHub account, with the address GitHub
    gives every account for this. The machine's own git name and address stay on the machine."""
    login = ACCOUNT["login"]
    number = f"{ACCOUNT['id']}+" if ACCOUNT.get("id") else ""
    email = f"{number}{login}@users.noreply.github.com"
    return {"GIT_AUTHOR_NAME": login, "GIT_AUTHOR_EMAIL": email, "GIT_COMMITTER_NAME": login, "GIT_COMMITTER_EMAIL": email}


def public_repositories(login: str) -> list[dict]:
    r = run(["gh", "repo", "list", login, "--visibility", "public", "--limit", "200",
             "--json", "nameWithOwner,isPrivate,isArchived,isFork,defaultBranchRef,description"])
    # Asked for public ones, and checked again: a private name must never reach a public page.
    return [{"repository": x["nameWithOwner"], "branch": (x.get("defaultBranchRef") or {}).get("name") or "main",
             "description": x.get("description") or ""}
            for x in json.loads(r.stdout) if x.get("isPrivate") is False and not x.get("isArchived")]


def from_template(repo: str) -> bool:
    """Made from the template with GitHub's "Use this template", or carrying its sync manifest."""
    made = (api(f"repos/{repo}") or {}).get("template_repository") or {}
    return str(made.get("full_name", "")).lower() == TEMPLATE.lower() or \
        api(f"repos/{repo}/contents/tools/template_sync.json") is not None


def app_id(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "app"


def time_zone() -> str:
    try:
        return os.environ.get("TZ") or os.readlink("/etc/localtime").split("zoneinfo/")[1]
    except (OSError, IndexError):
        return "UTC"


def manifest(repo: str, apps: list[dict]) -> dict:
    out = []
    for a in apps:
        name = a["repository"].split("/")[1]
        out.append({"id": app_id(name), "name": name.replace("-", " "), "kind": "app", "repository": a["repository"],
                    "branch": a["branch"], "platforms": [], "active": True, "local_dir": name,
                    # A repository that was not made from the template keeps its own shape: the sync
                    # updates shared files it already has and never adds the template's.
                    **({} if a.get("from_template") else {"sync": {"add_new_files": False}})})
    return {"name": "Fleet", "template": TEMPLATE, "fleet_repository": repo, "apps": out,
            "week": {"reset_weekday": "wednesday", "reset_time": "05:00", "time_zone": time_zone()},
            "owner_words": ["you", "the owner"]}


def default_folder(name: str) -> Path:
    """Beside the other checkouts: where this folder's repository is, never inside it."""
    r = run(["git", "rev-parse", "--show-toplevel"], check=False)
    here = Path(r.stdout.strip()).parent if r.returncode == 0 else Path.cwd()
    return here / name


def machine_config() -> dict:
    """This machine's fleet settings. Read before anything is made, so a file that cannot be
    read stops the work while there is still nothing to undo."""
    path = common.state_dir() / "config.json"
    if not path.exists():
        return {}
    try:
        config = json.loads(path.read_text())
        if not isinstance(config, dict):
            raise ValueError("it is not an object")
    except (OSError, ValueError) as why:
        raise Stop(f"{path} cannot be read ({why}). Fix or remove it, then run this again. "
                   "Nothing was changed.") from None
    return config


def set_checkout(folder: Path) -> None:
    path = common.state_dir() / "config.json"
    config = machine_config()
    if config.get("fleet_checkout") == str(folder):
        return
    if config.get("fleet_checkout"):
        print(f"The brief now reads {folder}, not {config['fleet_checkout']}.")
    common.write_json(path, {**config, "fleet_checkout": str(folder)})


def api(path: str):
    """What GitHub holds at `path`, or None."""
    r = run(["gh", "api", path], check=False)
    return json.loads(r.stdout or "{}") if r.returncode == 0 else None


def ours(there: dict, login: str) -> bool:
    """Your own repository, or one in an organization where you are an admin."""
    owner = there.get("owner") or {}
    return owner.get("login", "").lower() == login.lower() or (
        owner.get("type") == "Organization" and bool((there.get("permissions") or {}).get("admin")))


def empty(repo: str) -> bool:
    r = run(["gh", "api", f"repos/{repo}/commits?per_page=1"], check=False)
    return r.returncode != 0 and "empty" in (r.stdout + r.stderr).lower()


def publish_pages(repo: str) -> None:
    if api(f"repos/{repo}/pages") is not None:
        return
    run(["gh", "api", "-X", "POST", f"repos/{repo}/pages", "-f", "build_type=workflow"], check=False)
    if api(f"repos/{repo}/pages") is None:
        raise Stop(f"{repo} is made, but GitHub Pages could not be turned on, so there is no page yet. "
                   "Run this again to finish.")


def write_fleet(folder: Path, repo: str, chosen: list[dict]) -> None:
    """The fleet's files, committed. Nothing is made on GitHub until this has worked."""
    new = not folder.exists()
    try:
        (folder / ".github" / "workflows").mkdir(parents=True, exist_ok=True)
        (folder / "handoffs").mkdir(exist_ok=True)
        (folder / "handoffs" / ".gitkeep").write_text("")
        (folder / "fleet.json").write_text(json.dumps(manifest(repo, chosen), indent=2) + "\n")
        minute = random.randrange(60)
        (folder / ".github/workflows/collect.yml").write_text(CALLER.format(minute=minute, template=TEMPLATE, ref=REF))
        (folder / ".github/workflows/weekly.yml").write_text(WEEKLY.format(minute=minute, template=TEMPLATE, ref=REF))
        run(["git", "init", "-q", "-b", "main"], cwd=folder)
        run(["git", "remote", "add", "origin", f"https://github.com/{repo}.git"], cwd=folder)
        run(["git", "add", "-A"], cwd=folder)
        run(["git", "commit", "-q", "-m", "My fleet"], cwd=folder, env=author())
    except (Stop, OSError) as why:
        for made in [".git", ".github", "handoffs"]:
            shutil.rmtree(folder / made, ignore_errors=True)
        (folder / "fleet.json").unlink(missing_ok=True)
        if new:
            shutil.rmtree(folder, ignore_errors=True)
        raise Stop(f"Nothing was created on GitHub. {why}") from None


def written_for(folder: Path, repo: str, chosen: list[dict]) -> bool:
    """A folder an earlier run wrote for this repository and these apps, and could not push."""
    try:
        found = json.loads((folder / "fleet.json").read_text())
        return found.get("fleet_repository", "").lower() == repo.lower() and \
            [a["repository"].lower() for a in found["apps"]] == [a["repository"].lower() for a in chosen]
    except (OSError, ValueError, KeyError, AttributeError, TypeError):
        return False


def install_plugins() -> None:
    plugins = json.loads((KIT / "plugins.json").read_text())
    if not shutil.which("claude"):
        print(f"Claude Code is not installed here; skills not installed: {', '.join(plugins['core'])}.")
        return
    listed = run(["claude", "plugin", "list", "--json"], check=False).stdout
    have = {p.get("id") for p in json.loads(listed or "[]")}
    wanted = [p for p in plugins["core"] if p not in have]
    if wanted:
        run(["claude", "plugin", "marketplace", "add", f"{plugins['repo']}#{plugins['ref']}"], check=False)
    for plugin in wanted:
        if run(["claude", "plugin", "install", plugin], check=False, timeout=180).returncode != 0:
            print(f"Could not install {plugin}; `claude plugin install {plugin}` does it by hand.")


def first_run(repo: str, limit: float) -> str:
    """Start the collection and wait for it, no longer than `limit` seconds."""
    run(["gh", "workflow", "run", "collect.yml", "--repo", repo])
    end = time.monotonic() + limit
    while time.monotonic() < end:
        rows = json.loads(run(["gh", "run", "list", "--repo", repo, "--workflow", "collect.yml", "--limit", "1",
                               "--json", "status,conclusion,url"]).stdout or "[]")
        if rows and rows[0]["status"] == "completed":
            return "The first collection passed." if rows[0]["conclusion"] == "success" \
                else f"The first collection failed: {rows[0]['url']}"
        time.sleep(min(10, max(end - time.monotonic(), 0)))
    return f"pending: the first collection had not finished. Check `gh run list --repo {repo}`."


def create(login: str, apps: list[str], repo: str | None, folder: Path | None, yes: bool, wait: float) -> int:
    repo = repo or f"{login}/fleet"
    if not re.fullmatch(r"[A-Za-z0-9-]+/[A-Za-z0-9._-]+", repo):
        raise Stop(f"Name the fleet repository as owner/name, not {repo}.")
    name = repo.split("/")[1]
    folder = (folder or default_folder(name)).expanduser().resolve()
    page = f"https://{repo.split('/')[0].lower()}.github.io/{name}/"
    _ = machine_config()    # first, while there is nothing to undo
    there = api(f"repos/{repo}")
    if there is not None and not ours(there, login):
        raise Stop(f"{repo} belongs to someone else. Name one of your own with --repo.")
    if there is not None and api(f"repos/{repo}/contents/fleet.json") is not None:
        print(f"{repo} is already your fleet. Setting it up here means a checkout at {folder}, the brief "
              f"reading it, the core skills, and its page at {page}.")
        if yes is not True:
            print("Nothing was changed. Add --yes to set it up.")
            return 2
        publish_pages(repo)
        if not (folder / "fleet.json").is_file():
            run(["gh", "repo", "clone", repo, str(folder)], timeout=300)
        set_checkout(folder)
        install_plugins()
        if api(f"repos/{repo}/contents/data/fleet.json") is None:     # an earlier run stopped before this
            print(first_run(repo, wait))
        print(page)
        return 0
    if there is not None and not empty(repo):
        raise Stop(f"{repo} already exists and is not a fleet. Name another with --repo.")
    if api(f"repos/{TEMPLATE}/contents/.github/workflows/reusable-fleet.yml?ref={REF}") is None:
        raise Stop(f"The fleet kit is not released yet ({TEMPLATE} at {REF} has no fleet workflow). "
                   "A release follows a day without a failure; try again tomorrow. Nothing was created.")
    public = {r["repository"].lower(): r for r in public_repositories(login)}
    unknown = [a for a in apps if a.lower() not in public]
    if unknown:
        raise Stop(f"Not one of your public repositories: {', '.join(unknown)}.")
    chosen = [public[a] for a in dict.fromkeys(a.lower() for a in apps)]
    if len(chosen) < 2:
        raise Stop("A fleet is worth making when you have a second app. With one, its own repository already "
                   "shows everything.")
    print(f"This makes the public repository {repo} with {', '.join(a['repository'] for a in chosen)}, "
          f"a checkout at {folder}, and a page at {page}.")
    print(PAGE_WARNING)
    print(ON_THIS_MACHINE.format(skills=", ".join(json.loads((KIT / "plugins.json").read_text())["core"])))
    if not yes:
        print("Nothing was created. Add --yes to make it.")
        return 2
    if not written_for(folder, repo, chosen):
        if folder.exists() and any(folder.iterdir()):
            raise Stop(f"{folder} already has files. Name another with --folder.")
        write_fleet(folder, repo, [{**a, "from_template": from_template(a["repository"])} for a in chosen])
    if there is None:
        run(["gh", "repo", "create", repo, "--public", "--description", "My fleet of apps"])
    try:
        # gh's sign-in for this one push; the person's git settings are left as they are.
        run(["git", "-c", "credential.helper=", "-c", "credential.helper=!gh auth git-credential",
             "push", "-q", "-u", "origin", "HEAD:main"], cwd=folder, timeout=300)
    except Stop as why:
        raise Stop(f"{repo} is made but still empty. Run this again to finish. {why}") from None
    publish_pages(repo)
    set_checkout(folder)
    install_plugins()
    print(first_run(repo, wait))
    print(page)
    return 0


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("command", nargs="?", choices=["list", "create"])
    ap.add_argument("--app", action="append", default=[], help="owner/name of a public repository; repeat")
    ap.add_argument("--repo", help="the fleet repository to make (default: you/fleet)")
    ap.add_argument("--folder", type=Path, help="where to check it out")
    ap.add_argument("--yes", action="store_true", help="yes, make the public repository and page")
    ap.add_argument("--wait", type=float, default=600, help="seconds to wait for the first collection")
    args = ap.parse_args(argv)
    try:
        login = sign_in()
        if args.command == "list":
            print(json.dumps(public_repositories(login), indent=1))
            return 0
        if not args.command:
            if not sys.stdin.isatty():
                ap.error("name a command: list or create")
            found = public_repositories(login)
            for n, r in enumerate(found, 1):
                print(f"{n:3} {r['repository']}  {r['description'][:60]}")
            picked = input("Numbers of the ones that are apps: ").replace(",", " ").split()
            args.app = [found[int(n) - 1]["repository"] for n in picked if n.isdigit() and 0 < int(n) <= len(found)]
            if create(login, args.app, args.repo, args.folder, False, args.wait) != 2:
                return 0
            args.yes = input("Make it? (yes or no) ").strip().lower() == "yes"
            if not args.yes:
                return 2
        return create(login, args.app, args.repo, args.folder, args.yes, args.wait)
    except Stop as why:
        print(why)
        return 1


if __name__ == "__main__":
    sys.exit(main())
