import json
import os
import subprocess
import sys
import time
import unittest

from helpers import SCRIPTS, Case, decision

UDID = "00000000-AAAAAAAAAAAAAAAA"
SERIAL = "FAKESERIAL123"
PERSONAL = "00000000-BBBBBBBBBBBBBBBB"


class Guard(Case):
    def setUp(self):
        super().setUp()
        self.bench(ipad={"platform": "ipados", "udid": UDID},
                   pixel={"platform": "android", "serial": SERIAL, "address": "192.0.2.5",
                          "mdns_prefix": "adb-FAKEPREFIX"},
                   atv={"platform": "tvos", "udid": "00000000-CCCCCCCCCCCCCCCC", "identifier_prefixes": ["ABCDEF12-"]},
                   mine={"platform": "ios", "udid": PERSONAL, "never": True},
                   role={"platform": "ios", "udid": "00000000-DDDDDDDDDDDDDDDD",
                         "role": "owner-personal-never-touch"})
        self.config(simulators="never", browser_sound="muted")

    def run_cmd(self, command, session="s1"):
        return decision(self.script("device_guard.py", {
            "session_id": session, "tool_name": "Bash", "cwd": str(self.tmp), "tool_input": {"command": command}}))

    def denied(self, command):
        return self.run_cmd(command)[0]


class Simulators(Guard):
    BOOTS = [
        "xcrun simctl boot 'iPhone 16'", "xcrun simctl create x y z", "xcrun simctl clone a b",
        "simctl boot ABC", "xcrun simctl bootstatus ABC -b", "xcrun --sdk iphonesimulator simctl boot x",
        "open -a Simulator", "open -a \"Simulator\"", "open /Applications/Xcode.app/Contents/Developer/Applications/Simulator.app",
        "emulator @Pixel_8", "~/Library/Android/sdk/emulator/emulator -avd Pixel", "avdmanager create avd -n x",
        "xcodebuild test -scheme A -destination 'platform=iOS Simulator,name=iPhone 16'",
        "xcodebuild build -destination generic/platform=iOS\\ Simulator",
        "cd apple && xcodebuild -scheme A \\\n  -destination 'platform=tvOS Simulator,name=Apple TV' test",
        "echo hi; xcrun simctl boot x", "bash -c 'xcrun simctl boot x'", "X=$(xcrun simctl create a b c)",
        "for d in a b; do xcrun simctl boot $d; done", "nohup timeout 60 emulator -avd x &",
        "bash <<'EOF'\nxcrun simctl boot x\nEOF",
    ]

    def test_every_way_of_starting_a_simulator_is_denied(self):
        for command in self.BOOTS:
            self.assertIsNotNone(self.denied(command), command)

    def test_without_the_machine_rule_they_are_allowed(self):
        (self.state / "config.json").unlink()
        for command in self.BOOTS:
            self.assertIsNone(self.denied(command), command)

    def test_text_that_only_mentions_a_simulator_is_allowed(self):
        for command in ("git commit -m 'never run xcrun simctl boot here'",
                        "echo \"open -a Simulator; emulator -avd x\"", "grep -rn 'simctl boot' docs",
                        "cat > notes.md <<EOF\nxcrun simctl boot x\nEOF", "# xcrun simctl boot x\nls",
                        "xcrun simctl list devices", "xcrun simctl shutdown all", "xcrun simctl delete all",
                        "xcodebuild -destination generic/platform=iOS build",
                        "ssh ci@example.com 'xcrun simctl boot x'"):
            self.assertIsNone(self.denied(command), command)


class Browser(Guard):
    LOUD = ["\"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome\" --headless --screenshot=a.png x.html",
            "chromium --remote-debugging-port=9222", "open -na 'Google Chrome' --args --user-data-dir=/tmp/p",
            "\"$CHROME\" --headless x"]

    def test_automated_browser_without_mute_is_denied(self):
        for command in self.LOUD:
            self.assertIn("--mute-audio", self.denied(command) or "", command)

    def test_muted_or_ordinary_use_is_allowed(self):
        for command in [c + " --mute-audio" for c in self.LOUD] + [
                "open -a 'Google Chrome' https://example.com", "pkill -f 'chrome --remote-debugging-port'"]:
            self.assertIsNone(self.denied(command), command)


class Bench(Guard):
    def test_every_identifier_needs_a_lease_and_the_refusal_names_the_command(self):
        for command, name in ((f"xcrun devicectl device info apps --device {UDID}", "ipad"),
                              (f"adb -s {SERIAL} shell input keyevent 3", "pixel"),
                              ("adb connect 192.0.2.5:5555", "pixel"),
                              ("adb -s adb-FAKEPREFIX-x1._adb-tls-connect._tcp logcat -d", "pixel"),
                              (f"ANDROID_SERIAL={SERIAL} adb shell ls", "pixel"),
                              ("xcrun devicectl device info apps --device ABCDEF12-9999-0000", "atv"),
                              (f"D={UDID}; xcrun devicectl device info processes --device $D", "ipad")):
            reason = self.denied(command)
            self.assertIsNotNone(reason, command)
            self.assertIn(f"lease.py take {name}", reason)

    def test_text_and_look_alikes_are_allowed(self):
        for command in (f"echo {UDID}", f"git commit -m '{SERIAL}'", f"grep -rn {UDID} .", "adb devices",
                        "ping -c1 192.0.2.50", "curl http://192.0.2.50:8060/", "python3 tools/ios_run.py --device ipad"):
            self.assertIsNone(self.denied(command), command)

    def test_this_sessions_lease_allows_the_command(self):
        self.lease("ipad", pid=os.getpid(), session="other-id")      # held by the session's process
        self.assertIsNone(self.denied(f"xcrun devicectl device info apps --device {UDID}"))

    def test_a_lease_marked_with_the_session_id_allows(self):
        peer = self.peer()
        self.lease("ipad", pid=peer.pid, session="s1")
        self.assertIsNone(self.denied(f"xcrun devicectl device info apps --device {UDID}"))

    def peer(self):
        """A live process that is not this session and not under it."""
        p = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(30)"])
        self.addCleanup(lambda: (p.kill(), p.wait()))
        self.env["FLEET_SESSION_PID"] = "1999999"
        return p

    def test_a_runner_started_by_this_session_counts(self):
        p = self.peer()
        self.env["FLEET_SESSION_PID"] = str(os.getpid())
        self.lease("ipad", pid=p.pid)
        self.assertIsNone(self.denied(f"xcrun devicectl device info apps --device {UDID}"))

    def test_a_peers_lease_is_denied_and_named(self):
        self.lease("ipad", pid=self.peer().pid, owner="archive-watch")
        self.assertIn("archive-watch", self.denied(f"xcrun devicectl device info apps --device {UDID}"))

    def test_expired_lease_is_no_lease(self):
        self.lease("ipad", session="s1", seconds=-1)
        self.assertIsNotNone(self.denied(f"xcrun devicectl device info apps --device {UDID}"))

    def test_personal_device_is_refused_even_with_a_lease(self):
        for name, ident in (("mine", PERSONAL), ("role", "00000000-DDDDDDDDDDDDDDDD")):
            self.lease(name, session="s1")
            self.assertIn("no override", self.denied(f"xcrun devicectl device info apps --device {ident}"))

    def test_bench_rules_do_not_depend_on_the_config_file(self):
        (self.state / "config.json").unlink()
        self.assertIsNotNone(self.denied(f"adb -s {SERIAL} reboot"))


class Lease(Guard):
    def lease_cmd(self, *args, session="s1"):
        env = {**self.env, "CLAUDE_CODE_SESSION_ID": session}
        return subprocess.run([sys.executable, str(SCRIPTS / "lease.py"), *args], env=env, cwd=self.tmp,
                              capture_output=True, text=True)

    def test_take_then_the_device_command_passes_then_release(self):
        command = f"xcrun devicectl device info apps --device {UDID}"
        self.assertEqual(self.lease_cmd("take", "ipad", "--task", "t").returncode, 0)
        self.assertIsNone(self.denied(command))
        self.lease_cmd("release", "ipad")
        self.assertIsNotNone(self.denied(command))

    def test_never_steals_and_never_takes_a_personal_device(self):
        p = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(30)"])
        self.addCleanup(lambda: (p.kill(), p.wait()))
        self.lease("ipad", pid=p.pid, owner="peer")
        self.assertEqual(self.lease_cmd("take", "ipad").returncode, 1)
        self.lease_cmd("release", "ipad")
        self.assertEqual(json.loads((self.leases / "ipad.json").read_text())["owner"], "peer")
        self.assertEqual(self.lease_cmd("take", "mine").returncode, 1)


class Runbook(Guard):
    def test_matching_section_is_added_once_per_session(self):
        (self.tmp / "docs").mkdir()
        (self.tmp / "docs" / "DEVICE-HARNESSES.md").write_text(
            "# H\n## Android phone\nUNLOCK-ONCE\n## Mac\nWINDOW-IDS\n")
        reason, context = self.run_cmd("adb devices")
        self.assertIsNone(reason)
        self.assertIn("UNLOCK-ONCE", context)
        self.assertNotIn("WINDOW-IDS", context)
        self.assertIsNone(self.run_cmd("adb devices")[1])
        self.assertIn("UNLOCK-ONCE", self.run_cmd("adb devices", session="s2")[1])


class Safety(Guard):
    def test_broken_input_or_config_exits_zero_and_logs(self):
        self.assertEqual(self.script("device_guard.py", "nope"), "")
        (self.state / "config.json").write_text("{")
        self.assertEqual(self.denied("xcrun simctl boot x"), None)
        self.assertEqual(self.errors().count("device_guard"), 2)

    def test_it_is_quick(self):
        start = time.monotonic()
        for _ in range(5):
            self.denied(f"adb -s {SERIAL} shell ls")
        self.assertLess((time.monotonic() - start) / 5, 0.2)


if __name__ == "__main__":
    unittest.main()
