import SwiftUI

/// What a book has of its own. Everything here starts out right for most people.
struct BookSettings: View {
    var book: Book
    @Environment(AppModel.self) private var model
    private var excluded: [Chapter] { book.chapters.filter(\.hidden) }
    var body: some View {
        Form {
            Section {
                HStack(spacing: 14) {
                    Cover(path: book.cover, height: 84)
                    VStack(alignment: .leading, spacing: 3) { Text(book.title).font(.title2.weight(.semibold)); Text(book.author).foregroundStyle(.secondary) }.textSelection(.enabled)
                }
            }
            Section {
                Picker("Use prompt for", selection: Binding(get: { book.focus }, set: { save(["focus": $0]) })) { Text("Fiction").tag("story"); Text("Nonfiction").tag("facts"); Text("Custom only").tag("custom") }.pickerStyle(.radioGroup)
            } footer: { Text(about).footer() }
            Section("Custom prompt") {
                PromptEditor(saved: book.rules.joined(separator: "\n"), lines: 4...20) { model.does("saveRules", book.id, $0.components(separatedBy: "\n")) }
                if let first = book.learned.first { LearnedButton(count: book.learned.count, item: first.id) }
            }
            CoverageSection(amount: book.amount) { save(["amount": $0]) }
            if !excluded.isEmpty {
                Section("Excluded sections") {
                    ForEach(excluded) { c in
                        LabeledContent(c.title) { Button { save(["include": c.key]) } label: { Image(systemName: "xmark") }.buttonStyle(.borderless).help("Remove from this list, and show it with the chapters").accessibilityLabel("Stop excluding \(c.title)") }
                    }
                }
            }
            Section { Button("Remove Book…", role: .destructive) { model.removing = book } }
        }.formStyle(.grouped)
    }
    private var about: String {
        switch book.focus {
        case "story": "Notes on the gist of each chapter. If a note offers a real-world fact, it says whether the AI can confirm it."
        case "facts": "Notes on what the book teaches: its facts, ideas and causes."
        case "custom": "The AI goes by the custom prompt below and your rules for every book."
        default: "The AI chooses fiction or nonfiction when it first sees the book. You can change it."
        }
    }
    private func save(_ patch: [String: Any]) { model.does("saveBook", book.id, patch) }
}
