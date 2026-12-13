# Human Shaped in the room: research

Research for running Human Shaped as a standalone platform in a physical room: a projector or TV shows the main stage, and every person uses their own phone, tablet, or laptop. Written December 12, 2026. Every source below was read on December 12, 2026 unless marked otherwise. "Unverified" means I found the claim only in a secondary source, or the sources disagreed, or it comes from my own knowledge and was not rechecked today.

## Summary

- **The market is crowded and similar.** Mentimeter, Slido, Poll Everywhere, AhaSlides, Vevox, Wooclap, Pigeonhole, Kahoot, Pear Deck, Nearpod, Canva Live, and Sendsteps all join the same way (short code or QR at a branded URL, no account) and offer the same verbs (poll, word cloud, Q&A with upvotes, quiz). Their free tiers are deliberately cramped: 50 participants a month (Mentimeter), 100 per event and 3 polls (Slido), 40 students (Nearpod), 3 boards (Padlet), 5 active questions (Wooclap).
- **What they do well, and we should learn from:** zero-friction joining; anonymous by default, which reliably raises response rates; moderated Q&A with upvotes; a second facilitator seat for large rooms; results the presenter can reveal on cue; Mentimeter's richer kinds (2x2 grid, 100 points, pin on image).
- **The shared failures:** quiz-show framing that rewards speed (Kahoot names "stress due to time pressure" as a known downside); screens that show a chart and then move on, so results are never discussed; free-text clouds that count words rather than meaning; results locked in the presenter's account, with the learner getting nothing or an email.
- **The pedagogy is clear.** The strongest in-room evidence is peer instruction: answer alone, talk to a neighbor, answer again. Smith et al. (2009) showed discussion raises understanding even when nobody in the pair started with the right answer. Anonymous responding raises participation (Stowell and Nelson 2007: 100 percent with clickers against 76 percent hand-raising). Most other structures (gallery walk, spectrogram, 1-2-4-All) are well-loved practice with thin controlled evidence, so they should be offered as moves, not sold as proven.
- **The room's unique asset is bodies and neighbors, not sensors.** Web Bluetooth, Web NFC, in-page barcode scanning, vibration, and the Presentation API do not work in iOS Safari. Proximity should come from paper and the room itself: a QR on each table or seat, a code shown on a neighbor's screen, a group color everyone can see. What does work everywhere: camera capture through a file input, getUserMedia, WebSockets, wake lock (iOS 16.4 and later), BroadcastChannel, and WebRTC data channels.
- **The biggest technical constraint is scale on $0.** Supabase Realtime's free plan caps at 200 concurrent connections. A 300-person room needs either a Cloudflare Durable Object relay (free plan allows 100,000 requests a day, with incoming WebSocket messages counted at 20 to 1) or audience pages that connect only while a part is open.
- **Synthesis:** 22 components and moves (21 ranks, one tie), grouped under Follow up, Vote, Collaborate, and Make meaning together. The top five: Answer, talk, answer again; Turn to your neighbor (a pairing that uses the room); Your page from today (learner-owned recap); Look up (phones go quiet); Photo to the board.

---

## 1. Audience-interaction and presenting tools

### Comparison

| Tool | How people join | What the audience does | Presenter view and control | Free tier (as found) | What it does poorly |
|---|---|---|---|---|---|
| **Mentimeter** | menti.com plus code, QR, link | Polls, word cloud, open text, scales, ranking, 100 points, 2x2 grid, pin on image, Q&A with votes, quiz | Presenter or audience pace; Q&A moderation (approve before shown); results reveal; results link and audience email | 50 participants a month, with conflicting rules by account date (unverified) | Charts are the end of the move; word clouds; free-text at scale is unreadable; results live in the presenter's account |
| **Slido** | slido.com plus code or QR | Polls, Q&A with upvotes, quiz, word cloud | Strong Q&A moderation; works inside PowerPoint, Google Slides, Webex | 100 participants per event (counted cumulatively), 3 polls plus 1 quiz | Questions become a popularity contest; poll caps push upgrades |
| **Poll Everywhere** | pollev.com/name, text message (historically) | Multiple choice, open text, Q&A, clickable image, competition | Strong integration with slides and LMS; response visibility settings | Official FAQ says no audience limit on free under fair use; older pages say 25 or 40 (conflicting) | Only Q&A shows other people's answers on the audience page; "Competition" rewards speed |
| **AhaSlides** | ahaslides.com plus code or QR | Polls, quiz, word cloud, Q&A, spinner | Similar to Mentimeter | 50 live participants per session; 5 quiz and 3 poll slides | Game-show defaults (spinner wheel, leaderboards) |
| **Kahoot** | kahoot.it plus PIN | Timed quiz, points, podium | Host drives pace; leaderboard after each question | Kahoot Go: 10 personal, 40 classroom (free Business: 3) | Speed equals score; anxiety for some students (Wang and Tahir 2020) |
| **Vevox** | vevox.app plus ID | Polls, Q&A, quiz, surveys | Strong in higher education; anonymous by default | 100 participants; word cloud, open text, exports are paid (secondary) | Feature-gated free tier |
| **Wooclap** | wooclap.com plus code | 20-plus question kinds, brainstorm, find on image | LMS integration; works offline-ish via text message (unverified) | 5 active questions a month; 1,000 participants; no download | Monthly question cap makes it a sampler |
| **Pigeonhole Live** | code | Q&A, polls, surveys, chat | Event-agenda structure for conferences | 100 participants (help center); other sites say 500 or 1,000 (conflicting) | Built for conferences, not learning |
| **Pear Deck** | joinpd.com plus code | Answers on interactive Google Slides (draw, drag, text, choice); student-paced mode | Teacher dashboard with names is Premium; "Takeaways" sends each student their own slides and answers (from memory, unverified on current plan) | Free tier unclear; dashboard paid | Tied to Google Slides; K-12 surveillance feel |
| **Nearpod** | join.nearpod.com plus code | Lesson slides with polls, draw-it, Collaborate Board, quizzes | Teacher paces every screen; reports | Silver: 40 students per session; Collaborate Board basic | Locks screens; heavy content library framing |
| **Padlet** | link or QR | Post text, images, files on a wall; comments and reactions | Moderation, layouts (wall, grid, map, timeline) | 3 padlets total (Boards and Sandboxes) | Walls grow but are rarely synthesized; 3-board cap |
| **Miro** | board link | Sticky notes, voting, timer, frames | Presentation mode shows everyone the presenter's view; voting can start from a frame; changes in progress through April 2026 | Presentation mode on Free; voting on Free unconfirmed | Infinite canvas overwhelms phones |
| **FigJam** | file link | Stickies, stamps, voting session | Spotlight (bring everyone to me), timer on any plan | 3 FigJam files; voting may be paid (conflicting) | Anyone can control the timer; desktop-first |
| **Google Slides Q&A** | short URL shown on slide | Ask and upvote questions | Present questions on screen; history under Tools | Free with Google account; help page still live | Requires a Google sign-in for askers (from memory, unverified) |
| **Apple Keynote Live** | was a link | Watch slides remotely | n/a | Removed; Apple points to FaceTime | Gone, which is the lesson: platform features vanish |
| **Apple Freeform** | iCloud share | Shared canvas | No presenter controls found | Free with Apple ID | Apple-only; no audience mode |
| **Canva Live** | canva.live plus code or QR | Send questions and comments, upvote | Highlight a comment on screen; start only from desktop | Free (unverified) | Code length differs by page (6 or 8); chat only |
| **Sendsteps** | sendsteps.me plus code or QR | Polls, quiz, Q&A, word cloud | PowerPoint add-in | Freemium (unverified) | Same verbs as everyone |
| **ClassPoint, Wayground (formerly Quizizz), Curipod** | code | Quizzes and polls inside PowerPoint; gamified quiz; AI-generated lessons with writing feedback | | varies | AI-written lessons and feedback put copy in front of learners we would not show |
| **Bunkr, Ludus, Beekeeper** | | | | | I found nothing on Bunkr as a presenting tool. Ludus is a creative slide tool with polls (G2), no join details found. Beekeeper is a frontline-worker messaging platform, not an audience tool (from memory, unverified). |

Sources: Mentimeter free account help, https://help.mentimeter.com/en/articles/1258367-what-is-included-in-the-free-account; Mentimeter plans, https://www.mentimeter.com/plans; Slido community, https://community.slido.com/the-basics-205/how-many-participants-can-ask-questions-or-vote-in-polls-553; Poll Everywhere FAQ, https://www.polleverywhere.com/product/faq, and audience limits, https://support.polleverywhere.com/hc/en-us/articles/44235308703131-Audience-Size-Limits-in-Poll-Everywhere-2-0; AhaSlides free account, https://help.ahaslides.com/portal/en/kb/articles/what-is-included-in-the-free-account; Kahoot player limits, https://support.kahoot.com/hc/en-us/articles/115003072287; Vevox pricing, https://vevox.com/pricing/education-pricing; Wooclap pricing, https://docs.wooclap.com/en/articles/14402104-what-is-wooclap-s-pricing and https://docs.wooclap.com/en/articles/4839307-how-many-participants-can-join-my-wooclap-real-time-event; Pigeonhole plans, https://help.pigeonholelive.com/hc/en-us/articles/210001607-Understanding-Pigeonhole-Live-Pricing-Plans; Pear Deck dashboard, https://docs.goguardian.com/products/pear-deck/use-the-teacher-dashboard; Nearpod pricing, https://nearpod.com/pricing.md; Padlet plans, https://padlet.help/article/t0rudsk896-subscription-plans; Miro presentation mode, https://help.miro.com/hc/articles/34307373858450-Presentation-mode; FigJam timer, https://help.figma.com/hc/en-us/articles/4402269549591; Google Slides Q&A, https://support.google.com/docs/answer/6386827; Keynote Live removal, https://www.macrumors.com/2023/03/31/apple-removing-keynote-live-feature and https://support.apple.com/en-us/HT213540; Canva Live, https://www.canva.com/help/canva-live/; Sendsteps joining, https://support.sendsteps.com/portal/en/kb/articles/how-do-participants-join-my-session-3-3-2023; Mentimeter question kinds, https://help.mentimeter.com/en/articles/410474-2-by-2-grid and https://help.mentimeter.com/how-to-vote/rating-items-or-allocating-points; Poll Everywhere activity types, https://help.unlv.edu/TDClient/33/IT-Support-Portal/KB/ArticleDet?ID=2075; Curipod direction (competitor blog, biased), https://ahaslides.com/blog/curipod-alternatives/.

### What they do well

1. **Joining is one step.** A short code on a branded domain plus a QR on the first slide, no account. Sendsteps lets the presenter set a memorable code and the QR follows it. Canva requires the session start on desktop but anyone joins from any device.
2. **Anonymous by default.** Vevox and Mentimeter default to anonymous, and the evidence (section 2) supports that for participation.
3. **Moderated Q&A with upvotes.** Mentimeter's moderation holds questions until approved. Its large-event guide recommends keeping moderation on and adding a second person to watch questions (https://help.mentimeter.com/en/articles/14688132-using-mentimeter-at-large-events). Slido is the reference product here.
4. **Pace control.** Presenter pace (everyone sees the current item) versus audience pace (self-paced, as in Pear Deck's student-paced mode). Both are needed.
5. **Richer kinds than multiple choice.** Mentimeter's 100 points (spend a budget across options), 2x2 grid (rate each item on two axes, plotted), and pin on image; Poll Everywhere's clickable image. These ask people to make trade-offs, which is closer to thinking than picking.
6. **The presenter's view diverges from the projector.** Every serious tool separates what the room sees from what the presenter manages (incoming questions, a reveal button).
7. **Follow-up exists, thinly.** Mentimeter lets participants request the results by email after voting and lets the presenter share a view-only results link (https://help.mentimeter.com/en/articles/410572-share-your-results-after-the-presentation). Pear Deck's Takeaways gives each student a document of the slides with their own answers (unverified on current plans). That last idea is the closest to learner ownership.

### Shared failure modes

- **Quiz-show framing.** Kahoot, AhaSlides, Wayground, Poll Everywhere's Competition, and Slido's quiz score speed. Wang and Tahir's review of 93 Kahoot studies found positive effects overall but names "stress due to time pressure," "not having enough time to answer," and "fear of losing" (https://research.gold.ac.uk/id/eprint/39435). Speed rewards recall over reasoning, and leaderboards rank people.
- **Passive screens.** The audience page often shows only "Look at the screen" between items. Nearpod locks screens. The phone becomes a remote control with one button.
- **Results nobody discusses.** The chart appears, the presenter says "interesting," and moves on. None of the tools build in a discussion step after a result, though peer instruction's strongest effect comes exactly there.
- **Word clouds.** They show frequency, not importance; they split synonyms and misspellings; later answers copy earlier visible ones (https://er.educause.edu/articles/2011/3/twitter-wordle-and-chimein-as-student-response-pedagogies; Higdon et al. summary at https://derekbruff.org/?p=947).
- **Data locked in.** Results belong to the presenter's paid account. Exports (CSV, PDF) are often paid (Wooclap Starter cannot download; Vevox exports are paid per secondary sources). The learner, who made the answers, rarely gets them.
- **Free tiers as samplers.** Caps on participants, questions, or boards make the free tier a trial, which is exactly what Human Shaped's $0 promise can beat.
- **Platform fragility.** Apple removed Keynote Live with a support note. Anything built on one vendor's presenter feature can disappear.

---

## 2. Interaction types and pedagogy for a shared physical room

### What the evidence says

- **Active learning overall.** Freeman et al. (2014, PNAS) meta-analysis of 225 STEM studies: failure rates fell from about 34 to 22 percent with active learning (figures via secondary source https://cfde.emory.edu/_includes/documents/why-active-learning-emory-cfde.pdf; verify against the paper, DOI 10.1073/pnas.1319030111).
- **Feeling of learning is misleading.** Deslauriers et al. (2019, PNAS) found students in active sessions learned more but felt they learned less, reading effort as failure (https://pubmed.ncbi.nlm.nih.gov/31484770/). Design implication: tell people the effort is the point, and show them their own change (before and after), not a satisfaction rating.
- **Peer instruction (vote, discuss, revote).** Crouch and Mazur (2001): normalized gains on the Force Concept Inventory rose from 0.25 to 0.49 in the first semester of peer instruction (https://mazur.harvard.edu/publications/peer-instruction-ten-years-experience-and-results). Smith et al. (2009, Science 323:122): on hard questions, about 16 percent were right alone, 32 percent after discussion, and 54 percent on a new isomorphic question answered alone, showing understanding transferred, not copying; discussion helped even when no one in the group started out right (https://serc.carleton.edu/resources/40584.html). Mazur's sequence: answer alone without seeing results, try to convince a neighbor, answer again, then the instructor explains.
- **Anonymous versus named.** Stowell and Nelson (2007, Teaching of Psychology 34:253): response rates of 100 percent with clickers, 97 percent with response cards, 76 percent with hand-raising; clicker students reported more positive emotion, less anxiety, and more honest answers (https://derekbruff.org/?p=9). Anonymity to peers matters more than anonymity to the system.
- **Cold calling.** Dallimore, Hertenstein, and Platt (2012, Journal of Management Education) found that cold-calling increased voluntary participation and did not reduce comfort (summary at https://socialsciencespace.com/2012/11/how-cold-calling-warms-up-class-discussion; I could not read the paper; details unverified). The usual practitioner middle path is "warm calling": people answer on their phones first, then the leader invites someone whose answer was interesting, with consent.
- **Confidence.** Sparck, Bjork, and Bjork (2016, Cognitive Research) found confidence-weighted multiple choice improved performance on related new questions compared with standard multiple choice (https://link.springer.com/article/10.1186/s41235-016-0003-x). Confidence tiers prompt metacognition (https://openpublishing.library.umass.edu/pare/article/2919/galley/3162/download). No study I found tests it inside live polling specifically.
- **Retrieval and spacing.** Testing beats restudying at two days and one week, not at five minutes (Roediger and Karpicke 2006, https://pubmed.ncbi.nlm.nih.gov/16507066/); spacing beats massing (Cepeda et al. 2006, Psychological Bulletin). This is the research case for follow-up questions days after a session.
- **Backchannels.** Small studies report more questions asked and a better sense of community, plus complaints that the stream distracts from the speaker (https://pmc.ncbi.nlm.nih.gov/articles/PMC3996399; https://epub.ub.uni-muenchen.de/14917/1/bry_14917.pdf). No learning-outcome evidence.
- **Dot voting.** Nielsen Norman Group names choice overload, choice imbalance, and social bias (https://www.nngroup.com/videos/dot-voting-problems/). Visible votes anchor later votes; the common fix is to hide dots until everyone has placed them (practice, unverified by a controlled study).
- **Gallery walk, spectrogram, fishbowl.** Widely used; I found no controlled classroom studies (https://www.sessionlab.com/methods/human-spectrogram; the Liberating Structures Folding Spectrogram pairs people from opposite ends, https://www.liberatingstructures.com/folding-spectrogram). Treat as craft.

### The moves, and what each needs

| Move | What happens | Evidence | Phone plus projector adds | Needs only humans? |
|---|---|---|---|---|
| Answer, talk, answer again (peer instruction) | Private answer, neighbor talk, second answer, then reveal both | Strong | Hidden first answers, the shift chart, pairing people who disagreed | Works with cards, but the shift is invisible without tech |
| Think-pair-share, turn and talk | Think alone, talk to a neighbor, share out | Moderate, widely used | A prompt and timer on every phone; saving what the pair concluded | Yes |
| 1-2-4-All (Liberating Structures) | 1 min alone, 2 in pairs, 4 in fours, then all | Practice | Each stage's notes saved; foursome merges ideas into one list on one phone; the "all" step shows each group's one idea | Yes |
| Stand and vote (spectrogram) | People stand along a line from agree to disagree | Practice | Phones record where each person stood, so the room's spread is kept; fold pairs by position | Yes, and better without phones |
| Gallery walk | Groups post work; everyone walks and comments | Practice | Photo of each poster to the board; comments on phones attach to the right poster by QR | Yes |
| Fishbowl | Inner circle talks, outer circle listens and notes | Practice | Outer circle posts observations live; leader brings one in | Yes |
| Back channel and parking lot | Questions held for later | Small studies | Upvoted questions; the parking lot carries into the follow-up page | Sticky notes work |
| Cold call, warm call | Leader invites a named person | Mixed | Leader sees answers first and invites someone whose answer moves the talk, with a "happy to share" toggle | Yes |
| Anonymous versus named | Who sees your name | Strong for anonymous to peers | Per-part setting shown as a component (a mask or a name chip), not a sentence | n/a |
| Confidence | Say how sure you are | Moderate | A sureness slider on every answer; the projector shows right-and-sure versus right-and-unsure | Fist-to-five works |
| Sentiment pulse | How is the pace | Weak | A quiet always-on "too fast / fine / lost" on phones the leader sees privately | Hand signals |
| Word cloud | Single words aggregated | Weak | Only if followed by clustering and talk | n/a |
| Affinity clustering | Group notes by theme | Practice | Everyone drags notes into clusters on their own phone; the projector shows the merged result | Sticky notes are better for tactile groups |
| Dot voting | Spend dots on options | Practice, bias risk | Hidden until all placed; budget per person | Stickers |
| 2x2 placement | Place items on two axes | Practice | Everyone places each item; projector shows the spread, not just the mean | Tape on a wall |

---

## 3. Capabilities only possible in the same room

### What browsers can do without an installed app (late 2026)

| Capability | iOS Safari | Android Chrome | Use in the room | Source |
|---|---|---|---|---|
| Web Bluetooth | No (Safari opposed) | Yes | None we can rely on | https://caniuse.com/web-bluetooth |
| Web NFC | No (Safari opposed) | Yes, only NFC phones | None we can rely on; but an NFC tag can hold a URL, which both iPhone and Android open natively with no web API | https://caniuse.com/webnfc |
| BarcodeDetector (scan QR inside the page) | Disabled by default since 17 | Yes | Use the native camera app to open QR URLs; in-page scan needs a JavaScript decoder such as jsQR (unverified performance) | https://caniuse.com/mdn-api_barcodedetector |
| Camera photo via file input (`capture`) | Yes | Yes | Photo of paper or whiteboard to the board, no permission prompt beyond the camera | From my knowledge, widely deployed; not rechecked today |
| getUserMedia (live camera, mic) | Yes, HTTPS and a user gesture | Yes | Live document camera from a phone to the projector | From my knowledge; not rechecked |
| Screen Wake Lock | Yes since 16.4; Home Screen web apps fixed in Safari 18.4 (March 31, 2025) | Yes | Keep the audience page awake during a part | https://caniuse.com/wake-lock; https://developer.apple.com/documentation/safari-release-notes/safari-18_4-release-notes.md |
| Vibration | No | Yes | Never the only signal; Android-only nudge | https://caniuse.com/vibration |
| Fullscreen API | Partial (iPhone limited to video; iPad elements) | Yes | Projector laptop goes fullscreen; phones should not need it | https://caniuse.com/fullscreen (iPhone detail from my knowledge) |
| Presentation API (second screen from a page) | No | Yes (Chromium) | Not for phones; the projector should just be a browser on its own URL | https://caniuse.com/mdn-api_presentation |
| Remote Playback API | Yes for media (AirPlay) | Yes for media (Cast) | Video only, not a stage | From my knowledge; unverified today |
| BroadcastChannel | Yes since 15.4 | Yes | Sync two tabs on the leader's laptop (stage tab and control tab) | From my knowledge; not rechecked |
| WebRTC data channels | Yes | Yes | Peer links between phones, but venue Wi-Fi often blocks them (section 4) | From my knowledge |
| mDNS or local network discovery | No | No | Browsers cannot find nearby devices on the same network | From my knowledge |

**Conclusion:** nothing proximity-based works on iPhones from a web page. Proximity has to come from the physical room: printed codes, codes on neighbors' screens, colors people can see, and where people stand.

### Room-only capabilities, judged

| Capability | How to do it with a browser | Verdict |
|---|---|---|
| Nearby pairing with no typing | Each phone shows a large pair QR. A neighbor scans it with the native camera; the URL carries a pair token that opens the same session page already signed in to the room. Or both type the 3-digit number shown on the other's screen. | Build. Works on every phone. |
| Groups formed by who is near | A QR card on each table or seat row (`/r/CODE?t=7`). Scanning joins table 7. Table cards are printable from the session page. | Build. Cheapest real proximity. |
| Find your group by color | Every phone in group 3 fills with the same color and a large shape (for color-blind safety). People hold phones up and walk to their color. | Build. Room-only, delightful, simple. |
| Phone as response card | Phone shows a huge A, B, C, or D, or a color with a shape, to hold up. Combines the honesty of a show of hands with a record. | Build as a mode of multiple choice. |
| Pass the mic token | One phone at a time holds "the floor"; it shows a large "You have the floor" and the projector shows that person's name (if named) and their text. Passing is a tap on the next person's pair QR, or the leader hands it. | Build later; medium. |
| Phone as pointer | Gyroscope pointer on the projector. DeviceOrientation needs a permission prompt on iOS (from my knowledge, unverified). | Skip. Novelty; laggy on venue Wi-Fi. |
| Phone as a second screen of your own work | The phone always shows "yours": your answers, your notes, your group's board slice, even when the projector shows the room's. | Build. Core principle, not a feature. |
| Photo of paper or whiteboard into the board | File input with camera capture, auto-crop optional, posted as a card on the board, credited to the person or group. | Build. Turns paper back into shared, kept work. |
| Audience movement (position voting) | People stand on a line; each taps where they stand on a slider (or the leader photographs the line). Projector shows the spread kept for later. | Build as a small "Where I stand" kind. |
| Physical objects scanned | QR stickers on objects or posters (gallery walk). Scanning opens comment on that item. | Build with gallery walk. |
| Silent room signal | All phones show the same full-screen state: a color, a countdown, "Find your group," "Back together." | Build. One broadcast message. |
| Look up cue | Every phone goes dim and shows only "Look up" (or an icon) while the leader speaks; inputs are disabled. | Build. Directly serves attention. |
| Presenter remote on the leader's phone | Leader's phone is a controller: next, reveal, start timer, open part, see incoming questions, see the pulse. | Build. High value. |
| Presenter notes on the phone | Controller shows notes and the next slide. | Build with the remote. |
| Room-wide timers | A timer started by the leader shows the same countdown on the projector and every phone; computed from a server start time, not per-device counting. | Build. Small. |

---

## 4. Connectivity and venue realities

- **Client isolation.** Conference and campus Wi-Fi commonly isolates clients, so phone-to-phone WebRTC fails; it is named as a standard WebRTC failure case (https://developers.telnyx.com/docs/development/webrtc/js-sdk/how-to/configure-network-firewall). Design rule: every phone talks to the server over HTTPS or WebSocket (port 443). No peer links in the critical path.
- **Bandwidth.** Slido recommends 5 to 10 Mbit/s per 100 in-person participants and estimates 5 MB per participant per day (https://community.slido.com/about-slido-32/internet-connection-requirements-for-slido-442). Vevox warns that everyone responding at the same moment is the load risk and asks for dedicated bandwidth (https://www.vevox.com/getmedia/27b2b8c9-41b4-4d35-97a1-8d8bad6a66e3/Vevox-WiFi-and-Connectivity-guidelines_Feb2019.pdf). Keep the audience page tiny: no frameworks, no images by default, text and SVG.
- **Cellular fallback.** Many attendees will use cellular, which eases the venue network. The join slide should not depend on venue Wi-Fi; put the Wi-Fi name and password on the same slide as the code (Slido's advice).
- **Captive portals.** A phone stuck behind a captive portal opens nothing. Mitigation: the join URL must be short enough to type, and a fallback says "on cellular? this works too." Show the code before the session starts so people sort it out early (Mentimeter's large-event advice: joining takes longer than expected).
- **Presenter machine.** Wired network for the projector laptop where possible; a phone hotspot as backup (Slido).
- **Scale on $0.** Supabase Realtime free: 200 concurrent connections, 100 messages per second, 2 million messages a month (https://supabase.com/docs/guides/realtime/limits; https://supabase.com/docs/guides/realtime/pricing). A room of 300 exceeds it, and one fan-out message to 300 clients counts as 300 messages. Options: (a) Cloudflare Durable Objects on Workers Free, one object per room holding WebSockets with hibernation; 100,000 requests a day, incoming WebSocket messages counted 20 to 1, outgoing free (https://developers.cloudflare.com/durable-objects/platform/pricing; https://developers.cloudflare.com/changelog/2025-04-07-durable-objects-free-tier). This is the strongest $0 path for big rooms; check current limits before building. (b) Audience pages poll a Worker every few seconds while a part is open and hold no socket otherwise (cheap, slower). (c) Batch answers and aggregate on the server, so the projector receives counts, not every answer.
- **Offline-tolerant audience page.** Queue answers locally (IndexedDB) and send when the connection returns; show a small "saved, sending" state; never lose a typed answer. A service worker caches the shell so a reload in a dead zone still opens.
- **Low-bandwidth mode.** Text-only by default; photos compress client-side before upload; the board on phones shows a list, the projector shows the canvas.
- **Accessibility.** Projectors wash out color: use high contrast, large type (the projector is read from 15 meters), and never encode a choice by color alone (pair each color with a shape and a letter; use a color-blind-safe palette such as Okabe-Ito). No flashing: WCAG 2.3.1 sets three flashes a second as the limit; the room signal should fade, not blink. Audience pages must work with VoiceOver and TalkBack, announce state changes (part opened, timer ended) through live regions, and never require dragging (offer tap-to-place for sort, rank, 2x2). Physical moves (stand on a line, walk to your color) need a seated equivalent on the phone.
- **Privacy when the screen is public.** The projector is a public display. Default to no names on the projector; show names only when the person chose to. Never show a person's free text with their name without consent. The leader's control phone can see more than the projector. Photos of people should not be posted to the board by default (photos of paper are fine).

---

## 5. Follow-up after the session

### What tools send now

- **Mentimeter:** view-only results link for anyone, participant email of results after voting, Excel and PDF export, embed (https://help.mentimeter.com/en/articles/410572-share-your-results-after-the-presentation; https://help.mentimeter.com/en/articles/410888-let-your-audience-download-your-presentation-results).
- **Slido, Vevox, Wooclap:** presenter analytics and exports, often paid; participants get little.
- **Pear Deck Takeaways:** each student gets a copy of the slides with their own responses (unverified on current plan). This is the best existing model.
- **Padlet, Miro, FigJam:** the board persists at its link, but synthesis never happens and the free caps (3 boards) force deletion.
- **Kahoot:** reports for the host; the player keeps a score.

### What a learner-owned version looks like

1. **"Your page from today."** One link per person per session, opened from their own device (no email needed, since they joined with that device; email or GitHub sign-in can claim it later). It holds: every answer they gave, their first and second answer where they changed, their notes, photos they took, the room's results beside their own, the questions left in the parking lot and the leader's answers to them.
2. **The learner can take it.** Export as Markdown and CSV, or save to their own Drive or GitHub repository (Human Shaped already writes to private per-person repos). No vendor lock.
3. **The learner can delete it.** Consistent with Human Shaped's account deletion rules.
4. **Spaced questions.** Two to three days later and again a week later, one question from the session comes back (Roediger and Karpicke; Cepeda). The person answers it without notes, then sees their in-room answer. Delivered through the channel they chose (GitHub notification, calendar, email), never as a streak.
5. **The room's shared record.** The board and the clusters the room made, frozen and readable, credited to groups, not ranked.
6. **The leader's version.** Same data aggregated, plus what changed between first and second answers, which questions went unanswered, and the pulse over time.

---

## 6. Synthesis: what Human Shaped should build for the room

**Ranking logic:** learning value first (evidence plus fit with the four values), then how much the room uniquely enables it, then cost. Global rank numbers run across all four groups.

**Key:** Room-only = needs everyone in the same room. Reuses = builds on an existing Human Shaped part (the question kinds multi choice, scale, words, short answer, rank, dots, marks, sort; propose and vote; board; workbook; breakouts as rooms). New = no current equivalent. Sizes: small (days), medium (one to two weeks), large (more).

**Shared foundation (build first, not ranked):** a room session at a short URL with a code and QR; a projector view, a leader controller, and an audience page; one realtime channel per room (Supabase for rooms under about 150; a Durable Object relay for larger rooms); offline answer queue; anonymous by default with a per-part name setting shown as a component. Medium to large.

### Vote

**1. Answer, talk, answer again** (Reuses multi choice, scale, rank; Room-only in its pairing step)
- Leader opens a question. Audience answers alone with a sureness slider; nobody sees results. Leader says "find someone who answered differently." Everyone answers again. Projector reveals both rounds side by side and the shift.
- Teaches: reasoning out loud, changing your mind for reasons, calibration of confidence (Smith et al. 2009; Sparck et al. 2016).
- Tech: two rounds on one question row; hidden-until-reveal flag; optional "pair with a different answer" matching that shows each person a neighbor's table or color. Supabase channel or Durable Object.
- Size: medium.

**6. Hold it up** (Reuses multi choice; Room-only)
- Leader asks; each phone becomes a big letter with a color and shape to hold up. People look around the room before anything is shown on the projector. The answers are recorded too.
- Teaches: seeing that others disagree before a chart flattens it; honest commitment in public, with the record kept.
- Tech: a display mode of the existing multi choice part. No new backend.
- Size: small.

**9. Where I stand** (New kind; Room-only)
- Leader reads a statement; people physically stand on a line from one wall to the other, then tap their spot on a slider. Projector shows the spread. Optional fold: phones pair people from opposite ends to talk.
- Teaches: positions are a range, not two sides; talking across difference (Folding Spectrogram).
- Tech: a scale variant with a "fold pairs" step; seated equivalent built in.
- Size: small.

**12. Spend your dots, hidden until all are in** (Reuses dots and propose and vote)
- Audience spends a fixed budget across proposals; dots stay hidden until the leader reveals, avoiding anchoring.
- Teaches: trade-offs; a group priority that reflects private judgment.
- Tech: hide flag on the existing dots part.
- Size: small.

**15. Two axes** (New kind, related to marks)
- Each person places each item on a 2x2 (for example, effort and impact). Projector shows every placement as a cloud per item, not just the average, so disagreement is visible and discussable.
- Teaches: judgment on two dimensions; the room sees where it disagrees.
- Tech: tap-to-place (no drag required), aggregated as point clouds. New part kind.
- Size: medium.

### Collaborate

**2. Turn to your neighbor** (New; Room-only)
- Leader starts a pair or group step. Each phone shows a pair code and QR. Neighbors scan or type each other's code, and the two phones join one shared note for the step. Groups of three or four join the same way, or by the table QR.
- Teaches: think-pair-share and 1-2-4-All with the pair's thinking kept, not lost.
- Tech: pair token issued by a Worker; a small shared note on the realtime channel. Works on every phone, no Bluetooth or NFC.
- Size: medium.

**4. Photo to the board** (Reuses board; Room-only value)
- Groups work on paper or a whiteboard, then one person photographs it; the photo lands on the room's board as a card credited to the group.
- Teaches: keeps the tactile thinking of paper and makes it shared and permanent; gallery walk becomes possible.
- Tech: file input with camera capture, client-side compression, storage in the free Supabase bucket or the leader's own Drive; board card type "photo."
- Size: small to medium.

**5. Table groups** (Reuses breakouts as rooms; Room-only)
- Leader prints table cards from the session page; each card's QR puts people in that table's group. Breakout steps then open per table with no shuffling.
- Teaches: the people beside you become a working group; groups follow how the room is actually seated.
- Tech: printable page with QR codes; table parameter on the join URL mapped to existing breakout rooms.
- Size: small.

**8. Find your color** (New; Room-only)
- Leader forms groups (by table, by answer, or mixed by answer for disagreement). Every phone fills with its group's color and shape; people hold phones up and walk to their group.
- Teaches: movement and mixing; groups formed on purpose (for example, mixed by answer to Answer, talk, answer again).
- Tech: one broadcast message; color-blind-safe palette with shapes and letters.
- Size: small.

**11. Gallery walk** (Reuses board and words or short answer; Room-only)
- Groups post their work (photo or note) and each poster gets a QR. People walk the room, scan a poster, and leave a comment or a question. At the end each group reads its comments.
- Teaches: giving and receiving feedback on real work; moving, looking, responding.
- Tech: per-card QR and comments on board cards.
- Size: medium.

**14. Workbook in the room** (Reuses workbook)
- During pair or solo steps, the workbook page for this session is open on each phone; it keeps the person's own writing.
- Teaches: private reflection that belongs to the learner.
- Tech: existing workbook, opened from the room session.
- Size: small.

**18. The floor** (New; Room-only)
- One phone at a time holds the floor. Its screen says so; the projector shows what that person typed (named only if they choose). Leader passes it, or the holder taps the next person's pair code.
- Teaches: turn-taking; a quiet person can share typed words read by the room without speaking.
- Tech: single-holder token in the room state.
- Size: medium.

### Make meaning together

**3. Look up** (New; Room-only)
- Leader taps Look up; every phone dims to one icon and inputs pause. When the leader taps Back, phones return to the open part.
- Teaches: attention to each other; phones serve the room instead of competing with it.
- Tech: one broadcast state; wake lock released while dimmed.
- Size: small.

**7. Leader's phone as remote** (New)
- Leader's phone controls the projector: next, open part, reveal, start timer, form groups, Look up. It also shows notes, incoming questions, the pace pulse, and who has answered (counts, not names).
- Teaches: frees the leader to walk the room and listen, which is where in-room teaching happens.
- Tech: a controller page signed in as leader; commands over the room channel; BroadcastChannel if the stage and controller are tabs on one laptop.
- Size: medium.

**10. Sort into themes together** (Reuses sort and board)
- After everyone writes notes (words or short answer), each person drags or taps a share of the notes into clusters on their own phone. Projector shows the merged clusters, with the notes people disagreed on marked. The room names the clusters by talking, and the leader types the names.
- Teaches: affinity clustering; meaning comes from people grouping ideas, not from word counts.
- Tech: distribute notes so each person sorts a subset; merge by co-occurrence on the server or a Worker. No AI clustering or AI labels shown to learners.
- Size: large.

**13. Room clock** (New; Room-only value)
- Leader starts a timer; projector and every phone show the same countdown computed from a server start time, ending with a fade, not a flash.
- Teaches: shared pace for pair and group steps.
- Tech: start time in room state; client renders.
- Size: small.

**16. Ask and lift** (Reuses words or short answer plus propose and vote)
- An always-available question box; people lift others' questions; the leader sees them on the remote and brings one to the projector when it fits. Unanswered ones go to the follow-up page.
- Teaches: questions as a shared agenda; the parking lot does not vanish.
- Tech: existing propose and vote with a moderation hold.
- Size: small.

**17. Pace pulse** (New)
- A small, always-present control on audience pages: too fast, fine, lost. Only the leader sees the live mix.
- Teaches: lets the room steer the leader without anyone having to interrupt.
- Tech: last-value-per-person in room state; decays over time.
- Size: small.

**19. Before and after** (Reuses scale, multi choice)
- The same question at the start and end of a session. Each person sees their own change; the projector shows the room's.
- Teaches: makes learning visible to the learner, countering the Deslauriers "felt like less" effect.
- Tech: link two parts as a pair.
- Size: small.

### Follow up

**2 (tie). Your page from today** (New; uses all parts)
- After the session, each person's device holds a link to their own page: their answers (both rounds), notes, photos, the room's results beside theirs, the parking lot, and the leader's replies. Export as Markdown and CSV, save to their Drive or repository, delete.
- Teaches: reflection on one's own thinking; the learner owns what they made.
- Tech: a device token at join that can be claimed by sign-in later; a Worker renders the page from stored rows.
- Size: medium.

**20. Come back to it** (New)
- Two to three days and one week later, one question from the session returns through the channel the person chose. They answer without notes, then see their in-room answer.
- Teaches: retrieval and spacing (Roediger and Karpicke 2006; Cepeda et al. 2006).
- Tech: a scheduled Worker (Cron Triggers on the free plan) sending a GitHub notification, calendar entry, or email; no streaks, no scores.
- Size: medium.

**21. The room's record** (Reuses board)
- A frozen, readable copy of what the room made together: the board, clusters with their names, the spread of positions, credited to groups, never ranked.
- Teaches: a shared artifact people can return to and build on in the next session.
- Tech: snapshot of board state at end; public or cohort-only link chosen by the leader.
- Size: small.

### Ranked list at a glance

| Rank | Name | Group | Room-only | Reuses or new | Size |
|---|---|---|---|---|---|
| 1 | Answer, talk, answer again | Vote | Pairing step | Reuses | Medium |
| 2 | Turn to your neighbor | Collaborate | Yes | New | Medium |
| 2 (tie) | Your page from today | Follow up | No | New | Medium |
| 3 | Look up | Make meaning | Yes | New | Small |
| 4 | Photo to the board | Collaborate | Mostly | Reuses | Small to medium |
| 5 | Table groups | Collaborate | Yes | Reuses | Small |
| 6 | Hold it up | Vote | Yes | Reuses | Small |
| 7 | Leader's phone as remote | Make meaning | No | New | Medium |
| 8 | Find your color | Collaborate | Yes | New | Small |
| 9 | Where I stand | Vote | Yes | New | Small |
| 10 | Sort into themes together | Make meaning | No | Reuses | Large |
| 11 | Gallery walk | Collaborate | Yes | Reuses | Medium |
| 12 | Hidden dots | Vote | No | Reuses | Small |
| 13 | Room clock | Make meaning | Mostly | New | Small |
| 14 | Workbook in the room | Collaborate | No | Reuses | Small |
| 15 | Two axes | Vote | No | New | Medium |
| 16 | Ask and lift | Make meaning | No | Reuses | Small |
| 17 | Pace pulse | Make meaning | No | New | Small |
| 18 | The floor | Collaborate | Yes | New | Medium |
| 19 | Before and after | Make meaning | No | Reuses | Small |
| 20 | Come back to it | Follow up | No | New | Medium |
| 21 | The room's record | Follow up | No | Reuses | Small |

### Deliberately left out

- **Points, timers that score, leaderboards, podiums, streaks.** Speed over thinking; ranks people.
- **Word clouds as an endpoint.** Allowed only as raw input to Sort into themes together.
- **AI-written summaries, cluster labels, or questions shown to learners.** Labels come from the room's talk.
- **Bluetooth, NFC, gyroscope pointer, ultrasound pairing.** Do not work in iOS Safari or are unreliable; paper and neighbors do the job.
- **Phone-to-phone WebRTC in the critical path.** Venue Wi-Fi blocks it.
- **Locked screens.** The audience page always shows the person's own work, never only "look at the screen."

### Open questions for Ben

1. Default identity in the room: anonymous to the room and named to the leader, or anonymous to both until someone claims their page?
2. Large rooms: build the Durable Object relay now, or cap rooms at about 150 on Supabase until a large event is booked?
3. Photos: store in Supabase's free bucket (shared quota) or in each leader's own Drive (consistent with session recordings)?
4. Follow-up channel when a person never signs in: device-only page, or an optional email field at the end?
