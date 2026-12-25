# Lessons from the apps

<!-- Written by Claude, awaiting the owner's review. -->

Four attempts at removing the black specks that drifted across a 3D
trading card had failed when the agent on BOBA Playbook finally stopped
fixing. It asked a second agent, one with no stake in the failed
attempts, to read the code and find the cause. The answer came back in
ten minutes, and the fix was one line.

**How you ask changes what comes back.**

We want you to start with what these apps already paid to learn. Most of
it is in [the method](https://humanshaped.org/path/), so this page holds
only what the stages do not say yet: seven lessons, each with the moment
that taught it, the move, and a short prompt to put in your own words.
The prompts are for a made-up app, a tool library where neighbors lend
one another ladders and drills, so that you borrow the shape and never
the app.

These come from a handful of apps, not from an experiment, and none of
them promises you a result.

## What the method already teaches

Go here first. Each page has the real prompts, as they were typed.

- Starting an app, with the wish, the source, and what "done" means:
  [The first prototype](https://humanshaped.org/path/01/).
- Saying what you see, asking for choices, and refusing a limit that is
  not real: [Talking to your agent](https://humanshaped.org/path/talking-to-your-agent/).
- Asking for proof with every "fixed":
  [Seeing it work](https://humanshaped.org/path/04/).
- Giving a long job a list and an end:
  [Keeping it running](https://humanshaped.org/path/06/).
- Turning a correction into a rule, and a rule into a check:
  [Working with AI](https://humanshaped.org/path/08/).
- Anything that has stopped you tonight:
  [When you are stuck](https://humanshaped.org/stuck/).

## Write

### Say who each screen is for, and what they decide there

**The moment.** The first page we built to watch over all the apps
quoted the agents' own notes, word for word, and the person it was for
could not tell what any of it asked of him. It was rebuilt around one
grid, with a row for each app, and the jobs waiting on him were rewritten
as plain sentences.

**The move.** Your "why we build" paragraph says who the app is for. One
screen usually has a narrower reader, in the middle of something, with
one thing to decide.

> This screen is for the volunteer who opens the shed on Saturday. In one
> look, she needs to know which tools are late and whom to call. Leave out
> anything that does not help her decide that.

## Play

### Send a second agent to find the cause

**The moment.** This is the story of the black specks. Every failed
attempt had been a reasonable guess, and nobody had yet seen the cause.

**The move.** When a fix has failed twice, the method says to
[stop and build a check](https://humanshaped.org/stuck/playing/same-bug/).
Once you have the check, send in a second agent that did not make the
first two guesses, and tell it how each of them failed.

> Two fixes for the double booking have not worked, and we now have a
> check that shows it. Stop changing code. Have a fresh agent follow one
> booking from the tap to the saved record, tell it both fixes and how
> each one failed, and bring me the cause with the evidence.

### Break a rule, a screen, and a sentence

**The moment.** On December 22, 2026, we broke the code on purpose in
seven apps to see whether their tests would notice. They caught 75
percent of the broken rules, but only 14 percent of the broken screens
and 2 percent of the changed sentences.

**The move.** Stage 04 says that a test is not a test until you have seen
it fail. Try it on the parts a person sees and reads, because those are
the parts our tests were missing.

> Break three things on purpose, one at a time, and put each one back: the
> rule that a borrowed tool cannot be borrowed again, the layout of the
> tool page on a phone, and the words of the late reminder. Tell me which
> ones our tests caught, and what we would do if each one broke for real.

### Say what to leave alone, and what to shut down

**The moment.** On Ear Drama's first build night, several agents worked
at once on one laptop. One of them opened an iPhone simulator and stalled,
everything else stalled behind it, and a scheduled round of work ran three
hours late. An agent's instructions there now say what not to start, and what
to stop before it reports.

**The move.** Stage 04 asks the agent to leave the room as it found it.
Your computer is a room, too.

> Work only on the search page, and leave sign-in alone. I am using this
> computer, so run one heavy job at a time and give every wait a time
> limit. Before you report, stop everything you started, and check that it
> stopped.

### Run it once where it will really run

**The moment.** A weekly job that reviews waiting changes had worked on
the computer where it was built. Its first real run in the cloud got
through one step and failed at the next, because the cloud refused a kind
of request the computer had always allowed. No run at home could have
shown us that.

**The move.** Before you leave anything on a timer, watch it work once in
the place it will live, and read what it did rather than whether it
turned green.

> Before the late reminders go on a schedule, run the job once in the
> cloud, where it will really run. Show me what it read, what it sent, and
> anything it could not do.

### Have it check its own list

**The moment.** In December, the notes for four apps seemed to hold
sixty-five things waiting on the builder. Checked one at a time, only
eleven could be confirmed. The rest were finished, had been misread, or
could not be checked at all.

**The move.** Asking the agent
[what it is waiting on you for](https://humanshaped.org/path/08/) is a
good habit. But, the answer comes from its notes, so ask it to check the
notes before you spend an evening on them.

> What are you waiting on me for? Check each item against the real thing
> before you tell me, not against our notes. Remove what is done, date
> what is still true, and say which ones you could not check.

## Publish

### Ask it for questions, not for your words

**The moment.** One app's automatic posts went out 187 times in a week
and drew 13 likes. A single post that the builder wrote himself, in one
community, moved that day's store visits by an amount we could measure.

**The move.** The words people read should
[come from a person](https://humanshaped.org/principles/#13-the-builders-own-voice).
The agent can still help you find them, because it can ask, and it can
catch what is unclear.

> I am writing the note that tells our street about the tool library. Do
> not write it for me. Ask me three questions that would help me say why
> it matters to me, one at a time. Then read my draft, and point out
> anything that is unclear or untrue.

## One request, before and after

This is the kind of prompt all of us send when we are tired:

> The late reminders are broken. Fix them.

And this is the same request, with the
[three lines](https://humanshaped.org/stuck/) the method asks for (what
you were trying to do, what you expected, and what you saw), and then what
to leave alone and what will count as proof:

> I returned a drill this morning, on my Android phone. I expected no more
> reminders, and two arrived at noon. Before you change anything, tell me
> what you think is happening and what we should check first. Leave the
> sign-up emails alone. We are done when you have shown me a returned tool
> that sends nothing, on a real phone, and a test that fails when one does.

It takes longer to write, which is the cost of asking this way, and a
one-word fix still deserves a one-line prompt. But, the thinking has to
happen somewhere, and it is cheaper before the work than after it.

## Where these came from

The full stories are in [Autonomous development loops](../AUTONOMOUS-LOOPS.md)
(the laptop), [What a test is for](../TESTING.md) (the broken screens),
[Running a fleet of apps](../FLEET.md) (the weekly job, the list, and the
posts), and the `3d-feature-debug-loop` skill (the black specks). The page
that was rebuilt is in the fleet repository's own design notes.

When your app teaches you something the stages do not say, write it down
the same way: the moment, the move, and a prompt short enough to rewrite.

Be ready to show one request you rewrote, and what came back.
