#!/bin/bash
# A test Zoom meeting in one command each (research/zoom). The Mac hosts, muted,
# started and driven through Accessibility without raising Zoom; the Windows PC
# joins as a guest through tools/win-window/winwin.py. Needs the helpers built:
#   OUT=$TMPDIR UniversalAppTemplate/tools/mac-ax/build.sh
#
#   zoom-meeting.sh host        start a muted meeting; prints "number passcode"
#   zoom-meeting.sh pc          the PC joins by link as "PC learner" and is admitted, then muted
#   zoom-meeting.sh app         open Human Shaped Dev in the host's panel (needs Zoom in front once)
#   zoom-meeting.sh end         end the meeting for all (QUIT_PC=1 also quits Zoom on the PC)
#   zoom-meeting.sh status      windows and participant count
# Notes from the December 12, 2026 real-meeting check (the "More menu does not open" problem was not a bug in
# the app or in this script; three harness facts):
#  1. `app` only PRINTS click positions; it does not click. They are Accessibility points, while computer-use
#     clicks in screenshot pixels (about 0.9 of a point on this Mac), so click from a screenshot, not from the numbers.
#  2. Zoom's pop-up menus (More, Apps) close when the screenshot tool hides the other apps. Click and screenshot in
#     ONE computer_batch (click, wait, screenshot) and the menu is there; a separate screenshot call shows nothing.
#  3. The first click after Zoom regains focus is swallowed; click twice on tabs and buttons that matter.
#  The app is named "Human Shaped Sessions" in Zoom's Apps list now (renamed December 12, 2026).
# State is kept in $TMPDIR/zoom-meeting.state. Audio: the host starts muted, the
# PC is muted by the host right after it is admitted (Ben, December 10, 2026).
set -u
T="${TMPDIR:-/tmp}"; Z=us.zoom.xos
STATE="$T/zoom-meeting.state"
WIN="${WIN_TOOL:-$HOME/Documents/GitHub/UniversalAppTemplate/tools/win-window/winwin.py}"
export WIN_HOST="${WIN_HOST:-benwi@10.0.0.85}" WIN_KEY="${WIN_KEY:-$HOME/.ssh/tidbits_win}"
ax() { "$T/axdrive" "$@"; }
front() { osascript -e 'tell application "System Events" to get name of first process whose frontmost is true'; }
tree() { ax tree $Z 2>&1; }

case "${1:-}" in
full)
  # The PC guest's meeting window, maximized, so the stage and the sidebar are
  # seen at the size a real attendee has (Ben, December 11, 2026). Needs the
  # window to be at its default size (the maximize button is at 576,29).
  export WIN_HOST="${WIN_HOST:-benwi@10.0.0.85}" WIN_KEY="${WIN_KEY:-$HOME/.ssh/tidbits_win}"
  python3 "$WIN" click Zoom 576 29 --title "Zoom Meeting" | tail -1
  ;;
host)
  # Wake the display and bring Zoom forward: with another app in front the start preview never answers (2:17 PM, December 11, 2026).
  caffeinate -u -t 2; open -a zoom.us; sleep 3
  "$T/keymod" $Z 9 cmd ctrl; sleep 6
  ax press $Z "Audio, turn off, currently unmuted" >/dev/null; sleep 1
  ax press $Z "Start" >/dev/null; sleep 8
  tree | grep -q "Computer audio muted" || { echo "host did not start muted"; exit 1; }
  "$T/keymod" $Z 34 cmd; sleep 3
  M=$(tree | grep -oE "join meeting [0-9]+" | head -1 | grep -oE "[0-9]+$")
  P=$(tree | grep -oE "passcode: [A-Za-z0-9]+" | head -1 | cut -d' ' -f2)
  "$T/keymod" $Z 53
  echo "$M $P" > "$STATE"; echo "$M $P" ;;
pc)
  read M P < "$STATE"
  # Zoom may be closed on the PC: start it, then follow the link and wait for the join window.
  python3 "$WIN" list Zoom 2>/dev/null | grep -q "Zoom" || {
    ssh -i "$WIN_KEY" -o LogLevel=ERROR "$WIN_HOST" "schtasks /create /tn ZoomStart /sc once /st 00:00 /tr \"%APPDATA%\\Zoom\\bin\\Zoom.exe\" /ru %USERNAME% /f >nul && schtasks /run /tn ZoomStart >nul && schtasks /delete /tn ZoomStart /f >nul" 2>/dev/null; sleep 15; }
  python3 "$WIN" open "zoommtg://zoom.us/join?action=join&confno=$M&pwd=$P&uname=PC%20learner" 2>/dev/null
  for i in $(seq 1 12); do
    python3 "$WIN" list Zoom 2>/dev/null | grep -q "Zoom Meeting" && break
    # Zoom may not have been ready for the link: send it again after 25 seconds.
    [ "$i" = 5 ] && python3 "$WIN" open "zoommtg://zoom.us/join?action=join&confno=$M&pwd=$P&uname=PC%20learner" >/dev/null 2>&1
    sleep 5
  done; sleep 2
  python3 "$WIN" click Zoom 560 479 --title "Zoom Meeting" 2>/dev/null; sleep 10
  # Admit (measured December 11, 2026): the Waiting room group starts collapsed. Expand it with a
  # position press on its header, then press Admit at the button's centre (Space on the row did not admit).
  for i in 1 2 3 4 5 6; do
    tree | grep -q "Participants list" || { "$T/keymod" $Z 32 cmd; sleep 3; }
    A=$(tree | grep -E "AXButton \[[0-9]+,[0-9]+ [0-9]+x[0-9]+\] Admit$" | head -1)
    if [ -z "$A" ]; then
      H=$(tree | grep -E "AXStaticText \[[0-9]+,[0-9]+ [0-9]+x[0-9]+\] Waiting room" | head -1)
      [ -z "$H" ] && { sleep 4; continue; }
      HX=$(echo "$H" | sed -E 's/.*\[([0-9]+),([0-9]+) ([0-9]+)x([0-9]+)\].*/\1/'); HY=$(echo "$H" | sed -E 's/.*\[([0-9]+),([0-9]+) ([0-9]+)x([0-9]+)\].*/\2/')
      "$T/axat" $Z $((HX+50)) $((HY+9)) press >/dev/null 2>&1; sleep 2; continue
    fi
    X=$(echo "$A" | sed -E 's/.*\[([0-9]+),([0-9]+) ([0-9]+)x([0-9]+)\].*/\1/'); Y=$(echo "$A" | sed -E 's/.*\[([0-9]+),([0-9]+) ([0-9]+)x([0-9]+)\].*/\2/')
    "$T/axat" $Z $((X+27)) $((Y+13)) press >/dev/null 2>&1; sleep 25
    tree | grep -q "Participants (2)" && break
  done
  tree | grep -oE "Participants \([0-9]+\)" | head -1
  # Mute the PC: press its row's Mute at its position (a press by name is ignored).
  # The PC's row can take half a minute to show its Mute button after admit (an unmuted PC fed back on December 11).
  for i in 1 2 3 4 5 6 7 8; do L=$(tree | grep -E "AXButton \[[0-9]+,[0-9]+ 26x26\] Mute$" | head -1); [ -n "$L" ] && break; tree | grep -qE "Ask to unmute" && break; sleep 5; done
  if [ -n "$L" ]; then X=$(echo "$L" | sed -E 's/.*\[([0-9]+),([0-9]+) .*/\1/'); Y=$(echo "$L" | sed -E 's/.*\[([0-9]+),([0-9]+) .*/\2/'); "$T/axat" $Z $((X+13)) $((Y+13)) press >/dev/null; fi
  tree | grep -qE "Ask to unmute" && echo "PC admitted and muted" || echo "PC admitted; MUTE IT" ;;
app)
  echo "front app: $(front)"
  [ "$(front)" = "zoom.us" ] || { echo "Zoom is not in front; not clicking"; exit 2; }
  # The More menu is not in the Accessibility tree, so three clicks, placed from the meeting window's frame
  # (a posted pointer move shows the toolbar). Window: x y w h from the tree.
  "$T/movepid" $Z 400 600 >/dev/null 2>&1; sleep 2
  W=$(tree | grep -E "AXWindow \[[0-9]+,[0-9]+ [0-9]+x[0-9]+\] Zoom Meeting *$" | head -1)
  WY=$(echo "$W" | sed -E 's/.*\[([0-9]+),([0-9]+) ([0-9]+)x([0-9]+)\].*/\2/'); WH=$(echo "$W" | sed -E 's/.*\[([0-9]+),([0-9]+) ([0-9]+)x([0-9]+)\].*/\4/')
  echo "click More at (702,$((WY+WH-100))), then Apps at (706,$((WY+WH-222))), then Human Shaped Dev at (1042,$((WY+271)))" ;;
end)
  # The toolbar End button works while the stage is shared; cmd+W did not (5:40 PM, December 11, 2026: the meeting kept running to its 40-minute limit).
  ax press $Z "OK" >/dev/null 2>&1
  ax press $Z "End" >/dev/null 2>&1; sleep 2
  "$T/keymod" $Z 13 cmd; sleep 2
  ax press $Z "End meeting for all" >/dev/null 2>&1; sleep 4; "$T/keymod" $Z 53
  python3 "$HOME/Documents/GitHub/UniversalAppTemplate/tools/win-window/winwin.py" list Zoom >/dev/null 2>&1
  # Zoom stays running on the PC (a closed Zoom joined badly, tick 70); QUIT_PC=1 quits it.
  [ "${QUIT_PC:-0}" = 1 ] && ssh -i "$WIN_KEY" -o LogLevel=ERROR "$WIN_HOST" "powershell -NoProfile -Command \"Get-Process Zoom -ErrorAction SilentlyContinue | Stop-Process -Force\"" 2>/dev/null
  # `end` has been seen to print "ended" while the meeting was still up (stage shared, a second guest present):
  # say so, and finish with the toolbar End, then "End meeting for all" (December 12, 2026).
  tree | grep -qE "AXWindow \[[0-9]+,[0-9]+ [0-9]+x[0-9]+\] Zoom Meeting *$" && echo "STILL IN THE MEETING: press the toolbar End, then End meeting for all, then look at the screen" || echo ended ;;
status)
  tree | grep -E "AXWindow|Participants \(" | head -5 | cut -c1-90 ;;
*) sed -n 2,14p "$0" ;;
esac
