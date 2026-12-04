# K7. A view of every room at once

Research for Track 3 of the sessions loop, December 4, 2026. Ben asked: "In
forum there is a way to see all of the breakouts at once within a single
interface. It is kind of like a 'control center' or dashboard for the
breakouts. Please research what we might be able to replicate (or improve
upon) from the main call or from a tab that we would open that could keep
track of things in the breakouts." Public pages only; nothing was signed in
to. Sources are at the end.

## The short version

Forum is the only platform that documents a real view of every group at
once, and it is built on two things we will never have and one thing we
already do: it hears every room (a silent Listen, and talk time graded as
Good, Quiet, Average, or Silent), and it shows each group's workbook as it
is written. Zoom and Teams give a roster with buttons, not an overview.
Since this morning every breakout room is a fresh Meet call that the
leader's own Google account created, and that changes what we can know:
the Meet REST API lets the app that created a space read who is in its
call right now, with the scope we already ask for, at no cost and well
inside the quota. So we can build a view that says, for every room, who is
actually in the call (whether or not they opened Human Shaped), who has not
arrived, who left, what the room is writing and making, who asked for the
leader, and how much time is left, all without listening to anyone. The
best place for it is the main call's stage, which during breakouts only the
leader and anyone who came back early are looking at, and which becomes the
debrief as the rooms return. The panel keeps the leader's private signals
and the buttons.

## What the others show

**Forum** puts the instructor in a Breakout Control Room, apart from the
groups. A bar across the top holds Stop Breakout and, for a timed
breakout, the countdown with Add 1 min; a sidebar lists the groups, each
opening to its students. Four tabs fill the rest. Group Preview is "a
window into each group's work" (shown only when the class is small enough
to fit the participant bar). Group List has a row per group with size
(present against assigned), who is present, Talk Time Average, Talk Time
Distribution (Balanced, Uneven, Imbalanced, where Imbalanced means one
member talks more than two standard deviations above the group), and
workbook progress. Questions shows, for each workbook question, the share
of groups that have answered it, and All Answers shows each group's
answers. Each group has Visit (you join, visibly), Listen ("plays the
group's audio for you in the control room without informing the group"),
and Pin; students are moved by dragging a face or typing a group number.
After the breakout, any group's document or people can be featured on the
main stage. Minerva's 2014 patent describes the same bird's-eye overview,
plus messages to all groups and questions from groups, which the current
help pages do not document. Our own study of Forum (November 11) saw the
breakout set and its Feature: Resource | People control, but with nobody
present, so not the live control room.

**Zoom** shows a Rooms list with each room's people, marks anyone "(not
joined)", and, with activity status turned on, icons for audio, video,
sharing, and reactions. The host can join, move, broadcast a message or
audio, share a screen to every room, answer Ask for Help, and close all
rooms with a countdown. Zoom's own staff say a host cannot watch rooms at
once. **Teams** lists rooms as open or closed with who manages them, each
room's chat, a timer, announcements, moving people, and closing rooms; it
documents no activity status and no help request. **Engageli** draws every
table as a tile of avatars, can let the instructor hear tables from the
podium, and keeps speaking time for afterward. **Class** for Zoom sells
"view all breakout rooms at once" and sending things to one room, with
little public detail. **Gather and Kumospace** use the map itself as the
overview but keep private areas sealed even from hosts. **Google Meet's**
own rooms offer join, move, a timer, and Ask for help, and cannot be
recorded.

## What we can observe, and how fresh

**Meet's REST API, for the calls we made.** Google's conferences guide
says the list method "only returns conferences where you're the meeting
organizer" and that, with the app's scope, "you can only view conferences
for the spaces the app created." Both `conferenceRecords.list` and
`conferenceRecords.participants.list` accept
`https://www.googleapis.com/auth/meetings.space.created`, which is the
scope our token already carries. A conference record "is created
automatically when the conference starts," and Google lists "retrieve
active conference metadata and participant sessions" as a during-the-call
use. So for each room: list records with `space.name = "spaces/…"` and
`end_time IS NULL`, then list participants with `latest_end_time IS NULL`
for who is in now, and without the filter for everyone who came and
left, each with `earliestStartTime`, `latestEndTime`, a display name, and a
Google user ID (or anonymous, or phone). Read quota is 600 requests a
minute per user and 6,000 per project, with no charge; eight rooms read
every twenty seconds is about 50 a minute. What it does not give: who is
talking, cameras, microphones, or words. Recordings, transcripts, and
smart notes come only after a call and need a paid Workspace edition, so
they are out.

Two limits matter for the design. Names come back as Meet display names
and Google user IDs, while our members sign in with GitHub, so a person is
matched to a member by a Google account they have tied to us (the
one-time code from November 12) or else shown by their Meet name as "also
in the call". And the token lives in the leader's panel for that tab only
(an hour, kept in the panel frame's own storage inside Meet), so the
panel is the one place that can call Google without a new window.

**Our own signals,** all already read by the leader's panel: presence on
the class channel (a panel open in a room, within seconds), group workbook
saves (read every fifteen seconds), the room board's turn and help
(Realtime, or every fifteen seconds), help requests, room recording state,
model copies saved, and who came back early.

**What we cannot do:** Meet refuses to be framed, so no page can show
another call's video; nobody can hear a room without joining it; the
add-on SDK sees only its own call and cannot move anyone; and a leader
can only be in one call per tab, so visiting means a second tab with the
main call muted by hand.

## Across rooms: what a leader wants, and what we can give

| A leader wants to | Forum / Zoom / Teams | What we can do (source, freshness) | Effort |
|---|---|---|---|
| See who is in each room | F: present vs assigned. Z: names, "(not joined)". T: names. | In the call now, from Meet's participants list, every 20 s; panel open, from presence, in seconds. Both shown, so "in the call, Human Shaped not open" is visible. | Small (one Google read in the panel) |
| See who hasn't arrived | F: size. Z: "(not joined)". | Assigned but in neither list, named, with minutes since launch. | Small |
| See who left | None documented. | `latestEndTime` set and not in the main call: "Ana left Room 2 at 10:14". | Small |
| See who's talking | F: talk time grades, Listen. Z: audio icons. | Nothing, by decision and by API. Rooms have no talk time. | None |
| See what they've written | F: workbook progress, Questions, All Answers. | Workbook answers as saved (15 s), the room board's step, model copies, a document's link. A per-question row: how many rooms have answered. | Medium |
| See who's stuck | F: none documented (patent only). Z: Ask for Help. | Ask your leader to come (seconds), and a room with nothing new for five minutes. | Built; restyle |
| See time left | F: countdown, Add 1 min. Z, T: timer. | The room clock, with add five minutes. | Built |
| Send a message | Z: broadcast. T: announcement. | To every room or one room. | Built |
| Visit | F: Visit, visible. Z, T: join. | Visit opens the room's call in a new tab; the room's panels say the leader is there. | Built; add "is visiting" |
| Move someone | F: drag. Z, T: move. | Move row; their panel shows the new room within 15 s; they change calls themselves. | Built |
| Bring a room's work up | F: feature a group's document or people. | Each room's work on stage (people and workbook), plus a room choosing what it shows. | Built; extend |

## A proposed design

During breakouts, the main call's stage turns into **The rooms**: one card
per room in a grid that fills Meet's stage, and the leader's panel keeps
the controls and the private signals. When people come back, the same
cards become the debrief, so the view the leader watched is the view the
class talks over.

```
 THE ROOMS                                    7:40 left   [+5 min]
 +---------------------------+  +---------------------------+
 | Pricing                   |  | Room 2                    |
 | What would you charge,    |  | What would you charge,    |
 | and why?                  |  | and why?                  |
 | Ana  Ben  Kofi            |  | Mei  Sam  (Lee not yet)   |
 | Q1 "Per seat, because..." |  | Q1 "Free, then..."        |
 | Q2 ...                    |  | Q2 -                      |
 | Board: step 3 of 4        |  | Board: step 1 of 4        |
 +---------------------------+  +---------------------------+
 Questions answered:  Q1 2 of 2 rooms   Q2 1 of 2 rooms
```

The leader's panel holds what only the leader needs: each room's line with
"3 of 3 in the call", anyone missing or gone ("Lee not in any call yet"),
"Kofi is in the call without Human Shaped open", Asks you to come with Go
(which opens the room in a new tab and tells the room), a quiet room, the
recording state, Move, and the message with its To picker.

**Why the stage.** The main call is nearly empty during breakouts, so its
stage is, in effect, the leader's big screen: Meet's full width, no tab to
switch to, and nothing new to sign in to, since the panel already holds
the token and the rooms' data and sends the stage what to draw, as it
does for Each room's work. A separate tab (`/rooms/?s=`) is the strongest
second choice for a leader with two screens, but it would need its own
Google token, and switching between it and Meet is the very hunt a
leader in a live class cannot afford. The side panel alone is too narrow
for more than a list, which is what it is today.

**What it improves on Forum.** Forum's cards grade groups by how much
they talk, and its Listen hears a room without telling it. Ours shows what
groups are thinking and making (their answers, their step on the board,
the model they changed) and never a microphone; a visit is always seen;
and the room's own card on the stage is the thing the class discusses
afterward, so the work, not the watching, is what the view is for. The
stage shows only what the whole class will see at the debrief anyway,
while who is missing, quiet, or asking stays in the leader's panel. Meet's
participant list closes the one gap our signals leave: it names someone
who joined the room's call but never opened Human Shaped, which is
exactly the person a leader would otherwise miss.

## Questions for Ben

1. **During breakouts, where should the view of every room live?**
   (a) On the main call's stage, which only the leader and early returners
   see while rooms run, and which becomes the debrief when everyone comes
   back (recommended). (b) On its own page in a browser tab, for a second
   screen. (c) Both, the same view in each.

2. **Should each room's line count people who are in its call but have not
   opened Human Shaped?** (a) Yes: read Meet's own list of who is in each
   room's call every twenty seconds and show them by their Meet name until
   they open the panel (recommended). (b) No: count only open panels, as
   today.

3. **At the debrief, who chooses what of a room's work goes on the
   stage?** (a) Each room marks one thing it wants to show, and the leader
   puts it up (recommended). (b) The leader picks from everything every
   room made. (c) Everything every room made, side by side.

## Not confirmed

- That an ongoing conference's participants appear within seconds: Google
  documents filtering active participants but gives no freshness. Measure
  in a real call before promising "every 20 seconds".
- That the leader counts as the "organizer" of a room's conference when
  they never join it. The space owner should be, but the docs do not say.
- Forum's Group Preview contents (video or documents), its broadcast, and
  its help request are not in the current help pages.

## Sources

- Minerva: [Breakout Control Room and Tabs](https://help.minervaproject.com/en/articles/4296139-breakout-control-room-and-tabs),
  [Workbooks in Breakouts](http://help.minervaproject.com/en/articles/6602661-workbooks-in-breakouts),
  [Featuring a Breakout Document](https://help.minervaproject.com/en/articles/6503538-featuring-a-breakout-document),
  [Metrics Dashboard](https://help.minervaproject.com/en/articles/5687853-using-the-metrics-dashboard),
  [Assessing Breakouts](http://help.minervaproject.com/en/articles/7266049-assessing-breakouts),
  [US9961119B2](https://patents.google.com/patent/US9961119B2/en).
- Zoom: [Managing breakout rooms](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0062540),
  [Community: monitoring rooms](https://community.zoom.com/t5/Zoom-Rooms-and-Workspaces/Monitoring-multiple-breakout-rooms-simultaneously/m-p/4278).
- Teams: [Use breakout rooms](https://support.microsoft.com/en-us/office/use-breakout-rooms-in-teams-meetings-7de1f48a-da07-466c-a5ab-4ebace28e461),
  [In class meetings](https://support.microsoft.com/en-us/education/create-and-manage-breakout-rooms-during-class-meetings).
- Engageli: [Tables view](https://support.engageli.com/hc/en-us/articles/43660381648539-Live-Classroom-Views-Tabs-Tables).
  Class: [Enhanced breakout rooms](https://www.class.com/blog/class-adds-enhanced-breakout-rooms-to-zoom).
  Gather: [Private areas](https://support.gather.town/hc/en-us/articles/15910385713684).
  Kumospace: [Navigation](https://www.kumospace.com/help/navigation).
  Google Meet: [Breakout rooms](https://support.google.com/meet/answer/13054147).
- Meet REST API: [Conferences](https://developers.google.com/workspace/meet/api/guides/conferences),
  [Participants](https://developers.google.com/workspace/meet/api/guides/participants),
  [conferenceRecords.list](https://developers.google.com/workspace/meet/api/reference/rest/v2/conferenceRecords/list),
  [participants.list](https://developers.google.com/workspace/meet/api/reference/rest/v2/conferenceRecords.participants/list),
  [Usage limits](https://developers.google.com/workspace/meet/api/guides/limits),
  [Scopes](https://developers.google.com/workspace/meet/api/guides/authenticate-authorize),
  [Overview](https://developers.google.com/workspace/meet/api/guides/overview).
