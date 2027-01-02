import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { Anki, cardCount } from '../engine/anki.mjs'
import { level, suggest, weigh } from '../engine/amount.mjs'
import { clean } from '../engine/cards.mjs'
import { Engine } from '../engine/engine.mjs'
import { excerpt, paragraph, parts } from '../engine/plan.mjs'
import { PROMPTS } from '../engine/prompt.mjs'
import { Readest } from '../engine/sources/readest.mjs'
import { Store } from '../engine/store.mjs'
import * as pretend from './pretend.mjs'
const { note } = pretend

const YELLOW = { id: 'y1', color: 'yellow', text: 'two high tides a day', cfi: 'epubcfi(/6/4!/4/4,/3:29,/3:49)' }, BLUE = { id: 'b1', color: 'blue', text: 'stand', cfi: 'epubcfi(/6/4!/4/6,/1:32,/1:37)' }
async function setup(t, settings = {}) {
  const r = pretend.readest([YELLOW, BLUE]), a = await pretend.anki(), ai = pretend.ai(), home = pretend.temp(), state = { running: false }
  t.after(() => { a.close(); for (const d of [home, r.home]) fs.rmSync(d, { recursive: true, force: true }) })
  const make = () => new Engine({ store: new Store(home), sources: [new Readest({ home: r.home, backups: path.join(home, 'backups'), running: async () => state.running })], anki: new Anki({ url: a.url }), ai })
  const e = make(); await e.refresh(); e.saveSettings({ ai: { way: 'claude' }, ...settings })
  const { id } = await e.addBook('readest', 'abc'), key = t => e.book(id).chapters.find(c => c.title === t).key, view = (t = 'Tides') => e.view().books[0].chapters.find(c => c.title === t)
  return { e, r, a, ai, id, key, view, state, make, home, tides: key('Tides'), asked: () => ai.asked.at(-1).messages[1].content, told: () => ai.asked.at(-1).messages[0].content }
}
// What has been learned, for every book and for the first one.
const learned = e => [e.view().settings, e.view().books[0]].map(x => x.learned.map(l => l.rule))
const MOON = note('Both', { Front: 'What pulls the sea into bulges?', Back: 'The moon' }, 'The moon pulls the sea into two bulges')
const STAND = note('Cloze', { Text: 'Slack water is a {{c1::stand}}.' }, 'Fishermen call the slack water "stand".', 2)

test('the library offers only books that can be used and aren’t added', async t => {
  const { e, a, id } = await setup(t)
  assert.deepEqual((await e.library()).map(b => [b.title, b.problem]), [['Charts', 'PDF files aren’t supported yet']])
  assert.ok(a.decks.has('Readest::The Coast: A Primer'))
  assert.deepEqual(e.view().books[0].chapters.map(c => c.deck).slice(1, 3), ['Readest::The Coast: A Primer::Copyright', 'Readest::The Coast: A Primer::01 Tides'])
  e.removeBook(id); assert.equal(e.view().books.length, 0); assert.equal((await e.library()).length, 2)
})
test('the book opened last is listed first', async t => {
  const { e, id, make } = await setup(t), copy = (id, title, opened) => e.books.set(id, { ...structuredClone(e.book('readest-abc')), id, title, opened }), order = (x = e) => x.view().books.map(b => b.title)
  copy('b', 'Birds'); copy('a', 'Ants'); assert.deepEqual(order(), ['The Coast: A Primer', 'Ants', 'Birds'], 'one just added is first, and those never opened go by title')
  e.book(id).opened = 5; e.openBook('b'); assert.deepEqual(order(), ['Birds', 'The Coast: A Primer', 'Ants']); assert.equal(order(make())[0], 'Birds', 'it lasts')
})
test('the AI gets the chapter, the highlights with their meaning, the person’s own card types and notes', async t => {
  const { e, ai, id, tides, view, asked, told } = await setup(t)
  e.saveSettings({ color: { id: 'blue', meaning: 'must' }, rules: ['No dates.'] }); ai.answers.push({ notes: [MOON, STAND] })
  await e.create(id, tides, 2)
  assert.match(asked(), /<chapter>\nTides\nThe moon/); assert.doesNotMatch(asked(), /A mole is/)
  assert.match(asked(), /1\. \(of interest[^)]*\) two high tides a day\n2\. \(must become a note\) stand/)
  assert.match(asked(), /<readers_rules>\nNo dates\./); assert.match(asked(), /\[Both\] Front: old Front/)
  assert.match(told(), /"Both": fields \["Front","Back"\]\. card 1 asks with Front and answers with Back; card 2 asks with Back/); assert.doesNotMatch(told(), /Occlusion|Unused/)
  assert.deepEqual(view().notes.map(n => [n.type, n.cards, n.color, n.found]), [['Both', 2, '', true], ['Cloze', 1, 'blue', true]])
  assert.deepEqual(view().highlights, [{ color: 'yellow', count: 1 }, { color: 'blue', count: 1 }])
  e.saveSettings({ highlights: false }); ai.answers.push({ notes: [] }); await e.create(id, tides, 5)
  assert.doesNotMatch(asked(), /<highlights>/); assert.match(asked(), /<already_have>\n- Front: What pulls/); assert.match(view().problem, /nothing more/)
})
test('drafts can be edited, left out and converted, and nothing reaches Anki until it’s sent', async t => {
  const { e, a, ai, id, tides, view, asked } = await setup(t), before = a.notes.size
  ai.answers.push({ notes: [MOON, STAND, note('Basic', { Front: 'Bad' }, 'x'), note('Nope', { A: 'b' }, 'x'), note('Cloze', { Text: 'nothing hidden' }, 'x')] })
  await e.create(id, tides, 5); let [moon, stand, bad] = view().notes; assert.equal(view().notes.length, 3, 'unusable ones are dropped'); assert.equal(bad.found, false)
  assert.throws(() => e.edit(id, tides, stand.id, { Text: 'no hidden part' }), /hidden part/)
  e.edit(id, tides, moon.id, { Front: 'What makes tides?', Back: 'The moon', Extra: ' ' }); e.leaveOut(id, tides, bad.id, true)
  ai.answers.push({ notes: [note('Basic', { Front: 'Slack water?', Back: 'Stand' }, 'It lasts minutes.')] })
  await e.convert(id, tides, stand.id, 'Basic'); assert.match(asked(), /<drafts>\n1\. \[Cloze\].*highlight 2/); assert.deepEqual([view().notes[1].id, view().notes[1].type, view().notes[1].color], [stand.id, 'Basic', 'blue'])
  assert.equal(a.notes.size, before)
  await e.import(id, tides)
  assert.deepEqual([...a.notes.values()].slice(before).map(n => [n.deck, n.fields.Front, n.tags]), [['Readest::The Coast: A Primer::01 Tides', 'What makes tides?', ['anki-read']], ['Readest::The Coast: A Primer::01 Tides', 'Slack water?', ['anki-read']]])
  assert.ok(view().notes.every(n => n.anki)); assert.equal(view().notes.length, 2, 'the one left out is gone'); assert.throws(() => e.edit(id, tides, moon.id, { Front: 'x' }), /isn’t here/)
  ai.answers.push({ notes: [note('Basic', { Front: 'Slack water?', Back: 'Again' }, 'x')] }); await e.create(id, tides, 1); assert.match(asked(), /<turned_down>\n- Front: Bad/)
  await e.import(id, tides); assert.match(view().notes[2].problem, /already has a note/); assert.equal(view().notes[2].anki, undefined)
})
test('one draft can go to Anki by itself', async t => {
  const { e, ai, id, tides, view } = await setup(t); ai.answers.push({ notes: [MOON, STAND, note('Basic', { Front: 'Slack water?', Back: 'Stand' }, 'x')] }); await e.create(id, tides, 3); const [moon, stand, slack] = view().notes
  e.leaveOut(id, tides, slack.id, true); await e.import(id, tides, stand.id); assert.deepEqual(view().notes.map(n => [n.id, !!n.anki, n.out]), [[moon.id, false, false], [stand.id, true, false], [slack.id, false, true]], 'the others wait')
})
test('the prompt for a story or for facts goes with every request, as the person left it', async t => {
  const { e, ai, id, tides, view, told, make } = await setup(t), prompts = () => e.view().settings.prompts; ai.answers.push({ notes: [MOON] }); await e.create(id, tides, 1); assert.ok(told().includes(PROMPTS.facts)); assert.deepEqual(prompts(), PROMPTS)
  e.saveSettings({ prompts: { facts: ' Ask only about ships.\n' } }); ai.answers.push({ rule: '', updates: 0, notes: [MOON] }); await e.correct(id, tides, view().notes[0].id, 'x', 'once')
  assert.match(told(), /\n\nAsk only about ships\.\n\n/); assert.ok(!told().includes(PROMPTS.facts)); assert.match(told(), /field names/, 'what the app itself needs is still there'); assert.deepEqual(make().view().settings.prompts, { ...PROMPTS, facts: 'Ask only about ships.' })
  e.saveBook(id, { focus: 'story' }); ai.answers.push({ notes: [MOON] }); await e.create(id, tides, 1); assert.ok(told().includes(PROMPTS.story))
  for (const usual of [PROMPTS.facts, ' ']) { e.saveSettings({ prompts: { facts: 'x' } }); e.saveSettings({ prompts: { facts: usual } }); assert.deepEqual(prompts(), PROMPTS); assert.equal(e.settings.prompts.facts, '', 'so a better default reaches them') }
})
test('the AI is asked once what a book is read for, and the person has the last word', async t => {
  const { e, r, ai, id, tides, told } = await setup(t), focus = () => e.view().books[0].focus; await e.look(id); assert.deepEqual([focus(), ai.sorted], ['facts', 1])
  e.saveBook(id, { focus: 'story' }); await e.look(id); assert.deepEqual([focus(), ai.sorted], ['story', 1]); assert.throws(() => e.saveBook(id, { focus: 'poem' }), /Unknown/)
  e.removeBook(id); ai.focus = Object.assign(new Error('No connection'), { kind: 'offline' }); await e.addBook('readest', 'abc'); await e.look(id); assert.equal(focus(), '')
  ai.focus = 'story'; ai.answers.push({ notes: [MOON] }); await e.create(id, tides); assert.equal(focus(), 'story', 'found out before writing'); assert.match(told(), /Write 1 note, even if/)
})
test('notes on a story say what’s a fact, and others aren’t asked about it', async t => {
  const { e, ai, id, tides, view, told } = await setup(t), truths = () => view().notes.map(n => n.truth), schema = () => JSON.stringify(ai.asked.at(-1).schema)
  ai.answers.push({ notes: [] }); const twelve = e.create(id, tides, 12); assert.equal(view().busy, 'Writing 12 notes…'); await twelve; assert.match(told(), /Write 12 notes: /); assert.doesNotMatch(told() + schema(), /truth/)
  e.saveBook(id, { focus: 'story' }); ai.answers.push({ notes: [{ ...MOON, truth: 'confirmed' }, { ...STAND, truth: 'story' }] }); await e.create(id, tides, 2)
  assert.match(told(), /Write 2 notes, even if/); assert.match(told(), /"truth" is/); assert.match(schema(), /truth/); const [moon, stand] = view().notes
  e.edit(id, tides, moon.id, { ...moon.fields, Extra: '' }); assert.deepEqual(truths(), ['confirmed', 'story'], 'nothing changed'); e.edit(id, tides, moon.id, { ...moon.fields, Back: 'The sun' }); assert.deepEqual(truths(), [undefined, 'story'], 'the AI said that about its own words')
  ai.answers.push({ notes: [note('Basic', { Front: 'Slack water?', Back: 'Stand' }, 'x', 0, { truth: 'unsure' })] }); await e.convert(id, tides, stand.id, 'Basic'); assert.deepEqual(truths(), [undefined, 'unsure'])
})
test('a custom prompt is added to the usual one, or used by itself', async t => {
  const { e, ai, id, tides, view, told, asked } = await setup(t), lines = () => e.view().books[0].rules, text = ['Ships', '', '- Only ask about  ships.', '']
  e.saveRules(id, text); assert.deepEqual(lines(), ['Ships', '', '- Only ask about ships.'], 'as it was typed'); ai.answers.push({ notes: [] }); await e.create(id, tides, 1); assert.ok(told().includes(PROMPTS.facts)); assert.match(asked(), /<this_books_prompt>\nShips\n- Only ask about ships\.\n<\/this_books_prompt>/)
  e.saveBook(id, { focus: 'custom' }); await e.look(id); assert.equal(e.view().books[0].focus, 'custom'); ai.answers.push({ notes: [MOON] }); await e.create(id, tides)
  for (const p of Object.values(PROMPTS)) assert.ok(!told().includes(p)); assert.doesNotMatch(told(), /undefined|"truth" is/); assert.match(asked(), /Only ask about ships/)
  ai.answers.push({ rule: 'No dates.', updates: 0, notes: [MOON] }); await e.correct(id, tides, view().notes[0].id, 'x', 'book'); assert.deepEqual(lines(), ['Ships', '', '- Only ask about ships.'], 'what it learns is kept apart'); assert.deepEqual(learned(e), [[], ['No dates.']])
  e.saveRules(id, [' ']); assert.deepEqual(lines(), []); assert.throws(() => e.create(id, tides), /custom prompt/)
})
test('how many notes to suggest goes by the length and density of the chapter, the kind of book, and what the person prefers', async t => {
  const plain = weigh('they went on and on and it was so '.repeat(1000)), dense = weigh('In 1066 Harold met William near Hastings, whose commanders expected reinforcements. '.repeat(700)); assert.deepEqual([plain.words, level(plain.density)], [9000, 'low'])
  assert.deepEqual(weigh('We met Ann. Then Ann left for Rome in 1998.'), { words: 10, density: 300 }, 'Ann, Rome and 1998, but not We or Then'); assert.deepEqual(weigh(''), { words: 0, density: 0 }); assert.ok(weigh('月亮把海水拉成两个隆起。').words > 4, 'without spaces too')
  assert.ok(dense.density > 0); const at = (words, density, story = false, amount = 'standard') => suggest({ words, density }, story, amount)
  assert.deepEqual([at(600, 100), at(8000, 100), at(8000, 150), at(8000, 200), at(16000, 150)], [2, 11, 15, 20, 24]); assert.deepEqual([at(8000, 150, false, 'light'), at(8000, 150, false, 'extensive'), at(8000, 150, true), at(50, 100, true, 'light'), at(90000, 250)], [8, 30, 4, 1, 50])
  const { e, ai, id, tides, view, told, make } = await setup(t), c = e.book(id).chapters.find(c => c.key === tides), book = () => e.view().books[0]; assert.equal(view().density, 'low')
  c.words = 8000; c.density = 150; assert.deepEqual([view().suggested, view().density, book().amount], [15, 'medium', 'standard']); ai.answers.push({ notes: [] }); const wrote = e.create(id, tides); assert.equal(view().busy, 'Writing 15 notes…'); await wrote; assert.match(told(), /Write 15 notes: /)
  e.saveSettings({ amount: 'extensive' }); assert.equal(view().suggested, 30); e.saveBook(id, { amount: 'light' }); assert.deepEqual([view().suggested, book().amount, e.view().settings.amount], [8, 'light', 'extensive']); assert.throws(() => e.saveBook(id, { amount: 'x' }), /Unknown/); assert.throws(() => e.saveSettings({ amount: 'x' }), /Unknown/)
  e.saveBook(id, { focus: 'story' }); assert.equal(view().suggested, 2); c.words = 100; assert.equal(view().suggested, 1); for (const h of ['blue', 'yellow']) e.saveSettings({ color: { id: h, meaning: 'must' } }); await e.look(id); assert.equal(view().suggested, 2, 'one for each highlight that must become a note'); e.saveSettings({ highlights: false }); assert.equal(view().suggested, 1)
  delete c.density; c.words = 1; e.save(e.book(id)); const again = make(); assert.equal(again.view().books[0].chapters.find(c => c.key === tides).density, undefined); await again.look(id); const now = again.book(id).chapters.find(c => c.key === tides); assert.ok(now.words > 20 && now.density > 0, 'books added before this are weighed when they’re opened')
})
test('the book itself gets notes on the parts asked for, with its cover', async t => {
  const { e, r, a, ai, id, view, told, asked, key } = await setup(t), about = key('About the Book'), page = () => view('About the Book'); assert.equal(e.view().books[0].chapters[0].key, about); assert.throws(() => e.createAbout(id, ['x']), /Choose/)
  const wrote = note('Basic', { Front: 'Who wrote <i>The Coast</i>?', Back: 'A. Writer' }, 'All rights reserved.', 0, { truth: 'confirmed', part: 'authors' }), cover = note('Basic', { Front: '[cover]', Back: '<i>The Coast</i>' }, '', 0, { truth: 'confirmed', part: 'cover' })
  ai.answers.push({ notes: [wrote, { ...wrote, part: 'date' }] }); await e.createAbout(id, ['authors']); assert.match(told(), /Write one note about the book itself[^]*- "authors": Who/); assert.doesNotMatch(told(), /- "(cover|date)":/); assert.match(asked(), /<chapter>\nAll rights reserved\.\n<\/chapter>/); assert.match(told(), /"truth" is "confirmed" if/)
  assert.deepEqual(page().notes.map(n => n.part), ['authors'], 'nothing that wasn’t asked for'); e.deleteDraft(id, about, page().notes[0].id)
  const file = path.join(r.home, 'cover.png'); fs.writeFileSync(file, Buffer.from([0xFF, 0xD8, 1])); e.book(id).cover = file; ai.answers.push({ notes: [wrote, cover] }); await e.createAbout(id, ['cover', 'authors']); assert.match(told(), /Write 2 notes/); assert.doesNotMatch(asked(), /turned_down/, 'it can be made again')
  assert.deepEqual(page().notes.map(n => [n.fields.Front, n.cards, n.found, n.part]), [['Who wrote <i>The Coast</i>?', 1, true, 'authors'], ['[cover]', 1, false, 'cover']])
  ai.answers.push({ rule: '', updates: 0, notes: [wrote] }); await e.correct(id, about, page().notes[0].id, 'x', 'once'); assert.equal(page().notes[0].part, 'authors')
  await e.import(id, about); assert.equal(page().problem, ''); const image = `<img src="anki-read-${id}.jpg">`, n = [...a.notes.values()].at(-1); assert.deepEqual([n.deck, n.fields.Front, a.media[`anki-read-${id}.jpg`]], ['Readest::The Coast: A Primer::About the Book', image, '/9gB'])
  assert.deepEqual([page().notes[1].fields.Front, page().notes[1].cards], [image, 1])
  const old = e.book(id); old.chapters.shift(); e.save(old); assert.equal(new Engine({ store: e.store, sources: [], ai, anki: e.anki }).books.get(id).chapters[0].key, about, 'books added before this get the page too')
})
test('the AI leaves out sections that aren’t worth notes, and the person can change that', async t => {
  const { e, ai, id, key, view } = await setup(t), left = () => e.view().books[0].chapters.filter(c => c.excluded !== undefined).map(c => [c.title, c.excluded]), decks = () => e.view().books[0].chapters.map(c => c.deck.split('::')[2])
  assert.deepEqual(left(), [['Copyright', true]], 'by its title, until the AI says'); e.removeBook(id); ai.exclude = [1, 5, 9]; await e.addBook('readest', 'abc'); await e.look(id)
  assert.deepEqual(left(), [['Copyright', true], ['Lenses', true]]); assert.match(ai.sortedOut, /1\. Copyright \(3 words\)\n2\. Tides/); assert.deepEqual(decks(), ['About the Book', 'Copyright', '01 Tides', '02 Harbors', '03 Lights', 'Lenses'])
  e.saveBook(id, { include: key('Lenses') }); e.saveBook(id, { exclude: key('Lights') }); assert.deepEqual(left(), [['Copyright', true], ['Lights', true], ['Lenses', false]]); await e.look(id); assert.equal(view('Lenses').excluded, false, 'the AI isn’t asked again')
})
test('a deleted draft is gone for good, and the AI is told not to write it again', async t => {
  const { e, ai, id, tides, view, asked, make } = await setup(t); ai.answers.push({ notes: [MOON, STAND] }); await e.create(id, tides, 2); const [moon, stand] = view().notes
  e.deleteDraft(id, tides, moon.id); assert.deepEqual(view().notes.map(n => n.id), [stand.id]); assert.equal(make().view().books[0].chapters[2].notes.length, 1); assert.throws(() => e.deleteDraft(id, tides, moon.id), /isn’t here/)
  ai.answers.push({ notes: [] }); await e.create(id, tides, 1); assert.match(asked(), /<turned_down>\n- Front: What pulls/)
  await e.import(id, tides); assert.throws(() => e.deleteDraft(id, tides, stand.id), /isn’t here/, 'one in Anki is safe')
})
test('feedback changes the drafts and is remembered for this book, every book, or not at all', async t => {
  const { e, ai, id, tides, key, view, asked, make } = await setup(t), fresh = note('Basic', { Front: 'How long is a stand?', Back: 'Minutes' }, 'It lasts minutes.')
  ai.answers.push({ notes: [MOON, STAND] }); await e.create(id, tides, 2)
  ai.answers.push({ rule: 'No cloze notes.', drop: [], notes: [{ ...fresh, replaces: 2 }] }); await e.feedback(id, tides, 'great, but no cloze', 'book')
  assert.match(asked(), /<reader_says>\ngreat, but no cloze/); assert.deepEqual(view().notes.map(n => n.type), ['Both', 'Basic']); assert.deepEqual(learned(e), [[], ['No cloze notes.']]); assert.deepEqual([e.view().settings.rules, e.view().books[0].rules], [[], []], 'the person’s own words stay as they are'); assert.deepEqual(view().learned, { rule: 'No cloze notes.', against: undefined })
  ai.answers.push({ rule: 'Keep it short.', drop: [1], notes: [] }); await e.feedback(id, tides, 'drop the first', 'all'); assert.deepEqual(view().notes.map(n => n.type), ['Basic']); assert.deepEqual(learned(e)[0], ['Keep it short.'])
  ai.answers.push({ rule: 'Never.', drop: [], notes: [] }); await e.feedback(id, tides, 'x', 'once'); assert.equal(learned(e)[1].length, 1); assert.equal(view().learned, undefined)
  ai.answers.push({ notes: [MOON] }); await e.create(id, key('Harbors'), 1); assert.match(asked(), /<learned_for_this_book>\n1\. No cloze notes\.\n<\/learned_for_this_book>\n\n<learned_for_every_book>\n2\. Keep it short\./); assert.match(asked(), /The reader said: drop the first\nYou learned: 2/)
  ai.answers.push(Object.assign(new Error('Your plan has reached its limit.'), { kind: 'plan' })); await e.feedback(id, tides, 'y', 'all'); assert.match(view().problem, /limit/); assert.equal(view().notes.length, 1)
  const again = make(); assert.deepEqual([...learned(again), again.view().books[0].chapters[2].notes.length], [['Keep it short.'], ['No cloze notes.'], 1], 'kept after a restart')
})
test('what’s said about one note changes it and teaches the AI, for every later chapter', async t => {
  const { e, a, ai, id, tides, key, view, asked, make } = await setup(t), list = note('Basic', { Front: 'What is slack water like?', Back: '- a stand<br>- short' }, 'It lasts minutes.', 2), short = [note('Basic', { Front: 'Slack water?', Back: 'A stand' }, 'It lasts minutes.'), note('Basic', { Front: 'How long is it?', Back: 'Minutes' }, 'It lasts minutes.')]
  ai.answers.push({ notes: [MOON, list] }); await e.create(id, tides, 2); const [moon, slack] = view().notes
  ai.answers.push({ rule: 'No lists.', updates: 0, notes: short }, { rule: 'No lists or long answers.', updates: 1, notes: [] })
  const one = e.correct(id, tides, slack.id, 'the back is a list', 'all'), two = e.correct(id, tides, moon.id, 'too long, drop it', 'all')
  assert.deepEqual(view().notes.map(n => [n.busy, n.said]), [[true, 'too long, drop it'], [true, 'the back is a list']]); assert.throws(() => e.edit(id, tides, moon.id, { Front: 'x' }), /still being changed/)
  await assert.rejects(e.import(id, tides), /still busy/); assert.equal(make().view().books[0].chapters[2].notes[0].said, 'too long, drop it', 'nothing typed is lost if the app quits')
  await Promise.all([one, two])
  assert.match(asked(), /<learned_for_every_book>\n1\. No lists\./, 'the second knows what the first taught'); assert.match(asked(), /<drafts>\n1\. \[Both\][^\n]*\n<\/drafts>/)
  assert.deepEqual(view().notes.map(n => [n.fields.Back, n.out, n.color, n.busy, n.said]), [['The moon', true, '', false, undefined], ['A stand', false, 'blue', false, undefined], ['Minutes', false, 'blue', false, undefined]]); assert.equal(view().notes[1].id, slack.id)
  assert.deepEqual(learned(e)[0], ['No lists or long answers.']); assert.equal(view().notes[0].learned.rule, 'No lists or long answers.'); assert.deepEqual(e.view().settings.learned[0].from.map(f => [f.said, f.before.type, f.after.length]), [['the back is a list', 'Basic', 2], ['too long, drop it', 'Both', 0]])
  const again = make(); await again.refresh(); ai.answers.push({ notes: [STAND] }); await again.create(id, key('Harbors'), 1)
  assert.match(asked(), /<readers_comments>\nDraft: \[Basic\] Front: What is slack water like\? \| Back: - a stand<br>- short\nThe reader said: the back is a list\nIt became: \[Basic\] Front: Slack water\? \| Back: A stand and \[Basic\]/); assert.match(asked(), /It became: nothing/)
})
test('what’s learned can be reworded, moved and forgotten, and what the person wrote wins over it', async t => {
  const { e, ai, id, tides, view, asked, told, make, home } = await setup(t); ai.answers.push({ notes: [MOON] }); await e.create(id, tides, 1); const at = view().notes[0].id, say = async (said, scope, answer) => { ai.answers.push({ updates: 0, conflict: '', notes: [MOON], ...answer }); await e.correct(id, tides, at, said, scope); return view().notes[0].learned }
  e.saveRules(id, ['Ask about ships.']); e.saveSettings({ rules: ['No dates.'] })
  assert.deepEqual(await say('add the year', 'book', { rule: 'Give the year.', conflict: 'No dates' }), { rule: 'Give the year.', against: 'No dates.' }); assert.deepEqual(await say('x', 'all', { rule: 'Plain words.', conflict: 'I made this up' }), { rule: 'Plain words.', against: undefined })
  const [one] = e.view().books[0].learned; assert.equal(one.against, 'No dates.'); e.saveSettings({ rules: ['No months.'] }); assert.equal(e.view().books[0].learned[0].against, undefined, 'they changed it'); assert.match(told(), /this_books_prompt[^]*readers_rules, which the reader wrote for every book\.\n4[^]*5\. The instructions above/)
  e.changeLearned(id, one.id, { rule: ' Give the  century. ' }); assert.deepEqual(learned(e)[1], ['Give the century.']); await say('and the era', 'book', { rule: 'Give the era.', updates: 1 }); assert.match(asked(), /1\. Give the century\. \(the reader’s own wording\)/); assert.deepEqual(learned(e)[1], ['Give the century.', 'Give the era.'], 'the AI doesn’t reword theirs')
  e.changeLearned(id, one.id, { to: '' }); assert.deepEqual(learned(e), [['Plain words.', 'Give the century.'], ['Give the era.']]); e.changeLearned('', one.id, { to: id }); assert.deepEqual(learned(e)[1], ['Give the era.', 'Give the century.']); e.changeLearned(id, one.id); assert.deepEqual(learned(make()), [['Plain words.'], ['Give the era.']]); assert.throws(() => e.changeLearned(id, one.id), /isn’t here/)
  await say('plain', 'book', { rule: 'Plain words.' }); assert.deepEqual(learned(e), [['Plain words.'], ['Give the era.']], 'known for every book already'); assert.equal((await say('great', 'book', { rule: '' })).rule, '')
  e.saveSettings({ prompts: { facts: 'Only ships.' } }); ai.answers.push({ notes: [] }); await e.create(id, tides, 1); assert.match(told(), /and then the instructions above, which the reader wrote too/); assert.doesNotMatch(told(), /5\. The instructions/)
  for (let i = 0; i < 32; i++) await say(`c${i}`, 'all', { rule: 'Plain words.' }); assert.deepEqual([e.view().settings.learned[0].from.length, e.view().settings.learned[0].from.at(-1).said], [30, 'c31'])
  // As they were kept before
  const f = path.join(home, 'settings.json'), s = JSON.parse(fs.readFileSync(f)), words = { type: 'Basic', fields: { Front: 'a' } }; delete s.learned; fs.writeFileSync(f, JSON.stringify({ ...s, rules: ['Mine.', 'From a comment.'], lessons: [{ rule: 'From a comment.', said: 'so', before: words, after: [words] }] }))
  const now = make(); assert.deepEqual([now.view().settings.rules, now.view().settings.learned.map(l => [l.rule, l.from[0].said])], [['Mine.'], [['From a comment.', 'so']]]); assert.deepEqual(learned(make())[0], ['From a comment.']); assert.equal(JSON.parse(fs.readFileSync(f)).lessons, undefined)
})
test('a comment on a note in Anki gives a new version, which goes to Anki only when it’s sent', async t => {
  const { e, a, ai, id, tides, view, asked, told, key, make } = await setup(t); ai.answers.push({ notes: [MOON] }); await e.create(id, tides, 1); await e.import(id, tides); const [n] = view().notes, inAnki = structuredClone(a.notes.get(n.anki)), now = () => view().notes[0]
  const say = async (said, scope, answer) => { ai.answers.push(answer instanceof Error ? answer : { rule: '', updates: 0, conflict: '', fields: [], notes: [], ...answer }); await e.correct(id, tides, n.id, said, scope) }, field = (name, value) => ({ name, value })
  await say('say why', 'book', Object.assign(new Error('Your plan has reached its limit.'), { kind: 'plan' })); assert.deepEqual([now().said, now().problem, now().busy], ['say why', 'Your plan has reached its limit.', false])
  await say('say why', 'book', { rule: 'Ask why.', fields: [field('Front', 'Why two bulges?'), field('Back', 'The moon'), field('Nope', 'x')] })
  assert.deepEqual([now().update, now().fields, now().said, now().problem], [{ fields: { Front: 'Why two bulges?' }, split: [], loses: [] }, n.fields, undefined, undefined], 'only what changes'); assert.deepEqual(a.notes.get(n.anki), inAnki); assert.deepEqual(learned(e)[1], ['Ask why.']); assert.match(told(), /already learning in Anki/)
  await say('shorter', 'once', { fields: [field('Front', 'Why bulges?')] }); assert.match(asked(), /<drafts>\n1\. \[Both\] Front: Why two bulges\?/, 'it goes on from the new version'); assert.equal(make().view().books[0].chapters[2].notes[0].update.fields.Front, 'Why bulges?', 'it lasts')
  await e.look(id); assert.ok(now().update); await e.update(id, tides, n.id); assert.deepEqual(a.notes.get(n.anki), { ...inAnki, fields: { Front: 'Why bulges?', Back: 'The moon' } }); assert.deepEqual([now().update, now().fields.Front, now().anki], [undefined, 'Why bulges?', n.anki]); await assert.rejects(e.update(id, tides, n.id), /no new version/)
  ai.answers.push({ notes: [STAND] }); await e.create(id, key('Harbors'), 1); assert.match(asked(), /It became: \[Both\] Front: Why two bulges\?/)
  // Pictures and sounds
  a.notes.get(n.anki).fields.Back = '<div>The moon <img src="m.png"></div>[sound:m.mp3]'; await e.look(id); await say('add when', 'once', { fields: [field('Back', 'The moon, daily [media 1][media 2]'), field('Front', 'Why bulges?')] }); assert.match(asked(), /Back: <div>The moon \[media 1\]<\/div>\[media 2\]/); assert.deepEqual(now().update.fields, { Back: 'The moon, daily <img src="m.png">[sound:m.mp3]' })
  // Split
  const all = () => view().notes.map(n => [n.fields.Front || n.fields.Text, !!n.anki]), split = () => now().update.split.map(n => n.type)
  await say('split it', 'once', { fields: [field('Back', 'The moon')], notes: [STAND] }); assert.deepEqual([view().notes.length, split()], [1, ['Cloze']], 'shown with it, and not a draft'); await say('no, three', 'once', { fields: [field('Back', 'Moon')], notes: [STAND, MOON] }); assert.match(asked(), /\n2\. \[Cloze\] Text: Slack/); assert.deepEqual(split(), ['Cloze', 'Both'], 'instead of the ones from before')
  e.discard(id, tides, n.id); assert.deepEqual([view().notes.length, now().update], [1, undefined]); assert.match(a.notes.get(n.anki).fields.Back, /img/)
  await say('split it', 'once', { notes: [STAND] }); await e.update(id, tides, n.id); await e.markAll(); assert.deepEqual(all(), [['Why bulges?', true], ['Slack water is a {{c1::stand}}.', true]]); assert.deepEqual([...a.notes.values()].at(-1).tags, ['anki-read'])
  await say('split it', 'once', { fields: [field('Back', 'Moon')], notes: [STAND] }); await assert.rejects(e.update(id, tides, n.id), /already has one/); assert.equal(a.notes.get(n.anki).fields.Back, 'Moon'); assert.match(view().notes[1].problem, /already has/); e.deleteDraft(id, tides, view().notes[1].id)
  // Cards that would have no question any more
  // Another type of note, which takes its place
  const old = now().anki; a.notes.get(old).tags.push('mine'); await say('make it basic', 'once', { type: 'Basic', fields: [field('Extra', 'Tides')] }); assert.deepEqual(now().update, { type: 'Basic', fields: { Front: 'Why bulges?', Back: 'Moon', Extra: 'Tides' }, split: [], loses: [] }, 'what it has stays'); assert.equal(now().type, 'Both')
  await say('no, back', 'once', { type: 'Both', fields: [] }); assert.equal(now().update, undefined); await say('basic', 'once', { type: 'Basic', fields: [] }); await e.update(id, tides, n.id)
  assert.equal(a.notes.has(old), false); assert.deepEqual([now().type, now().fields, now().update, a.notes.get(now().anki)], ['Basic', { Front: 'Why bulges?', Back: 'Moon' }, undefined, { type: 'Basic', deck: 'Readest::The Coast: A Primer::01 Tides', fields: { Front: 'Why bulges?', Back: 'Moon' }, tags: ['anki-read', 'mine'] }])
  await say('both again', 'once', { type: 'Both', fields: [] }); const same = now().anki; await e.update(id, tides, n.id, true); assert.deepEqual([now().anki, now().type, now().update, a.notes.get(same).type, a.notes.get(same).tags], [same, 'Both', undefined, 'Both', ['anki-read', 'mine']], 'the same note, with its history'); n.anki = same
  const cloze = view().notes[1]; ai.answers.push({ rule: '', updates: 0, conflict: '', fields: [field('Text', 'Slack {{c2::water}} is a stand.')], notes: [] }); await e.correct(id, tides, cloze.id, 'x', 'once'); assert.deepEqual(view().notes[1].update.loses, [0]); e.discard(id, tides, cloze.id)
  await say('x', 'once', { fields: [field('Back', '')] }); assert.deepEqual(now().update.loses, [1]); e.discard(id, tides, n.id)
  await say('hm', 'once', {}); assert.match(now().problem, /didn’t change anything/); assert.equal(now().said, 'hm'); await say('hm', 'once', { fields: [field('Front', ''), field('Back', '')] }); assert.match(now().problem, /didn’t fit/); e.correct(id, tides, n.id, ' ', 'book')
  await say('x', 'once', { fields: [field('Front', 'Mine?')] }); a.profile = 'Other'; await assert.rejects(e.update(id, tides, n.id), /another Anki profile/); a.profile = 'Me'; a.notes.delete(n.anki); await e.look(id)
  await say('x', 'book', { rule: 'Never.' }); assert.ok(learned(e)[1].includes('Never.'), 'one that’s been deleted still teaches')
})
test('what’s in Anki is colored in Readest', async t => {
  const { e, r, ai, id, tides, state, home } = await setup(t, { mark: true })
  ai.answers.push({ notes: [MOON, STAND, note('Basic', { Front: 'Bulges?', Back: 'Two' }, 'pulls the sea into two bulges, so most coasts')] }); await e.create(id, tides, 3)
  const before = fs.readFileSync(r.file, 'utf8'); await e.import(id, tides); const c = r.read(); assert.equal(e.view().books[0].waiting, 0)
  assert.deepEqual(c.booknotes.map(n => [n.id === 'y1' || n.id === 'b1' ? n.id : 'new', n.color, n.text]), [['y1', 'yellow', 'two high tides a day'], ['b1', 'violet', 'stand'], ['new', 'violet', 'The moon pulls the sea into two bulges, so most coasts']], 'one passage, though two notes overlap in it')
  assert.ok(c.booknotes[1].updatedAt > c.lastSyncedAtNotes, 'so Readest will sync it'); assert.equal(c.booknotes[0].updatedAt, 1); assert.deepEqual(c.viewSettings, { zoom: 2 })
  assert.equal(fs.readFileSync(path.join(home, 'backups/abc', fs.readdirSync(path.join(home, 'backups/abc'))[0]), 'utf8'), before)
  ai.answers.push({ notes: [] }); await e.create(id, tides, 1); assert.match(ai.asked.at(-1).messages[1].content, /\(already in Anki[^)]*\) stand/)
  const after = fs.readFileSync(r.file, 'utf8'); await e.markAll(); assert.equal(fs.readFileSync(r.file, 'utf8'), after)
})
test('colors last even if the book is open in Readest, and one the reader deletes stays deleted', async t => {
  const { e, r, ai, id, tides, state, home } = await setup(t, { mark: true }), colors = () => r.read().booknotes.filter(n => !n.deletedAt).map(n => n.color), waiting = () => e.view().books[0].waiting
  const write = (c, s) => { fs.writeFileSync(r.file, JSON.stringify(c)); fs.utimesSync(r.file, s, s) }
  ai.answers.push({ notes: [MOON, STAND] }); await e.create(id, tides, 2); state.running = true
  const open = r.read(); await e.import(id, tides); assert.deepEqual(colors(), ['yellow', 'violet', 'violet']); assert.equal(waiting(), 2)
  await e.markAll(); assert.equal(waiting(), 2, 'nobody has opened it yet')
  write(open, 1000); await e.markAll(); assert.deepEqual(colors(), ['yellow', 'violet', 'violet'], 'an open book wrote over it'); assert.equal(waiting(), 2)
  assert.equal(fs.readdirSync(path.join(home, 'backups/abc')).length, 1)
  const reopened = r.read(); Object.assign(reopened.booknotes[2], { deletedAt: Date.now(), updatedAt: Date.now() + 1 }); write(reopened, 2000)
  await e.markAll(); assert.equal(waiting(), 0); await e.markAll(); assert.deepEqual(colors(), ['yellow', 'violet'])
})
test('what’s highlighted on going back to a chapter becomes notes, and only that', async t => {
  const { e, r, ai, id, tides, key, state, view, asked } = await setup(t, { mark: true }), words = (await e.read(e.book(id))).chapter(tides), added = t => view(t).added
  const blue = (id, quote, color = 'blue') => ({ id, type: 'annotation', style: 'highlight', color, note: '', createdAt: 1, updatedAt: 1, cfi: words.cfi(words.find(quote)), text: quote }), change = f => { const c = r.read(); f(c.booknotes); fs.writeFileSync(r.file, JSON.stringify(c)) }
  assert.equal(added(), 0, 'a chapter without notes gets them all at once'); ai.answers.push({ notes: [STAND] }); await e.create(id, tides, 1); assert.equal(added(), 0)
  // The book is open, and hasn't shown the new color yet
  state.running = true; const open = r.read(); await e.import(id, tides); open.booknotes.push(blue('b2', 'It lasts minutes.'), blue('y2', 'The moon', 'yellow')); fs.writeFileSync(r.file, JSON.stringify(open)); fs.utimesSync(r.file, 1000, 1000)
  await e.markAll(); assert.equal(added(), 1); assert.equal(added('Harbors'), 0)
  const LASTS = note('Basic', { Front: 'How long does slack water last?', Back: 'Minutes' }, 'It lasts minutes.', 1); ai.answers.push({ notes: [LASTS] }); await e.createAdded(id)
  assert.match(asked(), /<highlights>[^]*1\. \(must become a note\) It lasts minutes\.\s*<\/highlights>/); assert.match(ai.asked.at(-1).messages[0].content, /one note, for the highlight listed/); assert.equal(added(), 0); assert.equal(view().notes.length, 2)
  // Turned down: it doesn't come back, unless it's highlighted again
  e.deleteDraft(id, tides, view().notes[1].id); await e.look(id); assert.equal(added(), 0)
  change(l => { l.find(n => n.id === 'b2').deletedAt = 5; l.push(blue('b3', 'It lasts minutes.')) }); await e.look(id); await e.markAll(); await e.look(id); assert.equal(added(), 1)
  // A finished passage that's given the color again asks for another note
  state.running = false; await e.markAgain(); assert.equal(e.view().books[0].waiting, 0); change(l => { l.find(n => n.id === 'b1').color = 'blue' }); await e.look(id); assert.equal(added(), 2)
  e.saveSettings({ color: { id: 'blue', meaning: 'interest' } }); assert.equal(added(), 0)
})
test('what the reader suggests becomes notes, and is kept if it doesn’t', async t => {
  const { e, ai, id, tides, view, asked, told } = await setup(t); ai.answers.push({ notes: [MOON] }); await e.create(id, tides, 1); e.deleteDraft(id, tides, view().notes[0].id); ai.answers.push({ notes: [STAND] }); await e.create(id, tides, 1)
  const LASTS = note('Basic', { Front: 'How long does slack water last?', Back: 'Minutes' }, 'It lasts minutes.'); ai.answers.push({ notes: [LASTS, { ...MOON, quote: '' }] })
  const made = await e.createSuggested(id, tides, ' how long slack water lasts\nthe moon \n'); assert.deepEqual(made, view().notes.slice(1).map(n => n.id)); assert.equal(made.length, 2); assert.deepEqual(view().notes.map(n => n.found), [true, true, false])
  assert.match(asked(), /<reader_says>\nhow long slack water lasts\nthe moon\n<\/reader_says>/); assert.match(asked(), /<already_have>\n- Text: Slack/); assert.match(told(), /one note for each idea/); assert.deepEqual(learned(e), [[], []])
  ai.answers.push({ notes: [] }); assert.equal(await e.createSuggested(id, tides, 'x'), null); assert.match(view().problem, /from your suggestions/)
  ai.answers.push(new Error('No connection')); assert.equal(await e.feedback(id, tides, 'x', 'once'), null); ai.answers.push({ rule: '', drop: [], notes: [] }); assert.equal(await e.feedback(id, tides, 'x', 'once'), true)
  e.saveBook(id, { focus: 'custom' }); assert.throws(() => e.createSuggested(id, tides, 'x'), /custom prompt/)
})
test('attached pictures and PDFs become notes, and a picture goes on the card only where it’s asked for', async t => {
  const { e, a, ai, id, tides, view, told, home, make, state } = await setup(t), user = () => ai.asked.at(-1).messages[1].content, kept = () => fs.readdirSync(path.join(home, 'attached')).length, file = (name, ...b) => ({ name, data: Buffer.from(b).toString('base64') })
  const map = file('map.jpg', 0xFF, 0xD8, 1), pdf = { name: 'paper.pdf', data: Buffer.from('%PDF-1').toString('base64') }
  assert.throws(() => e.attach(id, tides, [file('x.txt', 1, 2)]), /isn’t a picture/); assert.throws(() => e.attach(id, tides, Array(7).fill(map)), /up to 6/); assert.equal(kept(), 0)
  e.attach(id, tides, [map]); e.attach(id, tides, [pdf, map]); assert.deepEqual(view().attached.map(f => f.name), ['map.jpg', 'paper.pdf', 'map.jpg']); e.detach(id, tides, view().attached[2].file); assert.equal(kept(), 2); const [one, two] = view().attached
  assert.equal(make().view().books[0].chapters.find(c => c.key === tides).attached.length, 2, 'they last')
  ai.answers.push(new Error('No connection')); assert.equal(await e.createSuggested(id, tides, ''), null); assert.equal(view().attached.length, 2, 'and stay if it doesn’t work')
  ai.answers.push({ notes: [note('Basic', { Front: 'What does this map show? [picture 1]', Back: 'The coast' }, '', 0, { attachment: 1 }), note('Basic', { Front: 'Who measured it?', Back: '[picture 2]Fresnel' }, '', 0, { attachment: 2 }), { ...MOON, attachment: 0 }] })
  await e.createSuggested(id, tides, ''); assert.deepEqual(user().map(c => c.type), ['text', 'text', 'image_url', 'text', 'file']); assert.equal(user()[2].image_url.url, `data:image/jpeg;base64,${map.data}`); assert.equal(user()[4].file.file_data, `data:application/pdf;base64,${pdf.data}`); assert.match(told(), /number of the attachment/); assert.doesNotMatch(user()[0].text, /reader_says/)
  assert.deepEqual(view().notes.map(n => [Object.values(n.fields)[0], n.attached?.name]), [[`What does this map show? [picture:${one.file}]`, 'map.jpg'], ['Who measured it?', 'paper.pdf'], ['What pulls the sea into bulges?', undefined]]); assert.equal(view().notes[1].fields.Back, 'Fresnel', 'a PDF can’t be shown'); assert.deepEqual(view().attached, [])
  ai.answers.push({ rule: '', updates: 0, notes: [note('Basic', { Front: '[picture 1] Which coast?', Back: 'This one' }, '')] }); await e.correct(id, tides, view().notes[0].id, 'shorter', 'once')
  assert.match(user()[0].text, /What does this map show\? \[picture 1\]/); assert.equal(user().length, 3); assert.deepEqual([view().notes[0].fields.Front, view().notes[0].attached.file], [`[picture:${one.file}] Which coast?`, one.file])
  ai.answers.push({ notes: [] }); await e.create(id, tides, 1); assert.match(user(), /\[picture not attached\] Which coast/)
  state.running = true; await e.import(id, tides); assert.equal([...a.notes.values()].at(-3).fields.Front, `<img src="anki-read-picture-${one.file}"> Which coast?`); assert.equal(a.media[`anki-read-picture-${one.file}`], map.data)
  assert.equal(e.view().books[0].waiting, 1, 'only the note with a passage in the book'); assert.equal(kept(), 2); e.removeBook(id); assert.equal(kept(), 0); assert.ok(two)
})
test('only the part of a highlight that’s in Anki changes color', async t => {
  const { e, r, ai, id, tides, state, view } = await setup(t, { mark: true }), words = (await e.read(e.book(id))).chapter(tides), save = l => fs.writeFileSync(r.file, JSON.stringify({ booknotes: l }))
  const marked = (id, quote, more) => ({ id, type: 'annotation', style: 'underline', color: 'yellow', note: 'mine', createdAt: 1, updatedAt: 1, xpointer0: 'x', cfi: words.cfi(words.find(quote)), text: quote, ...more })
  const now = () => r.read().booknotes.map(n => [n.id === 'big' ? 'big' : 'new', n.color, n.text, n.style, n.note]), counts = () => Object.fromEntries(view().highlights.map(h => [h.color, h.count]))
  const A = 'The moon pulls the sea into two bulges, so most coasts have two high tides a day.', B = 'Fishermen call the slack water “stand”.', C = 'It lasts minutes.', big = marked('big', `${A} ${B} ${C}`)
  const middle = [['big', 'violet', B, 'underline', 'mine'], ['new', 'yellow', A, 'underline', ''], ['new', 'yellow', C, 'underline', '']]
  save([big]); state.running = true; ai.answers.push({ notes: [note('Basic', { Front: 'Slack water?', Back: 'Stand' }, 'call the slack water "stand"', 1)] }); await e.create(id, tides, 1); await e.import(id, tides)
  assert.deepEqual(now(), middle, 'its whole sentence, with the reader’s own comment'); assert.equal(r.read().booknotes[0].xpointer0, null); assert.deepEqual(counts(), { yellow: 1 }, 'as the open book still shows it')
  save([{ ...big, color: 'violet' }]); await e.markAgain(); assert.deepEqual(now(), middle, 'one that was colored whole is put right')
  save([big]); state.running = false; await e.markAgain(); assert.deepEqual(now(), middle, 'written over as the app closed'); assert.equal(e.view().books[0].waiting, 0); assert.deepEqual(counts(), { violet: 1, yellow: 2 })
  // A second note from what was left, which isn't linked to the first highlight any more
  ai.answers.push({ notes: [note('Basic', { Front: 'How long?', Back: 'Minutes' }, C, 3)] }); await e.create(id, tides, 1); await e.import(id, tides)
  assert.deepEqual(now().map(n => n.slice(1, 3)), [['violet', B], ['yellow', A], ['violet', C]])
  // Written over by another device: both notes count, though one was finished long ago
  save([big]); e.book(id).chapters.find(c => c.key === tides).notes.at(-1).marked = false; await e.markAll(); assert.deepEqual(now().map(n => n.slice(1, 3)), [['violet', `${B} ${C}`], ['yellow', A]])
})
test('notes edited in Anki show that way and ones deleted there are gone, and another profile’s are left alone', async t => {
  const { e, a, ai, id, tides, view, asked } = await setup(t); ai.answers.push({ notes: [MOON, STAND] }); await e.create(id, tides, 2); await e.import(id, tides)
  const [one, two] = view().notes.map(n => n.anki), gone = a.notes.get(two); a.notes.get(one).fields.Back = 'Edited'; a.notes.delete(two); a.profile = 'Someone else'; await e.look(id); assert.equal(view().notes[0].fields.Back, 'The moon')
  a.profile = 'Me'; await e.look(id); assert.equal(view().notes[0].fields.Back, 'Edited'); assert.equal(view().notes.length, 1)
  ai.answers.push({ notes: [] }); await e.create(id, tides, 1); assert.match(asked(), /<already_have>\n- Front: What pulls.*\n<\/already_have>\n\n<turned_down>\n- Text: Slack/, 'the AI doesn’t write a deleted one again')
  a.notes.set(two, gone); await e.look(id); assert.equal(view().notes.length, 2, 'one that’s put back in Anki is back here')
  // Deleting one here deletes it there.
  a.profile = 'Someone else'; await assert.rejects(e.deleteInAnki(id, tides, view().notes[1].id), /another Anki profile/); assert.ok(a.notes.has(two)); a.profile = 'Me'
  await e.deleteInAnki(id, tides, view().notes[1].id); assert.deepEqual([a.notes.has(one), a.notes.has(two), view().notes.map(n => n.anki)], [true, false, [one]]); await e.look(id); assert.equal(view().notes.length, 1)
  ai.answers.push({ notes: [] }); await e.create(id, tides, 1); assert.match(asked(), /<turned_down>\n- Text: Slack/)
  a.notes.set(two, gone); await e.look(id); assert.equal(view().notes.length, 2, 'and undoing it in Anki brings it back')
  a.close(); await assert.rejects(e.deleteInAnki(id, tides, view().notes[1].id), /can’t reach Anki/); assert.equal(view().notes.length, 2, 'it stays if Anki is closed')
})
test('a note that’s moved in Anki says where it is, and what’s made from it goes there too', async t => {
  const { e, a, ai, id, tides, view } = await setup(t); ai.answers.push({ notes: [MOON, STAND] }); await e.create(id, tides, 2); await e.import(id, tides)
  const [n] = view().notes, moved = () => view().notes.map(n => n.moved), at = anki => a.notes.get(anki).deck, TIDES = view().deck; await e.look(id); assert.deepEqual(moved(), [undefined, undefined])
  a.decks.set('Words', 7); a.notes.get(n.anki).deck = 'Words'; await e.look(id); assert.deepEqual(moved(), ['Words', undefined]); a.rename('Words', 'All::Words'); await e.look(id); assert.deepEqual(moved(), ['All::Words', undefined])
  // While it's in a filtered deck, it's taken to belong where it was.
  Object.assign(a.notes.get(n.anki), { deck: 'Cram', filtered: true }); await e.look(id); assert.deepEqual(moved(), ['All::Words', undefined]); Object.assign(a.notes.get(n.anki), { deck: 'All::Words', filtered: false })
  const ask = async () => { ai.answers.push({ rule: '', updates: 0, against: '', type: 'Basic', fields: [{ name: 'Front', value: 'Why bulges?' }, { name: 'Back', value: 'Moon' }], notes: [note('Basic', { Front: 'How many bulges?', Back: 'Two' }, 'two bulges')] }); await e.correct(id, tides, n.id, 'split it', 'once') }
  await ask(); await e.update(id, tides, n.id); assert.deepEqual(view().notes.map(n => [at(n.anki), n.moved]), [['All::Words', 'All::Words'], ['All::Words', 'All::Words'], [TIDES, undefined]])
  a.notes.get(view().notes[0].anki).deck = TIDES; await e.look(id); assert.deepEqual(moved(), [undefined, 'All::Words', undefined], 'one that’s moved back')
})
test('decks can be renamed and moved in Anki, and new notes follow them', async t => {
  const { e, a, ai, id, key, tides, view, make } = await setup(t), lights = key('Lights'), add = async (key, n) => { ai.answers.push({ notes: [n] }); await e.create(id, key, 1); await e.import(id, key) }, book = 'Readest::The Coast: A Primer'
  await add(tides, MOON); a.rename(book, 'Sea::Coast'); await e.look(id)
  assert.deepEqual([view().deck, view('Lights').deck, view().notes[0].moved], ['Sea::Coast::01 Tides', 'Sea::Coast::03 Lights', undefined]); assert.equal(make().view().books[0].chapters[2].deck, 'Sea::Coast::01 Tides', 'known while Anki is closed')
  a.rename('Sea::Coast::01 Tides', 'Tides'); await add(tides, STAND); await add(lights, note('Basic', { Front: 'Pharos?', Back: '280 BCE' }, 'Pharos was lit about 280 BCE.')); await e.look(id)
  assert.ok(![...a.decks.keys()].some(d => d.startsWith(book)), 'the old decks aren’t made again')
  assert.deepEqual([...view().notes, ...view('Lights').notes].map(n => [a.notes.get(n.anki).deck, n.moved]), [['Tides', undefined], ['Tides', undefined], ['Sea::Coast::03 Lights', undefined]])
  // Another pattern is for other books: one that has notes isn't split.
  e.saveSettings({ deck: '{book}::{chapter}' }); await e.look(id); assert.deepEqual(view().notes.map(n => n.moved), [undefined, undefined]); await add(tides, note('Basic', { Front: 'New?', Back: 'Yes' }, 'two bulges')); e.saveSettings({ deck: 'X::{chapter}' }); assert.deepEqual([a.notes.get(view().notes[2].anki).deck, view('Harbors').deck, make().view().books[0].chapters[3].deck, ...view().notes.map(n => n.moved)], ['Tides', 'Sea::Coast::02 Harbors', 'Sea::Coast::02 Harbors', undefined, undefined, undefined])
  // A deck that's deleted takes its notes with it, and the next ones get a new one.
  for (const n of view().notes) a.notes.delete(n.anki); a.decks.delete('Tides'); await e.look(id); assert.equal(view().notes.length, 0); await add(tides, MOON); assert.deepEqual([view().notes.length, view().notes[0].moved, a.decks.has('Sea::Coast::01 Tides')], [1, undefined, true])
})
test('notes from before decks were kept belong in their chapter’s deck, or where they are if that isn’t there', async t => {
  const { e, a, ai, id, tides, view, home, make } = await setup(t); ai.answers.push({ notes: [MOON, STAND] }); await e.create(id, tides, 2); await e.import(id, tides)
  const old = () => { const f = new Store(home), [b] = f.books(); for (const c of b.chapters) for (const n of c.notes) { delete n.home; delete n.decks } f.save(b); f.write('anki', { types: f.read('anki').types, decks: [] }); return make() }, moved = async e => { await e.refresh(); await e.look(id); return e.view().books[0].chapters[2].notes.map(n => n.moved) }
  a.decks.set('Words', 7); a.notes.get(view().notes[0].anki).deck = 'Words'; assert.deepEqual(await moved(old()), ['Words', undefined])
  a.rename('Readest', 'Books'); assert.deepEqual(await moved(old()), [undefined, undefined])
})
test('a note in Anki can be opened there', async t => {
  const { e, a, ai, id, tides, view } = await setup(t); ai.answers.push({ notes: [MOON] }); await e.create(id, tides, 1); const [n] = view().notes; await assert.rejects(e.showInAnki(id, tides, n.id), /isn’t in Anki/)
  await e.import(id, tides); await e.showInAnki(id, tides, n.id); assert.equal(a.browsed, `nid:${view().notes[0].anki}`); assert.equal(a.selected, 77, 'by its card'); a.selected = 0; a.showing = [view().notes[0].anki]; await e.showInAnki(id, tides, n.id); assert.equal(a.selected, 0, 'not again, which would close its editor'); a.profile = 'Someone else'; await assert.rejects(e.showInAnki(id, tides, n.id), /another Anki profile, “Me”/)
})
test('with Anki closed, notes can still be written but not sent', async t => {
  const { e, a, ai, id, tides, view } = await setup(t); a.close(); ai.answers.push({ notes: [MOON] }); await e.create(id, tides, 1); assert.equal(view().notes.length, 1); await e.import(id, tides); assert.match(view().problem, /can’t reach Anki/); assert.equal(view().notes[0].anki, undefined)
})
test('Anki can be open without a profile', async t => { const { e, a } = await setup(t); a.profile = null; await e.refresh(); assert.equal(e.view().anki.profile, '') })
test('decks can be named another way', async t => {
  const { e, view } = await setup(t); e.saveSettings({ deck: 'Books::{author} – {book}::{chapter}' }); assert.equal(view().deck, 'Books::A. Writer – The Coast: A Primer::Tides', 'a book without notes in Anki follows it'); assert.throws(() => e.saveSettings({ deck: 'Books::{book}' }), /\{chapter\}/)
})
test('cards are counted the way Anki makes them', () => {
  const type = (cards, cloze) => ({ cards: cards.map(front => ({ front, back: '' })), cloze })
  assert.equal(cardCount(type(['{{Front}}', '{{#Add}}{{Back}}{{/Add}}']), { Front: 'a', Back: 'b' }), 1); assert.equal(cardCount(type(['{{Front}}', '{{#Add}}{{Back}}{{/Add}}']), { Front: 'a', Back: 'b', Add: 'y' }), 2)
  assert.equal(cardCount(type(['{{Deck}} {{Front}}', '{{Back}}']), { Front: 'a' }), 1); assert.equal(cardCount(type(['{{cloze:Text}}'], true), { Text: '{{c1::a}} {{c2::b}} {{c1::c}}' }), 2)
})
test('formatting is kept, and anything that could run or load isn’t', () => {
  assert.equal(clean('<i>a</i><br>b\nc <img src=x onerror=y>d<script>e</script> 1 < 2'), '<i>a</i><br>b<br>c de 1 < 2'); assert.equal(clean('a<b then <img src=x'), 'a&lt;b then &lt;img src=x')
})
test('a note in the book that starts with ar: is an instruction, followed once', async t => {
  const { e, r, ai, id, tides, view, asked, told } = await setup(t, { mark: false }), added = () => view().added, line = n => asked().match(new RegExp(`^${n}\\. \\(.*`, 'm'))[0]
  const say = async (h, note, more) => { const c = r.read(); Object.assign(c.booknotes.find(n => n.id === h), { note, ...more }); fs.writeFileSync(r.file, JSON.stringify(c)); await e.look(id) }
  const TWO = note('Basic', { Front: 'How many high tides a day?', Back: 'Two' }, 'two high tides a day', 1), write = async (...notes) => { ai.answers.push({ notes }); await e.createAdded(id) }
  // A chapter without notes gets them all at once, whatever the color
  await say('y1', ' AR: ask for the number', { color: 'green' }); await say('b1', 'odd word'); e.saveSettings({ color: { id: 'green', meaning: 'ignore' } }); assert.equal(added(), 0)
  ai.answers.push({ notes: [STAND] }); await e.create(id, tides, 1); assert.equal(line(1), '1. (must become a note) two high tides a day [reader’s instruction: ask for the number]'); assert.match(line(2), /\[reader’s note: odd word\]/); assert.match(told(), /1\. reader_says.*instruction on a highlight/)
  assert.equal(added(), 1, 'the AI passed it over'); await write(TWO); assert.equal(added(), 0); assert.equal(r.read().booknotes[0].note, ' AR: ask for the number', 'the book keeps it')
  e.deleteDraft(id, tides, view().notes[1].id); await e.look(id); assert.equal(added(), 0, 'it’s followed only once')
  // It isn't sent again, and a new one asks for another note, also from a passage that's already in Anki
  await say('b1', 'ar:'); assert.equal(added(), 1); await write({ ...STAND, highlight: 1 }); assert.equal(line(1), '1. (must become a note) stand'); assert.equal(added(), 0); await say('y1', 'ar: ask why', { color: 'violet' }); e.saveSettings({ mark: true }); assert.equal(added(), 1); await write(TWO); assert.match(asked(), /instruction: ask why\]/); assert.equal(added(), 0)
  ai.answers.push({ notes: [MOON] }); await e.create(id, tides, 1); assert.doesNotMatch(asked(), /ask why|ar:/)
  // Another start, or none
  await say('y1', 'ar: and when'); assert.equal(added(), 1); e.saveSettings({ ask: ' Card ' }); assert.equal(added(), 0); await say('y1', 'cards are fun'); assert.equal(added(), 0); await say('y1', 'card why'); assert.equal(added(), 1); e.saveSettings({ ask: '' }); assert.equal(added(), 0)
})
const idea = (idea, highlight = 0, paragraphs = [2]) => ({ idea, highlight, paragraphs }), rate = (levels, ...whys) => ({ across: [], ideas: levels.map((level, i) => ({ number: i + 1, level })), chapters: whys.map((why, i) => ({ number: i + 1, why })) })
async function planned(t) {
  const s = await setup(t), { e, id, ai } = s, plan = () => e.view().books[0].plan, rows = () => plan().chapters.map(c => [c.on, c.count]), settle = ai.ask
  // Chapters are read at the same time, so each gets the answer for its own name.
  s.by = { Tides: [idea('The moon makes tides'), idea('Slack water is a stand', 1), idea('Most coasts have two tides')], Harbors: [idea('A mole shelters a harbor')], Lights: [idea('Pharos was lit in 280 BCE'), idea('The moon makes the tides')] }
  ai.ask = function (q) { if (q.name === 'ideas') { const c = q.messages[1].content.match(/Chapter: (.*)/)[1]; this.answers.unshift(s.by[c] instanceof Error ? s.by[c] : { ideas: s.by[c] }) } return settle.call(this, q) }
  e.openPage = null; await e.look(id)
  return { ...s, plan, rows, go: () => e.plan(id) }
}
test('a whole book is planned first, and another coverage doesn’t ask the AI again', async t => {
  const { e, ai, id, go, plan, rows, view, by, asked, told, make } = await planned(t); e.saveRules(id, ['Only the sea.']); by.Tides[1].highlight = 2
  assert.deepEqual([plan().unread, plan().chapters.length, rows()[0]], [3, 3, [true, 0]], 'the copyright page isn’t in it, and a short section is part of its chapter')
  ai.answers.push(rate([1, 5, 3, 2, 5, 0], 'The main idea', 'One term', 'A detail')); await go()
  assert.equal(ai.asked.length, 4); assert.match(told(), /"always"/); assert.match(asked(), /Only the sea\./); assert.match(asked(), /Chapter 1: Tides \(\d+ words\)\n1\. The moon makes tides\n2\. \(always\) Slack/)
  assert.deepEqual(plan().chapters.map(c => [c.count, c.why, c.ideas.length]), [[3, 'The main idea', 3], [1, 'One term', 1], [0, 'A detail', 1]]); assert.deepEqual([plan().unread, plan().unrated, plan().doing, plan().old], [0, false, '', false])
  const counts = amount => { e.saveBook(id, { amount }); return rows().map(r => r[1]) }
  assert.deepEqual(['gist', 'light', 'standard', 'extensive'].map(counts), [[2, 0, 0], [2, 1, 0], [3, 1, 0], [3, 1, 1]], 'a highlight that must become a note is always in'); assert.equal(ai.asked.length, 4); assert.equal(view().suggested, 3)
  assert.deepEqual(make().view().books[0].plan.chapters.map(c => c.count), [3, 1, 1], 'it lasts'); e.saveRules(id, ['Only ships.']); assert.equal(plan().old, true)
})
test('chapters can be left out of the plan or given another number', async t => {
  const { e, ai, id, key, tides, go, plan, rows } = await planned(t); e.pick(id, null, false); assert.equal(plan().unread, 0); e.pick(id, null, true); e.pick(id, key('Harbors'), false); assert.equal(plan().unread, 2)
  ai.answers.push(rate([1, 2, 3, 5, 0], 'a', 'b')); await go(); assert.deepEqual(rows(), [[true, 3], [false, 0], [false, 0]]); assert.equal(plan().chapters[1].read, false)
  e.pick(id, key('Lights'), true); e.pick(id, tides, 2); assert.deepEqual(rows(), [[true, 2], [false, 0], [true, 1]]); assert.deepEqual(plan().chapters[0].ideas.map(i => i.chosen), [true, true, false])
  e.pick(id, tides, false); e.saveBook(id, { amount: 'extensive' }); assert.deepEqual(rows(), [[false, 0], [false, 0], [true, 1]], 'one left out stays out')
})
test('notes are written from the plan, and a wider coverage brings only what’s new', async t => {
  const { e, a, ai, id, key, tides, go, plan, rows, view, told } = await planned(t); e.pick(id, 'about', false); ai.answers.push(rate([1, 2, 5, 5, 5, 0], 'a', 'b', 'c')); await go(); assert.deepEqual(rows().map(r => r[1]), [2, 0, 0])
  ai.answers.push({ notes: [MOON, STAND] }); await e.createPlanned(id); assert.match(told(), /- The moon makes tides\n- Slack water is a stand\n*$/); assert.match(told(), /Write nothing else, even if/); assert.equal(view().notes.length, 2)
  assert.deepEqual(rows().map(r => r[1]), [0, 0, 0]); assert.deepEqual(plan().chapters[0].ideas.map(i => i.idea), ['Most coasts have two tides']); e.saveBook(id, { amount: 'extensive' }); assert.deepEqual(rows().map(r => r[1]), [1, 1, 1])
  e.pick(id, key('Harbors'), false); e.pick(id, key('Lights'), false); ai.answers.push({ notes: [note('Basic', { Front: 'How many tides?', Back: 'Two' }, 'x')] }); await e.createPlanned(id); assert.equal(view().notes.length, 3)
  const before = a.notes.size; await e.importBook(id); assert.equal(a.notes.size, before + 3); assert.equal(plan().doing, '')
  a.close(); await assert.rejects(e.importBook(id), /can’t reach Anki/)
})
test('planning goes on from where it stopped', async t => {
  const { e, ai, id, go, plan, by, view } = await planned(t), lights = by.Lights; by.Lights = Object.assign(new Error('You’ve used up your plan.'), { kind: 'plan' }); await assert.rejects(go(), /used up your plan/)
  assert.deepEqual([plan().unread, plan().unrated, plan().doing], [1, true, '']); assert.equal(view('Lights').problem, '', 'it isn’t about that chapter'); assert.ok(plan().chapters.every(c => !c.count))
  by.Lights = lights; ai.answers.push(Object.assign(new Error('Cut short'), { kind: 'length' })); await assert.rejects(go(), /Cut short/); assert.deepEqual([plan().unread, plan().unrated], [0, true])
  const so = ai.asked.length; ai.answers.push(rate([1, 1, 1, 1, 1, 1], 'a', 'b', 'c')); await go(); assert.equal(ai.asked.length, so + 1, 'no chapter is read twice'); assert.deepEqual([plan().unrated, plan().chapters.map(c => c.count)], [false, [3, 1, 2]])
  by.Tides = Object.assign(new Error('Odd answer'), { kind: 'parse' }); e.saveRules(id, ['x']); ai.answers.push(rate([1, 1, 1], 'b', 'c')); await e.plan(id, true); assert.deepEqual([plan().unread, view().problem], [1, 'Odd answer'], 'the others are planned')
  const wait = go(); e.stop(id); assert.equal(plan().stopping, true); await assert.rejects(go(), /still busy/); await wait; assert.equal(plan().doing, '')
})
test('a chapter with long sections is planned by its sections', () => {
  const c = (title, depth, words) => ({ title, depth, words }), of = (l, skip = () => false) => parts(l, skip).map(c => c.title)
  const book = [c('Part 1', 0, 9000), c('One', 1, 4000), c('a', 2, 300), c('b', 2, 400), c('Two', 1, 5000), c('Notes', 0, 50), c('End', 0, 2000)]
  assert.deepEqual(of(book), ['One', 'Two', 'Notes', 'End']); assert.deepEqual(of(book, c => c.title === 'Notes'), ['One', 'Two', 'End'])
})
test('a coverage chosen before there were five is kept', async t => {
  const { e, id, make } = await setup(t); e.settings.amount = 'few'; e.store.write('settings', e.settings); e.book(id).amount = 'many'; e.store.save(e.book(id))
  const now = make().view(); assert.deepEqual([now.settings.amount, now.books[0].amount], ['light', 'extensive'])
})
test('notes about the book itself are in the plan for it, without being planned', async t => {
  const { e, a, ai, id, go, plan, view } = await planned(t), on = () => plan().about.map(p => [p.part, p.on]); assert.deepEqual(on(), [['authors', true], ['date', true]], 'there’s no picture of its cover')
  e.pick(id, null, false); assert.deepEqual(on().map(p => p[1]), [false, false]); e.pick(id, 'about', true, 'date'); assert.deepEqual(on(), [['authors', false], ['date', true]]); assert.equal(plan().unread, 0)
  ai.answers.push({ notes: [note('Basic', { Front: 'When was The Coast published?', Back: '1999' }, '', 0, { part: 'date', truth: 'unsure' })] }); await e.createPlanned(id)
  assert.equal(ai.asked.length, 1); assert.deepEqual(on(), [['authors', false]]); const [n] = view('About the Book').notes; assert.equal(n.part, 'date'); e.deleteDraft(id, 'about', n.id); assert.deepEqual(on(), [['authors', false], ['date', false]], 'one that’s deleted isn’t planned again')
})
test('a copyright page is left out even if the AI keeps it', async t => {
  const { e, ai, id, view } = await setup(t); e.removeBook(id); ai.exclude = []; await e.addBook('readest', 'abc'); await e.look(id); assert.equal(view('Copyright').excluded, true); assert.deepEqual([view('Copyright').number, view().number], [0, 1]); assert.ok(!e.view().books[0].plan.chapters.some(c => c.key === view('Copyright').key))
  e.saveBook(id, { include: view('Copyright').key }); assert.equal(view('Copyright').excluded, false, 'unless they put it back')
})
test('a preface the table of contents leaves out turns up in a book that was added before', async t => {
  const { e, r, id, view } = await setup(t); fs.writeFileSync(path.join(r.home, 'Readest/Books/abc/Coast.epub'), pretend.epub(true)); e.open.clear(); await e.look(id); await e.look(id)
  assert.deepEqual(e.view().books[0].chapters.map(c => [c.title, c.number]), [['About the Book', 0], ['Copyright', 0], ['Preface', 1], ['Tides', 2], ['Harbors', 3], ['Lights', 4], ['Lenses', 5]]); assert.equal(view('Copyright').words, 3)
})
test('notes from the plan are written from only the paragraphs they need', async t => {
  const { e, ai, id, key, tides, go, view, asked, told, r } = await planned(t); e.pick(id, null, false); e.pick(id, tides, true); ai.answers.push(rate([1, 1, 1], 'a')); await go()
  assert.match(ai.asked.find(q => q.name === 'ideas').messages[1].content, /\[1\] Tides\n\[2\] The moon/); ai.answers.push({ notes: [MOON] }); await e.create(id, tides); assert.match(asked(), /<chapter>\nTides\nThe moon[^<]*minutes\.\n<\/chapter>/, 'all of it if that’s most of it')
  const long = Array.from({ length: 40 }, (_, i) => `Paragraph ${i + 1} says something.`).join('\n'); assert.equal(excerpt(long, [20, 21]), '[…]\nParagraph 19 says something.\nParagraph 20 says something.\nParagraph 21 says something.\nParagraph 22 says something.\n[…]'); assert.equal(excerpt(long, [99]), long); assert.equal(excerpt(long, [1]).split('\n')[0], 'Paragraph 1 says something.')
  assert.equal(paragraph(long, long.indexOf('Paragraph 7 ')), 7)
  const c = e.book(id).chapters.find(c => c.key === key('Lights')); c.plan = { why: '', ideas: [{ idea: 'x', level: 1, at: [1] }] }; const words = (await e.read(e.book(id))).chapter(c.key); words.text = long; ai.answers.push({ notes: [STAND] }); await e.create(id, c.key); assert.match(asked(), /Paragraph 2 says something\.\n\[…\]\n<\/chapter>/); assert.match(told(), /only the parts of the chapter/)
  c.plan.ideas.push({ idea: 'y', level: 1, at: [1] }); ai.answers.push({ notes: [MOON] }); await e.create(id, c.key, 2); assert.match(asked(), /Paragraph 40/, 'all of it when they ask for more than the plan has')
})
test('ideas about the whole book get notes of their own, from passages in several chapters', async t => {
  const { e, r, ai, id, go, plan, view, asked, told } = await planned(t); e.pick(id, 'about', false); ai.answers.push({ ...rate([5, 5, 5, 5, 5, 5], 'a', 'b', 'c'), across: [{ idea: 'The coast is ruled by the moon', from: [1, 4, 99] }, { idea: 'Only one chapter', from: [1, 2] }] }); await go(); e.saveBook(id, { amount: 'gist' })
  assert.deepEqual([plan().across.count, plan().across.ideas.map(i => i.idea)], [1, ['The coast is ruled by the moon']], 'one from a single chapter isn’t about the whole book'); assert.ok(plan().chapters.every(c => !c.count))
  e.pick(id, 'about', false, 'across'); assert.equal(plan().across.on, false); e.pick(id, 'about', true); assert.equal(plan().across.on, false, 'they’re ticked by themselves'); e.pick(id, 'about', false); e.pick(id, null, true); assert.equal(plan().across.on, true); e.saveBook(id, { amount: 'gist' }); for (const c of plan().chapters) e.pick(id, c.key, false); e.pick(id, 'about', false)
  ai.answers.push({ notes: [note('Basic', { Front: 'What rules the coast?', Back: 'The moon' }, 'The moon pulls the sea into two bulges')] }); await e.createPlanned(id); assert.match(asked(), /From “Tides”:\n[^]*From “Harbors”:/); assert.match(told(), /ties the book together/); assert.doesNotMatch(told(), /COVER|\[cover\]/)
  const [n] = view('About the Book').notes; assert.equal(n.found, true); assert.deepEqual(plan().across.ideas, [])
  ai.answers.push({ rule: '', updates: 0, conflict: '', notes: [note('Basic', { Front: 'What rules every coast?', Back: 'The moon' }, 'The moon pulls the sea into two bulges')] }); await e.correct(id, 'about', n.id, 'shorter', 'once'); assert.match(asked(), /From “Tides”/); assert.equal(view('About the Book').notes[0].found, true)
  await e.importBook(id); assert.ok(r.read().booknotes.some(b => b.color === 'violet' && /moon pulls/.test(b.text)), 'its passage is colored in its own chapter')
})
