# Launching a Drive "Human Shaped Session" into Google Meet: what the docs allow

Researched 2026-12-02 from developers.google.com and the Workspace Updates blog. Every claim is labelled **[doc]**, with a quote and its URL, or **[inference]**, meaning my reading, not yet tested. Nothing was changed in any console or repository.

---

## 1. Can a page outside Meet start a call with the add-on already open?

### No documented deep link, URL parameter, or REST field does this

- **[doc]** The Meet REST API `Space` resource has these fields only: `name`, `meetingUri`, `meetingCode`, `config`, `activeConference`, `phoneAccess`, and `gatewaySipAccess`. Its `SpaceConfig` has `accessType`, `entryPointAccess`, `moderation`, `moderationRestrictions`, `attendanceReportGenerationType`, and `artifactConfig`. None of these touch add-ons, activities, or attached content. https://developers.google.com/workspace/meet/api/reference/rest/v2/spaces
- **[doc]** `FrameOpenReason` has four values: `UNKNOWN`, `OPEN_ADDON` (the user picked the add-on in the activities panel), `START_ACTIVITY`, and `JOIN_ACTIVITY`. No value means "opened from a link." https://developers.google.com/workspace/meet/add-ons/reference/websdk/addon_sdk.frameopenreason
- **[doc]** The Add-ons SDK release notes run from Dec 2023 to Jan 30, 2025 (Android: co-activity permission status). They list no "launch from link" feature. https://developers.google.com/meet/add-ons/releases. A 2026 Meet release note confirms that the Add-ons SDK and the REST API are "Generally Available (GA)... and remain fully supported." https://developers.google.com/workspace/meet/release-notes
- **[doc]** The old Live Sharing (co-doing) URL, developers.google.com/meet/live-sharing/guides/overview, now redirects to the Meet add-ons overview. There is no separate web co-doing link mechanism.
- **[inference]** I found no `meet.google.com/new?addon=...` style parameter anywhere in Google's docs. Treat any you see in the wild as undocumented, liable to break, and outside policy.

### Supported path A: screen-share promotion (`exposeToMeetWhenScreensharing`)

Source: https://developers.google.com/workspace/meet/add-ons/guides/promote

- **[doc]** Your editor page loads `https://www.gstatic.com/meetjs/addons/1.1.0/meet.addons.screenshare.js` (or npm `@googleworkspace/meet-addons/meet.addons.screenshare`). It then calls:
  ```js
  meet.addon.screensharing.exposeToMeetWhenScreensharing({
    cloudProjectNumber: CLOUD_PROJECT_NUMBER,
    startActivityOnOpen: true,
    mainStageUrl: MAIN_STAGE_URL,
    additionalData: "{\"selected_item\": \"42\"}",
  });
  ```
- **[doc]** The `AddonScreenshareInfo` fields:
  - `cloudProjectNumber` is required.
  - `startActivityOnOpen` is required, and must be `true` if `mainStageUrl` is set.
  - `additionalData` is "only valid when `startActivityOnOpen` is true." The add-on reads it through `ActivityStartingState`.
  - `sidePanelUrl` and `mainStageUrl` must share an origin with the manifest's URLs.
- **[doc]** Requirements:
  - The add-on must be published.
  - The sharing page's origin must be listed in `addOnOrigins`.
  - The mechanism uses `CaptureHandle`, so Chrome 102 or later.
- **[doc]** What people see:
  - The presenter gets a banner with a button that opens the add-on, or an install prompt.
  - With `startActivityOnOpen: true`, "others are immediately prompted to install or launch the add-on."
- **[inference]** This is the only documented way for an outside page to hand Meet a starting state.
  - The flow: the editor opens a call (`meet.google.com/new` in a new tab, or the user's Calendar Meet link) → the user presents the editor tab → clicks Start on the banner → the activity starts with `additionalData` carrying `{fileId, resourceKey}`.
  - It needs Chrome, and the user has to present a tab first. That is a lot of steps for a "Run in Meet" button, but it is supported and costs $0.

### Supported path B: in-call chat link promotion

- **[doc]** "Add-ons are promoted to users in in-call chat when a message contains a link associated with an add-on... The review team determines which link(s) to associate with an add-on, based on the side panel URI and the add-on origins set within the deployment manifest." An installed user gets "a button [that] reminds the user to open the add-on." Others get an install card. https://developers.google.com/workspace/meet/add-ons/guides/promote
- **[inference]** Nothing documents the link's URL being passed into the add-on. `FrameOpenReason` has no chat value, and `getActivityStartingState` only works after `startActivity`. So a pasted `humanshaped.org/s/<fileId>` link can prompt people to open the add-on, but it cannot tell the add-on which session to load. You would still need a "recent / pending session" lookup (see "Recommended" below).

### Recommended "editor → running in a call" path (inference, $0)

1. In the editor, "Run in Meet" saves the session as the user's **pending session**. It can then do one of two things:
   - open `https://meet.google.com/new` (or the event's Meet link) in a new tab, or
   - present the screen-share option (path A) for Chrome users who want a one-click start.
2. When the add-on opens with `OPEN_ADDON`, the side panel lists the user's sessions with `files.list`.
   - drive.file "works with all Drive API REST Resources" (scopes page), so `files.list` returns only the files the app already has. It can be filtered by the custom MIME type or `appProperties` and sorted by `modifiedTime`.
   - The just-edited file sits at the top as "Run this session". One tap → `startActivity({mainStageUrl, sidePanelUrl, additionalData: JSON.stringify({fileId, resourceKey, snapshot})})`.
   - This needs no Picker, no backend, and no new scopes, because the editor already holds drive.file access to that file.
3. A pointer to the pending file could also live in the existing backend (Supabase free tier). But a Drive `files.list` filter by `appProperties` already does the job.

---

## 2. `startActivity` and `additionalData` limits, and how every participant gets the same file

- **[doc]** "The length of this string [additionalData] must be less than 4,096 characters." `mainStageUrl` and `sidePanelUrl` must each be "less than 512 characters." https://developers.google.com/workspace/meet/add-ons/reference/websdk/addon_sdk.activitystartingstate
- **[doc]** "The URLs specified in the ActivityStartingState must belong to the same origin." Joiners "load your add-on into the main stage or side panel" and call `getActivityStartingState()` to read `additionalData`. `setActivityStartingState()` can update it during the activity. https://developers.google.com/workspace/meet/add-ons/guides/activity-starting-state
- **[doc]** Participants who don't have the add-on installed are "directed to install the add-on." Those on an unsupported platform are "informed that they can't join the activity using their current device." https://developers.google.com/workspace/meet/add-ons/guides/collaborate-in-the-add-on
- **[doc]** Frame-to-frame messaging: `notifyMainStage(payload)` takes fewer than 1,000,000 characters (https://developers.google.com/workspace/meet/add-ons/reference/websdk/addon_sdk.meetsidepanelclient). But "Frame-to-frame messages sent by a given participant are *only* visible by that same participant," and "Message delivery is only attempted once." https://developers.google.com/workspace/meet/add-ons/guides/frame-to-frame-messaging
- **[doc]** The SDK does not sync state across participants. You share state "by authoring your own synchronization backend." https://developers.google.com/workspace/meet/add-ons/guides/collaborate-in-the-add-on
- **[doc]** `getMeetingInfo()` returns `meetingId` (globally unique, usable with the REST API) and `meetingCode`. https://developers.google.com/workspace/meet/add-ons/reference/websdk/addon_sdk.meetinginfo

**What this means (inference):**
- **Pass the file reference, not the content.** `additionalData` = `{"f":"<fileId>","rk":"<resourceKey>","rev":"<headRevisionId>"}` comes to well under 200 characters. A small session, gzip+base64'd, might also fit in 4,096, but don't count on it.
- **A participant without Drive access cannot read the file.** drive.file grants access per user, per file, so even a participant who can see the file in Drive has not granted the add-on access until they pick it. Making each joiner run the Picker is poor UX, and impossible for anyone without Drive access.
- **Frame-to-frame cannot carry the host's copy to others.** It stays inside one participant's own browser.
- **So the host's add-on reads the file and publishes a snapshot for the call.** Store it in the existing $0 backend (Supabase row or Storage, or a Worker/KV), keyed by `meetingId` + `rev`, with `additionalData` carrying that key. Every participant's panel and stage fetch the snapshot.
  - Inside one participant's browser, the side panel can pass the snapshot to their own main stage with `notifyMainStage` (fewer than 1M characters). Subscribe first, because delivery is attempted once.
- **Fallback:** if a participant's add-on does hold drive.file access to that file, it may fetch it from Drive directly, using the `X-Goog-Drive-Resource-Keys: fileId/resourceKey` header for link-shared files (https://developers.google.com/workspace/drive/api/guides/resource-keys).

---

## 3. drive.file and files someone else shared

- **[doc] The drive.file definition, verbatim:** "Create new Drive files, or modify existing files, that you open with an app or that the user shares with an app while using the Google Picker API or the app's file picker." It is listed as non-sensitive, and "The drive.file scope works with all Drive API REST Resources." https://developers.google.com/workspace/drive/api/guides/api-specific-auth
- **[doc]** Open with: the URL's `state` parameter carries `"ids"`, `"resourceKeys"`, `"action"`, and `"userId"`. "If `resourceKeys` was set on the request, set the `X-Goog-Drive-Resource-Keys` request header." https://developers.google.com/workspace/drive/api/guides/integrate-open
- **Answer: no.** Alice sharing the file with Bob gives Bob's *account* access, not the app's access on Bob's behalf. Bob's add-on gets it only through one of the three routes in the definition: the app created it, Bob opened it with the app, or Bob chose it in a picker.
  - **[inference]** This follows straight from the definition. No doc says a file shared with the user becomes app-accessible, and the scopes page's wording ("that the user shares with an app") points the other way.
- **[doc] Picker filters:**
  - `DocsView.setMimeTypes(mimeTypes)` ("Sets the MIME types included in the view") works with a custom type.
  - `DocsView.setOwnedByMe(me)` filters by whether the user owns the documents or they are shared with them. Pass `false` for "Shared with me". There is no dedicated shared-with-me view.
  - `PickerBuilder.setSelectableMimeTypes(type)` limits what can be selected.
  - https://developers.google.com/workspace/drive/picker/reference/picker.docsview and https://developers.google.com/workspace/drive/picker/reference/picker.pickerbuilder
- **[doc]** `DocsView.setFileIds(fileIds)`: "Sets the file IDs included in the view." The Nov 21, 2024 announcement says it lets developers "present users with a picker that is pre-navigated to the specified file IDs," rolling out from Jan 20, 2025. https://workspaceupdates.googleblog.com/2024/11/new-file-picker-method-for-pre-selecting-google-drive-files.html
  - **[inference]** This is the clean way to get Bob's grant. Once the add-on knows the fileId (from `additionalData`, a Calendar attachment, or a chat link), it opens a Picker pre-navigated to that one file. Bob clicks Select once.
- **[doc] Picker in an iframe:**
  - "the Google Picker renders in an iframe hosted on `docs.google.com`", so the API key's site restrictions must include `https://docs.google.com/*`. https://developers.google.com/workspace/drive/picker/guides/sample
  - `setOrigin`: "If your app runs in an iframe, the origin should be the protocol and host of the top-most page." The top-most page here is `https://meet.google.com`.
  - Dialog size: minimum 566×350, maximum 1051×650 (`setSize`).
  - `setAppId` must be the Cloud project number of the same project as the OAuth client.
  - The Meet add-on security page documents only the `addOnOrigins` and `frame-src` rules. It says nothing about popups or the Picker. https://developers.google.com/workspace/meet/add-ons/guides/add-on-security
- **[inference, untested]**
  - The Picker's 566px minimum width is wider than the Meet side panel, so open it on the main stage, or in a popup window on humanshaped.org. Your GIS popups from inside Meet already work.
  - Inside Meet's nested frames, `setOrigin('https://meet.google.com')` may be required.
  - Both points need a real-call test before you rely on them.

---

## 4. Can a Calendar event carry the session?

- **[doc]** Events can carry Drive attachments: "There can be at most 25 attachments per event." `attachments[].fileId` is the Drive file ID. Writing them needs `supportsAttachments=true`. https://developers.google.com/workspace/calendar/api/v3/reference/events and https://developers.google.com/workspace/calendar/api/guides/create-events
- **[doc]** `extendedProperties.shared` holds "Properties that are shared between copies of the event on other attendees' calendars." `events.list` accepts `sharedExtendedProperty` ("propertyName=value. Matches only shared properties"), plus `timeMin` and `timeMax`. `conferenceData.conferenceId` is "The ID of the conference." https://developers.google.com/workspace/calendar/api/v3/reference/events/list
- **[doc]** Calendar conferencing add-ons (conference solutions) are a different product: a solution "represents a type of third-party conference that users can join." It is defined in a Workspace add-on with an `onCreateFunction` that returns `ConferenceData`. https://developers.google.com/workspace/add-ons/calendar/conferencing/overview. The Calendar help shows one partner offering "Google Meet (with X)" as a pilot, but no doc describes a public way for a conference solution to pre-load a Meet add-on.
- **[doc]** No Meet Add-ons SDK API reads the Calendar event. `getMeetingInfo` gives only `meetingId` and `meetingCode`.
- **[inference] A $0 Calendar path that works with the documented pieces:**
  1. When a leader schedules (from the editor, or the existing leader-calendar flow), write the event with the Meet conference, attach the session file, and set `extendedProperties.shared.hsSession = <fileId>` (with the resourceKey if needed).
  2. In the call, the add-on calls `getMeetingInfo()` → `meetingCode`. It lists the user's events within ±1 hour of now, picks the one whose `conferenceData.conferenceId` or entry-point URI matches the meeting code, and reads `hsSession`.
     - The catch: this needs a Calendar read scope such as `calendar.events.readonly` or `calendar.events.owned.readonly`. Those are sensitive, which means a free but real OAuth verification, and it is a new consent ask.
  3. Then `startActivity` with that fileId. Grant per-participant access through the host snapshot (section 2) or `setFileIds` (section 3).
  4. Without a Calendar scope: the host writes `meetingCode → fileId` to the existing backend when they press Run, and joiners look it up by `meetingCode`. This is simpler and adds no scope. The host still starts the activity.
- **[inference]** A Calendar attachment shows the file to attendees in Calendar, but does not give the app drive.file access for them. They still need Open with, the Picker, or the host's snapshot.

---

## Bottom line

- **Documented:**
  - No deep link or REST field starts a call with an add-on open.
  - The only ways an outside page can hand Meet a starting state are screen-share promotion (Chrome, presenter must share the tab, published add-on, origin in `addOnOrigins`) and chat links (which only prompt people to open the add-on).
  - `additionalData` takes fewer than 4,096 characters. Frame-to-frame messages take fewer than 1M characters but stay inside one participant's browser.
  - drive.file covers only files the app created, files opened with the app, and files picked in a picker.
- **Recommended (inference):**
  - The host's add-on reads the Drive file, publishes a snapshot to the existing free backend keyed by `meetingId`, and starts the activity with `additionalData = {fileId, resourceKey, rev, snapshotKey}`. Participants never need Drive access.
  - "Run in Meet" from the editor marks the file as pending and opens a call. The add-on shows that file first when it opens.
  - Screen-share promotion is an optional one-click start for Chrome users.
