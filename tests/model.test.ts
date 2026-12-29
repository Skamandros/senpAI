import { expect, test } from 'vitest'
import data from '../public/data/techniques.json'
import { decodeBase64, encodeBase64 } from '../src/github'
import { japaneseNumber, romajiToKana } from '../src/japanese'
import { catalogProblems, eligibleTechniques, type Catalog } from '../src/model'

const catalog: Catalog = data as Catalog

test('the published catalog is valid', () => {
  expect(catalogProblems(catalog)).toEqual([])
})

test('finds broken catalogs', () => {
  expect(catalogProblems(null)).not.toEqual([])
  expect(catalogProblems({ version: 1, belts: [], categories: [null], techniques: [] })).not.toEqual([])
  expect(catalogProblems({ ...catalog, belts: catalog.belts.slice(1) }).join()).toContain('Gürtel fehlt')
  const [first, ...rest] = catalog.categories
  expect(catalogProblems({ ...catalog, categories: [{ ...first, repetitions: 0 }, ...rest] })).toHaveLength(1)
})

test('a belt includes all lower belts of the category', () => {
  const white = eligibleTechniques(catalog, 'kihon', '9kyu')
  const yellow = eligibleTechniques(catalog, 'kihon', '8kyu')
  expect(new Set(white.map((t) => t.beltId))).toEqual(new Set(['9kyu']))
  expect(new Set(yellow.map((t) => t.beltId))).toEqual(new Set(['9kyu', '8kyu']))
  expect(yellow.every((t) => t.categoryId === 'kihon')).toBe(true)
})

test('counts in Japanese', () => {
  expect([1, 4, 7, 9, 10, 11, 20, 45].map(japaneseNumber)).toEqual(['いち', 'し', 'しち', 'く', 'じゅう', 'じゅういち', 'にじゅう', 'よんじゅうご'])
})

test('converts technique names to kana', () => {
  expect(romajiToKana('Mae-Geri')).toBe('まえ げり')
  expect(romajiToKana('Jōdan Uke')).toBe('じょうだん うけ')
})

test('keeps umlauts and kana when storing on GitHub', () => {
  const text = 'Gürtel „まえげり“'
  expect(decodeBase64(encodeBase64(text))).toBe(text)
})
