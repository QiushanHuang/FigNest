import AppKit

/// The web workspace resolves the "system" preference before passing it here.
enum FigNestLanguage: String, Sendable {
    case chinese = "zh-CN"
    case english = "en"

    static func system(_ preferred: [String] = Locale.preferredLanguages) -> Self {
        let primary = preferred.first?.lowercased().split(whereSeparator: { $0 == "-" || $0 == "_" }).first
        return primary == "zh" ? .chinese : .english
    }

    private static let cacheKey = "FigNestLastResolvedLanguage"

    static func launch(using defaults: UserDefaults?, preferred: [String] = Locale.preferredLanguages) -> Self {
        if let stored = defaults?.string(forKey: cacheKey), let cached = Self(rawValue: stored) { return cached }
        return system(preferred)
    }

    func remember(in defaults: UserDefaults?) {
        guard let defaults, defaults.string(forKey: Self.cacheKey) != rawValue else { return }
        defaults.set(rawValue, forKey: Self.cacheKey)
    }

    func text(_ chinese: String, _ english: String) -> String {
        self == .chinese ? chinese : english
    }

    func applicationName(preview: Bool) -> String {
        preview ? text("FigNest · 图匣预览", "FigNest Preview") : text("FigNest · 图匣", "FigNest")
    }

    /// The page can select one of two bundled languages. It cannot send labels or commands.
    static func message(_ body: Any, mainFrame: Bool, scheme: String, host: String,
                        port: Int, boundPort: Int?, page: URL?) -> Self? {
        guard mainFrame, let boundPort, boundPort > 0, port == boundPort,
              scheme == "http", host == "127.0.0.1",
              let page, page.scheme == scheme, page.host == host, page.port == port,
              page.user == nil, page.password == nil, page.path == "/",
              let value = body as? String else { return nil }
        return Self(rawValue: value)
    }
}

extension FigNestLanguage {
    @MainActor func aboutOptions(info: [String: Any], preview: Bool) -> [NSApplication.AboutPanelOptionKey: Any] {
        let description = text("整理、比较、标注与分享图片。", "Organize, compare, annotate and share figures.")
        let credits = NSAttributedString(string: description + "\nQiushan · @QiushanHuang",
                                         attributes: [.font: NSFont.systemFont(ofSize: 12)])
        return [
            .applicationName: applicationName(preview: preview),
            .applicationVersion: info["CFBundleShortVersionString"] as? String ?? "",
            .version: info["CFBundleVersion"] as? String ?? "",
            .credits: credits
        ]
    }

    @MainActor func unsavedAlert(note: Bool) -> NSAlert {
        let alert = NSAlert()
        alert.messageText = note ? text("备注尚未保存", "Unsaved note")
                                 : text("图片标注尚未保存", "Unsaved annotations")
        alert.informativeText = note
            ? text("放弃编辑会丢失本次文字修改。已上传的附件会保留。",
                   "Discarding changes removes your text edits. Uploaded attachments will be kept.")
            : text("保存标注后继续，或返回图片继续编辑。放弃编辑会丢失未保存的标注。",
                   "Save your annotations or keep editing. Discarding changes removes unsaved marks.")
        alert.addButton(withTitle: text("保存并继续", "Save and Continue"))
        alert.addButton(withTitle: text("继续编辑", "Keep Editing")).keyEquivalent = "\u{1b}"
        alert.addButton(withTitle: text("放弃编辑", "Discard Changes")).hasDestructiveAction = true
        return alert
    }

    @MainActor func errorAlert(_ message: String, startup: Bool) -> NSAlert {
        let alert = NSAlert()
        alert.messageText = startup ? text("图匣暂时无法打开", "FigNest could not open")
                                    : text("操作未完成", "Could not complete the action")
        alert.informativeText = message
        alert.alertStyle = .warning
        alert.addButton(withTitle: text("好", "OK"))
        return alert
    }

    @MainActor func configureOpenPanel(_ panel: NSOpenPanel, directories: Bool, multiple: Bool) {
        panel.prompt = text("选择", "Choose")
        if directories {
            panel.message = multiple ? text("选择文件夹", "Choose folders") : text("选择文件夹", "Choose a folder")
        } else {
            panel.message = multiple ? text("选择文件", "Choose files") : text("选择文件", "Choose a file")
        }
        panel.allowsMultipleSelection = multiple
        panel.canChooseDirectories = directories
        panel.canChooseFiles = true
    }

    @MainActor func configureSavePanel(_ panel: NSSavePanel, suggestedFilename: String) {
        panel.prompt = text("保存", "Save")
        panel.nameFieldLabel = text("保存为：", "Save As:")
        panel.nameFieldStringValue = URL(fileURLWithPath: suggestedFilename).lastPathComponent
    }

    func downloadFailure(_ systemError: NSError) -> String? {
        if (systemError.domain == NSURLErrorDomain && systemError.code == NSURLErrorCancelled) ||
           (systemError.domain == NSCocoaErrorDomain && systemError.code == NSUserCancelledError) { return nil }
        let message: String
        if systemError.domain == NSCocoaErrorDomain && systemError.code == NSFileWriteOutOfSpaceError {
            message = text("无法保存文件。请腾出磁盘空间后重试。", "Free up disk space, then save the file again.")
        } else if systemError.domain == NSURLErrorDomain && systemError.code == NSURLErrorCannotConnectToHost {
            message = text("无法连接本机图库服务，请重新打开图匣。", "Cannot reach the local library service. Reopen FigNest.")
        } else {
            message = text("文件未能保存。请检查目标文件夹的权限或选择其他位置。",
                           "Could not save the file. Check the folder permissions or choose another location.")
        }
        return message + "\n" + systemError.domain + " (" + String(systemError.code) + ")"
    }
}

/// Relabel existing items so menu targets, responder-chain actions and the
/// system-managed Services submenu survive a language change.
@MainActor
final class FigNestMenu {
    let main = NSMenu()
    let services = NSMenu()
    private var labels: [(item: NSMenuItem, chinese: String, english: String)] = []

    init(target: AnyObject, about: Selector, settings: Selector, reload: Selector, language: FigNestLanguage) {
        let app = NSMenu(title: "FigNest")
        let edit = NSMenu()
        let view = NSMenu()
        item(main, "FigNest", "FigNest").submenu = app
        item(main, "编辑", "Edit").submenu = edit
        item(main, "查看", "View").submenu = view

        item(app, "关于 FigNest", "About FigNest", about).target = target
        app.addItem(.separator())
        item(app, "设置…", "Settings…", settings, ",").target = target
        app.addItem(.separator())
        item(app, "服务", "Services").submenu = services
        app.addItem(.separator())
        item(app, "隐藏 FigNest", "Hide FigNest", #selector(NSApplication.hide(_:)), "h")
        let others = item(app, "隐藏其他", "Hide Others", #selector(NSApplication.hideOtherApplications(_:)), "h")
        others.keyEquivalentModifierMask = [.command, .option]
        item(app, "全部显示", "Show All", #selector(NSApplication.unhideAllApplications(_:)))
        app.addItem(.separator())
        item(app, "退出 FigNest", "Quit FigNest", #selector(NSApplication.terminate(_:)), "q")

        item(edit, "撤销", "Undo", Selector(("undo:")), "z")
        edit.addItem(.separator())
        item(edit, "剪切", "Cut", #selector(NSText.cut(_:)), "x")
        item(edit, "复制", "Copy", #selector(NSText.copy(_:)), "c")
        item(edit, "粘贴", "Paste", #selector(NSText.paste(_:)), "v")
        item(view, "刷新", "Reload", reload, "r").target = target
        setLanguage(language)
    }

    @discardableResult
    private func item(_ menu: NSMenu, _ chinese: String, _ english: String,
                      _ action: Selector? = nil, _ key: String = "") -> NSMenuItem {
        let item = NSMenuItem(title: "", action: action, keyEquivalent: key)
        menu.addItem(item)
        labels.append((item, chinese, english))
        return item
    }

    func setLanguage(_ language: FigNestLanguage) {
        for label in labels {
            let title = language.text(label.chinese, label.english)
            label.item.title = title
            label.item.submenu?.title = title
        }
    }
}
