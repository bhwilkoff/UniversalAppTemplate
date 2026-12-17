# Fleet plan: one place for every app

*Written by Claude, December 17, 2026, with the owner's first four decisions
recorded below. Nothing here is built yet. Research sources and what could not be
verified are at the end.*

The owner, December 17, 2026: "This is far too much to try and keep track of
and manage across all of these repositories using claude code via terminal...
I'd like to find a better 'Dashboard', 'Workspace', 'Tracker' or some other
kind of tooling/system that will allow me to keep every app up to date with
new features and shipping the latest version of our tooling and
documentation. It will also help to coordinate promotion efforts and our
ability to unify the way I share and support the apps across repositories."

## What is true today (measured on the owner's computer, December 17, 2026)

- Seventeen repositories are checked out; about ten were active in the last
  thirty days. Six are apps made from this template, and one app lives on a
  branch of the template itself.
- **Drift is real and unmeasured.** The number of skills each app carries
  ranges from 7 to 185 while the template has 174. Three apps have no
  `AGENTS.md`. No repository records which version of the template it last
  took, so nobody can say how far behind any app is.
- **Skills are copied files.** The skills plugin repository syncs from the
  template daily, but no app repository registers it; each app still holds
  its own copy.
- **Workflows are copied files.** One app has 52 workflows, another 24, the
  template 9. A fix to a shared workflow reaches no app by itself.
- **Product health exists for three apps only.** The Pulse dashboard (about
  45 collectors for stores, reviews, crashes, social, mentions, GitHub, and
  CI; one rules table that makes "Needs attention"; a static page built
  twice a day by a free scheduled workflow) runs in three repositories.
  It answers "how is this app doing", one app at a time. It does not answer
  "which app is behind", "what shipped this week across everything", or
  "which apps still need feature X".
- There is no shared place for a piece of work that spans apps, and no
  shared changelog, showcase, or support page built from the apps
  themselves.

## What the research found

Full tables with links are in the session's research report; the short form:

| Need | Best fit at $0 | Why not the others |
|---|---|---|
| See everything in one place | A static dashboard built by a scheduled workflow from a manifest of apps | GitHub Projects cannot show store status or template drift; developer portals (Backstage, Port) need a server or a vendor; session managers show agents, not apps |
| Keep apps current with the template | Three channels by kind of file: skills through the plugin marketplace, workflows as reusable workflows the apps call, everything else as pull requests from a template-sync action, with a template version stamped in each app | GitHub's own template feature copies once and never updates; copier merges best but every existing app would need retrofitting; subtree and submodule cannot place files at the root paths agents read |
| Roll a feature out to many apps | One issue per rollout in a central repository with a checklist per app; an agent works each app and opens a pull request | Per-repository task trackers duplicate the scratchpad each app already has |
| Promote and support | The same collected data drives one changelog, one showcase, one support page per app, and posts through the free Bluesky and Mastodon interfaces | Hosted schedulers cap free use at a few posts or need a paid server |
| Run agents across repositories | Claude Code's own scheduled cloud tasks, cross-repository projects, and the GitHub action | Third-party orchestrators solve parallel sessions in one repository, not fleet state |

Two constraints shape everything: macOS build minutes are scarce on the free
plan, so collectors run on Linux only; and anything that edits workflow files
in another repository needs a token with that right, which is a credential
the owner creates once.

## The proposed shape

One new repository, called the fleet here, plus three changes to how the
template reaches its apps.

1. **A manifest.** One file lists every app: its repository, platforms,
   store identifiers, site address, and which fleet features it takes part
   in. Everything else reads it. Adding an app is adding an entry.
2. **A fleet page.** A scheduled workflow reads the manifest, asks GitHub
   and each app's published Pulse data for facts, and writes one static
   page. One row per app: version on each platform, last ship, store review
   state, CI health, open work, and how far behind the template it is. One
   "Needs attention" list across all apps, made by a rules table like
   Pulse's. Reused from Pulse: the collector frame, the GitHub and workflow
   collectors, the rules table, and the page's drill-down pattern. Each
   app's own Pulse stays where it is and the fleet page links to it.
3. **A template version in every app.** A small file records the template
   commit the app last took. The fleet page turns that into "current",
   "behind by N changes", and the list of what it is missing.
4. **Three sync channels.**
   - Skills: each app registers the skills plugin and deletes its copies.
   - Workflows: shared workflows move to reusable workflows that each app
     calls with a few lines, so a fix lands everywhere at once.
   - The rest (agent instructions, tools, docs): a scheduled sync opens a
     pull request in each app when the template changes, which an agent or
     the owner reviews. App-specific files are listed as never touched.
5. **Rollouts as issues.** A feature meant for several apps is one issue in
   the fleet repository with a checkbox per app. Agents pick up a box, do
   the work in that app, and link the pull request. The fleet page shows
   each rollout's progress.
6. **Promotion and support from the same data.** A changelog across apps
   built from releases, a showcase page per app, a support page per app,
   and draft posts for each release that the owner approves before anything
   is sent.

## Build order

Each phase is useful by itself, and each ends with something the owner looks
at before the next begins.

1. **Inventory and manifest.** The fleet repository, the manifest, and a
   first read-only page with what GitHub alone can tell: last commit, open
   pull requests and issues, workflow health, latest release.
2. **Drift.** The template version file in each app, the "behind by" column,
   and a written list per app of what it is missing. No syncing yet: the
   point is to see the size of the gap.
3. **Skills through the plugin.** One app first, checked in a real session,
   then the rest.
4. **Store and product health.** Pulse's store collectors feed the fleet
   page for every app that has store identifiers; apps without Pulse get
   the short form.
5. **Sync pull requests** for agent instructions, tools, and docs.
6. **Reusable workflows**, one workflow at a time, starting with the ones
   every app shares.
7. **Rollout issues**, tried on one real feature.
8. **Changelog, showcase, support pages, and post drafts.**
9. **A weekly scheduled agent** that reads the fleet page and writes the
   owner a short digest of what needs a decision.

## Decisions for the owner

Answered December 17, 2026:

1. **Where it lives:** a new public repository with a public page. Nothing
   private (revenue, personal repositories) goes on it; store credentials
   stay in secrets.
2. **Scope at the start:** the six active apps, the template, and the skills
   plugin. Personal projects join later, one manifest entry each.
3. **Sync:** three channels by kind of file (skills through the plugin,
   shared workflows as reusable workflows, the rest as pull requests).
4. **First:** the fleet page and the drift measure (phases 1 and 2), before
   anything changes in any app.
5. **How promotion posts go out:** not asked yet; asked when phase 8 begins.

6. **Other people's skills (December 17, 2026):** the owner: "I'd like to
   continue to get new versions of the other skills that I've come to rely
   upon... Is there any way to pull in and review new versions from their
   marketplace or other sources? My plugin should always have the most up to
   date skills from our work across all repositories." So: outside skills stay
   as files, a scheduled watch opens a pull request in the template when an
   outside source changes, and the reviewed update reaches apps through the
   sync. Skills that exist only in an app, or are newer there, are listed on
   the fleet page and the generic ones are upstreamed to the template, which
   feeds the owner's plugin.

7. **Pull requests from the watch (December 17, 2026):** the owner: "Yes.
   Turn on the setting. I want the fleet to run by itself." Actions may open
   pull requests in the template; it still never merges one.
8. **The Apple framework skills (December 17, 2026):** stop copying them;
   install from the author's marketplace. Their license (PolyForm Perimeter
   1.0.0) is not an open-source license, so the template and the apps carry
   no copies; each repository registers the author's plugin instead. The
   other outside skills (MIT and Apache-2.0) stay as reviewed copies.
9. **What the dashboard is for (December 17, 2026):** the owner: "allow me to
   understand a global view of how all of the apps are doing and what needs
   to be done on each one next. It should be the best action-oriented
   dashboard. It should help in identifying features to work on next, keep
   track of all agentic work being completed, and should help in making sure
   that I continue to work on each app during/given each week's token
   allowance." So the page gains three things: a next action for every app
   (from its scratchpad, parity gaps, store state, and open work), a record
   of agent work per app per week (commits, pull requests, loops), and a
   weekly view of which apps have had attention and which are due.

10. **Who merges (December 17, 2026):** the owner: "How can we make it so
    that Claude reviews the pull requests and approves the merges to keep
    everything moving?" Three tiers. Automatic: a fleet sync pull request
    into an app that changes shared files only merges itself when the app's
    checks pass. Reviewed by Claude: updates to outside authors' skills in
    the template, read against a written checklist (license unchanged,
    changes inside that skill's folder, no new scripts, hooks, or commands
    that fetch or run things, nothing that tries to redirect an agent); a
    clean one is merged, a doubtful one is held and shown on the fleet page.
    The owner: anything that changes what an app does, or touches stores,
    credentials, or settings.
11. **The unattended reviewer (December 17, 2026):** a scheduled Claude cloud
    task, on one condition in the owner's words: "As long as the token usage
    is very low (under 1% of usage for the week for all reviews and merges)."
    So it runs weekly after the watch, ends at once when nothing is open,
    reads diffs and not whole repositories, and its first runs are measured
    and reported; if it cannot stay under that share it runs less often or
    is turned off, and the owner is told.

12. **The app-store-screenshots skill (December 17, 2026):** its author
    rebuilt it as a full web application, and the review held the update.
    The owner: "Install it from its author instead." The copy leaves the
    template and the author's plugin is registered, as with the Apple
    framework skills.

13. **Auto-merge (December 17, 2026):** allowed on the six app repositories
    (Archive Watch, Ear Drama, Tidbits Trivia, Bsky Dreams, CentMemo, and the
    template), by the owner's choice. The fleet requests it only on sync pull
    requests that change shared files. The weekly reviewer is a scheduled
    Claude cloud task, Mondays at 9:00 AM Mountain, with no connectors.

14. **Claude first (December 17, 2026):** the owner: "The whole reason for
    setting up the plugin sync was so that cloud sessions and Claude Duet
    could take advantage of the skills we've been building... I do not use
    those other tools. So, we should make it work for Claude primarily with a
    pathway for other people to use other tools in the template." So the
    owner's apps take skills from the plugin and carry no copies; the
    template keeps the skill files as the source and as the way in for
    people using other tools. No app's copies are removed until the plugin's
    skills have been seen loading in a cloud session.

15. **Shared behind, separate in front (December 17, 2026):** the owner
    rejected one shared home for changelogs, showcases, and support: "the
    expectations of a user are that when they want support for Archive Watch,
    they are going to find it at archivewatch.org and not at a different
    domain or website... We want to support people where they are and not
    force them into a subpar experience that is only slightly more convenient
    for me or my agents who are helping to build it. We build for people. Not
    for machines or efficiency." So each app's public pages stay on that
    app's own site. What may be shared is the source that keeps them in step.
    What is shared and what is apart is to be thought through before anything
    is built.
16. **Promotion is a strategy (December 17, 2026):** "We need to come up with
    a whole promotional strategy for all of the apps. We cannot do this as a
    one off solution for bluesky or similar." No posting tool is built before
    that strategy exists and the owner has shaped it.

## What could not be verified

- Whether GitHub Pages works for a private repository on the free plan (the
  page may need a public repository or a free Cloudflare deployment).
- Whether a fine-grained token can write workflow files for the sync action.
- Whether Claude Code's cross-repository projects are enabled on the owner's
  account, and whether a registered plugin loads in scheduled cloud tasks.
- Third-party pricing not read on the vendor's own page.
