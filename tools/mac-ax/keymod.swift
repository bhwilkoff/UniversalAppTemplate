import AppKit
// keymod <bundle> <keycode> [cmd] [ctrl] [shift] [alt]   one key with modifiers, to one app's process
let args = CommandLine.arguments
let a = NSWorkspace.shared.runningApplications.first { $0.bundleIdentifier == args[1] }!
let code = CGKeyCode(Int(args[2])!)
var f: CGEventFlags = []
for m in args.dropFirst(3) { switch m { case "cmd": f.insert(.maskCommand); case "ctrl": f.insert(.maskControl); case "shift": f.insert(.maskShift); case "alt": f.insert(.maskAlternate); default: break } }
let d = CGEvent(keyboardEventSource: nil, virtualKey: code, keyDown: true)!; d.flags = f; d.postToPid(a.processIdentifier)
usleep(60000)
let u = CGEvent(keyboardEventSource: nil, virtualKey: code, keyDown: false)!; u.flags = f; u.postToPid(a.processIdentifier)
