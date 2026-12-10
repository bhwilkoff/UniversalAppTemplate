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

## What Zoom's documentation says

*(Filled from the research in progress: the meeting window's structure,
where a Zoom App can live, what each participant sees and can switch to, and
the mobile and web client equivalents.)*
