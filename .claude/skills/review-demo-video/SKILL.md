---
name: review-demo-video
description: "Use before recording any screencast or demo video a reviewer or viewer will judge. Triggers: demo video, review video, screencast, OAuth verification video, scope demo, Marketplace review, app review video, YouTube unlisted, \"record the flow\"."
---

# Review and demo videos

## What this covers

Use before recording ANY screencast or demo video that a reviewer or a viewer will judge, such as a Google OAuth verification video, a Google Workspace Marketplace review screencast, an App Store or Play review video, or a product demo. Carries the process that works on the first upload (checklist first, storyboard with one caption per scene, revoke the test account's grants, one continuous take per part, window-only capture, pop-ups shown over their own page, the agent's browser overlay removed, one continuous range and one fixed crop per scene joined by crossfades, a frame-difference review gate) and the six ways a video failed before it. Tools in tools/ record one window, photograph pop-ups, and build the whole video from a storyboard file, and run the frame-difference gate. Triggers on demo video, review video, screencast, OAuth verification video, scope demo, Marketplace review, consent screen video, "show all services", YouTube unlisted, Data Access YouTube link, app review video, "record the flow".

A reviewer watches a demo video once, with a checklist beside it, and
fails it for the first item they can't see. Learned making a Google OAuth
verification video that took five versions to pass the owner's own review.
Each version failed for a reason a plan made before filming would have
prevented, so this skill puts the plan first and the camera last.

Related: `media-privacy-review` before anything with people in it is
published, `short-video-editing` for cutting and pacing in general,
`store-submission-playbook` for the store side, `google-meet-addon` for
Marketplace specifics, `gmail-draft-real-links` for the reply that carries
the link.

## The process

### 1. Turn the reviewer's checklist into a table

Before touching a browser, copy every item the reviewer's checklist says
about the video into `STORYBOARD.md` (start from
`STORYBOARD-template.md`), one row each, with a column for the scene
that proves it. For Google OAuth that is at least:

- hosted on YouTube, public or unlisted;
- the consent screen with **every requested scope fully expanded and
  readable**, with "Show all services" or "See access details" clicked
  when anything is collapsed;
- the scopes shown match the scopes configured (Data Access page) and
  the scopes the app requests;
- **every** requested scope shown working, end to end;
- for write or delete scopes, the change shown **in the user's own
  Google account** (the event in their Calendar, the file in their Drive,
  the meeting at its own address);
- for a live app, unverified scopes reached only through a hidden test
  route, publishing status still In production;
- every OAuth client in the project accounted for (the Data Access page
  says the video "must include all OAuth clients that you assigned to
  this project": remove internal clients from the project rather than
  film around them).

A row with no scene is a gap to fix before filming, never a caveat to
mention afterwards.

### 2. Write the storyboard

One scene is one step a reviewer should see, with:

- **a caption** of one plain sentence saying what the scene proves
  ("Google asks to create a Google Meet meeting. Every permission
  requested is listed in full."), and a kicker naming the part and the
  step ("Part 2 · Step 4 of 7");
- **the window** it is filmed in (the app's tab, a pop-up, a call
  window);
- **what must be visible** (the scope list, the event's Meet link, the
  meeting code matching the one the app showed).

Title cards go only between parts: what the part shows, which scope, and
the test route. The story must move forward only: no screen that appears,
goes away, and comes back.

### 3. Prepare the test account and the routes

- Use a test account the owner approved. Never film the owner's personal
  accounts, calendars, mail, or other people.
- **Revoke the app's grants on that account first**
  (myaccount.google.com/connections, the app, Delete all). A fresh grant
  makes Google list every requested scope; an account that already
  granted some shows a collapsed "already has some access, see the N
  services" box instead, which fails the checklist.
- Give unverified scopes a hidden review route in the app (for example
  `?review=meet`) that requests them and forces `prompt=consent`, so the
  consent screen appears on camera every time.
- Reset any app state the flow depends on (an "already sent" flag, an
  existing event) so the button the scene needs is really there.

### 4. Film each part as one continuous take

- **Windows only, never the display.** Build the recorder once
  (`swiftc -O -parse-as-library tools/window_record.swift -o "$TMPDIR/awrec"`), find the
  agent's own window with `awrec list`, and record that window id. Check
  the window's title is the agent's tab before every take: window ids
  are reused, and a remembered id once photographed the owner's own
  window.
- The window recorder stops when a pop-up opens. Photograph each pop-up
  window with `tools/popshots.sh <id> <dir> <stopfile>` (about two frames
  a second), and record what follows the pop-up as a second clip.
- **Log the time of every step** (seconds since the take started) so the
  cuts can be placed without guessing.
- One take per part, start to finish, following the storyboard. Never
  assemble a part from pieces of several takes: that is where repeats
  and backtracking come from.
- In Google's windows: dismiss Chrome's "started debugging this browser"
  bar with its ×, **never Cancel**; decline notification prompts; open
  "See access details" (or "Show all services") on camera; hold each
  consent screen long enough to read before pressing Allow.
- Show the result in the user's own account on **its own page** (the
  event's edit page, the file's page), never a week or list view that
  shows the account's other items.

### 5. Build it from the storyboard

Write `storyboard.json` (see `tools/storyboard.example.json`) with each
scene's take, its one time range (or a pop-up's frame range), whether
Chrome's debugging bar shows in that range, caption, and hold, then run
`python3 tools/build_video.py storyboard.json`. It:

- converts every take to constant frame rate first (`raw/cfr/`): the
  window recorder writes frames only on change, and time-based ranges on
  the raw file drift;
- removes the agent's browser overlay: crops off the orange glow and
  fills the "Claude is working here" badge with `delogo` (a blur leaves
  an orange smear);
- shows each pop-up centered over a dimmed still of the page that opened
  it, so the path reads as one place: the still, then the pop-up fades
  in, every photographed frame in order, then a hold;
- adds the caption bar to every scene, and cards 6 to 8 s;
- joins everything with 0.4 s crossfades and writes `starts.json` (each
  clip's start in the final video) and a 1 fps contact sheet.

**A scene is one continuous range of one take, with one fixed crop**
(the owner, December 4, 2026: "flashes of screens that don't make sense
and interface elements moving around for no reason"). The tool holds to
this and refuses a storyboard that breaks it:

- **No cuts inside a scene.** A scene has one `range`; a list of several
  ranges is refused. Nothing is trimmed: no frozen-frame removal, no
  dropped pop-up stills. A long wait is sped up evenly (`"speed": 1.5`)
  or the range starts later; never a jump cut.
- **One fixed crop, never moving.** Chrome's debugging bar comes and goes
  and pushes the page down 112 px at 2x; a crop that follows it makes the
  page jump. The tool samples the bar at 4 fps across the range, crops
  once for the bar steadily absent or steadily present (`"bar"` in the
  storyboard is checked against what it sees), and refuses a range where
  the bar toggles, naming the second it changes, so you split the scene
  there. A scene may instead give its own fixed `"crop": [x, y, w, h]`.
- **No zoom switch inside a scene.** A zoomed panel is its own scene with
  its own fixed crop, zoomed from start to end.
- **No mixing takes inside a scene.** A step from another take is its own
  scene with its own caption, and captions state what differs (room
  count, a later run).
- **Reading-hold pacing by holding, never trimming.** The last frame is
  held for the scene's `hold` (default 1 s), and longer when the scene is
  shorter than its caption takes to read (1.5 s plus three words a
  second, or the scene's `minimum`); nothing is on screen under 1.5 s.
- **0.4 s crossfades** between every scene and card (`xfade`), never a
  hard cut.
- Find the ranges first: sample each take at 4 fps for the debugging bar
  and frame-to-frame difference spikes (page loads, jumps), and end each
  range before a spike rather than cutting around it.

Cut every account chooser (it lists the owner's other addresses), every
app loading page that flashes back to an earlier screen, and every
notification bubble, by ending or starting a scene there.

### 6. The review gate, before any upload

Look at the review sheet one frame per second, in order, and write down
for each scene what it shows. **A 1 fps sheet cannot catch flashes or
jumps**: also extract frames at 8 fps for 2 s either side of every scene
boundary and at 4 fps inside each scene, compute the pixel difference
between consecutive frames, and check every spike by eye.
`python3 tools/gate.py demo.mp4` does the sampling: it confirms a
constant frame rate, confirms every boundary is a crossfade rather than a
hard cut (it exits 1 on either failure), lists every spike outside a
crossfade, and saves a frame pair for each in `gate/`. Write the list of
spikes and how each was resolved (`gate.md`); zero unexplained spikes.
Upload only when all of these hold:

- every checklist row has a scene and a timestamp;
- every scene shows what its caption says, and nothing else;
- the order only moves forward: no screen returns after the story moved
  past it, nothing repeats;
- no overlay, badge, glow, debugging bar, or account chooser;
- no personal data: other accounts, other calendar items, other files,
  notifications;
- no flash: nothing on screen under 1.5 s outside continuous motion, no
  layout jump, no unrelated screen between scenes;
- consent screens are fully expanded and readable at 1080p.

Fixing a video after the owner finds a problem costs a whole iteration;
this gate is where those problems are cheapest.

### 7. Ship and clean up

- Upload to YouTube as **unlisted**, put the link on the review form (for
  Google, the Data Access page's YouTube field), and put the same link in
  the reply drafted on the reviewer's thread (`gmail-draft-real-links`;
  the owner sends it).
- Keep superseded uploads until the owner says to delete them.
- After approval: remove the app's grants from the test account again,
  and delete the test events, files, meetings, and records the takes
  created.

Re-record for **every version that changes the sign-in path**: a video of an
older flow ("one button, one Google window, Picker in the side panel") is
evidence for a product that no longer exists. Keep the build script and the
shot list in the repository, so the next version is a re-run, not a new job.

## The six failures this replaced

1. **The agent's overlay on screen.** Recordings of the agent's tab carry
   a "Claude is working here" badge and an orange glow. Fixed by step 5,
   or by stills taken 25 s after the last action, when it fades.
2. **Long frozen stretches.** Waits of 10 to 15 s on unchanged screens
   read as a frozen demo. Fixed by speeding a wait up evenly or starting
   the range later, never by cutting inside it.
3. **A collapsed consent screen.** "See the 5 services" was left
   unclicked because the account already had grants, and was mentioned
   as a risk instead of re-filmed. Fixed by steps 1 and 3.
4. **Disjointed scenes.** Parts stitched from several takes repeated
   screens, flashed the account chooser, showed "signing back in" with
   no setup, and floated pop-ups alone on a blank background. Fixed by
   steps 2, 4, and 5.
5. **No frame-by-frame check before handing it over.** Every one of the
   above was visible in a one-frame-per-second sheet. Fixed by step 6.
6. **Flashes and a jumping page** (the owner, December 4, 2026). Trimmed
   stills, multi-range scenes, and a crop that followed Chrome's debugging
   bar put screens on for a fraction of a second and moved the page for no
   reason, and a 1 fps sheet could not see it. Fixed by one range and one
   fixed crop per scene, crossfades, and the frame-difference gate.
