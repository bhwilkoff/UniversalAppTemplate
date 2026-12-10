# Z3: what $0 buys on Zoom

Measured December 10, 2026 on Ben's own Zoom account (benwilkoff@gmail.com),
from the account's Plan Management and Settings pages. The documented
claims come from `Z2-zoom-platform.md`, which cites its sources.

## The account

- Plan: **Zoom Workplace Basic** (zoom.us/billing, "Current Plan"). The
  upgrade offer reads "Unlimited meetings, 30 hours each", which confirms
  Basic meetings are limited (documented: 40 minutes, set by the host's plan).
  Measured December 10, 2026: after a free meeting ends at 40 minutes, the
  same host can't start another for about 10 minutes ("Your free meeting
  just ended. Please wait 4 minute(s) before starting a new meeting", six
  minutes after it ended). A session that reconnects at 40 minutes needs a
  second free host or a wait.

## Settings, as the account shows them (measured)

| Setting | On a Basic account | What it means for us |
|---|---|---|
| Breakout room - Meetings | present, on | Zoom's own rooms exist on free. The Apps SDK's breakout calls can drive them (host only) |
| Assign participants to breakout rooms when scheduling | present | Rooms can be planned before the call |
| Broadcast message to participants (breakouts) | present | A message into every room |
| Co-host | **absent** (no switch among the 87 on the Meeting tab) | Only the host can do host-only app calls; a second leader can't help |
| Polling / quizzes | **absent** | Zoom's own polls are paid; our own questions don't need them |
| Meeting reactions | on | Reaction events available |
| Show raised hand in toolbar | off by default | Raise hand exists |
| Whiteboard (Classic), Annotation | on | Zoom's own board exists alongside ours |
| Immersive View | on | The Layers / immersive scenes are possible |
| Automated captions, Meeting transcript | on | Live captions on free; whether an app can read them is Z4's question |
| Zoom Apps Quick Launch Button | on | Zoom Apps are on for this account |
| Share realtime meeting content with apps | on | The setting RTMS needs is present (RTMS itself needs Developer Pack credits, per Z2) |
| Recording | **Record to computer files** only; no cloud recording switch | No cloud recording, so the API can't fetch recordings or transcripts on free |

## What a free leader can and cannot run

- **Can:** a Zoom App in the meeting, Zoom's own breakout rooms driven from
  the app (as host), reactions, immersive scenes, captions on screen, local
  recording.
- **Cannot:** a meeting past 40 minutes, a co-host, Zoom polls, cloud
  recording, or transcripts and attendance reports through the API.
- **So a 60-minute Human Shaped session on free Zoom** would need two
  meetings (reconnect at 40 minutes), or a leader whose school pays for Zoom.
  Most universities do, Minerva included. The session can't depend on any
  paid feature, but it can use one when the host's plan has it.

## Developer side (measured)

- marketplace.zoom.us/user/build opens for this Basic account, showing
  "Created apps" and a create (+) button, behind a "Zoom's Marketplace Terms
  of Use" dialog that must be agreed to first. No fee or plan prompt
  appeared. So a Basic account can reach app creation. Whether a draft app
  runs in a Basic host's meeting is measured in Z8.
