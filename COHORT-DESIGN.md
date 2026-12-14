# The cohort page's design

Binding for `/cohort/`, like SESSION-DESIGN.md and ADDON-DESIGN.md. Fix this file first, then the page.

Ben, November 6, 2026, of Waiting for you: "What are these?" and "Is there anything else we can do to further clean up the Cohort pages so that they are more in line with our design as well as the content/information we are trying to hone in on within our cohort?"

The cohort's home answers one question: what is next, and what does it need from me?

## The shape

```
Minerva University ... (a modest title)   Leader
This week  Sessions  Conversation  People  Files  Settings

+---------------------------------------------------+
| Next                                [Join the call]|
| Week 2, Wednesday at 1:00 PM (links to its page)  |
| [=====|==|=========|====|===|=======|==]           |
| What to do before it                               |
+---------------------------------------------------+
Waiting for you      (only when something is)
Shared with the cohort
```

| Tab | Holds |
|---|---|
| This week | The next session and what it asks, what waits for you, and what people have shared. |
| Sessions | The sessions, and nothing else. What came of one is on its own page. A weekly cohort's leader makes them from the schedule; a cohort with sessions you set adds them one at a time with Add a session, which opens the new session's page to name and date it. |
| Conversation | The cohort's conversation, then its exchanges. |
| People | Each learner as a card, with their app, what they have done, and a place to write to them; then Try my app, groups, leaders, apps, and credentials. |
| Files, Your work, Settings | As they were. |

## Rules

1. A row in Waiting for you is something only you can act on, with a real count, and it opens the exact thing. Nothing waiting means no section.
2. Say only what the site knows. A person is never described by what the site did not record: it cannot see who was in a call, so it never says who was absent.
3. Facts about a learner are facts (answered the pre-work, showed their app), by name, and never a score or a comparison.
4. The title introduces the page. It never fills the first screen.
5. The next session leads, whatever week it is.
6. Old addresses keep working: `?t=asks` opens People, and `?t=exchanges` opens Conversation.
7. **Ready before the first session.** Ben, December 3, 2026: "They would have to have the add-on installed in order to access the breakout. This shouldn't be a problem." Until the first session has ended, a learner's This week holds Getting ready: each step with its real state from what the site recorded (GitHub sign-in and invitation, the app's address, Human Shaped added to Meet and opened in a call), done or one link to do it, and nothing once every step it can see is done. Installing the add-on cannot be seen, only opening it in a Meet call signed in (`addon_opens`), so the two add-on steps are marked together. A step the site cannot see (a connected agent) is never marked. The home adds only Add Human Shaped to Google Meet, since its reminders already carry the invitation and the app. A leader's This week holds Ready for the first session: how many of the learners are ready, and each one who is not by name with what is missing as facts ("Invitation not accepted", "Add-on not seen in Meet"), never a score. It is for helping before the session, so it goes when that session ends.
8. **A session without a date asks for one.** Ben, December 14, 2026: "The date should be 'Not Decided' and it should be decided by a poll." A session may exist with no date (`starts_at` null). It reads `No date`, and its leaders' one action is Poll for a time, then Use this time on the poll's page, which dates the session and sends its calendar invitation. A cohort whose sessions are all dated never shows these rows. Members see `Answer the poll` in Waiting for you until they have answered; a leader sees `Poll for a time`, then `Choose a time` with the count answered. Nothing is asked of anyone else.
9. **A cohort of your own that people join by its link has a short path.** Until its sessions have dates, its This week holds Invite people (Copy the invitation link, with the link shown while no one has joined; Write to everyone once someone has), Poll for Session N (Make the poll, then the count answered, with Write to everyone beside it), Choose the time (when the poll has answers), and Send calendar invitations. Each later undated session gets the same two steps in turn. Sessions lists an undated session as `No date`, with Poll for a time or the poll's count for its leaders. Write to everyone opens the leader's own mail with members in Bcc; the addresses are read when the leader presses it, never kept in the page, and a list too long for one link is copied instead. Nothing is sent by the site.
