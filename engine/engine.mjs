// The app's rules: what happens when the person adds a book, asks for notes, says what they think of them, and sends them to Anki.
import { EventEmitter } from 'node:events'
import { randomUUID } from 'node:crypto'
import { cardCount } from './anki.mjs'
import { accept, messages, schemas, tasks } from './cards.mjs'
import { Epub } from './epub.mjs'

export const DEFAULTS = {
  ai: { way: '', model: '', effort: 'medium' },
  count: 20,                                       // notes, not cards
  deck: '{app}::{book}::{number} {chapter}',
  types: null,                                     // names of card types, or null for the ones used most in the last year
  style: '',                                       // the deck whose notes show the AI the person's style, '' for all of them, 'none' for no notes
  highlights: true,
  colors: {},                                      // what each color means: 'must', 'interest', 'done' or 'ignore'
  mark: false, markColor: 'violet',                // color passages in the reading app once they're in Anki
  rules: [],
}
const MEANINGS = ['must', 'interest', 'done', 'ignore'], SCOPES = ['book', 'all', 'once']
const TAG = 'anki-read', EXAMPLES = 10, AUTO_TYPES = 4, TURNED_DOWN_KEPT = 100, BOOKS_OPEN = 2, MAX_NOTES = 100
const overlap = (a, b) => Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0]))
const size = r => r[1] - r[0]
const tidyRules = l => [...new Set(l.map(r => String(r).replace(/\s+/g, ' ').trim()).filter(Boolean))]

export class Engine extends EventEmitter {
  /** openPage: shows a web address in the person's browser. */
  constructor({ store, sources, anki, ai, openPage }) {
    super()
    Object.assign(this, { store, anki, ai, openPage })
    this.sources = new Map(sources.map(s => [s.id, s]))
    this.settings = { ...DEFAULTS, ...store.read('settings', {}) }
    this.known = store.read('anki', { types: [], decks: [] })      // what Anki said last time, for when it's closed
    this.books = new Map(store.books().map(b => [b.id, b]))
    this.colors = {}; this.profile = ''
    this.open = new Map()        // books being read, latest last
    this.jobs = new Map(); this.problems = new Map(); this.seen = new Map()
    this.sent = new Map()        // for each book, the notes whose passages were colored but may still be written over
  }
  changed() { this.emit('change') }
  save(book) { this.store.save(book); this.changed() }
  book(id) { const b = this.books.get(id); if (!b) throw new Error('That book isn’t here any more.'); return b }
  chapter(id, key) { const book = this.book(id), chapter = book.chapters.find(c => c.key === key); if (!chapter) throw new Error('That chapter isn’t here any more.'); return { book, chapter } }
  source(book) { return this.sources.get(book.source) }

  // MARK: what the screens show

  view() {
    const s = this.settings, types = this.chosenTypes().map(t => t.name)
    return {
      settings: { ...s, types, auto: !s.types, colors: undefined },
      colors: Object.entries(this.colors).flatMap(([source, l]) => l.map(c => ({ ...c, source, meaning: this.meaning(source, c.id) }))),
      ways: this.ai.ways(), ready: this.aiReady(),
      anki: { profile: this.profile, types: this.known.types.map(t => ({ name: t.name, used: t.used, fields: t.fields, cloze: t.cloze })), decks: this.known.decks },
      books: [...this.books.values()].sort((a, b) => a.title.localeCompare(b.title)).map(b => ({
        id: b.id, title: b.title, author: b.author, cover: b.cover, app: this.source(b).name, rules: b.rules, waiting: this.unmarked(b).length,
        chapters: b.chapters.map(c => this.viewChapter(b, c)),
      })),
    }
  }
  viewChapter(book, c) {
    const at = `${book.id} ${c.key}`, types = this.known.types, seen = this.seen.get(book.id)?.get(c.key) || []
    const colors = [...new Set(seen.map(h => h.color))].map(color => ({ color, count: seen.filter(h => h.color === color).length }))
    return {
      key: c.key, title: c.title, depth: c.depth, number: c.number, minor: c.minor, words: c.words, deck: this.deck(book, c), highlights: colors,
      busy: this.jobs.get(at) || '', problem: this.problems.get(at) || '',
      notes: c.notes.map(n => ({ ...n, cards: cardCount(types.find(t => t.name === n.type), n.fields) })),
    }
  }
  aiReady() { const { way, model } = this.settings.ai; return this.ai.ways().some(w => w.id === way && w.ready && w.models.some(m => m.id === model)) }
  // The color that says "it's in Anki" always means that.
  meaning(source, color) { return this.settings.mark && color === this.settings.markColor ? 'done' : this.settings.colors[color] || 'interest' }
  chosenTypes() {
    const all = this.known.types
    if (this.settings.types) return all.filter(t => this.settings.types.includes(t.name))
    const used = all.filter(t => t.used).sort((a, b) => b.used - a.used).slice(0, AUTO_TYPES)
    return used.length ? used : all.filter(t => ['Basic', 'Cloze'].includes(t.name))
  }
  deck(book, chapter) {
    const part = s => s.replace(/::+/g, ':').replace(/"/g, '’').replace(/\s+/g, ' ').replace(/^[\s:]+|[\s:]+$/g, '')
    const width = String(book.chapters.filter(c => c.number).length).length
    const values = { app: this.source(book).name, book: book.title, author: book.author, chapter: chapter.title, number: chapter.number ? String(chapter.number).padStart(Math.max(2, width), '0') : '' }
    return this.settings.deck.split('::').map(p => part(p.replace(/\{(\w+)\}/g, (_, k) => values[k] ?? ''))).filter(Boolean).join('::')
  }

  // MARK: settings

  async refresh() {
    await Promise.all([
      this.ai.check(),
      ...[...this.sources].map(async ([id, s]) => { this.colors[id] = await s.colors() }),
      this.askAnki().catch(e => { if (!e.offline) throw e }),
    ])
    this.changed()
  }
  async askAnki() {
    this.profile = await this.anki.profile()
    if (!this.profile) return false
    const [types, decks] = await Promise.all([this.anki.types(), this.anki.decks()])
    this.known = { ...this.known, types, decks }
    this.store.write('anki', this.known)
    return true
  }
  saveSettings(patch) {
    const s = structuredClone(this.settings)
    if (patch.ai) s.ai = { ...s.ai, ...patch.ai }
    if (patch.ai?.way && !patch.ai.model) s.ai.model = this.ai.ways().find(w => w.id === patch.ai.way)?.models[0]?.id || ''
    if (patch.count !== undefined) s.count = this.count(patch.count)
    if (patch.deck !== undefined) { if (!/\{chapter\}/.test(patch.deck)) throw new Error('The deck name needs {chapter}, or every chapter would share one deck.'); s.deck = patch.deck.trim() }
    if (patch.types !== undefined) { if (patch.types && !patch.types.length) throw new Error('Keep at least one card type.'); s.types = patch.types }
    for (const k of ['style', 'highlights', 'mark', 'markColor']) if (patch[k] !== undefined) s[k] = patch[k]
    if (patch.color) { if (!MEANINGS.includes(patch.color.meaning)) throw new Error('That isn’t something a color can mean.'); s.colors[patch.color.id] = patch.color.meaning }
    if (patch.rules) s.rules = tidyRules(patch.rules)
    this.settings = s
    this.store.write('settings', s)
    this.changed()
  }
  /** Resolves to { first } once they're signed in, or to null if they started again meanwhile. */
  async signIn(way, other = false) {
    const first = !this.ai.ways().find(w => w.id === way)?.account
    try { await this.ai.signIn(way, { open: this.openPage, other }) } catch (e) { if (e.kind === 'stopped') return null; throw e }
    this.saveSettings({ ai: { way } })
    return { first }
  }
  async signOut(way) { try { await this.ai.signOut(way) } finally { this.changed() } }
  saveRules(id, rules) { const b = this.book(id); b.rules = tidyRules(rules); this.save(b) }
  count(n) { return Math.min(MAX_NOTES, Math.max(1, Math.round(+n) || 1)) }

  // MARK: books

  /** Every book in the reading apps that hasn't been added. */
  async library() {
    const all = await Promise.all([...this.sources.values()].map(async s => (await s.books()).map(b => ({ ...b, source: s.id, app: s.name }))))
    return all.flat().filter(b => !this.books.has(`${b.source}-${b.id}`)).sort((a, b) => !!a.problem - !!b.problem || b.progress - a.progress || a.title.localeCompare(b.title))
  }
  async addBook(source, ref) {
    const s = this.sources.get(source), found = (await s.books()).find(b => b.id === ref), id = `${source}-${ref}`
    if (!found || found.problem) throw new Error(found?.problem || 'That book isn’t there any more.')
    if (this.books.has(id)) return { id }
    const epub = await this.read({ id, source, ref })
    const chapters = epub.chapters.map(c => ({ key: c.key, title: c.title, depth: c.depth, number: c.number, minor: c.minor, words: epub.chapter(c.key).count, notes: [], rejected: [] }))
    const book = { id, source, ref, title: found.title, author: found.author, cover: found.cover, rules: [], chapters: chapters.filter(c => c.words) }
    this.books.set(id, book)
    this.save(book)
    // Its deck, so it's there in Anki from the start. If Anki is closed, it's made with the first notes instead.
    const deck = this.deck(book, { title: '', number: 0 })
    if (deck) await this.anki.call('createDeck', { deck }).catch(() => {})
    return { id }
  }
  removeBook(id) { this.book(id); this.books.delete(id); this.open.delete(id); this.store.forget(id); this.changed() }

  async read(book) {
    const epub = this.open.get(book.id) || new Epub(await this.sources.get(book.source).bytes(book.ref))
    this.open.delete(book.id); this.open.set(book.id, epub)
    if (this.open.size > BOOKS_OPEN) this.open.delete(this.open.keys().next().value)
    return epub
  }
  /** The highlights in each chapter, as they are in the reading app now, in the order they come. */
  async highlights(book) {
    const epub = await this.read(book), all = await this.source(book).highlights(book.ref), found = new Map()
    for (const c of book.chapters) {
      const words = epub.chapter(c.key), l = all.map(h => ({ ...h, at: words.at(h.cfi) })).filter(h => h.at).sort((a, b) => a.at[0] - b.at[0])
      if (l.length) found.set(c.key, l)
    }
    this.seen.set(book.id, found)
    return { epub, found }
  }
  /** Brings a book up to date with the reading app and with Anki, where notes may have been edited since. */
  async look(id) {
    const book = this.book(id)
    await this.highlights(book)
    this.profile = await this.anki.profile()
    const notes = book.chapters.flatMap(c => c.notes).filter(n => n.anki && n.profile === this.profile)
    if (this.profile && notes.length) {
      const now = await this.anki.read(notes.map(n => n.anki))
      for (const n of notes) { const is = now.get(n.anki); n.gone = !is; if (is) { n.type = is.type; n.fields = Object.fromEntries(Object.entries(is.fields).filter(([, v]) => v)) } }
      this.store.save(book)
    }
    this.changed()
  }

  // MARK: notes

  /** Runs one job at a time for a chapter. What goes wrong is shown on its page, since the person may be somewhere else by then. */
  async job(id, key, saying, work) {
    const { book, chapter } = this.chapter(id, key), at = `${id} ${key}`
    if (this.jobs.has(at)) throw new Error('This chapter is still busy.')
    this.jobs.set(at, saying); this.problems.delete(at); this.changed()
    try { await work(book, chapter) }
    catch (e) { if (!e.kind && !e.offline) console.error(e); this.problems.set(at, e.message) }
    finally { this.jobs.delete(at); if (this.books.has(id)) this.save(book); else this.changed() }
  }
  async ask(book, chapter, { task, schema, allowed, ...more }) {
    if (!this.aiReady()) throw new Error('Choose an AI in Settings first.')
    const online = await this.askAnki()
    const types = this.chosenTypes()
    if (!types.length) throw new Error(online ? 'Choose at least one card type in Settings.' : 'Open Anki once, with its AnkiConnect add-on, so I can learn your card types.')
    if (online) {
      this.known.examples = this.settings.style === 'none' ? [] : (await Promise.all(types.map(t => this.anki.examples(t.name, this.settings.style, EXAMPLES)))).flat()
      this.store.write('anki', this.known)
    }
    const { epub, found } = await this.highlights(book), words = epub.chapter(chapter.key)
    const used = new Set(chapter.notes.filter(n => !n.out).map(n => n.highlight).filter(Boolean))
    const highlights = !this.settings.highlights ? [] : (found.get(chapter.key) || [])
      .map(h => ({ ...h, meaning: used.has(h.id) ? 'done' : this.meaning(book.source, h.color) })).filter(h => h.meaning !== 'ignore').map((h, i) => ({ ...h, number: i + 1 }))
    const { data } = await this.ai.ask({
      ...this.settings.ai, schema: schema(allowed || types), name: 'notes', maxTokens: 48000,
      messages: messages({
        task, types: allowed || types, examples: this.known.examples || [], rules: [...this.settings.rules, ...book.rules], book, chapter: chapter.title, text: words.text, highlights,
        have: chapter.notes.filter(n => !n.out && !more.drafts?.some(d => d.id === n.id)), rejected: [...chapter.rejected, ...chapter.notes.filter(n => n.out && !n.anki)],
        ...more, drafts: more.drafts?.map((d, i) => ({ ...d, number: i + 1, highlight: highlights.find(h => h.id === d.highlight)?.number || 0 })),
      }),
    })
    const make = raw => {
      const n = accept(raw, allowed || types), h = highlights.find(h => h.number === raw.highlight)
      return n && { id: randomUUID(), ...n, highlight: h?.id || '', color: h?.color || '', found: !!words.find(n.quote), out: false }
    }
    return { data, make }
  }

  /** Writes notes for a chapter, on top of any it has. */
  create(id, key, count) {
    const n = this.count(count)
    return this.job(id, key, `Writing ${n} ${n === 1 ? 'note' : 'notes'}…`, async (book, chapter) => {
      const { data, make } = await this.ask(book, chapter, { task: tasks.create(n), schema: schemas.create }), notes = data.notes.map(make).filter(Boolean)
      if (!notes.length) throw new Error(data.notes.length ? 'The AI’s notes didn’t fit your card types. Try again.' : 'The AI found nothing more worth remembering in this chapter.')
      chapter.notes.push(...notes)
    })
  }
  /** Does what the person says to the drafts, and remembers it for this book, for all books, or not at all. */
  feedback(id, key, text, scope) {
    if (!SCOPES.includes(scope)) throw new Error('Unknown scope')
    return this.job(id, key, 'Changing the drafts…', async (book, chapter) => {
      const drafts = chapter.notes.filter(n => !n.anki && !n.out)
      const { data, make } = await this.ask(book, chapter, { task: tasks.revise, schema: schemas.revise, drafts, feedback: text })
      const swap = new Map(), added = []
      for (const raw of data.notes) { const n = make(raw), old = drafts[raw.replaces - 1]; if (n) old ? swap.set(old.id, [...(swap.get(old.id) || []), n]) : added.push(n) }
      const gone = new Set(data.drop.map(n => drafts[n - 1]?.id).filter(Boolean))
      this.turnDown(chapter, drafts.filter(d => gone.has(d.id) || swap.has(d.id)))
      chapter.notes = [...chapter.notes.flatMap(n => swap.get(n.id) || (gone.has(n.id) ? [] : [n])), ...added]
      const rule = data.rule.trim()
      if (rule && scope === 'book') book.rules = tidyRules([...book.rules, rule])
      if (rule && scope === 'all') this.saveSettings({ rules: [...this.settings.rules, rule] })
    })
  }
  /** Rewrites a draft as another card type. */
  convert(id, key, note, name) {
    const type = this.known.types.find(t => t.name === name)
    if (!type) throw new Error('That card type isn’t in Anki any more.')
    return this.job(id, key, `Rewriting it as ${name}…`, async (book, chapter) => {
      const old = this.draft(chapter, note), { data, make } = await this.ask(book, chapter, { task: tasks.convert(name), schema: schemas.convert, allowed: [type], drafts: [old] })
      const n = data.notes.map(make).find(Boolean)
      if (!n) throw new Error('The AI couldn’t rewrite that one. Try again.')
      chapter.notes = chapter.notes.map(o => o === old ? { ...n, id: old.id, highlight: old.highlight, color: old.color } : o)
    })
  }
  turnDown(chapter, notes) { chapter.rejected = [...chapter.rejected, ...notes.map(n => ({ type: n.type, fields: n.fields }))].slice(-TURNED_DOWN_KEPT) }
  draft(chapter, note) { const n = chapter.notes.find(n => n.id === note && !n.anki); if (!n) throw new Error('That draft isn’t here any more.'); return n }
  edit(id, key, note, fields) {
    const { book, chapter } = this.chapter(id, key), n = this.draft(chapter, note), type = this.known.types.find(t => t.name === n.type)
    const kept = Object.fromEntries(Object.entries(fields).filter(([, v]) => v.trim()))
    if (type && !cardCount(type, kept)) throw new Error(type.cloze ? 'A cloze note needs a hidden part, written {{c1::like this}}.' : 'That leaves nothing to ask.')
    n.fields = kept; delete n.problem
    this.save(book)
  }
  leaveOut(id, key, note, out) { const { book, chapter } = this.chapter(id, key); this.draft(chapter, note).out = !!out; this.save(book) }

  /** Sends the drafts that haven't been left out to Anki. From then on Anki has the only copy that can be edited. */
  import(id, key) {
    return this.job(id, key, 'Adding to Anki…', async (book, chapter) => {
      const drafts = chapter.notes.filter(n => !n.anki && !n.out)
      if (!drafts.length) return
      if (!await this.askAnki()) await this.anki.call('version')      // for its explanation of what's wrong
      const ids = await this.anki.add(this.deck(book, chapter), drafts, [TAG]), profile = this.profile
      drafts.forEach((n, i) => { if (ids[i]) { Object.assign(n, { anki: ids[i], profile, when: Date.now() }); delete n.problem } else n.problem = 'Anki already has a note that starts like this in this deck.' })
      this.turnDown(chapter, chapter.notes.filter(n => n.out && !n.anki))
      chapter.notes = chapter.notes.filter(n => n.anki || !n.out)
      this.store.save(book)
    }).then(() => this.markAll())
  }

  // MARK: coloring what's in Anki

  unmarked(book) { return this.settings.mark && this.source(book).mark ? book.chapters.flatMap(c => c.notes.filter(n => n.anki && !n.marked && !n.gone)) : [] }

  /** Colors the passages of every imported note that isn't colored yet, and does it again for any the reading app wrote over. */
  async markAll() {
    if (this.marking) return
    this.marking = true
    for (const book of this.books.values()) {
      const notes = this.unmarked(book), source = this.source(book)
      try {
        if (!notes.length) continue
        const sent = notes.every(n => this.sent.get(book.id)?.has(n.id))
        let state = await source.settle(book.ref)
        if (sent && state === 'waiting') continue
        if (!sent || !state) {
          const { epub, found } = await this.highlights(book)
          const marks = book.chapters.flatMap(c => this.marks(epub.chapter(c.key), found.get(c.key) || [], c.notes.filter(n => notes.includes(n))))
          if (!await source.mark(book.ref, marks, this.settings.markColor)) continue
          this.sent.set(book.id, new Set(notes.map(n => n.id)))
          state = await source.settle(book.ref)
        }
        await this.highlights(book)
        if (state !== 'kept') { this.changed(); continue }
        for (const n of notes) n.marked = true
        this.sent.delete(book.id)
        this.save(book)
      } catch (e) { console.error('Coloring', book.title, e.message) }
    }
    this.marking = false
  }
  // A note made from a highlight recolors that highlight. Any other gets its passage colored, unless a highlight already covers most of it.
  marks(words, highlights, notes) {
    const recolor = new Set(), fresh = []
    for (const n of notes) {
      const own = highlights.find(h => h.id === n.highlight)
      if (own) { recolor.add(own.id); continue }
      const at = words.find(n.quote)
      if (!at) continue
      const near = highlights.filter(h => overlap(h.at, at) >= Math.min(size(h.at), size(at)) / 2)
      if (near.some(h => overlap(h.at, at) >= size(at) / 2)) near.forEach(h => recolor.add(h.id))
      else fresh.push([...at])
    }
    const joined = fresh.sort((a, b) => a[0] - b[0]).reduce((l, r) => { const last = l.at(-1); if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]); else l.push(r); return l }, [])
    return [...[...recolor].map(id => ({ recolor: id })), ...joined.map(r => ({ cfi: words.cfi(r), text: words.text.slice(...r) })).filter(m => m.cfi)]
  }
}
