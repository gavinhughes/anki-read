import SwiftUI

struct SettingsView: View {
    @Environment(AppModel.self) private var model
    var body: some View {
        if let s = model.state {
            TabView {
                AITab(state: s).tabItem { Label("AI", systemImage: "sparkles") }
                CardsTab(state: s).tabItem { Label("Cards", systemImage: "rectangle.on.rectangle") }
                PromptTab(settings: s.settings).tabItem { Label("Prompt", systemImage: "text.alignleft") }
                HighlightsTab(state: s).tabItem { Label("Highlights", systemImage: "highlighter") }
                RulesTab(settings: s.settings)
                    .tabItem { Label("Rules", systemImage: "list.bullet.clipboard") }
            }.frame(width: 560, height: 520)
        } else { ProgressView().frame(width: 560, height: 520) }
    }
}

private struct AITab: View {
    var state: AppState
    @Environment(AppModel.self) private var model
    @State private var key = ""
    @State private var problem = ""
    @State private var checking = false
    private var way: AppState.Way? { state.ways.first { $0.id == state.settings.ai.way } }
    var body: some View {
        Form {
            Section {
                Picker("Use", selection: Binding(get: { state.settings.ai.way }, set: { model.save(["ai": ["way": $0]]) })) {
                    if way == nil { Text("Choose…").tag("") }
                    ForEach(state.ways) { w in Text(w.name).tag(w.id) }
                }
                if let way {
                    Picker("Model", selection: Binding(get: { state.settings.ai.model }, set: { model.save(["ai": ["model": $0]]) })) { ForEach(way.models) { Text($0.name).tag($0.id) } }
                    Picker("Thinking", selection: Binding(get: { state.settings.ai.effort }, set: { model.save(["ai": ["effort": $0]]) })) { Text("Low").tag("low"); Text("Medium").tag("medium"); Text("High").tag("high") }
                }
            } footer: {
                VStack(alignment: .leading, spacing: 4) {
                    Text(note)
                    if let way, !way.ready, let g = way.guide.flatMap(URL.init(string:)) { Link("How to set it up", destination: g) }
                }.footer()
            }
            if let gpt = state.ways.first(where: { $0.id == "chatgpt" }), way == nil || way?.id == "chatgpt" { ChatGPT(way: gpt) }
            if way == nil || way?.id == "openrouter" { Section("OpenRouter key") {
                SecureField("Key", text: $key, prompt: Text(state.ways.last?.ready == true ? "Saved in this Mac’s Keychain" : "Paste your key")).onSubmit(saveKey)
                HStack {
                    if !problem.isEmpty { Text(problem).foregroundStyle(.red) }
                    Spacer()
                    if state.ways.last?.ready == true { Button("Remove") { Task { try? await model.setKey("") } } }
                    Button(checking ? "Checking…" : "Save", action: saveKey).disabled(key.isEmpty || checking)
                }
            } }
            Section("What the AI is sent") {
                Text("The prompt, the book’s custom prompt, the chapter, your highlights in it, what you suggest, attach or ask it to change, your rules, what it has learned from your comments, with those comments and the notes they were about, and some of your own Anki notes as examples of your style. You can choose which notes under Cards. When you add a book, its title, author and list of sections, to tell whether it’s fiction, and what to leave out.").foregroundStyle(.secondary)
            }
        }.formStyle(.grouped)
    }
    private var note: String {
        guard let way else { return "A ChatGPT, Claude or Google plan you already pay for costs nothing extra. OpenRouter reaches every AI, and you pay for each use." }
        if way.id == "openrouter" { return way.ready ? "You pay OpenRouter for each use." : "Add your key below." }
        if way.id == "chatgpt" { return way.ready ? "" : "Sign in below. There’s nothing to install." }
        let program = way.program ?? ""
        if !way.installed { return "\(program) isn’t installed on this Mac." }
        if !way.ready { return "\(program) isn’t signed in. \(way.signIn ?? "")" }
        let used = way.used?.week.map { " You’ve used \($0.formatted(.percent.precision(.fractionLength(0)))) of this week’s allowance." } ?? ""
        return "Runs through \(program), signed in as you. At your plan’s limit it stops, and never pays for more.\(used)"
    }
    private func saveKey() {
        guard !key.isEmpty, !checking else { return }
        problem = ""; checking = true
        Task { do { try await model.setKey(key.trimmingCharacters(in: .whitespacesAndNewlines)); key = "" } catch { problem = error.localizedDescription }; checking = false }
    }
}

let chatGPTUsage = URL(string: "https://chatgpt.com/settings/usage")!

private struct ChatGPT: View {
    var way: AppState.Way
    @Environment(AppModel.self) private var model
    var body: some View {
        Section {
            if way.ready {
                LabeledContent("Signed in", value: way.account ?? "")
                HStack { Link("Manage usage", destination: chatGPTUsage); Spacer(); Button("Sign Out") { model.does("signOut", "chatgpt") } }
            } else {
                HStack {
                    Button { Task { await model.signIn() } } label: { Text("Continue with ChatGPT").fontWeight(.medium).foregroundStyle(.white).padding(.horizontal, 14).padding(.vertical, 8).background(.black, in: Capsule()) }.buttonStyle(.plain)
                    if way.account?.isEmpty == false { Button("Use Another Account") { Task { await model.signIn(other: true) } } }
                    if model.signingIn { Spacer(); ProgressView().controlSize(.small); Text("Finish in your browser").foregroundStyle(.secondary) }
                }
            }
        } header: { Text("Use your ChatGPT plan") } footer: { Text("Notes are written with the usage included in your ChatGPT plan. In ChatGPT’s settings you can limit how much this app uses, and whether it may use credits after that.").footer() }
    }
}

private struct CardsTab: View {
    var state: AppState
    @Environment(AppModel.self) private var model
    @State private var deck = ""
    var body: some View {
        Form {
            CoverageSection(amount: state.settings.amount) { model.save(["amount": $0]) }
            Section {
                TextField("Deck", text: $deck).onSubmit { model.save(["deck": deck]) }
            } footer: { Text("For books that don’t have notes in Anki yet. To rename a deck you already have, rename it in Anki.\n\n{app}, {book}, {author}, {number} and {chapter} are filled in, and :: starts a deck inside another. Press Return to save.").footer() }
            Section {
                Picker("Learn my style from", selection: Binding(get: { state.settings.style }, set: { model.save(["style": $0]) })) {
                    Text("All my notes").tag(""); Text("Nothing").tag("none"); Divider()
                    ForEach(state.anki.decks, id: \.self) { Text($0).tag($0) }
                }
            }
            Section {
                if model.addon == .current { Label("Installed", systemImage: "checkmark.circle.fill").foregroundStyle(.secondary) }
                else { Button(model.addon == .old ? "Update in Anki…" : "Add to Anki…") { Task { await model.installAddon() } } }
            } header: { Text("Add-on for Anki") } footer: { Text("Puts an Anki Read button beside Edit when you review a note from here, with the shortcut Shift+R. If a card is wrong, the button brings you to it, so you can say what’s wrong and send the new version back.\(model.addon == .current ? "" : " Anki asks before it installs it. Then restart Anki.")").footer() }
            Section {
                Toggle("Choose for me", isOn: Binding(get: { state.settings.auto }, set: { model.save(["types": $0 ? NSNull() : state.settings.types as Any]) }))
                if state.anki.types.isEmpty { Text("Open Anki to see your card types.").foregroundStyle(.secondary) }
                if !state.settings.auto { ForEach(state.anki.types) { t in
                    Toggle(isOn: Binding(get: { state.settings.types.contains(t.name) }, set: { on in model.save(["types": on ? state.settings.types + [t.name] : state.settings.types.filter { $0 != t.name }]) })) {
                        Text(t.name); Text(t.fields.joined(separator: ", ")).lineLimit(1)
                    }
                } }
            } header: { Text("Card types") } footer: { if state.settings.auto { Text("The ones you’ve used most in the last year: \(state.settings.types.joined(separator: ", ")).").footer() } }
        }.formStyle(.grouped).onAppear { deck = state.settings.deck }
    }
}

extension View {
    /// Under a section of settings: in line with the words in it, and from the left. Before macOS 26 neither happens by itself.
    @ViewBuilder func footer() -> some View {
        let it = font(.callout).foregroundStyle(.secondary).multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
        if #available(macOS 26, *) { it } else { it.padding(.leading, 10) }
    }
}

/// How much of a book becomes notes, for every book or for one.
struct CoverageSection: View {
    var amount: String, save: (String) -> Void
    var body: some View {
        Section {
            CoverageSlider(amount: amount, save: save).padding(.vertical, 4)
        } header: { Text("Coverage") } footer: { Text("How much of a book becomes notes. Each chapter’s suggestion also goes by its length and its information density: how many different names, numbers and specialized words it has for its length. Fiction gets fewer. Once you’ve planned the whole book, it goes by the plan instead. You can always change the number in each chapter.").footer() }
    }
}

/// From the gist to everything, in five steps with their names below.
struct CoverageSlider: View {
    var amount: String, save: (String) -> Void
    private static let steps = [("gist", "Gist", "Only the few ideas the book is about"), ("light", "Light", "The main arguments and turning points"), ("standard", "Standard", "What a careful reader would want to keep"), ("detailed", "Detailed", "The details that support them too"), ("extensive", "Extensive", "Everything worth remembering, down to small facts")]
    private var at: Int { Self.steps.firstIndex { $0.0 == amount } ?? 2 }
    var body: some View {
        VStack(spacing: 2) {
            // Each name has a fifth of the width, and the slider runs from the middle of the first to the middle of the last.
            GeometryReader { g in
                Slider(value: Binding(get: { Double(at) }, set: { let new = Self.steps[Int($0.rounded())].0; if new != amount { save(new) } }), in: 0...4, step: 1) { Text("Coverage") }.labelsHidden()
                    .accessibilityValue(Self.steps[at].1).padding(.horizontal, g.size.width / 10 - 10).frame(maxHeight: .infinity)
            }.frame(height: 24)
            HStack(spacing: 0) { ForEach(Self.steps.indices, id: \.self) { i in
                Button { save(Self.steps[i].0) } label: { Text(Self.steps[i].1).fontWeight(i == at ? .semibold : .regular).foregroundStyle(i == at ? .primary : .secondary).frame(maxWidth: .infinity).contentShape(Rectangle()) }.buttonStyle(.plain).accessibilityHidden(true)
            } }
            Text(Self.steps[at].2).font(.callout).foregroundStyle(.secondary).padding(.top, 8)
        }
    }
}

/// The instructions that go with every request for notes, for fiction and for nonfiction.
private struct PromptTab: View {
    var settings: AppState.Settings
    @Environment(AppModel.self) private var model
    @State private var focus = AppModel.shared.book?.story == true ? "story" : "facts"
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Picker("Prompt", selection: $focus) { Text("Fiction Prompt").tag("story"); Text("Nonfiction Prompt").tag("facts") }.pickerStyle(.segmented).labelsHidden().fixedSize().frame(maxWidth: .infinity)
            Text("The AI gets these instructions every time it writes or changes a note for a \(focus == "story" ? "fiction" : "nonfiction") book. Your rules are added to them, and win if the two disagree.").foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            PromptEditor(saved: settings.prompts[focus] ?? "", usual: settings.defaultPrompts[focus] ?? "", lines: 5...22) { model.save(["prompts": [focus: $0]]) }.id(focus)
        }.padding(20).frame(maxHeight: .infinity, alignment: .top)
    }
}
/// A place to write a prompt, which can be put back to the usual one if there is one.
struct PromptEditor: View {
    /// Shown while it’s empty, and below it.
    var prompt = "", about = ""
    var saved: String, usual: String? = nil, lines: ClosedRange<Int>, save: (String) -> Void
    @State private var text: String?
    @State private var unsaved = false
    @State private var restoring = false
    private var shown: String { text ?? saved }
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            TextArea(prompt: prompt, label: "Prompt", text: Binding(get: { shown }, set: { change($0) }), lines: lines).textBox()
            HStack {
                Text((about.isEmpty ? "" : about + " ") + "Changes are saved as you type.").foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
                Spacer()
                if usual != nil { Button("Restore Default") { restoring = true }.disabled(shown == usual) }
            }
        }
            .task(id: text) { if (try? await Task.sleep(for: .seconds(0.5))) != nil { keep() } }
            .onDisappear { keep(); text = nil }
            .confirmationDialog("Restore the default prompt?", isPresented: $restoring) { Button("Restore", role: .destructive) { if let usual { change(usual) } } } message: { Text("Your changes to it will be lost. Your rules stay.").footer() }
    }
    private func change(_ new: String) { if new != shown { text = new; unsaved = true } }
    private func keep() { if let text, unsaved { unsaved = false; save(text) } }
}

/// Instructions for every book, one on each line.
private struct RulesTab: View {
    var settings: AppState.Settings
    @Environment(AppModel.self) private var model
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("The AI follows these in every book. Put each rule on its own line, such as: Keep answers under ten words. What the AI learns from your comments is kept apart from them, and your rules win if the two disagree.").foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            PromptEditor(saved: settings.rules.joined(separator: "\n"), lines: 5...19) { model.save(["rules": $0.components(separatedBy: "\n")]) }
            LearnedButton(count: settings.learned.count + (model.state?.books ?? []).reduce(0) { $0 + $1.learned.count }).padding(.top, 6)
        }.padding(20).frame(maxHeight: .infinity, alignment: .top)
    }
}

private struct HighlightsTab: View {
    var state: AppState
    @Environment(AppModel.self) private var model
    @State private var ask: String?
    private var colors: [HighlightColor] { state.colors.reduce(into: []) { l, c in if !l.contains(where: { $0.id == c.id }) { l.append(c) } } }
    var body: some View {
        Form {
            Section {
                Toggle("Use my highlights", isOn: Binding(get: { state.settings.highlights }, set: { model.save(["highlights": $0]) }))
            } footer: { Text("When this is off, the AI picks what matters most in the chapter by itself.").footer() }
            if state.settings.highlights {
                Section("What each color means") {
                    ForEach(colors) { c in
                        let marks = state.settings.mark && c.id == state.settings.markColor
                        Picker(selection: Binding(get: { c.meaning }, set: { model.save(["color": ["id": c.id, "meaning": $0]]) })) {
                            Text("Always make a note").tag("must"); Text("Of interest").tag("interest"); Text("Already in Anki").tag("done"); Text("Ignore").tag("ignore")
                        } label: { HStack(spacing: 8) { Circle().fill(Color(hex: c.hex)).frame(width: 12, height: 12); Text(c.name) } }.disabled(marks)
                    }
                }
            }
            if state.settings.highlights {
                Section {
                    TextField("Start them with", text: Binding(get: { ask ?? state.settings.ask }, set: { ask = $0 }), prompt: Text("Off"))
                        .task(id: ask) { if (try? await Task.sleep(for: .seconds(0.5))) != nil { keep() } }.onDisappear(perform: keep)
                } header: { Text("Instructions in your book") } footer: { Text(instructions).footer() }
            }
            Section {
                Toggle("Color passages once they’re in Anki", isOn: Binding(get: { state.settings.mark }, set: { model.save(["mark": $0]) }))
                if state.settings.mark { Picker("Color", selection: Binding(get: { state.settings.markColor }, set: { model.save(["markColor": $0]) })) { ForEach(colors) { Text($0.name).tag($0.id) } } }
            } footer: { Text("Shows in your book what you’ve committed to memory. When a note comes from a highlight, the sentences it’s from change color and the rest keep theirs. Other passages get a new highlight. It shows the next time you open the book.").footer() }
        }.formStyle(.grouped)
    }
    private var instructions: String {
        let start = (ask ?? state.settings.ask).trimmingCharacters(in: .whitespacesAndNewlines)
        return start.isEmpty ? "Choose how a note in your book starts when it’s an instruction for Anki Read, such as ar:" : "While you read, highlight a passage and add a note to it such as “\(start) make this a cloze”. Whatever its color, the passage becomes a note, made the way you say. Each instruction is followed once, and stays in your book. Leave this empty to turn it off."
    }
    private func keep() { if let ask, ask != state.settings.ask { model.save(["ask": ask]) } }
}
