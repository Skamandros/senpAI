import { expect, test } from 'vitest'
import data from '../public/data/techniques.json'
import { decodeBase64, encodeBase64 } from '../src/github'
import { japanesePhrases, recordingList } from '../src/phrases'
import { japaneseNumber, romajiToKana } from '../src/japanese'
import { dragTarget } from '../src/reorder'
import { beltBackground, catalogProblems, eligibleTechniques, moveTechnique, pickOrder, possibleBaseCategories, possibleBases, unlink, upgradeCatalog, type Catalog, type Technique } from '../src/model'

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
  // Links in the published list would leave out techniques.
  const unlinked = { ...catalog, techniques: catalog.techniques.map((t) => ({ ...t, buildsOn: undefined })) }
  const white = eligibleTechniques(unlinked, 'kihon', '9kyu')
  const yellow = eligibleTechniques(unlinked, 'kihon', '8kyu')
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

const variant = (id: string, beltId: string, buildsOn?: string, categoryId = 'kihon'): Technique => ({ id, name: id, categoryId, beltId, seconds: 1, buildsOn })
const chain = [variant('a', '9kyu'), variant('b', '7kyu', 'a'), variant('c', '6kyu', 'b'), variant('d', '5kyu', 'a'), variant('e', '9kyu')]
const withTechniques = (techniques: Technique[]): Catalog => ({ ...catalog, techniques })
const ids = (techniques: Technique[]) => techniques.map((t) => t.id)

test('only the hardest variants of the belt are practised', () => {
  const at = (beltId: string) => ids(eligibleTechniques(withTechniques(chain), 'kihon', beltId))
  expect(at('9kyu')).toEqual(['a', 'e'])
  expect(at('7kyu')).toEqual(['b', 'e'])
  expect(at('6kyu')).toEqual(['c', 'e'])
  expect(at('5kyu')).toEqual(['c', 'd', 'e'])
})

test('a technique can only build on one of the same category with a lower belt', () => {
  const all = withTechniques([...chain, variant('other', '9kyu', undefined, 'kata')])
  expect(ids(possibleBases(all, chain[0]))).toEqual([])
  expect(ids(possibleBases(all, chain[1]))).toEqual(['a', 'e'])
  expect(ids(possibleBases(all, chain[3]))).toEqual(['a', 'e', 'b', 'c'])
  const check = (...changed: Technique[]) => catalogProblems(withTechniques([...changed, ...all.techniques.filter((t) => !ids(changed).includes(t.id))]))
  expect(check()).toEqual([])
  expect(check(variant('b', '7kyu', 'c'))).toHaveLength(1)
  expect(check(variant('e', '9kyu', 'e'))).toHaveLength(1)
  expect(check(variant('e', '9kyu', 'a'))).toHaveLength(1)
  expect(check(variant('e', '9kyu', 'b'))).toHaveLength(1)
  expect(check(variant('e', '9kyu', 'other'))).toHaveLength(1)
  expect(check(variant('e', '9kyu', 'missing'))).toHaveLength(1)
})

test('a chain closes when a technique leaves it', () => {
  expect(unlink(chain, 'b').map((t) => t.buildsOn)).toEqual([undefined, undefined, 'a', 'a', undefined])
  expect(unlink(chain, 'a').map((t) => t.buildsOn)).toEqual([undefined, undefined, 'b', undefined, undefined])
})

test('a technique moves only among those of the same category and belt', () => {
  const list = [variant('a', '9kyu'), variant('x', '8kyu'), variant('b', '9kyu'), variant('y', '9kyu', undefined, 'kata'), variant('c', '9kyu')]
  expect(ids(moveTechnique(list, 'a', 2))).toEqual(['b', 'x', 'c', 'y', 'a'])
  expect(ids(moveTechnique(list, 'c', 0))).toEqual(['c', 'x', 'a', 'y', 'b'])
  expect(ids(moveTechnique(list, 'x', 0))).toEqual(ids(list))
})

test('a dragged row lands where it passes the middle of its neighbours, and stays among them', () => {
  // The second row is tall, because its form is open.
  const rows = [{ id: 'a', top: 100, height: 60 }, { id: 'b', top: 160, height: 400 }, { id: 'c', top: 560, height: 60 }]
  expect(dragTarget(rows, 0, 190)).toEqual({ offset: 190, to: 0 })
  expect(dragTarget(rows, 0, 210)).toEqual({ offset: 210, to: 1 })
  expect(dragTarget(rows, 0, 9999)).toEqual({ offset: 460, to: 2 })
  expect(dragTarget(rows, 2, -9999)).toEqual({ offset: -460, to: 0 })
  expect(dragTarget(rows, 1, -40)).toEqual({ offset: -40, to: 0 })
})

test('a category can only build on one that does not build on it', () => {
  const [a, b, c] = catalog.categories.map((x) => ({ ...x, buildsOn: undefined }))
  const linked = [a, { ...b, buildsOn: a.id }, { ...c, buildsOn: b.id }]
  expect(possibleBaseCategories(linked, linked[0]).some((x) => x === linked[1] || x === linked[2])).toBe(false)
  expect(possibleBaseCategories(linked, linked[2])).toEqual([linked[0], linked[1]])
  const check = (...first: (string | undefined)[]) =>
    catalogProblems({ ...catalog, categories: catalog.categories.map((x, i) => ({ ...x, buildsOn: first[i] })) })
  expect(check(undefined, a.id, b.id)).toEqual([])
  expect(check('missing')).toHaveLength(1)
  expect(check(a.id)).toHaveLength(1)
  expect(check(b.id, a.id)).toHaveLength(2)
})

test('hints are recorded once, and an empty one is reported', () => {
  const [first, second, ...rest] = catalog.techniques
  const withHints = (hints: string[]): Catalog => ({ ...catalog, techniques: [{ ...first, hints }, { ...second, hints: ['Hüfte tief.'] }, ...rest.map((t) => ({ ...t, hints: undefined }))] })
  expect(catalogProblems(withHints(['Hüfte  tief.\n', 'Atme aus.']))).toEqual([])
  expect(recordingList(withHints(['Hüfte  tief.\n', 'Atme aus.'])).hints).toEqual(['Hüfte tief.', 'Atme aus.'])
  expect(catalogProblems(withHints([' ']))).toEqual([`${first.name}: Ein Tipp ist leer.`])
})
