import XCTest
import Network
import UIKit
import ObjectiveC

// One long-running UI test that drives any app on a real iPhone or iPad over
// HTTP, so each tap costs one request instead of a new xcodebuild run.
// Start it with tools/ios-device-server/serve.sh; talk to it with hsd.
final class DeviceServer: XCTestCase {
    var app = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")

    func testServe() throws {
        continueAfterFailure = true
        if ProcessInfo.processInfo.environment["HSD_WAIT_IDLE"] != "1" { Self.skipIdleWait() }
        if let b = ProcessInfo.processInfo.environment["HSD_BUNDLE"], !b.isEmpty {
            app = XCUIApplication(bundleIdentifier: b)
        }
        let port = NWEndpoint.Port(rawValue: UInt16(ProcessInfo.processInfo.environment["HSD_PORT"] ?? "") ?? 8100)!
        let listener = try NWListener(using: .tcp, on: port)
        listener.newConnectionHandler = { [weak self] c in
            c.start(queue: .main)
            self?.read(c, Data())
        }
        listener.start(queue: .main)
        print("HSD ready port \(port.rawValue) ips \(Self.addresses().joined(separator: ","))")
        // The device shows "Automation Running" for as long as this test runs, so
        // it ends itself: after HSD_IDLE_MIN minutes with no request (default 10),
        // at the latest after HSD_HOURS (default 2), or on /stop.
        let env = ProcessInfo.processInfo.environment
        let stopAt = Date().addingTimeInterval((Double(env["HSD_HOURS"] ?? "") ?? 2) * 3600)
        let idle = (Double(env["HSD_IDLE_MIN"] ?? "") ?? 10) * 60
        while !stop && Date() < stopAt && Date().timeIntervalSince(lastRequest) < idle { RunLoop.main.run(until: Date().addingTimeInterval(0.2)) }
        listener.cancel()
        print("HSD stopped")
    }

    var stop = false
    var lastRequest = Date()

    func read(_ c: NWConnection, _ acc: Data) {
        c.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] d, _, done, err in
            guard let self else { return }
            var buf = acc; if let d { buf.append(d) }
            if let s = String(data: buf, encoding: .utf8), s.contains("\r\n\r\n") {
                self.handle(c, String(s.split(separator: "\r\n").first ?? ""))
            } else if done || err != nil { c.cancel() } else { self.read(c, buf) }
        }
    }

    func reply(_ c: NWConnection, _ body: Data, _ type: String = "text/plain; charset=utf-8", _ code: String = "200 OK") {
        var h = "HTTP/1.1 \(code)\r\nContent-Type: \(type)\r\nContent-Length: \(body.count)\r\nConnection: close\r\n\r\n".data(using: .utf8)!
        h.append(body)
        c.send(content: h, completion: .contentProcessed { _ in c.cancel() })
    }

    func handle(_ c: NWConnection, _ line: String) {
        let parts = line.split(separator: " ")
        guard parts.count >= 2, let u = URLComponents(string: String(parts[1])) else { return reply(c, Data("bad request".utf8), "text/plain", "400 Bad Request") }
        var q: [String: String] = [:]
        for i in u.queryItems ?? [] { q[i.name] = i.value ?? "" }
        let t0 = Date()
        lastRequest = t0
        var out = "ok"
        switch u.path {
        case "/shot":
            // The screen as PNG, from inside the test: well under a second,
            // where devicectl capture takes about three.
            let shot = XCUIScreen.main.screenshot().image
            let w = Double(q["w"] ?? "") ?? 900
            let scale = min(1, w / shot.size.width)
            let size = CGSize(width: shot.size.width * scale, height: shot.size.height * scale)
            let fmt = UIGraphicsImageRendererFormat(); fmt.scale = 1
            let png = UIGraphicsImageRenderer(size: size, format: fmt).pngData { _ in shot.draw(in: CGRect(origin: .zero, size: size)) }
            return reply(c, png, "image/png")
        case "/tap":
            let x = Double(q["x"] ?? "") ?? 0, y = Double(q["y"] ?? "") ?? 0
            let p = app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: x, dy: y))
            if let d = Double(q["hold"] ?? "") { p.press(forDuration: d) } else { p.tap() }
        case "/swipe":
            let v = ["x1", "y1", "x2", "y2"].map { Double(q[$0] ?? "") ?? 0 }
            let o = app.coordinate(withNormalizedOffset: .zero)
            o.withOffset(CGVector(dx: v[0], dy: v[1])).press(forDuration: 0.05, thenDragTo: o.withOffset(CGVector(dx: v[2], dy: v[3])))
        case "/drag":
            // A finger that holds, then moves slowly: what drawing, ordering by
            // handle, and long-press gestures need. /swipe is a fast flick and
            // can draw nothing on a canvas that listens for a held touch.
            let v = ["x1", "y1", "x2", "y2"].map { Double(q[$0] ?? "") ?? 0 }
            let hold = Double(q["hold"] ?? "") ?? 0.3
            let o = app.coordinate(withNormalizedOffset: .zero)
            o.withOffset(CGVector(dx: v[0], dy: v[1])).press(forDuration: hold, thenDragTo: o.withOffset(CGVector(dx: v[2], dy: v[3])), withVelocity: .slow, thenHoldForDuration: 0.2)
        case "/press":
            // A control by label, identifier, title, or value; system alerts too.
            // Found in one snapshot (whose errors are thrown, not recorded as a
            // test failure) and tapped at its center. A query that timed out
            // while an app was launching once failed the test and ended the
            // server (measured, December 10, 2026).
            let l = (q["l"] ?? "").lowercased()
            let idx = Int(q["i"] ?? "") ?? 0
            var hits: [CGRect] = []
            for target in [app, springboard] {
                guard let snap = try? target.snapshot() else { continue }
                Self.find(snap, l, &hits)
                if !hits.isEmpty { break }
            }
            if idx < hits.count {
                let f = hits[idx]
                app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: f.midX, dy: f.midY)).tap()
            } else { out = "missing \(l)" }
        case "/type":
            // Into the focused field. With no keyboard up, typeText fails the
            // test (ending the server), so it is checked first from a snapshot;
            // some apps' fields refuse it even then: tap the on-screen keys.
            var keyboard = false
            for target in [app, springboard] { if let snap = try? target.snapshot(), Self.has(snap, .keyboard) { keyboard = true; break } }
            if keyboard { app.typeText(q["t"] ?? "") } else { out = "no keyboard is up" }
        case "/tree":
            // The whole hierarchy in one snapshot call, not one query per element.
            let target = q["app"] == "springboard" ? springboard : app
            if let s = try? target.snapshot() { var lines: [String] = []; Self.walk(s, 0, &lines); out = lines.joined(separator: "\n") } else { out = "no snapshot" }
        case "/app":
            if let b = q["b"], !b.isEmpty { app = XCUIApplication(bundleIdentifier: b) }
            if q["launch"] == "1" { app.launch() } else { app.activate() }
            out = "app \(q["b"] ?? "") state \(app.state.rawValue)"
        case "/home":
            XCUIDevice.shared.press(.home)
        case "/stop":
            stop = true
        case "/ping":
            out = "pong"
        default:
            return reply(c, Data("unknown \(u.path)".utf8), "text/plain", "404 Not Found")
        }
        reply(c, Data((out + "\n# \(Int(Date().timeIntervalSince(t0) * 1000)) ms\n").utf8))
    }

    // XCUITest waits for the app to go idle before every action. A video call
    // never goes idle, so each tap waited out a long timeout (measured in
    // Zoom: 15 s and more). Skip the wait, as WebDriverAgent does; judge the
    // effect from the next screenshot instead. HSD_WAIT_IDLE=1 keeps it.
    static func skipIdleWait() {
        guard let cls = NSClassFromString("XCUIApplicationProcess") else { return }
        let one: @convention(block) (AnyObject, Bool) -> Void = { _, _ in }
        let two: @convention(block) (AnyObject, Bool, Bool) -> Void = { _, _, _ in }
        if let m = class_getInstanceMethod(cls, NSSelectorFromString("waitForQuiescenceIncludingAnimationsIdle:")) {
            method_setImplementation(m, imp_implementationWithBlock(one))
        }
        if let m = class_getInstanceMethod(cls, NSSelectorFromString("waitForQuiescenceIncludingAnimationsIdle:isPreEvent:")) {
            method_setImplementation(m, imp_implementationWithBlock(two))
        }
    }

    static func has(_ s: XCUIElementSnapshot, _ type: XCUIElement.ElementType) -> Bool {
        if s.elementType == type { return true }
        return s.children.contains { has($0, type) }
    }

    static func find(_ s: XCUIElementSnapshot, _ l: String, _ hits: inout [CGRect]) {
        let names = [s.label, s.identifier, s.title, (s.value as? String) ?? ""].map { $0.lowercased() }
        if names.contains(l), s.frame.width > 0, s.frame.height > 0 { hits.append(s.frame) }
        for k in s.children { find(k, l, &hits) }
    }

    static func walk(_ s: XCUIElementSnapshot, _ depth: Int, _ lines: inout [String]) {
        let f = s.frame
        let text = [s.label, s.identifier, (s.value as? String) ?? "", s.placeholderValue ?? ""].filter { !$0.isEmpty }
        if !text.isEmpty {
            lines.append("\(String(repeating: " ", count: min(depth, 12)))\(s.elementType.rawValue) [\(Int(f.midX)),\(Int(f.midY)) \(Int(f.width))x\(Int(f.height))] \(text.joined(separator: " | ").prefix(160))")
        }
        for k in s.children { walk(k, depth + 1, &lines) }
    }

    static func addresses() -> [String] {
        var out: [String] = []
        var ifs: UnsafeMutablePointer<ifaddrs>?
        guard getifaddrs(&ifs) == 0, let first = ifs else { return out }
        defer { freeifaddrs(ifs) }
        for p in sequence(first: first, next: { $0.pointee.ifa_next }) {
            let a = p.pointee
            guard let sa = a.ifa_addr, sa.pointee.sa_family == UInt8(AF_INET) else { continue }
            let name = String(cString: a.ifa_name)
            var host = [CChar](repeating: 0, count: Int(NI_MAXHOST))
            getnameinfo(sa, socklen_t(sa.pointee.sa_len), &host, socklen_t(host.count), nil, 0, NI_NUMERICHOST)
            let ip = String(cString: host)
            if ip != "127.0.0.1" { out.append("\(name)=\(ip)") }
        }
        return out
    }
}
