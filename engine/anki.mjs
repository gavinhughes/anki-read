// Talks to Anki through the AnkiConnect add-on.
const SPECIAL = new Set(['FrontSide', 'Tags', 'Type', 'Deck', 'Subdeck', 'CardFlag', 'Card'])
const text = html => html.replace(/<br\s*\/?>|<\/(div|p|li)>/gi, '\n').replace(/<(?!\/?(i|b|u|em|strong|sub|sup)\b)[^>]+>/gi, '').replace(/&nbsp;/g, ' ').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim()

export class Anki {
  constructor({ url = 'http://127.0.0.1:8765' } = {}) { this.url = url }

  async call(action, params = {}) {
    let r
    try {
      r = await (await fetch(this.url, { method: 'POST', body: JSON.stringify({ action, version: 6, params }), signal: AbortSignal.timeout(20000) })).json()
    } catch (e) {
      throw Object.assign(new Error(e.name === 'TimeoutError' ? 'Anki isn’t answering. It may be showing a message that needs you.' : 'I can’t reach Anki. Open it, and check that its AnkiConnect add-on is installed.'), { offline: true })
    }
    if (r.error) throw new Error(`Anki said: ${r.error}`)
    return r.result
  }

  /** The profile that's open in Anki, or '' if Anki can't be reached. */
  async profile() { return this.call('getActiveProfile').catch(e => { if (e.offline) return ''; throw e }) }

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

  async decks() { return (await this.call('deckNames')).sort((a, b) => a.localeCompare(b)) }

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

  /** Adds notes to a deck, which is made if it isn't there. Gives an ID for each, or null for one that's already in that deck. */
  async add(deck, notes, tags) {
    await this.call('createDeck', { deck })
    const full = notes.map(n => ({ deckName: deck, modelName: n.type, fields: n.fields, tags, options: { allowDuplicate: false, duplicateScope: 'deck', duplicateScopeOptions: { deckName: deck, checkChildren: false } } }))
    const can = await this.call('canAddNotes', { notes: full }), fine = full.filter((_, i) => can[i])
    const ids = fine.length ? await this.call('addNotes', { notes: fine }) : []
    let k = 0
    return can.map(ok => ok ? ids[k++] ?? null : null)
  }

  /** Keeps a picture in Anki, and gives what shows it in a field. */
  async picture(name, bytes) {
    const filename = `${name}.${bytes[0] === 0xFF ? 'jpg' : 'png'}`
    return `<img src="${await this.call('storeMediaFile', { filename, data: bytes.toString('base64') })}">`
  }

  /** What notes say now, by ID. One that has been deleted is missing. */
  async read(ids) {
    const notes = ids.length ? await this.call('notesInfo', { notes: ids }) : []
    return new Map(notes.filter(n => n?.noteId).map(n => [n.noteId, { type: n.modelName, fields: Object.fromEntries(Object.entries(n.fields).map(([k, f]) => [k, f.value])) }]))
  }
}

/** How many cards Anki will make from a note, or 0 if it won't take it. */
export function cardCount(type, fields) {
  if (!type) return 0
  const has = f => !!(fields[f] || '').replace(/<(?!img)[^>]*>|&nbsp;|\s/g, '')
  if (type.cloze) return new Set(Object.values(fields).flatMap(v => [...v.matchAll(/\{\{c(\d+)::/g)].map(m => m[1]))).size
  return type.cards.filter(({ front }) => {
    let t = front, was
    do { was = t; t = t.replace(/\{\{([#^])([^}]+)\}\}((?:(?!\{\{[#^])[\s\S])*?)\{\{\/\2\}\}/g, (_, kind, f, inside) => has(f.trim()) === (kind === '#') ? inside : '') } while (t !== was)
    return [...t.matchAll(/\{\{([^#^/}][^}]*)\}\}/g)].some(m => { const f = m[1].split(':').pop().trim(); return !SPECIAL.has(f) && has(f) })
  }).length
}
