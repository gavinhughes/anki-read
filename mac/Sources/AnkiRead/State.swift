import Foundation

/// What the engine reports. The names match view() in engine/engine.mjs.
struct AppState: Decodable, Equatable {
    var settings: Settings, colors: [HighlightColor], ways: [Way], ready: Bool, anki: AnkiInfo, books: [Book]

    struct Settings: Decodable, Equatable {
        var ai: AI, count: Int, deck: String, types: [String], auto: Bool, style: String, highlights: Bool, mark: Bool, markColor: String, rules: [String]
        struct AI: Decodable, Equatable { var way: String, model: String, effort: String }
    }
    struct Way: Decodable, Equatable, Identifiable {
        var id: String, name: String, program: String?, signIn: String?, guide: String?, account: String?, installed: Bool, ready: Bool, used: Used?, models: [Model]
        struct Used: Decodable, Equatable { var hours: Double?, week: Double? }
        struct Model: Decodable, Equatable, Identifiable { var id: String, name: String }
    }
    struct AnkiInfo: Decodable, Equatable {
        var profile: String, types: [CardType], decks: [String]
        struct CardType: Decodable, Equatable, Identifiable { var name: String, used: Int, fields: [String], cloze: Bool; var id: String { name } }
    }
}

struct HighlightColor: Decodable, Equatable, Identifiable { var id: String, name: String, hex: String, source: String, meaning: String }

struct Book: Decodable, Equatable, Identifiable {
    var id: String, title: String, author: String, cover: String, app: String, rules: [String], waiting: Int, chapters: [Chapter]
    var inAnki: Int { chapters.reduce(0) { $0 + $1.inAnki.count } }
}

struct Chapter: Decodable, Equatable, Identifiable {
    var key: String, title: String, depth: Int, number: Int, minor: Bool, words: Int, deck: String, highlights: [Count], busy: String, problem: String, notes: [Note]
    struct Count: Decodable, Equatable { var color: String, count: Int }
    var id: String { key }
    var drafts: [Note] { notes.filter { $0.anki == nil } }
    var toSend: [Note] { drafts.filter { !$0.out } }
    var inAnki: [Note] { notes.filter { $0.anki != nil } }
}

struct Note: Decodable, Equatable, Identifiable {
    var id: String, type: String, fields: [String: String], quote: String, color: String, found: Bool, out: Bool, cards: Int
    var anki: Int?, gone: Bool?, marked: Bool?, problem: String?
}

/// A book in a reading app that hasn't been added.
struct Offer: Decodable, Identifiable { var source: String, id: String, app: String, title: String, author: String, cover: String, progress: Double, problem: String }
