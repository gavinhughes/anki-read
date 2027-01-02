import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Epub } from '../engine/epub.mjs'
import { epub } from './pretend.mjs'

const book = new Epub(epub()), chapter = title => book.chapter(book.chapters.find(c => c.title === title).key)

test('chapters come from the table of contents, and only real ones are numbered', () => {
  assert.deepEqual(book.chapters.map(c => [c.title, c.depth, c.number, c.minor]), [['Copyright', 0, 0, true], ['Tides', 0, 1, false], ['Harbors', 0, 2, false], ['Lights', 0, 3, false], ['Lenses', 1, 4, false]])
})
test('a chapter has its own words only: part of a file, or several files', () => {
  assert.equal(chapter('Tides').text, 'Tides\nThe moon pulls the sea into two bulges, so most coasts have two high tides a day.\nFishermen call the slack water “stand”. It lasts minutes.')
  assert.equal(chapter('Harbors').text, 'Harbors\nA mole is a stone wall that shelters a harbor.')
  assert.equal(chapter('Lights').text, 'Lights\nPharos was lit about 280 BCE.\nIt stood near Alexandria.\nFresnel’s lens throws a lamp’s light much farther.')
  assert.equal(chapter('Lenses').text, 'Fresnel’s lens throws a lamp’s light much farther.')
})
test('a passage is found despite typed quotes and formatting, and its address leads back to it', () => {
  const c = chapter('Tides')
  for (const [quote, cfi] of [['the sea into two bulges', 'epubcfi(/6/4!/4/4,/1:15,/3:7)'], ['call the slack water "stand"', null], ['Tides', 'epubcfi(/6/4!/4/2,/1:0,/1:5)']]) {
    const at = c.find(quote), address = c.cfi(at)
    if (cfi) assert.equal(address, cfi)
    assert.deepEqual(c.at(address), at)
  }
  assert.equal(c.find('not in the book'), null); assert.equal(c.find(''), null)
  assert.equal(chapter('Harbors').at(c.cfi(c.find('Tides'))), null, 'in the same file, but another chapter')
  assert.equal(c.at('epubcfi(/6/99!/4)'), null); assert.equal(c.at('nonsense'), null)
})
test('a passage across two files has no address', () => { const c = chapter('Lights'); assert.equal(c.cfi([0, c.text.length]), null) })
test('a preface that isn’t in the table of contents is found, and the page with the copyright notice isn’t the list of contents', () => {
  const b = new Epub(epub(true)); assert.deepEqual(b.chapters.slice(0, 3).map(c => [c.title, c.number]), [['Copyright', 0], ['Preface', 1], ['Tides', 2]])
  assert.equal(b.chapter(b.chapters[0].key).text, 'All rights reserved.'); assert.equal(b.chapter(b.chapters[1].key).text, 'Preface\nThe sea is old.'); assert.equal(b.chapter('about').text, 'All rights reserved.')
})
