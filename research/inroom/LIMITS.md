# Cloudflare free-plan limits for a room of about 150 phones

Read December 12, 2026 from Cloudflare's own pages: Durable Objects pricing
(developers.cloudflare.com/durable-objects/platform/pricing/), Durable Objects
limits (.../platform/limits/), Workers limits
(developers.cloudflare.com/workers/platform/limits/), and the WebSockets best
practices page (.../durable-objects/best-practices/websockets/). Re-read them
before a large event; the numbers change.

## Verified figures

| What | Free plan figure | Source |
|---|---|---|
| Durable Object requests | 100,000 a day | DO pricing |
| Durable Object duration | 13,000 GB-s a day | DO pricing |
| Incoming WebSocket messages | Billed at 20 messages to 1 request | DO pricing |
| Outgoing WebSocket messages | Not billed | DO pricing |
| Idle, hibernation-eligible object | Not billed for duration | DO pricing |
| SQLite rows written | 100,000 a day | DO pricing |
| SQLite rows read | 5 million a day | DO pricing |
| SQLite storage | 5 GB in total for the account | DO pricing |
| Worker requests | 100,000 a day, resetting at midnight UTC (Error 1027 past it) | Workers limits |
| Worker CPU time per HTTP request | 10 ms | Workers limits |
| Durable Object CPU per request or message | 30 seconds by default; the limits page says each incoming request or message resets it | DO limits |
| One object's request rate | Soft limit of 1,000 a second | DO limits |
| WebSocket message received by an object | 32 MiB | DO limits |
| Serialized socket attachment | 16,384 bytes | WebSockets page |
| Durable Object classes | 100 per account on Free | DO limits |
| Worker subrequests | 50 per invocation | Workers limits |

## Not verified

- **Maximum WebSockets per object.** Cloudflare's WebSockets page gives no
  number ("thousands of clients per instance"); a search summary of the API
  reference said 32,768 for the hibernation API, and I did not read that page
  itself. Our own cap is `MAX_SOCKETS = 600` (worker.js), far under either.
- **Whether the 10 ms Worker CPU limit applies to a Durable Object's message
  handling on Free.** The DO limits page says Durable Objects follow the Workers
  per-invocation limits but states 30 seconds. A broadcast to 150 phones is
  one JSON build and 150 sends; the load test is what shows whether it trips.
- **Whether the 50-second `ping` auto-response is counted as an incoming
  message.** The pricing page does not say. The estimate below counts it, the
  safe side.
- **Whether storage's per-object limit is 1 GB or 10 GB on Free.** The pages
  disagree. A room keeps well under 1 MB, so it does not matter here.
- **Bandwidth.** Neither page states a cap on WebSocket bytes on Free.

## What 150 phones for 90 minutes consume

Assumptions, each generous: every phone connects 3 times (reconnects after a
locked screen), asks `/join` twice, sends 60 real messages (answers, reactions,
ideas, votes, name), and its client's `ping` goes every 50 seconds
(assets/room-client.js), which is 108 pings in 90 minutes.

| Item | Count | Daily limit used |
|---|---|---|
| WebSocket upgrades (Worker plus object) | 150 x 3 x 2 = 900 | 0.9% |
| `/join` (Worker, plus the miss, alias, and room objects) | 150 x 2 x 4 = 1,200 | 1.2% |
| Real incoming messages, 20 to 1 | 150 x 60 / 20 = 450 | 0.5% |
| Pings, if counted, 20 to 1 | 150 x 108 / 20 = 810 | 0.8% |
| Leader (about 600 messages), ready, end, pairing | about 100 | 0.1% |
| **Total** | **about 3,500 requests** | **about 3.5%** |
| With a 3x safety margin | about 10,500 | about 10.5% |

Duration: an object holds 128 MB, so 0.125 GB. Awake for the whole 90 minutes
(5,400 s) that is 675 GB-s, or 5.2% of 13,000; hibernation makes real use lower.
SQLite rows written: a save at most every 5 seconds is at most 1,080 in 90
minutes plus per-photo and per-drawing rows, about 1% of 100,000.

Outgoing bytes are not billed. A phone is sent about 880 bytes per room
broadcast (LOADTEST.md has the measured numbers), so a long session of 1,000
broadcasts is about 1 MB a phone and 130 MB for the room.

**Result.** One 150-person session uses roughly 3.5% of the day's requests,
10.5% with a 3x margin, and about 5% of its duration. On the free plan one such
session a day is comfortable and two or three still fit; the daily request
number is shared with every other use of the rooms Worker (Meet and Zoom rooms,
the site's `/join` calls), so check the dashboard before a big event. A tenfold
crowd (1,500) would cost about 35,000 requests in one session and is where the
plan needs the paid tier or a split of rooms.
