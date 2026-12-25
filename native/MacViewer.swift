import AppKit
import Foundation
import WebKit

final class ViewerApplication: NSObject, NSApplicationDelegate, NSWindowDelegate, WKUIDelegate, WKNavigationDelegate, WKDownloadDelegate {
    private var window: NSWindow?
    private var webView: WKWebView?
    private var serverPort: Int?
    private var pendingAssetQuery: String?
    private var pageReady = false
    private var pendingSettings = false
    private let preview = Bundle.main.object(forInfoDictionaryKey: "FigNestPreview") as? Bool == true
    private var approvedClose = false
    private var checkingEdits = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.regular)
        let menu = NSMenu()
        let appItem = NSMenuItem()
        let appMenu = FigNestMenu.make(target: self, about: #selector(showAbout(_:)), settings: #selector(showSettings(_:)))
        appItem.submenu = appMenu
        NSApp.servicesMenu = appMenu.items.first(where: { $0.title == "服务" })?.submenu
        menu.addItem(appItem)
        let editItem = NSMenuItem()
        let editMenu = NSMenu(title: "编辑")
        editMenu.addItem(withTitle: "撤销", action: Selector(("undo:")), keyEquivalent: "z")
        editMenu.addItem(NSMenuItem.separator())
        editMenu.addItem(withTitle: "剪切", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "复制", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "粘贴", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editItem.submenu = editMenu
        menu.addItem(editItem)
        let viewItem = NSMenuItem()
        let viewMenu = NSMenu(title: "查看")
        let reloadItem = NSMenuItem(title: "刷新", action: #selector(reloadPage(_:)), keyEquivalent: "r")
        reloadItem.target = self
        viewMenu.addItem(reloadItem)
        viewItem.submenu = viewMenu
        menu.addItem(viewItem)
        NSApp.mainMenu = menu

        let configuration = WKWebViewConfiguration()
        if preview { configuration.websiteDataStore = .nonPersistent() }
        configuration.defaultWebpagePreferences.allowsContentJavaScript = true
        let web = WKWebView(frame: .zero, configuration: configuration)
        web.uiDelegate = self
        web.navigationDelegate = self
        self.webView = web
        let frame = NSRect(x: 0, y: 0, width: 1220, height: 800)
        let window = NSWindow(contentRect: frame, styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = preview ? "FigNest · 图匣预览" : "FigNest · 图匣"
        window.delegate = self
        window.minSize = NSSize(width: 720, height: 520)
        window.center()
        window.contentView = web
        window.makeKeyAndOrderFront(nil)
        self.window = window
        NSApp.activate(ignoringOtherApps: true)
        // Let the window paint and handle events during cold starts and library migration.
        let progress = NSProgressIndicator()
        progress.style = .spinning
        progress.controlSize = .regular
        progress.translatesAutoresizingMaskIntoConstraints = false
        progress.setAccessibilityLabel("正在打开图库")
        web.addSubview(progress)
        NSLayoutConstraint.activate([
            progress.centerXAnchor.constraint(equalTo: web.centerXAnchor),
            progress.centerYAnchor.constraint(equalTo: web.centerYAnchor)
        ])
        progress.startAnimation(nil)
        guard let resources = Bundle.main.resourceURL else {
            showError("未找到应用资源。", startup: true)
            return
        }
        let backend = resources.appendingPathComponent("backend/library-backend")
        let location = preview ? "Pictures/FigNest Preview" : "Pictures/ImageCollectionViewer"
        let data = ProcessInfo.processInfo.environment["FIGNEST_DATA_DIR"].map { URL(fileURLWithPath: $0) } ??
            FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(location)
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            let result = Self.startOrReuseServer(backend: backend, data: data)
            DispatchQueue.main.async { [weak self] in
                progress.stopAnimation(nil)
                progress.removeFromSuperview()
                guard let self, !self.approvedClose else { return }
                switch result {
                case .success(let url):
                    self.serverPort = url.port
                    self.webView?.load(URLRequest(url: url))
                case .failure(let error):
                    self.showError(error.localizedDescription, startup: true)
                }
            }
        }
    }

    @objc private func reloadPage(_ sender: Any?) {
        checkUnsaved { [weak self] proceed in
            if proceed { self?.pageReady = false; self?.webView?.reload() }
        }
    }

    private func checkUnsaved(_ completion: @escaping (Bool) -> Void) {
        guard serverPort != nil else { completion(true); return }
        guard let web = webView, !checkingEdits else { completion(false); return }
        checkingEdits = true
        web.evaluateJavaScript("window.figNestPendingWork?.() ?? (window.figNestImageEdits?.dirty() ? 'markup' : '')") { [weak self] value, error in
            guard let self else { completion(false); return }
            guard error == nil else { self.checkingEdits = false; completion(false); return }
            guard let kind = value as? String, !kind.isEmpty else { self.checkingEdits = false; completion(true); return }
            if kind == "busy" {
                self.checkingEdits = false
                self.showError("正在保存或传输文件，请在操作完成后重试。")
                completion(false)
                return
            }
            let note = kind == "note"
            let alert = NSAlert()
            alert.messageText = note ? "备注尚未保存" : "图片标注尚未保存"
            alert.informativeText = note ? "放弃编辑会丢失本次文字修改。已上传的附件会保留。" : "保存标注后继续，或返回图片继续编辑。"
            alert.addButton(withTitle: "保存并继续")
            alert.addButton(withTitle: "继续编辑")
            alert.addButton(withTitle: "放弃编辑")
            let response = alert.runModal()
            if response == .alertFirstButtonReturn {
                let save = note ? "return await saveNote();" : "return await window.figNestImageEdits.save();"
                web.callAsyncJavaScript(save, arguments: [:], in: nil, in: .page) { result in
                    self.checkingEdits = false
                    switch result {
                    case .success(let value): completion(value as? Bool == true)
                    case .failure(let error): self.showError(error.localizedDescription); completion(false)
                    }
                }
            } else if response == .alertThirdButtonReturn {
                let discard = note ? "document.getElementById('note-dialog').close();" : "window.figNestImageEdits.discard();"
                web.evaluateJavaScript(discard) { _, error in
                    self.checkingEdits = false; completion(error == nil)
                }
            } else { self.checkingEdits = false; completion(false) }
        }
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        if approvedClose { return true }
        checkUnsaved { [weak self] proceed in
            if proceed { self?.approvedClose = true; sender.performClose(nil) }
        }
        return false
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        if approvedClose { return .terminateNow }
        checkUnsaved { proceed in sender.reply(toApplicationShouldTerminate: proceed) }
        return .terminateLater
    }

    @objc private func showAbout(_ sender: Any?) {
        let info = Bundle.main.infoDictionary ?? [:]
        let credits = NSAttributedString(string: "Organize, compare and present your visual work.\nQiushan · @QiushanHuang",
                                         attributes: [.font: NSFont.systemFont(ofSize: 12)])
        NSApp.orderFrontStandardAboutPanel(options: [
            .applicationName: preview ? "FigNest · 图匣预览" : "FigNest · 图匣",
            .applicationVersion: info["CFBundleShortVersionString"] as? String ?? "",
            .version: info["CFBundleVersion"] as? String ?? "",
            .credits: credits
        ])
        NSApp.activate(ignoringOtherApps: true)
    }

    @objc private func showSettings(_ sender: Any?) {
        window?.makeKeyAndOrderFront(nil)
        guard pageReady else { pendingSettings = true; return }
        // Only dispatch a fixed UI event into the bound local application page.
        webView?.evaluateJavaScript("window.dispatchEvent(new CustomEvent('fignest:settings'));")
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        pageReady = false
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        pageReady = true
        if pendingSettings { pendingSettings = false; showSettings(nil) }
        openPendingAsset()
    }

    func application(_ application: NSApplication, open urls: [URL]) {
        guard !preview, urls.count == 1, let url = urls.first,
              url.scheme == "fignest", url.host == "asset", url.path.isEmpty,
              let components = URLComponents(url: url, resolvingAgainstBaseURL: false),
              let query = components.percentEncodedQuery else { return }
        pendingAssetQuery = query
        openPendingAsset()
    }

    private func openPendingAsset() {
        guard pageReady, let query = pendingAssetQuery else { return }
        pendingAssetQuery = nil
        window?.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        webView?.callAsyncJavaScript("return await window.figNestOpenAsset(query);",
            arguments: ["query": query], in: nil, in: .page) { _ in }
    }

    private nonisolated static func startOrReuseServer(backend: URL, data: URL) -> Result<URL, Error> {
        let process = Process()
        process.executableURL = backend
        process.arguments = ["--data", data.path, "launch", "--no-open"]
        let stdout = Pipe()
        // Drain before waiting. Parse the final line so warnings emitted by
        // the runtime do not hide either the address or the error diagnostic.
        process.standardOutput = stdout
        process.standardError = stdout
        do {
            try process.run()
            let output = stdout.fileHandleForReading.readDataToEndOfFile()
            process.waitUntilExit()
            let lines = String(decoding: output, as: UTF8.self).split(separator: "\n")
            if process.terminationStatus == 0, let line = lines.last,
               let response = try JSONSerialization.jsonObject(with: Data(line.utf8)) as? [String: String],
               let address = response["url"],
               let url = URL(string: address),
               url.scheme == "http", url.host == "127.0.0.1" {
                return .success(url)
            }
            let message = lines.last.map { String($0.prefix(600)) } ??
                ("无法连接本机服务。请查看 " + data.appendingPathComponent("server.log").path)
            return .failure(NSError(domain: "FigNest", code: Int(process.terminationStatus),
                                    userInfo: [NSLocalizedDescriptionKey: message]))
        } catch {
            return .failure(error)
        }
    }

    private func showError(_ message: String, startup: Bool = false) {
        let alert = NSAlert()
        alert.messageText = startup ? "图匣暂时无法打开" : "操作未完成"
        alert.informativeText = message
        alert.alertStyle = .warning
        alert.runModal()
        if startup { NSApp.terminate(nil) }
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = parameters.allowsDirectories
        panel.canChooseFiles = true
        panel.begin { response in
            completionHandler(response == .OK ? panel.urls : nil)
        }
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url,
           url.scheme == "http", url.host == "127.0.0.1", url.port == serverPort {
            NSWorkspace.shared.open(url)
        }
        return nil
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let requestURL = navigationAction.request.url else { decisionHandler(.cancel); return }
        if navigationAction.shouldPerformDownload &&
            ImageToolPolicy.allowsDownload(requestURL, port: serverPort) {
            decisionHandler(.download)
            return
        }
        if requestURL.host == "127.0.0.1",
           requestURL.port == serverPort,
           requestURL.scheme == "http" {
            decisionHandler(.allow)
        } else {
            decisionHandler(.cancel)
        }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        return true
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = URL(fileURLWithPath: suggestedFilename).lastPathComponent
        panel.directoryURL = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first
        if let window {
            panel.beginSheetModal(for: window) { response in completionHandler(response == .OK ? panel.url : nil) }
        } else { completionHandler(panel.runModal() == .OK ? panel.url : nil) }
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        if (error as NSError).code != NSURLErrorCancelled { showError(error.localizedDescription) }
    }
}

@main struct FigNestEntry {
    static func main() {
        let application = NSApplication.shared
        let delegate = ViewerApplication()
        application.delegate = delegate
        withExtendedLifetime(delegate) { application.run() }
    }
}
