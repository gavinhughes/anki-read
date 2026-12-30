import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { Anki, cardCount } from '../engine/anki.mjs'
import { level, suggest, weigh } from '../engine/amount.mjs'
import { clean } from '../engine/cards.mjs'
import { Engine } from '../engine/engine.mjs'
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
const MOON = note('Both', { Front: 'What pulls the sea into bulges?', Back: 'The moon' }, 'The moon pulls the sea into two bulges')
const STAND = note('Cloze', { Text: 'Slack water is a {{c1::stand}}.' }, 'Fishermen call the slack water "stand".', 2)

test('the library offers only books that can be used and aren’t added', async t => {
  const { e, a, id } = await setup(t)
  assert.deepEqual((await e.library()).map(b => [b.title, b.problem]), [['Charts', 'PDF files aren’t supported yet']])
  assert.ok(a.decks.has('Readest::The Coast: A Primer'))
  assert.deepEqual(e.view().books[0].chapters.map(c => c.deck).slice(1, 3), ['Readest::The Coast: A Primer::Copyright', 'Readest::The Coast: A Primer::01 Tides'])
  e.removeBook(id); assert.equal(e.view().books.length, 0); assert.equal((await e.library()).length, 2)
})
test('the AI gets the chapter, the highlights with their meaning, the person’s own card types and notes', async t => {
  const { e, ai, id, tides, view, asked, told } = await setup(t)
  e.saveSettings({ color: { id: 'blue', meaning: 'must' }, rules: ['No dates.'] }); ai.answers.push({ notes: [MOON, STAND] })
  await e.create(id, tides, 2)
  assert.match(asked(), /<chapter>\nTides\nThe moon/); assert.doesNotMatch(asked(), /A mole is/)
  assert.match(asked(), /1\. \(of interest[^)]*\) two high tides a day\n2\. \(must become a note\) stand/)
  assert.match(asked(), /1\. No dates\./); assert.match(asked(), /\[Both\] Front: old Front/)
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
  e.saveRules(id, text); assert.deepEqual(lines(), ['Ships', '', '- Only ask about ships.'], 'as it was typed'); ai.answers.push({ notes: [] }); await e.create(id, tides, 1); assert.ok(told().includes(PROMPTS.facts)); assert.match(asked(), /<readers_rules>\n1\. Ships\n2\. - Only ask about ships\.\n<\/readers_rules>/)
  e.saveBook(id, { focus: 'custom' }); await e.look(id); assert.equal(e.view().books[0].focus, 'custom'); ai.answers.push({ notes: [MOON] }); await e.create(id, tides)
  for (const p of Object.values(PROMPTS)) assert.ok(!told().includes(p)); assert.doesNotMatch(told(), /undefined|"truth" is/); assert.match(asked(), /Only ask about ships/)
  ai.answers.push({ rule: 'No dates.', updates: 0, notes: [MOON] }); await e.correct(id, tides, view().notes[0].id, 'x', 'book'); assert.deepEqual(lines(), ['Ships', '', '- Only ask about ships.', 'No dates.'], 'what it learns is added')
  e.saveRules(id, [' ']); assert.deepEqual(lines(), []); assert.throws(() => e.create(id, tides), /custom prompt/)
})
test('how many notes to suggest goes by the length and density of the chapter, the kind of book, and what the person prefers', async t => {
  const plain = weigh('they went on and on and it was so '.repeat(1000)), dense = weigh('In 1066 Harold met William near Hastings, whose commanders expected reinforcements. '.repeat(700)); assert.deepEqual([plain.words, level(plain.density)], [9000, 'low'])
  assert.deepEqual(weigh('We met Ann. Then Ann left for Rome in 1998.'), { words: 10, density: 300 }, 'Ann, Rome and 1998, but not We or Then'); assert.deepEqual(weigh(''), { words: 0, density: 0 }); assert.ok(weigh('月亮把海水拉成两个隆起。').words > 4, 'without spaces too')
  assert.ok(dense.density > 0); const at = (words, density, story = false, amount = 'standard') => suggest({ words, density }, story, amount)
  assert.deepEqual([at(600, 100), at(8000, 100), at(8000, 150), at(8000, 200), at(16000, 150)], [2, 11, 15, 20, 24]); assert.deepEqual([at(8000, 150, false, 'few'), at(8000, 150, false, 'many'), at(8000, 150, true), at(50, 100, true, 'few'), at(90000, 250)], [8, 30, 4, 1, 50])
  const { e, ai, id, tides, view, told, make } = await setup(t), c = e.book(id).chapters.find(c => c.key === tides), book = () => e.view().books[0]; assert.equal(view().density, 'low')
  c.words = 8000; c.density = 150; assert.deepEqual([view().suggested, view().density, book().amount], [15, 'medium', 'standard']); ai.answers.push({ notes: [] }); const wrote = e.create(id, tides); assert.equal(view().busy, 'Writing 15 notes…'); await wrote; assert.match(told(), /Write 15 notes: /)
  e.saveSettings({ amount: 'many' }); assert.equal(view().suggested, 30); e.saveBook(id, { amount: 'few' }); assert.deepEqual([view().suggested, book().amount, e.view().settings.amount], [8, 'few', 'many']); assert.throws(() => e.saveBook(id, { amount: 'x' }), /Unknown/); assert.throws(() => e.saveSettings({ amount: 'x' }), /Unknown/)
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
  assert.match(asked(), /<reader_says>\ngreat, but no cloze/); assert.deepEqual(view().notes.map(n => n.type), ['Both', 'Basic']); assert.deepEqual(e.view().books[0].rules, ['No cloze notes.']); assert.deepEqual(e.view().settings.rules, [])
  ai.answers.push({ rule: 'Keep it short.', drop: [1], notes: [] }); await e.feedback(id, tides, 'drop the first', 'all'); assert.deepEqual(view().notes.map(n => n.type), ['Basic']); assert.deepEqual(e.view().settings.rules, ['Keep it short.'])
  ai.answers.push({ rule: 'Never.', drop: [], notes: [] }); await e.feedback(id, tides, 'x', 'once'); assert.equal(e.view().books[0].rules.length, 1)
  ai.answers.push({ notes: [MOON] }); await e.create(id, key('Harbors'), 1); assert.match(asked(), /<readers_rules>\n1\. Keep it short\.\n2\. No cloze notes\./)
  ai.answers.push(Object.assign(new Error('Your plan has reached its limit.'), { kind: 'plan' })); await e.feedback(id, tides, 'y', 'all'); assert.match(view().problem, /limit/); assert.equal(view().notes.length, 1)
  const again = make(); assert.deepEqual([again.view().books[0].rules, again.view().settings.rules, again.view().books[0].chapters[2].notes.length], [['No cloze notes.'], ['Keep it short.'], 1], 'kept after a restart')
})
test('what’s said about one note changes it and teaches the AI, for every later chapter', async t => {
  const { e, a, ai, id, tides, key, view, asked, make } = await setup(t), list = note('Basic', { Front: 'What is slack water like?', Back: '- a stand<br>- short' }, 'It lasts minutes.', 2), short = [note('Basic', { Front: 'Slack water?', Back: 'A stand' }, 'It lasts minutes.'), note('Basic', { Front: 'How long is it?', Back: 'Minutes' }, 'It lasts minutes.')]
  ai.answers.push({ notes: [MOON, list] }); await e.create(id, tides, 2); const [moon, slack] = view().notes
  ai.answers.push({ rule: 'No lists.', updates: 0, notes: short }, { rule: 'No lists or long answers.', updates: 1, notes: [] })
  const one = e.correct(id, tides, slack.id, 'the back is a list', 'all'), two = e.correct(id, tides, moon.id, 'too long, drop it', 'all')
  assert.deepEqual(view().notes.map(n => [n.busy, n.said]), [[true, 'too long, drop it'], [true, 'the back is a list']]); assert.throws(() => e.edit(id, tides, moon.id, { Front: 'x' }), /still being changed/)
  await assert.rejects(e.import(id, tides), /still busy/); assert.equal(make().view().books[0].chapters[2].notes[0].said, 'too long, drop it', 'nothing typed is lost if the app quits')
  await Promise.all([one, two])
  assert.match(asked(), /<readers_rules>\n1\. No lists\./, 'the second knows what the first taught'); assert.match(asked(), /<drafts>\n1\. \[Both\][^\n]*\n<\/drafts>/)
  assert.deepEqual(view().notes.map(n => [n.fields.Back, n.out, n.color, n.busy, n.said]), [['The moon', true, '', false, undefined], ['A stand', false, 'blue', false, undefined], ['Minutes', false, 'blue', false, undefined]]); assert.equal(view().notes[1].id, slack.id)
  assert.deepEqual(e.view().settings.rules, ['No lists or long answers.']); assert.equal(view().notes[0].learned, 'No lists or long answers.')
  const again = make(); await again.refresh(); ai.answers.push({ notes: [STAND] }); await again.create(id, key('Harbors'), 1)
  assert.match(asked(), /<readers_corrections>\nDraft: \[Basic\] Front: What is slack water like\? \| Back: - a stand<br>- short\nThe reader said: the back is a list\nIt became: \[Basic\] Front: Slack water\? \| Back: A stand and \[Basic\]/); assert.match(asked(), /It became: nothing/)
  again.saveSettings({ rules: ['Never lists.'] }); ai.answers.push({ notes: [] }); await again.create(id, tides, 1); assert.match(asked(), /the back is a list/, 'reworded')
  again.saveSettings({ rules: [] }); ai.answers.push({ notes: [] }); await again.create(id, tides, 1); assert.doesNotMatch(asked(), /readers_corrections/, 'removing a rule forgets where it came from')
})
test('a note in Anki is learned from but not changed, and words that didn’t get through are kept', async t => {
  const { e, a, ai, id, tides, view, asked, key } = await setup(t); ai.answers.push({ notes: [MOON] }); await e.create(id, tides, 1); await e.import(id, tides); const [n] = view().notes, inAnki = structuredClone(a.notes.get(n.anki))
  ai.answers.push(Object.assign(new Error('Your plan has reached its limit.'), { kind: 'plan' })); await e.correct(id, tides, n.id, 'say why', 'book'); assert.deepEqual([view().notes[0].said, view().notes[0].problem, view().notes[0].busy], ['say why', 'Your plan has reached its limit.', false])
  ai.answers.push({ rule: 'Ask why.', updates: 0, notes: [note('Basic', { Front: 'Why two bulges?', Back: 'The moon' }, 'x')] }); await e.correct(id, tides, n.id, 'say why', 'book')
  assert.deepEqual(view().notes.map(n => [n.fields.Front, n.problem, n.said]), [[MOON.fields[0].value, undefined, undefined]]); assert.deepEqual(a.notes.get(n.anki), inAnki); assert.deepEqual(e.view().books[0].rules, ['Ask why.'])
  ai.answers.push({ notes: [STAND] }); await e.create(id, key('Harbors'), 1); assert.match(asked(), /It became: \[Basic\] Front: Why two bulges\?/)
  e.correct(id, tides, n.id, ' ', 'book'); ai.answers.push({ rule: 'Never.', updates: 0, notes: [] }); await e.correct(id, tides, n.id, 'x', 'once'); assert.deepEqual(e.view().books[0].rules, ['Ask why.']); assert.equal(view().notes[0].learned, undefined)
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
test('notes edited or deleted in Anki show that way, and another profile’s are left alone', async t => {
  const { e, a, ai, id, tides, view } = await setup(t); ai.answers.push({ notes: [MOON, STAND] }); await e.create(id, tides, 2); await e.import(id, tides)
  const [one, two] = view().notes.map(n => n.anki); a.notes.get(one).fields.Back = 'Edited'; a.notes.delete(two); a.profile = 'Someone else'; await e.look(id); assert.equal(view().notes[0].fields.Back, 'The moon')
  a.profile = 'Me'; await e.look(id); assert.equal(view().notes[0].fields.Back, 'Edited'); assert.deepEqual(view().notes.map(n => !!n.gone), [false, true])
})
test('a note in Anki can be opened there', async t => {
  const { e, a, ai, id, tides, view } = await setup(t); ai.answers.push({ notes: [MOON] }); await e.create(id, tides, 1); const [n] = view().notes; await assert.rejects(e.showInAnki(id, tides, n.id), /isn’t in Anki/)
  await e.import(id, tides); await e.showInAnki(id, tides, n.id); assert.equal(a.browsed, `nid:${view().notes[0].anki}`); assert.equal(a.selected, 77, 'by its card'); a.profile = 'Someone else'; await assert.rejects(e.showInAnki(id, tides, n.id), /another Anki profile, “Me”/)
})
test('with Anki closed, notes can still be written but not sent', async t => {
  const { e, a, ai, id, tides, view } = await setup(t); a.close(); ai.answers.push({ notes: [MOON] }); await e.create(id, tides, 1); assert.equal(view().notes.length, 1); await e.import(id, tides); assert.match(view().problem, /can’t reach Anki/); assert.equal(view().notes[0].anki, undefined)
})
test('decks can be named another way', async t => {
  const { e, view } = await setup(t); e.saveSettings({ deck: 'Books::{author} – {book}::{chapter}' }); assert.equal(view().deck, 'Books::A. Writer – The Coast: A Primer::Tides'); assert.throws(() => e.saveSettings({ deck: 'Books::{book}' }), /\{chapter\}/)
})
test('cards are counted the way Anki makes them', () => {
  const type = (cards, cloze) => ({ cards: cards.map(front => ({ front, back: '' })), cloze })
  assert.equal(cardCount(type(['{{Front}}', '{{#Add}}{{Back}}{{/Add}}']), { Front: 'a', Back: 'b' }), 1); assert.equal(cardCount(type(['{{Front}}', '{{#Add}}{{Back}}{{/Add}}']), { Front: 'a', Back: 'b', Add: 'y' }), 2)
  assert.equal(cardCount(type(['{{Deck}} {{Front}}', '{{Back}}']), { Front: 'a' }), 1); assert.equal(cardCount(type(['{{cloze:Text}}'], true), { Text: '{{c1::a}} {{c2::b}} {{c1::c}}' }), 2)
})
test('formatting is kept, and anything that could run or load isn’t', () => {
  assert.equal(clean('<i>a</i><br>b\nc <img src=x onerror=y>d<script>e</script> 1 < 2'), '<i>a</i><br>b<br>c de 1 < 2'); assert.equal(clean('a<b then <img src=x'), 'a&lt;b then &lt;img src=x')
})
