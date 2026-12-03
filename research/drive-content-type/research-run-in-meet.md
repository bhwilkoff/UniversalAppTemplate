# Run in Meet without a surprise camera

## What happened

Run in Meet opened `meet.google.com/new`, Meet's instant meeting. In a
real test (December 3, 2026) it joined at once with the camera and
microphone on. Instant meetings skip Meet's preview ("green room") by
design; a meeting's own address (`meet.google.com/abc-defg-hij`) shows the
preview, where the person chooses camera and microphone before joining.

## Ben's decision (December 3, 2026)

"If we are going to implement this fully, I'd like to solve for it the
right way (sensitive permission). But while we are waiting for that
approval, I'd like to allow for the two choices right now."

## Now (built, December 3)

Run in Meet is a menu: **Start a new call** ("Your camera and microphone
come on as it opens.") or **Use a call I already have** (paste a link or
code; opens the call's own address, so Meet shows its preview).

## The right way: create the meeting, then open it

- Meet REST API `spaces.create`, scope
  `https://www.googleapis.com/auth/meetings.space.created`, classed
  **Sensitive** ("create, modify, and read metadata about meeting spaces
  created by your app"). The Meet API is already enabled on project
  1086485459450.
- Flow: Run in Meet asks for that one scope at the moment it is first
  used (incremental, same-tab redirect like the Drive sign-in), calls
  `POST https://meet.googleapis.com/v2/spaces` with `{}`, gets
  `meetingUri`, opens it. Meet shows its preview. The meeting belongs to
  the person; nothing is stored on humanshaped.org.
- Until Google verifies the scope, anyone granting it sees Google's
  "unverified app" screen, so the path stays behind a switch
  (`HUB.meetCreate`, off) that testing turns on for Ben's accounts.
- Calendar was considered (an event's Meet link) and is heavier: it
  writes to the person's calendar and its scopes are also sensitive.

## For Google's sensitive-scope verification (text ready to paste)

**Scope:** `.../auth/meetings.space.created`

**Why it is needed:** Human Shaped lets a teacher plan a class session in
a file in their own Google Drive and run it in Google Meet. When they
press Run in Meet, the app creates a Meet meeting for them with
`spaces.create` and opens its address, so Meet shows its own preview
screen, where they choose camera and microphone before joining. Without
it the only one-click route is an instant meeting, which joins with the
camera and microphone already on. The app uses only meetings it created,
reads nothing else from Meet, and stores nothing on its servers.

**Narrower option checked:** `meetings.space.settings` (non-sensitive)
cannot create a meeting; `meetings.space.readonly` cannot either.

**Demo video should show:** the editor, Run in Meet, Google's consent
screen naming the Meet permission, Meet's preview screen with camera and
microphone off, joining, and the Human Shaped add-on.

## Waits on Ben

Submitting the verification in Google Auth Platform (Data access, add the
scope; Verification center) and recording or approving the demo video.
