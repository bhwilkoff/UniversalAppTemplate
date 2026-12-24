# The fleet kit

What a fleet repository runs: the collector and other tools (`tools/`), the page (`page/`), the merge and review rules (`policy/`), and the default skill marketplace (`plugins.json`).

The data lives in the fleet repository, not here. Point the tools at it with `FLEET_ROOT`.

## An app's numbers

`tools/readings.py` reads an app's published Pulse file (`pulse_data` in `fleet.json`) at each collection. It writes three things:

- `data/series/<app>.json`: every day ever read, committed. Pulse keeps about a month of most series, and this keeps them all.
- `data/numbers/<app>.json`: splits, reviews, crashes, posts, sitemaps, rising and falling searches, store tracks, scheduled runs that gave nothing, mentions, and which sources answered. It is published and never committed, so a review leaves the page when it leaves its source.
- `numbers` on each app in `data/fleet.json`: the first screen's row.

The rules:

- A source that was not read is never a zero. The page says "Not read" or "Not set up".
- A change names the days it is against, and appears only when both spans were read whole.
- Only a field named in `readings.py` is published. Nobody's name, device, or contact details are, and neither is a crash's message or a store's hand-written note, which can hold an account number.
- Apps sit side by side only on `MEASURES`, which one source counts the same way for every app. Stores are never added together.

An app's own series go in `fleet.json` as `pulse_series` (id, name, group, path, field) and `pulse_readers` (a source's plain name). Listing one publishes it.

When an app joins, recover its older days from its own commits once: `FLEET_ROOT=<fleet> python3 tools/readings_backfill.py <app> <checkout>`.

Tests are in `../tests/kit/`, on made-up apps.
