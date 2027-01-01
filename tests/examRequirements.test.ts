import { expect, test } from 'vitest'
import { catalogProblems, type Catalog, type Category, type Technique } from '../src/model'
import { examRequirements } from '../src/examRequirements'

const category = (id: string): Category => ({ id, name: id, repetitions: 2, repeatProbability: 0.5, pauseSeconds: 1 })
const technique = (id: string, categoryId: string, beltId: string, buildsOn?: string): Technique => ({ id, name: id, categoryId, beltId, seconds: 1, buildsOn })
const catalog: Catalog = {
  version: 1,
  belts: ['b1', 'b2', 'b3'].map((id) => ({ id, name: id, color: '#ffffff' })),
  categories: ['kata', 'empty', 'kihon'].map(category),
  techniques: [
    technique('late', 'kihon', 'b2'),
    technique('easy', 'kihon', 'b1'),
    technique('stays', 'kihon', 'b1'),
    technique('hard', 'kihon', 'b3', 'easy'),
    technique('form', 'kata', 'b2'),
  ],
}
const at = (beltId: string, c = catalog) =>
  examRequirements(c, beltId).map((r) => [r.category.id, r.isNew, r.fresh.map((t) => t.id), r.earlier.map((t) => t.id)])

test('lists new and earlier techniques by category', () => {
  expect(at('b1')).toEqual([['kihon', true, ['easy', 'stays'], []]])
  expect(at('b2')).toEqual([
    ['kata', true, ['form'], []],
    ['kihon', false, ['late'], ['easy', 'stays']],
  ])
})

test('a harder variant is new and replaces the easier one', () => {
  expect(at('b3')).toEqual([
    ['kata', false, [], ['form']],
    ['kihon', false, ['hard'], ['stays', 'late']],
  ])
})

test('a category is not new if new variants replace everything it had', () => {
  const replaced = { ...catalog, techniques: [technique('easy', 'kihon', 'b1'), technique('hard', 'kihon', 'b2', 'easy')] }
  expect(at('b2', replaced)).toEqual([['kihon', false, ['hard'], []]])
})

test('checks what a belt says about the exam', () => {
  const [first, ...rest] = catalog.belts
  const check = (part: object) => catalogProblems({ ...catalog, belts: [{ ...first, ...part }, ...rest] })
  expect(check({ requirements: 'Theorie: Dojo-Regeln\nFitness: 20 Liegestütze', noExam: true })).toEqual([])
  expect(check({ requirements: 1 })).toHaveLength(1)
  expect(check({ noExam: 'x' })).toHaveLength(1)
})

test('a harder category replaces the easier one from its first belt on', () => {
  const linked = { ...catalog, categories: catalog.categories.map((c) => (c.id === 'kata' ? { ...c, buildsOn: 'kihon' } : c)) }
  expect(at('b1', linked)).toEqual([['kihon', true, ['easy', 'stays'], []]])
  expect(at('b2', linked)).toEqual([['kata', true, ['form'], []]])
  expect(at('b3', linked)).toEqual([['kata', false, [], ['form']]])
})
