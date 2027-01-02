import SwiftUI

struct MainView: View {
    @Environment(AppModel.self) private var model
    @AppStorage("suggesting") private var suggesting = true
    /// The list of chapters is as wide as you left it.
    @AppStorage("listWidth") private var listWidth = 290.0
    var body: some View {
        @Bindable var model = model
        Group {
            if let why = model.stopped {
                ContentUnavailableView { Label("Something went wrong", systemImage: "exclamationmark.triangle") } description: { Text(why) } actions: { Button("Start Again") { Task { await model.launch() } } }
            } else if let state = model.state {
                NavigationSplitView(columnVisibility: $model.columns) {
                    BookList(books: state.books).navigationSplitViewColumnWidth(min: 190, ideal: 230)
                } detail: {
                    // Both are under one title bar, and the line between them starts below it.
                    Group {
                        if let b = model.book {
                            VStack(spacing: 0) {
                                Divider()
                                GeometryReader { space in
                                    HStack(spacing: 0) {
                                        ChapterList(book: b).frame(width: max(Edge.least, min(listWidth, space.size.width - Edge.page - 1)))
                                        Edge(width: $listWidth)
                                        Group { if model.searching { SearchPage(book: b).id(b.id) } else if let c = model.chapter { ChapterPage(book: b, chapter: c).id(b.id + c.key) } else if model.chapterKey == AppModel.wholeBook { WholeBookPage(book: b).id(b.id) } else { BookSettings(book: b).id(b.id) } }.frame(maxWidth: .infinity, maxHeight: .infinity)
                                    }
                                }.frame(minWidth: Edge.least + Edge.page + 1)
                            }
                        } else { Welcome() }
                    }.navigationTitle(model.book?.title ?? "Anki Read")
                }
                .inspector(isPresented: Binding(get: { suggesting && model.chapter?.about == false }, set: { if model.chapter?.about == false { suggesting = $0 } })) {
                    Group { if let b = model.book, let c = model.chapter { SuggestionsPane(book: b, chapter: c).id(b.id + c.key) } }
                        .inspectorColumnWidth(min: 220, ideal: 260, max: 400)
                        .toolbar { if model.chapter?.about == false { Spacer(); Button { suggesting.toggle() } label: { Label(suggesting ? "Hide Suggestions" : "Show Suggestions", systemImage: "sidebar.right") }.help(suggesting ? "Hide suggestions (⌃⌘I)" : "Suggest notes for this chapter (⌃⌘I)") } }
                }
            } else { ProgressView() }
        }
        .sheet(isPresented: $model.adding) { AddBook() }
        .confirmationDialog("Remove “\(model.removing?.title ?? "")” from Anki Read?", isPresented: Binding(get: { model.removing != nil }, set: { if !$0 { model.removing = nil } }), presenting: model.removing) { b in
            Button("Remove", role: .destructive) { model.does("removeBook", b.id) }
        } message: { _ in Text("Its drafts, its custom prompt and what the AI learned from your comments for this book are deleted. Notes already in Anki stay there, and the book stays in your reading app.") }
        .alert("Anki Read \(model.newer ?? "") is available", isPresented: Binding(get: { model.newer != nil }, set: { if !$0 { model.newer = nil } }), presenting: model.newer) { v in
            Button("Open Download Page") { NSWorkspace.shared.open(Update.page) }
            Button("Later", role: .cancel) { model.later(v) }
        } message: { _ in Text("You have \(Update.mine). Download the new one, quit Anki Read, and drag it to Applications in place of this one. Your books and notes stay.\n\nYou can also do this later: choose Anki Read > Check for Updates.") }
        .alert("Update the Anki add-on?", isPresented: $model.offeringAddon) {
            Button("Update in Anki…") { Task { await model.installAddon() } }
            Button("Later", role: .cancel) { model.addonLater() }
        } message: { Text("This version of Anki Read comes with a newer one. Anki asks before it installs it. Then restart Anki.\n\nYou can also do this later, in Settings > Cards.") }
        .alert("Anki Read", isPresented: Binding(get: { model.notice != nil }, set: { if !$0 { model.notice = nil } })) { Button("OK") {} } message: { Text(model.notice ?? "") }
    }
}

/// The line to the right of the chapters, which can be dragged.
private struct Edge: View {
    @Binding var width: Double
    /// How narrow the chapters and the page beside them can get.
    static let least = 240.0, page = 330.0
    @State private var before: Double?
    var body: some View {
        Divider().overlay {
            Color.clear.frame(width: 9).contentShape(Rectangle())
                .onHover { if $0 { NSCursor.resizeLeftRight.push() } else { NSCursor.pop() } }
                .gesture(DragGesture(minimumDistance: 1, coordinateSpace: .global).onChanged { d in
                    if before == nil { before = width }
                    width = min(420, max(Self.least, (before ?? width) + d.translation.width))
                }.onEnded { _ in before = nil })
        }.zIndex(1)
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
                    .contextMenu { Button("Remove Book…") { model.removing = b } }
            }
        }
        .pane(.books) { model.bookID = books.map(\.id).next($0, from: model.bookID) }
        .animation(.default, value: books.map(\.id))
        .toolbar { ToolbarItem { Button { model.adding = true } label: { Label("Add Book", systemImage: "plus") }.help("Add a book (⌘N)") } }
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
    var body: some View {
        VStack(spacing: 0) {
            if book.hasNotes { SearchField().padding(.horizontal, 12).padding(.top, 12).padding(.bottom, 4) }
            list
        }
    }
    private var list: some View {
        ScrollViewReader { page in List(selection: Binding(get: { model.searching ? nil : model.chapterKey }, set: { if $0 != nil || !model.searching { model.chapterKey = $0 } })) {
            Section {
                Label("Book Settings", systemImage: "gearshape").padding(.vertical, 2).tag(AppModel.bookSettings)
                Label("Whole Book", systemImage: "book").padding(.vertical, 2).tag(AppModel.wholeBook)
            }
            Section { ForEach(book.chapters.filter { !$0.hidden }) { c in
                ChapterRow(chapter: c).contextMenu { if !c.about, c.notes.isEmpty { Button("Exclude This Section") { model.does("saveBook", book.id, ["exclude": c.key]) } } }
            } }
        }.pane(.chapters) { by in
            model.chapterKey = ([AppModel.bookSettings, AppModel.wholeBook] + book.chapters.filter { !$0.hidden }.map(\.key)).next(by, from: model.chapterKey)
            page.scrollTo(model.chapterKey)
        }.onAppear { page.scrollTo(model.chapterKey) } }
        .safeAreaInset(edge: .bottom) {
            VStack(alignment: .leading, spacing: 12) {
                let added = book.chapters.filter { $0.added > 0 }, n = added.reduce(0) { $0 + $1.added }
                if let first = added.first {
                    Notice(symbol: "highlighter", text: n == 1 ? "1 new highlight to make a note of." : "\(n) new highlights to make notes of.") {
                        Button(n == 1 ? "Make 1 Note" : "Make \(n) Notes") { model.chapterKey = first.key; model.does("createAdded", book.id) }
                            .disabled(model.state?.ready != true || added.contains(where: \.working))
                            .help("Writes notes from only these highlights, for you to review")
                    }
                }
                if book.waiting > 0 {
                    Notice(symbol: "paintbrush", text: "\(book.waiting == 1 ? "1 passage changes" : "\(book.waiting) passages change") color when you close this book in \(book.app) and open it again.") {
                        if !book.link.isEmpty {
                            Button("Reopen Book") { Task { await model.reopen(book) } }.disabled(model.reopening)
                                .help("Quits \(book.app) and opens this book again at the page you were on")
                        }
                    }
                }
            }.font(.caption).frame(maxWidth: .infinity, alignment: .leading).padding(notices ? 12 : 0).background(.bar)
        }
    }
    private var notices: Bool { book.waiting > 0 || book.chapters.contains { $0.added > 0 } }
}

private struct Notice<Action: View>: View {
    var symbol: String, text: String
    @ViewBuilder var action: () -> Action
    var body: some View {
        Label { VStack(alignment: .leading, spacing: 8) { Text(text).foregroundStyle(.secondary); action() } } icon: { Image(systemName: symbol).foregroundStyle(.secondary) }
    }
}

private struct ChapterRow: View {
    var chapter: Chapter
    private var c: Chapter { chapter }
    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(c.title).lineLimit(2)
            HStack(spacing: 8) {
                if !c.busy.isEmpty { ProgressView().controlSize(.mini) }
                if !c.inAnki.isEmpty { Text("\(c.inAnki.count) in Anki") }
                if !c.drafts.isEmpty { Text("\(c.drafts.count) to review") }
                HighlightCounts(counts: c.highlights)
            }.font(.caption).foregroundStyle(.secondary)
        }.padding(.leading, CGFloat(c.depth) * 14).padding(.vertical, 2).tag(c.key)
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
