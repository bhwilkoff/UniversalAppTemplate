"""See and drive ONE app's windows on a Windows PC over SSH, never the desktop.

winbox.py photographs the whole screen. On a person's own PC that captures
whatever else is open (December 10, 2026: a capture of the desktop caught a
Gmail window), so this tool only ever reads the pixels of a window that
belongs to the named process, using PrintWindow with PW_RENDERFULLCONTENT,
which draws that window alone even when another window covers it. Clicks go
through UI Automation by an element's name, inside that same process's
windows. Nothing here types a password or touches another app.

Every GUI step runs in the person's interactive session through a scheduled
task with an Interactive principal (an SSH session is session 0, which has no
visible desktop; see winbox.py run_in_console).

    WIN_HOST=user@10.0.0.85 WIN_KEY=~/.ssh/key python3 tools/win-window/winwin.py check
    ... list Zoom                      windows of Zoom: handle, size, title
    ... shot Zoom out.png [--title T]  that window's own pixels, nothing else
    ... names Zoom [--title T]         UI Automation names in that window
    ... press Zoom "Join" [--title T]  invoke (or click) the element named so
    ... click Zoom 560 479 [--title T] a click at that point of the window's picture
    ... move Zoom 400 600 [--title T]  move the pointer there (shows a hidden toolbar)
    ... type Zoom 400 300 "text" [--title T]  click there and type
    ... tree Zoom [--title T]          the UI Automation element tree of that window
    ... open "zoommtg://..."           open a link with its registered app

`check` exits 2 when the session is locked. A locked session still draws the
app's own window and takes UI Automation, so the other commands go on; only
unlocking needs the person's password, which this never handles.
"""
import argparse
import base64
import os
import subprocess
import sys

HOST = os.environ.get("WIN_HOST", "")
KEY = os.path.expanduser(os.environ.get("WIN_KEY", "~/.ssh/win"))
SSH = ["ssh", "-i", KEY, "-o", "BatchMode=yes", "-o", "ConnectTimeout=8", "-o", "LogLevel=ERROR"]
REMOTE = "winwin"  # under the user's home on the PC


def ps(script, timeout=120):
    # On standard input, not the command line: the PC's SSH shell is cmd,
    # which cuts a command line at 8,191 characters (measured: a longer
    # -EncodedCommand ran nothing and said nothing).
    return subprocess.run(SSH + [HOST, "powershell -NoProfile -NonInteractive -Command -"],
                          input=script + "\n", capture_output=True, text=True, timeout=timeout)


def locked():
    r = ps("if (Get-Process LogonUI -ErrorAction SilentlyContinue) { 'LOCKED' } else { 'UNLOCKED' }", 60)
    return "LOCKED" in r.stdout


def home():
    r = ps(f"$d = Join-Path $env:USERPROFILE '{REMOTE}'; New-Item -ItemType Directory -Force -Path $d | Out-Null; $d", 60)
    return r.stdout.strip().splitlines()[-1].replace("\\", "/")


def interactive(body, timeout=120):
    """Run PowerShell in the person's session; its output comes back as text."""
    d = home()
    script = f"$ErrorActionPreference='Continue'\n$out = '{d}/_out.txt'\ntry {{\n{body}\n}} catch {{ \"ERROR: $($_.Exception.Message)\" | Out-File -Append -Encoding utf8 $out }}\n"
    b64 = base64.b64encode(script.encode("utf-8")).decode()
    setup = f"""
$d = '{d}'
Remove-Item "$d/_out.txt" -ErrorAction SilentlyContinue
[IO.File]::WriteAllBytes("$d/_task.ps1", [Convert]::FromBase64String('{b64}'))
$n = 'WinWin'
Unregister-ScheduledTask -TaskName $n -Confirm:$false -ErrorAction SilentlyContinue
$a = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ('-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + "$d/_task.ps1" + '"')
$p = New-ScheduledTaskPrincipal -UserId (whoami) -LogonType Interactive
Register-ScheduledTask -TaskName $n -Action $a -Principal $p -Force | Out-Null
Start-ScheduledTask -TaskName $n
$end = (Get-Date).AddSeconds({timeout - 15})
do {{ Start-Sleep -Milliseconds 700; $st = (Get-ScheduledTask -TaskName $n).State }} while ($st -eq 'Running' -and (Get-Date) -lt $end)
Unregister-ScheduledTask -TaskName $n -Confirm:$false -ErrorAction SilentlyContinue
Get-Content "$d/_out.txt" -ErrorAction SilentlyContinue
"""
    return ps(setup, timeout), d


WIN32 = r"""
Add-Type -ReferencedAssemblies System.Drawing @'
using System; using System.Text; using System.Runtime.InteropServices; using System.Collections.Generic;
public struct WR { public int L, T, R, B; }
public class WW {
  public delegate bool EnumProc(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc f, IntPtr p);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern int GetWindowThreadProcessId(IntPtr h, out int pid);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out WR r);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint f);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern IntPtr ChildWindowFromPointEx(IntPtr h, System.Drawing.Point p, uint f);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr h, EnumProc f, IntPtr p);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  public static string Cls(IntPtr h) { var s = new StringBuilder(256); GetClassName(h, s, 256); return s.ToString(); }
  public static List<IntPtr> Kids(IntPtr h) { var got = new List<IntPtr>(); EnumChildWindows(h, (c, p) => { got.Add(c); return true; }, IntPtr.Zero); return got; }
  [StructLayout(LayoutKind.Sequential)] public struct PT { public int X, Y; }
  [DllImport("user32.dll")] public static extern bool ScreenToClient(IntPtr h, ref PT p);
  public static List<IntPtr> Of(int[] pids) {
    var got = new List<IntPtr>();
    EnumWindows((h, p) => { int pid; GetWindowThreadProcessId(h, out pid);
      if (IsWindowVisible(h) && Array.IndexOf(pids, pid) >= 0) got.Add(h); return true; }, IntPtr.Zero);
    return got;
  }
  public static string Title(IntPtr h) { var s = new StringBuilder(512); GetWindowText(h, s, 512); return s.ToString(); }
}
'@
function Windows-Of($proc, $title) {
  $pids = @(Get-Process $proc -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
  if (-not $pids.Count) { return @() }
  [WW]::Of([int[]]$pids) | Where-Object {
    $r = New-Object WR; [void][WW]::GetWindowRect($_, [ref]$r)
    ($r.R - $r.L) -gt 80 -and ($r.B - $r.T) -gt 60 -and (-not $title -or [WW]::Title($_) -like "*$title*")
  }
}
# The deepest child window under a screen point: a browser panel inside an app
# (Zoom Apps) draws in a child, and it takes a posted click only there.
function Deep-Child($h, $sx, $sy) {
  $best = $null; $area = [long]::MaxValue
  foreach ($c in [WW]::Kids($h)) {
    if (-not [WW]::IsWindowVisible($c)) { continue }
    $r = New-Object WR; [void][WW]::GetWindowRect($c, [ref]$r)
    if ($sx -lt $r.L -or $sx -ge $r.R -or $sy -lt $r.T -or $sy -ge $r.B) { continue }
    if ([WW]::Cls($c) -eq 'Intermediate D3D Window') { continue }
    if ([WW]::Cls($c) -eq 'Chrome_RenderWidgetHostHWND') { return $c }
    $a = [long]($r.R - $r.L) * ($r.B - $r.T)
    if ($a -lt $area) { $area = $a; $best = $c }
  }
  if ($best) { return $best } else { return $h }
}
"""


def cmd_list(a):
    r, _ = interactive(WIN32 + f"""
Windows-Of '{a.proc}' '' | ForEach-Object {{ $r = New-Object WR; [void][WW]::GetWindowRect($_, [ref]$r)
  "$($_.ToInt64())`t$($r.R-$r.L)x$($r.B-$r.T)`t$([WW]::Title($_))" }} | Out-File -Encoding utf8 $out
""")
    print(r.stdout.strip() or "(no windows)")


def cmd_shot(a):
    r, d = interactive(WIN32 + f"""
Add-Type -AssemblyName System.Drawing
$h = Windows-Of '{a.proc}' '{a.title or ''}' | Sort-Object {{ $r = New-Object WR; [void][WW]::GetWindowRect($_, [ref]$r); -($r.R-$r.L)*($r.B-$r.T) }} | Select-Object -First 1
if (-not $h) {{ 'NOWINDOW' | Out-File -Encoding utf8 $out; return }}
$r = New-Object WR; [void][WW]::GetWindowRect($h, [ref]$r)
$bmp = New-Object System.Drawing.Bitmap ($r.R-$r.L), ($r.B-$r.T)
$g = [System.Drawing.Graphics]::FromImage($bmp); $dc = $g.GetHdc()
$ok = [WW]::PrintWindow($h, $dc, 2); $g.ReleaseHdc($dc); $g.Dispose()
$bmp.Save('{home()}/_shot.png')
"OK $($r.R-$r.L)x$($r.B-$r.T) $ok $([WW]::Title($h))" | Out-File -Encoding utf8 $out
""")
    said = r.stdout.strip()
    if not said.startswith("OK"):
        print(said or "no answer from the PC"); return 1
    got = subprocess.run(["scp", "-i", KEY, "-o", "BatchMode=yes", "-o", "LogLevel=ERROR", f"{HOST}:{REMOTE}/_shot.png", a.out],
                         capture_output=True, text=True, timeout=120)
    if got.returncode:
        print(got.stderr.strip()); return 1
    # A blank capture is a broken capture, never a picture of the app.
    try:
        from PIL import Image
        im = Image.open(a.out).convert("L"); lo, hi = im.getextrema()
        if hi - lo < 8:
            print(f"BLANK capture ({said}); fix the harness, do not read it"); return 1
    except ImportError:
        pass
    print(said)
    return 0


UIA = r"""
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
function Uia-Root($h) { [System.Windows.Automation.AutomationElement]::FromHandle([IntPtr]$h) }
"""


def cmd_names(a):
    r, _ = interactive(WIN32 + UIA + f"""
$h = Windows-Of '{a.proc}' '{a.title or ''}' | Select-Object -First 1
if (-not $h) {{ 'NOWINDOW' | Out-File -Encoding utf8 $out; return }}
$all = (Uia-Root $h).FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
$all | ForEach-Object {{ $n = $_.Current.Name; if ($n) {{ "$($_.Current.ControlType.ProgrammaticName -replace 'ControlType.','')`t$n" }} }} | Select-Object -Unique | Out-File -Encoding utf8 $out
""", 150)
    print(r.stdout.strip())


def cmd_press(a):
    name = a.name.replace("'", "''")
    r, _ = interactive(WIN32 + UIA + f"""
$h = Windows-Of '{a.proc}' '{a.title or ''}' | Select-Object -First 1
if (-not $h) {{ 'NOWINDOW' | Out-File -Encoding utf8 $out; return }}
$c = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, '{name}')
$e = (Uia-Root $h).FindFirst([System.Windows.Automation.TreeScope]::Descendants, $c)
if (-not $e) {{ 'NOTFOUND' | Out-File -Encoding utf8 $out; return }}
$p = $null
if ($e.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$p)) {{ $p.Invoke(); 'INVOKED' | Out-File -Encoding utf8 $out; return }}
if ($e.TryGetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern, [ref]$p)) {{ $p.Toggle(); 'TOGGLED' | Out-File -Encoding utf8 $out; return }}
if ($e.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$p)) {{ $p.Select(); 'SELECTED' | Out-File -Encoding utf8 $out; return }}
'NOPATTERN' | Out-File -Encoding utf8 $out
""", 150)
    said = r.stdout.strip()
    print(said or "no answer from the PC")
    return 0 if said in ("INVOKED", "TOGGLED", "SELECTED") else 1


def cmd_click(a):
    """A click at (x, y) in the window's own picture (as `shot` saves it),
    posted to that window: for apps whose controls UI Automation can't name
    (Zoom's join preview exposes two unnamed panes)."""
    r, _ = interactive(WIN32 + f"""
$h = Windows-Of '{a.proc}' '{a.title or ''}' | Select-Object -First 1
if (-not $h) {{ 'NOWINDOW' | Out-File -Encoding utf8 $out; return }}
$r = New-Object WR; [void][WW]::GetWindowRect($h, [ref]$r)
$sx = $r.L + {a.x}; $sy = $r.T + {a.y}
$h = Deep-Child $h $sx $sy
$pt = New-Object WW+PT; $pt.X = $sx; $pt.Y = $sy
[void][WW]::ScreenToClient($h, [ref]$pt)
$l = [IntPtr](($pt.Y -shl 16) -bor ($pt.X -band 0xFFFF))
[void][WW]::PostMessage($h, 0x0201, [IntPtr]1, $l); Start-Sleep -Milliseconds 80
[void][WW]::PostMessage($h, 0x0202, [IntPtr]0, $l)
"CLICKED $($pt.X),$($pt.Y)" | Out-File -Encoding utf8 $out
""")
    print(r.stdout.strip())


def cmd_move(a):
    """A pointer move to (x, y) in the window's own picture, posted to that
    window: shows a toolbar that appears on hover (Zoom's meeting controls)."""
    r, _ = interactive(WIN32 + f"""
$h = Windows-Of '{a.proc}' '{a.title or ''}' | Select-Object -First 1
if (-not $h) {{ 'NOWINDOW' | Out-File -Encoding utf8 $out; return }}
$r = New-Object WR; [void][WW]::GetWindowRect($h, [ref]$r)
$sx = $r.L + {a.x}; $sy = $r.T + {a.y}
$h = Deep-Child $h $sx $sy
$pt = New-Object WW+PT; $pt.X = $sx; $pt.Y = $sy
[void][WW]::ScreenToClient($h, [ref]$pt)
$l = [IntPtr](($pt.Y -shl 16) -bor ($pt.X -band 0xFFFF))
[void][WW]::PostMessage($h, 0x0200, [IntPtr]0, $l)
"MOVED $($pt.X),$($pt.Y)" | Out-File -Encoding utf8 $out
""")
    print(r.stdout.strip())


def cmd_type(a):
    """Type text into the control at (x, y): a click there to focus it, then each
    character posted (WM_CHAR) to the deepest child window under the point."""
    text = a.text.replace("'", "''")
    r, _ = interactive(WIN32 + f"""
$h = Windows-Of '{a.proc}' '{a.title or ''}' | Select-Object -First 1
if (-not $h) {{ 'NOWINDOW' | Out-File -Encoding utf8 $out; return }}
$r = New-Object WR; [void][WW]::GetWindowRect($h, [ref]$r)
$sx = $r.L + {a.x}; $sy = $r.T + {a.y}
$h = Deep-Child $h $sx $sy
$pt = New-Object WW+PT; $pt.X = $sx; $pt.Y = $sy
[void][WW]::ScreenToClient($h, [ref]$pt)
$l = [IntPtr](($pt.Y -shl 16) -bor ($pt.X -band 0xFFFF))
[void][WW]::PostMessage($h, 0x0201, [IntPtr]1, $l); Start-Sleep -Milliseconds 80
[void][WW]::PostMessage($h, 0x0202, [IntPtr]0, $l); Start-Sleep -Milliseconds 150
foreach ($ch in '{text}'.ToCharArray()) {{ [void][WW]::PostMessage($h, 0x0102, [IntPtr][int]$ch, [IntPtr]1); Start-Sleep -Milliseconds 25 }}
"TYPED" | Out-File -Encoding utf8 $out
""")
    print(r.stdout.strip())


def cmd_tree(a):
    """Every child window of the app's window: class, size, position (for finding
    where a web view draws when a posted click does not land)."""
    r, _ = interactive(WIN32 + f"""
$h = Windows-Of '{a.proc}' '{a.title or ''}' | Select-Object -First 1
if (-not $h) {{ 'NOWINDOW' | Out-File -Encoding utf8 $out; return }}
$r0 = New-Object WR; [void][WW]::GetWindowRect($h, [ref]$r0)
$lines = foreach ($c in [WW]::Kids($h)) {{ $r = New-Object WR; [void][WW]::GetWindowRect($c, [ref]$r); "{{0}} [{{1}},{{2}} {{3}}x{{4}}] vis={{5}}" -f [WW]::Cls($c), ($r.L-$r0.L), ($r.T-$r0.T), ($r.R-$r.L), ($r.B-$r.T), [WW]::IsWindowVisible($c) }}
$lines | Out-File -Encoding utf8 $out
""")
    print(r.stdout.strip())


def cmd_open(a):
    url = a.url.replace("'", "''")
    r, _ = interactive(f"Start-Process '{url}'; 'OPENED' | Out-File -Encoding utf8 $out")
    print(r.stdout.strip())


def main():
    if not HOST:
        print("Set WIN_HOST=user@address (and WIN_KEY)."); return 2
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("check")
    p = sub.add_parser("click"); p.add_argument("proc"); p.add_argument("x", type=int); p.add_argument("y", type=int); p.add_argument("--title")
    for n in ("list", "shot", "names", "press"):
        p = sub.add_parser(n); p.add_argument("proc")
        if n == "shot": p.add_argument("out")
        if n == "press": p.add_argument("name")
        if n != "list": p.add_argument("--title")
    p = sub.add_parser("move"); p.add_argument("proc"); p.add_argument("x", type=int); p.add_argument("y", type=int); p.add_argument("--title")
    p = sub.add_parser("type"); p.add_argument("proc"); p.add_argument("x", type=int); p.add_argument("y", type=int); p.add_argument("text"); p.add_argument("--title")
    p = sub.add_parser("tree"); p.add_argument("proc"); p.add_argument("--title")
    p = sub.add_parser("open"); p.add_argument("url")
    a = ap.parse_args()
    # A locked session still draws an app's own window and takes UI
    # Automation (measured December 10, 2026: a locked PC joined a Zoom
    # meeting and its window was captured), so the lock is reported, not a
    # stop. Unlocking needs the person's password, which this never handles.
    is_locked = locked()
    if a.cmd == "check":
        print(("LOCKED" if is_locked else "UNLOCKED") + ", reachable"); return 2 if is_locked else 0
    if is_locked:
        print("(the PC is locked; reading only the app's own window)", file=sys.stderr)
    return {"click": cmd_click, "move": cmd_move, "type": cmd_type, "tree": cmd_tree, "list": cmd_list, "shot": cmd_shot, "names": cmd_names, "press": cmd_press, "open": cmd_open}[a.cmd](a) or 0


if __name__ == "__main__":
    sys.exit(main())
