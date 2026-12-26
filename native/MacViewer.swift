import AppKit
import Foundation
import WebKit

// WKUserContentController owns its handlers. Keep a weak reference back to the
// delegate so the web view and its owner can be released together.
@MainActor
private final class LanguageHandler: NSObject, WKScriptMessageHandler {
    static let name = "figNestLanguage"
    weak var owner: ViewerApplication?

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == Self.name else { return }
        owner?.receiveLanguage(message)
    }
}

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

    private var menus: FigNestMenu?
    private var language = FigNestLanguage.system()
    private let launchDefaults: UserDefaults? = ProcessInfo.processInfo.environment["FIGNEST_DATA_DIR"] == nil ? .standard : nil

    fileprivate func receiveLanguage(_ message: WKScriptMessage) {
        guard let webView, message.webView === webView else { return }
        let frame = message.frameInfo
        let origin = frame.securityOrigin
        guard let next = FigNestLanguage.message(
            message.body, mainFrame: frame.isMainFrame, scheme: origin.protocol,
            host: origin.host, port: origin.port, boundPort: serverPort, page: webView.url
        ) else { return }
        next.remember(in: launchDefaults)
        guard language != next else { return }
        language = next
        menus?.setLanguage(next)
        window?.title = next.applicationName(preview: preview)
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.regular)
        // The library setting takes precedence as soon as the workspace loads.
        // Cache only the resolved language for the launch panel, never the path.
        language = FigNestLanguage.launch(using: launchDefaults)
        let menu = FigNestMenu(target: self, about: #selector(showAbout(_:)), settings: #selector(showSettings(_:)),
                               reload: #selector(reloadPage(_:)), language: language)
        menus = menu
        NSApp.mainMenu = menu.main
        NSApp.servicesMenu = menu.services

        let configuration = WKWebViewConfiguration()
        if preview { configuration.websiteDataStore = .nonPersistent() }
        configuration.defaultWebpagePreferences.allowsContentJavaScript = true
        let handler = LanguageHandler()
        handler.owner = self
        configuration.userContentController.add(handler, name: LanguageHandler.name)
        let web = WKWebView(frame: .zero, configuration: configuration)
        web.uiDelegate = self
        web.navigationDelegate = self
        self.webView = web
        let frame = NSRect(x: 0, y: 0, width: 1220, height: 800)
        let window = NSWindow(contentRect: frame, styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = language.applicationName(preview: preview)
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
        progress.setAccessibilityLabel(language.text("正在打开图库", "Opening library"))
        web.addSubview(progress)
        NSLayoutConstraint.activate([
            progress.centerXAnchor.constraint(equalTo: web.centerXAnchor),
            progress.centerYAnchor.constraint(equalTo: web.centerYAnchor)
        ])
        progress.startAnimation(nil)
        guard let resources = Bundle.main.resourceURL else {
            showError(language.text("未找到应用资源。", "Application resources are missing."), startup: true)
            return
        }
        let backend = resources.appendingPathComponent("backend/library-backend")
        let location = preview ? "Pictures/FigNest Preview" : "Pictures/ImageCollectionViewer"
        let data = ProcessInfo.processInfo.environment["FIGNEST_DATA_DIR"].map { URL(fileURLWithPath: $0) } ??
            FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(location)
        DispatchQueue.global(qos: .userInitiated).async { [weak self, language] in
            let result = Self.startOrReuseServer(backend: backend, data: data, language: language)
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
            guard error == nil else {
                self.checkingEdits = false
                self.showError(self.language.text("无法核对未保存的更改。请返回图库后重试。",
                                                  "Could not check unsaved changes. Return to the library and try again."))
                completion(false)
                return
            }
            guard let kind = value as? String, !kind.isEmpty else { self.checkingEdits = false; completion(true); return }
            let language = self.language
            if kind == "busy" {
                self.checkingEdits = false
                self.showError(language.text("正在保存或传输文件，请在操作完成后重试。",
                                             "Files are being saved or transferred. Try again when the operation finishes."))
                completion(false)
                return
            }
            let note = kind == "note"
            let alert = language.unsavedAlert(note: note)
            let response = alert.runModal()
            if response == .alertFirstButtonReturn {
                let save = note ? "return await saveNote();" : "return await window.figNestImageEdits.save();"
                web.callAsyncJavaScript(save, arguments: [:], in: nil, in: .page) { result in
                    self.checkingEdits = false
                    switch result {
                    case .success(let value): completion(value as? Bool == true)
                    case .failure:
                        self.showError(language.text("保存失败，已保留本次编辑。请返回图库查看详情并重试。",
                                                     "Saving failed. Your edits are still open. Check the library and try again."))
                        completion(false)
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
        NSApp.orderFrontStandardAboutPanel(options: language.aboutOptions(info: info, preview: preview))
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

    private nonisolated static func startOrReuseServer(backend: URL, data: URL,
                                                     language: FigNestLanguage) -> Result<URL, Error> {
        let process = Process()
        process.executableURL = backend
        process.arguments = ["--data", data.path, "launch", "--no-open"]
        let stdout = Pipe()
        // Drain before waiting. Parse the final line so warnings emitted by
        // the runtime do not obscure the address or the final diagnostic.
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
               url.scheme == "http", url.host == "127.0.0.1", url.port != nil,
               url.user == nil, url.password == nil, url.path == "/" {
                return .success(url)
            }
            let diagnostic = lines.last?.lowercased() ?? ""
            let message: String
            if diagnostic.contains("unsupported database version") {
                message = language.text("此版本无法打开该图库。请保留数据目录并使用兼容的图匣版本。",
                                        "This library needs a different version of FigNest. Keep the data folder and use a compatible version.")
            } else if diagnostic.contains("permission denied") || diagnostic.contains("operation not permitted") {
                message = language.text("无法访问图库目录，请检查权限。", "Check access to the library folder.") + "\n" + data.path
            } else {
                message = language.text("无法连接本机图库服务，请检查日志。", "Cannot reach the local library service. Check the log.")
                          + "\n" + data.appendingPathComponent("server.log").path
            }
            return .failure(NSError(domain: "FigNest", code: Int(process.terminationStatus),
                                    userInfo: [NSLocalizedDescriptionKey: message]))
        } catch {
            let message = language.text("无法启动图库服务。请检查应用文件是否完整。",
                                        "Cannot start the library service. Check that the application is complete.")
            return .failure(NSError(domain: "FigNest", code: (error as NSError).code,
                                    userInfo: [NSLocalizedDescriptionKey: message, NSUnderlyingErrorKey: error]))
        }
    }

    private func showError(_ message: String, startup: Bool = false) {
        let alert = language.errorAlert(message, startup: startup)
        alert.runModal()
        if startup { NSApp.terminate(nil) }
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        language.configureOpenPanel(panel, directories: parameters.allowsDirectories, multiple: parameters.allowsMultipleSelection)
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
        language.configureSavePanel(panel, suggestedFilename: suggestedFilename)
        panel.directoryURL = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first
        if let window {
            panel.beginSheetModal(for: window) { response in completionHandler(response == .OK ? panel.url : nil) }
        } else { completionHandler(panel.runModal() == .OK ? panel.url : nil) }
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        if let message = language.downloadFailure(error as NSError) { showError(message) }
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
