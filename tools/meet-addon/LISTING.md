# Listing the Meet add-on publicly

*Written by Claude, awaiting Ben's review. Researched October 4, 2026.*

I want students on their own Gmail accounts to be able to use Human
Shaped inside a call, and a private add-on cannot reach them: it only
reaches accounts in humanshaped.org. So the add-on has to be listed
publicly on the Google Workspace Marketplace, which means Google reviews
it first. This is everything that listing needs, in the order you would
do it in one sitting, with the exact words and files for each field.

## Before you start: what only you can supply

- **Your legal name or the organization's**, as the developer, and a
  **physical address**. Google asks for both in the developer details,
  and /terms/ and /support/ name Learning is Change, Inc. The street
  address goes only in Google's developer form, never on the site (Ben,
  October 6).
- **A support email that someone reads.** The pages say
  meet@humanshaped.org today. If nobody reads it, give me the address
  that is read and I will change the pages.
- **Whether you are a "trader"** under EU law (selling to people in the
  EEA as a business). Human Shaped is free, so the honest answer is
  likely non-trader; it is a question Google asks and only you can
  answer.
- **Proof you own humanshaped.org** in Google Search Console (one TXT
  record at WordPress.com, where the DNS lives). Google's brand
  verification needs it for the consent screen.

## What Google checks

From [App review process and requirements](https://developers.google.com/workspace/marketplace/about-app-review):

- **Review takes time:** "App review typically takes several days."
  Plan for a few weeks, since a request for changes starts the clock
  again.
- **Visibility is permanent:** "Once you choose a visibility option and
  save the App Configuration page, you can't change your selection
  later" ([configure the SDK](https://developers.google.com/workspace/marketplace/enable-configure-sdk)).
  Public is the choice that reaches students. Unlisted is a kind of
  public listing that does not show in search; Google's pages do not say
  it skips review, so plan as if it does not.
- **Consent screen:** it must be **External** and **In production**, and
  the app must pass verification. With no sensitive scopes this is brand
  verification: a home page on a verified domain that describes the app
  and links the privacy policy, and the same privacy link on the consent
  screen ([OAuth app verification](https://support.google.com/cloud/answer/13464321)).
- **For every app:** the name matches the consent screen, is 50
  characters or less, and is not generic; the short and long
  descriptions differ; every link works; there are no obvious bugs and
  it is "not meant for testing purposes"; sign-in is asked for only
  once, and sign-out works; icons are "sized correctly, square, and have
  transparent backgrounds," in color.
- **For Meet add-ons:** the add-on works "even if third-party cookies
  are disabled"; it is responsive and "must not have horizontal scrolling
  within the iframe"; "When the user isn't already signed in, the add-on
  must present the One Tap sign-in prompt"; the logo is identifiable,
  and dark mode logos are set in the manifest.

## What still has to change before we submit

These are not listing work, and they are the honest risks to review:

1. **Sign-in.** Review asks for Google's One Tap prompt when someone is
   not signed in, and the Meet sign-in guide calls One Tap "strongly
   recommended" with a Google sign-in button as the fallback
   ([sign-in guide](https://developers.google.com/workspace/meet/add-ons/guides/sign-in-guide)).
   Human Shaped signs in with GitHub. The likely answer is to offer One
   Tap first and link the Google account to the person's GitHub
   sign-in on humanshaped.org once, in a small window (the guide's own
   advice for "other mechanisms"), but that is a change to how the hub
   signs people in, so it is a decision for you.
2. **Third-party cookies off.** The panel's sign-in uses the Storage
   Access API and then a small window that hands the sign-in back. That
   should work with third-party cookies blocked, but nobody has tried
   it in Chrome with them blocked yet.
3. **The panel's layout.** In the screenshots, the numbers on the
   activity row sit on top of the activity names (Queue, Checks). Review
   reads screenshots for being "hard to read," and the redesign of the
   panel (research/notes/run-of-show-design.md) will change these
   screens anyway, so take the screenshots again after it, with
   `python3 tools/mark/make_listing.py`.
4. **Not a work in progress.** Review turns down apps "meant for testing
   purposes." Submit once the redesigned teacher and student views have
   been through a real call with someone on a Gmail account.

## The files

`python3 tools/mark/make_listing.py` draws all of these from the site's
own pages and brand files (Chrome and macOS's sips are all it needs):

| File | What it is for |
|---|---|
| `listing/icon-32.png`, `icon-48.png`, `icon-96.png`, `icon-128.png` | Application icons. Google asks for 32 and 128 at least, and 48 and 96 when there is a web app. Transparent corners, in color. |
| `listing/banner-220x140.png` | The application card banner, 220 by 140. |
| `listing/screenshot-1-welcome.png`, `screenshot-2-question.png`, `screenshot-3-showing-work.png` | Screenshots, 1280 by 800 (the recommended size; up to 10 are allowed). The real main stage and side panel with sample data, labeled as sample data. |
| `listing/logo-light-512.png`, `logo-dark-512.png` | Meet's logos. The same files are at `assets/brand/meet-logo-light.png` and `meet-logo-dark.png`, which `deployment.json` now points to. |

## In one sitting, as meet@humanshaped.org

Each step names the screen and what goes in each field.

1. **Prove you own the domain.** In
   [Search Console](https://search.google.com/search-console), add the
   property humanshaped.org as a Domain, copy the TXT record it gives
   you into WordPress.com's DNS for humanshaped.org, and press Verify.
2. **Update the deployment.** In the Cloud console, Google Workspace
   Marketplace SDK, HTTP Deployments, open `human-shaped`, and replace
   its JSON with all of `tools/meet-addon/deployment.json` (it now names
   the light and dark logos). Save. *(The agent can do this step.)*
3. **Finish the consent screen.** Google Auth Platform:
   - **Branding:** App name `Human Shaped`; user support email (the one
     you chose above); app logo `listing/icon-128.png`; app home page
     `https://humanshaped.org`; privacy policy
     `https://humanshaped.org/privacy/`; terms of service
     `https://humanshaped.org/terms/`; authorized domain
     `humanshaped.org`; developer contact email (yours).
   - **Audience:** External, then **Publish app** to move it to In
     production. With no scopes, Google asks for brand verification;
     submit it from the Verification Center.
4. **App Configuration** (Marketplace SDK):
   - **App visibility:** Public. *This cannot be changed after saving.*
   - **Installation settings:** Individual + Admin Install, so a
     student or a teacher can install it themselves and a school's admin
     can install it for everyone.
   - **App integration:** **Google Workspace add-on** (there is no Meet-only option; the deployment's `meet` section makes it a Meet add-on), then **Deploy using cloud deployment resource** and choose `human-shaped`, not an Apps Script deployment ID ([Deploy a Meet add-on](https://developers.google.com/workspace/meet/add-ons/guides/deploy-add-on)).
   - **OAuth scopes:** only userinfo.email and userinfo.profile. The site's own Drive and Calendar permissions are asked for separately on its pages, so the add-on does not list them (Ben, October 28).
   - **Developer information:** developer name (your legal name or the
     organization's), developer website `https://humanshaped.org`,
     developer email (the one someone reads), trader status. As filed October 28: Non-trader, developer name Ben Wilkoff, developer email benwilkoff@gmail.com, website and application website https://humanshaped.org.
   - **Links:** terms `https://humanshaped.org/terms/`, privacy
     `https://humanshaped.org/privacy/`, support
     `https://humanshaped.org/support/`.
5. **Store listing:**
   - **Application name:** `Human Shaped`
   - **Short description** and **detailed description:** below.
   - **Category:** Teacher and Admin Tools (there is no plain Education category).
   - **Application icons:** the four `listing/icon-*.png` files.
   - **Application card banner:** `listing/banner-220x140.png`.
   - **Screenshots:** the three `listing/screenshot-*.png` files.
   - **Support links:** terms, privacy, and support, as above.
   - **Pricing:** Free.
6. **Publish.** Press Publish on the store listing. The listing shows
   as under review; Google writes to the developer email when it is
   approved or needs changes.

## The words

### Short description (under 200 characters)

> Run a Human Shaped cohort session inside Google Meet: this week's
> plan and timers, work people want to show, and questions for everyone,
> in the side panel and on the main stage.

### Detailed description

> Human Shaped is a free, five-week course for people who build software
> with AI for the people who will use it, not for profit. This add-on
> is how a session runs inside Google Meet.
>
> The side panel knows which cohort and week the call belongs to, from
> the call itself, so nobody picks anything by hand. A teacher sees the
> part of the session that is happening now and its timer, the work
> people asked to show, the questions they want to ask everyone, and the
> rooms each small group meets in. The main stage shows one thing at a
> time, large and calm: a welcome as people arrive, a question with its
> count of answers when the teacher chooses to show it, or someone's
> work while they talk about it.
>
> What it does not do matters as much. It never joins the call as a
> participant, and it never gives anyone a score or compares people. It
> asks Google for nothing beyond signing you in, and the only thing it
> reads from Google Meet™ is the call's meeting code. A leader can record a session with Human
> Shaped's recorder, which opens in its own window, only after saying so
> out loud and in the chat, and everyone sees that it is recording.
> Software then works out from that recording who spoke, for how long,
> and what was said, and a leader can read it all while each person
> reads their own words.
> Answers to questions are counted without names on the stage.
>
> Signing in uses your humanshaped.org account. Everything is free, and
> what you build in a cohort is yours.

### Privacy, in short (for anywhere the listing asks)

> Human Shaped reads only the call's meeting code from Google Meet, to
> find the cohort the call belongs to. It asks for no Google
> permissions and reads no Google account data. A session is recorded
> only when its leader starts the recorder, after telling everyone. What
> the hub keeps, who can read it, and how to delete it are on
> https://humanshaped.org/privacy/.

## Do the pages cover what review asks?

- **/privacy/** says what the add-on reads from Meet (only the meeting
  code), that it does not record or join the call, what is kept and for
  how long, how to delete it, and that nothing is sold. That covers
  "how your app accesses, uses, stores, and shares Google user data."
  **Gap:** the developer's legal name and address.
- **/terms/** covers the add-on and how to ask questions. **Gap:** the
  legal name and address (placeholders in comments).
- **/support/** covers where to ask and the add-on. **Gap:** a support
  address someone reads, if meet@ is not read.
- **The home page** links the privacy page, which brand verification
  asks for.

## Next edit, after the current review

The listing still describes cohorts only. Once Google has approved the current text, add that the tools work in any call with no account (ADDON-DESIGN.md, "Open rooms"), keeping the ™ rule and the trademark footnote.


## The November 30 update (draft for Ben)

*Written by Claude, awaiting Ben's review. Ben, November 30, 2026: "Can we update the Google workspace marketplace app/add on listing with new screenshots and information about what the add on can and does do?" Text in the App Details section goes to Google's manual review; the live listing stays up meanwhile. Every Google product name keeps ™, and the footnote names each one.*

### Short description (172 characters; the limit is 200)

> Teach in any Google Meet™ call with slides that move, questions everyone answers, votes on ideas, drawing together, and breakout rooms, all free and with no account needed.

### Detailed description

*Rewritten November 30 against BEN.md (LearningIsChange) and docs/maintaining/WRITING.md, after Ben: "Just make sure you are using my voice and tone document." Approved in substance: "the wording and ideas work as well as the shift to any call."*

> I lead cohorts that meet on Google Meet™ every week, and I wanted everything a session needs to live inside the call itself, so that the people in it stay the thing everyone is looking at rather than a second window open beside it. So, I built Human Shaped, and it now works in any call, whether or not you are part of a cohort, with no account at all.
>
> Open it in a call and press Start a session. You get slides with your own speaker notes, questions that folks answer in their own panel (counted on the main stage without names), a way for everyone to propose ideas and vote on them, a space to draw together, a shared workbook, breakout rooms, a clock, and reactions. You can put a website on the main stage so that each person in the call gets their own working copy to try, open a session you saved to your own Google Drive™, and move from one prepared session to the next without anyone leaving the call. Nothing from an open room is kept once the call ends.
>
> I wanted slides that bring in one idea at a time, because a slide that shows everything at once lets the room read ahead of the person who is talking. So, slides can be kinetic: each press of Next brings in one point with its own kind of motion, chosen from twenty-four of them (a path walked stop by stop, cards that turn over from before to after, circles that overlap, ideas placed on a grid). You edit a slide right where it is shown, on the main stage or on humanshaped.org, by typing over its words and choosing how it moves, and the side panel shows every slide as it finally looks, so that you can jump to any one of them.
>
> In a Human Shaped cohort, the side panel knows which session the call belongs to from the call itself. A leader sees the part of the session happening now and its clock, who is ready to show their work, the questions they prepared, and the breakout rooms, and puts one thing at a time on the main stage. A learner's panel follows along, and it is where they answer and see how long their room has left.
>
> What it never does matters just as much.
>
> It never joins the call as a participant, so no bot or AI sits in the call with you. It never gives anyone a score or compares people. And it never asks Google for more than it needs: signing in shares your name, email address, and profile picture, and the only thing it reads from Google Meet™ is the call's meeting code. It opens your Google Drive™ only when you choose a session saved there, and then only the files you open with Human Shaped. A leader can record a session with Human Shaped's recorder, which opens in its own window, but only after saying so out loud and in the chat, and everyone can see that it is recording.
>
> It is free, and what you build with it is yours.
>
> Google Meet™, Google Drive™, and Google Workspace Marketplace™ are trademarks of Google LLC.

### Screenshots (1280 by 800, from real calls, sample sessions only)

In `listing/2026-11-30/`, uploaded to the draft in this order:

1. `1-kinetic-slide.png`: Take turns (A spotlight moves) on the main stage, the leader's notes in the panel.
2. `2-go-to-a-slide.png`: Circles overlap on the stage, Go to a slide in the panel.
3. `5-slide-editor.png`: the slide editor on the main stage, a Four corners slide.
4. `4-open-room-website.png`: an open room with no account, a live website on the stage, every tool in the panel.
5. `3-board.png`: notes on the board, one with a vote (the four sample notes were deleted after).

How they were taken: each from Chrome's own window by its number (`screencapture -l`), never the screen and never bringing Chrome forward, after 25 seconds without browser actions so the agent's banner fades; the window sized so the page is exactly 1280 by 800. A counted question was left out: honest answers need several real people in the call.

### Status

Submitted for Google's review on November 30, 2026, after Ben chose "Submit as is" (his name and photo are in his Meet tile in each shot). The live listing stays up during review; the draft can't be edited until Google answers at benwilkoff@gmail.com.

### Decided

- Ben, November 30: any call first, cohorts after ("the shift to any call without having to use a human shaped cohort as the basis of the session"), and Google Drive™ named with its narrow permission.
