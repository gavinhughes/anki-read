import Foundation

/// What the engine reports. The names match view() in engine/engine.mjs.
struct AppState: Decodable, Equatable {
    var settings: Settings, colors: [HighlightColor], ways: [Way], ready: Bool, anki: AnkiInfo, books: [Book]

    struct Settings: Decodable, Equatable {
        var ai: AI, amount: String, deck: String, types: [String], auto: Bool, style: String, highlights: Bool, mark: Bool, markColor: String, rules: [String], prompts: [String: String], defaultPrompts: [String: String]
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
    var id: String, title: String, author: String, cover: String, app: String, focus: String, amount: String, rules: [String], waiting: Int, chapters: [Chapter]
    /// The focus says which prompt is used: "story" for fiction, "facts" for nonfiction, "custom" for only the rules, or empty until the AI or the person says. The rules are the lines of the book’s custom prompt. The amount says how many notes to suggest for its chapters: "few", "standard" or "many".
    var story: Bool { focus == "story" }
    var inAnki: Int { chapters.reduce(0) { $0 + $1.inAnki.count } }
}

struct Chapter: Decodable, Equatable, Identifiable {
    var key: String, title: String, depth: Int, number: Int, minor: Bool, excluded: Bool?, words: Int, density: String?, suggested: Int, deck: String, highlights: [Count], busy: String, problem: String, notes: [Note]
    struct Count: Decodable, Equatable { var color: String, count: Int }
    var id: String { key }
    /// Density is "low", "medium" or "high", or nil before the book has been looked at. Suggested is how many notes it deserves.
    /// Left out of the list. Excluded is nil for a section that's plainly a chapter. One with notes always shows.
    var hidden: Bool { excluded == true && notes.isEmpty }
    /// Not a chapter, but notes about the book itself.
    var about: Bool { key == "about" }
    /// Writing notes, or changing one of them.
    var working: Bool { !busy.isEmpty || notes.contains(where: \.busy) }
    var drafts: [Note] { notes.filter { $0.anki == nil } }
    var toSend: [Note] { drafts.filter { !$0.out } }
    var inAnki: [Note] { notes.filter { $0.anki != nil } }
}

struct Note: Decodable, Equatable, Identifiable {
    var id: String, type: String, fields: [String: String], quote: String, color: String, found: Bool, out: Bool, cards: Int, busy: Bool
    var anki: Int?, gone: Bool?, marked: Bool?, problem: String?
    /// Where it isn't plain, whether the AI knows it to be a fact: "confirmed", "unsure", or "story" if it isn’t about the real world. Nil if you’ve changed the words since.
    var truth: String?
    /// For a note about the book itself, what it's about: "cover", "authors" or "date".
    var part: String?
    /// What you said about it that hasn't been acted on yet, and the rule the AI took from what you said last.
    var said: String?, learned: String?
}

/// A book in a reading app that hasn't been added.
struct Offer: Decodable, Identifiable { var source: String, id: String, app: String, title: String, author: String, cover: String, progress: Double, problem: String }
