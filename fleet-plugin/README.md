# Fleet

What has to happen the same way in every repository on a machine. Installed once, at user scope:

```
claude plugin install fleet@universal-app-skills
```

| Piece | What it does |
|---|---|
| Session brief (`SessionStart`) | Fetches, fast-forwards a clean checkout (new sessions only, and only with no other session in the folder), and says who else is here, what is leased, and what is next. `/fleet:brief` runs it again |
| `fleet:builder`, `fleet:device`, `fleet:reviewer`, `fleet:designer`, `fleet:debugger`, `fleet:deep`, `fleet:logs`, `fleet:test-judge` | Agents with a fixed model and effort |
| Model guard | Denies an agent launch that names no model, a fork from a costly session, one Fable too many, and a launch from inside a Fable agent |
| Device guard | Denies a command that addresses a bench device without a lease (`scripts/lease.py`), an `adb` that names no device, and any command that touches a device marked never. Where `mac_focus` is `"never"`, also applies `scripts/mac/focus_rules.py` |
| Commit guard | In a repository with `tools/testproof.py`, denies a commit whose new tests have no card or cannot fail (the template's `docs/TESTING.md`) |
| Ship guard, `/fleet:ship` | Denies a store submission or release until the owner has answered "Ship <version>" in the dialog `/fleet:ship` opens. One answer covers that version on every store. That includes `gh workflow run` of a workflow that submits or releases. Builds, TestFlight, Play's test tracks, `git`, and the rest of `gh` are never denied |

Machine facts stay on the machine, in no repository:

- `~/.humanshaped/fleet/config.json`: `fleet_checkout` (a folder whose `tools/live.py` gives the brief its next work), `simulators: "never"`, `browser_sound: "muted"`, `mac_focus: "never"`, `limits: {"fable": 1, "opus": 3}`. Without the file, no machine rule applies and the brief shows the state file's current state. A file that cannot be read counts as all three rules and the default limits.
- `~/.device-bench.json`: the bench, in the format of the template's `tools/bench.py`. Add `"never": true` to a device agents must not touch. A repository's `tools/bench.json` counts too; rows that share a name, an alias (`"aliases"`), or an identifier are one device with one lease.
- A personal phone that is also a test device gets `"use": "app-only"`: under a lease (`lease.py take <name> --task '<what for>'`) it can only be installed to, have this app opened (`"apps"`, or `APPLE_BUNDLE_ID`), be screenshotted, and have the app stopped. The repository's own `tools/apple_device.py` keeps to the same list, so a script cannot reboot it either; a repository whose copy predates that rule is refused until it is updated. Give the row `"role": "owner-watches"` as well, so older tools do not treat it as a test device.
- A command must name its device in full. A variable, an adb transport number, or an id that is not on the bench is refused; add a device's other ids to its row as `"identifiers"`.

A fast-forward that has started is never stopped. If it outlasts the brief, the brief says "Still updating" and gives the command that waits for it. It is not started at all when the files go through a filter (Git LFS) or a partial clone does not have them.

Session leases follow `scripts/mac/devlease.py`, the same file as the template's `tools/devlease.py`: one lock, and a sleeping Mac does not free a device.

**Kill switch:** `touch ~/.humanshaped/fleet/guards-off` in your own terminal turns every guard off; remove the file to turn them on again. Agents are refused when they try to create it.

Guards can only deny or add context. A guard that crashes allows the call, logs one line to `~/.humanshaped/fleet/guard-errors.log`, and the next brief reports it.

## The ship record

`/fleet:ship` asks one multiple-choice question that names the version. The answer is written to `~/.humanshaped/fleet/ship/` only when the main session asked it, not a `claude -p` run, the dialog did not time out, the wording was the guard's own, and the answer was exactly "Ship <version>".

This prevents accidents. It is not proof that the owner answered: an agent that sets out to fake it can.

- **Workflows are read by name and inputs:** `appstore-build*.yml`, `appstore-submit.yml`, `play-release.yml`, and `windows-store.yml`, with the defaults in the repository's own copy. One with another name, or started another way (`gh api`, a tag, `--json`), is not seen.
- **Hooks do not change mid-session.** If a settings file's `hooks` or `disableAllHooks` changes, the session keeps its current settings and the whole file takes effect in the next one. Claude Code shows no message when this happens. Other settings changes load as usual.

## Not covered

These are guard rails, not a sandbox. Agents started by a workflow script or a skill with `context: fork` do not go through the Agent tool. What a script does inside (a simulator it starts, a device it defaults to) is not seen, and an agent that sets out to get around a guard can.

## Tests

```
cd fleet-plugin/tests && python3 -m unittest
```

`FLEET_CHECKOUT=<fleet repository>` also runs the brief against the real `tools/live.py`.
