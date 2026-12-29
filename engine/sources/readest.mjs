// Readest, as a place books and highlights come from. Everything the app knows about Readest is in this file.
//
// Another reading app means another file like this one, listed in ../../main.mjs, with the same shape:
//   id, name                 a short id that never changes, and what people call it
//   books()                  [{ id, title, author, cover, progress, problem }]. problem says why a book can't be used, or is ''
//   bytes(id)                the book's EPUB file
//   highlights(id)           [{ id, color, text, note, cfi }]
//   colors()                 [{ id, name, hex }], the colors highlights can have
//   mark(id, marks, color)   colors passages: each is { recolor: highlight id } or { cfi, text }. Leave it out if the app can't be written to
//   busy()                   true while mark() has to wait
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { execFile } from 'node:child_process'

const HOME = path.join(os.homedir(), 'Library/Application Support/com.bilingify.readest')
const COLORS = [['yellow', 'Yellow', '#facc15'], ['blue', 'Blue', '#60a5fa'], ['green', 'Green', '#4ade80'], ['red', 'Red', '#f87171'], ['violet', 'Purple', '#a78bfa']]
const BACKUPS_KEPT = 10
const json = async f => JSON.parse(await fs.readFile(f, 'utf8'))
const exists = f => fs.access(f).then(() => true, () => false)

export class Readest {
  id = 'readest'
  name = 'Readest'

  /** backups: a folder for copies of Readest's files from before each change. running: a stand-in for tests. */
  constructor({ home = HOME, backups, running } = {}) {
    this.home = home
    this.backups = backups
    this.busy = running || (() => new Promise(done => execFile('/usr/bin/pgrep', ['-x', 'readest'], e => done(!e))))
  }
  async settings() { return json(path.join(this.home, 'settings.json')).catch(() => ({})) }
  async folder() { return (await this.settings()).localBooksDir || path.join(this.home, 'Readest/Books') }
  async config(id) { return path.join(await this.folder(), id, 'config.json') }

  async books() {
    const dir = await this.folder()
    let library
    try { library = await json(path.join(dir, 'library.json')) }
    catch (e) { throw new Error(e.code === 'ENOENT' ? 'I can’t find Readest’s library on this Mac. Open Readest and add a book first.' : 'I couldn’t read Readest’s library just now. Try again.') }
    return Promise.all(library.filter(b => !b.deletedAt).map(async b => {
      const cover = path.join(dir, b.hash, 'cover.png')
      const problem = b.format !== 'EPUB' ? `${b.format} files aren’t supported yet` : await this.file(b, dir) ? '' : 'Not on this Mac. Open it in Readest to download it.'
      return { id: b.hash, title: b.title, author: b.author || '', cover: await exists(cover) ? cover : '', progress: b.progress ? b.progress[0] / b.progress[1] : 0, problem }
    }))
  }
  async file(book, dir) {
    const own = await fs.readdir(path.join(dir, book.hash)).catch(() => []), name = own.find(f => /\.epub$/i.test(f))
    if (name) return path.join(dir, book.hash, name)
    return book.filePath && await exists(book.filePath) ? book.filePath : ''
  }
  async bytes(id) {
    const dir = await this.folder(), book = (await json(path.join(dir, 'library.json'))).find(b => b.hash === id && !b.deletedAt), file = book && await this.file(book, dir)
    if (!file) throw new Error('This book isn’t in Readest on this Mac any more.')
    return fs.readFile(file)
  }

  async highlights(id) {
    const c = await json(await this.config(id)).catch(e => { if (e.code === 'ENOENT') return {}; throw new Error('I couldn’t read this book’s highlights just now. Try again.') })
    return (c.booknotes || []).filter(n => n.type === 'annotation' && n.cfi && !n.deletedAt && (n.text || '').trim())
      .map(n => ({ id: n.id, color: n.color || 'yellow', text: n.text, note: n.note || '', cfi: n.cfi }))
  }
  async colors() {
    const s = (await this.settings()).globalReadSettings || {}
    return [
      ...COLORS.map(([id, name, hex]) => ({ id, name, hex: s.customHighlightColors?.[id] || hex })),
      ...(s.userHighlightColors || []).map(c => ({ id: c.hex, name: c.label || c.hex, hex: c.hex })),
    ]
  }

  /**
   * Readest keeps an open book's highlights in memory and writes them over the file, so this only works while Readest is closed.
   * The next time the book is opened, Readest shows the change and syncs it like one made there.
   * Resolves to true once it's done, or false if it has to wait.
   */
  async mark(id, marks, color) {
    if (await this.busy()) return false
    const file = await this.config(id), before = await fs.readFile(file, 'utf8').catch(() => null)
    if (before === null) return false      // Readest makes this file, not us
    const config = JSON.parse(before), notes = config.booknotes ||= [], now = Date.now()
    for (const m of marks) {
      const old = notes.find(n => m.recolor ? n.id === m.recolor : n.type === 'annotation' && n.cfi === m.cfi && !n.deletedAt)
      if (old) { if (old.color !== color && !old.deletedAt) { old.color = color; old.updatedAt = Math.max(now, (old.updatedAt || 0) + 1) } }
      else if (m.cfi) notes.push({ id: Math.random().toString(36).slice(2, 9), type: 'annotation', cfi: m.cfi, style: 'highlight', color, text: m.text, note: '', createdAt: now, updatedAt: now })
    }
    const after = JSON.stringify(config)
    if (after === before) return true
    await this.backUp(id, before)
    const part = `${file}.anki-read`
    await fs.writeFile(part, after)
    if (await this.busy() || await fs.readFile(file, 'utf8') !== before) { await fs.rm(part, { force: true }); return false }
    await fs.rename(part, file)
    return true
  }
  async backUp(id, text) {
    if (!this.backups) return
    const dir = path.join(this.backups, id)
    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(path.join(dir, `${new Date().toISOString().replace(/:/g, '.')}.json`), text)
    for (const f of (await fs.readdir(dir)).sort().slice(0, -BACKUPS_KEPT)) await fs.rm(path.join(dir, f))
  }
}
