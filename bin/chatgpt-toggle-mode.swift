import Cocoa
import ApplicationServices
import CoreGraphics

if !AXIsProcessTrusted() {
    fputs("AI 遥控台 缺少辅助功能权限：请在「系统设置 → 隐私与安全性 → 辅助功能」中把「AI 遥控台」开关先关再开一次（因刚更新了软件签名）\n", stderr)
    exit(10)
}

guard let app = NSWorkspace.shared.runningApplications.first(where: {
    $0.activationPolicy == .regular && ($0.localizedName == "ChatGPT" || $0.bundleIdentifier == "com.openai.codex")
}) else {
    fputs("ChatGPT 未运行\n", stderr)
    exit(1)
}

let isStatusOnly = CommandLine.arguments.count > 1 && CommandLine.arguments[1] == "status"
if !isStatusOnly {
    app.activate()
}
let axApp = AXUIElementCreateApplication(app.processIdentifier)
AXUIElementSetAttributeValue(axApp, "AXManualAccessibility" as CFString, kCFBooleanTrue)
AXUIElementSetAttributeValue(axApp, "AXEnhancedUserInterface" as CFString, kCFBooleanTrue)
usleep(isStatusOnly ? 80_000 : 180_000)

func strAttr(_ el: AXUIElement, _ attr: String) -> String {
    var val: AnyObject?
    if AXUIElementCopyAttributeValue(el, attr as CFString, &val) == .success, let s = val as? String {
        return s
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

func clickPoint(_ pt: CGPoint) {
    let down = CGEvent(mouseEventSource: nil, mouseType: .leftMouseDown, mouseCursorPosition: pt, mouseButton: .left)
    let up = CGEvent(mouseEventSource: nil, mouseType: .leftMouseUp, mouseCursorPosition: pt, mouseButton: .left)
    down?.post(tap: .cghidEventTap)
    usleep(40_000)
    up?.post(tap: .cghidEventTap)
}

func findFirst(_ el: AXUIElement, depth: Int, maxDepth: Int, predicate: (AXUIElement) -> Bool) -> AXUIElement? {
    if depth > maxDepth { return nil }
    if predicate(el) { return el }
    var ch: AnyObject?
    if AXUIElementCopyAttributeValue(el, kAXChildrenAttribute as CFString, &ch) == .success,
       let list = ch as? [AXUIElement] {
        for c in list {
            if let found = findFirst(c, depth: depth + 1, maxDepth: maxDepth, predicate: predicate) {
                return found
            }
        }
    }
    return nil
}

func getMainWindow() -> AXUIElement? {
    var winVal: AnyObject?
    if AXUIElementCopyAttributeValue(axApp, kAXWindowsAttribute as CFString, &winVal) == .success,
       let wins = winVal as? [AXUIElement] {
        return wins.first
    }
    return nil
}

guard let win = getMainWindow() else {
    fputs("未找到 ChatGPT 窗口\n", stderr)
    exit(1)
}

let modeBtn = findFirst(win, depth: 0, maxDepth: 25) { el in
    let role = strAttr(el, kAXRoleAttribute)
    if role != "AXPopUpButton" && role != "AXButton" && role != "AXMenuButton" { return false }
    let t = strAttr(el, kAXTitleAttribute)
    let d = strAttr(el, kAXDescriptionAttribute)
    let combined = "\(t) \(d)"
    return combined.contains("切换模式") || combined.localizedCaseInsensitiveContains("switch mode")
}

guard let btn = modeBtn else {
    fputs("未找到切换模式按钮（请确认侧边栏已展开）\n", stderr)
    exit(2)
}

let label = "\(strAttr(btn, kAXTitleAttribute)) \(strAttr(btn, kAXDescriptionAttribute))"
let currentlyCodex = label.localizedCaseInsensitiveContains("codex")

if CommandLine.arguments.count > 1 && CommandLine.arguments[1] == "status" {
    print(currentlyCodex ? "Codex" : "GPT")
    exit(0)
}

let targetMode = currentlyCodex ? "ChatGPT" : "Codex"

// Open the mode dropdown menu
let pressResult = AXUIElementPerformAction(btn, kAXPressAction as CFString)
if pressResult != .success {
    let f = frameOf(btn)
    clickPoint(CGPoint(x: f.midX, y: f.midY))
}
usleep(260_000)

// Search both the window and the application root (popovers/menus may be sibling windows or menu roles)
var roots: [AXUIElement] = [win, axApp]
var winVal2: AnyObject?
if AXUIElementCopyAttributeValue(axApp, kAXWindowsAttribute as CFString, &winVal2) == .success,
   let allWins = winVal2 as? [AXUIElement] {
    roots = allWins + [axApp]
}

var targetItem: AXUIElement? = nil
for root in roots {
    if let found = findFirst(root, depth: 0, maxDepth: 26, predicate: { el in
        let role = strAttr(el, kAXRoleAttribute)
        if role != "AXMenuItem" && role != "AXButton" && role != "AXRadioButton" && role != "AXMenuItemCheckbox" && role != "AXStaticText" {
            return false
        }
        let t = strAttr(el, kAXTitleAttribute)
        let d = strAttr(el, kAXDescriptionAttribute)
        let v = strAttr(el, kAXValueAttribute)
        let text = "\(t) \(d) \(v)".trimmingCharacters(in: .whitespacesAndNewlines)
        if text.contains("切换模式") || text.localizedCaseInsensitiveContains("switch mode") {
            return false
        }
        return text.localizedCaseInsensitiveContains(targetMode)
    }) {
        targetItem = found
        break
    }
}

if let item = targetItem {
    let itemPress = AXUIElementPerformAction(item, kAXPressAction as CFString)
    if itemPress != .success {
        let f = frameOf(item)
        if f.width > 0 && f.height > 0 {
            clickPoint(CGPoint(x: f.midX, y: f.midY))
        }
    }
    print(targetMode)
    exit(0)
} else {
    fputs("菜单已展开但未找到 \(targetMode) 选项\n", stderr)
    exit(3)
}
