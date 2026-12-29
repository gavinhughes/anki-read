import AppKit
import Observation

/// What the screens share: the engine's latest report and what's selected.
@MainActor @Observable
final class AppModel {
    static let shared = AppModel()

    private(set) var state: AppState?
    private(set) var stopped: String?
    var notice: String?
    var adding = false
    var bookID: String? { didSet { if bookID != oldValue { chapterKey = nil; lookAgain() } } }
    var chapterKey: String?
    /// What's typed about the drafts of each chapter, kept while you look at another.
    var feedback: [String: String] = [:]
    private var engine: Engine?

    var book: Book? { state?.books.first { $0.id == bookID } }
    var chapter: Chapter? { book?.chapters.first { $0.key == chapterKey } }
    func color(_ id: String) -> HighlightColor? { state?.colors.first { $0.id == id } }
    func type(_ name: String) -> AppState.AnkiInfo.CardType? { state?.anki.types.first { $0.name == name } }

    func launch() async {
        guard engine == nil else { return }
        stopped = nil
        let env = ProcessInfo.processInfo.environment, inside = Bundle.main.bundleURL.appending(path: "Contents")
        let e = Engine(node: env["ANKI_READ_NODE"].map { URL(filePath: $0) } ?? inside.appending(path: "Helpers/node"),
                       script: env["ANKI_READ_SCRIPT"].map { URL(filePath: $0) } ?? inside.appending(path: "Resources/engine/main.mjs"))
        e.onState = { d in Task { @MainActor in AppModel.shared.heard(d) } }
        e.onStop = { Task { @MainActor in AppModel.shared.engineStopped() } }
        engine = e
        do { try e.start(key: env["ANKI_READ_NODE"] == nil ? Keychain.read() : "") } catch { engine = nil; stopped = error.localizedDescription; return }
        await refresh()
    }
    func quit() { engine?.onStop = nil; engine?.stop() }
    private func engineStopped() { engine = nil; stopped = "The engine stopped. Your drafts are saved." }
    private func heard(_ d: Data) {
        do {
            state = try JSONDecoder().decode(AppState.self, from: d)
            if book == nil { bookID = state?.books.first?.id }
        } catch { notice = "I couldn’t read the engine’s report: \(error)" }
    }

    /// Runs a call and shows what went wrong, if anything did.
    @discardableResult func call(_ name: String, _ args: Any...) async -> Data? {
        guard let engine else { return nil }
        do { return try await engine.call(name, args) } catch { notice = error.localizedDescription; return nil }
    }
    func does(_ name: String, _ args: Any...) { Task { guard let engine else { return }; do { try await engine.call(name, args) } catch { notice = error.localizedDescription } } }
    func save(_ patch: [String: Any]) { does("saveSettings", patch) }

    func refresh() async { await call("refresh"); lookAgain() }
    /// Highlights and notes may have changed in the other apps.
    private func lookAgain() { if let bookID { does("look", bookID) } }

    func library() async -> [Offer] { (await call("library")).flatMap { try? JSONDecoder().decode([Offer].self, from: $0) } ?? [] }
    func add(_ o: Offer) async -> Bool {
        guard let d = await call("addBook", o.source, o.id), let r = try? JSONDecoder().decode([String: String].self, from: d) else { return false }
        bookID = r["id"]; return true
    }
    /// Checks the key with OpenRouter, and keeps it only if it works.
    func setKey(_ key: String) async throws {
        try await engine?.call("setKey", [key]); try Keychain.write(key)
        if state?.ready != true, !key.isEmpty { save(["ai": ["way": "openrouter"]]) }
    }

    // MARK: Anki, the app

    private static let ankiID = "net.ankiweb.anki"
    var ankiRunning: Bool { !NSRunningApplication.runningApplications(withBundleIdentifier: Self.ankiID).isEmpty }
    func openAnki() async {
        guard let app = NSWorkspace.shared.urlForApplication(withBundleIdentifier: Self.ankiID) else { notice = "I can’t find Anki on this Mac. You can get it from apps.ankiweb.net."; return }
        let c = NSWorkspace.OpenConfiguration(); c.activates = false
        _ = try? await NSWorkspace.shared.openApplication(at: app, configuration: c)
        for _ in 0..<20 where state?.anki.profile.isEmpty != false { try? await Task.sleep(for: .seconds(1)); await call("refresh") }
    }
}
