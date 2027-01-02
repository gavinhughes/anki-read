// Readest, as a place books and highlights come from. Everything the app knows about Readest is in this file.
//
// Another reading app means another file like this one, listed in ../../main.mjs, with the same shape:
//   id, name                 a short id that never changes, and what people call it
//   books()                  [{ id, title, author, cover, progress, problem }]. problem says why a book can't be used, or is ''
//   bytes(id)                the book's EPUB file
//   highlights(id)           [{ id, color, text, note, cfi }]
//   colors()                 [{ id, name, hex }], the colors highlights can have
//   mark(id, marks, color)   colors passages: each is { recolor: highlight id }, with { cfi, text } too if only that part of it should stay,
//                            or { cfi, text } for a new one, which can have its own color and be like: another highlight's id.
//                            Resolves to false if it couldn't just now
//   settle(id)               whether what mark() did will last: 'kept', 'waiting' if it's too early to say, or '' if it has to be done again
//                            Leave these two out if the app can't be written to
//   link(id)                 opens the book in the app, for showing new colors. Leave it out if there's no such link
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
    this.wrote = new Map()        // for each book: what was colored, and when the file was written
    this.running = running || (() => new Promise(done => execFile('/usr/bin/pgrep', ['-x', 'readest'], e => done(!e))))
  }
  link(id) { return `readest://book/${id}` }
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
   * Readest reads this file each time the book is opened, then shows the change and syncs it like one made there. But while a book is
   * open it keeps the highlights in memory, and writes them over the file at the next page turn or when the book is closed. There's no
   * telling from outside whether a book is open, so settle() looks at what became of the change.
   */
  async mark(id, marks, color) {
    const file = await this.config(id), before = await fs.readFile(file, 'utf8').catch(() => null)
    if (before === null) return false      // Readest makes this file, not us
    let config; try { config = JSON.parse(before) } catch { return false }      // Readest is writing it right now
    const notes = config.booknotes ||= [], now = Date.now(), done = new Map()
    for (const m of marks) {
      let n = notes.find(n => m.recolor ? n.id === m.recolor : n.type === 'annotation' && n.cfi === m.cfi && !n.deletedAt)
      const hue = m.color || color, moved = n && m.recolor && m.cfi && n.cfi !== m.cfi
      if (n) { if ((n.color !== hue || moved) && !n.deletedAt) Object.assign(n, { color: hue, updatedAt: Math.max(now, (n.updatedAt || 0) + 1) }, moved && { cfi: m.cfi, text: m.text, xpointer0: null, xpointer1: null, crosspoint: null }) }      // as Readest does when the reader changes where one ends
      else if (m.cfi && !m.recolor) notes.push(n = { id: Math.random().toString(36).slice(2, 9), type: 'annotation', cfi: m.cfi, style: notes.find(o => o.id === m.like)?.style || 'highlight', color: hue, text: m.text, note: '', createdAt: now, updatedAt: now })
      if (n) done.set(n.id, n.updatedAt || 0)
    }
    const after = JSON.stringify(config)
    if (after !== before) {
      if (!this.wrote.has(id)) await this.backUp(id, before)      // not again each time an open book writes over it
      const part = `${file}.anki-read`
      await fs.writeFile(part, after)
      if (await fs.readFile(file, 'utf8') !== before) { await fs.rm(part, { force: true }); return false }
      await fs.rename(part, file)
    }
    this.wrote.set(id, { done, at: (await fs.stat(file)).mtimeMs })
    return true
  }
  async settle(id) {
    const last = this.wrote.get(id)
    if (!last) return ''
    const file = await this.config(id)
    if ((await fs.stat(file)).mtimeMs === last.at) { if (await this.running()) return 'waiting' }
    else {
      // Readest has written it since. If the change is still in there, the book was opened with it. Deleting or recoloring one counts too.
      let notes; try { notes = (await json(file)).booknotes || [] } catch { return 'waiting' }
      const now = new Map(notes.map(n => [n.id, n.updatedAt || 0]))
      if (![...last.done].every(([n, at]) => now.get(n) >= at)) return ''
    }
    this.wrote.delete(id)
    return 'kept'
  }
  async backUp(id, text) {
    if (!this.backups) return
    const dir = path.join(this.backups, id)
    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(path.join(dir, `${new Date().toISOString().replace(/:/g, '.')}.json`), text)
    for (const f of (await fs.readdir(dir)).sort().slice(0, -BACKUPS_KEPT)) await fs.rm(path.join(dir, f))
  }
}
