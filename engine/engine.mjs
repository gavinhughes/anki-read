// The app's rules: what happens when the person adds a book, asks for notes, says what they think of them, and sends them to Anki.
import { EventEmitter } from 'node:events'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import { cardCount, cardsOf } from './anki.mjs'
import { AMOUNTS, level, suggest, weigh, WERE } from './amount.mjs'
import { accept, clean, COVER, messages, PARTS, PICTURE, schemas, sortOut, tasks, truths } from './cards.mjs'
import { ABOUT, Epub } from './epub.mjs'
import { learn, separate, tidy } from './learned.mjs'
import { excerpt, LEVELS, listIdeas, paragraph, parts, rateIdeas, schemas as planSchemas } from './plan.mjs'
import { PROMPTS } from './prompt.mjs'

export const DEFAULTS = {
  ai: { way: '', model: '', effort: 'medium' },
  amount: 'standard',                              // how much of a book becomes notes: one of LEVELS in plan.mjs
  deck: '{app}::{book}::{number} {chapter}',
  types: null,                                     // names of card types, or null for the ones used most in the last year
  style: '',                                       // the deck whose notes show the AI the person's style, '' for all of them, 'none' for no notes
  prompts: { facts: '', story: '' },               // how to write notes, in the person's words, or '' for the usual ones
  highlights: true,
  colors: {},                                      // what each color means, if it isn't the usual: 'must', 'interest', 'done' or 'ignore'
  ask: 'ar:',                                      // how a note on a highlight starts if it's an instruction, or '' for none
  mark: true, markColor: 'violet',                // color passages in the reading app once they're in Anki
  rules: [],                                       // what the person wrote for every book
  learned: [],                                     // what the AI learned from their comments for every book (see learned.mjs)
}
const USUAL = { blue: 'must' }      // any other color is of interest
const MEANINGS = ['must', 'interest', 'done', 'ignore'], SCOPES = ['book', 'all', 'once']
const TAG = 'anki-read', EXAMPLES = 10, AUTO_TYPES = 4, TURNED_DOWN_KEPT = 100, BOOKS_OPEN = 2, MAX_NOTES = 100, ATTACHED = 6, AT_ONCE = 3, ACROSS = 6, PLANNER = 2      // PLANNER goes up when plans get better, so the ones from before can be made again
const STOPS = ['plan', 'key', 'credit', 'model', 'network']      // what would go wrong with every other chapter too
const overlap = (a, b) => Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0]))
const size = r => r[1] - r[0]
const letters = s => s.replace(/[^\p{L}\p{N}]/gu, '')
const SENTENCES = new Intl.Segmenter('en', { granularity: 'sentence' })
const aboutTheBook = () => ({ key: ABOUT, title: 'About the Book', depth: 0, number: 0, minor: false, words: 0, notes: [], rejected: [] })
const MEDIA = /<img[^>]*>|\[sound:[^\]]*\]/gi      // what a field in Anki can hold besides words
const lines = l => { const all = l.map(tidy); while (all.at(-1) === '') all.pop(); return all }      // as they were typed
const filled = fields => Object.fromEntries(Object.entries(fields).filter(([, v]) => v))
const tidyRules = l => [...new Set(l.map(tidy).filter(Boolean))]

export class Engine extends EventEmitter {
  /** openPage: shows a web address in the person's browser. */
  constructor({ store, sources, anki, ai, openPage }) {
    super()
    Object.assign(this, { store, anki, ai, openPage })
    this.sources = new Map(sources.map(s => [s.id, s]))
    this.settings = { ...DEFAULTS, ...store.read('settings', {}) }
    this.known = store.read('anki', { types: [], decks: [] })      // what Anki said last time, for when it's closed
    this.names = new Map(Object.entries(this.known.ids || {}).map(([name, id]) => [id, name]))
    this.books = new Map(store.books().map(b => [b.id, b]))
    for (const b of this.books.values()) if (b.chapters[0]?.key !== ABOUT) b.chapters.unshift(aboutTheBook())
    this.sweep()
    if (this.settings.lessons) { this.settings = separate(this.settings); store.write('settings', this.settings) }
    for (const b of this.books.values()) if (!b.learned) { this.books.set(b.id, separate(b)); store.save(this.books.get(b.id)) }
    for (const x of [this.settings, ...this.books.values()]) if (WERE[x.amount]) x.amount = WERE[x.amount]
    this.colors = {}; this.profile = ''
    this.open = new Map()        // books being read, latest last
    this.jobs = new Map(); this.problems = new Map(); this.seen = new Map()
    this.runs = new Map()        // what's being done for a whole book: { doing, at, of, stopping, problem }
    this.correcting = new Set(); this.learned = new Map(); this.line = Promise.resolve()      // notes the person has said something about, one after another
    this.sorting = new Map()     // books the AI is being asked about
    this.sent = new Map()        // for each book, the notes whose passages were colored but may still be written over
  }
  changed() { this.emit('change') }
  save(book) { this.store.save(book); this.changed() }
  book(id) { const b = this.books.get(id); if (!b) throw new Error('That book isn’t here any more.'); return b }
  chapter(id, key) { const book = this.book(id), chapter = book.chapters.find(c => c.key === key); if (!chapter) throw new Error('That chapter isn’t here any more.'); return { book, chapter } }
  /** Files that belong to a book's drafts, notes or suggestions stay. */
  sweep() { const all = JSON.stringify([...this.books.values()]); this.store.sweep(f => all.includes(f)) }
  source(book) { return this.sources.get(book.source) }

  // MARK: what the screens show

  view() {
    const s = this.settings, types = this.chosenTypes().map(t => t.name)
    return {
      settings: { ...s, prompts: { facts: this.prompt('facts'), story: this.prompt('story') }, defaultPrompts: PROMPTS, types, auto: !s.types, colors: undefined, learned: this.viewLearned(s.learned) },
      colors: Object.entries(this.colors).flatMap(([source, l]) => l.map(c => ({ ...c, source, meaning: this.meaning(source, c.id) }))),
      ways: this.ai.ways(), ready: this.aiReady(),
      anki: { profile: this.profile, types: this.known.types.map(t => ({ name: t.name, used: t.used, fields: t.fields, cloze: t.cloze })), decks: this.known.decks }, files: this.store.files,
      books: [...this.books.values()].sort((a, b) => (b.opened || 0) - (a.opened || 0) || a.title.localeCompare(b.title)).map(b => ({
        id: b.id, title: b.title, author: b.author, cover: b.cover, app: this.source(b).name, link: this.source(b).link?.(b.ref) || '', focus: b.focus || '', amount: this.amount(b), rules: b.rules, learned: this.viewLearned(b.learned), waiting: this.unmarked(b).filter(n => n.found || n.highlight).length, plan: this.viewPlan(b),
        chapters: (added => b.chapters.map(c => ({ ...this.viewChapter(b, c), added: added.get(c)?.length || 0 })))(this.added(b)),
      })),
    }
  }
  viewChapter(book, c) {
    const at = `${book.id} ${c.key}`, types = this.known.types, seen = this.seen.get(book.id)?.get(c.key) || []
    const colors = [...new Set(seen.map(h => h.color))].map(color => ({ color, count: seen.filter(h => h.color === color).length }))
    const show = n => {
      const type = types.find(t => t.name === n.type), u = n.update
      // loses: which of its cards would have no question any more.
      const update = u && { ...u, split: (u.split || []).map(({ id, type, fields }) => ({ id, type, fields })), loses: u.type ? [] : cardsOf(type, n.fields).filter(i => !cardsOf(type, { ...n.fields, ...u.fields }).includes(i)) }
      const moved = n.profile === this.known.profile && n.decks?.some(d => d !== n.home) ? n.decks.map(d => this.names.get(d)).filter(Boolean).join(' and ') : ''
      return { ...n, update, moved: moved || undefined, cards: cardCount(type, n.fields), busy: this.correcting.has(n.id), learned: this.learned.get(n.id) }
    }
    return {
      key: c.key, title: c.title, depth: c.depth, number: c.number, minor: c.minor, words: c.words, density: c.density === undefined ? undefined : level(c.density), suggested: this.suggested(book, c), planned: this.planned(book, c).length, deck: this.now(this.deck(book, c)), highlights: colors,
      excluded: this.excluded(book)[c.key], attached: c.attached || [],
      busy: this.jobs.get(at) || '', problem: this.problems.get(at)?.message || '', learned: this.learned.get(at),
      notes: c.notes.filter(n => !n.gone).map(show),
    }
  }
  // One doesn't go against what the person wrote any more once they've changed that.
  viewLearned(list) { const own = [...this.books.values()].flatMap(b => this.own(b)); return list.map(l => ({ ...l, against: own.concat(this.own()).includes(l.against) ? l.against : undefined })) }
  /** The lines the person wrote themselves, for a book or for every book. */
  own(book) { return tidyRules(book ? book.rules : [...this.settings.rules, ...Object.values(this.settings.prompts).flatMap(p => p.split('\n'))]) }
  aiReady() { const { way, model } = this.settings.ai; return this.ai.ways().some(w => w.id === way && w.ready && w.models.some(m => m.id === model)) }
  /** What's sent for a book whose focus this is. For 'custom' it's nothing: the book's own prompt goes with the rules, as it does for every book. */
  prompt(focus) { return this.settings.prompts[focus] || PROMPTS[focus] || '' }
  // The color that says "it's in Anki" always means that.
  meaning(source, color) { return this.settings.mark && color === this.settings.markColor ? 'done' : this.settings.colors[color] || USUAL[color] || 'interest' }
  chosenTypes() {
    const all = this.known.types
    if (this.settings.types) return all.filter(t => this.settings.types.includes(t.name))
    const used = all.filter(t => t.used).sort((a, b) => b.used - a.used).slice(0, AUTO_TYPES)
    return used.length ? used : all.filter(t => ['Basic', 'Cloze'].includes(t.name))
  }
  /** What the deck of a chapter is called when it's made. The person may have renamed it since: now() gives its present name. */
  deck(book, chapter) {
    const part = s => s.replace(/::+/g, ':').replace(/"/g, '’').replace(/\s+/g, ' ').replace(/^[\s:]+|[\s:]+$/g, '')
    const width = String(book.chapters.filter(c => c.number).length).length
    const values = { app: this.source(book).name, book: book.title, author: book.author, chapter: chapter.title, number: chapter.number ? String(chapter.number).padStart(Math.max(2, width), '0') : '' }
    return (book.deck || this.settings.deck).split('::').map(p => part(p.replace(/\{(\w+)\}/g, (_, k) => values[k] ?? ''))).filter(Boolean).join('::')
  }
  /** The IDs of the decks that were made for chapters, and the ones those are in, by the names they were made with. */
  made() { return ((this.known.made ||= {})[this.known.profile || ''] ||= {}) }
  /** The present name of a deck, from the one it was made with. One that isn't there goes in the deck it belongs in, whatever that's called now. */
  now(path) { const id = this.made()[path], at = path.lastIndexOf('::'); return this.names.get(id) ?? (at < 0 ? path : this.now(path.slice(0, at)) + path.slice(at)) }
  /** Learns what the decks are called now, and the IDs of any that were made for a chapter before they were kept. */
  async askDecks() {
    const ids = await this.anki.decks()
    this.known = { ...this.known, profile: this.profile, ids, decks: Object.keys(ids).sort((a, b) => a.localeCompare(b)) }
    this.names = new Map(Object.entries(ids).map(([name, id]) => [id, name]))
    const made = this.made()
    for (const b of this.books.values()) for (const c of b.chapters) {
      const parts = this.deck(b, c).split('::')
      parts.forEach((_, i) => { const path = parts.slice(0, i + 1).join('::'); if (!this.names.has(made[path])) { const id = ids[this.now(path)]; if (id) made[path] = id } })
    }
    this.store.write('anki', this.known)
  }
  /** Where a chapter's new notes go, or what's made from one of its notes: into the deck that one is in now. home: the deck they'd be in if nobody had moved them. */
  async where(book, chapter, n) {
    const at = n?.decks?.find(d => this.names.has(d))
    if (at) return { name: this.names.get(at), at, home: n.home }
    const path = this.deck(book, chapter), name = this.now(path), id = await this.anki.deck(name)
    this.made()[path] = id; await this.askDecks()
    return { name, at: id, home: id }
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
    this.known = { ...this.known, types: await this.anki.types() }
    await this.askDecks()
    return true
  }
  saveSettings(patch) {
    const s = structuredClone(this.settings)
    if (patch.ai) s.ai = { ...s.ai, ...patch.ai }
    if (patch.ai?.way && !patch.ai.model) s.ai.model = this.ai.ways().find(w => w.id === patch.ai.way)?.models[0]?.id || ''
    if (patch.amount) { if (!AMOUNTS[patch.amount]) throw new Error('Unknown amount'); s.amount = patch.amount }
    if (patch.deck !== undefined) {
      if (!/\{chapter\}/.test(patch.deck)) throw new Error('The deck name needs {chapter}, or every chapter would share one deck.')
      // A book with notes in Anki keeps the pattern it has, so it isn't split between two places.
      if (patch.deck.trim() !== s.deck) for (const b of this.books.values()) if (!b.deck && b.chapters.some(c => c.notes.some(n => n.anki && !n.gone))) { b.deck = s.deck; this.store.save(b) }
      s.deck = patch.deck.trim()
    }
    if (patch.types !== undefined) { if (patch.types && !patch.types.length) throw new Error('Keep at least one card type.'); s.types = patch.types }
    for (const [focus, p] of Object.entries(patch.prompts || {})) { if (!PROMPTS[focus]) throw new Error('Unknown focus'); s.prompts[focus] = p.trim() === PROMPTS[focus] ? '' : p.trim() }
    for (const k of ['style', 'highlights', 'mark', 'markColor']) if (patch[k] !== undefined) s[k] = patch[k]
    if (patch.color) { if (!MEANINGS.includes(patch.color.meaning)) throw new Error('That isn’t something a color can mean.'); s.colors[patch.color.id] = patch.color.meaning }
    if (patch.rules) { s.rules = lines(patch.rules) }
    if (patch.ask !== undefined) s.ask = patch.ask.trim()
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
  /** The book's custom prompt, a line for each rule. */
  saveRules(id, rules) { const b = this.book(id); b.rules = lines(rules); this.save(b) }
  count(n) { return Math.min(MAX_NOTES, Math.max(1, Math.round(+n) || 1)) }

  // MARK: books

  /** Every book in the reading apps that hasn't been added. */
  async library() {
    const all = await Promise.all([...this.sources.values()].map(async s => (await s.books()).map(b => ({ ...b, source: s.id, app: s.name }))))
    return all.flat().filter(b => !this.books.has(`${b.source}-${b.id}`)).sort((a, b) => !!a.problem - !!b.problem || b.progress - a.progress || a.title.localeCompare(b.title))
  }
  section(epub, c) { return { key: c.key, title: c.title, depth: c.depth, number: c.number, minor: c.minor, ...weigh(epub.chapter(c.key).text), notes: [], rejected: [] } }
  async addBook(source, ref) {
    const s = this.sources.get(source), found = (await s.books()).find(b => b.id === ref), id = `${source}-${ref}`
    if (!found || found.problem) throw new Error(found?.problem || 'That book isn’t there any more.')
    if (this.books.has(id)) return { id }
    const epub = await this.read({ id, source, ref })
    const chapters = epub.chapters.map(c => this.section(epub, c))
    const book = { id, source, ref, title: found.title, author: found.author, cover: found.cover, opened: Date.now(), rules: [], learned: [], chapters: [aboutTheBook(), ...chapters.filter(c => c.words)] }
    this.books.set(id, book)
    this.save(book)
    // Its deck, so it's there in Anki from the start. If Anki is closed, it's made with the first notes instead.
    const deck = this.deck(book, { title: '', number: 0 })
    if (deck) await this.anki.deck(this.now(deck)).then(async () => { this.profile = await this.anki.profile(); await this.askDecks() }).catch(() => {})
    this.sort(book)
    return { id }
  }
  /** What a book has of its own. focus: 'story' for the fiction prompt, 'facts' for the nonfiction one, or 'custom' for only the book's own. amount: how much of it becomes notes, instead of the usual. exclude, include: a section to leave out of the list or put back, by key. */
  saveBook(id, { focus, amount, exclude, include }) {
    const b = this.book(id)
    if (focus) { if (!PROMPTS[focus] && focus !== 'custom') throw new Error('Unknown focus'); b.focus = focus }
    if (amount) {
      if (!AMOUNTS[amount]) throw new Error('Unknown amount')
      b.amount = amount
      for (const c of b.chapters) if (c.plan?.count) delete c.plan.count      // a chapter they've left out of the plan stays out
    }
    if (exclude || include) b.excluded = { ...this.excluded(b), [exclude || include]: !!exclude }
    this.save(b)
  }
  /** The sections that aren't worth making notes from, by key, and whether each is left out: the person can put one back. Those that are plain from their titles, and any others the AI finds. */
  excluded(book) { return { ...Object.fromEntries(book.chapters.filter(c => c.minor).map(c => [c.key, true])), ...book.excluded } }
  /** Chapters are numbered without them, unless there are already decks with the old numbers. */
  number(book) { const excluded = this.excluded(book); let n = 0; if (!book.chapters.some(c => c.notes.length)) for (const c of book.chapters) c.number = c.key === ABOUT || excluded[c.key] ? 0 : ++n }
  /** Asks the AI, once, whether a book is read for its story or its facts and which sections to leave out. What the person has chosen stays. Until it's known, it's taken to be facts. */
  sort(book) {
    if (book.focus && book.excluded || !this.aiReady()) return
    const sections = book.chapters.filter(c => c.key !== ABOUT)
    if (!this.sorting.has(book.id)) this.sorting.set(book.id, this.ai.ask({ ...this.settings.ai, effort: 'low', schema: schemas.sort, name: 'sort', maxTokens: 8000, messages: sortOut(book, sections) })
      .then(({ data }) => {
        if (this.books.get(book.id) !== book) return
        if (PROMPTS[data.focus]) book.focus ||= data.focus
        if (!book.excluded) {
          book.excluded = Object.fromEntries(data.exclude.map(n => sections[n - 1]).filter(Boolean).map(c => [c.key, true]))
          this.number(book)
        }
        this.save(book)
      })
      .catch(e => { if (!e.kind) console.error(e) }).finally(() => this.sorting.delete(book.id)))
    return this.sorting.get(book.id)
  }
  /** The person is looking at a book. The latest one is listed first. */
  openBook(id) { const b = this.book(id); b.opened = Date.now(); this.save(b) }
  removeBook(id) { this.book(id); this.books.delete(id); this.open.delete(id); this.store.forget(id); this.sweep(); this.changed() }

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
    if (!this.sent.has(book.id)) this.seen.set(book.id, found)      // while the reading app isn't showing the new colors yet, neither do we
    return { epub, found }
  }
  /** Brings a book up to date with the reading app and with Anki, where notes may have been edited since. */
  async look(id) {
    const book = this.book(id)
    this.sort(book)
    const { epub } = await this.highlights(book)
    // Added before sections that aren't in the table of contents were found. What's before one is shorter now.
    epub.chapters.forEach((c, i) => {
      if (!c.unlisted || book.chapters.some(o => o.key === c.key)) return
      const at = book.chapters.findIndex(o => o.key === epub.chapters[i - 1].key)
      if (at >= 0) Object.assign(book.chapters[at], weigh(epub.chapter(book.chapters[at].key).text))
      book.chapters.splice(at + 1 || 1, 0, this.section(epub, c)); this.number(book); this.store.save(book)
    })
    const unweighed = book.chapters.filter(c => c.key !== ABOUT && c.density === undefined)      // added before chapters were weighed
    for (const c of unweighed) Object.assign(c, weigh(epub.chapter(c.key).text))
    if (unweighed.length) this.store.save(book)
    this.profile = await this.anki.profile()
    const notes = book.chapters.flatMap(c => c.notes).filter(n => n.anki && n.profile === this.profile)
    if (this.profile && notes.length) {
      await this.askDecks()
      const now = await this.anki.read(notes.map(n => n.anki))
      // One that's deleted in Anki is gone here too, and back if that's undone.
      for (const n of notes) { const is = now.get(n.anki); n.gone = !is; if (is) { n.type = is.type; n.fields = filled(is.fields); if (is.decks) n.decks = is.decks.map(d => this.known.ids[d]).filter(Boolean) } }
      // Notes from before this was kept belong in their chapter's deck. If it can't be found, they belong where they are.
      for (const c of book.chapters) for (const n of c.notes) if (notes.includes(n) && !n.gone) n.home ??= this.made()[this.deck(book, c)] ?? n.decks?.[0]
      this.store.save(book)
    }
    this.changed()
  }

  // MARK: notes

  /** Runs one job at a time for a chapter, and gives what came of it. What goes wrong is shown on its page, since the person may be somewhere else by then, and gives null. */
  async job(id, key, saying, work) {
    const { book, chapter } = this.chapter(id, key), at = `${id} ${key}`
    if (this.jobs.has(at) || chapter.notes.some(n => this.correcting.has(n.id))) throw new Error('This chapter is still busy.')
    this.jobs.set(at, saying); this.problems.delete(at); this.changed()
    try { return await work(book, chapter) }
    catch (e) { if (!e.kind && !e.offline) console.error(e); this.problems.set(at, e); return null }
    finally { this.jobs.delete(at); if (this.books.has(id)) this.save(book); else this.changed() }
  }
  /** Whether a note was made from a highlight. One that's been given another color since its note was finished is there to be used again. */
  from(n, h) { return n.highlight === h.id && (!n.marked || h.color === this.settings.markColor) }
  /** What the person wrote in the book for us to do with a highlight, or undefined if there's nothing. It can be empty: then it only asks for a note. */
  instruction(h) {
    const start = this.settings.ask, note = h.note.trim(), rest = note.slice(start.length)
    if (start && note.slice(0, start.length).toLowerCase() === start.toLowerCase() && !(/[\p{L}\p{N}]$/u.test(start) && /^[\p{L}\p{N}]/u.test(rest))) return rest.trim()
  }
  /** The same, until it's been followed. It stays in the book, so what's been followed is remembered, and a changed one counts as new. */
  asked(book, h) { const i = this.instruction(h); return i === book.followed?.[h.id] ? undefined : i }
  follow(book, notes, highlights) { for (const h of highlights) if (h.asked !== undefined && notes.some(n => n.highlight === h.id)) book.followed = { ...book.followed, [h.id]: h.asked } }
  /** Whether a highlight must become a note: from its color, or because the person asks for it. */
  must(book, h) { return this.asked(book, h) !== undefined || this.meaning(book.source, h.color) === 'must' }
  /**
   * What the reader highlighted on going back to a chapter that has notes: the highlights in each that must become a note and haven't yet.
   * One that's in a chapter and also in a section of it counts for the section, if that has notes. One whose draft was turned down doesn't come back.
   */
  added(book) {
    const all = book.chapters.flatMap(c => c.notes), no = book.chapters.flatMap(c => c.rejected), taken = new Set(), added = new Map()
    for (const c of this.settings.highlights ? book.chapters.toReversed() : []) if (c.key !== ABOUT && c.notes.length) {
      const l = (this.seen.get(book.id)?.get(c.key) || []).filter(h => this.must(book, h) && !taken.has(h.id) && (this.asked(book, h) !== undefined || !all.some(n => this.from(n, h)) && !no.some(n => n.highlight === h.id && n.color === h.color)))
      for (const h of l) taken.add(h.id)
      if (l.length) added.set(c, l)
    }
    return added
  }
  /** partly: gives the part of the chapter's words to send, from all of them and the highlights. across: the ideas about the whole book it's for, which rest on passages from several chapters. */
  async ask(book, chapter, { task, schema, allowed, only, partly, across, drafts, files = [...new Map((drafts || []).filter(d => d.attached).map(d => [d.attached.file, d.attached])).values()], ...more }) {
    if (!this.aiReady()) throw new Error('Choose an AI in Settings first.')
    await this.sort(book)
    across ||= drafts?.filter(d => d.from)
    const whole = across?.length > 0 && (drafts || []).every(d => d.from)      // and nothing that's about the book itself
    const focus = book.focus || 'facts', truth = chapter.key === ABOUT && !whole ? truths.about : focus === 'story' ? truths.story : '', online = await this.askAnki()
    const types = this.chosenTypes()
    if (!types.length) throw new Error(online ? 'Choose at least one card type in Settings.' : 'Open Anki once, with its AnkiConnect add-on, so I can learn your card types.')
    if (online) {
      this.known.examples = this.settings.style === 'none' ? [] : (await Promise.all(types.map(t => this.anki.examples(t.name, this.settings.style, EXAMPLES)))).flat()
      this.store.write('anki', this.known)
    }
    const { epub, found } = await this.highlights(book), words = epub.chapter(chapter.key), source = across?.length ? this.passages(book, epub, across) : undefined
    const used = chapter.notes.filter(n => !n.out)
    const highlights = !this.settings.highlights ? [] : (found.get(chapter.key) || []).filter(h => !only || only.has(h.id))
      .map(h => { const asked = this.asked(book, h); return { ...h, asked, note: this.instruction(h) === undefined ? h.note : '', meaning: asked !== undefined ? 'must' : used.some(n => this.from(n, h)) ? 'done' : this.meaning(book.source, h.color) } }).filter(h => h.meaning !== 'ignore').map((h, i) => ({ ...h, number: i + 1 }))
    const text = source ? [source.text, whole ? '' : words.text].filter(Boolean).join('\n\n') : partly ? partly(words.text, highlights) : words.text
    const learned = [...book.learned.map(l => ({ ...l, here: true })), ...this.settings.learned.map(l => ({ ...l, here: false }))]
    const { data } = await this.ai.ask({
      ...this.settings.ai, schema: schema(allowed || types, !!truth), name: 'notes', maxTokens: 48000,
      messages: messages({
        task: typeof task === 'function' ? task(focus, text !== words.text) : task, truth, prompt: this.prompt(focus), changed: !!this.settings.prompts[focus], types: allowed || types, examples: this.known.examples || [], own: tidyRules(book.rules), rules: tidyRules(this.settings.rules), learned, book, chapter: whole ? 'the whole book' : chapter.title, text, highlights,
        have: chapter.notes.flatMap(n => [n, ...n.update?.split || []]).filter(n => !n.out && !n.gone && !drafts?.some(d => d.id === n.id)), rejected: [...chapter.rejected, ...chapter.notes.filter(n => n.out && !n.anki || n.gone)],
        files: files.map(f => ({ ...f, data: this.store.attached(f.file).toString('base64') })), ...more, drafts: drafts?.map((d, i) => ({ ...d, number: i + 1, highlight: highlights.find(h => h.id === d.highlight)?.number || 0 })),
      }),
    })
    // Pictures go by their numbers with the AI, and by their files here.
    const place = fields => fields.map(f => ({ ...f, value: f.value.replace(/\[picture ?([^\]]*)\]/gi, (_, n) => /\.jpg$/.test(files[n - 1]?.file) ? `[picture:${files[n - 1].file}]` : '') }))
    const make = raw => {
      const fields = place(raw.fields)
      const n = accept({ ...raw, fields }, allowed || types), h = highlights.find(h => h.number === raw.highlight), within = n && source?.find(n.quote)
      return n && { id: randomUUID(), ...n, highlight: h?.id || '', color: h?.color || '', found: !!(within || words.find(n.quote)), ...within && { in: within }, out: false }
    }
    return { data, make, place, learned, highlights }
  }
  /** Keeps what the AI made of a comment, in the list for this book or for every book. Gives what to show for it, or nothing if it was only meant for once. */
  remember(book, scope, { rule, updates, conflict }, learned, comment) {
    if (scope === 'once') return
    rule = tidy(rule)
    if (!rule) return { rule: '' }
    // What the person wrote wins over it, so they're told.
    const line = tidy(conflict || ''), against = line && [...this.own(book), ...this.own()].find(l => l === line || l.includes(line) || line.includes(l)) || undefined
    const home = scope === 'all' || !book.learned.some(l => l.id === learned[updates - 1]?.id) && this.settings.learned.some(l => l.rule === rule) ? null : book
    this.keepLearned(home, learn((home || this.settings).learned, { rule, against, comment: { ...comment, when: Date.now() } }, learned[updates - 1]?.id))
    return { rule, against }
  }
  /** Shows what was learned from a comment beside the note or drafts it was about, until the app is closed or they comment again. */
  show(at, lesson) { if (lesson) this.learned.set(at, lesson); else this.learned.delete(at) }
  keepLearned(book, list) { if (book) { book.learned = list; this.save(book) } else { this.settings = { ...this.settings, learned: list }; this.store.write('settings', this.settings); this.changed() } }
  /** Changes one of the things learned for a book, or for every book if id is ''. rule: the person's own wording. to: where it goes instead, a book's id or '' for every book. Neither: it's forgotten. */
  changeLearned(id, item, { rule, to } = {}) {
    const book = id ? this.book(id) : null, list = (book || this.settings).learned, l = list.find(l => l.id === item)
    if (!l) throw new Error('That isn’t here any more.')
    if (rule !== undefined) { if (!tidy(rule)) throw new Error('Write what to remember, or delete it.'); return this.keepLearned(book, list.map(o => o === l ? { ...l, rule: tidy(rule), edited: true, against: undefined } : o)) }
    const there = to === undefined ? undefined : to ? this.book(to) : null
    this.keepLearned(book, list.filter(o => o !== l))
    if (to !== undefined) this.keepLearned(there, [...(there || this.settings).learned, l])
  }

  amount(book) { return book.amount || this.settings.amount }
  /** How many notes to suggest for a chapter, from the plan for its book if there is one: never fewer than the highlights that must become one. */
  suggested(book, chapter, focus = book.focus) {
    const must = this.settings.highlights ? (this.seen.get(book.id)?.get(chapter.key) || []).filter(h => this.must(book, h)).length : 0, planned = this.planned(book, chapter).length
    if (planned || this.rated(chapter) && !chapter.notes.length) return this.count(Math.max(must, planned))
    return this.count(Math.max(must, suggest(chapter, focus === 'story', this.amount(book))))
  }
  checkPrompt(book) { if (book.focus === 'custom' && !book.rules.length) throw new Error('Write this book’s custom prompt in Book Settings first.') }
  /** Writes notes for only what's been highlighted since, in each chapter of a book that has any. */
  async createAdded(id) {
    const book = this.book(id)
    this.checkPrompt(book)
    for (const { key } of this.added(book).keys()) {
      const l = this.added(book).get(this.chapter(id, key).chapter)
      if (!l || this.jobs.has(`${id} ${key}`)) continue
      await this.job(id, key, `Writing ${l.length} ${l.length === 1 ? 'note' : 'notes'}…`, async (book, chapter) => {
        const { data, make, highlights } = await this.ask(book, chapter, { task: tasks.added(l.length), schema: schemas.create, only: new Set(l.map(h => h.id)) }), notes = data.notes.map(make).filter(Boolean)
        if (!notes.length) throw new Error('The AI wrote no notes from your new highlights that fit your card types. Try again.')
        chapter.notes.push(...notes); this.follow(book, notes, highlights)
      })
    }
  }
  /** Writes notes for a chapter, on top of any it has. Without a count it's the number suggested for it. */
  create(id, key, count) {
    const { book: b, chapter: c } = this.chapter(id, key)
    this.checkPrompt(b)
    const number = focus => count ? this.count(count) : this.suggested(b, c, focus), n = number(b.focus)
    const ideas = this.ranked(c).slice(0, n), more = count ? n - ideas.length : 0
    const task = (focus, partly) => ideas.length ? tasks.planned(ideas.map(i => i.idea), { more, partly }) : focus === 'story' ? tasks.createStory(number(focus)) : tasks.create(number(focus))
    return this.job(id, key, `Writing ${n} ${n === 1 ? 'note' : 'notes'}…`, async (book, chapter) => {
      // Notes on ideas from the plan need only the paragraphs those come from, and the highlights that must become notes.
      const partly = ideas.length && !more && ideas.every(i => i.at?.length) ? (text, highlights) => excerpt(text, [...ideas.flatMap(i => i.at), ...highlights.filter(h => h.meaning === 'must').flatMap(h => [paragraph(text, h.at[0]), paragraph(text, h.at[1])])]) : undefined
      const { data, make, highlights } = await this.ask(book, chapter, { task, schema: schemas.create, partly }), notes = data.notes.map(make).filter(Boolean)
      if (!notes.length) throw new Error(data.notes.length ? 'The AI’s notes didn’t fit your card types. Try again.' : 'The AI found nothing more worth remembering in this chapter.')
      chapter.notes.push(...notes); this.follow(book, notes, highlights)
      this.settle(book, chapter, ideas)
    })
  }

  // MARK: a whole book

  /** The chapters there can be a plan for. */
  toPlan(book) { const excluded = this.excluded(book); return parts(book.chapters.filter(c => c.key !== ABOUT), c => excluded[c.key] && !c.notes.length) }
  about(book) { return book.chapters.find(c => c.key === ABOUT) }
  /** What there can still be notes about on the page about the book itself. */
  aboutParts(book) { const { notes } = this.about(book); return Object.keys(PARTS).filter(p => !notes.some(n => !n.gone && n.part === p) && (p !== 'cover' || fs.existsSync(book.cover))) }
  coverage(book) { return LEVELS.indexOf(this.amount(book)) + 1 }
  /** Whether a chapter's ideas have been compared with the others. That's also when it gets its reason. */
  rated(chapter) { return chapter.plan?.why !== undefined }
  /** A chapter's ideas that haven't been used, the ones that matter most first. */
  ranked(chapter) { return this.rated(chapter) ? chapter.plan.ideas.filter(i => !i.done).sort((a, b) => a.level - b.level) : [] }
  /** The ones that become notes: as many as the person says, or those the coverage takes in. */
  planned(book, chapter) { const l = this.ranked(chapter), upTo = this.coverage(book); return l.slice(0, chapter.plan?.count ?? l.filter(i => i.level <= upTo).length) }
  /** These have become notes. What the person passed over is settled too, so only a wider coverage brings more. */
  settle(book, chapter, ideas) { if (!chapter.plan?.ideas) return; const upTo = this.coverage(book); for (const i of chapter.plan.ideas) if (ideas.includes(i) || i.level <= upTo) i.done = true; delete chapter.plan.count }
  /** The passages that ideas about the whole book rest on, and which chapter a quote from them is in. */
  passages(book, epub, ideas) {
    const from = new Map()
    for (const { key, at } of ideas.flatMap(i => i.from)) if (at.length && book.chapters.some(c => c.key === key)) from.set(key, [...from.get(key) || [], ...at])
    const l = [...from].map(([key, at]) => ({ key, words: epub.chapter(key), at }))
    return { text: l.map(({ key, words, at }) => `From “${book.chapters.find(c => c.key === key).title}”:\n${excerpt(words.text, at, 0)}`).join('\n\n'), find: q => l.find(({ words }) => words.find(q))?.key }
  }
  /** Whether a chapter is to be read for the plan. One that has notes already isn't, unless they say so. */
  unread(chapter) { return !chapter.plan?.ideas && !(chapter.plan?.off ?? chapter.notes.length > 0) }
  /** What the plan went by. It's out of date if that has changed. */
  basis(book) { return [PLANNER, book.focus || 'facts', ...tidyRules(book.rules)].join('\n') }
  viewPlan(book) {
    const l = this.toPlan(book), run = this.runs.get(book.id)
    return {
      doing: run?.doing || '', at: run?.at || 0, of: run?.of || 0, stopping: !!run?.stopping,
      unread: l.filter(c => this.unread(c)).length, unrated: l.some(c => c.plan?.ideas && !this.rated(c)), old: l.some(c => this.ranked(c).length) && book.basis !== this.basis(book),
      across: this.viewIdeas(book, this.about(book)),
      about: this.aboutParts(book).map(part => ({ part, on: !this.about(book).plan?.off?.includes(part) })),
      chapters: l.map(c => this.viewIdeas(book, c)),
    }
  }
  viewIdeas(book, c) {
    const now = this.planned(book, c)
    return { key: c.key, read: !!c.plan?.ideas, on: c.plan?.ideas ? now.length > 0 : this.unread(c), count: now.length, why: c.plan?.why || '', ideas: (this.rated(c) ? c.plan.ideas : []).filter(i => !i.done).map(i => ({ idea: i.idea, chosen: now.includes(i) })) }
  }
  /** Takes a chapter into the plan or leaves it out, or sets how many notes it gets. Without a key it's every chapter. part: only this one, of what there can be notes about on the page about the book, or 'across' for the ideas about the whole book. */
  pick(id, key, to, part) {
    const book = this.book(id)
    const a = this.about(book)
    if (key === ABOUT && part !== 'across' || !key) { const l = part ? [part] : Object.keys(PARTS), rest = (a.plan?.off || []).filter(p => !l.includes(p)); a.plan = { ...a.plan, off: to ? rest : [...rest, ...l] } }
    for (const c of [...a.plan?.ideas ? [a] : [], ...this.toPlan(book)]) if (!key || c.key === key && (c !== a || part === 'across')) {
      c.plan ||= {}
      if (!c.plan.ideas) c.plan.off = !to
      else if (to === true) { delete c.plan.count; if (!this.planned(book, c).length) c.plan.count = 1 }
      else c.plan.count = Math.min(this.ranked(c).length, Math.max(0, +to))
    }
    this.save(book)
  }
  /** Does something for each of a book's chapters, a few at a time, until it's done, they stop it, or something goes wrong that would for the rest too. That's thrown, for the person to see wherever they are. Otherwise it gives whether it got to the end. */
  async run(book, doing, chapters, work, atOnce = AT_ONCE) {
    const run = { doing, at: 0, of: chapters.length }, left = [...chapters], on = () => !run.stopping && !run.problem && this.books.get(book.id) === book
    this.runs.set(book.id, run); this.changed()
    const next = async () => { while (left.length && on()) {
      const c = left.shift(), at = `${book.id} ${c.key}`
      this.problems.delete(at)
      await (async () => work(c))().catch(e => { if (!e.kind) console.error(e); this.problems.set(at, e) })
      const e = this.problems.get(at); if (STOPS.includes(e?.kind) || e?.offline) { run.problem ||= e; this.problems.delete(at) }
      run.at++; this.changed()
    } }
    await Promise.all(Array.from({ length: atOnce }, next))
    run.doing = ''; this.changed()
    if (run.problem) throw run.problem
    return on()
  }
  free(id) { if (this.runs.get(id)?.doing) throw new Error('This book is still busy.') }
  /** Lets the chapters that are being worked on finish, and starts no more. */
  stop(id) { const run = this.runs.get(id); if (run) run.stopping = true; this.changed() }
  /** Plans the chapters that are ticked and haven't been read. It can stop anywhere, and goes on from there the next time. again: starts over with the ones that have. */
  async plan(id, again = false) {
    const book = this.book(id)
    this.free(id); this.checkPrompt(book)
    if (!this.aiReady()) throw new Error('Choose an AI in Settings first.')
    if (again) { const a = this.about(book); if (a.plan) for (const k of ['ideas', 'why', 'count']) delete a.plan[k]; for (const c of this.toPlan(book)) if (c.plan?.ideas) c.plan = this.ranked(c).length || !c.notes.length ? { off: c.plan.count === 0 } : {}; this.store.save(book) }
    const reader = () => ({ own: tidyRules(book.rules), rules: tidyRules(this.settings.rules), learned: [...book.learned, ...this.settings.learned].map(l => l.rule) })
    const keep = () => { if (this.books.get(id) === book) this.store.save(book) }
    const ask = (schema, name, messages) => this.ai.ask({ ...this.settings.ai, schema, name, maxTokens: 48000, messages }).then(a => a.data)
    const done = await this.run(book, 'Reading', this.toPlan(book).filter(c => this.unread(c)), async c => {
      await this.sort(book); book.basis = this.basis(book)
      const { epub, found } = await this.highlights(book), must = h => this.must(book, h)
      const highlights = (this.settings.highlights ? found.get(c.key) || [] : []).filter(h => !c.notes.some(n => !n.out && this.from(n, h)))
        .map(h => ({ ...h, asked: this.asked(book, h), note: this.instruction(h) === undefined ? h.note : '', meaning: must(h) ? 'must' : this.meaning(book.source, h.color) })).filter(h => h.meaning !== 'ignore').map((h, i) => ({ ...h, number: i + 1 }))
      const text = epub.chapter(c.key).text, paragraphs = text.split('\n').length
      const { ideas } = await ask(planSchemas.ideas, 'ideas', listIdeas({
        ...reader(), book, chapter: c.title, text, highlights, prompt: this.prompt(book.focus || 'facts'), most: Math.max(highlights.filter(h => h.meaning === 'must').length, suggest(c, book.focus === 'story', 'extensive')),
        have: c.notes.filter(n => !n.out && !n.gone), rejected: [...c.rejected, ...c.notes.filter(n => n.out || n.gone)],
      }))
      c.plan = { ideas: ideas.filter(i => i.idea.trim()).map(i => ({ idea: i.idea.trim(), at: i.paragraphs.filter(n => n > 0 && n <= paragraphs), ...highlights[i.highlight - 1]?.meaning === 'must' && { level: 0 } })) }
      keep()
    })
    if (!done) return
    const read = this.toPlan(book).filter(c => c.plan?.ideas)
    if (read.every(c => this.rated(c))) return
    await this.run(book, 'Comparing the chapters', [{ key: '' }], async () => {
      const all = [], home = new Map()
      const chapters = read.map(c => ({ title: c.title, words: c.words, ideas: c.plan.ideas.filter(i => !i.done).map(i => (home.set(i, c.key), { number: all.push(i), idea: i.idea, always: i.level === 0 })) }))
      const data = await ask(planSchemas.rate, 'rate', rateIdeas({ ...reader(), book, chapters, most: ACROSS, have: book.chapters.flatMap(c => c.notes).filter(n => !n.out && !n.gone) }))
      const level = new Map(data.ideas.map(i => [all[i.number - 1], i.level])), same = new Set()
      for (const i of all) if (i.level !== 0) { const l = level.get(i) ?? LEVELS.length; if (l < 1) same.add(i); i.level = Math.min(LEVELS.length, Math.max(1, l)) }
      for (const c of read) c.plan.ideas = c.plan.ideas.filter(i => !same.has(i))
      read.forEach((c, i) => { c.plan.why = data.chapters.find(x => x.number === i + 1)?.why.trim() || c.plan.why || '' })
      // They go with the notes about the book itself. Those that have become notes stay.
      const a = this.about(book), from = l => [...new Set(l)].map(n => all[n - 1]).filter(Boolean).map(i => ({ key: home.get(i), at: i.at || [] }))
      const across = data.across.map(i => ({ idea: i.idea.trim(), level: 1, from: from(i.from) })).filter(i => i.idea && new Set(i.from.map(f => f.key)).size > 1)
      a.plan = { ...a.plan, why: '', ideas: [...(a.plan?.ideas || []).filter(i => i.done), ...across] }
      keep()
    })
    const e = this.problems.get(`${id} `); if (e) { this.problems.delete(`${id} `); throw e }
  }
  /** Writes the notes that are planned, chapter by chapter. */
  async createPlanned(id) {
    const book = this.book(id)
    this.free(id); this.checkPrompt(book)
    const about = this.viewPlan(book).about.filter(p => p.on).map(p => p.part)
    const itself = this.about(book), across = this.planned(book, itself)
    await this.run(book, 'Writing notes', [...about.length || across.length ? [itself] : [], ...this.toPlan(book).filter(c => this.planned(book, c).length)], async c => {
      if (c !== itself) return this.create(id, c.key)
      if (about.length) await this.createAbout(id, about)
      if (across.length && !this.problems.has(`${id} ${ABOUT}`)) await this.createAcross(id, across)
    })
  }
  /** Writes notes from the ideas about the whole book. */
  createAcross(id, ideas) {
    return this.job(id, ABOUT, `Writing ${ideas.length} ${ideas.length === 1 ? 'note' : 'notes'}…`, async (book, chapter) => {
      const { data, make } = await this.ask(book, chapter, { task: tasks.across(ideas.map(i => i.idea)), schema: schemas.create, across: ideas }), notes = data.notes.map(make).filter(Boolean)
      if (!notes.length) throw new Error('The AI’s notes didn’t fit your card types. Try again.')
      chapter.notes.push(...notes.map(n => ({ ...n, from: ideas.flatMap(i => i.from) }))); this.settle(book, chapter, ideas)
    })
  }
  /** Sends every draft in the book to Anki, except those that are skipped. */
  async importBook(id) {
    const book = this.book(id)
    this.free(id)
    if (!await this.askAnki()) await this.anki.call('version')      // for its explanation of what's wrong
    await this.run(book, 'Adding to Anki', book.chapters.filter(c => c.notes.some(n => !n.anki && !n.out)), c => this.import(id, c.key), 1)
  }

  /** Keeps pictures (as JPEG) and PDFs to make notes from, with what's suggested for a chapter. files: [{ name, data }], in base64. */
  attach(id, key, files) {
    const { book, chapter } = this.chapter(id, key), new_ = files.map(({ name, data }) => ({ name, bytes: Buffer.from(data, 'base64') }))
    if ((chapter.attached?.length || 0) + new_.length > ATTACHED) throw new Error(`You can attach up to ${ATTACHED} files at a time.`)
    for (const { name, bytes } of new_) if (bytes[0] !== 0xFF && bytes.subarray(0, 4).toString() !== '%PDF') throw new Error(`“${name}” isn’t a picture or a PDF.`)
    chapter.attached = [...chapter.attached || [], ...new_.map(({ name, bytes }) => ({ name, file: this.store.attach(bytes, bytes[0] === 0xFF ? 'jpg' : 'pdf') }))]
    this.save(book)
  }
  detach(id, key, file) { const { book, chapter } = this.chapter(id, key); chapter.attached = (chapter.attached || []).filter(a => a.file !== file); this.save(book); this.sweep() }
  /** Writes notes for what the person says a chapter should have more of, and from what they've attached. Resolves to their ids, or to null if it didn't work. */
  createSuggested(id, key, text) {
    this.checkPrompt(this.book(id))
    return this.job(id, key, 'Writing notes from your suggestions…', async (book, chapter) => {
      const files = chapter.attached || []
      const { data, make } = await this.ask(book, chapter, { task: tasks.suggested(files.length), schema: schemas.suggested(files.length), feedback: text.trim(), files })
      const notes = data.notes.map(raw => { const n = make(raw), attached = files[raw.attachment - 1]; return n && { ...n, ...attached && { attached } } }).filter(Boolean)
      if (!notes.length) throw new Error(data.notes.length ? 'The AI’s notes didn’t fit your card types. Try again.' : 'The AI wrote no notes from your suggestions. You may have them already, or it couldn’t be sure of the answers.')
      chapter.notes.push(...notes)
      chapter.attached = chapter.attached?.filter(a => !files.includes(a))
      return notes.map(n => n.id)
    })
  }
  /** Writes notes about the book itself, one for each of the parts asked for. */
  createAbout(id, parts) {
    parts = parts.filter(p => PARTS[p])
    if (!parts.length) throw new Error('Choose what to make notes about.')
    return this.job(id, ABOUT, parts.length === 1 ? 'Writing a note…' : `Writing ${parts.length} notes…`, async (book, chapter) => {
      const { data, make } = await this.ask(book, chapter, { task: tasks.about(parts), schema: schemas.about, rejected: [] })
      const notes = data.notes.map(raw => { const n = make(raw); return n && { ...n, part: raw.part } }).filter(n => n && parts.includes(n.part))
      if (!notes.length) throw new Error('The AI’s notes didn’t fit your card types. Try again.')
      chapter.notes.push(...notes)
      chapter.plan = { ...chapter.plan, off: [...new Set([...chapter.plan?.off || [], ...notes.map(n => n.part)])] }      // so one they delete isn't planned again
    })
  }
  /** Does what the person says to the drafts, and remembers it for this book, for all books, or not at all. */
  feedback(id, key, text, scope) {
    if (!SCOPES.includes(scope)) throw new Error('Unknown scope')
    this.learned.delete(`${id} ${key}`)
    return this.job(id, key, 'Changing the drafts…', async (book, chapter) => {
      const drafts = chapter.notes.filter(n => !n.anki && !n.out)
      const { data, make, learned } = await this.ask(book, chapter, { task: tasks.revise, schema: schemas.revise, drafts, feedback: text })
      const swap = new Map(), added = []
      for (const raw of data.notes) { const n = make(raw), old = drafts[raw.replaces - 1]; if (n) old ? swap.set(old.id, [...(swap.get(old.id) || []), { ...n, part: old.part, from: old.from, attached: old.attached }]) : added.push(n) }
      const gone = new Set(data.drop.map(n => drafts[n - 1]?.id).filter(Boolean))
      this.turnDown(chapter, drafts.filter(d => gone.has(d.id) || swap.has(d.id)))
      chapter.notes = [...chapter.notes.flatMap(n => swap.get(n.id) || (gone.has(n.id) ? [] : [n])), ...added]
      this.show(`${id} ${key}`, this.remember(book, scope, data, learned, { said: text.trim() }))
      return true
    })
  }
  /**
   * Changes one draft the way the person says, and learns from it. For a note that's in Anki it's only a new version, until they send that too.
   * These wait in line, so each knows what the ones before it taught. The person's words stay with the note until that's done.
   */
  correct(id, key, note, text, scope) {
    if (!SCOPES.includes(scope)) throw new Error('Unknown scope')
    const { book, chapter } = this.chapter(id, key), n = chapter.notes.find(n => n.id === note)
    if (!n) throw new Error('That note isn’t here any more.')
    if (this.jobs.has(`${id} ${key}`) || this.correcting.has(note)) throw new Error('This chapter is still busy.')
    delete n.problem; delete n.said; this.learned.delete(note)
    if (!text.trim()) return this.save(book)
    n.said = text.trim(); this.correcting.add(note); this.save(book)
    const here = () => this.books.get(id) === book
    return this.line = this.line.then(async () => {
      if (!here()) return
      if (n.anki) { await this.fix(book, chapter, n, scope, here); return }
      const before = { type: n.type, fields: n.fields }
      const { data, make, learned } = await this.ask(book, chapter, { task: tasks.correct, schema: schemas.correct, drafts: [n], feedback: n.said })
      const now = data.notes.map(make).filter(Boolean).map((m, i) => ({ ...m, id: i ? m.id : n.id, part: n.part, from: n.from, attached: n.attached, highlight: m.highlight || n.highlight, color: m.color || n.color }))
      if (!here()) return
      if (data.notes.length && !now.length) throw new Error('The AI’s new version didn’t fit your card types. Try again.')
      const lesson = this.remember(book, scope, data, learned, { said: n.said, before, after: now.map(({ type, fields }) => ({ type, fields })) })
      this.show(note, lesson)
      delete n.said
      if (n.anki) return
      if (now.length) chapter.notes = chapter.notes.flatMap(o => o === n ? now : [o]); else n.out = true
    }).catch(e => { if (!e.kind && !e.offline) console.error(e); n.problem = e.message })
      .finally(() => { this.correcting.delete(note); if (here()) this.save(book); else this.changed() })
  }
  /** Writes a new version of a note that's in Anki: n.update has the fields that change, and the notes that are split off from it. If it's to be another type of note, it has that type and all its fields. */
  async fix(book, chapter, n, scope, here) {
    const was = n.update?.type || n.type, type = this.known.types.find(t => t.name === was), media = [], last = n.update?.type ? n.update.fields : { ...n.fields, ...n.update?.fields }
    if (!type) throw new Error('That card type isn’t one I can change. Use Edit in Anki instead.')
    const said = n.said, words = Object.fromEntries(Object.entries(last).map(([k, v]) => [k, v.replace(MEDIA, m => `[media ${media.push(m)}]`)])), allowed = [type, ...this.chosenTypes().filter(t => t.name !== type.name)]
    const { data, make, place, learned } = await this.ask(book, chapter, { task: tasks.fix, schema: schemas.fix, allowed, drafts: [{ ...n, type: was, fields: words }, ...n.update?.split || []], feedback: said })
    if (!here()) return
    const next = allowed.find(t => t.name === data.type) || type, now = Object.fromEntries(Object.entries(last).filter(([k]) => next.fields.includes(k)))
    for (const { name, value } of place(data.fields)) {
      const v = clean(value)
      if (next.fields.includes(name) && v !== clean((words[name] || '').replace(/&nbsp;/g, ' '))) now[name] = v.replace(/\[media (\d+)\]/g, (_, i) => media[i - 1] || '')
    }
    if (!cardCount(next, now)) throw new Error('The AI’s new version didn’t fit its card type. Try again.')
    const another = next.name !== n.type, fields = another ? filled(now) : Object.fromEntries(next.fields.map(k => [k, now[k] || '']).filter(([k, v]) => v !== (n.fields[k] || ''))), changed = another || Object.keys(fields).length > 0
    const more = data.notes.map(make).filter(Boolean).map(m => ({ ...m, part: n.part, from: n.from, attached: n.attached, highlight: m.highlight || n.highlight, color: m.color || n.color }))
    const lesson = this.remember(book, scope, data, learned, { said, before: { type: n.type, fields: n.fields }, after: [{ type: next.name, fields: filled(now) }, ...more.map(({ type, fields }) => ({ type, fields }))] })
    if (!changed && !more.length && !n.update && !lesson?.rule) throw new Error('The AI didn’t change anything. Say what it should be instead, or use Edit in Anki to change or delete it yourself.')
    if (changed || more.length) n.update = { ...another && { type: next.name }, fields, split: more }; else delete n.update
    this.show(n.id, lesson)
    delete n.said
  }
  /** Leaves a note as it is in Anki after all. */
  discard(id, key, note) { const { book, chapter } = this.chapter(id, key), n = chapter.notes.find(n => n.id === note); if (n) delete n.update; this.save(book) }
  /** Sends the new version of a note to Anki, with what was split off from it. keep: if it's another type now, whether to keep its review history in spite of the full sync that takes. */
  async update(id, key, note, keep = false) {
    const { book, chapter, n } = await this.inAnki(id, key, note), u = n.update
    if (!u || this.correcting.has(note)) throw new Error('There’s no new version to send yet.')
    await this.putPictures([u])
    await this.askDecks(); const is = (await this.anki.read([n.anki])).get(n.anki)
    if (!is) throw new Error('That note has been deleted in Anki.')
    if (is.decks) n.decks = is.decks.map(d => this.known.ids[d]).filter(Boolean)
    if (u.type) {
      const as = { type: u.type, fields: u.fields }, made = keep ? (await this.anki.convert(n.anki, as), n.anki) : await this.anki.replace(n.anki, (await this.where(book, chapter, n)).name, as)
      if (!made) throw new Error('Anki already has a note that starts like this in this deck.')
      Object.assign(n, { type: u.type, anki: made, fields: {} })
    } else if (Object.keys(u.fields).length) await this.anki.change(n.anki, u.fields)
    n.fields = filled({ ...n.fields, ...u.fields })
    for (const k of ['update', 'truth', 'problem']) delete n[k]
    // The rest are drafts like any other if they don't get there.
    const split = u.split || []
    chapter.notes = chapter.notes.flatMap(o => o === n ? [n, ...split] : [o]); this.save(book)
    if (!split.length) return
    await this.send(book, chapter, split, n)
    this.save(book); this.markAll()
    if (split.some(s => !s.anki)) throw new Error('The note is updated, but Anki already has one like what was split off from it. That’s under To review.')
  }
  /** Rewrites a draft as another card type. */
  convert(id, key, note, name) {
    const type = this.known.types.find(t => t.name === name)
    if (!type) throw new Error('That card type isn’t in Anki any more.')
    return this.job(id, key, `Rewriting it as ${name}…`, async (book, chapter) => {
      const old = this.draft(chapter, note), { data, make } = await this.ask(book, chapter, { task: tasks.convert(name), schema: schemas.convert, allowed: [type], drafts: [old] })
      const n = data.notes.map(make).find(Boolean)
      if (!n) throw new Error('The AI couldn’t rewrite that one. Try again.')
      chapter.notes = chapter.notes.map(o => o === old ? { ...n, id: old.id, part: old.part, from: old.from, attached: old.attached, highlight: old.highlight, color: old.color } : o)
    })
  }
  turnDown(chapter, notes) { chapter.rejected = [...chapter.rejected, ...notes.map(n => ({ type: n.type, fields: n.fields, highlight: n.highlight, color: n.color }))].slice(-TURNED_DOWN_KEPT) }
  draft(chapter, note) { const n = chapter.notes.find(n => n.id === note && !n.anki); if (!n) throw new Error('That draft isn’t here any more.'); if (this.correcting.has(note)) throw new Error('That draft is still being changed.'); return n }
  edit(id, key, note, fields) {
    const { book, chapter } = this.chapter(id, key), n = this.draft(chapter, note), type = this.known.types.find(t => t.name === n.type)
    const kept = Object.fromEntries(Object.entries(fields).filter(([, v]) => v.trim()))
    if (type && !cardCount(type, kept)) throw new Error(type.cloze ? 'A cloze note needs a hidden part, written {{c1::like this}}.' : 'That leaves nothing to ask.')
    if (Object.keys({ ...n.fields, ...kept }).some(k => n.fields[k] !== kept[k])) delete n.truth      // the AI said that about its own words
    n.fields = kept; delete n.problem
    this.save(book)
  }
  leaveOut(id, key, note, out) { const { book, chapter } = this.chapter(id, key); this.draft(chapter, note).out = !!out; this.save(book) }

  /** Takes a draft away for good. The AI is told not to write it again. */
  deleteDraft(id, key, note) { const { book, chapter } = this.chapter(id, key), n = this.draft(chapter, note); this.turnDown(chapter, [n]); chapter.notes = chapter.notes.filter(o => o !== n); this.save(book) }

  /** A note that's in the Anki profile that's open. */
  async inAnki(id, key, note) {
    const { book, chapter } = this.chapter(id, key), n = chapter.notes.find(n => n.id === note && n.anki)
    if (!n) throw new Error('That note isn’t in Anki.')
    this.profile = await this.anki.profile()
    if (this.profile && n.profile !== this.profile) throw new Error(`That note is in another Anki profile, “${n.profile}”.`)
    return { book, chapter, n }
  }
  /** Deletes a note here and in Anki. It's back if that's undone in Anki, and until then the AI doesn't write it again. */
  async deleteInAnki(id, key, note) {
    const { book, n } = await this.inAnki(id, key, note)
    if (this.correcting.has(note)) throw new Error('That note is still being changed.')
    await this.anki.delete(n.anki); n.gone = true; this.save(book)
  }
  /** Shows a note in Anki's own window, where the person can change or delete it themselves. */
  async showInAnki(id, key, note) {
    const { n } = await this.inAnki(id, key, note)
    const [card] = await this.anki.call('guiBrowse', { query: `nid:${n.anki}` })
    // Its editor shows once it's selected. Most AnkiConnects have done that by now, and selecting it again can close the editor.
    const selected = await this.anki.call('guiSelectedNotes').catch(() => [])
    if (card && !selected.includes(n.anki)) await this.anki.call('guiSelectNote', { note: card }).catch(() => {})      // in spite of the name, it takes a card. Older AnkiConnects can't.
  }

  /** Sends the drafts that haven't been left out to Anki, or only one of them. From then on Anki has the copy that counts. */
  import(id, key, only) {
    return this.job(id, key, 'Adding to Anki…', async (book, chapter) => {
      const drafts = chapter.notes.filter(n => !n.anki && !n.out && (!only || n.id === only))
      if (!drafts.length) return
      if (!await this.askAnki()) await this.anki.call('version')      // for its explanation of what's wrong
      await this.send(book, chapter, drafts)
      if (only) return
      this.turnDown(chapter, chapter.notes.filter(n => n.out && !n.anki))
      chapter.notes = chapter.notes.filter(n => n.anki || !n.out)
      this.store.save(book)
    }).then(() => this.markAll())
  }

  /** Adds drafts to Anki, and says so in each. from: the note they were split off from. */
  async send(book, chapter, drafts, from) {
    if (chapter.key === ABOUT) await this.putCover(book, drafts)
    await this.putPictures(drafts)
    const { name, at, home } = await this.where(book, chapter, from), ids = await this.anki.add(name, drafts, [TAG]), profile = this.profile
    drafts.forEach((n, i) => { if (ids[i]) { Object.assign(n, { anki: ids[i], profile, home, decks: [at], when: Date.now() }); delete n.problem } else n.problem = 'Anki already has a note that starts like this in this deck.' })
  }

  /** Puts the picture of the book's cover where the drafts ask for it. */
  async putCover(book, drafts) {
    const asking = drafts.filter(n => Object.values(n.fields).some(v => v.includes(COVER)))
    if (!asking.length) return
    if (!fs.existsSync(book.cover)) throw new Error('The picture of this book’s cover isn’t there any more. Skip the note that uses it.')
    const picture = await this.anki.picture(`anki-read-${book.id}`, fs.readFileSync(book.cover))
    for (const n of asking) n.fields = Object.fromEntries(Object.entries(n.fields).map(([k, v]) => [k, v.replaceAll(COVER, picture)]))
  }

  /** Puts what the person attached where the drafts show it. */
  async putPictures(drafts) {
    for (const n of drafts) for (const [k, v] of Object.entries(n.fields)) {
      let now = v
      for (const [mark, file] of v.matchAll(PICTURE)) now = now.replace(mark, await this.anki.picture(`anki-read-picture-${file.slice(0, -4)}`, this.store.attached(file)))
      if (now !== v) n.fields = { ...n.fields, [k]: now }
    }
  }

  // MARK: coloring what's in Anki

  unmarked(book) { return this.settings.mark && this.source(book).mark ? book.chapters.flatMap(c => c.notes.filter(n => n.anki && !n.marked && !n.gone)) : [] }

  /** Colors the passages of every imported note that isn't colored yet, and does it again for any the reading app wrote over. */
  markAll() { return this.marking ??= this.markBooks().finally(() => { this.marking = null }) }
  /** The same, once the reading app has been closed. It may have written over the colors as it closed, after they were last looked at. */
  async markAgain() { await this.marking; await this.markAll() }
  async markBooks() {
    for (const book of this.books.values()) {
      const notes = this.unmarked(book), source = this.source(book)
      try {
        if (!notes.length) continue
        const sent = notes.every(n => this.sent.get(book.id)?.has(n.id))
        let state = await source.settle(book.ref)
        if (sent && state === 'waiting') continue
        if (!sent || !state) {
          if (!state) this.sent.delete(book.id)
          const { epub, found } = await this.highlights(book)
          const all = book.chapters.flatMap(c => c.notes.filter(n => n.anki))
          const marks = book.chapters.flatMap(c => { const l = found.get(c.key) || []; return this.marks(epub.chapter(c.key), l, all.filter(n => c.notes.includes(n) || n.in === c.key || l.some(h => h.id === n.highlight)), notes) })
          if (!await source.mark(book.ref, marks, this.settings.markColor)) continue
          this.sent.set(book.id, new Set(notes.map(n => n.id)))
          state = await source.settle(book.ref)
        }
        if (state !== 'kept') { this.changed(); continue }
        for (const n of notes) n.marked = true
        this.sent.delete(book.id)
        await this.highlights(book)
        this.save(book)
      } catch (e) { console.error('Coloring', book.title, e.message) }
    }
  }
  // A note's passage is colored where it's highlighted, or all of it if it isn't. The rest of a highlight keeps its color.
  // notes: the ones in Anki from this chapter, or from a highlight it shares with its own sections. now: every note that isn't colored yet.
  marks(words, highlights, notes, now) {
    const found = new Map(notes.map(n => [n, words.find(n.quote)])), recolor = new Set(), fresh = []
    for (const n of notes) if (now.includes(n)) {
      const at = found.get(n), own = highlights.find(h => h.id === n.highlight)
      const near = at ? highlights.filter(h => overlap(h.at, at) >= Math.min(size(h.at), size(at)) / 2) : []
      if (own && !near.includes(own) && (!near.length || overlap(own.at, at))) near.push(own)
      if (own || near.some(h => overlap(h.at, at) >= size(at) / 2)) near.forEach(h => recolor.add(h))
      else if (at) fresh.push([...at])
    }
    const joined = fresh.sort((a, b) => a[0] - b[0]).reduce((l, r) => { const last = l.at(-1); if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]); else l.push(r); return l }, [])
    return [...[...recolor].flatMap(h => this.split(words, h, notes, found)), ...joined.map(r => ({ cfi: words.cfi(r), text: words.text.slice(...r) })).filter(m => m.cfi)]
  }
  // Which of a highlight's sentences are in Anki. One that must become a note has done so, and changes as a whole: any of it left would ask for another. Whole sentences, so no stray words are left behind in the old color.
  split(words, h, notes, found) {
    const text = words.text.slice(...h.at), whole = [{ recolor: h.id }], done = this.settings.markColor
    // One that's already in the new color may be ours, from before the reading app wrote it back. Its note remembers what it was.
    const color = h.color !== done ? h.color : notes.find(n => n.highlight === h.id && n.color && n.color !== done)?.color
    if (!color || this.meaning('', color) === 'must' || letters(text) !== letters(h.text)) return whole      // it runs on into another chapter
    const parts = []
    for (const { segment, index } of SENTENCES.segment(text)) {
      const at = [h.at[0] + index, h.at[0] + index + segment.length]
      const sent = [...found.values()].some(q => q && letters(words.text.slice(Math.max(at[0], q[0]), Math.min(at[1], q[1]))))
      if (parts.at(-1)?.sent === sent) parts.at(-1).at[1] = at[1]; else parts.push({ at, sent })
    }
    if (!parts.some(p => p.sent) || !parts.some(p => !p.sent)) return whole
    const pieces = parts.map(({ at: [a, b], sent }) => { b = a + words.text.slice(a, b).trimEnd().length; return { cfi: words.cfi([a, b]), text: words.text.slice(a, b), color: sent ? done : color } })
    if (pieces.some(p => !p.cfi)) return whole
    const first = pieces.find(p => p.color === done)
    return [{ ...first, recolor: h.id }, ...pieces.filter(p => p !== first).map(p => ({ ...p, like: h.id }))]
  }
}
