import SwiftUI

/// Editing a field of a note, as in Anki: with its bold and italics as you'd see them, and not the HTML they're kept in.
enum RichField {
    static let size = NSFont.systemFontSize
    /// Marks HTML we don't know how to show, which is left as it's written.
    private static let raw = NSAttributedString.Key("html")
    static let plain: [NSAttributedString.Key: Any] = [.font: NSFont.systemFont(ofSize: size), .foregroundColor: NSColor.textColor]

    static func text(_ html: String) -> NSAttributedString {
        let out = NSMutableAttributedString()
        var bold = 0, italic = 0, under = 0, shift = 0, rest = Substring(html)
        func add(_ s: String, _ more: [NSAttributedString.Key: Any] = [:]) {
            var font = NSFont.systemFont(ofSize: size, weight: bold > 0 ? .bold : .regular)
            if italic > 0 { font = NSFontManager.shared.convert(font, toHaveTrait: .italicFontMask) }
            var a = plain.merging([.font: font]) { $1 }
            if under > 0 { a[.underlineStyle] = NSUnderlineStyle.single.rawValue }
            if shift != 0 { a[.superscript] = shift }
            out.append(NSAttributedString(string: s, attributes: a.merging(more) { $1 }))
        }
        while let m = rest.firstMatch(of: #/<(/?)([a-zA-Z][a-zA-Z0-9]*)[^>]*>/#) {
            add(decoded(rest[..<m.range.lowerBound]))
            let step = m.output.1 == "/" ? -1 : 1
            switch m.output.2.lowercased() {
            case "b", "strong": bold = max(0, bold + step)
            case "i", "em": italic = max(0, italic + step)
            case "u": under = max(0, under + step)
            case "sup": shift = step > 0 ? 1 : 0
            case "sub": shift = step > 0 ? -1 : 0
            case "br": add("\n")
            default: add(String(m.output.0), [raw: true, .foregroundColor: NSColor.secondaryLabelColor])
            }
            rest = rest[m.range.upperBound...]
        }
        add(decoded(rest))
        return out
    }
    static func html(_ text: NSAttributedString) -> String {
        var out = ""
        text.enumerateAttributes(in: NSRange(location: 0, length: text.length)) { a, range, _ in
            let s = (text.string as NSString).substring(with: range)
            if a[raw] != nil { out += s; return }
            let traits = (a[.font] as? NSFont).map { NSFontManager.shared.traits(of: $0) } ?? [], shift = a[.superscript] as? Int ?? 0
            let tags = [(traits.contains(.boldFontMask), "b"), (traits.contains(.italicFontMask), "i"), ((a[.underlineStyle] as? Int ?? 0) != 0, "u"), (shift > 0, "sup"), (shift < 0, "sub")].filter(\.0).map(\.1)
            out += tags.map { "<\($0)>" }.joined() + encoded(s) + tags.reversed().map { "</\($0)>" }.joined()
        }
        return out.replacing(#/^(\s|<br>)+|(\s|<br>)+$/#, with: "")
    }
    private static let marks = [("&nbsp;", "\u{A0}"), ("&lt;", "<"), ("&gt;", ">"), ("&quot;", "\""), ("&#x27;", "'"), ("&#39;", "'"), ("&amp;", "&")]
    private static func decoded(_ s: Substring) -> String { marks.reduce(String(s)) { $0.replacingOccurrences(of: $1.0, with: $1.1) } }
    private static func encoded(_ s: String) -> String { [("&", "&amp;"), ("<", "&lt;"), (">", "&gt;"), ("\u{A0}", "&nbsp;"), ("\n", "<br>")].reduce(s) { $0.replacingOccurrences(of: $1.0, with: $1.1) } }
}

/// A box for one field. It grows with the text, Return starts a new line, and Tab goes to the next field.
struct FieldBox: View {
    var label: String, html: String, first: Bool
    var changed: (String) -> Void
    @State private var focused = false
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label).font(.callout).foregroundStyle(.secondary)
            FieldTextArea(label: label, html: html, first: first, focused: $focused, changed: changed)
                .background(Color(nsColor: .textBackgroundColor), in: RoundedRectangle(cornerRadius: 6))
                .overlay { RoundedRectangle(cornerRadius: 6).strokeBorder(focused ? AnyShapeStyle(Color.accentColor) : AnyShapeStyle(.separator), lineWidth: focused ? 2 : 1) }
        }
    }
}

private struct FieldTextArea: NSViewRepresentable {
    var label: String, html: String, first: Bool
    @Binding var focused: Bool
    var changed: (String) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(self) }
    /// What's in it stays the text view's own from here on, so the cursor never jumps.
    func makeNSView(context: Context) -> RichTextView {
        let v = RichTextView(usingTextLayoutManager: false)
        v.textStorage?.setAttributedString(RichField.text(html)); v.typingAttributes = RichField.plain
        v.delegate = context.coordinator; v.allowsUndo = true; v.drawsBackground = false; v.usesFontPanel = false; v.importsGraphics = false
        v.textContainerInset = NSSize(width: 4, height: 7); v.textContainer?.widthTracksTextView = true; v.isVerticallyResizable = true
        v.setAccessibilityLabel(label)
        v.onFocus = { now in Task { @MainActor in focused = now } }
        if first { Task { @MainActor in v.window?.makeFirstResponder(v); v.setSelectedRange(NSRange(location: v.string.utf16.count, length: 0)) } }
        return v
    }
    func updateNSView(_ v: RichTextView, context: Context) { context.coordinator.area = self }
    func sizeThatFits(_ size: ProposedViewSize, nsView v: RichTextView, context: Context) -> CGSize? {
        guard let width = size.width, width > 40, width.isFinite, let text = v.textStorage else { return nil }
        let pad = v.textContainerInset, inside = width - pad.width * 2 - (v.textContainer?.lineFragmentPadding ?? 5) * 2
        // An empty last line counts too.
        let measured = NSMutableAttributedString(attributedString: text); if text.length == 0 || text.string.hasSuffix("\n") { measured.append(NSAttributedString(string: "x", attributes: RichField.plain)) }
        return CGSize(width: width, height: ceil(measured.boundingRect(with: NSSize(width: inside, height: .greatestFiniteMagnitude), options: [.usesLineFragmentOrigin, .usesFontLeading]).height) + pad.height * 2)
    }
    @MainActor final class Coordinator: NSObject, NSTextViewDelegate {
        var area: FieldTextArea
        init(_ a: FieldTextArea) { area = a }
        func textDidChange(_ n: Notification) { if let v = n.object as? NSTextView { area.changed(RichField.html(v.attributedString())); v.invalidateIntrinsicContentSize() } }
    }
}

final class RichTextView: NSTextView {
    var onFocus: (Bool) -> Void = { _ in }
    override func becomeFirstResponder() -> Bool { onFocus(true); return super.becomeFirstResponder() }
    override func resignFirstResponder() -> Bool { onFocus(false); setSelectedRange(NSRange(location: selectedRange().location, length: 0)); return super.resignFirstResponder() }
    override func insertTab(_ sender: Any?) { window?.selectNextKeyView(self) }
    override func insertBacktab(_ sender: Any?) { window?.selectPreviousKeyView(self) }
    /// Copied words come in without the look they had where they're from.
    override func paste(_ sender: Any?) { pasteAsPlainText(sender) }
    override func performKeyEquivalent(with e: NSEvent) -> Bool {
        guard window?.firstResponder === self, e.modifierFlags.intersection([.command, .shift, .option, .control]) == .command else { return super.performKeyEquivalent(with: e) }
        switch e.charactersIgnoringModifiers {
        case "b": formatBold(nil)
        case "i": formatItalic(nil)
        case "u": formatUnderline(nil)
        default: return super.performKeyEquivalent(with: e)
        }
        return true
    }
    @objc func formatBold(_ sender: Any?) { trait(.boldFontMask) }
    @objc func formatItalic(_ sender: Any?) { trait(.italicFontMask) }
    @objc func formatUnderline(_ sender: Any?) {
        let on = (now[.underlineStyle] as? Int ?? 0) != 0
        change { a in a[.underlineStyle] = on ? nil : NSUnderlineStyle.single.rawValue }
    }
    private func trait(_ t: NSFontTraitMask) {
        let fonts = NSFontManager.shared, on = (now[.font] as? NSFont).map { fonts.traits(of: $0).contains(t) } ?? false
        change { a in let f = a[.font] as? NSFont ?? .systemFont(ofSize: RichField.size); a[.font] = on ? fonts.convert(f, toNotHaveTrait: t) : fonts.convert(f, toHaveTrait: t) }
    }
    /// How what's selected looks where it starts, or what's typed next.
    private var now: [NSAttributedString.Key: Any] { selectedRange().length > 0 ? textStorage?.attributes(at: selectedRange().location, effectiveRange: nil) ?? [:] : typingAttributes }
    private func change(_ edit: (inout [NSAttributedString.Key: Any]) -> Void) {
        let range = selectedRange()
        guard range.length > 0, let text = textStorage else { edit(&typingAttributes); return }
        let new = NSMutableAttributedString(attributedString: text.attributedSubstring(from: range))
        new.enumerateAttributes(in: NSRange(location: 0, length: new.length)) { a, r, _ in var a = a; edit(&a); new.setAttributes(a, range: r) }
        guard shouldChangeText(in: range, replacementString: new.string) else { return }
        text.replaceCharacters(in: range, with: new); didChangeText(); setSelectedRange(range)
    }
}

/// Bold, italic and underline, for the field the cursor is in.
struct FormatButtons: View {
    var body: some View {
        HStack(spacing: 2) {
            button("bold", "Bold", "⌘B", #selector(RichTextView.formatBold))
            button("italic", "Italic", "⌘I", #selector(RichTextView.formatItalic))
            button("underline", "Underline", "⌘U", #selector(RichTextView.formatUnderline))
        }
    }
    private func button(_ symbol: String, _ name: String, _ key: String, _ action: Selector) -> some View {
        Button { NSApp.sendAction(action, to: nil, from: nil) } label: { Image(systemName: symbol).frame(width: 24, height: 22).contentShape(Rectangle()) }
            .buttonStyle(.borderless).accessibilityLabel(name).help("\(name) (\(key))")
    }
}
