# Load test for a room in person

`tools/rooms/loadtest.mjs` opens N phones (150 by default) against a **test**
copy of the rooms Worker, joins them as attendees in one room in person, has
them answer a question and react, and reports how long a change by the leader
takes to reach each phone, who failed to connect, and the bytes each phone
received. It refuses any address that is not `humanshaped-rooms-test*.workers.dev`
or localhost, so production (`humanshaped-rooms.benwilkoff.workers.dev`) cannot
be loaded by this tool.

## Deploy the test Worker (Ben, or an agent with his go-ahead)

`tools/rooms/wrangler.test.toml` is a second deployment under the name
`humanshaped-rooms-test`: the same `Room` and `Diag` classes, its own bindings
and migration tags (`test-v1`, `test-v2`), and `ORIGINS` set to the load tool's
origin alone. From the repository root:

    tools/cf.sh wrangler --dir tools/rooms --config wrangler.test.toml deploy

The deploy prints the address, `https://humanshaped-rooms-test.<account>.workers.dev`.
Nothing here touches the production Worker or its objects. Delete the test
Worker afterward in the Cloudflare dashboard (or leave it; it costs nothing and
holds no real room).

## Run it

    node tools/rooms/loadtest.mjs --url https://humanshaped-rooms-test.<account>.workers.dev

Other options: `--phones 150` (up to 300), `--rounds 3`, `--code aaa-bbbb-ccc`
(a new code each run by default), `--ramp 20` (milliseconds between phones
walking in), `--wait 10000` (how long to wait for everyone before counting the
rest as missed). The report is JSON on standard output and progress lines are
on standard error. Exit code 0 means every phone joined and heard every change;
2 means some did not; 1 means it refused or could not start.

A run at 300 phones, to find the edge (it should still pass the room's cap of
600 sockets):

    node tools/rooms/loadtest.mjs --url https://humanshaped-rooms-test.<account>.workers.dev --phones 300 --rounds 3

Needs Node 22 or later (the built-in `WebSocket`).

## Reading the report

- `connectionFailures` and `failureReasons`: phones that never opened or never
  got a welcome. Should be 0.
- `askLatencyMs`: from the leader's `ask` to each phone's receipt of the
  message carrying the question. The room sends at most one broadcast per
  150 ms, so about 150 ms is the floor; plus the network.
- `settleLatencyMs`: from the last answer sent to each phone's receipt of a
  summary counting every answer.
- `missedQuestion` and `missedSettle`: phones that never heard within `--wait`.
- `bytesPerPhone`, `messagesPerPhone`: everything a phone received over the run.
- `floatsSeen`: reaction floats that reached phones.

Pass bar to judge by (a proposal; Ben decides): no failures, no missed phones,
`askLatencyMs.p95` under 1,000 ms, and after the run the Cloudflare dashboard
showing requests and duration well under the free plan (LIMITS.md).

## What the tests prove, and what they do not

`tools/test/rooms-loadtest.test.mjs` runs the tool's own code against the
Worker's real `Room` class with a stand-in for the network, and has a negative
control for the refusal of production. It proves the protocol and the report;
it does not prove Cloudflare's behavior at 150 sockets, which is what a run
against the deployed test Worker is for.

## Measured on the broadcast (slim view, December 12, 2026)

A fixture of 150 attendees with names, 40 answers, 10 ideas, and a six-choice
question: each phone was sent 7,678 bytes per room broadcast before and is
sent 878 now (89% smaller). The leader is sent 10,588. Test:
`tools/test/rooms-slim-broadcast.test.mjs`.
