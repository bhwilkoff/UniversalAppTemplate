import AppKit
// typepid <bundle> <text>   type text into the focused field of one app's process, without raising it
let a = CommandLine.arguments
let app = NSWorkspace.shared.runningApplications.first { $0.bundleIdentifier == a[1] }!
for ch in a[2] {
  let s = Array(String(ch).utf16)
  for down in [true, false] {
    let e = CGEvent(keyboardEventSource: nil, virtualKey: 0, keyDown: down)!
    e.keyboardSetUnicodeString(stringLength: s.count, unicodeString: s)
    e.postToPid(app.processIdentifier)
  }
  usleep(25000)
}
