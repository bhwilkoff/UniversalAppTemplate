import XCTest

/// Sets the simulated iPhone Duo's hinge and leaves it so: the screen pictures are taken after this test has ended
/// (shots/lanes/apple.py). `HINGE` is `open` or `closed`. XCUIHinge needs Xcode 27.3 and an iOS 27.3 runtime; an older
/// runtime refuses the angle as "unsupported on this device".
final class Open: XCTestCase {
    func testHinge() throws {
        let hinge = try XCTUnwrap(XCUIDevice.shared.hinge, "this device has no hinge")
        let angle: CGFloat = ProcessInfo.processInfo.environment["HINGE"] == "closed" ? 0 : .pi
        hinge.angle = angle
        // The setter returns before the hinge has stopped.
        let end = Date().addingTimeInterval(20)
        while abs(hinge.angle - angle) > 0.02, Date() < end { sleep(1) }
        XCTAssertEqual(hinge.angle, angle, accuracy: 0.02, "the hinge did not arrive")
        sleep(3)        // the other display takes over
    }
}
