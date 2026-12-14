# T2: Architecture diagram for Zoom's Technical Design

Draft by Claude, awaiting Ben's review; nothing filed.

Files to upload: `architecture.png` (the main diagram, 1640 by 860) and
`meeting-flow.png` (the flow of one meeting, 1640 by 440). The editable
sources are `architecture.svg` and `meeting-flow.svg` beside them. Zoom asks
for every service and component that touches Zoom, plus the databases,
servers, and third-party apps the app needs, with extra flow diagrams where
they help.

## What the main diagram shows

Zoom and the person. The Zoom client loads Human Shaped's pages in its app
frame. Through the Zoom Apps SDK (script from appssdk.zoom.us) the page reads
the meeting UUID, the person's role, their screen name, and the participant
list. Human Shaped holds no Zoom token, requests no OAuth scopes, never calls
Zoom's REST API, and never joins the meeting as a participant.

Ours, on Cloudflare and GitHub Pages:

| Service | What it does | What it keeps |
|---|---|---|
| Zoom Worker (`humanshaped-zoom`) | Fetches each page from humanshaped.org and adds the four headers Zoom requires. Serves pinned copies of libraries as static files. Runs a hand-off store (Workers KV) that passes a sign-in or Drive token from a person's browser to their Zoom app, once. | Pages: nothing. Hand-off: a token or session for one delivery, deleted after it is taken, and in any case gone in 10 minutes. |
| humanshaped.org (GitHub Pages) | The static pages and scripts. | Nothing about people. |
| Rooms Worker (`humanshaped-rooms`, Durable Objects) | One room per meeting, over a WebSocket that accepts only humanshaped.org and the Zoom Worker as origins. | Slide state, the current question and its answers, the board, and typed names, for as long as the room lasts. An open room is erased when its host ends it, or a day after anything in it last changed. |
| Small Workers (`humanshaped-video`, `humanshaped-ideas`) | The video Worker relays a video a member has shared from their own Google Drive, only if the hub knows it, because Drive refuses another site's player. The ideas Worker lists the interactive models a leader can give everyone. | Video: a copy in Cloudflare's cache for up to a day, which disappears when the owner stops sharing. Ideas: nothing about a person. |
| Supabase (Postgres, Auth, Edge Functions; United States) | Accounts, cohorts, and what members choose to share, with every table under row-level security. The Zoom app asks only whether a room code belongs to a cohort. | Cohort data for signed-in members. Deleting an account deletes it. Open rooms are not stored here. |

The person's own accounts and public media. The person's browser or app
frame, not Zoom and not our servers, calls these, and only when the feature is
used:

- Google sign-in and Google Drive, with the narrow `drive.file` permission, so
  a leader can open and save their own session files.
- GitHub sign-in and a cohort's repository and discussions, as that member.
- Internet Archive and YouTube, for audio and video a leader chooses to play.
- Ideas at Play hosts (ideasatplay.org, a sandboxed Python and R host, and
  repo.r-wasm.org) for interactive models run in a sandboxed frame.
- Google Fonts, and a learner's own published app on `*.github.io` that a
  leader may show in a sandboxed frame.

Not shown because it does not exist: calls to Zoom's REST API, a stored Zoom
token, access to chat, contacts, recordings, or transcripts. The separate
Google Meet add-on shares no runtime with the Zoom app.

## What crosses each boundary

| Boundary | What crosses | Direction |
|---|---|---|
| Zoom to the app frame | Meeting UUID, role, screen name, participant list (read inside the frame) | Zoom to the frame |
| App frame to Zoom Worker | Requests for pages and scripts (GET only) | Frame to Worker |
| App frame to rooms Worker | The room code, then session messages: answers, votes, board strokes, a typed name | Both ways |
| App frame to Supabase | Whether a room code is a cohort's; for a signed-in member, their cohort rows under their own session token | Both ways |
| Browser to Zoom Worker (hand-off) | A Drive token or a Zoom-only sign-in session, once, from humanshaped.org only | Browser to Worker, then Worker to the app frame once |
| Browser or frame to Google, GitHub, Internet Archive, YouTube, Ideas at Play | The person's own requests, with their own credentials where signed in | Direct, not through our servers |

Today only the room code leaves the Zoom frame toward our services. The
person's name stays on their device and in the room while it lasts, and the
role is used in the browser to decide which controls show, and is not kept.

## Meeting flow

`meeting-flow.png` shows six steps: the leader opens the app; a room is made
from the meeting UUID; guests come in by Zoom's own invitation; the session
runs; it ends; the room is erased.

## What Ben should check before uploading

- The privacy page's Zoom section still says the room code is made from the
  meeting number. `ADDON-DESIGN.md` ("In Zoom") and the current app make it
  from the meeting UUID. The diagram follows the code. Either the privacy
  page or this diagram should change so they agree; Zoom reads both.
- The checklist's reason for `humanshaped-video` says it keeps a video
  "playing in step". Its README says it relays Drive-hosted exchange videos
  and caches them for a day. The diagram follows the README. Please confirm
  which is right, and fix the Marketplace domain reason if it is the README.
- Zoom's Technical Design page may want the diagram as one image. If so,
  upload `architecture.png` and attach `meeting-flow.png` as the second.
