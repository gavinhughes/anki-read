import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { Anki, cardCount } from '../engine/anki.mjs'
import { clean } from '../engine/cards.mjs'
import { Engine } from '../engine/engine.mjs'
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
  assert.deepEqual(e.view().books[0].chapters.map(c => c.deck).slice(0, 2), ['Readest::The Coast: A Primer::Copyright', 'Readest::The Coast: A Primer::01 Tides'])
  e.removeBook(id); assert.equal(e.view().books.length, 0); assert.equal((await e.library()).length, 2)
})
test('the AI gets the chapter, the highlights with their meaning, the person’s own card types and notes', async t => {
  const { e, ai, id, tides, view, asked, told } = await setup(t)
  e.saveSettings({ color: { id: 'blue', meaning: 'must' }, rules: ['No dates.'] }); ai.answers.push({ notes: [MOON, STAND] })
  await e.create(id, tides, 2)
  assert.match(asked(), /<chapter>\nTides\nThe moon/); assert.doesNotMatch(asked(), /A mole is/)
  assert.match(asked(), /1\. \(of interest[^)]*\) two high tides a day\n2\. \(must become a note\) stand/)
  assert.match(asked(), /- No dates\./); assert.match(asked(), /\[Both\] Front: old Front/)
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
test('feedback changes the drafts and is remembered for this book, every book, or not at all', async t => {
  const { e, ai, id, tides, key, view, asked, make } = await setup(t), fresh = note('Basic', { Front: 'How long is a stand?', Back: 'Minutes' }, 'It lasts minutes.')
  ai.answers.push({ notes: [MOON, STAND] }); await e.create(id, tides, 2)
  ai.answers.push({ rule: 'No cloze notes.', drop: [], notes: [{ ...fresh, replaces: 2 }] }); await e.feedback(id, tides, 'great, but no cloze', 'book')
  assert.match(asked(), /<reader_says>\ngreat, but no cloze/); assert.deepEqual(view().notes.map(n => n.type), ['Both', 'Basic']); assert.deepEqual(e.view().books[0].rules, ['No cloze notes.']); assert.deepEqual(e.view().settings.rules, [])
  ai.answers.push({ rule: 'Keep it short.', drop: [1], notes: [] }); await e.feedback(id, tides, 'drop the first', 'all'); assert.deepEqual(view().notes.map(n => n.type), ['Basic']); assert.deepEqual(e.view().settings.rules, ['Keep it short.'])
  ai.answers.push({ rule: 'Never.', drop: [], notes: [] }); await e.feedback(id, tides, 'x', 'once'); assert.equal(e.view().books[0].rules.length, 1)
  ai.answers.push({ notes: [MOON] }); await e.create(id, key('Harbors'), 1); assert.match(asked(), /<readers_rules>\n- Keep it short\.\n- No cloze notes\./)
  ai.answers.push(Object.assign(new Error('Your plan has reached its limit.'), { kind: 'plan' })); await e.feedback(id, tides, 'y', 'all'); assert.match(view().problem, /limit/); assert.equal(view().notes.length, 1)
  const again = make(); assert.deepEqual([again.view().books[0].rules, again.view().settings.rules, again.view().books[0].chapters[1].notes.length], [['No cloze notes.'], ['Keep it short.'], 1], 'kept after a restart')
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
