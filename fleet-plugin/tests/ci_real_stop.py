"""leftovers.py on a real machine, with real signals. Only a throwaway GitHub runner may run this.

It is not a unit test on purpose. Those are proved by breaking a rule and running them again, and
a broken rule with real signals is what stopped 247 programs on December 22, 2026. Every process
here is started here, ends by itself after three minutes, and is only ever stopped by leftovers.py.
"""
import json
import os
import re
import subprocess
import sys
import tempfile
import time
import uuid
from pathlib import Path

TESTS = Path(__file__).resolve().parent
SCRIPTS = TESTS.parent / "scripts"


def check(ok, what):
    print(("ok    " if ok else "FAIL  ") + what, flush=True)
    if not ok:
        sys.exit(1)


def alive(pid):
    state = subprocess.run(["ps", "-o", "stat=", "-p", str(pid)], capture_output=True, text=True).stdout.strip()
    return bool(state) and not state.startswith("Z")


def gone(pid, within):
    end = time.time() + within
    while alive(pid) and time.time() < end:
        time.sleep(0.2)
    return not alive(pid)


class Session:
    """A stand-in for Claude Code, and the commands it runs."""

    def __init__(self, tmp, server):
        self.tmp, self.server, self.id = tmp, server, str(uuid.uuid4())
        self.claude = subprocess.Popen([server], start_new_session=True)
        self.env_file = tmp / f"env-{self.claude.pid}.sh"
        self.env = {k: v for k, v in os.environ.items() if not k.startswith(("CLAUDE", "FLEET_"))}
        self.env.update(HOME=str(tmp), FLEET_STATE_DIR=str(tmp / "state"), CLAUDE_CONFIG_DIR=str(tmp / ".claude"),
                        FLEET_TEMP_ROOTS=str(tmp), FLEET_SESSION_PID=str(self.claude.pid), CLAUDE_ENV_FILE=str(self.env_file))
        self.script("--start", source="startup")

    def script(self, mode, env=None, **data):
        r = subprocess.run([sys.executable, str(SCRIPTS / "leftovers.py"), mode], env={**self.env, **(env or {})}, cwd=self.tmp,
                           input=json.dumps({"session_id": self.id, **data}), capture_output=True, text=True, timeout=60)
        check(r.returncode == 0, f"leftovers.py {mode} ran {r.stderr[-600:]}")
        return r.stdout

    def leave(self, marked=True, ran=True):
        env = {**self.env, **({"CLAUDE_CODE_SESSION_ID": self.id, "CLAUDE_PID": str(self.claude.pid)} if marked else {})}
        began = time.time()
        r = subprocess.run(["bash", "-c", f"{self.env_file.read_text()}'{self.server}' >/dev/null 2>&1 </dev/null & echo $!"],
                           env=env, capture_output=True, text=True, start_new_session=True, timeout=20)
        if ran:
            self.script("--ran", tool_response={}, duration_ms=int((time.time() - began) * 1000))
        check(alive(int(r.stdout)), "a command left a server running")
        return int(r.stdout)

    def exit(self):
        self.claude.kill()
        self.claude.wait()


def main():
    if os.environ.get("GITHUB_ACTIONS") != "true" or os.environ.get("RUNNER_ENVIRONMENT") != "github-hosted" \
            or os.environ.get("TESTPROOF"):
        sys.exit("ci_real_stop.py runs only on a GitHub-hosted runner.")

    text = {p.name: p.read_text() for p in (*SCRIPTS.glob("*.py"), *TESTS.glob("test_*.py"))}
    check(not re.search(r"os\.kill|killpg", text["leftovers.py"]), "leftovers.py signals only through machine.py")
    check(not any(re.search(r"SEEN RED:.*scripts/machine\.py", t) for t in text.values()), "no test breaks machine.py")

    real = {"FLEET_REAL_SIGNALS": "1"}
    with tempfile.TemporaryDirectory() as folder:
        tmp = Path(folder).resolve()
        (tmp / "server.c").write_text("#include <unistd.h>\nint main(void) { sleep(180); return 0; }\n")
        subprocess.run(["cc", "-o", str(tmp / "devserver"), str(tmp / "server.c")], check=True)

        a = Session(tmp, str(tmp / "devserver"))
        mine, seems, stranger = a.leave(), a.leave(ran=False), a.leave(marked=False, ran=False)
        a.script("--end", real, reason="prompt_input_exit")
        time.sleep(6)
        check(alive(mine), "nothing is stopped while Claude Code runs")
        a.exit()
        check(gone(mine, 25), "what it wrote down is stopped after it exits")
        check(alive(seems) and alive(stranger), "what only looks like its own, and a stranger's, keep running")

        b = Session(tmp, str(tmp / "devserver"))
        left = b.leave()
        b.exit()
        check(f"process {left}" in b.script("--list"), "a crashed session's server is listed")
        check("Left running by ended sessions: 2" in b.script("--brief"), "the brief counts it")
        for why, env in (("a rule is being broken on purpose", {**real, "TESTPROOF": "1"}), ("this is a test", {})):
            b.script("--clean", env)
            check(alive(left), f"no signal when {why}")
        out = b.script("--clean", real)
        check(gone(left, 5) and f"(process {left}" in out, "cleanup stops it")
        check(f"Not stopped: devserver (process {seems}" in out and alive(seems), "cleanup only names what is not proven")
        check(alive(stranger) and str(stranger) not in out, "a stranger's program is not mentioned")


if __name__ == "__main__":
    main()
