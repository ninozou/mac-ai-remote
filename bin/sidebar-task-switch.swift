import Cocoa
import ApplicationServices
import CoreGraphics

let args = CommandLine.arguments
let appName = args.count > 1 ? args[1] : "Antigravity"
let direction = args.count > 2 ? args[2] : "next" // "prev" | "next" | "list"

guard let app = NSWorkspace.shared.runningApplications.first(where: { $0.localizedName == appName }) else {
    fputs("\(appName) 未运行\n", stderr)
    exit(1)
}

if direction != "list" && !app.isActive {
    app.activate()
    usleep(50_000)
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

func clickPoint(_ pt: CGPoint) {
    let down = CGEvent(mouseEventSource: nil, mouseType: .leftMouseDown, mouseCursorPosition: pt, mouseButton: .left)
    let up = CGEvent(mouseEventSource: nil, mouseType: .leftMouseUp, mouseCursorPosition: pt, mouseButton: .left)
    down?.post(tap: .cghidEventTap)
    usleep(25_000)
    up?.post(tap: .cghidEventTap)
}

var winVal: AnyObject?
guard AXUIElementCopyAttributeValue(axApp, kAXWindowsAttribute as CFString, &winVal) == .success,
      let wins = winVal as? [AXUIElement], !wins.isEmpty else {
    fputs("未找到 \(appName) 窗口\n", stderr)
    exit(2)
}

// For Chrome, prefer the window whose title contains "Gemini"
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

let winTitle = strAttr(win, kAXTitleAttribute)
let winFrame = frameOf(win)
let sidebarMaxX = winFrame.minX + 320
let maxY = winFrame.maxY - 40

struct TaskItem {
    let label: String
    let frame: CGRect
    let el: AXUIElement
}

var visitedNodes = 0
let maxNodes = 1400

// Collect candidate elements in the left sidebar in a single pruned pass
var anchorY: CGFloat = winFrame.minY + (appName == "Google Chrome" ? 405 : (appName == "Hermes" ? 360 : 215))
var rawItems: [TaskItem] = []

let agyIgnore: Set<String> = [
    "项目管理", "对话管理", "新建对话", "技能与自定义", "设置", "今天", "昨天", "最近", "项目",
    "Projects", "Conversations", "New Chat", "Settings"
]

func isTimeStamp(_ s: String) -> Bool {
    return s.range(of: #"^\d+([smhdw]|分|时|天|周|秒)$"#, options: .regularExpression) != nil
}

func walk(_ el: AXUIElement, depth: Int) {
    if depth > 30 || visitedNodes > maxNodes || rawItems.count > 60 { return }
    visitedNodes += 1

    if depth >= 4 {
        let f = frameOf(el)
        if f.width > 0 && f.minX > sidebarMaxX { return }
        if f.height > 0 && f.minY > maxY { return }
    }

    let role = strAttr(el, kAXRoleAttribute)

    if appName == "Google Chrome" {
        if role == "AXButton" {
            let t = strAttr(el, kAXTitleAttribute)
            let d = strAttr(el, kAXDescriptionAttribute)
            if t.contains("全部") || d.contains("全部") || t == "Recent" {
                let f = frameOf(el)
                if f.minY > winFrame.minY + 120 {
                    anchorY = max(anchorY, f.maxY)
                }
            }
        } else if role == "AXLink" {
            let txt = !strAttr(el, kAXTitleAttribute).isEmpty ? strAttr(el, kAXTitleAttribute) : strAttr(el, kAXDescriptionAttribute)
            if !txt.isEmpty && !["发起新对话", "库", "已安排", "自定义", "视频", "新建笔记本", "New chat"].contains(txt) {
                let f = frameOf(el)
                if f.minX >= winFrame.minX && f.minX < sidebarMaxX && f.width >= 120 && f.height >= 24 && f.height <= 46 && f.maxY < maxY {
                    rawItems.append(TaskItem(label: txt, frame: f, el: el))
                    return
                }
            }
        }
    } else if appName == "Hermes" {
        if role == "AXButton" {
            let txt = !strAttr(el, kAXTitleAttribute).isEmpty ? strAttr(el, kAXTitleAttribute) : strAttr(el, kAXDescriptionAttribute)
            if txt == "会话" || txt == "新建会话" {
                let f = frameOf(el)
                if f.minY > winFrame.minY + 120 && f.minY < winFrame.minY + 520 {
                    anchorY = min(anchorY, f.maxY)
                }
                return
            }
            if !txt.isEmpty && !txt.hasPrefix("收起 ") && !txt.hasPrefix("展开 ") &&
               !["技能与工具", "消息平台", "产物", "定时任务", "会话地图", "DeepSeek 用量", "已置顶"].contains(txt) {
                let f = frameOf(el)
                if f.minX >= winFrame.minX && f.minX < sidebarMaxX && f.width >= 100 && f.height >= 19 && f.height <= 36 && f.maxY < maxY {
                    rawItems.append(TaskItem(label: txt, frame: f, el: el))
                    return
                }
            }
        }
    } else {
        // Antigravity and other sidebar apps
        if role == "AXStaticText" {
            let txt = strAttr(el, kAXValueAttribute)
            if !txt.isEmpty && !agyIgnore.contains(txt) && !isTimeStamp(txt) {
                let f = frameOf(el)
                if f.minX >= winFrame.minX && f.minX < sidebarMaxX && f.width > 36 && f.height >= 12 && f.height <= 36 && f.maxY < maxY {
                    rawItems.append(TaskItem(label: txt, frame: f, el: el))
                    return
                }
            }
        }
    }

    var ch: AnyObject?
    if AXUIElementCopyAttributeValue(el, kAXChildrenAttribute as CFString, &ch) == .success,
       let list = ch as? [AXUIElement] {
        for c in list { walk(c, depth: depth + 1) }
    }
}

walk(win, depth: 0)

// Filter items strictly below the detected sidebar section anchor & deduplicate rows
let filtered = rawItems.filter { $0.frame.minY >= anchorY - 4 }.sorted { $0.frame.minY < $1.frame.minY }
var items: [TaskItem] = []
for item in filtered {
    if let last = items.last, abs(last.frame.minY - item.frame.minY) < 14 {
        continue
    }
    items.append(item)
}

if direction == "list" {
    for (i, it) in items.enumerated() {
        print("[\(i)] \(it.label) @y=\(Int(it.frame.minY - winFrame.minY))")
    }
    exit(0)
}

if items.isEmpty {
    fputs("未在侧边栏找到任务列表\n", stderr)
    exit(3)
}

let statePath = "/tmp/mac-ai-remote-task-idx.json"
var stateDict: [String: Int] = [:]
if let data = try? Data(contentsOf: URL(fileURLWithPath: statePath)),
   let decoded = try? JSONDecoder().decode([String: Int].self, from: data) {
    stateDict = decoded
}

// Auto-detect active index from Chrome window title if possible
var currentIdx = stateDict[appName] ?? 0
if appName == "Google Chrome" {
    let titlePrefix = winTitle.components(separatedBy: " - Google Gemini").first?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
    if !titlePrefix.isEmpty {
        if let matchedIdx = items.firstIndex(where: { $0.label.hasPrefix(titlePrefix) || titlePrefix.hasPrefix($0.label) }) {
            currentIdx = matchedIdx
        }
    }
}

let step = direction == "prev" ? -1 : 1
let nextIdx = (currentIdx + step + items.count) % items.count
let target = items[nextIdx]

// Prefer native AXPress for buttons/links; fallback to clicking center
let pressRes = AXUIElementPerformAction(target.el, kAXPressAction as CFString)
if pressRes != .success {
    clickPoint(CGPoint(x: target.frame.midX, y: target.frame.midY))
}

stateDict[appName] = nextIdx
if let encoded = try? JSONEncoder().encode(stateDict) {
    try? encoded.write(to: URL(fileURLWithPath: statePath))
}

print(String(target.label.prefix(16)))
exit(0)
