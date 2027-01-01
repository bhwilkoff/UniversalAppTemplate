"""The wait guard: fed the hook's own input. Every rule has a test that fails without it."""
import json
import time
import unittest

from helpers import Case, decision

# The loop an agent left on December 22, 2026: once a minute, 360 times.
MERGE_LOOP = """W=/tmp/wt
for i in $(seq 1 360); do
  left=0
  for r in one two; do
    cd $W/$r
    [ "$(gh pr view --json state -q .state)" = MERGED ] && continue
    left=1
  done
  [ $left = 0 ] && { echo ALLDONE; break; }
  sleep 60
done
"""


class WaitGuard(Case):
    def ask(self, command, **extra):
        return decision(self.script("wait_guard.py", {
            "hook_event_name": "PreToolUse", "tool_name": "Bash", "cwd": str(self.tmp),
            "tool_input": {"command": command, **extra}}))[0]

    def denied(self, *commands, says):
        for c in commands:
            with self.subTest(c):
                reason = self.ask(c)
                self.assertIsNotNone(reason, "allowed")
                self.assertIn(says, reason)

    def allowed(self, *commands):
        for c in commands:
            with self.subTest(c):
                self.assertIsNone(self.ask(c))

    # MEASURES (feature): a loop with no deadline is refused, and the refusal shows one that has it
    # IF RED (2): hold; loops would wait forever again
    # SEEN RED: fleet-plugin/scripts/wait_guard.py: `if not counted:` -> `if False:`
    def test_a_loop_that_only_ends_when_its_wish_comes_true_is_refused_with_a_bounded_form(self):
        self.denied("while true; do gh pr checks 9; sleep 30; done",
                    "until curl -sf localhost:8080; do sleep 1; done",
                    "while kill -0 $PID 2>/dev/null; do sleep 1; done &",
                    'until [ "$(gh run view 1 --json status -q .status)" = completed ]; do sleep 20; done; echo ready',
                    "while :; do n=$(gh pr list | wc -l); [ $n -gt 0 ] && break; sleep 9; done",
                    "for ((;;)); do sleep 3; done",
                    "nohup bash -c 'while true; do sleep 5; done' >/dev/null 2>&1 &",
                    "bash <<EOF\nwhile true; do sleep 5; done\nEOF",
                    says="land.py")

    # MEASURES (function): a loop that ends by itself is never refused
    # IF RED (3): hold; ordinary waits would be refused in every session
    # SEEN RED: fleet-plugin/scripts/wait_guard.py: `if CLOCK.search(text):` -> `if False:`
    def test_a_loop_with_a_counter_a_clock_or_a_timeout_is_allowed(self):
        self.allowed("for i in $(seq 40); do gh pr checks 9 && break; sleep 30; done",
                     "n=0; until curl -sf localhost:8; do n=$((n+1)); [ $n -ge 30 ] && break; sleep 5; done",
                     'i=0; while true; do i=$((i+1)); [ "$i" = 30 ] && break; sleep 5; done',
                     "SECONDS=0; while [ $SECONDS -lt 3600 ]; do sleep 60; done",
                     "end=$(( $(date +%s) + 600 )); while [ $(date +%s) -lt $end ]; do sleep 5; done",
                     "timeout 1200 bash -c 'until gh pr checks 9; do sleep 30; done'",
                     "while read -r url; do curl -s $url; sleep 1; done < urls.txt",
                     "for f in *.png; do sips $f; sleep 1; done")

    # MEASURES (function): no single wait may last more than two hours
    # IF RED (2): hold; six-hour waits would be back
    # SEEN RED: fleet-plugin/scripts/wait_guard.py: `LIMIT = 2 * 3600` -> `LIMIT = 2 * 360000`
    def test_a_wait_of_more_than_two_hours_is_refused(self):
        self.denied("for i in $(seq 1 360); do gh pr checks; sleep 60; done",
                    "for i in {1..500}; do for r in a b; do sleep 30; done; done",
                    "SECONDS=0; while [ $SECONDS -lt 21600 ]; do sleep 60; done",
                    "timeout 6h bash -c 'while true; do sleep 5; done'",
                    "timeout 21600 gh run watch 5",
                    "sleep 99999", "sleep infinity &", says="the most is 2 hours")
        self.allowed("for i in $(seq 1 110); do gh pr checks; sleep 30; done", "sleep 170")

    # MEASURES (function): the six-hour merge loop of December 22 is refused although it is in a script
    # IF RED (2): fix; agents put their loops in scripts
    # SEEN RED: fleet-plugin/scripts/wait_guard.py: `nested += read(shell.expand(script, env), cwd)` -> `pass`
    def test_todays_merge_loop_is_read_from_the_script_that_holds_it(self):
        script = self.tmp / "merge.sh"
        script.write_text(MERGE_LOOP)
        self.denied(f"bash {script}", f"nohup bash {script} > {self.tmp}/merge.log 2>&1 &", says="6 hours")
        script.write_text(MERGE_LOOP.replace("360", "60"))
        self.allowed(f"bash {script}")

    # MEASURES (function): a loop in a script named through a variable is read like any other
    # IF RED (2): fix; agents name their scratch folder with a variable
    # SEEN RED: fleet-plugin/scripts/wait_guard.py: `shell.expand(script, env)` -> `script`
    def test_a_script_named_through_a_variable_is_read(self):
        (self.tmp / "merge.sh").write_text(MERGE_LOOP)
        self.env["SCRATCH"] = str(self.tmp)
        self.denied(f"S={self.tmp}; bash $S/merge.sh", "bash $SCRATCH/merge.sh", 'export T="$SCRATCH"; sh ${T}/merge.sh',
                    says="6 hours")
        self.allowed("bash $NOT_SET/merge.sh")

    # MEASURES (feature): a dev server with nothing to end it is refused, and one that is stopped is not
    # IF RED (2): hold; servers would run for days again
    # SEEN RED: fleet-plugin/scripts/wait_guard.py: `if never and not stops:` -> `if never and never[0] != "serves":`
    def test_the_servers_that_outlived_their_sessions_are_refused_without_a_deadline(self):
        self.denied("python3 -m http.server 18768 --bind 127.0.0.1 &", "cd site && python3 tools/devserve.py 18773 &",
                    "npx wrangler dev --local --port 8791", "npm run dev", "uv run python -m http.server 8000",
                    '"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless --remote-debugging-port=9222 &',
                    says="Start it with a deadline")
        self.allowed("timeout 3600 python3 -m http.server 8000 &",
                     "python3 -m http.server 8 >/dev/null & P=$!; sleep 1; curl localhost:8; kill $P")

    # MEASURES (function): watching a log or a run needs a deadline
    # IF RED (2): hold; a run that never starts would be watched forever
    # SEEN RED: fleet-plugin/scripts/wait_guard.py: `if never and not stops:` -> `if never and never[0] != "watches":`
    def test_a_watcher_is_refused_without_a_deadline(self):
        self.denied("tail -f build.log", "gh run watch 51186692043", "gh pr checks 9 --watch",
                    "gh event listen --resource https://github.com/o/r/pull/9", says="has no deadline")
        self.allowed("tail -50 build.log", "timeout 1200 gh run watch 5",
                     "gh event listen --resource https://github.com/o/r/pull/9 --timeout 20m")

    # MEASURES (function): builds, tests, searches, and commit messages are never refused
    # IF RED (3): hold; ordinary work would stop in every session
    # SEEN RED: fleet-plugin/scripts/wait_guard.py: `text, bodies = shell.heredocs(prepared(command))` -> `text, bodies = prepared(command).replace(chr(34), " ; ").replace(chr(39), " ; "), []`
    def test_ordinary_commands_and_mentions_are_allowed(self):
        self.allowed("ls -la", "npm test", "npm run build", "npx vite build", "python3 -m unittest", "xcodebuild build",
                     'git commit -m "while true; do sleep 5; done"', 'grep -rn "tail -f" docs', 'echo "npm run dev"',
                     "cat > poll.sh <<'EOF'\nwhile true; do sleep 5; done\nEOF", "while [ $# -gt 0 ]; do shift; done",
                     "ssh host 'tail -f /var/log/x'", "gh pr checks 9", "npx serve --help", "for i in 1 2 3; do echo $i; done")

    # MEASURES (function): the owner's off switch works, and a broken guard allows
    # IF RED (3): hold; the owner could not turn it off
    # SEEN RED: fleet-plugin/scripts/wait_guard.py: `or common.guards_off():` -> `:`
    def test_the_kill_switch_and_broken_input_allow(self):
        self.assertEqual(self.script("wait_guard.py", "{not json"), "")
        self.assertIn("wait_guard", self.errors())
        self.assertIsNotNone(self.ask("tail -f x"))
        (self.state / "guards-off").touch()
        self.assertIsNone(self.ask("tail -f x"))



class Looks(Case):
    def agent(self, command, model="claude-sonnet-5", agent_id="a1", kind="fleet:builder", **extra):
        return decision(self.script("wait_guard.py", {
            "hook_event_name": "PreToolUse", "tool_name": "Bash", "cwd": str(self.tmp), "session_id": "s1",
            "model": model, **({"agent_id": agent_id, "agent_type": kind} if agent_id else {}),
            "tool_input": {"command": command, **extra}}))[0] or ""

    LOOK = "gh pr checks 12 -R o/r"

    # MEASURES (function): a few looks at GitHub, then it is waited on for free
    # IF RED (2): fix before merging; waiting turns were a fifth of all tokens
    # SEEN RED: fleet-plugin/scripts/wait_guard.py: `if len(times) < allowed:` -> `if True:`
    def test_the_fourth_look_in_half_an_hour_is_refused(self):
        self.assertEqual([self.agent(self.LOOK) for _ in range(3)], ["", "", ""])
        self.assertIn("pending: land o/r#12", self.agent(self.LOOK))
        self.assertEqual(self.agent(self.LOOK, model="claude-opus-5", agent_id="a2", kind="fleet:designer"), "")
        self.assertIn("1 look", self.agent(self.LOOK, model="claude-opus-5", agent_id="a2", kind="fleet:designer"))
        self.assertEqual([self.agent(self.LOOK, agent_id="a3", kind="fleet:logs") for _ in range(10)], [""] * 10)

    # MEASURES (function): looks older than half an hour no longer count
    # IF RED (2): fix before merging; a long session could never look again
    # SEEN RED: fleet-plugin/scripts/wait_guard.py: `if now - t < window]` -> `]`
    def test_the_window_moves_on(self):
        path = self.state / "looks" / "s1-a1.json"
        path.parent.mkdir()
        path.write_text(json.dumps([time.time() - 1801] * 3))
        self.assertEqual(self.agent(self.LOOK), "")

    # MEASURES (function): a session is sent to land.py and an agent is told to hand back
    # IF RED (2): fix before merging; the refusal would name no way forward
    # SEEN RED: fleet-plugin/scripts/wait_guard.py: `if data.get("agent_id"):` -> `if False:`
    def test_the_way_forward_differs_for_a_session(self):
        main = [self.agent(self.LOOK, agent_id=None) for _ in range(4)][3]
        self.assertIn("land.py 12 -R o/r", main)
        self.assertNotIn("Hand back", main)
        self.assertIn("Hand back", [self.agent(self.LOOK) for _ in range(4)][3])

    # MEASURES (function): reading a log, or a background command in a session, is not a look
    # IF RED (2): fix before merging; reading a failure would be refused
    # SEEN RED: fleet-plugin/scripts/wait_guard.py: `if prog != "gh" or any(a.startswith("--log") for a in args):` -> `if prog != "gh":`
    def test_logs_and_background_commands_are_not_looks(self):
        for _ in range(3):
            self.agent(self.LOOK)
        for fine in ("gh run view 5 --log-failed", "gh api repos/o/r/actions/jobs/5/logs", "gh pr view 12"):
            self.assertEqual(self.agent(fine), "", fine)
        self.assertEqual([self.agent(self.LOOK, agent_id=None, run_in_background=True) for _ in range(5)], [""] * 5)

    # MEASURES (function): an agent does not pause past its cache, and a session may
    # IF RED (2): fix before merging; each long pause rewrites an agent's whole context
    # SEEN RED: fleet-plugin/models.json: `"agent_pause_seconds": 280` -> `"agent_pause_seconds": 100000`
    def test_an_agents_pause_is_under_five_minutes(self):
        for long in ("sleep 400", "for i in $(seq 20); do gh pr view 1 && break; sleep 30; done",
                     "timeout 600 bash -c 'while true; do sleep 20; done'",
                     "gh event listen --resource https://x --timeout 20m"):
            self.assertIn("5 minutes", self.agent(long), long)
            self.assertEqual(self.agent(long, agent_id=None, run_in_background=True), "", long)
        for fine in ("sleep 270", "timeout 270 bash -c 'while true; do sleep 20; done'",
                     "timeout 900 python3 tools/preflight.py", "timeout 590 bash -c 'make test'"):
            self.assertEqual(self.agent(fine), "", fine)


if __name__ == "__main__":
    unittest.main()
