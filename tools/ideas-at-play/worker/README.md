# humanshaped-ideas

Keeps Ideas at Play's model list current with no one asking (Ben, December 3,
2026: "Daily is probably fine, but I don't want to have to keep asking about
updating the database").

- A timer (`*/10 8-9 * * *` UTC) reads ideasatplay.org's home page and fifteen
  model pages a run (a free Worker may make 50 requests a run), oldest first,
  so every model is read again each day. State lives in KV `IDEAS`, key `state`.
- `GET /catalog` is the list the picker reads (`assets/model-picker.js`),
  shaped like `assets/ideas-at-play.json`, which stays as the fallback.
- `GET /copy/<slug>?v=N` is a shareable model's own file at the version a
  session names, cached a day, so every stage in a call runs the same one.

Deploy: `tools/cf.sh wrangler --dir tools/ideas-at-play/worker deploy`.
Test a run locally: `npx wrangler@4.170.0 dev --test-scheduled --local`, then
`curl "localhost:8787/__scheduled?cron=*/10+8-9+*+*+*"`.
`tools/ideas-at-play/catalog.py` still rebuilds the fallback file and copies.
