"""Pictures a desk device can take are not asked of GitHub. A fake mac-runner, adb, and xcrun stand in; no device is asked."""
import unittest

from helpers import Case, decision

ANDROID = "cd ~/app && gh workflow run shots-android.yml"


class Desk(Case):
    def setUp(self):
        super().setUp()
        self.bin = self.tmp / "bin"
        self.bin.mkdir()
        self.env["PATH"] = f"{self.bin}:{self.env['PATH']}"
        self.bench(pixel={"platform": "android", "role": "test", "serial": "deskpixel-1"})
        self.fake("mac-runner", "echo On")
        self.fake("adb", "printf 'List of devices attached\\ndeskpixel-1\\tdevice\\n'")
        self.fake("xcrun", "true")

    def fake(self, name, body):
        (self.bin / name).write_text(f"#!/bin/sh\n{body}\n")
        (self.bin / name).chmod(0o755)

    def asked(self, command):
        return decision(self.script("shots_guard.py", {"tool_name": "Bash", "tool_input": {"command": command}}))[0]

    # MEASURES (function): with the Mac lent and the phone on the desk, GitHub is not asked for their pictures
    # IF RED (2): fix it; pictures go to simulators and emulators on GitHub while the devices sit idle
    # SEEN RED: fleet-plugin/scripts/shots_guard.py: `        common.deny(f"Blocked by the fleet screenshot guard: {found} {common.SWITCH}")` -> `        pass`
    def test_a_desk_device_takes_them(self):
        self.assertIn("run --lane android", self.asked(ANDROID) or "allowed")

    # MEASURES (function): with no desk device reachable, or the Mac not lent, the run is allowed
    # IF RED (2): fix it; nobody can get pictures when the devices are away
    # SEEN RED: fleet-plugin/scripts/shots_guard.py: `    if not workflows or not lent():` -> `    if not workflows:`
    # SEEN RED: fleet-plugin/scripts/shots_guard.py: `        return ["android"] if pixel and pixel.get("serial") in on else []` -> `        return ["android"]`
    def test_without_a_desk_github_is_used(self):
        self.fake("adb", "echo 'List of devices attached'")
        self.assertIsNone(self.asked(ANDROID))
        self.fake("adb", "printf 'List of devices attached\\ndeskpixel-1\\tdevice\\n'")
        self.fake("mac-runner", "echo Off")
        self.assertIsNone(self.asked(ANDROID))

    # MEASURES (function): a phone the bench says never to touch is not a desk device
    # IF RED (2): fix it; GitHub would be refused and the local run too
    # SEEN RED: fleet-plugin/scripts/shots_guard.py: `        return benchrow.may(name, benchrow.LANE_ACTS[lane], lane)` -> `        return {"serial": "deskpixel-1"}`
    def test_a_never_device_does_not_count(self):
        self.bench(pixel={"platform": "android", "role": "test", "serial": "deskpixel-1", "never": True})
        self.assertIsNone(self.asked(ANDROID))

    # MEASURES (function): only starting a screenshot workflow is held, not reading it or other workflows
    # IF RED (2): fix it; ordinary GitHub commands would be refused
    # SEEN RED: fleet-plugin/scripts/shots_guard.py: `            found += [w for w in words[2:] if PICTURES.search(w)]` -> `            found += words[2:]`
    def test_other_commands_pass(self):
        for command in ("gh run list --workflow shots.yml", "gh workflow run build-android.yml", "echo gh workflow run shots.yml"):
            self.assertIsNone(self.asked(command), command)
        self.assertIsNotNone(self.asked("gh api -X POST repos/a/b/actions/workflows/shots-android.yml/dispatches -f ref=x"))
        self.assertIsNotNone(self.asked(ANDROID))      # the Mac itself counts only on a Mac, so the control is the phone


if __name__ == "__main__":
    unittest.main()
