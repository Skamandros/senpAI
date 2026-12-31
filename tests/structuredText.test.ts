import { expect, test } from 'vitest'
import { parseRequirements, toggleLines } from '../src/structuredText'

test('reads subheadings, list items and what is new', () => {
  expect(parseRequirements('\n# Theorie (neu)\n- Begrüßung\n* Vokabeln (NEU) \n\n\n-5 Grad (neu)\n#\n- \n')).toEqual([
    { kind: 'heading', text: 'Theorie', isNew: true },
    { kind: 'item', text: 'Begrüßung', isNew: false },
    { kind: 'item', text: 'Vokabeln', isNew: true },
    { kind: 'text', text: '', isNew: false },
    { kind: 'text', text: '-5 Grad (neu)', isNew: false },
  ])
  expect(parseRequirements(undefined)).toEqual([])
  expect(parseRequirements(' \n ')).toEqual([])
})

test('the buttons change a line and change it back', () => {
  const text = 'Theorie\nVokabeln\nFitness'
  const at = text.indexOf('kabeln')
  const item = toggleLines(text, at, at, 'item')
  expect(item).toEqual({ text: 'Theorie\n- Vokabeln\nFitness', from: 8, to: 18 })
  expect(toggleLines(item.text, 18, 18, 'heading').text).toBe('Theorie\n# Vokabeln\nFitness')
  expect(toggleLines(item.text, 8, 8, 'item').text).toBe(text)
  const isNew = toggleLines(text, at, at, 'new')
  expect(isNew.text).toBe('Theorie\n- Vokabeln (neu)\nFitness')
  expect(toggleLines(isNew.text, at, at, 'new').text).toBe(item.text)
  expect(toggleLines('', 0, 0, 'heading').text).toBe('# ')
})

test('the buttons change all selected lines except empty ones', () => {
  expect(toggleLines('a\n\n- b\nc', 0, 5, 'item').text).toBe('- a\n\n- b\nc')
  expect(toggleLines('- a\n- b', 0, 7, 'item').text).toBe('a\nb')
})
