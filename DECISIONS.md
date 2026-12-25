# humanshaped.org decisions

Ben's answers of October 2, 2026, to the launch questions in
`research/README.md`, recorded as rules. `VISION.md` is the why; this
page is the what. Each entry leads with the rule.

## The system, not the first cohort

**A cohort is content, created by a teacher in the hub.** It has
classes (sessions), members, groups, and metadata (dates, time zone,
session length, size, status). Nothing about cohort 1 is hard-coded.
**Why:** Ben wants the system adaptable from the first day. **How to
apply:** every cohort detail is data a teacher edits, never a constant.

## Who it is for

**Adult creators who have never built an app** and want to solve
human-shaped problems. School-aged cohorts are possible later, not the
target. **How to apply:** write for adults new to building; no minors'
flows at launch.

## AI tools

**Students bring their own AI.** Each student invests in whatever lets
an agent work on their GitHub repository, from local models to Claude or
Gemini subscriptions. The course shows the cheapest workable ways and
never requires one vendor. OpenAI is not recommended.

## Community

**One `humanshaped` GitHub organization holds all conversation.**
Cohort conversations are private to the cohort by default; a cohort may
choose to open them.

**No covenant.** Ben, October 2: a covenant is "incredibly heavyweight
for something that we are trying to keep light and adaptable." How we
treat one another rests on the principles and on Ben's Educational Model
Spec (https://github.com/bhwilkoff/educational-model-spec), said plainly
where people meet, not in a code of conduct.

**The organization exists:** github.com/humanshaped, contact
Ben's own address.

**Teachers:** Ben only at launch, then people he invites. A request form
comes later.

**Groups:** pairs, trios or small groups, easy to change, and visible to
the students: each person knows their partners and what the partnership
expects.

**Visibility inside a cohort:** classmates see each other's
repositories and their commits and progress from inside the portal, the
upcoming meetings, and the current week's scope of work.

**Alumni:** the credential gives access to finished cohorts (not live
ones) and makes the holder eligible to mentor newcomers.

## Data

**Students own their data, on GitHub.** The hub owns only what students
choose to share while in a cohort. After someone leaves, the hub owns
nothing of theirs, and never owns their software. Storage is in the US.
**How to apply:** read from GitHub with the student's permission rather
than copying; store only membership and what was shared; leaving removes
it.

**Database:** Supabase (Ben's one existing project is BOBA, so there is
room). Cloudflare Workers for anything Supabase cannot do, and as the
fallback.

## Live sessions

**meet@humanshaped.org is the service account for every system.**
humanshaped.org is a secondary domain on Ben's Google Workspace for
Education, and meet@ is its own account, separate from Ben's, so nothing
depends on his personal login. It hosts every session. Build a tool for
creating the events and checking they work; Ben will grant Google admin
access where settings need it.

**Sessions are recorded by our own tool, at $0,** and stored on Google
Drive, always available to the cohort's members. Meet's built-in
recording needs a paid license on this edition, so it is out. **Why:**
"the goal is for this to cost $0 in ongoing costs." **How to apply:**
never propose a paid seat or license; find the $0 path.

**Checks for understanding in every live session,** and frequent
discussion or demonstration points throughout the coursework, on the
site and in the template.

**"Explain it back" is about decisions, not code.**

## The directory and the declaration

**The directory.** Apps built in a cohort are included automatically.
Apps whose repository was made from the template are automatically
considered. Only people who did not use the template but build by the
principles apply. Ben curates the directory himself, so there are no
rules for policing it.

**Declaring software human-shaped means meeting a set of specific
principles,** as Value Based Engineering does, drafted from what the
template has learned, the Educational Model Spec, and the template
itself.

**The event toolkit is for meetups and Human-Shaped Hackathons:**
resources to lead conversations or present with the principles front and
center. It needs strong branding, a logo, and well-crafted language.

## Publishing

**No publishing under a shared account.** Out of scope: people publish
for themselves once they can. The course supports web publishing on
GitHub Pages (and related tools), signing up for the app stores, and
sideloading.

## Design and content

**Explore several site designs.** Polished, and free of every
AI-design habit: it should feel hand-drawn, not algorithmic, and invite
people before it serves machines.

**The site and the template cannot drift.** The site is the visual,
highly polished version of the template's information, extending it for
people who use web pages rather than GitHub.

**Diagrams are designed for people who are not technical.** Ben will
record sessions that show what human-shaped development looks like.

**"Computer-shaped problems" is the movement's shorthand,** credited to
the Bluesky post that started it
(https://bsky.app/profile/mosheroperandi.bsky.social/post/3mgasswgabs23).
The vision runs through the template and the hub.

**The case for the method must be made plainly:** why building this way
is different from, and better than, asking an AI to make you an app.
Archive Watch's public history is a case study. Readers will not know
Ben's apps, so every example carries its context.

**The showcase:** Archive Watch, Tidbits Trivia (including Windows, live
in the Microsoft Store) and Bsky Dreams are current and maintained. BOBA
Playbook is not in active development and stands as the proof point for
large databases, huge numbers of files, camera scanning, 3D on iOS, and
pricing models.

**Ear Drama joins the showcase (Ben, 2026-11-18)** as "one of the apps
that demonstrates Human Shaped Principles": the first app made from the
template on its first day, listed in the directory as `template`, with
its own case study (`docs/human-shaped/case-study-ear-drama.md` in the
template, `/why/ear-drama/`). Its pictures are its own App Store set,
since it is in App Review. It joins the home page's "Working software,
in the stores today" row when its listing is live, and not before,
because that heading would not be true of it yet.

**GitHub skills are taught throughout the cohort.** No "merge as the
ship moment" framing.

## The credential

**Issued from cohort 1 onward. The evidence is the repository.** A web
app pushed live is enough for the credential. Each additional platform
the app is published on adds a level.

## Review on production

**Push to GitHub freely.** Ben, October 2: "I prefer to let things get
reviewed on production, as no one is aware of the domain purchase or
this website yet."

## Scope of change

Ben, October 2: "You can make whatever changes are necessary to get us
up and running with an incredible universal app template and a hub
website at humanshaped.org in order to get people on board with the
Human Shaped movement."

## Showing apps in public (October 3, 2026)

**A student shows their app when they say it is ready, and every
student submits their app by the end of the cohort.** Ben, October 3:
"The student should opt in when they say that the app is ready. But,
every student must submit their app to be included by the end of the
cohort." **How to apply:** the switch on /cohort/ is the student's "it is
ready"; the cohort page and the teacher's view show who has not
submitted yet as the cohort nears its end.

**A teacher can hide an app from public view, and it stays part of the
cohort.** Ben: "It will always be a part of the cohort, but there are
many reasons to not include an app publicly." **How to apply:** hiding
removes it from /apps/ and the feed, never from the cohort's own pages.

**The template's placeholder look can change later, as long as every
platform matches.** Ben, on the slate palette from design-tokens.json:
"I want to make sure that it matches the design of the other surfaces."
**How to apply:** one design-tokens.json, every platform generated from
it, and the parity test keeps them together.

**Teacher moves wait on more research.** Ben was not sure about the
session moves drafted into COURSE.md (pairs or trios, fading the prompt
reading, lessons sent back). Research on online facilitation,
project-, challenge-, and performance-based assessment, and online
social learning comes before the tools that depend on them.

## The arch (October 3, 2026)

**The arch is either the hyphen between "human" and "shaped", or it sits
high in its space, never centered low.** Ben, October 3, on the icon:
"when the arch shows on the emoticon in the center, it looks like a
frown. When it is in the word mark, the arch shows as higher so it reads
as the top of a person's head." **How to apply:** an arch on its own
(the favicon, the home-screen icon, anything new) uses the wordmark's
proportions and sits in the upper part of its frame, with the empty
space below it, so it reads as the top of a head. In the 32-unit
favicon that is ends at y 16 and the top at y 7.5.

*Narrowed October 5, 2026; see "The arch joins, or stands alone" below.*

## Teaching, agents, and events (October 3, 2026, afternoon)

**Adopt the teaching research.** Ben chose to adopt all of the changes
proposed in research/notes/facilitation-assessment-social-learning-notes.md:
the COURSE.md moves (an "Arrive" part that closes the loop on last
week's checks, the builder's question before the three questions, "one
value at work" as its own part, fading the prompt reading through the
cohort's own stuck moments, "Start" instead of "Build", private checks
with "what is still muddy?", "Ready or not yet" against each stage's bar,
trios by default, four social rules said aloud, reaching out within two
days, writing down agreement before acting on an AI review, new teachers
co-leading first) and the five tools in order (one Meet link per group,
closing the loop on checks, the trio protocol on /live/, ready or not yet
on bring-backs, a teachers-only "not seen this week" list). **How to
apply:** drafts for Ben's copy audit; never build points, streaks,
leaderboards, camera tracking, scored quizzes, AI grading, automatic
partner rotation, or a second chat space. (Attendance tracking was on this
list until November 6, 2026; see "A session keeps what happened".)

**AGENTS.md stays under 24,000 bytes.** Antigravity cuts off longer rule
files. **How to apply:** rules and values stay in AGENTS.md; platform
playbooks live in docs it links to.

**The course names Antigravity as Google's route, labeled "may change".**
Gemini CLI is paid-only since June 18, 2026, and Antigravity's free limit
is unpublished.

**Anyone may call an event a Human-Shaped Meetup or Hackathon without
asking,** as long as it keeps the parts the guides name.

## The classroom on Meet (October 3, 2026, evening)

**Open, not private.** Ben: "I'm fine with publishing things privately
for testing. But, the goal is to make things accessible, open, and free.
Keeping things private doesn't really make sense for that." **How to
apply:** private publishing is a test stage only; every add-on and tool
is built to be listed publicly (privacy and terms pages, Google's
review), and anyone teaching or taking a cohort can use it.

**What Ben wants the session to do,** in his words, as the brief for the
Meet work:
1. Breakout groups that are easy (a temporary Meet he launches people
   into and calls them back from, or another way).
2. A collaborative drawing space, or a slideshow easily worked on
   together.
3. As deep a connection as possible with GitHub and the AI agents
   working on each app and repository.
4. Decent analytics for what happens in class, including talk time if
   possible.
5. Easily deciding who is "on stage" and who is observing, ideally with
   several custom layouts that highlight who should be talking.
6. Better use of the chat, which Meet throws away after the meeting.
7. Running other apps inside the meeting, easy to choose among.
8. Listening to, observing, or joining breakout sessions from a
   dashboard.
9. Checking code or getting feedback from his own AI agent during class.
10. Cards and objects on screen ("you have 5 minutes of worktime left")
    with custom text he defines.
11. Recording locally rather than through Google Workspace, and clipping
    moments from class.
12. Following up with individual students based on what they
    contributed and what was discussed.
13. "I do not want a creepy AI recorder to be hovering and 'attending'
    the meeting with us. It should feel safe and joyful throughout the
    session." **How to apply:** no bot participant, ever; anything that
    records or measures is visible, explained, and in the teacher's
    hands, and students can see what is kept about them.
14. A little Human Shaped branding inside Meet, with the cohort's people.

## Notes to students (October 3, 2026)

**Students keep the notes their teacher sends them, can remove any of
them, and the teacher can edit a note to correct it.** Ben: "Students
should be able to keep notes afterwards. They should be able to remove
notes if they wish. And notes should be editable for typos and other
corrections." **How to apply:** notes are not deleted when a cohort
finishes or the student leaves; the author can edit the words, and an
edited note says so.

## The live classroom, after the first test call (October 4, 2026)

Ben tested the Meet add-on in a real call as meet@ and wrote:

> 1. The Main stage seems to work well, but I don't like that I cannot edit things within the sidebar to display on the main stage.
> 2. The connection betweeen the "full live page" and the live session don't entirely make sense to me. I like the idea of having a course/class page that you can keep coming back to, but for a live session (and it might make sense to prep the session on that page from the teacher perspective, but the interactivity should happen within the session iteself rather than on a separate page. Can we create a "teacher view" for the Human Shaped add on and a Student view as well and all of the components be fully visible (from the full live page) within the add-on?
> 3. I like the metaphor of a timeline for live classes. The expectations are easy to understand since synchronous events are based upon things happening at a particular time. It might make sense to have it show linearly as we progress through the session. This way, we don't get bogged down in the different items (Now, Queeu, Checks, etc. - What do they mean individually? Does it actually make sense for them to be separate? Or, perhaps the different functions simply need to be explained better.)
> 4. I really like the idea of asking questions and having them display on the screen. I like the way that you can either use the built-in questions or choose your own, but I'd like to be able to set up questions ahead of time and select from them (perhaps the course page should allow for teachers to prep questions ahead of time). I'd also like to see more robust question types and the ability to do more sophisticated editing of the questions in the moment. However, answering on the cohort's live page is pretty wonky instead of answering in the Meet interface or the sidebar.
> 5. The board seems extremely disconnected from the add-on as well. I love the idea of using the board for collaboration, but if it opens in a separate window, it does make it harder. Is there any way that we can let folks interact with the board within the Meet interface?
> 6. The rooms seem very cool, but it seems overly conveluted to both create the rooms, launch people into them, and call people back. I'm not really sure what the different steps of the rooms mean and what I'm doing by puttin them into those steps. How do the rooms get generated and how does my "main stage room" interact with them (calling them back, putting them into a different step, etc.)? What kind of tools do the students get within their rooms that would help them to present to one another and discuss things that I've laid out for them.
>
> Overall, we need a MUCH better sidebar interface that allows for multiple different controls for during the live event, we need a much more robust class page that allows for laying out content (almost like a class builder interface that can decide what will show up in the sidebar for a given session), and we need better interactions betwen the different elements of the class including the Board, the main stage, the rooms, the content being displayed on the main stage and in the rooms, and the ability to control all of these elements easily (turning things on and off) with a consistent metaphor that functions throughout (i.e., Main Stage, Rehersal Room, Presenter, Audience, Run of Show, Acts, Scenes, etc.). The goal is for us to be able to set up the class ahead of time, run the class adaptably with a fully intuitive interface, and follow up from class afterwards with each of the individual students.

What this decides: the session is prepared ahead of time on the class
page, run entirely inside Meet (a teacher view and a student view of the
add-on, with everything /live/ has), and followed up afterwards; one
timeline-shaped metaphor runs through all of it. The design is in
research/notes/run-of-show-design.md.

## Google sign-in beside GitHub (October 4, 2026)

Google lists a Meet add-on publicly only if it offers Google's One Tap
sign-in to someone who is not signed in (tools/meet-addon/LISTING.md).
Asked how to handle that, Ben chose "Add Google sign-in": inside Meet,
people sign in with Google in one tap, and the first time they link their
GitHub account in a small window, so GitHub stays the identity for
repositories and discussions. The Google sign-in client lives in the
`human-shaped` Cloud project, at no cost.

## The vocabulary, and who offers the site (October 4, 2026)

Ben on the run-of-show vocabulary: "The vocabulary does feel right,
although I'm not totally sure about 'board scenes'. Maybe 'Design
Stage' is better?" So the board scene is the **design stage**, beside
the main stage. Every other word in research/notes/run-of-show-design.md
stands.

The site is offered by Learning is Change, Inc., the entity on Ben's
app store accounts; /terms/ and /support/ say so. Its street address goes
to the stores' developer forms only, never on the site or in this
repository (Ben, October 6: "please take my address off of the
webpage"). The Gmail account for
testing as a student is kept in ~/.humanshaped/test-student on Ben's Mac,
never in this repository.

## The site's voice and order, after Ben's review (October 5, 2026)

Ben's twelve points on the whole site, as rules.

**Lead with the idea, not the cohort.** "People have to buy into the
concept of what Human Shaped Software is before they can knowingly [say]
if they are on board or not." **How to apply:** the home page opens on
human-shaped software, the principles, and the why; cohorts come after,
as one way in.

**The story starts from software brain, and AI is a tool people wield
for human purposes.** The Bluesky post is "relevant but not essential,"
and the idea is not original: Nilay Patel has long described "software
brain" (https://www.theverge.com/podcast/917029/software-brain-ai-backlash-databases-automation),
seeing every problem as a database waiting to be leveraged. "The goal
in making Human Shaped software is to use AI as a tool, one that humans
should [wield] for human purposes. It should not be used to replace
humans or destroy human creativity," and first drafts are "soul-less
slop" until people work them. "Value-based approaches to using AI are
the only way forward, and it needs to be clear what values every piece
of software should 'wear on its sleeves.'" **How to apply:** credit
Patel for the frame, keep the Bluesky post as a credit for the phrase
only, and say plainly that the values come first.

**Lead with the why, not with what Ben's apps did.** The film notes
example is about why: human-written notes value human contributions,
even when they need correcting. "10,000 movie summaries written by AI
is more efficient, and yet it is a worse experience for the internet
(Dead Internet Theory or 'Google Zero') and a worse experience for
people because it removes the people who actually watched and enjoyed
the movies." "Humanity is inefficient and that is the point. Learning
is inefficient, but we have great tools to make it work better while we
use our values to guide the work." **How to apply:** a principle and
how it shows up in building comes first; a specific app's moment only
when it is the clearest illustration, and never as the headline.

**The method is Write, Play, Publish**, replacing "write it down, prove
it, live with it." "Writing gets it out of my head. Playing makes my
thinking tangible. Publishing is about releasing things into the world
and letting others play. It is about having an authentic audience for
your work." Publishing matters because human-shaped problems "are not
just limited to one person, they tend to be identifiable to many people
and possibly even universal." It is iteration, and the principles drive
how we build. **How to apply:** in the template (README, AGENTS.md,
COURSE.md, stage 00) and on the site, the same three words.

**The arch never frowns.** The folder icon on the home page put the arch
in the middle. **How to apply:** see "The arch" above; every icon puts
the arch at the top of its shape, or leaves it out.

**No meta-commentary, and not one person telling people how to think.**
Copy that summarizes how the site was made, or what Ben told Claude,
does not belong on it. "We are trying to ensure that real people see
themselves in this movement." **How to apply:** the site speaks to the
reader as "you"; "we" means everyone building this way; "I" appears
only in Ben's own signed words (a quote, the principles' byline).
Teacher pages speak to the teacher as "you" and call students
"students." No sentence fragments as statements ("Five weeks, and a week
before them.").

**Sign in just signs you in.** Every "Sign in with GitHub" goes to
/account/, which signs you in and nothing else competes with it.

**Principles over particulars.** People browsing will not know the
apps. Lead with the broader principle and how it shows up while
building. "Once you have identified the 'Human Shaped Problem' you are
trying to solve, you aren't constantly questioning the AI for whether or
not they are solving in computer-shaped ways. The human being involved
is what keeps it human-shaped." **How to apply:** no "How to use the
phrase" checklist; the person in the loop is the safeguard.

**The cohorts page is for people deciding to join.** No teaching-a-
cohort pitch, no notes meant for Claude. "Our code of conduct is baked
into the model itself, the principles we have written out. Anything we
would formalize beyond that would be up to the cohort." **How to
apply:** the principles are the shared agreement; each cohort makes its
own rules.

**Pages that feel alive, and say each thing once.** The apps page needs
real design, with images from the apps themselves. Content lives in one
place and other pages link to it.

**Two marks, no gatekeeping.** "Aligned with Human Shaped": the builder
has written how their software lines up with the fifteen principles.
"Endorsed by Human Shaped": the software started from the template, or
its builder wrote their commitment to the principles; either one earns
it at once. "I don't want to be a gatekeeper on this idea. We want as
many people as possible to align themselves or become endorsed by
answering the principles."

## The home page's claim, the principles' grammar, and the arch (October 5, 2026, evening)

Ben chose the first of three tries (the mockups left the site on November
24, 2026, and are in the git history) (the principles themselves as the picture) and changed its headline.

**The headline centers the builder.** "Apps that wear the builder's
values on their sleeves." In Ben's words: "since we are talking about
humans being the ones doing things, we have to center the builder as
the one who actually holds the values. They are not generic and they
don't mean anything without humans actually believing in them and
making things that utilize the values." **How to apply:** values on the
site belong to a person who holds them and builds by them, never to the
software alone or to the method in the abstract.

**Every principle finishes the sentence "Human-shaped software...".**
Ben: "The whole point of having principles that utilize a parallel
structure is so that you can put 'Human Shaped Software:' at the top and
have all of the verbs start the beginning of each principle. It makes it
so that each one is action oriented from the very beginning." And: "each
principle should finish the sentence 'Human Shaped Software...'"
**How to apply:** wherever the principles appear (PRINCIPLES.md, each
principle's own section, HUMAN-SHAPED-template.md, the home page card,
the sheets), "Human-shaped software:" is said once, as the stem, and
every principle starts with its verb: "Starts from a human-shaped
problem", "Increases what people are able to do". Never repeat the
subject in front of each one.

**The arch joins, or stands alone.** "The Human Shaped 'arch' should
really only be used when it highlights something about either joining
together two things (Human and Shaped) or as a logo that doesn't have
other things connected to it. The way it shows in the design image makes
it look like it is hanging the principles on a hook." **How to apply:**
the arch is the hyphen between "human" and "shaped", or it is the logo
on its own (the favicon, the app icon, a corner of a Meet background).
It is never a head on a drawn person, a hook or handle on a card, a
bullet, or a prefix to other words. Drawn people get round heads.

## Fewer pages, each idea in one place (October 5, 2026, evening)

Ben: "there is now significant overlap between the homepage, 'the
path', 'Why', and 'Principles'. Can you work to consolidate everything
into a smaller number of pages." **How to apply:** each idea has one
full page, and every other page summarizes it in a line or two and
links there.

- **Home** is the pitch: the claim, the principles card, the idea in
  brief, the three moves in brief, the ways in, and the apps.
- **/principles/** is the why and the principles together: the
  computer-shaped problems essay, then PRINCIPLES.md, both read live.
  "Why" left the navigation; /why/ redirects to /principles/#why.
- **/path/** is the method, stage by stage. The week-by-week list lives
  only on /cohorts/.
- "More than asking an AI for an app" and the Archive Watch case study
  are read on GitHub; their old site addresses redirect there.

## Icons by people, the apps' own screens, and nothing said twice (October 5, 2026, night)

**Icons come from people, not from Claude's shapes.** Ben: "I'd much
rather lean on tools like The Noun Project or other human-developed
creative commons or public domain icons rather than ones that you are
drawing out of shapes on your own." **How to apply:** icons come from
Phosphor (phosphoricons.com, by Helena Zhang and Tobias Fried, MIT
License), kept in `assets/icons.svg` with the credit in the file and in
every page's footer. Add an icon by copying its SVG from the Phosphor
package into the sprite; never draw one. The Noun Project is the next
place to look for anything Phosphor does not have, with its credit.

**Show the working software.** Ben: "the screenshots for each of the
apps ... were the actual screenshots from the app store that I had to
submit. These can be used and reused to show the working software."
**How to apply:** the founding apps' store screenshots are copied small
into `assets/apps/` (sources in its README) and drawn by `shotsOf` in
apps-lib.js on every card, every app's page, and the home page's "Built
this way" band.

**The home page's sections each look like their own place,** with their
own background or band, a short head, and cards rather than paragraphs.

**Say each thing once, and never describe the machinery.** Lines that
explained how a page loads ("read from the template each time it opens",
"read live from GitHub", "From its listing in the directory") and the
visible "draft, written with an AI agent" notes are gone. The start page
links to the meetup and hackathon kits rather than retelling them, the
founding apps' status is said once rather than on every card, and the
cohorts page says joining uses GitHub once.

## Active learning in the add-on (October 5, 2026, night)

Ben asked for eight things in the Meet add-on (reactions with keys and
agree or disagree, content shown without screen sharing, who answered
and where people are, attendance, code and agents in the call, richer
chat, badges for skills, and a rooms dashboard on the main stage), read
against the Active Learning Forum chapter (research/notes/active-learning-notes.md).
Some of these come near earlier rules, and his newer, explicit request
wins; each is built the human-shaped way:

- **Attendance** is a live roster of who has the class open, so the
  teacher can welcome whoever is missing. It is never stored, never
  reads cameras, and never becomes a record of absence. This narrows
  "never build attendance tracking": presence while the call runs, yes;
  a register, no.
- **Reactions and stance** are sent by a person, never measured about
  them, and are not stored or counted per person.
- **Where people are on the path** shows only what each person chose to
  share.
- **Chat** stays the cohort's GitHub Discussion; no second chat space.
- **Badges** are recognition for a named skill at a named moment, with
  no points, counts, or ranking.
- **Agents** never join the call. A person's own agent can read the
  class, and what it says reaches others only when that person shares
  it, marked as AI.


## Recognitions in the credential (October 6, 2026)

Asked whether a recognition belongs in the signed credential's evidence,
Ben: "Yes. An in-class recognition would be great to include as evidence
on the final credential at the end of the cohort."

## Human-shaped problems (October 6, 2026)

Ben's own piece, to be used to revise the hub for clarity (his words,
kept as he wrote them; any page that quotes him fixes only obvious typos,
with his review):

> A human-shaped problem is something, really anything, in your life that will in some way make your life better, happier, or more deeply resonant with the universe if you could only solve for it. It is something that is the gentle hum of worry or concern that you have about an area of your life. It is a thing that you wonder and question about often. It'is something that has gone unsolved for months or even years, something that is present in a inawing way. And most of all, it is something that you cannot do yourself. Your current tools and resources are insufficiently up to the challenge.
>
> Good Human-Shaped problems:
> - I do not have time to read books in my life. I need something that fits my way of existing that will still let me enjoy great novels and non-fiction every day.
> - I lack inspiration for what to do with my child to entertain them without screens. I need something that will constantly suggest new things to do that cater to both of our interests.
> - I read a lot of news and "takes" from people online and I even see newsworthy things out in the real world, and I would love a way to chronicle it all into a cohesive narrative, an understanding of how I see things to remind myself why I believe what I believe.
> - I want an easy way to align my political beliefs with who and what I'm voting for when I get my ballot or bote in person.
>
> Computer-Shaped Problems:
> - I want to measure the amount of negative sentiment online for any given public figure.
> - I want to find the best price for my grocery list on delivery apps so that I can comparison shop and combine trips for the cheapest (and least convenient) trips for the delivery drivers.
> - I want to categorize every conversation I have and chronicle them as a way of measuring my impact on others.
> - I want to map socieoeconomic data by neighborhood so that I can use it to choose the optimal route for halloween trick or treating to ensure high-end candy.
>
> Human-Shaped problems see the world as interrelated stories to be told, experienced, and added to.
>
> Computer-Shaped problems see the world as disparate data points to be aggregated, quantified, and leveraged.

## The pitch, and principles that stand alone (October 6, 2026)

Ben, on the home page's first words under the headline: "If anyone can
build their own apps (with AI), it matters even more which apps they
choose to build and how they choose to build them. We exist to ensure
that the future continues to be shaped by humans." The home page now
says it that way, lightly edited for his review, instead of leading
with one principle (writing values down).

Ben, on /principles/: "The principles page should not be the entry
point into the template or a justification for all of Human-Shaped as
an organization. It should be about the Principles themselves." So
/principles/ shows only the fifteen, each drawn the same way, and the
why and what Human Shaped is moved to a new /about/ page.

## Forest and thistle (October 6, 2026, night)

**The palette is forest green and thistle on white, chosen as a pairing no
brand uses.** Ben asked for colors "recognized around the world as
uniquely ours" and not the cream-and-clay look AI-made sites default to.
Every bright single color turned out to belong to someone (pencil yellow
is Caterpillar's exactly), so the search moved to pairings and checked
them against 427 multi-color brand palettes, 3,465 Simple Icons colors,
and 70 hand-checked palettes (research/notes/ai-design-anti-patterns.md).
Ben chose forest `#1F4D3A` with thistle `#DCC4F0` from the families he
liked.

- **Light:** white paper, ink `#162019`, muted `#4E5B55`, a thistle tint
  `#F6F1FA` for tinted sections. `--accent` (links, buttons, focus, the
  arch) is forest.
- **Dark:** paper `#131916`, ink `#E8EDEA`, muted `#C1CAC5`. `--accent`
  is thistle. (Was paper `#0D1E17` and muted `#9DB3A9` until October 9;
  see "A green-black ground in dark mode" below.)
- **The band** is forest in both modes, with white type and thistle for
  its accent. Thistle is never a ground for paragraphs; it is for the
  what is current, stickers, and buttons on dark (Ben: a full lilac
  ground "is incredibly hard to read").
- Only the colors changed in this pass; every shape and position, the
  arch high in every icon included, is as "The arch" above and the brand
  kit say.
- No highlighted words (Ben, later the same night): the thistle
  highlight on "sleeves" read as AI-written and was removed.

## A green-black ground in dark mode (October 9, 2026)

**Dark mode's ground is a green-black, not a green, and thistle is never
small text on forest.** Ben: "I'm a little worried that the green
(Thistle) background is making it hard to read things, especially when
the purple color is present. It seems like it clashes." Every pair
already passed WCAG AA, so the trouble was not contrast. The dark ground
carried real green (OKLCH chroma 0.027 at hue 166) and thistle sits 144
degrees from it, near opposite, so each pushed the other: the page read
greener, the thistle pinker. Dark hints measured APCA Lc 57, below the
75 small text wants, and were green-gray on green. Thistle text on the
forest band (Lc 65) paired two saturated near-opposites, the case that
reads as vibrating.

- Dark: paper `#131916` (chroma 0.011, same hue), surface `#19201D`,
  card `#171D1A`, rule `#28302C`, edge `#747D78`, ink `#E8EDEA`, muted
  `#C1CAC5` (Lc 72). Forest and thistle are unchanged.
- On the band, link text, the stage eyebrow, and the showcase label are
  white; thistle stays as their underline, focus ring, and hover fill.
- Light mode is unchanged (renders identical before and after).

**How to apply:** a colored ground under its near-opposite hue reads as
a clash even at high contrast. Keep grounds close to neutral and let
forest appear as panels and thistle as fills, marks, and buttons; check
APCA as well as WCAG for small text.

## Our method leads the curriculum (October 7, 2026)

While the curriculum research came in, Ben: "Make sure any new loops
that we are creating work with the one we have already established:
Write, Play, Publish. We have to make sure that OUR processes and ideas
are at the forefront. The research is incredibly helpful (it is one of
the principles!), but we have to stay true to Human Shaped Software."

**How to apply:** the curriculum introduces no second loop. Every
lesson, live session, assignment, and stuck resource is a round of
Write, Play, Publish, with the fifteen principles deciding what is
written, played with, and published. Outside ideas found in research
(an agent's explore, plan, build, check; Resnick's creative learning
spiral; the Question Formulation Technique; productive failure) are
taken in only as ways of doing one of the three moves well, credited
where they are used, never as the frame. Ben's own process, apps, and
words come first; research supports and sharpens them.

## The first lessons missed; instructional design comes first (October 7, 2026)

Ben, after reading stages 00 and 01 as rewritten by the curriculum loop:
"Okay, the content and the approach is pretty off. First, 'the hum' is a
metaphor. It doesn't work as an instructional move. No one is going to
understand what 'has hummed in your life for months?' What does that even
mean? I've given you a bunch of different ways to identify Human-shaped
problems. If you need more ways to do it, research them. But, don't make a
single line in my writing into the entirety of the approach for how
students should learn. As for the hum sort, you are asking for students to
do something that I have already given them answers to (i.e., I've already
listed things that are human shaped or computer shaped on the website and
you are asking them to recategorize them as if it is a new piece of
information). This whole approach needs better instructional design.
Please research inquiry-based learning or project-based learning if you
don't know how to make activities meaningful from the content (the whole
template and website!!) that I've given you."

**How to apply:** no metaphor is an instructional move; a lesson's
question is one a novice can answer in plain words. Finding a problem
draws on every way Ben has written about it across the template and the
site, plus researched methods, never one line. An activity never asks
students to reproduce an answer Ben has already published; his content is
material students use (as models, criteria, and examples to reason from)
toward their own problem and their own app. Activities are designed with
inquiry-based and project-based learning practice, cited, before any
lesson is rewritten, and the design is shown to Ben before the stages are.

## Note 06 is the basis for the curriculum (October 7, 2026)

Ben, on research note 06 (template docs/research/curriculum/06-instructional-design.md):
"This new pass is MUCH improved and feels far more deeply rooted in both
the way that I've talked about my development, the way I've actually built
the apps so far, and the research that folds it all together (on
project-based/inquiry-based approaches). Please continue the loop based
upon this better understanding."

**How to apply:** every lesson, guide, run of show, and hub page is
redesigned by note 06's method: backward design from each stage's "Be
ready to" line, Ben's own definitions, tests, questions, examples, and
process as the material students reason with, cited project-based and
inquiry-based practice for the activities, plain questions, real people
outside the screen, and a published product, all inside Write, Play,
Publish. Note 06's section 5 lists the files that still carry the
rejected "hum" approach.

## Finding a weekly time, without an account (October 9, 2026)

Ben: "a page that allows for a cohort teacher to create a page for the
potential participants to weigh in on the best time/day for such an
ongoing meeting. The page should be accessible and usable for people who
are not logged in and do not yet have an account... security by
obscurity (obscure URL that doesn't get listed anywhere)." Then: "make
sure that it works well across time zones too," and "is it possible to
have it check a google calendar for availability if you give it access?"

**The poll asks for weekly times, never dates,** because a cohort meets
at the same time every week. A time is one number in the teacher's zone,
and each person sees the grid on their own clock, converted on the dates
of the cohort's first week so daylight saving comes out right.

**The link is the key, and it rides after the #.** 122 random bits that
no server log or referrer carries, on pages that are noindex and out of
the sitemap. Signed-out people reach the poll only through four
functions that check the token, and change an answer only with its own
secret, which no one can read through the API, the teacher included.

**Names stay with the teacher; counts go to people who have answered.**
Someone who has not answered yet sees an empty grid, so their first
choices are their own, and afterward they see how many can make each
time, which helps them decide what "if need be" is worth.

**The teacher answers too, and is seen doing so.** Ben: "allow for the
teacher to add their name (from the poll setup page) and their own
availability. I feel like that is an important part too." The poll shows
the name the teacher gives it, and the teacher marks their own times on
/teach/times/. Those count like anyone's, and everyone with the link sees
a dot on each time the teacher can make from the start, because the
teacher's times are a constraint on the choice, not a vote that could
lean on it (migration 20261009030000).

**The page counts; the teacher chooses.** /teach/times/ shows a heat
grid, who can make any time, and the five times the most people can
make, but it never picks the cohort's time.

**A poll offers parts of the day, in any mix.** Ben, the same day: "it
only has times in the evening, but some cohorts might meet during the
day." The teacher ticks early morning, morning, midday, afternoon,
evening, or late evening, so mornings and evenings can be offered without
the afternoon, and the grid leaves a gap where hours are skipped
(migration 20261009020000, `minutes`).

**The calendar check is free/busy only, and what it marks stays the person's to change.**
Google's `calendar.freebusy` scope shows when someone is busy, never
what they are doing; the page reads the first four weeks in the browser,
revokes the permission once read, and saves nothing. Busy times get a
corner mark. Ben, the same day: "if you sync your availability on your
google calendar, that all of the other times show up as available (during
my normal waking hours - 8:00 am to 8:00 pm)." So free times that start
between 8 AM and 8 PM on the person's own clock are marked as working; the
two hours can be changed right there, and changing them re-marks only
what the page marked, never a time the person set by hand.
`calendar.freebusy` is a non-sensitive scope, so with no logo the
`human-shaped` Google app needs no review; it was moved from Testing to
In production on October 9 (with Ben's yes), which also opens Google
sign-in to everyone.

## Exchanges: threads of short videos, kept in each maker's own Drive (October 11, 2026)

Ben: "an asynchronous video system that utlizes the ability to record and
upload a video to Google Drive and then embed it as a response to a
privously posted video. Ideally, it would work as Threadit did ... the
recording system has to work in desktop browser and on a phone, but
because we are hosting the site on Github Pages, the uploads should be
directly to the Google Drive account that you logged in with and then
embedded dirctly into the page ... They should be called exchanges."

**An exchange is Threadit's shape:** short clips (five minutes at most),
the camera or the screen, re-recorded as often as the person likes before
posting, kept oldest first as one conversation, each able to answer an
earlier one, and shared by link, with the maker deciding whether others
may still add to it.

**The video goes from the browser to the person's own Drive, never
through the site.** The site asks Google only for `drive.file` (the files
it makes, nothing else, and non-sensitive, so no review), puts each video
in a "Human Shaped exchanges" folder, uploads it in resumable 8 MiB
pieces, and shares it "anyone with the link" so Drive's player can embed
it. The hub keeps only the file's id. A new video needs a few minutes of
Drive's processing before others can play it, and Drive's player can fail
where third-party cookies are blocked, so every video also links to Drive.

**MP4 first.** It plays most reliably in Drive, Safari only records it, and
Chrome records it too; WebM is the fallback, and a phone's own camera app
or a file the person already has is always offered.

**A cohort's exchanges are for the cohort; others for anyone with the
link.** Watching an open exchange needs no account; adding a video does,
so people find their exchanges again on /account/. Anyone in a cohort can
start one there. A video comes out by its poster, the exchange's maker,
or a cohort teacher; its file stays in its maker's Drive.

**An exchange opens with its maker's video, which is its prompt** (Ben,
October 12, 2026: "When you start an exchange, you should be able to
upload/record the first video because that forms the 'prompt' of the
video."). The new-exchange form asks for a name, where it lives, and the
opening video, with no written prompt; `start_exchange` makes the exchange
and that video in one step, so no exchange starts empty.

**An exchange can also be for Human Shaped members** (Ben, October 12,
2026: "...or people who logged in to HumanShaped.org (i.e., they are a part
of the Human Shaped Organization on Github or have been a part of a cohort
previously)"). A member is someone signed in who is a hub teacher, teaches
or taught a cohort, is or was in one (not counting someone who left), or
whom cohort-access made a member of a cohort's team. People join the
humanshaped GitHub organization through those teams, so the hub knows its
members without asking GitHub; someone added to the organization by hand,
outside any cohort, counts only once they teach or join one. Outsiders
opening a members' exchange learn only that it is for members.

**Videos play in the browser's own player, streamed through the Drive
API** (Ben, October 12, 2026, an iPhone screenshot of Drive's "Unable to
load video. Try again." inside an exchange). Drive's embedded player needs
cookies that Safari on a phone blocks inside another site, and Drive's
download address refuses other sites' players (403 once the browser's
cross-site headers are present, tested). The Drive API's media address,
with a browser key limited to the Drive API and to
https://humanshaped.org/*, sends the file to the page's `<video>` with
cross-site permission and no cookies. Drive's player stays as the fallback
when the browser cannot play a file. A bonus: a new video plays at once,
without Drive's minutes of preparing.

**The Drive key in `hub-config.js` is public by design, not a leaked
secret.** GitHub's secret scanning flags it (alert 2, closed as "won't
fix" on October 12, 2026, at Ben's request). It is a browser key: limited
to the Drive API and to https://humanshaped.org/*, it reads only files
shared with anyone who has the link, and the Cloud project has no billing
account, so misuse can at most spend the free daily quota, after which
videos fall back to Drive's player. Do not move it server-side or rotate
it out of the page; proxying video through the hub would spend its free
bandwidth. Alert 1 is Excalidraw's own public Firebase key inside its
vendored bundle, also closed.

**Every upload carries a fallback picture for Drive.** Safari on a phone
records portrait video as a fragmented MP4 with a rotation flag, and Drive
makes no picture for that combination (tested October 12, 2026: the same
clip rotated and fragmented got none; rotated and unfragmented got one).
The upload sends a frame from about a second in as Drive's
`contentHints.thumbnail`, which Drive uses only when it cannot make its
own, so other videos keep Drive's picture and nobody does anything extra. Ben confirmed a phone recording got its picture this way the same day.
This is not the custom picture declined below.

**Exchange videos take the Meet add-on's eight reactions, and these are
kept** (Ben, October 12, 2026: "so that users can react to the exchange
videos as they watch them"). This narrows the live rule that reactions
are never stored: a live reaction is seen in the moment, but the person
who posted a video watches for reactions later, so each is kept with the
video and shown with the names of who sent it. Never a tally per person,
never a ranking. One of each kind per person per video, pressed again to
take it back; anyone signed in who can see the exchange may react, even
after replies close. Drive's player does not tell the page where in the
video someone is, so a reaction belongs to the video, not a moment in it.

**A video's picture is the one Drive makes, and nothing more.** Drive
uses a video's first frame, so one that fades in from black shows black.
A picture taken in the browser and a click-to-load player were proposed
and declined (Ben, October 12, 2026: "I don't think that feature is
useful and it creates more friction for the user. I'll edit the video to
make a new thumbnail."). Fix a dark picture by editing the video, and
uploading it as a new version in Drive keeps the exchange's link to it.

**Replies nest two levels under the opening video, and the daily email
counts exchange videos** (Ben, October 12, 2026: "Please research and
implement nested replies and write out the email notification for
exchanges"). Responses to the prompt, and under each its answers indented
once; deeper answers join their branch in time order, each saying whom it
answers; long branches collapse after two; Play all goes in reading order
with a stoppable "Next" card (research/notes/exchange-threads-notes.md).
The once-a-day email (opted into on /account/) now also says when videos
came in on an exchange someone started, or answered one of their videos
elsewhere, as counts only (migration 20261012040000).

**A video its owner stops sharing keeps its place, marked.** Later videos
may answer it, so hiding it would break the thread. The page asks Drive
for the video's picture without cookies (an image comes back only while
anyone with the link may watch), shows "No longer shared" in its place,
and offers its owner "Share it again".

**How to apply:** migrations 20261011010000, 20261012010000, 20261012020000, and 20261012030000 (all reads through `exchange()`,
`my_exchanges()`, and `cohort_exchanges()`), `exchange-lib.js` (tested),
`exchange-drive.js`, `exchange-recorder.js`, `exchange.js`, and
`exchange-list.js` on /account/ and /cohort/.

## Actions and links: one standard (October 12, 2026)

**Anything that stands on its own is a button, in one of three styles;
underlined text appears only inside a sentence** (Ben: "We need a
consistent design for links and actions within the site").

**Why:** the site had grown seven looks for things a person presses, and
its own rule (pattern 7) allowed a bold underlined link beside an outlined
button, so one row could hold three styles. Design systems agree on links
for going somewhere and buttons for doing something, one primary action per
group, red only for what is hard to undo, and underlines for links in
reading text; they disagree on letting a plain link sit in a row of
buttons, and this site takes the stricter side because that mix is what
read as wonky. Sources: research/notes/links-and-actions-notes.md.

**How to apply:** `.btn-primary` (filled, the main next step, at most one
per group and first), `.btn-secondary` (outlined, everything else,
including a link that ends a section and Cancel), `.btn-danger` (outlined
red, last, `.final` filled red on the confirming step), `.small` in dense
lists; a link or `.text-button` inside a sentence; plain links in
navigation; leaving the site named in the label with the arrow-out icon.
The rule is pattern 7 in research/notes/design-patterns.md, and
tools/test/action-styles.test.mjs fails on a retired style or a row that
breaks it. The retired names are `.btn-github`, `.btn-quiet`, `.btn-link`,
`.link-btn`, `a.go`, `a.go-text`, and the hero's `a.text`.

## Screen recordings from a phone use the phone's own recorder (October 15, 2026)

**On a phone, Screen walks through the screen recorder the phone already
has and then takes the recording it saved; the page records the screen
itself only where the browser offers its own sharing picker** (Ben: "It
should be possible across both android and iOS/iPadOS via native screen
sharing rather than custom implementations").

**Why:** a web page can record a screen only through the browser's
`getDisplayMedia`, which Chrome on Android still does not have and Safari
on iPhone and iPad gained only in iOS 27 (MDN browser-compat-data, merged
October 14, 2026). The phone's own recorder (Control Center's Screen
Recording, Android's Screen record tile) works on every phone people
have, records any app rather than only the browser, records the voice
when the microphone is on, and saves to Photos or the phone's videos,
where the recorder's existing upload already reaches. An installed-app
share target was left out: iOS does not support it for web apps, and it
would mean asking people to install the site.

**How to apply:** `exchange-lib.js` `phoneKind()` (iPadOS Safari reports
a Mac, so a Mac with touch is an iPad) and `screenSteps()`, tested;
`exchange-recorder.js` shows the steps and "Choose the recording" when
Screen is selected on a phone, adds "Share from this page" where
`getDisplayMedia` exists (Safari from iOS 27), and saves a video chosen
under Screen as kind `screen`, so the thread says "sharing their screen".
Not yet seen on a real phone: the steps' wording against each phone, and
Safari's in-page sharing on iOS 27 (whether it keeps recording when the
person leaves Safari).

## Exchange videos stream through the site's relay (October 16, 2026)

**The browser's player streams exchange videos from a Cloudflare Worker
that fetches them from the poster's Drive; the videos stay in the
poster's Drive** (Ben: "The videos on the exchange pages are taking a VERY
long time to load", then, after Drive's player failed on his iPhone over
5G, "You should be able to do the relay on the cloudflare account").

**Why:** the Drive API with the site's key now gets Google's "automated
queries" page after 6 to 10 seconds from every network tried, and Drive's
download address refuses requests a browser marks as coming from another
site, so the only browser path left was Drive's embedded player, which
fails in Safari on a phone. The same download address answers a server in
two or three seconds. A copy in our own storage (R2) was the other way,
and was not taken because it would break "your videos stay in your own
Drive".

**How to apply:** `tools/video-relay` (README there), `X.mediaUrl(id,
HUB.videoRelay, mime)`, `exchange_video_known()` (migration
20261016010000). Drive's player stays the fallback when the browser's own
player fails. The browser key `googleApiKey` is no longer used by the
site.

## Each kind of content has its own page (October 21, 2026)

**A list page lists, and each thing in it opens on its own page, at its
own address** (Ben: "I really don't like the way that an individual poll
will show up on the overall polls page. It should have its own page. All
content types should only show on their own pages and interfaces so that
we don't get it muddied what the purpose of each page is supposed to
be.").

**Why:** a page that is a list until you press Open, and then a list with
one poll unfolded under it, has no single purpose: what you see depends on
what you clicked, the address does not name it, and the back button leaves
the list instead of the poll.

**How to apply:** time polls are now `/teach/times/` (the list),
`/teach/times/new/` (making one), and `/teach/times/poll/?p=<id>` (one
poll); old `/teach/times/#<id>` links forward. `/teach/` still shows a
cohort's detail under the list of cohorts and is the next page to split
the same way. A new kind of content starts with its own page.

## A poll becomes a cohort; the people invited join it themselves (October 21, 2026)

**On a poll's page, the teacher chooses one weekly time and who to
invite, and the hub makes the cohort at that time (or sets the time of the
cohort the poll was for), closes the poll, and marks those answers
invited** (Ben: "I'm ready to convert a Time Poll into a cohort at a
particular time with the participants that filled out the poll.").

**Why:** the people who answered have no account, only a name and maybe
an email, so no one can be enrolled for them, and joining should stay
their own choice. Each invited person sees the cohort, its time on their
own clock, and Join with GitHub when they open the poll's link again (the
answer's secret already in their browser reads it); the teacher also gets
a mail link and the addresses, to write to them in their own words. The
site sends no email for this.

**How to apply:** `time_poll_to_cohort` and `time_poll_answers.invited`
(migration 20261021010000), `TimesLib.inviteesAt` for who is ticked by
default (said the time works, or works if need be), and the Make it a
cohort panel in `teach-times-poll.js`. Joining is the ordinary open-cohort
path, `/account/?join=<slug>`, so a cohort made as a draft takes no one
until it is open.

## Every page says what it is, whose view it is, and what it is for (October 21, 2026)

**PAGES.md is the binding map of every page, and the site finds its way
in three levels: the header, an area's row of links, and a cohort's
header, with breadcrumbs that end at the parent and a role line instead of
a role switcher** (Ben: "You should never question what your role is, what
the content is that you are looking at, or what functionality is possible
from the page you are on," and "It should be intuitive from start to
end.").

**Why:** the hub grew page by page, so one address could be four jobs
(/teach/ was asking to teach, approving teachers, three queues, and a whole
cohort unfolded under a list), and the same cohort looked the same to a
teacher and a student. Canvas, Classroom, and Moodle all keep one layout
and let a role add items to it; GitHub and GOV.UK give every item its own
address and a breadcrumb to where it sits. Sources:
research/notes/navigation-and-wayfinding-notes.md.

**How to apply** (the role line this entry first described was retired
the same day for the interface itself; DESIGN-KIT.md): before adding a
page, section, or form, find its row in PAGES.md, or add the row first. New teacher pages go under /teach/ with the
Teaching row (`data-area-nav="teaching"`, revealed by `teach-page.js`); any
page about one cohort calls `CohortNav.draw`. The header learns your roles
from `HS.roles` in site.js, which pages that read them keep in the browser.

## Running the hub: named rights, changed on the site, every change logged (October 21, 2026)

**An admin gives or takes four named hub-wide rights (teacher, approves
teachers, signs credentials, admin) on /admin/person/, through
`admin_set_right`, which logs each change to `role_changes`** (Ben: "a
robust admin interface that can allow for me (as the administrator) to edit
permissions without having to go into the database/auth system and
tools.").

**Why:** before this, a right could only be changed by hand in the
database, with no record. Fixed named rights, as GitHub, Discourse, and
Classroom use, are easier to reason about than Canvas or Moodle's grids of
permissions for a hub this size, and an append-only log answers "who gave
them that?" later.

**How to apply:** migration 20261021020000. You cannot take away your own
admin right (or your teaching, which carries it), the hub always keeps one
admin (admin rows are locked while a change runs), and agents cannot call
any of it. The page asks once more only for admin, and for taking teaching
from someone who holds more. The overview says when there is only one
admin. Rights inside one cohort stay with its teachers.

## The design kit: one language for every page, held by a check (October 21, 2026)

**DESIGN-KIT.md is binding: every page is built from its parts (facts,
status labels from one registry, visibility markers from one audience
set, rows, empty states, disclosures, toolbars, tabs, a native confirm
dialog, inline status, page gates, a quiet skeleton), and a sentence
appears only for a refusal, a warning, or a fact no one could see by
looking** (Ben: "You are still building a site that is explaining
everything as text rather than actually building a sustainable platform
that has design elements and a common language that can continue to be
built upon," and "I want this to be fully research based").

**Why:** an audit of every surface (research/notes/audit-2026-10-21/)
found about 35 sentences explaining who can see something, worded five
ways for teachers alone; about 25 states told as sentences; four kinds of
confirmation; loading sentences on fourteen pages; and intro paragraphs
under nearly every heading. Each was a part the site did not yet have.
The parts and their words come from GOV.UK, Primer, Polaris, Material,
Apple, NN/g, and WCAG 2.2 (research/notes/design-kit-research.md).

**How to apply:** build with `assets/ui.js`; add a status word or an
audience to the registry in ui.js and DESIGN-KIT.md together (a test
checks they match); never write a heading as a sentence or an intro
paragraph on a hub page. `tools/test/design-kit.test.mjs` fails on the
rules a test can check; the rest are a page review at 375 and 1280 px.
The site's metaphors are teaching and performance; names are plain nouns
(the lexicon in DESIGN-KIT.md).

## Learners and leaders, one structure for both (October 22, 2026)

**Everyone on the platform is a learner, a leader, or both, and the
interface names them only that way; the signed-in platform has one
structure for everyone, with the leader's places added to it, never a
second version of anything** (Ben: "the people inside of the system are
either Learners or Leaders. They can be both … those are the roles and how
I'd like to make sure that folks are labeled as they use the platform,"
and "Start with the user who is logged in. What do they need to see? How
should it be organized? … you have only done half measures for actually
building toward that cohesive platform").

**Why:** the navigation research had already recommended Google
Classroom's pattern (one row of pages in one order, one more item for the
teacher, the role named on the page), but a leader still met each cohort
as two pages with two rows of tabs, the sidebar and area rows listed the
same places twice, the home repeated the sidebar, and the admin area was
named after a metaphor ("the hub") with three tabs no one could tell
apart.

**How to apply:** the sidebar has Learning and Leading sections and an
icon on every item, and collapses to its icons; a cohort has one row of
sections (`cohort-nav.js`) whatever page holds them; the home is Coming
up, Waiting for you, Learning, Leading, Your work; Admin is one page,
Roles. Database names (`teachers`, `cohort_teachers`, `role = 'mentor'`)
and `/teach/` addresses stay as they are; only words on screen change. A
mentor is shown as a learner with a Returning tag.

## The cohort repository is the cohort's shared space, and humanshaped.org holds its controls (October 22, 2026)

**Each cohort's private repository holds everything the cohort shares
(conversation, files, and, once decided, feedback and a board), learners
write to it, and every control over it is set on humanshaped.org and
carried to GitHub** (Ben: "Learners should be able to write things to the
cohort repository," "allow for granular controls within HumanShaped.org
and have those flow through to github," and "any shared resource or file
should be stored on github within the cohort repository").

**Why:** GitHub already does history, undo, notifications, and
permissions well and at no cost, and people learn GitHub by using it. But
Ben wants the time spent on the platform, "rather than dealing with more
technical issues in github." So GitHub is where things live, and
humanshaped.org is where people choose and see them.

**How to apply:** roles are GitHub's own (Read, Triage, Write, Maintain),
chosen per person in People (`repo_roles`) and set by `cohort-access`.
A leader maintains; a learner writes unless a leader chooses otherwise;
admin stays with the organization's owners. Protection on the Free plan
comes from what Write cannot do, from history, from the workflow that
keeps replaced history, and from a leader's levers, never from a paid
feature. Notifications move to GitHub's own (watching and mentions), with
schedules in Actions in a public repository. Design and what is still
waiting: research/notes/cohort-repository-design.md.

## The session page has one way in (November 4, 2026)

**Everyone joins with "Join the call", and the add-on is installed
beforehand; the session page offers no panel of its own** (Ben: "With the
Google Meet add-on approved, we should be able to simplify the session
page to allow for simply joining the session with the add-on installed").

**Why:** the panel buttons existed only until Google approved the listing,
and two ways in made learners choose between them before a session they
had not seen yet.

**How to apply:** put no panel, live control, or second join on /session/.
Someone on a phone is in the call without the panel, and someone whose
school turns add-ons off joins with a personal Google account; /meet/ and
/support/ say both. `/addon/?c=&s=` stays working, because the add-on's
sign-in failure link needs it.

**The same holds on every page that shows a session: one button, never Join
the call beside Open the session.** Ben, November 6, 2026: "I now see 'Join
the call' and a separate 'Open the session' again. I thought we had simplified
that to a single button." The November 4 change reached only /session/, so the
home and cohort pages kept both. **How to apply:** the cohort page's button is
Join the call and the session's date links to its page; the home page shows
Join the call during a session and Open the session otherwise.

## GitHub carries reminders, through a private repository for each person (November 4, 2026)

**Reminders are on by default, are sent by GitHub, and go to a private
repository of each person's own** (Ben: "Ideally the notifications come from
Github and therefore it is Github who is sending them. This gets around
having to use a single account that can easily be flagged as spam. We want
sustainable solutions."). This replaces the Apps Script daily email.

**Why:** an email from one Google account does not scale and needs the
script changed each time, while GitHub already sends mail well and at no
cost. GitHub has no private messages, and a learner's open items in the
cohort repository would show their peers who is behind, so each person has
their own. A test showed the app's comments reach a person's inbox in
seconds (research/notes/notifications-notes.md).

**How to apply:** change words and timing in `assets/reminders-lib.js`, and
what counts as open in `private.open_items`, so the home page and the
message stay the same. Deploy with `tools/deploy-reminders.sh`. Never time
anything by GitHub's schedule, which ran about every six hours when set to
hourly; the clock is Supabase Cron. Never put another learner in a learner's
message. Never add someone to a repository before they join the organization.

## A session belongs to its leader's calendar, and every session is an hour (November 4, 2026)

**New cohorts' events live on the leader's own Google Calendar, made by a
button in their browser, and every session is 60 minutes** (Ben: "we aren't
dependent upon a single account for very much within the system," and "Let's
just make everything 60 minutes. There is no reason to worry about this or
over explain it.").

**Why:** one lost or flagged account should touch one cohort, not all of them,
and the leader is then the call's real host. A free Google account stops calls
of three or more at 60 minutes, so an hour works for everyone.

**How to apply:** keep no Google refresh tokens; a short-lived token in the
leader's browser is the design, and a change that needs a leader goes in their
reminders. Never move a running cohort's events, because that changes Meet
links people already have, so Minerva stays on meet@ (`calendar_by = 'meet'`).
Offer no session length choice. Details: research/notes/calendar-ownership-notes.md.

## Learners join the main stage through their own panel

**Every activity names both frames, and a learner's stage depends on that
learner's own signed-in panel.** A Writing part asks its prompt in words,
private to leaders, like a question part.
**Why:** in Week 1 (November 4, 2026) no learner saw the stage or the
panel, because `startActivity` named only the main stage: Meet opened
nothing beside it, and the stage stayed on its welcome line. Learners in
Meet had been the one unchecked item on the add-on list.
**How to apply:** test any change to the stage with a second participant
in a real call. Leaders tell learners to press Join activity, each time
the stage opens. If signing in on the panel keeps stopping learners, the
next step is a stage fed by the leader, which needs no learner sign-in.

## Whoever has the call's link is part of the cohort

**The panel never stops someone at a sign-in. A person in the call with no
member's sign-in comes in as a guest, and a leader can tie them to a member.**
Ben, November 4, 2026: "If you have access to the google meet link, you are a
part of the cohort. As a leader, I should be able to tie a google meet user to
a cohort member and have their responses work for that user."
**Why:** a sign-in wall left learners with a blank stage in Week 1, and the
Google account in Meet tells us nothing about who someone is here.
**How to apply:** `join_call` turns the call's code into a place in
`call_guests`, which `private.in_cohort` counts, so a guest reads what a member
reads: the roster, the plan, the stage. Leader notes and other people's answers
stay closed, and guests cannot add shares, apps, or requests to lead. Leaders tie
someone under Guests in Who is here (`tie_call_guest`), and can change it; the
answers move with the match. Meet still needs the add-on on each Google account.

## The main stage is built from slides

**A part can hold a deck, written as text in Tiny Little Office's format, and
parts stay the session's structure.** Ben, November 4, 2026: "allow for far more
sophisticated ideas to be shared on the main stage and allow for editing those
ideas/slides directly from within the add-on or the session page."
**Why:** the format is plain text, so a leader or their agent can write it, and
its renderer brings layouts, tables, charts, diagrams, icons, and a check that
words fit. Only the renderer is taken (MIT, `tools/deck-kit`): its editor needs a
build step and a framework this site does not have, and a link to its own site
would sit outside the session's clock, questions, and stage.
**How to apply:** Talk and Writing parts take slides; question, rooms, board, and
break parts stay live. Next slide walks a part's deck, then the plan
(`show_state.slide`). A line starting with `>` is a speaker note, and
`save_scene_deck` splits it out in the database, because learners can read
`scenes` and must never receive notes: the source is in `scene_decks`, for
leaders. A part without slides shows its words as before. Change the renderer
only through `tools/deck-kit/build.sh`.

## Breakouts run through the add-on, from start to finish

**A leader launches, watches, and calls back from their panel, and a learner's
panel does the rest. Each room is its own Meet call.** Ben, November 4, 2026: "If
we can leverage the add-on from start to finish, we can make this all work."
**Why:** no Google API or add-on call can make Meet's own breakouts or move a
person, and those rooms need a paid plan. A panel can do everything else.
**How to apply:** rooms come from `breakout_rooms`, one pool of Meet links shared
by every cohort and lent for four hours, so Launch needs nothing set up. A breakout
is a `groups` row with `breakout` true, so a panel knows its room by the call's
code, and `live_signals` carry go and come back. Each panel puts its room in the
class channel's presence, which is how a leader sees who arrived. A group with its
own room launches the same way, with no pool. Pool links are made from
meet.google.com/new as meet@: an empty room took a personal Gmail account with no
host and no knocking (November 4, 2026). Add more before a cohort needs more rooms
than the pool holds. The learner leaves the main call by hand, because a panel
cannot end a call; a Chrome extension could do that, and is not built.
**December 4, 2026:** a cohort can switch on fresh calls per room (ADDON-DESIGN.md
breakouts rule 15; Ben: "the eight-link pool stays as a fallback until it
passes"). The leader's panel makes the calls with the Meet API and passes them to
`launch_breakouts(..., links)`; every failure launches from the pool, so the pool
is never removed while any cohort may fall back to it.
**December 4, 2026, later:** no switch; every launch makes fresh calls. Ben: "I
want new google meet calls to be generated for breakouts whenever breakouts are
added to a session either from the plan page or from a human shaped session that
is being developed on the fly (with the tools in the add-on)." Open rooms make
them too, and a planned In groups part keeps a room count, not links. Getting the
token and making the calls has a twenty-second limit: in the first real call
Google's window opened behind Meet, nobody answered it, and the launch waited
with no end. A later answer is ignored, and the pool (or, in an open room, the
paste box) takes over.

## One panel, shaped like Meet, for every cohort

**The add-on is a frame that never scrolls away and four tabs, and every cohort
gets it.** Ben, November 6, 2026: "We need a better way to ensure that everything
is at the leader's fingertips." **Why:** the old panel listed every feature in one
column, so a leader hunted during class and a learner saw things that were not for
them. Research on panels at this width found that a short row of labeled tabs beats
vertical icon tabs, and that one button naming the next step does more than a menu.
**How to apply:** ADDON-DESIGN.md is binding. `details.panel = 'old'` on a cohort,
or `?panel=old`, brings the previous panel back if a live session needs it; remove
both once two real sessions have run on the new one.

## Joining a cohort accepts the GitHub organization invitation

**A person's yes to the cohort is their yes to the organization, so the cohort page
accepts the invitation with their own token.** Ben, November 6, 2026: "not require
people to do multiple approvals." **Why:** `PATCH /user/memberships/orgs/humanshaped`
took a GitHub App user token on an active membership (200 for benhstest2, November
6, 2026), and the acceptance on GitHub was a step with nothing to decide in it. A
truly pending invitation has not been tried: the first new member is that test, and
the console logs `[invite] accept` with GitHub's answer. **How to apply:**
`GitHubToken.acceptOrg` runs once when the page sees an invitation waiting. If GitHub
refuses, the Accept button still leads to GitHub's own page.

## The main stage is a place people work, and it has no sign-in

**A stage takes each person's own clicks and sends them to that person's panel, which is signed in.** Ben, November 6, 2026: "I'd also like to make it so that the main stage is fully interactive." **Why:** measured in a real call, the stage shares no storage with the panel, so giving it a sign-in would mean a second handoff that can fail. Every stage already has a panel beside it. **How to apply:** add a stage action as an `actMessage`, handled in `stageAct` in the panel. The stage never reads the database.

## A learner's live app opens on everyone's stage, in a frame

**A page opens in a sandboxed frame on each person's stage, and everyone uses their own copy.** Ben, November 6, 2026: "learners being able to display their web apps directly into the Google Meet interface for testing, presentation, and demonstration." **Why:** a screen share shows one person's app to everyone; this lets a whole class try it at once, which is the point of the session. **How to apply:** `frameable` allows https pages and refuses github.com, which cannot be framed. Google's add-on guide says every origin an add-on uses belongs in `addOnOrigins`, and a learner's host is not listed: Meet allowed it in a real call on November 6, 2026, but that could change, so Open in a new tab stays on the stage. A leader decides what goes up; a learner asks.

## GitHub on a slide becomes the slide's own words

**A ```github fence names a repository and what to show, and the deck draws it as a table or a list.** Ben, November 6, 2026: "include elements from Github on the slides and within the Google Meet experience." **Why:** github.com refuses framing, and one renderer means the stage, thumbnails, and Play all agree. **How to apply:** `github-read` reads with the app's token, for anyone in the cohort including guests, so nobody approves anything, and it only ever reads: the cohort's own repository or a public one. `SlidesLib.deck` swaps the fence for what `GitHubBlock.preload` fetched.

## The whiteboard stays Excalidraw

**Keep the board we have and add what a class needs.** Ben, November 6, 2026: "Build upon what we already have." **Why:** Excalidraw is MIT and already syncs and saves; tldraw needs a license key in production, which breaks zero ongoing cost. What was missing was the classroom layer. **How to apply:** a vote is its own element, one per person per note, because the board settles element by element: a shared count would lose votes when a class votes at once.

## A note is one card, and nothing older undoes newer work

**A note on the board is a rectangle that holds its own words; its name and votes are drawn over it by the page, and a vote is an element that is never drawn.** Ben, November 24, 2026: "We need a fully functional whiteboard that doesn't struggle to resize cards." **Why:** a note was three shapes and a dot for every vote in one group, which Excalidraw can only stretch together, so it had no side handles and its words grew instead of wrapping. The other half was the merge: `restoreElements(remote, local)` raises an older element above a newer local one, so re-reading the saved board undid a resize. Excalidraw's own collaboration passes null. **How to apply:** never group what should act as one thing; give it words of its own. Remote elements go through `applyRemote`, which takes only what is newer. Old notes become cards when a board opens (`upgradeNotes`). `tools/board/use-check.mjs` drives the board as two people with a real mouse, and `sync-check.mjs` had stopped opening the board at all without anyone noticing: run both after any change to the board.

## Everything Excalidraw offers is on, but for its AI

**The board has every Excalidraw tool, dialog, and shortcut, plus following a person, gathering everyone, a library that travels, pictures, and web pages.** Ben, November 24, 2026: "look at all excalidraw features and see about implementing all of them." **Why:** a board with some tools missing is one people stop trusting. **How to apply:** the AI features (text to diagram by AI, wireframe to code) stay off, because a cohort's own agents are where AI belongs; Excalidraw's welcome screen and its share button stay off, because a session already has its own way in; its command palette is not in the package. A picture reaches others only once storage has it. A page on the board gets the same sandbox as an app on the stage, and never this site's own pages. A library is one person's (`board_libraries`). Only a leader's gather moves anyone. `tools/board/feature-check.mjs` tries each feature as two people, with no file pickers, as in Meet's frame.

## In Meet, saving and copying happen in a window of their own

**The board saves a file, or copies a picture, from `/board/save/`, which it opens on the press.** **Why:** measured in real calls on November 24, 2026: inside Meet's frame a download never starts and the clipboard refuses, with nothing shown, and a window the frame opens is free of both. **How to apply:** anything the add-on lets a person save or copy goes the same way (`handOff` in `board-tools.js`). The window takes one file, from its opener alone, on this origin. What comes of twelve people at once, fingers, a pencil, and a phone is in `tools/board/many-check.mjs`, `touch-check.mjs`, and `device-check.mjs`; the automation extension cancels every file chooser, so a chooser is checked by hand.

## Names stay on notes, and leave with the account

**A note keeps its writer's name while a cohort runs, and an account's deletion takes the name off every note and removes its votes.** Ben, November 24, 2026, asked whether notes should keep showing names: yes while a cohort runs, and gone when the account is. **Why:** people use the names to find each other's ideas, and the privacy page promised a drawing would stay "without your name" while nothing removed it. Trying it showed worse: guards that pin `created_by` or set `updated_by := auth.uid()` refused what `on delete set null` does, so anyone who had opened a board, written in a room's workbook, or led a session could not delete their account. **How to apply:** `private.only_forgets` is the first line of every guard on such a column; a new guard needs it. `private.board_without` runs on every save, because a page left open sends the name back. The policy suite stubs pg_cron; it had not started since November 23.

## A leader can delete their account, and the cohort stays

**Nothing a leader made for a cohort refuses their deletion or leaves with them; it only stops saying who.** Ben, November 24, 2026: "A leader should be able to delete their account, but the cohort should stay." **Why:** four references refused it, and five would have taken learners' things along: an exchange with everyone's videos in it, the time poll that holds the invitations, the question bank, announcements, and the notes learners were told are theirs. **How to apply:** a column that says who made a cohort's thing is nullable and `on delete set null`, its guard begins with `private.only_forgets`, and whatever reads the maker uses a left join ("A leader"). `private.leader_goes` deletes what belongs to no cohort, and gives a cohort nobody else leads to Ben (the same day: "you should make me the leader of the cohort to preserve content"). Feedback a leader wrote still goes, as the privacy page says. Who made a cohort never changes by hand.

## A learner asks, and a leader decides

**Anything a leader can do on the stage, a learner can request, and nothing reaches the room until a leader says Do it.** Ben, November 6, 2026: "a learner should be able to request to do any of the things a leader can do right from the add-on or the main stage itself." **Why:** the stage belongs to everyone, but a talk should not be interrupted by surprise. **How to apply:** requests live in `live_requests`, which only a leader can decide. Adding a kind means a label in `ASKS` and a branch in `doRequest`.

## GitHub tokens: the trade comes first

**After a sign-in, the page hands GitHub's refresh token to the server before it does anything else, and a tab never holds the token that came with it.** **Why:** found November 6, 2026 with a real pending invitation. Trading the refresh token retires the access token from the sign-in, so tabs held a dead token and GitHub answered 401; and the account page redirected before the trade, so some sign-ins were never kept at all. **How to apply:** `keepGitHubToken` resolves before the redirect, and a 401 asks the server for a fresh token. Signing out of the panel leaves the server's token alone.

## The cohort page says only what the site knows

**A row in Waiting for you is something only the leader can act on, and a learner is described only by what they did, never by what the site failed to record.** Ben, November 6, 2026, of a row reading "Not seen since week 1 began": "What are these?" **Why:** that row named three people who were in the call, because the add-on had failed for them and the site cannot see a call. A count of everyone is no count at all. **How to apply:** COHORT-DESIGN.md is binding. Meet's API can list who attended, but it needs a new Google permission and the meeting owner's sign-in, and guests come back as bare display names; add that as a decision, not by default.

## A session keeps what happened (November 6, 2026)

**A session keeps what people did in it, a leader reads everyone, and each person reads their own.** Ben: "I'd like to save everything from reactions that were sent to the amount of time that someone talked, if possible. The goal is to understand from an analytics and data-analysis perspective what happened during a session, who participated, and what was asked/answered or build during the session." This replaces the earlier refusal of attendance tracking, and keeps his October rule that anything measuring is visible and that learners can see what is kept about them.

**Why:** his October wish list asked for this, and a session cannot be improved from memory alone. Agreeing to the recording aloud is consent ("If folks have agreed to the recording ... they have given this permission"), and the joining card says so too.

**How to apply:** rows are facts, never a score, ranking, or comparison. People list by name. What was kept is never presented as who attended, because a closed add-on leaves no row. Change the public promise in the same commit as the practice. Keep no voiceprints. Talk time comes from the Drive recording with no manual step, by reading Meet's own speaking border and name on each tile in the video, not by telling voices apart: on Week 1, two voice models each put the learners in one cluster, while the border gave 322 and 87 seconds, which add up to about what the audio measured. Each turn is named from its own frames at full resolution, never from which tile it was in, because Meet moves people between tiles when there are more people than tiles: reading by tile gave one learner everyone's turns on Week 0, and 9 of 9 spot checks passed once it read by turn. A turn that cannot be read stays unnamed and is never guessed. A name that is no one here gets one question for a leader on the After tab, kept per cohort in talk_names.

**Reading runs in the cohort's own private repository, and rooms have no talk time.** Ben, November 6, 2026: "I'd like to see if we can use the same private repositories we are using for other features," and of breakouts, "we may need to find another solve for that (or just omit that possibility)."

**Why:** `humanshaped/automation` is public, so its logs are, and the reminders repositories belong to one person each. A cohort's repository already exists per cohort, but learners can write to it, and rooms are not recorded, so any talk number there would be invented.

**How to apply:** the repository holds only `session-read.yml`, and the work lives on humanshaped.org. The job commits nothing, logs no name or number, and sends results straight to the database. session-read compares the workflow file at the run's own commit with `_shared/session-read-workflow.js` and refuses any difference, so a learner's edit cannot post or fetch anything. Start it with a repository dispatch, since the GitHub App has Contents but not Actions. Never estimate talk for a room: the minute rows name the room, and the After tab says rooms are not recorded.

**A session keeps its words, in the database and never in the repository.** Ben, November 7, 2026: "If you can save transcripts confidentially to the cohort, that's fine to keep the words."

**Why:** words are what show what was asked and answered, and they are the most personal thing kept. Every learner can read the cohort's repository, so it cannot hold them. Drive's own transcript has no API and no speaker labels, and sending audio to a service would put it outside the cohort.

**How to apply:** the same job writes the words on its own computer with an open speech model (`small.en`), so no outside service hears them, and places each word on the turn marked at that moment, shifted two seconds because Meet's mark runs late, then moved to a sentence's end when a handoff lands within three words of one. Turns are sent first, so a failure with the words cannot cost the talk time. session_words follows session_talk: a leader reads everyone, each person reads their own, only the function writes. The After tab keeps them folded and says software wrote them.

## Stages stand apart from cohorts for now (November 6, 2026)

**No cohort page, session, plan, or agent answer mentions a stage until the first full cohort is finished and the stages are revised to match.** Ben: "The Stages seem almost entirely disconnected from the cohorts at this point. Can we remove their inclusion until we have gone through the full cohort and can fully revise the stages to better match how they actually function in a cohort?"

**Why:** the cohort moved on from the stages as it ran, so links to them sent people to work that did not match their week.

**How to apply:** /path/ keeps working on its own. Nothing was deleted: `stagesForWeek`, `stage_marks`, `path-lib`, and the hidden ready mark in the share form stay for the revision. Do not bring a stage back into a cohort surface before then. The template's `runs-of-show.json` and course docs still name stages, and they change with that revision.

## Open rooms stand apart from cohorts (November 7, 2026)

**Any Meet call that is not a cohort's is an open room: slides, a question, a board, a clock, reactions, and a page, with no account, on a Cloudflare Worker, and erased when it ends.** Ben: "I'd like for the add-on to be usable by anyone as a set of presentation tools." ADDON-DESIGN.md, "Open rooms", holds the shape.

**Why:** a pipeline that asks for GitHub, or for anything, before a person has seen what the tools do loses most people. Supabase's free Realtime is 200 connections and going over restricts the whole organization, so strangers' rooms must never share the cohorts' project. Measured the same day: the account is on Cloudflare's Free plan (it refused a paid-only setting), so reaching a limit stops rooms for the day and cannot cost anything; a room held 1,000 sockets; a real stage reached it in 17 ms; and Meet's own co-doing API is refused to us.

**How to apply:** the only database call a stranger makes is `is_cohort_call`, which answers yes or no. Keep rooms out of Supabase. A room's words stay in the room, so a person keeps a talk by keeping it in their own repository, made with GitHub's template page rather than an app of ours, because the Hub App cannot generate a repository for someone who has not installed it. Pages run in a frame with scripts and forms only. To take a page down, add its repository to `BLOCKED_REPOS` in `tools/rooms/wrangler.toml`.


## A session can run again (November 10, 2026)

**A leader can run any session of their cohort again, in any call they are signed in to, and the work people do is saved with that session.** Ben: "I'd love to be able to load up any previously built session if I am logged in correctly to the add-on." He chose any call over the cohort's own link, and that session over a separate run. ADDON-DESIGN.md, "Running a session again", holds the shape.

**Why:** a learner who missed a session gets more from doing it than from watching it. The add-on knew a call only by the cohort's links and a session only by the clock, so neither could follow a leader's choice. A recording's reading replaces the session's words and talk, so a makeup's recording on the first run's session would erase the first run.

**How to apply:** `call_runs` (migration 20261110010000) holds one row per call: the cohort, the session, and an end three hours on. `private.call_cohort` decides a call's cohort, a run first, and both `is_cohort_call` and `join_call` use it, so a run's call takes members and guests like the cohort's own link. Only `run_in_call` and `stop_call_run` write, and only a leader of that cohort; a call that is another cohort's is refused. Panels read the row, open that session, and reload when it changes, guarded by sessionStorage so a refusal cannot loop. An open room still makes no database call but `is_cohort_call`, now asked every fifteen seconds so its panels follow a leader's choice. Never attach a makeup's recording to the session's `recording_url`.

**Amended November 11, 2026:** a leader can run a session from any cohort they lead, a draft or a finished one included. Ben asked to pull his imported course's sessions from Meet while the course stays a draft, unlisted. A run decides a call's cohort whatever the cohort's status (migration 20261111080000); a cohort's own links still count only while it is open or running. A run a leader set earlier in a call gives way when the same leader runs a session from another cohort they lead there.

## A cohort of any shape (November 11, 2026)

**A cohort is weekly (a prep session, then five weeks, with the course's plan) or has the sessions its leaders set: any number, each on its own date and time, named "Session N" with its own title, and with no weekly curriculum.** Ben, November 10, 2026: "let's build out the ability to create arbitrary cohorts (our word for courses) with sessions (our word for classes)." It is the ground for importing courses from Minerva's Course Builder, where a class is a session.

**Why:** the five weeks were held only by the pages (a hidden weeks field, the Make the sessions button, the curriculum keyed by week), never by the database, which already allowed any number of sessions. A course built elsewhere has its own classes, lengths, and order.

**How to apply:** `cohorts.schedule` is `weekly` (the default) or `custom` (migration 20261111010000). `CohortLib.sessionName(n, cohort)` and `sessionTitle(session, cohort)` take the cohort: pass it wherever a session is named. A custom cohort's sessions number from 1; Add a session inserts the next and opens it with `&edit=1`. `TeachLib.sessionRows` returns nothing for a custom cohort, and the weekly curriculum (CurriculumLib, CurriculumPagesLib, stuck pages) is never offered to one. A session also keeps `before` (pre-class work, a study guide) and `readings`. Deleting a session is refused by `sessions_keep_work` while it holds anyone's answers, prep answers, posts, or talk. Still weekly-only, to change as the importer needs them: calendar summaries, reminder and thread names, file folders, home's "Week N of M", and the submission window.

## Courses come in from Course Builder (November 11, 2026)

**A leader pastes a Course Builder export link at /teach/import/, and the course arrives as a draft cohort with sessions you set: each class a session, each step a part, with its slides, leader notes, questions, breakouts, featured people, documents, readings, and pre-class work.** Ben, November 10, 2026: "we are going to build it out fully based upon the content that I have already developed inside of Course Builder. Once we can prove that we can get everything out of Course Builder, we can make requests about other forum courses."

**Why:** the export is Minerva's own course-moving format (version 1, undocumented). Its link works once and needs an `import_url`; Course Builder answers 200 and posts the course there about a minute later as the form field `exported_course`, with no account on the post. So the export can only be taken by something that receives, and only Ben's own courses come in for now.

**How to apply:** `supabase/functions/course-import` (deployed `--no-verify-jwt`) starts an import for a leader, opens the link with its own address and a 32-hex secret, and takes the post only for an import still waiting with that secret, within an hour. `convert.js` is pure and tested on a made-up course of the same shape (`tools/test/course-import.test.mjs`); no Minerva content goes in the repository. Mapping: Plan → session (topic as title; study guide, purpose, pre-class work into `before`; readings and unused class materials into `readings`); Step → part, kind from its elements (poll → question with `show_tally`; breakout → rooms with `groups`, `sorting`, `group_docs`; poll-results → `results_of` an earlier part; feature-user random or quiet → presenter `feature`; whiteboard → design); slides (Quill deltas) → the part's deck; faculty instructions, engagement prompts, and focus questions → leader notes. Grading weights are kept only in the whole export, never used: Human Shaped never scores. Learning outcomes come with each session by number (see "A course keeps everything it came with"). More than 8 choices keeps 8 and says so. Each Minerva workbook arrives as a workbook row with its title, kind, and `source.uuid`, waiting to be filled from the workbooks file on /teach/import/.

**Amended November 11, 2026, from an audit of Course Builder's editor (Ben: "access all of the pages and audit the functionality"):** each Course Builder field says who sees it. The purpose, the background readings for instructors, and a breakout's notes overview are for instructors only, so they arrive in the leader's notes, never in Before or on the stage; the class overview, study guide, pre-class work, and readings are for students. A breakout's grouping is flavors and a most-per-group, not a room count (`group_size`, migration 20261111040000). Not carried yet, and named so they are not forgotten: a step's stage layout (1-Up to 8-Up video tiles, which Meet decides, not the add-on) and the syllabus's objectives, assignments, and policies, all kept in the whole export (course_sources) for when a page uses them. Featuring several people, participant filters, repoll, poll comparison, and re-run breakout came in later the same day ("More of Course Builder in the add-on").

## Workbooks (November 11, 2026)

**A session can hold workbooks: blocks of instructions, free responses, multiple choice (one answer or several), fill-in tables, and a link to hand in. An individual workbook is answered by each person on the session's Before; a group workbook by each breakout room together in the add-on. Answers stay in Human Shaped, a person's own visible to them and the leaders, a room's to its members and the leaders.** Ben, asked how Minerva's workbooks should work here, chose "Built into Human Shaped" over Google Docs.

**Why:** answers that stay here can be read by the leader like prep answers, and nothing is published by link. Minerva's workbooks sit behind a Minerva sign-in, so Course Builder's export names them but cannot carry them.

**How to apply:** `workbooks` and `workbook_answers` (migrations 20261111050000, 20261111060000). The importer makes each Minerva workbook with its title, kind, and `source.uuid`; a breakout part names its rooms' group workbooks in `config.workbooks`, dealt out in turn. Bring in the workbooks on /teach/import/ fills each waiting one from a workbooks file. Making that file needs a browser signed in to Course Builder: open a workbook from a lesson plan's Resources, load the frame's own address, and read `/api/v1/templates/<uuid>/` from it. WorkbookLib normalizes both shapes; keys are b1, b2, … by place.

**Amended November 11, 2026, images:** a workbook's images come in with it, after anyone identifiable in them is blurred. Ben, on the Enrollment workbook's real transcripts: "There is no reason for there to be an identifiable information within these classes/sessions, so please just redact them (blurring identifiable information) and bring everything in." Blur names, home addresses, phones, birth dates and places, student and candidate numbers, school officials' names, and signatures; keep schools and grades, which the questions ask about. Look at every image after blurring, since text recognition misses some fields. The images live in the private bucket `workbook-files` at `<cohort>/<workbook>/i<n>.<ext>` (migration 20261111090000), readable by whoever reads the workbook and changed only by its leaders; block text names each as a line `![](i3.png)`, and pages show it through a signed link for an hour. Bring in the workbooks also refills a workbook still reading "[An image]", but only when its blocks keep the same keys and types, so no answer moves. Never bring in a document with a person's identity on it unblurred.

## More of Course Builder in the add-on (November 11, 2026)

**A leader can feature several people at once, chosen at random, as the quietest, or by how they voted; put one written answer on every stage, without its author's name until shown; put one breakout room's people and workbook answers on every stage; run the same rooms again; and ask an earlier question again.** Ben, on the audit's list: "All of them and you can decide on order." His yes to the list includes written answers reaching the room, which had been kept from it.

**Why:** these are the moves Ben's own lesson plans make ("Debrief by featuring some of the strongest answers", "5-up with poll", Feature Breakout Groups). A learner cannot read another person's answer or another room's workbook, and every stage is drawn by its own person's panel, so what only a leader could read reaches the room through one function that gives exactly what the leader put up.

**How to apply:** migration 20261111070000: show_state stages `people` (featured, up to 8), `room` (a group), `answer` (a live_answers row) with `named`; `on_stage(session)` returns the answer's words (and name only when named) or the room's people and workbook answers, to people in the cohort only; parts may carry `feature` and `feature_count` on any kind, and question parts `rerun_of`. A rerun part finds its copy by `live_checks.rerun_of`, never by wording, since both have the same words. Same rooms again lives in the leader's browser (`hs-breakout-last:<session>`), because ended breakout groups are deleted. The importer reads repoll and poll-comparison elements by any attribute naming an earlier poll; their real export shape is unseen.

## Drafts are their leaders' alone (November 11, 2026)

**A draft cohort is where leaders build and try a course before learners can reach it: only its leaders see it, and when a leader runs one of its sessions in a Meet call, nobody else in that call follows it, becomes its guest, or can run their own session over it.** Ben: "Learnes should never be able to join a draft cohort. The whole point is that we need a way to build and develop cohorts (whether they are imported or not) before we allow them to be available to learners."

**Why:** joining already needed an open cohort, but running a draft's session in a call (allowed the same day so Ben could try his imported course in Meet) let anyone in that call in as a guest.

**How to apply:** `private.call_cohort` counts a run of a draft only for its leaders, so `is_cohort_call` and `join_call` see nothing for anyone else; `run_in_call` refuses a call already running another cohort's session even when the caller cannot see it (migration 20261111100000). Opening a draft is still the setup step Open for joining.

## A course keeps everything it came with (November 11, 2026)

**Everything a Course Builder export carried is kept with the cohort it became, for its leaders: learning outcomes, grading weights, stage layouts, participant filters, and whatever no page uses yet. Learning outcomes come into the cohort by number and take their names from Course Builder's catalog; grading weights are kept and never used.** Ben: "Learning outcomes are likely going to become a part of the cohorts system once we have fully built out the Human Shaped model. Grading weights will likely not ever be implemented (since we aren't giving grades, and I don't intend to take us in that direction), but I would like to preserve everything from the export in order to allow for multiple different teachers who might be leveraging their course builder content within our platform."

**Why:** a teacher's course is theirs, and what this site does not use today may be what the next teacher needs; a converter that drops fields loses them for good.

**How to apply:** `course_sources` (cohort_id, course_ref, export jsonb), read by the cohort's leaders and written only by the course-import function. /teach/import's Bring it into can bring a new export into a course already here (`course_imports.refresh_of`): it replaces the kept export and the outcomes and fills goals and After only where a leader has not written their own, leaving the parts as they are. `cohorts.outcomes` is `[{ id: 'glo:N', ref: N, name, text }]` and `sessions.outcomes` their ids; the export has only numbers, so Name the learning outcomes on /teach/import fills names from Course Builder's `/api/v2/core/general_learning_outcomes/` list, read from a page signed in to Course Builder (CohortLib.nameOutcomes). Minerva's catalog never goes in the repository.

## Purposes, outcomes, After, and pre-class work (November 11, 2026)

**A session's Before says what it practices (its outcomes, never scored); each part can say what it is for (scenes.goal) on its page and in the panel; a session's After holds what it asks of people afterward, written by its leaders; and in the call a leader sees who answered each pre-class workbook and can put one written answer on every stage, without its author's name until shown.** Ben, on the audit's four inspirations: "Please take the inspirations you have found and build them out so that we can have a fully polished session page and a fleshed out Google Meet Add-on."

**Why:** Course Builder ties each class to the outcomes it practices and each activity to a goal, and its Feature pre-class work debriefs from what people already thought. A purpose read before a part invites people in; a debrief that starts from their own words keeps the thinking with them.

**How to apply:** `scenes.goal` (migration 20261111110000) comes from an activity's learning goal when its author wrote one to show, never Course Builder's placeholder or "N/a", and a leader edits it as Purpose on the part. `sessions.after` (migration 20261111100000) shows in After for everyone and is written there by leaders. Pre-class work is the session's individual workbooks; stage `work` points at one `workbook_answers` row (now with an `id`) from this session's own workbooks and shows through `on_stage()` like a written answer. The breakout clock already warned at two minutes in the main call; a room's own panel now says so too. Editing a part keeps the settings its form does not show (ShowLib.carriedConfig), which before this dropped an imported part's document, featuring, groups, workbooks, and question settings.

## What another class platform taught, November 11, 2026

**A session can be returned to moment by moment, and nothing on that timeline scores anyone. Feedback a leader gives a learner is private to that learner; a leader sees their own share of the talking and no one else's; a session can have no call.**

**Why:** Ben asked for a study of Minerva's Forum "for inspiration... not to implement everything," then: "Feedback that is given directly to the learner should be private to them. I think that if the leader is aware of their own talk time, they are more likely to ask questions rather than continue to talk (dominating the conversation). And yes, a session without a call should be possible. Please implement what you have learned from forum and all that you have documented." The study's notes stay private, since they describe Minerva's product; what came of it is described here in Human Shaped's own words.

**How to apply:** The recording tab lists a session's moments beside the video (parts, questions, answers, reactions, talk, work shown, marks, feedback), each opening that second; a learner sees only their own (session-replay.js, replay-lib.js). `sessions.recording_started_at` places what the add-on kept by the clock, written by the recorder or lined up once by a leader. Marks (`session_marks`) are private to whoever made them. Feedback (`moment_feedback`) is a draft until the leader shares it, then reaches the learner in their own private repository through the reminders function, and cannot be taken back. Announcements post as issues in the cohort repository at the time chosen. A leader's own talk share shows on the After tab and in their panel, from the recording. Not taken from the study: tracking whether a tab is in front, grades and rubric scores, absence ledgers, tables comparing learners, and controls Meet already has.

## Any Google account leads to your GitHub account (November 12, 2026)

Ben, signed in to Meet as one Google account while his Human Shaped account
knew two others: "any account you login with on Google Meet will be able to
see the cohorts you have, so long as you are logged in on Github correctly
... it has to be far easier to login and the process needs to be intuitive
throughout."

**Why:** GitHub is the identity that holds cohorts, and people sign in to
Meet with whatever Google account their school or work gives them. A Google
account the site had never seen made an empty account, and the old "Link
your GitHub" step could only delete it, so the same Google account started
over every time.

**How to apply:** An account may hold any number of Google sign-ins. When a
Google sign-in lands on an empty account, the panel asks once for GitHub;
the empty account offers a one-time code (`offer_account_merge`), the small
window goes straight to GitHub, and the GitHub account takes the code
(`accept_account_merge`), which moves the Google sign-in onto it and removes
the empty account only if nothing else belongs to it. "Not now" goes on and
is remembered for that account. /account/ lists every Google account and adds
more. Holding both sign-ins at once is the proof of ownership; never move an
identity on one sign-in alone.

## Pictures on slides, and what an imported course shows in Meet (November 12, 2026)

Ben, running an imported course in Meet: "a huge number of the resources were
poorly rendering (too big for the window) or just didn't load at all", then:
"add images to slides as well, as that is definitely something we would want
as a capability."

**Why:** measured in a real call, Chrome draws no PDF inside Meet's frames, and
a picture or video framed like a web page draws at its own size. The slide
renderer drew no images at all, so a course built on slide decks and
screenshots had nothing that worked on the stage.

**How to apply:** a picture is markdown, `![what it shows](https://...)`. Alone
on a slide it fills the slide; under a headline it sits beneath it; with other
words the slide becomes two columns with the picture on the right
(`tools/deck-kit/entry.ts` places it in the renderer's own column). Leaders
upload pictures from the session page's slide editor into the public
`slide-pictures` bucket under the cohort's id; only its leaders may add one. A
PDF deck becomes picture slides (its pages rendered and stored the same way),
so the leader moves everyone through it; a PDF left as a document opens in its
own tab. A part's picture or video fits the stage, and anything beside a
question can be enlarged on each person's own stage. Imported steps that
feature people are talk parts, never Showing work, and a long imported poll
splits into its passage, as a slide, and its question.

**Amended November 12, 2026.** Ben: "Private docs should be copied so that they
can be used in humanshaped.org more easily ... you can fix content so that it
makes sense." A breakout's group documents become Human Shaped group workbooks,
copied from the documents (a wide table becomes a list a panel can show, and a
blank page becomes a place to write), so nobody needs access to another
organization's Drive. Course Builder's template lines ("[Useful for: ...]",
"[do a subsequent task]", "n/a") leave leaders' notes on import.

## Kinetic slides (November 26, 2026)

**A slide can be kinetic: a `kinetic` fence names how its points arrive, out of
twelve kinds, and each point is one step of the deck the leader already walks
with Next.** Ben, November 26, 2026: "I'd like to make the presentations that
are possible within the Google meet add-on and on humanshaped.org, like these",
pointing at a deck where every slide is a 3D scene, with a builder spec, "but
please make use of the repository to make sure that what we build fits within
our overall scope." Then: "The slides should be called 'Kinetic' slides. I'd
like you to develop at least 10 different types ... I'd like to be able to add
images if possible at some point."

**Why:** the spec proposed a second system: deck files in GitHub, a new editor
with a GitHub token, a new sync channel, and a privately published add-on. The
site already has each of those things in its own form. Decks are database rows
edited in the slide studio, every stage already follows one shared position
(slide and step), Meet's co-doing client is refused to add-ons (measured
November 7), and the add-on is public. So a kinetic slide is one more block in
the deck we have: nothing new is sent through a call, a late joiner's stage opens
with the pieces already in place, and a leader writes it the way they write a
table or a diagram. Each kind says something about how its points relate
(built up, piled up, one at a time, in turn, in order, in a cycle, one causing
the next, rising, narrowing, growing, in time, said large), which serves
understanding better than a new spectacle for every talk, the spec's own
argument for a library of templates. The kinds take their metaphors from the
reference deck and from common visual ones; nothing of that deck's code, art, or
words is used.

**How to apply:** the text is

    ```kinetic
    ---
    kind: stack | pile | forward | spotlight | path | loop | dominoes | stairs | target | grow | timeline | gather
    ---
    - One point
    - A point with a picture ![what it shows](https://...)
    - When: a timeline point puts its "when" on the line
    ```

with at most eight points (`SlidesLib.KINETIC_KINDS` names each kind and when to
use it). The first slides used the fence name `motion`, which still reads.
`SlidesLib.kineticOf` reads it and `frames` stops at each point. The stage draws
it with `assets/kinetic-kit.js`, which loads three.js (vendored,
`assets/vendor/three-0.170.0`, MIT) only when a kinetic slide is showing, keeps
one WebGL context per stage, honors reduced motion by placing each piece without
moving it, announces each new point to screen readers, and plays no sound.
Pictures are drawn on the card of the kinds that have cards, and only from hosts
that allow it (CORS: Supabase storage and humanshaped.org do); one that fails
leaves the words. Every other place a slide is drawn (thumbnails, the corner of
an app, the session page, a device without WebGL 2, a lost context) gets
`SlidesLib.still`: the headline and the points as an ordinary point-by-point
slide, so the fallback is the same slide, not a picture of it. Every drawing of a
deck goes through `SlidesLib.kit(DeckKit)`; calling the deck kit directly would
draw a kinetic slide as a code block. In the studio, Kinetic under "Add to this
slide" turns the slide's own points into kinetic points; the side shows each
kind as a picture (`assets/kinetic/<kind>.png`, made by `look.mjs --thumbs`) and
each point as a row with its picture, Up, and Remove; Play shows it moving. A new
kind is a function in `KINDS` in kinetic-kit.js and a row in `KINETIC_KINDS`;
look at it with `node tools/motion/look.mjs <folder>` before it ships, which
draws every kind at every step, stepping back, with one point and eight, and
with a picture.

A computer that cannot keep up while pieces move (most of 24 frames slower
than 45 ms) draws from then on at its own pixel size, without shadows, with
half the gathering pieces, and with nothing moving between steps, so a class
sees every step rather than a stutter. Between steps a kind that sways draws at
most 30 frames a second. `look.mjs` also checks reduced motion, the lighter
drawing, and fifty trips through every kind for anything that grows (each
scene's lights free their shadow maps). The studio warns under a point longer
than eight words, offers Picture only on kinds that draw one (blocks and
gathering words draw words only, `pictures: false`), and says so when a kind
change leaves pictures unshown.

## A deck owns its pictures (November 27, 2026)

**Each picture on a slide lives in its deck's own folder of the private
`deck-pictures` storage, `<cohort>/<part>/<name>`, and the deck names it
`![words](pic:name.webp)`. A picture the deck stops using is deleted when the
leader next opens or leaves the deck, and removing a part or a draft cohort
deletes its folder.** Ben, November 27, 2026, on a test picture nobody could
remove from the public `slide-pictures` bucket: "That doesn't bode well for
being able to do this in production", then "I don't love this implementation
at all ... I think you need to do more research", and on this design: "That
seems far more sustainable."

**Why:** the old bucket was public and add-only, so a wrong screenshot (a
learner's name, an email) stayed open to anyone with its address and only the
project's master key could take it down, and nothing said which files any deck
still used. The board already kept its files per board in a private bucket,
and tldraw and Excalidraw both tie a picture to the document that holds it and
clean it up with that document. One folder per deck means no two decks share a
file, so deleting one can never break another deck. Private storage means the
not-signed-in Meet stage cannot read a picture by itself: each person's
signed-in panel makes twelve-hour links (`DeckPictures.prepare`) and sends them
with every stage message (`pics`), and the deck's text keeps the short name, so
no link that runs out is ever saved. Pictures are shrunk to 2000 px and WebP in
the browser before upload.

**How to apply:** never write a storage address into a deck; upload through
`DeckPictures.upload` and keep `pic:` names. Anything that copies a part to a
new part must copy its folder too (today `copy_scenes` copies no slides at all,
so nothing is copied). Tidying never runs mid-edit, so undo never reaches for a
deleted file, and skips files under ten minutes old. The old public bucket is
emptied by the move in `20261127020000_slide_pictures_gone.sql`.

## Kinetic kinds that relate things (November 30, 2026)

Kinetic slides show how things relate as well as one thing after another.
Ben: "There are many other ways of conveying information than doing it
sequentially. For example, contrasting information or diagrams that help to
better understand a concept... much more capabilities than essentially making
bullet points more interesting."

**Why:** a list of points that arrive in order teaches only order. Teachers
explain by contrast, change, grouping, weighing, placing, overlap, cause, parts,
size, and meaning; the research (Beautiful.ai's smart slides, SmartArt, Roam's
six ways of seeing, Caviglioli's graphic organizers, Duarte, Prezi's zoom,
Mayer's signaling and segmenting) names these over and over.

**How to apply:** twelve kinds (versus, flip, ask, sort, scale, spectrum, venn,
matrix, cause, zoom, size, define) are written the way every kind is, one line
a point, so a deck stays hand-writable text: "left | right" for a point's two
halves, two spaces of indent a level down a chain of causes, and "labels: A | B"
in the fence's head for two named sides. Steps come from `SlidesLib.beatsOf`,
which is also what a slide without 3D shows, never a second count: ask and sort
take two steps a point so the room can think, flip and define first show the
whole. A kind's row in `KINETIC_KINDS` says how it is written (pair, labels,
depth, lead, two) and the studio draws its fields from that. Every kind is
framed by `front()` under the headline, and `look.mjs` fails on any words that
overlap or reach the headline, measured from `KineticKit.boxes`.

## Workers deploy with one Keychain Cloudflare token (November 30, 2026)

**Rule**: Deploy this repository's Worker with `tools/cf.sh wrangler deploy`, never `wrangler login`. The script hands wrangler the owner's one Cloudflare API token ("Claude Code deploys (humanshaped workers)": the Edit Cloudflare Workers template, the owner's account, All zones, no expiration), kept in the login Keychain as `cloudflare:CLOUDFLARE_API_TOKEN` and shared by every repository on the account. The token moves only through pipes: never echoed, on a command line, or in a file.

**Why**: wrangler's OAuth login expired on 2026-11-30, though its key was in the Keychain, and every deploy stopped at "You are not authenticated." The owner: "The whole reason why we were using the keychain version of the Wrangler login was so that this wouldn't happen again ... I don't wanna have to keep doing this"; then "Can all of my repositories use that token easily?" and "Yes, please do that." Also: "I definitely don't mess around in the creation of workers ... you need to be responsible for creating and deploying workers."

**How to apply**:
- `tools/cf.sh check` says whether the token is active, never showing it; `tools/cf.sh wrangler <command>` runs any wrangler command with it, in the Worker folder (`--dir` for another).
- Agents create and deploy Workers themselves; the owner is never asked to log in or to create a Worker.
- Here there are two Workers: `tools/cf.sh wrangler --dir tools/rooms deploy` and `--dir tools/video-relay`. `tools/diag.sh keygen` sets DIAG_KEY through it.
- A new computer: create the token as above, copy it with Cloudflare's own Copy button, then `pbpaste | tools/cf.sh store && pbcopy < /dev/null`.
- Revoking the token stops deploys in every repository at once. A brand-new token can be refused (code 10500) for about a minute.
- Source: UniversalAppTemplate's `tools/cf.sh` and its `secrets-without-bookkeeping` skill (one-time steps).

## Words on a kinetic slide are never lit (November 30, 2026)

**Rule**: a kinetic slide's words (every card face, label, and pill) are drawn unlit, at their true colors (`MeshBasicMaterial`, no tone mapping). Only bodies, edges, floors, and shadows take the lights. A point already said is marked by a small, even dimming, never by a light's angle. Kinds that lay things out like a page (Side by side, Sorted into groups, Placed on a line, Circles overlap, Four corners, Causes branch, Zoom into the parts) use flat labels and pills (`label()` in `assets/kinetic-kit.js`), so the twenty-four kinds do not all look like the same cards.

**Why**: Ben, November 30, 2026: "Many of the individual cards on a slide are now darker than they should be because of the issues we've had with shadows. I think we need a better solution for that as well," and "each of the slide types could use some design iteration so that they don't all look the same." Moving the key light and turning off shadows per kind (the `FLAT` list) only moved the darkness around: a face turned from the light, or under a neighbor, still went grey, and a grey card reads as "not important".

**How to apply**:
- A new kind builds its words with `face()` on a `MeshBasicMaterial({ toneMapped: false })`, or with `label()`; never a lit material for words.
- Mark what was said with `color.setScalar` between about 0.84 and 1, so it stays readable.
- Circles overlap writes each thing straight onto its region, each row as wide as its region is at that height; Zoom into the parts never hides a part's note once it is said.
- The kinds that still use cards dress them in their own material through `card()`'s `bg`, `fg`, `stripe`, `border`, and `alt`: Cards land in a pile are sticky notes; A spotlight moves has dark tags that turn bright when the light reaches them; A path has a colored sign per stop; Stairs climb has dark signs with colored words; Rings close in labels each point in its ring's color; Plants grow has cream plant tags; A timeline has dark cards outlined in color; Around a loop has outlined cards. Cards come forward keeps the plain white card.
- `node tools/motion/look.mjs <folder>` still checks every kind for overlap after any change.


## The session relay brakes every connection (December 2, 2026)

**A relay connection that sends more than 100 messages in 10 seconds is closed, and a who-is-here message goes out only when someone's part really changes.** Counted in memory (the socket's attachment), never storage.

**Why:** in the first two-account test of live editing, `/plan/` resent its position on every who-is-here list and the relay answered every position with a new list, so two pages echoed at each other: 196,098 Durable Object requests in under a minute on the Cloudflare account every app shares. The free plan counts incoming socket messages at one twentieth, so the rooms kept working (checked: a room still opened), but a heavier loop or an alarm would not have been forgiven.

**How to apply:** any message a client sends in answer to a message from the server must change state on the server, or it is dropped there; check both ends of every reply path before a two-person test, and read the account's Durable Object requests (Cloudflare GraphQL, `durableObjectsInvocationsAdaptiveGroups`) right after one.

## Every editor of a session file saves, the keeper first (December 2, 2026)

**The keeper saves a session file a few seconds after a change, and every other editor saves too if the keeper has not ten seconds later; a page silent for two and a half minutes stops counting as here.** The status says Saving from the first keystroke until a save is confirmed.

**Why:** in testing, a test frame closed without a goodbye stayed listed as the keeper, so no one saved, while the page said Saved to Drive; seven new parts were lost on reload. A keeper is a convenience that saves Drive writes, never the only path to Drive.

**How to apply:** any "one client writes for everyone" design needs a backstop writer and an expiry for clients that vanish (a check-in, not an alarm); a save status shows what is confirmed, not what is hoped.

## Whoever changes a session saves it (December 3, 2026)

**The person who makes a change saves it a few seconds later, keeper or not; the keeper saves changes that came from others only ten seconds on, as a backstop; another editor's save notice never marks a newer change made here as saved.** This refines "Every editor of a session file saves, the keeper first".

**Why:** with a second tab of the same person open in another window, that tab was the keeper, and Chrome slows timers in background tabs, so a change typed in the front tab took about fifteen seconds to reach Drive. Reading the code also showed a save notice from the keeper cleared this tab's pending save even when it held a change the keeper had not seen, which could lose that change.

**How to apply:** when picking who writes, prefer the client where the change happened (it is in front of the person); count local changes and clear "unsaved" only for the changes a save actually covered.

## A page reaches the stage only after the frame check (December 3, 2026)

**Every route in the add-on that puts a learner's page on the stage asks the rooms worker's /frame first, and a site that refuses never goes up; the learner hears it before anything is queued, and is offered their screen instead. A blocked window is always said, with a link that opens it.** ADDON-DESIGN.md, "Show your work".

**Why:** in Week 4 a learner pressed Ask to show my work, which queued her app's address unchecked; her site sends X-Frame-Options DENY, so the leader's stage said it refused to connect, and her pop-up blocker stopped the sharing window without a word. Only one of four routes (Show it in Now) checked.

**How to apply:** queue or pin a page through `pinItem` or `siteVerdict` in `addon.js`, never with a bare insert or `setPin`; a screen needs no check, and GitHub's links are drawn as words so they skip it. Test every `window.open` result with `AddonLib.windowBlocked`.

## What learners see is decided once, and the leader sees it drawn (December 3, 2026)

**A learner's panel heading, first words, and leading section come from `AddonLib` (`learnerHead`, `learnerWhat`, `learnerSees`; an open room's from `guestParts` and `guestSees`), and the leader's Learners see card draws a miniature from those same answers.** ADDON-DESIGN.md, "Learners see".

**Why:** the leader's What learners see now was a second, hand-written account of the learner's panel, and it drifted: after Show your work became two choices it still said Show my app to everyone at the top, and it said learners had no stage when each panel held one. Ben, after Week 4, still could not tell what was on a learner's screen.

**How to apply:** change what a learner sees in `addon-lib.js` and both panels follow; never write the learner's heading or section order again inside `addon.js` or `open-room.js` (the test fails if you do). Facts about people on the card come only from recorded state (presence, answers, the queue, an address, the /frame verdict), never from what was not recorded.

## The cohort script lives outside the public app's project (December 3, 2026)

**tools/meet-events runs on its own Apps Script default project in the Workspace organization; the Cloud project `human-shaped` holds only the public app's clients (site sign-in, and the two Workspace add-on clients).** tools/meet-events/README.md, "Where the script lives".

**Why:** Google's OAuth verification of `human-shaped` asks that the demo video show every OAuth client in the project and that requested scopes match the app. The script's "Apps Script" client carried full Drive, Calendar, Sheets, and send-mail scopes for one internal account, which no public feature uses and no video could honestly show. Ben chose to move it out (December 3).

**How to apply:** never attach an internal script or tool to `human-shaped`. The hub trusts the script by the exact client ID in `GOOGLE_ID_AUDIENCES`; when the script changes project or name, run `whoAmI`, read the audience, and update that secret, then run `processSetupRequests` and see it reach the hub. Deploy Edge Functions through the Management API (`POST /v1/projects/<ref>/functions/deploy`) if the Supabase CLI times out, as 3.5.0 did on December 3.


## Review videos follow one process (December 3, 2026)

**Every review or demo video is made with the `review-demo-video` skill (`.claude/skills/review-demo-video/`): the reviewer's checklist and a captioned storyboard first, the test account's grants revoked so every scope shows, one continuous take per part, the agent's overlay removed, reading-hold pacing, and a frame-by-frame check before upload.**

**Why:** the Google OAuth video took five versions on December 3, each unusable for a reason a plan would have prevented: the agent's overlay on screen, frozen stretches, a collapsed "see the 5 services" consent screen, scenes stitched from several takes that repeated and backtracked, and no frame-by-frame check before it reached Ben.

**How to apply:** fill in the storyboard template before filming, build with `tools/build_video.py`, and pass the review gate before uploading. The accepted video (youtu.be/310tH5Y6HUk) was rebuilt from a storyboard file with that tool to prove it.

## A video plays in step through the call's own room (December 3, 2026)

**The call's room keeps one video state (source, playing, position, rate, and when, stamped by the room's own clock), changed only by whoever leads, from the panel; every stage plays its own copy and steers toward it: under 0.15 s it is left alone, up to 2 s a file or archive.org video plays 5 or 10 percent faster or slower until within 0.1 s, YouTube jumps over 0.75 s, and anything over 2 s jumps.** ADDON-DESIGN.md, "Video together"; research/sessions-loop/R4-synced-video.md.

**Why:** Ben: "This includes watching synced videos together in a Google Meet." Meet gives add-ons no co-watching (co-doing is refused to us), and its stage cannot start a video on its own, so each person presses once and the room is the only clock everyone shares. A device's own clock can be minutes off, so each stage estimates the room's from timed pings, keeping the one with the shortest round trip.

**How to apply:** the rules are in `assets/video-sync-lib.js` and the room's `video`, `vreport`, and `time` cases in `tools/rooms/room-logic.js`; a source the room accepts must also pass `VideoSyncLib.sourceOk` (the test keeps them the same). A cohort's stage opens its own connection with role `watch`, which is never counted as a person. The panel's controls are `VideoPart.panelActions(box, ctx)`; never add a play control to the stage, which has no sign-in. Marks with the video's time need migration 20261203020000 applied first.

## The add-on counts as installed once it has been opened in a Meet call (December 3, 2026)

**Getting ready before the first session marks Human Shaped in Meet done only from a record of the person opening the panel inside a Meet call, signed in (`addon_opens`, written by `note_addon_opened()` from `assets/addon.js`); the install itself is never claimed either way.**

**Why:** Ben: "They would have to have the add-on installed in order to access the breakout. This shouldn't be a problem." Google tells no one who installed an add-on, and the site says only what it recorded (COHORT-DESIGN.md, rule 2), so a leader reads "Add-on not seen in Meet", never "has not installed it". A guest, an agent, or the standalone panel outside Meet writes nothing.

**How to apply:** the steps, what blocks being ready, and when the check shows are in `CohortLib.setupSteps`, `isReady`, `readinessWindow`, and `readinessFor` (tests in `tools/test/readiness.test.mjs`); every page reads `addon_opens` on its own, so a failed read leaves the add-on steps unmarked rather than undone.

## A breakout room is recorded only when its leader asks and nobody in it declines (December 4, 2026)

**A room is recorded by one of its own members, in their own Drive, only after the leader ticked Record the rooms at launch; any member's Not this time before it starts stops it for good; only the cohort's leaders and that room's members can find the recording; and nothing reads it.** ADDON-DESIGN.md, breakouts rule 14; research/sessions-loop/K5-breakout-recording.md, route (a).

**Why:** Ben, December 4, 2026, choosing each recommended option: "The leader turns it on at launch, and any member can choose 'Not this time' before it starts"; "The cohort's leaders and that room's members"; "Watching only, with no talk time or reading." A room is where people say the half-formed thing, so the room hears the notice from one of its own, sees who is recording, and can say no without being named. The leader is never in a room's call, so only a member's own browser can capture it, at $0.

**How to apply:** every write goes through `start_room_recording`, `decline_room_recording`, and `finish_room_recording` (migration 20261204010000); the tables have no write policies. The room's link lives in `room_recordings.drive_url` and must never be copied into `sessions.recording_url`, which is what the session reader works from (`tools/test/room-recordings.test.mjs` fails if the reader or the recorder crosses that line). The video relay knows a room's file through `exchange_video_known()`. The file is shared with anyone who has its link, as session recordings are, because the relay needs that to play it; who can see the link is the access rule. Deleting the recorder's account forgets who made it and keeps the room's recording.

## Feedback is on a learner's moment, and the learner can answer it once (December 4, 2026)

**A leader's feedback can sit on one of a learner's own answers, a build they showed, or a model they saved, not only on a second of the recording, and the learner sees it beside that moment. The learner can reply once, in their own words, and neither the feedback nor the reply can be changed once sent.**

**Why:** the last Forum-parity gap (research/sessions-loop/R1-forum-parity.md, B4) was "a way for a learner to see feedback on what they did in a session." Feedback existed only on the Recording tab, by second, so a session without a recording, or a recording nobody had lined up, had nowhere to put it, and a note never said which answer it was about. Forum's version is an instructor's assessment against outcomes; the learner-centered version is a leader's words about one thing a person did, which that person can answer. One reply keeps it a conversation about the next step rather than a verdict, without turning the session page into a chat: longer talk belongs in the call or the cohort's conversation. No score, grade, or count of notes was added (`learning-orientation-design`).

**How to apply:** `moment_feedback.moment` holds `answer:<live_checks.id>`, `shown:<live_queue.id>`, or `model:<slug>` (migration 20261204030000), checked against the learner's own rows in that session once, when the note is written, because live answers and the queue are emptied when a cohort finishes and a note keeps its words. A note must carry a moment, a second, or both. Replies live in `moment_feedback_replies`, one per note, written only by its learner after it is shared, read by them and the cohort's leaders, with no update or delete policy; they go with the note when either account is deleted. The page draws both from one store (`moment-feedback.js`) so After and Recording never disagree; rules are in `moment-feedback-lib.js`. The reminders function says what a note is on and links to After; it needs a redeploy with `assets/reminders-lib.js` beside it. Workbook answers are not yet a moment.

## The rooms live on the main call's stage, and Meet's own list says who is in each room (December 4, 2026)

**While rooms run, the main call's stage shows a card per room (its people, its newest answers, the room board's step, and, on a leader's own stage only, who is in its call); after the call back the same cards are the debrief, where each room's one marked thing is put up by the leader, one room at a time. Who is in a room's call is read from Meet's REST API in the leader's panel, and a Meet participant is a member only through a Google account that member tied to Human Shaped.** ADDON-DESIGN.md, breakouts rule 16 and The rooms; research/sessions-loop/K7-breakout-control-center.md.

**Why:** Ben, December 4, 2026: "As long as it doesn't cost us anything, knowing who is in the call but hasn't opened the add-on yet is valuable information (it shows who is following instructions and participating)." Every room is a call the leader's own Google account made (breakouts rule 15), so the token the panel already holds (`meetings.space.created`) can read who is in it, free and far inside the quota, with no server and no Pub/Sub. Forum grades rooms by talk time and can listen unseen; ours shows what rooms think and make, and a visit is always seen.

**How to apply:** Meet is read only by `assets/meet-presence.js`, with every URL, matching rule, and the polling schedule in `assets/rooms-view-lib.js` (tested); no other file calls `meet.googleapis.com` for reading. Readings are never stored. `google_people()` (migration 20261204050000) maps Google IDs to people of one cohort for its leaders and says nothing about anyone else; a failed or refused read falls back to the panel's own presence without a word. A room's mark lives in `groups.show_pick` and is written only through `pick_room_show()`, by someone in that open room, until the call back. Every stage reads the rooms through `on_stage()` only while a leader has them up.

## /meet/ is one page about sessions in Google Meet, for anyone (December 4, 2026)

**`/meet/`, titled Sessions in Google Meet, is the one page about the add-on and building a session, written for a teacher or facilitator who has never seen Human Shaped; a cohort's learner is one section of it (#cohort), and an open room's Use it in your own call goes there.** PAGES.md, "Sessions in Google Meet".

**Why:** Ben, December 4, 2026: "Using your own call is the right call to action at the end of a session. It should link to either the plan page or a newly developed marketing page for the add-on. and session building on the human-shaped site," and "If we need to consolidate multiple pages ... please do so. But only if you are actually designing the page." The old `/meet/` opened on a cohort, so the people the end link and the Marketplace send (no account, any subject) met a page about someone else first, and a second page about the same add-on would have broken "one home for each thing."

**How to apply:** the page answers, in order, what happens in a call, building a session, running it, breakouts, what it costs, what it never does, and how to start, with Build a session (`/plan/`) and Get the add-on (the Marketplace) as its two actions. `#add` and `#never` keep their names because other pages link to them. `/meet/before/` and `/meet/built/` keep their own jobs. The end link's address lives only in `PanelWords` (`endHref`); `tools/test/panel-words.test.mjs` checks it and the page's two actions.

## A Drive session keeps each run's record in its own file, and the host decides (December 4, 2026)

**When a session opened from a `.humanshaped` file runs in Meet, the host's panel writes that run's record into the file's `runs`: about once a minute when something changed, and once at the end with that revision kept forever. It is on unless the host turns off Keep this session's record in the file, and while it is on everyone else is told: "The host keeps this session's answers in their Google Drive." From 180 kept revisions the panel offers Make a copy to keep saving.** ADDON-DESIGN.md, Open rooms, rule 16; PLAN-DESIGN.md, The file.

**Why:** Ben, December 4, 2026: "I'd like to be able to have a record within the single .humanshaped file for each time that the session has been run," and "let the user decide about whether or not to save the session data to their human shaped file. If they don't select whether or not to save it, it should default to save. I don't think very many people would run a session 200 times, but there should be some kind of warning for if they are getting close and it should ask them if they want to make a copy of it in order to continue saving session data." An open room keeps nothing after the call; the host's own `drive.file` grant can hold the record at $0, in a file they own, can read, and can delete, with nothing kept on humanshaped.org. A record of who was present and what the room answered is what the host already saw; a room gets no talk time, ever, and no audio or words spoken.

**How to apply:** the record is built only by `assets/run-record.js` (`RunRecord`), in one compact shape: names once, presence as minute ranges, answers as the room showed them, unnamed (an hour with thirty people is about 31 KB; past 100 KB it drops marks, then dots, then shortens answers). It is written only through `SessionRuns.write` and only by the panel that opened the file (`hs-room-runfile`), with the token the panel already holds; no token shows Connect Google Drive and writes nothing. The room carries `keeps` (host-only `keeps` message, and `start` with `keeps`), so the line follows the choice; the rooms Worker needs a deploy for guests to see it (`tools/cf.sh wrangler deploy` in `tools/rooms`). Kept revisions are counted with `MyDrive.kept`; the copy is `MyDrive.copy`, and the run, `hs-room-runfile`, and `hs-room-drive` all move to it. The plan editor lists Past runs under the run of show. *Check: `tools/test/run-record.test.mjs`.*

## Every control in a Meet panel comes from PanelControls, in one of six weights (December 4, 2026)

**A panel's buttons, links that act like buttons, menus, rows, steppers, and segmented controls are made only by `assets/panel-controls.js`: primary (filled, one per view), tonal, outline, text, icon, and danger, each with an icon from one table of verbs, and an icon alone always carries its words as a tooltip and an aria-label. Headings name what the leader sees (the part's kind, Speaker notes, Everyone, Change this part), never the code's sections.** ADDON-DESIGN.md, "Controls in the panel"; the audit is `research/sessions-loop/D7-panel-controls.md`.

**Why:** Ben, December 4, 2026: "Why are we using words like 'this part' or adjust in the sidebar? And I still think that we need better design for all of these buttons that are just text with a round circle around them." Counted in the renders, a question part's Session tab had fifteen identical outlined pills of words, so the action pressed every minute looked exactly like the one pressed once, and every panel drew its buttons by hand, so no fix reached them all.

**How to apply:** draw a control with `PanelControls.b(words, weight, onPress)` (or `.link`, `.submit`, `.menu`, `.row`, `.stepper`, `.segmented`); a new verb gets its icon in `PanelControls.ICONS` and its symbol in `assets/icons.svg` (Phosphor, regular weight) in the same change. `tools/test/panel-controls.test.mjs` fails on a hand-made `btn-` class in a panel's code, a pill whose words have no icon, an icon-only control without words, or "This part" or "Adjust" as a label.

## The panel keeps one filled button in view, and never moves a control under the pointer (December 4, 2026)

**Each filled button carries a rank (where to be 3, an answer to send 2, a tool's action 1, the bar's Next 0), and `PanelControls.settle` draws every other filled button in view as tonal; tonal is a tint near the panel in both themes; the header holds its height, the breakouts list keeps its actions above the rooms, a part's own controls fold while the rooms run, and a control drawn after a press ignores a click within 0.7 seconds of it.** The rules are ADDON-DESIGN.md, Controls in the panel, rules 12 to 21; the audit is `research/sessions-loop/D7-panel-controls.md`, "After the first real call".

**Why:** the first real call of the redesigned controls (December 4, 2026, dark theme) showed four strong fills on the leader's Session tab, because Meet's own dark tonal blue reads as filled, and after Call everyone back now the panel reflowed and put Play under the pointer, so a second press would have played the video for the whole room. Ben, that day: "Why aren't we leveraging icons with short text or other design patterns for interface design that are literally used by every app in existence?" Choosing each view's filled button by hand could not cover every moment (a rooms part before launch has both Launch breakouts and Next), so the rank decides, and the hand-chosen weights stay as the default.

**How to apply:** give a filled button that is where to be `{ rank: 3 }` and an answer to send `{ rank: 2 }`; leave a tool's action unranked; never make a part's own action (Play, Reveal answers, Put the video up, Call everyone back) filled, and never fill the header's Clear. Put a section that opens in place in `PanelControls.disclosure`, a choice of one in `PanelControls.radio`, and keep a row of room-wide actions above content that grows. `tools/test/one-primary.test.mjs` runs the panel's drawing code in a small DOM and counts.

## The person first: a new headline, a Method page, and Sessions in the menu (December 8, 2026)

**The home page's headline is "The future should still be shaped by humans.", and the same line is the social preview (assets/og.png) and every page's og:image:alt. The menu is Principles, Method, Cohorts, Sessions, Apps, Events: Method is /path/, now a page of its own, and Sessions is /meet/. The home page runs hero (with the principles), human-shaped problems, the method, the hour, the three moves, the room in Google Meet, the apps, and the ways in. The footer has Take part (Your account, Lead a cohort, Run a session, which is /meet/) and Tools (Build a session, Connect your agent). /meet/ stays Sessions in Google Meet, the page for anyone running any session (a class, a meeting, a workshop, a cohort); the cohort's show-your-work hour is one kind of session on it, below the add-on's own parts, and the home page shows the room right after human-shaped problems.**

**Why:** Ben, December 7, 2026: "The human is the one and only essential component. The agent is what accelerates the process. It is the tool you use. It is never the core of the work," and "It is okay to mention AI or Agents. They are the tool itself and we should not be afraid to talk about them, but it should never move away from the principles and we should always keep the human and their development process at the forefront." He picked the headline the same day ("I like the direction of 'The future should still be shaped by humans.' As the hero line"), and on December 8: "Alright, I think it is time to implement the recommended updates. The hero should influence all locations where it showed up." The old headline led with apps and the old line under it with AI; the method that built six apps had no page, and the hour the cohorts proved (plans, one move from the method, try each app, write your next round, questions) was written down nowhere public.

**How to apply:** a line about Human Shaped should still be true with "AI" or "agent" taken out. A length says "Cohort Prep, then five weeks". Names: Human Shaped for the place, human-shaped as the adjective, the Human-Shaped Principles as the title, humanshaped only in the wordmark and addresses. No face on the site but Ben's without that person's permission. The menu keeps its own row below 64rem, because six items don't fit beside the wordmark. The copy came from the Dec 7 audit (Claude Doc "Human Shaped website audit"); its open questions are still Ben's.

Ben, later on December 8: "I feel like the page that spoke to the add-on and leading non-cohort sessions is lost or buried." The first pass had retitled /meet/ "A room for showing your work" and put the cohort's hour above the add-on's own parts, which undid the December 4 decision that /meet/ is for someone who has never seen Human Shaped; the footer's Run a session pointed at a learner's page. Both were put back.

## The default session is the five-part hour (December 8, 2026)

**A session with no plan of its own runs on the five-part hour, and Start from the five parts and the course's plan for a week both add it: Your plans from last week (6 minutes, `arrive`, talk), One lesson from the method (8, `move`, talk), Try each app (30, `show`, Showing work: the whole call with the queue), Plan your next week (10, `start`, writing), and Your questions (6, `check`, question). Built for 60 minutes and scaled to the cohort's length, with no break. The seven-part session (Arrive, Show what you built in groups of three, a break, One value at work, Read one real prompt, Start, Check for understanding) is gone from the code, the tests, and the design docs.** SESSION-DESIGN.md, The default hour; ADDON-DESIGN.md, The five-part hour in the panel.

**Why:** Ben, December 8, 2026: "none of the older sessions or plans should stay if they contradict our updates. The goal of the audit was to solve for the whole site." The site now teaches this hour on /meet/#show, the home page, and the leader's guide, and the cohort that proved it ran its first four parts as its own plan from week 3, while every session without a plan, the panel's words, the course's fallback plan, and the MCP server's agenda still ran the October hour. Try each app is the whole call because the leader's guide picks who shows next from the queue and keeps groups of three for a cohort of eight or more, and the template's 60-minute plan, the one most cohorts get, runs it as Showing work; a breakout part for every cohort would send people to rooms that a small cohort does not have. The cost: a cohort of eight or more gets the whole-call version by default, and its leader makes the part In groups. The week's board was the old hour's own part, so the fallback plan no longer places it; One lesson from the method is the leader's talk, with the moment on a slide, and a leader who wants a board adds an On the board part.

**How to apply:** change the hour only in `CohortLib.PARTS` and the two `PART_KIND` maps (`ShowLib`, `ShowViewLib`). Code finds a part by its key or, for a session's own plan, by its kind through `ShowViewLib.partKeyOf`; Showing work and In groups both stand in for `show`, and `AddonLib.panelPlan` tells them apart by kind, so a whole-call Try each app opens the queue and an In groups one leads with the groups' order. Never index the parts by position. The Four parts board no longer falls back to a fixed list (`BoardTemplates.routineHeadings` returns null unless the plan has four other parts). The template's `docs/teaching/runs-of-show.json` on main still wins over the fallback when it fits, so it must carry the same five parts; `tools/sync_curriculum_fallback.py` copies it into `CurriculumLib.WEEKS`. *Check: `tools/test/cohort-lib.test.mjs`, `tools/test/curriculum-lib.test.mjs`, `tools/test/show-run.test.mjs`.*

## One design, everywhere: the December 8 audit (December 8, 2026)

**Every public page follows the same patterns: one name and one order for each place (Principles, Method, Cohorts, Sessions, Apps, Events) in the menu, the signed-in sidebar, the footer, and button labels; `aria-current="page"` on the menu's current item, with Method current on every stage, /stuck/, /connect/, and the leader's guide; one breadcrumb part (`nav.crumbs`) that ends at the parent; one title style for every h1 and no full stop on an h1 or a section heading; one band headline size; every page ending on one clear next step; new-tab links marked; and the five-part session written out in full only on /meet/#show.** DESIGN-KIT.md, Navigation, Next step, A link that opens a new tab, Small print; PAGES.md, The signed-in platform.

**Why:** Ben, December 8, 2026, asked for a design audit "to ensure all of the design patterns are both consistent and yield the best user experience," and: "Why would we only update part of it when I said we needed to update everything." The audit found the stage pages marking Cohorts, the sidebar calling the same place Open cohorts and listing it in another order, one button label pointing at two places, five h1 rules, two copies of the dark colors that had drifted (a hand-picked dark theme kept the light red, 2.71:1), no base rule for `.small`, two names for the tinted panel, and two forest panels stacked at the foot of the home page.

**How to apply:**
- Colors that change with the theme are written once in `:root` with `light-dark()`, and the theme is chosen only by `color-scheme` (`[data-theme="dark"]`, or the device's setting unless `[data-theme="light"]`). `light-dark()` is Baseline widely available as of November 2026; a browser without it draws no theme colors.
- The tinted panel is `.section.tint` (`.idea` is gone); `.band-ways` holds links to other places and `.band-steps` holds steps in order; the home page's apps showcase is a tinted panel, so the forest band is the only forest panel there.
- The footer's /meet/ link is Sessions, superseding "Run a session" in "The person first" above.
- Not changed, because Ben is choosing: the outlined buttons that end the home page's sections, the filled Sign in with GitHub in the header, and Excalidraw's toasts on boards.

## One design underneath: tokens, breakpoints, and the kit's parts (December 8, 2026)

**Every value a page's look depends on comes from a token in `:root` of `assets/site.css`: seven text sizes and three headline sizes, three weights (680, 600, 400), a spacing scale in steps of 4px, four corners, four shadows, and named colors (theme colors, plus fixed ones for the stage, video, boards, and slides; one red, `--danger`). Media queries use four breakpoints: 40rem, 48rem, 56rem, and 64rem (a max-width is one hundredth below). The header's menu has one rule: its own row below 64rem, beside the wordmark from 64rem. The Notice is one part (`.ui-notice`, with `.notice` as its older name), and nothing on the site is a pill.** DESIGN-KIT.md, Tokens and Notice.

**Why:** Ben, December 8, 2026: "We need to ensure all of the design patterns are both consistent and yield the best user experience," and "Why would we only update part of it when I said we needed to update everything." The first pass fixed what people see; underneath, the stylesheet still had 148 font sizes, nine weights, 95 spacing lengths, 37 radii, 42 shadows, 14 breakpoints (the menu governed by three that overlapped), and about 220 raw colors, with 104 class names no page or script used and dozens of rules written twice. Each new page picked its own values, so no page was consistent by default.

**How to apply:**
- Write a size, weight, space, corner, shadow, or color as its token. Values were moved to the nearest token where the difference is a pixel or less; a value kept for one part's geometry (a phone screenshot's corner, a 2px bar, the reading column's 1.125rem from 56rem, the wordmark) is written out with a reason.
- Weights: 680 for headings, numbers said large, and the wordmark; 600 for labels, bold text, and the current item in a row of links; 400 for reading and the other items in a row of links (the menu, a cohort's sections, the sidebar).
- The Meet panel and the parts drawn in Meet (the open room, the slide studio, the guide that sits over Meet, the coach) keep Meet's own sizes, weights, and shapes (ADDON-DESIGN.md); the Meet panel also keeps Meet's colors. Printed sheets keep their paper colors.
- A Notice is a tinted inset panel: its icon, then its words, the first line bold. A status beside a name is an icon and words (`check-circle` done, `circle-dashed` waiting), never a filled pill.
- Before adding a class to the stylesheet, use it in a page or a script; a rule for a class nothing uses is removed. *Check: `tools/test/design-kit.test.mjs` refuses a raw color outside `:root`, the Meet panel, and printed sheets; a weight other than the three outside Meet; and any other breakpoint.*
- An agent's message shared to a cohort's conversation begins "From my AI agent:" in plain words; older messages that begin with the robot emoji still read as AI.
- Not changed, because Ben is choosing: the outlined buttons that end the home page's sections, the filled Sign in with GitHub in the header, and Excalidraw's toasts on boards.

## Google verified the Calendar and Meet permissions (December 8, 2026)
**Making a Meet call first is on for everyone (`HUB.meetCreate: true`), and the hidden reviewers' routes (`/cohort/?review=calendar`, `/plan/?review=meet`) stay for a future review.**
**Why:** Google approved the human-shaped project's verification for `calendar.events.owned` and `meetings.space.created` on December 8, 2026. The Meet switch existed only "until Google verifies it." Google's note: a new scope, or any change to the consent screen's configuration, needs a new verification request.
**How to apply:** don't add a sensitive scope or edit the consent screen (name, logo, domains, scopes) without planning a new review; the reviewers' routes and the demo video process (review-demo-video) are how the next one is passed.

## Meet settings on the calls the app makes (December 9, 2026)
**Breakout rooms' calls let anyone with the link join without knocking. Host controls (moderation) stay Meet's, so the app turns none on. Meet's attendance report is on for every call the app makes (the rooms, and Start a new call).**
**Why:** Ben chose these (E2, multiple choice, December 9) once Google verified `meetings.space.created`. Learners and guests on personal accounts must reach their room while the leader is in the main call. The report is Meet's own record of who came.
**How to apply:** `BreakoutsLib.spaceRequest` and `MyDrive.newCall` carry the config. An account whose Meet refuses the attendance report gets its call without it (`MyDrive.space` retries once), so a report never stops a launch. Calls that Google Calendar makes for an event are Calendar's, and the app cannot set them.

## What a room sends up is a row, and the room answers the way it was asked (B2 to B4, December 9, 2026)
**A room's answer, its messages up, and its leader's replies are kept as posts (cohort: `room_posts`, migration 20261209020000; open rooms: the relay's `roomsAnswer`, `roomsSay`, `roomsReply`), drawn from one library (`assets/room-posts-lib.js`) as rows, and never as bare text. The question a launch's rooms answer is the session's newest open question, asked of each person or of the room, as the leader chooses at launch.**
**Why:** Ben, December 5: "Rooms should be able to send as many messages back as they want. The session question should be answered in the way that it has been asked." His review of the breakouts video found the mark "unadorned/undesigned on the control panel without any context for what the message, who it came from, or what it means." One shape for both paths means a cohort's rooms and an open room's read the same: icon, room, who, when, the question, the words, a website as a card, and one action.
**How to apply:** every write goes through `room_answer()`, `room_say()`, `room_reply()`, and `ask_rooms()`; nobody writes `room_posts` directly, and only the cohort's leaders and that room read it. A thread holds 50 messages both ways, each up to 200 characters; a room's words answer up to 400. A message to one room is a reply in its thread; a message to every room stays a note. Asked of each person, people answer as `live_answers`, as in the main call, and the debrief shows them with no names. The relay keeps `roomsMark` as the words answer for panels from before. Deploy the rooms Worker before the site goes out.

## Who came, from Meet's own records, and the session's own call everywhere (E3, C4, E5, December 9, 2026)
**For calls the app made, the leader's panel reads Meet's participants and each join (`participantSessions`) through `MyDrive.meetGet`: the breakouts control center says who arrived late, who left, and who is in the wrong breakout, and a Drive session's run keeps who came and when as `meet` in its file. A Drive session's calendar call shows as "Your call: <time>" (or "This call", first) in Show my Drive sessions and as its time on the welcome stage.**
**Why:** Ben, December 9, 2026: "we should leverage everything we can from our newfound scopes for Google Drive, Google Calendar, and Google Meet APIs." `meetings.space.created` reads only calls the app made, so this is context for the leader, never surveillance of a room: no talk time, no account IDs in the file, nothing about any other call.
**How to apply:** pure logic lives in `assets/meet-attendance-lib.js` (`MeetAttendance`); joins are read again only when a participant's first join or last leave changed. 401, 403, and 404 stop the reads for that launch or run and show one line (`MeetAttendance.QUIET`). A breakout's ended call is read every two minutes; the call back stops all reads; a run reads once a minute and stops at its end, or after ten minutes with no record. The welcome's time rides the relay's `start` message as `when`, so `tools/rooms/room-logic.js` changed and the rooms Worker must be deployed before the stage shows it. A run's Who came needs the panel to hold the Meet grant (it gets it when the leader makes breakout calls or a new call in the panel); the panel never asks for it.

## Session calls are made by the app, then attached to calendar events (December 9, 2026)
**Every calendar event the app makes, whether a Drive session's (/plan/) or a cohort session's, carries a Meet call the app made through Meet's API, attached by its code. Calendar's own `createRequest` is only the fallback when Meet refuses.**
**Why:** measured live on December 9. A call that Calendar made for the app showed "You can't join this video call" to its own organizer, twice, while a call made through Meet's API opened normally. A session nobody can join is worse than no call.
**How to apply:** `PlanCalendar.event({ meetCode })`, `CalendarLib.sync({ makeCalls: true })`, and the leader calendar's token asks for `calendar.events.owned` and `meetings.space.created` together (both verified). *Check: tools/test/plan-calendar.test.mjs, tools/test/calendar-lib.test.mjs.*

## Sending content into the rooms (B5, December 9, 2026)
**A leader sends one thing at a time into the breakout rooms, to Every room or to one, at launch (Send with the rooms) or while they run (Send to breakouts): a question of any kind, a board (blank or from a template), a workbook, a slide, a website, or an interactive model. Cohort: `room_sends` and `send_to_rooms()` (migration 20261209030000), one row a room. Open rooms: the relay's `roomsSend` and `roomsWb`. Both share `assets/room-sends-lib.js` for words and limits, and `AddonLib.sentView` draws what a room was sent on its stage.**
**Why:** Ben, December 5: "I'd really like to be able to launch any kind of content into a breakout, including workbooks, boards, or other question types." One row a room, even for Every room, means a room reads only what it was sent and a later launch never inherits an earlier one's. Content that is sent is drawn by the main call's own pieces (stageView, slidesOf, the board link, the page frame, ModelPicker), so there is no second set of tools to keep in step.
**How to apply:** only `send_to_rooms()` writes `room_sends`; only the cohort's leaders and that room read it. A question sent sets the room's `room_check` and `answer_by`, so B2's answering and the debrief carry it unchanged; a room's earlier answer stays in `room_posts` under its own question. A sent board is the room's own board, and its template is laid only on an empty board. A shared model's state moves on the private Realtime channel `room-model:<group>` (cohort) or in the room call's own relay room (open rooms). The relay keeps each sent thing once (`b.sends`), at most 6000 characters of workbook answers a room, and keeps a room's earlier answers for the host (`kept`). Deploy the rooms Worker before the site goes out.

## The Drive connection is shared with the Meet panel through the browser only (A7, December 9, 2026)
**/plan/ keeps its Drive token, until Google's hour ends, in humanshaped.org's own browser storage as well as the tab's, and the Meet panel takes it from there through the Storage Access API before it asks Google. Only a token whose every permission is `drive.file`, `drive.install`, `meetings.space.created`, or `calendar.events.owned` is kept; it is removed at its expiry or when `MyDrive.check()` finds it revoked; and it never goes through the relay or Supabase.**
**Why:** Ben, December 9, 2026: "If the leader has already connected their Google Drive in order to launch the session from Google Drive, is there any way to avoid having them reconnect their Google Drive once in the session?" Meet frames the panel, so its storage is kept apart from humanshaped.org's and it cannot see the tab's token. Sending the token through a server would put a credential to someone's Drive on a path the app does not need, when the browser already holds it. A token with a wider permission (Calendar's free and busy times, an email address) is not the app's to pass around, so it is not kept at all.
**How to apply:** only `MyDrive` reads or writes `hs-drive-shared` (`shareable`, `borrowable`, `adopt`, `borrow`). The panel asks for storage only when the browser lends it without a prompt, so Google's window, the fallback, still has its click; that fallback asks with an empty prompt and the account hint. Meet's frame refused Storage Access in a real call on November 6, 2026, so verify the borrow in a real call before calling A7 done. *Check: `tools/test/drive-shared-token.test.mjs`.*

## A question sent into the rooms is rooms only (B6, December 9, 2026)
**A question a leader writes to send into breakout rooms is kept as `live_checks.rooms_only` (migration 20261209040000). Only the cohort's leaders and the people of a room it was sent to read it; the main call's open questions, its stage, and an answer put on its stage leave it out. In a Drive session it lives with the breakout (`b.sends`), never as the relay's `room.question`.**
**Why:** Ben, December 9, 2026, multiple choice: "Rooms only". Before this, writing a question to send made a session-wide open question that other rooms' panels hid but the main call saw, so the main call was asked a question meant for one room.
**How to apply:** `live_checks_read` admits a rooms-only row through `private.reads_rooms_check()` (a leader, or a member of a group whose `room_check` or `room_sends` names it). The panel keeps every readable question in `S.allChecks` and the main call's own in `S.checks` (`RoomSendsLib.mainChecks`); the room card, the room's stage, and the leader's control center read `S.allChecks`. A question the session already asked in the main call, sent to the rooms too, stays the main call's. Its answers still come back as the room's B3 rows and in the debrief under the room. The relay needed no change, so no Worker deploy.

## Countdown, then end room calls (C1, December 9, 2026)
**At the call back the rooms get the thirty-second countdown, with *Back to the main call in 0:30. This room's call ends then.* and Back to the main call as the room card's one filled button; at zero the leader's panel (an open room's host panel) ends each room's call that the app made, with Meet's `spaces.endActiveConference`. A pasted, pool, or standing room's call is never ended. A room that asked for more time and was given Add 5 minutes keeps its own clock and is ended at its own zero.**
**Why:** Ben, December 9, 2026, multiple choice after two measurements: "Countdown, then end room calls." One account can be in two calls at once, and a window the add-on opens cannot move Meet's tab (BREAKOUT-CONNECTIONS.md, "Measured, December 9"), so nothing the app does moves a learner; it can only offer the way back and end the call it made.
**How to apply:** how each call was made is kept at the launch: `groups.app_made` (set by `launch_breakouts` for a fresh call only) and a room's own end `groups.ends_at`, with `live_requests` kind `time` for Ask for more time (migration 20261209050000); in an open room the relay keeps `appMade`, `roomsTime`, and a room's own `endsAt`. Which rooms end, and when, is `BreakoutsLib.callsToEnd` / `roomClock`; `MyDrive.endCall` counts 404 and 400 as ended, and each room is asked once (the tried map is kept for the tab), never retried. The panel ends calls only with the Meet token it already holds, never asking Google at zero. The Worker (humanshaped-rooms) must be deployed for the open-room half. ADDON-DESIGN.md, The rooms, rule 16, and Open rooms, rule 21.
**Closed after the real call (December 9):** the way back says the main call everywhere it is shown (*Come back to the main call*, *Back in the main call*), and a room given more time follows its own end on its own stage and on the main call's The rooms, through `BreakoutsLib.ownPhase` and `RoomsViewLib.cards` (each room's `own`, with `breakouts` and `clock`). The relay already sent each room's `ownEnds`, so no Worker deploy.

## The end-of-cohort survey (G2, December 9, 2026)
**A cohort ends with a survey its leader builds and sends from Human Shaped, as it began with a time poll. Learners answer under their own account. The leader reads the answers without names, and only once at least three people have answered. A learner can choose to let their leader follow up, and only then does their name appear beside their answers. A survey has a few questions about any cohort, which ship as defaults, and questions the leader writes about what happened in this cohort. It is sent through the cohort's notices, stays open seven days, and reminds only the people who haven't answered, on days 2 and 5. After it closes, the leader writes what will change, and every learner sees it.**
**Why:** Ben, December 9, 2026: "we need to build a survey tool within Human Shaped for the end of the cohort like we built a scheduling tool for the beginning of the cohort." His multiple-choice answers the same day:
- "Confidential";
- "Cohort notice + 2 reminders";
- on the questions: "we can have a few "generic" questions that work for feedback about the experience, but we need the other ones to be relevant."
The research (research/sessions-loop/G-survey-research.md) found:
- in a small group, candor needs protection;
- growth and moments are worth more than satisfaction scores;
- at five to thirty people, a single score misleads;
- time in a session and closing the loop are what raise response.
**How to apply:**
- **Pages** (PAGES.md):
  - `/survey/?s=` is one survey for the person answering: answer it, and change your answers until it closes.
  - `/teach/surveys/` is your surveys.
  - `/teach/surveys/new/?c=` makes one for a cohort.
  - `/teach/surveys/survey/?s=` is one survey for its leaders: its questions, editable until it is sent; Send; how many have answered; the answers once three have; and What will change.
- **Kinds of question:** named choices (never agree/disagree), one choice with an optional "say more" box, open, and a before-and-now pair. One ask per question (session content rules). Answers show as counts and words, never a percentage or a grade.
- **Data:** `surveys` and `survey_answers`. A learner reads and writes only their own answers. Leaders read through a function that returns answers without names when three or more have answered, and names only where the learner chose a follow-up.
- **Notices:** the cohort's existing notification path. A survey reaches real people, so the first one goes out only after Ben approves its questions.
- **Learners see it** in Waiting for you and on the cohort's This week until they answer or it closes.
- *No check yet.*

**How it was built (G3, December 9, 2026).**
- **Data:** migration `20261209070000_surveys.sql`, applied live the same day. `surveys` and `survey_answers` as above, and `survey_notices`, which only the reminders function writes. Leaders make a survey and change its title and questions while it is a draft; `send_survey(s, days default 7)` sends it, and after that its questions stay as they were. A member reads it once it is sent and writes only their own answers until it closes; no one reads another person's row. `survey_results(s)` gives leaders the count answered and the count of members, and, once three or more have answered, every answer without an id, with a name only where the learner chose a follow-up. `set_survey_change_note(s, text)` works once the survey has closed, and members read the note then. The database checks the question and answer shapes; so does `assets/survey-lib.js`.
- **Questions:** one choice (with an optional "say more" box), open, and before and now (the same choices, in two columns). A new survey starts from the three generic questions in the research (the then-and-now pair, "What can you do now that you could not do five weeks ago?", and "If you could change one thing…", which stays last). The leader adds and edits the rest. Answers show as counts and words.
- **Notices:** through the reminders function and its Cron, into each member's own reminder thread. The first notice goes on the function's next run after Send (within ten minutes), and reminders follow on days 2 and 5, only to members who have not answered and have not stopped reminders. Nothing runs for a survey until a leader presses Send. The words are in `assets/reminders-lib.js`, and they wait for Ben's review.
- **Where it shows:** the Leading sidebar's Surveys item; `/teach/`'s Waiting for you counts closed surveys that have no What will change yet; a learner's home Waiting for you comes from `my_open_items()`, and the cohort's This week has a row until they answer or it closes.
- **Checks:** `supabase/tests/test_policies.py` (the survey checks fail without the migration), `tools/test/survey-lib.test.mjs`, and `tools/test/reminders-lib.test.mjs`.

## Showing a learner's app (F4a, December 9, 2026)
**A learner's panel has one Show my work with three routes, On everyone's stage, Everyone opens it in their own tab, and Share my screen, and the route that fits a link is chosen before the learner tries; a page that will not open inside another goes up as a card everyone opens in their own tab, never as a refusal.**
**Why:** Ben chose "Showing a learner's app" on December 9, 2026, after a review of every cohort recording, where a learner's app failed to show in a different way every week from Week 2 to Week 5. His Week 4 debrief: "a better way to draw the learner sidebar so that they understand one is a screen share and one is sharing a URL that opens up for everybody and that there are only some types of things where that works". In Week 5 a learner's Render app refused framing and took 33 seconds to start; the check called it not found, Show my app was disabled, and nothing let her give everyone the link.
**How to apply:**
- One decision, `AddonLib.showRoute`, for every panel; the /frame check reads the headers in `frameVerdict` (room-logic.js) and gives slow hosts 45 seconds.
- The check is kept with the link as one word (`enrollments.app_check`, `call_guests.app_check`, migration 20261209080000); a new address forgets it.
- A queue row of kind `tab` (an open room's `tab` on an offer or a page) draws the stage's card: name, address, a code to scan, and Open.
- Every panel's On the stage line opens what is on the stage in a tab of one's own.
- *Check: `tools/test/show-route.test.mjs`, and `supabase/tests/test_policies.py` (the tab and check rules).*

## Speaker notes name only what the panel has (H2, December 9, 2026)
**A speaker note never sends the leader to a tab that is gone (Now, Plan, Mine), and never sends them to Tools for something the part itself holds. For a part's own action it says what to press on this part, in the button's words, or it says nothing about buttons and is about what to say to people.**
**Why:** Ben chose "Rewrite stale speaker notes" on December 9, 2026, after the Session tab audit (research/sessions-loop/H-session-tab-audit.md, finding 5) found the demo's notes telling the leader to "press Open the main stage in Now", "open Tools and press Ask where people stand", and "Open Send to breakouts in Tools". The Session tab is being redesigned, so a note that names fewer places stays true longer.
**How to apply:**
- The template's docs/teaching/runs-of-show.json and leader guides were rewritten on its main (the learner's button is Show my work); the fixture here is re-synced, and curriculum-lib.js's fallback was already clean.
- The demo cohort's notes and slides (human-shaped-demo, sessions 1 and 2) were rewritten in the database and in ~/.humanshaped/demo-session/build.py and build2.py, so a rebuild keeps the new words.
- Real cohorts' notes are left for Ben: Minerva's Weeks 2 to 5 still name Mine, Now, Next part, and Show my app to everyone.
- *Check: `tools/test/speaker-notes.test.mjs` (the published plan and the fallback, with a negative control), and the template's `tools/test_runs_of_show.py`.*
## The Session tab: one card, one button (H3, December 9, 2026)
**Between a part's notes and the run of show, a leader's Session tab holds only that part's own controls, and Everyone when it has something to act on. The frame is two lines (the title with the clock's pill, then "2 of 6", the stage's words, and compact chips); the bar's filled button always reads Next, with what the press does on a small line under it. Learners see and the panel's own stage are one view, What everyone sees, opened from the stage's words; Pre-class work is in People; the session's name and Run another session are the panel's menu.**
**Why:** Ben, December 9, 2026: "there are still a large number of different things going on within the session tab between the notes for the current "part" of the session and the "next part" button … ensure that it is both easy to use and is intelligible to people who are unfamiliar with running a session in human shaped." His choice: "A: One card, one button". Then: "The list of parts is not the issue. It is everything in between the part notes at the top and the next part button at the bottom of the scrolling sidebar." The H1 audits counted 12 to 19 items in that span on each part, five of them repeated on every part, and Next taking four labels over six presses.
**How to apply:** ADDON-DESIGN.md, "The Session tab: one card, one button". The words come from `PartCardLib.stepWords`, `stageWords`, `nextButton`, `everyone`, and `boardOn`, for a cohort's panel and an open room's alike. The part's title still wraps and is never cut (Rules 12), so the frame is two lines for most titles and three for a long one. Draw the panel offline with `node tools/test/fixtures/panel-render.mjs` before calling a change to it done. Nothing changed in the relay or the database, so there is no Worker deploy and no migration. *Check: `tools/test/one-card-one-button.test.mjs`.*

## Operator keys live in the Keychain (Z14c, December 10, 2026)

**Every operator key for humanshaped.org is in this Mac's login Keychain,
none as a file.** The Supabase access token, the credential signing key,
`cb-import-key`, and `reminders-key` moved from `~/.humanshaped/` into the
Keychain (account `humanshaped`, items `humanshaped:<name>`), joining the
Cloudflare token.

**Why:** Ben chose it on December 10, 2026 ("Move them to Keychain") for
Zoom's Request to Share, whose security write-up says keys are in the
Keychain; the template's rule is "secrets never in git, and never in
cleartext on disk."

**How to apply:** `tools/hs-key.sh get NAME` reads a key into a pipe or a
`$( )`; `tools/hs-key.sh import NAME FILE` stores a new one, checks it byte
for byte, and moves the file to the Trash. The deploy scripts, `deploy-mcp`,
the credential signers (`tools/credential/common.mjs` falls back to the
Keychain), `tools/doctor.sh`, and `~/.humanshaped/hsq.py` read from it.
Every item left in `~/.humanshaped` is owner-only (700 or 600), which
`tools/doctor.sh` checks.

## The weekly watch lives in Supabase, not a Cloudflare Worker (December 12, 2026)

Weekly scans, database exports, and incident alerts run from the `watch` Edge Function on Supabase Cron, and alert as issues in the private repository humanshaped/watch-log.

**Why:** GitHub starts scheduled workflows only from the default branch, and the `site` branch's CodeQL cron line never fired (only pushes did). A Worker would have needed a new GitHub token; Supabase already holds Cron, the GitHub App credentials, and the database. Ben is the only administrator, so the automation is the backup person.

**How to apply:** change it in `supabase/functions/watch` and `assets/watch-lib.js`, deploy with `tools/deploy-watch.sh`; keep A2, A3, and A4 in `research/zoom/security/` matching.

## Zoom pages load their libraries from the Zoom Worker, not a public CDN (December 12, 2026)

pdf.js, qrcode-generator, Excalidraw's fonts, Pyodide's core, and supabase-js ship as static assets of the `humanshaped-zoom` Worker; in Zoom only, the Worker rewrites the CDN addresses to them. Meet and the site keep the CDNs.

**Why:** Zoom's Production domain policy flags public CDNs and raw GitHub as serving user-generated content (anyone can publish a file there), with no reason box to argue it. Static assets cost nothing on the free plan (dynamic Worker requests are capped at 100,000 a day, account-wide).

**How to apply:** a new CDN library a Zoom page needs goes into `tools/zoom-host/public/vendor`, `SELF_HOSTED`, and (if a script names it) `REWRITTEN_JS`; `zoom-self-hosted.test.mjs` fails otherwise. Strangers' code (a repository with no Pages site) is never proxied through our origin; Zoom refuses it with a plain message.

## Photo to the board: the leader's own Drive, or a zip, never another place (December 12, 2026)

In a room in person, a phone's photo (shrunk on the phone to 1280 px and about 150 KB) goes to the leader alone; the projector gets only what the leader puts up, with no name. Photos live in the room, each under its own storage key, and go when the room ends. They are kept only when the leader presses Save to my Drive (a private folder inside the sessions folder, made with `drive.file`, no permission ever added) or Download a zip.

**Why:** Ben chose the leader's own Drive (December 12, 2026), names stay with the leader, and the Worker's free limits cap a photo at 150 KB and a room at 40.

**How to apply:** the limits live in `LIMITS` (`room-logic.js`) and `PhotoLib.LIMITS`; `photo-board.test.mjs` fails if a phone or the projector is ever sent another person's photo, or a Meet or Zoom room accepts one. No wider Drive permission, no third-party upload, no face recognition.

## The projector page has its own sheet (December 12, 2026)

`assets/projector.css` is linked only by `/stage/`, and every rule is gated by `body[data-projector]`, so `/addon/stage/` (Meet and Zoom) is untouched.

**Why:** the projector is read from the back row; Meet's stage is read on a laptop. One sheet for both would let one change break the other.

**How to apply:** change projector sizes there; `projector-reading.test.mjs` fails on text under 28px at 1920 by 1080, a thin weight, low contrast, a missing margin, a repeated group color, or an ungated rule.

## Google is enough to be in a cohort; any two accounts merge (December 14, 2026)

Ben, December 14, 2026: "This cohort should login to their Minerva Google accounts and that should serve as their entry point and identity for the cohort. However, I don't want to make that exclusive if someone wanted to use a personal google account or is signed into multiple google accounts at once. I don't want to create any barriers for them joining a meeting or the cohort in general."

Joining a cohort no longer needs GitHub: the `enrollments_need_github` trigger is gone (migration 20261216010000), `cohort-access` skips a member with no GitHub and records `github_access.state = 'no_github'`, and the calendar address is the Google address the person joined with. One shared component, the account chip (picture, name, address, Switch account, and `Not <domain>` when a cohort suggests one), answers "which account am I in" on the join card, /account/, the cohort's pages, and the Meet panel.

**Why:** 51 of 58 profiles had no GitHub, and the cohort for the committee should reach people through the Google account their own university gave them. Never pass Google's `hd`, never turn on One Tap auto sign-in on a join page: both narrow the chooser, which is a barrier.

**How to apply:** nothing may refuse a Google-only member for lacking GitHub; a feature that needs GitHub checks for it itself and shows a Google-only member the read-only or Add GitHub row (GOOGLE-COHORT-DESIGN.md A6). Switch account signs out of this site only (`scope: 'local'`).

## A cohort joined by its link is never listed (December 14, 2026)

Ben's decision, December 14, 2026: joining is by the leader's invitation link only; the cohort is never on the public cohorts page; any Google account can use the link. Migration 20261216020000: `cohorts.listed`, a `cohort_invites` table (one random token per cohort, readable only by its leaders, so a member never holds it), `join_cohort(token)`, `cohort_by_invite(token)` for the join card before sign-in. A wrong or missing token never joins; the join policy accepts an open cohort only when listed. "Suggested account" is `details.suggest_domain`, read by pages only: no policy or function reads it.

**Why:** the token cannot sit on `cohorts`, whose rows every member reads and whose column grants are all-or-nothing per role; a table of its own gives leaders alone a read rule.

**How to apply:** a new reader of cohorts that lists them for people outside the cohort must filter on `listed`; the policy already does.

## Merging works between any two accounts (December 14, 2026)

The one-time code stays the proof (holding both sign-ins at once). `offer_account_merge` may be called by any account with no GitHub; `accept_account_merge` by any account, and the receiver is the account with GitHub, else the account that joined a cohort first (the database refuses the wrong side). `private.move_member_rows(src, dst)` moves a named list of what a member owns; on a clash the receiver keeps the row with the later `updated_at`, enrollments keep the earlier join, and a merge never adds a survey answer. Migration 20261217010000.

**Why:** the Google account a person meets in Meet and the one they use on the site are often two accounts; the old rule only let an empty Google account give itself to GitHub, and never a Google account that had already joined or answered.

**How to apply:** a new table that holds a member's own rows is added to the list in `private.move_member_rows`; the policy suite's list test fails otherwise (session polls will add `time_poll_answers.user_id`).

## A session's date comes from a poll (December 14, 2026)

Ben, December 14, 2026: "SURVEYS ARE DIFFERENT THAN POLLS. Polls are asking for times. Surveys are questions you ask when you need feedback. The date should be 'Not Decided' and it should be decided by a poll." Migration 20261218010000: `time_polls.kind` (`weekly` as before, `dates` for one session) and `session_id`; a dates poll starts on a date and offers up to fourteen days from it, so a time is still `day * 1440 + minute`; one open poll per session. `time_poll_answers.user_id` records a signed-in person's one answer, so Waiting for you knows who has answered; signed-out answering is unchanged. `settle_session_poll(poll, slot)` sets the session's `starts_at` from that date and minute in the poll's zone, closes the poll, and the leader's browser then makes the calendar event (`LeaderCalendar.syncSession`). `my_open_items` gains `poll`, `undated`, and `choose` rows.

**Why:** a committee cannot be asked for a first date before anyone has said when they are free, and a poll is how this site already finds a time. The page counts; the leader chooses (October 9).

**How to apply:** a weekly poll still becomes a cohort (`time_poll_to_cohort` refuses a dates poll). A table that holds a member's own rows is on the list in `private.move_member_rows`; `time_poll_answers.user_id` now is. The policy suite checks the date across a daylight-saving change.

## Your own course is five questions, and it starts with a link (December 14, 2026)

Ben, December 14, 2026: "When I go to choose a cohort for 'Your own course' which is the correct way to do this kind of work, it requires that I enter in a first date of the cohort." And: "Can you make sure that the cohort creation pathway is fully optimized for this use case." The new-cohort form for Your own course asks five questions: its name, who it is for, how it meets, when the first session is (Not decided yet, a poll, unless a date is chosen), and who can join (People with the link, unless the cohorts page is chosen; Suggested account is optional and only a mark). It saves the cohort open, with Session 1 made, and opens its This week, whose steps are Invite people, Poll for the session, Choose the time, and Send calendar invitations (`cohortSetupSteps`, for a custom cohort that is not listed). Capacity, status, the repository, and outcomes stay in Settings. Write to everyone opens the leader's own mail with members in Bcc (`NoticeLib`); the addresses are read on the press, and a list too long for one link is copied. The privacy badge says Confidential on a survey and Named on a poll.

**Why:** a committee cannot be asked for a date before it has said when it is free, and its members should not be asked for GitHub, a repository, or a long form. The link is the whole invitation, and the leader's own mail is the notice (Ben's decisions, December 14).

**How to apply:** nothing is sent from the site. A new notice that needs an address list reads it on a press and uses `NoticeLib.message`. A form question that only some cohorts need goes in Settings, not on the new-cohort page.

## A survey about one session exists only when a leader adds it (December 14, 2026)

Ben, December 14, 2026: "We would do a survey at the end of each cohort. We could have surveys that are tied to individual sessions, but if we are doing a cohort, we should not do a survey at the end of each session. That would be a huge burden on our participants." Migration 20261219010000: `surveys.session_id`, null for the cohort's own end-of-cohort survey, which stays the default. A session's survey is made from its own page (Add a survey, for its leaders) in the session's own cohort. Its answers, confidentiality, and three-answer threshold are any survey's.

**Why:** a committee that meets weekly should be asked for feedback when a leader decides it is worth asking, not by default.

**How to apply:** nothing adds a survey automatically, and no list offers one per session; `session-surveys.test.mjs` fails if another script inserts a survey, and the policy suite proves a session creates none.

## A cohort session runs in Meet by itself, Zoom and a Live presentation run a Drive copy, and every kind of part is the same (December 14, 2026)

Ben, December 14, 2026, of a session's page: "This is a bizarre/broken interface for planning a cohort session". The page is redesigned (research/cohorts/SESSION-PAGE-DESIGN.md; SESSION-DESIGN.md amended first). The white box was a regression: the December 8 audit merged three `.plan-board` rules, so the session's list of parts took the whiteboard's white, 16:10, fixed height; /plan/'s frame is now `.plan-drawing`. A survey about one session is added on its After tab. The add-on opens a cohort's session in its own call by itself (`meet_url`) and in any call through Run another session (`call_runs`), so Meet needs no copy; Zoom and a Live presentation read only a Drive file, so a leader makes a Drive copy once, then updates it and opens it.

Ben, of which parts a cohort session may have: "I don't know why we would have different components available for Drive sessions vs. Cohort sessions. They may be saved in different places (Drive vs. GitHub), but there should be no fewer parts that you have access to or a worse experience for building the sessions if you are using the sessions from your cohort or from drive." Migration 20261221010000 lets `scenes.kind` be vote, site, model, card, clock, and workbook, beside the kinds it had, with the part editors shared with /plan/ (`assets/part-fields.js`) and every reader going through `SessionPlan` (`assets/scene-part.js` maps a part to a scene and back).

**Why:** where a session is kept is a storage choice, and a leader's tools must not depend on it. A leader who plans in a cohort and one who plans in Drive should reach the same parts.

**How to apply:** a new kind of part is added to `/plan/` and to `scene-part.js`, `scenes_kind_check`, and `private.scene_config_ok` in the same change; `scene-part.test.mjs` fails when one has a kind the other lacks. The migration is applied by hand after review.

## A leader ends a cohort session (December 23, 2026)

**A cohort leader can end a session from the panel, on its last part or once it is past its time, and can carry on again.** Claude chose this as the recorded open item from the October loop (JOURNEYS.md); the wording and placement wait for Ben's review.

**Why:** without it the session page kept saying the session was on, with Join the call, for 45 minutes after the class had finished.

**How to apply:** `show_state.ended_at` (migration 20261226040000); a move of the part or slide clears it. `CohortLib.sessionEnded` decides whether an end counts. Apply the migration before or after the merge: without the column the button is not offered. The MCP server's "this week" does not read it yet. ADDON-DESIGN.md, "A leader ends the session".

## Words drafted with BEN.md carry no notice (December 24, 2026)

**Words that ship are drafted with Ben's voice guide (`BEN.md`, summed up in the template's `docs/maintaining/WRITING.md`), checked against it by an agent that did not write them, and then carry no "Written by Claude" line.** This is Ben's decision of December 24, 2026. A note to the team is an HTML comment, and `assets/render.js` drops one that slips through.

**Why:** the line told a learner about our process on a page meant to get them unstuck. The voice guide is the review that line was waiting for.

**How to apply:** never give Ben a feeling, an opinion, or a result that the record does not show. The stuck pages were checked against `docs/research/curriculum/01-mining-bens-process.md` on this date, and the claims it did not support came out.

## Weight and touch are ways to answer that a leader chooses (December 24, 2026)

**A tool with weight in it is a kind of question or a tool, set up by the leader and filled from the session. It is never placed in a session for them, and never a page of blank fields.** Weigh it up is the first. Ben, December 24, 2026: "This is better for users to decide how to use the tool rather than arbitrarily adding it to a session," and "the two blank text fields are odd and probably not how a user would actually want this activity to go."

**Why:** as a kind of question it goes everywhere questions already go: the plan, a cohort's panel, an open room, the stage, and the leader's own bank. What a list cannot do is the reason to build one. Here it is the whole class's reasons on one balance, and finding out together what happens when one comes off.

**How to apply:** ADDON-DESIGN.md, "Weight and touch: Weigh it up", holds the rules. `heft-lib.js` moves the balance with no physics library, since slabs that only go up and down cannot topple, and the words stay real text. A new tool like this names what it makes possible that a form cannot, and takes its content from the class. `/practice/weigh/` sends to `/plan/`, and Planck.js is gone.

## Everyone has the same stones, and nobody sees where they went until all are shown (December 24, 2026)

**Place your stones gives each person the same number, takes an answer only when all are placed, and holds the class's stones above a gate until the leader shows them.** It is the second way to answer that uses weight.

**Why:** choosing several counts what people like, so every good idea wins. A fixed number makes a person give something up, which is the talk worth having. The pile above the gate grows in front of everyone while they work, and says only that people have finished: seeing where others put theirs would move the rest. Asked again after the talk, the line where each pile stood shows what the talk changed, which a second bar chart cannot.

**How to apply:** ADDON-DESIGN.md, "Weight and touch: Place your stones", holds the rules. In a cohort a learner's page gets how many people have placed theirs from `stones_in` and nothing else until `check_results` allows it; in an open room the relay sends where they went only with a reveal, or when each person sees the answers after answering.

## A class's ideas arrange themselves by what people tie, not by what a computer guesses (December 24, 2026)

**Tie ideas together draws where the class's ideas belong from the ties people made, and from nothing else.** It is the third way to answer that uses weight.

**Why:** themes usually come from one person at the front with sticky notes, or from a computer reading everyone's words. Both do the thinking for the class. Here thirty people each make a few ties and see the ideas move to where all of them pulled. An idea that ends up between two others, or that nobody tied to anything, is worth talking about, and no list of answers shows it. No group is named for them: what to call it is the talk.

**How to apply:** ADDON-DESIGN.md, "Weight and touch: Tie ideas together", holds the rules. `ties-lib.js` works out the places with no clock and no chance, so a projector, a phone, and someone who joins late all have the same picture, and `ties.js` draws it.

## Weight and touch come in where weighing is the lesson, on a practice page first (December 24, 2026)

*Replaced the same day by the entry above.*

**A physical part is for a moment when handling the thing is the thinking. The first is one learner weighing one feature, at `/practice/weigh/`, and no session uses it yet.** Ben asked on December 24, 2026, to build and test this kind of interface in the sessions and the call add-ons. The moment is from Week 4, where a builder comes ready to show "the feature with the reason it exists" (the template's `COURSE.md`). The learner writes the reasons, says how heavy each is, and takes one off to find out which one the choice rests on.

**Why:** a list of reasons makes every reason look the same size. Here the builder can say which one matters most, and the balance shows what follows from it. It never says who is right: no number, no score, and nothing leaves the browser.

**How to apply:** everything the hand can do, the list under it does by keyboard, by one press, and without WebGL. Sound is off until a person turns it on, since a panel's sound reaches the call through an open microphone. The reasons live in `assets/weigh-lib.js`, the physics in `weigh-sim.js` (which runs in Node), and the drawing in `weigh-scene.js`. `weigh.test.mjs` fails if the balance leans any way but the way the person's weights say, and `weigh-page.test.mjs` opens it at 320 by 500 in a frame. To put it in a session, make it a kind of part (`part-fields.js`, `scene-part.js`), which has not been decided. The method is the template's `tactile-web-interfaces` skill.
