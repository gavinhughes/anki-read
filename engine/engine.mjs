// The app's rules: what happens when the person adds a book, asks for notes, says what they think of them, and sends them to Anki.
import { EventEmitter } from 'node:events'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import { cardCount } from './anki.mjs'
import { AMOUNTS, level, suggest, weigh } from './amount.mjs'
import { accept, COVER, messages, PARTS, schemas, sortOut, tasks, truths } from './cards.mjs'
import { ABOUT, Epub } from './epub.mjs'
import { PROMPTS } from './prompt.mjs'

export const DEFAULTS = {
  ai: { way: '', model: '', effort: 'medium' },
  amount: 'standard',                              // how many notes to suggest for a chapter: 'few', 'standard' or 'many'
  deck: '{app}::{book}::{number} {chapter}',
  types: null,                                     // names of card types, or null for the ones used most in the last year
  style: '',                                       // the deck whose notes show the AI the person's style, '' for all of them, 'none' for no notes
  prompts: { facts: '', story: '' },               // how to write notes, in the person's words, or '' for the usual ones
  highlights: true,
  colors: {},                                      // what each color means: 'must', 'interest', 'done' or 'ignore'
  mark: true, markColor: 'violet',                // color passages in the reading app once they're in Anki
  rules: [],
  lessons: [],                                     // what the person said about single notes: { rule, said, before, after }
}
const MEANINGS = ['must', 'interest', 'done', 'ignore'], SCOPES = ['book', 'all', 'once']
const TAG = 'anki-read', EXAMPLES = 10, AUTO_TYPES = 4, TURNED_DOWN_KEPT = 100, BOOKS_OPEN = 2, MAX_NOTES = 100, LESSONS_KEPT = 30
const overlap = (a, b) => Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0]))
const size = r => r[1] - r[0]
// A correction goes when the person removes the rule that came from it, and follows the rule when it's reworded.
const follow = (lessons = [], old, now) => lessons.flatMap(l => {
  if (now.includes(l.rule) || !old.includes(l.rule)) return [l]
  return now.length === old.length ? [{ ...l, rule: now[old.indexOf(l.rule)] }] : []
})
const aboutTheBook = () => ({ key: ABOUT, title: 'About the Book', depth: 0, number: 0, minor: false, words: 0, notes: [], rejected: [] })
const tidy = r => String(r).replace(/\s+/g, ' ').trim()
const lines = l => { const all = l.map(tidy); while (all.at(-1) === '') all.pop(); return all }      // as they were typed
const tidyRules = l => [...new Set(l.map(tidy).filter(Boolean))]

export class Engine extends EventEmitter {
  /** openPage: shows a web address in the person's browser. */
  constructor({ store, sources, anki, ai, openPage }) {
    super()
    Object.assign(this, { store, anki, ai, openPage })
    this.sources = new Map(sources.map(s => [s.id, s]))
    this.settings = { ...DEFAULTS, ...store.read('settings', {}) }
    this.known = store.read('anki', { types: [], decks: [] })      // what Anki said last time, for when it's closed
    this.books = new Map(store.books().map(b => [b.id, b]))
    for (const b of this.books.values()) if (b.chapters[0]?.key !== ABOUT) b.chapters.unshift(aboutTheBook())
    this.colors = {}; this.profile = ''
    this.open = new Map()        // books being read, latest last
    this.jobs = new Map(); this.problems = new Map(); this.seen = new Map()
    this.correcting = new Set(); this.learned = new Map(); this.line = Promise.resolve()      // notes the person has said something about, one after another
    this.sorting = new Map()     // books the AI is being asked about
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
      settings: { ...s, prompts: { facts: this.prompt('facts'), story: this.prompt('story') }, defaultPrompts: PROMPTS, types, auto: !s.types, colors: undefined, lessons: undefined },
      colors: Object.entries(this.colors).flatMap(([source, l]) => l.map(c => ({ ...c, source, meaning: this.meaning(source, c.id) }))),
      ways: this.ai.ways(), ready: this.aiReady(),
      anki: { profile: this.profile, types: this.known.types.map(t => ({ name: t.name, used: t.used, fields: t.fields, cloze: t.cloze })), decks: this.known.decks },
      books: [...this.books.values()].sort((a, b) => a.title.localeCompare(b.title)).map(b => ({
        id: b.id, title: b.title, author: b.author, cover: b.cover, app: this.source(b).name, focus: b.focus || '', amount: this.amount(b), rules: b.rules, waiting: this.unmarked(b).length,
        chapters: b.chapters.map(c => this.viewChapter(b, c)),
      })),
    }
  }
  viewChapter(book, c) {
    const at = `${book.id} ${c.key}`, types = this.known.types, seen = this.seen.get(book.id)?.get(c.key) || []
    const colors = [...new Set(seen.map(h => h.color))].map(color => ({ color, count: seen.filter(h => h.color === color).length }))
    return {
      key: c.key, title: c.title, depth: c.depth, number: c.number, minor: c.minor, words: c.words, density: c.density === undefined ? undefined : level(c.density), suggested: this.suggested(book, c), deck: this.deck(book, c), highlights: colors,
      excluded: this.excluded(book)[c.key],
      busy: this.jobs.get(at) || '', problem: this.problems.get(at) || '',
      notes: c.notes.map(n => ({ ...n, cards: cardCount(types.find(t => t.name === n.type), n.fields), busy: this.correcting.has(n.id), learned: this.learned.get(n.id) })),
    }
  }
  aiReady() { const { way, model } = this.settings.ai; return this.ai.ways().some(w => w.id === way && w.ready && w.models.some(m => m.id === model)) }
  /** What's sent for a book whose focus this is. For 'custom' it's nothing: the book's own prompt goes with the rules, as it does for every book. */
  prompt(focus) { return this.settings.prompts[focus] || PROMPTS[focus] || '' }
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
    if (patch.amount) { if (!AMOUNTS[patch.amount]) throw new Error('Unknown amount'); s.amount = patch.amount }
    if (patch.deck !== undefined) { if (!/\{chapter\}/.test(patch.deck)) throw new Error('The deck name needs {chapter}, or every chapter would share one deck.'); s.deck = patch.deck.trim() }
    if (patch.types !== undefined) { if (patch.types && !patch.types.length) throw new Error('Keep at least one card type.'); s.types = patch.types }
    for (const [focus, p] of Object.entries(patch.prompts || {})) { if (!PROMPTS[focus]) throw new Error('Unknown focus'); s.prompts[focus] = p.trim() === PROMPTS[focus] ? '' : p.trim() }
    for (const k of ['style', 'highlights', 'mark', 'markColor']) if (patch[k] !== undefined) s[k] = patch[k]
    if (patch.color) { if (!MEANINGS.includes(patch.color.meaning)) throw new Error('That isn’t something a color can mean.'); s.colors[patch.color.id] = patch.color.meaning }
    if (patch.rules) { s.rules = lines(patch.rules); s.lessons = follow(s.lessons, this.settings.rules, s.rules) }
    if (patch.lessons) s.lessons = patch.lessons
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
  /** The book's custom prompt, a line for each rule. What the AI learns about the book is added to it. */
  saveRules(id, rules) { const b = this.book(id), old = b.rules; b.rules = lines(rules); b.lessons = follow(b.lessons, old, b.rules); this.save(b) }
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
    const chapters = epub.chapters.map(c => ({ key: c.key, title: c.title, depth: c.depth, number: c.number, minor: c.minor, ...weigh(epub.chapter(c.key).text), notes: [], rejected: [] }))
    const book = { id, source, ref, title: found.title, author: found.author, cover: found.cover, rules: [], chapters: [aboutTheBook(), ...chapters.filter(c => c.words)] }
    this.books.set(id, book)
    this.save(book)
    // Its deck, so it's there in Anki from the start. If Anki is closed, it's made with the first notes instead.
    const deck = this.deck(book, { title: '', number: 0 })
    if (deck) await this.anki.call('createDeck', { deck }).catch(() => {})
    this.sort(book)
    return { id }
  }
  /** What a book has of its own. focus: 'story' for the fiction prompt, 'facts' for the nonfiction one, or 'custom' for only the book's own. amount: how many notes to suggest, instead of the usual. exclude, include: a section to leave out of the list or put back, by key. */
  saveBook(id, { focus, amount, exclude, include }) {
    const b = this.book(id)
    if (focus) { if (!PROMPTS[focus] && focus !== 'custom') throw new Error('Unknown focus'); b.focus = focus }
    if (amount) { if (!AMOUNTS[amount]) throw new Error('Unknown amount'); b.amount = amount }
    if (exclude || include) b.excluded = { ...this.excluded(b), [exclude || include]: !!exclude }
    this.save(b)
  }
  /** The sections that aren't worth making notes from, by key, and whether each is left out: the person can put one back. Until the AI has said, it goes by their titles. */
  excluded(book) { return book.excluded || Object.fromEntries(book.chapters.filter(c => c.minor).map(c => [c.key, true])) }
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
          // Chapters are numbered without them, unless there are already decks with the old numbers.
          let n = 0
          if (!book.chapters.some(c => c.notes.length)) for (const c of sections) c.number = book.excluded[c.key] ? 0 : ++n
        }
        this.save(book)
      })
      .catch(e => { if (!e.kind) console.error(e) }).finally(() => this.sorting.delete(book.id)))
    return this.sorting.get(book.id)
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
    this.sort(book)
    const { epub } = await this.highlights(book), unweighed = book.chapters.filter(c => c.key !== ABOUT && c.density === undefined)      // added before chapters were weighed
    for (const c of unweighed) Object.assign(c, weigh(epub.chapter(c.key).text))
    if (unweighed.length) this.store.save(book)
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
    if (this.jobs.has(at) || chapter.notes.some(n => this.correcting.has(n.id))) throw new Error('This chapter is still busy.')
    this.jobs.set(at, saying); this.problems.delete(at); this.changed()
    try { await work(book, chapter) }
    catch (e) { if (!e.kind && !e.offline) console.error(e); this.problems.set(at, e.message) }
    finally { this.jobs.delete(at); if (this.books.has(id)) this.save(book); else this.changed() }
  }
  async ask(book, chapter, { task, schema, allowed, ...more }) {
    if (!this.aiReady()) throw new Error('Choose an AI in Settings first.')
    await this.sort(book)
    const focus = book.focus || 'facts', truth = chapter.key === ABOUT ? truths.about : focus === 'story' ? truths.story : '', online = await this.askAnki()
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
    const rules = this.rules(book)
    const { data } = await this.ai.ask({
      ...this.settings.ai, schema: schema(allowed || types, !!truth), name: 'notes', maxTokens: 48000,
      messages: messages({
        task: typeof task === 'function' ? task(focus) : task, truth, prompt: this.prompt(focus), types: allowed || types, examples: this.known.examples || [], rules, lessons: [...this.settings.lessons, ...book.lessons || []].filter(l => rules.includes(l.rule)), book, chapter: chapter.title, text: words.text, highlights,
        have: chapter.notes.filter(n => !n.out && !more.drafts?.some(d => d.id === n.id)), rejected: [...chapter.rejected, ...chapter.notes.filter(n => n.out && !n.anki)],
        ...more, drafts: more.drafts?.map((d, i) => ({ ...d, number: i + 1, highlight: highlights.find(h => h.id === d.highlight)?.number || 0 })),
      }),
    })
    const make = raw => {
      const n = accept(raw, allowed || types), h = highlights.find(h => h.number === raw.highlight)
      return n && { id: randomUUID(), ...n, highlight: h?.id || '', color: h?.color || '', found: !!words.find(n.quote), out: false }
    }
    return { data, make, rules }
  }
  rules(book) { return tidyRules([...this.settings.rules, ...book.rules]) }
  /** Keeps what the AI made of the person's words: as a new rule, or in place of the one it says the same as. */
  remember(book, scope, { rule, updates }, rules, lesson) {
    [rule] = tidyRules([rule])
    if (!rule || scope === 'once') return ''
    const all = scope === 'all', own = all ? this.settings.rules : book.rules, at = own.indexOf(rules[updates - 1])
    if (at >= 0) rule === own[at] || this.keepRules(book, all, own.with(at, rule))
    else if (all || !this.settings.rules.includes(rule)) this.keepRules(book, all, [...own, rule])
    if (lesson) {
      const lessons = [...(all ? this.settings : book).lessons || [], { rule, ...lesson }].slice(-LESSONS_KEPT)
      if (all) this.saveSettings({ lessons }); else book.lessons = lessons
    }
    return rule
  }
  keepRules(book, all, rules) { if (all) this.saveSettings({ rules }); else this.saveRules(book.id, rules) }

  amount(book) { return book.amount || this.settings.amount }
  /** How many notes to suggest for a chapter: never fewer than the highlights that must become one. */
  suggested(book, chapter, focus = book.focus) {
    const must = this.settings.highlights ? (this.seen.get(book.id)?.get(chapter.key) || []).filter(h => this.meaning(book.source, h.color) === 'must').length : 0
    return this.count(Math.max(must, suggest(chapter, focus === 'story', this.amount(book))))
  }
  /** Writes notes for a chapter, on top of any it has. Without a count it's the number suggested for it. */
  create(id, key, count) {
    const { book: b, chapter: c } = this.chapter(id, key)
    if (b.focus === 'custom' && !b.rules.length) throw new Error('Write this book’s custom prompt in Book Settings first.')
    const number = focus => count ? this.count(count) : this.suggested(b, c, focus), n = number(b.focus)
    const task = focus => focus === 'story' ? tasks.createStory(number(focus)) : tasks.create(number(focus))
    return this.job(id, key, `Writing ${n} ${n === 1 ? 'note' : 'notes'}…`, async (book, chapter) => {
      const { data, make } = await this.ask(book, chapter, { task, schema: schemas.create }), notes = data.notes.map(make).filter(Boolean)
      if (!notes.length) throw new Error(data.notes.length ? 'The AI’s notes didn’t fit your card types. Try again.' : 'The AI found nothing more worth remembering in this chapter.')
      chapter.notes.push(...notes)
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
    })
  }
  /** Does what the person says to the drafts, and remembers it for this book, for all books, or not at all. */
  feedback(id, key, text, scope) {
    if (!SCOPES.includes(scope)) throw new Error('Unknown scope')
    return this.job(id, key, 'Changing the drafts…', async (book, chapter) => {
      const drafts = chapter.notes.filter(n => !n.anki && !n.out)
      const { data, make, rules } = await this.ask(book, chapter, { task: tasks.revise, schema: schemas.revise, drafts, feedback: text })
      const swap = new Map(), added = []
      for (const raw of data.notes) { const n = make(raw), old = drafts[raw.replaces - 1]; if (n) old ? swap.set(old.id, [...(swap.get(old.id) || []), { ...n, part: old.part }]) : added.push(n) }
      const gone = new Set(data.drop.map(n => drafts[n - 1]?.id).filter(Boolean))
      this.turnDown(chapter, drafts.filter(d => gone.has(d.id) || swap.has(d.id)))
      chapter.notes = [...chapter.notes.flatMap(n => swap.get(n.id) || (gone.has(n.id) ? [] : [n])), ...added]
      this.remember(book, scope, data, rules)
    })
  }
  /**
   * Changes one draft the way the person says, and learns from it. A note that's in Anki stays as it is there, and is only learned from.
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
      const before = { type: n.type, fields: n.fields }
      const { data, make, rules } = await this.ask(book, chapter, { task: tasks.correct, schema: schemas.correct, drafts: [n], feedback: n.said })
      const now = data.notes.map(make).filter(Boolean).map((m, i) => ({ ...m, id: i ? m.id : n.id, part: n.part, highlight: m.highlight || n.highlight, color: m.color || n.color }))
      if (!here()) return
      if (data.notes.length && !now.length) throw new Error('The AI’s new version didn’t fit your card types. Try again.')
      const rule = this.remember(book, scope, data, rules, { said: n.said, before, after: now.map(({ type, fields }) => ({ type, fields })) })
      if (scope !== 'once') this.learned.set(note, rule)
      delete n.said
      if (n.anki) return
      if (now.length) chapter.notes = chapter.notes.flatMap(o => o === n ? now : [o]); else n.out = true
    }).catch(e => { if (!e.kind && !e.offline) console.error(e); n.problem = e.message })
      .finally(() => { this.correcting.delete(note); if (here()) this.save(book); else this.changed() })
  }
  /** Rewrites a draft as another card type. */
  convert(id, key, note, name) {
    const type = this.known.types.find(t => t.name === name)
    if (!type) throw new Error('That card type isn’t in Anki any more.')
    return this.job(id, key, `Rewriting it as ${name}…`, async (book, chapter) => {
      const old = this.draft(chapter, note), { data, make } = await this.ask(book, chapter, { task: tasks.convert(name), schema: schemas.convert, allowed: [type], drafts: [old] })
      const n = data.notes.map(make).find(Boolean)
      if (!n) throw new Error('The AI couldn’t rewrite that one. Try again.')
      chapter.notes = chapter.notes.map(o => o === old ? { ...n, id: old.id, part: old.part, highlight: old.highlight, color: old.color } : o)
    })
  }
  turnDown(chapter, notes) { chapter.rejected = [...chapter.rejected, ...notes.map(n => ({ type: n.type, fields: n.fields }))].slice(-TURNED_DOWN_KEPT) }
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

  /** Shows a note in Anki's own window, the only place it can be changed or deleted once it's there. */
  async showInAnki(id, key, note) {
    const n = this.chapter(id, key).chapter.notes.find(n => n.id === note && n.anki)
    if (!n) throw new Error('That note isn’t in Anki.')
    this.profile = await this.anki.profile()
    if (this.profile && n.profile !== this.profile) throw new Error(`That note is in another Anki profile, “${n.profile}”.`)
    const [card] = await this.anki.call('guiBrowse', { query: `nid:${n.anki}` })
    if (card) await this.anki.call('guiSelectNote', { note: card }).catch(() => {})      // so its editor shows. In spite of the name, it takes a card. Older AnkiConnects can't.
  }

  /** Sends the drafts that haven't been left out to Anki. From then on Anki has the only copy that can be edited. */
  import(id, key) {
    return this.job(id, key, 'Adding to Anki…', async (book, chapter) => {
      const drafts = chapter.notes.filter(n => !n.anki && !n.out)
      if (!drafts.length) return
      if (!await this.askAnki()) await this.anki.call('version')      // for its explanation of what's wrong
      if (chapter.key === ABOUT) await this.putCover(book, drafts)
      const ids = await this.anki.add(this.deck(book, chapter), drafts, [TAG]), profile = this.profile
      drafts.forEach((n, i) => { if (ids[i]) { Object.assign(n, { anki: ids[i], profile, when: Date.now() }); delete n.problem } else n.problem = 'Anki already has a note that starts like this in this deck.' })
      this.turnDown(chapter, chapter.notes.filter(n => n.out && !n.anki))
      chapter.notes = chapter.notes.filter(n => n.anki || !n.out)
      this.store.save(book)
    }).then(() => this.markAll())
  }

  /** Puts the picture of the book's cover where the drafts ask for it. */
  async putCover(book, drafts) {
    const asking = drafts.filter(n => Object.values(n.fields).some(v => v.includes(COVER)))
    if (!asking.length) return
    if (!fs.existsSync(book.cover)) throw new Error('The picture of this book’s cover isn’t there any more. Skip the note that uses it.')
    const picture = await this.anki.picture(`anki-read-${book.id}`, fs.readFileSync(book.cover))
    for (const n of asking) n.fields = Object.fromEntries(Object.entries(n.fields).map(([k, v]) => [k, v.replaceAll(COVER, picture)]))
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
