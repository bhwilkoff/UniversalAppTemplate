# Lessons, and how to ask

<!-- Written by Claude, awaiting the owner's review. -->

Four attempts at removing the black specks that drifted across a 3D
trading card had failed when the agent on BOBA Playbook finally stopped
fixing. It asked a second agent, with no stake in the failed attempts, to
read the code and find the cause. The answer came back in ten minutes, and
the fix was one line.

**How you ask changes what comes back.**

We want you to start with what these apps already paid to learn. Each
lesson below says what happened, then what to ask for, with a short
prompt to rewrite in your own words. The prompts are for a made-up app, a
tool library where neighbors lend one another ladders and drills, so that
you can see their shape without anybody's project in the way.

They come from a handful of apps, not from an experiment, so none of them
promises you a result. For the everyday moves in the words that were
really typed, read [Talking to your agent](../path/talking-to-your-agent.md).

## Write: before anything is built

### Name the wish, the source, and what done means

*What happened.* Tidbits Trivia began on June 16, 2026, with one
description: a trivia game, built from Wikipedia's facts, with a working
iPhone version by the end of the session. Three more prompts later, that
same night, it played on an iPhone, an Apple TV, an Android phone, and the
web.

The wish leaves the agent room to find a better answer than yours. The
source keeps it from making up the data, and the finish line tells it
when to stop.

> I want my neighbors to see which tools they can borrow today. The list
> lives in our shared spreadsheet, so read it from there and never make up
> an entry. We are done when I can open the page on my phone and find a
> ladder.

### Send it to what is already written

*What happened.* In September, the agent on Archive Watch worked out from
scratch how to wake an Apple TV and install a build. The steps, and the
tools for them, were already in the repository.

An agent starts every session having forgotten the last one. So, ask what
it found before you ask what it plans.

> Before you plan this, look through our docs, decisions, and tools for
> anything we already have for sending reminders. Tell me what you found
> and what you will reuse.

### Say who will read it, and what they need to decide

*What happened.* The first page we built to watch over all the apps
quoted the agents' own notes, word for word, and the person it was for
could not tell what any of it asked of him. It was rebuilt around one
grid, with a row for each app, and the jobs waiting on him were rewritten
as plain sentences.

> This page is for the volunteer who opens the shed on Saturday. In one
> look, she needs to know which tools are late and whom to call. Leave out
> anything that does not help her do that.

### Ask for choices, then choose

*What happened.* On September 25, six product decisions for Archive Watch
were waiting on one person. Asked for as questions with options, they
took six short answers, and each answer was written down as a decision.

> List what you need me to decide, one question at a time, with two or
> three options and what each one costs. Put the one you would pick first,
> and say why. Decide the rest from our written rules.

## Play: while it works

### Ask for proof from outside the app

*What happened.* Build after build of Archive Watch was reported as
fixing the captions on Apple TV, because the app's own log said they were
right. On the actual television they were still wrong. The rule that ended
it was that a fix counts only when something other than the app has seen
it, such as a picture of the screen.

> Fix the due date that shows a day early. Then open the page the way a
> neighbor would, take a picture of it, and tell me what the picture shows.
> If you could not look, say so.

### After two failed fixes, ask for the cause

*What happened.* This is the story of the black specks. Every failed
attempt had been a reasonable guess, and nobody had yet seen the cause.

A third correction in the same conversation usually buys a third guess. A
fresh agent, told what failed, has no guess to defend.

> Two fixes for the double booking have not worked. Stop changing code.
> Have a fresh agent trace one booking from the tap to the saved record,
> tell it both fixes and how each failed, and bring me the cause with the
> evidence before you try again.

### Ask to see the test fail

*What happened.* On December 22, we broke the code on purpose in seven
apps to see whether their tests would notice. They caught 75 percent of
the broken rules, but only 14 percent of the broken screens and 2 percent
of the changed sentences. Since then, a new test has to be seen failing
before it counts.

> Write a test for this: a tool that is already out cannot be borrowed
> again. Then break that rule on purpose and show me the test failing. Tell
> me what we would do if it failed for real.

### Ask how it knows that something is impossible

*What happened.* A note in Archive Watch said that a page in Amazon's
developer console did not exist, and told the next agent not to look
again. The page was one menu over. Amazon's reports stayed out of reach
for five weeks because of a setting that took two clicks.

> You say the calendar cannot send reminders. Show me where you looked and
> what you tried. If the answer is still no, write down how you checked,
> the date, and when to check again.

## Keep it going: when you are not watching

### Turn a repeated correction into a rule, and the rule into a check

*What happened.* The word "programme" turned up on a label in Archive
Watch, and the builder was sure there was already a rule about American
spelling. There was no such rule. So the agent wrote one, along with a
test that reads every word a person can see in the app.

A rule in your head does not exist for the agent. A rule in a file can
still be missed, but a check that fails is hard to walk past.

> This is the second time I have asked for full names instead of
> initials. Write it down as a rule, with the reason and today's date. If a
> test can catch it, add the test and show me that it does.

### Give long work a list and an end

*What happened.* In August, a loop on Tidbits Trivia kept running the same
checks, and from the outside nobody could tell whether anything new was
happening. It was stopped until it could say what it was doing.

> Go through every button on every screen, using a list you write first.
> Fix what is plainly broken. After each round, tell me what changed, what
> you saw working, and when the next round starts. Stop when the list is
> done, or when two rounds in a row find nothing new.

### Say what to leave alone

*What happened.* On Ear Drama's first build night, several agents worked
at once on one laptop. One of them opened an iPhone simulator and stalled,
everything else stalled behind it, and a scheduled round ran three hours
late. Their instructions now say what not to start, and what to shut down
before they report.

> Work only on the search page, and leave sign-in alone. I am using this
> computer, so run one heavy job at a time and give every wait a time limit.
> Before you report, stop everything you started and tell me it has stopped.

### Have it check its own list

*What happened.* In December, the notes for four apps seemed to hold
sixty-five things waiting on the builder. Checked one at a time, only
eleven could be confirmed. The rest were finished, had been misread, or
could not be checked at all.

> Check each item on the waiting list against the real thing, not against
> our notes. Remove what is done, date what is still true, and tell me
> which ones you could not check.

## Publish: when it meets people

### Keep the words that should be yours

*What happened.* One app's automatic posts went out 187 times in a week
and drew 13 likes. A single post that the builder wrote himself, in one
community, moved that day's store visits by an amount we could measure.

The agent can gather the facts, find the places, and catch the typos. The
reason a neighbor should care has to come from you.

> I am writing the note that tells our street about the tool library. Do
> not write it for me. Ask me three questions that would help me say why it
> matters, then point out anything in my draft that is unclear or untrue.

## A request, before and after

This is the kind of prompt all of us send when we are tired:

> The late reminders are broken. Fix them.

And this is the same request, once the lessons above have had a turn:

> Reminders for late tools went out twice this morning, on Android only. I
> want each neighbor to get one, on the day a tool is due. Read what we
> decided about reminders first. Find the cause before you change anything,
> and leave the sign-up emails alone. We are done when you have shown me one
> reminder arriving on a real phone, and a test that fails when two go out.

It says what was seen and where, what we want, what to read, what not to
touch, and how we will both know. You will not need all of that every
time, and a one-word fix deserves a one-line prompt. It also takes longer
to write, which is the cost of asking this way. But, the thinking has to
happen somewhere, and it is cheaper before the work than after it.

## Where these are written down

- The caption, test, Amazon, and laptop stories:
  [How we engineer](../ENGINEERING-PROCESS.md),
  [Autonomous development loops](../AUTONOMOUS-LOOPS.md), and
  [What a test is for](../TESTING.md).
- The waiting list and the posts:
  [Running a fleet of apps](../FLEET.md). The page that was rebuilt is in
  that fleet repository's own design notes.
- The black specks: the `3d-feature-debug-loop` skill.
- The first night, the six decisions, and the loop:
  [Talking to your agent](../path/talking-to-your-agent.md).
- The Apple TV: [Working with AI](../path/08-working-with-ai.md). The
  spelling rule: [Why we build](../path/00-why-we-build.md).

When your own app teaches you one of these, add it here the same way:
what happened, what to ask for, and a prompt short enough to rewrite.

Be ready to show one request you rewrote, and what came back.
