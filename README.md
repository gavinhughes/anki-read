<img src="assets/icon.svg" width="64" height="64" alt="">

# Anki Read

A Mac app that turns the chapters you read into [Anki](https://apps.ankiweb.net) notes. Finish a chapter, press Create, look over the drafts, and add the good ones to Anki.

- **Your card types.** It uses the note types you already have and learns your style from notes you've written.
- **Your highlights.** Say what each color means: always make a note, of interest, already in Anki, or ignore. Or turn highlights off.
- **Your say.** Edit a draft, leave it out, rewrite it as another card type, or ask for more. Tell the AI what to change ("nothing in Latin") and it remembers, for this book or for every book.
- **Backed by the book.** Each note shows the passage it comes from.
- **Progress you can see.** If you like, passages change color in your book once they're in Anki.
- **The AI you already have.** Your Claude or Google plan, or an OpenRouter key.

Each chapter gets a deck of its own, `Readest::Book::01 Chapter` unless you change it.

## What you need

- A Mac with macOS 14 or later
- [Readest](https://readest.com), with books in EPUB format. Copy-protected books can't be read.
- Anki with the [AnkiConnect](https://ankiweb.net/shared/info/2055492159) add-on: in Anki, choose Tools > Add-ons > Get Add-ons, enter `2055492159`, and restart Anki
- One of: [Claude Code](https://claude.com/claude-code) signed in to your plan, Google's Antigravity program (`agy`) signed in to yours, or an [OpenRouter](https://openrouter.ai) key

No plan is used until you choose it in Settings. At a plan's limit the app stops; it never moves on to something that costs money.

## Your data

The AI you choose is sent the chapter, your highlights in it, your rules, and some of your Anki notes as examples of your style. Settings > Cards limits those examples to one deck, or to none. Nothing is sent anywhere else.

Drafts and settings are in `~/Library/Application Support/Anki Read`. An OpenRouter key is kept in the Mac's Keychain.

Coloring passages is off until you turn it on. It changes Readest's own file for that book, so it waits until Readest is closed, and it keeps copies of the file from before the last 10 changes in `Readest backups`, next to the drafts.

## Build it

You need Xcode and Node 26 or later. The AI connection is a separate package, [own-ai](https://github.com/gavinhughes/own-ai), in a folder next to this one.

```sh
git clone https://github.com/gavinhughes/own-ai
git clone https://github.com/gavinhughes/anki-read
cd anki-read
npm install --install-links
mac/build.sh        # makes mac/build/Anki Read.app
npm test
cd mac && swift test
```

The tests use made-up books and notes, and never reach a real AI, Anki or Readest.

## How it's put together

The app in `mac/` is only the screens. It runs the engine, `main.mjs`, with the copy of Node inside it, and they talk in lines of JSON, so nothing listens on the network.

| File | What it does |
|---|---|
| `engine/engine.mjs` | Books, drafts, rules and settings |
| `engine/cards.mjs` | What the AI is asked, and what's accepted from it |
| `engine/epub.mjs` | Chapters, and finding a passage in the book |
| `engine/anki.mjs` | Anki |
| `engine/sources/readest.mjs` | Readest |

**To add another reading app,** write a file like `engine/sources/readest.mjs`. The comment at its top lists what it has to provide. Then add it to `sources` in `main.mjs`.

## License

MIT. `engine/vendor/epubcfi.js` is from [foliate-js](https://github.com/johnfactotum/foliate-js), also MIT. Anki Read isn't affiliated with Anki, Readest, Anthropic, Google or OpenRouter.
