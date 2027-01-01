"""The record of who looked at what, and the audit check, fed the hooks' own input."""
import json
import subprocess
import sys
import time

from helpers import PLUGIN, Case, decision

sys.path.insert(0, str(PLUGIN / "scripts"))
import screens  # noqa: E402

DESIGN = "mobile-first-density-design"
HEAD = "| Screen | Picture | Verdict |\n| --- | --- | --- |\n"


class Screens(Case):
    def setUp(self):
        super().setUp()
        self.repo = self.tmp / "repo"
        (self.repo / ".git").mkdir(parents=True)
        (self.repo / ".git" / "HEAD").write_text("ref: refs/heads/feature/box\n")
        (self.repo / ".git" / "config").write_text('[remote "origin"]\n\turl = https://github.com/o/r.git\n')
        self.env["CLAUDE_CONFIG_DIR"] = str(self.tmp / "claude")
        self.main = self.tmp / "projects" / "s1.jsonl"

    def hook(self, event, tool=None, **data):
        """Runs what table.json runs for this event, so a missing entry fails."""
        out = ""
        for group in json.loads((PLUGIN / "hooks" / "table.json").read_text())["hooks"][event]:
            if tool and tool not in group.get("matcher", "").split("|"):
                continue
            for h in group["hooks"]:
                rule = (h.get("if") or "").rstrip(")").rsplit("*", 1)[-1]
                if h["args"][0].endswith("/screens.py") and (not rule or data["tool_input"]["file_path"].endswith(rule)):
                    out += self.script("screens.py", {"session_id": "s1", "cwd": str(self.repo), "hook_event_name": event,
                                                      "tool_name": tool, "transcript_path": str(self.main), **data}, *h["args"][1:])
        return out

    def rows(self, name):
        path = self.state / "screens" / f"{name}.jsonl"
        return [json.loads(line) for line in path.read_text().splitlines()] if path.exists() else []

    def loaded(self, agent, *skills):
        folder = self.state / "skills" / "s1"
        folder.mkdir(parents=True, exist_ok=True)
        (folder / f"{agent or 'main'}.json").write_text(json.dumps({"loaded": dict.fromkeys(skills, 1)}))

    def open(self, name, agent="a1"):
        picture = self.tmp / name
        picture.write_bytes(b"x")
        self.hook("PostToolUse", "Read", tool_input={"file_path": str(picture)}, agent_id=agent, agent_type="fleet:designer")

    def brief(self, text, agent="a1", title="Look"):
        folder = self.main.with_suffix("") / "subagents"
        folder.mkdir(parents=True, exist_ok=True)
        (folder / f"agent-{agent}.meta.json").write_text(json.dumps({"description": title}))
        (folder / f"agent-{agent}.jsonl").write_text(json.dumps({"type": "attachment"}) + "\n" + json.dumps(
            {"type": "user", "message": {"content": text}}) + "\n")

    def hand(self, text, agent="a1"):
        return decision(self.hook("PreToolUse", "SubagentHandback", tool_input={"message": text}, agent_id=agent))[0]

    def ends(self, text, agent="a1"):
        out = self.hook("SubagentStop", last_assistant_message=text, agent_id=agent,
                        agent_transcript_path=str(self.main.with_suffix("") / "subagents" / f"agent-{agent}.jsonl"))
        return json.loads(out) if out.strip() else {}

    def stop(self, text, tasks=()):
        out = self.hook("Stop", last_assistant_message=text, background_tasks=list(tasks))
        return json.loads(out) if out.strip() else {}

    # MEASURES (function): running the guard by hand does not report a broken guard in the next brief
    # IF RED (1): fix; the brief would report an error that happened to no session
    # SEEN RED: fleet-plugin/scripts/screens.py: `    mode = MODES.get(sys.argv[1] if len(sys.argv) > 1 else "")` -> `    mode = MODES[sys.argv[1]]`
    def test_a_run_by_hand_with_no_moment_is_not_a_crash(self):
        self.assertEqual(self.script("screens.py", {"hook_event_name": "Stop", "session_id": "s1"}), "")
        self.assertEqual(self.errors(), "")

    # MEASURES (function): opening a picture is recorded with who opened it, their skills, and when it was made; a text file is not
    # IF RED (3): stop the release; no look would ever count, and no screen could merge
    # SEEN RED: fleet-plugin/scripts/screens.py: `    if not os.path.isfile(path):` -> `    if True:`
    def test_an_opened_picture_is_recorded(self):
        self.loaded("a1", DESIGN)
        self.brief("Grade the screens of O/r#7 at abc12345, not https://github.com/o/x/pull/8.")
        self.open("home.png")
        self.open("notes.txt")
        self.assertEqual(len(self.rows("opened")), 1)
        row, = self.rows("opened")
        self.assertEqual((row["session"], row["agent"], row["skills"]), ("s1", "a1", [DESIGN]))
        self.assertEqual(row["about"], ["o/r#7", "o/x#8"])
        self.assertTrue(row["path"].endswith("/home.png") and abs(row["made"] - time.time()) < 60, row)

    # MEASURES (function): a change to a source file is recorded with its repository, branch, writer, and the skills loaded, in a worktree too
    # IF RED (3): stop the release; the builder could not be told from the reader
    # SEEN RED: fleet-plugin/scripts/skill_guard.py: `        changed.append((root, rel))` -> `        pass`
    def test_a_change_is_recorded_with_its_writer(self):
        self.loaded("b1", DESIGN)
        tree = self.tmp / "tree"
        (tree).mkdir()
        gitdir = self.repo / ".git" / "worktrees" / "tree"
        gitdir.mkdir(parents=True)
        (gitdir / "HEAD").write_text("ref: refs/heads/other\n")
        (tree / ".git").write_text(f"gitdir: {gitdir}\n")
        for root, branch in ((self.repo, "feature/box"), (tree, "other")):
            self.script("skill_guard.py", {"session_id": "s1", "agent_id": "b1", "cwd": str(root), "tool_name": "Edit",
                                           "tool_input": {"file_path": str(root / "js/read.js"), "new_string": "x"}}, "--write")
            self.assertTrue(self.rows("wrote"))
            row = self.rows("wrote")[-1]
            self.assertEqual((row["repo"], row["branch"], row["agent"], row["path"], row["skills"]),
                             ("o/r", branch, "b1", "js/read.js", [DESIGN]))

    # MEASURES (function): a script that only names a screen's file, as one that writes docs/SCREENS.md does, is not taken for its writer, and one that
    # writes it is, however it is written; when that cannot be told, every file it names counts
    # IF RED (3): stop the release; a reviewer who wrote the record would lose their looks, or a builder could pass as one
    # SEEN RED: fleet-plugin/scripts/skill_guard.py: `out += LIT.findall(b) if sure is None else sure` -> `out += LIT.findall(b)`
    # SEEN RED: fleet-plugin/scripts/skill_guard.py: `out += LIT.findall(b) if sure is None else sure` -> `out += sure or []`
    # SEEN RED: fleet-plugin/scripts/skill_guard.py: `    if not out or None in out or any(` -> `    if any(`
    def test_a_file_that_is_only_named_is_not_written(self):
        self.loaded("b1", DESIGN, "web-platform-patterns")
        record = "p = 'docs/SCREENS.md'\nrows = [('Sing', 'js/read.js')]\nopen(p, 'w').write(str(rows))"
        for script, writes in (
                (record, False), ("from pathlib import Path\nf = 'js/read.js'\nPath('docs/SCREENS.md').write_text('Files: ' + f)", False),
                (record + "\nfor q in ('js/read.js', 'js/b.js'):\n    open(q, mode='a').write('x')", True),
                ("import pathlib\n(pathlib.Path('js') / 'read.js').write_text('x')", True),
                (record + "\ndef put(f):\n    open(f, 'w').write('x')\nput('js/read.js')", True),
                (record + "\nimport shutil\nshutil.copy('/tmp/x.js', 'js/read.js')", True),
                (record + "\nimport os\nos.replace('/tmp/x.js', 'js/read.js')", True),
                (record + "\nw = open\nw('js/read.js', 'w')", True),
                ("const fs = require('fs'); fs.writeFileSync('js/read.js', 'x')", True)):
            (self.state / "screens" / "wrote.jsonl").unlink(missing_ok=True)
            self.script("skill_guard.py", {"session_id": "s1", "agent_id": "b1", "cwd": str(self.repo), "tool_name": "Bash",
                                           "tool_input": {"command": f"python3 - <<'E'\n{script}\nE"}}, "--write")
            self.assertEqual("js/read.js" in [r["path"] for r in self.rows("wrote")], writes, script)

    # MEASURES (function): a checkout whose remote uses an SSH alias, or no remote, is still known as its repository
    # IF RED (3): stop the release; its builder would be a stranger, and their own look would count
    # SEEN RED: fleet-plugin/scripts/screens.py: `\S*[:/]([^/:\s]+/[^/\s]+?)` -> `\S*github\.com[:/]([^/:\s]+/[^/\s]+?)`
    def test_an_ssh_alias_is_the_same_repository(self):
        for url in ("git@work-github:o/r.git", "ssh://git@github.com/o/r", "https://github.com/o/r.git/"):
            (self.repo / ".git" / "config").write_text(f'[remote "origin"]\n\turl = {url}\n\tfetch = x\n')
            self.assertEqual(screens.checkout(self.repo)[0], "o/r", url)
        self.assertTrue(screens.same_repo("r", "o/R") and not screens.same_repo("o/other", "o/r"))

    # MEASURES (function): work that only mentions screens or a review is not taken for an audit
    # IF RED (2): fix before release; a builder or a reviewer would be sent back for a table nobody asked for
    # SEEN RED: fleet-plugin/scripts/screens.py: `(?:designs?|screens?|surfaces?|ui|interface)\b" + END)]` -> `(?:designs?|screens?|surfaces?|ui|interface)\b")]`
    def test_a_mention_of_screens_is_not_an_audit(self):
        for text in ("Build the quiz and review screens", "Review the Home screen change in PR 12 against the policy",
                     "Please review the UI strings for US spelling", "Fix the bug, then review screen reader labels",
                     "Review the diff against the design", "Build the design review page."):
            self.assertFalse(screens.asks(text), text)

    # MEASURES (function): a request for a design audit is heard, and a question about one, a rule for one, or other work is not
    # IF RED (2): fix before release; audits would go unchecked, or ordinary answers would be sent back
    # SEEN RED: fleet-plugin/scripts/screens.py: `not ABOUT.search(s) and any(` -> `any(`
    def test_what_asks_for_an_audit(self):
        for text in ("Do a full design audit of the app.", "Please review every screen.", "Design audit: web and iPhone",
                     "Audit the design of every tab, then fix it.", "I want a UI review of Home.",
                     "Grade the screens of o/r#7 at abc12345", "You need to audit every surface for design issues.",
                     "Since the sidebar is still not right for a small window, I'd like you to do a sidebar design audit.",
                     "Fix the header. Then run another visual design review."):
            self.assertTrue(screens.asks(text), text)
        for text in ("Why did this box make it through the full design audit?", "Review the design doc for the queue.",
                     "You had instructions about design passes and design reviews.", "Review this diff against the policy.",
                     "Build the guard: \"do a design audit\" must be caught.", "Design the settings screen.",
                     "A design audit cannot be reported as done without a table.", "Audit the catalog's rights.",
                     "Fix the button. It looks wrong on the phone."):
            self.assertFalse(screens.asks(text), text)

    # MEASURES (feature): an agent asked for a design audit cannot hand back a summary, or a picture it never opened; a full table goes through
    # IF RED (3): stop the release; an audit nobody graded would be reported as done again
    # SEEN RED: fleet-plugin/scripts/screens.py: `                wrong.append(f"{screen}: nobody opened {picture}")` -> `                pass`
    def test_an_audit_is_not_handed_back_ungraded(self):
        self.brief("Do a design audit of the app.")
        self.loaded("a1", DESIGN)
        self.assertIn("there is no table of screens", self.hand("I audited 30 screens. All good.") or "")
        self.assertIn("Home: nobody opened home.png", self.hand(HEAD + "| Home | home.png | Pass |") or "")
        self.brief("Do a design audit of the app.", agent="a2")
        self.loaded("a2", DESIGN)
        self.open("home.png", agent="a2")
        self.assertIsNone(self.hand(HEAD + "| Home | home.png | Pass |\n| Queue | not seen | no picture |", agent="a2"))
        self.assertEqual(self.rows("tables")[0]["unseen"], ["Queue"])
        self.assertEqual(self.ends("", agent="a2"), {})

    # MEASURES (function): a picture opened with no design skill, one picture for two screens, and a row with no verdict are named
    # IF RED (2): fix before release; a contact sheet, or a reader with no skill, would pass as an audit
    # SEEN RED: fleet-plugin/scripts/screens.py: `elif not any(design & set(r["skills"]) for r in seen):` -> `elif False:`
    def test_what_is_wrong_with_a_table_is_named(self):
        self.brief("", title="Design review of the web app")
        self.open("home.png")
        self.assertIn("home.png was opened with no design skill loaded",
                      self.ends(HEAD + "| Home | home.png | Pass |").get("reason", ""))
        self.loaded("a1", DESIGN)
        self.open("home.png")
        said = self.ends(HEAD + "| Home | home.png | Pass |\n| Queue | home.png | Pass |\n| Play | home.png | Nice |").get("reason", "")
        self.assertIn("Queue: home.png is already the picture of Home", said)
        self.assertIn("Play: the verdict is not Pass, Finding, or Later", said)

    # MEASURES (function): an agent is sent back twice at most, other agents never, and one that says it is no audit goes through
    # IF RED (2): fix before release; an agent could be held for good, or work that is no audit would be
    # SEEN RED: fleet-plugin/scripts/screens.py: `ASKS = 2 ` -> `ASKS = 9 `
    def test_an_agent_is_not_held_for_good(self):
        self.brief("Do a design audit of the app.")
        self.assertTrue(self.hand("Done.") and self.hand("Done."))
        third = json.loads(self.hook("PreToolUse", "SubagentHandback", tool_input={"message": "Done."}, agent_id="a1"))
        self.assertEqual(list(third), ["systemMessage"])
        self.assertIn("did not show one: there is no table of screens", third["systemMessage"])
        self.brief("Do a design audit of the app.", agent="a2")
        self.assertIsNone(self.hand("Not a design audit: the app does not build, so there are no pictures.", agent="a2"))
        self.brief("Build the queue from the plan.", agent="a3")
        self.assertIsNone(self.hand("Built.", agent="a3"))
        self.assertEqual(self.ends("Built.", agent="a3"), {})

    # MEASURES (feature): the person who asked is shown the count from the record: screens graded, findings, and the ones not seen
    # IF RED (3): stop the release; they would have only the answer's word for it
    # SEEN RED: fleet-plugin/scripts/screens.py: `f" Not seen: {names(record['unseen'], 20)}."` -> `""`
    def test_the_person_is_shown_what_was_graded(self):
        subprocess.run(["git", "init", "-q", str(self.repo)], env=self.env, check=True)
        for name in ("css/app.css", "tests/page.html"):
            (self.repo / name).parent.mkdir()
            (self.repo / name).write_text("x")
        subprocess.run(["git", "-C", str(self.repo), "add", "."], env=self.env, check=True)
        subprocess.run(["git", "-C", str(self.repo), "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "x"], env=self.env, check=True)
        told = decision(self.hook("UserPromptSubmit", prompt="Do a full design audit of the app."))[1]
        self.assertIn("| Screen | Files | Picture | Verdict |", told or "")
        self.brief("Audit every screen.")
        self.loaded("a1", DESIGN)
        self.open("home.png")
        self.assertIsNone(self.hand(HEAD + "| Home | home.png | Finding: the box has no style |\n| Queue | not seen | no picture |"))
        self.assertEqual(self.stop("The design audit is done."), {"systemMessage":
                         "Design audit: 1 screen graded from pictures that were opened, 1 finding. Not seen: Queue. "
                         "By their names, 1 files here draw screens."})
        self.assertEqual(self.stop("The design audit is done."), {})

    # MEASURES (feature): a session asked for an audit that reports one with no graded screens is sent back, and then the person is told
    # IF RED (3): stop the release; "full design audit" would again mean nobody looked
    # SEEN RED: fleet-plugin/scripts/screens.py: `    if working or (not record and not SPEAKS.search(text)):` -> `    if working or not record:`
    def test_a_session_cannot_call_it_done(self):
        self.hook("UserPromptSubmit", prompt="Do a full design audit of the app.")
        self.assertEqual(self.stop("The design audit is running.", tasks=[{"type": "subagent", "id": "x"}]), {})
        self.assertEqual(self.stop("Fixed the crash."), {})
        for _ in range(2):
            self.assertEqual(self.stop("The design audit is done. All 30 screens pass.").get("decision"), "block")
        self.assertIn("No design audit is shown here", self.stop("The design audit is done.").get("systemMessage", ""))
        self.assertEqual(self.stop("The design audit is done."), {})

    # MEASURES (function): with the owner's guards-off file in place nothing is asked, held, or shown
    # IF RED (2): fix before release; the owner's one switch would leave this on
    # SEEN RED: fleet-plugin/scripts/screens.py: `    if not common.guards_off():` -> `    if True:`
    def test_guards_off(self):
        self.brief("Do a design audit of the app.")
        self.hook("UserPromptSubmit", prompt="Do a design audit.")
        (self.state / "guards-off").touch()
        self.assertIsNone(self.hand("Done."))
        self.assertEqual(self.stop("The design audit is done."), {})


class Newest(Case):
    # MEASURES (feature): a newer grading of the same picture replaces the older one whatever each called the screen,
    # and an older screen the newer grading did not look at still counts
    # IF RED (2): hold the merge; a pull request graded twice could never merge, or a screen's grade would vanish
    # SEEN RED: fleet-plugin/scripts/screens.py: `latest.setdefault(screen, [] if renamed else found)` -> `latest.setdefault(screen, found)`
    def test_a_newer_grading_of_a_picture_replaces_it_under_any_name(self):
        row = lambda screen, picture: {"screen": screen, "files": ["a.css"], "pictures": [picture], "verdict": "pass", "note": ""}
        old = [row("view dms", "dms.png"), row("Sign in", "signin.png")]
        new = [row("Messages", "dms.png")]
        found = screens.rows_about("a.css", [("aaaaaaa", old), ("bbbbbbb", new)])
        self.assertEqual(sorted(r["screen"] for _, r in found), ["Messages", "Sign in"])
        two = [row("Sing, home", "read.png"), row("Sing, join", "read.png")]
        found = screens.rows_about("a.css", [("aaaaaaa", two), ("bbbbbbb", two[:1])])
        self.assertEqual(sorted(r["screen"] for _, r in found), ["Sing, home", "Sing, join"])


if __name__ == "__main__":
    import unittest
    unittest.main()
