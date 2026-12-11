import AppKit
// movepid <bundle> <x> <y>   a pointer move posted to one app's process; the real pointer stays put
let args = CommandLine.arguments
let a = NSWorkspace.shared.runningApplications.first { $0.bundleIdentifier == args[1] }!
let p = CGPoint(x: Double(args[2])!, y: Double(args[3])!)
for dx in [0.0, 3.0, 6.0] {
  CGEvent(mouseEventSource: nil, mouseType: .mouseMoved, mouseCursorPosition: CGPoint(x: p.x + dx, y: p.y), mouseButton: .left)?.postToPid(a.processIdentifier)
  usleep(120000)
}
