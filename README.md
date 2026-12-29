<img src="assets/icon.svg" width="64" height="64" alt="">

# Anki Read

A Mac app that turns the chapters you read into [Anki](https://apps.ankiweb.net) notes. Finish a chapter, press Create, look over the drafts, and add the good ones to Anki.

- **Your card types.** It uses the note types you already have and learns your style from notes you've written.
- **Your highlights.** Say what each color means: always make a note, of interest, already in Anki, or ignore. Or turn highlights off.
- **Your say.** Edit a draft, leave it out, rewrite it as another card type, or ask for more. Tell the AI what to change ("nothing in Latin") and it remembers, for this book or for every book.
- **Backed by the book.** Each note shows the passage it comes from.
- **Progress you can see.** If you like, passages change color in your book once they're in Anki.
- **The AI you already have.** Your ChatGPT, Claude or Google plan, or an OpenRouter key.

Each chapter gets a deck of its own, `Readest::Book::01 Chapter` unless you change it.

## Get it

Download `Anki-Read.dmg` from [Releases](https://github.com/gavinhughes/anki-read/releases), open it, and drag Anki Read to Applications. It's for Macs with Apple silicon (M1 or later).

The app isn't notarized by Apple yet, so the first time you open it, macOS says it can't check it. Choose Done, open System Settings > Privacy & Security, scroll down, and choose Open Anyway. You only do this once.

## What you need

- macOS 14 or later
- [Readest](https://readest.com), with books in EPUB format. Copy-protected books can't be read.
- Anki with the [AnkiConnect](https://ankiweb.net/shared/info/2055492159) add-on: in Anki, choose Tools > Add-ons > Get Add-ons, enter `2055492159`, and restart Anki
- An AI, any one of these:

| | What it takes |
|---|---|
| ChatGPT plan | Choose Continue with ChatGPT in Settings, and sign in. Nothing to install. |
| Claude plan | [Claude Code](https://code.claude.com/docs/en/setup), installed and signed in |
| Google plan | Google's [Antigravity program](https://antigravity.google/docs/cli-install) (`agy`), installed and signed in |
| OpenRouter | A [key](https://openrouter.ai), paid for by use |

No plan is used until you choose it. When a plan reaches its limit the app stops; it never moves on to another way that costs money. Whether ChatGPT may go on to use credits you've bought is a setting in ChatGPT.

## Your data

The AI you choose is sent the chapter, your highlights in it, your rules, and some of your Anki notes as examples of your style. Settings > Cards limits those examples to one deck, or to none. Nothing is sent anywhere else.

Drafts and settings are in `~/Library/Application Support/Anki Read`. So is your ChatGPT sign-in, in a file only you can read; signing out in Settings ends it. An OpenRouter key is kept in the Mac's Keychain.

Coloring passages is off until you turn it on. It changes Readest's own file for that book, and shows the next time you open the book. If the book is open, close it first; Readest itself can stay open. The app keeps copies of the file from before the last 10 changes in `Readest backups`, next to the drafts.

## Build it

You need Xcode and Node 26 or later. The AI connection is a separate package, [own-ai](https://github.com/gavinhughes/own-ai), in a folder next to this one.

```sh
git clone https://github.com/gavinhughes/own-ai
git clone https://github.com/gavinhughes/anki-read
cd anki-read
npm install --install-links
mac/build.sh        # makes mac/build/Anki Read.app
mac/dmg.sh          # makes mac/build/Anki-Read.dmg
npm test
cd mac && swift test
```

The tests use made-up books and notes, and never reach a real AI, Anki or Readest.

## How it's put together

The app in `mac/` is only the screens. It runs the engine, `main.mjs`, with the copy of Node inside it, and they talk in lines of JSON, so nothing listens on the network, except for a moment on this Mac only while you sign in to ChatGPT.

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
