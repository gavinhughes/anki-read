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
  revise: (types, truth) => strict({ rule: STRING, updates: NUMBER, conflict: STRING, drop: list(NUMBER), notes: list(noteSchema(types, truth, { replaces: NUMBER })) }),
  suggested: files => (types, truth) => strict({ notes: list(noteSchema(types, truth, files ? { attachment: NUMBER } : {})) }),
  correct: (types, truth) => strict({ rule: STRING, updates: NUMBER, conflict: STRING, notes: list(noteSchema(types, truth)) }),
  fix: (types, truth) => strict({ rule: STRING, updates: NUMBER, conflict: STRING, type: { type: 'string', enum: types.map(t => t.name) }, fields: list(strict({ name: STRING, value: STRING })), notes: list(noteSchema(types, truth)) }),
  convert: (types, truth) => strict({ notes: list(noteSchema(types, truth)) }),
  about: (types, truth) => strict({ notes: list(noteSchema(types, truth, { part: { type: 'string', enum: Object.keys(PARTS) } })) }),
  sort: strict({ focus: { type: 'string', enum: ['story', 'facts'] }, exclude: list(NUMBER) }),
}

export const MEANING = {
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

function system(types, truth, prompt, task, files, changed) {
  return `You write Anki notes for the reader of a book.

Use only the reader's own note types, with exactly these field names:
${types.map(t => `- "${t.name}": fields ${JSON.stringify(t.fields)}. ${t.cloze ? 'A cloze type: hide the answers in its main field as {{c1::answer}}, {{c2::answer}}.' : `${shows(t)}.`}`).join('\n')}

${prompt}

Always:
- Use the reader's note types the way they do in their own notes, and leave a field out when it has nothing to add.
- Don't ask the same thing twice, or anything the reader already has or has turned down.
- In fields use plain text, with only <i>, <b>, <u>, <sub>, <sup> and <br> where they help.

What the reader wrote themselves comes before what you've learned from their comments. When instructions disagree, follow the first of these:
1. reader_says, for the drafts it's about, and the reader's instruction on a highlight, for the notes from it. Follow it even if it asks for something other than a plain note of the passage.
2. this_books_prompt, which the reader wrote for this book.
3. readers_rules, which the reader wrote for every book${changed ? ', and then the instructions above, which the reader wrote too' : ''}.
4. learned_for_this_book, and then learned_for_every_book: what you took from their earlier comments. The comments are in readers_comments, with the draft and what it became if it was about one draft. Write the way they wanted, whatever the subject.${changed ? '' : `
5. The instructions above.`}

For each note:${truth}${files ? pictures : ''}
- "highlight" is the number of the highlight it comes from, or 0.
- "quote" is the passage of the chapter that supports it, copied exactly, letter for letter, from one paragraph and at most 60 words. The reader sees that passage marked in the book, so choose all of what the note covers and nothing else.

${task}`
}

const RULE = `"rule" is also "" if this_books_prompt or readers_rules already says it.
- "updates" is the number of the one you've learned that already says this, even in other words, or 0. If there is one, "rule" is that one, reworded only if what they say now adds to it. One in the reader's own wording can't be updated: "rule" is then only what's new, or "".
- "conflict" is the line the reader wrote themselves that "rule" goes against, copied exactly from this_books_prompt, readers_rules, or the instructions above if the reader wrote those. It's "" if there is none.`

const LESSON = `"rule" is what to learn from this for every note you write from now on, as one short instruction that makes sense by itself, such as "Never answer with a list; make a note for each item." Look past this draft's subject to the kind of note they do or don't want. Use "" only if what they say is just about this one fact, such as a wrong date. ${RULE}`

export const tasks = {
  create: count => `Write ${count} ${count === 1 ? 'note' : 'notes'}: first one for each highlight that must become a note, then the best of the highlights of interest, then the chapter's most important ideas that aren't highlighted: arguments, causes and significance as well as names and dates. Write more than ${count} only if the highlights that must become notes need it. Write fewer only if the chapter has nothing more worth remembering.`,
  added: count => `The reader has gone back to this chapter and highlighted more. Write ${count === 1 ? 'one note, for the highlight listed' : `${count} notes, one for each highlight listed`}, and nothing else, even if the instructions above call for another number. Write two for a highlight only if it holds two facts that both matter, or its instruction asks for more.`,
  suggested: files => `The reader says in reader_says${files ? ', or shows in what’s attached,' : ''} what else they want notes about from this chapter. Write notes for that and nothing else, even if the instructions above call for another number: no notes for other highlights or ideas.
- Each line is usually an idea of its own. It can be a topic, a question, a fact, or a note they've drafted themselves. Write one note for each idea, and more only if they ask for more or it holds several facts that all matter.
- They want these, so write them even if they seem minor, or something like them was turned down before. Leave out only what they already have.
- If the chapter doesn't say it, answer from what you know if you're sure of it, with "quote" as "". If you're not sure, don't write that one.${files ? `
- What they say is usually about what's attached. If they say nothing about an attachment, make notes of what matters most in it: one to three, or more only if it holds a lot. What it shows counts as said by the chapter.
- "attachment" is the number of the attachment a note comes from, or 0. If it comes from one, "quote" is "".` : ''}`,
  about: parts => `Write ${parts.length === 1 ? 'one note' : `${parts.length} notes`} about the book itself, not what's in it: one for each of the parts below, with its name in "part". The chapter you're given is only the book's copyright page, if it has one.
${parts.map(p => `- "${p}": ${PARTS[p]}`).join('\n')}
"quote" is "" when the copyright page doesn't say it.`,
  createStory: count => `Write ${count} ${count === 1 ? 'note' : 'notes'}, even if the instructions above call for another number: first one for each highlight that must become a note, then what matters most, starting from the highlights of interest where they fit the instructions above. Write more only if the highlights that must become notes need it. Write fewer only if the chapter has nothing more worth remembering.`,
  planned: (ideas, { more = 0, partly = false } = {}) => `${partly ? 'You get only the parts of the chapter that these ideas come from. […] stands for what’s left out.\n' : ''}Write one note for each of these ideas, which the reader has chosen from a plan for the whole book, and one for each highlight that must become a note, unless one of the ideas covers it. ${more ? `Then write ${more} more, from the chapter's most important ideas that aren't listed.` : 'Write nothing else, even if the instructions above call for another number.'} Write two for an idea only if it holds two facts that both matter.
${ideas.map(i => `- ${i}`).join('\n')}`,
  across: ideas => `These notes are about what ties the book together. In place of a chapter you get the passages that the ideas below rest on, from several chapters. Write exactly one note for each idea, in this order, even if the instructions above call for another number. Ask about the link the idea makes, such as what two parts of the book have in common, how one leads to another, or what changes from beginning to end, so that it can't be answered from one passage alone. The answer stays short.
${ideas.map(i => `- ${i}`).join('\n')}`,
  revise: `The reader has looked at your drafts and says what they think. Do what they ask to the drafts that are listed.
- "drop" lists the numbers of drafts to take away. "notes" lists new and rewritten notes. In "replaces" give the number of the draft a note takes the place of, or 0. A draft you replace needn't be in "drop".
- When you take away a draft because of a kind of note they don't want, put a different note in its place, unless they want fewer.
- Leave every other draft alone, and don't list it.
- "rule" is what to remember for next time, as one short instruction that makes sense by itself, such as "Don't make notes of Latin phrases with their translation." Leave out praise and anything about one particular draft. Use "" if nothing is left. ${RULE}`,
  correct: `The reader has looked at the one draft listed and says what's wrong with it. Do what they ask.
- "notes" is what the draft becomes: usually one note, or several if it has to be split. Keep its highlight, and give each note its own quote. Give the draft back as it is if they only say what's good about it, and nothing at all if they don't want it.
- ${LESSON}`,
  fix: `The first draft listed is a note the reader is already learning in Anki. Any others are what you split off from it, which isn't in Anki yet. They say what's wrong with it. Change only what they ask for.
- "fields" lists the fields that change, each with all of its new text. Leave out the ones that stay as they are, and give "" for one that should be empty. It's an empty list if nothing should change.
- "type" is its type, which stays the same unless they ask for another or what they want needs one. It's still that note, so never use "notes" for it. If the type changes, "fields" lists every field of the new one.
- In a cloze type, what's still hidden keeps its number.
- "[media 1]" in a field stands for a picture or a sound. Keep it where it is, unless they ask for something else.
- "notes" is for a note that has to be split: whatever no longer fits in it, as new notes, each with its own quote. They take the place of any other drafts listed, so give those again if they should stay. Otherwise it's an empty list.
- ${LESSON}`,
  convert: type => `Rewrite the one draft listed as a "${type}" note about the same fact. Keep its highlight and quote. Answer with only that note.`,
}

/** Stands for a picture the reader attached: by its file in a draft, and by its number for the AI. */
export const PICTURE = /\[picture:([\w-]+\.jpg)\]/g
const pictures = `
- "[picture 1]" in a field shows attachment 1 there. Use it only for a question that can't be asked without seeing the picture, such as "What does this map show?". Put it with the question, or with the answer if it would give the answer away. If the answer is written in the picture, ask in words, without it. Otherwise say in words what the picture shows. Only a picture can be shown, not a PDF. Keep one that's already in a draft.`

const words = f => Object.entries(f).map(([k, v]) => `${k}: ${v}`).join(' | ')
const brief = n => `[${n.type}] ${words(n.fields)}`
export const section = (title, body) => body ? `<${title}>\n${body}\n</${title}>` : ''

/** Everything the AI gets for a request, as its two messages. */
export function messages({ task, truth, prompt, changed, types, examples, own, rules, learned, book, chapter, text, highlights, have, rejected, drafts, feedback, files = [] }) {
  const said = [
    { role: 'system', content: system(types, truth, prompt, task, files.length, changed) },
    { role: 'user', content: [
      section('this_books_prompt', own.join('\n')),
      section('readers_rules', rules.join('\n')),
      ...[['learned_for_this_book', true], ['learned_for_every_book', false]].map(([title, here]) => section(title, learned.flatMap((l, i) => l.here === here ? [`${i + 1}. ${l.rule}${l.edited ? ' (the reader’s own wording)' : ''}`] : []).join('\n'))),
      section('readers_comments', learned.flatMap((l, i) => l.from.map(f => `${f.before ? `Draft: ${brief(f.before)}\n` : ''}The reader said: ${f.said}\n${f.after ? `It became: ${f.after.map(brief).join(' and ') || 'nothing; they didn’t want it'}\n` : ''}You learned: ${i + 1}`)).join('\n\n')),
      section('readers_own_notes', examples.map(brief).join('\n')),
      `Book: ${book.title}${book.author ? `, by ${book.author}` : ''}\nChapter: ${chapter}`,
      section('chapter', text),
      section('highlights', highlights.map(h => `${h.number}. (${MEANING[h.meaning]}) ${h.text.replace(/\s+/g, ' ')}${h.note ? ` [reader’s note: ${h.note}]` : ''}${h.asked ? ` [reader’s instruction: ${h.asked}]` : ''}`).join('\n')),
      section('already_have', have.map(n => `- ${words(n.fields)}`).join('\n')),
      section('turned_down', rejected.map(n => `- ${words(n.fields)}`).join('\n')),
      section('drafts', (drafts || []).map(d => `${d.number}. [${d.type}] ${words(d.fields)} | highlight ${d.highlight} | quote: ${d.quote}`).join('\n')),
      section('reader_says', feedback),
    ].filter(Boolean).join('\n\n').replace(PICTURE, (_, f) => `[picture ${files.findIndex(a => a.file === f) + 1 || 'not attached'}]`) },
  ]
  // What's attached comes after the words, each with its number: { file, name, data }.
  if (files.length) said[1].content = [{ type: 'text', text: said[1].content }, ...files.flatMap(({ file, name, data }, i) => file.endsWith('.pdf')
    ? [{ type: 'text', text: `Attachment ${i + 1}, a PDF called ${name}:` }, { type: 'file', file: { filename: name, file_data: `data:application/pdf;base64,${data}` } }]
    : [{ type: 'text', text: `Attachment ${i + 1}, a picture:` }, { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${data}` } }])]
  return said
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
