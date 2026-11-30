import Cocoa
import ApplicationServices

let args = CommandLine.arguments
let appName = args.count > 1 ? args[1] : "ChatGPT"

guard let app = NSWorkspace.shared.runningApplications.first(where: { $0.localizedName == appName }) else {
    print("[]")
    exit(0)
}

let axApp = AXUIElementCreateApplication(app.processIdentifier)
AXUIElementSetAttributeValue(axApp, "AXManualAccessibility" as CFString, kCFBooleanTrue)
AXUIElementSetAttributeValue(axApp, "AXEnhancedUserInterface" as CFString, kCFBooleanTrue)

func strAttr(_ el: AXUIElement, _ attr: String) -> String {
    var val: AnyObject?
    if AXUIElementCopyAttributeValue(el, attr as CFString, &val) == .success, let s = val as? String {
        return s.trimmingCharacters(in: .whitespacesAndNewlines)
    }
    return ""
}

func frameOf(_ el: AXUIElement) -> CGRect {
    var pos = CGPoint.zero
    var sz = CGSize.zero
    var pVal: AnyObject?
    if AXUIElementCopyAttributeValue(el, kAXPositionAttribute as CFString, &pVal) == .success, let v = pVal {
        AXValueGetValue(v as! AXValue, .cgPoint, &pos)
    }
    var sVal: AnyObject?
    if AXUIElementCopyAttributeValue(el, kAXSizeAttribute as CFString, &sVal) == .success, let v = sVal {
        AXValueGetValue(v as! AXValue, .cgSize, &sz)
    }
    return CGRect(origin: pos, size: sz)
}

var winVal: AnyObject?
guard AXUIElementCopyAttributeValue(axApp, kAXWindowsAttribute as CFString, &winVal) == .success,
      let wins = winVal as? [AXUIElement], let win = wins.first else {
    print("[]")
    exit(0)
}

let wf = frameOf(win)
let chatMinX = wf.minX + 260
let minY = wf.minY + 60
let maxY = wf.maxY - 90

struct TextLine {
    let y: CGFloat
    let bottom: CGFloat
    let text: String
}

var lines: [TextLine] = []
var visited = 0
let maxNodes = 2600

func walk(_ el: AXUIElement, depth: Int) {
    if depth > 42 || visited > maxNodes || lines.count > 260 { return }
    visited += 1

    if depth >= 4 {
        let f = frameOf(el)
        if f.width > 0 && f.maxX < chatMinX { return }
        if f.height > 0 && (f.maxY < minY || f.minY > maxY) { return }
    }

    let role = strAttr(el, kAXRoleAttribute)
    if role == "AXStaticText" {
        let txt = strAttr(el, kAXValueAttribute)
        if txt.count >= 2 {
            let f = frameOf(el)
            if f.minX >= chatMinX && f.minY >= minY && f.maxY <= maxY && f.height > 0 {
                lines.append(TextLine(y: f.minY, bottom: f.maxY, text: txt))
            }
        }
        return
    }

    var ch: AnyObject?
    if AXUIElementCopyAttributeValue(el, kAXChildrenAttribute as CFString, &ch) == .success,
       let list = ch as? [AXUIElement] {
        for c in list { walk(c, depth: depth + 1) }
    }
}

walk(win, depth: 0)

lines.sort { $0.y < $1.y }

// Group lines into distinct message bubbles by vertical gap (> 32px)
var blocks: [String] = []
var currentParts: [String] = []
var lastBottom: CGFloat = -1

for line in lines {
    if lastBottom > 0 && (line.y - lastBottom) > 34 {
        let joined = currentParts.joined(separator: "\n").trimmingCharacters(in: .whitespacesAndNewlines)
        if joined.count >= 4 {
            blocks.append(joined)
        }
        currentParts = []
    }
    if currentParts.last != line.text {
        currentParts.append(line.text)
    }
    lastBottom = max(lastBottom, line.bottom)
}
if !currentParts.isEmpty {
    let joined = currentParts.joined(separator: "\n").trimmingCharacters(in: .whitespacesAndNewlines)
    if joined.count >= 4 {
        blocks.append(joined)
    }
}

let latest = Array(blocks.suffix(5))
struct ReplyOut: Encodable {
    let text: String
}
let payload = latest.map { ReplyOut(text: String($0.prefix(1500))) }
if let data = try? JSONEncoder().encode(payload), let json = String(data: data, encoding: .utf8) {
    print(json)
} else {
    print("[]")
}
