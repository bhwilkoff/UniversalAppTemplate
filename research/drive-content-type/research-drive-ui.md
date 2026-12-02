# Drive UI integration for Human Shaped sessions: research (2026-12-02)

Labels used below: **[DOC]** is quoted from a primary source (fetched 2026-12-02). **[CODE]** is quoted from a real app's source on GitHub. **[INF]** is an inference I did not see stated anywhere. Quotes are verbatim.

Main pages (each Drive guide says "Last updated 2026-11-07 UTC"):
- Configure a Drive UI integration: https://developers.google.com/workspace/drive/api/guides/enable-sdk
- New button: https://developers.google.com/workspace/drive/api/guides/integrate-create
- Open with: https://developers.google.com/workspace/drive/api/guides/integrate-open
- Scopes: https://developers.google.com/workspace/drive/api/guides/api-specific-auth
- Listing several integrations in one Marketplace listing: https://developers.google.com/workspace/marketplace/list-multiple-app-integrations

---

## 1. Drive UI integration fields (Cloud console > Google Drive API > "Drive UI integration" tab)

From enable-sdk, in order **[DOC]**:

| Field | What the doc says |
|---|---|
| Application name (optional) | "displayed to users in the Manage Apps tab in Drive settings." |
| Short description (optional) | "displayed to users in the Manage Apps tab in Drive settings." |
| Long description (optional) | "Enter a full description in the Long description field." |
| Application icons | "to display in a user's list of connected Drive apps and in the "Open with" context menu. Icons should be in PNG format with a transparent background. Icons can take up to 24 hours to appear in Drive." |
| Document icons | "Note: Document icons are deprecated. Your application icon appears next to shortcut and third-party shortcut files. A set of standard icons is used for other file types." |
| Open URL | "This URL is used by the "Open With" context menu. This URL must contain a fully qualified domain name; localhost doesn't work." It also says: "You must verify ownership of this URL before you can list your app in the Google Workspace Marketplace." The verify link goes to Search Console (https://support.google.com/webmasters/answer/9008080). |
| Auto-show consent checkbox | "Warning: The option to automatically show the OAuth 2.0 consent screen is deprecated. Don't check this box. The application must start all authorization requests." |
| Default MIME types / Default file extensions | "represent files your app is uniquely built to open… Only include standard media types and make sure they're free of typos and misspellings. If your app only opens shortcut or third-party shortcut files, you can leave MIME type blank." |
| Secondary MIME types / extensions | "represent files your app can open, but are not specific to your app." |
| Default app behavior | "If a user installs multiple Drive apps that can open a file, the most-recently installed app is used until the user chooses another app." |
| Creating files, then New URL | "To use Drive UI's "New" button and have users create a file with your app, check the Creating files box. The New URL and optional Document name fields appear." The same FQDN and verify-ownership rules apply. |
| Document name | "Leave the Document name field blank. This field is no longer used." |
| Importing (optional) | "If you want your app to open Google Workspace-supported files, check the Importing box." Human Shaped does not need this. |
| Shared drives support (optional) | "If your app must manage files on shared drives, check the Shared drives support box." |

**Where the item appears in New.** The docs say only that the app shows up when the user "clicks Drive UI's "New" button and selects an app" (integrate-create). The Drive Help Center says: "On the left, click New. Choose an app." (https://support.google.com/drive/answer/2500820). The 2012 install-scope announcement described "the Create > more contextual menu" (https://gsuite-developers.googleblog.com/2012/09/announcing-google-drive-installation.html, as quoted by search; I could not fetch the post body). The Drive publish guide says users install apps "by selecting **New > Connect more apps**" (https://developers.google.com/workspace/drive/api/guides/publish). **[INF]** In today's drive.google.com, third-party apps sit in the **New > More** submenu next to Forms, Drawings, and Sites, with "Connect more apps" at the bottom, not at the top level. No current doc confirms the placement. Check it on a real account.

**The `state` parameter [DOC]** (enable-sdk table):
- `{ids}` "A comma-separated list of file IDs being opened." (Open URL)
- `{exportIds}` "…Used only when opening Google Workspace files." (Open URL)
- `{resourceKeys}` "A JSON dictionary of file IDs mapped to their respective resource keys." (Open URL)
- `{folderId}` "The ID of the parent folder." (New URL)
- `{folderResourceKey}` "The resource key of the parent folder." (New URL)
- `{userId}` "The profile ID that identifies the user." (both)
- `{action}` "open when using an Open URL or create when using a New URL." (both)

Examples:
```
New:  {"action":"create","folderId":"FOLDER_ID","folderResourceKey":"FOLDER_RESOURCE_KEY","userId":"USER_ID"}
Open: {"ids":["ID"],"resourceKeys":{"RESOURCE_KEYS":"RESOURCE_KEYS"},"action":"open","userId":"USER_ID"}
```
"The state parameter is URL-encoded, so your app must handle the escape characters and parse it as JSON." The integrate-open page calls `ID` "The ID of the parent folder". That is a doc error; the enable-sdk table says file IDs.

What to do on create **[DOC]**: "Use the files.create method… If folderId was set on the request, set the parents field to the folderId value. If folderResourceKey was set… set the X-Goog-Drive-Resource-Keys request header." On sessions: "Drive apps should treat all "create" events as potential sign-ins… If the user ID in the state parameter doesn't match the current session, end the current session for your app and sign in as the requested user." The same rule applies to open.

What to do on open **[DOC]**: "Use the files.get method to check permissions, fetch file metadata, and download the file content"; "Apps should warn read-only users when they're opening a file they cannot edit or save."

**Mobile [DOC]:** The Help Center's Android and iPhone tabs both say only: "To use Google Drive apps, download apps from the Google Workspace Marketplace and go to drive.google.com on your computer." (https://support.google.com/drive/answer/2500820?co=GENIE.Platform%3DAndroid). The Computer tab says "you can use them with Google Drive on the web." **New and Open with are web-only.** **[INF]** On a phone, a file with a custom MIME type shows Drive's generic "can't preview" view. The Human Shaped site should also work from a plain link, such as `/editor/#file=ID`.

## 2. Installation

- **The scope [DOC]:** "To allow apps to appear as an option in the "Open with" or the "New" menu, request the https://www.googleapis.com/auth/drive.install scope… users receive a dialog" (enable-sdk). The scope table lists drive.install as **non-sensitive**: "Allow apps to appear as an option in the "Open with" or the "New" menu." (api-specific-auth). The scope is current in the 2026-11-07 docs, with no deprecation notice.
- **Marketplace [DOC]:** "If you publish your Drive app to the Google Workspace Marketplace, users and domain administrators can search for and install the app directly from the Google Workspace Marketplace" (enable-sdk). "Domain administrators can install Google Workspace Marketplace apps on behalf of their users. Additionally, individual users can find and install Drive apps in Google Workspace Marketplace or by selecting New > Connect more apps in the Drive UI." (publish guide).
- **Same listing as the Meet add-on [DOC]:** In the compatibility table, a "Google Workspace add-on" row crossed with a "Drive app" column reads **Yes** (list-multiple-app-integrations). How to add it: "On the App Configuration page under App Extension, select the app integration to add and fill out the relevant fields." The Marketplace SDK requires "To publish a Drive app, you must enable and configure the Google Drive API" (https://developers.google.com/workspace/marketplace/enable-configure-sdk). Effects: "The consent screen lists all scopes required by all app integrations. Any new scope is verified (when applicable). If you add a new app integration that requires additional scopes to an existing app listing, administrators who have already installed the original app for their domain need to authorize the additional scopes in the Google Admin console. Until they do, users within the domain are individually prompted to authorize." Scopes must match: "If you include more than one app integration, make sure you add the scopes from each one to the Marketplace SDK App Configuration page and your OAuth consent screen."
- **Admin install [DOC]:** "As an administrator, you can install a Google Workspace Marketplace app for all or some users in your organization. You can install apps for users even when you don't allow users to install apps themselves." Changes can take up to 24 hours (https://support.google.com/a/answer/172482).
- **Admin Drive SDK switch [DOC]:** "All third-party apps that use the Drive API, including apps from the Google Workspace Marketplace, will not work when this setting is disabled. Only Google Workspace Marketplace apps that have been installed by an admin will work and are not affected by this setting." (https://support.google.com/a/answer/6105699). Some school domains (Minerva, for example) may turn this off.
- **[INF] Two ways the New item appears:** (a) the user installs the Marketplace listing after drive.install is in its scope list, or (b) the static site asks for `drive.install` along with `drive.file` in the GIS token client, which is draw.io's approach (section 6). People who installed the Meet add-on before the Drive integration existed will probably not see New until they consent to drive.install by one of these routes.

## 3. Permissions, verification, and cost

- **drive.file [DOC]:** "Create new Drive files, or modify existing files, that you open with an app or that the user shares with an app while using the Google Picker API or the app's file picker." The files resource has `isAppAuthorized`: "Whether the file was created or opened by the requesting app." (https://developers.google.com/workspace/drive/api/reference/rest/v3/files). **[INF, strongly supported]** When a collaborator picks Open with > Human Shaped on a file someone shared with them, the app gets per-file access for that collaborator's token. The access is per user and per file. The file's Drive sharing role still decides read versus write, so check `capabilities.canEdit`.
- **Sensitivity [DOC]:** drive.file and drive.install are both under "Non-sensitive scopes"; non-sensitive scopes "only require basic OAuth App Verification." "If you store restricted scope data on servers (or transmit), then you must go through a security assessment." On CASA (https://support.google.com/cloud/answer/13465431): "applications requesting access to restricted scopes must undergo an annual security assessment." Marketplace review checklist for Drive apps: "If your app uses sensitive or restricted scopes, it must undergo OAuth verification… If your app uses restricted scopes, it must also go through a security assessment." (https://developers.google.com/workspace/marketplace/about-app-review). **So drive.file plus drive.install needs no CASA and no sensitive-scope review.** It still needs brand verification, including verified domains.
- **Fees [DOC]:** "Google doesn't charge a listing fee to distribute apps through the Marketplace." (https://developers.google.com/workspace/marketplace/overview). The Developer Agreement (updated Aug 14, 2025) still says in 3.4: "If you choose to distribute Products for free through the Market, you will pay the Listing Fee," and links a dead code.google.com fee page (https://workspace.google.com/terms/marketplace/devtos/). **[INF]** Human Shaped is already listed, so adding a Drive integration to the existing listing is not a new listing. Expect no charge. OAuth verification for non-sensitive scopes has no fee anywhere I found.
- **Review checklist items that apply [DOC]:** "If the app stores files in Drive, it allows users to pick a folder or creates and reuses an app-specific folder… The app doesn't dump files into the user's My Drive folder." "The app doesn't use Chrome browser extensions to provide functionality by manipulating the Drive HTML directly."

## 4. Custom MIME type and the file itself

- **Pattern [CODE]:** draw.io uses a vendor type: `this.xmlMimeType = 'application/vnd.jgraph.mxfile';` and `this.libraryMimeType = 'application/vnd.jgraph.mxlibrary'`. It sets the type on save: `meta.mimeType = this.xmlMimeType;` (DriveClient.js, https://github.com/jgraph/drawio/blob/dev/src/main/webapp/js/diagramly/DriveClient.js). **[INF]** For Human Shaped, use `application/vnd.humanshaped.session+json` with the extension `.hss` or `.humanshaped`. Register both as Default MIME type and Default file extension. The doc's "Only include standard media types" means a well-formed type/subtype, since draw.io's unregistered vnd type works.
- **Drive keeps the type you set [DOC]:** "Google Drive attempts to automatically detect an appropriate value from uploaded content, if no value is provided. The value cannot be changed unless a new revision is uploaded." (files resource). The existing `kind: human-shaped-session` JSON files keep their current type until re-uploaded with the new mimeType. Add `application/json` as a Secondary type for the old files. **[INF]** Then any JSON file offers Open with Human Shaped, and the editor should check `kind` on open.
- **Names [DOC]:** "Apps should specify a file extension in the title property when inserting files" (https://developers.google.com/workspace/drive/api/guides/file).
- **Icon [DOC]:** "Your application icon appears next to shortcut and third-party shortcut files. A set of standard icons is used for other file types." **A real content file with a custom type gets a generic Drive icon, not the Human Shaped icon.**
- **Thumbnail [DOC]:** set `contentHints.thumbnail.image` (URL-safe base64) and `.mimeType`. Rules: PNG, GIF, or JPG; "recommended width is 1600 pixels… minimum width is 220 pixels… maximum file size is 2 MB." "Thumbnails are invalidated each time the file content changes… upload new thumbnails each time the content is modified." The field "will only be used if Google Drive cannot generate a standard thumbnail." draw.io uploads one on every save **[CODE]**: `meta.thumbnail = { 'image': thumb, 'mimeType': thumbMime };`.
- **Search [DOC]:** `contentHints.indexableText`: "Indexable text is indexed as HTML… The size limit… is 128 KB… Your application should update the indexable text with each save." Since 2022 it "can be shown in result snippets."
- **Preview [INF]:** Drive cannot render a vnd JSON type, so double-click opens Drive's previewer with the thumbnail, or "No preview available", plus an "Open with" button. The Help Center lets users mark an app "Use by default" under Settings > Manage apps.
- **Shortcut files versus content files [DOC]:** "Third-party shortcuts… are metadata-only files that link to other files on external, third-party owned, storage systems… set the MIME type to application/vnd.google-apps.drive-sdk. Don't upload any content… You cannot upload or download third-party shortcuts." (https://developers.google.com/workspace/drive/api/guides/third-party-shortcuts). Shortcuts do get the app icon. **For "content must live in Drive", use real content files.** A shortcut would move the session data into a database Human Shaped would have to host. Sharing, revisions, download, and copying all work on real files.

## 5. Can the Open/New URL be Apps Script, or a static site?

- **[DOC]** The URLs need an FQDN, and "You must verify ownership of this URL before you can list your app in the Google Workspace Marketplace" through Search Console.
- **[INF]** A `script.google.com/macros/s/…/exec` URL fails that test: nobody outside Google can verify script.google.com. Apps Script would also serve the page inside a googleusercontent sandbox iframe. It is not a fit for a listed app.
- **[INF, strongly supported]** A static GitHub Pages page works. Drive sends an ordinary GET redirect with `?state=…`. The page reads `state` in JavaScript, gets a GIS token for the right account (pass `login_hint: state.userId`, or `hint`), and calls the Drive REST API with CORS. draw.io handles state entirely client-side **[CODE]** (App.js): `this.stateArg = (urlParams['state'] != null && this.drive != null) ? JSON.parse(decodeURIComponent(urlParams['state'])) : null;`, then `if (this.stateArg.ids != null) … window.location.hash = 'G' + this.stateArg.ids[0];`, and on create `folderId = this.stateArg.folderId;`. StackEdit is a client-side SPA and does the same: `driveState = JSON.parse(utils.queryParams.state);` … `switch (state.action)` … `state.folderId` … `state.ids` (https://github.com/benweet/stackedit/blob/master/src/services/providers/googleDriveProvider.js). humanshaped.org is presumably already verified, since it is an authorized domain on the consent screen, so it should already pass.

## 6. Real examples

- **draw.io [CODE]** (DriveClient.js, dev branch). Scopes:
  ```js
  DriveClient.prototype.scopes = ['https://www.googleapis.com/auth/drive.file',
      'https://www.googleapis.com/auth/drive.install',
      'https://www.googleapis.com/auth/userinfo.profile',
      'https://www.googleapis.com/auth/userinfo.email',
      'https://www.googleapis.com/auth/drive.appdata'];
  ```
  draw.io uses the same Cloud project number as its Picker app ID: `this.appId = window.DRAWIO_GOOGLE_APP_ID || '671128082532';`. It opens many types through Picker: `application/vnd.jgraph.mxfile,application/mxe,…,application/xml,text/xml,image/png,image/svg+xml,application/vnd.visio…`. The New and Open with flows parse `state` in App.js. I found no resourceKeys handling in DriveClient.js. **Key point: draw.io works on drive.file plus drive.install alone, with no broad Drive scope.**
- **StackEdit [CODE]** (src/services/providers/helpers/googleHelper.js): `driveAppDataScopes = ['https://www.googleapis.com/auth/drive.appdata']`, and the Drive scopes are `drive` (full access, optional) or `drive.file`, plus `'https://www.googleapis.com/auth/drive.install'`.
- **Lucidchart, Kami, Drive Notepad [INF, unverified]:** I found no primary source giving their MIME types. Lucid's page says only that users can "Create Lucid documents from the Google interface" (https://www.lucidchart.com/pages/google-drive). From memory, Lucid uses `drive-sdk` shortcuts because its content lives on Lucid's servers, Kami registers PDF as a secondary type, and Drive Notepad uses `text/plain`. Treat all three as unconfirmed.

## 7. Gotchas

- **Connect more apps [DOC]:** "individual users can find and install Drive apps… by selecting New > Connect more apps." **[INF]** Without the install, the app does not appear in Open with or New. The user sees only Drive's own suggestions and "Connect more apps".
- **Is the Marketplace required for New? [DOC/INF]** The docs tie appearance to drive.install, not to Marketplace. The Marketplace is the discovery and admin-install route, and verified URLs are needed only "before you can list your app". **[INF]** A drive.install consent from the site alone should make New appear for that user, even before the listing update is approved.
- **Consent when Drive redirects [DOC]:** the auto-consent checkbox is deprecated, and "The application must start all authorization requests." Treat each open or create "as potential sign-ins" and switch accounts when `userId` differs. **[INF]** With the GIS token client, the first visit needs a user gesture to open the popup, because browsers block popups not tied to a click. Show a one-button "Continue as …" screen. On later visits with a granted scope, `prompt: ''` still uses a brief popup. The token model's popup does not depend on third-party cookies. The Marketplace's Meet add-on rule "must be functional even if third-party cookies are disabled" is already met.
- **Resource keys [DOC]:** "Users who haven't viewed the file before must provide the resource key to gain access." Send `X-Goog-Drive-Resource-Keys: fileId/resourceKey` using `state.resourceKeys` on open, and `folderResourceKey` on create. This matters only for older link-shared items with the security update on (`linkShareMetadata.securityUpdateEnabled`).
- **Admin switch:** see section 2. Domains with "Drive SDK API" off break the app unless an admin installs it.
- **Icons lag [DOC]:** "Icons can take up to 24 hours to appear in Drive."
- **Shared drives:** check the "Shared drives support" box, and send `supportsAllDrives=true` on calls **[INF]**. draw.io does this: `'/files?supportsAllDrives=true&includeItemsFromAllDrives=true…'` **[CODE]**.
- **Several Drive apps for one type [DOC]:** the most recently installed app wins until the user chooses. This is irrelevant for a unique vnd type, but it matters if `application/json` is registered as Secondary.
