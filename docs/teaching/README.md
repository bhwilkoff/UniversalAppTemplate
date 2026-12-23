# The session guides

<!-- Rewritten on December 8, 2026, at Ben's request, for the five-part
hour and the week-by-week method humanshaped.org teaches. -->

Leading a cohort is teaching a method, one hour at a time. When we asked
what helps a new leader run a small online group well, the programs that
have done it for years gave the same answer: a short page for each
session that turns the material into an agenda, and a first session
taught beside someone who has done it before. These pages are the first
half of that answer, and [`COURSE.md`](../../COURSE.md) has the second.

**One page for each session.**

## What we want

We want someone who has never run a cohort to be able to open this
week's page an hour before the session and run it well, without being
an expert in building apps or having built any of the apps the method
came from. A leader here does not need every answer about Xcode or
Google Play. The job is to keep the session's shape, to teach the
week's one move from the method, to read what people write, and to
notice who needs a word, and that is what every guide is built around.
So every week's page opens with the same five things: the stage, the
move, the moment to show, what to listen for, and the challenge.

| Session | Leads with | Stages, and the move | Guide |
|---|---|---|---|
| Prep | Publish | Getting set up, then Showing your work: your app has its own address, and you open it on another device | [Prep](before.md) |
| Week 1 | Write | 00 and 01: start from a problem in your own life, and write down what you value before anything gets built | [Week 1](week-1.md) |
| Week 2 | Play | 02 and 03: decide what the people who use it deserve on each device they carry, and hold the work to that | [Week 2](week-2.md) |
| Week 3 | Play, then publish | 04 and 05: you decide when it works, and you decide by seeing it | [Week 3](week-3.md) |
| Week 4 | Publish, then write | 06 and 07: build with the people it is for, and keep it running once they rely on it | [Week 4](week-4.md) |
| Week 5 | Publish | 08, and what the next builder should not have to learn: write down what you learned, as a rule someone else can check | [Week 5](week-5.md) |

Each session opens its week. It is where the challenge from the week
before gets shown, and where the move for the week ahead gets taught,
so every guide looks back at one challenge and forward to the next
pair of stages.

<!-- Written by Claude, awaiting the owner's review. -->
One page here is for everyone, in a cohort or not:
[Lessons, and how to ask](lessons-and-prompts.md) says what building these
apps taught us about prompting an agent, with a short example for each
lesson.

## Before your first cohort

Co-lead one session of someone else's cohort first. Take the parts you
are most comfortable with (the plans and the questions are a good start)
and watch how the other leader teaches the move and keeps the clock.
Then read [`COURSE.md`](../../COURSE.md) once, the stages your cohort
will reach, and [Showing your work](../path/showing-your-work.md),
because the turn it describes is the center of Try each app.

## The shape of every session

Every session is one round of the method, with other people's hands on
the app, and it runs the same five parts every week, in 60 minutes:

1. **Your plans from last week** (6 minutes). Each person says what they
   set out to do and what actually happened. The commits already know,
   so it stays short.
2. **One lesson from the method** (8 minutes). The leader teaches the move
   from this week's stage, with one real moment from an app that taught
   it, and ends on the week's challenge, the stage's "Be ready to..."
   line.
3. **Try each app** (30 minutes). People open one another's apps on
   their own devices, as the person each one is for. The builder says
   the one thing they want to know, and everyone says what they did
   before they say what they think. The whole call does this by
   default, picked from a queue; groups of three only from eight
   learners.
4. **Plan your next week** (10 minutes). What each person will try,
   what they will change, and how they will know it worked, in their
   own words, then handed to their agent. The clock protects this part.
5. **Your questions** (6 minutes), private, read by the leader before
   next time.

A longer session keeps the same five parts and stretches them (75
minutes runs 8, 10, 38, 13, and 6), with no break.
[`leading-a-session.md`](leading-a-session.md) is the leader's guide:
preparing from each person's repository and answers, teaching the move,
what goes on the stage, the rules for every word on it, and what to
press in the add-on.

The same scenes are in [`runs-of-show.json`](runs-of-show.json), and the
hub makes every new cohort's sessions from that file, choosing the
version that matches the cohort's session length, so a leader opens each
session's page to a plan that matches its guide and can change any
scene, before the session or during it. Each guide's tables are written
from the file by `tools/teaching_tables.py`. Each guide also says what to
watch for, the week's task and the evidence it leaves for the
credential, and which pages of the [stuck library](../stuck/README.md)
to point people to.

When time is short, every part gives up a minute before the next round
does, because Plan your next week is what turns an hour into a week of
work, and Your questions is how you find out what the session actually
taught.

## When the cohort works in groups

In a cohort of eight or more, Try each app can run in groups of three.
Put the steps of a turn on screen in every group's room as well as the
main one, and ask one person in each group to keep time. When you visit
a group, say so as you arrive and tell them to carry on, so nobody
stops to perform for you. You are listening for what the week's guide
names, and for one thing that comes up in more than one group, which
you name for everyone when the groups come back, before the next round.

When a group is stuck, ask which move it is stuck in (writing, playing,
or publishing) and point them to that page of the
[stuck library](../stuck/README.md), which starts every entry with a
question to ask yourself before anyone fixes anything. A stuck moment
the library does not have yet is worth writing down, with the person's
permission, so that it can become the next entry.

## After every session

1. **Read every answer before the next session.** Every question, from
   everyone. Then write two sentences: what you heard, and what you will
   change because of it. Those two sentences open the next session.
2. **Reach out within two days** to anyone who missed the session or
   brought nothing back, privately and kindly. A message like this one
   is enough:

   > I missed you at this week's session, and I hope the week has been kind to you.
   > Your group is still yours, the recording is up, and if you want to
   > show me where your app got to before next week, I would love to see
   > it. And if the next few weeks are not the right time, that is all
   > right too, and you can say so.

3. **Notice the second "not yet."** When someone says "not yet" about
   the same stage for the second time, ask them for fifteen minutes
   before the next session, and look at the app together.
4. **Do the week's own step,** which each guide names.

## What a leader never does

The course is ungraded on purpose, so a leader never scores anyone,
counts cameras or attendance, ranks one app above another or compares
them, or asks an AI to summarize the people in the cohort for them.
Feedback stays private until the person shares it. Nor does a leader
tell anyone to use their agent less. The course asks people to keep the
deciding and the judging, and the agent can do everything else.

## Where these came from

The weekly page for each session comes from P2PU's facilitator guides,
and co-leading first comes from The Carpentries, whose instructors
co-teach a first workshop. The rest of the sources are listed in
[`COURSE.md`](../../COURSE.md), under "Where these came from."

Open this week's page, and teach it.
