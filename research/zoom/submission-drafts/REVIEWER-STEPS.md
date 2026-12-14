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

| Role | Account | Notes |
|---|---|---|
| Host | Zoom email: <<host test email>> ; password: <<host test password, entered in the dashboard only>> | A Zoom account made for review. Free Basic is enough. |
| Participant, with the app | <<second Zoom test email>> ; <<password>> | Optional. Shows the invitation from the guest's side. |
| Participant, no app and not signed in | None needed | Opens the host's invitation as a guest. |

No Human Shaped account is needed for any step below. If you want to see a
cohort session, ask us at meet@humanshaped.org and we will create a test
cohort sign-in: <<optional cohort test sign-in, if Ben wants to offer one>>.

## Install

1. Sign in to Zoom as the host test account.
2. Use the authorization link Zoom gave you for this review (or, after
   publication, add Human Shaped Sessions from the Zoom App Marketplace):
   <<authorization URL from Zoom's Beta Test page>>.
3. Zoom asks for no permission to your Zoom account, because the app requests
   no OAuth scopes. Add the app when asked.

## Run a session as the host

1. Start a meeting from the host test account.
2. Choose Apps in the meeting toolbar, then Human Shaped Sessions. The panel
   opens beside the video. It reads the meeting, your role, and your name.
3. The panel's first screen offers to run a session. For review without
   signing in to anything, use the open room: <<exact label of the button that
   starts an open room, to confirm in the app>>. To open a planned session,
   choose Show my Drive sessions; this asks for a Google sign-in in your own
   browser, and the sample file is <<link to a sample session file, shared with
   the reviewer, if Ben makes one>>.
4. Choose the main stage (Main stage in the panel, which asks Zoom to put the
   stage in the host's meeting window and share it with everyone).
5. Under People, choose Invite everyone in Zoom. Zoom asks the host to allow it.
6. Move through the session with Next. When a question comes up, answers
   appear on the main screen as people answer.

## Join as a guest by invitation, with no Human Shaped account

1. On the second Zoom client or account, join the same meeting. Do not add the
   app.
2. Zoom shows "<<host name>> is inviting you to use a Zoom App". Choose Open.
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
  token and requests no scopes.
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

## To fill or confirm before sending

- Everything in double angle brackets above.
- The exact label of the open-room start button, and what a reviewer sees on
  the panel's first screen. I could not verify it from the repository.
- Do not use the Minerva account for any of this; it is a different, paid
  account.
- At the end of every test meeting, end it for everyone, so the open room is
  erased.
