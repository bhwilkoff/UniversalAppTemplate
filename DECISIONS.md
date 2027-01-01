# [APP NAME] — Architecture & Technology Decisions

Entries capture the *why* behind choices — not the *what* (the code
already shows that). Each entry should answer: **"what would the next
developer get wrong if they didn't know this?"** Lead with the rule,
follow with `**Why:**` and `**How to apply:**`. Append-only.

When a decision affects people and not just code, add one line:
**Who was in the room, who gains, who pays:** (who took part in the
decision, who benefits, and who bears the cost, in money, effort, or
something lost).

Invoke the `architectural-decision-log` skill when adding a new entry.

---

## Where entries live

This file is loaded into every session's context, so it holds the
format rules, the complete index of every decision, and only the most
recent entries in full. Older entries are archived verbatim: moved,
never edited, and append-only binds in the archives too (Decision 033).

- 001–032 → `docs/decisions/DECISIONS-001-032.md`
- 033+ → below, in full

Keep this file under ~50 KB. When it grows past that, roll the oldest
full entries into a new archive file and extend the index. Never trim,
edit, or summarize an entry in place.

---

## Index

### 001–032 — `docs/decisions/DECISIONS-001-032.md`

- 001 — Vanilla HTML/CSS/JS for Web
- 002 — Xcode Project at Repository Root
- 003 — Shared Apple Version Config via xcconfig
- 004 — SwiftUI + @Observable + SwiftData (Apple) — iOS 26 / tvOS 26 baseline
- 005 — Cross-Platform Feature Parity
- 006 — Kotlin + Jetpack Compose for Android (NOT KMP / CMP / Flutter / RN)
- 007 — Material 3 + M3 Expressive; brand theme default, dynamic color opt-in
- 008 — Android: Compose-only, no XML / AppCompat / ActionBar
- 009 — Android: edge-to-edge + predictive back are non-negotiable
- 010 — Universal Links / App Links: `/.well-known/` is the contract
- 011 — Refresh JWT before every Worker / Storage / Edge Function call
- 012 — Brand vs Semantic color split is binding on all platforms
- 013 — One universal Apple target serves iPhone, iPad, and Apple TV
- 014 — The platform set is a decision, not a default
- 015 — Per-ecosystem sync on the user's OWN cloud; no backend to run
- 016 — Shared data plane: published once, every client a consumer
- 017 — tvOS persistence: Caches + App Group only
- 018 — Debug/state env hooks ship in the app, as production no-ops
- 019 — macOS joins the universal Apple target (amends 013)
- 020 — Default Apple submission is a cloud build on a GitHub runner
- 021 — Android publishes to Play via the Developer API from the CLI
- 022 — Player title/metadata uses each platform's native chrome hook
- 023 — Cross-platform multiplayer rides a transport seam; the protocol + arbiter live in Core
- 024 — Online play is per-ecosystem native + a neutral backend; bot-first with honest labels
- 025 — Cross-platform-identical values use order-independent hash-rank + golden-parity tests
- 026 — Persist per-event detail, not just aggregates
- 027 — Cloud Apple builds self-revoke stale auto-created Development certs
- 028 — Smart TVs are two builds plus two zero-app routes, never six apps
- 029 — Windows is an optional first-class platform, and CI is the Windows machine
- 030 — The CI fleet runs on the split-lock / budget / guard / sweeper / auditor doctrine
- 031 — A red X is reserved for broken
- 032 — The agent is never the tester: changes ship on external observation

### 033+ — below, in full

- 033 — DECISIONS.md stays context-sized: index + recent entries; archives are verbatim
- 034 — Markers carry their source, their timestamp, and their evidence
- 035 — Account deletion is a launch requirement, and the anonymous account is an account
- 036 — Bundled content is queried, never loaded: RAM is a shipping constraint
- 037 — A generator's output is not the shipped artifact; re-running one must be additive
- 038 — Randomness lives outside the selection pipeline
- 039 — Store billing APIs disagree in shape; port the intent, never the code
- 040 — Local persistence must never block launch: open in do/catch, fall back to in-memory
- 041 — When the native project can't live at the repo root, a root workspace shim satisfies the CI host
- 042 — Platform-free logic gets a sidecar SPM package so `swift test` runs without a simulator
- 043 — Algorithmic surfaces honor the user's own moderation and explain every ranked item
- 044 — Every user-visible affordance must control something real
- 045 — Feature gating: keep the code, gate the single UI entry point
- 046 — One canonical ID and one canonical asset per entity
- 047 — Two backend postures: sync islands OR the hosted split — choose in M0
- 048 — Next-OS APIs are adopted additively behind BOTH a runtime and a compile-time gate
- 049 — Marketplace-adjacent features never touch money
- 050 — Market data is provenance-honest, and the sold history is generated, not bought
- 051 — Every third-party data dependency is presumed revocable
- 052 — User-facing vocabulary is a render-layer contract over frozen schema names
- 053 — The look has one source, and every platform's tokens are generated from it
- 054 — Permission comes before scale: on someone else's IP, the licensing conversation is the first milestone
- 055 — Every app is built so it can end well
- 056 — Google Meet and Zoom are platforms of the template, as the video-call family

---

## 033 — DECISIONS.md stays context-sized: index + recent entries; archives are verbatim
*Date: 2026-08-24 (from Archive Watch Decision 092, at 95 entries / 262 KB)*

This file is loaded into every session's context. When it grows past
~120 KB, roll the oldest full entries VERBATIM into
`docs/decisions/DECISIONS-<range>.md` archives and keep a complete one-line
index here. **Amended 2026-09-30**: roll at ~50 KB, not 120; Archive Watch
lowered it after measuring that always-loaded files cost about 382 KB of
every session. Append-only binds everywhere: a whole-entry move is the only
permitted operation; never trim, edit, or summarize an entry in place.

**Why**: at 262 KB the decision log had become the largest fixed cost of
every session, crowding out the code being worked on — while its titles,
written as one-line summaries, already made a perfect index.

## 034 — Markers carry their source, their timestamp, and their evidence
*Date: 2026-08-24 (from Archive Watch Decisions 055/056/084/088)*

Any pipeline marker that records work done or facts checked follows three
rules: an "already attempted" marker records WHICH source attempted (a bare
boolean starves every later source); a "verified" marker records WHEN, with
a re-check TTL proportional to how visible the claim is; and a judgement
stores its MEASUREMENT beside the verdict, so downstream consumers can
abstain on weak evidence instead of acting on a coin-flip. Transient
failures (429/5xx) never mark; only definitive ones (404/410) do. A tool
that drops records users may reference leaves a forwarding address.

**Why**: each rule is a silent multi-week failure — a plateau that reported
"drained" in 94 seconds, dead links headlining a home screen with
`verified: true`, and a destructive merge acting on saturation readings that
were statistical coin-flips.

## 035 — Account deletion is a launch requirement, and the anonymous account is an account
*Date: 2026-08-24 (from Tidbits Trivia Decision 048 + the 2026-07-28 App Review rejections)*

Every platform that ships sign-in ships in-app account deletion in the same
release — and the deletion path must cover the ANONYMOUS account too. An
anonymous/guest identity that accumulates state (records, progress, an Elo)
IS an account in every store's review rubric, even though your UI never
called it one.

**Why**: Apple rejected a build for exactly this — the reviewer never signed
in, tapped Delete Account as an anonymous user, and the app had no path.
Both Apple and Play now require in-app deletion for any app with account
creation; retrofitting it under review pressure is the most expensive time
to build it.

**How to apply**: the Settings surface on every platform gets a Delete
Account row that works for BOTH signed-in and anonymous identities (wipe
local state + the backend record). Watch the backend semantics: a naive
"delete" that writes `null` into a shared tree can be a no-op or a
tombstone-clobber — verify the record is actually gone by reading it back.

## 036 — Bundled content is queried, never loaded: RAM is a shipping constraint
*Date: 2026-08-24 (from Tidbits Trivia Decision 049 + the vc75/vc85 Play rejections)*

A large bundled corpus (questions, cards, entries — anything in the tens of
MB as JSON) is accessed through a query layer (SQLite/FTS) or per-mode lazy
slices, never eagerly deserialized into the object heap at boot. Emulators
and dev phones hide this class entirely.

**Why**: Play rejected a release twice for an unreproducible-locally crash;
MEASUREMENT (not iteration) found a 299MB heap peak from eagerly decoding
the bundled corpus — and a later "fix" re-created it by building per-mode
shape sets at boot. The corpus grows with every content pass, so the failure
arrives silently in a release that changed no code.

**How to apply**: bundle a database, not a blob; open it memory-mapped and
query. If JSON is unavoidable, load per-mode/per-screen slices on demand and
measure the heap on the LOWEST-RAM device the stores will install to. Add a
CI check that fails when the eager-loaded bytes at boot exceed a budget.

## 037 — A generator's output is not the shipped artifact; re-running one must be additive
*Date: 2026-08-24 (from Tidbits Trivia Decision 051, the genguard + tombstones fix)*

When generated content is later hand-edited (authored fixes, curated
deletions), the generator's raw output becomes an INPUT to the shipped
artifact, not the artifact itself. Re-running a `gen_*.py` must merge over
authored changes and honor tombstones for authored deletions — a plain
regenerate silently reverts every hand fix and resurrects every removed row.

**Why**: authored quality fixes were silently reverted for weeks because a
generator rewrote its output file wholesale; nothing failed, the diff just
quietly undid human work.

**How to apply**: every generator writes through a merge guard: authored
rows win by key, deletions live in a tombstone list the generator respects,
and CI diffs regenerated output against the shipped artifact to catch a
guard bypass. Never let "regenerate" be a synonym for "overwrite".

## 038 — Randomness lives outside the selection pipeline
*Date: 2026-08-24 (from Tidbits Trivia Decision 052; companion to Decision 025)*

A shuffle INSIDE a selection pipeline (shuffle → filter → truncate) chooses
CONTENT, not presentation, the moment anything downstream truncates — and it
does so differently per platform and per run. Selection must be
deterministic end to end (hash-rank per Decision 025); randomness is applied
only to the final presentation of an already-chosen set (option order,
display shuffle), seeded where cross-platform agreement matters.

**Why**: a "random for variety" shuffle ahead of a truncation step meant
different platforms — and different runs — silently played different
content while every layer looked correct in isolation.

**How to apply**: audit any pipeline containing both a shuffle and a limit.
Move the shuffle after the cut, or replace it with hash-rank. Golden-test
the selected SET, not just the first item.

## 039 — Store billing APIs disagree in shape; port the intent, never the code
*Date: 2026-08-24 (from Tidbits Trivia Decision 055 + the Windows Club IAP build)*

Each store's billing API has a load-bearing shape of its own, and the shapes
are OPPOSITES: Play Billing requires one query PER product type (a mixed
INAPP+SUBS list throws — on the main thread, at startup, only on a real
Play-provisioned device), while the Microsoft Store requires ONE query for
everything (a subscription is a `Durable` add-on; filtering by a
"subscription" kind silently returns nothing). Harmonizing them into one
cross-platform abstraction ships a crash on one platform and an empty
paywall on the other.

**Why**: the mixed-list throw shipped two consecutive crashing Android
releases — invisible on emulators (no Play Billing) and in every local
test; the Windows kind-filter mistake produced an empty paywall with no
error anywhere. Both were "the other platform's pattern, applied here".

**How to apply**: the entitlement MODEL is shared (products, entitlement
state, fail-open gating); each platform's QUERY layer is written from that
store's own docs, verified on that store's real provisioning path (Firebase
Test Lab / the certified Store install), never translated from a sibling.
Verify configured product ids by reading them back from the store's own API.

## 040 — Local persistence must never block launch: open in do/catch, fall back to in-memory
*Date: 2026-08-24 (from Bsky Dreams, the SwiftData corrupt-store fix)*

The local store (SwiftData `ModelContainer`, Room database, IndexedDB
open) is created inside a failure handler; if the on-disk store fails to
open, the app falls back to an in-memory store and launches anyway.

**Why**: a corrupt or migration-incompatible store previously crashed the
app on every launch with no recovery path — the user's only fix was
delete-and-reinstall. One session without persistence is a nuisance; a
launch-blocking trap is a lost user. (Same family as the SwiftData
lightweight-migration trap: a property added to an existing model needs an
inline default at the declaration, or existing stores crash on open.)

**How to apply**: wrap container/DB creation in do/catch (or the platform
equivalent), fall back to in-memory, and let the next clean launch rebuild
the on-disk store. Surface degraded persistence to the user only if a
user-visible feature depends on it. Never let "the store is the app's
foundation" justify trapping on it.

## 041 — When the native project can't live at the repo root, a root workspace shim satisfies the CI host
*Date: 2026-08-24 (from Bsky Dreams, the Xcode Cloud onboarding fight)*

Decision 002 puts the Xcode project at the repo root. When a repo's
history makes that impossible (the root belongs to another platform and
the project is nested), do NOT move the project — add a **root
`.xcworkspace`** whose `FileRef` points at the nested `.xcodeproj`, and
target the workspace from CI.

**Why**: Xcode Cloud (and similar hosts) hard-require the
project/workspace at the repository root and silently revert a configured
subdirectory path. Relocating a live App Store project mixes platform
sources and churns every path; the workspace shim is three small files.

**How to apply**: (1) root `NameApp.xcworkspace` referencing the nested
project; (2) a **workspace-level shared scheme**
(`.xcworkspace/xcshareddata/xcschemes/`) copied from the project scheme
with container paths rewritten relative to the root — CI validates the
scheme at the workspace's shared-data path, not the project's; (3)
`ci_scripts/` beside the workspace (the repo root), because the CI host
only runs scripts beside whatever the workflow targets. Quote paths —
nested projects often carry spaces. Note per Decision 020 the GitHub-runner
pipeline remains the default; this shim is for whichever host imposes the
root requirement.

## 042 — Platform-free logic gets a sidecar SPM package so `swift test` runs without a simulator
*Date: 2026-08-24 (from Bsky Dreams, the gesture-router test package)*

Pure logic that a UI feature depends on (gesture routing math, ranking
functions, parsers) is extracted into a small standalone SwiftPM package
in the repo — `platforms: [.macOS(...)]`, no app-target dependency — with
its tests, runnable via bare `swift test`.

**Why**: logic embedded in the app target can only be tested through
xcodebuild + a booted simulator — slow enough that tests don't get run in
tight loops, and unavailable to CI shells without simulator setup. The
sidecar package gave a 43-test suite on the exact code that had burned 16
debugging iterations, at second-scale runtimes. It also forces the
platform seam: code in the package provably imports no UIKit/SwiftUI.

**How to apply**: when a bug-prone feature has a computable core, extract
that core into a repo-local SPM package (source + testTarget), have the
app target include the same source, and run `swift test` in the loop and
in CI. This complements Decision 032 — external observation still gates
UI behavior; the package gates the math.

## 043 — Algorithmic surfaces honor the user's own moderation and explain every ranked item
*Date: 2026-08-24 (from Bsky Dreams, the Discover feed rebuild)*

Any surface this template's apps rank algorithmically (feeds, discovery,
recommendations) must (a) apply the user's OWN existing moderation
settings — platform mutes/blocks, muted words, content-label
preferences — rather than an app-invented blocklist, (b) personalize only
from signals the user can see and change by acting in the app, and (c)
attach a one-line "why you're seeing this" reason to every ranked item.

**Why**: the first build merged globally engagement-ranked sources — every
account saw the same feed, global virality dominated, and the score
structurally rewarded rage-bait. Ranking is an editorial act; unexamined,
it optimizes for exactly what the "Why we build" note rejects. The
transparency chip is the enforcement mechanism: a signal whose reason
can't be stated in one chip is too opaque to use.

**How to apply**: run the `learning-orientation-design` four questions
against the ranking FUNCTION itself, not just the feature proposal; full
pattern (multi-source merge, conversation-weighted scoring, seen-item
bypass, flat-tabs IA) in `values-based-feed-ranking`.

---

## 044 — Every user-visible affordance must control something real
*Date: 2026-08-26 (from BOBA Playbook, the pricing time-window picker removal)*

A control that visually scopes a panel but actually filters an empty or
irrelevant data source is not a "no-op control," it's a trust-erosion
device — the user forms a wrong mental model from its apparent scope.

**Why**: a 7/30/90-day picker appeared to scope an entire pricing panel
but only set one query param on one signal — a signal that was
permanently empty. Worse, the three platforms sent different values for
that param, splitting the server cache so the same entity showed
different data per platform at the same moment. The picker's removal
fixed both the lie and the divergence.

**How to apply**: before shipping any picker/toggle/filter, name exactly
what it changes; if the honest answer is "one sub-signal" scope it
visually to that signal, and if the answer is "nothing real," remove it.
When platforms hit a shared cached endpoint, fix the parameters
server-side or normalize the cache key (`zero-cost-hosted-backend`).

---

## 045 — Feature gating: keep the code, gate the single UI entry point
*Date: 2026-08-26 (from BOBA Playbook)*

When a feature is built but blocked on an external dependency, keep all
implementation code in place and gate at ONE call site
(`if featureEnabled { … }`). Don't delete or hollow out working code
while waiting.

**Why**: building ahead of infrastructure is sometimes unavoidable.
Half-deleted code makes the feature harder to re-enable and the codebase
ambiguous about what works. A one-line gate makes re-enabling a one-line
diff and keeps the implementation compiling (so refactors can't silently
rot it).

**How to apply**: one flag, one entry point, a note in SCRATCHPAD's
deferred list naming the external blocker. The exception is a REVOKED
dependency — that's a removal, not a gate
(`third-party-revocation-resilience`).

---

## 046 — One canonical ID and one canonical asset per entity
*Date: 2026-08-26 (from BOBA Playbook's "One ID per Card, One Image per Card")*

Every entity in a shared catalog gets exactly one canonical identifier
(a composite-ID formula defined in ONE source per language, stored as a
real field, never recomputed at runtime) and exactly one canonical
asset, enforced at the byte layer by an md5-collision guard in the
pipeline.

**Why**: identity drift is the root of the worst catalog bug classes —
wrong-entity merges, duplicate rows, one entity silently wearing
another's image. Each is invisible until a user notices, and each is
enforced only where it can be measured: the ID at the catalog layer, the
asset at the binary layer.

**How to apply**: `canonical-entity-identity` carries the formula
rules, collision audits, and the lockstep migration protocol;
`image-cdn-discipline` carries the asset-side guard.

---

## 047 — Two backend postures: sync islands OR the hosted split — choose in M0
*Date: 2026-08-26 (reconciles 015; from BOBA Playbook)*

Decision 015's sync-islands posture (each ecosystem syncs on the user's
OWN cloud; no backend to run) is the default — but it only serves
per-user data. The moment users must see EACH OTHER'S data (public
profiles, shared collections, moderation, matching), the app takes the
hosted split instead: a hosted Postgres for auth + user data ONLY,
catalog as static published artifacts, media on a zero-egress CDN, and
small serverless workers for the seams. Never both for the same data.

**Why**: the two postures were sitting unreconciled in this log — 015
assumed no backend while 011's JWT-refresh rule assumed one. The real
rule is a fork on ONE question: is any user's data read by another user?
No → sync islands (zero infrastructure). Yes → the hosted split, kept
free-tier-viable by putting only genuinely shared state in the database.

**How to apply**: record the choice as an M0 decision.
`per-ecosystem-sync-islands` for the first path;
`zero-cost-hosted-backend` for the second (roles + RLS, worker fleet,
username/handle rules, account deletion).

---

## 048 — Next-OS APIs are adopted additively behind BOTH a runtime and a compile-time gate
*Date: 2026-08-26 (from BOBA Playbook, the iOS 27 adoption + the un-submittable build)*

While the deployment floor stays on OS N, every OS N+1 API is adopted
behind `if #available(OS N+1, *)` (runtime) wrapped in a compilation
condition that only exists when building against the N+1 SDK
(`OTHER_SWIFT_FLAGS[sdk=iphoneosN+1*] = -D OSNPLUS1_SDK`), with the OS-N
path in `#else` — and the gates live in ONE Compat wrapper file.

**Why**: `#available` alone still requires the symbol in the build SDK,
so the project silently compiles ONLY under beta Xcode — and App Store
Connect rejects every beta-Xcode build. The failure surfaces at submit
time, long after the build "worked" locally. The compile-time gate keeps
the GA toolchain shippable and the beta toolchain testable from the same
source. Never bump the floor as a shortcut, and never adopt an N+1 API
that regresses an existing affordance or has no real problem behind it.

**How to apply**: recipe in `cloud-appstore-submission` Rule 6. When the
floor rises to N+1, delete the flag and the `#else` branches, keep the
runtime `#available`.

---

## 049 — Marketplace-adjacent features never touch money
*Date: 2026-08-26 (from BOBA Playbook, TRADE-DESIGN.md)*

If the app introduces users who then trade/sell with each other, the
app processes, holds, escrows, or takes a cut of NOTHING. The
architecture is pure introduction: passive matching on explicit user
inputs, a deep link to an external messaging platform, block +
mailto-report + published contact for store compliance — and the app
steps out of the transaction entirely.

**Why**: the moment funds flow through the app, marketplace-facilitator
laws trigger (multi-state tax collection, 1099-K, money-transmitter
analysis, KYC/AML) — inoperable for a small team. Hosting user-to-user
messaging triggers per-message moderation obligations and creates an
archive of dispute evidence. Subscriptions via store IAP are NOT
touching money (you sell access to your features, not a cut of their
transactions).

**How to apply**: `marketplace-adjacent-design` + seed the binding doc
from `docs/templates/TRADE-DESIGN-template.md` BEFORE building any
trading surface. Kill any proposal with a Pay button, escrow, or
per-trade fee at proposal stage.

---

## 050 — Market data is provenance-honest, and the sold history is generated, not bought
*Date: 2026-08-26 (from BOBA Playbook, the pricing rebuild)*

Every price/valuation states what KIND of data it is; an asking price
or derived estimate is never presented as market value. When no sold
data exists, the honest label ("N active listings · no sales data yet")
IS the feature. When no API will sell you transaction history, snapshot
public active listings and infer sales from vanishings — after ~60 days
you own the history.

**Why**: asking prices run 10–25% above transacted; folding them into a
"market value" silently inflates every number, and a fabricated
"Market Est." teaches users to distrust the whole surface. The
structural insight: pipelines that depend on a third party for the
scarce data are broken by design — the durable asset is the history you
generate and own.

**How to apply**: `provenance-honest-market-data` — the signal
hierarchy, vanish-inference scoring, match-precision gates, the
audit-by-pattern discipline, and the UI rules.

---

## 051 — Every third-party data dependency is presumed revocable
*Date: 2026-08-26 (from BOBA Playbook, a partner's revocation email)*

Operate so that any single external data/image/API partner can revoke
authorization without killing the product: prefer data you generate or
that the community contributes, keep provenance per record, and design
the exit before the dependency is load-bearing.

**Why**: a partner who saw the app as a competitor revoked everything
by email — data, images, mappings, lookup logic, automation — leaving
one permitted use (an outbound link). The removal took a 24-tick
compliant teardown plus a multi-thousand-record provenance backfill.
The cost of independence is paid once; the cost of dependence recurs
with every partner's mood.

**How to apply**: `third-party-revocation-resilience` for both halves —
the prevention posture and the compliant-removal loop (prohibition list
first, replacement table before deletion, frozen legacy data vs live
automation, grep-verified end state). For the monetization side of IP
you don't own: `third-party-ip-monetization`.

---

## 052 — User-facing vocabulary is a render-layer contract over frozen schema names
*Date: 2026-08-26 (from BOBA Playbook, "Weapon" over `element`)*

Schema field names are frozen (renames are migrations); what users see
is a display-vocabulary mapping recorded in the data contract and
applied identically by every client. The community's own terms win over
schema language and over generic industry terms — including deliberate,
documented exceptions where one surface correctly uses a different
word.

**Why**: users learn and own their domain's vocabulary; leaking schema
language ("Element") or conflating two domain concepts under one
borrowed term ("Rarity") robs them of it and makes every platform
translate differently. The mapping table makes the vocabulary
enforceable in review instead of tribal.

**How to apply**: fill the Display Vocabulary section of
`docs/DATA-CONTRACT.md` (template §5.5); reject PRs that render a
schema name the mapping translates.

---

## 053: The look has one source, and every platform's tokens are generated from it
*Date: 2026-10-03*

`design-tokens.json` at the repository root holds the palette (light and
dark), the type ramp, spacing, and radius. `tools/design_tokens.mjs`
writes every platform's token file from it, and
`tools/test_design_tokens.mjs` fails when any of them differs from a
fresh run or a text pair falls below WCAG AA.

**Why**: the lockstep rule was a sentence, and the starter's own
placeholders broke it: the web was white with a blue accent, Android was
dark navy with an orange primary, Windows pinned orange, Apple's
AccentColor was blue, and each type ramp had different sizes. A student
whose agent changed the look in one file would see it on one platform
only. A rule that a test holds cannot drift that way.

**How to apply**: change the look in `design-tokens.json`, run the
generator, run the test, then build and look at every platform. Never
hand-edit a generated file or a `BEGIN design-tokens` block. Each
platform still maps tokens into its own idiom by hand (Android's
`Theme.kt` slots, Windows control styles, Apple views), and Apple keeps
system text styles for Dynamic Type. A deleted platform folder is
skipped, not recreated.

---

## 054 — Permission comes before scale: on someone else's IP, the licensing conversation is the first milestone
*Date: 2026-11-21 (from BOBA Playbook's shutdown and post mortem)*

When an app's subject matter belongs to someone else (a game, a show,
a catalog, a community's data), ask the owner before building past a
prototype, and get the answer in writing. Until there is a yes, build
only what tells you whether people want the thing: one platform, data
you may use, and no store listing that carries their brand. More
generally, scope and platforms grow when people and permission ask for
them, never because an agent makes building cheap.

**Why**: BOBA Playbook built three native clients, an image pipeline, a
pricing pipeline, practice battles and 3D card videos before the
publisher ever said yes. It never did, App Review rejected the iOS app
twice under Guideline 4.1 (Copycats) despite a non-affiliation
disclaimer, and the app shut down on 2026-11-21 with 32 accounts. The
engineering was never the constraint; audience and permission were, and
every added platform did nothing about either while multiplying what
had to be torn down.

**How to apply**: the `third-party-ip-monetization` skill, Part 0, before
the first pipeline that ingests the owner's content; the `multiplatform-expansion-method`
skill, Step 0, before any new platform; stage 00's "Ask whose it is"
for the builder. Write down in advance what silence means.

**Who was in the room, who gains, who pays:** the builder and an agent,
with the rights holder absent; the builder gains months of work kept
pointed at something that can last; the cost is a slower start and a
smaller first version.

---

## 055 — Every app is built so it can end well
*Date: 2026-11-21 (from BOBA Playbook's sunset)*

From the first deploy: every cloud resource carries the project's
prefix, a person can export their own data, the privacy, terms, and
data-deletion pages are static files that outlive the app, media sits
behind a domain the project owns, borrowed content lives in its own
directories, and the repo keeps an inventory (names only) of every
key, OAuth client, store listing, and registration. When the end comes,
the teardown follows `app-sunset-playbook`: inventory before deleting,
exports and personal notice before pausing, pause before deleting, and
delete by prefix only.

**Why**: BOBA Playbook's shutdown had to unwind a hosted database with
32 real accounts, ten Workers, an R2 bucket, a D1 database, four KV
namespaces, two store presences, and a dozen third-party registrations,
on a cloud account and a database org other projects still used. The
prefix was the only safe filter on the shared account, a key turned up
committed in a setup doc, the R2 bucket could not be deleted until a
lifecycle rule emptied it, and Play still required the data-deletion
URL after the app was unpublished. Each of those is free to prepare on
day one and expensive to discover on the last.

**How to apply**: the Part 0 rules of `app-sunset-playbook` when the
backend is first stood up (Decision 047 picks the posture); the rest of
the skill on the day. The repo ends archived, with a code-only license,
a post mortem, and the lessons upstreamed here.

**Who was in the room, who gains, who pays:** the owner deciding to
stop; the people who used the app gain their data back and a promise
kept; the owner pays a day of careful teardown instead of a week of
discovery.

## 056 — Google Meet and Zoom are platforms of the template, as the video-call family
*Date: 2026-12-12 (from ACR Helper, shipped on Google Meet, and a live-session platform, shipped on Meet and Zoom)*

A Google Meet add-on and a Zoom app are platforms this template can build,
test, and ship for, each with its own platform page, skill, store page, and
`PARITY.md` column. They are a family of **shells around one web build**, not
new codebases: the sessions, the rooms, and the data plane are shared, and each
platform adds a thin shell. Three rules hold the family together. A change in a
shared file is gated on the page address (`in=meet`, `in=zoom`) or purely
additive, and the other platform's checks run after it. Each interface says
nothing of the other platform, enforced by a scan test that swaps whole product
sentences and never the single word (the word "meet" is also ordinary
English). Store submissions describe what exists, from the documented record,
and lead with what a person keeps of their own data.

**Why**: ACR Helper (a no-server Meet add-on) went through four Marketplace
rejections between November 23 and 27, 2026 before approval, and its lessons
(a `drive.file` scope with a Picker, an account hint that Meet's tabs shared,
reviewer paths, a branding check that refuses `*.github.io`, a listing locked
during review) existed only in its own repository. A live-session platform
shipped a Meet add-on on October 29, 2026 and a Zoom app from December 10,
taking Request to Share on December 12; Zoom taught what Meet never had to
(four headers a static host cannot send, a Production allow list that refuses
public CDNs, native breakouts, an embedded browser with no clipboard or
windows, a Request to Share button that submits at once). Without a decision,
the template carried Meet as one skill and Zoom as nothing, and the next
project would have rediscovered each rule at the price of a rejection.

**How to apply**: `docs/platforms/google-meet.md` and `docs/platforms/zoom.md`
first, then the skills `google-meet-addon`, `zoom-apps`, and
`live-learning-sessions`, and the store pages `docs/store/GOOGLE-MEET-MARKETPLACE.md`
and `docs/store/ZOOM-MARKETPLACE.md`. Test in a real call on separate devices
with no audio (`docs/DEVICE-HARNESSES.md`, "Video-call apps"); the agent is
never the tester. Never press a submit control to see what it asks: Zoom's
Request to Share submits at once. Add a column per platform to `PARITY.md` and
mark a verb that cannot exist as n/a with the reason.

**Who was in the room, who gains, who pays:** the owner deciding which call
products to serve; teachers and learners gain apps that run where their class
already meets, with their work kept their own; the owner pays two review
processes and a harness that runs a real meeting.

## 057 — Presenting in a physical room is a platform of the template, a third shell of the one web build
*Date: 2026-12-12 (from a live-session platform's in-room build)*

A presentation in a room, where the audience uses their own phones, a projector
page shows the current moment, and a leader runs it from a device in hand, is a
platform this template can build, test, and ship for. It has a platform page
(`docs/platforms/in-room.md`), a skill (`in-room-presenting`), a touch
reference (`mobile-first-density-design/touch-first.md`), and a group of rows in
`PARITY.md`. Rules that hold it together: the audience's screen shows only the
current moment; the projector is a role and never counted as a person; one
socket per phone; names are anonymous to the room and visible to the leader;
the host key stays in the URL fragment and a second leader device is paired by
a one-time token; nothing collects an email; the room's relay is one Durable
Object per room on the free plan, with its limits rechecked before a size is
promised.

**Why**: the owner asked that the live-session platform "should also work as a
standalone platform for doing presentations in real life", and a day's build
showed what a reused call page gets wrong in a room: a Meet-era frame leaked
into the phone page, a leader's control did not redraw because a change
signature omitted a new field, a bottom bar covered the main action, a
ten-minute page cache hid a fix on a real phone, a room only went live when the
leader's controls opened, and tap targets of 34 to 36 points passed every
desktop check. Without a decision, the next project would rebuild the call
page for a room and rediscover each one.

**How to apply**: read `docs/platforms/in-room.md`, then the skill
`in-room-presenting`, before any room work; invoke `learning-orientation-design`
first, because a phone in every hand competes with the people in the room. Gate
room-only code on the page address (`in=room`), keep shared files additive, and
run Meet's and Zoom's checks after a shared change (Decision 056). Test on a
real phone, as the audience, from a projector window and a controls window;
mark each item verified or not. Add the row group in `PARITY.md` and mark verbs
that need physical presence n/a in a call, with the reason.

**Who was in the room, who gains, who pays:** the owner choosing a new place to
teach; people in a room gain a way to answer, talk, and answer again without an
account or email; the owner pays a real-device test pass and the free plan's
limits, which must be rechecked.

## 058 - The reaction pulse is a leader-gated, count-only feedback loop, never a score

**Rule**: a room's reactions are off until the leader turns them on for one
presentation; they are counted per moment and per 5-second bucket without
names, shown to the leader and, on a toggle, to the projector, and each person
sees only their own on their own page. Nothing is scored, graded, or ranked.

**Why**: a phone in every hand can turn a room into spectators who rate the
presenter, which is passive and pulls people from each other. A trace of how
the room is moving lets the presenter ask a better next question and lets
people notice their own reaction, which invites thought. Names would turn it
into a measure of people, and a score into a target to chase.

**How to apply**: the leader's switch is per presentation; the phone button is
icon only; the run record keeps counts without names; refuse a total score, a
leaderboard, or any per-person display to others. Run
`learning-orientation-design` for any change to it.

**Stamp guard (one line)**: an asset's `?v=` stamp must change whenever its
bytes do, checked by the commit hook from a content-hash record, or a fix hides
in cached browsers.

**Who was in the room, who gains, who pays:** a presenter reading a quiet
trace gains a better next question; people reacting gain a voice without a name
on it; the owner pays the discipline of never adding a score.

## 059 - A multi-part session is rehearsed end to end, room state survives a sleep, and a quiz pays for understanding

**Rule**: a presentation platform is not done until its whole multi-part
session has been stepped through on real devices (a projector and phones);
every piece of room state that must outlive a Durable Object sleep is saved,
tested by waking a fresh room on the same storage, and erased at the end; and
quiz mode is leader-gated, scores only the final answer, has no time anywhere,
shows results privately, and pays table points for members right.

**Why**: the first day of Live presentation passed every check with a one-part
fixture. The call-era "Open the main stage" bar was the whole next-step control
of a multi-part session, and in a room the projector is the stage, so the
button silently did nothing; only posting the real 24-part session to a room
showed it. The first quiz then lost its answer key between taps because a
hibernating Durable Object wakes from storage and the key was held only in
memory; an audit found group boards, a lone reaction, strokes, photos, and the
notes of what each device was last sent lost the same way, and a source check
had passed every time. A quiz that pays for speed teaches people to be fast and
to watch a ranking; one that pays for being right after talking sends them to
each other, and a red mark or a public bottom of the list teaches people to
hide.

**How to apply**: keep a checked-in full-session fixture (every part kind, a
correct answer on a choice part) and a rehearsal test through the real worker
with a projector and two phones; step the real session on real devices before
calling it done. Save room state with caps, one key per large value under 90
KB, only changed keys, debounced so a burst of answers is one write; write a
test that builds a fresh room on the same storage after each feature and checks
the next message and broadcast; `deleteAll` at the end; never send a secret
before the reveal. For a quiz: off by default; final answer only; no time
anywhere; private results with no red; table points = round(10 x members right
/ members present at the lock); nicknames only when the leader turns them on,
one neutral refusal text and a word filter, hide shows "A guest"; the nickname
board off by default, top 5 with ties; "How sure?" private and unscored; run
`learning-orientation-design` before adding anything that ranks. Launch icons:
name the product "Live presentation", use a company's official artwork
unaltered where it allows, and a generic glyph plus a written permission
request where it does not (never recolor or enlarge a third-party mark).

**Who was in the room, who gains, who pays:** learners gain a quiz that rewards
understanding and a room that does not lose its state; the owner pays a
rehearsal on real devices each time the session's parts change and a test per
saved state.

## 060 - The leader's controls are a path, not a toolbox

**Decision**: a live presentation's controls show a header that names the step,
one filled bottom-bar button naming the exact move and what follows, a Now card
of what the projector and phones show, at most three actions per part, optional
tools on their own labeled tab, and a final Wrap up step (End on two presses). A
host-only Show the code covers the projector with the join QR and code, is
saved with the room, never reaches phones, and is put away by Next. Pairing and
the join code live in the launching page's menu; one press opens one window.

**Why**: the first controls grew one button per feature until a leader faced
fourteen same-sized controls, unlabeled numbers, and no hint of what the room
was seeing or what Next would do; the owner said so plainly. Latecomers need
the code, and a pop-up opened second in one click is blocked, so a "both
windows" press silently opened one. A label that is untrue on first reading
("Again" before anything was asked) costs a leader's trust in the whole screen.

**How to apply**: before adding a control, say which step of the path it
belongs to; if it is started on purpose it goes in the tools tab with labeled
fields and steppers, and shows in the Now card only while it runs. Keep exactly
one filled button. Save any new room state and test a wake. Test that a phone's
screen is unchanged by host-only state. Name every move as it is at that moment.

**Who was in the room, who gains, who pays:** leaders gain a clear path and
attendees a calmer room; the owner pays a design pass and a device run of every
step whenever the parts change.

## 061 - Other people's skills are reviewed copies, watched weekly, never merged by a machine

**Decision**: the skills written by other people stay in `.claude/skills/` as
plain files. `.claude/skills/OUTSIDE-SKILLS.json` records each source, its
license as the repository states it, and the upstream commit each copy
matches (or says `modified_here` with the files that differ). A weekly
workflow runs `tools/outside_skills.py --check` and opens or updates one pull
request per source that changed. A person merges it.

**Why**: the owner, December 17, 2026: "I'd like to continue to get new
versions of the other skills that I've come to rely upon (especially if they
are being regularly added to and updated). Is there any way to pull in and
review new versions from their marketplace or other sources?" The copies had
drifted without anyone seeing it: the Apple skills were 12 commits and 14
skills behind, `ui-ux-pro-max` 208 commits. Skills are instructions the agent
follows, so an automatic merge would let a stranger's change steer every app;
a pull request keeps the review with a person, and keeps the files readable
for students.

**How to apply**: when a pull request from `outside-skills/<source>` opens,
read its diff for new commands, downloads, and `allowed-tools`, read the
license file if flagged, add a catalog row for any new skill, then merge. A
skill edited here is marked `modified_here`; the tool lists its upstream
changes and never writes over it. Never write outside `.claude/skills/<name>/`.

**Who was in the room, who gains, who pays:** the owner asked; apps and
students gain current skills they can still read; the owner pays a short
review each week something changes.

## 062 - Skills under a license that is not open source are installed from their author, never copied

**Decision**: the 86 Apple framework skills from `dpearson2699/swift-ios-skills`
are no longer in `.claude/skills/`. The template registers the author's
marketplace and enables `all-ios-skills` in `.claude/settings.json`;
`OUTSIDE-SKILLS.json` marks the source `installed_from_author`, so the checker
skips it and the weekly watch never opens a pull request for it. This amends 061
for that source only.

**Why**: the owner, December 17, 2026: "Stop copying them; install from the
author's marketplace." The repository's license is PolyForm Perimeter 1.0.0,
which is not an open-source license, so the template and every app cloned from it
should not redistribute the files. The other outside sources are MIT or
Apache-2.0 and stay as reviewed copies.

**How to apply**: before any copy of an outside skill is made, read its license.
Permissive (MIT, Apache-2.0, BSD): copy it as in 061. Anything else, or no
license: record it as installed from its author, with the install commands, and
copy nothing. Apps follow in a later change: each registers the same marketplace.

**Who was in the room, who gains, who pays:** the owner decided; the author keeps
control of his work and updates arrive from him directly; every fresh clone
needs one trust prompt (or the two commands) before the Apple skills appear.

## 063 - The screenshots skill is installed from its author

**Decision**: `app-store-screenshots` is no longer in `.claude/skills/`.
`OUTSIDE-SKILLS.json` marks `ParthJadhav/app-store-screenshots` as
`installed_from_author` with his two install routes. Unlike 062, no marketplace
is registered in `.claude/settings.json`, because his repository has no
`.claude-plugin/marketplace.json` (checked with `gh api`, 404); inventing one
would point at nothing. The pull request the weekly watch had opened (#3) is
closed. This amends 061 for that source.

**Why**: the owner, December 17, 2026: "Install it from its author instead." The
author rebuilt the skill as a full web application and the review held the update.

**How to apply**: if the author later adds a plugin marketplace file, register it
as in 062 and replace the manual routes.

**Who was in the room, who gains, who pays:** the owner decided; the author's
updates arrive from him; each app runs one install command when it wants the skill.

## 064 - The template says what it owns: three classes of file, one manifest, one stamp

**Decision**: `tools/template_sync.json` lists, by path pattern, what the template is the
source of for apps: `synced` (copied to an app when it differs), `seeded` (made once, then
the app's own), and `never` (app code, workflows, store and identity files, secrets). A path
no pattern names is `never`. A synced path must also be a shared file under the fleet's
MERGE-POLICY, with no owner mark, so a sync pull request stays in the automatic tier. Each
synced entry says whether a file an app lacks is added or only updated where the app has it.
An app records the template commit it last took in `.template-version`. The reasoning is in
`docs/maintaining/TEMPLATE-SYNC.md`; `tools/test_template_sync.py` guards it.

**Why**: the owner, December 17, 2026: "I'd like to find a better ... tooling/system that will
allow me to keep every app up to date with new features and shipping the latest version of our
tooling and documentation." and "I want the fleet to run by itself." A sync that does not know
which files an app has made its own either skips everything or overwrites someone's work. Every
file the apps have edited heavily (AGENTS.md, the owner's notes, tools that name a bundle id, a
store, or a key, the teaching text) is `seeded` here, and a file in doubt is `seeded`.

**How to apply**: a new template file must be classified or the test fails, so the author
decides when the file is made. When unsure, choose `seeded`. Never add a workflow, a hook, a
setting, or a file with a secret-like name to `synced`. An app keeps a difference on purpose
by listing the path in the fleet's `accepted`; the sync also never overwrites a file whose
content is not a past version of the template's own (the app edited it).

**Who was in the room, who gains, who pays:** the owner decided; every app gains documents
and tools that stay current without a session per repository; each app gives up the right to
edit a synced file without listing it as accepted.

## 065 - Shared workflows are reusable workflows the apps call

**Decision**: `secrets-check`, `retry-infra-failures`, and `workflow-health` live once in the
template as `reusable-*.yml` files (`on: workflow_call`). The template's own workflows of
those names are thin callers of them, and each app's copy becomes a caller of
`bhwilkoff/UniversalAppTemplate/.github/workflows/reusable-<name>.yml@main` that keeps its own
triggers, schedule, permissions, and concurrency. Build, release, signing, store, and
secret-holding workflows are not converted; `docs/maintaining/REUSABLE-WORKFLOWS.md` says what
each would need.

**Why**: the owner, December 17, 2026: "keep every app up to date with new features and
shipping the latest version of our tooling and documentation" and "I want the fleet to run by
itself." Five repositories held diverging copies of the same three files; a fix to one reached
none of the others. These three use only the default token, never sign or upload, and the
apps' differences were schedules, one environment value, and one app-only extra check.

**How to apply**: change a reusable file only through a template run that passed, because the
template's own run is the canary and the change reaches every app on its next run. Anything an
app does differently is an input or an extra job in its caller. Never add a secret, a store
step, or a signing step to a reusable file. A caller is a workflow-file pull request, so it is
outside the automatic tier.

**Who was in the room, who gains, who pays:** the owner decided; every app gains fixes with no
pull request in it; every app accepts that a template mistake lands everywhere at once.

## 066 - Several apps are run from one fleet repository, and Needs you shows only what is verified

**Decision**: an owner with two or more apps made from this template runs them from one
public fleet repository that holds a manifest, a collector, a static action page, the merge
policy, and the tools that open pull requests in the apps. The page's Needs you lists only what
an agent cannot do, and only what a live fact confirms or the app's notes mark `Verified:
<date>` within 14 days. The template reaches apps by three channels (skills through plugins,
shared files through the sync manifest, workflows as reusable workflows), pull requests merge
by three tiers, and each app's public pages stay on its own site while the fleet only checks
them. `docs/FLEET.md` is the binding doc and `app-fleet-stewardship` the skill.

**Why**: the owner, December 17, 2026: "keep every app up to date with new features and
shipping the latest version of our tooling and documentation", "the best action-oriented
dashboard. It should help in identifying features to work on next, keep track of all agentic
work being completed", "If there is something that 'needs me' we should actually verify that
is still true", "I want the fleet to run by itself", and "We build for people. Not for machines
or efficiency." The first count of waiting notes across four apps found sixty-five, of which
only eleven were confirmed once checked at their source; a page that cries wolf is ignored. Privacy
pages had drifted from the code in four of four apps checked, and one owner-written post moved
store visits where 187 automated posts in a week drew 13 likes.

**How to apply**: make a fleet only when the second app exists. Never centralize an app's
public pages, never write the owner's lines in a promotion file, never add branch protection or
any setting without his word, and never show an unverified owner item. The sync tool merges
ready automatic pull requests itself because GitHub's auto-merge needs branch protection.
`docs/FLEET.md` lists the start order that worked.

**Who was in the room, who gains, who pays:** the owner decided each piece on December 17,
2026 (fleet plan decisions 1 to 16 in `docs/research/fleet-plan.md`); the people who use the
apps gain pages that match what the apps do and apps that do not fall behind; the owner gives
up nothing he decides, and pays a weekly review budget he set at under 1 percent of usage.

## 067 - The fleet's code lives in the template, and others follow it a day later

**Decision**: the collector, the page, the policy, and the tools are the template's
`fleet-plugin/kit/`. A fleet repository holds data and two short workflows. This amends 066:
`/fleet:new` makes a fleet from a copy of the template. It amends 065 for copies: new copies and
other people's fleets follow the tag `v1`, which moves only after the template owner's own fleet
has run a commit for a day without a failure. A fleet merges template syncs unread only when its
`fleet.json` asks to.

**Why**: the owner, December 23, 2026: "you make a copy of the template and you get all of the
tools and resources that will help you to build Human Shaped Software", and other fleets get
changes after one day on his.

**How to apply**: a change to the kit goes to the template. The owner's fleet and apps that call
`@main` take it at once and are the canary. Nothing a copy runs names the template's main.

**Who was in the room, who gains, who pays:** the owner decided; people who copy the template
gain the whole fleet and a day's buffer; the owner's fleet takes each change first.

## 068 - A failing run is one GitHub issue, not an email each time

**Decision**: after every retry sweep, `tools/report_failures.py` keeps one issue per repository
listing the runs that are failing now. A run is listed when a step of ours failed, or GitHub did
not start it twice. A branch with no open pull request is left out. Workflow health runs daily in
the template and every app, and keeps its own issue for the failures that show green.

**Why**: the owner, December 24, 2026, asked for the fleet tooling to keep improving until it
works as planned. A count that day found most failure email came from runs where GitHub never
supplied a Mac.

**How to apply**: a new app's retry caller has both jobs. Turning failure email off is the
owner's own setting.

**Who was in the room, who gains, who pays:** the owner asked; he gains a quiet inbox and one
list per app; he gives up instant notice of a failure.

## 069 - Run it here before GitHub runs it

**Decision**: before a push, `python3 tools/preflight.py` runs what GitHub would run for what the
branch changed. A Git hook and the fleet plugin's push guard hold the push until it passed.
Unfinished work is parked on a branch with no pull request. Every workflow a push or pull request
starts has a local check or a reason, none runs on every branch push, and every pull request run
is cancelled by a newer commit. Nothing merges onto a red main except what passes the failing
workflow. A run GitHub never started is a warning and a line in the open issue, and it is retried
whether GitHub ended it as failed or cancelled.

**Why**: the owner, December 24, 2026: "An occasional failure is okay, but dozens per day is not
an effective or efficient way to build software." And: "This should be well documented and
repeatable every time we are working on these apps." A count of eight days found 237 failed runs
in ten repositories, most from code that had not been run before it was pushed.

**How to apply**: a new workflow gets its check in `tools/preflight.json` in the same change
(`docs/BEFORE-YOU-PUSH.md`). The daily number of failed runs is how to tell whether this works.

**Who was in the room, who gains, who pays:** the owner asked; he and everyone who copies the
template gain fewer failures and less waste; whoever pushes waits at their own computer for what
GitHub used to do.

## 070 - App builds run before a push only while the Mac runner is on

**Decision**: on a Mac that set up `mac-runner`, `tools/preflight.py` runs the checks marked
`heavy` (Gradle, Xcode, and the like) only while the switch is on. While it is off they are named
as skipped, never recorded as passed, and the push goes through on the light checks, so GitHub
finds any build error. A computer that never set up `mac-runner` builds as before. This narrows 069.

**Why**: the owner, December 25, 2026, asked whether app builds should run on this Mac before each
push or on GitHub: "Only when runner is on."

**How to apply**: mark `heavy` only what is an app build. After a push with a skipped build, read
that run. The switch is `~/.mac-runner/on`; a setup is `~/.mac-runner/config.json`.

**Who was in the room, who gains, who pays:** the owner asked; he keeps his Mac to himself while
the runner is off; a build error then shows as a failed run on GitHub.

## 071 - One build at a time on a Mac, and only when it has room

**Decision**: `tools/devlease.py` holds the only limits for a shared Mac (load, memory, swap, disk,
scaled to the machine) and its only build slot (`mac-heavy`). Preflight, the Mac runner, and builds
by hand (`devlease.py build`) all go through both. The fleet plugin refuses a direct `gradlew` or
`xcodebuild` build and an agent launched onto a Mac in trouble. The brief prints what this Mac and
the GitHub API have left.

**Why**: the owner, December 25, 2026, after the load reached 220 with swap full: "How do we make
sure that this kind of overload doesn't happen again?" Three tools each kept a limit of their own,
and the builds that did the damage went through none of them.

**How to apply**: change a limit in `limits()`, nowhere else. A repository's own build script starts
itself through `python3 tools/devlease.py build -- ...`. Local sizes go in the environment, never in
`gradle.properties`, which GitHub also uses. What cannot be measured holds nothing back.

**Who was in the room, who gains, who pays:** the owner asked; he keeps a Mac that answers while
agents work; a session waits its turn, and the runner takes a job less often on a busy Mac.

## 072 - A changed screen is looked at before it merges, and an audit shows its screens

**Decision**: the fleet plugin records who changes screen code, which skills they had loaded, and who
opens a picture. `merge.py` holds a pull request that changes a screen until its last writer had a
design skill loaded, and someone else, with one loaded, has opened a picture made after the change. A
design audit that was asked for is sent back until it ends in a table of screens whose pictures were
opened. The checks apply as soon as they are installed. The skills check of December 25 loses its start date.

**Why**: the owner, December 26, 2026, after a control with the browser's own style shipped and a
"full design audit" was pictures nobody with a design skill had judged: "I just need you to actually
use your design skills whether I ask you to or not (and I did ask)." And: "We have to fix the
tooling." The rule was already written in three places. Nothing checked it.

**How to apply**: what counts as a screen is in `fleet-plugin/routes.json` (the design rows, less
`not_screens`), never in an app. A hook sees that a picture was opened, by whom, and when it was
made. It cannot see whether the picture is the right one, whether the list names every screen, or
whether the judgment was good. Read the table, and look at one picture yourself.

**Who was in the room, who gains, who pays:** the owner asked; people who use the apps stop meeting
unstyled controls; every change to a screen costs one more agent and a set of pictures.

## 073 - A changed screen shows what it is for

*Changed by 074: readers are told what a newcomer knows, and only the main job is judged cold.*

**Decision**: an app keeps `docs/SCREENS.md`: for each screen, who uses each thing on it, what they came to do, and how
often. A pull request that changes a screen does not merge until that section is whole, nothing rarely used stands above
the main thing, and three readers given only the picture can tell what each thing is for and would start with the main
one. `fleet-plugin/scripts/purpose.py` asks them. The owner's typed words excuse a row when they name it, and nothing else does.

**Why**: the owner, December 26, 2026, of a "Code or link" box that had just been restyled by an agent with every design
skill loaded: "There is no context for what a code or link is and it seems like a field that is already an afterthought
even though it is the first thing on the screen." And: "We are building tooling that can guarantee purpose-built design."
A skill, a picture, and a reviewer had all passed it, because each of them already knew what it was.

**How to apply**: only the screens a pull request changes are asked about, so an app writes its record one screen at a
time. A small model reads, because it is quick to be puzzled and it is given nothing else: the script starts it with no
tools and refuses a reading from a session that had any. The larger model only matches words to rows. A picture's first
readings stand, and the one that counts is of the picture the reviewer opened. A reader is sent no settings, folder, or
date. Claude Code still adds the address of the signed-in account to its requests to Anthropic, as it does in every
session, and has no switch for it. The check cannot know whether a row is true. `docs/images/judge/purpose-before.png` is the mistake, made
again with other words, and `purpose-after.png` is the same screen put right; read both when a model changes.

**Who was in the room, who gains, who pays:** the owner asked; people who open a screen for the first time gain; every
changed screen costs a few written rows, about a minute, and about $0.05 at API prices for each picture.

## 074 - A newcomer finds each thing, and need not explain it

**Decision**: the readers of 073 are told what a newcomer knows: the app in one public line, the device, and what was tapped
to get here. What the screen is mainly for is still judged cold. Every other thing is judged by whether someone who wants it
would tap it: three new readers each get one goal, from the row's `Came to`, and two must find it. A standard symbol needs no
reading, and a second choice counts when the screen it opens explains itself. No finding may be answerable only by adding
text or by making a lesser control larger.

**Why**: the owner, December 27, 2026: "I'm a little worried that requiring every button to be understood without any context is
going to be tough. I like the approach, but I'm worried that it is going to make some features less visible. Any way that we
can improve the blind readers so that they are more aware of context for each screen without removing the purpose of the blind
reader (looking at a screen objectively)?" The old question, "what would a newcomer ask?", could only be answered with words.
An app turned quiet bar buttons into wide rows with lines under them, against the rule that only essential words are on screen.

**How to apply**: each part of the brief has a guard. The app's line is the `description` in `manifest.json` or `index.html`
on the main branch, so a change cannot write its own. When there is none, the reading and the merge both say so. The way
here is up to four labels that are in the app's code, so it has no room for a hint. The device comes from a fixed list. A
goal that names the control is refused: a word list catches its own words, longer words made with them, and words for
places, and the second model catches other words for it. So is a goal that was not committed. After readers fail a screen,
its goals and its way here stay as they are until readers of a new picture pass with them on the same device, whatever the
section is called by then. Besides a standard symbol, only the main thing is not asked about, because it is judged cold, and
another as frequent that readers would start with. A thing no reader noticed is asked about like any other. It may be further down
or on another picture, and a reading of that picture, from the same kind of device, counts. Two things with one label are
told apart by what the reader says is beside the one they mean. The check cannot know whether `From`, the device, or a
picture given to `--then` or `--further` is true, or whether a row was removed while its thing is still there; it names such
rows, and the reviewer looks. The words a box needs are not judged when people who want it find it: a "Code or link" box
fails for standing first, not for its label. `purpose-before.png` must fail, `purpose-after.png` must pass, and
`purpose-relay.png`, a name that says nothing, must fail; read them again when a model changes.

**Who was in the room, who gains, who pays:** the owner asked; people get quieter screens, and find rare things where the
platform keeps them; each picture costs $0.05 to $0.15 at API prices and up to a minute more.

## 075 - The screen check asks only about what is there, and what the pull request changed

**Decision**: five rules, so that a refusal is always about the screen. A row in `docs/SCREENS.md` may name the platforms that
have the thing, in an On column. The magnifying glass that iPhone and iPad draw for an app's own Search tab needs no row. A
picture is older than a change only when the file changed in the pull request after it was taken. A script that names a file
has not written it. Merging the main branch asks for no new picture.

**Why**: Ear Drama's pull request 95, December 27, 2026, was held for the web's footer on an iPhone, for the system's Search
tab, and for a file nobody had touched since the picture. An agent had written `docs/SCREENS.md` with a script that listed the
screens' files, and a file it listed was logged as its work, so its own looks stopped counting. A check that is wrong
teaches people to work around it, and the owner wants "tooling that can guarantee purpose-built design."

**How to apply**: each rule is held from the other side too. A row cannot leave a platform out when the screen's code there
has the thing's label, when two readers see it there, or when it names no label to check. The Search tab counts only where
the Swift code has a tab with `role: .search`, only right after the other tabs, and only once. A script's targets are read
from its text, and when one cannot be told, every file it names counts, as before. A merge of main counts as no change only
when Git, given the three versions, makes the same file by itself; the pull request that brought the change to main showed
it. A changed text field is still a changed screen, and a row an earlier table gave a screen stays until a table with that
name replaces it: those are not mistakes. The check cannot tell that a thing whose label is in an unlisted file is left out
wrongly; the reading names every row it did not ask about, and the reviewer looks.

**Who was in the room, who gains, who pays:** the owner asked for tooling that reaches every app; builders and reviewers stop
taking pictures that show nothing new; a merge reads one more page from GitHub for each commit.

## 076 - Every screen passes on every device, from a list the code makes

**Decision**: the fleet plugin reads an app's screens and its devices from the committed code, and each screen on each device is
a pair that has passed or has not. A pair passes when a picture of it, made since the code last changed it, has no plain layout
fault, and newcomers knew what the screen is for (073 and 074). No picture is a failure. A pull request merges when what it
changed has passed on every device it runs on. A version goes to a store, and the owner is asked about it, when every pair
has. An audit of the app is not finished before that. Nobody has to ask for any of this: the plugin's hooks and `merge.py` run it.

**Why**: Ear Drama 1.3.29 reached TestFlight with a recording pane on the open iPhone Duo whose words and button lay flush
against square cards, under a large empty top, beside a column it did not relate to. The owner, December 27, 2026: "The whole
point of building this tooling is so that obvious things like terrible design doesn't get through." Every guard had passed
it. The pull request said "Not seen: the open Duo" and merged. The auditing agent made its own list. The screen check asked
whether someone had opened a picture, the purpose check asked about meaning and not layout, and the app's own pane check
measured widths and never the words inside. The density rules were in a skill that no guard applied.

**How to apply**: do not add a second system. `roster.py` lists, `layout.py` judges, `grid.py` keeps the count, and the
purpose check, the screen check, the merge, the ship guard, and the brief ask it. A new way of opening a screen that
`roster.py` does not know still puts the view on the list, because every live view that draws has to be under some screen.
No screens found in an app is an error, never a pass. Two pages in `control/` hold the readers to account: when they miss the
broken one, or fault the right one, no answer counts. Read both again, and the numbers here, when a model changes: 46 of 48
pages broken on purpose were held, 0 of 42 right ones were, and the owner's own picture was held each time. Both misses were
slight faults at phone width. The first answers about a picture stand, and a fault goes away only when the screen changes and
the second look no longer sees it. A `Never on:` line needs the owner's words, which say no and name the screen and the device,
and it counts only as the main branch has it. A machine cannot tell what a sentence means, so the reviewer reads each new line.
What newcomers said of one screen passes for no other, and a failure on one device stands until that device is read again. The
hooks give the list 60 seconds and Claude Code gives them 90, because a hook that runs out of time lets the command through. It
takes about 4 on Ear Drama. What it cannot see: a state with no picture
(empty, loading, recording), dark, larger text, and long names unless pictured, motion, taste, and whether a row is true.

**Who was in the room, who gains, who pays:** the owner asked, more than once; people on the less common devices gain, since
theirs were the screens nobody looked at; builders pay with a picture for each device, about $0.05 at API prices each, and an
app with hundreds of open pairs waits to ship until they are looked at.

## 077 - Current pictures of every screen, at no cost, and what holds a store release

**Decision**, the owner's words of December 30, 2026 on the screen capture plan:

1. Pictures live on a public `screens` branch in each app's repository, replaced by force push to that branch only. A
   refused push stops the run and is reported.
2. iPhone Duo pictures come from GitHub's simulator, not the owner's Duo, which is their personal phone.
3. A store release holds unless changed screens have passed, every screen has a current picture, and no finding is open.
   This loosens 076, which held a version until every pair had passed.
4. "We are running all apps at $0. That is the whole point of building them as we do." Capture uses no model. No paid API
   key and no paid extra usage anywhere, with a check that enforces it. Model readers use the signed-in `claude` only, on
   changed screens as part of the work; the backlog is graded only with weekly usage that would otherwise be lost near the
   reset ("Spare usage only").
5. The Mac uses bench devices by itself only while the runner switch is on, 9 AM to 9 PM Mountain.

**Why**: an audit needs a current picture of every screen, and the tooling to take them must not cost tokens or money.

**How to apply**: `docs/SCREEN-CAPTURE.md`. Built: 1, the web half of the pictures, and 4's check
(`fleet-plugin/tests/test_shots.py`; the readers drop any variable that would bill by the call). Not built yet: the Duo
lane (2), the bench job (5), the readers' budget, and the new release gate (3): `grid.py` still holds a release until
every pair has passed, which is stricter. (The release gate was built with 078.)


## 078 - A merge is held for what the change brought, and older problems go on a fix list

**Decision**, the owner's choice of December 30, 2026, asked about the screen merge gate blocking design fixes on problems
that predate the change: "Only new problems (Recommended)". The option read: "Changed screens still get a fresh picture and
review. Older problems go on a fix list instead of blocking. Store releases still require no open findings."

**Why**: five pull requests that fixed what a design audit found could not merge, because each changed screen had to pass a
full newcomer reading, faults from before the change included: 112 pairs of a screen and a device, hundreds of model calls.

**How to apply**:

- A merge needs a fresh picture of each changed screen on each device it runs on, the reviewer's table (072), and the
  screen's record in `docs/SCREENS.md`. Then `compare.py` puts each changed screen to a reader that did not build it, with
  the picture from before and after on the devices where they differ: one call for a screen, none where the pictures are the
  same to the pixel. It blocks on what the after picture has and the before one does not.
- Which picture is which is not the author's to say: a picture counts for a commit when the code there gives the screen the
  mark it was taken at. A screen that was there and has no picture from before counts every fault as new.
- What was there before is committed to `docs/fix-list.json` on the base branch before the merge.
- The blind newcomer readings (073, 074) and the three-reader layout check no longer run at a merge. They run for an audit,
  and before a store release, on what changed. This was the builder's way of keeping a merge cheap, not the owner's words.
- A release holds (077, now built) unless what changed since the last version has passed, every screen has a current
  picture, and no finding is open: none on a current picture, and none on the fix list for a screen that has not changed and
  passed since. The last version is the commit in its ship record, or the one that first had the version before this one.
- A screen with nothing to tap says `Controls: none` in its section, and readers who see a control there still hold it.

## 079 - Code that exists only in an app's screenshot copy skips screen review

**Decision**, the owner's choice of December 30, 2026, asked whether adding screenshot hooks should wait on pictures and
grading: "Skip it (Recommended)". The option read: "Only code proven to exist just in the screenshot copy of an app skips
screen review. Normal tests and builds still run."

**How to apply** (`fleet-plugin/scripts/shots_only.py`; the proof is the build configuration, never the author's word):

- Swift: a changed file is left out when what a build without `SHOTS` compiles is the same before and after. That holds
  only while every committed build setting or command that says `SHOTS` also says `APP_ID_SUFFIX=.shots`, before and after.
- Android: a file in `src/shots/`, where its module declares `shots` and no build file wires that folder into another
  build or publishes a `Shots` build.
- A screen's mark is taken from the same shipped code, so a hook moves no mark.
- Everything else is reviewed as before: an `#else` that adds code, even code that does nothing, a changed access level,
  a web hook, a renamed file, and anything that cannot be read for certain.

**Amendment to 078, December 30, 2026** (the builder's, on the coordinator's task): a web picture records the system that
drew it, and a merge compares only pictures one system drew. The first merges compared pictures published from a Mac with
the branch's taken on Linux, and the missing glyphs read as faults the change brought. `shots.py before --base REF` takes
the earlier screens where the later ones are taken, and the `shots.yml` branch job does both.

## 080 - A job's processes end with it, and its tests stay out of the keychain (2026-12-31)

**Decision.** `mac-runner` stops the job's whole process group when the job ends, not only when its runner is still
alive. A test that runs on the Mac keeps its secrets in memory, never in the Keychain.

**Why**: cancelled CentMemo jobs left `xcodebuild` and `xctest` running for hours. The runner had exited, so the group
was never signaled. Each was stopped in `SecItemAdd`: a job's `HOME` holds no login keychain, so macOS asked the owner
in a dialog that nobody answered.

**How to apply**: an app whose tests reach `SecItem` puts a store in front of it that the test target swaps for memory.
No job creates, unlocks, or changes a keychain.

## 081 - The guard holds each model to its job (2026-12-31)

**Decision.** A fleet agent runs on the model its definition fixes. Opus runs only as `fleet:designer` or
`fleet:debugger`, whatever else asks for it, an app's own agent included. `fleet:designer` judges and writes the plan:
it edits Markdown only and does not push or merge.

**Why**: in one day designers edited code, waited on CI, and merged, and about ten `fleet:test-judge` runs were moved to
Opus though the definition says Sonnet. The guard only checked that a model was named.

**How to apply**: leave the model off a fleet agent. Ask `fleet:designer` for a plan and give the plan to
`fleet:builder`. Forks need no Opus rule: a fork from anything but Sonnet or Haiku is already refused.

## 082 - The right model is chosen by a check, a wait uses none, and no guard runs old (2027-01-01)

**Decision.** Four rules, each held by a hook and not by anyone remembering. Extends 081.

1. **The job names the model.** A launch of `fleet:builder` or a general agent carries a `Job:` line that says what was
   already decided and where, or which fixes were tried. New design goes to `fleet:designer`, and a third try at a bug to
   `fleet:debugger`, whether it arrives by a launch, a message, or a workflow. An agent found running on a model its job
   does not allow is stopped at its first tool call.
2. **A wait uses no model.** `land.py` waits for GitHub, merges or quotes the failure, and wakes the session once. Any
   agent or session gets a few looks at GitHub in half an hour, then is sent there.
3. **The newest guard always runs.** A hook that a session loaded days ago runs the newest copy on disk. A merge that
   changes the plugin publishes and installs it before the merge step ends. A device is not touched while a newer guard is
   known to exist, or through a repository's old copy of a shared tool.
4. **What each model did is written down.** `models.py` reads the transcripts and lists every job on the wrong model, what
   waiting cost, and how often each guard said no.

**Why**: the owner, January 1, 2027: "continue to build the tooling that will ALWAYS choose the right model for each task
(neither too many tokens being spent, nor too few)." The week before, 222 transcripts showed turns beyond a third look at
GitHub taking up to 24 percent of all tokens by price, `fleet:logs` not launched once, a design task sent by message to a
running Sonnet builder, and decisions 077 to 081 each written by Sonnet with no word of the owner's quoted. Rule 081 itself
did not run: the session had loaded 1.0.27 while 1.0.44 was on disk. The same gap left a guard that keeps test runs off
a phone that works a garage door (#199) merged and installed nowhere.

**Rejected**: a model call to sort tasks (a word rule costs nothing, and was
wrong on about 2 of 728 briefs and messages); a cap on an
agent's turns (the price of a turn is the same at turn 50 and turn 400); a one-hour cache for agents (writing it costs more
than the expiries it saves); blocking raw log reads (1 of 366 was untrimmed).

**How to apply**: `docs/maintaining/MODEL-ROUTING-PLAN.md` is the build plan and says what no hook can see. Change a limit or a
word list in `fleet-plugin/models.json`, and only with `models.py report` beside you.

**Who was in the room, who gains, who pays:** the owner asked; he gains usage that goes to work and devices that are left
alone; whoever launches an agent writes one more line.

## 083 - Every tool removes what it installed, and the Duo is used only inside a loan (2027-01-01)

**Why**: the owner said, "you should have rules about always cleaning up after yourself, so you should always be able to do that."

**Decided**: every lane removes what it put on a device, the Duo too, proves it by asking the device, and says so loudly when
it cannot. A killed run is covered by a ledger of installs that the next run clears. The Duo is driven only inside
`shots.py lend duo`, which ends by itself.

**Rejected**: leaving the copy on a phone between runs to save an install; listing every app on a phone to find ours (only
the one id is asked about); removing by a name pattern.

**How to apply**: `docs/DEVICE-HARNESSES.md`, "Clean up what you put there".

**Who was in the room, who gains, who pays:** the owner asked; his devices stay as they were; a run costs one more install
each time, and a loan has to be given before the Duo is used.
