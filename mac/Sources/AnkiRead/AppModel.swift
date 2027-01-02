import Observation
import SwiftUI

/// What the screens share: the engine's latest report and what's selected.
@MainActor @Observable
final class AppModel {
    static let shared = AppModel()

    private(set) var state: AppState?
    private(set) var stopped: String?
    var notice: String?
    var adding = false
    /// The book you're being asked about removing.
    var removing: Book?
    /// What's selected above a book's chapters when it isn't one of them.
    static let bookSettings = "settings", wholeBook = "plan"
    private(set) var signingIn = false
    private(set) var reopening = false
    var bookID: String? { didSet { if bookID != oldValue { chapterKey = Self.bookSettings; lookAgain(); opened() } } }
    private var opening: Task<Void, Never>?
    /// Going anywhere ends a search.
    var chapterKey: String? { didSet { search = ""; UserDefaults.standard.set([bookID ?? "", chapterKey ?? ""], forKey: "place") } }
    /// What you're looking for in the book's notes.
    var search = ""
    var searching: Bool { !search.allSatisfy(\.isWhitespace) }
    /// Which of the three places to give the focus to. It's nil again once that's done.
    var going: Pane?
    var columns = NavigationSplitViewVisibility.automatic
    /// The cards on the page, whether they have the focus, which of them the keys are for, and what to do with it.
    var cards: [String] = []
    var onCards = false
    var card: String?
    var cardKey: CardKey?
    func focus(_ note: Note) { card = note.id; going = .cards }
    private var window: NSWindow? { NSApp.windows.first { $0.identifier?.rawValue.hasPrefix("main") == true } }
    /// Whether to put the cursor in the search field.
    var finding = false
    /// What's typed about the drafts of each chapter, and about single notes, kept while you look at another.
    var feedback: [String: String] = [:]
    /// What's typed beside each chapter about notes it should have. It may be written over days of reading, so it's kept when the app quits.
    var suggestions = UserDefaults.standard.dictionary(forKey: "suggestions") as? [String: String] ?? [:] { didSet { UserDefaults.standard.set(suggestions, forKey: "suggestions") } }
    /// The first note that came of them, for its chapter to scroll to.
    var arrived: String?
    /// The note to put the cursor in the comment of.
    var commenting: String?
    /// A card you were reviewing, by its note's ID in Anki and its place among the note's cards.
    struct Reviewed { var note: Int, card: Int? }
    /// One to open once the engine has started.
    private var wanted: Reviewed?
    /// The one you came here from, until you've gone back to it.
    private(set) var fromAnki: Reviewed?
    /// What to show first of what the AI has learned.
    var looking: String?
    private var engine: Engine?

    var book: Book? { state?.books.first { $0.id == bookID } }
    /// The chapter that's open. There's none while you search the whole book.
    var chapter: Chapter? { searching ? nil : book?.chapters.first { $0.key == chapterKey } }
    func color(_ id: String) -> HighlightColor? { state?.colors.first { $0.id == id } }
    func type(_ name: String) -> AppState.AnkiInfo.CardType? { state?.anki.types.first { $0.name == name } }

    func launch() async {
        guard engine == nil else { return }
        stopped = nil
        let env = ProcessInfo.processInfo.environment, inside = Bundle.main.bundleURL.appending(path: "Contents")
        let e = Engine(node: env["ANKI_READ_NODE"].map { URL(filePath: $0) } ?? inside.appending(path: "Helpers/node"),
                       script: env["ANKI_READ_SCRIPT"].map { URL(filePath: $0) } ?? inside.appending(path: "Resources/engine/main.mjs"))
        e.onState = { d in Task { @MainActor in AppModel.shared.heard(d) } }
        e.onOpen = { u in Task { @MainActor in NSWorkspace.shared.open(u) } }
        e.onStop = { Task { @MainActor in AppModel.shared.engineStopped() } }
        engine = e
        do { try e.start(key: env["ANKI_READ_NODE"] == nil ? Keychain.read() : "") } catch { engine = nil; stopped = error.localizedDescription; return }
        await refresh()
        // A newer app comes with a newer add-on, so that's first.
        await lookForUpdate(); if newer == nil { offerAddon() }
    }
    /// The newest version of the app, when it's to be said that there is one. Choosing Later ends that until the next one.
    var newer: String?
    func later(_ version: String) { UserDefaults.standard.set(version, forKey: "updateLater") }
    /// asked: you chose Check for Updates, so it says what it found in any case.
    func lookForUpdate(asked: Bool = false) async {
        guard let now = try? await Update.newest() else { if asked { notice = "I couldn’t find out whether there’s a new version. Check that you’re online, and try again." }; return }
        if Update.isNewer(now, than: Update.mine) { if asked || UserDefaults.standard.string(forKey: "updateLater") != now { newer = now } }
        else if asked { notice = "You have the newest version, \(Update.mine)." }
    }
    func quit() { engine?.onStop = nil; engine?.stop() }
    private func engineStopped() { engine = nil; stopped = "The engine stopped. Your drafts are saved." }
    private func heard(_ d: Data) {
        do {
            state = try JSONDecoder().decode(AppState.self, from: d)
            if book == nil { openLast() }
            if let wanted { self.wanted = nil; open(wanted) }
        } catch { notice = "I couldn’t read the engine’s report: \(error)" }
    }

    /// Starts at the book and chapter you had open last.
    private func openLast() {
        going = .chapters
        let last = UserDefaults.standard.stringArray(forKey: "place") ?? [], b = state?.books.first { $0.id == last.first }
        bookID = (b ?? state?.books.first)?.id
        if b != nil, last.last == Self.wholeBook { chapterKey = Self.wholeBook }
        if let c = b?.chapters.first(where: { $0.key == last.last && !$0.hidden }) { chapterKey = c.key }
    }

    /// Runs a call and shows what went wrong, if anything did.
    @discardableResult func call(_ name: String, _ args: Any...) async -> Data? {
        guard let engine else { return nil }
        do { return try await engine.call(name, args) } catch { notice = error.localizedDescription; return nil }
    }
    func does(_ name: String, _ args: Any...) { Task { guard let engine else { return }; do { try await engine.call(name, args) } catch { notice = error.localizedDescription } } }
    func save(_ patch: [String: Any]) { does("saveSettings", patch) }

    func refresh() async { addon = Self.findAddon(); await call("refresh"); lookAgain() }
    /// Highlights and notes may have changed in the other apps.
    private func lookAgain() { if let bookID { does("look", bookID) } }

    /// Whether the list of books has the focus.
    var onBooks = false { didSet { if !onBooks { opened() } } }
    /// Moves the book to the top of the list once you've stayed on it, but not while you may be going through the list with the keys.
    private func opened() {
        opening?.cancel()
        guard let bookID, bookID != state?.books.first?.id else { return }
        opening = Task { if (try? await Task.sleep(for: .seconds(0.7))) != nil, !onBooks { does("openBook", bookID) } }
    }

    func library() async -> [Offer] { (await call("library")).flatMap { try? JSONDecoder().decode([Offer].self, from: $0) } ?? [] }
    func add(_ o: Offer) async -> Bool {
        guard let d = await call("addBook", o.source, o.id), let r = try? JSONDecoder().decode([String: String].self, from: d) else { return false }
        bookID = r["id"]; return true
    }
    /// Signs in to ChatGPT in the browser, and comes back here.
    func signIn(other: Bool = false) async {
        signingIn = true; defer { signingIn = false }
        struct Result: Decodable { var first: Bool }
        let d = await call("signIn", "chatgpt", other)
        NSApp.activate(ignoringOtherApps: true)
        if let r = d.flatMap({ try? JSONDecoder().decode(Result.self, from: $0) }), r.first { notice = "You’re using your ChatGPT plan. Notes you make here count toward its usage, which you can manage in ChatGPT’s settings." }
    }
    /// Checks the key with OpenRouter, and keeps it only if it works.
    func setKey(_ key: String) async throws {
        try await engine?.call("setKey", [key]); try Keychain.write(key)
        if state?.ready != true, !key.isEmpty { save(["ai": ["way": "openrouter"]]) }
    }

    /// Keeps pictures and PDFs with a chapter, to make notes from.
    func attach(_ book: Book, _ chapter: Chapter, _ urls: [URL], _ ready: [Attachable] = []) {
        Task {
            do {
                let files = try await Task.detached { try urls.map(Attachable.file) + ready }.value
                await call("attach", book.id, chapter.key, files.map { ["name": $0.name, "data": $0.data.base64EncodedString()] })
            } catch { notice = error.localizedDescription }
        }
    }

    // MARK: Anki, the app

    private static let ankiID = "net.ankiweb.anki"
    var ankiRunning: Bool { !NSRunningApplication.runningApplications(withBundleIdentifier: Self.ankiID).isEmpty }
    /// Opens a note in Anki, where it can be changed or deleted. What changed shows here when you come back.
    func editInAnki(_ book: Book, _ chapter: Chapter, _ note: Note) async {
        guard await call("showInAnki", book.id, chapter.key, note.id) != nil else { return }
        switchToAnki()
    }
    /// The reading app shows new colors only when it opens the book afresh, so it's closed first. Then the colors are put back if it wrote over them as it closed.
    func reopen(_ book: Book) async {
        guard let link = URL(string: book.link), let app = NSWorkspace.shared.urlForApplication(toOpen: link) else { notice = "I can’t find \(book.app) on this Mac."; return }
        reopening = true; defer { reopening = false }
        let running = { NSRunningApplication.runningApplications(withBundleIdentifier: Bundle(url: app)?.bundleIdentifier ?? "") }
        running().forEach { $0.terminate() }
        for _ in 0..<50 where !running().isEmpty { try? await Task.sleep(for: .milliseconds(200)) }
        guard running().isEmpty else { notice = "\(book.app) is still open. Quit it, then open the book again to see the new colors."; return }
        guard await call("markAgain") != nil else { return }
        _ = try? await NSWorkspace.shared.open(link, configuration: .init())
    }
    /// Opens a note from its card in Anki, ready for you to say what's wrong with it.
    func open(_ card: Reviewed) {
        guard let state else { wanted = card; return }
        window?.makeKeyAndOrderFront(nil)
        for b in state.books { for c in b.chapters { if let n = c.notes.first(where: { $0.anki == card.note }) {
            bookID = b.id; chapterKey = c.key
            if feedback[n.id] == nil, n.said == nil { feedback[n.id] = "" }
            fromAnki = card; arrived = n.id; commenting = n.id
            return
        } } }
        notice = "That note’s book isn’t in Anki Read any more, so it can’t be changed here. You can still edit the note in Anki."
    }
    /// Sends the new version of a note, and goes back to its card if that's where you came from.
    func update(_ book: Book, _ chapter: Chapter, _ note: Note, keep: Bool) async {
        guard await call("update", book.id, chapter.key, note.id, keep) != nil, note.anki == fromAnki?.note else { return }
        fromAnki = nil; switchToAnki()
    }
    private func switchToAnki() {
        guard let anki = NSRunningApplication.runningApplications(withBundleIdentifier: Self.ankiID).first else { return }
        NSApp.yieldActivation(to: anki); anki.activate()
    }
    /// The add-on with the button that opens a note here. Anki installs it, and asks first.
    enum Addon { case none, old, current }
    private let addonFile = Bundle.main.url(forResource: "Anki Read", withExtension: "ankiaddon")
    private(set) var addon = AppModel.findAddon()
    private static let addonNow = Bundle.main.url(forResource: "addon", withExtension: "json").flatMap { try? Data(contentsOf: $0) }      // its manifest, which says which version it is
    /// Whether to say that this app came with a newer one. Choosing Later ends that until the next version.
    var offeringAddon = false
    private func offerAddon() { offeringAddon = addon == .old && UserDefaults.standard.data(forKey: "addonLater") != Self.addonNow }
    func addonLater() { UserDefaults.standard.set(Self.addonNow, forKey: "addonLater") }
    private static func findAddon() -> Addon {
        guard let there = try? Data(contentsOf: URL.applicationSupportDirectory.appending(path: "Anki2/addons21/anki_read/manifest.json")) else { return .none }
        return there == addonNow ? .current : .old
    }
    func installAddon() async {
        guard let app = NSWorkspace.shared.urlForApplication(withBundleIdentifier: Self.ankiID), let addonFile else { notice = "I can’t find Anki on this Mac. You can get it from apps.ankiweb.net."; return }
        do { _ = try await NSWorkspace.shared.open([addonFile], withApplicationAt: app, configuration: .init()) } catch { notice = error.localizedDescription }
    }
    func openAnki() async {
        guard let app = NSWorkspace.shared.urlForApplication(withBundleIdentifier: Self.ankiID) else { notice = "I can’t find Anki on this Mac. You can get it from apps.ankiweb.net."; return }
        let c = NSWorkspace.OpenConfiguration(); c.activates = false
        _ = try? await NSWorkspace.shared.openApplication(at: app, configuration: c)
        for _ in 0..<20 where state?.anki.profile.isEmpty != false { try? await Task.sleep(for: .seconds(1)); await call("refresh") }
    }
}
