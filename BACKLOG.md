# Backlog

## Not tried yet

- [ ] Sign in with a real ChatGPT account. The release page says this hasn't been tried.
- [ ] See how the app looks on macOS 14 and 15.
- [ ] Install the DMG on a Mac other than the one it's built on.
- [ ] Take a screenshot to the clipboard (⌃⇧⌘4) and paste it beside a chapter.
- [ ] Drag a picture into the sidebar by hand, from Finder, a browser and Photos.
- [ ] Write a note that starts with `ar:` in Readest, and make a note from it.
- [ ] Press Reopen Book while a book is open in Readest.

## To decide

- [ ] One box for telling the AI something about a chapter, in the right sidebar, instead of Suggest Notes there and "Tell the AI what to change" under the cards. It would both add and change notes, and say what it did, such as "Added 2, changed 1". Against it: the AI could change a draft you liked when you only wanted more, and hiding the sidebar would hide the box.

## Later

- [ ] Put the add-on for Anki on AnkiWeb, so people can find it there and Anki keeps it up to date. Until then it comes with the app, and a newer one has to be added again from Settings.
- [ ] Notarize the app, so macOS opens it without a trip to Privacy & Security. Needs a paid Apple Developer account.
- [ ] A version for Intel Macs.
- [ ] Image occlusion: paste a diagram or map, and get cards that each hide one of its labels. The AI could suggest what to hide, for you to adjust. Two card types to look at: the Image Occlusion Enhanced add-on's, which needs a drawn mask for each card, and Anki's own Image Occlusion, which keeps the shapes as text. Both are left out of the card types for now (`engine/anki.mjs`).
- [ ] Learning history in the plan for a whole book. Most useful first: leave out what you already have in other decks. That means sending some of those notes to the AI, so it should be a choice. What you forget often says more about how a card is written than about what matters, so it's a weaker guide.
- [ ] Shared plans, so a popular book is read by the AI once and not once for each person. Only the ideas and how much they matter, never the book's text, your highlights or your prompt. Could start as files people add to a public GitHub repository, with no server. To settle first: whether a detailed list of a book's ideas may be published, and how to tell that two people have the same edition.
- [ ] Books from other reading apps.
- [ ] PDFs.
