// A copy of the Mac app to try on the page. Its screens, words and suggestions follow mac/Sources/AnkiRead and engine/amount.mjs.
// There's no AI behind it: notes come from books.js, and requests are matched by a few words.
{
  const app = document.querySelector('#app'), said = document.querySelector('#said'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  const TYPES = { Basic: ['Front', 'Back'], 'Basic (and reversed card)': ['Front', 'Back'], Cloze: ['Text', 'Back Extra'] }
  const COLORS = { yellow: ['Yellow', '#facc15'], blue: ['Blue', '#60a5fa'], green: ['Green', '#4ade80'], red: ['Red', '#f87171'], violet: ['Purple', '#a78bfa'] }
  const WAYS = {
    chatgpt: ['ChatGPT plan', ['GPT-6.2 Astra', 'GPT-6.2 Sol'], 'Notes are written with the usage included in your ChatGPT plan. In ChatGPT’s settings you can limit how much this app uses, and whether it may use credits after that.'],
    claude: ['Claude plan', ['Claude Opus 5.6', 'Claude Sonnet 5.6'], 'Runs through Claude Code, signed in as you. At your plan’s limit it stops, and never pays for more.'],
    google: ['Google plan', ['Gemini 4 Carbon', 'Gemini 4 Neon'], 'Runs through Antigravity, signed in as you. At your plan’s limit it stops, and never pays for more.'],
    openrouter: ['OpenRouter', ['Claude Opus 5.6', 'Gemini 4 Carbon', 'GPT-6.2 Astra', 'Grok 4.7'], 'You pay OpenRouter for each use. In the app you add your own key here.'],
  }
  const AMOUNTS = { few: ['Few', .5], standard: ['Standard', 1], many: ['Many', 2] }
  const FOCUS = {
    story: ['Fiction', 'Notes on the gist of each chapter. If a note offers a real-world fact, it says whether the AI can confirm it.'],
    facts: ['Nonfiction', 'Notes on what the book teaches: its facts, ideas and causes.'],
    custom: ['Custom only', 'The AI goes by the custom prompt below and your rules for every book.'],
  }
  const MEANINGS = { must: 'Always make a note', interest: 'Of interest', done: 'Already in Anki', ignore: 'Ignore' }
  const PARTS = { cover: 'Book cover', authors: 'Authors', date: 'Publication date' }
  const icon = (d, size = 16) => `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true">${d}</svg>`
  const I = {
    passage: icon('<path d="M2 3.2h3M2 6.4h3M7.5 3.2H14M7.5 6.4H14M2 9.6h12M2 12.8h12"/>'),
    comment: icon('<path d="M3.5 2.5h9A1.5 1.5 0 0 1 14 4v5.5a1.5 1.5 0 0 1-1.5 1.5H8l-3 2.7V11H3.5A1.5 1.5 0 0 1 2 9.500V4a1.5 1.5 0 0 1 1.500-1.500zM4.800 5.300h6.400M4.800 7.900h4.200"/>'),
    edit: icon('<path d="M3 13l.8-3L11 2.800l2.200 2.200L6 12.200z"/>'),
    out: icon('<circle cx="8" cy="8" r="6"/><path d="M5.200 8h5.600"/>'),
    back: icon('<path d="M5.500 3L2.500 6l3 3M2.800 6H10a3.500 3.500 0 0 1 0 7H6"/>'),
    trash: icon('<path d="M2.500 4h11M6 4V2.500h4V4M4 4l.6 9.500h6.800L12 4M6.600 6.500v4.500M9.400 6.500v4.500"/>'),
    check: icon('<circle cx="8" cy="8" r="6.500" fill="currentColor" stroke="none"/><path d="M5.200 8.200l2 2 3.700-4.200" stroke="#fff"/>', 13),
    pencil: icon('<circle cx="8" cy="8" r="6.300"/><path d="M5.500 10.500l5-5"/>', 13),
    gear: icon('<circle cx="8" cy="8" r="2.200"/><circle cx="8" cy="8" r="4.900"/><path d="M8 1.300v1.800M8 12.900v1.800M1.300 8h1.800M12.900 8h1.800M3.300 3.300l1.200 1.200M11.500 11.500l1.200 1.200M12.700 3.300l-1.200 1.200M4.500 11.500l-1.200 1.200"/>', 17),
    tray: icon('<path d="M2 9l2-5.500h8L14 9v3.500H2zM2 9h3.500c0 1.400 1 2 2.500 2s2.500-.6 2.500-2H14"/>'),
    plus: icon('<path d="M8 2.500v11M2.500 8h11"/>'), side: icon('<rect x="1.800" y="3" width="12.400" height="10" rx="2"/><path d="M6 3v10"/>'), sideR: icon('<rect x="1.8" y="3" width="12.4" height="10" rx="2"/><path d="M10 3v10"/>'), x: icon('<path d="M3.500 3.500l9 9M12.500 3.500l-9 9"/>'),
    bulb: icon('<path d="M6 12h4M6.500 14h3M5.800 10C4.600 9 4 7.900 4 6.500a4 4 0 0 1 8 0C12 7.900 11.400 9 10.200 10z"/>'),
    seal: icon('<path d="M8 1.500l1.700 1.300 2.100-.1.600 2 1.700 1.300-.7 2 .7 2-1.700 1.300-.6 2-2.100-.1L8 14.500l-1.700-1.300-2.100.1-.6-2L1.900 10l.7-2-.7-2 1.700-1.300.6-2 2.100.1z"/><path d="M5.700 8.100l1.600 1.600 3-3.300"/>'),
    doubt: icon('<path d="M8 1.500L14.500 8 8 14.500 1.500 8z"/><path d="M6.600 6.600c.1-1.900 2.900-1.700 2.800 0-.1 1-1.400 1.100-1.400 2.200M8 10.800v.2"/>'),
    brush: icon('<path d="M13.500 2.500L7 9M5 8.500l2.500 2.500M4.500 9.500c-2 .5-1 2.500-3 3.500 2.500 1 5 .5 5-1.500"/>'),
    info: icon('<circle cx="8" cy="8" r="6.300"/><path d="M8 7.200v4M8 4.800v.2"/>'),
    chevron: icon('<path d="M10 3L5 8l5 5"/>'),
  }

  let S, serial = 0
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`)
  /** Fields can have italics, and cloze notes have hidden parts. */
  const rich = s => esc(s).replace(/&#60;(\/?)(i|b)&#62;/g, '<$1$2>').replace(/\{\{c\d+::(.*?)\}\}/g, '<u>$1</u>').replace(/\n/g, '<br>')
  const plain = s => s.replace(/<\/?[ib]>/g, '')
  const make = (src, type) => type === 'Cloze' ? { Text: src.c, 'Back Extra': src.x || '' } : { Front: src.q, Back: src.a }
  const cards = n => n.type === 'Cloze' ? new Set([...n.f.Text.matchAll(/\{\{c(\d+)::/g)].map(m => m[1])).size || 1 : n.type === 'Basic' ? 1 : 2
  const book = () => S.books.find(b => b.id === S.at), sections = b => [b.about, ...b.chapters].filter(c => !c.excluded || c.notes.length), chapter = () => book()?.about.key === S.chapter ? book().about : book()?.chapters.find(c => c.key === S.chapter)
  const drafts = c => c.notes.filter(n => !n.anki), going = c => drafts(c).filter(n => !n.out), inAnki = c => c.notes.filter(n => n.anki)
  const working = c => !!c.busy || c.notes.some(n => n.busy)
  const level = d => d < 130 ? 'low' : d < 165 ? 'medium' : 'high'
  const suggest = (b, c) => Math.min(50, Math.max(1, Math.round((b.focus === 'story' ? 4 : 15) * (c.words / 8000) ** .7 * Math.min(1.4, Math.max(.7, c.density / 150)) * AMOUNTS[b.amount][1])))
  const deck = (b, c) => S.deck.split('::').map(p => p.replace(/\{(\w+)\}/g, (_, k) => ({ app: 'Readest', book: b.title, author: b.author, number: c.about ? '' : String(c.n).padStart(2, '0'), chapter: c.t.replace(/^([IVXL]+|\d+)\. /, '') })[k] ?? '').trim()).filter(Boolean).join('::')
  const many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`
  const types = () => S.auto ? ['Basic', 'Cloze', 'Basic (and reversed card)'] : S.types

  const open = d => ({
    ...d, amount: S?.amount || 'standard', rules: [], about: { key: d.id + '/about', about: true, t: 'About the Book', notes: [], picked: ['cover', 'authors', 'date'] },
    chapters: [...d.chapters.map(c => ({ ...c, key: d.id + '/' + c.n, pool: c.notes, used: new Set(), notes: [] })), ...d.out.map((t, i) => ({ key: `${d.id}/x${i}`, n: 0, t, words: 240 + i * 130, density: 90, hl: {}, pool: [], used: new Set(), notes: [], excluded: true }))],
  })
  const note = (src, type) => ({ id: 'n' + ++serial, src, type, f: make(src, type), quote: src.p, color: src.h, truth: src.truth, part: src.part })
  /** The shorter version, which is also the one without Latin. */
  const shorter = n => { if (n.src.alt && !n.alted) { n.alted = true; const [q, a] = n.src.alt; n.f = n.type === 'Cloze' ? { Text: `${q} {{c1::${a}}}`, 'Back Extra': '' } : { Front: q, Back: a } } }
  const convert = (n, type) => {
    const was = n.type; n.type = type
    if (was === type || (was === 'Cloze') === (type === 'Cloze')) return
    if (!n.edited && !n.alted) { n.f = make(n.src, type); return }
    if (type === 'Cloze') n.f = { Text: `${n.f.Front} {{c1::${n.f.Back}}}`, 'Back Extra': '' }
    else { const hidden = [...n.f.Text.matchAll(/\{\{c\d+::(.*?)\}\}/g)].map(m => m[1]); n.f = { Front: n.f.Text.replace(/\s*\{\{c\d+::.*?\}\}$/, '').replace(/\{\{c\d+::.*?\}\}/g, '[…]'), Back: hidden.join(', ') } }
  }
  const LATIN = /latin/i, SHORT = /\b(short|brief|long|concise|simple|few|words?)/i, CLOZE = /cloze|fill.in|blank/i, DROP = /\b(delete|remove|drop|useless|skip|don.t (want|need|care)|not (useful|interested|worth))/i, PRAISE = /^\W*(these are |this is |it.s |they.re )?(great|good|love|perfect|nice|excellent)[^,.;]*\W*$/i
  /** What the app would remember from what was said. */
  const rule = s => PRAISE.test(s) ? '' : LATIN.test(s) ? 'Don’t make notes on Latin names.' : CLOZE.test(s) ? 'Write cloze notes.' : SHORT.test(s) ? 'Keep answers to a few words.' : (s = s.trim().replace(/[.\s]+$/, ''), s[0].toUpperCase() + s.slice(1) + '.')
  const obey = (n, s) => { if (PRAISE.test(s)) return; if (LATIN.test(s)) { if (n.src.latin) shorter(n) } else if (CLOZE.test(s)) convert(n, 'Cloze'); else shorter(n) }
  const remember = (b, scope, r) => { const l = scope === 'all' ? S.rules : scope === 'book' ? b.rules : null; if (r && l && !l.includes(r)) l.push(r) }

  const begin = () => {
    S = { amount: 'standard', at: 'origin', deck: '{app}::{book}::{number} {chapter}', style: 'All my notes', auto: true, types: ['Basic', 'Cloze'], way: 'claude', model: {}, effort: 'medium', prompts: { ...PROMPTS }, tab: 'story', highlights: true, meaning: { yellow: 'interest', blue: 'must', green: 'interest', red: 'interest', violet: 'done' }, mark: true, markColor: 'violet', rules: [], comments: {}, feedback: {}, suggestions: { 'origin/4': 'Why we never see it happening' }, unmet: {}, suggesting: matchMedia('(min-width:901px)').matches, scope: 'book', noteScope: 'all', showAnki: true, settings: 'AI', side: true, pane: 'page' }
    S.books = BOOKS.filter(b => b.here).map(open)
    const o = S.books[0], fill = (c, l, sent) => { for (const src of l) { const n = note(src, src.type || 'Basic'); n.anki = sent; c.used.add(src); c.notes.push(n) } }
    fill(o.chapters[1], o.chapters[1].pool.slice(1, 4), true); fill(o.chapters[2], o.chapters[2].pool.slice(0, 5), false)      // the first highlight in the one that's done is new
    S.chapter = 'origin/4'
  }

  // What's on the screen
  const cover = (b, h) => `<img class="cv" src="covers/${b.id}.webp" alt="" width="${Math.round(h * .68)}" height="${h}">`
  const btn = (act, label, o = {}) => `<button type="button" data-do="${act}" ${o.v !== undefined ? `data-v="${esc(o.v)}"` : ''} class="${o.c || ''}" ${o.off ? 'disabled' : ''} ${o.t ? `title="${esc(o.t)}"` : ''} ${o.a || ''}>${label}</button>`
  const select = (set, v, list, o = {}) => `<select data-set="${set}" ${o.v !== undefined ? `data-v="${esc(o.v)}"` : ''} aria-label="${esc(o.l || '')}" class="${o.c || ''}" ${o.off ? 'disabled' : ''}>${list.map(([k, t]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`
  const radios = (set, v, map, name = set + ++serial) => `<div class="radios" role="radiogroup">${Object.entries(map).map(([k, t]) => `<label><input type="radio" name="${name}" data-set="${set}" value="${k}" ${k === v ? 'checked' : ''}>${Array.isArray(t) ? t[0] : t}</label>`).join('')}</div>`
  const toggle = (set, on) => `<input type="checkbox" class="switch" role="switch" data-set="${set}" ${on ? 'checked' : ''} aria-label="${set}">`
  const spin = t => `<p class="working"><i class="spin"></i>${t}</p>`
  const dot = c => `<i class="dot" style="background:${COLORS[c][1]}" title="${COLORS[c][0]} highlight"></i>`
  /** Notes in Anki whose passages the open book doesn't show in the new color yet. */
  const unshown = b => b.chapters.flatMap(inAnki).filter(n => !n.shown)
  /** Highlights that must become a note and haven't, in chapters that have notes. */
  const added = b => S.highlights ? b.chapters.filter(c => c.notes.length).flatMap(c => c.pool.filter(s => s.h && S.meaning[s.h] === 'must' && !(S.mark && s.h === S.markColor) && !c.used.has(s)).map(s => [c, s])) : []
  const dots = c => S.highlights ? Object.entries(c.hl || {}).map(([k, n]) => `<span>${dot(k)}${n}</span>`).join('') : ''
  const scopes = (set, v, once) => select(set, v, [['book', 'Remember for this book'], ['all', 'Remember for every book'], ...(once ? [['once', 'Just this once']] : [])], { l: 'What to remember' })
  const amount = v => `<div class="box row"><span>Card generation preference</span>${radios('amount', v, AMOUNTS)}</div><p class="foot">You’re suggested a number of notes for each chapter, from its length and its information density: how many different names, numbers and specialized words it has for its length. A short chapter with little information gets a few, and a long, dense one gets many. Fiction gets fewer. Few halves the suggestion, Many doubles it, and you can change the number in each chapter.</p>`

  const noteCard = (b, c, n) => {
    const sent = n.anki, typed = S.comments[n.id], editing = S.edit?.id === n.id, off = !!n.busy || !!c.busy, a = (act, i, l, t, o) => btn(act, `${i}<span>${l}</span>`, { v: n.id, t, ...o })
    const fields = TYPES[n.type].filter(f => n.f[f] || n.part === 'cover' && f === 'Front')
    return `<article data-note="${n.id}" class="note ${n.out ? 'out' : ''} ${n.fresh ? 'fresh' : ''}"><div class="top">${n.color && S.highlights ? dot(n.color) : ''}
      ${sent || n.out ? `<span class="type">${n.type}</span>` : `<span class="type menu"><select data-set="type" data-v="${n.id}" aria-label="Card type. Choose another to rewrite this note." ${off || S.edit ? 'disabled' : ''}><option selected>${n.type}</option><optgroup label="Rewrite as">${types().filter(t => t !== n.type).map(t => `<option>${t}</option>`).join('')}</optgroup></select></span>`}
      ${cards(n) > 1 ? `<span>${cards(n)} cards</span>` : ''}<div class="acts">
      ${c.about ? '' : a('passage', I.passage, 'Passage', 'Show the passage it comes from', { a: `aria-expanded="${S.passage === n.id}"` })}
      ${n.out || editing ? '' : a('comment', I.comment, 'Comment', 'Tell the AI what’s wrong with this note', { off })}
      ${sent ? a('anki', I.edit, 'Edit in Anki', 'Open this note in Anki, to change or delete it there. Changes show here when you come back.') : editing ? '' : a('edit', I.edit, 'Edit', 'Change the words yourself', { off: off || n.out }) + (n.out ? a('out', I.back, 'Put Back', 'Put it back', { off }) : a('out', I.out, 'Skip', 'Don’t add this note to Anki. You can put it back until you add the others.', { off })) + a('delete', I.trash, 'Delete', 'Delete this note', { off })}
      </div></div>${S.passage === n.id ? `<div class="pop">${esc(n.quote)}</div>` : ''}
      ${editing ? `<form class="editor" data-form="edit">${TYPES[n.type].map(f => `<label><span>${f}</span><textarea data-field="${f}" id="f-${f.replace(' ', '')}" rows="${(S.edit.f[f] || '').length > 70 ? 2 : 1}">${esc(S.edit.f[f] || '')}</textarea></label>`).join('')}<div class="ends">${btn('noedit', 'Cancel')}<button class="main">Save</button></div></form>`
      : `<div class="words">${fields.map((f, i) => { const main = !i || n.type !== 'Cloze'; return `<div class="${main ? '' : 'extra'}">${n.part === 'cover' && !i ? `<img class="cv" src="covers/${b.id}.webp" alt="The book’s cover" width="129" height="190">` : ''}${rich(n.f[f])}</div>` }).join('')}</div>
      ${!sent && b.focus === 'story' && n.truth && !n.edited ? n.truth === 'confirmed' ? `<p class="truth yes" title="The AI knows this to be true outside the book too.">${I.seal}Confirmed fact</p>` : n.truth === 'unsure' ? `<p class="truth no" title="The AI isn’t sure this is true. Check it before you learn it.">${I.doubt}Not confirmed</p>` : '' : ''}`}
      ${n.busy ? spin(`“${esc(n.busy)}”`) : typed !== undefined ? `<form class="saying" data-form="comment" data-v="${n.id}"><textarea id="c-${n.id}" data-comment="${n.id}" rows="2" placeholder="What’s wrong with this note? For example: the answer is a list, and it should be brief" aria-label="What’s wrong with this note?">${esc(typed)}</textarea><div class="ends">${scopes('noteScope', sent && S.noteScope === 'once' ? 'all' : S.noteScope, !sent)}${sent ? '<span class="soft">This note stays as it is in Anki.</span>' : ''}<b></b>${btn('comment', 'Cancel', { v: n.id })}<button class="send" ${typed.trim() ? '' : 'disabled'}>Send</button></div></form>` : ''}
      ${!n.busy && n.learned !== undefined ? `<p class="soft learned">${I.bulb}<span>${n.learned ? `Remembered: ${esc(n.learned)}` : 'Nothing in that to remember for other notes.'}</span></p>` : ''}</article>`
  }
  const create = (b, c, first) => {
    const usual = first ? suggest(b, c) : Math.ceil(suggest(b, c) / 2), n = c.count ?? usual, d = level(c.density)
    return `<div class="create ${first ? 'begin' : ''}"><div><input type="number" id="count" data-count min="1" max="100" value="${n}" aria-label="Number of notes"><span>${first ? (n === 1 ? 'note' : 'notes') : n === 1 ? 'more note' : 'more notes'}</span><span class="step">${btn('more', '<i></i>', { a: 'aria-label="One more"' })}${btn('fewer', '<i></i>', { a: 'aria-label="One fewer"' })}</span>${btn('create', first ? 'Create' : 'Write More', { c: first ? 'main big' : '', off: working(c) })}</div>
      ${first ? `<p>Suggested: ${usual}, for a ${c.words < 3000 ? 'short' : c.words < 9000 ? 'medium-length' : 'long'} chapter with ${d} information density</p>` : ''}${S.way === 'chatgpt' ? '<small>Using ChatGPT plan.</small>' : ''}</div>`
  }
  const page = (b, c) => {
    const review = drafts(c), sent = inAnki(c), go = going(c), made = c.notes.map(n => n.part)
    return `<div class="inner"><h3>${esc(c.t)}</h3><p class="meta">${c.about ? '' : `<span>${c.words.toLocaleString('en-US')} words</span><span>${level(c.density).replace(/^./, x => x.toUpperCase())} information density</span>${dots(c)}`}<span class="deck">${I.tray}${esc(deck(b, c))}</span></p>
      ${c.tip ? `<p class="banner">${I.info}<span>${c.tip}</span></p>` : ''}
      ${c.about ? `<div class="aboutbook"><h4>Create cards for</h4>${Object.entries(PARTS).map(([k, t]) => `<label class="${made.includes(k) ? 'off' : ''}"><input type="checkbox" data-part="${k}" ${made.includes(k) || c.picked.includes(k) ? 'checked' : ''} ${made.includes(k) || c.busy ? 'disabled' : ''}>${t}${k === 'cover' ? cover(b, 110) : ''}</label>`).join('')}<div class="line">${btn('about', 'Create Cards', { c: 'main big', off: working(c) || !c.picked.some(p => !made.includes(p)) })}${c.busy ? spin(c.busy) : ''}</div></div>` : ''}
      ${review.length ? `<p class="group"><b>To review</b> ${many(go.length, 'note')}, ${many(go.reduce((s, n) => s + cards(n), 0), 'card')}</p>${review.map(n => noteCard(b, c, n)).join('')}` : ''}
      ${c.about ? '' : c.busy ? `<div class="${c.notes.length ? '' : 'create begin'}">${spin(c.busy)}</div>` : create(b, c, !c.notes.length)}
      ${sent.length ? `<button type="button" class="group ina" data-do="showanki" aria-expanded="${S.showAnki}"><i class="tri"></i><span class="green">${I.check}<b>In Anki</b></span> ${many(sent.length, 'note')}. Edit them in Anki; changes show here.</button>${S.showAnki ? sent.map(n => noteCard(b, c, n)).join('') : ''}` : ''}</div>`
  }
  /** Beside a chapter: what else the reader wants notes about. */
  const suggestions = c => `<form class="suggest" data-form="suggest"><h4>Suggest Notes</h4><p class="soft">What else do you want to remember from this chapter? Put each idea on its own line.</p><textarea id="suggest" data-suggest rows="10" aria-label="Suggestions" ${c.suggesting ? 'disabled' : ''}>${esc(S.suggestions[c.key] || '')}</textarea><div class="ends">${c.suggesting ? spin('Writing…') : ''}<b></b><button class="send" ${S.suggestions[c.key]?.trim() && !working(c) ? '' : 'disabled'} title="Writes notes from only these, for you to review">Make Notes</button></div>${S.unmet[c.key] ? `<p class="banner">${I.info}<span>${S.unmet[c.key]}</span></p>` : ''}</form>`
  const bookSettings = b => {
    const out = b.chapters.filter(c => c.excluded && !c.notes.length)
    return `<div class="inner form"><div class="box who">${cover(b, 84)}<div><h3>${esc(b.title)}</h3><span class="soft">${esc(b.author)}</span></div></div>
      <div class="box row"><span>Use prompt for</span>${radios('focus', b.focus, FOCUS)}</div><p class="foot">${FOCUS[b.focus][1]}</p>
      <h4>Custom prompt</h4><div class="box"><textarea id="custom" data-custom rows="5" aria-label="Custom prompt" placeholder="For example: Only the science, please. Skip the travel stories.">${esc(b.rules.join('\n'))}</textarea><span class="soft">Changes are saved as you type.</span></div>
      ${amount(b.amount)}
      ${out.length ? `<h4>Excluded sections</h4><div class="box rows">${out.map(c => `<div>${esc(c.t)}${btn('include', I.x, { v: c.key, c: 'bare', t: 'Remove from this list, and show it with the chapters', a: `aria-label="Stop excluding ${esc(c.t)}"` })}</div>`).join('')}</div>` : ''}
      <div class="box">${btn('remove', 'Remove Book…', { c: 'red' })}</div></div>`
  }
  const sheets = {
    add: () => {
      const all = BOOKS.filter(b => !S.books.some(x => x.id === b.id)), q = (S.search || '').toLowerCase(), list = all.filter(b => `${b.title} ${b.author}`.toLowerCase().includes(q))
      return `<div class="sheet add" role="dialog" aria-label="Add a book"><header><b>Add a book</b><input id="search" data-search type="search" placeholder="Search" value="${esc(S.search || '')}" aria-label="Search"></header><div class="offers">${list.map(b => btn('pick', `${cover(b, 38)}<span>${esc(b.title)}<small>${esc(b.author)}</small></span><small>${b.read || 0}%</small><small>Readest</small>`, { v: b.id, a: `aria-pressed="${S.pick === b.id}"` })).join('') || `<p class="soft none">${all.length ? 'No books match.' : 'Every sample book is already here.'}</p>`}</div><footer>${S.reading ? spin('Reading the book…') : ''}<b></b>${btn('close', 'Cancel')}${btn('addbook', 'Add', { c: 'main', off: !list.some(b => b.id === S.pick) || S.reading })}</footer></div>`
    },
    settings: () => `<div class="sheet settings" role="dialog" aria-label="Settings"><header><div class="tabs" role="tablist">${['AI', 'Cards', 'Prompt', 'Highlights', 'Rules'].map(t => btn('tab', t, { v: t, a: `role="tab" aria-selected="${S.settings === t}"` })).join('')}</div>${btn('close', I.x, { c: 'bare', a: 'aria-label="Close settings"' })}</header><div class="form tabpage">${tabs[S.settings]()}</div></div>`,
    anki: () => { const n = find(S.sheet.id); return `<div class="sheet ankied" role="dialog" aria-label="Edit in Anki"><header><b>Edit Current</b><small>Anki</small></header><form data-form="anki">${TYPES[n.type].map(f => `<label><span>${f}</span><textarea data-anki="${f}" id="a-${f.replace(' ', '')}" rows="2">${esc(S.sheet.f[f] || '')}</textarea></label>`).join('')}<footer>${btn('ankidelete', 'Delete Note', { c: 'red' })}<b></b><button class="main">Close</button></footer></form></div>` },
    confirm: () => `<div class="sheet ask" role="alertdialog" aria-label="${esc(S.sheet.title)}"><b>${esc(S.sheet.title)}</b><p>${esc(S.sheet.text)}</p>${btn('yes', S.sheet.yes, { c: 'danger' })}${btn('close', 'Cancel')}</div>`,
  }
  const tabs = {
    AI: () => { const [, models, says] = WAYS[S.way]; return `<div class="box rows"><div>Use ${select('way', S.way, Object.entries(WAYS).map(([k, w]) => [k, w[0]]), { l: 'AI to use' })}</div><div>Model ${select('model', S.model[S.way] || models[0], models.map(m => [m, m]), { l: 'Model' })}</div><div>Thinking ${select('effort', S.effort, [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], { l: 'Thinking' })}</div></div><p class="foot">${says}</p><h4>What the AI is sent</h4><div class="box soft">The prompt, the book’s custom prompt, the chapter, your highlights in it, what you suggest or ask it to change, your rules, notes you’ve corrected, and some of your own Anki notes as examples of your style. You can choose which notes under Cards. When you add a book, its title, author and list of sections, to tell whether it’s fiction, and what to leave out.</div>` },
    Cards: () => `${amount(S.amount)}<div class="box row"><label for="deck">Deck</label><input id="deck" data-deck value="${esc(S.deck)}"></div><p class="foot">Press Return to save the deck. {app}, {book}, {author}, {number} and {chapter} are filled in, and :: starts a deck inside another.</p><div class="box row"><span>Learn my style from</span>${select('style', S.style, ['All my notes', 'Nothing', 'Biology', 'Books', 'History'].map(x => [x, x]), { l: 'Learn my style from' })}</div><h4>Card types</h4><div class="box rows"><div>Choose for me ${toggle('auto', S.auto)}</div>${S.auto ? '' : Object.entries(TYPES).map(([t, f]) => `<div><span>${t}<small>${f.join(', ')}</small></span><input type="checkbox" class="switch" role="switch" data-cardtype="${t}" ${S.types.includes(t) ? 'checked' : ''} aria-label="${t}"></div>`).join('')}</div>${S.auto ? `<p class="foot">The ones you’ve used most in the last year: ${types().join(', ')}.</p>` : ''}`,
    Prompt: () => `<div class="tabs mid">${btn('ptab', 'Fiction Prompt', { v: 'story', a: `aria-pressed="${S.tab === 'story'}"` })}${btn('ptab', 'Nonfiction Prompt', { v: 'facts', a: `aria-pressed="${S.tab === 'facts'}"` })}</div><p class="soft">The AI gets these instructions every time it writes or changes a note for a ${S.tab === 'story' ? 'fiction' : 'nonfiction'} book. Your rules are added to them, and win if the two disagree.</p><textarea id="prompt" class="long" data-prompt aria-label="Prompt">${esc(S.prompts[S.tab])}</textarea><div class="ends"><span class="soft">Changes are saved as you type.</span><b></b>${btn('restore', 'Restore Default', { off: S.prompts[S.tab] === PROMPTS[S.tab] })}</div>`,
    Highlights: () => `<div class="box row"><span>Use my highlights</span>${toggle('highlights', S.highlights)}</div><p class="foot">When this is off, the AI picks what matters most in the chapter by itself.</p>${S.highlights ? `<h4>What each color means</h4><div class="box rows">${Object.entries(COLORS).map(([k, [name]]) => `<div><span>${dot(k)}${name}</span>${select('meaning', S.mark && k === S.markColor ? 'done' : S.meaning[k], Object.entries(MEANINGS), { v: k, l: name, off: S.mark && k === S.markColor })}</div>`).join('')}</div>` : ''}<div class="box rows"><div>Color passages once they’re in Anki ${toggle('mark', S.mark)}</div>${S.mark ? `<div>Color ${select('markColor', S.markColor, Object.entries(COLORS).map(([k, c]) => [k, c[0]]), { l: 'Color' })}</div>` : ''}</div><p class="foot">Shows in your book what you’ve committed to memory. When a note comes from a highlight, the sentences it’s from change color and the rest keep theirs. Other passages get a new highlight. It shows the next time you open the book.</p>`,
    Rules: () => `<p class="soft">The AI follows these in every book. Put each rule on its own line, such as: Keep answers under ten words. What you tell the AI to remember for every book is added here. If that was about one note, the note is kept as an example until you remove the rule.</p><textarea id="rules" class="long" data-rules aria-label="Rules">${esc(S.rules.join('\n'))}</textarea><span class="soft">Changes are saved as you type.</span>`,
  }
  const find = id => S.books.flatMap(b => [b.about, ...b.chapters]).flatMap(c => c.notes).find(n => n.id === id)

  function draw(top) {
    const b = book(), c = chapter(), spots = {}, el = document.activeElement
    const held = app.contains(el) && (el.id ? '#' + el.id : el.dataset.do ? `[data-do="${el.dataset.do}"]${el.dataset.v !== undefined ? `[data-v="${CSS.escape(el.dataset.v)}"]` : ''}` : el.dataset.set ? `[data-set="${el.dataset.set}"]${el.type === 'radio' ? `[value="${el.value}"]` : ''}` : ''), caret = el?.selectionStart
    for (const x of app.querySelectorAll('[data-scroll]')) spots[x.dataset.scroll] = x.scrollTop
    const waiting = b && S.mark ? unshown(b).length : 0, more = b ? added(b) : [], send = c && drafts(c).length, beside = c && !c.about
    app.className = `mac ${S.side ? '' : 'noside'} pane-${S.pane} ${beside && S.suggesting ? 'beside' : ''}`
    app.innerHTML = `<div class="menubar"><b>Anki Read</b>${btn('settings', 'Settings… <kbd>⌘,</kbd>')}${btn('add', 'Add Book… <kbd>⌘N</kbd>')}</div><div class="win">
      <div class="books"><div class="tools"><i class="lights"></i><b></b>${btn('add', I.plus, { c: 'round', t: 'Add a book', a: 'aria-label="Add a book"' })}${btn('side', I.side, { c: 'round sidebtn', a: 'aria-label="Hide the sidebar"' })}</div><div class="scroll" data-scroll="books">${S.books.map(k => { const n = [k.about, ...k.chapters].flatMap(inAnki).length; return btn('book', `${cover(k, 42)}<span>${esc(k.title)}${n ? `<small>${n} in Anki</small>` : ''}</span>`, { v: k.id, a: `aria-current="${k === b}" aria-label="${esc(k.title)}"` }) }).join('')}</div></div>
      <div class="chapters"><div class="tools">${S.side ? '' : btn('side', I.side, { c: 'round', a: 'aria-label="Show the sidebar"' })}<strong>${b ? esc(b.title) : ''}</strong></div><div class="scroll" data-scroll="chapters${S.at}">${b ? `${btn('chapter', `${I.gear}Book Settings`, { v: 'settings', c: 'gear', a: `aria-current="${S.chapter === 'settings'}"` })}<hr>${sections(b).map(k => { const s = inAnki(k).length, d = drafts(k).length; return btn('chapter', `${esc(k.t)}<small>${k.busy ? '<i class="spin"></i>' : ''}${s ? `<span class="green">${I.check}${s} in Anki</span>` : ''}${d ? `<span>${I.pencil}${d} to review</span>` : ''}${dots(k)}</small>`, { v: k.key, a: `aria-current="${S.chapter === k.key}"` }) }).join('')}` : ''}</div>${more.length ? `<div class="waiting">${I.pencil}<span>${more.length === 1 ? '1 new highlight to make a note of.' : `${more.length} new highlights to make notes of.`}${btn('added', `Make ${many(more.length, 'Note')}`, { off: more.some(([c]) => working(c)), t: 'Writes notes from only these highlights, for you to review' })}</span></div>` : ''}${waiting ? `<div class="waiting">${I.brush}<span>${waiting === 1 ? '1 passage changes' : waiting + ' passages change'} color when you close this book in Readest and open it again.${btn('reopen', 'Reopen Book', { off: S.reopening, t: 'Quits Readest and opens this book again at the page you were on' })}</span></div>` : ''}</div>
      <div class="main-pane"><div class="tools">${btn('list', `${I.chevron}Chapters`, { c: 'toList' })}<b></b>${send ? btn('import', `Add ${going(c).length} ${going(c).length === 1 ? 'Note' : 'Notes'} to Anki`, { c: 'main', off: working(c) || !going(c).length || !!S.edit, t: `Adds the drafts you haven’t skipped to ${deck(b, c)}` }) : ''}${beside ? btn('suggesting', I.sideR, { c: 'round', t: S.suggesting ? 'Hide the sidebar' : 'Suggest notes for this chapter', a: `aria-label="Suggest Notes" aria-expanded="${S.suggesting}"` }) : ''}</div>
        <div class="scroll" data-scroll="page${S.chapter}">${!b ? `<div class="empty"><h3>Remember what you read</h3><p>Add a book from your reading app, then make Anki notes from each chapter as you finish it.</p>${btn('add', 'Add Book…', { c: 'main big' })}</div>` : c ? page(b, c) : bookSettings(b)}</div>
        ${send ? `<form class="tell" data-form="tell"><textarea id="tell" data-tell rows="1" placeholder="Tell the AI what to change. For example: these are great, but nothing in Latin" aria-label="Tell the AI what to change">${esc(S.feedback[c.key] || '')}</textarea><div class="ends">${scopes('scope', S.scope, true)}<b></b><button class="send" ${S.feedback[c.key]?.trim() && !working(c) ? '' : 'disabled'}>Send</button></div></form>` : ''}</div>
      ${beside && S.suggesting ? suggestions(c) : ''}
      ${S.sheet ? `<div class="veil">${sheets[S.sheet.kind]()}</div>` : ''}${S.ctx ? `<div class="ctx" style="left:${S.ctx.x}px;top:${S.ctx.y}px">${btn(S.ctx.do, S.ctx.label, { v: S.ctx.v })}</div>` : ''}</div>`
    for (const x of app.querySelectorAll('[data-scroll]')) x.scrollTop = top && x.dataset.scroll.startsWith('page') ? 0 : spots[x.dataset.scroll] || 0
    const back = held && app.querySelector(held)
    if (back) { back.focus({ preventScroll: true }); if (caret != null && /text|search/.test(back.type)) back.setSelectionRange(caret, caret) }
    const new1 = S.arrived && app.querySelector(`[data-note="${S.arrived}"]`)
    if (new1) { const s = new1.closest('.scroll'); s.scrollTo({ top: s.scrollTop + new1.getBoundingClientRect().top - s.getBoundingClientRect().top - 12, behavior: calm ? 'auto' : 'smooth' }); S.arrived = null }
    for (const n of c?.notes || []) n.fresh = false
  }
  const focus = s => app.querySelector(s)?.focus({ preventScroll: true })
  /** Shows that it's busy for a moment, then does the work, unless the page was started over. */
  const later = (set, say, then) => { const was = S; set(say); draw(); setTimeout(() => { if (S !== was) return; set(''); then(); draw() }, calm ? 300 : 1100 + Math.random() * 500) }
  const tell = s => said.textContent = s
  const ask = (title, text, yes, then, back = null) => { S.sheet = { kind: 'confirm', title, text, yes, then, back }; draw(); focus('[data-do=close]') }

  const write = (b, c, s) => { const t = types(), k = note(s, t.includes(s.type) ? s.type : t[0] || 'Basic'); for (const r of [...S.rules, ...b.rules]) if (LATIN.test(r) || SHORT.test(r) || CLOZE.test(r)) obey(k, r); k.fresh = true; c.used.add(s); c.notes.push(k) }

  const does = {
    settings() { S.sheet = { kind: 'settings' }; draw(); focus('[data-do=tab]') }, tab(v) { S.settings = v; draw() }, ptab(v) { S.tab = v; draw() },
    add() { S.sheet = { kind: 'add' }; S.search = ''; S.pick = BOOKS.find(b => !S.books.some(x => x.id === b.id))?.id; draw(); focus('#search') },
    pick(v) { S.pick = v; draw() }, close() { S.sheet = S.sheet.back || null; draw() }, side() { S.side = !S.side; draw() }, suggesting() { S.suggesting = !S.suggesting; draw() }, list() { S.pane = 'list'; draw() },
    addbook() { const d = BOOKS.find(b => b.id === S.pick); later(x => S.reading = x, 'y', () => { S.books.push(open(d)); S.at = d.id; S.chapter = d.id + '/' + d.chapters[0].n; S.sheet = null; S.pane = 'page'; tell(`${d.title} added.`) }) },
    book(v) { if (S.at !== v) { S.at = v; const b = book(); S.chapter = b.chapters.find(c => c.notes.length)?.key || b.chapters[0].key }; S.edit = S.passage = null; draw() },
    chapter(v) { S.chapter = v; S.edit = S.passage = null; S.pane = 'page'; draw(true) },
    more() { const c = chapter(); c.count = Math.min(100, +app.querySelector('#count').value + 1); draw() }, fewer() { const c = chapter(); c.count = Math.max(1, +app.querySelector('#count').value - 1); draw() },
    create() {
      const b = book(), c = chapter(), n = +app.querySelector('#count').value || 1, first = !c.notes.length
      later(x => c.busy = x, `Writing ${many(n, 'note')}…`, () => {
        const means = s => S.highlights && s.h ? S.meaning[s.h] : 'interest', pool = c.pool.filter(s => !c.used.has(s) && !['done', 'ignore'].includes(means(s))).sort((x, y) => (means(y) === 'must') - (means(x) === 'must')).slice(0, n)
        for (const s of pool) write(b, c, s)
        c.count = null
        c.tip = pool.length < n ? pool.length ? `This is a simulation, with only ${many(c.notes.length, 'sample note')} for this chapter. The app would write all ${n}.` : first && !c.pool.length ? 'This is a simulation, with no sample notes for this section.' : 'That’s every sample note this simulation has for this chapter. The app would keep going.' : ''
        tell(`${many(pool.length, 'note')} to review.`)
      })
    },
    added() {
      const b = book(), l = added(b); S.chapter = l[0][0].key; S.pane = 'page'
      for (const c of new Set(l.map(([c]) => c))) { const pool = l.filter(([x]) => x === c); later(x => c.busy = x, `Writing ${many(pool.length, 'note')}…`, () => { for (const [, s] of pool) write(b, c, s); tell(`${many(pool.length, 'note')} to review.`) }) }
    },
    about() {
      const b = book(), c = b.about, made = c.notes.map(n => n.part), parts = Object.keys(PARTS).filter(p => c.picked.includes(p) && !made.includes(p)), T = `<i>${b.title}</i>`
      const src = { cover: { q: '', a: `${T}, by ${b.author}`, c: `This is the cover of {{c1::${T}}}, by {{c2::${b.author}}}.` }, authors: { q: `Who wrote ${T}?`, a: b.author, c: `${T} was written by {{c1::${b.author}}}.`, alt: [`Who is the author of ${T}?`, b.author.split(' ').pop()] }, date: { q: `In what year was ${T} first published?`, a: b.year, c: `${T} was first published in {{c1::${b.year}}}.`, alt: [`When did ${T} come out?`, b.year] } }
      later(x => c.busy = x, parts.length === 1 ? 'Writing a note…' : `Writing ${parts.length} notes…`, () => { for (const p of parts) c.notes.push({ ...note({ ...src[p], part: p }, 'Basic'), fresh: true }); c.picked = [] })
    },
    passage(v) { S.passage = S.passage === v ? null : v; draw() },
    comment(v) { if (S.comments[v] === undefined) { S.comments[v] = ''; draw(); focus('#c-' + v) } else { delete S.comments[v]; draw() } },
    edit(v) { S.edit = { id: v, f: { ...find(v).f } }; draw(); focus('.editor textarea') }, noedit() { S.edit = null; draw() },
    out(v) { const n = find(v); n.out = !n.out; draw() },
    delete(v) { ask('Delete this note?', 'You can’t undo this. The AI won’t write it again.', 'Delete', () => { const c = chapter(); c.notes = c.notes.filter(n => n.id !== v) }) },
    reopen() {
      const b = book()
      later(x => S.reopening = !!x, 'y', () => {
        for (const c of b.chapters) for (const n of inAnki(c).filter(n => !n.shown)) { n.shown = true; const h = c.hl = { ...c.hl }; if (n.color && !--h[n.color]) delete h[n.color]; h[S.markColor] = (h[S.markColor] || 0) + 1 }
        tell('The book is open again, in its new colors.')
      })
    },
    import() { const c = chapter(), l = going(c); later(x => c.busy = x, 'Adding to Anki…', () => { for (const n of l) { n.anki = true; delete n.learned; delete S.comments[n.id] } S.showAnki = true; tell(`${many(l.length, 'note')} added to Anki.`) }) },
    showanki() { S.showAnki = !S.showAnki; draw() },
    anki(v) { S.sheet = { kind: 'anki', id: v, f: { ...find(v).f } }; draw(); focus('[data-anki]') },
    ankidelete() { const c = chapter(), id = S.sheet.id; c.notes = c.notes.filter(n => n.id !== id); S.sheet = null; draw() },
    yes() { const { then, back } = S.sheet; S.sheet = back; then(); draw() },
    include(v) { book().chapters.find(c => c.key === v).excluded = false; draw() }, exclude(v) { book().chapters.find(c => c.key === v).excluded = true; if (S.chapter === v) S.chapter = 'settings'; draw() },
    remove(v) { const b = S.books.find(x => x.id === v) || book(); ask(`Remove “${b.title}” from Anki Read?`, 'Its drafts and custom prompt are deleted. Notes already in Anki stay there, and the book stays in your reading app.', 'Remove', () => { S.books = S.books.filter(x => x !== b); if (S.at === b.id) { S.at = S.books[0]?.id; S.chapter = 'settings' } }) },
    restore() { ask('Restore the default prompt?', 'Your changes to it will be lost. Your rules stay.', 'Restore', () => { S.prompts[S.tab] = PROMPTS[S.tab] }, S.sheet) },
  }
  const sets = {
    type(v, id) { const c = chapter(), n = find(id); later(x => c.busy = x, `Rewriting it as ${v}…`, () => { convert(n, v); n.fresh = true }) },
    scope(v) { S.scope = v }, noteScope(v) { S.noteScope = v }, focus(v) { book().focus = v; draw() }, amount(v) { if (S.sheet) { S.amount = v; for (const b of S.books) b.amount = v } else book().amount = v; draw() },
    way(v) { S.way = v; draw() }, model(v) { S.model[S.way] = v }, effort(v) { S.effort = v }, style(v) { S.style = v }, meaning(v, k) { S.meaning[k] = v; draw() }, markColor(v) { S.markColor = v; draw() },
    auto(v) { S.auto = v; draw() }, highlights(v) { S.highlights = v; draw() }, mark(v) { S.mark = v; draw() },
  }
  const forms = {
    edit() { const n = find(S.edit.id); n.f = Object.fromEntries(Object.entries(S.edit.f).map(([k, v]) => [k, v.trim()])); n.edited = true; S.edit = null; draw() },
    anki() { Object.assign(find(S.sheet.id), { f: S.sheet.f, edited: true }); S.sheet = null; draw() },
    comment(id) {
      const b = book(), c = chapter(), n = find(id), text = S.comments[id].trim(), scope = n.anki && S.noteScope === 'once' ? 'all' : S.noteScope
      if (!text) return
      delete S.comments[id]
      later(x => n.busy = x, text, () => { const r = rule(text); if (!n.anki) DROP.test(text) && !LATIN.test(text) ? c.notes = c.notes.filter(x => x !== n) : obey(n, text); n.learned = scope === 'once' ? undefined : r; remember(b, scope, r) })
    },
    tell() {
      const b = book(), c = chapter(), text = (S.feedback[c.key] || '').trim(), scope = S.scope
      if (!text || working(c)) return
      delete S.feedback[c.key]
      later(x => c.busy = x, 'Changing the drafts…', () => { for (const n of drafts(c)) obey(n, text); const r = rule(text); remember(b, scope, r); c.tip = scope === 'once' || !r ? '' : `Remembered for ${scope === 'all' ? 'every book, under Settings > Rules' : 'this book, in its custom prompt'}: ${esc(r)}`; tell('Drafts changed.') })
      app.querySelector('[data-scroll^=page]').scrollTop = 0
    },
  }
  // Which of a chapter's sample notes someone means, by the words they share.
  const gist = s => new Set((s.toLowerCase().match(/[\p{L}]{4,}/gu) || []).filter(w => !/^(what|which|when|where|that|this|with|from|they|does|have|about|chapter|darwin|note|notes)$/.test(w)).map(w => w.slice(0, 5)))
  forms.suggest = () => {
    const b = book(), c = chapter(), lines = (S.suggestions[c.key] || '').split('\n').filter(l => l.trim())
    if (!lines.length || working(c)) return
    delete S.unmet[c.key]
    c.suggesting = true
    later(x => c.busy = x, 'Writing notes from your suggestions…', () => {
      const left = lines.filter(l => {
        const words = gist(l), [best] = c.pool.filter(s => !c.used.has(s)).map(s => [s, [...gist(s.q + ' ' + s.a), ...gist(s.p)].filter(w => words.has(w)).length]).filter(([, n]) => n).sort((x, y) => y[1] - x[1])
        if (!best) return true
        write(b, c, best[0]); S.arrived ||= c.notes.at(-1).id
      })
      c.suggesting = false; S.suggestions[c.key] = left.join('\n')
      if (left.length) S.unmet[c.key] = `This is a simulation, with no ${left.length < lines.length ? 'other ' : ''}sample note for that. The app would write one.`
      else if (matchMedia('(max-width:900px)').matches) S.suggesting = false      // it covers the new notes there
      tell(left.length < lines.length ? `${many(lines.length - left.length, 'note')} to review.` : 'No sample note for that.')
    })
  }
  app.addEventListener('click', e => {
    const el = e.target.closest('[data-do]')
    if (S.ctx && !e.target.closest('.ctx')) { S.ctx = null; if (!el) draw() }
    if (el && !el.disabled) { S.ctx = null; does[el.dataset.do](el.dataset.v) }
    else if (S.passage && !e.target.closest('.pop')) { S.passage = null; draw() }
    else if (e.target.classList.contains('veil') && S.sheet.kind !== 'confirm') does.close()
  })
  app.addEventListener('contextmenu', e => {
    const el = e.target.closest('.books [data-do=book], .chapters [data-do=chapter]'), box = app.querySelector('.win').getBoundingClientRect()
    if (!el) return
    const v = el.dataset.v, c = book()?.chapters.find(c => c.key === v), at = { x: e.clientX - box.left, y: e.clientY - box.top, v }
    if (el.dataset.do === 'book') S.ctx = { ...at, do: 'remove', label: 'Remove Book…' }
    else if (c && !c.notes.length) S.ctx = { ...at, do: 'exclude', label: 'Exclude This Section' }
    else return
    e.preventDefault(); draw()
  })
  app.addEventListener('change', e => {
    const d = e.target.dataset, c = chapter()
    if (d.set) sets[d.set](e.target.type === 'checkbox' ? e.target.checked : e.target.value, d.v)
    else if (d.part) { c.picked = e.target.checked ? [...c.picked, d.part] : c.picked.filter(p => p !== d.part); draw() }
    else if (d.cardtype) { S.types = e.target.checked ? [...S.types, d.cardtype] : S.types.filter(t => t !== d.cardtype); draw() }
    else if ('count' in d) { c.count = Math.min(100, Math.max(1, Math.round(+e.target.value) || 1)); e.target.value = c.count }
  })
  app.addEventListener('input', e => {
    const d = e.target.dataset, v = e.target.value, button = on => { const b = e.target.form.querySelector('button:not([type=button])'); b.disabled = !on || working(chapter()) }
    if (d.field) S.edit.f[d.field] = v
    else if (d.anki) S.sheet.f[d.anki] = v
    else if (d.comment) { S.comments[d.comment] = v; button(v.trim()) }
    else if ('tell' in d) { S.feedback[chapter().key] = v; button(v.trim()) }
    else if ('suggest' in d) { S.suggestions[chapter().key] = v; button(v.trim()) }
    else if ('custom' in d) book().rules = v.split('\n').filter(x => x.trim())
    else if ('prompt' in d) { S.prompts[S.tab] = v; app.querySelector('[data-do=restore]').disabled = v === PROMPTS[S.tab] }
    else if ('deck' in d) S.deck = v || '{app}::{book}::{number} {chapter}'
    else if ('rules' in d) S.rules = v.split('\n').filter(x => x.trim())
    else if ('search' in d) { S.search = v; draw() }
  })
  app.addEventListener('submit', e => { e.preventDefault(); forms[e.target.dataset.form](e.target.dataset.v) })
  app.addEventListener('keydown', e => {
    if (e.key === 'Escape' && (S.ctx || S.sheet || S.passage || S.edit)) { if (S.ctx) S.ctx = null; else if (S.sheet) S.sheet = S.sheet.back || null; else if (S.passage) S.passage = null; else S.edit = null; draw() }
    else if (e.key === 'Enter' && !e.shiftKey && e.target.matches('textarea[data-tell],textarea[data-comment]')) { e.preventDefault(); e.target.form.requestSubmit() }
  })
  document.querySelector('#again').onclick = () => { begin(); draw(true) }
  begin(); draw()
}
