#!/usr/bin/env python3
"""The Apple TV harness: presses ride one held connection, and a test TV is never powered off.

The real held-connection helper runs here against a stand-in pyatv that writes down every connection and key, so
no television and no pyatv install are needed.

    python3 tools/test_atv_harness.py
"""
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import apple_device as ad  # noqa: E402

FAKE = {
    "pyatv/__init__.py": """
import asyncio, os
def note(line):
    with open(os.environ["FAKE_LOG"], "a") as f:
        f.write(line + "\\n")
class Remote:
    def __getattr__(self, key):
        async def press():
            note("key " + key)
            if key == "hang":
                await asyncio.sleep(30)
        return press
class TV:
    remote_control = Remote()
    def close(self):
        note("closed")
async def scan(loop, **kw):
    return ["conf"]
async def connect(conf, loop, **kw):
    note("connect")
    return TV()
""",
    "pyatv/const.py": "class Protocol:\n    Companion = 1\n",
    "pyatv/storage/__init__.py": "",
    "pyatv/storage/file_storage.py": """
class FileStorage:
    @classmethod
    def default_storage(cls, loop):
        return cls()
    async def load(self):
        pass
""",
}


class Harness(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name)
        for name, text in FAKE.items():
            (self.dir / name).parent.mkdir(parents=True, exist_ok=True)
            (self.dir / name).write_text(text)
        self.log = self.dir / "log"
        self.log.write_text("")
        # "python" beside "atvremote", as in a pyatv venv; atvremote answers power_state and writes down what it was asked.
        self.script("python", f'PYTHONPATH="{self.dir}" exec "{sys.executable}" "$@"')
        self.script("atvremote", 'echo "atvremote $*" >> "$FAKE_LOG"\necho "PowerState.${FAKE_POWER:-On}"')
        self.script("xcrun", "exit 0")
        old = ad.app_config.PYATV
        ad.app_config.PYATV = self.dir / "atvremote"
        self.addCleanup(setattr, ad.app_config, "PYATV", old)
        env = dict(os.environ)
        os.environ["FAKE_LOG"] = str(self.log)
        self.addCleanup(lambda: (os.environ.clear(), os.environ.update(env)))

    def script(self, name, body):
        path = self.dir / name
        path.write_text(f"#!/bin/sh\n{body}\n")
        path.chmod(0o755)

    def tv(self):
        atv = ad.ATV({"name": "tv", "address": "192.0.2.1", "pyatv_id": "AA"})
        self.addCleanup(getattr(atv, "close", lambda: None))
        return atv

    def said(self):
        return self.log.read_text().splitlines()

    # MEASURES (function): every remote press of a run reaches the Apple TV over one connection held open, so none arrives with a phase missing
    # IF RED (2): hold the merge; a run would report a focus or playback bug the app does not have
    # SEEN RED: tools/apple_device.py: `return self._helper_press(key)` -> `return self._run("power_state", key).returncode == 0, ""`
    # RUN: python3 tools/test_atv_harness.py Harness.test_every_press_rides_one_held_connection
    def test_every_press_rides_one_held_connection(self):
        atv = self.tv()
        for key in ("down", "select", "menu"):
            self.assertEqual(atv.press(key), (True, "ok"), key)
        atv.close()
        self.assertEqual([l for l in self.said() if not l.startswith("atvremote")],
                         ["connect", "key down", "key select", "key menu", "closed"])
        self.assertEqual([l.split()[-1] for l in self.said() if l.startswith("atvremote")], ["power_state"] * 3)

    # MEASURES (function): a press into a sleeping Apple TV is refused instead of being counted as made
    # IF RED (2): hold the merge; a run would grade frames as if the press had happened
    # SEEN RED: tools/apple_device.py: `if self.power_state() != "on":` -> `if False:`
    # RUN: python3 tools/test_atv_harness.py Harness.test_a_sleeping_tv_is_not_pressed
    def test_a_sleeping_tv_is_not_pressed(self):
        os.environ["FAKE_POWER"] = "Off"
        ok, why = self.tv().press("select")
        self.assertFalse(ok)
        self.assertIn("refused", why)
        self.assertNotIn("connect", self.said())

    # MEASURES (function): an Apple TV that stops answering ends the press with a reason instead of hanging the run
    # IF RED (2): hold the merge; a run would hold the television and its lease until someone noticed
    # SEEN RED: tools/apple_device.py: `if not answer:` -> `if False:`
    # RUN: python3 tools/test_atv_harness.py Harness.test_a_silent_helper_is_given_up_on
    def test_a_silent_helper_is_given_up_on(self):
        atv = self.tv()
        answer = atv._helper_answer
        atv._helper_answer = lambda timeout=2: answer(timeout)
        atv.press("down")
        ok, why = atv.press("hang")
        self.assertEqual((ok, why), (False, "press helper gave no answer"))
        self.assertIsNone(atv._helper)

    # MEASURES (function): a run that found an Apple TV off leaves it on; the harness never puts a test device to sleep
    # IF RED (2): hold the merge; a television would be left dark for the owner
    # SEEN RED: tools/apple_device.py: `ok &= t_ok` -> `ok &= t_ok; ATV(entry)._run("turn_off")`
    # RUN: python3 tools/test_atv_harness.py Harness.test_teardown_leaves_the_tv_on
    def test_teardown_leaves_the_tv_on(self):
        old = ad.terminate_verified
        ad.terminate_verified = lambda udid, exe=None: (True, "gone")
        self.addCleanup(setattr, ad, "terminate_verified", old)
        ok, lines = ad.teardown({"name": "tv", "platform": "tvos", "udid": "X", "pyatv_id": "AA"}, found_power="off")
        self.assertTrue(ok, lines)
        self.assertEqual(self.said(), [])

    # MEASURES (function): the shell teardown stops the app and sends the Apple TV no power command, old arguments included
    # IF RED (2): hold the merge; a television would be left dark for the owner
    # SEEN RED: tools/atv_teardown.sh: `  echo "$EXE not running on $DEV"` -> `  echo "$EXE not running on $DEV"; "$PYATV" turn_off`
    # RUN: python3 tools/test_atv_harness.py Harness.test_the_shell_teardown_leaves_the_tv_on
    def test_the_shell_teardown_leaves_the_tv_on(self):
        env = dict(os.environ, PATH=f"{self.dir}:{os.environ['PATH']}", PYATV=str(self.dir / "atvremote"),
                   APP_EXECUTABLE="App")
        env.pop("DEVELOPER_DIR", None)
        r = subprocess.run(["bash", str(HERE / "atv_teardown.sh"), "X", "192.0.2.1", "AA"], env=env,
                           capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("not running", r.stdout)
        self.assertEqual(self.said(), [])


if __name__ == "__main__":
    unittest.main()
