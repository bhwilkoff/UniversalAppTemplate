// The app test_macwin_live.py drives: a small window at the very back, under a cover
// of its own, that writes down every event it receives. An accessory app never calls
// activate, so it has no way to the front.
import AppKit
import WebKit

func log(_ s: String) { print(s); fflush(stdout) }
class Pad: NSView {
  override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true }
  override func mouseDown(with e: NSEvent) { log("pad clicked \(convert(e.locationInWindow, from: nil))") }
  override func scrollWheel(with e: NSEvent) { log("pad scrolled \(e.scrollingDeltaY)") }
  override func draw(_ r: NSRect) { NSColor.systemTeal.setFill(); bounds.fill() }
}
class App: NSObject, NSApplicationDelegate, NSTextFieldDelegate, WKScriptMessageHandler {
  var window: NSWindow!, cover: NSWindow!, minimize: DispatchSourceSignal!
  let count = NSTextField(labelWithString: "0")
  @objc func pressed() { log("button pressed") }
  func controlTextDidChange(_ n: Notification) { log("field typed \((n.object as! NSTextField).stringValue)") }
  func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) { log("web \(m.body)") }
  func applicationDidBecomeActive(_ n: Notification) { log("BECAME ACTIVE") }
  func applicationDidFinishLaunching(_ n: Notification) {
    let f = NSRect(x: 200, y: 200, width: 420, height: 300)
    window = NSWindow(contentRect: f, styleMask: [.titled, .resizable, .miniaturizable], backing: .buffered, defer: false)
    window.title = "macwin probe"
    let v = window.contentView!
    let b = NSButton(title: "Probe Button", target: self, action: #selector(pressed))
    b.frame = NSRect(x: 10, y: 260, width: 140, height: 30)
    let t = NSTextField(frame: NSRect(x: 160, y: 262, width: 160, height: 24))
    (t.placeholderString, t.delegate) = ("Probe Field", self)
    count.frame = NSRect(x: 340, y: 262, width: 70, height: 24)
    let c = WKWebViewConfiguration()
    c.userContentController.add(self, name: "p")
    let web = WKWebView(frame: NSRect(x: 10, y: 10, width: 400, height: 100), configuration: c)
    web.loadHTMLString("""
      <button onclick="webkit.messageHandlers.p.postMessage('pressed')">Web Button</button>
      <input aria-label="Web Field" oninput="webkit.messageHandlers.p.postMessage('typed '+this.value)">
      """, baseURL: nil)
    for s in [b, t, count, web, Pad(frame: NSRect(x: 10, y: 120, width: 400, height: 130))] { v.addSubview(s) }
    window.orderBack(nil)
    cover = NSWindow(contentRect: f.insetBy(dx: -10, dy: -40), styleMask: .borderless, backing: .buffered, defer: false)
    cover.backgroundColor = .darkGray
    cover.order(.above, relativeTo: window.windowNumber)
    var n = 0
    Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { _ in n += 1; self.count.stringValue = "\(n)" }
    NotificationCenter.default.addObserver(forName: NSWindow.didResizeNotification, object: window, queue: nil) { _ in log("RESIZED") }
    signal(SIGUSR1, SIG_IGN)
    minimize = DispatchSource.makeSignalSource(signal: SIGUSR1, queue: .main)
    minimize.setEventHandler { self.window.miniaturize(nil) }
    minimize.resume()
    DispatchQueue.main.asyncAfter(deadline: .now() + 1) {
      log("ready \(getpid()) \(self.window.windowNumber) visible=\(self.window.occlusionState.contains(.visible))")
    }
  }
}
let app = App()
NSApplication.shared.setActivationPolicy(.accessory)
NSApp.delegate = app
NSApp.run()
