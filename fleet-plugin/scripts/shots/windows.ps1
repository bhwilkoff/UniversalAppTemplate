# One screen of the capture build: open it, photograph its own window, read its words, close it.
# Runs in a signed-in session (shots/lanes/windows.py). It reads and touches only the process it starts.
param([Parameter(Mandatory)][string]$Job)
$ErrorActionPreference = 'Stop'
$j = Get-Content -Raw -Encoding UTF8 $Job | ConvertFrom-Json
$result = @{ words = ''; error = ''; moving = $false; frames = 0 }
$p = $null
try {
    Add-Type -AssemblyName System.Drawing, UIAutomationClient, UIAutomationTypes
    Add-Type -ReferencedAssemblies System.Drawing @'
using System; using System.Text; using System.Runtime.InteropServices; using System.Collections.Generic;
public struct WR { public int L, T, R, B; }
public class Win {
  public delegate bool EnumProc(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc f, IntPtr p);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern int GetWindowThreadProcessId(IntPtr h, out int pid);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out WR r);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint f);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int a, out WR r, int size);
  public static List<IntPtr> Of(int pid) {
    var got = new List<IntPtr>();
    EnumWindows((h, p) => { int of; GetWindowThreadProcessId(h, out of); if (of == pid && IsWindowVisible(h)) got.Add(h); return true; }, IntPtr.Zero);
    return got;
  }
  public static string Title(IntPtr h) { var s = new StringBuilder(512); GetWindowText(h, s, 512); return s.ToString(); }
}
'@
    [void][Win]::SetProcessDPIAware()
    function Size-Of($h) { $r = New-Object WR; [void][Win]::GetWindowRect($h, [ref]$r); $r }
    function Find-Window {
        $all = @([Win]::Of($p.Id) | Where-Object { $r = Size-Of $_; ($r.R - $r.L) -gt 300 -and ($r.B - $r.T) -gt 200 })
        if ($j.window) { $all = @($all | Where-Object { [Win]::Title($_) -like "*$($j.window)*" }) }
        $all | Sort-Object { $r = Size-Of $_; -($r.R - $r.L) * ($r.B - $r.T) } | Select-Object -First 1
    }
    function Elements($h) {
        [System.Windows.Automation.AutomationElement]::FromHandle($h).FindAll(
            [System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
    }
    function Words($h) {
        $said = New-Object System.Collections.Generic.List[string]
        $win = [System.Windows.Automation.AutomationElement]::FromHandle($h).Current.BoundingRectangle
        foreach ($e in (Elements $h)) {
            $c = $e.Current
            if ($c.IsOffscreen) { continue }
            # What is scrolled out of the window is not in the picture, though Avalonia calls it on screen.
            $at = $c.BoundingRectangle
            if (-not $at.IsEmpty -and ($at.Top -ge $win.Bottom -or $at.Bottom -le $win.Top)) { continue }
            $texts = @($c.Name)
            $v = $null
            if ($e.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$v)) { $texts += $v.Current.Value }
            foreach ($t in $texts) {
                # One control's words to a line; a type's name is not something a person reads.
                if ($t -and $t -notmatch '^(Avalonia|FluentAvalonia)\.|^WindowChrome$|^\w+ \{ \w+ = ' -and ($said.Count -eq 0 -or $said[$said.Count - 1] -ne $t)) { $said.Add($t) }
            }
        }
        $said -join "`n"
    }
    function Press($h, $name) {
        foreach ($e in (Elements $h)) {
            if (-not ([string]$e.Current.Name).StartsWith($name)) { continue }
            $v = $null
            if ($e.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$v)) { $v.Invoke(); return $true }
            if ($e.TryGetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern, [ref]$v)) { $v.Toggle(); return $true }
            if ($e.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$v)) { $v.Select(); return $true }
        }
        $false
    }
    function Shot($h, $path) {
        $r = Size-Of $h
        $full = New-Object System.Drawing.Bitmap ($r.R - $r.L), ($r.B - $r.T)
        $g = [System.Drawing.Graphics]::FromImage($full); $dc = $g.GetHdc()
        [void][Win]::PrintWindow($h, $dc, 2); $g.ReleaseHdc($dc); $g.Dispose()
        # The window's rectangle holds an invisible resize border; the frame the person sees does not.
        $f = New-Object WR
        if ([Win]::DwmGetWindowAttribute($h, 9, [ref]$f, 16) -eq 0 -and $f.R -gt $f.L) {
            $cut = New-Object System.Drawing.Rectangle ($f.L - $r.L), ($f.T - $r.T), ($f.R - $f.L), ($f.B - $f.T)
            $cut.Intersect((New-Object System.Drawing.Rectangle 0, 0, $full.Width, $full.Height))
            $seen = $full.Clone($cut, $full.PixelFormat); $full.Dispose(); $full = $seen
        }
        $full.Save($path, [System.Drawing.Imaging.ImageFormat]::Png); $full.Dispose()
    }
    Get-Process $j.id -ErrorAction SilentlyContinue | Stop-Process -Force     # one left by a run that died
    foreach ($e in $j.env.PSObject.Properties) { [Environment]::SetEnvironmentVariable($e.Name, [string]$e.Value, 'Process') }
    $p = Start-Process -FilePath $j.exe -WorkingDirectory (Split-Path $j.exe) -PassThru
    $end = (Get-Date).AddSeconds(40)
    $h = $null
    foreach ($name in @($j.do)) {
        $pressed = $false
        while (-not $pressed -and (Get-Date) -lt $end) {
            Start-Sleep -Milliseconds 1500
            if ($p.HasExited) { throw "the app exited with code $($p.ExitCode)" }
            $main = @([Win]::Of($p.Id) | Sort-Object { $r = Size-Of $_; -($r.R - $r.L) * ($r.B - $r.T) }) | Select-Object -First 1
            if ($main) { $pressed = Press $main $name }
        }
        if (-not $pressed) { throw "nothing named '$name' could be pressed" }
    }
    $end = (Get-Date).AddSeconds([int]$j.wait)
    do {
        Start-Sleep -Milliseconds 800
        if ($p.HasExited) { throw "the app exited with code $($p.ExitCode)" }
        $h = Find-Window
        # A window that is still being built can refuse to be walked; it is asked again.
        if ($h) { try { $result.words = Words $h } catch { $result.words = '' } }
    } while ((Get-Date) -lt $end -and -not ($h -and ($result.words -replace '\s+', ' ') -match $j.expect))
    if (-not $h) {
        $seen = @([Win]::Of($p.Id) | ForEach-Object { $r = Size-Of $_; "'$([Win]::Title($_))' $($r.R - $r.L)x$($r.B - $r.T)" }) -join ', '
        throw "no such window of the app; it has: $seen"
    }
    Start-Sleep -Milliseconds 700
    Shot $h $j.a
    for ($i = 0; $i -lt 6; $i++) {
        Start-Sleep -Milliseconds 700
        Shot $h $j.b
        $same = (Get-FileHash $j.a).Hash -eq (Get-FileHash $j.b).Hash
        if ($same) { break }
        Copy-Item -Force $j.b $j.a
    }
    $result.moving = -not $same
    try { $result.words = Words $h } catch { }
    if (-not $result.words) { throw 'the window gave no words through UI Automation' }
} catch {
    $result.error = "$($_.Exception.Message)"
} finally {
    if ($p -and -not $p.HasExited) { Stop-Process -Id $p.Id -Force; [void]$p.WaitForExit(10000) }
    $result.left = @(Get-Process $j.id -ErrorAction SilentlyContinue).Count
    $result | ConvertTo-Json -Compress | Out-File -Encoding utf8 $j.result
}
