// A plan for a whole book: the AI lists the ideas in each chapter, then rates them all against each other.
// The ratings are kept, so choosing another coverage doesn't ask it again.
import { MEANING, section } from './cards.mjs'

const strict = properties => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties })
const list = items => ({ type: 'array', items })
const STRING = { type: 'string' }, NUMBER = { type: 'integer' }

/** How much of a book becomes notes, from least to most. An idea rated 1 is in all of them, and one rated 5 only in the last. */
export const LEVELS = ['gist', 'light', 'standard', 'detailed', 'extensive']
export const schemas = {
  ideas: strict({ ideas: list(strict({ idea: STRING, highlight: NUMBER, paragraphs: list(NUMBER) })) }),
  rate: strict({ ideas: list(strict({ number: NUMBER, level: NUMBER })), chapters: list(strict({ number: NUMBER, why: STRING })), across: list(strict({ idea: STRING, from: list(NUMBER) })) }),
}

const wants = ({ own, rules, learned }) => [section('this_books_prompt', own.join('\n')), section('readers_rules', rules.join('\n')), section('learned_from_their_comments', learned.join('\n'))]
const ORDER = 'What the reader wrote wins over these instructions: first this_books_prompt, then readers_rules, then learned_from_their_comments. Go by what they say about what to remember, and ignore what’s only about how notes are written.'
const fields = n => Object.values(n.fields).join(' | ')
const title = b => `Book: ${b.title}${b.author ? `, by ${b.author}` : ''}`

/** Asks for what could be worth remembering from one chapter. */
export const listIdeas = ({ book, chapter, text, highlights, have, rejected, most, prompt, ...reader }) => [
  { role: 'system', content: `You help a reader decide what to remember from a book. You see one chapter, and list the ideas in it that could each become an Anki note. They'll be compared with those of the other chapters, and the reader chooses how many to keep.

- List up to ${most}, in the order they come. List fewer if there's less worth remembering, and none if the chapter is filler. Never pad the list.
- Each is one fact, cause, argument or event, in one short sentence that says it in full and makes sense by itself: "Farming fed more people but gave most of them a worse diet", not "The effects of farming".
- A highlight that must become a note gets an idea of its own, with its number in "highlight", even if it seems minor. Use 0 for the other ideas. The highlights of interest show what the reader cares about.
- "paragraphs" has the numbers of the one to three paragraphs it comes from, as they're given before each paragraph. Later the note is written from only those, so choose the ones that say it, and that explain it if that takes more.
- Leave out what the reader already has or has turned down.

${ORDER}${prompt ? `

The notes will be written by the instructions below. Go by what they say about what to choose, and not by their number or wording of notes:
<instructions>
${prompt}
</instructions>` : ''}` },
  { role: 'user', content: [
    ...wants(reader), `${title(book)}\nChapter: ${chapter}`, section('chapter', text.split('\n').map((p, i) => `[${i + 1}] ${p}`).join('\n')),
    section('highlights', highlights.map(h => `${h.number}. (${MEANING[h.meaning]}) ${h.text.replace(/\s+/g, ' ')}${h.note ? ` [reader’s note: ${h.note}]` : ''}${h.asked ? ` [reader’s instruction: ${h.asked}]` : ''}`).join('\n')),
    section('already_have', have.map(n => `- ${fields(n)}`).join('\n')), section('turned_down', rejected.map(n => `- ${fields(n)}`).join('\n')),
  ].filter(Boolean).join('\n\n') },
]

/** Asks how much each idea matters to the whole book, and why each chapter deserves many notes or few. chapters: [{ title, words, ideas: [{ number, idea, always }] }] */
export const rateIdeas = ({ book, chapters, have, most, ...reader }) => [
  { role: 'system', content: `You help a reader decide what to remember from a book. You see the ideas found in its chapters, and rate how much each matters to someone who wants to remember the whole book.

"ideas" has every number once, with its "level":
1. The few ideas the book is about: what should be left of it in ten years. About 1 idea in 15.
2. The main arguments and turning points that carry those. About 1 in 8.
3. What a careful reader would want to keep. About 1 in 4.
4. Useful details that explain or support the rest. About 1 in 4.
5. Everything else that's still worth remembering.
0. It says the same as another idea or as a note the reader already has. Of ideas that say the same, rate the one that says it best and give the others 0. Never give 0 to one marked "always".

Judge each idea against the whole book and not against its own chapter. A chapter can have many that matter, and another none: say so by rating them low.

"chapters" has every chapter's number once, with "why": why it deserves many notes or few, in at most 12 words, for the reader to see beside it. Say what's particular to it, such as "Sets out the argument the rest of the book builds on" or "Mostly retells chapter 2 with new examples". Don't start with "This chapter" or mention levels.

"across" is for what no single chapter says: an argument that builds over several of them, something that changes from beginning to end, or what ties the parts together. Each is one link, short enough to be one note: how one thing leads to another, or what two parts have in common. It's what the reader would say if asked what the book comes to. Give up to ${most}, each in one sentence that makes sense by itself, with the numbers of the two to six ideas it rests on in "from". Claim only what those ideas support. Leave out what an idea or a note the reader already has says by itself, and give none if the chapters have no such thread, as in a collection.

${ORDER}` },
  { role: 'user', content: [
    ...wants(reader), title(book), section('already_have', have.map(n => `- ${fields(n)}`).join('\n')),
    ...chapters.map((c, i) => `Chapter ${i + 1}: ${c.title} (${c.words} words)\n${c.ideas.map(x => `${x.number}. ${x.always ? '(always) ' : ''}${x.idea}`).join('\n') || '(no ideas)'}`),
  ].filter(Boolean).join('\n\n') },
]

const MOST_OF_IT = 0.6
/** The parts of a chapter some of its paragraphs are in, with the ones beside them, or all of it if that's most of it or a paragraph isn't known. at: their numbers, from 1. near: how many to give on each side. */
export function excerpt(text, at, near = 1) {
  const all = text.split('\n'), keep = new Set(at.flatMap(n => Array.from({ length: 2 * near + 1 }, (_, i) => n - 1 - near + i)).filter(i => all[i] !== undefined))
  const parts = all.flatMap((p, i) => keep.has(i) ? [p] : !i || keep.has(i - 1) ? ['[…]'] : []).join('\n')
  return keep.size && parts.length < text.length * MOST_OF_IT ? parts : text
}
/** The number of the paragraph a place in a text is in. */
export const paragraph = (text, place) => text.slice(0, place).split('\n').length

const SECTION = 1500      // words. Longer than this, the parts of a chapter are chapters themselves.
/** The chapters to plan, without any text twice: a chapter's text includes its sections. It's one chapter if those are short, and otherwise each of them is. skip: whether to leave one out. */
export function parts(chapters, skip) {
  const found = []
  const walk = l => {
    for (let i = 0, end; i < l.length; i = end) {
      end = l.findIndex((c, j) => j > i && c.depth <= l[i].depth); if (end < 0) end = l.length
      if (skip(l[i])) continue
      const inside = l.slice(i + 1, end), direct = inside.filter(c => c.depth === inside[0].depth)
      if (direct.length && direct.reduce((n, c) => n + c.words, 0) / direct.length >= SECTION) walk(inside); else found.push(l[i])
    }
  }
  walk(chapters)
  return found
}
