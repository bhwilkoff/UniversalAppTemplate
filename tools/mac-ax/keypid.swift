import AppKit
// keypid <bundle> <keycode>...   send key presses to one app's process, without raising it
let args = CommandLine.arguments
let a = NSWorkspace.shared.runningApplications.first { $0.bundleIdentifier == args[1] }!
for k in args.dropFirst(2) {
  let code = CGKeyCode(Int(k)!)
  CGEvent(keyboardEventSource: nil, virtualKey: code, keyDown: true)?.postToPid(a.processIdentifier)
  usleep(60000)
  CGEvent(keyboardEventSource: nil, virtualKey: code, keyDown: false)?.postToPid(a.processIdentifier)
  usleep(150000)
}
