import { expect, test } from 'vitest'
import { eligibleTechniques, type Catalog, type Category, type Technique } from '../src/model'
import { buildProgram } from '../src/program'

const category = (id: string, type?: Category['type']): Category => ({ id, name: id, type, repetitions: 2, repeatProbability: 0.5, pauseSeconds: 1 })
const techniques: Technique[] = ['k', 'p'].flatMap((categoryId) =>
  ['b3', 'b2', 'b1', 'b1', 'b1', 'b1'].map((beltId, i) => ({ id: `${categoryId}${i}`, name: 'x', categoryId, beltId, seconds: 1 })),
)
const catalog: Catalog = {
  version: 1,
  belts: ['b1', 'b2', 'b3'].map((id) => ({ id, name: id, color: '#ffffff' })),
  categories: [category('p', 'partner'), category('empty'), category('k')],
  techniques,
}
// Ranks k2 first, then k3 and so on.
const draw = Object.fromEntries([...techniques, ...catalog.categories].map((x, i) => [x.id, i / 100]))
const ids = (choice: Parameters<typeof buildProgram>[1]) => buildProgram(catalog, choice, draw).blocks.map((b) => [b.category.id, b.techniques.map((t) => t.id)])

test('a program has everything new for the belt and a share of the earlier techniques', () => {
  const choice = { beltId: 'b2', odd: false }
  expect(ids({ ...choice, completeness: 0 })).toEqual([['p', ['p1']], ['k', ['k1']]])
  expect(ids({ ...choice, completeness: 50 })).toEqual([['p', ['p2', 'p3', 'p1']], ['k', ['k2', 'k3', 'k1']]])
  expect(ids({ ...choice, completeness: 1 })).toEqual([['p', ['p2', 'p1']], ['k', ['k2', 'k1']]])
  expect(buildProgram(catalog, { ...choice, completeness: 100 }, draw)).toMatchObject({ fresh: 2, earlier: 8, earlierTotal: 8 })
})

test('an odd number of people leaves out partner exercises', () => {
  const program = buildProgram(catalog, { beltId: 'b3', completeness: 100, odd: true }, draw)
  expect(program.blocks.map((b) => b.category.id)).toEqual(['k'])
  expect(program).toMatchObject({ fresh: 1, earlier: 5, earlierTotal: 5 })
})

test('a program leaves out techniques that a harder one replaces', () => {
  // k1 (b2) replaces k2 (b1), and k0 (b3) replaces k1.
  const link: Record<string, string> = { k1: 'k2', k0: 'k1' }
  const linked = { ...catalog, techniques: techniques.map((t) => ({ ...t, buildsOn: link[t.id] })) }
  const at = (beltId: string) => buildProgram(linked, { beltId, completeness: 100, odd: true }, draw)
  expect(at('b1')).toMatchObject({ fresh: 4, earlierTotal: 0 })
  expect(at('b2')).toMatchObject({ fresh: 1, earlier: 3, earlierTotal: 3 })
  expect(at('b3').blocks[0].techniques.map((t) => t.id)).toEqual(['k3', 'k4', 'k5', 'k0'])
})

test('a program leaves out categories that a harder one replaces', () => {
  // q has its first technique at b2, r at b3.
  const linked: Catalog = {
    ...catalog,
    categories: [category('k'), { ...category('q'), buildsOn: 'k' }, { ...category('r'), buildsOn: 'q' }],
    techniques: [...techniques, { ...techniques[0], id: 'q1', categoryId: 'q', beltId: 'b2' }, { ...techniques[0], id: 'r1', categoryId: 'r', beltId: 'b3' }],
  }
  const at = (beltId: string, c = linked) =>
    buildProgram(c, { beltId, completeness: 100, odd: false }, draw).blocks.map((b) => b.category.id)
  expect(at('b1')).toEqual(['k'])
  expect(at('b2')).toEqual(['q'])
  expect(at('b3')).toEqual(['r'])
  // The chain holds even if the category in the middle has no techniques.
  expect(at('b3', { ...linked, techniques: linked.techniques.filter((t) => t.categoryId !== 'q') })).toEqual(['r'])
  // Training a single category still works.
  expect(eligibleTechniques(linked, 'k', 'b3')).toHaveLength(6)
})
