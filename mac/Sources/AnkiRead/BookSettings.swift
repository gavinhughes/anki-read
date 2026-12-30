import SwiftUI

/// What a book has of its own. Everything here starts out right for most people.
struct BookSettings: View {
    var book: Book
    @Environment(AppModel.self) private var model
    private var usual: String { book.story ? "A few, as the AI decides" : "\(model.state?.settings.count ?? 20)" }
    private var excludable: [Chapter] { book.chapters.filter { $0.excluded != nil && $0.notes.isEmpty } }
    var body: some View {
        Form {
            Section {
                HStack(spacing: 14) {
                    Cover(path: book.cover, height: 84)
                    VStack(alignment: .leading, spacing: 3) { Text(book.title).font(.title2.weight(.semibold)); Text(book.author).foregroundStyle(.secondary) }.textSelection(.enabled)
                }
            }
            Section {
                Picker("Make notes about", selection: Binding(get: { book.focus }, set: { save(["focus": $0]) })) { Text("The story").tag("story"); Text("Facts and ideas").tag("facts") }.pickerStyle(.radioGroup)
                Picker("Notes for a new chapter", selection: Binding(get: { book.count == nil }, set: { save(["count": $0 ? NSNull() : model.state?.settings.count ?? 20 as Any]) })) { Text(usual).tag(true); Text("Another number").tag(false) }
                if let n = book.count { Stepper(value: Binding(get: { n }, set: { save(["count": $0]) }), in: 1...100) { LabeledContent("Number of notes", value: "\(n)") } }
            } footer: { Text(book.focus.isEmpty ? "The AI chooses the story or facts when it first sees the book. You can change it." : book.story ? "The gist of each chapter. If a note offers a real-world fact, it says whether the AI can confirm it." : "What the book teaches: its facts, ideas and causes.") }
            Section { RuleList(rules: book.rules) { model.does("saveRules", book.id, $0) } } header: { Text("Rules for this book") } footer: { Text("The AI follows these as well as your rules for every book.") }
            if !excludable.isEmpty {
                Section("Excluded sections") {
                    ForEach(excludable) { c in Toggle(c.title, isOn: Binding(get: { c.excluded == true }, set: { save([$0 ? "exclude" : "include": c.key]) })).toggleStyle(.checkbox) }
                }
            }
            Section { Button("Remove Book…", role: .destructive) { model.removing = book } }
        }.formStyle(.grouped).navigationTitle("Book Settings")
    }
    private func save(_ patch: [String: Any]) { model.does("saveBook", book.id, patch) }
}
