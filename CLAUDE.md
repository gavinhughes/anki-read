# Anki Read

## Update the website only with a new DMG

The website is `docs/`, live at https://gavinhughes.github.io/anki-read/ and updated by every push to master. It has a working copy of the app in it (`docs/app.js`, `docs/app.css`). Leave it alone while working on the app. When a new DMG is released, bring it up to date with everything that changed since the last one, without asking first. Ask only if there's a real conflict, such as the two promising different things and it isn't clear which is right.

- **At a release:** update the copy of the app and the site's text, and push them together with the release, since the download button gives people the latest one. `npm run test:site`, which `mac/dmg.sh` runs first, fails if the app's words, prompts or icon aren't on the site, but not for a new layout or behavior: compare those with the Swift views. `suggest` in `docs/app.js` is a copy of the one in `engine/amount.mjs`.
- **The site promises something new:** make sure the released app does it.
- Sample books on the site are in the public domain and quoted word for word. Never use anyone's own books, highlights or cards.
