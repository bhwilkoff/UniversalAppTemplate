# Session relay

Passes edits between the people who have one Drive session file open in
`/plan/`, so they see each other's changes as they make them. Plan and
reasons: `research/drive-content-type/PLAN.md` ("Editing together").

- One Durable Object per Drive file id, `wss://humanshaped-sessions.benwilkoff.workers.dev/s/<fileId>`.
- **Stores nothing.** No storage writes, no alarms (the free plan's daily
  rows-written allowance is shared with every app on the account, and an
  alarm loop once used it up). Sockets hibernate; `ping` is answered by
  Cloudflare without waking the object.
- **Editors only.** The browser opens the socket with the subprotocols
  `['hs1', token]` (a header, never the address); before the socket opens,
  the Worker asks Drive for `capabilities.canEdit` on that file and the
  person's name, and answers 401 or 403 if they cannot edit, so no
  unchecked socket ever exists. (A first version checked a hello message
  after opening; closing silent sockets without an alarm proved
  unreliable.)
- **Cannot read sessions.** Edits arrive as `box`, sealed in the browser
  with AES-GCM and a key kept in the file's `appProperties`.
- **One keeper.** `here` lists who is here in arrival order; the first is
  the keeper, whose editor saves to Drive for everyone. If the relay is
  unreachable, every editor saves with merging (`assets/session-merge.js`).

Messages: `edit {box}`, `where {part}`, `saved {rev}`, `want`,
`state {box, to}` in; `here {you, people}`, `no {why}`, and the others'
`edit`, `where`, `saved`, `want`, `state` out (each with `from`).

Deploy: `tools/cf.sh wrangler --dir tools/session-relay deploy`.
Tests: `node --test tools/test/session-relay.test.mjs`.
