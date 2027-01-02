// @ts-expect-error The app itself has no types for Node.
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import type { Catalog, Technique } from '../src/model'
import { arrange, leftMargin, pdfFileName, requirementsPdf, wrapName, type PaperFormat } from '../src/pdf'

const font = (name: string): string => readFileSync(`src/fonts/${name}.ttf`, 'base64')
const fonts = { regular: font('DejaVuSansCondensed'), bold: font('DejaVuSansCondensed-Bold') }
const techniques = (beltId: string, count: number): Technique[] =>
  Array.from({ length: count }, (_, i) => ({ id: `${beltId}-${i}`, name: `Jōdan Uke ${i}`, categoryId: i % 2 ? 'a' : 'b', beltId, seconds: 1 }))
const catalog = (early: number, late: number): Catalog => ({
  version: 1,
  belts: ['1', '2'].map((id) => ({ id, name: `${id}. Kyu (Grün)`, color: '#ffffff' })),
  categories: ['a', 'b'].map((id) => ({ id, name: id, repetitions: 1, repeatProbability: 0, pauseSeconds: 1 })),
  techniques: [...techniques('1', early), ...techniques('2', late)],
})
const pages = (c: Catalog, onlyNew = false, requirements?: string, format: PaperFormat = 'a4') =>
  requirementsPdf(c, { ...c.belts[1], requirements }, fonts, { format, onlyNew, date: new Date(2026, 11, 31) }).getNumberOfPages()

test('about 120 techniques fit on one page', () => {
  expect(pages(catalog(0, 0))).toBe(1)
  expect(pages(catalog(100, 20))).toBe(1)
  expect(pages(catalog(180, 20))).toBe(2)
  expect(pages(catalog(180, 20), true)).toBe(1)
})

test('long requirements continue on more pages', () => {
  expect(pages(catalog(10, 10), false, 'Theorie: Kihon und Kumite\n'.repeat(180))).toBe(2)
})

test('A5 pages are smaller and continue on a second page', () => {
  const c = catalog(40, 20)
  const { pageSize } = requirementsPdf(c, c.belts[1], fonts, { format: 'a5', onlyNew: false, date: new Date() }).internal
  expect([pageSize.getWidth(), pageSize.getHeight()].map(Math.round)).toEqual([148, 210])
  expect(pages(c, false, undefined, 'a5')).toBe(1)
  expect(pages(catalog(100, 20), false, undefined, 'a5')).toBe(2)
})

test('a heading stays in one column with its first subheading and line', () => {
  const item = { height: 4, draw: () => {} }
  const items = [item, item, item, { ...item, isHeading: true }, { ...item, isSubheading: true }, item]
  // The heading and the subheading would still fit into the first column, but not the line after them.
  expect(arrange(items, 0, 0, 20).map((p) => p.column)).toEqual([0, 0, 0, 1, 1, 1])
})

test('a heading is repeated where its content continues on another page', () => {
  const item = { height: 4, draw: () => {} }
  const continued = { ...item }
  const heading = { ...item, isHeading: true, continued }
  // Three lines per column. The step to the second column needs no heading, the one to the second page does.
  const places = arrange([heading, ...Array(7).fill(item)], 0, 0, 10)
  expect(places.map((p) => p.column)).toEqual([0, 0, 0, 1, 1, 1, 2, 2, 2])
  expect(places.findIndex((p) => p.item === continued)).toBe(6)
  // A new category at the top of a page has its own heading.
  expect(arrange([heading, ...Array(5).fill(item), heading, item], 0, 0, 10).some((p) => p.item === continued)).toBe(false)
})

test('the space for the holes is on the same edge of the sheet on both sides', () => {
  expect([1, 2, 3].map((page) => leftMargin(page, 8))).toEqual([18, 8, 18])
})

test('long technique names break after a comma if possible', () => {
  const lines = (name: string) => wrapName(name, (text) => text.length, 30)
  expect(lines('Jodan Uke, Chudan Tsuki')).toEqual(['Jodan Uke, Chudan Tsuki'])
  expect(lines('Migi Jodan Tsuki, Hidari Chudan Tsuki')).toEqual(['Migi Jodan Tsuki,', 'Hidari Chudan Tsuki'])
  expect(lines('Jodan Uke, Chudan Uke, Uraken, Gedan Barai, Chudan Tsuki')).toEqual(['Jodan Uke, Chudan Uke, Uraken,', 'Gedan Barai, Chudan Tsuki'])
  expect(lines('Yubi Sake No Ude Tate Fuse No Undo')).toEqual(['Yubi Sake No Ude Tate Fuse No', 'Undo'])
})

test('file names have no special characters', () => {
  expect(pdfFileName({ id: 'x', name: '6. Kyu (Grün)', color: '#ffffff' }, 'a4')).toBe('Pruefungsanforderungen-6-Kyu-Gruen.pdf')
  expect(pdfFileName({ id: 'x', name: '6. Kyu (Grün)', color: '#ffffff' }, 'a5')).toBe('Pruefungsanforderungen-6-Kyu-Gruen-A5.pdf')
  expect(pdfFileName({ id: 'x', name: '帯', color: '#ffffff' }, 'a4')).toBe('Pruefungsanforderungen.pdf')
})
