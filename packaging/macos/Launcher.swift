import AppKit
import Foundation
import Security

let bundle = Bundle.main
let files = FileManager.default
let source = bundle.bundleURL.standardizedFileURL
let destination = files.homeDirectoryForCurrentUser.appendingPathComponent("Applications/Oyudent Link.app", isDirectory: true)
let releaseVersion = bundle.infoDictionary?["CFBundleShortVersionString"] as? String ?? "3.0.0"

func validApp(_ url: URL) -> Bool {
    var code: SecStaticCode?
    guard !((try? url.resourceValues(forKeys: [.isSymbolicLinkKey]).isSymbolicLink) ?? true),
          Bundle(url: url)?.bundleIdentifier == "mn.oyudent.link",
          SecStaticCodeCreateWithPath(url as CFURL, [], &code) == errSecSuccess,
          let code = code else { return false }
    return SecStaticCodeCheckValidity(code, [], nil) == errSecSuccess
}

func showError(_ message: String) {
    let alert = NSAlert()
    alert.messageText = "Oyudent Link"
    alert.informativeText = message
    alert.runModal()
}

func install(to destination: URL) throws -> URL {
    let folder = destination.deletingLastPathComponent()
    try files.createDirectory(at: folder, withIntermediateDirectories: true)
    let exists = files.fileExists(atPath: destination.path)
    if exists {
        guard validApp(destination), let previous = Bundle(url: destination)?.infoDictionary?["CFBundleShortVersionString"] as? String else {
            throw NSError(domain: "Oyudent", code: 1, userInfo: [NSLocalizedDescriptionKey: "A different item already exists in your Applications folder. It was left untouched."])
        }
        if previous.compare(releaseVersion, options: .numeric) != .orderedAscending { return destination }
        guard NSRunningApplication.runningApplications(withBundleIdentifier: "mn.oyudent.link")
            .allSatisfy({ $0.bundleURL?.standardizedFileURL != destination }) else {
            throw NSError(domain: "Oyudent", code: 2, userInfo: [NSLocalizedDescriptionKey: "Save your work and quit the previous Oyudent Link before upgrading."])
        }
    }
    let copy = folder.appendingPathComponent(".Oyudent-\(UUID().uuidString).app")
    defer { try? files.removeItem(at: copy) }
    try files.copyItem(at: source, to: copy)
    guard validApp(copy) else {
        throw NSError(domain: "Oyudent", code: 3, userInfo: [NSLocalizedDescriptionKey: "The application copy could not be verified. Extract the original ZIP again."])
    }
    if exists {
        _ = try files.replaceItemAt(destination, withItemAt: copy)
    } else {
        try files.moveItem(at: copy, to: destination)
    }
    return destination
}

final class Launcher: NSObject, NSApplicationDelegate, NSWindowDelegate {
    var window: NSWindow!
    let status = NSTextField(labelWithString: "Starting your Live workspace…")
    let detail = NSTextField(wrappingLabelWithString: "Your records stay on this Mac.")
    var openButton: NSButton!
    var pairButton: NSButton!
    var backupButton: NSButton!
    var server: Process?
    var address: URL?
    var closing = false
    var reuse = false
    var startedFromCopy = false
    var pending = ""
    var failure = ""

    func applicationDidFinishLaunching(_ notification: Notification) {
        if source.resolvingSymlinksInPath().path != destination.resolvingSymlinksInPath().path {
            do {
                let app = try install(to: destination)
                let configuration = NSWorkspace.OpenConfiguration()
                configuration.createsNewApplicationInstance = true
                NSWorkspace.shared.openApplication(at: app, configuration: configuration) { _, error in
                    DispatchQueue.main.async {
                        if let error = error {
                            showError("Installed in your Applications folder. \(error.localizedDescription)")
                        }
                        NSApp.terminate(nil)
                    }
                }
                return
            } catch {
                let prompt = NSAlert()
                prompt.messageText = "Can’t install in Applications"
                prompt.informativeText = error.localizedDescription
                prompt.addButton(withTitle: "Open This Copy")
                prompt.addButton(withTitle: "Cancel")
                if prompt.runModal() != .alertFirstButtonReturn { NSApp.terminate(nil); return }
                startedFromCopy = true
            }
        }
        showWindow()
        launch()
    }

    func showWindow() {
        let menu = NSMenu()
        let item = NSMenuItem()
        let sub = NSMenu()
        sub.addItem(withTitle: "About Oyudent Link", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        sub.addItem(NSMenuItem.separator())
        sub.addItem(withTitle: "Hide Oyudent Link", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        sub.addItem(withTitle: "Quit Oyudent Link", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        item.submenu = sub
        menu.addItem(item)
        NSApp.mainMenu = menu
        let w = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 478, height: 272),
                         styleMask: [.titled, .closable, .miniaturizable], backing: .buffered, defer: false)
        window = w
        w.isReleasedWhenClosed = false
        w.title = "Oyudent Link"
        w.titlebarAppearsTransparent = true
        w.titleVisibility = .hidden
        let v = w.contentView!
        func place(_ view: NSView, _ x: Int, _ y: Int, _ width: Int, _ height: Int) {
            view.frame = NSRect(x:x, y:y, width:width, height:height)
            v.addSubview(view)
        }
        let icon = NSImageView()
        icon.image = NSApp.applicationIconImage
        icon.imageScaling = .scaleProportionallyUpOrDown
        place(icon, 20, 170, 72, 72)
        let title = NSTextField(labelWithString: "Oyudent Link")
        title.font = .systemFont(ofSize: 23, weight: .semibold)
        place(title, 104, 204, 330, 31)
        let subtitle = NSTextField(labelWithString: "Mac host   ·   \(releaseVersion)" + (startedFromCopy ? "   ·   Local copy" : ""))
        subtitle.textColor = .secondaryLabelColor
        place(subtitle, 105, 180, 345, 21)
        let line = NSBox()
        line.boxType = .separator
        place(line, 28, 153, 422, 2)
        status.font = .systemFont(ofSize: 15, weight: .semibold)
        place(status, 28, 118, 424, 24)
        detail.textColor = .secondaryLabelColor
        detail.font = .systemFont(ofSize: 13)
        place(detail, 28, 64, 420, 50)
        openButton = NSButton(title: "Open Command", target: self, action: #selector(openPage))
        pairButton = NSButton(title: "Pair PCs", target: self, action: #selector(pair))
        backupButton = NSButton(title: "Backups", target: self, action: #selector(backups))
        let quit = NSButton(title: "Quit", target: NSApp, action: #selector(NSApplication.terminate(_:)))
        openButton.keyEquivalent = "\r"
        openButton.isEnabled = false
        pairButton.isEnabled = false
        backupButton.isEnabled = false
        place(quit, 17, 18, 67, 36)
        place(backupButton, 87, 18, 100, 36)
        place(pairButton, 190, 18, 103, 36)
        place(openButton, 296, 18, 163, 36)
        w.center()
        w.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    func launch() {
        let root = bundle.resourceURL!
        let child = Process()
        child.executableURL = root.appendingPathComponent("runtime/bin/python3.12")
        child.currentDirectoryURL = root.appendingPathComponent("workspace")
        child.arguments = ["-I", "-B", "-u", root.appendingPathComponent("workspace/server.py").path, "--live", "--desktop"]
        child.standardInput = FileHandle.nullDevice
        let pipe = Pipe()
        child.standardOutput = pipe
        child.standardError = pipe
        server = child
        do { try child.run() } catch { failed(error.localizedDescription); return }
        DispatchQueue.global(qos:.userInitiated).async {
            while true {
                let bytes = pipe.fileHandleForReading.availableData
                if bytes.isEmpty { break }
                let chunk = String(decoding: bytes, as: UTF8.self)
                DispatchQueue.main.async { self.consume(chunk) }
            }
            child.waitUntilExit()
            DispatchQueue.main.async {
                if !self.closing && !self.reuse {
                    self.failed(self.failure.isEmpty ? "Check that the Live folder and local port are available." : self.failure)
                }
            }
        }
    }

    func consume(_ chunk: String) {
        pending += chunk
        while let end = pending.firstIndex(of: "\n") {
            let line = String(pending[..<end])
            pending.removeSubrange(...end)
            if line.hasPrefix("Cannot start Oyudent") { failure = line }
            guard (line.hasPrefix("OYUDENT_READY ") || line.hasPrefix("OYUDENT_REUSED ")),
                  let text = line.split(separator:" ").last.map(String.init),
                  (8736...8740).contains(where: { text == "http://127.0.0.1:\($0)/" }),
                  let url = URL(string: text), address == nil else { continue }
            reuse = line.hasPrefix("OYUDENT_REUSED ")
            address = url
            status.stringValue = "Live workspace ready   ·   127.0.0.1:\(url.port ?? 8736)"
            status.textColor = .systemTeal
            detail.stringValue = reuse ? "The workspace is already running. Manage sharing in the original window." :
                "Keep Oyudent Link open and your Mac awake for PC access. Choose Pair PCs to manage private sharing."
            openButton.isEnabled = true
            pairButton.isEnabled = true
            backupButton.isEnabled = true
            openPage()
        }
    }

    func failed(_ text: String) {
        status.stringValue = "Live workspace unavailable"
        status.textColor = .systemRed
        detail.stringValue = text
        openButton.isEnabled = false
        pairButton.isEnabled = false
        backupButton.isEnabled = false
    }
    @objc func openPage() { if let url = address { NSWorkspace.shared.open(url) } }
    @objc func backups() { if let url = address, let link = URL(string: url.absoluteString + "#backups") { NSWorkspace.shared.open(link) } }
    @objc func pair() { if let url = address, let link = URL(string: url.absoluteString + "#computers") { NSWorkspace.shared.open(link) } }
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        window?.makeKeyAndOrderFront(nil)
        return true
    }
    func applicationWillTerminate(_ notification: Notification) {
        closing = true
        if let p = server, p.isRunning && !reuse {
            p.interrupt()
            for _ in 0..<80 {
                if !p.isRunning { return }
                Thread.sleep(forTimeInterval:0.05)
            }
            if p.isRunning { p.terminate() }
        }
    }
}

if CommandLine.arguments.contains("--verify-bundle") {
    guard validApp(source), files.isExecutableFile(atPath: bundle.resourceURL!.appendingPathComponent("runtime/bin/python3.12").path) else { exit(1) }
    let temp = files.temporaryDirectory.appendingPathComponent("Oyudent-test-" + UUID().uuidString)
    defer { try? files.removeItem(at: temp) }
    let output = temp.appendingPathComponent("Applications/Oyudent Link.app", isDirectory: true)
    do {
        if CommandLine.arguments.count == 3 {
            let old = URL(fileURLWithPath: CommandLine.arguments[2], isDirectory: true)
            guard validApp(old) else { throw CocoaError(.fileReadCorruptFile) }
            try files.createDirectory(at: output.deletingLastPathComponent(), withIntermediateDirectories: true)
            try files.copyItem(at: old, to: output)
        }
        _ = try install(to: output)
        _ = try install(to: output)
        let info = try Data(contentsOf: output.appendingPathComponent("Contents/Info.plist"))
        let meta = try PropertyListSerialization.propertyList(from: info, format: nil) as? [String: Any]
        guard meta?["CFBundleShortVersionString"] as? String == releaseVersion, validApp(output) else { throw CocoaError(.fileReadCorruptFile) }
    } catch {
        print("Installation check failed", error.localizedDescription)
        try? files.removeItem(at: temp)
        exit(1)
    }
    try? files.removeItem(at: temp)
    print("Oyudent Link \(releaseVersion) bundle, installation and reopening verified")
    exit(0)
}
let app = NSApplication.shared
let delegate = Launcher()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
