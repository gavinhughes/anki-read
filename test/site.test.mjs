// The website (docs/) shows the app and has a copy of it to try. These fail when the app changes and the site doesn't.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { PROMPTS } from '../engine/prompt.mjs'

const read = f => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), site = f => read(`docs/${f}`)

test('the website has the app’s own prompts and icon', () => {
  assert.equal(vm.runInNewContext(`${site('books.js')};JSON.stringify(PROMPTS)`), JSON.stringify(PROMPTS))
  assert.equal(site('icon.svg'), read('assets/icon.svg'))
})

// What the copy on the website leaves out: anything about signing in, Anki being closed, or something going wrong.
const LEFT_OUT = [
  'Something went wrong', 'Start Again', 'Try Again', 'Deleted in Anki', 'Check this one', 'Open Anki to see your card types.', 'Choose Your AI…', 'Choose…',
  'OpenRouter key', 'Signed in', 'Sign Out', 'Continue with ChatGPT', 'Use Another Account', 'Finish in your browser', 'Use your ChatGPT plan',
]

test('the app’s words are on the website too', () => {
  const page = site('app.js') + site('books.js'), missing = []
  for (const f of ['MainView', 'ChapterPage', 'BookSettings', 'SettingsView']) {
    for (const [, words] of read(`mac/Sources/AnkiRead/${f}.swift`).matchAll(/\b(?:Button|Label|Toggle|Picker|Section|Text|TextField|LabeledContent)\("((?:[^"\\]|\\[^(])+)"/g)) if (!page.includes(words) && !LEFT_OUT.includes(words)) missing.push(words)
  }
  assert.deepEqual(missing, [], 'Update docs/app.js, or add these to LEFT_OUT if the copy shouldn’t have them.')
})
