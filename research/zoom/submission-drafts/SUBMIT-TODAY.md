# Submitting Human Shaped Sessions for Production review: December 14, 2026

Draft by Claude, awaiting Ben's review; nothing filed. Everything below is
pasted or pressed by Ben in Zoom's Marketplace dashboard (Manage, Human Shaped
Sessions, Production). Reading Zoom's developer agreement, confirming that the
information is true, and pressing Submit are Ben's.

Checked against Zoom's published pages on December 14, 2026:
[descriptions and images](https://developers.zoom.us/docs/build-flow/app-listing/descriptions-and-images/),
[app icon and name](https://developers.zoom.us/docs/build-flow/app-listing/app-icon-and-app-name/),
[common rejection reasons](https://developers.zoom.us/docs/distribute/app-submission/common-rejection-issues/),
[submit apps for review](https://developers.zoom.us/docs/distribute/app-submission/submit-apps-review/).

## Where things stand

- Request to Share: approved. Zoom's mail of December 14, 2026 (to
  benwilkoff@gmail.com) says the publishable URL allows 100 installs and
  expires January 11, 2027.
- Technical Design (SSDLC, SAST, DAST, privacy policy, A2, A3, A4) was filed
  on December 12 for that request. Zoom says those documents are not a
  prerequisite for Production, so nothing new is needed there unless the
  dashboard shows a new question.

## Before you open the dashboard: one command

The Zoom Worker has two changes that are in git but not live yet: the
documentation page now says the room code comes from the meeting's ID (as the
app does), and the security header no longer names jsDelivr, unpkg, or cdnjs
(nothing the Zoom pages load comes from them any more; Zoom's allow list
already blocks them in the app). From the repository on your Mac:

```
git checkout site && git pull && cd tools/zoom-host && npx wrangler deploy
```

Then open Human Shaped from Apps in any meeting once and press Start a
session. If the panel and stage come up, it is fine. If anything fails to
load, `git revert` the commit and deploy again, and tell me what it said.

The privacy page change is pushed to the `site` branch and publishes with the
site. I could not open humanshaped.org from here to read it back, so glance at
the Zoom section of https://humanshaped.org/privacy/ before you submit.

## The checklist, page by page

### App listing, App information

1. App icon: upload `icons/human-shaped-160.png` (Zoom asks for 160 by 160).
2. App name: `Human Shaped Sessions` (21 characters; the limit is 50).
3. Short description (92 characters; the limit is 150):

   Run a teaching session in a Zoom meeting with questions, a shared board, and breakout groups.

4. Long description: paste the "Long description" section of `LISTING.md`.
   It now ends with the short feature list Zoom asks for.
5. App gallery: 2 or 3 images at exactly 1200 by 780 (JPG or PNG). Use three
   of the six frames made on December 12 from "How Do We Learn What Makes Us
   Happy?" (they are already 1200 by 780, on your Mac, not in git). The demo
   video is optional; skip it for today.
6. Company name: `Learning is Change, Inc.` (matches the privacy and terms
   pages).
7. Developer contact email: an address you read. `meet@humanshaped.org` gets
   Zoom's copies already.
8. Category: Education, if offered.

### App listing, Links and support

| Field | Value |
|---|---|
| Support URL | https://humanshaped.org/support/ |
| Documentation URL | https://humanshaped-zoom.benwilkoff.workers.dev/zoom/docs/ |
| Privacy policy URL | https://humanshaped.org/privacy/ |
| Terms of use URL | https://humanshaped.org/terms/ |

All four are on our own domains, as Zoom requires. The support page states
hours and a first-reply time, which Zoom checks.

### Surface

9. Guest Mode on, so a person who has not added the app can open it from the
   host's invitation.
10. Zoom App SDK APIs: tick exactly these 36, the union of what the code asks
    for in `zoom/index.html`, `assets/zoom-side.js`, `assets/room-page.js`,
    and `assets/zoom-immersive.js`:

    assignParticipantToBreakoutRoom, clearParticipant, clearWebView,
    closeBreakoutRooms, closeRenderingContext, configureBreakoutRooms,
    connect, createBreakoutRooms, drawParticipant, drawWebView,
    endCollaborate, endCollaborateSidecar, expandApp, getBreakoutRoomList,
    getCollaborateContext, getMeetingContext, getMeetingParticipants,
    getMeetingUUID, getRunningContext, getSupportedJsApis, getUserContext,
    joinCollaborate, leaveCollaborate, onBreakoutRoomChange,
    onCollaborateChange, onConnect, onMessage, onMyUserContextChange,
    onRenderedAppOpened, openBreakoutRooms, openUrl, postMessage,
    runRenderingContext, sendAppInvitationToAllParticipants,
    startCollaborate, startCollaborateSidecar

11. Domain allow list: the 24 rows in `SUBMISSION-CHECKLIST.md` section 3.
    The video Worker's reason there is now: "Our Worker that plays a video a
    member shared from their own Google Drive, because Drive refuses another
    site's player."

### App credentials and scopes

12. Production Home URL and redirect URL: the Zoom Worker,
    `https://humanshaped-zoom.benwilkoff.workers.dev/zoom/`.
13. Scopes: none.

### Submit page

14. Release notes for the reviewer: paste the plain text below. Zoom's own
    guidance is to put the test plan here.
15. Test account and credentials: none needed. If the field is required,
    paste: `Not needed. Human Shaped needs no account of its own for anything
    in the test plan; use your own Zoom accounts.` Zoom says to skip
    credentials when no account is needed.
16. App activation: choose "I will manually activate my app". Then nothing
    goes public until you press Activate, and the site can announce it the
    same day.
17. Marketplace developer agreement: yours to read and confirm.
18. Submit: yours.

If the dashboard asks for "Free account compliance" (developer and entity
information, or a card on file), that is yours too; Zoom requires one of the
two from developers on a free account.

## Release notes for the reviewer (paste as plain text)

```
Human Shaped Sessions: test plan

What it is: a Zoom App a host opens in a meeting to run a teaching session. Slides and models on the host's main stage, questions and a workbook in each person's panel, a shared board, and breakout groups.

Accounts: none needed. The app needs no Human Shaped account for anything below, requests no OAuth scopes, holds no Zoom token, and never calls Zoom's REST API. Use two of your own Zoom accounts (a free Basic account is enough for the host).

1. Add the app
- Signed in as the host, add Human Shaped Sessions with the Production client ID. Zoom asks for no permissions.

2. Run a session as the host
- Start a meeting. Choose Apps, then Human Shaped Sessions. The panel opens beside the video.
- Press Start a session. This opens a room for this meeting; no sign-in is needed.
- Choose Main stage in the panel. Zoom asks to share the stage with everyone; allow it.
- Under People, choose Invite everyone in Zoom (this uses sendAppInvitationToAllParticipants).
- Use the tools to ask a question, propose and vote, show a video, or start a timer. Answers appear on the stage as people answer.

3. Join as a guest, without adding the app
- From the second account, join the same meeting. Do not add the app.
- Zoom shows the host's invitation to use the app. Choose Open (Guest Mode).
- The learner's panel opens. The name starts as your Zoom name and can be changed. Answer the question or write in the workbook.

4. Breakout rooms
- As the host, choose Send to breakouts in the panel. Rooms are Zoom's own breakout rooms (createBreakoutRooms, configureBreakoutRooms, assignParticipantToBreakoutRoom, openBreakoutRooms, closeBreakoutRooms). Each person's panel follows them to their room.

5. End and remove
- End the meeting for everyone. The room is erased when its host ends it, or a day after anything in it last changed.
- To remove the app: Zoom App Marketplace, Manage, Added Apps, Remove. Nothing of the user's Zoom account is stored, so nothing remains to delete.

What the app reads from Zoom: the meeting's ID, the person's role and screen name, and the participant list, inside the person's own app frame.

Documentation: https://humanshaped-zoom.benwilkoff.workers.dev/zoom/docs/
Privacy: https://humanshaped.org/privacy/
Support: meet@humanshaped.org (first reply within 2 business days)
```

## After you press Submit

Zoom answers in about 72 hours. Questions come from integration.testers@zoom.us
and marketplace.security@zoom.us, and review notes show as a speech bubble in
the app's status panel; each has to be answered before a resubmission. Paste
any question into a session and I will draft the answer.
