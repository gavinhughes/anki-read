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
                Form { Section { RuleList(rules: s.settings.rules) { model.save(["rules": $0]) } } footer: { Text("The AI follows these in every book. A book can have rules of its own too. A rule that came from a note you corrected also keeps that note as an example, until you remove the rule.") } }
                    .formStyle(.grouped).tabItem { Label("Rules", systemImage: "list.bullet.clipboard") }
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
                }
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
                Text("The prompt, the chapter, your highlights in it, your rules, notes you’ve corrected, and some of your own Anki notes as examples of your style. You can choose which notes under Cards. When you add a book, its title, author and list of sections, to tell whether you’d read it for the story or for facts, and what to leave out.").foregroundStyle(.secondary)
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
        } header: { Text("Use your ChatGPT plan") } footer: { Text("Notes are written with the usage included in your ChatGPT plan. In ChatGPT’s settings you can limit how much this app uses, and whether it may use credits after that.") }
    }
}

private struct CardsTab: View {
    var state: AppState
    @Environment(AppModel.self) private var model
    @State private var deck = ""
    var body: some View {
        Form {
            Section {
                Stepper(value: Binding(get: { state.settings.count }, set: { model.save(["count": $0]) }), in: 5...100, step: 5) { LabeledContent("Notes for a new chapter", value: "\(state.settings.count)") }
                TextField("Deck", text: $deck).onSubmit { model.save(["deck": deck]) }
            } footer: { Text("For a story the AI writes only a few, going by the prompt. A book can have its own number, in its settings. Press Return to save the deck. {app}, {book}, {author}, {number} and {chapter} are filled in, and :: starts a deck inside another.") }
            Section {
                Picker("Learn my style from", selection: Binding(get: { state.settings.style }, set: { model.save(["style": $0]) })) {
                    Text("All my notes").tag(""); Text("Nothing").tag("none"); Divider()
                    ForEach(state.anki.decks, id: \.self) { Text($0).tag($0) }
                }
            }
            Section {
                Toggle("Choose for me", isOn: Binding(get: { state.settings.auto }, set: { model.save(["types": $0 ? NSNull() : state.settings.types as Any]) }))
                if state.anki.types.isEmpty { Text("Open Anki to see your card types.").foregroundStyle(.secondary) }
                if !state.settings.auto { ForEach(state.anki.types) { t in
                    Toggle(isOn: Binding(get: { state.settings.types.contains(t.name) }, set: { on in model.save(["types": on ? state.settings.types + [t.name] : state.settings.types.filter { $0 != t.name }]) })) {
                        Text(t.name); Text(t.fields.joined(separator: ", ")).lineLimit(1)
                    }
                } }
            } header: { Text("Card types") } footer: { if state.settings.auto { Text("The ones you’ve used most in the last year: \(state.settings.types.joined(separator: ", ")).") } }
        }.formStyle(.grouped).onAppear { deck = state.settings.deck }
    }
}

/// The instructions that go with every request for notes, for a story and for facts.
private struct PromptTab: View {
    var settings: AppState.Settings
    @State private var focus = AppModel.shared.book?.story == true ? "story" : "facts"
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Picker("Make notes about", selection: $focus) { Text("The story").tag("story"); Text("Facts and ideas").tag("facts") }.pickerStyle(.segmented).labelsHidden().fixedSize().frame(maxWidth: .infinity)
            Text("The AI gets these instructions every time it writes or changes a note, in books you read for \(focus == "story" ? "the story" : "facts and ideas"). Your rules are added to them, and win if the two disagree.").foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            PromptEditor(focus: focus, saved: settings.prompts[focus] ?? "", usual: settings.defaultPrompts[focus] ?? "").id(focus)
        }.padding(20)
    }
}
private struct PromptEditor: View {
    var focus: String, saved: String, usual: String
    @Environment(AppModel.self) private var model
    @State private var text: String?
    @State private var restoring = false
    private var shown: String { text ?? saved }
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            TextEditor(text: Binding(get: { shown }, set: { text = $0 })).font(.body).padding(6).background(Color(nsColor: .textBackgroundColor), in: RoundedRectangle(cornerRadius: 6)).overlay { RoundedRectangle(cornerRadius: 6).strokeBorder(.separator) }.accessibilityLabel("Prompt")
            HStack {
                Text("Changes are saved as you type.").foregroundStyle(.secondary)
                Spacer()
                Button("Restore Default") { restoring = true }.disabled(shown == usual)
            }
        }
            .task(id: text) { if (try? await Task.sleep(for: .seconds(0.5))) != nil { save() } }
            .onDisappear { save(); text = nil }
            .confirmationDialog("Restore the default prompt?", isPresented: $restoring) { Button("Restore", role: .destructive) { text = usual } } message: { Text("Your changes to it will be lost. Your rules stay.") }
    }
    private func save() { if let text, text != saved { model.save(["prompts": [focus: text]]) } }
}

private struct HighlightsTab: View {
    var state: AppState
    @Environment(AppModel.self) private var model
    private var colors: [HighlightColor] { state.colors.reduce(into: []) { l, c in if !l.contains(where: { $0.id == c.id }) { l.append(c) } } }
    var body: some View {
        Form {
            Section {
                Toggle("Use my highlights", isOn: Binding(get: { state.settings.highlights }, set: { model.save(["highlights": $0]) }))
            } footer: { Text("When this is off, the AI picks what matters most in the chapter by itself.") }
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
            Section {
                Toggle("Color passages once they’re in Anki", isOn: Binding(get: { state.settings.mark }, set: { model.save(["mark": $0]) }))
                if state.settings.mark { Picker("Color", selection: Binding(get: { state.settings.markColor }, set: { model.save(["markColor": $0]) })) { ForEach(colors) { Text($0.name).tag($0.id) } } }
            } footer: { Text("Shows in your book what you’ve committed to memory. A highlight that became a note changes color, and other passages get a new highlight. It shows the next time you open the book.") }
        }.formStyle(.grouped)
    }
}

/// Instructions the AI keeps following. Each can be reworded or removed.
struct RuleList: View {
    var rules: [String], save: ([String]) -> Void
    @State private var new = ""
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if rules.isEmpty { Text("None yet. What you tell the AI about its notes is added here.").foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true) }
            ForEach(Array(rules.enumerated()), id: \.element) { i, r in
                Rule(text: r, change: { t in var l = rules; l[i] = t; save(l) }, remove: { save(rules.filter { $0 != r }) })
            }
            HStack {
                TextField("Add a rule", text: $new, prompt: Text("Add a rule, such as: Keep answers under ten words")).labelsHidden().textFieldStyle(.roundedBorder).onSubmit(add)
                Button("Add", action: add).disabled(new.trimmingCharacters(in: .whitespaces).isEmpty)
            }
        }
    }
    private func add() { guard !new.trimmingCharacters(in: .whitespaces).isEmpty else { return }; save(rules + [new]); new = "" }

    private struct Rule: View {
        var text: String, change: (String) -> Void, remove: () -> Void
        @State private var typed: String?
        var body: some View {
            HStack(alignment: .firstTextBaseline) {
                TextField("Rule", text: Binding(get: { typed ?? text }, set: { typed = $0 }), axis: .vertical).labelsHidden().textFieldStyle(.roundedBorder).onSubmit { if let typed, typed != text { change(typed) }; typed = nil }
                Button(action: remove) { Image(systemName: "trash") }.buttonStyle(.borderless).help("Remove this rule").accessibilityLabel("Remove rule")
            }
        }
    }
}
