# A request to Alexis Diamond, for Ben to send on Slack

Written December 3, 2026, from R2 (`R2-ideasatplay.md`, sections 4 to 6 and
11). Ben sends it himself; edit freely.

---

Hi Alexis, I've been building Human Shaped, which runs a class session inside Google Meet with a shared main stage and a panel for the leader and each learner, and your Ideas at Play models have become one of my favorite things to put on that stage. Right now a leader can show a model in three ways: the leader drives it while everyone's view follows and stays locked, the whole room shares one model that anyone can move, or each learner gets their own copy that is saved as their work and comes back the next time they open it. Every model carries your name, the version, a link back to its page on Ideas at Play, and CC BY 4.0, with a note that our copy is changed.

To make that work today we serve copies of the model files and talk to them through `window.artifact` and the `kc:p-*` messages, which are open to any parent page. The lock, scroll-follow, apply, and save messages only answer to `https://ideasatplay.org`, so for those we'd have to change that one address in our copies, and I'd much rather do this in a way you're happy with. A few specific asks:

- **A supported way for a partner page to lock, follow scroll, apply state, and save,** either by adding humanshaped.org to the origins those messages accept, or your blessing to change `appOrigin` in our copies, so we stay on the same protocol as your own presenter and breakout modes.
- **A `via=humanshaped` value (or whatever you'd prefer)** that we add to every model we load, so your usage counts include the sessions that run through us.
- **A heads-up before changes to `window.artifact` or those messages,** so a class in the middle of a term doesn't break.
- **Whether the 11 published but unlisted models** (the remixes and earlier drafts in your sitemap) are ones you'd like us to offer, or leave alone, and whether the credit should show the version the way we do now.
- **How this fits with your own Meet add-on,** since I saw its words in the site's code. I'd like the two to complement each other, with Human Shaped running a model as one part of a planned session and yours staying the place for running your breakout sessions, so nobody ends up with two tools doing the same thing in one call.

Happy to show you how it looks in a call whenever works for you.
