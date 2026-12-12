# Human Shaped security policy

Draft for Zoom's security artifact A2, December 11, 2026. Not yet reviewed by
Ben. Offered by Learning is Change, Inc. Anything marked "Ben to confirm" is a
fact the repository does not show, and each is listed in
`research/zoom/SUBMISSION-OPEN-QUESTIONS.md`.

## Who is responsible

Ben Wilkoff, who makes Human Shaped, is responsible for its security. Reports
go to meet@humanshaped.org.

## What we keep

Human Shaped keeps as little as it can. People's work stays in their own GitHub
and Google accounts and is read live. Cohort data is kept only while a person
is in the cohort or has an account, and is deleted when they leave or delete
the account. A meeting with no account runs as an open room, which is erased
when its host ends it or a day after anything in it last changed. The Zoom app
asks Zoom for no access to a Zoom account and holds no Zoom token. The privacy
page at https://humanshaped.org/privacy/ lists each item, who can see it, and
when it goes away.

## How the system is built

The site is static pages on GitHub Pages. Live sessions run on Cloudflare
Workers: the Zoom host Worker, the rooms Worker (one Durable Object per room),
the session relay, and a few small Workers for video and model lists. Accounts,
cohorts, and session records are in Supabase (Postgres), with Edge Functions
for the few actions that need a secret.

## Access control

- Who can read or change each row is decided by Postgres row-level security,
  because the site talks to the database from the browser. A policy suite
  (`supabase/tests/test_policies.py`) runs every migration against a throwaway
  Postgres and acts as different people, with more than 1,500 allow and refuse
  checks. A rule is not counted as tested until the suite has been seen to
  fail when the rule is deliberately opened.
- Administrative rights are four named rights, changed through one function
  that logs each change. No one can remove their own admin right, the hub always
  keeps one admin, and AI agents cannot call it.
- A person's own AI agent, if they connect one, can only read, and sees only
  what that person can see.
- Administrator access to GitHub, Cloudflare, Supabase, Google Cloud, and Zoom
  uses passkeys, which are phishing-resistant and replace both a password and a second factor. Ben is the only administrator of any of them.

## Secrets

Secrets never go in the repository, and never sit in cleartext on disk.
Operator keys and the Cloudflare deploy token live in the macOS login Keychain
and move to tools only through pipes, never echoed, on a command line, or in a
file. The Cloudflare token is scoped to what deployment needs. GitHub secret
scanning and push protection are on. A key or token that is ever exposed is
revoked, and the review is written down. Keys are rotated after any exposure.
Keys and tokens are also reviewed once a year, and rotated on any change of who holds a role.

## Encryption

Every page and service is served over HTTPS. Measured against the Zoom host
Worker, TLS 1.2 and 1.3 both negotiate, and the pages Zoom loads send
Strict-Transport-Security with a one-year max-age. Data at rest is encrypted by
the services that hold it: Supabase encrypts its database, backups, and storage
(https://supabase.com/security), and Cloudflare encrypts Durable Object storage
(https://developers.cloudflare.com/durable-objects/reference/data-security/).

## Web security controls

The pages Zoom loads are served with Strict-Transport-Security,
X-Content-Type-Options: nosniff, Referrer-Policy: strict-origin-when-cross-origin,
and a Content-Security-Policy set in `tools/zoom-host/worker.js`. Scripts load
only from this site, Zoom's SDK host, Google's sign-in hosts, and a short list
of pinned CDN hosts. A learner's own app or a model runs in its own sandboxed
frame, apart from the stage's storage. The CSP still allows inline scripts and
styles and any HTTPS image, frame, and connection source, because the board,
the stage, and learners' apps need them; tightening it is planned work, not a
finished control.

## Abuse limits

The session relay closes a connection that sends more than 100 messages in 10
seconds. A page reaches the shared stage only after a frame check, and the
rooms Worker keeps a block list for repositories that must stay off the stage.

## Third parties

GitHub, Google, Supabase, Cloudflare, and Zoom receive only what the privacy
page describes, under their own security terms. A third-party dependency is
added only when the code needs it, and each new Google permission needs a new
Google review.

## Consent

Nothing records a session unless its leader starts the recording after saying
so aloud and in the chat, and everyone sees that it is recording. A breakout
room can decline. No voiceprint is kept.

## Logging

Supabase and GitHub keep operational logs that we can read when investigating
an incident, and role changes are logged in the database. Our Cloudflare
Workers are not configured to store request logs; Cloudflare shows them only
while someone is watching live, and we keep none.

## Review of this policy

This policy is reviewed whenever a service is added or the privacy page
changes, and at least once a year. Changes are visible in the site's public
history on GitHub.
