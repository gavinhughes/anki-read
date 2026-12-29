import SwiftUI

@main
struct AnkiReadApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @State private var model = AppModel.shared

    var body: some Scene {
        Window("Anki Read", id: "main") { MainView().environment(model).frame(minWidth: 860, minHeight: 480) }
            .defaultSize(width: 1160, height: 760)
            .commands {
                CommandGroup(replacing: .newItem) {
                    Button("Add Book…") { model.adding = true }.keyboardShortcut("n").disabled(model.state == nil)
                }
                CommandGroup(after: .toolbar) { Button("Refresh") { Task { await model.refresh() } }.keyboardShortcut("r") }
            }
        SwiftUI.Settings { SettingsView().environment(model) }
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate {
    func applicationDidFinishLaunching(_ n: Notification) {
        NSApp.setActivationPolicy(.regular); NSApp.activate(ignoringOtherApps: true)
        Task { @MainActor in await AppModel.shared.launch() }
    }
    /// You may be back from highlighting in the reading app, or from Anki.
    func applicationDidBecomeActive(_ n: Notification) { Task { @MainActor in if AppModel.shared.state != nil { await AppModel.shared.refresh() } } }
    func applicationShouldTerminateAfterLastWindowClosed(_ app: NSApplication) -> Bool { true }
    func applicationWillTerminate(_ n: Notification) { MainActor.assumeIsolated { AppModel.shared.quit() } }
}
