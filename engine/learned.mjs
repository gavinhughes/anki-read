// What the AI has learned from the person's comments, for every book or for one. It's kept apart from what they write themselves, which the AI never changes.
// Each is { id, rule, from: [{ said, when, before, after }], against, edited }. from: the comments it came from, with the note before and after if it was about one note.
// against: the line of theirs it goes against. edited: they've reworded it, so the AI doesn't.
import { randomUUID } from 'node:crypto'

const COMMENTS_KEPT = 30
export const tidy = r => String(r).replace(/\s+/g, ' ').trim()

/** Only the latest comments are kept, to keep requests to the AI short. What they taught stays. */
const trim = list => {
  const kept = new Set(list.flatMap(l => l.from).sort((a, b) => b.when - a.when).slice(0, COMMENTS_KEPT))
  return list.map(l => ({ ...l, from: l.from.filter(f => kept.has(f)) }))
}
/** Adds a rule and the comment it came from, or adds the comment to the one it updates. */
export function learn(list, { rule, against, comment }, updates) {
  const old = list.find(l => l.id === updates && !l.edited) || list.find(l => l.rule === rule)
  const now = old ? { ...old, rule: old.edited ? old.rule : rule, against, from: [...old.from, comment] } : { id: randomUUID(), rule, against, from: [comment] }
  return trim(old ? list.map(l => l === old ? now : l) : [...list, now])
}
/** Until version 0.2.2 these were among the person's own rules, and only the ones from comments on single notes can be told apart. */
export function separate({ rules, lessons = [], ...rest }) {
  const learned = rules.filter(r => lessons.some(l => l.rule === r)).map(rule => ({ id: randomUUID(), rule, from: lessons.flatMap(({ rule: r, ...l }, when) => r === rule ? [{ ...l, when }] : []) }))
  return { ...rest, rules: rules.filter(r => !learned.some(l => l.rule === r)), learned }
}
