import { expect, test } from 'vitest'
import type { Catalog, Category, Technique } from '../src/model'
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
