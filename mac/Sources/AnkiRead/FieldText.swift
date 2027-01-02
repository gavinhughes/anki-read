import SwiftUI

/// Anki's fields are HTML. This shows the simple formatting cards use, and marks the hidden parts of cloze notes.
enum FieldText {
    /// Whether the picture of the book's cover goes here: written [cover] in a draft, and a picture once it's in Anki.
    static func hasCover(_ html: String) -> Bool { html.contains("[cover]") || html.contains(#/<img[^>]*anki-read-(?!picture-)/#) }
    /// The files of the pictures you attached that go here: written [picture:file] in a draft, and pictures once they're in Anki.
    static func pictures(_ html: String) -> [String] { html.matches(of: #/(?:\[picture:|anki-read-picture-)([\w-]+\.jpg)/#).map { String($0.output.1) } }
    static func shown(_ html: String) -> AttributedString {
        var out = AttributedString(), bold = 0, italic = 0, under = 0, hidden = 0
        var rest = Substring(html.replacingOccurrences(of: "[cover]", with: "").replacing(#/ ?\[picture:[^\]]*\] ?/#, with: ""))
        func add(_ s: some StringProtocol) {
            guard !s.isEmpty else { return }
            if hidden > 0, let hint = s.range(of: "::") {
                add(s[..<hint.lowerBound])
                var h = AttributedString(" [\(plain(String(s[hint.upperBound...])))]"); h.foregroundColor = .secondary
                out += h; return
            }
            var a = AttributedString(plain(String(s)))
            var style: InlinePresentationIntent = []
            if bold > 0 { style.insert(.stronglyEmphasized) }
            if italic > 0 { style.insert(.emphasized) }
            if !style.isEmpty { a.inlinePresentationIntent = style }
            if under > 0 { a.underlineStyle = .single }
            if hidden > 0 { a.foregroundColor = .accentColor; a.underlineStyle = .single }
            out += a
        }
        while let m = rest.firstMatch(of: #/<(/?)([a-zA-Z][a-zA-Z0-9]*)[^>]*>|\{\{c\d+::|\}\}/#) {
            add(rest[rest.startIndex..<m.range.lowerBound])
            let step = m.output.1 == "/" ? -1 : 1
            switch (m.output.2 ?? "").lowercased() {
            case "b", "strong": bold = max(0, bold + step)
            case "i", "em": italic = max(0, italic + step)
            case "u": under = max(0, under + step)
            case "br": out += AttributedString("\n")
            case "p", "div", "li": if !out.characters.isEmpty, out.characters.last != "\n" { out += AttributedString("\n") }
            case "": hidden = rest[m.range] == "}}" ? max(0, hidden - 1) : hidden + 1
            default: break
            }
            rest = rest[m.range.upperBound...]
        }
        add(rest)
        while out.characters.first == "\n" { out.characters.removeFirst() }
        while out.characters.last == "\n" { out.removeSubrange(out.index(beforeCharacter: out.endIndex)..<out.endIndex) }
        return out
    }
    private static func plain(_ s: String) -> String {
        [("&nbsp;", " "), ("&lt;", "<"), ("&gt;", ">"), ("&quot;", "\""), ("&#x27;", "'"), ("&#39;", "'"), ("&amp;", "&")].reduce(s) { $0.replacingOccurrences(of: $1.0, with: $1.1) }
    }
    /// For editing, a picture is only [picture], which stands for the one given.
    static func forEditing(_ html: String) -> String { html.replacing(#/\[picture:[^\]]*\]/#, with: "[picture]") }
    static func fromEditing(_ s: String, picture: String? = nil) -> String {
        picture.map { s.replacingOccurrences(of: "[picture]", with: "[picture:\($0)]") } ?? s
    }
}

extension Color {
    init(hex: String) {
        let n = UInt32(hex.trimmingCharacters(in: CharacterSet(charactersIn: "#")), radix: 16) ?? 0x888888
        self.init(red: Double(n >> 16 & 255) / 255, green: Double(n >> 8 & 255) / 255, blue: Double(n & 255) / 255)
    }
}

extension AttributedString { fileprivate func index(beforeCharacter i: Index) -> Index { characters.index(before: i) } }
