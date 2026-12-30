// The id of the largest window a process shows (or, with `front`, its frontmost), for `screencapture -l`: winid PID [front]
import CoreGraphics
import Foundation

let pid = Int(CommandLine.arguments[1]) ?? -1
let windows = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
let mine = windows.filter { ($0[kCGWindowOwnerPID as String] as? Int) == pid && ($0[kCGWindowLayer as String] as? Int) == 0 }
let area = { (w: [String: Any]) -> Double in
    let b = w[kCGWindowBounds as String] as? [String: Double] ?? [:]
    return (b["Width"] ?? 0) * (b["Height"] ?? 0)
}
let front = CommandLine.arguments.count > 2
let big = mine.filter { area($0) > 40_000 }
if let top = front ? big.first : big.max(by: { area($0) < area($1) }), let id = top[kCGWindowNumber as String] as? Int { print(id) }
