import { expect, test } from 'vitest'
import type { Category, Technique } from '../src/model'
import { TrainingSession, type Phrase, type SessionOptions } from '../src/session'

const category: Category = { id: 'c', name: 'C', repetitions: 2, repeatProbability: 0, pauseSeconds: 3 }
const technique = (id: string, part: Partial<Technique> = {}): Technique => ({
  id, name: id, spoken: id, categoryId: 'c', beltId: 'b', seconds: 2, ...part,
})

/** Runs on simulated time. `at` calls an action once that much time has passed. */
function setup(options: Partial<SessionOptions>, at: [ms: number, action: (s: TrainingSession) => void][] = []) {
  let now = 0
  const spoken: string[] = []
  const times: number[] = []
  const advance = (ms: number) => {
    now += ms
    while (at.length > 0 && at[0][0] <= now) at.shift()![1](session)
  }
  let seed = 7
  const session = new TrainingSession({
    category,
    techniques: [technique('A')],
    durationMs: 1000,
    repeatProbability: 0,
    random: () => (seed = (seed * 16807) % 2147483647) / 2147483647,
    clock: { now: () => now, sleep: async (ms) => advance(ms) },
    speaker: {
      speak: async (p: Phrase) => {
        spoken.push(p.text)
        times.push(now)
        advance(500)
      },
      cancel: () => {},
    },
    ...options,
  })
  return { session, spoken, times, now: () => now }
}

const START = 'Das Training beginnt.'
const END = 'Das Training ist beendet.'

test('announces, counts and finishes the set after the time is up', async () => {
  const { session, spoken, times } = setup({})
  await session.run()
  expect(spoken).toEqual([START, 'A', 'はじめ', 'いち', 'に', 'やめ', END])
  expect(times[4] - times[3]).toBe(2000)
  expect(session.log.map((e) => [e.technique.id, e.sets])).toEqual([['A', 1]])
})

test('a repetition is never shorter than its spoken number', async () => {
  const { session, times } = setup({ techniques: [technique('A', { seconds: 0.1 })] })
  await session.run()
  expect(times[4] - times[3]).toBe(500)
})

test('two sides get the full count each', async () => {
  const { session, spoken } = setup({ techniques: [technique('A', { direction: 'twoSided' })] })
  await session.run()
  expect(spoken.slice(2, -1)).toEqual(['はじめ', 'いち', 'に', 'Seitenwechsel.', 'いち', 'に', 'やめ'])
})

test('mawate gets the full count in both directions', async () => {
  const { session, spoken } = setup({ techniques: [technique('A', { direction: 'mawate' })] })
  await session.run()
  expect(spoken.slice(2, -1)).toEqual(['はじめ', 'いち', 'に', 'まわって', 'いち', 'に', 'やめ'])
})

test('zenshin kotai counts forwards and backwards', async () => {
  const { session, spoken } = setup({ techniques: [technique('A', { direction: 'zenshinKotai' })] })
  await session.run()
  expect(spoken.slice(2, -1)).toEqual(['はじめ', 'いち', 'に', 'こうたい', 'いち', 'に', 'やめ'])
})

test('the category gives the default direction, and a technique can override it', async () => {
  const withDefault: Category = { ...category, defaultDirection: 'zenshinKotai' }
  const inherits = setup({ category: withDefault })
  await inherits.session.run()
  expect(inherits.spoken).toContain('こうたい')
  const overrides = setup({ category: withDefault, techniques: [technique('A', { direction: 'none' })] })
  await overrides.session.run()
  expect(overrides.spoken).not.toContain('こうたい')
})

test('small speech delays do not add up at a fast pace', async () => {
  const { session, times } = setup({ category: { ...category, repetitions: 10 }, techniques: [technique('A', { seconds: 0.55 })] })
  await session.run()
  expect(times[12] - times[3]).toBeCloseTo(9 * 550, -2)
})

test('a single repetition is not counted aloud', async () => {
  const { session, spoken } = setup({ category: { ...category, repetitions: 1 } })
  await session.run()
  expect(spoken).toEqual([START, 'A', 'はじめ', 'やめ', END])
})

test('repeats sets with the configured probability, until the time is up', async () => {
  const draws = [0.2, 0.8]
  const once = setup({ durationMs: 20_000, repeatProbability: 0.5, random: () => draws.shift() ?? 0.8 })
  await once.session.run()
  expect(once.session.log[0].sets).toBe(2)
  expect(once.spoken.filter((s) => s === 'Noch ein Satz.')).toHaveLength(1)

  const always = setup({ durationMs: 60_000, repeatProbability: 0.9, random: () => 0 })
  await always.session.run()
  expect(always.session.log).toHaveLength(1)
  expect(always.now()).toBeLessThan(75_000)
})

test('every technique has its turn before one comes again, and never twice in a row', async () => {
  const { session } = setup({ durationMs: 600_000, techniques: ['A', 'B', 'C', 'D'].map((id) => technique(id)) })
  await session.run()
  const ids = session.log.map((e) => e.technique.id)
  expect(ids.length).toBeGreaterThan(20)
  for (let i = 0; i + 4 <= ids.length; i += 4) expect(new Set(ids.slice(i, i + 4)).size).toBe(4)
  ids.slice(1).forEach((id, i) => expect(id).not.toBe(ids[i]))
})

test('a pause does not use up training time and repeats the interrupted phrase', async () => {
  const { session, spoken, now } = setup({}, [
    [700, (s) => s.pause()], // while "A" is spoken
    [60_000, (s) => s.resume()],
  ])
  await session.run()
  expect(spoken.slice(0, 4)).toEqual([START, 'A', 'A', 'はじめ'])
  expect(session.elapsedMs()).toBeLessThan(15_000)
  expect(now()).toBeGreaterThan(60_000)
})

test('skip goes on with the next technique, also from a pause', async () => {
  const { session } = setup({ durationMs: 8000, techniques: [technique('A'), technique('B')] }, [
    [2000, (s) => s.pause()],
    [3000, (s) => s.skip()],
  ])
  await session.run()
  expect(session.log).toHaveLength(1)
})

test('stop ends the session at once', async () => {
  const { session, spoken } = setup({ durationMs: 600_000 }, [[5000, (s) => s.stop()]])
  await session.run()
  expect(spoken).not.toContain(END)
  expect(session.elapsedMs()).toBeLessThan(6000)
})
