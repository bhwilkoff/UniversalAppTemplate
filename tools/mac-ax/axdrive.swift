// axdrive: read and press another Mac app's controls through Accessibility,
// without bringing it to the front, so an agent can test while the owner works.
//   axdrive trusted
//   axdrive tree  <app-name|bundle-id> [depth]       roles, titles, values, frames
//   axdrive press <app> <text> [index]               AXPress the Nth element whose title/description/value contains text
//   axdrive find  <app> <text>                       list matches with their paths
// Web content inside an app's webview (WKWebView) is part of the same tree.
import AppKit
import ApplicationServices

func attr(_ e: AXUIElement, _ a: String) -> AnyObject? {
    var v: AnyObject?; return AXUIElementCopyAttributeValue(e, a as CFString, &v) == .success ? v : nil
}
func str(_ e: AXUIElement, _ a: String) -> String { (attr(e, a) as? String) ?? "" }
func kids(_ e: AXUIElement) -> [AXUIElement] { (attr(e, kAXChildrenAttribute) as? [AXUIElement]) ?? [] }
func frame(_ e: AXUIElement) -> String {
    var p = CGPoint.zero, s = CGSize.zero
    if let v = attr(e, kAXPositionAttribute) { AXValueGetValue(v as! AXValue, .cgPoint, &p) }
    if let v = attr(e, kAXSizeAttribute) { AXValueGetValue(v as! AXValue, .cgSize, &s) }
    return "[\(Int(p.x)),\(Int(p.y)) \(Int(s.width))x\(Int(s.height))]"
}
func text(_ e: AXUIElement) -> String {
    let v = attr(e, kAXValueAttribute).map { "\($0)" } ?? ""
    return [str(e, kAXTitleAttribute), str(e, kAXDescriptionAttribute), v.count < 200 ? v : String(v.prefix(200))]
        .filter { !$0.isEmpty }.joined(separator: " | ")
}
func appElement(_ name: String) -> AXUIElement? {
    let apps = NSWorkspace.shared.runningApplications
    guard let a = apps.first(where: { $0.bundleIdentifier == name }) ?? apps.first(where: { $0.localizedName == name })
    else { return nil }
    return AXUIElementCreateApplication(a.processIdentifier)
}
func walk(_ e: AXUIElement, _ d: Int, _ max: Int, _ visit: (AXUIElement, Int) -> Bool) {
    if !visit(e, d) || d >= max { return }
    for k in kids(e) { walk(k, d + 1, max, visit) }
}

let args = CommandLine.arguments.dropFirst().map { $0 }
guard let cmd = args.first else { print("usage: axdrive trusted|tree|find|press ..."); exit(2) }
if cmd == "trusted" { print(AXIsProcessTrusted() ? "trusted" : "not trusted"); exit(0) }
guard args.count >= 2, let appEl = appElement(args[1]) else { print("no such app"); exit(1) }
// Windows only: the menu bar would bury the controls under every menu item.
var windows = (attr(appEl, kAXWindowsAttribute) as? [AXUIElement]) ?? []
if windows.isEmpty { windows = kids(appEl).filter { str($0, kAXRoleAttribute) != "AXMenuBar" } }
switch cmd {
case "tree":
    let max = args.count > 2 ? Int(args[2]) ?? 30 : 30
    for w in windows { walk(w, 0, max) { e, d in
        let t = text(e)
        print(String(repeating: " ", count: min(d, 20)) + str(e, kAXRoleAttribute) + " " + frame(e) + (t.isEmpty ? "" : " " + t))
        return true
    } }
case "find", "press":
    let needle = args.count > 2 ? args[2].lowercased() : ""
    let want = args.count > 3 ? Int(args[3]) ?? 0 : 0
    var hits: [AXUIElement] = []
    for w in windows { walk(w, 0, 60) { e, _ in
        if text(e).lowercased().contains(needle) { hits.append(e) }
        return true
    } }
    if cmd == "find" {
        for (i, e) in hits.enumerated() { print("\(i) \(str(e, kAXRoleAttribute)) \(frame(e)) \(text(e))") }
    } else if want < hits.count {
        let r = AXUIElementPerformAction(hits[want], kAXPressAction as CFString)
        print(r == .success ? "pressed \(text(hits[want]))" : "press failed (\(r.rawValue)) on \(str(hits[want], kAXRoleAttribute))")
    } else { print("missing \(needle) (\(hits.count) matches)"); exit(1) }
default: print("unknown \(cmd)"); exit(2)
}
