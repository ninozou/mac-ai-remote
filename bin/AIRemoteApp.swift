import Cocoa
import WebKit
import ApplicationServices

class ConsoleAppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate {
    lazy var projectDir: String = {
        if let configured = Bundle.main.object(forInfoDictionaryKey: "AIRemoteProjectDir") as? String,
           !configured.isEmpty,
           FileManager.default.fileExists(atPath: configured) {
            return configured
        }
        return FileManager.default.currentDirectoryPath
    }()

    lazy var nodePath: String = {
        let home = FileManager.default.homeDirectoryForCurrentUser.path
        let candidates = [
            "\(home)/.local/bin/node",
            "/opt/homebrew/bin/node",
            "/usr/local/bin/node",
            "/usr/bin/node",
        ]
        for path in candidates {
            if FileManager.default.isExecutableFile(atPath: path) {
                return path
            }
        }
        return "/usr/local/bin/node"
    }()

    var window: NSWindow!
    var webView: WKWebView!
    var serverProcess: Process?

    func applicationDidFinishLaunching(_ notification: Notification) {
        let opts = [kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary
        _ = AXIsProcessTrustedWithOptions(opts)

        startServer()
        createMainWindow()
        waitAndLoadConsole()
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        return true
    }

    func applicationWillTerminate(_ notification: Notification) {
        stopServer()
    }

    func killExistingPort() {
        let task = Process()
        task.executableURL = URL(fileURLWithPath: "/bin/zsh")
        task.arguments = ["-c", "lsof -ti :3847 | xargs kill -9 2>/dev/null || true"]
        try? task.run()
        task.waitUntilExit()
    }

    func startServer() {
        stopServer()
        killExistingPort()

        let home = FileManager.default.homeDirectoryForCurrentUser.path
        let proc = Process()
        proc.executableURL = URL(fileURLWithPath: nodePath)
        proc.arguments = ["server.js"]
        proc.currentDirectoryURL = URL(fileURLWithPath: projectDir)
        var env = ProcessInfo.processInfo.environment
        env["LANG"] = "en_US.UTF-8"
        env["LC_ALL"] = "en_US.UTF-8"
        env["PATH"] = "\(home)/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
        proc.environment = env
        proc.standardOutput = FileHandle.nullDevice
        proc.standardError = FileHandle.nullDevice

        try? proc.run()
        serverProcess = proc
    }

    func stopServer() {
        if let p = serverProcess, p.isRunning {
            p.terminate()
            p.waitUntilExit()
        }
        serverProcess = nil
    }

    func createMainWindow() {
        let frame = NSRect(x: 0, y: 0, width: 1080, height: 700)
        window = NSWindow(
            contentRect: frame,
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.title = "AI 遥控台"
        window.minSize = NSSize(width: 640, height: 480)
        window.center()
        window.isReleasedWhenClosed = false
        window.delegate = self
        window.appearance = NSAppearance(named: .darkAqua)
        window.backgroundColor = NSColor(calibratedRed: 0.075, green: 0.071, blue: 0.063, alpha: 1)
        window.titlebarAppearsTransparent = true

        let config = WKWebViewConfiguration()
        webView = WKWebView(frame: window.contentView!.bounds, configuration: config)
        webView.autoresizingMask = [.width, .height]
        webView.setValue(false, forKey: "drawsBackground")
        window.contentView?.addSubview(webView)

        let mainMenu = NSMenu()
        let appMenuItem = NSMenuItem()
        mainMenu.addItem(appMenuItem)
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "退出 AI 遥控台", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appMenuItem.submenu = appMenu

        let editMenuItem = NSMenuItem()
        mainMenu.addItem(editMenuItem)
        let editMenu = NSMenu(title: "编辑")
        editMenu.addItem(withTitle: "复制", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "全选", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editMenuItem.submenu = editMenu
        NSApp.mainMenu = mainMenu

        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    func waitAndLoadConsole(attempt: Int = 0) {
        guard let healthUrl = URL(string: "http://127.0.0.1:3847/api/health") else { return }
        URLSession.shared.dataTask(with: healthUrl) { _, resp, _ in
            if let http = resp as? HTTPURLResponse, http.statusCode == 200 {
                DispatchQueue.main.async {
                    if let consoleUrl = URL(string: "http://127.0.0.1:3847/console") {
                        self.webView.load(URLRequest(url: consoleUrl, cachePolicy: .reloadIgnoringLocalCacheData))
                    }
                }
            } else if attempt < 25 {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) {
                    self.waitAndLoadConsole(attempt: attempt + 1)
                }
            }
        }.resume()
    }
}

let app = NSApplication.shared
app.setActivationPolicy(.regular)
let delegate = ConsoleAppDelegate()
app.delegate = delegate
app.run()
