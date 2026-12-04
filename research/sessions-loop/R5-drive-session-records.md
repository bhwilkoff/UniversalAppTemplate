# R5. A record of each run, inside the session's own Drive file

Research for Ben's December 4, 2026 decision: "I'd like to be able to have a
record within the single .humanshaped file for each time that the session has
been run ... I'm sure we can work out how to do versioning control and
collaboration via the built-in tools/APIs from Google Drive that do this for
other types of files." Read from Google's public docs on December 4, 2026,
and from our own code (`assets/my-drive.js`, `assets/plan.js`,
`assets/session-merge.js`). **Verified** means a Google page says it or our
code already does it in production. **Inferred** means it follows from those
pages but nobody has tested it yet.

## The short version

Drive has no built-in tool for two apps writing one non-Google file at the
same time. Google Docs merges edits because Docs is Google's own editor. A
file of our own type gets whole-file replacement and a version history,
nothing more. The Realtime API that once filled this gap was shut down on
January 15, 2019. So the safe route is the one `plan.js` already half
follows: **read, merge, write, and check afterward**, with each writer owning
its own section of the file. The panel owns `runs`, and the editor owns the
plan. Today `plan.js` would wipe out `runs` on its very next save, so the
editor has to be fixed first.

## 1. Detecting a conflicting write

- **There is no precondition for a write.** The v3 `files.update` reference
  lists no `If-Match`, ETag, or version parameter, and no headers at all
  ([files.update](https://developers.google.com/workspace/drive/api/reference/rest/v3/files/update)).
  The v3 File resource has no `etag` field. A developer asked this exact
  question for a `drive.file` JSON file on November 2, 2026, and got no
  answer from Google
  ([forum](https://discuss.google.dev/t/drive-api-v3-supported-if-match-contract-for-media-only-file-replacement/410305)).
  Verified.
- Google's *Drive MCP server* does take an `etag` and fails with
  `FAILED_PRECONDITION` on a stale write
  ([update_file](https://developers.google.com/workspace/drive/api/reference/mcp/tools_list/update_file)).
  That is a server for AI agents, though, not something a browser can call,
  and its Standard Tier allows only 5,000 requests a day per project. Not for
  us.
- **What we can read:** `headRevisionId`, `version`, `md5Checksum`, `size`,
  `modifiedTime`, and `lastModifyingUser`
  ([File resource](https://developers.google.com/workspace/drive/api/reference/rest/v3/files)).
  `drive.file` "works with all Drive API REST Resources" for files the app
  made or the person chose
  ([scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)).
  Verified: `MyDrive.meta` already reads `headRevisionId` and
  `lastModifyingUser`. Compare `headRevisionId` (or `md5Checksum`), not
  `version`. As `my-drive.js` notes, `version` also moves when nobody touched
  the contents.
- **The catch is the gap between checking and writing.** A check followed by
  a PATCH leaves a second or two in which another writer can slip in. The
  fix is to check afterward. Ask for `headRevisionId` back from the PATCH,
  then list revisions. If the revision just before ours is not the one we
  started from, someone wrote in between, and we merge their revision back
  in (see the algorithm below). Inferred.

## 2. Revisions

- **How long Drive keeps them:** older revisions are "typically preserved for
  30 days" but "can be purged earlier if a file has 100 revisions that aren't
  designated as 'Keep Forever'." The head is never purged. Up to 200
  revisions can be kept forever, and they count toward the owner's storage
  ([manage revisions](https://developers.google.com/drive/manage-revisions);
  [Drive Help](https://support.google.com/drive/answer/2409045?hl=en)).
  Verified.
- **Drive does not merge revisions.** Every upload of a binary file is a
  revision, and the guide only says Drive prunes old ones. Saving once a
  minute for an hour, plus the editor's saves a few seconds after each
  change, passes 100 revisions within a session or two. So Drive's history
  is a short undo trail, not an archive. Inferred from the numbers.
- **`keepRevisionForever=true` on `files.update`** pins the new head
  revision ([files.update](https://developers.google.com/workspace/drive/api/reference/rest/v3/files/update)).
  Use it on the final save of each run, so each run leaves one restore
  point. The cost: each pinned copy holds every run before it, so 50 runs at
  about 2.5 MB each comes to roughly 125 MB of the owner's storage. Inferred.
- **Downloading an old revision:** the guide says "You can only download
  blob file content revisions marked as 'Keep Forever'." For the conflict
  check above, that means setting `keepForever` on the other writer's
  revision before reading it, then unsetting it. Untested.
- **Drive's own Manage versions:** for a non-Google file, a person can
  download, keep forever, delete, or upload a new version. The Help page
  lists no one-click Restore. Restoring means downloading an old version and
  uploading it as a new one, which is fine because our file is plain JSON.
  Verified from the Help page, not tried on a `.humanshaped` file. The API
  may also show fewer revisions than the Drive interface does.

## 3. Options

| Option | Limit | Verdict |
|---|---|---|
| `appProperties` | 30 per app per file, 124 bytes per key plus value ([properties](https://developers.google.com/drive/properties)) | Only for tiny marks, such as `humanshapedRun` today or a `lastRunAt`. A run record cannot fit. |
| One run per revision | Purged after 30 days or 100 newer revisions; only 200 can be pinned; downloads need Keep Forever | Not a record. Runs would vanish. |
| Realtime API | Shut down January 15, 2019 ([announcement](https://workspaceupdates.googleblog.com/2017/11/committed-to-storage-apis-retiring.html)) | Gone. |
| **Plan plus a `runs` array, merged on write** | A whole-file rewrite each time; no atomic precondition | **Recommended.** |

**The file's shape:** keep today's top-level plan fields (`kind`, `version`,
`title`, `length`, `about`, `parts`), add `runs: [{ id, startedAt,
updatedAt, endedAt?, ... }]`, and keep any other top-level keys as they are.
Each writer owns one section. The editor owns the plan and never edits
`runs`. The panel owns `runs[id]` for the run it is in and never edits the
plan.

**Writing (shared by both writers, in `MyDrive` or `SessionMerge`):**

1. Read `headRevisionId`. If it equals `known`, our copy of the file is
   current. Otherwise download the file (`alt=media`) as `theirs` and set
   `known` to the new revision.
2. Merge:
   - **Plan:** run today's three-way `SessionMerge.merge(base, mine,
     theirs)`. The panel's `mine` plan is `theirs`, so this is a no-op for
     it.
   - **Runs:** take the union by `id`. For the same `id`, keep the copy with
     the later `updatedAt`. A writer only ever bumps `updatedAt` on its own
     run, so runs never clash.
   - **Any other top-level key:** take `theirs`.
3. PATCH the merged file with `fields=headRevisionId`, adding
   `keepRevisionForever=true` on a run's final save.
4. **Check afterward.** List revisions (`fields=revisions(id)`). If the
   revision just before ours is not `known`, someone wrote in between. Read
   that revision, merge it as `theirs` (step 2), and write again. Stop after
   three tries, then report "Not saved" and retry on the next tick.
5. Set `known` to the returned `headRevisionId` and `base` to the file we
   wrote.

Even if step 4 misses something, both writers keep their own section in
memory and write it again. The editor's merge brings back a plan change the
panel overwrote, because that change is still in the editor's `mine`. The
panel writes its whole current run every minute. The one case left is an
editor that saves and then closes its tab inside that one-to-two-second
gap. Step 4 covers that case. A later option is to have the panel hand its
run to the session relay (`session-live.js`) whenever an editor keeper is
present, so only one tab ever writes.

## 4. Quotas and cost

Costs per write: `files.get` for details is 5 units, `files.get?alt=media` is
200, `files.update` is 50, and `revisions.list` is 100. The limits are
325,000 units per minute per user per project and 1,000,000 per minute per
project ([quotas](https://developers.google.com/drive/api/v3/quotas)). One
save a minute costs about 155 units, or about 355 when the file changed.
That is about 0.1% of one person's limit. The Standard Tier "never produces
charges on a Google Cloud bill." The Drive API charges that begin April 1,
2027 apply to Scaled Tier projects past their daily allowance. Verified on
that page. Still to confirm: that our project is on the Standard Tier
(check the Cloud console's Quotas page). If it is, this stays $0.

## 5. Size and load time

`size` and `md5Checksum` come back in the details call (verified). A few MB
over `alt=media` should load in about a second on ordinary broadband
(inferred, not measured in the Meet panel). The panel does not need to
download the file every minute: it can keep its copy and re-read only when
`headRevisionId` has changed. Write `runs` without indentation. Today's save
uses `JSON.stringify(json, null, 1)`, which adds about 15% to the file.

## `plan.js` today: yes, it would erase `runs`

`whole()` rebuilds the file from scratch out of only `kind`, `version`,
`title`, `length`, `about`, and `parts`, and `fromFile()` keeps the same
fields. Every save, merged or not, therefore writes a file with no `runs`.
`SessionMerge.merge` does carry `theirs`'s extra keys
(`Object.assign({}, theirs, mine, ...)`). But `plan.js` then passes the
result through `fromFile()` and calls `whole()` again, which drops them.
Two more problems follow:

- The check `JSON.stringify(theirs) === JSON.stringify(base)` would fail
  every minute during a live run, so the editor would show "X saved too, and
  their changes are in" once a minute.
- `open-room.js`'s "Save to my Drive" overwrites `held.id` with a freshly
  built file. That erases `runs` too.

**The change that keeps unknown sections:**

1. In `plan.js`, keep `extra` = the file's top-level keys other than the six
   plan fields. Set it in `fromDrive()` from `x[0]`, and in `saveNow()`'s
   merge path from `theirs`, never from our own copy.
2. Have `whole()` return `Object.assign({}, extra, { kind, version, title,
   length, about, parts })`.
3. Compare only the plan fields in the `theirs`/`base` check, and say
   nothing when only `runs` changed.
4. In `SessionMerge.merge`, merge `runs` by `id` and `updatedAt` instead of
   letting `mine` win. Add a test in `tools/test/session-merge.test.mjs`
   where a run added by `theirs` survives a plan save.
5. Make `open-room.js`'s overwrite read and merge first, or create a new
   file instead of overwriting.

## What to build

1. Keep unknown keys in `plan.js` (`extra`), and merge `runs` by id in
   `session-merge.js` with a test. Ship this before any run record is
   written.
2. Add `MyDrive.write(token, id, mineFn)`: read, merge, PATCH, check
   afterward, and retry, as described above. Have the editor, the panel,
   and `open-room.js` all save through it.
3. Have the panel save its run into `runs[]` once a minute, only when
   something changed, and at the end with `keepRevisionForever=true`.
   Re-download the file only when `headRevisionId` has changed.
4. Test in real windows: an editor typing while the panel saves every 10
   seconds, then a forced interleave. Neither the plan nor the runs may
   lose a change. Also test whether downloading a revision really needs
   Keep Forever.
5. Confirm in the Cloud console that our project is on the Standard Tier
   (the $0 claim depends on it).
