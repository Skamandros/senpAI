import { expect, test } from 'vitest'
import data from '../public/data/techniques.json'
import { decodeBase64, encodeBase64 } from '../src/github'
import { japanesePhrases } from '../src/phrases'
import { japaneseNumber, romajiToKana } from '../src/japanese'
import { beltBackground, catalogProblems, eligibleTechniques, pickOrder, upgradeCatalog, type Catalog } from '../src/model'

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

test('belts can have two colours', () => {
  const belt = { id: 'x', name: 'X', color: '#ffffff', color2: '#ffff00' }
  expect(beltBackground(belt)).toContain('#ffff00')
  expect(beltBackground({ ...belt, color2: undefined })).toBe('#ffffff')
  expect(catalogProblems({ ...catalog, belts: [...catalog.belts, belt] })).toEqual([])
  expect(catalogProblems({ ...catalog, belts: [...catalog.belts, { ...belt, color2: 'red' }] })).toHaveLength(1)
})

test('all numbers, commands and techniques get a recording', () => {
  const phrases = japanesePhrases(catalog)
  expect(phrases).toEqual(expect.arrayContaining(['いち', 'じゅう', 'はじめ', 'やめ', 'まわって', 'まえげり']))
  expect(new Set(phrases).size).toBe(phrases.length)
})

test('upgrades techniques with the former checkboxes', () => {
  const old = (part: object) => ({ id: 'x', name: 'X', categoryId: 'kihon', beltId: '9kyu', seconds: 0.5, twoSided: false, mawate: false, ...part })
  const upgraded = upgradeCatalog({
    ...catalog,
    techniques: [old({ id: 'a' }), old({ id: 'b', twoSided: true }), old({ id: 'c', mawate: true })],
  }) as Catalog
  expect(upgraded.techniques.map((t) => t.direction)).toEqual([undefined, 'twoSided', 'mawate'])
  expect(upgraded.techniques[0]).not.toHaveProperty('mawate')
  expect(catalogProblems(upgraded)).toEqual([])
  expect(upgradeCatalog(catalog)).toEqual(catalog)
})

test('rejects an unknown direction', () => {
  const [first, ...rest] = catalog.techniques
  expect(catalogProblems({ ...catalog, techniques: [{ ...first, direction: 'x' as never }, ...rest] })).toHaveLength(1)
})

test('category types', () => {
  const [first, ...rest] = catalog.categories
  const check = (part: object) => catalogProblems({ ...catalog, categories: [{ ...first, ...part }, ...rest] })
  const chances = (sides: number, partners: number, alternating: number) => ({ type: 'partner' as const, orderChances: { sides, partners, alternating } })
  expect(check({ type: 'partner', repetitions: 49 })).toEqual([])
  expect(check({ type: 'partner', repetitions: 50 })).toHaveLength(1)
  expect(check({ ...chances(50, 50, 0), repetitions: 50 })).toEqual([])
  expect(check(chances(50, 40, 0))).toHaveLength(1)
  expect(check({ orderChances: null })).toHaveLength(1)
  expect(check({ type: 'x' })).toHaveLength(1)
  expect(check({ targetSeconds: 30 })).toEqual([])
  expect(check({ targetSeconds: 0 })).toHaveLength(1)
  const partner = { ...first, targetSeconds: undefined, ...chances(20, 30, 50), repetitions: 10 }
  expect([0, 0.19, 0.2, 0.49, 0.5, 0.99].map((r) => pickOrder(partner, r))).toEqual(['sides', 'sides', 'partners', 'partners', 'alternating', 'alternating'])
  expect(japanesePhrases({ ...catalog, categories: [partner] })).toContain('にじゅう')
})
