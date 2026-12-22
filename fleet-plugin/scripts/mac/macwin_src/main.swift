// macwin: see and drive ONE window of ONE process, in place, behind the owner's work.
//
// Only a process that a running macjob started, checked by number and start time
// (rules.swift). The owner's own apps are refused, for looking as well as for input.
//
//   macwin perms                           what macOS allows this terminal to do
//   macwin front                           the frontmost process id
//   macwin watch <seconds>                 print every frontmost change (polled each 50 ms)
//   macwin list <pid>                      its windows: id, size, on screen, title
//   macwin shot <pid> <window> <out.png>   works covered, minimized, or hidden
//   macwin tree <pid>                      labelled controls, to find names for the next four
//   macwin press <pid> <label>             button, link, checkbox, radio button, menu item
//   macwin set   <pid> <label> <text>      native field; read back to confirm
//   macwin focus <pid> <label>             any field; then `type`
//   macwin type  <pid> <text>              keys to that process only
//   macwin click <pid> <window> <x> <y>    points from the window's top left
//   macwin scroll <pid> <window> <x> <y> <dy>
//
// Prefer press/set (Accessibility) to click: a click does not reach web content or a
// view that refuses a first click, and nothing reports that. Capture again to check.
//
// Nothing here raises a window or moves the pointer. Input is REFUSED (exit 3) while
// the target is frontmost, because then the owner is using it. Exit 4: a permission
// is missing, and no prompt was raised. Exit 0 means macOS accepted the action, not that
// the app did what you hoped.
//
// Run it through ./macwin, which builds it. Start the app with
// macjob.py run --need mac-input-<bundle id> -- App.app/Contents/MacOS/App
import AppKit
import ScreenCaptureKit

let args = Array(CommandLine.arguments.dropFirst())
func fail(_ message: String, _ code: Int32 = 1) -> Never {
  FileHandle.standardError.write(("macwin: " + message + "\n").data(using: .utf8)!)
  exit(code)
}
func arg(_ i: Int, _ what: String) -> String { args.count > i ? args[i] : { fail("missing \(what)", 2) }() }
func number(_ i: Int, _ what: String) -> Double {
  guard let n = Double(arg(i, what)) else { fail("\(what) must be a number", 2) }
  return n
}
_ = NSApplication.shared  // connects to the window server; without it ScreenCaptureKit aborts

/// The process named on the command line, once rules.swift allows this command on it.
func target() -> Target {
  guard let pid = pid_t(arg(1, "pid")) else { fail("pid must be a number", 2) }
  let have = Permissions(screen: CGPreflightScreenCaptureAccess(), accessibility: AXIsProcessTrusted(),
                         events: CGPreflightPostEventAccess())  // these three only ask; none raises a prompt
  var answer: Result<Target, Refusal> = .failure(Refusal(why: "", code: 1))
  for attempt in 0..<4 {
    if attempt > 0 { usleep(700_000) }  // macjob notes a new process about once a second
    answer = authorize(args[0], pid, text: args.count > 2 ? args[2] : nil, jobs: jobs(), table: processes(), have: have)
    if case .failure(let r) = answer, r.code == 3 { continue }
    break
  }
  switch answer {
  case .success(let t): return t
  case .failure(let r): fail(r.why, r.code)
  }
}
func jobs() -> [Job] {
  let base = ProcessInfo.processInfo.environment["DEVICE_LEASE_DIR"] ?? NSHomeDirectory() + "/.device-lease"
  let files = (try? FileManager.default.contentsOfDirectory(atPath: base + "/jobs")) ?? []
  return files.filter { $0.hasSuffix(".json") }.compactMap {
    FileManager.default.contents(atPath: base + "/jobs/" + $0).flatMap { try? JSONDecoder().decode(Job.self, from: $0) }
  }
}
func processes() -> [pid_t: ProcessInfoRow] {
  let ps = Process(), out = Pipe()
  ps.executableURL = URL(fileURLWithPath: "/bin/ps")
  ps.arguments = ["-axo", "pid=,ppid=,lstart="]
  ps.environment = ProcessInfo.processInfo.environment.merging(["LC_ALL": "C"]) { $1 }
  ps.standardOutput = out
  guard (try? ps.run()) != nil else { return [:] }
  let text = out.fileHandleForReading.readDataToEndOfFile()
  ps.waitUntilExit()
  return parseProcesses(String(decoding: text, as: UTF8.self))
}
func front() -> pid_t { NSWorkspace.shared.frontmostApplication?.processIdentifier ?? -1 }
func refuseIfFront(_ t: Target) {
  let p = t.pid
  let pretend = ProcessInfo.processInfo.environment["MACWIN_TEST_FRONT"]  // can only add a refusal
  if front() == p || pretend == String(p) { fail("REFUSED: process \(p) is in front, so the owner may be using it", 3) }
}

// MARK: windows

func windows(_ t: Target) -> [[String: Any]] {
  let all = CGWindowListCopyWindowInfo([.optionAll], kCGNullWindowID) as? [[String: Any]] ?? []
  return all.filter { $0[kCGWindowOwnerPID as String] as? pid_t == t.pid }
}
func frame(_ w: [String: Any]) -> CGRect {
  (w[kCGWindowBounds as String] as? NSDictionary).flatMap { CGRect(dictionaryRepresentation: $0) } ?? .zero
}
func windowFrame(_ p: Target, _ id: Int) -> CGRect {
  guard let w = windows(p).first(where: { $0[kCGWindowNumber as String] as? Int == id }) else {
    fail("window \(id) does not belong to process \(p.pid)")
  }
  return frame(w)
}
func shot(_ t: Target, _ id: Int, _ out: String) {
  let p = t.pid
  try? FileManager.default.removeItem(atPath: out)  // never leave an old picture to be read as new
  let done = DispatchSemaphore(value: 0)
  var problem: String? = "no answer in 15 s"
  Task {
    defer { done.signal() }
    do {
      let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: false)
      guard let w = content.windows.first(where: { Int($0.windowID) == id && $0.owningApplication?.processID == p })
      else { problem = "window \(id) of process \(p) cannot be captured"; return }
      let c = SCStreamConfiguration()
      (c.width, c.height) = (Int(w.frame.width * 2), Int(w.frame.height * 2))
      (c.showsCursor, c.ignoreShadowsSingleWindow) = (false, true)
      let image = try await SCScreenshotManager.captureImage(
        contentFilter: SCContentFilter(desktopIndependentWindow: w), configuration: c)
      guard let png = NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:])
      else { problem = "could not encode the picture"; return }
      try png.write(to: URL(fileURLWithPath: out))
      print("\(out) \(image.width)x\(image.height)")
      problem = nil
    } catch { problem = "\(error.localizedDescription)" }
  }
  _ = done.wait(timeout: .now() + 15)
  if let problem { fail(problem) }
}

// MARK: Accessibility

func value(_ e: AXUIElement, _ key: String) -> AnyObject? {
  var v: AnyObject?
  AXUIElementCopyAttributeValue(e, key as CFString, &v)
  return v
}
func children(_ e: AXUIElement) -> [AXUIElement] { value(e, kAXChildrenAttribute) as? [AXUIElement] ?? [] }
func role(_ e: AXUIElement) -> String { value(e, kAXRoleAttribute) as? String ?? "" }
func labels(_ e: AXUIElement) -> [String] {
  [kAXTitleAttribute, kAXDescriptionAttribute, "AXPlaceholderValue"]
    .compactMap { value(e, $0) as? String }.filter { !$0.isEmpty }
}
struct Found { let element: AXUIElement; let inWebPage: Bool }

/// Every element passing `test`. Bounded: a full walk of a large browser's tree once helped freeze this Mac.
func search(_ p: Target, _ test: (AXUIElement) -> Bool) -> [Found] {
  let app = AXUIElementCreateApplication(p.pid)
  AXUIElementSetMessagingTimeout(app, 2)
  var budget = 4000, found: [Found] = []
  func walk(_ e: AXUIElement, _ depth: Int, _ web: Bool) {
    budget -= 1
    if budget < 0 || depth > 40 { return }
    if test(e) { found.append(Found(element: e, inWebPage: web)) }
    let web = web || role(e) == "AXWebArea"
    for c in children(e) { walk(c, depth + 1, web) }
  }
  walk(app, 0, false)
  if budget < 0 && found.isEmpty { fail("gave up after 4000 elements") }
  return found
}
let pressable = ["AXButton", "AXLink", "AXCheckBox", "AXRadioButton", "AXMenuItem"]
let fields = ["AXTextField", "AXTextArea", "AXComboBox", "AXSearchField"]
func control(_ p: Target, _ label: String, _ roles: [String]) -> Found {
  for attempt in 0..<5 {
    if attempt > 0 { usleep(400_000) }  // web content builds its tree only after the first request
    let hits = search(p) { roles.contains(role($0)) && labels($0).contains(label) }
    if hits.count > 1 { fail("\(hits.count) controls are labelled \"\(label)\"; which one is unclear") }
    if let hit = hits.first { return hit }
  }
  fail("nothing in \(roles) is labelled \"\(label)\" (macwin tree \(p.pid))")
}
func check(_ result: AXError, _ what: String) {
  if result != .success { fail("\(what) was refused (AXError \(result.rawValue))") }
  print("\(what): accepted")
}

// MARK: events sent to one process

func post(_ e: CGEvent?, _ p: Target) {
  guard let e else { fail("could not make the event") }
  e.postToPid(p.pid)
}
// Private, so looked up at run time. Without it AppKit reads the click as landing on the
// window's resize corner and resizes the window, so its absence means no clicking at all.
typealias SetWindowLocation = @convention(c) (CGEvent, CGPoint) -> Void
func windowLocationSetter() -> SetWindowLocation {
  guard ProcessInfo.processInfo.environment["MACWIN_TEST_NO_SETTER"] == nil,
        let f = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "CGEventSetWindowLocation")
  else { fail("REFUSED: this macOS has no way to aim a click at a covered window. Use press", 3) }
  return unsafeBitCast(f, to: SetWindowLocation.self)
}
func pointIn(_ p: Target, _ id: Int) -> (CGPoint, CGRect) {
  let f = windowFrame(p, id), at = CGPoint(x: number(3, "x"), y: number(4, "y"))
  if !CGRect(origin: .zero, size: f.size).contains(at) { fail("(\(at.x), \(at.y)) is outside the window, \(f.size)") }
  return (at, f)
}

switch arg(0, "command (see the top of macwin.swift)") {
case "perms":
  print("screen recording: \(CGPreflightScreenCaptureAccess())")
  print("accessibility: \(AXIsProcessTrusted())")
  print("post events: \(CGPreflightPostEventAccess())")
  let session = CGSessionCopyCurrentDictionary() as? [String: Any]
  print("screen locked: \(session?["CGSSessionScreenIsLocked"] as? Bool ?? false)")
case "front": print(front())
case "watch":
  let end = Date().addingTimeInterval(number(1, "seconds"))
  var last: pid_t = -2
  while Date() < end {
    RunLoop.current.run(until: Date().addingTimeInterval(0.05))  // the run loop is what refreshes NSWorkspace
    let now = front()
    if now != last { print(String(format: "%.3f %d", Date().timeIntervalSince1970, now)); fflush(stdout); last = now }
    if getppid() == 1 { exit(0) }  // whoever asked is gone
  }
case "list":
  for w in windows(target()) where w[kCGWindowLayer as String] as? Int == 0 {
    let f = frame(w)
    print(w[kCGWindowNumber as String] ?? 0, "\(Int(f.width))x\(Int(f.height))",
          w[kCGWindowIsOnscreen as String] as? Bool == true ? "on-screen" : "off-screen", w[kCGWindowName as String] ?? "")
  }
case "shot": shot(target(), Int(number(2, "window")), arg(3, "output file"))
case "tree":
  for f in search(target(), { (pressable + fields).contains(role($0)) && !labels($0).isEmpty }) {
    print(role(f.element), labels(f.element).map { "\"\($0)\"" }.joined(separator: " "), f.inWebPage ? "(web page)" : "")
  }
case "press":
  let p = target(), c = control(p, arg(2, "label"), pressable)
  refuseIfFront(p)
  check(AXUIElementPerformAction(c.element, kAXPressAction as CFString), "press")
case "set":
  let p = target(), c = control(p, arg(2, "label"), fields), text = arg(3, "text")
  // Setting a web field reports success, but the page gets no input event.
  if c.inWebPage { fail("REFUSED: a web page would not notice. Use focus, then type", 3) }
  refuseIfFront(p)
  check(AXUIElementSetAttributeValue(c.element, kAXValueAttribute as CFString, text as CFString), "set")
  if value(c.element, kAXValueAttribute) as? String != text { fail("the field does not hold the text afterwards") }
case "focus":
  let p = target(), c = control(p, arg(2, "label"), fields)
  refuseIfFront(p)
  check(AXUIElementSetAttributeValue(c.element, kAXFocusedAttribute as CFString, kCFBooleanTrue), "focus")
case "type":
  let p = target()
  for character in arg(2, "text") {
    refuseIfFront(p)  // each time: the owner may switch to it halfway
    let units = Array(String(character).utf16)
    for down in [true, false] {
      let e = CGEvent(keyboardEventSource: nil, virtualKey: 0, keyDown: down)
      e?.keyboardSetUnicodeString(stringLength: units.count, unicodeString: units)
      post(e, p)
    }
    usleep(20_000)
  }
  usleep(50_000)
  print("sent \(arg(2, "text").count) characters; capture again to see whether they arrived")
case "click":
  let p = target(), id = Int(number(2, "window")), aim = windowLocationSetter(), (at, f) = pointIn(p, id)
  refuseIfFront(p)
  for kind in [NSEvent.EventType.leftMouseDown, .leftMouseUp] {
    // An NSEvent carries the window number, which is how AppKit finds a covered window.
    let e = NSEvent.mouseEvent(with: kind, location: CGPoint(x: at.x, y: f.height - at.y), modifierFlags: [],
                               timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: id, context: nil,
                               eventNumber: 0, clickCount: 1, pressure: 1)?.cgEvent
    e?.location = CGPoint(x: f.minX + at.x, y: f.minY + at.y)
    if let e { aim(e, at) }
    post(e, p)
    usleep(50_000)
  }
  print("clicked")
case "scroll":
  let p = target(), id = Int(number(2, "window")), aim = windowLocationSetter(), (at, f) = pointIn(p, id)
  refuseIfFront(p)
  let e = CGEvent(scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 1, wheel1: Int32(number(5, "dy")), wheel2: 0, wheel3: 0)
  e?.location = CGPoint(x: f.minX + at.x, y: f.minY + at.y)
  for field in [CGEventField.mouseEventWindowUnderMousePointer, .mouseEventWindowUnderMousePointerThatCanHandleThisEvent,
                CGEventField(rawValue: 51)!] {  // 51: the window number AppKit reads
    e?.setIntegerValueField(field, value: Int64(id))
  }
  if let e { aim(e, at) }
  post(e, p)
  usleep(50_000)
  print("scrolled")
default: fail("unknown command \(args[0])", 2)
}
