import SwiftUI

/// The three places Tab goes between: the books, the chapters and the cards. Arrows, or J and K, move within one.
enum Pane { case books, chapters, cards }

extension AppModel {
    /// Goes to the next place from this one, or back to the one before.
    func tab(from: Pane, back: Bool) {
        var all = [Pane.chapters]
        if columns != .detailOnly { all.insert(.books, at: 0) }
        if chapter != nil || searching, !cards.isEmpty { all.append(.cards) }
        guard let i = all.firstIndex(of: from) else { going = .chapters; return }
        going = all[(i + (back ? all.count - 1 : 1)) % all.count]
    }
}

extension View {
    /// Makes this list one of the three. move: what J and K do, as 1 and -1.
    func pane(_ pane: Pane, move: @escaping (Int) -> Void) -> some View { modifier(ListPane(pane: pane, move: move)) }
}

private struct ListPane: ViewModifier {
    var pane: Pane, move: (Int) -> Void
    @Environment(AppModel.self) private var model
    @FocusState private var on: Bool
    func body(content: Content) -> some View {
        content.focused($on)
            .onKeyPress(keys: [.tab, "\u{19}"]) { k in model.tab(from: pane, back: k.modifiers.contains(.shift)); return .handled }
            .onKeyPress(characters: CharacterSet(charactersIn: "jkJK")) { k in
                guard k.modifiers.isDisjoint(with: [.command, .control, .option]) else { return .ignored }
                move(k.characters.lowercased() == "j" ? 1 : -1); return .handled
            }
            .onChange(of: model.going, initial: true) { _, to in if to == pane { on = true; model.going = nil } }
            .onChange(of: on) { _, now in if pane == .books { model.onBooks = now } }
    }
}

extension Array where Element: Equatable {
    /// The one this many places from another, or the nearest there is.
    func next(_ by: Int, from: Element?) -> Element? { isEmpty ? nil : self[Swift.min(count - 1, Swift.max(0, (from.flatMap(firstIndex) ?? (by > 0 ? -1 : count)) + by))] }
}

/// Something to do with the card that has the focus.
struct CardKey: Equatable {
    enum Act: Character { case edit = "e", comment = "c", passage = "p", skip = "s", add = "a", delete = "\u{7F}", close = "\u{1B}" }
    var note: String, act: Act
    /// Pressing the same key twice is two things to do.
    private var id = UUID()
    init(note: String, act: Act) { self.note = note; self.act = act }
}

/// Has the focus for a page's cards, and hears the keys. It's apart from the cards, so that it never hears what's typed in one.
struct CardKeys: View {
    var notes: [Note]
    @Environment(AppModel.self) private var model
    private var ids: [String] { notes.map(\.id) }
    var body: some View {
        Ears(model: model, going: model.going == .cards, hears: hears).frame(width: 1, height: 1)
            .onChange(of: ids, initial: true) { old, now in
                // When the card goes, the focus passes to the one after it, or before it if it was the last.
                if model.onCards, let c = model.card, !now.contains(c), let i = old.firstIndex(of: c) { model.card = old[i...].first(where: now.contains) ?? old[..<i].last(where: now.contains) }
                model.cards = now
                if now.isEmpty, model.onCards { model.going = .chapters }
            }
            .onChange(of: model.onCards) { _, on in if on, model.card.map(ids.contains) != true { model.card = ids.first } }
    }
    private func hears(_ key: String, _ back: Bool) -> Bool {
        switch key {
        case "\t", "\u{19}": model.tab(from: .cards, back: back)
        case "j", "\u{F701}": model.card = ids.next(1, from: model.card)
        case "k", "\u{F700}": model.card = ids.next(-1, from: model.card)
        default:
            let same = ["\r": "c", "\u{3}": "c", " ": "p", "\u{F728}": "\u{7F}"]      // Return and Enter comment, Space shows the passage, and both Delete keys delete
            guard let act = CardKey.Act(rawValue: Character(same[key] ?? key)), let n = notes.first(where: { $0.id == model.card }) else { return false }
            model.cardKey = CardKey(note: n.id, act: act)
            // On to the next one to decide about.
            if n.anki == nil, !n.out, act == .skip || act == .add, let i = ids.firstIndex(of: n.id), let next = notes[(i + 1)...].first(where: { $0.anki == nil && !$0.out }) { model.card = next.id }
        }
        return true
    }
}

/// AppKit says when it has the focus. SwiftUI doesn't always, after the page has changed.
private struct Ears: NSViewRepresentable {
    var model: AppModel, going: Bool, hears: (String, Bool) -> Bool
    func makeNSView(context: Context) -> Ear { let v = Ear(); v.model = model; v.setAccessibilityElement(true); v.setAccessibilityRole(.group); v.setAccessibilityLabel("Cards"); return v }
    func updateNSView(_ v: Ear, context: Context) {
        v.hears = hears
        if going { Task { model.going = nil; v.window?.makeFirstResponder(v) } }
    }
    static func dismantleNSView(_ v: Ear, coordinator: ()) { v.hears = nil }
    final class Ear: NSView {
        var model: AppModel?, hears: ((String, Bool) -> Bool)?
        override var acceptsFirstResponder: Bool { true }
        override func becomeFirstResponder() -> Bool { model?.onCards = true; return true }
        override func resignFirstResponder() -> Bool { model?.onCards = false; return true }
        override func keyDown(with e: NSEvent) { if !takes(e) { super.keyDown(with: e) } }
        private func takes(_ e: NSEvent) -> Bool {
            guard e.modifierFlags.isDisjoint(with: [.command, .control, .option]), let c = e.charactersIgnoringModifiers?.lowercased(), c.count == 1 else { return false }
            return hears?(c, e.modifierFlags.contains(.shift)) == true
        }
        /// While a passage shows, its little window may get the keys.
        private var listening: Any?
        override func viewDidMoveToWindow() {
            super.viewDidMoveToWindow()
            if let listening { NSEvent.removeMonitor(listening) }
            listening = window == nil ? nil : NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self] e in
                guard let self, let window, window.firstResponder === self, let from = e.window, from !== window, from.parent === window, takes(e) else { return e }
                return nil
            }
        }
    }
}
