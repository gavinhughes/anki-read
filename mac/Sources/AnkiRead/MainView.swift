import SwiftUI

struct MainView: View {
    @Environment(AppModel.self) private var model
    var body: some View {
        @Bindable var model = model
        Group {
            if let why = model.stopped {
                ContentUnavailableView { Label("Something went wrong", systemImage: "exclamationmark.triangle") } description: { Text(why) } actions: { Button("Start Again") { Task { await model.launch() } } }
            } else if let state = model.state {
                NavigationSplitView {
                    BookList(books: state.books).navigationSplitViewColumnWidth(min: 190, ideal: 230)
                } content: {
                    Group { if let b = model.book { ChapterList(book: b) } else { Color.clear } }.navigationSplitViewColumnWidth(min: 240, ideal: 290)
                } detail: {
                    if let b = model.book, let c = model.chapter { ChapterPage(book: b, chapter: c).id(b.id + c.key) }
                    else if state.books.isEmpty { Welcome() }
                    else { ContentUnavailableView("Choose a chapter", systemImage: "text.book.closed", description: Text("Pick one you’ve read, and make notes from it.")) }
                }
            } else { ProgressView() }
        }
        .sheet(isPresented: $model.adding) { AddBook() }
        .alert("Anki Read", isPresented: Binding(get: { model.notice != nil }, set: { if !$0 { model.notice = nil } })) { Button("OK") {} } message: { Text(model.notice ?? "") }
    }
}

private struct Welcome: View {
    @Environment(AppModel.self) private var model
    var body: some View {
        ContentUnavailableView {
            Label("Remember what you read", systemImage: "books.vertical")
        } description: {
            Text("Add a book from your reading app, then make Anki notes from each chapter as you finish it.")
        } actions: {
            Button("Add Book…") { model.adding = true }.buttonStyle(.borderedProminent)
            if model.state?.ready == false { SettingsLink { Text("Choose Your AI…") } }
        }
    }
}

private struct BookList: View {
    var books: [Book]
    @Environment(AppModel.self) private var model
    @State private var removing: Book?
    var body: some View {
        @Bindable var model = model
        List(selection: $model.bookID) {
            ForEach(books) { b in
                HStack(spacing: 10) {
                    Cover(path: b.cover, height: 42)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(b.title).lineLimit(2)
                        if b.inAnki > 0 { Text("\(b.inAnki) in Anki").font(.caption).foregroundStyle(.secondary) }
                    }
                }.padding(.vertical, 3).tag(b.id)
                    .contextMenu { Button("Remove Book…") { removing = b } }
            }
        }
        .toolbar { ToolbarItem { Button { model.adding = true } label: { Label("Add Book", systemImage: "plus") }.help("Add a book (⌘N)") } }
        .confirmationDialog("Remove “\(removing?.title ?? "")” from Anki Read?", isPresented: Binding(get: { removing != nil }, set: { if !$0 { removing = nil } }), presenting: removing) { b in
            Button("Remove", role: .destructive) { model.does("removeBook", b.id) }
        } message: { _ in Text("Its drafts and rules are deleted. Notes already in Anki stay there, and the book stays in your reading app.") }
    }
}

struct Cover: View {
    var path: String, height: CGFloat
    var body: some View {
        Group {
            if let i = path.isEmpty ? nil : NSImage(contentsOfFile: path) { Image(nsImage: i).resizable().scaledToFill() }
            else { ZStack { Color.secondary.opacity(0.15); Image(systemName: "book.closed").foregroundStyle(.secondary) } }
        }.frame(width: height * 0.68, height: height).clipShape(RoundedRectangle(cornerRadius: 3)).accessibilityHidden(true)
    }
}

private struct ChapterList: View {
    var book: Book
    @Environment(AppModel.self) private var model
    @State private var rules = false
    var body: some View {
        @Bindable var model = model
        List(selection: $model.chapterKey) {
            ForEach(book.chapters) { c in
                VStack(alignment: .leading, spacing: 3) {
                    Text(c.title).foregroundStyle(c.minor ? .secondary : .primary).lineLimit(2)
                    HStack(spacing: 8) {
                        if !c.busy.isEmpty { ProgressView().controlSize(.mini) }
                        if !c.inAnki.isEmpty { Label("\(c.inAnki.count) in Anki", systemImage: "checkmark.circle.fill").labelStyle(.tight).foregroundStyle(.green) }
                        if !c.drafts.isEmpty { Label("\(c.drafts.count) to review", systemImage: "pencil.circle").labelStyle(.tight) }
                        HighlightCounts(counts: c.highlights)
                    }.font(.caption).foregroundStyle(.secondary)
                }.padding(.leading, CGFloat(c.depth) * 14).padding(.vertical, 2).tag(c.key)
            }
        }
        .navigationTitle(book.title)
        .toolbar { ToolbarItem { Button { rules.toggle() } label: { Label("Rules for This Book", systemImage: "list.bullet.clipboard") }.help("Rules for this book")
            .popover(isPresented: $rules, arrowEdge: .bottom) {
                VStack(alignment: .leading, spacing: 10) {
                    Text("Rules for this book").font(.headline)
                    RuleList(rules: book.rules) { model.does("saveRules", book.id, $0) }
                }.padding(16).frame(width: 360)
            } } }
        .safeAreaInset(edge: .bottom) {
            if book.waiting > 0 {
                Label("\(book.waiting == 1 ? "1 passage" : "\(book.waiting) passages") will show in color the next time you open this book in \(book.app). If it’s open now, close the book first.", systemImage: "paintbrush")
                    .font(.caption).foregroundStyle(.secondary).frame(maxWidth: .infinity, alignment: .leading).padding(12).background(.bar)
            }
        }
    }
}

struct HighlightCounts: View {
    var counts: [Chapter.Count]
    @Environment(AppModel.self) private var model
    var body: some View {
        HStack(spacing: 6) {
            ForEach(counts, id: \.color) { n in
                HStack(spacing: 3) { Dot(color: n.color); Text("\(n.count)").monospacedDigit() }
                    .accessibilityElement().accessibilityLabel("\(n.count) \(model.color(n.color)?.name ?? "") highlights")
            }
        }
    }
}

struct Dot: View {
    var color: String
    @Environment(AppModel.self) private var model
    var body: some View { Circle().fill(Color(hex: model.color(color)?.hex ?? color)).frame(width: 8, height: 8) }
}

struct TightLabel: LabelStyle {
    func makeBody(configuration c: Configuration) -> some View { HStack(spacing: 3) { c.icon; c.title } }
}
extension LabelStyle where Self == TightLabel { static var tight: TightLabel { TightLabel() } }

private struct AddBook: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var offers: [Offer]?
    @State private var search = ""
    @State private var chosen: String?
    @State private var reading = false
    private var shown: [Offer] { (offers ?? []).filter { search.isEmpty || "\($0.title) \($0.author)".localizedCaseInsensitiveContains(search) } }
    private var pick: Offer? { shown.first { $0.id == chosen && $0.problem.isEmpty } }
    var body: some View {
        VStack(spacing: 0) {
            HStack { Text("Add a book").font(.headline); Spacer(); TextField("Search", text: $search).textFieldStyle(.roundedBorder).frame(width: 200) }.padding(16)
            Divider()
            if offers == nil { ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity) }
            else {
                List(shown, selection: $chosen) { o in
                    HStack(spacing: 10) {
                        Cover(path: o.cover, height: 38)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(o.title).lineLimit(1)
                            Text(o.problem.isEmpty ? o.author : o.problem).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                        }
                        Spacer()
                        if o.progress > 0 { Text(o.progress, format: .percent.precision(.fractionLength(0))).font(.caption).foregroundStyle(.secondary) }
                        Text(o.app).font(.caption).foregroundStyle(.secondary)
                    }.opacity(o.problem.isEmpty ? 1 : 0.5).padding(.vertical, 2).contentShape(Rectangle())
                }
                .contextMenu(forSelectionType: String.self) { _ in } primaryAction: { _ in add() }
            }
            Divider()
            HStack {
                if reading { ProgressView().controlSize(.small); Text("Reading the book…").foregroundStyle(.secondary) }
                Spacer()
                Button("Cancel") { dismiss() }.keyboardShortcut(.cancelAction)
                Button("Add", action: add).keyboardShortcut(.defaultAction).disabled(pick == nil || reading)
            }.padding(16)
        }.frame(width: 560, height: 480).task { offers = await model.library() }
    }
    private func add() {
        guard let pick, !reading else { return }
        reading = true
        Task { if await model.add(pick) { dismiss() }; reading = false }
    }
}
