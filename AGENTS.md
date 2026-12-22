# [APP NAME]: Agent Project Context

Read `docs/AGENT-RULES.md` before you change anything: it is the method every app from this template shares. Claude Code and Gemini CLI load it with this file; other agents must open it. This file holds only what is true of this app.

**A fresh copy** (`[APP NAME]` above, SCRATCHPAD.md says NOT STARTED):
walk the owner through `docs/path/setup.md`, then stage 00. The owner
writes why the app exists and who it is for; ask and record their
words, never fill them in yourself. Start on the web, live at its own
address; other platforms wait for stages 02 and 03.

## Why we build

Every feature in this app is built in service of human learning and
growth, not to replace thinking, but to deepen it. At each decision
point, ask: does this design invite the user to engage more fully,
think more critically, or connect more meaningfully? If a feature
makes a person more passive, reconsider it. If it opens a door to
curiosity or collaboration, prioritize it. The goal is never a slick
product. It is a tool that makes someone more human.

This template builds **human-shaped software**: it takes the mechanical
work off people's hands and leaves them the learning. Learning is the
frame three ways: the people who use the app, the owner as builder
(deciding, judging and using stay theirs), and the owner as student of
the method. The human-facing version is `docs/path/00-why-we-build.md`.

## What this app does

<!-- FILL IN: One paragraph on what your app does and who it's for -->

## Platforms

Every app starts as a **web app**, and can grow to **iOS/iPadOS**,
**macOS**, **Apple TV (tvOS)**, and **Android**: five core platforms, one
feature set. Optional: **Windows** (`windows/`), **smart-TV web** (webOS,
Tizen, and Cast, via `tv.js` and `tv.css`), **Android TV and Fire TV** (the
same Android app), and **Roku**.

The owner decides the platform set when a second platform comes up (stage
02 or 03); record it in DECISIONS.md. tvOS earns its place when the content
is lean-back (video, music, ambient, photos); macOS when the app wants a
desktop-class or document surface, and it is the cheapest port, because it
shares the whole Apple Core.

Read the page before touching that platform:

- `docs/platforms/web.md`, `docs/platforms/apple.md`,
  `docs/platforms/android.md`.
- `docs/platforms/windows.md`, then `docs/windows/WINDOWS-PLAYBOOK.md`.
- `docs/platforms/tv.md`, then `docs/TV-PLATFORMS.md`. Apple TV is in
  `apple.md` and `docs/TVOS-PLAYBOOK.md`.
- `docs/platforms/google-meet.md`, `docs/platforms/zoom.md` (then
  `docs/store/`), and `docs/platforms/in-room.md` for a presentation in a
  room.
- `docs/MEDIA-PLAYBACK.md` for an app that streams.

## This app's facts

- **Look:** `design-tokens.json`, then `node tools/design_tokens.mjs`
  writes every platform's tokens. `node tools/test_design_tokens.mjs`
  fails on drift or low contrast. Look at every platform, light and dark.
- **Version:** `AppVersion.xcconfig` (`tools/test_version_contract.py`).
- **Devices:** `docs/AUTONOMOUS-FLEET-TESTING.md`; launch door names come
  from `tools/app_config.py`.
- **Shipping:** `docs/CLOUD-SUBMISSION.md` builds in the cloud, and
  `docs/APPLE-SUBMISSION-CLI.md` submits. Never ask the owner to press
  Submit.

## Rules true only here

<!-- The owner's rules for this app, dated, in their own words. Each names
     its check, or says "no check yet". -->

- **This file stays under 8,000 bytes** and repeats nothing from
  `docs/AGENT-RULES.md`. A platform's rule goes in its `docs/platforms/`
  page. *Check: `tools/test_agent_rules.py`.*

## Current state

`SCRATCHPAD.md`: active milestone and open questions. `DECISIONS.md`:
architecture decisions. `PARITY.md`: what exists on which platform.

This file is for the agent. Humans start at `docs/path/` (the stages) and
`COURSE.md` (the course on them).
