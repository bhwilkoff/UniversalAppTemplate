#!/usr/bin/env python3
"""Every app builds with the newest public Xcode, never a beta.

    python3 tools/test_select_xcode.py
"""
import os
import subprocess
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent.parent / ".github/actions/select-xcode/select-xcode.sh"


def stub(path, body):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("#!/bin/sh\n" + body + "\n")
    path.chmod(0o755)


class SelectXcode(unittest.TestCase):
    # MEASURES (function): the store build is made with a public Xcode, which Apple accepts
    # IF RED (3): fix the selection; a beta build is rejected at review
    # SEEN RED: .github/actions/select-xcode/select-xcode.sh: `*[Bb]eta*) continue ;;` -> `*[Zz]zzz*) continue ;;`
    def test_the_newest_non_beta_is_chosen_even_behind_a_link(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d).resolve()
            apps = root / "apps"
            for name in ("Xcode_26.6.app", "Xcode_27.0.app", "Xcode_27.2_beta.app"):
                stub(apps / name / "Contents/Developer/usr/bin/xcodebuild", "echo iphoneos27.2")
            (apps / "Xcode_27.2.app").symlink_to(apps / "Xcode_27.2_beta.app")
            stub(root / "bin/sudo", "exit 0")
            env = {**os.environ, "XCODE_APPS_DIR": str(apps), "GITHUB_ENV": str(root / "env"),
                   "PATH": f"{root / 'bin'}:{os.environ['PATH']}"}
            subprocess.run(["bash", str(SCRIPT)], env=env, check=True, capture_output=True)
            self.assertEqual((root / "env").read_text().strip(),
                             f"DEVELOPER_DIR={apps}/Xcode_27.0.app/Contents/Developer")

    # MEASURES (function): on the owner's own Mac the job uses its Xcode without asking for a password
    # IF RED (2): hold; every job on that Mac would stop at sudo
    # SEEN RED: .github/actions/select-xcode/select-xcode.sh: `[ "${RUNNER_ENVIRONMENT:-}" = self-hosted ]` -> `false`
    def test_a_self_hosted_mac_uses_its_own_xcode_without_sudo(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d).resolve()
            developer = root / "Xcode.app/Contents/Developer"
            stub(developer / "usr/bin/xcodebuild", "echo Xcode")
            stub(root / "bin/xcode-select", f"echo {developer}")
            stub(root / "bin/sudo", "exit 1")
            env = {**os.environ, "RUNNER_ENVIRONMENT": "self-hosted", "GITHUB_ENV": str(root / "env"),
                   "XCODE_APPS_DIR": str(root / "none"), "PATH": f"{root / 'bin'}:{os.environ['PATH']}"}
            done = subprocess.run(["bash", str(SCRIPT)], env=env, capture_output=True)
            self.assertEqual(done.returncode, 0, done.stdout)
            self.assertEqual((root / "env").read_text().strip(), f"DEVELOPER_DIR={developer}")


if __name__ == "__main__":
    unittest.main()
