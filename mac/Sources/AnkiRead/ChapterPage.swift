import SwiftUI

/// One chapter: ask for notes, look them over, say what to change, and send them to Anki.
struct ChapterPage: View {
    var book: Book, chapter: Chapter
    @Environment(AppModel.self) private var model
    @State private var editing: String?
    @State private var showAnki = true
    private var busy: Bool { !chapter.busy.isEmpty }

    var body: some View {
        ScrollViewReader { page in scroll.onChange(of: chapter.notes.first { $0.id == model.arrived }?.id, initial: true) { _, new in
            guard let new else { return }
            model.arrived = nil
            if chapter.inAnki.contains(where: { $0.id == new }) { showAnki = true }
            Task { withAnimation { page.scrollTo(new, anchor: .top) } }      // once it's there to scroll to
        }.onChange(of: model.card) { _, now in if model.onCards, let now { withAnimation { page.scrollTo(now) } } } }
        .background { CardKeys(notes: chapter.drafts + (showAnki ? chapter.inAnki : [])) }
    }
    private var scroll: some View {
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
        .safeAreaInset(edge: .bottom, spacing: 0) { if !chapter.drafts.isEmpty {
            // What to do once you've looked them over: have them changed, or add them.
            VStack(alignment: .trailing, spacing: 12) { FeedbackBar(book: book, chapter: chapter); send }.frame(maxWidth: 732).padding(.horizontal, 24).padding(.vertical, 12).frame(maxWidth: .infinity).background(.bar)
        } }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(chapter.title).font(.title2.weight(.semibold)).textSelection(.enabled)
            Group {
                if !chapter.about { HStack(spacing: 12) {
                    Text("\(chapter.words) words")
                    if let d = chapter.density { Text("\(d.capitalized) information density").help("How many different names, numbers and specialized words it has for its length") }
                } }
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
        Button { model.does("import", book.id, chapter.key) } label: { Text("Add \(chapter.toSend.count) \(chapter.toSend.count == 1 ? "Note" : "Notes") to Anki") }
            .buttonStyle(.borderedProminent).controlSize(.large).fixedSize().disabled(chapter.working || chapter.toSend.isEmpty || editing != nil)
            .help("Adds the drafts you haven’t skipped to \(chapter.deck)")
    }

    @ViewBuilder private var drafts: some View {
        let cards = chapter.toSend.reduce(0) { $0 + $1.cards }
        if !chapter.drafts.isEmpty {
            HStack(alignment: .firstTextBaseline) {
                Text("To review").font(.headline)
                Text("\(chapter.toSend.count) \(chapter.toSend.count == 1 ? "note" : "notes"), \(cards) \(cards == 1 ? "card" : "cards")").foregroundStyle(.secondary)
            }
            VStack(spacing: 10) { ForEach(chapter.drafts) { n in NoteCard(book: book, chapter: chapter, note: n, editing: $editing) } }
        }
        if !chapter.about { if busy { Working(text: chapter.busy) } else { CreateControl(book: book, chapter: chapter, first: false) } }
    }
    @ViewBuilder private var imported: some View {
        if !chapter.inAnki.isEmpty {
            DisclosureGroup(isExpanded: $showAnki) {
                VStack(spacing: 10) { ForEach(chapter.inAnki) { n in NoteCard(book: book, chapter: chapter, note: n, editing: $editing) } }.padding(.top, 10)
            } label: { Text("In Anki").font(.headline) }
        }
    }
}

/// What a note about the book itself can be about.
let aboutParts = ["cover": "Book cover", "authors": "Authors", "date": "Publication date"]

struct Working: View {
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

struct AnkiBanner: View {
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
    private var usual: Int { first || chapter.planned > 0 ? chapter.suggested : (chapter.suggested + 1) / 2 }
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
        if first, let why = book.plan.chapters.first(where: { $0.key == chapter.key && $0.read && !book.plan.unrated })?.why {
            Text("From your plan for the whole book" + (why.isEmpty ? "" : ": \(why)")).font(.callout).foregroundStyle(.secondary).multilineTextAlignment(.center)
        } else if first, let d = chapter.density { Text("Suggested: \(chapter.suggested), for a \(length) chapter with \(d) information density").font(.callout).foregroundStyle(.secondary) }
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
    private var made: Set<String> { Set(chapter.notes.compactMap(\.part)) }
    private var parts: [String] { ["cover", "authors", "date"].filter { $0 != "cover" || made.contains($0) || FileManager.default.fileExists(atPath: book.cover) } }
    private var chosen: [String] { parts.filter { picked.contains($0) && !made.contains($0) } }
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("Create cards for").font(.headline)
            ForEach(parts, id: \.self) { p in
                Toggle(isOn: Binding(get: { made.contains(p) || picked.contains(p) }, set: { if $0 { picked.insert(p) } else { picked.remove(p) } })) {
                    switch p {
                    case "cover": HStack(spacing: 12) { Text("Book cover"); Cover(path: book.cover, height: 110) }
                    default: Text(aboutParts[p] ?? "")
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
    var body: some View {
        Menu(scope == "book" ? "Remember for this book" : scope == "all" ? "Remember for every book" : "Just this once") {
            Picker("Remember", selection: $scope) {
                Text("Remember for this book").tag("book"); Text("Remember for every book").tag("all"); Text("Just this once").tag("once")
            }.pickerStyle(.inline).labelsHidden()
        }.menuStyle(.borderlessButton).foregroundStyle(.secondary).fixedSize()
    }
}

private struct FeedbackBar: View {
    var book: Book, chapter: Chapter
    @Environment(AppModel.self) private var model
    @AppStorage("feedbackScope") private var scope = "book"
    @FocusState private var focused: Bool
    private var id: String { book.id + chapter.key }
    private var text: String { model.feedback[id] ?? "" }
    private var ready: Bool { !chapter.working && model.state?.ready == true && !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let l = chapter.learned { Lesson(learned: l) }
            Composer(prompt: "Tell the AI what to change. For example: these are great, but nothing in Latin", label: "Tell the AI what to change", action: "Send", text: Binding(get: { text }, set: { model.feedback[id] = $0 }), lines: 1...8, ready: ready, focus: $focused, send: send) { ScopePicker(scope: $scope) }
        }
    }
    private func send() {
        guard ready else { return }
        let said = text
        model.feedback[id] = nil
        Task {
            let done = await model.call("feedback", book.id, chapter.key, said, scope).flatMap { try? JSONDecoder().decode(Bool.self, from: $0) }
            // If it didn't work, what you typed comes back.
            if done != true, model.feedback[id] == nil { model.feedback[id] = said }
        }
    }
}

/// Beside a chapter: what else you want notes about, in your own words.
struct SuggestionsPane: View {
    var book: Book, chapter: Chapter
    @Environment(AppModel.self) private var model
    @State private var writing = false
    @State private var choosing = false
    @State private var over = false
    @FocusState private var focused: Bool
    private var id: String { book.id + chapter.key }
    private var text: String { model.suggestions[id] ?? "" }
    private var ready: Bool { !chapter.working && model.state?.ready == true && !(text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && chapter.attached.isEmpty) }
    var body: some View {
        ScrollView { VStack(alignment: .leading, spacing: 10) {
            Text("Suggest Notes").font(.headline)
            Composer(prompt: "What else do you want to remember from this chapter?", label: "Suggestions", action: "Make Notes", text: Binding(get: { text }, set: { model.suggestions[id] = $0.isEmpty ? nil : $0 }), lines: 2...20, list: true, writing: writing, ready: ready, top: attached, focus: $focused, send: send) {
                Button { choosing = true } label: { Image(systemName: "paperclip").font(.system(size: 15)).foregroundStyle(.secondary).frame(width: 28, height: 28).contentShape(Rectangle()) }
                    .buttonStyle(.plain).disabled(writing).accessibilityLabel("Attach").help("Attach pictures or PDFs. You can also drop or paste them here.")
            }
            .fileImporter(isPresented: $choosing, allowedContentTypes: Attachable.types, allowsMultipleSelection: true) { if case .success(let urls) = $0 { model.attach(book, chapter, urls) } }
            Text("Put each idea on its own line. You can paste a screenshot with ⌘V, or attach pictures and PDFs. The AI writes notes from only these, for you to review.").font(.callout).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
        }.padding(16) }
            .overlay { if over { RoundedRectangle(cornerRadius: 14).fill(Color.accentColor.opacity(0.1)).strokeBorder(Color.accentColor, lineWidth: 2).padding(6).allowsHitTesting(false) } }
            .overlay { Catcher(over: $over) { model.attach(book, chapter, $0, $1); focused = true } }
    }
    private var attached: AnyView? {
        chapter.attached.isEmpty ? nil : AnyView(Attached(files: chapter.attached, folder: model.state?.files ?? "") { model.does("detach", book.id, chapter.key, $0.file) }.disabled(writing))
    }
    /// They stay until they've become notes, so nothing is lost if that doesn't work.
    private func send() {
        guard ready else { return }
        writing = true
        Task {
            if let d = await model.call("createSuggested", book.id, chapter.key, text), let notes = try? JSONDecoder().decode([String].self, from: d) { model.suggestions[id] = nil; model.arrived = notes.first }
            writing = false
        }
    }
}

struct NoteCard: View {
    var book: Book, chapter: Chapter, note: Note
    @Binding var editing: String?
    @Environment(AppModel.self) private var model
    @State private var fields: [String: String] = [:]
    @State private var passage = false
    private var folder: String { model.state?.files ?? "" }
    /// The picture that [picture] stands for while you edit.
    private var picture: String? { note.fields.values.flatMap(FieldText.pictures).first ?? note.attached.flatMap { $0.picture ? $0.file : nil } }
    @State private var deleting = false
    @State private var sending = false
    /// Whether a note that becomes another type keeps its review history.
    @State private var keep = false
    @AppStorage("noteFeedbackScope") private var scope = "all"
    @FocusState private var focused: Bool
    /// Your words about this note while you write them, or after they didn't get through. Nil when there's nothing to say.
    private var typed: String? { model.feedback[note.id] ?? note.said }
    private var draft: Bool { note.anki == nil }
    private var type: AppState.AnkiInfo.CardType? { model.type(note.type) }
    private var order: [String] { type?.fields ?? note.fields.keys.sorted() }

    private var here: Bool { model.onCards && model.card == note.id }
    private var idle: Bool { !note.busy && chapter.busy.isEmpty }
    // What can be done with it now.
    private var canComment: Bool { idle && !note.out && editing != note.id }
    private var canEdit: Bool { draft ? idle && !note.out && editing == nil : !noAnki }
    private var canSkip: Bool { draft && idle && editing != note.id }
    private var canDelete: Bool { draft ? canSkip : idle && !noAnki && !sending }
    private var canAdd: Bool { draft && idle && !note.out && !noAnki && editing != note.id }
    private func press(_ act: CardKey.Act) {
        switch act {
        case .edit: if canEdit { edit() }
        case .comment: if canComment { if typed == nil { talk() } else { focused = true } }      // what you've started to write stays
        case .passage: showSource()
        case .skip: if canSkip { skip() }
        case .add: if canAdd { add() }
        case .delete: if canDelete { deleting = true }
        case .close: passage = false
        }
    }
    private func edit() { if draft { fields = [:]; editing = note.id } else { Task { await model.editInAnki(book, chapter, note) } } }
    private func talk() { if typed == nil { model.feedback[note.id] = ""; focused = true } else { cancel() } }
    private func skip() { model.does("leaveOut", book.id, chapter.key, note.id, !note.out) }
    /// The passage it comes from, or what you attached.
    private func showSource() {
        if note.found || note.attached?.picture == true { passage.toggle() } else if let a = note.attached { NSWorkspace.shared.open(URL(filePath: "\(folder)/\(a.file)")) }
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            top
            if editing == note.id { editor } else { reading(note.fields, type); if draft, book.story || chapter.about { truth.font(.callout).foregroundStyle(.secondary) } }
            if let u = note.update { version(u) }
            if note.busy { Working(text: "“\(note.said ?? "")”") } else if typed != nil { comment }
            if !note.busy, let l = note.learned { Lesson(learned: l) }
            if let p = note.problem { Label(p, systemImage: "exclamationmark.triangle").font(.callout).foregroundStyle(.orange) }
            if let d = note.moved { Label("In \(d)", systemImage: "tray").labelStyle(.tight).font(.callout).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true).help("You moved this note in Anki") }
        }
        .padding(14).frame(maxWidth: .infinity, alignment: .leading)
        .background(here ? Color.accentColor.opacity(0.07) : .clear, in: RoundedRectangle(cornerRadius: 10))
        .background(Color(nsColor: .controlBackgroundColor), in: RoundedRectangle(cornerRadius: 10))
        .opacity(note.out ? 0.45 : 1)
        .overlay { RoundedRectangle(cornerRadius: 10).strokeBorder(here ? AnyShapeStyle(Color.accentColor) : AnyShapeStyle(.separator), lineWidth: here ? 2 : 1).opacity(note.out && !here ? 0.45 : 1) }
        .contentShape(Rectangle()).onTapGesture { if editing != note.id, typed == nil { model.focus(note) } }
        .onChange(of: model.cardKey) { _, k in if let k, k.note == note.id { press(k.act) } }
        .onChange(of: here) { _, now in if !now { passage = false } }
        .onChange(of: editing) { old, now in if old == note.id, now == nil { model.focus(note) } }
        .onChange(of: note.update) { _, new in keep = false; if new != nil { model.arrived = note.id } }      // so its button is in view
        .onChange(of: model.commenting, initial: true) { _, id in if id == note.id { model.commenting = nil; focused = true } }
        .confirmationDialog(draft ? "Delete this note?" : "Delete this note here and in Anki?", isPresented: $deleting) {
            Button("Delete", role: .destructive) { model.feedback[note.id] = nil; model.does(draft ? "deleteDraft" : "deleteInAnki", book.id, chapter.key, note.id) }
        } message: { Text(draft ? "You can’t undo this. The AI won’t write it again." : "Its review history goes with it. To get it back, choose Edit > Undo in Anki right afterwards. The AI won’t write it again.") }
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
            Spacer()
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 12) { actions.labelStyle(.tight); addOne("Add to Anki") }
                HStack(spacing: 12) { actions.labelStyle(.iconOnly); addOne("Add to Anki") }
                HStack(spacing: 8) { actions.labelStyle(.iconOnly); addOne("Add") }
            }
        }.buttonStyle(.borderless).font(.callout).foregroundStyle(.secondary)
    }
    /// Whether something a story presents as a fact is one. Notes about the story itself don't need to say so, and about the book only a doubtful date does.
    @ViewBuilder private var truth: some View {
        switch note.truth {
        case "confirmed" where !chapter.about: Label("Confirmed fact", systemImage: "checkmark.seal").labelStyle(.tight).fixedSize().help("The AI knows this to be true outside the book too. It goes by what it has learned, and doesn’t look it up.")
        case "unsure": Label("Not confirmed", systemImage: "questionmark.diamond").labelStyle(.tight).foregroundStyle(.orange).fixedSize().help("The AI isn’t sure this is true. Check it before you learn it.")
        default: EmptyView()
        }
    }
    /// Always with its name, so it isn't missed.
    @ViewBuilder private func addOne(_ name: String) -> some View {
        if draft, editing != note.id { Button(action: add) { Label(name, systemImage: "plus.circle").labelStyle(.tight).fixedSize() }.foregroundStyle(Color.accentColor).help("Add only this note to Anki (A)").disabled(!canAdd) }
    }
    /// With their names where there's room.
    private var actions: some View {
        HStack(spacing: 10) {
            if note.found {
                Button(action: showSource) { Label("Passage", systemImage: "text.quote") }.help("Show the passage it comes from (Space or P)")
                    .popover(isPresented: $passage) { Text(note.quote).font(.system(.body, design: .serif)).textSelection(.enabled).padding(16).frame(width: 340).fixedSize(horizontal: false, vertical: true) }
            } else if let a = note.attached {
                if a.picture {
                    Button(action: showSource) { Label("Picture", systemImage: "photo") }.help("Show the picture it comes from (Space or P)")
                        .popover(isPresented: $passage) { if let i = NSImage(contentsOfFile: "\(folder)/\(a.file)") { Image(nsImage: i).resizable().scaledToFit().frame(maxWidth: 480, maxHeight: 480).padding(12) } }
                } else { Button(action: showSource) { Label("PDF", systemImage: "doc.richtext") }.help("Open \(a.name), which it comes from (Space or P)") }
            } else if !chapter.about { Label("Check this one", systemImage: "questionmark.circle").labelStyle(.tight).foregroundStyle(.orange).help(note.quote.isEmpty ? "The chapter doesn’t say this. The AI wrote it from what it knows." : "The AI’s supporting quote isn’t in the chapter word for word.") }
            if !note.out, editing != note.id {
                Button(action: talk) { Label("Comment", systemImage: "text.bubble") }.help("Tell the AI what’s wrong with this note (Return or C)").disabled(!canComment)
            }
            if !draft {
                Button(action: edit) { Label("Edit in Anki", systemImage: "pencil") }.help("Open this note in Anki, to change it there. Changes show here when you come back. (E)").disabled(!canEdit)
                Button { deleting = true } label: { Label("Delete", systemImage: "trash") }.help("Delete this note here and in Anki (Delete)").disabled(!canDelete)
            }
            if draft, editing != note.id {
                Button(action: edit) { Label("Edit", systemImage: "pencil") }.help("Change the words yourself (E)").disabled(!canEdit)
                Button(action: skip) { note.out ? Label("Put Back", systemImage: "arrow.uturn.backward") : Label("Skip", systemImage: "minus.circle") }.help(note.out ? "Put it back (S)" : "Don’t add this note to Anki. You can put it back until you add the others. (S)").disabled(!canSkip)
                Button { deleting = true } label: { Label("Delete", systemImage: "trash") }.help("Delete this note (Delete)").disabled(!canDelete)
            }
        }.fixedSize()
    }
    /// What the AI made of your comment on a note that's in Anki, for you to send there.
    private func version(_ u: Note.Update) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(u.type.map { "New version, as \($0)" } ?? "New version").font(.callout.weight(.medium)).foregroundStyle(.secondary)
            reading(u.type == nil ? note.fields.merging(u.fields) { $1 } : u.fields, model.type(u.type ?? note.type))
            ForEach(u.split) { n in
                Text("New note").font(.callout.weight(.medium)).foregroundStyle(.secondary).padding(.top, 6)
                reading(n.fields, model.type(n.type))
            }
            if let t = u.type {
                Toggle("Keep its review history", isOn: $keep).toggleStyle(.checkbox)
                if keep { warning("Anki will need a full sync, which replaces what’s on your other devices. Sync them and this Mac before you update, or you lose reviews they haven’t synced. Afterwards, sync this Mac and choose Upload to AnkiWeb.") }
                else { Text("Anki gets this as a new \(t) note in place of the old one, so its reviews start over.").font(.callout).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true) }
            }
            // The add-on in Anki removes the card you came from. Any others are for you to remove.
            let mine = model.fromAnki.flatMap { c in c.note == note.anki && c.card.map(u.loses.contains) == true ? c.card : nil }, others = u.loses.filter { $0 != mine }.count
            if mine != nil { warning("This removes the card you were reviewing, with its review history.") }
            if others > 0 { warning("\(others == 1 ? "One of this note’s cards" : "\(others) of this note’s cards") will have no question. To remove \(others == 1 ? "it" : "them") afterwards, choose Tools > Empty Cards in Anki.") }
            ViewThatFits(in: .horizontal) { HStack(spacing: 8) { choices(u) }; VStack(alignment: .trailing, spacing: 8) { choices(u) } }
                .frame(maxWidth: .infinity, alignment: .trailing).disabled(note.busy || !chapter.busy.isEmpty)
        }.padding(12).background(Color.accentColor.opacity(0.08), in: RoundedRectangle(cornerRadius: 8))
    }
    @ViewBuilder private func choices(_ u: Note.Update) -> some View {
        Button("Discard") { model.does("discard", book.id, chapter.key, note.id) }
        Button(u.split.isEmpty ? "Update in Anki" : "Update and Add \(u.split.count) \(u.split.count == 1 ? "Note" : "Notes")") { Task { sending = true; await model.update(book, chapter, note, keep: keep); sending = false } }
            .buttonStyle(.borderedProminent).disabled(sending || noAnki)
    }
    private func warning(_ s: String) -> some View { Label(s, systemImage: "exclamationmark.triangle").font(.callout).foregroundStyle(.orange).fixedSize(horizontal: false, vertical: true) }
    private func reading(_ fields: [String: String], _ type: AppState.AnkiInfo.CardType?) -> some View {
        let order = type?.fields ?? fields.keys.sorted(), shown = order.filter { !(fields[$0] ?? "").isEmpty }
        return VStack(alignment: .leading, spacing: 8) {
            ForEach(Array(shown.enumerated()), id: \.element) { i, f in
                // The answer looks like the question. What's extra is quieter.
                let main = i == 0 || type?.cloze != true && f == order.dropFirst().first
                if i == 1, main { Divider() }
                let text = fields[f] ?? ""
                if FieldText.hasCover(text) { Cover(path: book.cover, height: 190).accessibilityHidden(false).accessibilityLabel("The book’s cover") }
                ForEach(FieldText.pictures(text), id: \.self) { f in
                    if let p = NSImage(contentsOfFile: "\(folder)/\(f)") { Image(nsImage: p).resizable().scaledToFit().frame(maxWidth: min(p.size.width, 480), maxHeight: 260, alignment: .leading).clipShape(RoundedRectangle(cornerRadius: 6)).accessibilityLabel(note.attached?.name ?? "Picture") }
                }
                if !FieldText.shown(text).characters.isEmpty { Text(FieldText.shown(text)).font(main ? .system(.title3, design: .serif) : .callout).foregroundStyle(main ? .primary : .secondary)
                    .strikethrough(note.out && i == 0).fixedSize(horizontal: false, vertical: true).textSelection(.enabled).help(f) }
            }
        }
    }
    private var comment: some View {
        Composer(prompt: "What’s wrong with this note? For example: the answer is a list, and it should be brief", label: "What’s wrong with this note?", action: "Send", text: Binding(get: { typed ?? "" }, set: { model.feedback[note.id] = $0 }), lines: 1...8, ready: ready, focus: $focused, send: send) {
            // In a narrow window there's no room for Cancel. The Comment button closes it too.
            ViewThatFits(in: .horizontal) {
                HStack { ScopePicker(scope: $scope); Spacer(minLength: 0); Button("Cancel", action: cancel).buttonStyle(.borderless) }
                ScopePicker(scope: $scope)
            }
        }.onKeyPress(.escape) { cancel(); return .handled }
    }
    private var ready: Bool { chapter.busy.isEmpty && model.state?.ready == true && typed?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty == false }
    private func send() {
        guard ready, let said = typed else { return }
        model.does("correct", book.id, chapter.key, note.id, said, scope)
        model.feedback[note.id] = nil; model.focus(note)
    }
    private func cancel() {
        if note.said != nil { model.does("correct", book.id, chapter.key, note.id, "", "once") }
        model.feedback[note.id] = nil; model.focus(note)
    }
    private var editor: some View {
        VStack(alignment: .leading, spacing: 10) {
            FormatButtons()
            ForEach(Array(order.enumerated()), id: \.element) { i, f in FieldBox(label: f, html: FieldText.forEditing(note.fields[f] ?? ""), first: i == 0) { fields[f] = $0 } }
            ViewThatFits(in: .horizontal) { HStack(spacing: 8) { finish }; VStack(alignment: .trailing, spacing: 8) { finish } }.frame(maxWidth: .infinity, alignment: .trailing)
        }
    }
    @ViewBuilder private var finish: some View {
        Button("Cancel") { editing = nil }.keyboardShortcut(.cancelAction)
        Button("Save and Add to Anki") { Task { if await save() { add() } } }.disabled(noAnki)
        Button("Save") { Task { await save() } }.buttonStyle(.borderedProminent).keyboardShortcut(.return, modifiers: .command).help("Save (⌘Return)")
    }
    /// What you didn't touch stays exactly as it was.
    private func save() async -> Bool {
        let new = note.fields.merging(fields.mapValues { FieldText.fromEditing($0, picture: picture) }) { $1 }
        guard await model.call("edit", book.id, chapter.key, note.id, new) != nil else { return false }
        editing = nil; return true
    }
    /// Sends this one to Anki. The other drafts wait.
    private func add() { model.does("import", book.id, chapter.key, note.id) }
    private var noAnki: Bool { model.state?.anki.profile.isEmpty != false }
}
