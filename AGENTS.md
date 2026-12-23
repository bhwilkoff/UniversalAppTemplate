# humanshaped.org: Agent Project Context

Read `docs/AGENT-RULES.md` before you change anything: the method every app shares, edited only in the template. This file is what is true of this site alone.

The website of humanshaped.org: free cohorts on building human-shaped
software, and the hub around them. `VISION.md` is Ben's own statement of what
it is for, and it outranks everything here.

- **This is the `site` branch** of bhwilkoff/UniversalAppTemplate. Never
  merge `site` into `main` or `main` into `site`. Method and tooling go to
  the template; community and cohort go here.
- **Pushing `site` deploys it.** GitHub Pages, no build step. Keep `CNAME`.
- **`DESIGN-KIT.md` and `PAGES.md` are binding.** Read them before a page,
  section, or form.
- **Every word** follows `../UniversalAppTemplate/docs/maintaining/WRITING.md`.
- **After editing any file a page loads:** `node tools/stamp-assets.mjs`.
- **Before a database migration:** `supabase/tests/test_policies.py`.
- **No names, emails, or keys in this repository;** it is public. Keys live
  in `~/.humanshaped/` (`sh tools/doctor.sh`).
- **Tests:** `node --test tools/test/*.mjs`, and
  `node tools/responsive/check.mjs` for layout.

`docs/AGENT-NOTES.md` holds the rest, and it binds as if written here. Read
"How it is built" before any page, and the matching part of "The hub app"
before sign-in, cohorts, sessions, exchanges, or credentials.

`LOOP-PLAN.md`: the backlog, what is verified, and what waits on Ben.
`DECISIONS.md`: why.
