# Submitting Human Shaped Sessions for Production review

**December 29, 2026: Zoom sent the app back with three notes.** The answers, the new
address, and the current release notes are in `RESUBMIT-2026-12-29.md`, which
replaces the release notes below.

**December 15, 2026: the app now runs at zoom.humanshaped.org** (CNAME added, Cloudflare certificate active, all five dashboard URLs changed). The dashboard still asks to regenerate the authorization URL. Background: the app moved to zoom.humanshaped.org (a Cloudflare
Pages project with one CNAME at WordPress.com) so that Zoom verifies only
humanshaped.org. The old workers.dev address keeps working during the move.
Every URL below already names the new address; change the dashboard only after
zoom.humanshaped.org answers.

Draft by Claude, awaiting Ben's review; nothing filed. Rewritten December 14,
2026 after reading every page of the Production dashboard in Ben's Chrome
(read only: nothing was typed, uploaded, ticked, or saved). Reading Zoom's
developer agreement, confirming the information is true, and pressing Submit
are Ben's.

Each field is marked:

- **Done**: already filled in the dashboard; leave it.
- **Change**: filled, but it needs the new text given here.
- **Add**: empty, and Zoom requires it (the Publish page lists it).
- **Decide**: yours to choose.

**Filled in by Claude in Ben's Chrome, December 14, 2026 (Ben: "can you fill
in everything so that I only have to hit the submit button?"), each read back
after saving:** both icons, the long-description sentence, Industry vertical
(Education), the video Worker's allow-list reason, the three unused APIs
unticked (now 30 APIs and 5 events), the scope description, the at-rest
security answer, the new architecture.png, and a new Privacy-policy.pdf (built
from privacy/index.html). Left for Ben: the Education follow-up (K-12 or Higher
Education), the five EU fields and the EU box, the deploy, the agreement, and
Submit. Zoom also shows "regenerate the authorization URL" after any change;
that only refreshes the beta-test link, and is not needed to submit.

Before that pass, Zoom's Publish page said two things block Submit: App Information (App
icon, Industry category) and EU & discoverability (five fields). Everything
else is done or a correction.

## Before the dashboard: two commands on your Mac

1. Deploy the Zoom Worker (the docs wording, the security header, and the
   student-page fix are in git but not live):

   ```
   cd ~/Documents/GitHub/humanshaped-site && git pull && cd tools/zoom-host && npx wrangler deploy
   ```

   Then open Human Shaped from Apps in a meeting and press Start a session
   once. If anything fails to load, tell me what it said and I will undo the
   change for you to deploy again.

2. Make a fresh privacy-policy PDF (the one uploaded in Technical Design says
   "meeting number"; the page now says "meeting's ID"), once the site shows
   the change:

   ```
   "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless --print-to-pdf="$HOME/Desktop/Privacy-policy.pdf" https://humanshaped.org/privacy/
   ```

Files below live in `research/zoom/submission-drafts/` on the `site` branch.

## Build your app

### Basic information
| Field | State | Value |
|---|---|---|
| Developer contact | Done | Ben Wilkoff, meet@humanshaped.org, Developer |
| How the app is managed | Done | User-managed |
| App credentials | Done | Production client ID 77F_xCB6STGnOGkrPENngA, client secret |
| OAuth redirect URL | Done (December 15, saved and read back) | https://zoom.humanshaped.org/zoom/ |
| Deauthorization URL | Done (empty, optional) | The app stores no Zoom data, so there is nothing to remove on uninstall |
| Strict mode, subdomain check | Done (off) | Leave |
| OAuth allow list | Done (Zoom builds it from both redirect URLs; the Development tab's redirect and Home URL were moved too, so the workers.dev entry is gone) | https://zoom.humanshaped.org/zoom/ |

### Access
| Field | State | Value |
|---|---|---|
| Event subscription, RTMS auto-start, Plugin SDK | Done (all off) | The app subscribes to no events |

### Surface
| Field | State | Value |
|---|---|---|
| Home URL | Done (December 15, saved and read back) | https://zoom.humanshaped.org/zoom/ |
| Domain allow list (24 domains) | Done (December 15) | `humanshaped-zoom.benwilkoff.workers.dev` replaced with `zoom.humanshaped.org`, which Zoom now marks Allowed with no reason needed |
| Domain allow list, video Worker reason | Done (changed December 14) | For `humanshaped-video.benwilkoff.workers.dev`, replace "Our Worker that keeps a video playing in step for everyone in the meeting." with: `Our Worker that plays a video a member shared from their own Google Drive, because Drive refuses another site's player.` The other 23 match SUBMISSION-CHECKLIST.md section 3. |
| Products | Done | Meetings only |
| Waiting rooms | Done (off) | Leave |
| Zoom App SDK: APIs (33 ticked) | Change | Untick `shareApp`, `changeBreakoutRoom`, and `broadcastVoiceToBreakoutRooms`. The code never calls them, and Zoom asks for only what the app uses. That leaves 30, which match the code exactly. |
| Zoom App SDK: Events (5 ticked) | Done | onConnect, onMessage, onBreakoutRoomChange, onCollaborateChange, onRenderedAppOpened. (I removed onMyUserContextChange from the code, which never used it, so code and dashboard now agree.) |
| Guest mode, and Ability to test guest mode | Done (on) | Leave |
| In-client OAuth | Done (off) | Leave |
| Collaborate mode | Done (on): screen sharing fallback on, Play together off, start and join immediately on | Leave |
| Chat subscription, App shortcuts | Done (off; not available for Meetings) | Leave |
| Mobile | Done (on) | Leave |
| Zoom Rooms, PWA client | Done (off) | Leave |

### Embed, Connect, Custom Form, Actions and triggers
| Field | State | Value |
|---|---|---|
| Meeting SDK, Contact center SDK | Done (off) | Leave |
| Connect (API spec, endpoints, webhooks, MCP) | Done (empty, optional) | Leave |
| Custom form | Done (no fields) | Leave |
| Actions and triggers | Done (none) | Leave |

### Scopes
| Field | State | Value |
|---|---|---|
| zoomapp:inmeeting | Done | The one scope every Zoom App needs to open in a meeting |
| Its scope description | Change | Paste the text below. The current one says "meeting number"; the app uses the meeting's ID, and it leaves out the participant list. |

```
Lets Human Shaped open inside a Zoom meeting. People own their data: a person's work stays in their own accounts, and Human Shaped keeps only what a session needs to run. From the Apps SDK it reads the meeting's ID (turned into a room code that goes only to our rooms service), the participant list (used in the host's app to place people in Zoom breakout rooms), and each person's meeting name and role (host, co-host, or participant). Names stay on the person's own device and in the room only while the session runs; roles are not stored. We hold no Zoom token and read no contacts, chat, recordings, or transcripts. A room is erased when its host ends it, or a day after anything in it last changed. Nothing is sold or used to train AI.
```

### App listing: App Information
| Field | State | Value |
|---|---|---|
| App icon, light mode | **Add** | `icons/human-shaped-160.png` (160 by 160, dark green tile, PNG) |
| App icon, dark mode | **Add** | `icons/human-shaped-dark-160.png` (made today from the same mark with the two brand colors swapped, so it stands out on a dark page) |
| App name | Done | Human Shaped Sessions |
| Company name | Done | Learning is Change, Inc. |
| Short description | Done | Your 135-character version is in place; keep it |
| Long description | Change one sentence | In the third paragraph, replace "It holds no Zoom account access and reads only the meeting number and each person's meeting name and role." with: `It holds no Zoom account access and reads only the meeting's ID, the participant list (which the host's app uses to place people in breakout rooms), and each person's meeting name and role.` |
| Cover image (1824 by 176) | Done | Uploaded |
| App gallery (1200 by 780, up to 6) | Done | Six images uploaded; no video (optional) |
| Adding your app | Done | From Marketplace |
| Listed on other marketplaces | Done | Yes, the Google Workspace Marketplace link |
| Marketplace category | Done | Learning & Development |
| Industry vertical | **Add** | Education (the choices are Education, Financial Services, Government, Healthcare, Other) |
| Market segment, Line of business | Optional, empty | Leave |

### App listing: Link & support
| Field | State | Value |
|---|---|---|
| Privacy policy URL | Done | https://humanshaped.org/privacy/ (data-subject-rights box ticked) |
| Terms of use URL | Done | https://humanshaped.org/terms/ |
| Support URL | Done | https://humanshaped.org/support/ |
| Documentation URL | Done (December 15, saved and read back) | https://zoom.humanshaped.org/zoom/docs/ (December 14, Ben: "Go for it!"). Still served only by the Zoom host, noindex and unlinked from the main site, so it stays non-public as Ben chose on December 12, and it is now on his own domain, which Zoom verifies through the existing TXT record for humanshaped.org. |
| Configure URL | Optional, empty | Leave |

### App listing: EU & discoverability
| Field | State | Value |
|---|---|---|
| Available in the EU | **Decide** | Ticked now. With it ticked, Zoom requires the five fields below. Untick it and those five go away; the app is then offered outside the EU only. |
| Business name, address, email, telephone | Done | Filled |
| Last 4 digits of the business bank account | **Add** if EU stays on | Yours |
| Trade register number (DUNS or similar) | **Add** if EU stays on | Yours |
| Bank name | **Add** if EU stays on | Yours |
| Identification document of the trader | **Add** if EU stays on | Articles of incorporation or similar, yours to upload |
| Compliance declaration (EU law) | **Add** if EU stays on | Yours to tick; it is a declaration |
| App discoverability | Done / Decide | "Publish my app to the Zoom App Marketplace" is selected. "Unlisted" would keep it to people with the link. |

### Monetization
| Field | State | Value |
|---|---|---|
| Payment account, pricing plans | Done (optional, empty) | Leave: the app is free |

### Technical Design
| Field | State | Value |
|---|---|---|
| Overview: technology stack | Done | Leave |
| Architecture diagram | Change | Replace with the new `architecture.png`. The uploaded one says "requests no OAuth scopes"; the new one says it asks only for zoomapp:inmeeting. Nothing else changed. |
| SSDLC: Yes, with SSDLC.pdf | Done | Leave |
| SAST and DAST: Yes, with the CodeQL screenshot, ZAP-report.pdf, DAST-triage.pdf | Done | Leave (a fresh scan can follow the deploy if Zoom asks) |
| Third-party penetration testing | Done (No) | Leave |
| Additional documents | Change one | A2, A3, A4 stay. Replace Privacy-policy.pdf with the new one from command 2. |
| Security: TLS 1.2 or above | Done (Yes) | Leave |
| Security: webhook verification tokens | Done (No) | Leave: the app receives no webhooks |
| Security: collects or retains Zoom user data | Done (Yes) | Leave |
| Security: how it is protected at rest | Change two words | In the current answer, replace "the meeting number turned into a room code" with `the meeting's ID turned into a room code`. |

### Beta Test
| Field | State | Value |
|---|---|---|
| Share within and outside your account | Done (both active) | 0 of 100 installs used; the link expires January 11, 2027 |

## Publish and submit

Once the Publish page shows nothing missing, press Submit for review there. The
submit screen asks for:

1. **Release notes for the reviewer**: paste the plain text below.
2. **Test account and credentials**: none needed. If the field is required,
   paste: `Not needed. Human Shaped needs no account of its own for anything
   in the test plan; use your own Zoom accounts.`
3. **App activation**: I suggest "I will manually activate my app", so
   nothing goes public until you press Activate.
4. **Marketplace developer agreement**: yours to read and confirm.
5. **Submit**: yours.

If Zoom asks for free-account compliance (developer and company details, or a
card on file), that is yours too.

## Release notes for the reviewer (paste as plain text)

```
Human Shaped Sessions: test plan

What it is: a Zoom App a host opens in a meeting to run a teaching session. Slides and models on the host's main stage, questions and a workbook in each person's panel, a shared board, and breakout groups.

Accounts: none needed. The app needs no Human Shaped account for anything below. Its only scope is zoomapp:inmeeting; it holds no Zoom token and never calls Zoom's REST API. Use two of your own Zoom accounts (a free Basic account is enough for the host).

1. Add the app
- Signed in as the host, add Human Shaped Sessions with the Production client ID and allow it. The browser then shows "Human Shaped is added to your Zoom account" with an Open Zoom button.

2. Run a session as the host
- Start a meeting. Choose Apps, then Human Shaped Sessions. The panel opens beside the video.
- Press Start a session. This opens a room for this meeting; no sign-in is needed.
- Choose Main stage in the panel. Zoom asks to share the stage with everyone; allow it.
- Under People, choose Invite everyone in Zoom (this uses sendAppInvitationToAllParticipants).
- Use the tools to ask a question, propose and vote, show a video, or start a timer. Answers appear on the stage as people answer.

3. Join as a guest, without adding the app
- From the second account, join the same meeting. Do not add the app.
- Zoom shows the host's invitation to use the app. Choose Open (Guest Mode).
- The learner's panel opens. The name starts as your Zoom name and can be changed. Answer the question or write in the workbook.

4. Breakout rooms
- As the host, choose Send to breakouts in the panel. Rooms are Zoom's own breakout rooms (createBreakoutRooms, configureBreakoutRooms, assignParticipantToBreakoutRoom, openBreakoutRooms, closeBreakoutRooms). Each person's panel follows them to their room.

5. End and remove
- End the meeting for everyone. The room is erased when its host ends it, or a day after anything in it last changed.
- To remove the app: Zoom App Marketplace, Manage, Added Apps, Remove. Nothing of the user's Zoom account is stored, so nothing remains to delete.

What the app reads from Zoom: the meeting's ID, the participant list (for breakout rooms), and each person's role and screen name, inside the person's own app frame.

Documentation: https://zoom.humanshaped.org/zoom/docs/
Privacy: https://humanshaped.org/privacy/
Support: meet@humanshaped.org (first reply within 2 business days)
```

## After you press Submit

Zoom answers in about 72 hours. Questions come from integration.testers@zoom.us
and marketplace.security@zoom.us, and review notes show as a speech bubble in
the app's status panel; each has to be answered before a resubmission. Paste
any question into a session and I will draft the answer.
