import SwiftUI

/// One chapter: ask for notes, look them over, say what to change, and send them to Anki.
struct ChapterPage: View {
    var book: Book, chapter: Chapter
    @Environment(AppModel.self) private var model
    @State private var editing: String?
    @State private var showAnki = true
    private var busy: Bool { !chapter.busy.isEmpty }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                header
                if !chapter.problem.isEmpty { Banner(symbol: "exclamationmark.triangle", text: chapter.problem) }
                if model.state?.ready == false { Banner(symbol: "sparkles", text: "Choose the AI that writes your notes.") { SettingsLink { Text("Settings…") } } }
                AnkiBanner()
                if chapter.notes.isEmpty { start } else { drafts; imported }
            }.padding(24).frame(maxWidth: 780, alignment: .leading).frame(maxWidth: .infinity)
        }
        .safeAreaInset(edge: .bottom, spacing: 0) { if !chapter.drafts.isEmpty { FeedbackBar(book: book, chapter: chapter) } }
        .navigationTitle(chapter.title)
        .toolbar { ToolbarItem { Spacer() }; ToolbarItem { if !chapter.drafts.isEmpty { send } } }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(chapter.title).font(.title2.weight(.semibold)).textSelection(.enabled)
            HStack(spacing: 12) {
                Text("\(chapter.words) words")
                if !chapter.highlights.isEmpty { HighlightCounts(counts: chapter.highlights) }
                Label(chapter.deck, systemImage: "tray").labelStyle(.tight).lineLimit(1).truncationMode(.middle).help("The deck these notes go to: \(chapter.deck)")
            }.font(.callout).foregroundStyle(.secondary)
        }
    }
    @ViewBuilder private var start: some View {
        VStack(spacing: 14) {
            if busy { Working(text: chapter.busy) } else { CreateControl(book: book, chapter: chapter, first: true) }
        }.frame(maxWidth: .infinity).padding(.vertical, 60)
    }
    private var send: some View {
        Button { model.does("import", book.id, chapter.key) } label: { Text("Add \(chapter.toSend.count) to Anki").padding(.horizontal, 4) }
            .buttonStyle(.borderedProminent).disabled(busy || chapter.toSend.isEmpty || editing != nil)
            .help("Adds the drafts you haven’t left out to \(chapter.deck)")
    }

    @ViewBuilder private var drafts: some View {
        let cards = chapter.toSend.reduce(0) { $0 + $1.cards }
        if !chapter.drafts.isEmpty {
            HStack(alignment: .firstTextBaseline) {
                Text("To review").font(.headline)
                Text("\(chapter.toSend.count) notes, \(cards) cards").foregroundStyle(.secondary)
            }
            VStack(spacing: 10) { ForEach(chapter.drafts) { n in NoteCard(book: book, chapter: chapter, note: n, editing: $editing) } }
        }
        if busy { Working(text: chapter.busy) } else { CreateControl(book: book, chapter: chapter, first: false) }
    }
    @ViewBuilder private var imported: some View {
        if !chapter.inAnki.isEmpty {
            DisclosureGroup(isExpanded: $showAnki) {
                VStack(spacing: 10) { ForEach(chapter.inAnki) { n in NoteCard(book: book, chapter: chapter, note: n, editing: $editing) } }.padding(.top, 10)
            } label: {
                HStack(alignment: .firstTextBaseline) {
                    Label("In Anki", systemImage: "checkmark.circle.fill").font(.headline).foregroundStyle(.green)
                    Text("\(chapter.inAnki.count) notes. Edit them in Anki; changes show here.").foregroundStyle(.secondary)
                }
            }
        }
    }
}

private struct Working: View {
    var text: String
    var body: some View { HStack(spacing: 8) { ProgressView().controlSize(.small); Text(text).foregroundStyle(.secondary) } }
}

struct Banner<Action: View>: View {
    var symbol: String, text: String
    @ViewBuilder var action: () -> Action
    var body: some View {
        HStack(spacing: 10) {
            Image(systemName: symbol).foregroundStyle(.secondary)
            Text(text).fixedSize(horizontal: false, vertical: true).textSelection(.enabled)
            Spacer(minLength: 8)
            action()
        }.padding(12).background(.quaternary.opacity(0.5), in: RoundedRectangle(cornerRadius: 8))
    }
}
extension Banner where Action == EmptyView { init(symbol: String, text: String) { self.init(symbol: symbol, text: text) { EmptyView() } } }

private struct AnkiBanner: View {
    @Environment(AppModel.self) private var model
    @State private var opening = false
    var body: some View {
        if model.state?.anki.profile.isEmpty == true {
            if model.ankiRunning, !opening { Banner(symbol: "puzzlepiece.extension", text: "Anki is open, but I can’t reach it. In Anki, choose Tools > Add-ons > Get Add-ons, enter 2055492159 to install AnkiConnect, then restart Anki.") { Button("Try Again") { Task { await model.refresh() } } } }
            else { Banner(symbol: "tray", text: "Anki is closed. Open it to add notes.") { Button(opening ? "Opening…" : "Open Anki") { opening = true; Task { await model.openAnki(); opening = false } }.disabled(opening) } }
        }
    }
}

private struct CreateControl: View {
    var book: Book, chapter: Chapter, first: Bool
    @Environment(AppModel.self) private var model
    @State private var count: Int?
    private var usual: Int { first ? model.state?.settings.count ?? 20 : 10 }
    var body: some View {
        let n = count ?? usual
        HStack(spacing: 12) {
            Stepper(value: Binding(get: { n }, set: { count = $0 }), in: 1...100, step: n < 10 || n == 10 && first ? 1 : 5) {
                HStack(spacing: 6) {
                    TextField("Notes", value: Binding(get: { n }, set: { count = min(100, max(1, $0)) }), format: .number).labelsHidden().textFieldStyle(.roundedBorder).multilineTextAlignment(.trailing).frame(width: 46)
                    Text(first ? "notes" : "more notes")
                }
            }.fixedSize()
            if first { button(n).buttonStyle(.borderedProminent).controlSize(.large) } else { button(n) }
        }
        if model.state?.ready == true, model.state?.settings.ai.way == "chatgpt" {
            HStack(spacing: 4) { Text("Using ChatGPT plan."); Link("Manage usage", destination: chatGPTUsage) }.font(.caption).foregroundStyle(.secondary)
        }
    }
    private func button(_ n: Int) -> some View {
        Button(first ? "Create" : "Write More") { model.does("create", book.id, chapter.key, n) }.disabled(model.state?.ready != true)
    }
}

private struct FeedbackBar: View {
    var book: Book, chapter: Chapter
    @Environment(AppModel.self) private var model
    @AppStorage("feedbackScope") private var scope = "book"
    private var id: String { book.id + chapter.key }
    private var text: String { model.feedback[id] ?? "" }
    private var ready: Bool { chapter.busy.isEmpty && model.state?.ready == true && !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            TextField("Tell the AI what to change. For example: these are great, but nothing in Latin", text: Binding(get: { text }, set: { model.feedback[id] = $0 }), axis: .vertical)
                .textFieldStyle(.roundedBorder).lineLimit(1...4).onSubmit(send)
            HStack {
                Picker("Remember", selection: $scope) {
                    Text("Remember for this book").tag("book"); Text("Remember for every book").tag("all"); Text("Just this once").tag("once")
                }.labelsHidden().fixedSize()
                Spacer()
                Button("Send", action: send).disabled(!ready)
            }
        }.padding(.horizontal, 24).padding(.vertical, 12).background(.bar).overlay(alignment: .top) { Divider() }
    }
    private func send() {
        guard ready else { return }
        let said = text
        model.feedback[id] = nil
        Task {
            await model.call("feedback", book.id, chapter.key, said, scope)
            // If it didn't work, what you typed comes back.
            if let c = model.state?.books.first(where: { $0.id == book.id })?.chapters.first(where: { $0.key == chapter.key }), !c.problem.isEmpty, model.feedback[id] == nil { model.feedback[id] = said }
        }
    }
}

struct NoteCard: View {
    var book: Book, chapter: Chapter, note: Note
    @Binding var editing: String?
    @Environment(AppModel.self) private var model
    @State private var fields: [String: String] = [:]
    @State private var passage = false
    private var draft: Bool { note.anki == nil }
    private var type: AppState.AnkiInfo.CardType? { model.type(note.type) }
    private var order: [String] { type?.fields ?? note.fields.keys.sorted() }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            top
            if editing == note.id { editor } else { reading }
            if let p = note.problem { Label(p, systemImage: "exclamationmark.triangle").font(.callout).foregroundStyle(.orange) }
        }
        .padding(14).frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(nsColor: .controlBackgroundColor), in: RoundedRectangle(cornerRadius: 10))
        .overlay { RoundedRectangle(cornerRadius: 10).strokeBorder(.separator) }
        .opacity(note.out ? 0.45 : 1)
    }
    private var top: some View {
        HStack(spacing: 8) {
            if !note.color.isEmpty { Dot(color: note.color).help("From a \(model.color(note.color)?.name.lowercased() ?? "") highlight") }
            if draft, !note.out {
                Menu(note.type) {
                    Section("Rewrite as") { ForEach((model.state?.settings.types ?? []).filter { $0 != note.type }, id: \.self) { t in Button(t) { model.does("convert", book.id, chapter.key, note.id, t) } } }
                }.menuStyle(.borderlessButton).fixedSize().disabled(!chapter.busy.isEmpty || editing != nil)
            } else { Text(note.type) }
            if note.cards > 1 { Text("\(note.cards) cards") }
            if note.gone == true { Text("Deleted in Anki") }
            Spacer()
            if note.found {
                Button { passage.toggle() } label: { Image(systemName: "text.quote") }.help("Show the passage it comes from").accessibilityLabel("Show passage")
                    .popover(isPresented: $passage) { Text(note.quote).font(.system(.body, design: .serif)).textSelection(.enabled).padding(16).frame(width: 340).fixedSize(horizontal: false, vertical: true) }
            } else { Label("Check this one", systemImage: "questionmark.circle").labelStyle(.tight).foregroundStyle(.orange).help("The AI’s supporting quote isn’t in the chapter word for word.") }
            if draft, editing != note.id {
                Button { fields = note.fields.mapValues(FieldText.forEditing); editing = note.id } label: { Image(systemName: "pencil") }.help("Edit").accessibilityLabel("Edit").disabled(note.out || !chapter.busy.isEmpty)
                Button { model.does("leaveOut", book.id, chapter.key, note.id, !note.out) } label: { Image(systemName: note.out ? "arrow.uturn.backward" : "xmark") }.help(note.out ? "Put it back" : "Leave it out").accessibilityLabel(note.out ? "Put back" : "Leave out").disabled(!chapter.busy.isEmpty)
            }
        }.buttonStyle(.borderless).font(.callout).foregroundStyle(.secondary)
    }
    private var reading: some View {
        let shown = order.filter { !(note.fields[$0] ?? "").isEmpty }
        return VStack(alignment: .leading, spacing: 8) {
            ForEach(Array(shown.enumerated()), id: \.element) { i, f in
                // The answer looks like the question. What's extra is quieter.
                let main = i == 0 || type?.cloze != true && f == order.dropFirst().first
                if i == 1, main { Divider() }
                Text(FieldText.shown(note.fields[f] ?? "")).font(main ? .system(.title3, design: .serif) : .callout).foregroundStyle(main ? .primary : .secondary)
                    .strikethrough(note.out && i == 0).fixedSize(horizontal: false, vertical: true).textSelection(.enabled).help(f)
            }
        }
    }
    private var editor: some View {
        VStack(alignment: .leading, spacing: 8) {
            Grid(alignment: .topLeading, horizontalSpacing: 10, verticalSpacing: 8) {
                ForEach(order, id: \.self) { f in
                    GridRow {
                        Text(f).foregroundStyle(.secondary).padding(.top, 4).gridColumnAlignment(.trailing)
                        TextField(f, text: Binding(get: { fields[f] ?? "" }, set: { fields[f] = $0 }), axis: .vertical).labelsHidden().textFieldStyle(.roundedBorder)
                    }
                }
            }
            HStack {
                Spacer()
                Button("Cancel") { editing = nil }.keyboardShortcut(.cancelAction)
                Button("Save") {
                    let new = fields.mapValues(FieldText.fromEditing)
                    Task { if await model.call("edit", book.id, chapter.key, note.id, new) != nil { editing = nil } }
                }.keyboardShortcut(.defaultAction)
            }
        }
    }
}
