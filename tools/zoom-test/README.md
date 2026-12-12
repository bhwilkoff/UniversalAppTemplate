# Test meetings (Zoom)

`zoom-meeting.sh` runs a real Zoom meeting for tests: the Mac hosts (muted,
driven through Accessibility without raising Zoom), a Windows PC joins as a
guest over ssh (`tools/win-window/winwin.py`), and an iPad can join through
the device server (`tools/ios-device-server/hsd`). It is generic: set
`WIN_HOST`, `WIN_KEY`, `GUEST_NAME`, and `APP_NAME` in the environment; no
host, key, or app is written into it. Build the Mac helpers once per machine:

    OUT=$TMPDIR tools/mac-ax/build.sh

A full recipe, the three-device order, no-audio rule, the 40-minute limit, and
cleanup are in `docs/DEVICE-HARNESSES.md` ("Video-call apps (Meet, Zoom)").
The harness facts in the script's header (menus close, first click swallowed,
points are not pixels, `end` honesty) were measured in a real meeting on
December 12, 2026. A meeting never replaces a person's own check of a real call
(`AGENTS.md`: the agent is never the tester).

`tools/meet-addon-diag.sh` is the Meet counterpart: it reads what a Meet
add-on's frames report during a real call. See `google-meet-addon`.
