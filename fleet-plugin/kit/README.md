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

## Failed runs a day

`tools/failed_runs.py` counts, in every public repository of `fleet.json` and the fleet's own, the GitHub Actions runs whose final answer was failure, timed out, or startup failure. Days are the fleet's time zone. It keeps 90 days in `data/series/_failed_runs.json`. Each collection recounts from the day of the one before (at least three days, at most 14 back), and the first fills the two weeks before. It classifies at most 500 new runs at a time, says how many it left or could not read, and reads those days again.

- **Ours:** a step of ours failed, a job timed out, or a machine took the job and "Set up job" failed (a bad action reference). These count against the target, `failed_runs_target` in `fleet.json` (5 a day across the fleet when it is not set).
- **GitHub never started:** no bad job got past "Set up job", and no machine failed at it. Shown apart.
- A repository that could not be read is not measured for that day, never 0, and so is the fleet's total. One that answers 404 is gone or private: it is left out, history and all, and the error is recorded.
- A number read before the day ended says so: "as of 8:59 PM".

The first screen shows yesterday's number and 14 days of bars. Over the target, opening it says so, as does the worst app's page, for example: "6 failed runs yesterday, over the target of 5. Most: Two, Android Build." When a repository could not be read and the rest are already over, it starts "At least".

Tests are in `../tests/kit/`, on made-up apps.
