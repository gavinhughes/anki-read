// Reads an EPUB: its chapters, their words, and where any passage is.
// Positions are EPUB CFIs, made by the same code Readest uses, so a passage found here is the same passage there.
import path from 'node:path'
import { unzipSync, strFromU8 } from 'fflate'
import { JSDOM } from 'jsdom'
import * as CFI from './vendor/epubcfi.js'

const XHTML = 'application/xhtml+xml'
const VOID = /<(meta|link|br|img|hr|input|col|area|base|embed|param|source|track|wbr)(?=[\s/>])((?:[^<>"']|"[^"]*"|'[^']*')*)>/g
const BLOCK = new Set('address article aside blockquote body br caption dd div dl dt figcaption figure footer h1 h2 h3 h4 h5 h6 header hr li main nav ol p pre section table td th tr ul'.split(' '))
const HIDDEN = new Set(['head', 'script', 'style', 'template'])
const MINOR = /^(cover|title page|half[- ]?title.*|copyright.*|(table of )?contents|dedication|epigraph|(about|also|other books|books) (the|by).*|acknowledge?ments?|(select(ed)? )?bibliography|(end)?notes?|index|(list of )?(illustrations|maps|figures|tables|colou?r plates)|(illustration|photo(graph)?|picture|image) credits|credits|further reading|glossary|newsletters?.*|praise.*|imprint|colophon)$/i
// What opens a book and is worth reading. Some tables of contents leave it out, and it would be hidden in what's before it, such as the copyright page.
const OPENING = /^(preface|foreword|introduction|prologue|author[’']s note|(a )?note (to|from) .{1,40})$/i

// As Readest does it: strictly first, then with unclosed tags closed, and as loose HTML only if that fails.
function parse(text, type) {
  if (type === XHTML) for (const t of [text, text.replace(VOID, (tag, name, rest) => rest.trimEnd().endsWith('/') ? tag : `<${name}${rest}/>`)]) {
    try { return new JSDOM(t, { contentType: XHTML }).window.document } catch { /* not well formed */ }
  }
  return new JSDOM(text, { contentType: 'text/html' }).window.document
}
const xml = text => new JSDOM(text.replace(/^\uFEFF/, ''), { contentType: 'text/xml' }).window.document
const byName = (node, name) => [...node.getElementsByTagNameNS('*', name)]
const line = s => (s || '').replace(/\s+/g, ' ').trim()
// The same letter for letter, except for the marks an AI may type differently.
const plain = s => s.replace(/[‘’‚‛′]/g, "'").replace(/[“”„‟″]/g, '"').replace(/[‐‑‒–—―]/g, '-').toLowerCase()

/** The key of the page with the copyright notice, for notes about the book itself. It isn't one of the chapters. */
export const ABOUT = 'about'

export class Epub {
  constructor(bytes) {
    this.files = unzipSync(bytes)
    if (this.files['META-INF/encryption.xml'] && /EncryptedKey/.test(this.text('META-INF/encryption.xml'))) throw new Error('This book is copy-protected, so its text can’t be read.')
    const opfPath = byName(xml(this.text('META-INF/container.xml')), 'rootfile')[0].getAttribute('full-path')
    const opf = xml(this.text(opfPath)), at = (href, from) => path.posix.normalize(path.posix.join(path.posix.dirname(from), decodeURIComponent(href)))
    const items = new Map(byName(opf, 'item').map(i => [i.getAttribute('id'), { path: at(i.getAttribute('href'), opfPath), type: i.getAttribute('media-type'), props: i.getAttribute('properties') || '' }]))
    const refs = byName(opf, 'itemref'), cfis = CFI.fromElements(refs)
    this.sections = refs.map((r, n) => ({ ...items.get(r.getAttribute('idref')), cfi: cfis[n] })).filter(s => this.files[s.path])
    this.chapters = this.outline(items, byName(opf, 'spine')[0], at)
  }
  text(file) {
    if (!this.files[file]) throw new Error('This book’s file is damaged.')
    return strFromU8(this.files[file])
  }

  // The table of contents, as one list. A chapter runs to the next entry at its own level or above, so it includes its own sections.
  outline(items, spine, at) {
    const list = [], section = new Map(this.sections.map((s, n) => [s.path, n]))
    const add = (title, href, from, depth) => {
      if (!href) return
      const [file, fragment = ''] = href.split('#'), n = section.get(at(file, from))
      if (n !== undefined && line(title)) list.push({ title: line(title), depth, section: n, fragment })
    }
    const nav = [...items.values()].find(i => i.props.split(' ').includes('nav')), ncx = items.get(spine.getAttribute('toc')) || [...items.values()].find(i => /ncx/.test(i.type))
    if (nav && this.files[nav.path]) {
      const walk = (ol, depth) => { for (const li of ol?.children || []) {
        const a = [...li.children].find(c => c.localName === 'a'), sub = [...li.children].find(c => c.localName === 'ol')
        if (a) add(a.textContent, a.getAttribute('href'), nav.path, depth)
        walk(sub, depth + 1)
      } }
      const toc = byName(parse(this.text(nav.path), XHTML), 'nav').find(n => /\btoc\b/.test(n.getAttribute('epub:type') || n.getAttribute('role') || ''))
      walk(toc && byName(toc, 'ol')[0], 0)
    }
    if (!list.length && ncx && this.files[ncx.path]) {
      const walk = (node, depth) => { for (const p of node.children) if (p.localName === 'navPoint') {
        add(byName(p, 'text')[0]?.textContent, byName(p, 'content')[0]?.getAttribute('src'), ncx.path, depth)
        walk(p, depth + 1)
      } }
      const map = byName(xml(this.text(ncx.path)), 'navMap')[0]
      if (map) walk(map, 0)
    }
    if (!list.length) this.sections.forEach((s, n) => list.push({ title: `Section ${n + 1}`, depth: 0, section: n, fragment: '' }))
    const first = list.findIndex(c => !MINOR.test(c.title))
    for (let i = first - 1; i >= 0; i--) for (let n = list[i + 1].section - 1; n > list[i].section; n--) {
      const title = new Words(this, { section: n, fragment: '', end: { section: n + 1, fragment: '' } }).text.split('\n')[0].trim()
      if (OPENING.test(title)) list.splice(i + 1, 0, { title, depth: list[i].depth, section: n, fragment: '', unlisted: true })
    }
    let number = 0
    return list.map((c, i) => {
      const minor = MINOR.test(c.title), next = list.slice(i + 1).find(o => o.depth <= c.depth && (o.section !== c.section || o.fragment !== c.fragment))
      return { ...c, key: `${this.sections[c.section].path}#${c.fragment}`, minor, number: minor ? 0 : ++number, end: next ? { section: next.section, fragment: next.fragment } : null }
    })
  }

  doc(n) { const s = this.sections[n]; return s.doc ??= parse(this.text(s.path), s.type) }

  /** A chapter's words, with where each one came from. */
  chapter(key) {
    if (key === ABOUT) return this.imprint ??= this.findImprint()
    const c = this.chapters.find(c => c.key === key)
    if (!c) throw new Error('That chapter isn’t in this book any more.')
    return c.words ??= new Words(this, c)
  }
  findImprint() {
    // A list of contents can have the word in it too.
    const page = says => this.sections.findIndex((_, n) => { const t = this.doc(n).body?.textContent || ''; return t.length < 8000 && says.test(t) })
    const sure = page(/©|\ball rights reserved\b|\bfirst published\b/i), n = sure < 0 ? page(/\bcopyright\b/i) : sure
    return n < 0 ? { text: '', find: () => null, at: () => null } : new Words(this, { section: n, fragment: '', end: this.sections[n + 1] ? { section: n + 1, fragment: '' } : null })
  }
}

class Words {
  constructor(book, { section, fragment, end }) {
    this.book = book
    this.text = ''            // for the AI: paragraphs are kept apart, other white space is one space
    this.from = []            // for each character of the text, [section, node, offset]
    const last = end ? end.section : book.sections.length - 1
    for (let n = section; n <= last; n++) {
      const doc = book.doc(n), start = n === section && fragment ? doc.getElementById(fragment) : null, stop = end && n === end.section ? (end.fragment ? doc.getElementById(end.fragment) : doc.documentElement) : null
      if (n === last && end && n !== section && !end.fragment) break
      this.read(doc.body || doc.documentElement, n, start, stop)
    }
    this.text = this.text.trimEnd()
    this.search = plain(this.text).replace(/\s/g, ' ')
  }
  read(root, section, start, stop) {
    let on = !start, off = false
    const gap = mark => { if (this.text && !/\s$/.test(this.text)) { this.text += mark; this.from.push(null) } }
    const walk = node => {
      if (off) return
      if (node === stop) { off = true; return }
      if (node === start) on = true
      if (node.nodeType === 3 || node.nodeType === 4) {
        if (!on) return
        const s = node.nodeValue
        for (let i = 0; i < s.length; i++) {
          if (/\s/.test(s[i])) { if (this.text && !/\s$/.test(this.text)) { this.text += ' '; this.from.push([section, node, i]) } }
          else if (s[i] !== '\u00AD') { this.text += s[i]; this.from.push([section, node, i]) }
        }
        return
      }
      if (node.nodeType !== 1 || HIDDEN.has(node.localName)) return
      const block = BLOCK.has(node.localName)
      if (block && on) gap('\n')
      for (const c of node.childNodes) walk(c)
      if (block && on && !off) gap('\n')
    }
    walk(root)
  }

  /** Where a quoted passage is: [first character, one past the last], or null if it isn't in the chapter word for word. */
  find(quote) {
    const q = plain(line(quote)).replace(/\u00AD/g, '')
    const at = q ? this.search.indexOf(q) : -1
    return at < 0 ? null : [at, at + q.length]
  }

  /** The address of part of the text, or null if it can't have one: it's empty or runs over from one file into another. */
  cfi([a, b]) {
    while (a < b && !this.from[a]) a++
    while (b > a && !this.from[b - 1]) b--
    if (a === b) return null
    const [section, start, i] = this.from[a], [other, end, j] = this.from[b - 1]
    if (section !== other) return null
    const range = this.book.doc(section).createRange()
    range.setStart(start, i); range.setEnd(end, j + 1)
    return CFI.joinIndir(this.book.sections[section].cfi, CFI.fromRange(range))
  }

  /** The part of the text an address covers, or null if it isn't in this chapter. */
  at(cfi) {
    let r, section
    try {
      const parts = CFI.parse(cfi), top = (parts.parent ?? parts).shift().at(-1).index
      section = this.book.sections.findIndex(s => CFI.parse(s.cfi)[0].at(-1).index === top)
      if (section < 0 || !this.from.some(f => f?.[0] === section)) return null
      r = CFI.toRange(this.book.doc(section), parts)
    } catch { return null }
    if (!r) return null
    let a = -1, b = -1, last, whole        // whole: 0 when every letter of the node is inside, undefined when only some may be
    this.from.forEach((f, i) => {
      if (f?.[0] !== section) return
      const [, node, offset] = f
      if (node !== last) { last = node; whole = node === r.startContainer || node === r.endContainer ? undefined : r.comparePoint(node, 0) }
      if (whole !== undefined ? whole !== 0 : r.comparePoint(node, offset) !== 0 || r.comparePoint(node, offset + 1) !== 0) return
      if (a < 0) a = i
      b = i + 1
    })
    return a < 0 ? null : [a, b]
  }
}
