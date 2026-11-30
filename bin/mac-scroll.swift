import Cocoa
import CoreGraphics

let args = CommandLine.arguments
let direction = args.count > 1 ? args[1] : "down"
let delta: Int32 = direction == "up" ? 8 : -8

// Move cursor gently to center of frontmost window if we can read its bounds, else scroll at current mouse location
if let frontApp = NSWorkspace.shared.frontmostApplication {
    let pid = frontApp.processIdentifier
    let options: CGWindowListOption = [.optionOnScreenOnly, .excludeDesktopElements]
    if let windowList = CGWindowListCopyWindowInfo(options, kCGNullWindowID) as? [[String: Any]] {
        for win in windowList {
            if let winPid = win[kCGWindowOwnerPID as String] as? pid_t,
               winPid == pid,
               let layer = win[kCGWindowLayer as String] as? Int, layer == 0,
               let bounds = win[kCGWindowBounds as String] as? [String: CGFloat],
               let x = bounds["X"], let y = bounds["Y"],
               let w = bounds["Width"], let h = bounds["Height"],
               w > 120, h > 120 {
                let targetPoint = CGPoint(x: x + w * 0.5, y: y + h * 0.45)
                CGWarpMouseCursorPosition(targetPoint)
                break
            }
        }
    }
}

if let scrollEvent = CGEvent(
    scrollWheelEvent2Source: nil,
    units: .line,
    wheelCount: 1,
    wheel1: delta,
    wheel2: 0,
    wheel3: 0
) {
    scrollEvent.post(tap: .cghidEventTap)
}
