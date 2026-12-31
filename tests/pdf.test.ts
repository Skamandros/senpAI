// @ts-expect-error The app itself has no types for Node.
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import type { Catalog, Technique } from '../src/model'
import { pdfFileName, requirementsPdf } from '../src/pdf'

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
const pages = (c: Catalog, onlyNew = false, requirements?: string) =>
  requirementsPdf(c, { ...c.belts[1], requirements }, fonts, { onlyNew, date: new Date(2026, 11, 31) }).getNumberOfPages()

test('about 120 techniques fit on one page', () => {
  expect(pages(catalog(0, 0))).toBe(1)
  expect(pages(catalog(100, 20))).toBe(1)
  expect(pages(catalog(180, 20))).toBe(2)
  expect(pages(catalog(180, 20), true)).toBe(1)
})

test('long requirements continue on more pages', () => {
  expect(pages(catalog(10, 10), false, 'Theorie: Kihon und Kumite\n'.repeat(180))).toBe(2)
})

test('file names have no special characters', () => {
  expect(pdfFileName({ id: 'x', name: '6. Kyu (Grün)', color: '#ffffff' })).toBe('Pruefungsanforderungen-6-Kyu-Gruen.pdf')
  expect(pdfFileName({ id: 'x', name: '帯', color: '#ffffff' })).toBe('Pruefungsanforderungen.pdf')
})
