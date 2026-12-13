# Load test result, December 12, 2026, 9:25 PM

150 phones against the separate test Worker (humanshaped-rooms-test), 3 rounds of ask, answer, react, run from the owner's Mac over home broadband.

- Joined: 150 of 150 in about 3.8 seconds. Connection failures: 0. Missed the question: 0. Missed the settled summary: 0.
- Ask to phone latency: p50 238 ms, p95 293 ms, max 324 ms (450 samples).
- Last answer to settled summary: p50 244 ms, p95 293 ms.
- Per phone over the whole run: about 37 KB received in about 64 messages (p50).
- Exit code 0. Production Worker untouched; the test Worker holds no real room and may be deleted.

Not run: 300 phones (the edge), a venue Wi-Fi run, or a Cloudflare dashboard read of requests and duration afterward (LIMITS.md estimates 3.5 percent of the daily requests for 90 minutes).

## 300 phones, December 13, 2026, 10:15 AM
Test Worker redeployed with the code of commit 5e20b7189 (version ae33e205). 300 phones, 3 rounds of ask, answer, react, from the owner's Mac. Joined: 300 of 300 in about 6.9 seconds. Connection failures: 0. Missed question: 0. Missed settled summary: 0. Ask to phone latency: p50 181 ms, p95 210 ms, max 217 ms (900 samples). Last answer to settled summary: p50 162 ms, p95 232 ms. Per phone: about 37 KB and 61 messages (p50). Exit 0. Not measured: the Cloudflare dashboard after the run, venue Wi-Fi, or more than 300.
