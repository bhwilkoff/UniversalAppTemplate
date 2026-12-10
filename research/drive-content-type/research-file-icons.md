# Research: our own icon on `.humanshaped` files in Drive

Researched December 9, 2026. Nothing was changed: no code, settings, Cloud console, or listing, and nothing was signed in to. Every probe below is an unauthenticated public URL.

## The answer in one paragraph

Google's own documentation says it plainly: **"Document icons are deprecated. Your application icon appears next to shortcut and third-party shortcut files. A set of standard icons is used for other file types."** For a real file with content, the list-view icon comes from one global, per-MIME-type icon table that Drive serves for everyone, regardless of who is signed in or what they installed. A handful of third-party types (draw.io, GeoGebra, Balsamiq, Pixlr, StackEdit, Colab, and a few others) do have their own app's icon in that table, but they all appear to be entries from before Google deprecated document icons (between February 2019 and June 2020). Our type returns exactly the same generic blue page as an invented type that no app has ever claimed. No file field we can set (`iconLink` is output-only, `appProperties`, extension, `contentHints`) changes the list icon. Today, the only documented way for a file to carry our app icon in the list is a third-party shortcut file, and those cannot hold content.

## What the sources state

1. **Drive UI integration guide** ("Configure a Drive UI integration", last updated 2026-11-07), in the icon step: "Upload one or more Application icons to display in a user's list of connected Drive apps and in the 'Open with' context menu ... Icons can take up to 24 hours to appear in Drive. Note: Document icons are deprecated. Your application icon appears next to shortcut and third-party shortcut files. A set of standard icons is used for other file types."
   https://developers.google.com/workspace/drive/api/guides/enable-sdk
2. **When that note appeared.** The Wayback Machine copy from 2019-02-26 says "Specify application and document icons to display in Google Drive" with no deprecation; the copy from 2020-06-10 carries the deprecation note word for word.
   https://web.archive.org/web/20190226212421/https://developers.google.com/drive/api/v3/enable-sdk
   https://web.archive.org/web/20200610000121/https://developers.google.com/drive/api/v3/enable-sdk
3. **The `apps` resource** still lists icon categories `application`, `document` ("The icon for a file associated with the app"), and `documentShared`, so the API accepts and returns document icons. That is why our `apps.get` shows them; it does not mean Drive draws them. https://developers.google.com/workspace/drive/api/reference/rest/v3/apps
4. **The `files` resource**: `iconLink` is "Output only. A static, unauthenticated link to the file's icon." `contentHints.thumbnail` is "A thumbnail for the file. This will only be used if Google Drive cannot generate a standard thumbnail." No writable field mentions icons.
   https://developers.google.com/workspace/drive/api/reference/rest/v3/files
5. **Third-party shortcuts** are "metadata-only files that link to other files on external, third-party owned, storage systems," MIME `application/vnd.google-apps.drive-sdk`; "Don't upload any content when creating the file ... You cannot upload or download third-party shortcuts." They can carry a custom thumbnail and indexable text.
   https://developers.google.com/workspace/drive/api/guides/third-party-shortcuts
6. **Custom properties are tiny**: at most 30 private properties per app per file, 124 bytes each including the key, so roughly 3.6 KB per file. Too small to hold a session.
   https://developers.google.com/workspace/drive/api/guides/properties
7. **Thumbnails for custom file types** were Google's answer for branding non-Google files in Drive as far back as 2012 ("the file content is not known to Drive and a thumbnail can't be automatically generated").
   https://gsuite-developers.googleblog.com/2012/10/thumbnails-for-your-custom-file-types.html
8. The URL pattern `drive-thirdparty.googleusercontent.com/<size>/type/<mimeType>` as Drive's per-type icon source is documented only informally (for example this gist using it for Google's own types): https://gist.github.com/zaxbux/c2c942621d625b855baa2282a94a0052

I found no Stack Overflow answer, issue tracker entry, or Workspace community thread describing a way to bring back per-app document icons for real files after the deprecation. A forum thread on a Drive app's icon missing during verification concerns the application icon, not file icons: https://discuss.google.dev/t/verification-issue-icon-not-showing-up-in-either-web-app-or-drive-app-integration/268801

## What I measured (December 9, 2026, no sign-in)

Drive's per-type icon service is public: `https://drive-thirdparty.googleusercontent.com/<size>/type/<mimeType>`. It is cached for one hour (`cache-control: public, max-age=3600`), and because it takes no user or app parameter, the icon it serves for a type is the same for every Drive user.

- `application/vnd.humanshaped.session+json` (ours) returns the generic blue page. Its bytes are identical (same MD5 at 16 px and 64 px) to `application/vnd.google-apps.drive-sdk` and to a made-up `application/x-nonexistent-zzz`. Drive treats our type as unknown, six days after the Document Icon was submitted.
- Types that return a third-party app's own icon: `application/vnd.jgraph.mxfile` (the orange draw.io icon), `application/vnd.geogebra.file` (GeoGebra), `application/vnd.balsamiq.bmpr` (the Balsamiq face), `image/x-pxd` (Pixlr), `text/markdown` (StackEdit), `application/vnd.google.colaboratory` (Colab), `image/vnd.adobe.photoshop`, `application/epub+zip` (a ZIP extractor app), and several secondary types (`application/vnd.xmind.workbook`, `application/x-sqlite3`, `application/x-freemind`, `text/x-tex`) that wear some general editor app's icon.
- Lucidchart-style apps (`application/vnd.lucid.chart` tried) and dozens of plausible newer types (Excalidraw, tldraw, Figma, Whimsical, Creately, and others) return the generic page.
- Screenshot of the distinct icons beside ours: `file-icon-probe/type-icons-2026-12-09.png` in this folder.

## What I infer (not stated by any source)

- **The list view uses this per-type table.** Our files show the generic page in list view and our type maps to the generic page; draw.io files are widely seen with the orange icon and its type maps to that icon. I did not open drive.google.com to confirm this for a draw.io file.
- **The table appears frozen at the deprecation.** Every third-party type that has its own icon belongs to an app that integrated with Drive well before 2020, and some entries point at a secondary app (a general editor for XMind and SQLite files), which looks like a historical snapshot rather than a live rule such as "the default app's document icon." I could not find a type registered after 2020 that has an icon, but I also could not prove when each entry was made.
- **Nothing per user decides it.** Installation, being the default app, being the creating app, or file ownership cannot matter for list-view icons on real files, because the icon URL carries no user or app identity. Those things decide "Open with" and double-click behavior, which already work for us.
- **Waiting will not fix it.** The docs promise "up to 24 hours" only for application icons; six days after submission (Dec 3), our type is still identical to an unknown type.

## How to check our files' `iconLink`

```
GET https://www.googleapis.com/drive/v3/files/<FILE_ID>?fields=mimeType,iconLink,hasThumbnail,thumbnailLink
```

Expected today: `iconLink` = `https://drive-thirdparty.googleusercontent.com/16/type/application/vnd.humanshaped.session+json` (or a close variant), which serves the generic page.

Success would look like either of these:
- the same `iconLink` URL starts serving our mark instead of the generic page; or
- `iconLink` points at an app-icon URL (for example a `lh3.googleusercontent.com/...` image that is our Document or Application Icon) instead of a `/type/` URL.

The first can be watched with no sign-in at all: fetch `https://drive-thirdparty.googleusercontent.com/64/type/application/vnd.humanshaped.session+json` and compare it with `https://drive-thirdparty.googleusercontent.com/64/type/application/x-nonexistent-zzz`. Identical bytes mean nothing has changed. On December 9 both had MD5 `94789c73a5db204b1d1693234583f2d1` at 64 px.

## Options, ranked

All of these cost $0.

1. **Keep real `.humanshaped` files and put the brand where Drive allows it: the thumbnail.** Grid view and previews already show our `contentHints.thumbnail`. Make sure every saved file carries a thumbnail with the Human Shaped mark (there is a `thumbnail-with-mark.png` draft in this folder), and refresh it on every save, because Drive drops it when content changes without a new hint. *For people:* the list view stays generic; grid view, search results with previews, and the file preview are clearly ours. Content stays in the file, sharing and copying keep working. *Source confidence:* high (documented).
2. **Ask Google, once, through the right channel.** File a feature request in the Google Issue Tracker (Drive API component) asking that a Marketplace app's Document Icon be used for its primary MIME type, citing that pre-2020 apps keep theirs. *For people:* nothing changes unless Google acts. *Confidence it works:* low; the docs call the feature deprecated, so treat this as on the record, not a plan.
3. **Third-party shortcut with the content in a companion file.** The visible item is a `drive-sdk` shortcut (which does wear our app icon, per the docs), and the session JSON lives in a second file in the person's Drive, either beside it or in `appDataFolder`. *For people:* the icon is ours, but sharing the shortcut does not share the content, Drive's "Make a copy" and "Download" do nothing useful, `appDataFolder` content cannot be shared at all, and a visible companion means two items per session. This breaks the rule that the content travels inside the file. *Source confidence:* high that the icon would appear; the trade-offs are my inference from the documented limits. Not recommended.
4. **Borrow a MIME type that already has an icon.** It would show another app's icon and route double-clicks to that app. Rejected.

Ruled out by the sources: putting the session in `appProperties` (about 3.6 KB maximum), setting `iconLink` (output only), and changing the extension (the icon is keyed on MIME type, and our extension maps to our unknown type anyway).

## Recommended next step

Accept that the list icon is Drive's to draw, and finish option 1: confirm every save path sends the marked `contentHints.thumbnail` (and re-sends it on update). Optionally file the issue-tracker request in option 2 so the ask is on record. Our Dec 2 note ("only shortcut files wear the app's icon") was right, and its source is the deprecation note quoted at the top.

## Confidence

High that real files cannot get our icon in list view today: Google's current docs say so directly, and the public type-icon service shows our type treated as unknown. Medium on why draw.io and others still have icons (a frozen pre-deprecation table is my inference, consistent with every type I probed but not stated anywhere).
