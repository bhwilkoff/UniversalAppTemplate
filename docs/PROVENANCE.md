# Provenance

Every lesson in this template was paid for in a real app. This page
records which app, where the lesson lives here now, and what was left
behind on purpose, so the next audit knows what "complete" means and
nobody rediscovers an exclusion.

**Audits.**

- **2026-08-24**, the Universal generation: Archive Watch (decisions
  through 095), Tidbits Trivia (56), Quint (27), BOBA Playbook (frozen
  2026-06-30), Bsky Dreams (through 2026-08-24).
- **2026-08-26**, BOBA re-audit: the earlier assumption that BOBA's late
  cycle was already folded in was wrong. Nine skills, the TRADE-DESIGN
  template and Decisions 044 to 052 came out of it.
- **2026-09-30**, Archive Watch decisions 096 to 158, plus everything
  since the September 1 to 9 ports: the real-device harness, Pulse,
  store tooling, floors by hardware, parity practice, and the data
  contract. The full work queue is
  `docs/maintaining/ARCHIVE-WATCH-GAP-AUDIT-2026-09-30.md`, and the
  record of the reorganization it drove is
  `docs/maintaining/RESTRUCTURE-PLAN.md`.
- **2026-10-22**, Archive Watch decisions 159 to 168 and everything since
  the 09-30 audit, before Ear Drama (an audio app on the same source) was
  started from this template. It also built three skills the 09-30 audit
  recommended and never landed. The record is
  `docs/maintaining/ARCHIVE-WATCH-GAP-AUDIT-2026-10-22.md`.
- **2026-12-23**, an audit of eight apps, the template, and humanshaped.org.
  Mistakes two apps shared, or that any app like them would make, became
  short rules, each with its check, in `zero-cost-hosted-backend`,
  `claude-connector-mcp`, `web-platform-patterns`, `universal-feature-states`,
  `finance-app-foundations`, `store-submission-playbook`, and
  `ci-fleet-engineering`, and one new check in `tools/check_workflow_gates.py`.
- **2026-11-12**, humanshaped.org, the free cohort platform this template
  is taught through: a Google Meet™ add-on, live sessions, and the GitHub,
  Drive, Calendar, and Supabase pieces under them, from October 3 to
  November 12, 2026. Everything was measured in real calls with real
  learners and test profiles. Three skills came out of it
  (`google-meet-addon`, `live-learning-sessions`,
  `github-and-google-learning-infrastructure`), along with lessons added to
  `web-platform-patterns`, `zero-cost-hosted-backend`, and
  `learner-experience-design`. Left behind on purpose: anything naming a
  cohort's learners, their transcripts, or a partner institution's content,
  and the site's own code, which lives on its `site` branch.

- **2026-11-24**, humanshaped.org's board, rebuilt after it failed in a
  live demo and then tested in real Meet™ calls, with twelve simulated
  people, and on a phone. It became `shared-canvas-editing`, with the blocked
  downloads, keys, and stage size added to `google-meet-addon`, and an
  account's deletion (guards that refuse it) and a rotted policy suite added
  to `zero-cost-hosted-backend`. Left behind on purpose: the board's own code,
  which lives on the `site` branch.

- **2026-11-26**, humanshaped.org's kinetic slides: twelve kinds of 3D slide
  on a Meet™ stage, kept in step by sharing the slide and the step rather than
  a new sync channel, built in place of a separate deck builder a spec
  proposed. Added to `google-meet-addon` as "Animated and 3D slides on the
  stage". Checked in headless Chrome, a stand-in call, and a real call with a
  leader and a learner; not yet in Safari. Left behind on purpose: the kinetic
  kit's code, which lives on the `site` branch.

- **2026-11-18**, Ear Drama decisions 054 to 080 and everything since
  the October 23 upstream, the first app made from this template from its
  first day. Three skills came out of it (`artwork-presentation-design`,
  `uniform-imagery-design`, `catalog-experience-design`), with lessons
  added to `canonical-entity-identity` (parents forward by a majority of
  their children), `image-cdn-discipline`, `web-platform-patterns` (the
  shell version stamped at deploy), `resilient-media-streaming` and
  `docs/MEDIA-PLAYBACK.md` (precise timing, dynamics-processor leveling,
  progress watchdogs), `store-submission-playbook` (the App Review screen
  recording), `play-cli-submission`, `ios-production-gotchas` (the Duo),
  `docs/DEVICE-HARNESSES.md` (blind frames), and
  `docs/ENGINEERING-PROCESS.md`, plus fixes to `tools/asc_release.py`,
  `tools/play-publish.py`, and `play-release.yml`, and three tools
  (`frame_blind.py`, `test_js_null_children.py`,
  `asc_review_attachment.py`). The story is
  `docs/human-shaped/case-study-ear-drama.md`. Left behind on purpose:
  radio-drama rulings, rights and take-down choices that are the owner's
  legal calls, the script reader and Stations, on-device voices
  (Kokoro), Worker-verified sign-in (worth a section in
  `zero-cost-hosted-backend` when a second app needs it), and the shell
  stamping tool itself, since the template ships no service worker yet.

- **2026-11-22**, Ear Drama's secrets work (Decision 085): the owner's
  "I do not want to set or keep track of keys and passwords for this
  repo." became the `secrets-without-bookkeeping` skill, a secret scan as
  pre-commit hook and CI check, a fixed-recipe `tools/secrets.sh`, and
  Worker and workflow templates for GitHub OIDC. Also the lesson that a
  workflow's trigger is checked before anything is called shipped (its
  build workflow was dispatch-only and nothing reached TestFlight for six
  days). Left behind on purpose: Ear Drama's Worker secret names, its
  take-down and school-request routes, and its OIDC test file, which
  rides on that Worker's test helpers (the refused cases are listed in
  the template's header instead).

- **2026-11-21**, BOBA Playbook's shutdown. BOBA closed on 2026-11-21
  because it never got approval from the publisher whose game it was
  built on, and its `POSTMORTEM.md` and `SUNSET_PLAN.md` were the new
  sources. The root-cause lesson became a rule (Decision 054, Part 0 of
  `third-party-ip-monetization`, Step 0 of
  `multiplatform-expansion-method`, stage 00's "Ask whose it is"), the
  teardown became a skill (`app-sunset-playbook`, Decision 055, stage
  06's "When it ends"), and App Review's findings went into
  `store-submission-playbook`. A gap scan of BOBA's memory files against
  the 2026-08-26 port also added a few lessons to
  `third-party-revocation-resilience`, `zero-cost-hosted-backend`,
  `web-platform-patterns`, `android-production-gotchas`, and
  `image-cdn-discipline`. Left behind on purpose: the publisher's
  content, the people's exports and emails, account and app
  identifiers, and BOBA's shutdown page itself.

- **2026-12-01**, Yes on 4A (repository `YesOnMLO`), the volunteer
  campaign for Ballot Issue 4A, a $10 million mill levy override for
  Littleton Public Schools, which passed on November 3, 2026. The owner
  led its social media team, and built its Reels, carousels,
  Stories and a toolkit site with an agent from September to
  November. Every one of its skills was vendored on 2026-08-26 and never
  edited there, so the lessons were in its campaign docs
  (`MEDIA-PLAYBOOK.md`, `RETROSPECTIVE.md`, `VIDEO-SOURCES.md`), its
  session log, its memory files, Decisions 058, 061, 062 and 063, and
  about 3,000 lines of per-batch build scripts. Three skills came out of
  it (`short-video-editing`, `social-post-craft`, `media-privacy-review`),
  along with a share-button section in `web-platform-patterns`, a scope
  note on sound in `social-video-teaser-craft` (unattended posts carry
  sound, and a montage a person posts renders silent for the Reels
  editor), and four tools (`reel_kit.py` with `test_reel_kit.py`,
  `render_social_cards.py` with `branding/social/example-card.html`,
  `media_scan.swift`, `photos_export.applescript`). Porting
  `render_social_cards.py` found a latent bug (fixed here): a master
  that showed its `formats` meta tag in a comment opted itself into
  that format. Left behind on purpose: see the exclusions below.

- **2026-12-02**, a showcase sizzle reel (a private working folder, not a
  repository): a 16:9 reel cut from a two-hour recorded call of educators'
  apps plus a screen recording, through seven rounds of the owner's notes.
  The lessons went into `short-video-editing` section 10 (one section per
  presenter, sound and picture chosen separately, whole browser windows over
  a blurred fill, blur by purpose, motion bursts by frame difference, window
  captures only). Left behind: the recordings, transcripts and build script,
  which name real people.

- **2026-12-17**, the first fleet scan for skills that exist only in an app or
  are newer there, after the owner asked that the plugin always carry the
  most up to date skills from all repositories. Five app repositories were
  compared against this template's main branch by content history and by the
  date of the last commit that touched each skill. Nearly every difference
  was the app holding an older copy, or the template having already
  generalized the app's version. Four small lessons came across, merged by
  hand and keeping both sides' text: the Roku signing credentials and the App
  Store Connect key live in the login Keychain, not in files
  (`store-submission-playbook`, `cloud-appstore-submission`); reviewer
  credentials for a connector go in the directory form's notes, since the
  account holds only synthetic data (`claude-connector-mcp`); and AVFoundation
  engine code uses the Configuration-based API and checks each symbol with
  `swift-api-digester` (`macos-platform-patterns`). Left behind on purpose:
  an app's own docs paths, bundle and certificate identifiers, a studio-engine
  skill whose rules already live here in general form, and twelve Apple
  framework skills in one app that an outside author wrote. What was compared
  is recorded in the fleet repository's `reports/upstream-candidates.md`.

## Coverage: domain → home in this template

| Domain | Lives in |
|---|---|
| Methodology (learning orientation, shipping discipline, parity, design docs, decision log) | Quint-era skills + `AGENTS.md` (unchanged core) |
| CI fleet engineering (locks, budgets, guards, sweeper, auditor, alert hygiene) | `docs/CI-FLEET.md`, `ci-fleet-engineering` skill, `tools/` guardian cluster, guardian workflows (dormant), split-writer template, Decisions 030–031 |
| Autonomous loop discipline | `docs/AUTONOMOUS-LOOPS.md`, `autonomous-loop-cadence` skill, Decision 032 |
| Device observation harnesses (all platforms) | `docs/DEVICE-HARNESSES.md`, `device-observation-harness` skill, `tools/` harness cluster |
| tvOS (focus, ten-foot, playback surfaces, Top Shelf) | `docs/TVOS-PLAYBOOK.md`, `tvos-platform-patterns` skill, `docs/runbooks/tvos-top-shelf-setup.md`, TVOS-DESIGN template |
| Smart TV beyond Apple (Android TV / Fire TV / webOS / Tizen / Cast / AirPlay) | `docs/TV-PLATFORMS.md`, TV-DESIGN + TV-BACKLOG templates, `smart-tv-platform-expansion` → `androidtv-compose-focus` / `smarttv-web-app` skills, `tv.js`/`tv.css`/`cast/`, `tv/build-tv-packages.sh`, `docs/store/{webos,tizen}-submission.md`, Decision 028 |
| Media streaming + captions (loader invariants, AirPlay/Cast conflicts, HLS shapes, live captions, subtitle judging) | `docs/MEDIA-PLAYBACK.md` (the distillation), `resilient-media-streaming` skill (the core pattern) |
| Windows / MSIX | `docs/windows/`, WINDOWS-DESIGN template, `tools/stamp_msix_version.py`, reference workflows, Decision 029 |
| Store submission (Apple cloud default, Play CLI, screenshots, IAP) | `docs/CLOUD-SUBMISSION.md`, `cloud-appstore-submission` + `play-cli-submission` + `store-submission-playbook` skills, `tools/submit-*` + `asc_*` cluster, `docs/store/` (IAP troubleshooting + choreography, screenshot rules, Play dashboard recommendations, Play API key) |
| Secrets (OIDC for owner-only routes, one home per secret, fixed-recipe `tools/secrets.sh`, a scan as hook and CI, the classifier facts, check a workflow's trigger before saying it shipped) | `secrets-without-bookkeeping` skill, `tools/test_no_secrets.py` + `tools/no_secrets_allowlist.txt`, `.githooks/pre-commit`, `secrets-check.yml`, `tools/secrets.sh` + `tools/test_secrets_sh.py`, `docs/templates/worker-github-oidc-template.js`, `docs/templates/operator-workflow-template.yml` (from Ear Drama Decision 085, 2026-11-22) |
| Finance apps and Claude connectors (FinanceKit, integer cents, idempotent imports, read-only MCP on Supabase, money-story UI, brand-collision color search) | `finance-app-foundations` + `money-story-design` + `claude-connector-mcp` skills, `tools/colorsearch/` (from CentMemo, 2026-11-21) |
| Sync (CloudKit query-free pattern, Drive App Data, history-vs-progress) | `per-ecosystem-sync-islands` skill, `docs/runbooks/cloudkit-setup.md`, `docs/runbooks/google-oauth-setup.md`, `docs/research/sync-architecture.md` |
| Shared data plane (SQLite delivery, CORS/Range matrix, additive evolution, forwarding addresses, marker/evidence rules) | `shared-data-plane-contract` + `web-catalog-data-layer` skills, DATA-CONTRACT template, `docs/CI-FLEET.md` §7, Decision 034 |
| Data recovery + git forensics | `docs/runbooks/data-recovery.md` |
| Design research (ten-foot benchmarks, social video specs) | `docs/research/` |
| Icon/branding pipeline | `tools/render-app-icon.py`, `branding/` |
| Algorithmic feeds / discovery ranking (multi-source merge, values pass, seen-dedup + bypass) | `values-based-feed-ranking` skill, Decision 043 |
| Third-party page content (CORS proxy chains, reader-mode extraction, link previews, article-language detection) | `web-content-extraction` skill, cross-ref in `web-platform-patterns` |
| iOS Share Extension (App Group handoff, responder-chain open, rejected-approach table, web Shortcut counterpart) | `ios-share-extension` skill |
| iOS production additions from Bsky Dreams (synchronized-group build gotcha, recycled-cell image loading, NetworkMonitor + SwiftData fallback wiring, UIGestureRecognizer-subclass touch capture, AVKit animation crash, haptics taxonomy) | `ios-production-gotchas` skill (amended), AGENTS.md §Shared design system (haptics), IOS-DESIGN template §4.7–4.8, Decisions 040–042 |
| Provenance-honest market data (signal hierarchy, vanish-inference sold history, match-precision gates, audit-by-pattern, dead-affordance rule) | `provenance-honest-market-data` skill, Decisions 044 + 050 |
| Canonical entity identity (one ID/one asset, single-source composite formula, collision audits, lockstep migration, md5 byte guard) | `canonical-entity-identity` + `image-cdn-discipline` skills, Decision 046 |
| Two-tier image CDN (thumbs/full, helper-per-platform, no images in git, dev-domain-isn't-production, cache sizing) | `image-cdn-discipline` skill |
| Hosted backend split (auth+user-data DB only, static catalog, CDN media, worker fleet, RLS roles, username/handle + banned-words, account deletion, push dispatcher) | `zero-cost-hosted-backend` skill, Decision 047 (reconciles 015) |
| On-device camera recognition (fingerprint-primary/OCR-confirm, silent-wrong principle, evidence aggregation, CLI mirror + pixel parity, capture traps) | `camera-recognition-pipeline` skill, `ios-production-gotchas` §Camera + capture |
| Marketplace-adjacent features (never-touch-money, pure introduction, §1.2 minimum controls, DSA geo-block, risk-acceptance table, ToS clauses) | `marketplace-adjacent-design` skill, `docs/templates/TRADE-DESIGN-template.md`, Decision 049 |
| Third-party dependency revocation (prevention posture + the compliant removal loop, provenance backfill, frozen legacy data) | `third-party-revocation-resilience` skill, Decision 051 |
| Monetizing around IP you don't own (license-then-monetize, the own-engineering line, entitlement architecture, decision gates) | `third-party-ip-monetization` skill |
| Two-agent handoff (single-file channel, directional outboxes, ownership lists, provenance-cited deliveries) | `two-agent-handoff` skill |
| Next-OS additive adoption (dual runtime+compile gates, the SDK-conditional flag, Compat wrapper, beta-Xcode submit trap) | `cloud-appstore-submission` Rule 6 (amended), Decision 048 |
| Many people editing one canvas (merge rules, equal versions, unique layer order, one card as one element, names leaving with an account, the twelve-person suite) | `shared-canvas-editing` skill (from humanshaped.org's board, 2026-11-24) |
| Google Meet™ add-ons (two frames with no shared storage, popup sign-in, activities and rejoining, the 10-minute partitioned cache, fitting a stage, multi-profile testing, Marketplace trademark and scope review) | `google-meet-addon` skill |
| Live learning sessions (show state, guests by link, live questions, breakouts from a pool of links, reruns, replay beside a recording, private feedback, cascade data loss, session and exchange writing) | `live-learning-sessions` skill, `learner-experience-design` Lessons |
| GitHub and Google as free infrastructure (public GitHub App, per-cohort and per-person private repos, issues as notices, Actions timing, drive.file video with a relay, Calendar, consent screen) | `github-and-google-learning-infrastructure` skill, `zero-cost-hosted-backend` §Lessons from a live cohort platform |
| Android release symbols + ML Kit (embed-in-AAB, zip -D, jarsigner; unbundled-vs-bundled) | `android-production-gotchas` §Release engineering, `play-cli-submission` Rule 9 |
| Display vocabulary as a render-layer contract; word-prefix search; image-first sort; two-phase catalog load | `shared-data-plane-contract` §Client consumption rules, DATA-CONTRACT template §5.5, Decision 052 |
| Teaching-surface platform asymmetry (walkthroughs iOS-only; documented rejections elsewhere) | `universal-feature-states` (amended), PARITY.md §3b |
| Autonomous-loop pre-push checklist (import sweeps, stale call sites, artifact sweeps, deprecation signatures) | `docs/AUTONOMOUS-LOOPS.md` §10 |
| Parallel milestone agents on the owner's machine (no unattended simulators, judged by logs not trailing exit codes, fixture tests never pinned to catalog contents; Ear Drama 2026-10-22) | `docs/AUTONOMOUS-LOOPS.md` §8 |
| A web capture that waits for the screen over CDP, a true 375 px viewport, and a dev server that does not drop a page's script burst (Ear Drama 2026-10-23) | `tools/web_run.py`, `tools/devserve.py`, `docs/DEVICE-HARNESSES.md` Web |
| Real-device testing: bench manifest and roles, whole-run leases, leave-as-found teardown, stale-proof and power-aware capture, window-only Mac capture, Roku and web-TV glass tools, verdict doctrine, audit ledgers | `docs/AUTONOMOUS-FLEET-TESTING.md` (method), `docs/DEVICE-HARNESSES.md` (catalog), `tools/bench.py` + runners, `docs/templates/DEVICE-AUDIT-LEDGER-template.md`, `autonomous-fleet-testing` / `device-observation-harness` / `concurrent-agent-device-leases` skills, `docs/maintaining/HARNESS-PORT-2026-09-30.md` |
| Launch doors in every starter (start tab, start item, mute, door seconds; debug-only) | `apple/Core/Store/LaunchDoors.swift`, `android/.../navigation/LaunchDoors.kt`, `windows/AppName.App/LaunchHooks.cs`, `js/app.js`, `tools/app_config.py`, `tools/hook_coverage.py` |
| Product Pulse (collector, charts, look rules, reader honesty, privacy counting, store traps) | `docs/PRODUCT-PULSE.md`, `pulse/`, `tools/pulse_*`, `product-pulse-dashboard` + `store-metrics-pipelines` skills, `docs/maintaining/PULSE-PORT-2026-09-30.md` |
| Platform floors by hardware reach, held by CI tests; capability tiers | `docs/path/03-going-native.md`, `multiplatform-expansion-method` Step 3b, `tools/test_ios_floor.py` / `test_tvos_floor.py`, Decision 004 amendment, PARITY "Oldest hardware served" |
| Apple ship from the CLI across three platforms; Play notes cap and retries | `tools/asc_release.py`, `appstore-build.yml`, `appstore-submit.yml`, `docs/CLOUD-SUBMISSION.md`, `docs/APPLE-SUBMISSION-CLI.md`, `play-cli-submission` |
| One version number everywhere | `AppVersion.xcconfig`, `tools/test_version_contract.py`, `tools/stamp_msix_version.py` |
| Workflow auditor that never fails, gate checker | `tools/audit_workflow_health.py`, `tools/report_workflow_health.py`, `tools/check_workflow_gates.py`, `docs/CI-FLEET.md` §6 and §10 |
| Parity practice (mechanical guards, port ledgers, maintenance protocol, doc-layer parity) | `cross-platform-parity-discipline`, `PARITY.md`, `docs/templates/PORT-PARITY-LEDGER-template.md`, `FEATURE-DESIGN-template.md` |
| Data contract as a test; projection ladder; field tiers; named filters | `shared-data-plane-contract`, `docs/templates/DATA-CONTRACT-template.md` |
| State in the link; the web bridges the sync islands; $0 watch party; one free Worker of adapters | `DEEP_LINKS.md`, `per-ecosystem-sync-islands`, `cross-platform-multiplayer`, `zero-cost-hosted-backend`, `pulse/worker-example/` |
| Engineering disciplines and loop working style | `docs/ENGINEERING-PROCESS.md`, `docs/AUTONOMOUS-LOOPS.md` |
| iPad regular-width rules | `docs/templates/IPAD-DESIGN-template.md` |
| Evidence-gated curation of a catalog you did not author (a claim a reader can open, uploader's word is not evidence, restore by evidence, never recommended always findable, computed date lines, provenance and accuracy, cleared matches scrub, versions never the default, per-work judgment, the reconcile trap) | `evidence-gated-catalog-curation` skill (AW 027, 124, 137, 140, 149-152, 156-159, 163, 168) |
| Turning Wikipedia into checked facts and questions (the six API endpoints, User-Agent and rate limits, full-body extracts, depth-counting infobox scanner as oracle, protect-then-split segmentation, title as anaphora anchor, distractors by answer type, the reject funnel, count-based difficulty; Tidbits Trivia, 2026) | `wikipedia-fact-extraction` skill |
| Reading archive.org (scrape vs search, throttled is not empty, main-host connection limit, honest UA, upload dates, many-works items, private files, derivatives, storage nodes, CORS) | `internet-archive-source` skill |
| Many works in one source item (`<item>@<token>` ids, stored `sourceID`, placement by evidence) and merged ids that keep their public URL | `canonical-entity-identity` (AW 166-168, Search Console fix) |
| On-device capture and live broadcast (own the protocol, prove it locally, capture clocks and per-voice sync, link adaptation, the host in the show) | `live-capture-and-broadcast` skill (AW 127, 129, 132, 138, 160, 161) |
| Vertical social video posted by a pipeline (safe areas, caption order per platform, cadence, metrics) | `social-video-teaser-craft` skill (vendored from the global skill) |
| Cutting a short video by hand (script per batch, safe bands, clean cuts in measured pauses, whole-frame PCM joins, shot-boundary hygiene, centered dissolves, silent montage vs. kept dialogue, captions re-heard, one premise and fixed roles, Live Photos and Photos export, the check sheet; Yes on 4A, 2026-12-01) | `short-video-editing` skill, `tools/reel_kit.py` + `tools/test_reel_kit.py`, `tools/photos_export.applescript` |
| Making a reviewer's demo video (checklist and storyboard first, fresh grants so every scope shows, one take per part, window-only capture, pop-ups over their page, the agent overlay removed with delogo, one continuous range and one fixed crop per scene joined by crossfades, constant frame rate first, reading-hold pacing by holding, a frame-difference gate; a Google OAuth video that took five versions, humanshaped-site, 2026-12-03, and the owner's December 4 corrections) | `review-demo-video` skill, `tools/window_record.swift`, `tools/popshots.sh`, `tools/build_video.py`, `tools/gate.py`, `STORYBOARD-template.md` |
| Social posts a person posts by hand (one generated posting document, native over links, lines that ask rather than describe, nostalgia that carries the ask, claims checked at the source, naming in full on first mention, speech vs. identity marks, organic vs. paid disclaimer, graphics from one HTML master; Yes on 4A) | `social-post-craft` skill, `tools/render_social_cards.py`, `branding/social/example-card.html` |
| Publishing pictures of people (rule first, children by present age, Vision scan as a pointer, blurred over raw, allowlist build, metadata verified by parsing, a scanner that lies, permission to post vs. republish; Yes on 4A) | `media-privacy-review` skill, `tools/media_scan.swift` |
| Share buttons that open a network and copy the words (real links, a same-gesture synchronous copy, a visible fallback, length fit before the click; Yes on 4A Decision 061) | `web-platform-patterns` "Share buttons" |
| Samsung 2022 floor (Chromium 85), the exit question, Tizen player traps, retail-set inspection | `js/compat.js`, `tools/test_tv_compat.py`, `tv.js` `askToExit`, `tools/tv_inspect.mjs` + `tv_press.mjs` + `tv_walk.mjs`, `docs/store/tizen-submission.md` §2b, `docs/DEVICE-HARNESSES.md` "Retail Tizen" (AW 162) |
| iPhone Duo, App Store creative assets, Asset Library API, public-Xcode rule | `ios-production-gotchas`, `store-submission-playbook`, `tools/asc_asset_library.py` + `asc_stage_assets.py` |
| Push races, durable failure memory, ingest gated before publish, fair queues | `docs/CI-FLEET.md` §2-3, `ci-fleet-engineering`, `pulse.yml` and `play-release.yml` retry loops |
| Standing rules on words and AI in the product | `learning-orientation-design`, `mobile-first-density-design`, `AGENTS.md` Standing instructions |
| Permission before building on IP you don't own; scope and platforms grow with people and permission (BOBA shutdown, 2026-11-21) | `third-party-ip-monetization` Part 0, `multiplatform-expansion-method` Step 0, `docs/path/00-why-we-build.md` "Ask whose it is", Decision 054 |
| Ending an app well (day-one readiness, inventory, Day 0 order, store unpublish and delete traps, revocation before key deletion, delete by prefix, R2 lifecycle emptying, deletion URL kept live, code-only license, post mortem) | `app-sunset-playbook` skill, `docs/path/06-keeping-it-running.md` "When it ends", Decision 055 |
| App Review on every device class, Guideline 4.1 is permission not wording, ASC Version string is free text, real screenshots never mockups, Play icon without alpha | `store-submission-playbook` |
| Bulk automation under a personal account (rate limit, then deactivation) | `third-party-revocation-resilience` "Your own account is a dependency too" |
| Worker-to-Worker service bindings, project prefixes on shared accounts, driving the hosted database from an agent | `zero-cost-hosted-backend` |
| One free account is one budget: alarm floors, write throttles, storage-tolerant rooms, client backoff, one beacon per visit, broadcast fan-out, idle-project pausing (Ear Drama alarm loop broke the Human Shaped rooms, 2026-11-23) | `zero-cost-hosted-backend` "One account is one budget" |

| An add-on with no account: the call's room as the backend, the host's Drive for anything kept, clicks for Google's window, answers that need a way out, breakouts by pasted Meet links with names kept at dealing, framing checked on offer, a terminal crowd; a drawing relayed by a room, pointers never kept, malformed layer keys (humanshaped.org builder loop, 2026-11-28) | `google-meet-addon` "An add-on that needs no account", `shared-canvas-editing` "With no database" and merge rule 8 |
| Phones in a Meet add-on session: Meet's phone apps run no web add-on, so the call's room gets a page holding the stage and the panel together, the stage scaled down whole on a phone, one device secret for both, a way in by code or a code to scan (humanshaped.org, 2026-11-28) | `google-meet-addon` "Phones: the call's room on its own page" |
| Several sessions in one Meet call: one activity at a time, so the stage switches pages in place, keeping Meet's own query parameters (meet_sdk, frame type, control channel), and never asks for a second activity (humanshaped.org, 2026-11-30) | `google-meet-addon` "One activity, many sessions" |
| Zoom apps and the video-call family (the Apps SDK, a Worker that adds four headers, the Marketplace allow list and its Production refusal of public CDNs, self-hosted libraries as free static assets, Guest Mode, native breakouts, what the embedded browser refuses, Request to Share and its evidence, EU trader fields, listing sizes, the weekly watch; humanshaped.org, 2026-12-10 to 12-12) | `zoom-apps` skill, `docs/platforms/zoom.md`, `docs/store/ZOOM-MARKETPLACE.md`, `zero-cost-hosted-backend` (Workers Free, weekly watch), `ci-fleet-engineering` (schedule on the default branch only), Decision 056 |
| Meet add-on shipping lessons (ACR Helper, 2026-11-23 to 12-02: `drive.file` plus Picker, One Tap trade-off, the shared account hint, reviewer paths and TEST copies, branding on a custom domain, a listing locked during review, domain-bound test installs; humanshaped.org, Dec 8 verification) | `google-meet-addon` "Scopes, sign-in, and verification", `docs/platforms/google-meet.md`, `docs/store/GOOGLE-MEET-MARKETPLACE.md`, `store-submission-playbook` |
| Real-meeting test harness (a Zoom meeting on Mac, Windows, and iPad; menus close when a screenshot hides other apps; the first click is swallowed; `end` that says when it did not end; Meet frame diagnostics; the latest `hsd`, `winwin`, `mac-ax` versions) | `tools/zoom-test/`, `tools/meet-addon-diag.sh`, `docs/DEVICE-HARNESSES.md` "Versions" and "Video-call apps", `docs/AUTONOMOUS-FLEET-TESTING.md` section 15 |
| Presenting in a physical room (projector, phones joined by QR and a four-character code, a leader device paired by a one-time token, the attendee screen showing only the current moment, room-only moves, touch rules and real-device tests, a Durable Object per room at $0, the reaction pulse, photo to the board, the projector reading pass, the slim broadcast and 150-phone load test, the asset stamp guard, `hsd drag`; humanshaped.org, 2026-12-12; then the run of show and the full-session rehearsal, Durable Object hibernation, quiz mode and nicknames, the leader's first run and recap, the 300-phone load test, the Live presentation icon row with official-or-generic brand marks, 2026-12-13; the leader controls as a path with Show the code, 2026-12-13) | `in-room-presenting` skill, `docs/platforms/in-room.md`, `mobile-first-density-design/touch-first.md`, `zero-cost-hosted-backend`, Decisions 057, 058, 059, and 060 |
| Platform wording guards and mechanical store rules (whole-sentence swaps, never the word; every form posts; a relay that echoes; a shared working tree uses explicit `git add`) | `cross-platform-parity-discipline`, `cross-platform-multiplayer`, `autonomous-loop-cadence`, `media-privacy-review` section 7 |
| Deploying Workers without a login that runs out: one Workers-scoped Cloudflare API token in the Keychain (cloudflare:CLOUDFLARE_API_TOKEN), handed to wrangler by tools/cf.sh in every repository on the account (humanshaped.org, 2026-11-30) | `tools/cf.sh`, `secrets-without-bookkeeping` one-time steps |
| SharePlay in production and OAuth from an installed app (moved out of the vendored `shareplay-activities` and `authentication`, where they never reached the plugins, 2026-12-07) | `shareplay-production-lessons` + `installed-app-oauth` skills |
| An agent-drafted email through the Gmail connector (wrapped links restored and proved by read-back, send-as address, real HTML formatting; from a user-level skill, 2026-11-23) | `connector-drafted-email-links` skill |
| A multi-clip AVFoundation editing engine (preview equals export, rebuild and swap, grade and overlay as two passes, caption-validated word timing; from Archive Watch's Creation Studio skill) | `macos-platform-patterns` Rule 11 |
| Archive Watch's originals of the submission and Android TV skills, compared line by line (2026-12-17): the template's versions already held every rule except three small ones, now in `cloud-appstore-submission`: Xcode Cloud as the second way off a beta box, the point that a GA Xcode alone does not clear ITMS-90301, and that an individual API key answers 401 | `cloud-appstore-submission` |
| Other people's skills kept current: a record of source, license, and matched commit, a weekly watch, one reviewed pull request per source; a source whose license is not permissive is installed from its author, never copied (fleet plan decisions 6 and 8, 2026-12-17; Decisions 061 and 062) | `.claude/skills/OUTSIDE-SKILLS.json`, `tools/outside_skills.py`, `docs/maintaining/OUTSIDE-SKILLS.md` |

## Deliberate exclusions (do not "rediscover" these)

- **Archive Watch's Watch Together Studio and Creation Studio engines**
  (live broadcast, camera compositing, clip editing): app-specific. The
  generic halves (own a small documented protocol, prove it against a
  local server with a wrong-key control) are noted in
  `docs/ENGINEERING-PROCESS.md`.
- **Archive Watch's rights-audit specifics and its catalog, subtitle and
  poster pipelines** (about forty workflows): inseparable from
  archive.org. The patterns are in `docs/CI-FLEET.md` and the data-plane
  skill.
- **A social posting pipeline**: not ported. The `social-video-teaser-craft`
  skill was vendored on 2026-10-22; the pipeline itself (AW's
  `docs/SOCIAL-PROGRAM.md`, Decision 120) stays with Archive Watch.
- **Archive Watch's catalog pipeline** (~150 tools: discovery, enrichment,
  rights audit, TV spines, covers, subtitles sourcing): inseparable from
  that app's data model. Its archive.org habits and curation rules are now
  skills (`internet-archive-source`, `evidence-gated-catalog-curation`); an
  app on the same source copies tools from Archive Watch by name. The PATTERNS it proved are here
  (CI-FLEET, marker rules, additive merges); the tools are not. Worked
  examples: Archive-Watch `tools/` + `docs/decisions/`.
- **`macos-creation-studio-engine` skill**: a Mac video-editor engine for
  one app. Its two reusable AVFoundation truths (one-model-to-composition;
  the two-pass grade→overlay rule) are noted in the MACOS-DESIGN template
  lineage; build the rest per app from `docs/research/`
  video-clipping material in Archive Watch if ever needed.
- **Tidbits' game/corpus/multiplayer internals**: the generic halves
  already live in `cross-platform-multiplayer` / `-determinism` /
  `content-corpus-derivation` (Quint era).
- **App-specific binding design docs** (tvOS-DESIGN etc. of each app):
  the template ships SEEDS in `docs/templates/`; the filled-in docs stay
  with their apps.
- **Duplicate framework skills.** On 2026-09-30, twelve legacy copies that
  matched their newer twins were deleted. `ios-security` and
  `metrickit-diagnostics` remain because their content differs (see
  `.claude/skills/README.md`).
- **BOBA's uncommitted skill dump + stray store artifacts**: superseded
  as artifacts. (The 2026-08-24 claim that BOBA's committed lessons were
  "already folded in" was wrong, and was corrected by the 2026-08-26 re-audit
  above. What remains deliberately excluded: BOBA's card-catalog
  pipeline itself, the Radish-specific tooling, the practice-battle
  engine, and its filled-in binding design docs, which are app-specific; their
  generic halves now live in the skills listed above.)

- **Yes on 4A's campaign specifics.** That repository is itself the
  template for the next election (`docs/RUN-IT-AGAIN.md` there), so the
  election machinery stays with it: the campaign brief and its facts data
  plane with estimate labels (its Decision 054; the general form is this
  template's Decision 034), Colorado compliance research and the
  attribution architecture (its Decision 055), the election-night results
  watcher for the county's Clarity feed (`tools/campaign/election_watch.py`
  and `ELECTION-NIGHT.md`), its narrow-scope and naming rules (59 and 62;
  the generic halves are in `social-post-craft`), and the toolkit site.
  Also left behind: the private per-batch Reel scripts and their sources
  (the patterns are in `reel_kit.py` and the skill), the finished posts
  and media (its `campaign-archive` branch), the catalog of 88
  archive.org voting clips (`docs/campaign/VIDEO-SOURCES.md` there), the
  strategy and audience notes, and anything about the people in its
  photos.

- **2026-12-17**, the fleet repository (HumanShapedFleet): one page and a
  set of tools that keep six apps, the template, and the skills plugin
  current, built and run in one day across nineteen loop ticks. It became
  `docs/FLEET.md` and the `app-fleet-stewardship` skill, with Decision 066,
  and fixed `docs/platforms/apple.md`, whose plugin name read as a missing
  skill to the agent-files test in an app that takes skills from plugins.
  Left behind on purpose: the fleet's own code, data, and manifest, which
  live in that repository; the owner's promotion and public-surface
  strategies with his answers; and every per-app finding (addresses, store
  answers, and privacy wording), which went to each app as its own pull
  request. Not yet observed when this was written: the weekly reviewer's sync
  steps in a cloud session, the digest on its schedule, and a check that keeps
  personal addresses off the public page.

- **2026-12-24**, humanshaped.org's practice balance (`/practice/weigh/` on
  the `site` branch): a learner weighs one feature's reasons by hand. It
  became the `tactile-web-interfaces` skill. Left behind on purpose: the page
  itself and its words. Not yet observed when this was written: an old
  laptop, a real phone, and the panel in a real call.

## The upstreaming rule

When a session in any app repo produces a template-worthy lesson: (1) fix
it in the app, (2) upstream the GENERIC form here in the same working
session (a doc section, a skill trigger, a tool, or a seed Decision), and
(3) add or update the row above. Lessons trapped in app-local docs are the
drift this file exists to catch: Tidbits wrote 20 docs and zero skills in
its biggest month, and that gap took an audit to find.
