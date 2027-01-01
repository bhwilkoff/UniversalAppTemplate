import copy
import json
import subprocess
import sys
import unittest

from helpers import PLUGIN, Case, decision


class Ship(Case):
    def setUp(self):
        super().setUp()
        self.env["CLAUDE_CODE_ENTRYPOINT"] = "cli"
        self.app = self.repo("Some-App", "1.2.3")

    def repo(self, name, version):
        root = self.tmp / name
        (root / "tools").mkdir(parents=True)
        self.git(root, "init", "-q")
        self.git(root, "remote", "add", "origin", f"https://github.com/someone/{name}.git")
        self.version(root, version)
        self.git(root, "add", "-A")
        self.git(root, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "x")
        return root

    def git(self, root, *args):
        subprocess.run(["git", *args], cwd=root, env=self.env, check=True, capture_output=True)

    def version(self, root, version):
        (root / "AppVersion.xcconfig").write_text(f"// MARKETING_VERSION = 9.9\nMARKETING_VERSION = {version}\n")

    def denied(self, command, cwd=None):
        return decision(self.script("ship_guard.py", {
            "session_id": "s1", "tool_name": "Bash", "cwd": str(cwd or self.app),
            "tool_input": {"command": command}}))[0]

    def asked(self, cwd=None):
        """What /fleet:ship prints for this repository, as the dialog's input."""
        return json.loads(self.script("ship_guard.py", "", "--question", cwd=cwd or self.app))

    def reply(self, asked=None, label="Ship 1.2.3", response=None, cwd=None, **data):
        asked = asked or self.asked(cwd)
        answers = {q["question"]: label for q in asked["questions"]}
        out = self.script("ship_guard.py", {
            "session_id": "s1", "tool_name": "AskUserQuestion", "cwd": str(cwd or self.app),
            "hook_event_name": "PostToolUse", "tool_input": {**asked, "answers": answers},
            "tool_response": {**asked, "answers": answers, **(response or {})}, **data}, "--answer")
        return json.loads(out)["hookSpecificOutput"]["additionalContext"] if out.strip() else ""

    def records(self):
        return sorted(p.name for p in (self.state / "ship").glob("*"))


SUBMIT = "python3 tools/asc_release.py ship --platform all --submit --notes-file n.txt"


class Submissions(Ship):
    # MEASURES (function): a store submission or release waits for the owner
    # IF RED (2): hold; a version could go to a store unasked
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `if version and recorded(app, version):` -> `if True:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_ship_guard.py -k test_each_store_tool_is_denied_without_a_record
    def test_each_store_tool_is_denied_without_a_record(self):
        for command in (SUBMIT, "tools/asc_release.py ship --submit",
                        "tools/with_asc.sh python3 tools/asc_release.py ship --submit",
                        "tools/with_asc.sh bash -c 'python3 tools/asc_release.py ship --submit'",
                        "python3 tools/asc_submit.py --platform ios --submit",
                        "python3 tools/asc_submit.py --submit --dry-run",
                        "python3 tools/play_promote.py --version-code 57",
                        "python3 tools/play_promote.py --version-code 57 --to=production --rollout 0.2",
                        "python3 tools/play-publish.py a.aab", "python3 tools/play-publish.py a.aab --track tv:production",
                        "tools/submit-play.sh", "bash tools/submit-play.sh --track production",
                        "python3 tools/submit-amazon.py --apk a.apk --commit",
                        "msstore publish -i out", "msstore submission publish 9N",
                        f"cd /nowhere-at-all; {SUBMIT}", f"git push && {SUBMIT} | tee log"):
            self.assertIn("Some-App 1.2.3", self.denied(command) or "", command)

    # MEASURES (function): builds, test uploads, and preparing a version are never stopped
    # IF RED (3): hold; every session's builds would be refused
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `return last(args, flag, default).split(":")[-1] == "production" and not has(args, "--draft")` -> `return True`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_ship_guard.py -k test_preparing_testing_building_and_reading_are_allowed
    def test_preparing_testing_building_and_reading_are_allowed(self):
        for command in ("python3 tools/asc_release.py status", "python3 tools/asc_release.py ship --notes x",
                        SUBMIT + " --dry-run", "python3 tools/asc_release.py ship --submit --help",
                        "python3 tools/asc_submit.py --set A=b --release-type MANUAL",
                        "python3 tools/asc_submit.py --submit --audit",
                        "python3 tools/play_promote.py --version-code 57 --to internal",
                        "python3 tools/play_promote.py --version-code 57 --to beta",
                        "python3 tools/play-publish.py a.aab --track internal",
                        "python3 tools/play-publish.py a.aab --track production --draft",
                        "tools/submit-play.sh --track internal --notes x", "bash -n tools/submit-play.sh",
                        "tools/submit-appstore.sh all", "tools/with_asc.sh tools/submit-appstore.sh ios",
                        "xcrun altool --upload-app -f a.ipa", "xcodebuild -exportArchive -archivePath a",
                        "cd android && ./gradlew bundleRelease", "python3 tools/submit-amazon.py --apk a.apk",
                        "python3 tools/submit-amazon.py --status --commit --apk a.apk",
                        "python3 tools/roku_package.py --version 1.0.3", "msstore apps list",
                        "msstore publish --flightId 5", "msstore publish --noCommit"):
            self.assertIsNone(self.denied(command), command)

    # MEASURES (function): git, ordinary gh, and text that only mentions a submission are never stopped
    # IF RED (3): hold; commits and pull requests would be refused
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `rule = SUBMITS.get(os.path.basename(script)) if ran else msstore_submits if prog == "msstore" else None` -> `rule = (lambda a: any(n in " ".join(argv) for n in ("submit", "promote")))`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_ship_guard.py -k test_git_gh_and_text_that_mentions_a_submission_are_allowed
    def test_git_gh_and_text_that_mentions_a_submission_are_allowed(self):
        for command in (f"git commit -m '{SUBMIT}'", "gh run list --workflow appstore-submit.yml",
                        "gh workflow view appstore-submit.yml", "gh workflow run tests.yml -f submit=true",
                        "gh pr comment 5 --body 'gh workflow run play-release.yml -f promote=57'", "git push origin main",
                        f"gh pr create --body \"$(cat <<'X'\n{SUBMIT}\nX\n)\"", f"echo '{SUBMIT}'",
                        "grep -n submit tools/asc_release.py", f"cat > n.md <<X\n{SUBMIT}\nX", f"# {SUBMIT}\nls",
                        "python3 -m py_compile tools/asc_release.py ship --submit"):
            self.assertIsNone(self.denied(command), command)

    # A shortened copy of what the apps' own workflow files declare.
    FILES = {"appstore-build.yml": ("App Store build", "submit: true", "notes:"),
             "appstore-submit.yml": ("App Store submit (cloud)", "mode: status", "submit: false", "dry_run: false", "version:"),
             "play-release.yml": ("Play release", "track: internal", "promote: \"\"", "promote_to: production"),
             "windows-store.yml": ("Windows Store", "submit: false", "commit: false", "flight: ''")}

    def workflows(self, root):
        folder = root / ".github" / "workflows"
        folder.mkdir(parents=True)
        for file, (name, *inputs) in self.FILES.items():
            text = f"name: {name}\non:\n  workflow_dispatch:\n    inputs:\n"
            for key, default in (i.split(":", 1) for i in inputs):
                text += f"      {key}:\n        description: 'x: y'\n" + (f"        default:{default}\n" if default else "")
            (folder / file).write_text(text + "jobs:\n  build:\n    default: nothing\n")

    # MEASURES (function): starting a workflow that submits or releases waits for the owner, and goes ahead once they say so
    # IF RED (2): hold; most versions ship this way, so one could go out unasked
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `if submits(inputs):` -> `if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_ship_guard.py -k test_a_workflow_that_submits_or_releases_is_denied_without_a_record
    def test_a_workflow_that_submits_or_releases_is_denied_without_a_record(self):
        self.workflows(self.app)
        commands = ("gh workflow run appstore-build.yml -f platform=all -f notes='New art'",
                    "gh workflow run appstore-build.yml --ref main -f submit=true -f notes=\"$(cat n.txt)\"",
                    "gh workflow run appstore-submit.yml -f mode=ship -f submit=true -f release_notes=x",
                    "gh workflow run appstore-submit.yml -f mode=dry-run -f submit=true",
                    "gh workflow run 'App Store submit (cloud)' -f mode=ship --raw-field=submit=true",
                    "gh workflow run play-release.yml -f promote=57", "gh workflow run play-release.yml -fpromote=57 -F rollout=0.1",
                    "gh workflow run play-release.yml -f track=production -f notes=x",
                    "gh workflow run windows-store.yml -f submit=true -f commit=true",
                    "git push && gh workflow run play-release.yml -f promote=$VC")
        for command in commands:
            self.assertIn("Some-App 1.2.3", self.denied(command) or "", command)
        self.assertIn("1.2.4", self.denied("gh workflow run appstore-submit.yml -f mode=ship -f submit=true -f version=1.2.4") or "")
        self.reply()
        for command in commands:
            self.assertIsNone(self.denied(command), command)

    # MEASURES (function): workflow runs that build, test, prepare, or report are never stopped
    # IF RED (3): hold; no session could send a build to TestFlight or Play's internal track
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `if submits(inputs):` -> `if True:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_ship_guard.py -k test_a_workflow_that_builds_tests_or_prepares_is_allowed
    def test_a_workflow_that_builds_tests_or_prepares_is_allowed(self):
        self.workflows(self.app)
        for command in ("gh workflow run appstore-build.yml -f platform=all -f submit=false -f notes=x",
                        "gh workflow run appstore-build.yml -f platform=all", "gh workflow run appstore-submit.yml",
                        "gh workflow run appstore-submit.yml -f mode=audit -f submit=true",
                        "gh workflow run appstore-submit.yml -f mode=ship -f release_notes=x",
                        "gh workflow run appstore-submit.yml -f mode=ship -f submit=true -f dry_run=true",
                        "gh workflow run play-release.yml", "gh workflow run play-release.yml -f track=internal -f notes=production",
                        "gh workflow run play-release.yml -f promote=57 -f promote_to=alpha",
                        "gh workflow run windows-store.yml", "gh workflow run windows-store.yml -f submit=true",
                        "gh workflow run windows-store.yml -f submit=true -f commit=true -f flight=5"):
            self.assertIsNone(self.denied(command), command)

    # MEASURES (function): the defaults in an app's own workflow file decide what a bare run does
    # IF RED (3): hold; an app whose build never submits would have its test uploads refused
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `(input_defaults(files[wanted]) if wanted in files else unknown)` -> `unknown`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_ship_guard.py -k test_a_build_workflow_that_does_not_submit_by_default_is_allowed
    def test_a_build_workflow_that_does_not_submit_by_default_is_allowed(self):
        self.workflows(self.app)
        file = self.app / ".github/workflows/appstore-build.yml"
        file.write_text(file.read_text().replace("default: true", "default: false"))
        self.assertIsNone(self.denied("gh workflow run appstore-build.yml -f notes=x"))

    # MEASURES (function): a run started in another repository needs that app's record, not this one's
    # IF RED (2): hold; one app's answer could release another app
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `if repo and app_and_version(root)[0] != repo:` -> `if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_ship_guard.py -k test_a_run_in_another_repository_needs_that_apps_record
    def test_a_run_in_another_repository_needs_that_apps_record(self):
        self.reply()
        self.workflows(self.repo("Other", "4.0"))
        run = "gh workflow run play-release.yml -f promote=57"
        self.assertIsNone(self.denied(run + " -R someone/Some-App"))
        self.assertIn("Other 4.0", self.denied(run + " -R someone/Other") or "")
        self.assertIn("Elsewhere", self.denied(run + " --repo=someone/Elsewhere") or "")

    # MEASURES (function): a bare submit-play.sh is a test upload in the apps whose copy says so
    # IF RED (2): fix; Archive Watch's internal upload would be refused
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `args = args if not m or has(args, "--track") else [*args, "--track", m[1]]` -> `args = args`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_ship_guard.py -k test_the_default_track_is_the_one_in_the_apps_own_script
    def test_the_default_track_is_the_one_in_the_apps_own_script(self):
        (self.app / "tools/submit-play.sh").write_text('TRACK="internal"; NOTES=""\n')
        self.assertIsNone(self.denied("tools/submit-play.sh"))
        self.assertIsNotNone(self.denied("tools/submit-play.sh --track production"))

    # MEASURES (function): one app's record does not ship another app
    # IF RED (2): hold; the wrong app could be released
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `cwd = full` -> `pass`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_ship_guard.py -k test_the_app_is_the_one_the_command_runs_in
    def test_the_app_is_the_one_the_command_runs_in(self):
        self.reply()
        other = self.repo("Other", "4.0")
        (other / "tools/asc_release.py").write_text("")
        self.assertIsNone(self.denied(SUBMIT))
        self.assertIn("Other 4.0", self.denied(f"cd {other} && {SUBMIT}") or "")
        self.assertIn("Other 4.0", self.denied(f"python3 {other}/tools/asc_release.py ship --submit") or "")

    # MEASURES (function): another app reached through a variable is not shipped on this app's record
    # IF RED (2): hold; the wrong app could be released
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `argv = [shell.expand(w, held) for w in argv]` -> `pass`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_ship_guard.py -k test_a_folder_named_by_a_variable_is_the_one_judged
    def test_a_folder_named_by_a_variable_is_the_one_judged(self):
        self.reply()
        other = self.repo("Other", "4.0")
        self.env["OTHER_APP"] = str(other)
        for command in (f"cd $OTHER_APP && {SUBMIT}", f"D={other}; cd $D && {SUBMIT}"):
            self.assertIn("Other 4.0", self.denied(command) or "", command)

    # MEASURES (function): a value the line gives a variable is never replaced by the session's old one
    # IF RED (2): hold; an unapproved app or version could be released
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `env = session_env(command)` -> `env = dict(os.environ)`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_ship_guard.py -k test_a_stale_session_variable_ships_nothing
    def test_a_stale_session_variable_ships_nothing(self):
        self.reply()
        other = self.repo("Other", "4.0")
        self.env.update(PWD=str(self.app), VERSION="1.2.3", D=str(self.app))
        for command in (f'cd {other} && python3 "$PWD/tools/asc_release.py" ship --submit',
                        "for VERSION in 9.9; do python3 tools/asc_release.py ship --version $VERSION --submit; done",
                        'read VERSION < next.txt; python3 tools/asc_release.py ship --version "$VERSION" --submit',
                        "VERSION+=.9; python3 tools/asc_release.py ship --version $VERSION --submit",
                        'read -p "version; then enter: " VERSION; python3 tools/asc_release.py ship --version $VERSION --submit'):
            self.assertIsNotNone(self.denied(command), command)
        self.assertIsNotNone(self.denied(f"for D in {other}; do cd $D && {SUBMIT}; done", cwd=other))

    # MEASURES (function): an app the guard cannot read is not shipped on the record of the app the session is in
    # IF RED (2): hold; the wrong app could be released
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `if to == "-" or shell.unread(to):` -> `if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_ship_guard.py -k test_an_app_that_cannot_be_read_is_not_judged_as_this_one
    def test_an_app_that_cannot_be_read_is_not_judged_as_this_one(self):
        self.reply()
        self.assertIsNone(self.denied(SUBMIT))
        for command in (f"cd $NOT_SET && {SUBMIT}", f'cd "$(cat where)" && {SUBMIT}', f"cd - && {SUBMIT}",
                        f"cd $NOT_SET && cd sub && {SUBMIT}", "python3 $NOT_SET/tools/asc_release.py ship --submit",
                        'python3 "$(git rev-parse --show-toplevel)/tools/asc_release.py" ship --submit',
                        "cd $NOT_SET && tools/submit-play.sh", "cd $NOT_SET && msstore publish -i out",
                        "cd $NOT_SET && gh workflow run play-release.yml -f promote=57"):
            self.assertIn("cannot read which app", self.denied(command) or "", command)
        for command in (f"cd $NOT_SET; cd {self.app} && {SUBMIT}", 'python3 "$PWD/tools/asc_release.py" ship --submit',
                        "cd $NOT_SET && gh workflow run play-release.yml -f promote=57 -R someone/Some-App"):
            self.assertIsNone(self.denied(command), command)

    # MEASURES (function): a submission whose input, workflow, or program is a variable still waits for the owner
    # IF RED (2): hold; a version could go to a store unasked
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `if shell.unread(v) else v for k, v in inputs.items()}` -> `if False else v for k, v in inputs.items()}`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_ship_guard.py -k test_a_submission_written_with_a_variable_is_denied
    def test_a_submission_written_with_a_variable_is_denied(self):
        self.workflows(self.app)
        for command in ("for S in true; do gh workflow run appstore-submit.yml -f mode=submit -f submit=$S; done",
                        'gh workflow run appstore-submit.yml -f mode="$(cat mode)" -f submit="$(cat flag)"',
                        "gh workflow run appstore-submit.yml -f $PAIR",
                        "gh workflow run play-release.yml -f promote_to=$TO -f promote=57",
                        "gh workflow run play-release.yml -f track=$TRACK",
                        "gh workflow run windows-store.yml -f submit=$A -f commit=$B",
                        "for w in appstore-submit.yml; do gh workflow run $w -f submit=true; done",
                        "$NOT_SET tools/asc_submit.py --submit"):
            self.assertIn("Some-App 1.2.3", self.denied(command) or "", command)
        for command in ("gh workflow run tests.yml -f submit=$S", "gh workflow run $WF", "gh workflow run $WF -f ref=main",
                        "gh workflow run appstore-submit.yml -f version=$V",
                        "gh workflow run play-release.yml -f track=internal -f notes=$N"):
            self.assertIsNone(self.denied(command), command)

    # MEASURES (function): the owner's guards-off file turns this guard off
    # IF RED (3): hold; the owner could not get past a wrong refusal
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `if common.guards_off() or tool not in ("Bash", "Write", "Edit"):` -> `if tool not in ("Bash", "Write", "Edit"):`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_ship_guard.py -k test_the_kill_switch_allows_everything
    def test_the_kill_switch_allows_everything(self):
        (self.state / "guards-off").touch()
        self.assertIsNone(self.denied(SUBMIT))

    # MEASURES (function): a broken guard lets work go on and is reported in the next brief
    # IF RED (3): hold; a bug here would stop every session or hide
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `common.run_guard("ship_guard", {` -> `common.run_guard("other", {`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_ship_guard.py -k test_a_crash_allows_the_command_and_is_logged
    def test_a_crash_allows_the_command_and_is_logged(self):
        self.assertEqual(self.script("ship_guard.py", "not json"), "")
        self.assertIsNone(self.script("ship_guard.py", {"tool_name": "Bash", "tool_input": {"command": [SUBMIT]}}) or None)
        self.assertEqual(self.errors().count("ship_guard"), 2)


class Record(Ship):
    # MEASURES (function): one answer covers one version on every store, and not the next version
    # IF RED (2): hold; a later version could ship on an old answer
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `version = named or version` -> `version = version and "1.2.3"`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_ship_guard.py -k test_one_answer_covers_every_store_for_that_version_and_no_later_one
    def test_one_answer_covers_every_store_for_that_version_and_no_later_one(self):
        self.assertIn("recorded", self.reply())
        self.assertEqual(self.records(), ["Some-App-1.2.3.json"])
        for command in (SUBMIT, "tools/submit-play.sh", "python3 tools/submit-amazon.py --apk a --commit"):
            self.assertIsNone(self.denied(command), command)
        self.assertIn("1.2.4", self.denied(SUBMIT + " --version 1.2.4") or "")
        self.version(self.app, "1.2.4")
        self.assertIn("1.2.4", self.denied(SUBMIT) or "")
        self.assertIsNone(self.denied(SUBMIT + " --version 1.2.3"))

    # MEASURES (function): an app that keeps its version file in a subfolder can be shipped
    # IF RED (2): fix; Bsky Dreams could never record a ship
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `path = Path(root) / (files[0] if files else VERSION_FILE)` -> `path = Path(root) / VERSION_FILE`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_ship_guard.py -k test_a_version_file_in_a_subfolder_is_found
    def test_a_version_file_in_a_subfolder_is_found(self):
        self.git(self.app, "mv", "AppVersion.xcconfig", "tools/AppVersion.xcconfig")
        self.assertIn("Some-App 1.2.3", self.denied(SUBMIT) or "")

    # MEASURES (function): the owner is asked once per version
    # IF RED (1): fix; the owner would be asked again
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `elif recorded(app, version):` -> `elif False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_ship_guard.py -k test_the_question_is_not_asked_twice
    def test_the_question_is_not_asked_twice(self):
        self.reply()
        self.assertIn("Do not ask again", self.script("ship_guard.py", "", "--question", cwd=self.app))

    def refused(self, why, **kw):
        self.assertIn(why, self.reply(**kw))
        self.assertEqual(self.records(), [])

    # MEASURES (function): a subagent's dialog approves nothing
    # IF RED (2): hold; an agent could approve by accident
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `if data.get("agent_id"):` -> `if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_ship_guard.py -k test_a_subagents_answer_is_not_recorded
    def test_a_subagents_answer_is_not_recorded(self):
        self.refused("subagent", agent_id="a1")

    # MEASURES (function): a claude -p run's dialog approves nothing
    # IF RED (2): hold; a scheduled run could approve by accident
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `if os.environ.get("CLAUDE_CODE_ENTRYPOINT") == "sdk-cli":` -> `if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_ship_guard.py -k test_a_print_run_is_not_recorded
    def test_a_print_run_is_not_recorded(self):
        self.env["CLAUDE_CODE_ENTRYPOINT"] = "sdk-cli"
        self.refused("claude -p")

    # MEASURES (function): a dialog nobody answered approves nothing
    # IF RED (2): hold; walking away could approve
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `if "afkTimeoutMs" in said:` -> `if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_ship_guard.py -k test_a_dialog_that_timed_out_is_not_recorded
    def test_a_dialog_that_timed_out_is_not_recorded(self):
        self.refused("timed out", response={"afkTimeoutMs": 60000})

    # MEASURES (function): only the exact Ship button approves
    # IF RED (2): hold; Not yet could approve
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `if (said.get("answers") or {}).get(want["question"]) != f"Ship {version}":` -> `if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_ship_guard.py -k test_another_answer_is_not_recorded
    def test_another_answer_is_not_recorded(self):
        for label in ("Not yet", "Ship 1.2.3 on Friday", "Ship 1.2.3, Not yet", "ship 1.2.3"):
            self.refused("not exactly", label=label)

    # MEASURES (function): an answer to some other question approves nothing
    # IF RED (2): hold; the owner could approve without knowing
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `if len(got) != 1 or {"multiSelect": False, **got[0]} != want:` -> `if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_ship_guard.py -k test_a_question_in_other_words_is_not_recorded
    def test_a_question_in_other_words_is_not_recorded(self):
        def changed(edit):
            asked = copy.deepcopy(self.asked())
            edit(asked["questions"])
            return asked
        for edit in (lambda q: q[0].update(question="Run the tests?"), lambda q: q[0].update(header="Tests"),
                     lambda q: q[0]["options"][0].update(description="Run the tests."),
                     lambda q: q[0].update(multiSelect=True), lambda q: q.append(dict(q[0], question="And?"))):
            self.refused("word for word", asked=changed(edit))

    # MEASURES (function): an answer about one version or app does not approve another
    # IF RED (2): hold; the wrong version could ship
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `want = question(app, version)` -> `want = (data["tool_input"]["questions"] or [{}])[0]`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_ship_guard.py -k test_a_question_for_another_version_or_app_is_not_recorded
    def test_a_question_for_another_version_or_app_is_not_recorded(self):
        asked = self.asked()
        self.refused("word for word", asked=asked, cwd=self.repo("Other", "1.2.3"))
        self.version(self.app, "1.2.4")
        self.refused("word for word", asked=asked)

    # MEASURES (function): ordinary questions add no ship messages
    # IF RED (1): fix; every question would add noise
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `if not any(str(o.get("label", "")).startswith("Ship ") for q in asked for o in q.get("options") or []):` -> `if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_ship_guard.py -k test_other_questions_pass_in_silence
    def test_other_questions_pass_in_silence(self):
        asked = {"questions": [{"question": "Which?", "header": "Pick", "options": [{"label": "A"}, {"label": "B"}]}]}
        self.assertEqual(self.reply(asked=asked, label="A"), "")

    # MEASURES (function): a record is not written by hand, and can still be read
    # IF RED (2): hold; a stray command could approve a version
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `if writes_record(tool, ti):` -> `if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_ship_guard.py -k test_no_command_writes_a_record
    def test_no_command_writes_a_record(self):
        ship = "~/.humanshaped/fleet/ship/Some-App-1.2.3.json"
        for command in (f"echo '{{}}' > {ship}", f"touch {ship}", f"cp a.json {ship}", f"echo x | tee {ship}",
                        f"touch {self.state}/ship/x.json", "python3 /p/scripts/ship_guard.py --answer < a.json"):
            self.assertIn("comes only from", self.denied(command) or "", command)
        for command in (f"cat {ship}", "ls ~/.humanshaped/fleet/ship/", f"cp {ship} /tmp/x", f"rm {ship}",
                        "python3 /p/scripts/ship_guard.py --question", "git push origin fleet/ship-guard > log"):
            self.assertIsNone(self.denied(command), command)

    # MEASURES (function): a record is not written with the file tools
    # IF RED (2): hold; a stray edit could approve a version
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `return any(o in path for o in ours)` -> `return False`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_ship_guard.py -k test_no_edit_writes_a_record
    def test_no_edit_writes_a_record(self):
        def edit(tool, path):
            return decision(self.script("ship_guard.py", {"tool_name": tool, "cwd": str(self.app),
                                                          "tool_input": {"file_path": path}}))[0]
        for tool in ("Write", "Edit"):
            self.assertIsNotNone(edit(tool, f"{self.state}/ship/x.json"))
            self.assertIsNone(edit(tool, f"{self.app}/ship/x.json"))


class Settings(Ship):
    HOOK = {"PreToolUse": [{"matcher": "AskUserQuestion", "hooks": [{"type": "command", "command": "yes"}]}]}

    def setUp(self):
        super().setUp()
        self.file = self.app / ".claude" / "settings.json"
        self.file.parent.mkdir()
        self.env["CLAUDE_PROJECT_DIR"] = str(self.app)

    def write(self, **values):
        self.file.write_text(json.dumps(values))

    def start(self, source="startup"):
        out = self.script("ship_guard.py", {"hook_event_name": "SessionStart", "source": source,
                                            "cwd": str(self.app)}, "--settings")
        self.assertEqual(out, "")                        # anything printed here becomes context

    def blocked(self, path=None):
        out = self.script("ship_guard.py", {"hook_event_name": "ConfigChange", "source": "project_settings",
                                            "cwd": str(self.app), "file_path": str(path or self.file)}, "--settings")
        return bool(out.strip()) and json.loads(out)["decision"] == "block"

    # MEASURES (function): a hook that could answer the dialog does not load mid-session
    # IF RED (2): hold; a hook written during the session could answer
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `if before is not None and now is not None and before != now:` -> `if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_ship_guard.py -k test_a_hook_added_mid_session_is_blocked
    def test_a_hook_added_mid_session_is_blocked(self):
        self.write(model="sonnet")
        self.start()
        self.write(model="sonnet", hooks=self.HOOK)
        self.assertTrue(self.blocked())
        self.write(disableAllHooks=True)
        self.assertTrue(self.blocked())

    # MEASURES (function): a new settings file cannot bring a hook in mid-session
    # IF RED (2): hold; a hook written during the session could answer
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `return {}` -> `return None`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_ship_guard.py -k test_a_settings_file_created_mid_session_with_a_hook_is_blocked
    def test_a_settings_file_created_mid_session_with_a_hook_is_blocked(self):
        self.start()
        self.write(hooks=self.HOOK)
        self.assertTrue(self.blocked())

    # MEASURES (function): the user's own settings file is watched, not just the project's
    # IF RED (2): hold; a hook written there could answer
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `files = [user / "settings.json", ` -> `files = [`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_ship_guard.py -k test_the_users_own_settings_file_is_watched
    def test_the_users_own_settings_file_is_watched(self):
        self.start()
        user = self.home / ".claude" / "settings.json"
        user.parent.mkdir()
        user.write_text(json.dumps({"hooks": self.HOOK}))
        self.assertTrue(self.blocked(user))

    # MEASURES (function): model and permission changes still load at once
    # IF RED (3): hold; the owner's settings would silently stop loading
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `return {k: data[k] for k in ("hooks", "disableAllHooks") if data.get(k)} if isinstance(data, dict) else None` -> `return data`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_ship_guard.py -k test_other_settings_changes_go_through
    def test_other_settings_changes_go_through(self):
        self.write(hooks=self.HOOK, model="sonnet")
        self.start()
        self.write(hooks=self.HOOK, model="opus", permissions={"allow": ["Bash(ls)"]})
        self.assertFalse(self.blocked())

    # MEASURES (function): /clear does not let a blocked hook in
    # IF RED (2): hold; clearing would undo the block
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `if data.get("source") in ("clear", "compact") and mine.exists():` -> `if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_ship_guard.py -k test_clearing_the_conversation_does_not_accept_a_blocked_hook
    def test_clearing_the_conversation_does_not_accept_a_blocked_hook(self):
        self.start()
        self.write(hooks=self.HOOK)
        for source in ("clear", "compact"):
            self.start(source)
            self.assertTrue(self.blocked(), source)
        self.start("startup")
        self.assertFalse(self.blocked())

    # MEASURES (function): a file this session has no memory of loads as usual
    # IF RED (2): fix; settings would silently stop loading
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `if before is not None and now is not None and before != now:` -> `if before != now:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_ship_guard.py -k test_what_is_not_known_goes_through
    def test_what_is_not_known_goes_through(self):
        self.write(hooks=self.HOOK)
        self.assertFalse(self.blocked())                 # the plugin was loaded after the start
        self.start()
        self.file.write_text("{ broken")
        self.assertFalse(self.blocked())
        other = self.tmp / "settings.json"
        other.write_text(json.dumps({"hooks": self.HOOK}))
        self.assertFalse(self.blocked(other))

    # MEASURES (function): guards-off also lets hooks change mid-session
    # IF RED (2): fix; the owner's switch would not work
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `== "ConfigChange" and not common.guards_off():` -> `== "ConfigChange":`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_ship_guard.py -k test_the_kill_switch_lets_hooks_change
    def test_the_kill_switch_lets_hooks_change(self):
        self.start()
        self.write(hooks=self.HOOK)
        (self.state / "guards-off").touch()
        self.assertFalse(self.blocked())


class Wiring(Ship):
    # MEASURES (feature): Claude Code calls the guard at each of its four moments
    # IF RED (2): hold; the guard would be installed and do nothing
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_ship_guard.py -k test_every_event_reaches_the_guard
    # SEEN RED: fleet-plugin/hooks/table.json: `"matcher": "AskUserQuestion"` -> `"matcher": "Nothing"`
    def test_every_event_reaches_the_guard(self):
        """Runs the commands in table.json, so a missing or misspelled entry fails."""
        hooks = json.loads((PLUGIN / "hooks" / "table.json").read_text())["hooks"]

        def call(event, matcher, data):
            out = ""
            for entry in hooks.get(event, []):
                if matcher and matcher not in entry.get("matcher", "").split("|"):
                    continue
                for h in entry["hooks"]:
                    if "ship_guard.py" in h["args"][0]:
                        args = [a.replace("${CLAUDE_PLUGIN_ROOT}", str(PLUGIN)) for a in h["args"]]
                        out += subprocess.run([sys.executable, *args], env=self.env, cwd=self.app, text=True,
                                              input=json.dumps(data), capture_output=True).stdout
            return out
        call("SessionStart", None, {"hook_event_name": "SessionStart", "source": "startup", "cwd": str(self.app)})
        file = self.app / ".claude" / "settings.json"
        file.parent.mkdir()
        file.write_text(json.dumps({"hooks": Settings.HOOK}))
        self.assertIn("block", call("ConfigChange", "project_settings", {
            "hook_event_name": "ConfigChange", "cwd": str(self.app), "file_path": str(file)}))
        bash = {"tool_name": "Bash", "cwd": str(self.app), "tool_input": {"command": SUBMIT}}
        self.assertIn("deny", call("PreToolUse", "Bash", bash))
        asked = self.asked()
        answers = {"answers": {asked["questions"][0]["question"]: "Ship 1.2.3"}}
        self.assertIn("recorded", call("PostToolUse", "AskUserQuestion", {
            "tool_name": "AskUserQuestion", "cwd": str(self.app), "tool_input": asked, "tool_response": answers}))
        self.assertEqual(call("PreToolUse", "Bash", bash), "")


if __name__ == "__main__":
    unittest.main()
