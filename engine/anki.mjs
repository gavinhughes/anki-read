// Talks to Anki through the AnkiConnect add-on.
const SPECIAL = new Set(['FrontSide', 'Tags', 'Type', 'Deck', 'Subdeck', 'CardFlag', 'Card'])
const text = html => html.replace(/<br\s*\/?>|<\/(div|p|li)>/gi, '\n').replace(/<(?!\/?(i|b|u|em|strong|sub|sup)\b)[^>]+>/gi, '').replace(/&nbsp;/g, ' ').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim()

export class Anki {
  constructor({ url = 'http://127.0.0.1:8765' } = {}) { this.url = url; this.last = Promise.resolve() }

  /** One request at a time: AnkiConnect turns some away when many come at once, as when several chapters are written. */
  call(action, params) { return this.last = this.last.catch(() => {}).then(() => this.send(action, params)) }
  async send(action, params = {}) {
    let r
    try {
      r = await (await fetch(this.url, { method: 'POST', body: JSON.stringify({ action, version: 6, params }), signal: AbortSignal.timeout(20000) })).json()
    } catch (e) {
      throw Object.assign(new Error(e.name === 'TimeoutError' ? 'Anki isn’t answering. It may be showing a message that needs you.' : 'I can’t reach Anki. Open it, and check that its AnkiConnect add-on is installed.'), { offline: true })
    }
    if (r.error) throw new Error(`Anki said: ${r.error}`)
    return r.result
  }

  /** The profile that's open in Anki, or '' if none is yet or Anki can't be reached. */
  async profile() { return await this.call('getActiveProfile').catch(e => { if (e.offline) return ''; throw e }) ?? '' }

  /** The card types that can hold text, with their fields and what each card shows. used: how many notes were added in the last year. */
  async types() {
    const names = await this.call('modelNames')
    const ask = names.flatMap(modelName => [
      { action: 'modelFieldNames', params: { modelName } }, { action: 'modelTemplates', params: { modelName } },
      { action: 'findNotes', params: { query: `"note:${modelName.replace(/(["*_\\])/g, '\\$1')}" added:365` } },
    ])
    const got = (await this.call('multi', { actions: ask.map(a => ({ ...a, version: 6 })) })).map(r => r?.result ?? r)
    return names.map((name, i) => {
      const [fields, templates, notes] = got.slice(i * 3, i * 3 + 3)
      const cards = Object.values(templates).map(t => ({ front: t.Front, back: t.Back }))
      return { name, fields, cards, cloze: cards.some(c => /\{\{[^}]*cloze:/.test(c.front)), used: notes.length }
    }).filter(t => !/image occlusion/i.test(t.name))
  }

  /** The ID of every deck, by its name. A deck keeps its ID when it's renamed or moved. */
  async decks() { return this.call('deckNamesAndIds') }
  /** Makes a deck if it isn't there, and gives its ID. */
  async deck(name) { return this.call('createDeck', { deck: name }) }

  /** Recent notes of a type, spread over the last hundred or so, with only their words. deck: '' for every deck. */
  async examples(type, deck, count) {
    const ids = (await this.call('findNotes', { query: `"note:${type}"${deck ? ` "deck:${deck}"` : ''}` })).sort((a, b) => b - a).slice(0, count * 12)
    const notes = ids.length ? await this.call('notesInfo', { notes: ids }) : []
    const usable = notes.filter(n => n.fields && !Object.values(n.fields).some(f => /<img|\[sound:/.test(f.value)))
    const step = Math.max(1, usable.length / count)
    return Array.from({ length: Math.min(count, usable.length) }, (_, i) => usable[Math.floor(i * step)]).map(n => ({
      type, fields: Object.fromEntries(Object.entries(n.fields).map(([k, f]) => [k, text(f.value).slice(0, 400)]).filter(([, v]) => v)),
    }))
  }

  /** Adds notes to a deck. Gives an ID for each, or null for one that's already in that deck. */
  async add(deck, notes, tags) {
    const full = notes.map(n => ({ deckName: deck, modelName: n.type, fields: n.fields, tags, options: { allowDuplicate: false, duplicateScope: 'deck', duplicateScopeOptions: { deckName: deck, checkChildren: false } } }))
    const can = await this.call('canAddNotes', { notes: full }), fine = full.filter((_, i) => can[i])
    const ids = fine.length ? await this.call('addNotes', { notes: fine }) : []
    let k = 0
    return can.map(ok => ok ? ids[k++] ?? null : null)
  }

  /** Changes some of a note's fields. Its cards keep their place in the person's reviews. */
  async change(id, fields) { await this.call('updateNoteFields', { note: { id, fields } }) }

  async delete(id) { await this.call('deleteNotes', { notes: [id] }) }

  /** Makes a note another type. Its cards keep their review history, but the next sync has to be a full one, which can lose what other devices haven't synced. */
  async convert(id, { type, fields }) { const [{ tags }] = await this.call('notesInfo', { notes: [id] }); await this.call('updateNoteModel', { note: { id, modelName: type, fields, tags } }) }
  /** Puts a new note of another type in the place of one, which needs no full sync. Gives the new ID, or null if it's already in that deck. */
  async replace(id, deck, note) {
    const [old] = await this.call('notesInfo', { notes: [id] }), [made] = await this.add(deck, [note], old.tags)
    if (made) await this.delete(id)
    return made
  }

  /** Keeps a picture in Anki, and gives what shows it in a field. */
  async picture(name, bytes) {
    const filename = `${name}.${bytes[0] === 0xFF ? 'jpg' : 'png'}`
    return `<img src="${await this.call('storeMediaFile', { filename, data: bytes.toString('base64') })}">`
  }

  /** What notes say now and the names of the decks their cards are in, by ID. One that has been deleted is missing. While a card is in a filtered deck it doesn't say which deck it's from, so then there are no decks. */
  async read(ids) {
    const notes = (ids.length ? await this.call('notesInfo', { notes: ids }) : []).filter(n => n?.noteId)
    const [decks, filtered] = notes.length ? await Promise.all([this.call('getDecks', { cards: notes.flatMap(n => n.cards) }), this.call('findCards', { query: 'deck:filtered' })]) : [{}, []]
    const at = new Map(Object.entries(decks).flatMap(([name, cards]) => cards.map(c => [c, name]))), away = new Set(filtered)
    return new Map(notes.map(n => [n.noteId, { type: n.modelName, fields: Object.fromEntries(Object.entries(n.fields).map(([k, f]) => [k, f.value])), decks: n.cards.some(c => away.has(c)) ? undefined : [...new Set(n.cards.map(c => at.get(c)).filter(Boolean))] }]))
  }
}

/** How many cards Anki will make from a note, or 0 if it won't take it. */
export const cardCount = (type, fields) => cardsOf(type, fields).length
/** Which of a type's cards Anki will make from a note, by their place in it, from 0. */
export function cardsOf(type, fields) {
  if (!type) return []
  const has = f => !!(fields[f] || '').replace(/<(?!img)[^>]*>|&nbsp;|\s/g, '')
  if (type.cloze) return [...new Set(Object.values(fields).flatMap(v => [...v.matchAll(/\{\{c(\d+)::/g)].map(m => m[1] - 1)))]
  return type.cards.flatMap(({ front }, i) => {
    let t = front, was
    do { was = t; t = t.replace(/\{\{([#^])([^}]+)\}\}((?:(?!\{\{[#^])[\s\S])*?)\{\{\/\2\}\}/g, (_, kind, f, inside) => has(f.trim()) === (kind === '#') ? inside : '') } while (t !== was)
    return [...t.matchAll(/\{\{([^#^/}][^}]*)\}\}/g)].some(m => { const f = m[1].split(':').pop().trim(); return !SPECIAL.has(f) && has(f) }) ? [i] : []
  })
}
