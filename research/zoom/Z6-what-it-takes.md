# Z6: what it would take to run Human Shaped Sessions in Zoom

December 10, 2026. Built on `ZOOM-PARITY.md` (66 rows: 46 same, 20 partial,
0 not possible), `Z2-zoom-platform.md` (documented), `Z3-free-basic-audit.md`
(measured on a free account), and tick 9, where our page ran in a real Zoom
meeting and read the meeting, the host role, and the people.

## The one decision underneath everything

In Meet, the add-on has two frames: a narrow side panel for each person, and
a main stage everyone sees. **A Zoom App has one frame per person**, in the
side panel. It can pop out into its own window, and it can be widened into
three shared forms:

- **Collaborate mode**: everyone's copy of the app joins one session, so each
  person sees the same app in their own panel.
- **Share app**: the app's view goes out to everyone as a screen share.
- **Immersive mode**: the host's app becomes the meeting canvas, with people's
  video drawn into it.

**We already have a page that puts the stage and the panel in one frame:**
`/room/`, built for Meet's phone apps, which have no add-ons (memory
`phones-room-page`). In Zoom, each person's app is that page: the stage on
top, their panel below, in their own Zoom panel (or popped out wider).
Collaborate mode is how everyone's copy opens together. The stage stays in
step the way it already does on phones, through our own realtime. So the
port isn't a second panel. It's the room page with a Zoom seam under it.
That's rule "one panel everywhere" applied to a new place.

## The seam

What the panel asks of the platform, all of it today in about nine Meet SDK
calls:

| Need | Meet today | Zoom |
|---|---|---|
| Start in the call | `createAddonSession`, side panel client | `zoomSdk.config` (measured, tick 9) |
| Which call | `getMeetingInfo` | `getMeetingContext`, `getMeetingUUID` (measured) |
| Who I am and my role | Ours + Google sign-in | `getUserContext`: `role`, `screenName`, `participantUUID` (measured); then our own sign-in to tie it to a member |
| Who is here | REST attendance afterward | `getMeetingParticipants` live (measured), `onParticipantChange` |
| Bring everyone in | `startActivity` (joiners get it without installing) | `startCollaborate` + `sendAppInvitationToAllParticipants` (each learner adds the app or joins as a Guest Mode guest) |
| Panel to stage message | `frameToFrameMessage` | none needed: one frame (stage and panel on one page) |
| Breakout rooms | REST `spaces` (separate calls) | Zoom's own rooms from the app (host only) |

One new file, `assets/platform.js`, picks Meet or Zoom and offers the same
small set of calls. The Meet half wraps what `addon.js` does now, with no
change in behavior. The Zoom half is new. Nothing else in the panel learns
which platform it's on, except where Zoom offers something Meet doesn't
(section 9 of the matrix), and then it asks `platform.can('breakouts')`.

## Hosting and sign-in

- **Hosting is done and free.** The Worker `humanshaped-zoom` serves the site
  with Zoom's four required headers (verified with `curl -I` and by Zoom
  loading the page). The allow list in the app must list every domain the
  stage frames: our own, Ideas at Play, YouTube, archive.org, and each
  learner app's host (GitHub Pages covers most of them under `github.io`).
- **Sign-in:** Zoom tells us the person's Zoom identity, not their
  humanshaped.org account. The bridge we built for "any Google account in
  Meet" fits as it is: a one-time code ties the Zoom participant to a member
  (memory `any-google-account-merge`). Guests by link work the same way
  (memory `call-link-is-membership`): a cohort's call is a Zoom meeting ID,
  and being in it is membership.
- **No Zoom OAuth token is needed** for anything in the first three steps,
  so the client secret stays in Zoom. It goes into the Keychain only when a
  step needs the REST API.

## The build order, smallest proof first

Each step ends with a real two-person meeting (leader on the desktop client,
a learner on a second account), never with tests alone.

1. **Two people, one session** (about 2 ticks). Add `platform.js`; load the
   room page in the Zoom App; the leader and a learner see the same slide
   and the leader moves it. This also measures the browser Web App and
   Guest Mode for the learner.
2. **Bring everyone in** (1 to 2 ticks). Collaborate mode and the invitation
   to all; what a learner sees before and after adding the app; the rule for
   what a learner without the app sees (a screen share of the stage).
3. **Asking and the board** (1 tick). Questions, dots, marks, sorting, and
   the board are our own code; check each in the Zoom panel's size and
   popped out.
4. **Breakouts with Zoom's own rooms** (2 to 3 ticks). Send to breakouts
   creates and opens Zoom rooms from the plan's groups; call back closes
   them; the room's question and board travel; check whether the app stays
   loaded when a learner moves, as Zoom documents.
5. **Records** (1 tick). On a free host: attendance from
   `onParticipantChange` into our database. On Ben's paid Minerva account:
   what the REST API adds (only if Minerva's admins allow the app).
6. **Zoom-only, chosen by Ben** (section 9): voice into every room,
   immersive scenes, camera mode, and the pace signal. Each one gets a
   design rule first.

About 8 to 12 ticks for steps 1 to 5.

## What it can't be, at $0

- **A free host's session ends at 40 minutes.** A 60-minute session on free
  Zoom is two meetings, or a host whose school pays (most do).
- **Reaching people outside Ben's own Zoom account** needs Zoom's Request to
  Share (security paperwork, 4 weeks at a time) or a Marketplace review.
  Both are free but slow, and both need a privacy policy and security
  answers we'd write. Until then, only Ben's own accounts can use the app,
  plus guests if Guest Mode works for an unpublished app (unconfirmed).
- **Records are paid**: cloud recordings, transcripts, and attendance
  reports through the API need Pro, and they land in Zoom's cloud, not the
  leader's Drive.
- **Live transcript to our server** (RTMS) costs Developer Pack credits.
  Left out.

## Decisions for Ben

Asked as multiple choice in chat and recorded under "Waiting on Ben":

1. Go ahead with steps 1 to 5 behind the seam, or stop at the research.
2. Breakouts on Zoom: Zoom's own rooms, or our separate calls.
3. Reaching people outside Ben's account: stay inside it for now, or start
   the Request to Share paperwork.
