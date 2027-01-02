import Foundation

/// What the engine reports. The names match view() in engine/engine.mjs.
struct AppState: Decodable, Equatable {
    var settings: Settings, colors: [HighlightColor], ways: [Way], ready: Bool, anki: AnkiInfo, files: String, books: [Book]

    struct Settings: Decodable, Equatable {
        var ai: AI, amount: String, deck: String, types: [String], auto: Bool, style: String, highlights: Bool, mark: Bool, markColor: String, ask: String, rules: [String], learned: [Learned], prompts: [String: String], defaultPrompts: [String: String]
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
    var id: String, title: String, author: String, cover: String, app: String, link: String, focus: String, amount: String, rules: [String], learned: [Learned], waiting: Int, chapters: [Chapter], plan: Plan
    /// The focus says which prompt is used: "story" for fiction, "facts" for nonfiction, "custom" for only the rules, or empty until the AI or the person says. The rules are the lines of the book’s custom prompt. The amount is its coverage: how much of it becomes notes.
    var story: Bool { focus == "story" }
    var inAnki: Int { chapters.reduce(0) { $0 + $1.inAnki.count } }
    var hasNotes: Bool { chapters.contains { !$0.notes.isEmpty } }
}

struct Chapter: Decodable, Equatable, Identifiable {
    var key: String, title: String, depth: Int, number: Int, minor: Bool, excluded: Bool?, words: Int, density: String?, suggested: Int, planned: Int, added: Int, deck: String, highlights: [Count], busy: String, problem: String, learned: Learned.Shown?, attached: [Attachment], notes: [Note]
    struct Count: Decodable, Equatable { var color: String, count: Int }
    var id: String { key }
    /// Density is "low", "medium" or "high", or nil before the book has been looked at. Suggested is how many notes it deserves.
    /// Planned is how many of them are in the plan for the whole book and haven't been written.
    /// Left out of the list. Excluded is nil for a section that's plainly a chapter. One with notes always shows.
    var hidden: Bool { excluded == true && notes.isEmpty }
    /// Added is how many highlights must become a note and haven't, from going back to a chapter that has notes.
    /// Not a chapter, but notes about the book itself.
    var about: Bool { key == "about" }
    /// Writing notes, or changing one of them.
    var working: Bool { !busy.isEmpty || notes.contains(where: \.busy) }
    var drafts: [Note] { notes.filter { $0.anki == nil } }
    var toSend: [Note] { drafts.filter { !$0.out } }
    var inAnki: [Note] { notes.filter { $0.anki != nil } }
}

/// What the AI found worth remembering in a whole book, and how much of it becomes notes.
struct Plan: Decodable, Equatable {
    /// What's being done now, such as "Reading", or empty, and how many of the chapters are done.
    var doing: String, at: Int, of: Int, stopping: Bool
    /// How many chapters are ticked but haven't been read, whether any haven't been compared with the others, and whether the custom prompt has changed since.
    var unread: Int, unrated: Bool, old: Bool, chapters: [Row]
    /// What there can still be notes about on the page about the book itself, and whether each is ticked.
    var about: [Part]
    /// Ideas about the whole book, which go with those.
    var across: Row
    struct Part: Decodable, Equatable { var part: String, on: Bool }
    /// On is whether it's ticked. Count is how many notes it gets. The ideas are those that haven't become notes.
    struct Row: Decodable, Equatable { var key: String, read: Bool, on: Bool, count: Int, why: String, ideas: [Idea] }
    struct Idea: Decodable, Equatable { var idea: String, chosen: Bool }
    var busy: Bool { !doing.isEmpty }
    var count: Int { chapters.reduce(0) { $0 + $1.count } + about.count(where: \.on) + across.count }
}

struct Note: Decodable, Equatable, Identifiable {
    var id: String, type: String, fields: [String: String], quote: String, color: String, found: Bool, out: Bool, cards: Int, busy: Bool
    var anki: Int?, marked: Bool?, problem: String?
    /// The deck it’s in now, if you moved it in Anki.
    var moved: String?
    /// Where it isn't plain, whether the AI knows it to be a fact: "confirmed", "unsure", or "story" if it isn’t about the real world. Nil if you’ve changed the words since.
    var truth: String?
    /// For a note about the book itself, what it's about: "cover", "authors" or "date".
    var part: String?
    /// The picture or PDF it was made from, if it's from one you attached.
    var attached: Attachment?
    /// What the AI would change in it, if it's in Anki.
    var update: Update?
    /// The fields that change, the notes split off from it, and which of its cards would have no question any more, by their place from 0.
    /// If it's to be another type of note, that type and all its fields.
    struct Update: Decodable, Equatable { var fields: [String: String], split: [Split], loses: [Int], type: String? }
    struct Split: Decodable, Equatable, Identifiable { var id: String, type: String, fields: [String: String] }
    /// What you said about it that hasn't been acted on yet, and what the AI learned from what you said last.
    var said: String?, learned: Learned.Shown?
}

/// Something the AI learned from your comments, and the comments it came from. Against is the line you wrote yourself that says otherwise.
struct Learned: Decodable, Equatable, Identifiable {
    var id: String, rule: String, from: [From], against: String?
    struct From: Decodable, Equatable { var said: String, before: Words?, after: [Words]? }
    struct Words: Decodable, Equatable { var type: String, fields: [String: String] }
    /// What's shown where you commented. The rule is empty if there was nothing to learn.
    struct Shown: Decodable, Equatable { var rule: String, against: String? }
}

/// A picture or PDF you attached. The file is in the folder the state calls files.
struct Attachment: Decodable, Equatable { var file: String, name: String; var picture: Bool { file.hasSuffix(".jpg") } }

/// A book in a reading app that hasn't been added.
struct Offer: Decodable, Identifiable { var source: String, id: String, app: String, title: String, author: String, cover: String, progress: Double, problem: String }
