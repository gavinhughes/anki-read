import SwiftUI

@main
struct AnkiReadApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @State private var model = AppModel.shared
    @AppStorage("suggesting") private var suggesting = true

    var body: some Scene {
        Window("Anki Read", id: "main") { MainView().environment(model).frame(minWidth: 1090, minHeight: 480) }
            .defaultSize(width: 1360, height: 760)
            .commands {
                CommandGroup(after: .appInfo) { Button("Check for Updates…") { Task { await model.lookForUpdate(asked: true) } } }
                CommandGroup(replacing: .newItem) {
                    Button("Add Book…") { model.adding = true }.keyboardShortcut("n").disabled(model.state == nil)
                }
                CommandGroup(replacing: .textEditing) { Button("Search Notes") { model.finding = true }.keyboardShortcut("f").disabled(model.book?.hasNotes != true) }
                SidebarCommands()
                CommandGroup(after: .sidebar) {
                    Button(suggesting ? "Hide Suggestions" : "Show Suggestions") { suggesting.toggle() }.keyboardShortcut("i", modifiers: [.command, .control]).disabled(model.chapter?.about != false)
                }
                CommandGroup(after: .toolbar) { Button("Refresh") { Task { await model.refresh() } }.keyboardShortcut("r") }
            }
        Window("Learned from Your Comments", id: "learned") {
            LearnedView().environment(model).frame(minWidth: 440, minHeight: 300)
                .onAppear { NSApp.windows.first { $0.identifier?.rawValue.hasPrefix("learned") == true }?.isRestorable = false }      // or it comes back by itself the next time the app opens
        }.defaultSize(width: 560, height: 600)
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
    /// From the button in Anki: anki-read://note/ and the note's ID there, then ?card= and the card's place among the note's cards.
    func application(_ app: NSApplication, open urls: [URL]) {
        guard let url = urls.last, let note = Int(url.lastPathComponent) else { return }
        let card = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "card" }?.value.flatMap(Int.init)
        Task { @MainActor in AppModel.shared.open(.init(note: note, card: card)) }
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ app: NSApplication) -> Bool { true }
    func applicationWillTerminate(_ n: Notification) { MainActor.assumeIsolated { AppModel.shared.quit() } }
}
