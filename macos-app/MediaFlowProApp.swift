import Cocoa
import WebKit
import SwiftUI
import ServiceManagement

final class AppSchemeHandler: NSObject, WKURLSchemeHandler {
    private let webRoot: URL
    private let apiBaseURL: String
    private let lock = NSLock()
    private var activeTasks: [ObjectIdentifier: URLSessionDataTask] = [:]

    init(webRoot: URL, apiBaseURL: String) {
        self.webRoot = webRoot
        self.apiBaseURL = apiBaseURL
    }

    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        guard let url = urlSchemeTask.request.url else {
            urlSchemeTask.didFailWithError(URLError(.badURL))
            return
        }

        let path = url.path
        if path.hasPrefix("/api/") || path == "/api" || path.hasPrefix("/__cpanel_proxy/") {
            let forwardPath = path.hasPrefix("/__cpanel_proxy")
                ? String(path.dropFirst("/__cpanel_proxy".count))
                : path
            forwardApiRequest(urlSchemeTask: urlSchemeTask, path: forwardPath.isEmpty ? "/" : forwardPath, query: url.query)
            return
        }

        let relPath = path.hasPrefix("/") ? String(path.dropFirst()) : path
        let candidate = webRoot.appendingPathComponent(relPath).standardizedFileURL
        let rootPath = webRoot.standardizedFileURL.path

        var fileURL: URL?
        var isDir: ObjCBool = false
        if candidate.path.hasPrefix(rootPath),
           FileManager.default.fileExists(atPath: candidate.path, isDirectory: &isDir) {
            if isDir.boolValue {
                let idx = candidate.appendingPathComponent("index.html")
                if FileManager.default.fileExists(atPath: idx.path) {
                    fileURL = idx
                }
            } else {
                fileURL = candidate
            }
        }

        if fileURL == nil {
            let ext = (relPath as NSString).pathExtension.lowercased()
            let assetExts: Set<String> = ["js", "mjs", "css", "map", "png", "jpg", "jpeg", "gif", "svg", "webp", "ico", "woff", "woff2", "ttf", "json"]
            if !assetExts.contains(ext) {
                let idx = webRoot.appendingPathComponent("index.html")
                if FileManager.default.fileExists(atPath: idx.path) {
                    fileURL = idx
                }
            }
        }

        guard let targetURL = fileURL, let data = try? Data(contentsOf: targetURL) else {
            let resp = HTTPURLResponse(url: url, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": "text/plain"])!
            urlSchemeTask.didReceive(resp)
            urlSchemeTask.didReceive(Data("Not Found".utf8))
            urlSchemeTask.didFinish()
            return
        }

        let mime = mimeType(for: targetURL.pathExtension.lowercased())
        let headers: [String: String] = [
            "Content-Type": mime,
            "Content-Length": "\(data.count)",
            "Access-Control-Allow-Origin": "*"
        ]
        let resp = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!
        urlSchemeTask.didReceive(resp)
        urlSchemeTask.didReceive(data)
        urlSchemeTask.didFinish()
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {
        let key = ObjectIdentifier(urlSchemeTask)
        lock.lock()
        let task = activeTasks.removeValue(forKey: key)
        lock.unlock()
        task?.cancel()
    }

    private func forwardApiRequest(urlSchemeTask: WKURLSchemeTask, path: String, query: String?) {
        let qs = (query != nil && !query!.isEmpty) ? "?\(query!)" : ""
        guard !apiBaseURL.isEmpty, let targetURL = URL(string: apiBaseURL + path + qs) else {
            urlSchemeTask.didFailWithError(URLError(.badURL))
            return
        }

        var req = URLRequest(url: targetURL)
        req.httpMethod = urlSchemeTask.request.httpMethod ?? "GET"
        if let body = urlSchemeTask.request.httpBody {
            req.httpBody = body
        } else if let stream = urlSchemeTask.request.httpBodyStream {
            stream.open()
            var data = Data()
            let bufSize = 65536
            let buf = UnsafeMutablePointer<UInt8>.allocate(capacity: bufSize)
            defer {
                buf.deallocate()
                stream.close()
            }
            while stream.hasBytesAvailable {
                let read = stream.read(buf, maxLength: bufSize)
                if read > 0 {
                    data.append(buf, count: read)
                } else {
                    break
                }
            }
            if !data.isEmpty {
                req.httpBody = data
            }
        }
        req.timeoutInterval = 180
        if let headers = urlSchemeTask.request.allHTTPHeaderFields {
            for (k, v) in headers {
                let lower = k.lowercased()
                if lower != "host" && lower != "origin" && lower != "referer" {
                    req.setValue(v, forHTTPHeaderField: k)
                }
            }
        }
        req.setValue(apiBaseURL, forHTTPHeaderField: "Origin")
        req.setValue(apiBaseURL + "/", forHTTPHeaderField: "Referer")

        let key = ObjectIdentifier(urlSchemeTask)
        let task = URLSession.shared.dataTask(with: req) { [weak self] data, response, error in
            guard let self = self else { return }
            self.lock.lock()
            let stillActive = self.activeTasks.removeValue(forKey: key) != nil
            self.lock.unlock()
            guard stillActive else { return }

            DispatchQueue.main.async {
                if let error = error {
                    urlSchemeTask.didFailWithError(error)
                    return
                }
                if let httpResp = response as? HTTPURLResponse, let origURL = urlSchemeTask.request.url {
                    var outHeaders: [String: String] = [:]
                    for (k, v) in httpResp.allHeaderFields {
                        outHeaders[String(describing: k)] = String(describing: v)
                    }
                    outHeaders["Access-Control-Allow-Origin"] = "*"
                    let finalResp = HTTPURLResponse(url: origURL, statusCode: httpResp.statusCode, httpVersion: "HTTP/1.1", headerFields: outHeaders)!
                    urlSchemeTask.didReceive(finalResp)
                    if let data = data {
                        urlSchemeTask.didReceive(data)
                    }
                    urlSchemeTask.didFinish()
                } else {
                    urlSchemeTask.didFailWithError(URLError(.badServerResponse))
                }
            }
        }
        lock.lock()
        activeTasks[key] = task
        lock.unlock()
        task.resume()
    }

    private func mimeType(for ext: String) -> String {
        switch ext {
        case "html", "htm": return "text/html; charset=utf-8"
        case "js", "mjs": return "application/javascript; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "json": return "application/json; charset=utf-8"
        case "svg": return "image/svg+xml"
        case "png": return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "gif": return "image/gif"
        case "webp": return "image/webp"
        case "ico": return "image/x-icon"
        case "woff": return "font/woff"
        case "woff2": return "font/woff2"
        case "ttf": return "font/ttf"
        case "pdf": return "application/pdf"
        default: return "application/octet-stream"
        }
    }
}

final class PinchFriendlyWebView: WKWebView {
    override func magnify(with event: NSEvent) {
        let pt = convert(event.locationInWindow, from: nil)
        let clientX = Double(pt.x)
        let clientY = Double(bounds.height - pt.y)
        let deltaY = Double(-event.magnification) * 260.0
        let js = """
        (function() {
          var el = document.elementFromPoint(\(clientX), \(clientY)) || document.body;
          if (el) {
            el.dispatchEvent(new WheelEvent('wheel', {
              deltaY: \(deltaY),
              deltaMode: 0,
              ctrlKey: true,
              clientX: \(clientX),
              clientY: \(clientY),
              bubbles: true,
              cancelable: true
            }));
          }
        })();
        """
        evaluateJavaScript(js, completionHandler: nil)
    }
}

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate, WKDownloadDelegate, WKScriptMessageHandler {
    private var window: NSWindow!
    private var webView: PinchFriendlyWebView!

    private var statusItem: NSStatusItem!
    private var widgetPopover: NSPopover!
    private var widgetPanel: NSPanel?
    private var isWidgetFloating = true
    private var widgetStore: DailyTasksStore!

    private var openAtLoginMenuItem: NSMenuItem?
    private var webRoot: URL!
    private var apiOrigin: String = ""

    func applicationDidFinishLaunching(_ notification: Notification) {
        setupMainMenu()

        guard let resourceURL = Bundle.main.resourceURL else {
            NSApp.terminate(nil)
            return
        }
        webRoot = resourceURL.appendingPathComponent("web")
        apiOrigin = (Bundle.main.object(forInfoDictionaryKey: "MFPApiOrigin") as? String) ?? ""

        setupNativeSwiftUIWidgetStore()
        setupMainWindow()
        setupMenuBarWidget()
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        return false
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if !flag {
            openMainWindow()
        }
        return true
    }

    private func setupNativeSwiftUIWidgetStore() {
        let store = DailyTasksStore()
        store.onBadgeCountChanged = { [weak self] count in
            if let button = self?.statusItem?.button {
                button.title = count > 0 ? " \(count)" : ""
            }
        }
        store.onOpenMainApp = { [weak self] in
            self?.openMainWindow()
        }
        store.onOpenTask = { [weak self] task in
            self?.openTaskInMainWindow(task)
        }
        store.onTogglePin = { [weak self] in
            self?.handlePinToggle()
        }
        store.onTaskMutated = { [weak self] in
            // Notify main WKWebView so open pages refresh smoothly
            self?.webView?.evaluateJavaScript("document.dispatchEvent(new CustomEvent('task-created', { detail: {} }));", completionHandler: nil)
        }
        widgetStore = store
    }

    private func makeWebViewConfiguration() -> WKWebViewConfiguration {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.setURLSchemeHandler(AppSchemeHandler(webRoot: webRoot, apiBaseURL: apiOrigin), forURLScheme: "mediaflow")
        config.userContentController.add(self, name: "macWidget")
        config.userContentController.add(self, name: "macUpload")
        config.userContentController.add(self, name: "macAuth")
        config.preferences.setValue(true, forKey: "developerExtrasEnabled")
        return config
    }

    private func setupMainWindow() {
        let visibleFrame = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        let width = min(1440, max(1080, visibleFrame.width - 80))
        let height = min(920, max(700, visibleFrame.height - 60))

        window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: width, height: height),
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.title = "Media Flow Pro"
        window.minSize = NSSize(width: 960, height: 640)
        window.center()
        window.isReleasedWhenClosed = false
        window.setFrameAutosaveName("MediaFlowProMainWindow")

        webView = PinchFriendlyWebView(frame: window.contentView!.bounds, configuration: makeWebViewConfiguration())
        webView.autoresizingMask = [.width, .height]
        webView.uiDelegate = self
        webView.navigationDelegate = self
        webView.allowsBackForwardNavigationGestures = true

        window.contentView?.addSubview(webView)
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)

        if let startURL = URL(string: "mediaflow://app/") {
            webView.load(URLRequest(url: startURL))
        }
    }

    // MARK: - 100% Native SwiftUI Menu Bar Widget + Floating Desktop Widget

    private func setupMenuBarWidget() {
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        if let button = statusItem.button {
            if let img = NSImage(systemSymbolName: "bolt.fill", accessibilityDescription: "Media Flow Pro Daily Tasks") {
                img.isTemplate = true
                button.image = img
            } else {
                button.title = "MFP"
            }
            button.imagePosition = .imageLeading
            button.toolTip = "Media Flow Pro — Daily Tasks Widget (Native SwiftUI)"
            button.target = self
            button.action = #selector(handleStatusBarClick(_:))
            button.sendAction(on: [.leftMouseUp, .rightMouseUp])
        }

        let popover = NSPopover()
        popover.contentSize = NSSize(width: 380, height: 580)
        popover.behavior = .transient
        popover.animates = true
        popover.contentViewController = NSHostingController(rootView: DailyTasksWidgetView(store: widgetStore))
        widgetPopover = popover
    }

    private var isLaunchAtLoginEnabled: Bool {
        SMAppService.mainApp.status == .enabled
    }

    @objc private func toggleLaunchAtLogin() {
        do {
            if isLaunchAtLoginEnabled {
                try SMAppService.mainApp.unregister()
            } else {
                try SMAppService.mainApp.register()
            }
            openAtLoginMenuItem?.state = isLaunchAtLoginEnabled ? .on : .off
        } catch {
            let alert = NSAlert()
            alert.messageText = "Open at Login"
            alert.informativeText = "Tidak dapat mengubah pengaturan startup otomatis (\(error.localizedDescription)). Pastikan Media Flow Pro.app sudah dipindahkan ke folder Applications, atau aktifkan lewat System Settings → General → Login Items."
            alert.addButton(withTitle: "OK")
            alert.runModal()
        }
    }

    @objc private func handleStatusBarClick(_ sender: AnyObject?) {
        guard let event = NSApp.currentEvent else {
            togglePopover()
            return
        }
        if event.type == .rightMouseUp {
            let menu = NSMenu()
            menu.addItem(withTitle: "Open Daily Tasks Widget (Desktop)", action: #selector(toggleDesktopWidgetPanel), keyEquivalent: "")
            menu.addItem(withTitle: "Open Media Flow Pro", action: #selector(openMainWindow), keyEquivalent: "")
            menu.addItem(.separator())
            let loginItem = menu.addItem(withTitle: "Open at Login", action: #selector(toggleLaunchAtLogin), keyEquivalent: "")
            loginItem.state = isLaunchAtLoginEnabled ? .on : .off
            menu.addItem(withTitle: "Check for Updates…", action: #selector(checkForUpdates), keyEquivalent: "")
            menu.addItem(.separator())
            menu.addItem(withTitle: "Quit Media Flow Pro", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
            statusItem.menu = menu
            statusItem.button?.performClick(nil)
            statusItem.menu = nil
        } else {
            togglePopover()
        }
    }

    @objc private func togglePopover() {
        guard let button = statusItem.button else { return }
        if widgetPopover.isShown {
            widgetPopover.performClose(nil)
        } else {
            NSApp.activate(ignoringOtherApps: true)
            widgetPopover.show(relativeTo: button.bounds, of: button, preferredEdge: .minY)
            widgetPopover.contentViewController?.view.window?.makeKey()
            Task { await widgetStore.refresh(silent: true) }
        }
    }

    private func handlePinToggle() {
        if widgetPopover.isShown {
            toggleDesktopWidgetPanel()
        } else if let panel = widgetPanel, panel.isVisible {
            isWidgetFloating.toggle()
            panel.level = isWidgetFloating ? .floating : .normal
            panel.title = isWidgetFloating ? "Media Flow Pro — Daily Tasks (Pinned)" : "Media Flow Pro — Daily Tasks"
        } else {
            toggleDesktopWidgetPanel()
        }
    }

    @objc private func toggleDesktopWidgetPanel() {
        if widgetPopover.isShown {
            widgetPopover.performClose(nil)
        }

        if let panel = widgetPanel {
            if panel.isVisible {
                panel.orderOut(nil)
            } else {
                panel.makeKeyAndOrderFront(nil)
                NSApp.activate(ignoringOtherApps: true)
                Task { await widgetStore.refresh(silent: true) }
            }
            return
        }

        let visibleFrame = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        let w: CGFloat = 380
        let h: CGFloat = 600
        let x = visibleFrame.maxX - w - 20
        let y = visibleFrame.maxY - h - 20

        let panel = NSPanel(
            contentRect: NSRect(x: x, y: y, width: w, height: h),
            styleMask: [.titled, .closable, .resizable, .utilityWindow, .nonactivatingPanel],
            backing: .buffered,
            defer: false
        )
        panel.title = "Media Flow Pro — Daily Tasks (Pinned)"
        panel.minSize = NSSize(width: 340, height: 460)
        panel.maxSize = NSSize(width: 520, height: 900)
        panel.isFloatingPanel = true
        panel.level = .floating
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        panel.isReleasedWhenClosed = false
        panel.setFrameAutosaveName("MediaFlowProDesktopWidget")

        let hosting = NSHostingController(rootView: DailyTasksWidgetView(store: widgetStore))
        panel.contentViewController = hosting
        panel.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)

        widgetPanel = panel
        isWidgetFloating = true
        Task { await widgetStore.refresh(silent: true) }
    }

    @objc private func openMainWindow() {
        if widgetPopover.isShown {
            widgetPopover.performClose(nil)
        }
        window?.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    private func openTaskInMainWindow(_ task: WidgetTask) {
        openMainWindow()
        let route: String
        if let campId = task.campaign_id, !campId.isEmpty {
            route = "#/projects/\(campId)?task=\(task.id)"
        } else {
            route = "#/my-tasks"
        }
        let escaped = route.replacingOccurrences(of: "'", with: "\\'")
        webView?.evaluateJavaScript("window.location.hash = '\(escaped)';", completionHandler: nil)
    }

    @objc private func checkForUpdates() {
        let currentVersion = (Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String) ?? "1.0.0"
        let base = apiOrigin.isEmpty ? "https://media.jtrends.web.id" : apiOrigin
        guard let url = URL(string: base + "/config/runtime-config.json") else { return }
        var req = URLRequest(url: url)
        req.cachePolicy = .reloadIgnoringLocalAndRemoteCacheData
        req.timeoutInterval = 15

        URLSession.shared.dataTask(with: req) { data, _, error in
            DispatchQueue.main.async {
                let alert = NSAlert()
                alert.messageText = "Check for Updates"
                if let error = error {
                    alert.informativeText = "Gagal memeriksa pembaruan (\(error.localizedDescription)). Versi terpasang: v\(currentVersion)."
                    alert.addButton(withTitle: "OK")
                    alert.runModal()
                    return
                }
                var remoteVersion = currentVersion
                if let data = data,
                   let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                   let v = json["APP_VERSION"] as? String, !v.isEmpty {
                    remoteVersion = v
                }
                if remoteVersion.compare(currentVersion, options: .numeric) == .orderedDescending {
                    alert.informativeText = "Versi baru Media Flow Pro (v\(remoteVersion)) tersedia! Versi saat ini: v\(currentVersion)."
                    alert.addButton(withTitle: "Open Web App")
                    alert.addButton(withTitle: "Later")
                    if alert.runModal() == .alertFirstButtonReturn, let webURL = URL(string: base) {
                        NSWorkspace.shared.open(webURL)
                    }
                } else {
                    alert.informativeText = "Media Flow Pro v\(currentVersion) sudah menggunakan versi terbaru."
                    alert.addButton(withTitle: "OK")
                    alert.runModal()
                }
            }
        }.resume()
    }

    // MARK: - WKScriptMessageHandler (JS <-> Native macOS Auth, Widget & Upload Bridge)

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        let name = message.name
        let body = message.body
        let sourceWebView = message.webView

        if name == "macUpload" {
            handleNativeUpload(body: body, targetWebView: sourceWebView ?? webView)
            return
        }
        if name == "macAuth", let dict = body as? [String: Any] {
            widgetStore.syncAuthFromWebView(payload: dict)
            return
        }
        if name == "macWidget", let dict = body as? [String: Any], let action = dict["action"] as? String {
            switch action {
            case "openMain":
                openMainWindow()
            case "togglePin":
                handlePinToggle()
            case "setBadge":
                let count = (dict["count"] as? Int) ?? 0
                if let button = statusItem?.button {
                    button.title = count > 0 ? " \(count)" : ""
                }
            default:
                break
            }
        }
    }

    private func handleNativeUpload(body rawBody: Any, targetWebView: WKWebView?) {
        guard let body = rawBody as? [String: Any],
              let uploadId = body["id"] as? String,
              let urlStr = body["url"] as? String,
              let url = URL(string: urlStr),
              let workspaceId = body["workspaceId"] as? String,
              let folderPath = body["folderPath"] as? String,
              let fileName = body["fileName"] as? String,
              let base64Data = body["base64Data"] as? String,
              let fileData = Data(base64Encoded: base64Data) else {
            return
        }

        let mimeType = (body["mimeType"] as? String) ?? "application/octet-stream"
        let authorization = (body["authorization"] as? String) ?? ""

        let boundary = "----MFPBoundary\(UUID().uuidString.replacingOccurrences(of: "-", with: ""))"
        var multipart = Data()

        func appendField(name: String, value: String) {
            multipart.append(Data("--\(boundary)\r\n".utf8))
            multipart.append(Data("Content-Disposition: form-data; name=\"\(name)\"\r\n\r\n".utf8))
            multipart.append(Data("\(value)\r\n".utf8))
        }

        appendField(name: "workspace_id", value: workspaceId)
        appendField(name: "folder_path", value: folderPath)

        let safeFileName = fileName.replacingOccurrences(of: "\"", with: "_")
        multipart.append(Data("--\(boundary)\r\n".utf8))
        multipart.append(Data("Content-Disposition: form-data; name=\"file\"; filename=\"\(safeFileName)\"\r\n".utf8))
        multipart.append(Data("Content-Type: \(mimeType)\r\n\r\n".utf8))
        multipart.append(fileData)
        multipart.append(Data("\r\n--\(boundary)--\r\n".utf8))

        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.timeoutInterval = 600
        req.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        if !authorization.isEmpty {
            req.setValue(authorization, forHTTPHeaderField: "Authorization")
        }
        if !apiOrigin.isEmpty {
            req.setValue(apiOrigin, forHTTPHeaderField: "Origin")
            req.setValue(apiOrigin + "/", forHTTPHeaderField: "Referer")
        }
        req.httpBody = multipart

        let task = URLSession.shared.dataTask(with: req) { data, response, error in
            let payload: [String: Any]
            if let error = error {
                payload = ["id": uploadId, "ok": false, "error": error.localizedDescription]
            } else {
                let httpResp = response as? HTTPURLResponse
                let status = httpResp?.statusCode ?? 0
                let contentType = httpResp?.value(forHTTPHeaderField: "Content-Type") ?? ""
                let text = data.flatMap { String(data: $0, encoding: .utf8) } ?? ""
                payload = [
                    "id": uploadId,
                    "ok": true,
                    "status": status,
                    "contentType": contentType,
                    "responseText": text
                ]
            }

            if let jsonBytes = try? JSONSerialization.data(withJSONObject: payload),
               let jsonStr = String(data: jsonBytes, encoding: .utf8) {
                DispatchQueue.main.async {
                    targetWebView?.evaluateJavaScript("window.__mfpNativeUploadCallback && window.__mfpNativeUploadCallback(\(jsonStr));", completionHandler: nil)
                }
            }
        }
        task.resume()
    }

    // MARK: - Menu Bar Setup

    private func setupMainMenu() {
        let mainMenu = NSMenu()

        let appMenuItem = NSMenuItem()
        mainMenu.addItem(appMenuItem)
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "About Media Flow Pro", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(withTitle: "Check for Updates…", action: #selector(checkForUpdates), keyEquivalent: "")
        appMenu.addItem(.separator())
        let loginMenuItem = appMenu.addItem(withTitle: "Open at Login", action: #selector(toggleLaunchAtLogin), keyEquivalent: "")
        loginMenuItem.state = isLaunchAtLoginEnabled ? .on : .off
        openAtLoginMenuItem = loginMenuItem
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Hide Media Flow Pro", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        let hideOthers = appMenu.addItem(withTitle: "Hide Others", action: #selector(NSApplication.hideOtherApplications(_:)), keyEquivalent: "h")
        hideOthers.keyEquivalentModifierMask = [.command, .option]
        appMenu.addItem(withTitle: "Show All", action: #selector(NSApplication.unhideAllApplications(_:)), keyEquivalent: "")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Quit Media Flow Pro", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appMenuItem.submenu = appMenu

        let editMenuItem = NSMenuItem()
        mainMenu.addItem(editMenuItem)
        let editMenu = NSMenu(title: "Edit")
        editMenu.addItem(withTitle: "Undo", action: Selector(("undo:")), keyEquivalent: "z")
        editMenu.addItem(withTitle: "Redo", action: Selector(("redo:")), keyEquivalent: "Z")
        editMenu.addItem(.separator())
        editMenu.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editMenu.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editMenuItem.submenu = editMenu

        let viewMenuItem = NSMenuItem()
        mainMenu.addItem(viewMenuItem)
        let viewMenu = NSMenu(title: "View")
        let widgetItem = viewMenu.addItem(withTitle: "Toggle Daily Tasks Widget", action: #selector(toggleDesktopWidgetPanel), keyEquivalent: "W")
        widgetItem.keyEquivalentModifierMask = [.command, .shift]
        viewMenu.addItem(.separator())
        viewMenu.addItem(withTitle: "Reload", action: #selector(reloadPage), keyEquivalent: "r")
        viewMenu.addItem(withTitle: "Back", action: #selector(goBack), keyEquivalent: "[")
        viewMenu.addItem(withTitle: "Forward", action: #selector(goForward), keyEquivalent: "]")
        viewMenu.addItem(.separator())
        viewMenu.addItem(withTitle: "Zoom In", action: #selector(zoomIn), keyEquivalent: "+")
        viewMenu.addItem(withTitle: "Zoom Out", action: #selector(zoomOut), keyEquivalent: "-")
        viewMenu.addItem(withTitle: "Actual Size", action: #selector(zoomReset), keyEquivalent: "0")
        viewMenu.addItem(.separator())
        let fullScreen = viewMenu.addItem(withTitle: "Toggle Full Screen", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
        fullScreen.keyEquivalentModifierMask = [.command, .control]
        viewMenuItem.submenu = viewMenu

        let windowMenuItem = NSMenuItem()
        mainMenu.addItem(windowMenuItem)
        let windowMenu = NSMenu(title: "Window")
        windowMenu.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        windowMenu.addItem(withTitle: "Zoom", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        windowMenu.addItem(withTitle: "Close", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        windowMenuItem.submenu = windowMenu

        NSApp.mainMenu = mainMenu
        NSApp.windowsMenu = windowMenu
    }

    @objc private func reloadPage() {
        webView?.reload()
        Task { await widgetStore.refresh(silent: true) }
    }
    @objc private func goBack() { webView?.goBack() }
    @objc private func goForward() { webView?.goForward() }
    @objc private func zoomIn() { webView.pageZoom = min(2.0, webView.pageZoom + 0.1) }
    @objc private func zoomOut() { webView.pageZoom = max(0.6, webView.pageZoom - 0.1) }
    @objc private func zoomReset() { webView.pageZoom = 1.0 }

    // MARK: - WKUIDelegate & Downloads

    func webView(
        _ webView: WKWebView,
        runOpenPanelWith parameters: WKOpenPanelParameters,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping ([URL]?) -> Void
    ) {
        let panel = NSOpenPanel()
        panel.canChooseFiles = true
        panel.canChooseDirectories = parameters.allowsDirectories
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        let hostWin = webView.window ?? window!
        panel.beginSheetModal(for: hostWin) { response in
            completionHandler(response == .OK ? panel.urls : nil)
        }
    }

    func webView(
        _ webView: WKWebView,
        createWebViewWith configuration: WKWebViewConfiguration,
        for navigationAction: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        if let url = navigationAction.request.url {
            if url.scheme == "mediaflow" {
                webView.load(navigationAction.request)
            } else {
                NSWorkspace.shared.open(url)
            }
        }
        return nil
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptAlertPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping () -> Void
    ) {
        let alert = NSAlert()
        alert.messageText = "Media Flow Pro"
        alert.informativeText = message
        alert.addButton(withTitle: "OK")
        let hostWin = webView.window ?? window!
        alert.beginSheetModal(for: hostWin) { _ in completionHandler() }
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptConfirmPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping (Bool) -> Void
    ) {
        let alert = NSAlert()
        alert.messageText = "Media Flow Pro"
        alert.informativeText = message
        alert.addButton(withTitle: "OK")
        alert.addButton(withTitle: "Cancel")
        let hostWin = webView.window ?? window!
        alert.beginSheetModal(for: hostWin) { resp in
            completionHandler(resp == .alertFirstButtonReturn)
        }
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationResponse: WKNavigationResponse,
        decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void
    ) {
        if navigationResponse.canShowMIMEType {
            decisionHandler(.allow)
        } else {
            decisionHandler(.download)
        }
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func download(
        _ download: WKDownload,
        decideDestinationUsing response: URLResponse,
        suggestedFilename: String,
        completionHandler: @escaping (URL?) -> Void
    ) {
        let downloadsDir = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first
        let dest = downloadsDir?.appendingPathComponent(suggestedFilename)
        completionHandler(dest)
    }
}

@main
struct MediaFlowProMain {
    static func main() {
        let app = NSApplication.shared
        let delegate = AppDelegate()
        app.delegate = delegate
        app.setActivationPolicy(.regular)
        app.run()
    }
}
