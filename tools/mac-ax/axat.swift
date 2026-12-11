import AppKit
// axat <bundle> <x> <y> [press]  - describe or press the element at a screen point
let args = CommandLine.arguments
let a = NSWorkspace.shared.runningApplications.first { $0.bundleIdentifier == args[1] }!
let app = AXUIElementCreateApplication(a.processIdentifier)
var e: AXUIElement?
AXUIElementCopyElementAtPosition(app, Float(args[2])!, Float(args[3])!, &e)
guard let el = e else { print("nothing"); exit(1) }
func s(_ k: String) -> String { var r: AnyObject?; AXUIElementCopyAttributeValue(el, k as CFString, &r); return (r as? String) ?? "" }
print(s(kAXRoleAttribute), "|", s(kAXDescriptionAttribute), "|", s(kAXTitleAttribute), "|", s(kAXValueAttribute))
if args.count > 4 { print("press", AXUIElementPerformAction(el, kAXPressAction as CFString).rawValue) }
