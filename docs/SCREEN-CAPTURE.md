# A current picture of every screen

`fleet-plugin/scripts/shots.py` takes them, proves each one is the screen it says it is, and keeps one
current set for each app. No model runs in it. `roster.py` says which pictures are owed (Decision 076);
there is no second list.

**Built now:** pages and views on the web at 375 and 1440 wide, and TV web. Native screens, dialogs, and
the audit are not built: they are listed in each app's `owed`, and `status` says so.

## Use it

```bash
python3 SHOTS setup            # once: Pillow, and the private words it refuses
python3 SHOTS check            # every screen has a route, or says why not
python3 SHOTS run --lane web   # take what the code changed
python3 SHOTS status --why     # current, stale, refused, never; for each device
python3 SHOTS sheet "view ledger"
python3 SHOTS pull | publish
```

`SHOTS` is `fleet-plugin/scripts/shots.py` in the template, or the same path in the installed fleet
plugin. Run it in the app's folder. It takes pictures of what is committed, never of the working tree.

## Where the pictures are

The app's public repository, branch `screens`: `README.md` shows every picture by screen, and
`manifest.json` holds each one's commit, time, words, and last failed try. The branch is one commit with no
history, replaced by a push that names what it replaces. A refused push stops the run; it is never worked
around. A copy is in `~/.humanshaped/shots/<app>/`.

## An app's `tools/shots.json`

`shots/routes.py` has the format. A `page X` opens its own path and a `view X` opens `app.web.views`, so
many routes are only the words to expect. Every route has an `expect` that only its own screen says.
`owed` may only shrink, and a new screen arrives with a route or a reason in `cannot`.

- `app.web.stub`: a script that runs before the page's own, standing in for its server with invented data.
- `app.web.network`: `true` when the page needs public data or pictures. Otherwise the browser reaches only
  this computer.
- `app.web.block`: addresses a picture does without.

## Rules

- A picture is published only from the local web server or a capture build whose id ends in `.shots`, so
  a person's own data cannot reach it. Never publish a picture another way.
- A picture that fails a check is never kept: not in front, a script error, wrong shape, blank, an error
  message, words that are not the screen's, a twin of another screen, or a private word.
- Three failed tries for one version of a screen, an hour and then a day apart, and it is reported, not tried
  again until the code, the route, or the fixture changes.
- On GitHub, `reusable-shots.yml` checks a pull request and takes pictures on a push and once a day.
