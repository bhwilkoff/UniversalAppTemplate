# Marketplace listing text for Human Shaped Sessions

Draft by Claude, awaiting Ben's review; nothing filed.

Zoom's character limits for these fields are not recorded anywhere in the
repository, so I do not know them. The short description below is 118
characters, which should fit any plausible limit; the dashboard will show the
real one when you paste it.

## App name

Human Shaped Sessions

This is the name the Zoom app already carries in the Apps list (read in the
December 12 real-meeting check) and in SUBMISSION-CHECKLIST.md section 4. The
brand is "Human Shaped"; the longer name says what the app is for.

## Short description

Run a teaching session in a Zoom meeting with questions, a shared board, and breakout groups.

## Long description

Human Shaped Sessions lets a teacher run a live session inside a Zoom meeting. The teacher shows slides and models on the main screen, asks a question, and sees how everyone answers. Learners answer in a panel beside the video, write in a workbook, add to a shared board, and join breakout groups with instructions that are already waiting for them.

The people in the session keep their own work. What you write stays in your own accounts, and Human Shaped keeps only what a session needs while it runs. Nothing is sold, used for advertising, or used to train AI. A room that belongs to no cohort is erased when the host ends it, or a day after anything in it last changed.

A leader can plan sessions ahead as files in their own Google Drive and open one in the meeting, or run a cohort's session by signing in with GitHub or Google. The leader can also bring in a video, an Internet Archive recording, or an interactive model from Ideas at Play.

Nobody needs a Human Shaped account to take part. The host chooses Invite everyone in Zoom, and each person gets a request from Zoom to open the app as a guest.

Human Shaped asks Zoom for no access to your Zoom account. It holds no Zoom token, reads no chat, contacts, recordings, or transcripts, and does not join the meeting as a participant.

Human Shaped is made by Learning is Change, Inc. and is free.

## Category suggestion

Education, if Zoom offers it. If it does not, the closest category to teaching and training in a live meeting. I do not know Zoom's category list; check it in the dashboard.

## Pricing

Free. Nothing to buy, no paid tier, no in-app purchases. A leader with a free Basic Zoom account can run it (measured on a Basic account during development).

## Languages and regions

English (US) only. Regions: not decided in the notes. The EU availability fields were left at Zoom's default on December 12 and need a business address and bank details from Ben, which I do not have.

## Company, support, and links

| Field | Value |
|---|---|
| Company name | Learning is Change, Inc. |
| Support email | meet@humanshaped.org |
| Support URL | https://humanshaped.org/support/ |
| Documentation URL | https://humanshaped-zoom.benwilkoff.workers.dev/zoom/docs/ |
| Privacy policy URL | https://humanshaped.org/privacy/ |
| Terms of use URL | https://humanshaped.org/terms/ |
| Website | https://humanshaped.org |

The documentation page is served only by the Zoom Worker, marked noindex, so
nothing on humanshaped.org announces the app while it is shared.

## Notes for Ben

- Every sentence above rests on the privacy page's Zoom section and the
  documentation page. The privacy page says the room code is made from the
  meeting number; the app now makes it from the meeting UUID. Fix whichever
  you prefer before Zoom compares them.
- "Teacher" and "leader" both appear in the product. The long description uses
  "teacher" once for a general reader and "leader" after, to match the panel.
- Icons are in `icons/` (see SUBMISSION-STATUS.md for sizes).
