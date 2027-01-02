---
name: autonomous-fleet-testing
description: "Use when building or running automation that drives real devices and grades the app from the screen. Triggers: device bench, bench.json, runner or scenario, launch doors, suite passes but app is broken, flaky verdict, blind check, OCR threshold."
---

# Autonomous testing across a fleet of real devices

## What this covers

Build, extend or run automation that drives REAL devices (iOS, iPadOS, tvOS, macOS, Android, Google TV, Fire TV, Roku, web TV, Windows, web) and grades the app from the screen rather than its own logs. Invoke when setting up a device bench (bench.json, roles, app_config.py), writing a runner or scenario, adding launch doors, when a suite passes while the product is visibly broken, when a check might be blind, when a verdict is flaky, when a surface cannot be reached, or when calibrating OCR thresholds. Carries the doctrine, the bench roles, leave-as-found, and the verdict rules (determinism, instrument-fault taxonomy, skip is not pass, see it fail).

**Read the runbook before planning device work.** The method is
`docs/AUTONOMOUS-FLEET-TESTING.md` (section numbers below refer to it). The
per-platform commands and traps are `docs/DEVICE-HARNESSES.md`. Grep both,
`tools/*` docstrings, and memory before inventing anything: most device
problems here were solved once already.

## The doctrine

The app's claim is never evidence; the screen is. Drive the real app,
photograph the glass, OCR it, grade explicit assertions. The agent is
never the tester. Climb the ladder (doors, cloud CI simulator, real bench, person)
only as far as needed to see the bug.

## Before a run

- Bench: `python3 tools/bench.py check`. Every device has a role.
  `owner-personal-never-touch` is refused always; `owner-watches` needs
  `--owner-ok` AND the owner's say-so. Setup walkthrough: section 4.
- `tools/app_config.py`: identity, `APP_ANCHOR_RX` from words the UI
  really renders, calibrated `CLIP_X` / `MIN_OCR_LINES`.
- Reachability: `python3 tools/hook_coverage.py`. A surface nothing can
  drive reads as a pass (section 3).
- Entry point: `python3 tools/qa_suite.py [--devices a,b]`.
- A door must create the precondition, not just open the screen. A
  control that renders only in one backend state cannot be photographed
  until something produces that state, and the hook that does is often on
  the host side, not the screen's.
- Where the platform blocks scripting, seam the platform edge. A modal
  file panel cannot be driven, so in debug the function that returns the
  panel's answer accepts the harness's answer instead. Under a sandbox, a
  path the harness made up was never granted: resolve a bare filename
  inside the app's own container.

## During a run (sections 6 to 8)

- One lease for the whole run, one process (`devlease.hold()`; children
  inherit via `child_env()`). Leased elsewhere means SKIP, never a pass.
- Doors muted and time-bounded by default (`DOOR_DEFAULTS`). `--audible`
  only after asking.
- Every capture through `capture_fresh()`. Power state asked, never
  inferred from pixels. Readable-but-wrong-app is a failure.
- Android: debug build, quoted extras.
- Teardown is a step with an assertion; restore volume and local processes,
  and never put an Apple TV to sleep (`tools/dev_cleanup.sh`).

## Judging the result (section 9)

- Retries are for readiness (wake, foreground, one relaunch), never for a
  verdict. An intermittent runner is a runner defect.
- Suspect the instrument first; run the control that should flip the
  verdict. Check the taxonomy: probe visible to the system, assertion
  picks its own sample, no margin, bitrate as floor, state read too early,
  totals over unequal windows, stdout lost on kill, PASS over zero
  results.
- PASS, FAIL, SKIP are three numbers.
- A test is not a test until seen to fail against the buggy code. Plant
  controls (`TV_PLANT=1`, `--expect-captions no`).
- Grade the wire and the glass separately for networked features.
- Calibrate thresholds on a real capture; never copy one.
- Read the version back off the device after install (section 10).
- Assert the artifact, not the app's opinion of it. Where a feature
  writes a file, grade the file: `pdftotext` over a printed pack showed
  the answers on the host sheet ten times and on the team sheet zero
  times, which no assertion on the view could see (Tidbits Trivia,
  2026-09). Export and import run as a round trip through the real
  panels. A missing or wrong extraction tool is a FAIL: the first version
  searched compressed PDF bytes and cleared both files.
- An assertion that depends on scroll position is asserting the window
  size. Pin the window, or assert what cannot move: the file, the bytes,
  the wire.

## When stuck

- Surface cannot be automated: harness app hosting the real views, or an
  in-app self-audit (section 11).
- Same symptom after three fixes: stop, build the control experiment.
- Long campaign: keep an audit ledger (section 13). Make coverage state:
  record each surface's last-verified run and take never-run surfaces
  first, then the stalest, so every lap does new work. A probe whose
  verdict disagrees with its own evidence string drops a platform without
  a sound, because a SKIP is quiet.

- A video-call app: the call is the device. Host on the Mac, guest on a Windows PC, learner on an iPad, no audio, window-only captures, end the meeting and check the screen (section 15). The meeting result is evidence; the owner's own check of a real call is the last rung.

See also: `device-observation-harness` (which tool per platform),
`concurrent-agent-device-leases` (sharing the bench).
