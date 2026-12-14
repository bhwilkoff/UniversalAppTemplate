# D3: DAST results (OWASP ZAP baseline), December 14, 2026

Draft for Ben's read. Nothing filed. Report files, kept private on this
computer: `~/.humanshaped/zoom-rts/dast/zap-baseline-2026-12-14.html` and
`.json`, with the automation plan `plan.yaml` beside them.

## What was run

ZAP (desktop build, automation framework) in baseline mode: spider the Zoom
Worker's `/zoom/` (3 minutes) and `/room/` (2 minutes), then passive scan
rules only. No active attack traffic. Target:
`https://humanshaped-zoom.benwilkoff.workers.dev/`, our own host. The spider
found 72 and 487 URLs. 14 alert types came back, none High.

## Findings and what each one is

| Risk | Alert | Our reading |
|---|---|---|
| Medium | CSP: Wildcard Directive; Failure to Define Directive with No Fallback | The policy names a few `*.youtube.com`-style hosts the player needs (measured). Worth a second look before filing, see "To decide". |
| Medium | CSP: script-src and style-src `unsafe-inline` | Known: the panel's pages carry inline scripts and styles. Replacing them with nonces is a build change, not a quick fix. |
| Medium | Cross-Domain Misconfiguration (`Access-Control-Allow-Origin: *`) | Public static pages and scripts only; no cookie or credential travels with them. |
| Medium | Missing Anti-clickjacking Header | The Zoom client frames the app on purpose. Zoom's four required headers (HSTS, nosniff, CSP, Referrer-Policy) are present. |
| Medium | Sub Resource Integrity Attribute Missing | Scripts from our own hosts and Zoom's SDK; the SDK's address is Zoom's to change. |
| Medium (Low) | Absence of Anti-CSRF Tokens | No state-changing form posts on these pages; the app talks to its services with bearer tokens. |
| Low | Strict-Transport-Security Header Not Set | Not reproduced: a direct GET of `/account/`, `/plan/`, and `/room/` returns `strict-transport-security: max-age=31536000; includeSubDomains` every time. Treat as a cached-response artifact; re-run once to confirm before filing. |
| Low | Cross-Domain JavaScript Source File Inclusion | Zoom's SDK and the page typeface; both on the allow list. |
| Info | Suspicious comments (235), modern web app, cache-control, retrieved from cache | No action. |

## To decide before filing

1. The Zoom host's CSP still names `cdn.jsdelivr.net` and `unpkg.com` in
   `script-src`, `style-src`, and `font-src` (`tools/zoom-host/worker.js`),
   although the Worker rewrites those addresses to copies it serves itself and
   the Production allow list no longer carries them. A reviewer reading the
   header will see two public CDNs Zoom flags. Removing them is a small change
   to the Zoom host, and it needs one real-meeting check that nothing loads from
   them. December 14, 2026: removed in git (with cdnjs), with a test that the
   policy names none of the three; after rewriting, no page the Zoom app opens
   names them. Live once the Zoom Worker is deployed; the real-meeting check
   is to open the app once and press Start a session.
2. Re-run this scan once after any change to the headers, and attach the new
   report instead of this one.
