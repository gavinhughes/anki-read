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
                if chapter.about { AboutControl(book: book, chapter: chapter); drafts; imported }
                else if chapter.notes.isEmpty { start } else { drafts; imported }
            }.padding(24).frame(maxWidth: 780, alignment: .leading).frame(maxWidth: .infinity)
        }
        .safeAreaInset(edge: .bottom, spacing: 0) { if !chapter.drafts.isEmpty { FeedbackBar(book: book, chapter: chapter) } }
        .navigationTitle(chapter.title)
        .toolbar { ToolbarItem { Spacer() }; ToolbarItem { if !chapter.drafts.isEmpty { send } } }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(chapter.title).font(.title2.weight(.semibold)).textSelection(.enabled)
            Group {
                if !chapter.about { HStack(spacing: 12) {
                    Text("\(chapter.words) words")
                    if let d = chapter.density { Text("\(d.capitalized) information density").help("How many different names, numbers and specialized words it has for its length") }
                } }
                HStack(spacing: 12) {
                    if !chapter.highlights.isEmpty { HighlightCounts(counts: chapter.highlights).fixedSize() }
                    Label(chapter.deck, systemImage: "tray").labelStyle(.tight).lineLimit(1).truncationMode(.middle).help("The deck these notes go to: \(chapter.deck)")
                }
            }.font(.callout).foregroundStyle(.secondary)
        }
    }
    @ViewBuilder private var start: some View {
        VStack(spacing: 14) {
            if busy { Working(text: chapter.busy) } else { CreateControl(book: book, chapter: chapter, first: true) }
        }.frame(maxWidth: .infinity).padding(.vertical, 60)
    }
    private var send: some View {
        Button { model.does("import", book.id, chapter.key) } label: { Text("Add \(chapter.toSend.count) \(chapter.toSend.count == 1 ? "Note" : "Notes") to Anki").padding(.horizontal, 4) }
            .modifier(Prominent()).disabled(chapter.working || chapter.toSend.isEmpty || editing != nil)
            .help("Adds the drafts you haven’t skipped to \(chapter.deck)")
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
        if !chapter.about { if busy { Working(text: chapter.busy) } else { CreateControl(book: book, chapter: chapter, first: false) } }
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

/// A blue button in the toolbar. Before macOS 26 a toolbar shows a prominent button like any other.
private struct Prominent: ViewModifier {
    func body(content: Content) -> some View { if #available(macOS 26, *) { content.buttonStyle(.borderedProminent) } else { content.buttonStyle(Blue()) } }
    private struct Blue: ButtonStyle {
        @Environment(\.isEnabled) private var enabled
        func makeBody(configuration c: Configuration) -> some View {
            c.label.foregroundStyle(.white).padding(.horizontal, 6).padding(.vertical, 5).background(Color.accentColor.opacity(!enabled ? 0.4 : c.isPressed ? 0.8 : 1), in: RoundedRectangle(cornerRadius: 6))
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
    private var usual: Int { first ? chapter.suggested : (chapter.suggested + 1) / 2 }
    private var length: String { chapter.words < 3000 ? "short" : chapter.words < 9000 ? "medium-length" : "long" }
    var body: some View {
        let n = count ?? usual
        HStack(spacing: 12) {
            Stepper(value: Binding(get: { n }, set: { count = $0 }), in: 1...100) {
                HStack(spacing: 6) {
                    TextField("Notes", value: Binding(get: { n }, set: { count = min(100, max(1, $0)) }), format: .number).labelsHidden().textFieldStyle(.roundedBorder).multilineTextAlignment(.trailing).frame(width: 46)
                    Text((first ? "" : "more ") + (n == 1 ? "note" : "notes"))
                }
            }.fixedSize()
            if first { button.buttonStyle(.borderedProminent).controlSize(.large) } else { button }
        }
        if first, let d = chapter.density { Text("Suggested: \(chapter.suggested), for a \(length) chapter with \(d) information density").font(.callout).foregroundStyle(.secondary) }
        if model.state?.ready == true, model.state?.settings.ai.way == "chatgpt" {
            HStack(spacing: 4) { Text("Using ChatGPT plan."); Link("Manage usage", destination: chatGPTUsage) }.font(.caption).foregroundStyle(.secondary)
        }
    }
    private var button: some View {
        Button(first ? "Create" : "Write More") { model.does("create", book.id, chapter.key, count ?? (first ? NSNull() : usual) as Any) }.disabled(model.state?.ready != true || chapter.working)
    }
}

/// What to make cards for on the page about the book itself. What has them is checked and can't be changed, until they're deleted here or in Anki.
private struct AboutControl: View {
    var book: Book, chapter: Chapter
    @Environment(AppModel.self) private var model
    @State private var picked: Set<String>
    init(book: Book, chapter: Chapter) { self.book = book; self.chapter = chapter; _picked = State(initialValue: chapter.notes.isEmpty ? ["cover", "authors", "date"] : []) }
    private var made: Set<String> { Set(chapter.notes.filter { $0.gone != true }.compactMap(\.part)) }
    private var parts: [String] { ["cover", "authors", "date"].filter { $0 != "cover" || made.contains($0) || FileManager.default.fileExists(atPath: book.cover) } }
    private var chosen: [String] { parts.filter { picked.contains($0) && !made.contains($0) } }
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("Create cards for").font(.headline)
            ForEach(parts, id: \.self) { p in
                Toggle(isOn: Binding(get: { made.contains(p) || picked.contains(p) }, set: { if $0 { picked.insert(p) } else { picked.remove(p) } })) {
                    switch p {
                    case "cover": HStack(spacing: 12) { Text("Book cover"); Cover(path: book.cover, height: 110) }
                    case "authors": Text("Authors")
                    default: Text("Publication date")
                    }
                }.toggleStyle(.checkbox).disabled(made.contains(p) || !chapter.busy.isEmpty)
            }
            HStack(spacing: 12) {
                Button("Create Cards") { model.does("createAbout", book.id, chosen) }.buttonStyle(.borderedProminent).controlSize(.large).disabled(model.state?.ready != true || chapter.working || chosen.isEmpty)
                if !chapter.busy.isEmpty { Working(text: chapter.busy) }
            }
        }.onChange(of: made) { _, now in picked.subtract(now) }      // so one that's deleted later starts out unchecked
    }
}

/// What to keep in mind from what you tell the AI.
private struct ScopePicker: View {
    @Binding var scope: String
    var once = true
    var body: some View {
        Picker("Remember", selection: $scope) {
            Text("Remember for this book").tag("book"); Text("Remember for every book").tag("all"); if once { Text("Just this once").tag("once") }
        }.labelsHidden().fixedSize()
    }
}

private struct FeedbackBar: View {
    var book: Book, chapter: Chapter
    @Environment(AppModel.self) private var model
    @AppStorage("feedbackScope") private var scope = "book"
    private var id: String { book.id + chapter.key }
    private var text: String { model.feedback[id] ?? "" }
    private var ready: Bool { !chapter.working && model.state?.ready == true && !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            TextField("Tell the AI what to change. For example: these are great, but nothing in Latin", text: Binding(get: { text }, set: { model.feedback[id] = $0 }), axis: .vertical)
                .textFieldStyle(.roundedBorder).lineLimit(1...4).onSubmit(send)
            HStack {
                ScopePicker(scope: $scope)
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
    @State private var deleting = false
    @AppStorage("noteFeedbackScope") private var scope = "all"
    @FocusState private var focused: Bool
    /// Your words about this note while you write them, or after they didn't get through. Nil when there's nothing to say.
    private var typed: String? { model.feedback[note.id] ?? note.said }
    private var draft: Bool { note.anki == nil }
    private var type: AppState.AnkiInfo.CardType? { model.type(note.type) }
    private var order: [String] { type?.fields ?? note.fields.keys.sorted() }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            top
            if editing == note.id { editor } else { reading; if draft, book.story || chapter.about { truth.font(.callout).foregroundStyle(.secondary) } }
            if note.busy { Working(text: "“\(note.said ?? "")”") } else if typed != nil { comment }
            if !note.busy, let l = note.learned { Label(l.isEmpty ? "Nothing in that to remember for other notes." : "Remembered: \(l)", systemImage: "lightbulb").font(.callout).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true) }
            if let p = note.problem { Label(p, systemImage: "exclamationmark.triangle").font(.callout).foregroundStyle(.orange) }
        }
        .padding(14).frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(nsColor: .controlBackgroundColor), in: RoundedRectangle(cornerRadius: 10))
        .overlay { RoundedRectangle(cornerRadius: 10).strokeBorder(.separator) }
        .opacity(note.out ? 0.45 : 1)
        .confirmationDialog("Delete this note?", isPresented: $deleting) {
            Button("Delete", role: .destructive) { model.feedback[note.id] = nil; model.does("deleteDraft", book.id, chapter.key, note.id) }
        } message: { Text("You can’t undo this. The AI won’t write it again.") }
    }
    private var top: some View {
        HStack(spacing: 8) {
            if !note.color.isEmpty { Dot(color: note.color).help("From a \(model.color(note.color)?.name.lowercased() ?? "") highlight") }
            if draft, !note.out {
                Menu(note.type) {
                    Section("Rewrite as") { ForEach((model.state?.settings.types ?? []).filter { $0 != note.type }, id: \.self) { t in Button(t) { model.does("convert", book.id, chapter.key, note.id, t) } } }
                }.menuStyle(.borderlessButton).fixedSize().disabled(chapter.working || editing != nil)
            } else { Text(note.type) }
            if note.cards > 1 { Text("\(note.cards) cards") }
            if note.gone == true { Text("Deleted in Anki") }
            Spacer()
            ViewThatFits(in: .horizontal) { actions.labelStyle(.tight); actions.labelStyle(.iconOnly) }
        }.buttonStyle(.borderless).font(.callout).foregroundStyle(.secondary)
    }
    /// Whether something a story presents as a fact is one. Notes about the story itself don't need to say so, and about the book only a doubtful date does.
    @ViewBuilder private var truth: some View {
        switch note.truth {
        case "confirmed" where !chapter.about: Label("Confirmed fact", systemImage: "checkmark.seal").labelStyle(.tight).foregroundStyle(.green).fixedSize().help("The AI knows this to be true outside the book too. It goes by what it has learned, and doesn’t look it up.")
        case "unsure": Label("Not confirmed", systemImage: "questionmark.diamond").labelStyle(.tight).foregroundStyle(.orange).fixedSize().help("The AI isn’t sure this is true. Check it before you learn it.")
        default: EmptyView()
        }
    }
    /// With their names where there's room.
    private var actions: some View {
        HStack(spacing: 12) {
            if note.found {
                Button { passage.toggle() } label: { Label("Passage", systemImage: "text.quote") }.help("Show the passage it comes from")
                    .popover(isPresented: $passage) { Text(note.quote).font(.system(.body, design: .serif)).textSelection(.enabled).padding(16).frame(width: 340).fixedSize(horizontal: false, vertical: true) }
            } else if !chapter.about { Label("Check this one", systemImage: "questionmark.circle").labelStyle(.tight).foregroundStyle(.orange).help("The AI’s supporting quote isn’t in the chapter word for word.") }
            if !note.out, editing != note.id {
                Button { if typed == nil { model.feedback[note.id] = ""; focused = true } else { cancel() } } label: { Label("Comment", systemImage: "text.bubble") }.help("Tell the AI what’s wrong with this note").disabled(!chapter.busy.isEmpty || note.busy)
            }
            if !draft, note.gone != true {
                Button { Task { await model.editInAnki(book, chapter, note) } } label: { Label("Edit in Anki", systemImage: "pencil") }.help("Open this note in Anki, to change or delete it there. Changes show here when you come back.").disabled(model.state?.anki.profile.isEmpty != false)
            }
            if draft, editing != note.id {
                Button { fields = note.fields.mapValues(FieldText.forEditing); editing = note.id } label: { Label("Edit", systemImage: "pencil") }.help("Change the words yourself").disabled(note.out || note.busy || !chapter.busy.isEmpty)
                Button { model.does("leaveOut", book.id, chapter.key, note.id, !note.out) } label: { note.out ? Label("Put Back", systemImage: "arrow.uturn.backward") : Label("Skip", systemImage: "minus.circle") }.help(note.out ? "Put it back" : "Don’t add this note to Anki. You can put it back until you add the others.").disabled(note.busy || !chapter.busy.isEmpty)
                Button { deleting = true } label: { Label("Delete", systemImage: "trash") }.help("Delete this note").disabled(note.busy || !chapter.busy.isEmpty)
            }
        }.fixedSize()
    }
    private var reading: some View {
        let shown = order.filter { !(note.fields[$0] ?? "").isEmpty }
        return VStack(alignment: .leading, spacing: 8) {
            ForEach(Array(shown.enumerated()), id: \.element) { i, f in
                // The answer looks like the question. What's extra is quieter.
                let main = i == 0 || type?.cloze != true && f == order.dropFirst().first
                if i == 1, main { Divider() }
                let text = note.fields[f] ?? ""
                if FieldText.hasCover(text) { Cover(path: book.cover, height: 190).accessibilityHidden(false).accessibilityLabel("The book’s cover") }
                if !FieldText.shown(text).characters.isEmpty { Text(FieldText.shown(text)).font(main ? .system(.title3, design: .serif) : .callout).foregroundStyle(main ? .primary : .secondary)
                    .strikethrough(note.out && i == 0).fixedSize(horizontal: false, vertical: true).textSelection(.enabled).help(f) }
            }
        }
    }
    private var comment: some View {
        VStack(alignment: .leading, spacing: 8) {
            TextField("What’s wrong with this note? For example: the answer is a list, and it should be brief", text: Binding(get: { typed ?? "" }, set: { model.feedback[note.id] = $0 }), axis: .vertical)
                .textFieldStyle(.roundedBorder).lineLimit(3...8).focused($focused).onSubmit(send)
            HStack {
                ScopePicker(scope: draft ? $scope : Binding(get: { scope == "once" ? "all" : scope }, set: { scope = $0 }), once: draft)
                if !draft { Text("This note stays as it is in Anki.").foregroundStyle(.secondary) }
                Spacer()
                Button("Cancel", action: cancel)
                Button("Send", action: send).disabled(!ready)
            }
        }.font(.body)
    }
    private var ready: Bool { chapter.busy.isEmpty && model.state?.ready == true && typed?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty == false }
    private func send() {
        guard ready, let said = typed else { return }
        model.does("correct", book.id, chapter.key, note.id, said, !draft && scope == "once" ? "all" : scope)
        model.feedback[note.id] = nil
    }
    private func cancel() {
        if note.said != nil { model.does("correct", book.id, chapter.key, note.id, "", "once") }
        model.feedback[note.id] = nil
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
