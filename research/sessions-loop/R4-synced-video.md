# R4. Watching a video together in Meet

Research for Track 1, item R4 (and the design for B1). Public pages only,
read December 3, 2026, plus what we have already measured in real calls
(`google-meet-addon` skill, memories).

## The short version

Meet gives an add-on no way to keep a video in step for everyone. The
Live Sharing SDK's co-watching client was a preview for Android apps and
Meet's own YouTube sharing, its early access is closed, and the web
SDK's co-doing client is refused to us (measured November 7, 2026).
Google's English guide now says only that an add-on may "share state
between users while the activity is ongoing by authoring your own
synchronization backend." No add-on in the Marketplace that we could
find plays YouTube in step on the main stage; the "watch together" tools
for Meet are Chrome extensions (Shared Music) or Meet's own YouTube
sharing, which is Android only and needs YouTube Premium to start.

So synced video is ours to build, and we already have what it needs: the
call's own room on Cloudflare (a Durable Object, `tools/rooms/`), which
every stage can reach without signing in, and which a cohort panel
already joins for open-room tools (ADDON-DESIGN.md, "Open rooms' tools in
cohort sessions"). The leader's player sends where the video is and
whether it is playing; every stage plays its own copy and steers toward
that position.

The one hard limit is **autoplay**. Meet's stage frame has no `allow`
attribute, so it gets no autoplay, and even a muted `<video>` stayed
black in our screen-share work. When the permission is off, Chrome
rejects `play()` "without a user gesture." So **every learner presses
once** to join the video; after that the stage should be able to follow
the leader. Whether one press is enough for the rest of the video, and
whether it carries into a YouTube player inside our frame, are the first
things to measure in a real call.

**archive.org is the better first source**: a plain `<video>` we control
fully, with no ads, no player of someone else's over our stage, and
`playbackRate` for gentle drift correction. YouTube works through its
IFrame API, with three costs: its player must not be covered (YouTube's
rules), each learner must press YouTube's own play button (our press
cannot unlock a frame inside ours), and ads play per person and cannot
be controlled.

## Sources

- Meet add-ons, "Collaborate using a Meet add-on" (own sync backend; no
  co-doing in the English text):
  https://developers.google.com/workspace/meet/add-ons/guides/collaborate-in-the-add-on
- "Activity starting state" (the same step 4):
  https://developers.google.com/workspace/meet/add-ons/guides/activity-starting-state
- `ActivityStartingState` limits (additionalData under 4,096 characters,
  each URL under 512):
  https://developers.google.com/workspace/meet/add-ons/reference/websdk/addon_sdk.activitystartingstate
- Live Sharing SDK announcement (co-watching and co-doing, preview, early
  access): https://developers.googleblog.com/en/introducing-the-google-meet-live-sharing-sdk/
- `CoWatchingClient` reference (localized copies say "limited preview
  through an Early Access Program, now closed to new sign-ups"):
  https://developers.google.com/workspace/meet/add-ons/reference/websdk/live_sharing_sdk.cowatchingclient
- Android Live Sharing guide: https://developers.google.cn/meet/live-sharing/guides/Android/get-started?hl=en
- Meet's own YouTube live sharing (Android, Premium host):
  https://support.google.com/meet/answer/12429722 and
  https://9to5google.com/2022/08/31/google-meet-live-share-youtube/
- Shared Music, a Chrome extension for listening together in Meet:
  https://chromewebstore.google.com/detail/mhcgfnngjjnaagcopajljmeikeikbkji
- Chrome autoplay policy (muted autoplay normally allowed; with the
  permission disabled, `play()` without a gesture rejects with
  NotAllowedError): https://developer.chrome.com/blog/autoplay
- YouTube IFrame Player API (seekTo, getCurrentTime, setPlaybackRate,
  onAutoplayBlocked, 200 by 200 minimum, `origin`, error 153):
  https://developers.google.com/youtube/iframe_api_reference
- YouTube Required Minimum Functionality (no overlays in front of the
  player, autoplay only when more than half visible, Referer required):
  https://developers.google.com/youtube/terms/required-minimum-functionality
- Error 153 is a missing Referer (late 2025 tightening):
  https://til.simonwillison.net/youtube/fixing-153-embed
- One watch-party design's drift numbers (speed to sync, skip to sync):
  https://mhbxyz.github.io/OpenWatchParty/technical/sync and
  https://mhbxyz.github.io/OpenWatchParty/technical/jellyfin-syncplay-reference
- Ours: `google-meet-addon` skill (frames, autoplay, co-doing refused,
  no shared storage), `internet-archive-source` and
  `resilient-media-streaming` skills (archive.org redirects, ranges,
  stalls), `tools/rooms/` (room-logic.js, worker.js),
  `assets/addon-stage.js` (`docElement`, the screen-share player).

## What Meet allows

| Question | Answer | How we know |
|---|---|---|
| A Meet API that keeps a video in step | None for a web add-on. Co-watching was Android and early access only; co-doing is refused to us | Google's pages above; our real call, November 7, 2026 |
| What Google tells web add-ons to do | Build your own sync backend | The English collaborate guide, step 4 |
| Can the stage play a video at all | Yes, after the person presses: our `<video controls>` for a course's MP4 already plays when each person presses play | `addon-stage.js` `docElement`, real calls |
| Can the stage start a video by itself | No. No autoplay; a muted `<video>` stayed black (screen share) | `google-meet-addon` skill, measured November 18 |
| Can panel and stage share a clock or state directly | Only by `notifyMainStage` and `notifySidePanel`, and only the same person's frames | Measured; panel and stage share no storage |
| Can the stage reach our relay | Yes. An open room's stage opens its own WebSocket to the room; a cohort stage can do the same | ADDON-DESIGN.md "Open rooms", rule 4 |
| Can the stage frame a YouTube player | It frames other sites; YouTube's embed needs a Referer, and our document frames today set `referrerpolicy="no-referrer"`, which would give error 153 | `addon-stage.js` line ~492; YouTube's reference |
| How big is the stage | About 816 by 395 to 460 on a laptop with the panel open: room for a 16:9 player well over YouTube's 200 by 200 floor | Measured |

How other add-ons do it: we found none on the main stage. Watch parties
for Meet are Chrome extensions that drive a video in each person's own
page, or Meet's own YouTube feature on Android. The general pattern in
watch parties (Jellyfin SyncPlay, Plex Watch Together, Teleparty) is
the one below: one authority, a shared clock, each player steering itself.

## The design

### Who controls

- **The leader's player is the only one that moves the room.** Play,
  pause, seek, and speed on the leader's stage (or the leader's panel,
  for a leader whose stage is in the panel) send one message to the
  call's room. In an open room the host is the leader; in a cohort
  session, whoever leads.
- **Learners follow, and can step away.** A learner's player follows
  by default. If they seek or pause on their own, their player says
  **Watching on your own**, with **Back to the class** to rejoin the
  leader's position. That keeps agency (rewatching a hard ten seconds)
  without anyone pulling the room.
- **A learner asks, the leader decides** (ADDON-DESIGN.md "Asking"): a
  learner can ask to **Go back to here** from a mark, which reaches the
  leader's Now with Do it and Not now, never the room directly.
- **Optional for a part: everyone at their own pace.** A part can set the
  video to "each on their own" (Edpuzzle's student-paced mode, our
  Interactive model's individual mode), where nothing follows and marks
  still save. Same player, no sync.

### The message

One shared state in the room, replaced whole on each change, as the
shared Ideas at Play model (`mstate`) already works:

```
video: {
  src: { kind: 'archive' | 'youtube' | 'file', id, url },
  playing: true | false,
  pos: 312.4,          // seconds, at the moment below
  at: 1764800000123,   // the room's clock (ms) when pos was true
  rate: 1,
  seq: 17              // rejects stale messages
}
```

The room checks that only the leader sets it, bumps `seq`, and stamps
`at` with its own `Date.now()` so no device's clock matters. A late
joiner gets the state with the room. Expected position anywhere is
`pos + (roomNow - at) / 1000 * rate` while playing, `pos` while paused.

### A shared clock

Each stage estimates the room's clock with a few timed pings at join
and every minute: send `{ t: 'time', c: performance.now() }`, the room
answers with its `Date.now()`, keep the sample with the shortest round
trip, offset = `server - (sent + rtt / 2)`. Today the worker's ping is
`setWebSocketAutoResponse('ping', 'pong')`, which carries no time, so
this needs one small new message. (A Durable Object's `Date.now()`
advances at I/O, which is exactly when it answers, so it is fine here.)

### Drift correction

Each follower checks every 500 ms while playing:

| Off by | Do |
|---|---|
| under 0.15 s | nothing |
| 0.15 to 2 s, archive.org or a file | change `playbackRate` to 0.95 or 1.05 (up to 0.9 or 1.1 when far off) until within 0.1 s, then back to the room's rate. No jump, no sound break |
| 0.15 to 2 s, YouTube | seek only when over 0.75 s (YouTube rounds rates down and may not apply small changes; `setPlaybackRate` "does not guarantee" a change) |
| over 2 s, or after a stall | seek to the expected position plus the time a seek usually takes on this device (measured per player, starting at 0.3 s) |

A follower that is **buffering** says so on its own stage and is never
counted as "off." The leader's Now shows one line, **Watching: 11 in
step, 2 catching up, 1 on their own, 3 have not pressed play**, from
each stage's small report to the room every few seconds (state and how
far off, never anything else). That is the same "facts by name, only
from what is recorded" rule as "Learners see." A leader can choose
**Wait for everyone** on pause-for-a-question, so the video holds until
the room says all present players are ready.

### Pressing once

- When a video goes up, every learner's stage shows the video's poster
  and one large button, **Join the video**, which calls `play()` from
  the press and then seeks to the room's position. For YouTube, the
  press must land on YouTube's own play button inside its player (our
  press unlocks only our frame, and nothing may cover YouTube's
  player), so the stage puts a line *beside* the player: **Press play
  to join the class.**
- If any later `play()` is refused (`NotAllowedError`, or YouTube's
  `onAutoplayBlocked`), the stage shows **Press to catch up** and keeps
  steering once pressed. The leader's line counts these people.
- A learner whose browser will not play the source at all gets
  **Open the video** in a new tab at the leader's time
  (`archive.org/details/<id>?start=` or `youtu.be/<id>?t=`).

### Marking a moment

- Under the player, for everyone: **Mark this moment** (key M with
  focus in the panel or stage), with an optional word, as the existing
  Bookmark this moment does. The mark keeps the **video's** time, not the
  call's: `{ video id, seconds, word }`.
- In a cohort session, marks are saved in `session_marks` (add
  `video_src` and `video_at` columns), private to the person, and
  appear beside the video on the session page so the learner can rewatch
  from each one. In an open room, marks stay on that person's device and
  can be copied out through the save window (Meet blocks downloads).
- **A leader may ask for marks** ("mark where the argument turns"): the
  leader's player then shows a strip of ticks along the timeline, how
  many people marked near each moment, with no names, and **Go to this
  moment** for everyone. This is the shared, learner-made version of
  Edpuzzle's embedded questions: the class decides where to stop.
- A leader can also put **questions at moments** on the Plan page: the
  video pauses for everyone at that time and the part's question opens
  on every stage, then **Keep watching** resumes. Same question kinds
  we have.

### YouTube or archive.org

| | archive.org (or any MP4/WebM) | YouTube |
|---|---|---|
| Player | Our `<video>`: full control, our controls, our layout | YouTube's iframe with `enablejsapi=1` and `origin`; their controls |
| Unlocking | One press on our stage | One press on YouTube's play button, inside its frame |
| Drift | `playbackRate` nudges, smooth | Seek past a larger threshold; rate changes unreliable |
| Ads | None | Possible, per person, not controllable; ads desync people |
| Overlays | Anything of ours around and over it | Nothing in front of the player (RMF); marks and status sit beside it |
| Embeddable? | Pick a public, non-private MP4 derivative (`internet-archive-source` §4); `/download/` redirects to a node with byte ranges | Check first: YouTube's oEmbed endpoint is commonly reported to answer 401 for a video that refuses embedding (unverified here; measure); the player gives error 101/150 otherwise |
| Referer | Not needed | Required: the YouTube frame must not use our `no-referrer` policy; use `strict-origin-when-cross-origin` |
| Captions | `<track>` from the item's `.vtt` (needs `crossorigin` and CORS; measure first) or none | YouTube's own captions (`cc_load_policy`) |
| Stalls | Reload at `currentTime` on `stalled`/`error` (`resilient-media-streaming`, web section) | YouTube handles it |

Start B1 with archive.org and direct video files, then add YouTube on
the same state and the same room messages; the player is the only part
that differs (one small adapter each: `play`, `pause`, `seek`, `time`,
`setRate`, `onState`).

### Where it lives

- `room-logic.js`: a `video` case (leader only, validates `src`, stamps
  `at`, bumps `seq`), a `videoReport` case (rate-limited, kept in memory
  only, summed for the leader), a `time` reply. Nothing kept after the
  call, as with everything in a room.
- A new stage view, `video`, chosen like `page` and `board`; the
  part's slide can sit in the corner as it does for an app (ADDON-DESIGN
  "The stage flows", rule 2).
- Plan page: a **Video** part kind (or a Website part that recognizes a
  video address), with optional question moments and "together" or
  "each on their own."
- A design rule in ADDON-DESIGN.md first (the binding-doc rule): the
  stage table gets a "A video" row, and the leader's Now gets the
  Watching line.

### The four questions

1. Deepens understanding: marks and question moments make watching an
   act of noticing, and the class's ticks show where people found the
   turn; it is not a TV in the corner.
2. Invites participation: learners mark, ask to go back, and decide
   where to stop; the leader reads the ticks, not a watch-time score.
3. Agency: anyone can step away to rewatch and come back in one press;
   no "prevent skipping."
4. Clarity: one state object, one clock, one rule table; the room we
   already run.

Against it, for people outside the screen: a video's makers (YouTube
creators, archive.org uploaders) are seen in their own players with
their names and links intact; we never strip or re-host their work.

## What must be tested in a real call

Each with the leader on the meet@ profile and a learner on benhstest1
(`meet-test-profiles`), side by side, at laptop size, with a stage
diagnostic line on the stage (route, state, offset, drift, rate).

1. A muted `<video>.play()` on the stage with no press: refused, or
   allowed? (Our screen-share evidence says refused.)
2. After one press on **Join the video**, does a later `play()` sent
   from the room (no new press) work on the stage, for 10 minutes, after
   a pause, after a seek, after the stage was hidden and shown? That is,
   does Chrome count Meet's stage as having sticky activation?
3. YouTube inside the stage: does the player load (no error 153 with
   `strict-origin-when-cross-origin`), and after the learner presses
   YouTube's play once, do later `playVideo()` and `seekTo()` calls from
   our page work without a press?
4. Drift: with archive.org, how far apart are two stages after 10
   minutes with no correction, and after correction (target under
   0.25 s)? With YouTube, the same, and how long a seek takes.
5. A late joiner, and a learner who reloads the stage: land within half
   a second of the leader?
6. Network: throttle the learner (Chrome's "Fast 4G") and pull the
   connection for 10 seconds; does it recover and say so?
7. Sound: two people on one speaker is the call's echo problem. Does
   Meet's echo cancellation hold with the video playing locally on
   every machine? (Expect: people should use headphones or the leader
   should ask unmuted people to mute; measure, then write one line.)
8. The stage in the panel (no main stage open): the same player in the
   panel's frame at 320 wide; YouTube's 200 by 200 floor still met?
9. archive.org: a long film with a node change mid-play; captions from a
   `.vtt` (CORS) or not.
10. Marks: a learner's mark appears on the session page at the right
    video time; the leader's ticks show counts and no names.
