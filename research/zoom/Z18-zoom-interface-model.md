# Zoom's meeting window, in Zoom's words (Z18)

*December 10, 2026. Ben: "You need to get really clear on the language you
are using ... Zoom uses multiple tabs within the Zoom interface for the
different elements of the app. There is the meeting, which has all of the
videos of the people who are attending the session. There is whatever is
being shared by a particular user as a new tab within the interface. There is
also the sidebar, which is where you load apps and see the chat ... Zoom is
fundamentally different than Google Meet. We have to design human shaped for
the way that Zoom actually works."*

This file is the vocabulary for every Zoom decision. Read it first.

Ben, the same day: "I could be wrong on the language that Zoom uses for these
features. But you should get it right by researching and then designing for
that research." So the names below are **working names until Zoom's own
documentation confirms or replaces them**; each part gets Zoom's documented
name, with its source, once the research is in.

## The parts (observed in Zoom Workplace on macOS, December 10, 2026)

| Part (working name; Zoom's documented name to come) | What it holds | Seen |
|---|---|---|
| **Meeting tab** | the people's video: speaker or gallery | every client |
| **A share tab** | what one person shares, as its own tab beside the Meeting tab | a learner on the iPad saw "Displaying Ben Wilkoff's screen" when the host shared (tick 41) |
| **An app tab** ("My \<App\>") | an app's page, full size in the meeting window, opened by the app (`runRenderingContext` immersive); the host's own | host only; the iPad and web-client learners saw no such tab (tick 39) |
| **The sidebar** | apps (Apps), chat, and other panels; an app loads here by default; Expand (`<>`) widens it over the window; Pop out moves it to a window | desktop; on the iPad an app opens full screen over the meeting |
| **Share app** (`shareApp`) | shares the app's **sidebar copy** as the host's share tab, after Zoom asks the host to allow it | measured: it shared the leader's panel, not the app tab (tick 41) |

## Words not to use for Zoom

"Main stage", "side panel", and "activity" are Google Meet's. In Zoom work,
use Zoom's documented names for its parts (to be filled in below from the
research), and where Human Shaped's own words (the stage, the panel) are
meant, say which Zoom part holds them.

## What Zoom's documentation says (researched December 10, 2026)

Zoom's documentation names far less of the meeting window than the
interface shows. Where Zoom gives a name, it is used here; where it gives
none, the working name stays and says so.

| Part | Zoom's documented name | Source |
|---|---|---|
| The tabbed window | **"Single window with tabs"**, one choice of the **Meeting window view** setting: "One window for video, with an option to pop out tabs for shared content" (the other is **Dual window**; there is also "See shared content in side-by-side mode") | [KB0060612](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0060612) |
| The video tab, a share's tab, the "My \<App\>" tab | **no documented names**; working names stay: the video tab, a share tab, an app tab | not found in Zoom's docs or release notes 6.7-7.2 ([KB0061222](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0061222)) |
| The panel on the right | **the right panel** (6.7.0 moved host tools and settings "into the right panel"; 7.1.0 lets it split, and Breakout Rooms pop out) | [KB0061222](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0061222) |
| Apps in it | the **Zoom Apps panel** (More, then Apps) | [KB0062674](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0062674) |
| An app in the main window | `runRenderingContext` "changes the app's rendering context from the meeting sidebar to the **main meeting window**"; immersive "occupies the main meeting canvas"; host only; others come in through `sendAppInvitationToAllParticipants`; desktop 5.9.0 only | [SDK](https://appssdk.zoom.us/classes/ZoomSdk.ZoomSdk.html), [Layers](https://developers.zoom.us/docs/zoom-apps/guides/layers-using-api.md) |
| Sharing an app | `shareApp`: "Screenshare current app"; viewers get a share they cannot click; desktop, iOS, Android | [SDK](https://appssdk.zoom.us/classes/ZoomSdk.ZoomSdk.html) |
| Larger, or its own window | `expandApp` (desktop 5.6.7), `appPopout` (undock / "Merge Back to Main Window"; desktop 5.16.5) | [SDK](https://appssdk.zoom.us/classes/ZoomSdk.ZoomSdk.html) |
| Everyone in one live app | **Collaborate**: participants are brought "into the same page, state, or object"; late joiners prompted; anyone who cannot join gets "a screen-share of the initiator's app view"; desktop 5.10.0 only (participants can start it from 5.12.6); not on iOS; needs app review; "Breakout rooms do not support Collaborate or Layers" | [Collaborate](https://developers.zoom.us/docs/zoom-apps/guides/collaborate-mode.md), [iOS APIs](https://developers.zoom.us/docs/zoom-apps/guides/zoom-apps-apis-for-ios.md), [breakouts](https://developers.zoom.us/docs/zoom-apps/guides/breakout-rooms.md) |
| Mobile | Zoom Apps run once Mobile Client support is on; of the above, iOS has `shareApp` and invitations, not `runRenderingContext`, Collaborate, or `expandApp` | [mobile](https://developers.zoom.us/docs/zoom-apps/guides/mobile.md) |
| Web client | no official statement that Zoom Apps run there; treat web viewers as seeing only a share | [client support](https://developers.zoom.us/docs/build-flow/manifests/schema/zoom-client-support.md), [forum, 2022](https://devforum.zoom.us/t/the-zoom-apps-sdk-is-not-supported-by-this-browser/75653) |

Not found: what a host's share looks like as a tab for each viewer, whether
shares appear as tabs, and whether Collaborate opens as a tab or in the
right panel. (Third-party university pages say several shares at once are
chosen under View Options on desktop and that mobile shows only the most
recent share.)

## The model, plainly

One window: tabs along the top (video, plus content: a share, a whiteboard,
a host's app in the main meeting window), each of which can pop out; and the
right panel (Apps, Chat, Participants, Breakout Rooms, host tools), which can
split, where an app runs as each person's own copy and, on desktop, can
expand or pop out.

**The right panel is the only place every client has an app.** Everything
else an app can do (the main meeting window, Collaborate, expand, pop out)
is desktop only; phones, tablets, and the web client see shares.

What this means for a session's three things:
- **The leader's controls:** the leader's own copy in the right panel
  (expanded or popped out on desktop).
- **What everyone looks at together:** a share is the one thing every
  client shows. `shareApp` shares "the current app", which measured as the
  right panel's copy (tick 41), so whatever is shared has to be a copy that
  shows the stage, not the leader's controls.
- **Each learner's answering:** their own copy in the right panel, on a
  computer, a tablet, or a phone; never dependent on Collaborate or the main
  meeting window.
- **Web-client learners:** the share on screen, plus the room's link to
  answer in a browser.
