// Runs the engine for the Mac app, which starts this file and talks to it in lines of JSON.
// In: first { key }, the OpenRouter key from the Keychain, then { id, call, args }. Out: { id, result } or { id, error }, { state } after every change, and { open }, a page for the browser.
// Nothing listens on the network (own-ai does on this Mac, while the person signs in to ChatGPT), and the engine stops when the app does.
import path from 'node:path'
import readline from 'node:readline'
import { OwnAI } from 'own-ai'
import { Anki } from './engine/anki.mjs'
import { Engine } from './engine/engine.mjs'
import { Readest } from './engine/sources/readest.mjs'
import { HOME, Store } from './engine/store.mjs'

const CALLS = new Set(['refresh', 'saveSettings', 'saveRules', 'changeLearned', 'signIn', 'signOut', 'library', 'addBook', 'removeBook', 'openBook', 'saveBook', 'look', 'create', 'plan', 'pick', 'stop', 'createPlanned', 'importBook', 'createAdded', 'createSuggested', 'attach', 'detach', 'createAbout', 'feedback', 'correct', 'convert', 'edit', 'leaveOut', 'deleteDraft', 'deleteInAnki', 'showInAnki', 'update', 'discard', 'import', 'markAgain'])
const LOOK_EVERY = 2000
console.log = console.error        // standard output is for the app

const env = process.env, home = env.ANKI_READ_HOME || HOME
const lines = readline.createInterface({ input: process.stdin })[Symbol.asyncIterator]()
let { key } = JSON.parse((await lines.next()).value)
const engine = new Engine({
  store: new Store(home),
  sources: [new Readest({ home: env.ANKI_READ_READEST || undefined, backups: path.join(home, 'Readest backups') })],
  anki: new Anki({ url: env.ANKI_READ_ANKI || undefined }),
  openPage: url => send({ open: url }),
  ai: new OwnAI({ app: 'anki-read', title: 'Anki Read', folder: home, key: () => key, programs: { claude: env.ANKI_READ_CLAUDE, google: env.ANKI_READ_GOOGLE } }),
})

const send = o => process.stdout.write(JSON.stringify(o) + '\n')
let queued = false
engine.on('change', () => { if (queued) return; queued = true; setTimeout(() => { queued = false; send({ state: engine.view() }) }, 30) })
setInterval(() => engine.markAll(), LOOK_EVERY).unref()

const run = async ({ id, call, args = [] }) => {
  try {
    if (call === 'setKey') { if (args[0]) await engine.ai.openrouter.checkKey(args[0]); key = args[0]; engine.changed(); return send({ id }) }
    if (!CALLS.has(call)) throw new Error(`Unknown call: ${call}`)
    send({ id, result: await engine[call](...args) ?? null })
  } catch (e) { if (!e.kind && !e.offline) console.error(e); send({ id, error: e.message }) }
}
send({ state: engine.view() })
for await (const line of lines) run(JSON.parse(line))
process.exit(0)
