# The Google Meet add-on (optional)

Read this before any Meet add-on work: building it, testing it in a call,
or putting it in the Google Workspace Marketplace. Meet and Zoom are the two
platforms of the **video-call family**: one web build, one shell per call
product (`DECISIONS.md`, Decision 056).

## Which skill

- `google-meet-addon` first: what Meet's frames can and cannot do, measured
  in real calls (side panel and main stage, activities, storage, sign-in,
  caching, scopes, review).
- `live-learning-sessions` for the session model (questions, rooms, breakouts,
  replay) that both platforms run.
- `zoom-apps` when the same app also runs in Zoom; `docs/platforms/zoom.md`.
- `review-demo-video`, `store-submission-playbook`, and
  `docs/store/GOOGLE-MEET-MARKETPLACE.md` for the listing.

## Shape

A Meet add-on is two web pages on your own origin that Meet frames: a **side
panel** (one per person, about 320 pixels wide) and a **main stage** (an
*activity* the whole call joins). Static hosting is enough. Both load
Google's SDK (`meet.addons.js`, version 1.2.0 was the only one in November
2026) and create their client at once. The Marketplace SDK holds a JSON
deployment (`addOnOrigins`, `supportsScreenSharing`, a dark-mode logo).

What Meet gives an add-on is small: the meeting code, activities, and
frame-to-frame messages. It gives no participant list, chat, recording, or
breakouts. Worked examples: a live-session platform (two frames, a shared
database, a relay) and a no-server add-on that seals votes as ciphertext over
a realtime broadcast channel (ACR Helper, `docs/MEET-ADDON.md` in that repo).

## What Meet refuses (measured, each in a real call)

- The two frames share no storage and no events, even on one origin;
  messages cross only through `notifyMainStage` and `notifySidePanel`, and
  reach only the same person's other frame.
- `requestStorageAccess` is refused; sign-in goes through a popup on your
  origin. Camera, microphone, display capture, autoplay, clipboard, and
  fullscreen are denied to the frame; a download starts nothing.
- Pages are cached up to ten minutes after a push, and a reopened panel keeps
  the old frame until the activity ends.
- Two browser tabs cannot prove any channel between panel and stage; only a
  real call does.
- Cross-site frames are closed to browser automation: use
  `tools/meet-addon-diag.sh` so each frame reports to your own Worker for one
  call.

Details and the rest are in the skill; this page does not repeat them.

## Build

One web build serves Meet, Zoom, and the open web. Gate platform-only code on
the page address (`in=meet`, `in=zoom`) or a class set from it, and keep
shared files additive: a Zoom change must never alter Meet's text or
behavior, and the reverse (Decision 056). Swap whole sentences that name a
platform through one table, never the single word: "meet" is also ordinary
English.

## Test

Real calls with real separate people: a leader profile and a guest learner
profile signed in as different Google accounts, "Join here too" (never
"Switch here"), a phone through the room page. The harness, the meeting
recipe, and the manners (no audio, end the call, window-only captures) are in
`docs/DEVICE-HARNESSES.md` ("Video-call apps"). The agent is never the tester.

## Ship

Public Marketplace listing, Google OAuth verification, and review:
`docs/store/GOOGLE-MEET-MARKETPLACE.md`. The consent-screen and Cloud-project
setup is `docs/runbooks/google-oauth-setup.md`.

## Parity

A Meet column in `PARITY.md` (the video-call family table). The verbs are the
same as Zoom's: ask, answer, show results, rooms, call everyone back. The
idioms differ: Meet has a stage activity and no native breakouts (a pool of
Meet links stands in), Zoom has a sidebar panel, a Collaborate stage, and its
own breakouts. A cell that cannot exist on one platform is `n/a` with the
reason.
