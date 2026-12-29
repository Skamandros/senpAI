import { expect, test } from 'vitest'
import { paceOf, snapSpeed, speedName } from '../src/speed'

test('snaps close to the named speeds only', () => {
  expect([50, 53, 54, 63, 64, 70, 71, 96, 97, 100].map(snapSpeed)).toEqual([50, 50, 54, 63, 67, 67, 71, 96, 100, 100])
  expect(speedName(67)).toBe('Übungsgeschwindigkeit')
  expect(speedName(80)).toBeUndefined()
})

test('a lower speed takes more time', () => {
  expect([100, 80, 67, 50].map(paceOf)).toEqual([1, 1.25, 1.5, 2])
})
