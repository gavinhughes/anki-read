import SwiftUI

/// Notes for a whole book at once. The AI plans it first: what's worth remembering in each chapter, next to the rest of the book. You change that, and only then are the notes written.
struct WholeBookPage: View {
    var book: Book
    @Environment(AppModel.self) private var model
    private var plan: Plan { book.plan }
    private var rows: [(Chapter, Plan.Row)] { plan.chapters.compactMap { r in book.chapters.first { $0.key == r.key }.map { ($0, r) } } }
    private var drafts: Int { book.chapters.reduce(0) { $0 + $1.toSend.count } }
    private var working: Bool { plan.busy || book.chapters.contains(where: \.working) }
    private var ready: Bool { model.state?.ready == true && !working }
    private var about: Chapter? { book.chapters.first(where: \.about) }
    /// There's a plan, or none is needed: only notes about the book itself are ticked.
    private var planned: Bool { !plan.unrated && (plan.chapters.contains { $0.read } || plan.unread == 0 && plan.count > 0) }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                VStack(alignment: .leading, spacing: 6) {
                    Text("Whole Book").font(.title2.weight(.semibold))
                    Text("The AI reads the chapters you choose and plans what’s worth remembering from the book. You can change the plan before it writes any notes.").font(.callout).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
                }
                if model.state?.ready == false { Banner(symbol: "sparkles", text: "Choose the AI that writes your notes.") { SettingsLink { Text("Settings…") } } }
                VStack(alignment: .leading, spacing: 10) {
                    Text("What do you want from this book?").font(.headline)
                    PromptEditor(prompt: "Optional. For example: I read it years ago and want the big arguments, not the dates", about: "This is the custom prompt in Book Settings, so it goes for every note in this book.", saved: book.rules.joined(separator: "\n"), lines: 2...8) { model.does("saveRules", book.id, $0.components(separatedBy: "\n")) }.disabled(plan.busy)
                }
                VStack(alignment: .leading, spacing: 10) {
                    Text("Coverage").font(.headline)
                    CoverageSlider(amount: book.amount) { model.does("saveBook", book.id, ["amount": $0]) }.disabled(working)
                }
                chapters
            }.padding(24).frame(maxWidth: 780, alignment: .leading).frame(maxWidth: .infinity)
        }
        .safeAreaInset(edge: .bottom, spacing: 0) { if plan.busy || !planned || plan.unread > 0 || plan.count > 0 || plan.old || drafts > 0 { actions.frame(maxWidth: 732).padding(.horizontal, 24).padding(.vertical, 12).frame(maxWidth: .infinity).background(.bar) } }
    }

    private var chapters: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline) {
                Text("Chapters").font(.headline)
                Text(summary).foregroundStyle(.secondary)
                Spacer()
                let all = plan.chapters.allSatisfy { $0.on || $0.read && $0.ideas.isEmpty } && plan.about.allSatisfy(\.on) && (plan.across.on || plan.across.ideas.isEmpty)
                Button(all ? "Deselect All" : "Select All") { model.does("pick", book.id, NSNull(), !all) }.buttonStyle(.link).disabled(working)
            }
            VStack(spacing: 0) {
                if let about { AboutRow(book: book, chapter: about, parts: plan.about, locked: working) }
                if let about, !plan.unrated, !plan.across.ideas.isEmpty { Divider().padding(.leading, 38); PlanRow(book: book, chapter: about, row: plan.across, rated: true, locked: working, across: true) }
                ForEach(rows, id: \.0.key) { c, r in
                    Divider().padding(.leading, 38)
                    PlanRow(book: book, chapter: c, row: r, rated: !plan.unrated, locked: working)
                }
            }.background(.quaternary.opacity(0.3), in: RoundedRectangle(cornerRadius: 10))
        }
    }
    private var summary: String {
        if planned, plan.unread == 0 { return plan.count == 0 ? "" : plan.count == 1 ? "1 note" : "\(plan.count) notes" }
        let unread = rows.filter { $0.1.on && !$0.1.read }, words = unread.reduce(0) { $0 + $1.0.words }
        return unread.isEmpty ? "" : "\(words.formatted()) words to read"
    }

    /// What can be done next. The furthest along is the main one.
    private var actions: some View {
        HStack(spacing: 12) {
            if plan.busy {
                if plan.of > 1 { ProgressView(value: Double(plan.at), total: Double(plan.of)).frame(width: 120) } else { ProgressView().controlSize(.small) }
                Text(plan.stopping ? "Finishing what’s started…" : plan.of > 1 ? "\(plan.doing), \(plan.at) of \(plan.of) chapters done…" : "\(plan.doing)…").foregroundStyle(.secondary).monospacedDigit()
                Spacer()
                if plan.of > 1 { Button("Stop") { model.does("stop", book.id) }.controlSize(.large).disabled(plan.stopping).help("Finishes the chapters it’s on. You can go on from there later.") }
            } else {
                Spacer()
                let make = planned && plan.count > 0, again = plan.old && !plan.unrated
                if again { action("Plan Again", main: false) { model.does("plan", book.id, true) }.help("You’ve changed what you want from this book, or Anki Read plans better than when this was made. This reads the chapters again and replaces the plan.") }
                if plan.unrated || plan.unread > 0 || !planned {
                    action(plan.unrated ? "Continue Planning" : plan.unread == 0 ? "Plan Chapters" : planned ? "Plan \(plan.unread) More" : plan.unread == 1 ? "Plan 1 Chapter" : "Plan \(plan.unread) Chapters", main: !make && drafts == 0) { model.does("plan", book.id) }.disabled(!plan.unrated && plan.unread == 0)
                        .help("The AI reads each chapter now, and again when it writes its notes")
                }
                if make { action(plan.count == 1 ? "Make 1 Note" : "Make \(plan.count) Notes", main: drafts == 0) { model.does("createPlanned", book.id) }.help("Writes the notes in the plan, for you to review") }
                if drafts > 0 { action(drafts == 1 ? "Add 1 Note to Anki" : "Add \(drafts) Notes to Anki", main: true) { model.does("importBook", book.id) }.help("Adds every draft in this book that you haven’t skipped") }
            }
        }.frame(minHeight: 30)
    }
    @ViewBuilder private func action(_ title: String, main: Bool, _ does: @escaping () -> Void) -> some View {
        let b = Button(title, action: does).controlSize(.large).fixedSize().disabled(!ready)
        if main { b.buttonStyle(.borderedProminent) } else { b }
    }
}

/// Notes about the book itself. The AI has nothing to plan for them.
private struct AboutRow: View {
    var book: Book, chapter: Chapter, parts: [Plan.Part], locked: Bool
    @Environment(AppModel.self) private var model
    private var count: Int { parts.count(where: \.on) }
    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 10) {
            Toggle(isOn: Binding(get: { count > 0 }, set: { pick($0) })) { Text(chapter.title) }.toggleStyle(.checkbox).labelsHidden().disabled(locked).opacity(parts.isEmpty ? 0 : 1).accessibilityHidden(parts.isEmpty)
            VStack(alignment: .leading, spacing: 6) {
                Text(chapter.title)
                if !parts.isEmpty { HStack(spacing: 16) { ForEach(parts, id: \.part) { p in
                    Toggle(aboutParts[p.part] ?? "", isOn: Binding(get: { p.on }, set: { pick($0, p.part) })).toggleStyle(.checkbox).fixedSize()
                } }.font(.callout).disabled(locked) }
                RowStatus(chapter: chapter)
            }.frame(maxWidth: .infinity, alignment: .leading)
            if !parts.isEmpty { Text(count == 1 ? "1 note" : "\(count) notes").monospacedDigit().foregroundStyle(count > 0 ? .primary : .secondary) }
        }.padding(.horizontal, 12).padding(.vertical, 10)
    }
    private func pick(_ to: Bool, _ part: String? = nil) { model.does("pick", book.id, chapter.key, to, part ?? NSNull() as Any) }
}

/// What's going on in a chapter, and what it has.
private struct RowStatus: View {
    var chapter: Chapter
    @Environment(AppModel.self) private var model
    var body: some View {
        if !chapter.problem.isEmpty { Label(chapter.problem, systemImage: "exclamationmark.triangle").labelStyle(.tight).font(.callout).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true) }
        if !chapter.busy.isEmpty { Working(text: chapter.busy).font(.callout) }
        else if !status.isEmpty { Button(status) { model.chapterKey = chapter.key }.buttonStyle(.link).font(.callout).help("Open this chapter") }
    }
    private var status: String { [chapter.inAnki.isEmpty ? "" : "\(chapter.inAnki.count) in Anki", chapter.drafts.isEmpty ? "" : "\(chapter.drafts.count) to review"].filter { !$0.isEmpty }.joined(separator: ", ") }
}

/// A chapter in the plan: whether it's in, how many notes it gets and why, and the ideas they'd come from. Or the ideas about the whole book, which go with the notes about it.
private struct PlanRow: View {
    var book: Book, chapter: Chapter, row: Plan.Row, rated: Bool, locked: Bool, across = false
    private var title: String { across ? "The book as a whole" : chapter.title }
    private var why: String { across ? "What builds over several chapters" : row.why }
    @Environment(AppModel.self) private var model
    @State private var open = false
    private var ideas: Bool { rated && !row.ideas.isEmpty }
    /// Everything worth remembering in it is a note by now, or there was nothing.
    private var finished: Bool { rated && row.read && row.ideas.isEmpty }
    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 10) {
            Toggle(isOn: Binding(get: { row.on }, set: { pick($0) })) { Text(title) }.toggleStyle(.checkbox).labelsHidden().disabled(locked || finished).opacity(finished ? 0 : 1)
            VStack(alignment: .leading, spacing: 4) {
                Text(title).fixedSize(horizontal: false, vertical: true)
                if !why.isEmpty, rated { Text(why).font(.callout).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true) }
                if !across { RowStatus(chapter: chapter) }
                if open, ideas { VStack(alignment: .leading, spacing: 6) { ForEach(row.ideas.indices, id: \.self) { i in
                    HStack(alignment: .firstTextBaseline, spacing: 6) { Text("•"); Text(row.ideas[i].idea).fixedSize(horizontal: false, vertical: true) }.foregroundStyle(row.ideas[i].chosen ? .primary : .secondary).accessibilityElement(children: .combine).accessibilityValue(row.ideas[i].chosen ? "In the plan" : "Not in the plan")
                } }.font(.callout).textSelection(.enabled).padding(.top, 6) }
            }.frame(maxWidth: .infinity, alignment: .leading)
            if ideas {
                Stepper(value: Binding(get: { row.count }, set: { pick($0) }), in: 0...row.ideas.count) { Text("\(row.count) " + (chapter.notes.isEmpty || across ? row.count == 1 ? "note" : "notes" : "more")).monospacedDigit().foregroundStyle(row.on ? .primary : .secondary) }.fixedSize().disabled(locked)
                Button { withAnimation(.snappy(duration: 0.2)) { open.toggle() } } label: { Image(systemName: "chevron.right").rotationEffect(.degrees(open ? 90 : 0)).foregroundStyle(.secondary).frame(width: 18, height: 18).contentShape(Rectangle()) }
                    .buttonStyle(.plain).help(open ? "Hide its ideas" : "Show its ideas").accessibilityLabel(open ? "Hide ideas" : "Show ideas")
            } else if !row.read { Text("\(chapter.words.formatted()) words").foregroundStyle(.secondary).monospacedDigit() }
        }.padding(.horizontal, 12).padding(.vertical, 10)
    }
    private func pick(_ to: Any) { model.does("pick", book.id, chapter.key, to, across ? "across" : NSNull() as Any) }
}
