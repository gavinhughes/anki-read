// An invented book, reading app, Anki and AI, so tests never touch anything real.
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { strToU8, zipSync } from 'fflate'

export const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'anki-read-test-'))
const page = body => `<?xml version="1.0" encoding="utf-8"?><!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.1//EN" "http://www.w3.org/TR/xhtml11/DTD/xhtml11.dtd"><html xmlns="http://www.w3.org/1999/xhtml"><head><title>x</title><style>p{}</style></head><body>${body}</body></html>`

/** Chapter 1 and 2 share a file. Chapter 3 is in two files and has a section of its own. preface: with one that isn't in the table of contents, and a list of contents. */
export const epub = preface => Buffer.from(zipSync(Object.fromEntries(Object.entries({
  'META-INF/container.xml': '<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/book.opf"/></rootfiles></container>',
  'OEBPS/book.opf': `<package xmlns="http://www.idpf.org/2007/opf"><metadata/><manifest>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
    ${['c', 'one two', 'three', 'four'].map((n, i) => `<item id="i${i}" href="${encodeURIComponent(n)}.html" media-type="application/xhtml+xml"/>`).join('')}${preface ? '<item id="p" href="p.html" media-type="application/xhtml+xml"/><item id="l" href="l.html" media-type="application/xhtml+xml"/>' : ''}
    </manifest><spine toc="ncx">${(preface ? ['l', 'i0', 'p', 'i1', 'i2', 'i3'] : ['i0', 'i1', 'i2', 'i3']).map(i => `<itemref idref="${i}"/>`).join('')}</spine></package>`,
  'OEBPS/toc.ncx': `<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/"><navMap>${[['Copyright', 'c.html'], ['Tides', 'one%20two.html'], ['Harbors', 'one%20two.html#two']].map(([t, h]) => `<navPoint><navLabel><text>${t}</text></navLabel><content src="${h}"/></navPoint>`).join('')}
    <navPoint><navLabel><text>Lights</text></navLabel><content src="three.html"/><navPoint><navLabel><text>Lenses</text></navLabel><content src="four.html"/></navPoint></navPoint></navMap></ncx>`,
  ...preface && { 'OEBPS/p.html': page('<p><b>Preface</b></p><p>The sea is <i>old</i>.</p>'), 'OEBPS/l.html': page('<p>Copyright Page</p><p>Tides</p>') },
  'OEBPS/c.html': page('<p>All rights reserved.</p>'),
  'OEBPS/one two.html': page('<h1>Tides</h1>\n<p>The moon pulls the sea into <i>two</i> bulges, so most coasts have two high tides a day.</p>\n<p>Fishermen call the slack water “stand”.&nbsp;It lasts minutes.</p><h1 id="two">Harbors</h1><p>A mole is a stone wall that shelters a harbor.</p>'),
  'OEBPS/three.html': page('<h1>Lights</h1><p>Pharos was lit about 280 BCE.<br>It stood near Alexandria.</p>'),
  'OEBPS/four.html': page('<p>Fresnel’s lens throws a lamp’s light much farther.</p>'),
}).map(([k, v]) => [k, strToU8(v)]))))

/** A Readest folder with the invented book in it. */
export function readest(notes = []) {
  const home = temp(), dir = path.join(home, 'Readest/Books/abc'), file = path.join(dir, 'config.json')
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'Coast.epub'), epub())
  fs.writeFileSync(path.join(home, 'Readest/Books/library.json'), JSON.stringify([
    { hash: 'abc', title: 'The Coast: A Primer', author: 'A. Writer', format: 'EPUB', progress: [1, 4] },
    { hash: 'pdf', title: 'Charts', author: '', format: 'PDF' }, { hash: 'old', title: 'Gone', format: 'EPUB', deletedAt: 5 },
  ]))
  fs.writeFileSync(file, JSON.stringify({ viewSettings: { zoom: 2 }, booknotes: notes.map(n => ({ type: 'annotation', style: 'highlight', note: '', createdAt: 1, updatedAt: 1, ...n })), lastSyncedAtNotes: 7 }))
  return { home, read: () => JSON.parse(fs.readFileSync(file)), file }
}

const TYPES = {
  Basic: { fields: ['Front', 'Back', 'Extra'], cards: [['{{Front}}', '{{FrontSide}}{{Back}}{{#Extra}}{{Extra}}{{/Extra}}']], used: 3 },
  Both: { fields: ['Front', 'Back'], cards: [['{{Front}}', '{{Back}}'], ['{{Back}}', '{{Front}}']], used: 9 },
  Cloze: { fields: ['Text', 'Extra'], cards: [['{{cloze:Text}}', '{{cloze:Text}}{{Extra}}']], used: 5 },
  'Image Occlusion': { fields: ['Image'], cards: [['{{Image}}', '{{Image}}']], used: 50 }, Unused: { fields: ['A'], cards: [['{{A}}', '']], used: 0 },
}
/** An AnkiConnect with a few card types and one old note of each. */
export async function anki() {
  const notes = new Map(Object.entries(TYPES).filter(([, t]) => t.used).map(([type, t], i) => [i + 1, { type, deck: 'Old', fields: Object.fromEntries(t.fields.map(f => [f, `<div>old ${f}</div>`])) }]))
  const decks = new Map([['Old', 1]]), deckOf = c => notes.get(Math.floor(c / 10)), state = { notes, decks, profile: 'Me', url: '', media: {}, next: 1,
    /** Renames a deck, with those in it. */
    rename: (from, to) => { for (const [name, id] of [...decks]) if (name === from || name.startsWith(from + '::')) { const now = to + name.slice(from.length); decks.delete(name); decks.set(now, id); for (const n of notes.values()) if (n.deck === name) n.deck = now } } }
  const DO = {
    getActiveProfile: () => state.profile, version: () => 6, modelNames: () => Object.keys(TYPES), deckNamesAndIds: () => Object.fromEntries(decks), createDeck: p => { if (!decks.has(p.deck)) decks.set(p.deck, 1000 + state.next++); return decks.get(p.deck) },
    getDecks: p => { const l = {}; for (const c of p.cards) (l[deckOf(c).deck] ||= []).push(c); return l }, findCards: () => [...notes].filter(([, n]) => n.filtered).map(([id]) => id * 10),
    modelFieldNames: p => TYPES[p.modelName].fields, modelTemplates: p => Object.fromEntries(TYPES[p.modelName].cards.map(([Front, Back], i) => [`Card ${i + 1}`, { Front, Back }])),
    findNotes: p => { const type = p.query.match(/"note:([^"]+)"/)[1]; return /added:365/.test(p.query) ? Array(TYPES[type].used).fill(1) : [...notes].filter(([, n]) => n.type === type).map(([id]) => id) },
    storeMediaFile: p => { state.media[p.filename] = p.data; return p.filename },
    guiBrowse: p => { state.browsed = p.query; return [77] }, guiSelectedNotes: () => state.showing || [], guiSelectNote: p => { state.selected = p.note; return true },
    notesInfo: p => p.notes.map(id => { const n = notes.get(id); return n ? { noteId: id, cards: [id * 10], modelName: n.type, tags: n.tags, fields: Object.fromEntries(Object.entries(n.fields).map(([k, value], order) => [k, { value, order }])) } : {} }),
    canAddNotes: p => p.notes.map(n => ![...notes.values()].some(o => o.type === n.modelName && o.deck === n.deckName && Object.values(o.fields)[0] === Object.values(n.fields)[0])),
    addNotes: p => p.notes.map(n => { const id = Math.max(100, ...notes.keys()) + 1; notes.set(id, { type: n.modelName, deck: n.deckName, fields: n.fields, tags: n.tags }); return id }),
    deleteNotes: p => { p.notes.forEach(id => notes.delete(id)); return null },
    updateNoteModel: p => { const { id, modelName, fields, tags } = p.note; Object.assign(notes.get(id), { type: modelName, fields, tags }); return null },
    updateNoteFields: p => { Object.assign(notes.get(p.note.id).fields, p.note.fields); return null },
    multi: p => p.actions.map(a => ({ result: DO[a.action](a.params), error: null })),
  }
  // Like the real one, it turns away what comes while it's busy.
  let busy = false
  const server = http.createServer(async (q, r) => {
    if (busy) return q.socket.destroy()
    busy = true; r.on('close', () => { busy = false }); await new Promise(done => setTimeout(done, 1))
    let b = ''; for await (const d of q) b += d
    const { action, params } = JSON.parse(b); r.end(JSON.stringify(DO[action] ? { result: DO[action](params), error: null } : { result: null, error: `unsupported action ${action}` }))
  })
  await new Promise(done => server.listen(0, '127.0.0.1', done)); server.unref()
  state.url = `http://127.0.0.1:${server.address().port}`
  state.close = () => { server.closeAllConnections(); server.close() }
  return state
}

/** Answers with whatever is next in line, and keeps what it was asked. */
export const ai = () => ({
  asked: [], answers: [], focus: 'facts', exclude: [1], sorted: 0, check: async () => false, openrouter: { checkKey: async () => ({}) },
  ways: () => [{ id: 'claude', name: 'Claude plan', ready: true, models: [{ id: 'm1', name: 'M1' }] }],
  async ask(q) { if (q.messages.map(m => m.role).join() !== 'system,user') throw new Error('own-ai takes a system message and a user message'); if (q.name === 'sort') { this.sorted++; this.sortedOut = q.messages[1].content; if (this.focus instanceof Error) throw this.focus; return { data: { focus: this.focus, exclude: this.exclude } } } this.asked.push(q); const a = this.answers.shift(); if (a instanceof Error) throw a; return { data: a } },
})
export const note = (type, fields, quote, highlight = 0, more = {}) => ({ type, fields: Object.entries(fields).map(([name, value]) => ({ name, value })), quote, highlight, ...more })
