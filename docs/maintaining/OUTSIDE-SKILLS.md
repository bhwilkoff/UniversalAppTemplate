# Keeping other people's skills current

Three skills in `.claude/skills/` were written by other people:
`ui-ux-pro-max` from `nextlevelbuilder/ui-ux-pro-max-skill`, `frontend-design`
from `anthropics/claude-plugins-official`, and `killer-ui` from
`BigSiggis/Killer-UI`. (`app-store-screenshots` from
`ParthJadhav/app-store-screenshots` was a fourth until its author rebuilt it as a
web application; it is now installed from him, see below.) They are under permissive licenses (MIT
and Apache-2.0) and stay as plain files so a clone has
everything and a student can read what the agent will be told. Their authors
keep improving them, so the template watches the sources and asks a person to
review each change.

## The record

`.claude/skills/OUTSIDE-SKILLS.json` holds, for each source: the repository,
the branch, the license as that repository states it, the license file and its
blob, the commit the copies match, and for each skill its path in the source
and its own commit. The commits were found by comparing every file against the
source's history. A skill marked `modified_here` matches no commit exactly;
it lists the files that differ from the closest one. Today those are
`ui-ux-pro-max` (ten files, from a mixed vintage) and `killer-ui` (its SKILL.md).

## Sources that are installed, not copied

A source whose license is not open source is never copied. The 86 Apple
framework skills from `dpearson2699/swift-ios-skills` are under PolyForm
Perimeter 1.0.0, so on December 17, 2026 the owner decided: "Stop copying
them; install from the author's marketplace." Their record carries
`installed_from_author`, the two install commands, and the list of names once
copied. The checker skips such a source and refuses to `--update` it, so the
watch never opens a pull request for it. Claude Code gets the plugin from this
repository's `.claude/settings.json` (`extraKnownMarketplaces` and
`enabledPlugins`, after the person trusts the folder). By hand:

```
/plugin marketplace add dpearson2699/swift-ios-skills
/plugin install all-ios-skills@swift-ios-skills
```

Two of the removed copies, `authentication` and `shareplay-activities`, had
been amended here. The only additions were a one-line pointer to
`installed-app-oauth` and a section pointing to `shareplay-production-lessons`;
the lessons themselves already live in those two skills of the owner's own,
so nothing was lost. `ios-security` and `metrickit-diagnostics` were older
releases that the author has since renamed to `swift-security` and `metrickit`,
which the plugin carries.

`app-store-screenshots` followed on the same day (DECISIONS.md 063). The owner:
"Install it from its author instead." It is MIT, but the author rebuilt it as a
web application. His repository has no plugin marketplace file, so nothing is
registered in `.claude/settings.json`; the record carries his two install routes
(`npx skills add ParthJadhav/app-store-screenshots -a claude-code`, or a
`git clone` into `~/.claude/skills/`).

## The tool

`tools/outside_skills.py` uses only the standard library and git.

- `--check` fetches every source and reports how many commits it is ahead,
  and which skills changed, were added, or were removed upstream, and whether
  the license file changed. `--json FILE` writes the same as data.
- `--update SOURCE` writes changed and new skills into `.claude/skills/<name>/`,
  moves their recorded commits, and writes a pull request body with
  `--pr-body FILE`. A skill marked `modified_here` is listed and left alone.
  A skill removed upstream is listed and left in place. A name that collides
  with a skill the template already owns is flagged and skipped.
- It writes regular files only, under `.claude/skills/<name>/`, and refuses
  symlinks, paths that climb out, and odd names. Nothing fetched is ever run.
- `tools/test_outside_skills.py` proves all of this on a local fixture
  repository, with a negative control for each refusal.

Each copied skill folder holds its author's license text (`LICENSE` or
`LICENSE.txt`), and `tools/test_skill_licenses.py` compares it with the blob
recorded in `OUTSIDE-SKILLS.json`. When a license changes upstream, the test
stays red until the new text is read and copied in. A source with no license
file upstream has none to copy.

## The watch

`.github/workflows/outside-skills-watch.yml` runs weekly and on demand. It
opens or updates one pull request per source that has news, on the branch
`outside-skills/<source>`, with the changed skills, the upstream commit range
with links, and any license change. It never merges. A run with nothing new is
green and says so in its summary. A change to a skill modified here appears as
a warning, not a pull request.

## Reviewing a pull request

Read the diff as you would a stranger's code: skills are instructions an agent
will follow. Look at new commands, new downloads, and `allowed-tools`. Read the
license file if the body says it changed. For a new skill, add its row to the
catalog in `.claude/skills/README.md`. For a modified skill you decide to
bring up to date, merge by hand, then clear `modified_here` and set its
`commit` in the record. When the pull request merges, apps get the update
through the template sync, and the plugin builds pick it up from here.

The repository setting "Allow GitHub Actions to create and approve pull
requests" must be on for the watch to open pull requests.
