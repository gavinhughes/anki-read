// What the AI is asked, and what is accepted from it.
const strict = properties => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties })
const list = items => ({ type: 'array', items })
const STRING = { type: 'string' }, NUMBER = { type: 'integer' }

const noteSchema = (types, more = {}) => strict({
  type: { type: 'string', enum: types.map(t => t.name) }, fields: list(strict({ name: STRING, value: STRING })), highlight: NUMBER, quote: STRING, ...more,
})
export const schemas = {
  create: types => strict({ notes: list(noteSchema(types)) }),
  revise: types => strict({ rule: STRING, drop: list(NUMBER), notes: list(noteSchema(types, { replaces: NUMBER })) }),
  convert: types => strict({ notes: list(noteSchema(types)) }),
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

function system(types, task) {
  return `You write Anki notes that help a reader remember a book long after reading it.

Use only the reader's own note types, with exactly these field names:
${types.map(t => `- "${t.name}": fields ${JSON.stringify(t.fields)}. ${t.cloze ? 'A cloze type: hide the answers in its main field as {{c1::answer}}, {{c2::answer}}.' : `${shows(t)}.`}`).join('\n')}

How to write them:
- Copy the reader's own notes: which type they use for what, how long, how plain, which fields they fill. Leave a field out when it has nothing to add.
- One fact or idea to a note. Never give the answer away in the question. Use a type that asks in both directions only when both work.
- Every note must make sense a year from now with no book open. Name the people, places and dates. Never write "the chapter" or "the author".
- Don't ask the same thing twice, or anything the reader already has or has turned down.
- When a highlight is a single word, treat it as vocabulary: define the word in general and give its sentence from the book as the example.
- State only what the chapter supports. The general definition of a word is the one exception.
- In fields use plain text, with only <i>, <b>, <u>, <sub>, <sup> and <br> where they help.

The reader's rules come before everything above.

For each note:
- "highlight" is the number of the highlight it comes from, or 0.
- "quote" is the passage of the chapter that supports it, copied exactly, letter for letter, from one paragraph and at most 60 words. The reader sees that passage marked in the book, so choose all of what the note covers and nothing else.

${task}`
}

export const tasks = {
  create: count => `Write ${count} notes: first one for each highlight that must become a note, then the best of the highlights of interest, then the chapter's most important ideas that aren't highlighted: arguments, causes and significance as well as names and dates. Write more than ${count} only if the highlights that must become notes need it. Write fewer only if the chapter has nothing more worth remembering.`,
  revise: `The reader has looked at your drafts and says what they think. Do what they ask to the drafts that are listed.
- "drop" lists the numbers of drafts to take away. "notes" lists new and rewritten notes. In "replaces" give the number of the draft a note takes the place of, or 0. A draft you replace needn't be in "drop".
- When you take away a draft because of a kind of note they don't want, put a different note in its place, unless they want fewer.
- Leave every other draft alone, and don't list it.
- "rule" is what to remember for next time, as one short instruction that makes sense by itself, such as "Don't make notes of Latin phrases with their translation." Leave out praise and anything about one particular draft. Use "" if nothing is left.`,
  convert: type => `Rewrite the one draft listed as a "${type}" note about the same fact. Keep its highlight and quote. Answer with only that note.`,
}

const words = f => Object.entries(f).map(([k, v]) => `${k}: ${v}`).join(' | ')
const section = (title, body) => body ? `<${title}>\n${body}\n</${title}>` : ''

/** Everything the AI gets for a request, as its two messages. */
export function messages({ task, types, examples, rules, book, chapter, text, highlights, have, rejected, drafts, feedback }) {
  return [
    { role: 'system', content: system(types, task) },
    { role: 'user', content: [
      section('readers_rules', rules.map(r => `- ${r}`).join('\n')),
      section('readers_own_notes', examples.map(e => `[${e.type}] ${words(e.fields)}`).join('\n')),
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
  return { type: type.name, fields, highlight: raw.highlight, quote: raw.quote.trim() }
}
