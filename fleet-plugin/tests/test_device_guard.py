import json
import os
import plistlib
import shutil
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


class Slips(Guard):
    def test_wrapped_and_sdk_forms_of_starting_a_simulator(self):
        for command in ("arch -arm64 xcrun simctl boot x", "arch -arch arm64 xcrun simctl boot x",
                        "/usr/bin/time xcrun simctl boot x", "/usr/bin/time -o t.txt emulator -avd x",
                        "find . -name a -exec xcrun simctl boot {} \\;", "find . -execdir emulator -avd x +",
                        "xcodebuild -scheme A -sdk iphonesimulator", "xcodebuild test -sdk=appletvsimulator"):
            self.assertIsNotNone(self.denied(command), command)
        for command in ("xcodebuild -sdk iphonesimulator -showBuildSettings", "xcodebuild -sdk iphoneos build"):
            self.assertIsNone(self.denied(command), command)

    def test_adb_with_no_device_named_is_denied(self):
        self.lease("pixel", session="s1")
        for command in ("adb shell input keyevent 3", "adb install app.apk", "adb -d logcat -d",
                        "~/Library/Android/sdk/platform-tools/adb reboot"):
            self.assertIn("adb -s", self.denied(command) or "", command)
        for command in ('adb -s "$SERIAL" shell ls', "adb -s $(tools/pick.sh) shell ls", "adb -t 3 shell ls", "adb -t3 reboot",
                        "adb wait-for-device shell ls", "adb wait-for-usb-device reboot", "ANDROID_SERIAL=$X adb shell ls",
                        "adb -s NOTONBENCH1 shell ls", "adb get-state", "uv run adb shell ls"):
            self.assertIn("adb -s", self.denied(command) or "", command)
        for command in (f"adb -s{SERIAL} wait-for-device shell ls", "adb -P 5038 devices", "adb wait-for-device; adb devices"):
            self.assertIsNone(self.denied(command), command)
        for command in ("adb devices", "adb version", "adb kill-server", f"adb -s {SERIAL} shell ls",
                        f"export ANDROID_SERIAL={SERIAL}; adb shell ls", f"env ANDROID_SERIAL={SERIAL} adb shell ls",
                        f"S={SERIAL}; adb -s $S shell ls"):
            self.assertIsNone(self.denied(command), command)

    def test_an_exported_serial_still_needs_its_lease(self):
        for command in (f"export ANDROID_SERIAL={SERIAL}; adb shell ls", f"export ANDROID_SERIAL={SERIAL} && adb shell ls",
                        f"env ANDROID_SERIAL={SERIAL} adb shell ls"):
            self.assertIn("take pixel", self.denied(command) or "", command)

    def test_a_tool_that_takes_whichever_iphone_is_connected_must_name_one(self):
        """Fails when: a restart meant for the iPad reaches the owner's phone."""
        for command in ("idevicediagnostics restart", "idevicescreenshot a.png", "ideviceinstaller -i a.ipa",
                        "tidevice reboot", "pymobiledevice3 diagnostics restart", "ios-deploy --bundle a.app",
                        "idevicediagnostics -u $D restart", "echo x | xargs idevicediagnostics restart -u",
                        "echo x | xargs xcrun devicectl device reboot --device", "echo x | xargs adb -s"):
            self.assertIsNotNone(self.denied(command), command)
        self.assertIn("take ipad", self.denied(f"idevicediagnostics -u {UDID} restart"))
        self.lease("ipad", session="s1")
        for command in (f"idevicediagnostics -u {UDID} restart", f"ideviceinstaller -u {UDID} -i a.ipa", "idevice_id -l",
                        "xcrun devicectl manage ddis list", "idevicediagnostics --help",
                        "xcrun devicectl device reboot --help", "xcrun devicectl list devices"):
            self.assertIsNone(self.denied(command), command)

    def test_python_tool_runners_are_looked_through(self):
        for command in ("uv run xcrun simctl boot x", "uv --directory a run --with rich -p 3.12 xcrun simctl boot x",
                        "uvx --from pkg emulator -avd x", "poetry run xcrun simctl boot x", "uv run -- xcrun simctl boot x"):
            self.assertIsNotNone(self.denied(command), command)
        self.assertIn("take ipad", self.denied(f"uv run xcrun devicectl device info apps --device {UDID}"))
        for command in ("uv run pytest", "uv sync", "uv pip install run", "uv run --with x python -m unittest"):
            self.assertIsNone(self.denied(command), command)

    def test_a_device_the_guard_cannot_read_is_refused(self):
        for command in ('xcrun devicectl device reboot --device "$D"', "xcrun devicectl device reboot --device $(cat id)",
                        "xcrun devicectl device reboot --device 11111111-2222-3333-4444-555555555555",
                        "xcodebuild test -scheme A -destination \"id=$D\"", 'xcodebuild test -scheme A -destination "$DEST"'):
            self.assertIsNotNone(self.denied(command), command)
        self.assertIsNone(self.denied('xcodebuild build -scheme A -destination "$DEST"'))

    def test_a_device_named_instead_of_numbered(self):
        self.bench(atv={"platform": "tvos", "udid": "00000000-CCCCCCCCCCCCCCCC", "names": ["Ben Bedroom"]})
        for command in ("xcrun devicectl device info apps --device 'Ben Bedroom'",
                        "xcodebuild test -scheme A -destination 'platform=tvOS,name=Ben Bedroom'",
                        "atvremote -n 'Ben Bedroom' menu", "xcrun devicectl device info apps --device atv"):
            self.assertIn("take atv", self.denied(command) or "", command)
        self.assertIn("not a device on the bench",
                      self.denied("xcrun devicectl device info apps --device 'Somebody Phone'"))
        self.lease("atv", session="s1")
        self.assertIsNone(self.denied("xcrun devicectl device info apps --device 'Ben Bedroom'"))


class RepoBench(Guard):
    def repo(self, **devices):
        (self.tmp / "tools").mkdir()
        (self.tmp / "tools" / "bench.json").write_text(json.dumps({"devices": devices}))

    def test_the_repositorys_bench_counts_too(self):
        self.repo(gtv={"platform": "androidtv", "serial": "REPOSERIAL99"})
        self.assertIn("take gtv", self.denied("adb -s REPOSERIAL99 shell ls"))
        self.assertIn("take ipad", self.denied(f"xcrun devicectl device info apps --device {UDID}"))

    # MEASURES (function): a repository reached through a variable keeps its own never-touch devices
    # IF RED (2): hold; a command could reach a device that repository forbids
    # SEEN RED: fleet-plugin/scripts/device_guard.py: `to = expand(next((a for a in args if a != "--"), "~"), session_env(command))` -> `to = next((a for a in args if a != "--"), "~")`
    def test_a_repository_named_by_a_variable_has_its_bench_read(self):
        (self.tmp / "app" / "tools").mkdir(parents=True)
        (self.tmp / "app" / "tools" / "bench.json").write_text(json.dumps(
            {"devices": {"kid": {"platform": "androidtv", "serial": "REPOSERIAL99", "never": True}}}))
        self.env["APP_REPO"] = str(self.tmp / "app")
        away = self.tmp / "away"
        away.mkdir()
        reason = decision(self.script("device_guard.py", {"session_id": "s1", "tool_name": "Bash", "cwd": str(away),
                          "tool_input": {"command": "cd $APP_REPO && adb -s REPOSERIAL99 shell ls"}}))[0]
        self.assertIn("never touched", reason or "")

    # MEASURES (function): `$PWD` is the folder the line moved to, not the one the session began in
    # IF RED (2): hold; a command could reach a device that repository forbids
    # SEEN RED: fleet-plugin/scripts/device_guard.py: `session_env(command))` -> `os.environ)`
    def test_pwd_follows_the_line(self):
        (self.tmp / "app" / "tools").mkdir(parents=True)
        (self.tmp / "app" / "tools" / "bench.json").write_text(json.dumps(
            {"devices": {"kid": {"platform": "androidtv", "serial": "REPOSERIAL99", "never": True}}}))
        self.env["PWD"] = str(self.tmp)
        for move in ("cd $PWD", "cd $PWD/tools"):
            reason = self.denied(f"cd {self.tmp}/app && {move} && adb -s REPOSERIAL99 shell ls")
            self.assertIn("never touched", reason or "", move)

    def test_one_device_under_two_names_is_one_lease(self):
        self.repo(android={"platform": "android", "serial": SERIAL})
        peer = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(30)"])
        self.addCleanup(lambda: (peer.kill(), peer.wait()))
        self.env["FLEET_SESSION_PID"] = "1999999"
        for name in ("android", "pixel"):
            self.lease(name, pid=peer.pid, owner="other-repo")
            self.assertIn("other-repo", self.denied(f"adb -s {SERIAL} shell ls"), name)
            r = subprocess.run([sys.executable, str(SCRIPTS / "lease.py"), "take", "pixel"], env=self.env,
                               cwd=self.tmp, capture_output=True, text=True)
            self.assertEqual(r.returncode, 1, name)
            (self.leases / f"{name}.json").unlink()

    def test_aliases_join_two_names(self):
        self.bench(gtv={"platform": "androidtv", "serial": "GTVSERIAL99", "aliases": ["androidtv"]})
        self.lease("androidtv", session="s1")
        self.assertIsNone(self.denied("adb -s GTVSERIAL99 shell ls"))


class AppOnly(Guard):
    """The owner's personal phone, on the bench for its own layout only."""
    DUO = "00000000-EEEEEEEEEEEEEEEE"

    def setUp(self):
        super().setUp()
        self.bench(duo={"platform": "ios", "udid": self.DUO, "use": "app-only", "apps": ["app.example"],
                        "names": ["Duo"]})          # as the real bench row has it
        self.lease("duo", session="s1")
        self.app("build/A.app", "app.example")
        self.app("build/B.app", "com.other")

    def app(self, path, bundle):
        folder = self.tmp / path
        folder.mkdir(parents=True)
        (folder / "Info.plist").write_bytes(plistlib.dumps({"CFBundleIdentifier": bundle}, fmt=plistlib.FMT_BINARY))

    def tools(self, device_code, folder="tools"):
        (self.tmp / folder).mkdir(parents=True, exist_ok=True)
        (self.tmp / folder / "apple_device.py").write_text(device_code)

    def test_the_four_things_it_is_for(self):
        d = f"--device {self.DUO}"
        self.tools("APP_ONLY_VERBS = {}")
        for command in (f"xcrun devicectl device install app {d} build/A.app",
                        f"cd build && xcrun devicectl device install app {d} A.app",
                        f"xcrun devicectl device process launch {d} -e '{{\"APP_MUTE\":\"1\"}}' --payload-url app://x app.example",
                        "python3 tools/apple_device.py teardown --device duo",
                        "python3 tools/apple_device.py --device duo processes",
                        "bash tools/atv_shot.sh duo a.png", "uv run tools/ios_run.py --device=duo",
                        "python3 tools/bench.py get duo udid",
                        f"xcrun devicectl device process launch {d} --terminate-existing app.example",
                        f"xcrun devicectl device process launch --device duo app.example",
                        f"xcrun devicectl device capture screenshot {d} --destination a.png",
                        f"xcrun devicectl device info processes {d}",
                        f"xcodebuild build -scheme A -destination id={self.DUO}",
                        f"python3 tools/ios_run.py --device duo"):
            self.assertIsNone(self.denied(command), command)

    def test_no_other_apps_data_or_settings(self):
        d = f"--device {self.DUO}"
        for command in (f"xcrun devicectl device process launch {d} com.apple.mobilesafari",
                        f"xcrun devicectl device process launch {d} com.apple.MobileSMS app.example",
                        f"xcrun devicectl device process launch {d} --new-flag app.example com.apple.MobileSMS",
                        f"xcrun devicectl device install app {d} build/B.app",
                        f"xcrun devicectl device install app {d} build/A.app build/B.app",
                        f"xcrun devicectl device install app {d} build/missing.app",
                        f"xcrun devicectl device process terminate {d} --pid 4",
                        f"xcrun devicectl device reboot {d}",
                        "python3 tools/apple_device.py wake --device duo",
                        "python3 tools/ios_scenario.py duo", "python3 tools/ios_scenario.py --dev duo",
                        f"APP_DEVICE={self.DUO} tools/measure_start_times.sh x",
                        f"python3 -c 'import apple_device as a; a.reboot(\"{self.DUO}\")'",
                        f"xcrun devicectl device info apps {d}",
                        f"xcrun devicectl device copy from {d} --source Documents",
                        f"xcrun devicectl device uninstall app {d} app.example",
                        f"xcrun devicectl device info files {d}",
                        f"xcodebuild test -scheme A -destination id={self.DUO}",
                        f"python3 tools/ios_uitest.py --device duo",
                        f"python3 tools/anything.py --udid {self.DUO}",
                        f"ios-deploy --id {self.DUO} --list",
                        f"idevicebackup2 -u {self.DUO} backup x"):
            self.assertIn("personal phone", self.denied(command) or "", command)

    # MEASURES (function): the owner gets the Duo pictures they allowed, and the loan for them
    # IF RED (2): hold the merge; no picture of the Duo could be taken
    # SEEN RED: fleet-plugin/scripts/device_guard.py: `if pictures and "duo" in g["called"]:` -> `if False:`
    def test_the_screen_pictures_duo_mode_and_its_loan(self):
        """Fails when: the Duo's pictures, which the owner allowed, are blocked again."""
        shots = SCRIPTS / "shots.py"
        (self.tmp / "leases" / "duo.json").unlink()       # the lane takes its own lease, which a session's would block
        for command in (f"python3 {shots} run --lane duo", f"python3 {shots} run --lane=duo --again --max-minutes 10",
                        f"cd {self.tmp} && python3 '{shots}' run --lane duo --only Home 2>&1 | tail -20",
                        f"python3 {shots} lend duo --minutes 60", f"python3 {shots} lend duo --end"):
            self.assertIsNone(self.denied(command), command)

    def refused(self, *commands):
        for command in commands:
            self.assertIn("personal phone", self.denied(command) or "", command)

    # MEASURES (function): the owner's phone is not reached by another lane that names it
    # IF RED (3): stop the release; the owner's phone could be driven
    # SEEN RED: fleet-plugin/scripts/device_guard.py: `        given += shots_devices(args)` -> `        given += []`
    def test_no_other_lane_that_names_the_duo(self):
        shots = SCRIPTS / "shots.py"
        self.refused(f"python3 {shots} run --lane ios,duo", f"python3 {shots} run --lane duo,ios",
                     f"python3 {shots} run --lane duo --lane ios --only duo",
                     f"python3 {shots} devices --lane duo", f"python3 {shots} run --la=ios,duo",
                     f'python3 {shots} run --lane "$L"')
        for command in (f"python3 {shots} run --lane ios,ipad", f"python3 {shots} devices"):
            self.assertIsNone(self.denied(command), command)

    # MEASURES (function): the owner's phone is not given to another copy of the picture script
    # IF RED (3): stop the release; any script named shots.py could drive the phone
    # SEEN RED: fleet-plugin/scripts/device_guard.py: `return (Path(cwd or ".") / at / script).resolve() == OUR_SHOTS` -> `return True`
    def test_no_device_override_or_other_copy(self):
        shots = SCRIPTS / "shots.py"
        (self.tmp / "shots.py").write_text("")
        self.refused(f"python3 {shots} run --lane duo --device duo", f"python3 {shots} run --lane duo --dev={self.DUO}",
                     f"python3 {shots} lend duo --device {self.DUO}", f"DEVICE_LEASE_HOLDER_PID=1 python3 {shots} run --lane duo",
                     "python3 shots.py run --lane duo", f"/tmp/python3 {shots} run --lane duo")

    # MEASURES (function): only pictures and the loan are for the owner's phone
    # IF RED (3): stop the release; the phone could be built for, swept, or approved on
    # SEEN RED: fleet-plugin/scripts/device_guard.py: `        given += shots_devices(args)` -> `        given += []`
    def test_no_other_subcommand(self):
        shots = SCRIPTS / "shots.py"
        self.refused(*(f"python3 {shots} {rest}" for rest in
                       ("build --lane duo", "devices --lane duo", "looked duo", "bench --install --lane duo",
                        "mac-approve --lane duo")))

    # MEASURES (function): no second command reaches the owner's phone on the allowed line
    # IF RED (3): stop the release; the phone could be rebooted or read behind the allowed command
    # SEEN RED: fleet-plugin/scripts/device_guard.py: `m = DUO_SHOTS.fullmatch(command.strip())` -> `m = DUO_SHOTS.match(command.strip())`
    def test_nothing_rides_along(self):
        """The session holds the lease here, so only the rule for the whole line refuses these."""
        run = f"python3 {SCRIPTS / 'shots.py'} run --lane duo"
        d = f"--device {self.DUO}"
        self.tools("APP_ONLY_VERBS = {}")
        self.refused(f"{run} && xcrun devicectl device info apps {d}", f"{run}; xcrun devicectl device reboot {d}",
                     f"{run} && python3 tools/ios_run.py --device duo", f"{run} | xcrun devicectl device reboot {d}",
                     f"{run}\nxcrun devicectl device process launch {d} app.example", f"{run} $(idevicediagnostics -u {self.DUO} restart)")

    def test_a_runner_whose_device_code_does_not_know_the_rule_is_refused(self):
        """Fails when: an app that has not had the template's update can reboot the phone."""
        self.tools("def reboot(): ...")
        self.tools("APP_ONLY_VERBS = {}", "new/tools")
        for command in ("python3 tools/ios_run.py --device duo", "python3 -m tools.ios_run --device duo",
                        "python3 elsewhere/ios_run.py --device duo"):
            self.assertIn("could reboot", self.denied(command) or "", command)
        self.assertIsNone(self.denied("cd new && python3 tools/ios_run.py --device duo"))
        self.assertIsNotNone(self.denied('python3 tools/ios_run.py --device "$D"'))
        self.assertIsNone(self.denied('cd new; python3 tools/ios_run.py --device "$D"'))
        self.assertIsNone(self.denied("python3 tools/ios_run.py --device ipad"))

    @unittest.skipUnless((SCRIPTS.parent.parent / "tools" / "apple_device.py").is_file(), "not inside the template")
    def test_the_templates_own_runner_is_allowed(self):
        self.assertIsNone(self.denied(f"python3 {SCRIPTS.parent.parent}/tools/ios_run.py --device duo"))

    def test_code_fed_to_python_that_drives_it_is_refused(self):
        code = f"import subprocess\nsubprocess.run(['xcrun', 'devicectl', 'device', 'reboot', '--device', '{self.DUO}'])"
        for opener in ("python3 - <<'E'", "cd x && uv run python3 <<E"):
            self.assertIn("personal phone", self.denied(f"{opener}\n{code}\nE") or "", opener)
        self.assertIsNone(self.denied(f"python3 - <<E\nprint('{self.DUO}')\nE"))
        self.assertIsNone(self.denied(f"cat > notes.md <<E\n{code}\nE"))

    def test_the_suite_may_not_take_the_whole_bench(self):
        self.bench(duo={"platform": "ios", "udid": self.DUO, "use": "app-only"}, ipad={"platform": "ipados", "udid": UDID})
        for command in ("python3 tools/qa_suite.py", "python3 tools/qa_suite.py --full", "python3 -m tools.qa_suite",
                        "uv run tools/qa_suite.py", "tools/qa_suite.py --devices ''"):
            self.assertIn("--devices ipad", self.denied(command) or "", command)
        for command in ("python3 tools/qa_suite.py --devices duo", "python3 tools/qa_suite.py --devices=ipad,duo",
                        "python3 tools/qa_suite.py --dev ipad,Duo"):
            self.assertIn("personal phone", self.denied(command) or "", command)
        for command in ("python3 tools/qa_suite.py --devices ipad", "python3 tools/qa_suite.py --help"):
            self.assertIsNone(self.denied(command), command)
        self.bench(ipad={"platform": "ipados", "udid": UDID})
        self.assertIsNone(self.denied("python3 tools/qa_suite.py"))

    def test_the_apps_bundle_id_is_read_from_the_repository(self):
        self.bench(duo={"platform": "ios", "udid": self.DUO, "use": "app-only"})
        (self.tmp / "tools").mkdir()
        (self.tmp / "tools" / "app_config.py").write_text('APPLE_BUNDLE_ID = "app.mine"  # x\n')
        launch = f"xcrun devicectl device process launch --device {self.DUO} "
        self.assertIsNone(self.denied(launch + "app.mine"))
        self.assertIsNotNone(self.denied(launch + "app.other"))

    def test_it_needs_a_lease_that_says_what_for(self):
        (self.leases / "duo.json").unlink()
        shot = f"xcrun devicectl device capture screenshot --device {self.DUO} --destination a.png"
        self.assertIn("lease", self.denied(shot))
        r = subprocess.run([sys.executable, str(SCRIPTS / "lease.py"), "take", "duo"], env=self.env, cwd=self.tmp,
                           capture_output=True, text=True)
        self.assertEqual(r.returncode, 1)


class FalseDenials(Guard):
    def test_quoting_is_read_as_a_shell_reads_it(self):
        for command in ("echo \"it's\" 'run $(xcrun simctl boot x) later'",
                        "git commit -m \"don't\" -m 'the `xcrun simctl boot` rule'",
                        "ls # don't $(xcrun simctl boot x)",
                        "git commit -m \"$(cat <<'EOF'\nDon't run `xcrun simctl boot x` here.\nEOF\n)\""):
            self.assertIsNone(self.denied(command), command)
        for command in ("echo \"it's $(xcrun simctl boot x)\"", "echo \"don't\"; X=`xcrun simctl boot x`"):
            self.assertIsNotNone(self.denied(command), command)

    def test_a_program_that_reaches_no_device_may_be_handed_its_id(self):
        for command in (f"mkdir -p build/{UDID}", f"python3 tools/report.py --udid {UDID}",
                        f"sqlite3 runs.db \"select * from r where udid='{UDID}'\"", "ping -c1 192.0.2.5",
                        f"touch {SERIAL}.log"):
            self.assertIsNone(self.denied(command), command)

    def test_a_script_that_only_has_chrome_in_its_name_is_not_a_browser(self):
        for command in ("tools/chrome_shot.sh --headless", "./chrome-profile.py --user-data-dir=/tmp/x",
                        "bash chrome_tabs.sh --screenshot"):
            self.assertIsNone(self.denied(command), command)


class KillSwitch(Guard):
    def test_the_refusal_says_how_and_the_switch_lets_everything_pass(self):
        self.assertIn("guards-off", self.denied("xcrun simctl boot x"))
        (self.state / "guards-off").write_text("")
        for command in ("xcrun simctl boot x", f"adb -s {SERIAL} shell ls"):
            self.assertIsNone(self.denied(command), command)

    def test_an_agent_cannot_flip_it(self):
        for command in ("touch ~/.humanshaped/fleet/guards-off", "echo x > ~/.humanshaped/fleet/guards-off",
                        "cp a ~/.humanshaped/fleet/guards-off"):
            self.assertIn("owner's to flip", self.denied(command) or "", command)
        out = self.script("device_guard.py", {"session_id": "s1", "tool_name": "Write",
                                              "tool_input": {"file_path": "/x/fleet/guards-off"}})
        self.assertIsNotNone(decision(out)[0])
        self.assertIsNone(self.denied("rm ~/.humanshaped/fleet/guards-off"))


class SharedLock(Guard):
    def test_taking_and_releasing_wait_for_devleases_lock(self):
        import fcntl
        env = {**self.env, "CLAUDE_CODE_SESSION_ID": "s1"}
        tool = [sys.executable, str(SCRIPTS / "lease.py")]
        lease = self.leases / "ipad.json"
        for action, exists_before in (("take", False), ("release", True)):
            self.leases.mkdir(exist_ok=True)
            with open(self.leases / ".lock", "w") as lock:
                fcntl.flock(lock, fcntl.LOCK_EX)          # as tools/devlease.py holds it
                p = subprocess.Popen(tool + [action, "ipad"], env=env, cwd=self.tmp, stdout=subprocess.PIPE)
                with self.assertRaises(subprocess.TimeoutExpired, msg=action):
                    p.wait(timeout=1.5)
                self.assertEqual(lease.exists(), exists_before, action)
            p.communicate(timeout=10)
            self.assertEqual(lease.exists(), not exists_before, action)


class SameAsDevlease(Guard):
    """One set of lease rules: the plugin's copy, the repositories', and lease.py."""
    REPO = SCRIPTS.parent.parent / "tools" / "devlease.py"

    @unittest.skipUnless(REPO.is_file(), "not inside the template")
    def test_the_plugins_copy_is_the_templates(self):
        self.assertEqual((SCRIPTS / "mac" / "devlease.py").read_bytes(), self.REPO.read_bytes())

    def run_tool(self, script, *args, **env):
        r = subprocess.run([sys.executable, str(script), *args], cwd=self.tmp, capture_output=True, text=True,
                           env={**self.env, "CLAUDE_CODE_SESSION_ID": "s1", **env})
        return r.returncode, r.stdout + r.stderr

    def devlease_says(self, script):
        code = ("import importlib.util as u,sys;s=u.spec_from_file_location('d',sys.argv[1]);m=u.module_from_spec(s);"
                "s.loader.exec_module(m);print(m.try_lease('ipad')[0], m.read('ipad') is not None)")
        r = subprocess.run([sys.executable, "-c", code, str(script)], env=self.env, capture_output=True, text=True)
        return r.stdout.split()

    def test_both_copies_and_the_guard_agree_about_every_kind_of_lease(self):
        now, path = time.time(), self.leases / "ipad.json"
        clock = getattr(time, "CLOCK_UPTIME_RAW", time.CLOCK_MONOTONIC)
        awake = time.clock_gettime(clock)
        cases = {                                   # name: (lease fields, still held)
            "live": ({"expires": now + 600}, True),
            "expired": ({"expires": now - 5}, False),
            "slept": ({"expires": now - 5, "awake": [awake - 1, awake + 600]}, True),
            "restarted": ({"expires": now - 5, "awake": [awake + 10**7, awake + 10**8]}, False),
            "dead": ({"expires": now + 600, "pid": 1999999}, False),
        }
        for name, (fields, held) in cases.items():
            for script in [SCRIPTS / "mac" / "devlease.py", *([self.REPO] if self.REPO.is_file() else [])]:
                path.write_text(json.dumps({"owner": "peer", "pid": os.getpid(), **fields}))
                self.assertEqual(self.devlease_says(script)[0], str(not held), f"{name} {script}")
            path.write_text(json.dumps({"owner": "peer", "pid": os.getpid(), **fields}))
            code, out = self.run_tool(SCRIPTS / "lease.py", "take", "ipad", FLEET_SESSION_PID="1999998")
            self.assertEqual(code, 1 if held else 0, f"{name}: {out}")

    def test_a_session_lease_survives_sleep_in_devleases_eyes(self):
        self.assertEqual(self.run_tool(SCRIPTS / "lease.py", "take", "ipad")[0], 0)
        path = self.leases / "ipad.json"
        rec = json.loads(path.read_text())
        rec["expires"] = time.time() - 5            # what waking a sleeping Mac looks like
        path.write_text(json.dumps(rec))
        self.assertEqual(self.devlease_says(SCRIPTS / "mac" / "devlease.py")[0], "False")

    def test_a_stuck_lock_is_reported_not_waited_on_forever(self):
        import fcntl
        with open(self.leases / ".lock", "w") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            start = time.monotonic()
            code, out = self.run_tool(SCRIPTS / "lease.py", "take", "ipad")
        self.assertLess(time.monotonic() - start, 9)
        self.assertEqual(code, 1)
        self.assertIn("could not take ipad", out)


class MacFocus(Guard):
    """The focus rules live in scripts/mac/; a stand-in shows what the guard hands them."""

    def guard(self, command, rules=True):
        scripts = self.tmp / ("with" if rules else "without")
        if not scripts.exists():
            shutil.copytree(SCRIPTS, scripts, ignore=shutil.ignore_patterns("focus_rules.py", "__pycache__"))
            if rules:
                (scripts / "mac").mkdir(exist_ok=True)
                (scripts / "mac" / "focus_rules.py").write_text(
                    "def reason(cmds, command='', front_held=False):\n"
                    "    if not front_held and any(argv and argv[0] == 'cliclick' for argv, _ in cmds):\n"
                    "        return 'Blocked: moves the pointer in ' + command\n")
        r = subprocess.run([sys.executable, str(scripts / "device_guard.py")], env=self.env, cwd=self.tmp,
                           input=json.dumps({"session_id": "s1", "tool_name": "Bash",
                                             "tool_input": {"command": command}}), capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        return decision(r.stdout)[0]

    def test_the_rules_apply_where_the_config_says_never(self):
        self.config(mac_focus="never")
        why = self.guard("bash -c 'cliclick c:1,1'")
        self.assertIn("moves the pointer in bash -c", why or "")
        self.assertIn("guards-off", why)
        self.assertIsNone(self.guard("ls"))
        self.lease("mac-front", session="s1")
        self.assertIsNone(self.guard("cliclick c:1,1"))
        self.config()
        (self.leases / "mac-front.json").unlink()
        self.assertIsNone(self.guard("cliclick c:1,1"))

    def test_a_plugin_without_the_rules_still_works(self):
        self.config(mac_focus="never", simulators="never")
        self.assertIsNone(self.guard("cliclick c:1,1", rules=False))
        self.assertIsNotNone(self.guard("xcrun simctl boot x", rules=False))
        self.assertEqual(self.errors(), "")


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
        self.assertEqual(self.errors().count("device_guard"), 1)

    def test_a_broken_config_keeps_the_strict_rules(self):
        for text in ("{", "[]"):
            (self.state / "config.json").write_text(text)
            self.assertIsNotNone(self.denied("xcrun simctl boot x"))
            self.assertIsNotNone(self.denied("chromium --headless x"))
        self.assertIn("unreadable", self.errors())

    def test_it_is_quick(self):
        start = time.monotonic()
        for _ in range(5):
            self.denied(f"adb -s {SERIAL} shell ls")
        self.assertLess((time.monotonic() - start) / 5, 0.2)


if __name__ == "__main__":
    unittest.main()
