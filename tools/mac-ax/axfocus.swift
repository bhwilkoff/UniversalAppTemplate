import AppKit
// axfocus <bundle> <label>   focus the first text field or area whose label contains <label>, without raising the app
let a = CommandLine.arguments
let app = NSWorkspace.shared.runningApplications.first { $0.bundleIdentifier == a[1] }!
let root = AXUIElementCreateApplication(app.processIdentifier)
func attr(_ e: AXUIElement, _ k: String) -> AnyObject? { var v: AnyObject?; AXUIElementCopyAttributeValue(e, k as CFString, &v); return v }
func walk(_ e: AXUIElement, _ depth: Int) -> AXUIElement? {
  if depth > 60 { return nil }
  let role = attr(e, kAXRoleAttribute) as? String ?? ""
  if role == "AXTextArea" || role == "AXTextField" {
    let t = [kAXTitleAttribute, kAXDescriptionAttribute, "AXPlaceholderValue"].compactMap { attr(e, $0) as? String }.joined(separator: " ")
    if t.contains(a[2]) { return e }
  }
  for c in (attr(e, kAXChildrenAttribute) as? [AXUIElement]) ?? [] { if let f = walk(c, depth + 1) { return f } }
  return nil
}
guard let f = walk(root, 0) else { print("not found"); exit(1) }
let r = AXUIElementSetAttributeValue(f, kAXFocusedAttribute as CFString, kCFBooleanTrue)
print("focused \(r.rawValue)")
