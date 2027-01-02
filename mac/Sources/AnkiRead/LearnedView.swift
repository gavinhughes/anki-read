import SwiftUI

/// Everything the AI has learned from your comments, where you can reword it, use it for other books, or delete it. It's kept apart from what you write yourself.
struct LearnedView: View {
    @Environment(AppModel.self) private var model
    var body: some View {
        if let s = model.state {
            let books = s.books.filter { !$0.learned.isEmpty }
            if s.settings.learned.isEmpty, books.isEmpty {
                ContentUnavailableView("Nothing learned yet", systemImage: "lightbulb", description: Text("Comment on a note, or tell the AI what to change in a chapter’s notes. What it learns for later notes shows here."))
            } else {
                ScrollViewReader { page in
                    Form {
                        Section { Text("The AI goes by these when it writes notes. Your own prompts and rules come first, and it never changes those.").foregroundStyle(.secondary) }
                        if !s.settings.learned.isEmpty { Section("Every book") { ForEach(s.settings.learned) { LearnedRow(item: $0, home: "", books: s.books) } } }
                        ForEach(books) { b in Section(b.title) { ForEach(b.learned) { LearnedRow(item: $0, home: b.id, books: s.books) } } }
                    }.formStyle(.grouped)
                        .onChange(of: model.looking, initial: true) { _, item in
                            guard let item else { return }
                            model.looking = nil
                            Task { withAnimation { page.scrollTo(item, anchor: .top) } }
                        }
                }
            }
        } else { ProgressView() }
    }
}

private struct LearnedRow: View {
    var item: Learned, home: String, books: [Book]
    @Environment(AppModel.self) private var model
    @State private var words: String?
    @State private var deleting = false
    @FocusState private var focused: Bool
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if words != nil { editor } else {
                HStack(alignment: .firstTextBaseline, spacing: 12) {
                    Text(item.rule).textSelection(.enabled).fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
                    actions
                }
            }
            if let a = item.against { Otherwise(line: a, book: home.isEmpty ? books.first { $0.rules.contains(a) }?.title : nil) }
            ForEach(Array(item.from.enumerated()), id: \.offset) { _, f in Said(from: f) }
        }.padding(.vertical, 2).id(item.id)
            .confirmationDialog("Delete what the AI learned?", isPresented: $deleting) { Button("Delete", role: .destructive) { model.does("changeLearned", home, item.id) } } message: { Text("It won’t go by “\(item.rule)” any more. Notes it has already written stay as they are.") }
    }
    private var actions: some View {
        HStack(spacing: 12) {
            Button { words = item.rule; focused = true } label: { Label("Edit", systemImage: "pencil") }.help("Reword it")
            Menu {
                Picker("Use for", selection: Binding(get: { home }, set: { model.does("changeLearned", home, item.id, ["to": $0]) })) { Text("Every Book").tag(""); ForEach(books) { Text($0.title).tag($0.id) } }.pickerStyle(.inline)
            } label: { Label("Use For", systemImage: "book") }.menuStyle(.button).menuIndicator(.hidden).tint(.secondary).fixedSize().help("Choose whether it’s for every book or one")
            Button { deleting = true } label: { Label("Delete", systemImage: "trash") }.help("Delete it")
        }.labelStyle(.iconOnly).buttonStyle(.borderless).foregroundStyle(.secondary)
    }
    private var editor: some View {
        VStack(alignment: .leading, spacing: 8) {
            TextArea(label: "What the AI learned", text: Binding(get: { words ?? "" }, set: { words = $0 }), lines: 1...8).focused($focused).onKeyPress(.return) { save(); return .handled }
            HStack {
                Spacer()
                Button("Cancel") { words = nil }.keyboardShortcut(.cancelAction)
                Button("Save", action: save).buttonStyle(.borderedProminent).disabled(words?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty != false)
            }
        }.textBox()
    }
    private func save() {
        guard let words, !words.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
        Task { if await model.call("changeLearned", home, item.id, ["rule": words]) != nil { self.words = nil } }
    }
}

/// A comment something was learned from. If it was about one note, that opens to show the note before and after.
private struct Said: View {
    var from: Learned.From
    @State private var open = false
    @Environment(AppModel.self) private var model
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let b = from.before {
                Button { open.toggle() } label: { HStack(alignment: .firstTextBaseline, spacing: 6) { Image(systemName: "chevron.right").font(.caption.weight(.semibold)).rotationEffect(.degrees(open ? 90 : 0)); said }.contentShape(Rectangle()) }
                    .buttonStyle(.plain).help(open ? "Hide the note" : "Show the note this was about")
                if open {
                    VStack(alignment: .leading, spacing: 8) {
                        note("Before", b)
                        ForEach(Array((from.after ?? []).enumerated()), id: \.offset) { _, a in note("After", a) }
                        if from.after?.isEmpty == true { Text("You didn’t want this note.") }
                    }.padding(.leading, 14)
                }
            } else { said }
        }.font(.callout).foregroundStyle(.secondary)
    }
    private var said: some View { Text("You said: “\(from.said)”").fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading) }
    private func note(_ title: String, _ n: Learned.Words) -> some View {
        let fields = (model.type(n.type)?.fields ?? n.fields.keys.sorted()).compactMap { n.fields[$0] }.map { String(FieldText.shown($0).characters) }.filter { !$0.isEmpty }
        return HStack(alignment: .firstTextBaseline, spacing: 8) {
            Text(title).frame(width: 46, alignment: .leading)
            VStack(alignment: .leading, spacing: 2) { ForEach(Array(fields.enumerated()), id: \.offset) { i, f in Text(f).foregroundStyle(i == 0 ? .primary : .secondary) } }.textSelection(.enabled).fixedSize(horizontal: false, vertical: true)
        }
    }
}

/// Says that something learned goes against what you wrote yourself.
private struct Otherwise: View {
    var line: String, book: String? = nil
    private var words: String { book.map { "Your prompt for \($0) says otherwise: “\(line)” The AI goes by that prompt there." } ?? "Your prompt says otherwise: “\(line)” The AI goes by your prompt." }
    var body: some View { Label(words, systemImage: "exclamationmark.triangle").font(.callout).foregroundStyle(.orange).fixedSize(horizontal: false, vertical: true) }
}

/// Beside a note or the drafts you commented on: what the AI learned. Opens it among everything it has learned.
struct Lesson: View {
    var learned: Learned.Shown
    @Environment(AppModel.self) private var model
    @Environment(\.openWindow) private var open
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            if learned.rule.isEmpty { Label("Nothing in that to remember for other notes.", systemImage: "lightbulb").foregroundStyle(.secondary) }
            else {
                Button {
                    model.looking = model.state.flatMap { s in (s.settings.learned + s.books.flatMap(\.learned)).first { $0.rule == learned.rule }?.id }
                    open(id: "learned")
                } label: { Label("Remembered: \(learned.rule)", systemImage: "lightbulb").multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true).contentShape(Rectangle()) }
                    .buttonStyle(.plain).foregroundStyle(.secondary).help("See and change what the AI has learned")
                if let a = learned.against { Otherwise(line: a) }
            }
        }.font(.callout)
    }
}

/// Opens everything learned, from a page of settings. item: what to show first.
struct LearnedButton: View {
    var count: Int, item: String? = nil
    @Environment(AppModel.self) private var model
    @Environment(\.openWindow) private var open
    var body: some View { Button("Learned from Your Comments\(count > 0 ? " (\(count))" : "")…") { model.looking = item; open(id: "learned") } }
}
