import SwiftUI
import XCTest
@testable import AnkiRead

final class FieldTextTests: XCTestCase {
    private func text(_ s: String) -> String { String(FieldText.shown(s).characters) }
    func testFormattingBecomesText() {
        XCTAssertEqual(text("<i>two</i> bulges<br>and&nbsp;more &lt;3"), "two bulges\nand more <3")
        XCTAssertEqual(text("<div>one</div><div>two</div>"), "one\ntwo")
        XCTAssertEqual(text("Tides come {{c1::twice}} a day"), "Tides come twice a day")
        XCTAssertEqual(text("Tides come {{c1::twice::#}} a day"), "Tides come twice [#] a day")
        XCTAssertEqual(text("{{c1::"), ""); XCTAssertEqual(text(""), "")
    }
    @MainActor func testShortcutsWhileEditingAField() async throws {
        final class Got { var html = "", saved = 0 }
        let got = Got(), window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 400, height: 200), styleMask: [.titled], backing: .buffered, defer: false)
        window.contentView = NSHostingView(rootView: VStack { FieldBox(label: "Front", html: "a", first: true) { got.html = $0 }; Button("Save") { got.saved += 1 }.keyboardShortcut(.return, modifiers: .command) })
        window.layoutIfNeeded(); try await Task.sleep(for: .milliseconds(300))
        let field = try XCTUnwrap(window.firstResponder as? RichTextView, "the first field has the cursor")
        func press(_ key: String, _ code: UInt16) throws -> Bool { window.performKeyEquivalent(with: try XCTUnwrap(NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: .command, timestamp: 0, windowNumber: window.windowNumber, context: nil, characters: key, charactersIgnoringModifiers: key, isARepeat: false, keyCode: code))) }
        XCTAssertTrue(try press("i", 34)); field.insertText(" b", replacementRange: field.selectedRange()); XCTAssertEqual(got.html, "a<i> b</i>")
        XCTAssertTrue(try press("\r", 36)); try await Task.sleep(for: .milliseconds(100)); XCTAssertEqual(got.saved, 1); XCTAssertEqual(got.html, "a<i> b</i>", "and no new line")
    }
    func testSearch() {
        let note = Note(id: "1", type: "Cloze", fields: ["Text": "<i>Fresnel</i>’s lens was first lit in {{c1::18<b>23</b>}}", "Extra": "Near the café&nbsp;wall"], quote: "a lamp", color: "", found: true, out: false, cards: 1, busy: false)
        for s in ["lens", "FRESNEL'S", "1823 fresnel", " cafe  wall "] { XCTAssertTrue(Search(s).finds(note), s) }
        for s in ["", "  ", "lens harbor", "c1", "nbsp", "lamp"] { XCTAssertFalse(Search(s).finds(note), s) }
    }
    @MainActor func testCommandFGoesToTheSearchField() throws {
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 400, height: 200), styleMask: [.titled], backing: .buffered, defer: false), field = SearchField.Field(), box = NSTextView()
        let stack = NSStackView(views: [box, field]); window.contentView = stack; window.makeFirstResponder(box)
        func press(_ flags: NSEvent.ModifierFlags) throws -> Bool { field.takes(try XCTUnwrap(NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: flags, timestamp: 0, windowNumber: window.windowNumber, context: nil, characters: "f", charactersIgnoringModifiers: "f", isARepeat: false, keyCode: 3))) }
        XCTAssertFalse(try press([.command, .control])); XCTAssertNil(field.currentEditor()); XCTAssertTrue(try press(.command)); XCTAssertNotNil(field.currentEditor())
    }
    @MainActor func testKeysOnACard() async throws {
        func note(_ id: String) -> Note { Note(id: id, type: "Basic", fields: ["Front": "Q", "Back": "A"], quote: "", color: "", found: true, out: false, cards: 1, busy: false) }
        let model = AppModel.shared; defer { model.feedback = [:] }
        let c = Chapter(key: "c", title: "C", depth: 0, number: 1, minor: false, excluded: nil, words: 1, density: nil, suggested: 1, planned: 0, added: 0, deck: "D", highlights: [], busy: "", problem: "", learned: nil, attached: [], notes: [note("1"), note("2")])
        let b = Book(id: "b", title: "B", author: "", cover: "", app: "", link: "", focus: "facts", amount: "standard", rules: [], learned: [], waiting: 0, chapters: [c], plan: Plan(doing: "", at: 0, of: 0, stopping: false, unread: 0, unrated: false, old: false, chapters: [], about: [], across: .init(key: "", read: false, on: false, count: 0, why: "", ideas: [])))
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 600, height: 220), styleMask: [.titled], backing: .buffered, defer: false)
        window.contentView = NSHostingView(rootView: VStack(spacing: 10) { ForEach(c.notes) { NoteCard(book: b, chapter: c, note: $0, editing: .constant(nil)) } }.background { CardKeys(notes: c.notes) }.environment(model).frame(width: 600, height: 220, alignment: .top))
        window.isReleasedWhenClosed = false; window.orderFrontRegardless(); window.layoutIfNeeded(); try await Task.sleep(for: .milliseconds(200))
        func send(_ e: NSEvent?) async throws { window.sendEvent(try XCTUnwrap(e)); try await Task.sleep(for: .milliseconds(120)) }
        func key(_ k: String) async throws { try await send(.keyEvent(with: .keyDown, location: .zero, modifierFlags: [], timestamp: 0, windowNumber: window.windowNumber, context: nil, characters: k, charactersIgnoringModifiers: k, isARepeat: false, keyCode: 0)) }
        XCTAssertEqual(model.cards, ["1", "2"]); XCTAssertFalse(model.onCards)
        model.focus(c.notes[0])
        try await Task.sleep(for: .milliseconds(300)); XCTAssertTrue(model.onCards); XCTAssertEqual(model.card, "1")
        try await key("j"); XCTAssertEqual(model.card, "2"); try await key("j"); XCTAssertEqual(model.card, "2"); try await key("k"); XCTAssertEqual(model.card, "1")
        try await key(" "); XCTAssertEqual(model.cardKey?.act, .passage); try await key(" "); try await key("\r"); XCTAssertEqual(model.cardKey?.act, .comment); XCTAssertEqual(model.feedback["1"], "")
        window.close()
    }
    func testMovingUpAndDown() {
        let l = ["a", "b", "c"]
        XCTAssertEqual(l.next(1, from: "a"), "b"); XCTAssertEqual(l.next(1, from: "c"), "c"); XCTAssertEqual(l.next(-1, from: "a"), "a"); XCTAssertEqual(l.next(1, from: nil), "a"); XCTAssertEqual(l.next(-1, from: nil), "c"); XCTAssertNil([String]().next(1, from: "a"))
    }
    func testWhichVersionIsNewer() {
        for (a, b) in [("0.2.3", "0.2.2"), ("0.10.0", "0.9.9"), ("1.0", "0.9.9")] { XCTAssertTrue(Update.isNewer(a, than: b)); XCTAssertFalse(Update.isNewer(b, than: a)) }
        XCTAssertFalse(Update.isNewer("0.2.2", than: "0.2.2"))
    }
    func testOnlyTheHiddenPartIsMarked() {
        let marked = FieldText.shown("a {{c1::b}} c").runs.filter { $0.underlineStyle != nil }
        XCTAssertEqual(marked.count, 1)
    }
    @MainActor func testEditingShowsFormattingAndKeepsIt() {
        for s in ["<i>Senatus PopulusQue Romanus</i>:<br>\"The Senate and People of Rome\"", "a <b>b <i>c</i></b> d", "H<sub>2</sub>O x<sup>2</sup> <u>u</u>", "{{c1::Ann &amp; Bob::who}} 1 &lt; 2&nbsp;m", "<ul><li>kept</li></ul>", ""] {
            let t = RichField.text(s); XCTAssertEqual(RichField.html(t).replacingOccurrences(of: "</b><b>", with: ""), s)
        }
        XCTAssertEqual(RichField.text("<i>SPQR</i>:<br>x &amp; y").string, "SPQR:\nx & y"); XCTAssertEqual(RichField.html(RichField.text("\n a<br>b<br />c<br>\n")), "a<br>b<br>c")
    }
    @MainActor func testFormattingWhatIsSelected() {
        let v = RichTextView(usingTextLayoutManager: false); v.textStorage?.setAttributedString(RichField.text("see SPQR now")); v.setSelectedRange(NSRange(location: 4, length: 4))
        v.formatItalic(nil); XCTAssertEqual(RichField.html(v.attributedString()), "see <i>SPQR</i> now"); v.formatBold(nil); v.formatItalic(nil); v.formatUnderline(nil); XCTAssertEqual(RichField.html(v.attributedString()), "see <b><u>SPQR</u></b> now")
    }
    func testAttachedPictures() {
        let draft = "Which coast? [picture:a-1.jpg]", sent = "<img src=\"anki-read-picture-a-1.jpg\"> Which coast?"
        XCTAssertEqual(FieldText.pictures(draft), ["a-1.jpg"]); XCTAssertEqual(FieldText.pictures(sent), ["a-1.jpg"]); XCTAssertEqual(text(draft), "Which coast?"); XCTAssertEqual(text("[picture:a.jpg]<br>Which?"), "Which?")
        XCTAssertFalse(FieldText.hasCover(sent)); XCTAssertTrue(FieldText.hasCover("<img src=\"anki-read-readest-1.jpg\">"))
        XCTAssertEqual(FieldText.forEditing(draft), "Which coast? [picture]"); XCTAssertEqual(FieldText.fromEditing("Which coast? [picture]", picture: "a-1.jpg"), draft)
    }
    @MainActor func testPastingAScreenshot() throws {
        let c = CGContext(data: nil, width: 40, height: 20, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
        let png = try XCTUnwrap(NSBitmapImageRep(cgImage: c.makeImage()!).representation(using: .png, properties: [:])), board = NSPasteboard.withUniqueName(); defer { board.releaseGlobally() }
        var got: [Attachable] = []
        board.clearContents(); board.setData(png, forType: .png); XCTAssertTrue(Attachable.read(board, pasting: true) { got += $1 }); XCTAssertEqual(got.map(\.name), ["Picture"])
        board.setString("words", forType: .string); XCTAssertFalse(Attachable.read(board, pasting: true) { got += $1 }, "copied words are pasted as words"); XCTAssertEqual(got.count, 1)
    }
    func testPicturesAreMadeSmallAndPlain() throws {
        let c = CGContext(data: nil, width: 3000, height: 1000, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
        let png = try XCTUnwrap(NSBitmapImageRep(cgImage: c.makeImage()!).representation(using: .png, properties: [:])), p = try XCTUnwrap(Attachable.picture(png, name: "x"))
        let r = try XCTUnwrap(NSBitmapImageRep(data: p.data)); XCTAssertEqual([r.pixelsWide, r.pixelsHigh], [1600, 533]); XCTAssertEqual(p.data.first, 0xFF)
        XCTAssertGreaterThan(try XCTUnwrap(r.colorAt(x: 5, y: 5)).redComponent, 0.98, "clear is white"); XCTAssertNil(Attachable.picture(Data("no".utf8), name: "x"))
    }
}
