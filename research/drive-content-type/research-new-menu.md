# Why "Human Shaped" is missing from Drive's New > More and Open with

Research date: 2026-12-02. Project: human-shaped (number 1086485459450). Nothing was changed in any console or repository.

Labels used: **[DOC]** = stated in a Google primary source; **[REPORT]** = a developer report (forum, SO, blog); **[INFERENCE]** = my reasoning, not stated anywhere.

---

## 1. What makes an app appear under New > More and Open with

### Doc-confirmed

- **[DOC] Drive UI integration plus the drive.install scope.** "To display your app in Google Drive when a user creates or opens a file, you must first set up a Drive user interface (UI) integration." And: "To allow apps to appear as an option in the "Open with" or the "New" menu, request the https://www.googleapis.com/auth/drive.install scope to integrate with the Drive UI." — https://developers.google.com/workspace/drive/api/guides/enable-sdk
- **[DOC] New needs "Creating files".** "To use Drive UI's "New" button and have users create a file with your app, check the Creating files box. The New URL and optional Document name fields appear." — same page.
- **[DOC] drive.install is non-sensitive.** The scope table lists `drive.install` under "Non-sensitive scopes" with the description "Allow apps to appear as an option in the "Open with" or the "New" menu." — https://developers.google.com/workspace/drive/api/guides/api-specific-auth
- **[DOC] Granting the scope is itself the install, and the implicit (token) flow is enough.** This is from Google's 2012 announcement of the scope. Its sample uses `gapi.auth.authorize({... scope: 'https://www.googleapis.com/auth/drive.install', immediate: false})`, a browser token (implicit) flow like today's GIS token client. It says: "this new OAuth 2.0 scope lets users install an app by approving an access request" … "When the user approves these scopes, the app is installed for the user. Then, once it is installed this way, the app appears in the user's Open with options as well as the Create > more contextual menu for files of registered MIME types." And: "there is no need to install via the Chrome Web Store in order to get UI integration". — https://gsuite-developers.googleblog.com/2012/09/announcing-google-drive-installation.html (Google staff answer citing it: https://stackoverflow.com/a/22185224)
- **[DOC] The Marketplace is the other install route.** "If you publish your Drive app to the Google Workspace Marketplace, users and domain administrators can search for and install the app directly from the Google Workspace Marketplace." — enable-sdk page. "individual users can find and install Drive apps in Google Workspace Marketplace or by selecting New > Connect more apps in the Drive UI." — https://developers.google.com/workspace/drive/api/guides/publish (text as cached).
- **[DOC] The 2019 move from the Chrome Web Store.** "Drive apps and Editor Add-ons must have a G Suite Marketplace listing prior to September 9, 2019" and, for listings that were not migrated, "if they uninstall Editors add-ons or Drive apps, they won't be able to reinstall them." — https://workspaceupdates.googleblog.com/2019/08/apps-addons-gsm-migration.html. That post is about store listings. It doesn't say that installing through OAuth stopped working.

### Reports

- **[REPORT] Installing through OAuth alone still works for unlisted, testing-mode projects (Nov 2026).** In a dev.to post, the author's project is in Testing mode and is not listed. They reinstall by disconnecting the app, then running the "Open with" flow again to "trigger a fresh install". — https://dev.to/hetianhe/i-wasted-3-days-on-google-drive-open-with-oauth-heres-everything-i-learned-1h55 (published 2026-11-12, edited 2026-12-01)
- **[REPORT] Another developer says the opposite (Aug 2026).** wirenboard/gdrive-html-view uses the GIS token client with drive.file + drive.install. Its README names the Marketplace listing "this is what makes the app appear in "Open with"", and it installs from the private listing. It also says "`drive.install` is what registers the app in the user's "Open with" list when they first authorize it." — https://github.com/wirenboard/gdrive-html-view
- **[REPORT] An "apps.install" call is not real.** A Latenode answer says "After OAuth completes, you've got to explicitly call the Google Drive API to actually install your app" (https://community.latenode.com/t/web-app-not-appearing-in-google-drives-open-with-menu-despite-using-drive-install-oauth-scope/32630). This is false. The Drive `apps` resource has only `get` and `list` in v2 and v3 (https://developers.google.com/workspace/drive/api/reference/rest/v3/apps).

**[INFERENCE]** The token-client grant should be enough in principle. I found no Google issue saying that drive.install granted through the token client fails to install. The "Human Shaped" row in Manage apps shows that Drive registered the app for this user in some form. The open question is **what configuration that registration captured**.

## 2. Does Drive use the published Marketplace configuration instead of Drive UI Integration?

- **[DOC] The Marketplace SDK has no Drive fields of its own.** It only says "To publish a Drive app, you must enable and configure the Google Drive API." — https://developers.google.com/workspace/marketplace/sdk. The Drive fields (URLs, MIME types, icons) live only in the Drive API's Drive UI Integration tab.
- **[DOC] Drafts are invisible for Drive apps.** "Note: The following app integrations can't be previewed and tested: Web Apps, Drive Apps, and Chat Apps. If a draft contains changes that involve only those app integrations, the Draft Tester section doesn't appear." Also: "Save Draft. This creates a draft visible only to you." And adding a new integration checkbox on a public listing triggers review: "Add a new extension type by checking additional boxes in the App Integrations section." — https://developers.google.com/workspace/marketplace/manage-app-listing (updated 2026-09-15)
- **[REPORT] Public listings: Open with failed for reviewers until approval.**
  - SO 79160066 (Nov 2024): "we created a private app for testing … This private app worked perfectly and appeared in the "Open With" section as expected. However, when we submitted the public app with the exact same configurations, Google's review team is rejecting it, stating that it still doesn't appear in the "Open With" section." It has no answers. — https://stackoverflow.com/questions/79160066
  - Google Developer forum (Sep 2025), "How can I show up in the "Open with" app listing without having been approved by the Marketplace team?" One poster: "you can't test the integration with a draft deployment". Another: "Once I added my own account under test users, the option showed up right away in Drive". A third: "My web and drive only apps do not have Draft Testers". No Google staff answered. — https://discuss.google.dev/t/how-do-i-show-up-in-google-drive-open-with/265951
- **[INFERENCE]** No doc says Drive reads the *published* listing instead of the Drive UI Integration tab. But Drive app integrations cannot be draft-tested. Developers on public listings report the integration is invisible until review passes. And your project's published listing has no "Drive app" integration. So it is plausible that Drive gates or suppresses the UI integration for this project until the Drive app integration is published. This is the strongest hypothesis that fits "installed, yet not shown". It is **unconfirmed**.

## 3. Propagation, Document Name, domain verification, verification status

- **[DOC] Icons:** "Icons can take up to 24 hours to appear in Drive." — enable-sdk. No doc gives a propagation time for URLs or MIME types.
- **[REPORT] Registry delay:** "Check every 10 minutes. If it's still showing the old value after 1 hour, stop waiting". **[REPORT] Stale installs:** "existing app installations don't pick up new MIME type configurations. You have to fully uninstall and reinstall." Also: "If you skip step 4 and re-authorize before the registry updates, you'll re-install the old configuration". — dev.to post above. **[REPORT]** Drive "changes … within a minute"? No. That gdrive-html-view line is about Pages deploys, not Drive config.
- **[DOC] Document Name doesn't matter:** "Leave the Document name field blank. This field is no longer used." — enable-sdk.
- **[DOC] Domain verification is stated only for listing:** "You must verify ownership of this URL before you can list your app in the Google Workspace Marketplace." (said for both the Open URL and the New URL). — enable-sdk. **[INFERENCE]** It is not a documented runtime requirement. The dev.to author's ngrok Open URL worked in the registry, which suggests no runtime check.
- **[DOC] Verification status:** drive.file and drive.install are both non-sensitive (api-specific-auth). Unverified apps get a warning screen and a 100-new-user cap for sensitive/restricted scopes (https://support.google.com/cloud/answer/7454865). **[INFERENCE]** Neither applies to these two scopes, and nothing documents verification status gating the Drive UI.
- **[DOC] Deprecated checkbox:** "The option to automatically show the OAuth 2.0 consent screen is deprecated. Don't check this box." — enable-sdk. If it is checked, Drive writes an OAuth wrapper into `openUrlTemplate` (dev.to).

## 4. Inspecting what Drive thinks: apps.get / apps.list

- **[DOC] Still in v3:** `GET https://www.googleapis.com/drive/v3/apps` (list) and `GET https://www.googleapis.com/drive/v3/apps/{appId}` (get). The App fields include `installed`, `authorized`, `supportsCreate`, `createUrl`, `createInFolderTemplate`, `openUrlTemplate`, `primaryMimeTypes`, `primaryFileExtensions`, `useByDefault`, `productId`, `productUrl`, `shortDescription`, `icons`, `hasDriveWideScope`. — https://developers.google.com/workspace/drive/api/reference/rest/v3/apps
- **[DOC] Scopes:**
  - `apps.list` needs `drive.apps.readonly` (https://developers.google.com/workspace/drive/api/reference/rest/v3/apps/list), which is in the **Sensitive** table (api-specific-auth).
  - **`apps.get` accepts `drive.file`** (also docs, drive, drive.appdata, drive.apps.readonly, drive.metadata(.readonly), drive.readonly). — https://developers.google.com/workspace/drive/api/reference/rest/v3/apps/get
  - **So the drive.file token you already have can call `apps.get` with no new consent.**
- **[REPORT] The app ID is the project number:** "APP_ID is your project number (all digits), not the project ID string". The author used OAuth Playground with `drive.apps.readonly`. Playground's own client is Google's, so it shows no unverified warning for your project. — dev.to.
- **[INFERENCE]** If you ask for `drive.apps.readonly` on your own unverified client, a project owner can still pass the unverified screen through "Advanced". Playground or the drive.file token avoids that.

## 5. Other prerequisites people hit

- **[REPORT] Disconnect, revoke, wait, then re-grant** after any config change, because old installs keep old config (dev.to). **Measured 2026-12-03: don't, for an app on drive.file.** Disconnecting removes every per-file grant, so the app loses sight of everything it made; the files come back only by choosing them in the Picker.
- **[REPORT] Registry stuck on an old project:** the dev.to author found that disabling and re-enabling the Drive API was "not guaranteed". A new project "actually fixed it". That project is not an option here, because the Marketplace listing is tied to it.
- **[DOC] Only the Drive API needs enabling.** There is no separate "Drive SDK" API today: "you must enable the Drive API. This gives you access to the API and the UI integration features." — enable-sdk.
- **[DOC] Import and shortcuts are optional.** "(Optional) If you want your app to open Google Workspace-supported files, check the Importing box."
- **[DOC] Listing several integrations:** a Drive app *can* share one listing with a Google Workspace add-on (comparison table). Adding it to an existing listing means updating the Marketplace SDK App Configuration. Admins who installed the original app must re-authorize the new scopes. — https://developers.google.com/workspace/marketplace/list-multiple-app-integrations
- **[DOC] Workspace domains:** if an admin has turned off Drive SDK access, Marketplace apps that use the Drive API will not work (https://support.google.com/a/answer/6105699). This doesn't apply to a gmail.com account.
- **[DOC] Manage apps description:** "The short description is displayed to users in the Manage Apps tab in Drive settings." A missing description just means the Short description field is empty. It is harmless.
- **[DOC] Several apps for one file type:** "If a user installs multiple Drive apps that can open a file, the most-recently installed app is used until the user chooses another app."

---

## Ranked likely causes, with a concrete test for each

1. **The install happened before Drive picked up the new config, so it is stale.** Your user's registration predates the Drive UI settings, or caught them mid-propagation (an earlier drive.file grant, or a grant within minutes of saving).
   *Test:* with the existing drive.file token, run `GET https://www.googleapis.com/drive/v3/apps/1086485459450?fields=*`. If `installed:false`, `supportsCreate:false`, or `createUrl`/`primaryMimeTypes`/`primaryFileExtensions` are empty, that confirms it. Then: Drive Settings > Manage apps > Disconnect, remove access at myaccount.google.com/connections, and re-run `apps.get` until it shows `installed:false` with the new fields. Only then grant drive.install again and reload Drive.
2. **Drive suppresses the UI integration for a public-listed project until a "Drive app" integration is published** (draft only, cannot be draft-tested).
   *Test:* if `apps.get` already shows `installed:true`, `supportsCreate:true`, and a correct `createUrl` and MIME types, yet New > More still lacks the app after a hard reload, the registry is right and the display is being gated. Further evidence would be that `productId`/`productUrl` point to the Meet add-on listing. The only real fix is to submit the Drive app integration for Marketplace review. That needs the owner's decision.
3. **Propagation delay** (under 2 hours so far; icons up to 24 hours).
   *Test:* re-run `apps.get` every 10 to 15 minutes and compare the fields. Retest New > More in a fresh window once the fields are complete.
4. **Open with mismatch for the specific file** (its MIME type or extension isn't registered, for example an upload stored as `application/octet-stream` with a different extension).
   *Test:* `GET /drive/v3/files/{id}?fields=mimeType,fileExtension,name` on the .humanshaped file, compared with `primaryMimeTypes` and `primaryFileExtensions` from `apps.get`. Also try `GET /drive/v3/apps?appFilterExtensions=humanshaped`, which needs drive.apps.readonly (use OAuth Playground).
5. **The deprecated "Automatically show OAuth 2.0 consent screen" box is checked, or the New URL wasn't saved.**
   *Test:* `openUrlTemplate` and `createUrl` in `apps.get` should be plain `https://humanshaped.org/plan/...` URLs, not `accounts.google.com/o/oauth2/auth?...` wrappers.

Ruled out or unlikely: the Document Name field (no longer used); Search Console verification (documented only for listing); unverified-app status (both scopes are non-sensitive); a separate "Drive SDK" API (none exists now); a missing "apps.install" call (no such method).
