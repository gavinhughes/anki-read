import AppKit
import SwiftUI
import UniformTypeIdentifiers

/// A picture or PDF to make notes from, ready for the engine.
struct Attachable: Sendable {
    var name: String, data: Data
    static let types: [UTType] = [.image, .pdf]
    private static let most = 20_000_000, side = 1600

    /// Pictures become JPEGs of a size the AI can read. That also takes out where and when a photo was taken.
    static func picture(_ data: Data, name: String) -> Attachable? {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil),
              let i = CGImageSourceCreateThumbnailAtIndex(source, 0, [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: side] as CFDictionary),
              let c = CGContext(data: nil, width: i.width, height: i.height, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return nil }
        let all = CGRect(x: 0, y: 0, width: i.width, height: i.height)
        c.setFillColor(.white); c.fill(all); c.draw(i, in: all)
        return c.makeImage().flatMap { NSBitmapImageRep(cgImage: $0).representation(using: .jpeg, properties: [.compressionFactor: 0.85]) }.map { Attachable(name: name, data: $0) }
    }
    static func file(_ url: URL) throws -> Attachable {
        let name = url.lastPathComponent, bad = EngineError("“\(name)” isn’t a picture or a PDF I can read.")
        guard let size = try? url.resourceValues(forKeys: [.fileSizeKey, .contentTypeKey]) else { throw bad }
        if size.contentType?.conforms(to: .pdf) == true {
            guard size.fileSize ?? 0 <= most else { throw EngineError("“\(name)” is too big. The limit for a PDF is 20 MB.") }
            return Attachable(name: name, data: try Data(contentsOf: url))
        }
        guard size.contentType?.conforms(to: .image) == true, let p = picture(try Data(contentsOf: url), name: name) else { throw bad }
        return p
    }

    /// What was dropped or copied, if it's something to attach. Copied words with a picture beside them are still words.
    @MainActor static func read(_ pasteboard: NSPasteboard, pasting: Bool, then: @escaping @MainActor ([URL], [Attachable]) -> Void) -> Bool {
        let urls = pasteboard.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true, .urlReadingContentsConformToTypes: types.map(\.identifier)]) as? [URL] ?? []
        if !urls.isEmpty { then(urls, []); return true }
        if pasting, pasteboard.string(forType: .string) != nil { return false }
        if let promises = pasteboard.readObjects(forClasses: [NSFilePromiseReceiver.self]) as? [NSFilePromiseReceiver], !promises.isEmpty {
            let folder = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
            try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            for p in promises { p.receivePromisedFiles(atDestination: folder, operationQueue: .main) { url, failed in if failed == nil { MainActor.assumeIsolated { then([url], []) } } } }
            return true
        }
        guard let type = pasteboard.availableType(from: [.png, .tiff]), let d = pasteboard.data(forType: type), let p = picture(d, name: "Picture") else { return false }
        then([], [p]); return true
    }
}

/// Lies over a view and takes what's dropped or pasted there, before the text under it can. Clicks go through.
struct Catcher: NSViewRepresentable {
    @Binding var over: Bool
    var take: @MainActor ([URL], [Attachable]) -> Void
    func makeNSView(context: Context) -> Net { Net() }
    func updateNSView(_ v: Net, context: Context) { v.take = take; v.show = { over = $0 } }

    final class Net: NSView {
        var take: @MainActor ([URL], [Attachable]) -> Void = { _, _ in }
        var show: (Bool) -> Void = { _ in }
        private var keys: Any?
        override init(frame: NSRect) { super.init(frame: frame); registerForDraggedTypes([.fileURL, .png, .tiff] + NSFilePromiseReceiver.readableDraggedTypes.map { .init($0) }) }
        required init?(coder: NSCoder) { nil }
        override func hitTest(_ p: NSPoint) -> NSView? { nil }
        override func draggingEntered(_ d: NSDraggingInfo) -> NSDragOperation { show(true); return .copy }
        override func draggingUpdated(_ d: NSDraggingInfo) -> NSDragOperation { .copy }
        override func draggingExited(_ d: NSDraggingInfo?) { show(false) }
        override func draggingEnded(_ d: NSDraggingInfo) { show(false) }
        override func performDragOperation(_ d: NSDraggingInfo) -> Bool { Attachable.read(d.draggingPasteboard, pasting: false, then: take) }
        override func viewDidMoveToWindow() {
            if let keys { NSEvent.removeMonitor(keys); self.keys = nil }
            guard window != nil else { return }
            keys = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self] e in
                guard let self, e.window === window, e.modifierFlags.intersection(.deviceIndependentFlagsMask).subtracting(.capsLock) == .command, e.charactersIgnoringModifiers?.lowercased() == "v" else { return e }
                // While you write somewhere else, it's meant for there.
                if let text = window?.firstResponder as? NSTextView, !convert(bounds, to: nil).contains(text.convert(text.visibleRect, to: nil)) { return e }
                return Attachable.read(.general, pasting: true, then: take) ? nil : e
            }
        }
    }
}

/// What's attached, small, each with a way to take it off again.
struct Attached: View {
    var files: [Attachment], folder: String, remove: (Attachment) -> Void
    var body: some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 54, maximum: 54), spacing: 8)], alignment: .leading, spacing: 8) {
            ForEach(files, id: \.file) { f in
                Group {
                    if f.picture, let i = NSImage(contentsOfFile: "\(folder)/\(f.file)") { Image(nsImage: i).resizable().scaledToFill() }
                    else { VStack(spacing: 3) { Image(systemName: "doc.richtext").font(.title3); Text(f.name).font(.system(size: 9)).lineLimit(1).truncationMode(.middle) }.foregroundStyle(.secondary).padding(4).frame(maxWidth: .infinity, maxHeight: .infinity).background(.quaternary.opacity(0.6)) }
                }
                .frame(width: 54, height: 54).clipShape(RoundedRectangle(cornerRadius: 8)).overlay { RoundedRectangle(cornerRadius: 8).strokeBorder(.separator) }.help(f.name).accessibilityElement().accessibilityLabel(f.name)
                .overlay(alignment: .topTrailing) {
                    Button { remove(f) } label: { Image(systemName: "xmark.circle.fill").symbolRenderingMode(.palette).foregroundStyle(.white, .black.opacity(0.65)).font(.system(size: 15)) }.buttonStyle(.plain).padding(3).help("Remove").accessibilityLabel("Remove \(f.name)")
                }
            }
        }
    }
}
