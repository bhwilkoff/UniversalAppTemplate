# Real-time co-editing of a Drive-stored session JSON at $0

Research date 2026-12-02. Nothing was deployed or changed. Each claim is tagged **[doc]** (stated by a cited source), **[code]** (read in source code, path given), or **[inference]** (my reasoning, not verified).

draw.io source read at `jgraph/drawio` commit `7afea0175e310a1d0ac2dad8ccc3b4ada0b01b38` (2026-11-30), directory `src/main/webapp/js/diagramly/`. Links below go to `https://github.com/jgraph/drawio/blob/7afea01/src/main/webapp/js/diagramly/<file>`.

---

## 1. What Google offers in 2026

### Drive Realtime API: gone, with no successor inside Drive
- **[doc]** Timeline from Google's announcement ([Workspace Updates, Nov 2017](https://workspaceupdates.googleblog.com/2017/11/committed-to-storage-apis-retiring.html)): "Realtime API is no longer available for new projects" (Nov 28, 2017); "documents become read-only" (Dec 11, 2018); "Realtime API is shut down, but a JSON export API remains available" (Jan 15, 2019).
- **[doc]** Google named Firebase Realtime Database, Cloud Firestore and Cloud SQL as alternatives and said they are not a direct analog. None of them keeps Drive as the store.
- **[inference]** No Drive-native successor exists in 2026. Co-editing a Drive file is now something every app builds itself (draw.io does, see section 2).

### Version fields on a v3 File
From the [v3 File resource reference](https://developers.google.com/workspace/drive/api/reference/rest/v3/files):
- **[doc]** `version`: "A monotonically increasing version number for the file." It also moves on server-side changes the user cannot see, so it is a cheap "did anything change?" check.
- **[doc]** `headRevisionId`: "The ID of the file's head revision". It exists only for files with binary content. A JSON file uploaded as `application/json` counts as binary (not a Google Doc), so it has one **[inference]**.
- **[doc]** `md5Checksum` (binary content only) and `modifiedTime` are also there.
- **[doc]** The v3 File resource has **no `etag` field**.
- **[doc]** `properties` are "visible to all apps". `appProperties` are "private to the requesting app".

### Conditional writes (If-Match): not on v3, only in practice on v2
- **[doc]** The [v3 files.update reference](https://developers.google.com/workspace/drive/api/reference/rest/v3/files/update) does not mention If-Match, ETag, preconditions or conflicts. Its 11 query parameters include none for concurrency.
- **[doc]** The [v2 files.update reference](https://developers.google.com/workspace/drive/api/reference/rest/v2/files/update) does not document If-Match either. v2 is not marked deprecated there.
- **[code]** draw.io relies on v2 If-Match in production. `DriveClient.js` `createUploadRequest` sets `headers['If-Match'] = etag` and PUTs to `https://content.googleapis.com/upload/drive/v2/files/<id>?uploadType=multipart...`. `DriveFile.js` treats HTTP 412 as a conflict: `return err != null && err.error != null && err.error.code == 412;`.
- **[code]** Even draw.io works around stale etags. From `DriveClient.js`: "Workaround for correct etag and Google always returns 412 conflict error (stale etag)" and "Workaround for Google returning the wrong etag after file save is to update the etag before save and check if the headRevisionId changed".
- **[doc, community]** Developers report that v3 has no precondition on `files.update` and that asking v3 for `etag` returns "Invalid field selection" ([keeptrack #43](https://github.com/rain-ventures-ai/keeptrack/issues/43), [gworkspace-access #53](https://github.com/echomodel/gworkspace-access/issues/53), [hydra PR #6](https://github.com/nayan8teen/hydra/pull/6)).
- **Conclusion [inference]:** v3 gives no atomic compare-and-swap. There are two choices:
  - use the v2 upload endpoint with If-Match, as draw.io does (undocumented but long-lived);
  - accept a small race on v3: read `version`, write, re-read, and repair if `version` jumped by more than our own write.

  With a CRDT (section 3), the race does not matter much, because every saver writes a state that already contains everyone's merged edits.

### Push notifications (files.watch / changes.watch)
From the [push guide](https://developers.google.com/workspace/drive/api/guides/push):
- **[doc]** The address must be HTTPS with a valid certificate. Self-signed, untrusted, revoked, and hostname-mismatched certificates are rejected. The current page does not mention domain verification.
- **[doc]** Expiration: "the maximum expiration time is 86400 seconds (1 day)" for `files` and 604800 seconds (1 week) for `changes`. The default is 3600 seconds. "there's no automatic way to renew a notification channel." You re-watch with a new unique `id`.
- **[doc]** "Push notifications don't contain resource metadata, content" and the body is empty (`Content-Length: 0`). You must call `files.get` or `changes.list` afterward.
- **[inference]** A Cloudflare Worker on `*.workers.dev` or a custom domain has a valid Cloudflare certificate, so it can receive these. But passing a notification on to browsers still needs a socket, which means a Durable Object anyway. That DO is the relay from option (a), which already carries edits faster than Drive's notifications.
  - Push adds `watch` calls (100 units each), a renewal every ≤1 day, and a public endpoint to defend.
  - Push is worth it only for "someone outside the live session saved the file". A cheap `files.get?fields=version` poll does that job just as well.

### Quotas and cost
From the [Drive API limits page](https://developers.google.com/workspace/drive/api/guides/limits), which was revised for the 2026 tiers:
- **[doc]** Rate limits: 1,000,000 quota units per project per minute; 325,000 units per user per project per minute. "no limit to the number of requests you can make per day" within those limits.
- **[doc]** Unit costs:

  | Call | Units | Bucket |
  |---|---|---|
  | `files.get` (metadata) | 5 | Light |
  | `files.get?alt=media` (download) | 200 | Light |
  | `files.update` | 50 | Medium |
  | `files.watch`, `changes.list`, `revisions.list` | 100 | Plus |

- **[doc]** Tiers: Standard Tier is "Enabled by default at no cost". "Usage on this tier never produces charges on a Google Cloud bill." A paid Scaled Tier is opt-in.
  - Nov 24, 2026: projects with raised limits cannot request more without enrolling.
  - Apr 1, 2027: unenrolled projects return to Standard limits, and excess is throttled, not billed.
- **[inference]** Staying on the Standard Tier keeps this at $0. At our scale we use well under 1% of the per-user-minute limit (worked numbers in section 3).

---

## 2. How draw.io co-edits files on Google Drive

### Summary
There are three layers:
1. **Drive** holds the file and is the source of truth.
2. **A JGraph-run WebSocket relay** (`wss://<host>/rt`) carries end-to-end encrypted live diffs, cursors and "file changed" notices. It authenticates nobody.
3. **A JGraph-run "cache" server** (`<host>/cache`) stores the patch between two Drive revisions, so other clients can catch up without downloading the whole file.

On a save conflict (HTTP 412), the client re-reads the file and runs a **three-way merge**: shadow (last common version) vs. remote, applied onto local.

JGraph pays for the relay and the cache servers **[inference]**: the defaults point at their own hosts, and their docs say live editing uses "the official draw.io servers" ([storage compare](https://www.drawio.com/docs/manual/file-storage-locations-compare/)). Self-hosted Docker builds get no real-time editing unless they supply their own relay ([discussion #3818](https://github.com/jgraph/drawio/discussions/3818)).

### Key lines
- **Relay URL** (`Init.js`):
  ```js
  window.RT_WEBSOCKET_URL = window.RT_WEBSOCKET_URL || ('wss://' + ((window.location.hostname == 'test.draw.io') ? 'app.diagrams.net' : window.location.hostname) + '/rt');
  ```
- **Cache URL** (`Init.js`, `EditorUi.js`): `window.REALTIME_URL = window.REALTIME_URL || window.DRAWIO_SERVER_URL + 'cache';` and `EditorUi.cacheUrl = window.REALTIME_URL;`. With no cache configured, sync is disabled: `DrawioFile.SYNC = 'none'; // Disables real-time sync`.
- **Joining a channel** (`P2PCollab.js`): `P2PCollab.createSocket(window.RT_WEBSOCKET_URL + '?id=' + encodeURIComponent(channelId) + '&pv=' + ... )`.
- **The relay trusts no one; encryption does the gating** (`P2PCollab.js`, comment above `decodeMsg`):
  > "The relay authenticates nobody: anyone who knows the channel ID can join and broadcast. On an encrypted channel only key holders can produce the envelope, and every genuine client sends it ... so a plaintext or undecryptable message there is forged and none of its fields may be used"

  Every message is wrapped as `msg = {bytes: sync.objectToString(msg, null, key), data: 'aes'};` with `var encrypted = true; // global flag to encrypt all messages`.
- **The channel ID and key live in the Drive file's own properties**, so only people who can read the file's metadata can join or decrypt:
  - `DriveFile.js`: `getChannelId` returns `'G-' + this.getId() + '.' + this.ui.drive.getCustomProperty(this.desc, 'channel')`, and `getChannelKey` returns `getCustomProperty(this.desc, 'key')`.
  - `DriveClient.js` (on save): `properties.push({'key': 'channel', 'value': Editor.secureGuid(32)});` and `properties.push({'key': 'key', 'value': Editor.secureGuid(32)});`.
  - A copy gets a fresh channel: `params: {'title': title, 'properties': [{'key': 'channel', 'value': Editor.secureGuid()}]}`.
- **Optional WebRTC fallback**, off by default: `var NO_P2P = urlParams['no-p2p'] != '0';`. SimplePeer uses only a STUN server, `iceServers: [{ urls: 'stun:54.89.235.160:3478' }]`, with no TURN.
- **Quiet when alone** (`P2PCollab.js`): `ALONE_GATE` "Skips sending cursor, selection and diff messages while no other client is connected to the channel". Reconnects back off linearly (`REJOIN_DELAY = 2000`, `MAX_REJOIN_ATTEMPTS = 10`).
- **Save notice and patch go to the cache** (`DrawioFileSync.js`, `fileSaved`):
  - It POSTs `id`, `from`/`to` revision, the `notice`, and a per-revision `secret`.
  - It sends `data` only if smaller than `maxCacheEntrySize`: `mxUtils.post(EditorUi.cacheUrl, this.getIdParameters() + '&from=' + ... + '&to=' + ...`.
  - The comment reads: "The notification in socket format, which the cache sends on to the other clients' sockets once the patch is stored".
- **Catch-up** (`DrawioFileSync.catchup`):
  - If the local revision differs from Drive's head, it GETs `cacheUrl?id=..&from=<source>&to=<target>&secret=..`.
  - On a cache miss or timeout it falls back to `this.reload(...)`, a full download from Drive.
  - The secret comes from a Drive property: `properties.push({'key': 'secret', 'value': secret});` and `checksum` is `secret + ':' + checksum`.
- **Save with optimistic concurrency, merge on conflict** (`DriveFile.js` `saveFile`):
  ```js
  if (this.isConflict(err)) { this.handleSaveConflict(desc, ... doSave(realOverwrite, true) ...) }
  ```
- **The three-way merge** (`DrawioFile.mergeFile`):
  - `var patches = [this.ui.diffPages((diffShadow != null) ? diffShadow : shadow, pages)];` diffs the common ancestor ("shadow") against the remote file.
  - Local changes are `this.ui.diffPages(shadow, ... this.ui.pages)`.
  - The result is then checked by checksum: `var patched = this.ui.patchPages(this.ui.clonePages(shadow), patches[0]); var checksum = this.ui.getHashValueForPages(patched ...)`. A mismatch calls `checksumError` and reloads.
- **Polling fallback when no socket** (`DrawioFilePolling.js`): `minPollDelay = 2000`, with adaptive polling. Polling also runs when the window gains focus: `this.pollSoon()` in `DrawioFileSync`'s focus listener.
- **Scopes** (`DriveClient.js`): `scopes = ['.../auth/drive.file', '.../auth/drive.install', ...]`. draw.io does all of this under `drive.file`.

### What to take from it **[inference]**
- The relay can be dumb and stateless, because confidentiality and admission come from a secret stored in the Drive file.
- Drive stays the source of truth. Any client that sees an unexpected new revision merges against its shadow.
- The cache server is an optimization, so a client need not re-download on every remote save. We can drop it: our JSON is kilobytes, and a 200-unit download is free.
- draw.io's diffs are its own op format. A CRDT (Yjs) replaces both the live diff protocol and most of the merge code.

---

## 3. Options for a $0 sync layer

### Shared assumptions for the cost numbers [inference]
- 5 editors, 1 hour, keystroke-level edits.
- Clients batch Yjs updates (`Y.mergeUpdates`) and send at most every 250 ms while typing.
- Each editor is actively typing about 25% of the hour.
- That gives 5 × 4 msg/s × 900 s = **18,000 edit messages**.
- Awareness (cursor and presence) throttled to 1/s while moving plus a 15 s heartbeat adds about **6,000**.
- Total about **24,000 inbound WebSocket messages per session-hour**. Outbound fan-out (each message to 4 peers) is free.

### (a) Yjs over a Cloudflare Durable Object relay with WebSocket hibernation (recommended)

**Free-plan limits** ([DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)) **[doc]**:
- 100,000 requests/day.
- 13,000 GB-s duration/day.
- SQLite 5M rows read and 100,000 rows written per day; 5 GB stored.
- Only SQLite-backed DOs. Daily reset at midnight UTC.
- "If you exceed any one of the free tier limits, further operations of that type will fail with an error."

**How WebSocket traffic counts** **[doc]**:
- "A request is needed to create a WebSocket connection. There is no charge for outgoing WebSocket messages, nor for incoming WebSocket protocol pings."
- "For compute requests billing-only, a 20:1 ratio is applied to incoming WebSocket messages."
- "Each setAlarm() is billed as a single row written."
- From the [WebSockets best practices page](https://developers.cloudflare.com/durable-objects/best-practices/websockets/):
  - "Billable Duration (GB-s) charges do not accrue during hibernation."
  - "In-memory state is reset" on wake.
  - `serializeAttachment` holds at most 16,384 bytes per socket.
  - The runtime answers pings without waking the object.

**Cost at our scale** **[inference]**:
- Requests:
  - If the 20:1 ratio applies to the free daily count, 24,000 messages are about 1,200 requests, or 1.2% of the day.
  - If the free plan counts every message raw (the page does not say), it is 24% of the day per session-hour.
  - **Check this on the dashboard after the first real session.** In the raw case, raise batching to 500 ms or more.
- Duration: worst case, the DO stays awake the whole hour at 128 MB = 450 GB-s, about 3.5% of 13,000.
- Rows written: **0**, if the relay never calls `storage.*` and never sets an alarm.
- Drive saves: one elected saver writing at most every 10 s gives at most 360 `files.update` per hour. That is 18,000 units/hour, about 300/minute against 325,000 per user per minute. $0 on the Standard Tier.

**Relay design, write-frugal** **[inference]**:
- `idFromName(fileId)`, so there is one DO per file.
- The DO is a pure broadcaster: `acceptWebSocket`, plus `serializeAttachment({uid, name, canEdit, exp})`. It forwards every binary frame to all other sockets.
- No `ctx.storage`, no SQL, no alarms, and no Y.Doc held on the server. The existing `humanshaped-rooms` worker already uses `setWebSocketAutoResponse` and `acceptWebSocket` (`/Users/bhwilkoff/Documents/GitHub/humanshaped-site/tools/rooms/worker.js` lines 134 to 141). The new relay should *not* copy that worker's `storage.put` or `setAlarm` (lines 75 to 76, 183 to 186), which is the class of thing that burned rows before.
- Sync between peers, with no server document:
  - A joiner broadcasts y-protocols SyncStep1 (its state vector).
  - Each peer answers with SyncStep2 (the missing updates).
  - Duplicate answers are harmless, because CRDT merge is idempotent.

**Persistence back to Drive**:
- Elect one saver: the lowest awareness `clientID` among editors with `canEdit`.
- The saver writes after 5 to 10 s idle (30 s max) with `files.update?uploadType=media` (or multipart).
- On `pagehide` or leaving, any client with unsaved local changes does a final save.
- Every client polls `files.get?fields=version,modifiedTime,lastModifyingUser` every 30 to 60 s (5 units) to catch edits made outside the session.

**The bootstrap trap, the one real subtlety** **[inference]**:
- If two clients each build a Y.Doc from the same plain JSON, Yjs treats it as two independent inserts. You get duplicated slides and doubled text.
- Fixes, best first:
  1. Store the compacted Yjs state (`Y.encodeStateAsUpdate`, base64, usually a few times the JSON size) **inside the Drive file** next to the plain JSON, for example `{ ...session, "_sync": {"y": "<base64>", "hash": "<sha of the JSON>"} }`. Everyone loads the same CRDT history. If `hash` does not match the JSON (someone edited it outside the app), start a new epoch from the JSON with a new room key.
  2. Only the first client in an empty room seeds from JSON; everyone else waits for SyncStep2 from peers. This is racy when two people join at once.
- `appProperties` are too small for the Yjs state. Drive limits each property to 124 bytes for key plus value, which is general Drive knowledge and not re-checked here.

**Presence**: y-protocols Awareness over the same socket, carrying name, color, cursor (slide id and field), and the 30 s timeout. The DO can also send a roster built from attachments on join and leave, as draw.io's `clientsList`/`newClient`/`clientLeft` does.

**Failure modes and fallbacks**:
- **Daily quota reached**: further requests fail. Clients fall back to option (c), polling plus merge, and show "live editing paused". Nothing is lost, because Drive holds state and the Yjs state sits in the file.
- **DO eviction or hibernation**: there is no server state to lose; clients reconnect and resync from peers.
- **Saver crashes before saving**: other clients still hold the edits; the next elected saver writes.
- **Everyone closes at once**: up to one debounce window of edits can be lost unless the final `pagehide` save completes, so make the debounce short (5 s).
- **Token expiry mid-session**: see section 4.
- **Meet iframe**: WebSockets from the add-on iframe already work (open rooms use them).

### (b) y-webrtc with public signaling
- **[doc, community]** The default signaling servers (`wss://signaling.yjs.dev` and Heroku hosts) have recurring outage reports with no maintainer commitment ([forum](https://discuss.yjs.dev/t/is-the-public-signaling-server-that-ships-by-default-with-y-webrtc-still-working/1979), [forum](https://discuss.yjs.dev/t/https-y-webrtc-signaling-eu-herokuapp-com-seems-to-be-down-503-error/1370)).
- **[inference]** Free STUN only, with no TURN (TURN is not free at scale). Peers behind symmetric NATs or strict school and corporate firewalls cannot connect. Those are exactly the networks a classroom Meet call has.
- **[inference]** Self-hosting signaling in a DO costs about the same requests as (a) on join, and adds WebRTC's failure surface.
- **Cost**: $0 in theory. Presence comes from y-webrtc awareness. Persistence is the same saver scheme.
- **Verdict**: no. draw.io itself ships WebRTC off by default (`NO_P2P`).

### (c) Drive only: polling plus three-way JSON merge
- **Mechanism**:
  - Each client keeps a shadow (the last loaded file).
  - It polls `files.get?fields=version` every 3 to 5 s.
  - On change, it downloads the file and three-way-merges at field level: shadow vs. remote vs. local. Array items need stable ids. Strings use diff-match-patch when both sides edited the same field.
  - It saves after 2 to 5 s idle.
- **Cost [inference]**:
  - 5 clients × 20 polls/min × 5 units = 500 units/min.
  - Plus downloads of 200 units per remote change.
  - Plus about 6 to 12 saves/min across the room, at 50 units each.
  - Well under the 325,000 per user per minute limit, and $0.
- **Latency**: 3 to 10 s, which is not keystroke-synchronous.
- **Lost updates**: v3 has no If-Match, so two near-simultaneous saves can drop one. Use the v2 upload with If-Match (draw.io's path) or a post-save `version` check and re-merge.
- **Presence**: none without a socket. Writing heartbeats to Drive would create revisions and churn quota.
- **Verdict**: a good fallback and offline mode, not the primary path.

### Automerge instead of Yjs [inference]
It works the same way over the same relay. It has a larger WASM bundle and a less mature browser awareness story. Yjs (about 70 KB, mature `y-protocols`) fits a static GitHub Pages site better.

### Recommendation
**Option (a): Yjs over a stateless, storage-free, alarm-free Durable Object relay.**
- One elected client debounces saves to Drive.
- The Yjs state is embedded in the Drive file.
- **Option (c) is the automatic fallback** when the relay is unreachable or the daily quota is spent.
- Batch messages at 250 to 500 ms, and gate cursor and awareness traffic when alone (draw.io's `ALONE_GATE` idea).
- Watch the dashboard after the first session to learn whether the free plan applies the 20:1 ratio.

---

## 4. Admitting only people who can edit the Drive file

### Approach A: server check with the user's token
- **Flow**:
  1. The client opens the socket and sends its Google access token in the first message. Do not put it in the URL, so it stays out of logs.
  2. The Worker calls `GET https://www.googleapis.com/drive/v3/files/<fileId>?fields=id,capabilities(canEdit)&supportsAllDrives=true` with `Authorization: Bearer <token>`.
  3. The Worker admits the socket only if `capabilities.canEdit` is true, then stores `{canEdit, exp}` in the socket attachment.
- **Cost**: a 5-unit Drive call **[doc]** and one Worker subrequest; no DO storage.
- **[doc]** `capabilities.canEdit`: "Whether the current user can edit this file." ([v3 File](https://developers.google.com/workspace/drive/api/reference/rest/v3/files)). The [Open-with guide](https://developers.google.com/workspace/drive/api/guides/enable-sdk) itself says apps "should call the `files.get` method to check the user's permissions for a document."
- **Does drive.file allow it?**
  - **[doc]** `drive.file` covers files "that you open with an app or that the user shares with an app while using the Google Picker API". Access is per-file ([scopes guide](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)).
  - **[doc]** The Open-with `state` carries `ids`, `resourceKeys` and `userId`; `drive.install` is required for the Open-with menu.
  - **[inference]** So `files.get` on that file ID succeeds for a user who opened it via Open with, created it in the app, or picked it in the Picker.
  - **[inference]** The grant is per user. A collaborator who only has a shared link and never opened the file through our app (Open with or Picker) gets 404 under `drive.file` even though Drive would let them edit. The app must route every editor through Open with or the Picker once. draw.io has the same constraint, also on `drive.file`.
  - **[inference]** `resourceKey`: for link-shared files with a resource key, pass `X-Goog-Drive-Resource-Keys: <fileId>/<key>`.
- **Hardening [inference]**:
  - Optionally check that the token was issued to our OAuth client: `https://oauth2.googleapis.com/tokeninfo?access_token=...` returns `aud`/`azp`, `scope`, `expires_in`.
  - Never log or keep the token.
  - Access tokens last about 1 hour. Have clients send a fresh token over the socket before `exp`, and re-check; close the socket if they don't.
  - Read-only viewers (canEdit false) can be admitted as listen-only if wanted. The relay then drops their update frames and keeps their awareness frames.

### Approach B: draw.io's approach, no token leaves the browser
- **How it works**:
  - Store a random `channel` and `key` in the file's `appProperties` (private to our app) when the file is first saved by the app.
  - The room name is `fileId + channel`.
  - Every frame is AES-GCM encrypted with `key` via WebCrypto.
  - The relay forwards bytes it cannot read.
  - Anyone who can read the file through our app can join, and anyone else sees only noise. That is the `P2PCollab.decodeMsg` model quoted above.
- **Cost**: zero Drive calls on the server.
- **Weakness**: it admits viewers (they can read `appProperties`), so it gates on *read*, not *edit*. Rotating `key` after an editor is removed means rewriting the property.
- **Hybrid [inference, recommended]**: use B for confidentiality (the relay never sees session content) and A once at connect for the edit gate. Together they cost one 5-unit Drive call per connection and no storage.

---

## Doc-confirmed vs. inferred, at a glance
- **Confirmed**:
  - Realtime API dates and its non-Drive successors.
  - v3 has `version`, `headRevisionId` and `capabilities.canEdit`, and no `etag`; neither files.update page documents If-Match.
  - Watch limits (1 day for files, 1 week for changes, 1 h default, empty bodies, HTTPS with a valid certificate).
  - Drive unit costs, and that the Standard Tier never charges.
  - DO free-plan limits, outgoing messages free, 20:1 inbound ratio "for compute requests billing-only", no duration while hibernated, `setAlarm` = 1 row written.
  - `drive.file` is per-file and covers Open with and Picker.
  - draw.io's mechanism, read in source.
- **Inferred, worth testing**:
  - Whether the free daily request count applies 20:1 to WebSocket messages.
  - Whether v2 If-Match still works.
  - That `drive.file` access is per user, so each editor must open the file via the app once.
  - The bootstrap-duplication trap and the fix of embedding Yjs state in the file.
  - All cost arithmetic.
