// How many notes a chapter deserves, going by how long it is and how much information it has for its length.
// It's worked out here, without the AI, so the number is there before anything is sent and costs nothing.

const words = new Intl.Segmenter(undefined, { granularity: 'word' })
const PIECE = 500        // words. Density is measured over pieces of this size, or a long chapter would seem emptier because it repeats itself.

/** How long a text is in words, and its density: the different names, numbers and long words in every 1,000. */
export function weigh(text) {
  const all = [], telling = []
  let starts = true        // a capital at the start of a sentence doesn't make a name
  for (const { segment: s, isWordLike } of words.segment(text)) {
    if (!isWordLike) { if (/[.!?\n:“"‘]/.test(s)) starts = true; continue }
    all.push(s.toLowerCase()); telling.push(/\d/.test(s) || s.length >= 8 || !starts && /^\p{Lu}\p{Ll}{2}/u.test(s)); starts = false
  }
  let found = 0, of = 0
  for (let i = 0; i < all.length && (!i || i + PIECE <= all.length); i += PIECE) {
    const piece = all.slice(i, i + PIECE)
    found += new Set(piece.filter((_, j) => telling[i + j])).size; of += piece.length
  }
  return { words: all.length, density: of ? Math.round(found / of * 1000) : 0 }
}

/** How many notes each coverage gives, next to the usual. */
export const AMOUNTS = { gist: 0.25, light: 0.5, standard: 1, detailed: 1.5, extensive: 2 }
/** What they were called before. */
export const WERE = { few: 'light', many: 'extensive' }
const MOST = 50
/** Novels are mostly low, popular nonfiction medium, and books full of facts high. */
export const level = density => density < 130 ? 'low' : density < 165 ? 'medium' : 'high'
/** About 15 notes for 8,000 words of nonfiction, and 4 for fiction, where only the gist matters. Twice the words deserve more notes, but not twice as many. */
export const suggest = ({ words, density = 150 }, fiction, amount) =>
  Math.min(MOST, Math.max(1, Math.round((fiction ? 4 : 15) * (words / 8000) ** 0.7 * Math.min(1.4, Math.max(0.7, density / 150)) * AMOUNTS[amount])))
