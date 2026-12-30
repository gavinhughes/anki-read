// What the AI is asked, and what is accepted from it.
const strict = properties => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties })
const list = items => ({ type: 'array', items })
const STRING = { type: 'string' }, NUMBER = { type: 'integer' }

/** Stands for the picture of the book's cover in a draft. */
export const COVER = '[cover]'
/** What there can be notes about on the page about the book itself. */
export const PARTS = {
  cover: `Which book has this cover, and who wrote it. The question is only ${COVER}, which is replaced with the picture. Use a type that asks in one direction and shows nothing else with the question.`,
  authors: 'Who wrote it. Name the book in the question. If there are several authors, put them all in one answer. Leave out translators and editors, unless it has no author.',
  date: "The year it was first published, in any language. Name the book in the question. The dates of later editions, translations and this ebook don't count, and a copyright page often gives only those, so go by what you know too.",
}
const TRUTHS = ['confirmed', 'story', 'unsure']
const noteSchema = (types, truth, more = {}) => strict({
  type: { type: 'string', enum: types.map(t => t.name) }, fields: list(strict({ name: STRING, value: STRING })), ...truth && { truth: { type: 'string', enum: TRUTHS } }, highlight: NUMBER, quote: STRING, ...more,
})
export const schemas = {
  create: (types, truth) => strict({ notes: list(noteSchema(types, truth)) }),
  revise: (types, truth) => strict({ rule: STRING, updates: NUMBER, drop: list(NUMBER), notes: list(noteSchema(types, truth, { replaces: NUMBER })) }),
  correct: (types, truth) => strict({ rule: STRING, updates: NUMBER, notes: list(noteSchema(types, truth)) }),
  convert: (types, truth) => strict({ notes: list(noteSchema(types, truth)) }),
  about: (types, truth) => strict({ notes: list(noteSchema(types, truth, { part: { type: 'string', enum: Object.keys(PARTS) } })) }),
  sort: strict({ focus: { type: 'string', enum: ['story', 'facts'] }, exclude: list(NUMBER) }),
}

const MEANING = {
  must: 'must become a note',
  interest: 'of interest: use it if it’s worth remembering',
  done: 'already in Anki: never make a note of it',
}

// What each card of a type shows, without its HTML.
const shows = t => t.cards.map(({ front, back }, i) => {
  const fields = s => [...new Set([...s.matchAll(/\{\{([^#^/}][^}]*)\}\}/g)].map(m => m[1].split(':').pop().trim()))].filter(f => t.fields.includes(f)).join(', ')
  return `card ${i + 1} asks with ${fields(front)} and answers with ${fields(back)}`
}).join('; ')

/** How the AI says whether a note is a fact. Only asked where the book doesn't make that plain. */
export const truths = {
  story: `
- "truth" is whether what the note teaches holds outside this book. "story": it's about the story, or it's so only in the story. "confirmed": it's about the real world, and you're sure it's true from what you know yourself, not from what the book says: a novel can get real science or history wrong. "unsure": it's presented as true of the real world, but you can't confirm it, experts disagree, or it's out of date.`,
  about: `
- "truth" is "confirmed" if the text you're given or what you know makes you sure of the answer, and "unsure" if not.
- ${COVER} in a note stands for the picture of the book's cover. Leave it as it is.`,
}

function system(types, truth, prompt, task) {
  return `You write Anki notes for the reader of a book.

Use only the reader's own note types, with exactly these field names:
${types.map(t => `- "${t.name}": fields ${JSON.stringify(t.fields)}. ${t.cloze ? 'A cloze type: hide the answers in its main field as {{c1::answer}}, {{c2::answer}}.' : `${shows(t)}.`}`).join('\n')}

${prompt}

Always:
- Use the reader's note types the way they do in their own notes, and leave a field out when it has nothing to add.
- Don't ask the same thing twice, or anything the reader already has or has turned down.
- In fields use plain text, with only <i>, <b>, <u>, <sub>, <sup> and <br> where they help.

The reader's rules come before everything above. Their corrections show drafts they weren't happy with, what they said, and what it became: write the way they wanted, whatever the subject.

For each note:${truth}
- "highlight" is the number of the highlight it comes from, or 0.
- "quote" is the passage of the chapter that supports it, copied exactly, letter for letter, from one paragraph and at most 60 words. The reader sees that passage marked in the book, so choose all of what the note covers and nothing else.

${task}`
}

const RULE = `"updates" is the number of the rule in readers_rules that already says this, even in other words, or 0. If there is one, "rule" is that rule, reworded only if what they say now adds to it.`

export const tasks = {
  create: count => `Write ${count} notes: first one for each highlight that must become a note, then the best of the highlights of interest, then the chapter's most important ideas that aren't highlighted: arguments, causes and significance as well as names and dates. Write more than ${count} only if the highlights that must become notes need it. Write fewer only if the chapter has nothing more worth remembering.`,
  about: parts => `Write ${parts.length === 1 ? 'one note' : `${parts.length} notes`} about the book itself, not what's in it: one for each of the parts below, with its name in "part". The chapter you're given is only the book's copyright page, if it has one.
${parts.map(p => `- "${p}": ${PARTS[p]}`).join('\n')}
"quote" is "" when the copyright page doesn't say it.`,
  // For a story, how many is up to the prompt unless the person gives a number.
  createStory: count => `${count ? `Write ${count} notes, even if the instructions above call for another number` : 'Write only as many notes as the instructions above call for in this chapter'}: first one for each highlight that must become a note, then what matters most, starting from the highlights of interest where they fit the instructions above. Write more only if the highlights that must become notes need it.${count ? ' Write fewer only if the chapter has nothing more worth remembering.' : ''}`,
  revise: `The reader has looked at your drafts and says what they think. Do what they ask to the drafts that are listed.
- "drop" lists the numbers of drafts to take away. "notes" lists new and rewritten notes. In "replaces" give the number of the draft a note takes the place of, or 0. A draft you replace needn't be in "drop".
- When you take away a draft because of a kind of note they don't want, put a different note in its place, unless they want fewer.
- Leave every other draft alone, and don't list it.
- "rule" is what to remember for next time, as one short instruction that makes sense by itself, such as "Don't make notes of Latin phrases with their translation." Leave out praise and anything about one particular draft. Use "" if nothing is left. ${RULE}`,
  correct: `The reader has looked at the one draft listed and says what's wrong with it. Do what they ask.
- "notes" is what the draft becomes: usually one note, or several if it has to be split. Keep its highlight, and give each note its own quote. Give the draft back as it is if they only say what's good about it, and nothing at all if they don't want it.
- "rule" is what to learn from this for every note you write from now on, as one short instruction that makes sense by itself, such as "Never answer with a list; make a note for each item." Look past this draft's subject to the kind of note they do or don't want. Use "" only if what they say is just about this one fact, such as a wrong date. ${RULE}`,
  convert: type => `Rewrite the one draft listed as a "${type}" note about the same fact. Keep its highlight and quote. Answer with only that note.`,
}

const words = f => Object.entries(f).map(([k, v]) => `${k}: ${v}`).join(' | ')
const brief = n => `[${n.type}] ${words(n.fields)}`
const section = (title, body) => body ? `<${title}>\n${body}\n</${title}>` : ''

/** Everything the AI gets for a request, as its two messages. */
export function messages({ task, truth, prompt, types, examples, rules, lessons, book, chapter, text, highlights, have, rejected, drafts, feedback }) {
  return [
    { role: 'system', content: system(types, truth, prompt, task) },
    { role: 'user', content: [
      section('readers_rules', rules.map((r, i) => `${i + 1}. ${r}`).join('\n')),
      section('readers_corrections', lessons.map(l => `Draft: ${brief(l.before)}\nThe reader said: ${l.said}\nIt became: ${l.after.map(brief).join(' and ') || 'nothing; they didn’t want it'}`).join('\n\n')),
      section('readers_own_notes', examples.map(brief).join('\n')),
      `Book: ${book.title}${book.author ? `, by ${book.author}` : ''}\nChapter: ${chapter}`,
      section('chapter', text),
      section('highlights', highlights.map(h => `${h.number}. (${MEANING[h.meaning]}) ${h.text.replace(/\s+/g, ' ')}${h.note ? ` [reader’s note: ${h.note}]` : ''}`).join('\n')),
      section('already_have', have.map(n => `- ${words(n.fields)}`).join('\n')),
      section('turned_down', rejected.map(n => `- ${words(n.fields)}`).join('\n')),
      section('drafts', (drafts || []).map(d => `${d.number}. [${d.type}] ${words(d.fields)} | highlight ${d.highlight} | quote: ${d.quote}`).join('\n')),
      section('reader_says', feedback),
    ].filter(Boolean).join('\n\n') },
  ]
}
/** Asks what's worth remembering from a book, and which of its sections aren't worth making notes from. */
export const sortOut = (book, sections) => [
  { role: 'system', content: `You help a reader make notes from a book.
- "focus" is what they'd most want to remember from it: "story" for novels, stories and plays, and "facts" for everything else, true stories included.
- "exclude" lists the numbers of the sections, at the start or the end, that they wouldn't make notes from: covers, title and copyright pages, contents, dedications, praise, acknowledgements, pages about the author or other books, endnotes, reading lists, indexes, lists and plates of pictures, maps, timelines, glossaries and appendices. Never exclude the chapters themselves, or a prologue, introduction, epilogue or afterword that belongs to the book's story or argument.` },
  { role: 'user', content: `${book.title}${book.author ? `, by ${book.author}` : ''}\n\n${sections.map((s, i) => `${i + 1}. ${s.title} (${s.words} words)`).join('\n')}` },
]

const ALLOWED = /^<\/?(i|b|u|em|strong|sub|sup|ul|ol|li|div)>$|^<br ?\/?>$/i
/** Keeps an AI's formatting and nothing that could run or load: the text comes from a book, which could say anything. */
export const clean = s => String(s)
  .replace(/<(?=[a-z!/])([^<>]*)(>?)/gi, (tag, inside, end) => ALLOWED.test(tag) ? tag : end ? '' : `&lt;${inside}`)
  .replace(/\n/g, '<br>').trim()

/** Turns the AI's note into one of ours, or null if Anki couldn't use it. */
export function accept(raw, types) {
  const type = types.find(t => t.name === raw.type)
  if (!type) return null
  const fields = Object.fromEntries(raw.fields.filter(f => type.fields.includes(f.name)).map(f => [f.name, clean(f.value)]).filter(([, v]) => v))
  if (!fields[type.fields[0]] || type.cloze && !Object.values(fields).some(v => /\{\{c\d+::[\s\S]+?\}\}/.test(v))) return null
  return { type: type.name, fields, truth: raw.truth, highlight: raw.highlight, quote: raw.quote.trim() }
}
