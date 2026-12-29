import Foundation

struct EngineError: LocalizedError {
    var errorDescription: String?
    init(_ s: String) { errorDescription = s }
}

/// Runs the engine that ships inside the app and talks to it in lines of JSON (see main.mjs).
final class Engine: @unchecked Sendable {
    var onState: (@Sendable (Data) -> Void)?
    var onOpen: (@Sendable (URL) -> Void)?
    var onStop: (@Sendable () -> Void)?

    private let process = Process(), input = Pipe(), output = Pipe(), lock = NSLock()
    private var waiting: [Int: CheckedContinuation<Data, Error>] = [:], last = 0, buffer = Data(), stopped = false

    init(node: URL, script: URL) {
        process.executableURL = node; process.arguments = [script.path]
        process.environment = ProcessInfo.processInfo.environment.filter { !$0.key.hasPrefix("NODE_") }
        process.standardInput = input; process.standardOutput = output
    }
    func start(key: String) throws {
        output.fileHandleForReading.readabilityHandler = { [weak self] h in
            let d = h.availableData
            if d.isEmpty { h.readabilityHandler = nil } else { self?.heard(d) }
        }
        process.terminationHandler = { [weak self] _ in self?.ended() }
        try process.run()
        try write(["key": key])
    }
    /// Closing its input tells the engine to stop, so it also stops if the app crashes.
    func stop() { try? input.fileHandleForWriting.close() }

    /// Asks the engine to do something, and gives its answer as JSON.
    @discardableResult func call(_ name: String, _ args: [Any] = []) async throws -> Data {
        try await withCheckedThrowingContinuation { c in
            let id: Int? = lock.withLock { if stopped { return nil }; last += 1; waiting[last] = c; return last }
            guard let id else { return c.resume(throwing: EngineError("The engine isn’t running.")) }
            do { try write(["id": id, "call": name, "args": args]) }
            catch { lock.withLock { waiting.removeValue(forKey: id) }?.resume(throwing: error) }
        }
    }
    private func write(_ o: [String: Any]) throws {
        let line = try JSONSerialization.data(withJSONObject: o) + Data("\n".utf8)
        try input.fileHandleForWriting.write(contentsOf: line)
    }
    private func heard(_ d: Data) {
        let lines: [Data] = lock.withLock {
            buffer.append(d)
            var l: [Data] = []
            while let n = buffer.firstIndex(of: 10) { l.append(Data(buffer[buffer.startIndex..<n])); buffer = Data(buffer[buffer.index(after: n)...]) }
            return l
        }
        for line in lines {
            guard let o = try? JSONSerialization.jsonObject(with: line) as? [String: Any] else { continue }
            if let s = o["state"], let d = try? JSONSerialization.data(withJSONObject: s) { onState?(d) }
            if let u = (o["open"] as? String).flatMap(URL.init(string:)) { onOpen?(u) }
            guard let id = o["id"] as? Int, let c = lock.withLock({ waiting.removeValue(forKey: id) }) else { continue }
            if let e = o["error"] as? String { c.resume(throwing: EngineError(e)) }
            else { c.resume(returning: (try? JSONSerialization.data(withJSONObject: o["result"] ?? NSNull(), options: .fragmentsAllowed)) ?? Data()) }
        }
    }
    private func ended() {
        let left = lock.withLock { stopped = true; let l = Array(waiting.values); waiting = [:]; return l }
        left.forEach { $0.resume(throwing: EngineError("The engine stopped.")) }
        onStop?()
    }
}
