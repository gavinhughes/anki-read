// Keeps the app's own records: settings, and for each book its drafts, rules and what has gone to Anki. Plain JSON files.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const HOME = path.join(os.homedir(), 'Library/Application Support/Anki Read')

export class Store {
  constructor(home = HOME) { this.home = home; fs.mkdirSync(path.join(home, 'books'), { recursive: true }) }
  read(name, fallback) {
    try { return JSON.parse(fs.readFileSync(path.join(this.home, `${name}.json`), 'utf8')) }
    catch (e) { if (e.code === 'ENOENT') return fallback; throw e }
  }
  // Written beside the old file and then swapped in, so a crash can't leave half of one.
  write(name, value) {
    const file = path.join(this.home, `${name}.json`)
    fs.writeFileSync(`${file}.part`, JSON.stringify(value, null, 1))
    fs.renameSync(`${file}.part`, file)
  }
  books() {
    return fs.readdirSync(path.join(this.home, 'books')).filter(f => f.endsWith('.json')).map(f => this.read(`books/${f.slice(0, -5)}`))
  }
  save(book) { this.write(`books/${book.id}`, book) }
  forget(id) { fs.rmSync(path.join(this.home, 'books', `${id}.json`), { force: true }) }
}
