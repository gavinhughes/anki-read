# Anki Read

## Keep the website and the app in sync

The website is `docs/`, live at https://gavinhughes.github.io/anki-read/ and updated by every push to master. It has a working copy of the app in it (`docs/app.js`, `docs/app.css`). When either one changes, bring the other up to date in the same piece of work, without asking first. Ask only if there's a real conflict, such as the two promising different things and it isn't clear which is right.

- **The app changed:** update the copy of it, the site's text and the README. `npm test` fails if the app's words, prompts or icon aren't on the site, but not for a new layout or behavior: compare those with the Swift views. `suggest` in `docs/app.js` is a copy of the one in `engine/amount.mjs`.
- **The site promises something new:** make sure the released app does it.
- **Order:** the download button gives people the latest release, so push site changes about a new feature together with the release that has it.
- Sample books on the site are in the public domain and quoted word for word. Never use anyone's own books, highlights or cards.
