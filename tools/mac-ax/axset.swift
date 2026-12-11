import AppKit
// axset <bundle> <x> <y> <text>   set the value of the text element at a screen point, without raising the app
let a = CommandLine.arguments
let app = NSWorkspace.shared.runningApplications.first { $0.bundleIdentifier == a[1] }!
let sys = AXUIElementCreateApplication(app.processIdentifier)
var el: AXUIElement?
AXUIElementCopyElementAtPosition(sys, Float(a[2])!, Float(a[3])!, &el)
guard let e = el else { print("nothing there"); exit(1) }
AXUIElementSetAttributeValue(e, kAXFocusedAttribute as CFString, kCFBooleanTrue)
let r = AXUIElementSetAttributeValue(e, kAXValueAttribute as CFString, a[4] as CFString)
print("set \(r.rawValue)")
