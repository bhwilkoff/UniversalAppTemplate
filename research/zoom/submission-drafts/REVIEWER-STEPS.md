# Steps for Zoom's reviewers

Draft by Claude, awaiting Ben's review; nothing filed.

Every value in double angle brackets is a placeholder for Ben to fill. I have
not invented or included any credential. Do not paste a real password into
this file in git; put it only in the dashboard's test-account field, or send
it through the channel Zoom names.

## What the app is

Human Shaped Sessions is a Zoom App that a host opens in a meeting to run a
teaching session: slides on the host's main screen, questions and a workbook in
a panel beside the video, a shared board, and breakout groups. Reviewers can
see everything the app does without a Human Shaped account.

## Test accounts

None. Zoom asks for credentials only when an app needs an account of its own,
and Human Shaped needs none for anything below. Reviewers use their own Zoom
accounts: one host (free Basic is enough) and one participant who has not
added the app. The paste-ready version of these steps, for the release notes
field, is in `SUBMIT-TODAY.md`.

## Install

1. Sign in to Zoom as the host test account.
2. Add Human Shaped Sessions with the Production client ID (Zoom's reviewers
   do this from the review build).
3. Zoom asks to allow the app in meetings: its only scope is
   zoomapp:inmeeting, and it asks for no access to your Zoom account's data.
   Allow it.

## Run a session as the host

1. Start a meeting from the host test account.
2. Choose Apps in the meeting toolbar, then Human Shaped Sessions. The panel
   opens beside the video. It reads the meeting, your role, and your name.
3. The panel's first screen says "Slides, questions, votes, websites,
   videos, and breakout rooms, for everyone here." Press Start a session.
   This opens an open room for the meeting, with no sign-in. (Show my Drive
   sessions opens planned session files from the leader's own Google Drive
   and asks for a Google sign-in; it is not needed for review.)
4. Choose the main stage (Main stage in the panel, which asks Zoom to put the
   stage in the host's meeting window and share it with everyone).
5. Under People, choose Invite everyone in Zoom. Zoom asks the host to allow it.
6. Move through the session with Next. When a question comes up, answers
   appear on the main screen as people answer.

## Join as a guest by invitation, with no Human Shaped account

1. On the second Zoom client or account, join the same meeting. Do not add the
   app.
2. Zoom shows the host's invitation to use the app. Choose Open.
   Guest Mode lets a person who has not added the app open it this way.
3. The learner's panel opens beside the video. Your name starts as your Zoom
   name, and you can change it. Answer the question, write in the workbook, or
   try a model.
4. A person on Zoom's web client has no Apps menu. The host's People tab shows
   a link under Without the add-on that opens the same room in a browser.

## What to expect

- The host's screen shows the stage. Learners answer in their panel, not on
  the stage.
- A question's results show on the stage after people answer.
- A learner's workbook answers stay with that learner; the host sees how many
  people have answered. The learner can press Keep a copy before the meeting
  ends.
- Breakout groups use Zoom's own breakout rooms. The host sends people from the
  panel's breakouts view and each person's app follows them to their room.
- Zoom's mobile app closes the app when it moves a person between rooms; the
  panel's room lines say how to reopen it.

## What data is kept

- From Zoom the app reads the meeting UUID, the person's role, screen name,
  and the participant list, inside the person's own app frame. It holds no Zoom
  token and asks only for the zoomapp:inmeeting scope.
- The room code, answers, votes, board strokes, and typed names go to our
  rooms service on Cloudflare and stay in that room. An open room is erased
  when the host ends it, or a day after anything in it last changed.
- Cohort data is kept in Supabase only for signed-in cohort members, and only
  until they leave the cohort or delete their account.
- A leader's session files stay in the leader's own Google Drive.
- Nothing is sold, used for advertising, or used to train AI.

The privacy page says all of this in full: https://humanshaped.org/privacy/

## How to remove it

1. In the Zoom App Marketplace, choose Manage, then Added Apps, and remove
   Human Shaped Sessions.
2. A guest who opened it from one invitation has nothing to remove.
3. Removing the app leaves nothing of Zoom's for us to delete. If a room
   exists, the host ending it erases it. Anyone can ask for something to be
   removed at meet@humanshaped.org (first reply within 2 business days).

## Support and documentation

- Support: https://humanshaped.org/support/ and meet@humanshaped.org
- Documentation: https://humanshaped-zoom.benwilkoff.workers.dev/zoom/docs/

## Before sending

- At the end of every test meeting, end it for everyone, so the open room is
  erased.
- Do not use the Minerva Zoom account for any of this.
