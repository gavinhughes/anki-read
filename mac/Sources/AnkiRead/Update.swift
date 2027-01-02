import Foundation

/// Looks for a newer version of the app among its releases on GitHub.
enum Update {
    static let page = URL(string: "https://github.com/gavinhughes/anki-read/releases/latest")!
    static let mine = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""
    /// The number of the newest version, such as 0.3.0. Nothing about you or your books is sent.
    static func newest() async throws -> String {
        struct Release: Decodable { var tag_name: String }
        let from = ProcessInfo.processInfo.environment["ANKI_READ_RELEASE"].flatMap(URL.init) ?? URL(string: "https://api.github.com/repos/gavinhughes/anki-read/releases/latest")!
        let (d, _) = try await URLSession.shared.data(for: URLRequest(url: from, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 5))
        return String(try JSONDecoder().decode(Release.self, from: d).tag_name.trimmingPrefix("v"))
    }
    static func isNewer(_ a: String, than b: String) -> Bool { a.compare(b, options: .numeric) == .orderedDescending }
}
