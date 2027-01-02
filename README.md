<img src="assets/icon.svg" width="64" height="64" alt="">

# Anki Read

A Mac app that turns the chapters you read into [Anki](https://apps.ankiweb.net) notes. Finish a chapter, press Create, look over the drafts, and add the good ones to Anki.

- **Your card types.** It uses the note types you already have and learns your style from notes you've written.
- **Your highlights.** Say what each color means: always make a note, of interest, already in Anki, or ignore. Blue means always, until you change it. Or turn highlights off.
- **Instructions as you read.** Start a note on a highlight with `ar:` and say what you want, such as `ar: make this a cloze`. The passage becomes a note made that way, whatever its color. You can choose another start than `ar:` in Settings.
- **Room for second thoughts.** Go back to a chapter and highlight more in blue, and one button writes notes from just those. Or type what else you want to remember in the sidebar, paste a screenshot, or drop in pictures and PDFs, and they become notes too. A picture goes on the card when the question needs it.
- **Your say.** Edit a draft, add it to Anki by itself, skip it, delete it, rewrite it as another card type, or ask for more. Notes already in Anki open there with one click. Tell the AI what to change ("nothing in Latin") and it remembers, for this book or for every book. What it has learned is in a window of its own, where you can reword it or delete it. What you wrote yourself always comes first, and it never changes that.
- **No mouse needed.** Tab goes from your books to the chapters to the cards, and the arrow keys or J and K move up and down. On a card, press Return to comment, Space to see its passage, E to edit, S to skip, A to add it to Anki or Delete to delete it.
- **Fix a card while you review.** With the add-on, an Anki Read button sits beside Edit when you review a note from here. Click it or press Shift+R, which you can change in the add-on’s settings. It opens the note in Anki Read. Say what's wrong, look over the new version, and send it back, along with any notes it was split into. You can ask for another card type too, and choose whether the card keeps its review history. You're then back in Anki, where the card keeps its place in your reviews. The AI learns from what you said.
- **Backed by the book.** Each note shows the passage it comes from.
- **A whole book at once.** For a book you've read before, or to get ahead: the AI reads the chapters you choose and plans what's worth remembering from the whole book. Each chapter gets a number of notes and a reason, and one that's only filler gets none. It adds a few ideas that build over several chapters, which no chapter says by itself. Change the coverage, a chapter's number, or what you want from the book, and only then are the notes written. If your plan reaches its limit, it goes on later from where it stopped.
- **As many notes as the chapter deserves.** It suggests a number for each chapter from its length and its information density: how many different names, numbers and specialized words it has for its length. Choose the coverage for every book or for one, in five steps from the gist to everything, and change the number in any chapter.
- **Fiction and nonfiction.** For fiction you get a few notes on the gist of each chapter, and any that offer a real fact say whether the AI can confirm it. For nonfiction you get facts, ideas and causes. The AI picks which, and leaves out sections like the index. You can change both, and give any book a custom prompt of its own.
- **The book itself.** Notes on who wrote it, when it was first published, and its cover.
- **Good cards by default.** The prompts follow well-known advice for writing Anki cards. You can read and change them in Settings.
- **Progress you can see.** Passages turn purple in your book once they're in Anki. Pick another color, or turn it off.
- **The AI you already have.** Your ChatGPT, Claude or Google plan, or an OpenRouter key.

Each chapter gets a deck of its own, `Readest::Book::01 Chapter` unless you choose another pattern for your next books in Settings. Rename or move decks in Anki as you like, and new notes follow, for that book and for the next ones. Call `Readest` `_Readest`, say, to have it above the decks that start with a letter. A note you move to another deck says where it is, and one you delete in Anki is gone here too. Deleting it here deletes it in Anki. To find a note, search all of a book’s notes at once (⌘F).

## Get it

**[Download Anki Read](https://github.com/gavinhughes/anki-read/releases/latest/download/Anki-Read.dmg)** for Macs with Apple silicon (M1 or later) and macOS 14 or later.

1. Open `Anki-Read.dmg` and drag Anki Read to Applications.
2. Open Anki Read. The app isn't notarized by Apple yet, so macOS says it can't check it. Choose Done.
3. Open System Settings > Privacy & Security, scroll down, and choose Open Anyway. You only do this once for each version.
4. In Anki, choose Tools > Add-ons > Get Add-ons, enter `2055492159` to install AnkiConnect, and restart Anki.
5. In Anki Read, open Settings (⌘,) and choose your AI.
6. Press ⌘N to add a book from Readest, pick a chapter you've read, and press Create.
7. If you want the button that opens a card in Anki Read while you review, choose Settings > Cards > Add to Anki, then restart Anki.

When there’s a new version, Anki Read says so as it opens. To find out, it asks GitHub for the number of the latest release, and sends nothing about you or your books.

To update, download it again and replace the app. Your drafts and settings stay. This is an early version, so if something doesn't work, please [open an issue](https://github.com/gavinhughes/anki-read/issues). [All versions](https://github.com/gavinhughes/anki-read/releases)

## What you need

- macOS 14 or later
- [Readest](https://readest.com), with books in EPUB format. Copy-protected books can't be read.
- [Anki](https://apps.ankiweb.net) with the [AnkiConnect](https://ankiweb.net/shared/info/2055492159) add-on
- An AI, any one of these:

| | What it takes |
|---|---|
| ChatGPT plan | Choose Continue with ChatGPT in Settings, and sign in. Nothing to install. |
| Claude plan | [Claude Code](https://code.claude.com/docs/en/setup), installed and signed in |
| Google plan | Google's [Antigravity program](https://antigravity.google/docs/cli-install) (`agy`), installed and signed in |
| OpenRouter | A [key](https://openrouter.ai), paid for by use |

No plan is used until you choose it. When a plan reaches its limit the app stops; it never moves on to another way that costs money. Whether ChatGPT may go on to use credits you've bought is a setting in ChatGPT.

## Your data

The AI you choose is sent the prompt, the book's custom prompt, the chapter, your highlights in it, what you suggest, attach or ask it to change, your rules, what it has learned from your comments, with those comments and the notes they were about, and some of your Anki notes as examples of your style. Settings > Cards limits those examples to one deck, or to none. When you add a book, the AI is sent its title, author and list of sections, to tell whether it's fiction and which sections to leave out. Nothing is sent anywhere else.

Drafts and settings are in `~/Library/Application Support/Anki Read`. So is your ChatGPT sign-in, in a file only you can read; signing out in Settings ends it. An OpenRouter key is kept in the Mac's Keychain.

Coloring passages is on, in purple, until you change it under Settings > Highlights. When only part of a highlight is in a note, those sentences change and the rest keep their color. It changes Readest's own file for that book, and shows the next time you open the book. If it's open now, close it and open it again, or press Reopen Book, which quits Readest and opens the book again. The app keeps copies of the file from before the last 10 changes in `Readest backups`, next to the drafts.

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
| `engine/amount.mjs` | How many notes to suggest for a chapter |
| `engine/plan.mjs` | Planning a whole book: what the AI is asked, and which chapters are in it |
| `engine/engine.mjs` | Books, drafts, rules and settings |
| `engine/cards.mjs` | What the AI is asked, and what's accepted from it |
| `engine/prompt.mjs` | The default prompts: how notes should be written |
| `engine/epub.mjs` | Chapters, and finding a passage in the book |
| `engine/anki.mjs` | Anki |
| `addon/` | The add-on for Anki, which opens `anki-read://note/` and the note's ID. It's packed into the app |
| `engine/sources/readest.mjs` | Readest |

**To add another reading app,** write a file like `engine/sources/readest.mjs`. The comment at its top lists what it has to provide. Then add it to `sources` in `main.mjs`.

## License

MIT. `engine/vendor/epubcfi.js` is from [foliate-js](https://github.com/johnfactotum/foliate-js), also MIT. Anki Read isn't affiliated with Anki, Readest, Anthropic, Google or OpenRouter.
