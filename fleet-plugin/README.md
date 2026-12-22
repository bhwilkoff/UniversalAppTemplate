# Fleet

What has to happen the same way in every repository on a machine. Installed once, at user scope:

```
claude plugin install fleet@universal-app-skills
```

| Piece | What it does |
|---|---|
| Session brief (`SessionStart`) | Fetches, fast-forwards a clean checkout, and says who else is here, what is leased, and what is next. `/fleet:brief` runs it again |
| `fleet:builder`, `fleet:device`, `fleet:reviewer`, `fleet:designer`, `fleet:debugger`, `fleet:deep`, `fleet:logs` | Agents with a fixed model and effort |
| Model guard | Denies an agent launch that names no model, a fork from a costly session, one Fable too many, and a launch from inside a Fable agent |
| Device guard | Denies a command that addresses a bench device without a lease (`scripts/lease.py`), and any command that touches a device marked never |

Machine facts stay on the machine, in no repository:

- `~/.humanshaped/fleet/config.json`: `fleet_checkout` (a folder whose `tools/live.py` gives the brief its next work), `simulators: "never"`, `browser_sound: "muted"`, `limits: {"fable": 1, "opus": 3}`. Without the file, no machine rule applies and the brief shows the state file's current state.
- `~/.device-bench.json`: the bench, in the format of the template's `tools/bench.py`. Add `"never": true` to a personal device.

Guards can only deny or add context. A guard that crashes allows the call, logs one line to `~/.humanshaped/fleet/guard-errors.log`, and the next brief reports it.

## Not covered

Agents started by a workflow script or a skill with `context: fork` do not go through the Agent tool. A device addressed by name, or `adb` with no serial when one device is connected, carries no identifier to check. A simulator started from inside a script is not seen.

## Tests

```
cd fleet-plugin/tests && python3 -m unittest
```

`FLEET_CHECKOUT=<fleet repository>` also runs the brief against the real `tools/live.py`.
