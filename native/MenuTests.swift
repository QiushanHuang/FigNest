import AppKit

// Exercise the app-local launch hint without writing to the user's defaults.
private final class MemoryDefaults: UserDefaults, @unchecked Sendable {
    var values: [String:String] = [:]
    var writes = 0
    override func string(forKey key: String) -> String? { values[key] }
    override func set(_ value: Any?, forKey key: String) {
        values[key] = value as? String
        writes += 1
    }
}

@main struct MenuTests {
    static func main() {
        _ = NSApplication.shared
        let target = NSObject()
        let about = NSSelectorFromString("showAbout:")
        let settings = NSSelectorFromString("showSettings:")
        let reload = NSSelectorFromString("reloadPage:")
        let menus = FigNestMenu(target: target, about: about, settings: settings, reload: reload, language: .chinese)
        let main = menus.main
        NSApp.mainMenu = main
        NSApp.servicesMenu = menus.services
        let app = main.items[0].submenu!
        let edit = main.items[1].submenu!
        let view = main.items[2].submenu!
        let originalItems = [app.items, edit.items, view.items].flatMap { $0 }
        let settingsItems = app.items.filter { $0.action == settings }
        precondition(settingsItems.count == 1)
        precondition(settingsItems[0].keyEquivalent == ",")
        precondition(settingsItems[0].keyEquivalentModifierMask == [.command])
        precondition(settingsItems[0].target === target)
        precondition(app.items.first?.action == about)
        precondition(app.items.first?.title == "关于 FigNest")
        precondition(app.items.contains { $0.action == #selector(NSApplication.terminate(_:)) && $0.keyEquivalent == "q" })
        precondition(view.items.contains { $0.action == reload && $0.target === target && $0.keyEquivalent == "r" })
        precondition(edit.title == "编辑" && view.title == "查看")
        precondition(menus.services.title == "服务")
        for language in [FigNestLanguage.english, .chinese, .english] {
            menus.setLanguage(language)
            precondition(NSApp.servicesMenu === menus.services)
            precondition(main === NSApp.mainMenu)
            precondition(zip(originalItems, [app.items, edit.items, view.items].flatMap { $0 }).allSatisfy { $0 === $1 })
            let appTitles = app.items.filter { !$0.isSeparatorItem }.map { $0.title }
            let editTitles = edit.items.filter { !$0.isSeparatorItem }.map { $0.title }
            if language == .english {
                precondition(appTitles == ["About FigNest", "Settings…", "Services", "Hide FigNest", "Hide Others", "Show All", "Quit FigNest"])
                precondition(editTitles == ["Undo", "Cut", "Copy", "Paste"])
                precondition(edit.title == "Edit" && view.title == "View" && menus.services.title == "Services")
                precondition(view.items.first?.title == "Reload")
            } else {
                precondition(appTitles == ["关于 FigNest", "设置…", "服务", "隐藏 FigNest", "隐藏其他", "全部显示", "退出 FigNest"])
                precondition(editTitles == ["撤销", "剪切", "复制", "粘贴"])
                precondition(edit.title == "编辑" && view.title == "查看" && menus.services.title == "服务")
                precondition(view.items.first?.title == "刷新")
            }
        }
        precondition(FigNestLanguage.system(["zh-Hans-CN", "en"]) == .chinese)
        precondition(FigNestLanguage.system(["zh_TW"]) == .chinese)
        precondition(FigNestLanguage.system(["en-US", "zh-Hans"]) == .english)
        precondition(FigNestLanguage.system(["fr-FR"]) == .english)
        precondition(FigNestLanguage.system([]) == .english)
        precondition(FigNestLanguage.chinese.applicationName(preview: false) == "FigNest · 图匣")
        precondition(FigNestLanguage.english.applicationName(preview: true) == "FigNest Preview")
        precondition(FigNestLanguage.english.applicationName(preview: false) == "FigNest")
        precondition(FigNestLanguage.chinese.applicationName(preview: true) == "FigNest · 图匣预览")
        print("Native bilingual menus: live relabeling preserves shortcuts, targets and services PASS")
        testBridge()
        testPanels()
        testLaunchHints()
    }

    private static func testLaunchHints() {
        let memory = MemoryDefaults()
        precondition(FigNestLanguage.launch(using: memory, preferred: ["zh-CN"]) == .chinese)
        precondition(FigNestLanguage.launch(using: nil, preferred: ["en-US"]) == .english)
        FigNestLanguage.chinese.remember(in: memory)
        FigNestLanguage.chinese.remember(in: memory)
        precondition(memory.writes == 1 && Array(memory.values.values) == ["zh-CN"])
        precondition(FigNestLanguage.launch(using: memory, preferred: ["en-US"]) == .chinese)
        FigNestLanguage.english.remember(in: memory)
        precondition(memory.writes == 2 && Array(memory.values.values) == ["en"])
        precondition(FigNestLanguage.launch(using: memory, preferred: ["zh-CN"]) == .english)
        memory.values = memory.values.mapValues { _ in "bad-value" }
        precondition(FigNestLanguage.launch(using: memory, preferred: ["zh-CN"]) == .chinese)
        FigNestLanguage.chinese.remember(in: nil)
        print("Launch hint: system fallback, manual switch, isolated launches and invalid data PASS")
    }

    @MainActor private static func testPanels() {
        let info = ["CFBundleShortVersionString":"9.2.7", "CFBundleVersion":"122"]
        for language in [FigNestLanguage.chinese, .english] {
            let zh = language == .chinese
            for preview in [false,true] {
                let options = language.aboutOptions(info: info, preview: preview)
                precondition(options[.applicationName] as? String == language.applicationName(preview: preview))
                precondition(options[.applicationVersion] as? String == "9.2.7")
                precondition(options[.version] as? String == "122")
                let credits = (options[.credits] as! NSAttributedString).string
                precondition(credits.contains("Qiushan") && credits.contains(zh ? "整理" : "Organize"))
            }
            for note in [false,true] {
                let alert = language.unsavedAlert(note: note)
                let expected = zh ? ["保存并继续", "继续编辑", "放弃编辑"] : ["Save and Continue", "Keep Editing", "Discard Changes"]
                precondition(alert.buttons.map(\.title) == expected)
                precondition(alert.buttons[1].keyEquivalent == "\u{1b}")
                precondition(alert.buttons[2].hasDestructiveAction)
                precondition(alert.messageText.contains(zh ? "尚未保存" : "Unsaved"))
                precondition(alert.informativeText.contains(zh ? (note ? "附件" : "标注") : (note ? "attachments" : "annotations")))
            }
            for startup in [false,true] {
                let alert = language.errorAlert("detail", startup: startup)
                precondition(alert.informativeText == "detail" && alert.buttons.first?.title == (zh ? "好" : "OK"))
                precondition(alert.messageText.contains(zh ? (startup ? "无法打开" : "未完成") : (startup ? "could not" : "Could not")))
            }
            let failure = NSError(domain: NSCocoaErrorDomain, code: NSFileWriteOutOfSpaceError)
            precondition(language.downloadFailure(failure)?.contains(zh ? "磁盘空间" : "disk space") == true)
            precondition(language.downloadFailure(NSError(domain: NSURLErrorDomain, code: NSURLErrorCancelled)) == nil)
            precondition(language.downloadFailure(NSError(domain: NSCocoaErrorDomain, code: NSUserCancelledError)) == nil)
        }
        print("Localized About, save/discard/continue, errors and downloads PASS")
    }

    private static func testBridge() {
        func resolve(_ body: Any, mainFrame: Bool = true, scheme: String = "http", host: String = "127.0.0.1",
                     port: Int = 8879, boundPort: Int? = 8879, page: String = "http://127.0.0.1:8879/") -> FigNestLanguage? {
            FigNestLanguage.message(body, mainFrame: mainFrame, scheme: scheme, host: host, port: port,
                                    boundPort: boundPort, page: URL(string: page))
        }
        precondition(resolve("zh-CN") == .chinese)
        precondition(resolve("en", page: "http://127.0.0.1:8879/#asset?id=example") == .english)
        for body: Any in ["zh", "system", "en-GB", "EN", " en", 1, false, ["name":"en"], ["en"]] {
            precondition(resolve(body) == nil)
        }
        precondition(resolve("en", mainFrame: false) == nil)
        precondition(resolve("en", scheme: "https") == nil)
        precondition(resolve("en", host: "localhost") == nil)
        precondition(resolve("en", port: 8880) == nil)
        precondition(resolve("en", boundPort: nil) == nil)
        for page in ["file:///tmp/snapshot.html", "https://127.0.0.1:8879/", "http://other:8879/",
                     "http://127.0.0.1:8879/exports/id", "http://127.0.0.1:8880/", "http://user@127.0.0.1:8879/"] {
            precondition(resolve("en", page: page) == nil)
        }
        print("Native language bridge: only known languages from the bound local main page PASS")
    }
}
