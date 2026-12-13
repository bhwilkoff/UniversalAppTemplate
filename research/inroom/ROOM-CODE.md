# A shorter room code (December 12, 2026, 8:05 PM)

Ben: "6 numbers is a terrible way to do a room code. Can you research a way to make the code much shorter with letters and numbers?"

## What others do
Jackbox: four letters, typed at a fixed address (sources agree; exclusions and profanity filtering not found). Mentimeter: six digits (a blog says; expiry reports conflict, four hours to 48 hours idle). Kahoot: a numeric PIN, length not confirmed. Everyone also offers a QR code or link, which is how most people actually join; the typed code is the fallback for the back row and for people without a camera ready.

## What the code has to do for us
- Name one room among the few rooms live at once (a code lives at most a day; erased when the room ends).
- Be read off a projector across a room and typed on a phone, by people who are not looking at the keyboard.
- Never spell a word (no accidents on a projector).
- Not be a way to wander into someone's room by guessing.

## Recommendation: four characters, no vowels, no look-alikes
Alphabet of 26: the consonants B C D F G H J K M N P R S T V W X Z (18, dropping L, Q, Y) plus the digits 2 to 9 (8). Four characters give 26^4 = 456,976 codes (the six digits give 900,000 but need 50 percent more typing).
- No vowels, so no words. Digits 2 to 9 only, so no 0/O or 1/I/L confusion. No Y or Q or L.
- Case does not matter (typed as the keyboard likes; stored upper case); spaces and hyphens ignored; shown as two pairs, "K7 M2", large.
- Why not three characters: 26^3 = 17,576; fine for a handful of rooms, but a stranger's guess hits a live room about 0.3 percent of the time per try at 50 live rooms. Four characters: about 0.01 percent. We want guessing to be pointless.
- Guessing protection either way: the join lookup counts misses per network address per minute and refuses after about twenty; a room's answers are never sent to anyone who is not in it, and the host is protected by the key.
- Old six-digit codes still resolve for a day (the longest an alias lives), then the old form is dropped.
- The QR code remains the main way in; the short code is the fallback.

## Decision log
Built from this note, same day. Ben's request quoted in the commit.
