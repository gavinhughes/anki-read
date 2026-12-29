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
    func testOnlyTheHiddenPartIsMarked() {
        let marked = FieldText.shown("a {{c1::b}} c").runs.filter { $0.underlineStyle != nil }
        XCTAssertEqual(marked.count, 1)
    }
    func testLineBreaksSurviveEditing() { XCTAssertEqual(FieldText.fromEditing(FieldText.forEditing("a<br>b<br />c") + "\n"), "a<br>b<br>c") }
}
