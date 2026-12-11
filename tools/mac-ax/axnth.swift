import AppKit
// axnth <bundle> <exact label> <n>   press the nth (1-based) element whose title or description is exactly <label>
let a = CommandLine.arguments
let app = NSWorkspace.shared.runningApplications.first { $0.bundleIdentifier == a[1] }!
let root = AXUIElementCreateApplication(app.processIdentifier)
func attr(_ e: AXUIElement, _ k: String) -> AnyObject? { var v: AnyObject?; AXUIElementCopyAttributeValue(e, k as CFString, &v); return v }
var hits: [AXUIElement] = []
func walk(_ e: AXUIElement, _ d: Int) {
  if d > 60 { return }
  let t = [kAXTitleAttribute, kAXDescriptionAttribute].compactMap { attr(e, $0) as? String }
  if t.contains(a[2]) && (attr(e, kAXRoleAttribute) as? String) == "AXButton" { hits.append(e) }
  for c in (attr(e, kAXChildrenAttribute) as? [AXUIElement]) ?? [] { walk(c, d + 1) }
}
walk(root, 0)
let n = Int(a[3])!
guard hits.count >= n else { print("only \(hits.count)"); exit(1) }
print("press \(AXUIElementPerformAction(hits[n - 1], kAXPressAction as CFString).rawValue) of \(hits.count)")
