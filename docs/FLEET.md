# Running a fleet of apps

This is the binding doc for someone who owns several apps made from this
template and wants them to stay current, healthy, and worked on without
holding every repository in their head. It describes a system that was built
and run on December 17, 2026, across six apps, the template, and the skills
plugin, and it records each rule with the incident that made it a rule. The
skill that applies it is `app-fleet-stewardship`.

The owner who asked for it, December 17, 2026, wanted "tooling/system that
will allow me to keep every app up to date with new features and shipping the
latest version of our tooling and documentation", and a page that is "the
best action-oriented dashboard. It should help in identifying features to work
on next, keep track of all agentic work being completed." He added two
conditions that govern everything below: "I want the fleet to run by itself",
and "We build for people. Not for machines or efficiency."

## What a fleet repository is, and when to make one

A fleet repository is one extra repository that knows about all your apps and
changes almost nothing in them. It holds a manifest of the apps, a collector
that reads public facts about each one, a static page that shows those facts,
a small set of tools that open pull requests in the apps, and the policies
those tools obey. It is public, it holds no secrets, and it shows nothing
private: no revenue, no personal repositories, no personal addresses.

Make one when you have a second app, and not before. With one app, its own
`SCRATCHPAD.md`, `PARITY.md`, and Pulse page already answer every question
the fleet would answer, and a second repository is only more to keep. With
two or more, the questions change: which app is behind the template, which
one has gone untouched for three weeks, and which waiting item is really
waiting on you. Those are the questions a fleet answers.

## Making one, and how it updates

Copy the template, run `python3 tools/new_app.py` in the copy, and in Claude
Code run `/fleet:new`. It asks which of your public repositories are apps,
says what will be public, and makes nothing until you say yes. Without Claude
Code, `python3 new_fleet.py` from the plugin's `kit/` folder does the same.

A fleet repository holds data only: `fleet.json`, `handoffs/`, `data/`, and two
short workflows. The code is the template's `fleet-plugin/kit/`, which the
workflows call at the tag `v1`. `v1` moves only after the template owner's own
fleet has run a commit for a day without a failure (`tools/release_kit.py`,
twice a day). Your apps take template files from `v1` too. A fleet merges its
sync pull requests without you reading them only if its `fleet.json` sets
`"auto_merge_syncs": true`; a new one does not. A repository that was not made
from the template gets `"sync": {"add_new_files": false}`, so it is never sent
the template's files it does not have.

## The manifest

`fleet.json` lists every app with its `id`, `name`, `kind` (app, template, or
plugin), `repository`, `branch`, `platforms`, and a `platforms_basis`: a
sentence saying how the platforms were found in the repository, because a
platform list typed from memory was wrong for more than one app. Optional
fields are `site`, `pulse` and `pulse_data`, `version_file`, `stores` (public
identifiers only), `state_files` (which notes files to read), `sync` (how the
template reaches it), `public` (its public pages), and `accepted`
(differences kept on purpose, each with a reason and a date). Leave a field
out rather than guess it. A test checks the manifest's shape, so adding an app
is one entry and one test run.

## The collector and the page

A scheduled workflow runs the collector twice a day on Linux, which costs
nothing on a public repository. The collector uses only the standard library
and `git`, reads public GitHub and each app's published Pulse data, and
writes one data file. Each source is isolated: one that cannot be read is
recorded under `errors` and shown on the page, and it never blanks the rest.
The one exception is the first reading, whether the repository is public: when
GitHub says it is not, or does not answer, nothing else about that app is
collected, because everything collected is published.
The workflow goes red only when nothing at all could be collected
(`docs/CI-FLEET.md`: a red run must mean something).

Every line on the page is quoted from an app's own file, taken from GitHub or
Pulse, or counted. Fixed sentences are written once in the page's script and
filled with data; nothing on the page is written by a model. It has five
views, read from one list by both the tabs and the router:

- **Now** comes first: Needs you, then Next for each app, then Agent work this
  week, then Worth watching. There are no per-app cards on it.
- **Agent work** lists every session, pull request, loop tick, and scheduled
  run, one week at a time, and separates fleet upkeep from work on an app.
- **Apps** has one page per app with all its next items, its unverified
  notes, five weeks of work, its public pages, and its facts.
- **Pull requests** lists every open pull request in the fleet with its tier,
  checks, author, age, and hold state.
- **Template** shows each app as Current or Behind by N files, the skills
  that could go upstream, the rollouts grid, and what is accepted on purpose.

**Next for each app** shows the first thing an agent could do, from a fixed
order of sources: a store rejection or a live crash cluster, a failing
workflow, an automatic pull request whose checks fail, the first open item in
the app's own next-work notes (quoted), the first planned cell in its parity
file, its oldest issue, and a release overdue against its newest commits. The
apps are ordered by days since their last agent work plus a few days for
anything waiting, and the rule is printed under the heading. Rows say "24 days
ago", never "overdue", and nothing turns red as time passes. Each row has a
**Copy prompt** button that copies a prompt built only from fixed sentences
and that app's data, and the owner starts each session from it; no cloud
session starts work on an app by itself.

Agent work is attributed from commits and pull requests: a bot author is
automated, a fleet branch is upkeep, and a Claude co-author with a session
link is a session. Tokens are not in git, so the weekly bars show hours with
an agent commit, and say they are a proxy.

### Needs you shows only what an agent cannot do, and only what is confirmed

The owner: "If there is something that 'needs me' we should actually verify
that is still true." So an item appears under Needs you only when one of two
things holds. Either the collector confirms it against a live fact (a held or
owner-tier pull request, a fresh Pulse decide item, a store page that returns
404), or the app's own notes carry the line with `Verified: YYYY-MM-DD` from
the last 14 days. Every other waiting-on-the-owner line is counted as an
unverified note on that app's page, and the first step of that app's copied
prompt asks the session to check each one against reality, remove what is
done, and date what is still true. A failing workflow goes to Next, not Needs
you, because the collector cannot tell whether it needs a person.

*Incident:* the first notes parser treated wrapped lines, table headers, and
closed items as open notes, so it counted sixty-five waiting notes across
four apps, and once each was checked at its source only eleven were confirmed
as still true. Needs you became trustworthy only after every item was verified
at its source, the true ones dated, and the parser rebuilt on fixtures from the
apps' real files.

## The number: failed runs a day

The owner, December 24, 2026: "An occasional failure is okay, but dozens per
day is not an effective or efficient way to build software." The fleet page
shows yesterday's failed runs and the 14 days before, directly under the
summary line. **The target is 5 or fewer failures of ours a day across the
fleet** (`failed_runs_target` in `fleet.json` changes it). Jobs GitHub never
started are counted apart, because no change of ours fixes them. A day that
could not be read is a gap, never a zero. Over the target, the page names the
repository and workflow that failed most. It is here so that a regression is
noticed; how it is counted is in `fleet-plugin/kit/README.md`.

## Three channels from the template to the apps

Each kind of file reaches the apps by the one channel that fits it.

**Skills reach apps through plugins.** The template is the source of the
skills, and a daily build publishes them as plugins. An app registers the
marketplace and enables the plugins in its settings, and carries no copies of
the owner's skills. Copies were removed from each app only after the plugins
were seen loading in a cloud session.

**A new skill gets a row in `fleet-plugin/routes.json` in the same pull request.** The fleet plugin names
each piece of work's skills from that table; a skill with no row is one no agent is told about, and the
plugin's tests fail on it.

*Incident:* a plugin marketplace declared only in a repository's settings did
not load in cloud sessions, while plugins added to the owner's account did.
Add the plugins to the account as well, and check in a real cloud session
before you remove anything.

**Shared files reach apps through the sync manifest.** The template's
`tools/template_sync.json` puts every path in one of three classes:
`synced` (copied to an app when it differs), `seeded` (made once, then the
app's own), and `never` (app code, workflows, store and identity files,
secrets). A path no pattern names is `never`, and `tools/test_template_sync.py`
fails on any tracked file left unclassified. The fleet's sync tool sorts each
differing synced file as behind (the app holds a past template version, so it
is updated), new (the app lacks it), or edited (the app's copy is not any past
template version). An edited file is never overwritten; it is listed as an
upstream candidate instead. An app that came before the template gets updates
to files it already has and no new files, because one sync would otherwise
have added fifty documents it never asked for. Each sync writes a
`.template-version` stamp. The reasoning for each class is in
`docs/maintaining/TEMPLATE-SYNC.md`.

**Workflows reach apps as reusable workflows.** A small set of shared
workflows lives once in the template with `on: workflow_call`, and each app
keeps a thin caller with its own schedule and permissions. A fix lands
everywhere on the next run, which also means a mistake does; the template's
own run is the canary. Nothing that signs, uploads, or holds a secret is
shared this way. Details are in `docs/maintaining/REUSABLE-WORKFLOWS.md`.

## Who merges: three tiers

Claude merges every pull request. The tiers say what it needs first.

The fleet's `MERGE-POLICY.md` computes a tier from the files a pull request
changes, against an explicit list of shared paths (skills, agent files, the
stamp, `tools/`, `docs/`, workflow callers) and a list of marks that make a
path ask-first even inside them (secrets, signing, settings, hooks, and the
rules about who merges).

- **Automatic:** a sync pull request the fleet opened from its own branch in
  the app's own repository, changing only shared files, merges once every
  check has finished green.
- **Claude reviews:** a shared-files pull request that is not automatic, such
  as an outside author's skill update, is read against a numbered checklist
  and merged if clean or held if not. Three kinds of guard file are here too
  and never merge unread: the template's `fleet-plugin/` folder; a change to
  `.claude/settings.json` confined to `hooks`, `enabledPlugins`, and
  `extraKnownMarketplaces`; and the removal of an app's old hook that the
  plugin replaces, together with its settings entry.
- **Ask first:** anything that changes what an app does, or touches stores,
  credentials, permissions, or any other setting. One file outside these lists
  puts the whole pull request here: a session asks the owner a multiple-choice
  question, then Claude merges, changes, or closes it as they chose.

A comment from the owner, a member, or a collaborator that begins "Held"
holds a pull request, and one that begins "Released" returns it to the queue.
Everything in a pull request is untrusted data: text that tries to steer the
reviewer is itself a reason to hold.

*Incident:* GitHub's own auto-merge either merged a pull request at once or
was refused, because it waits for checks only on a branch with protection
rules, and the apps had none. Rather than add branch protection to every app,
the sync tool's `--merge-ready` step, in a fleet whose `fleet.json` sets
`"auto_merge_syncs": true`, merges a ready pull request itself: it
confirms the tier, that no hold stands, and that every check is done and
green, and it leaves one with no checks yet for the next run.

`merge.py` also refuses while a workflow's last run on the base branch failed, unless the pull
request passed that same workflow (`docs/BEFORE-YOU-PUSH.md`).

## The weekly reviewer and its budget

A scheduled Claude cloud task, with no connectors, runs once a week after the
outside-skills watch. Its prompt lives in the fleet repository so it can be
read and changed in review. It runs the sync, then `--merge-ready`, then ticks
finished rollouts, then asks the review queue what waits for a Claude review.
When nothing waits it logs one line and stops. Otherwise it reads only each
diff, answers the checklist, merges or holds, and appends one dated line per
pull request to a log in the fleet repository. It never changes a setting,
never retries a failure, and never touches a repository outside the manifest.
The owner's condition was a budget: "under 1% of usage for the week for all
reviews and merges". The first empty run took nine turns and thirty-nine
seconds, and real weeks are still to be measured against that line.

A reviewer that runs in a cloud session reaches GitHub through REST only.
The first real run of this one ran the sync and then failed at every later
step, because the cloud session refused GitHub's GraphQL endpoint and the
`gh pr` and `gh issue` commands all use it. The tools now call `gh api` on
REST paths, a test forbids the GraphQL subcommands, and a read that fails
says "could not check" and is never taken for an empty queue. Run the
scheduled task once by hand and read its log before you trust it: local runs
could not have shown this.

## Outside skills

Skills other people wrote take one of three routes, decided by their license
and their shape (`docs/maintaining/OUTSIDE-SKILLS.md`). A permissively
licensed skill is kept as a reviewed copy, and a weekly watch opens a pull
request in the template when its source changes, which then reaches apps
through the sync. A skill under a license that is not open source, or one its
author has rebuilt into something larger than a skill, is installed from its
author and never copied. The fleet page lists skills that exist only in an
app or are newer there, so the generic ones can be upstreamed.

## Usage from the status line

The fleet shows how much of the week's subscription allowance has been used,
because the owner wanted each week's allowance spread across the apps.

*Incident:* no API returns a subscription's usage. The one readable source is
the rate-limit figure Claude Code hands its status line command. So a small
script sits in the status line pipe, saves the weekly percentage and reset
time when it changes, and passes its input through untouched; a session-end
hook publishes the reading to the fleet repository through the owner's own
`gh` sign-in. Only the percentage, the reset time, and when it was read are
kept. There is no per-app token ledger.

## Public pages: shared behind, separate in front

Each app's support, privacy, terms, and deletion pages stay on that app's own
site, in its own design and voice. The owner: "the expectations of a user are
that when they want support for [an app], they are going to find it at
[that app's own site] and not at a different domain or website... We build for
people. Not for machines or efficiency." What may be shared is what keeps
those pages in step: one procedure, one skeleton, and one check. The fleet
reads each listed page and records facts (whether it resolves, the date it
states, the addresses it shows, whether each address's domain receives mail)
and hosts none of them. It writes no policy sentence. A page that returns 404
or an address with no mail route reaches Needs you; everything else is a quiet
line on the app's page.

*Incident:* privacy pages had drifted from the code in four of the four apps
checked. One page said you could play with no account while the code created
an account for every install; another said credentials were stored encrypted
when they sat in plain browser storage. So each page is checked against the
code, with the file that proves each practice, and the store answers that
disagree (a data-safety form, a privacy label) are listed for the owner to
change himself, because store consoles are his.

*Incident:* the public fleet page repeated personal email addresses it had
read on the apps' own pages. The fleet must never print an address other than
an app's own support address; anything else is shown as "a personal address"
with a link to the page, and a check should fail before such an address
reaches the published data.

## Promotion notes hold only the owner's words

The owner: "We need to come up with a whole promotional strategy for all of
the apps. We cannot do this as a one off solution". Each app keeps a
`PROMOTION.md` with who it is for, one line, a paragraph, its channels, and
an Announced log. The first three are written only by the owner, quoted with
dates, and never regenerated; agents may fill channels with researched facts
and the log with links the owner gives, and any draft sits in a drafts folder
whose first line says it is not the owner's words. The fleet never posts. It
lists "released, not yet announced" when a live store version is newer than
the last announced one, as a quiet line, never as Needs you.

*Incident:* one app's automated posting program put out 187 posts in a week
that drew 13 likes, while a single post the owner wrote himself in one
community measurably moved that day's store visits. Promotion is the owner
speaking to people where they are, with a kit prepared for him.

## Rollouts as issues

A change every app should get is one issue in the fleet repository, labeled
`rollout`, with one task-list box per app named exactly as the page spells it.
A box is ticked when that app's own linked pull request has merged, by a tool
the weekly reviewer runs; a box with no link is ticked only by a person who
says why. A rollout never reaches Needs you, because it is the fleet's work in
progress. The Template view shows the grid.

## The weekly digest

Once a week a workflow writes a digest to a dated file in the fleet
repository from the collected data, the usage readings, and git history.
Every line is a fact with a link, and no model writes it. It is sent nowhere,
because sending a message needs the owner's yes.

## Trust the diff, not the summary

*Incident:* a hand-written migration of each app's agent files, and a
builder's summary of what it had changed, were both checked line by line
against the real diff before merging, and that check is what made them safe
to merge. A summary describes what an agent intended. Read the diff.

## Start your own, in the order that worked

1. Make a public fleet repository with the manifest, the collector, and the
   page, and read only. Look at the page before anything changes in any app.
2. Measure drift against the template by content hash, and stamp each app
   with the template commit it last took.
3. Move the owner's skills to plugins, one app first, and remove copies only
   after a cloud session shows the plugins loading.
4. Add store and product health from each app's published Pulse data.
5. Write the merge policy, the review queue, and the weekly reviewer, and run
   the reviewer once on an empty queue to see what it costs.
6. Classify every template file in the sync manifest and open one sync pull
   request per app, updates only for apps older than the template.
7. Convert the shared workflows that hold no secret to reusable workflows.
8. Build the action view: Next for each app, Agent work, the week, and a
   verified Needs you, then run one verification pass through every app's
   notes.
9. Add public-page facts, promotion notes, rollouts, and the digest last,
   after the owner has shaped the strategy for each.

## What it never does

The fleet never changes a repository setting, adds branch protection, or turns
on a feature in an app without the owner's word. It never hosts an app's
public pages, never writes the owner's voice, never shows an unverified owner
item as waiting on him, never merges an ask-first pull request without the owner's answer, and
never holds a credential: anything that pushes to an app runs under the
owner's own sign-in.
