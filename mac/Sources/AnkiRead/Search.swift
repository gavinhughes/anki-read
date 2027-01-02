import SwiftUI

/// What you're looking for among a book's notes. Every word has to be in the note, in any order.
struct Search: Equatable {
    var words: [String]
    init(_ text: String) { words = Self.plain(text).split(whereSeparator: \.isWhitespace).map(String.init) }
    func finds(_ note: Note) -> Bool {
        let text = note.fields.values.map(Self.shown).joined(separator: "\n")
        return !words.isEmpty && words.allSatisfy(text.contains)
    }
    /// Capitals, accents and the shape of quotation marks don't matter.
    private static func plain(_ s: String) -> String {
        s.replacing(#/[‘’]/#, with: "'").replacing(#/[“”]/#, with: "\"").folding(options: [.caseInsensitive, .diacriticInsensitive], locale: nil)
    }
    /// A field as it reads on the card, kept so that each letter you type doesn't work it out again.
    private static func shown(_ html: String) -> String {
        if let s = known.object(forKey: html as NSString) { return s as String }
        let s = plain(String(FieldText.shown(html).characters)); known.setObject(s as NSString, forKey: html as NSString); return s
    }
    nonisolated(unsafe) private static let known = NSCache<NSString, NSString>()
}

/// The notes of a book that have what you're looking for, by chapter. They can be changed right here.
struct SearchPage: View {
    var book: Book
    @Environment(AppModel.self) private var model
    @State private var editing: String?
    /// What this search has found. A note stays when changing it takes the words away.
    @State private var kept: (search: Search, notes: Set<String>) = (Search(""), [])
    var body: some View {
        let search = Search(model.search), before = kept.search == search ? kept.notes : []
        let found = book.chapters.map { c in (chapter: c, notes: c.notes.filter { $0.id == editing || before.contains($0.id) || search.finds($0) }) }.filter { !$0.notes.isEmpty }
        let all = Set(found.flatMap(\.notes).map(\.id))
        Group {
            if found.isEmpty { ContentUnavailableView.search(text: model.search) } else { ScrollViewReader { page in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 18) {
                        Text("\(all.count) \(all.count == 1 ? "note" : "notes") with “\(model.search.trimmingCharacters(in: .whitespaces))”").font(.title2.weight(.semibold))
                        AnkiBanner()
                        ForEach(found, id: \.chapter.key) { c, notes in
                            VStack(alignment: .leading, spacing: 10) {
                                Button { model.arrived = notes.first?.id; model.chapterKey = c.key } label: { HStack(spacing: 4) { Text(c.title).font(.headline); Image(systemName: "chevron.right").font(.caption.weight(.semibold)).foregroundStyle(.secondary) }.contentShape(Rectangle()) }
                                    .buttonStyle(.plain).help("Go to this chapter")
                                if !c.problem.isEmpty { Banner(symbol: "exclamationmark.triangle", text: c.problem) }
                                if !c.busy.isEmpty { Working(text: c.busy) }
                                ForEach(notes) { n in NoteCard(book: book, chapter: c, note: n, editing: $editing) }
                            }
                        }
                    }.padding(24).frame(maxWidth: 780, alignment: .leading).frame(maxWidth: .infinity)
                }.onChange(of: model.card) { _, now in if model.onCards, let now { withAnimation { page.scrollTo(now) } } }
                .onChange(of: model.arrived) { _, new in if let new, all.contains(new) { model.arrived = nil; Task { withAnimation { page.scrollTo(new, anchor: .top) } } } }
            } }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background { CardKeys(notes: found.flatMap(\.notes)) }
        .onChange(of: all, initial: true) { kept = (search, all) }
        .onChange(of: search) { kept = (search, all) }
    }
}

/// The system's own search field, which SwiftUI offers only for the title bar and the sidebar.
struct SearchField: NSViewRepresentable {
    @Environment(AppModel.self) private var model
    func makeNSView(context: Context) -> NSSearchField {
        let f = Field(); f.placeholderString = "Search Notes"; f.toolTip = "Search all the notes in this book (⌘F)"; f.delegate = context.coordinator
        f.target = context.coordinator; f.action = #selector(Coordinator.changed)      // for its clear button, and Escape
        f.controlSize = .large; f.setContentHuggingPriority(.defaultLow, for: .horizontal); return f
    }
    func updateNSView(_ f: NSSearchField, context: Context) {
        if f.stringValue != model.search { f.stringValue = model.search }
        if model.finding { Task { model.finding = false; f.window?.makeKeyAndOrderFront(nil); f.window?.makeFirstResponder(f) } }
    }
    func makeCoordinator() -> Coordinator { Coordinator(model) }
    /// Takes ⌘F itself, before anything else can. The item in the Edit menu has it too, but macOS sometimes stops giving it that, and a text box keeps it.
    final class Field: NSSearchField {
        private var listening: Any?
        override func viewDidMoveToWindow() {
            super.viewDidMoveToWindow()
            if let listening { NSEvent.removeMonitor(listening) }
            listening = window == nil ? nil : NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self] e in self?.takes(e) == true ? nil : e }
        }
        func takes(_ e: NSEvent) -> Bool {
            guard let window, e.window === window, e.modifierFlags.intersection([.command, .shift, .option, .control]) == .command, e.charactersIgnoringModifiers == "f" else { return false }
            return window.makeFirstResponder(self)
        }
    }
    @MainActor final class Coordinator: NSObject, NSSearchFieldDelegate {
        let model: AppModel
        init(_ model: AppModel) { self.model = model }
        @objc func changed(_ f: NSSearchField) { if model.search != f.stringValue { model.search = f.stringValue } }
        /// Tab and the down arrow go to what it found.
        func control(_ c: NSControl, textView: NSTextView, doCommandBy s: Selector) -> Bool {
            switch s {
            case #selector(NSResponder.insertTab), #selector(NSResponder.moveDown): model.going = model.searching && !model.cards.isEmpty ? .cards : .chapters
            case #selector(NSResponder.insertBacktab): model.tab(from: .chapters, back: true)
            default: return false
            }
            return true
        }
        func controlTextDidChange(_ n: Notification) { if let f = n.object as? NSSearchField { changed(f) } }
    }
}
