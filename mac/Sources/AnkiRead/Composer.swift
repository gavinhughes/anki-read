import SwiftUI

/// Text you can write in. It's as tall as what's in it, up to a limit, and only then scrolls.
struct TextArea: View {
    var prompt = "", label: String
    @Binding var text: String
    var lines: ClosedRange<Int>
    @State private var height: CGFloat = 0
    private static let line = NSLayoutManager().defaultLineHeight(for: .preferredFont(forTextStyle: .body))
    private var most: CGFloat { CGFloat(lines.upperBound) * Self.line }
    var body: some View {
        // The same words, unseen, say how tall it has to be.
        Text(text.isEmpty ? prompt : text.hasSuffix("\n") ? text + " " : text)
            .foregroundStyle(.tertiary).opacity(text.isEmpty ? 1 : 0).accessibilityHidden(true)
            .fixedSize(horizontal: false, vertical: true).onGeometryChange(for: CGFloat.self) { $0.size.height } action: { height = $0 }
            .padding(.horizontal, 5).frame(maxWidth: .infinity, alignment: .leading)
            .frame(height: min(max(height, CGFloat(lines.lowerBound) * Self.line), most), alignment: .top).clipped().allowsHitTesting(false)
            .overlay { TextEditor(text: $text).scrollContentBackground(.hidden).scrollIndicators(height > most ? .automatic : .never).scrollDisabled(height <= most).accessibilityLabel(label) }
            .font(.body)
    }
}

extension View {
    /// The rounded box that text is written in.
    func textBox() -> some View {
        padding(10).background(Color(nsColor: .textBackgroundColor), in: RoundedRectangle(cornerRadius: 14)).overlay { RoundedRectangle(cornerRadius: 14).strokeBorder(.separator) }
    }
}

/// A box to write to the AI in, with its button inside. Return sends and Shift-Return starts a new line, unless what's written is a list: then it takes Command-Return to send.
struct Composer<Options: View>: View {
    var prompt: String, label: String, action: String
    @Binding var text: String
    var lines: ClosedRange<Int>
    var list = false, writing = false, ready: Bool
    /// Shown above the text, such as what's attached.
    var top: AnyView? = nil
    var focus: FocusState<Bool>.Binding
    var send: () -> Void
    @ViewBuilder var options: () -> Options
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            top
            TextArea(prompt: prompt, label: label, text: $text, lines: lines).focused(focus).disabled(writing)
                .onKeyPress(keys: [.return]) { k in
                    guard k.modifiers.contains(.command) || !list && k.modifiers.isDisjoint(with: [.shift, .option]) else { return .ignored }
                    if ready { send() }
                    return .handled
                }
            HStack(spacing: 10) {
                HStack(spacing: 10) { options() }.frame(maxWidth: .infinity, alignment: .leading)
                if writing { ProgressView().controlSize(.small).frame(width: 28, height: 28).accessibilityLabel("Writing…") }
                else {
                    Button(action: send) { Image(systemName: "arrow.up").font(.system(size: 13, weight: .bold)).foregroundStyle(ready ? .white : .secondary).frame(width: 28, height: 28).background(ready ? AnyShapeStyle(Color.accentColor) : AnyShapeStyle(.quaternary), in: Circle()).contentShape(Circle()) }
                        .buttonStyle(.plain).disabled(!ready).accessibilityLabel(action).help("\(action) (\(list ? "⌘Return" : "Return"))")
                }
            }
        }.textBox().contentShape(Rectangle()).onTapGesture { focus.wrappedValue = true }
    }
}
