# The Zoom app (optional)

Read this before any Zoom Apps work: building a web app that runs inside a
Zoom meeting, testing it on real devices, or taking it through the Zoom App
Marketplace. Meet and Zoom are the two platforms of the **video-call family**
(`DECISIONS.md`, Decision 056).

## Which skill

- `zoom-apps` first: the Apps SDK, the Worker that adds Zoom's headers, the
  allow list, Guest Mode, Collaborate, free Basic accounts, and what Zoom
  refused, each measured.
- `live-learning-sessions` for the session model both platforms run.
- `google-meet-addon` and `docs/platforms/google-meet.md` for the sibling.
- `store-submission-playbook` and `docs/store/ZOOM-MARKETPLACE.md` to ship.

## Shape

A Zoom App is a web page Zoom loads in its own embedded browser (the desktop
client; mobile in part; not the Web client), talking to the Apps SDK
(`@zoom/appssdk`, 0.16.x in December 2026). Use Zoom's words, not Meet's:
Zoom has a **right panel** (the Apps panel, the one place every client runs an
app), a **meeting tab** (Collaborate and the "main meeting window", desktop
only, host only), and **Share**. Never "main stage", "side panel", or
"activity" in Zoom's interface.

The Home URL response must carry four security headers (HSTS,
`X-Content-Type-Options`, Content-Security-Policy, Referrer-Policy) and static
hosting cannot set headers. A free Cloudflare Worker that fetches each page and
adds them (GET and HEAD only, stores nothing) is the pattern; it also drops
`X-Frame-Options`, sends `Cache-Control: no-store` for HTML, and serves pinned
libraries as static assets (`docs/store/ZOOM-MARKETPLACE.md`).

## What Zoom gives and refuses (measured)

- Gives: the meeting UUID and number, roles, display names, native breakout
  rooms the app can create and fill, Guest Mode for people who have not added
  the app, Collaborate, and `openUrl` to the person's own browser.
- Refuses: `navigator.clipboard`, new windows, downloads, framing any host off
  the Marketplace **Domain Allow List**; a Google sign-in window cannot open in
  the frame (hand off through the person's own browser with a short code).
- Free Basic: 40-minute meetings, no co-host, local recording only; an
  account of your own can own and develop an app.
- The room code comes from the meeting **UUID**, not the number; every role
  reads the same UUID.

## Build

One web build; Zoom-only wording and behavior gated on the page address
(`in=zoom`) and swapped by whole product sentences through one table, with a
test that no Zoom-reachable string names the other platform and a negative
control. Zoom changes in shared files are additive or gated (Decision 056).
Write every submission answer from the live privacy page, leading with what a
person keeps of their own data.

## Test

A real meeting on three devices: host on the Mac, a Windows guest over ssh, a
learner on the iPad (`tools/zoom-test/zoom-meeting.sh`,
`docs/DEVICE-HARNESSES.md`, "Video-call apps"). No audio; each meeting inside
the free limit; end it honestly; window-only captures. The Development app has
its own allow list, so a real Development meeting is the true test of
self-hosted libraries. The agent is never the tester.

## Ship

Request to Share first (a beta link outside your account), Production after:
`docs/store/ZOOM-MARKETPLACE.md` (evidence, Technical Design, allow list, EU
fields, gallery sizes). The Request to Share button submits at once, with no
confirmation: get the owner's yes before pressing it.

## Security and privacy evidence

SSDLC, a static scan (CodeQL), a dynamic scan (ZAP passive baseline), and three
of five policy artifacts, all from tool output and the real record. A
one-administrator project names its automation as the stand-in for a second
person (`zero-cost-hosted-backend`, weekly watch). Passkeys, not "two-factor".

## Parity

A Zoom column in `PARITY.md` beside Meet. Same verbs, native idioms
(`docs/platforms/google-meet.md`, Parity).
