# Shipping a Meet add-on: the Google Workspace Marketplace

Read with `google-meet-addon` and `store-submission-playbook`. Facts are from
two shipped add-ons: a live-session platform (approved October 29, 2026) and
ACR Helper (a no-server add-on; four rejections, November 23 to 27, 2026, then
approval). Each rule names its source.

## What the listing needs

- A **public** listing: a private add-on reaches only accounts in your own
  organization, and students on their own addresses need the public one.
  Visibility cannot be changed after you save it.
- Consent screen **External** and **In production**, brand-verified: a home
  page on a verified domain that describes the app and links the privacy
  policy, and the same privacy link on the consent screen.
- A name 50 characters or fewer that matches the consent screen, differing
  short and long descriptions, working links, icons square and in color.
- Meet add-ons: works with third-party cookies off, no horizontal scroll
  inside the frame, an identifiable logo and a dark-mode logo in the
  deployment JSON.

## The rules, each from a rejection or a measurement

1. **Ask for `drive.file` plus a one-time Picker, never `spreadsheets` or
   another restricted scope, when the app works on one file the person
   chooses.** Google refused `spreadsheets` under its minimum-scope rule on
   November 23 and named drive.file with the Picker as the fix. `drive.file`
   is non-sensitive: no verification video, no yearly review. Source: ACR
   Helper Decision 014.
2. **drive.file facts:** a token gets 404 on a shared file before the pick and
   200 after; an unpicked and an unshared file both read 404, so say "Choose
   the file" on the first 404 and "not shared" only after a pick; request
   tokens with `include_granted_scopes: false`; the Picker lists only files
   shared with the person, so sharing remains the access list; retry the check
   about 15 seconds after a pick.
3. **The Picker was blank in Meet's frame because of the panel's CSP.** The
   Picker needs `style-src 'unsafe-inline'`, and `setOrigin` for Meet's nested
   frame.
4. **Sign-in: one visible button.** One Tap added Google's "Confirm you want
   to sign in" window for a new person; it is recommended, not required, so
   ship without it and be ready to call `oneTap()` if a reviewer insists. No
   server keeps a refresh token; the access token lives in panel memory.
5. **Never keep the account hint in `localStorage` in a Meet panel.** Every
   Meet tab in a Chrome profile shares it, so a second signed-in account
   reused the first account's token, and review failed ("Spreadsheet is not
   accessible"). Use per-tab `sessionStorage`, show "Signed in as", and offer
   "Use another account".
6. **Reviewers want "permission adjustment during the collaborative
   session":** a participant who cannot open the shared file can ask, and
   someone who may share can grant, inside the session. Enable the Drive API in
   the Cloud project or Share fails.
7. **Give the reviewer a TEST copy of any real file,** owned by an account you
   control (a consumer account, not a Workspace one), shared with the review
   accounts, and route accounts outside your organization to it. Never share
   the real file to make a test pass.
8. **A rejection is a bug report with a recording.** Read the reviewer's own
   screenshots for the account and state. Reply in Google's thread with exact
   steps and a preconfigured account, drafted for the owner to send, never sent
   by an agent.
9. **A listing in review cannot be edited** ("The draft is in review and can't
   be edited"). Set the final URLs and plan the screenshots before the first
   submit; editing means cancelling the review.
10. **Branding rejects a `*.github.io` home page** even when you own the
    project's verified domain. Serve the add-on, home, privacy, terms, and
    support pages from a custom domain you own, verified as a Search Console
    **Domain** property (a TXT record at the DNS host; never delete it). A new
    URL then goes in the deployment JSON, the OAuth client origins, Branding,
    and the listing together.
11. **Verification "not required" is reached by removing sensitive scopes.**
    Keep the console's Data Access, the listing's scopes, and the app's config
    identical.
12. **Test installs are per account and domain-bound.** An HTTP deployment's
    Install reaches only the developer's own account until the listing is
    public; another domain fails with "Add-ons owned by users outside of your
    organization may not be installed". Add testers as draft testers, and never
    delete the deployment the listing's App Configuration uses.
13. **Google tells no one who installed.** Claim "installed" only from your own
    record of the panel opening in a call.
14. **A verified sensitive scope is permanent leverage and a freeze:** any new
    sensitive scope or consent-screen change needs a new review. Keep the
    reviewer routes and the demo-video process for the next one.
15. **A listing is a promise.** Change it before the add-on starts collecting
    anything new. Keep a client's name and logo out of public source and the
    listing.

## Review video and screenshots

Follow `review-demo-video`: a storyboard first, every scope expanded on the
consent screen, a frame-by-frame check, no agent overlay, uploaded Unlisted and
read back signed out; re-record for every version that changes the sign-in
path. Screenshots show real teaching content, never test text, never another
platform's name; capture with a window-only harness at the store's size, keep
the harness in the repo (`docs/store/STORE-SCREENSHOTS.md`), and read every
frame.
