# How Zoom Apps put content in front of everyone (Z17)

*December 10, 2026. Ben: "Presentations like the slides and main stage from
human shaped should be a core component of most Zoom apps, so we shouldn't be
making up the way to get it to all of the learners. We should research how to
best go about it and then implement that." Researched from Zoom's docs and the
vendors' help pages; forum and snippet sources are marked.*

## Zoom's mechanisms

| Mechanism | What each person sees | Clients | Source |
|---|---|---|---|
| **Share app** (`shareApp`, the app header's Share) | "Screenshare current app", optionally with sound: everyone sees the presenter's view of the app as a screen share; viewers can't interact | desktop 5.6.7+, iOS 5.10.6+, Android 5.14.0+; Guest Mode yes; any client that sees screen shares, web included | [SDK](https://appssdk.zoom.us/classes/ZoomSdk.ZoomSdk.html), [Zoom Support](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0059804) |
| **Collaborate** (`startCollaborate`, `joinCollaborate`) | each participant runs their own instance; the app syncs state from its own backend; by default (`shareScreen: true`) the host's view is screen-shared as a preview and to anyone who doesn't join | desktop 5.10.0+ only; not in breakout rooms or webinars (error 10090); turning it on needs app review | [Collaborate guide](https://developers.zoom.us/docs/zoom-apps/guides/collaborate-mode.md) |
| **Immersive** (`runRenderingContext`) | moves the app "to the main meeting window"; host only; others see it only if they accept `sendAppInvitationToAllParticipants` and run the app themselves | desktop 5.9.0+ | [SDK](https://appssdk.zoom.us/classes/ZoomSdk.ZoomSdk.html), [Layers guide](https://developers.zoom.us/docs/zoom-apps/guides/layers-using-api/) |
| **Invitations** (`sendAppInvitationToAllParticipants`, `showAppInvitationDialog`) | banner plus chat card; people must have the app or Guest Mode; mobile can open but not install apps | desktop, iOS, Android | [Zoom Support](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0059804) |
| **Web client** | no official statement that it runs Zoom Apps (measured: no Apps for a guest) | — | [client support schema](https://developers.zoom.us/docs/build-flow/manifests/schema/zoom-client-support.md) |

Measured by us (tick 39): Immersive filled the host's own window under a tab
"My Human Shaped Dev"; the iPad learner and a web-client learner saw only
tiles, as the SDK says.

## What established apps do

- **Slido:** host on desktop; each participant's Slido opens in their own
  sidebar from a notification (answering there); to show results large, the
  host screen-shares Slido's Present view. All Slido plans.
  ([Slido community](https://community.slido.com/slido-for-zoom-119/how-to-use-slido-for-zoom-2952))
- **Kahoot!:** the host's screen share shows the questions; players answer on
  a controller in their own Zoom side panel; no account; late joiners invited
  automatically. (search snippet of
  [Kahoot help](https://support.kahoot.com/hc/en-us/articles/1500010674741))
- **Wooclap:** host Invites, then Share Screen of the Wooclap window;
  students accept the invite and answer inside Zoom.
  ([Wooclap docs](https://docs.wooclap.com/en/articles/5226993-how-to-use-wooclap-in-zoom))
- **Mentimeter:** the presenter shares from the Apps menu; a voting view opens
  for participants. ([Mentimeter help](https://help.mentimeter.com/en/articles/5228027-mentimeter-app-for-zoom))
- **Poll Everywhere:** both install; participants answer in the Zoom window;
  mobile falls back to a browser. (a university guide)
- **Miro:** participants open the board in their own panel and can expand it;
  desktop only. (search snippet of Miro help)
- **Prezi Video:** content drawn into the presenter's camera (Layers camera
  mode), so everyone sees it as video, nothing to install.
  ([Prezi support](https://support.prezi.com/hc/en-us/articles/4402867046039-Using-Prezi-Video-for-Zoom))
- Nearpod and Pear Deck run outside Zoom (a link or code); Canva, Pitch,
  Classroomscreen have no in-meeting presenting app.

## The pattern they converge on

1. **Everyone sees the presenter's content as video**: a share of the app's
   view (Slido, Kahoot, Wooclap, Collaborate's default) or drawn into the
   presenter's camera (Prezi). The only route that reaches phones and the web
   client.
2. **Each person responds in their own instance**, opened by the host's
   invitation in their own side panel, synced by the vendor's backend to
   what is shown. Mobile works for apps already added; browser participants
   get a link or code to the same session.

For Human Shaped this matches the design closely: the stage is what everyone
looks at (shared to all), and the learner's panel is where they answer,
propose, show work, and ask (ADDON-DESIGN, the learner's panel). What it does
not give a viewer is pressing on the shared stage itself (answering on the
stage, drawing on the board, trying a classmate's app on their own stage);
those need each person's own instance (their panel, or their own app
expanded on desktop).
