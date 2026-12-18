# The template's own session log

These entries record work on the template itself, not on an app made from
it. They used to sit in `SCRATCHPAD.md`, where a new copy's agent would read
them as its own project's history, so they moved here on November 12, 2026.
Newer template work is recorded in commit messages and `docs/PROVENANCE.md`.

**2026-08-24: Windows scaffold + Tidbits lessons ported.** Found: sixth-gen
template with docs/windows/ present but no `windows/` source scaffold, a
WINDOWS-STORE-SUBMISSION.md that was an unadapted Tidbits copy (real Store
IDs), a playbook describing a pre-ship layout, and no vendored Windows skill.
Done: committed the `windows/` scaffold (AppName.Core / .App / .HeadlessTests /
.Windows: the as-shipped Tidbits architecture with every version gotcha
pre-solved; builds clean, 11 headless tests pass, shell PNGs verified light +
dark at 1180×760 and the 900×680 floor, versions stamped from
AppVersion.xcconfig); generalized WINDOWS-STORE-SUBMISSION.md (placeholders +
§0 checklist, all 12 gotchas + IAP §7 kept); rewrote WINDOWS-PLAYBOOK.md to the
as-built flat layout (.NET 10, TFM-isolation, DPAPI, narrow-width shell
renders, network-race flag); added the `windows-production-gotchas` skill;
added a `## Windows app` CLAUDE.md section + Windows columns in both design
tables; appended DECISIONS 035–039 (anonymous-account deletion, query-not-load,
generator merge guards, randomness-outside-selection, per-store billing
shapes); README tree/step-12 + CONTRIBUTING now name the scaffold. Left: green;
Store assets (7 PNGs) intentionally not generated (per-app branding);
first-Windows-run baselines armed via `-f update_baselines=true` as documented.

**2026-08-24 (second pass): parity + store-approval hardening.** Found: the
scaffold wave left three lesson families unported: multi-store IAP release
choreography, Play pre-launch/publish traps, and the parity-audit method
lessons. Done: new `docs/store/IAP-RELEASE-CHOREOGRAPHY.md` (financial
paperwork as owner-only critical path, one-review-submission-per-IAP-product /
ship serially, the Ready-to-Submit trap, per-platform License Agreement,
empty-success vs thrown-error, per-store query shapes, real-provisioning-only
purchase verification, the launch-order checklist); store-submission-playbook
gained the IAP section + the internal-track-has-no-pre-launch-report /
Test-Lab-yourself / refused-to-auto-submit / all-or-nothing-submit bullets;
play-cli-submission gained Rules 7–8 (Console stalls, testlab-android.sh);
cross-platform-parity-discipline gained the degenerate-outcome audit pass
(tie/zero/empty/cold-quit), the both-directions stale-⏳ check (false docs vs
false cells), and the failure-class organization for whole-platform-port
audits; tvos-platform-patterns gained the SignInWithAppleButton-in-Form
swallowed-click gotcha; CLAUDE.md table + README tree point at the new doc.
Left: green.

**2026-12-17: the fleet system comes upstream.** Found: the fleet repository
built and running (manifest, collector, action page, merge policy, weekly
reviewer, sync, rollouts, digest), with its lessons only in that repository,
and an app's `tools/test_agent_files.py` failing on `all-ios-skills` in
`docs/platforms/apple.md` (a plugin name the test read as a skill). Done:
`docs/FLEET.md`, the `app-fleet-stewardship` skill, its catalog row and one
AGENTS.md row (wording tightened to stay under 24,000 bytes, recorded in
`docs/maintaining/AGENTS-MD-MAP.md`), `docs/FLEET.md` classified in
`tools/template_sync.json`, Decision 066, a provenance row, and the apple.md
line rewritten so the plugin is named with its marketplace. Left: the skill
needs its line in the plugin repository's `groups.json` (app-method); the
fleet's unobserved items are listed in the provenance row.
