import Cocoa
import ApplicationServices

let args = CommandLine.arguments
let appName = args.count > 1 ? args[1] : "ChatGPT"

guard AXIsProcessTrusted() else {
    print("IDLE")
    exit(0)
}

guard let app = NSWorkspace.shared.runningApplications.first(where: {
    $0.activationPolicy == .regular && ($0.localizedName == appName || (appName == "ChatGPT" && $0.bundleIdentifier == "com.openai.codex"))
}) else {
    print("IDLE")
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
      let wins = winVal as? [AXUIElement], !wins.isEmpty else {
    print("IDLE")
    exit(0)
}

let win: AXUIElement = {
    if appName == "Google Chrome" {
        for w in wins {
            if strAttr(w, kAXTitleAttribute).localizedCaseInsensitiveContains("gemini") {
                return w
            }
        }
    }
    return wins[0]
}()

let wf = frameOf(win)
let minX = wf.minX + 250
let minY = wf.maxY - 280

let busyKeywords = [
    "停止生成", "停止回答", "停止流式", "停止响应", "中止", "中断",
    "stop generating", "stop streaming", "stop response", "interrupt"
]

func isBusyLabel(_ raw: String) -> Bool {
    let s = raw.trimmingCharacters(in: .whitespacesAndNewlines)
    if s.isEmpty { return false }
    let lower = s.lowercased()
    if s == "停止" || lower == "stop" { return true }
    for kw in busyKeywords {
        if lower.contains(kw) { return true }
    }
    return false
}

var foundBusy = false
var visited = 0
let maxNodes = 1800

func walk(_ el: AXUIElement, depth: Int) {
    if foundBusy || depth > 34 || visited > maxNodes { return }
    visited += 1

    if depth >= 4 {
        let f = frameOf(el)
        if f.width > 0 && f.maxX < minX { return }
        if f.height > 0 && f.maxY < minY { return }
    }

    let role = strAttr(el, kAXRoleAttribute)
    if role == "AXButton" {
        let t = strAttr(el, kAXTitleAttribute)
        let d = strAttr(el, kAXDescriptionAttribute)
        if isBusyLabel(t) || isBusyLabel(d) {
            let f = frameOf(el)
            if f.width > 0 && f.height > 0 && f.minX >= minX && f.minY >= minY {
                foundBusy = true
                return
            }
        }
    }

    var ch: AnyObject?
    if AXUIElementCopyAttributeValue(el, kAXChildrenAttribute as CFString, &ch) == .success,
       let list = ch as? [AXUIElement] {
        for c in list {
            walk(c, depth: depth + 1)
            if foundBusy { return }
        }
    }
}

walk(win, depth: 0)
print(foundBusy ? "BUSY" : "IDLE")
exit(0)
