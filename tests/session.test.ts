import { expect, test } from 'vitest'
import type { Category, PartnerOrder, Technique } from '../src/model'
import { ORDER_ANNOUNCEMENTS, planSchedule, TrainingSession, type Block, type CategoryOptions, type Phrase, type ProgramOptions } from '../src/session'

const category: Category = { id: 'c', name: 'C', repetitions: 2, repeatProbability: 0, pauseSeconds: 3 }
const technique = (id: string, part: Partial<Technique> = {}): Technique => ({
  id, name: id, spoken: id, categoryId: 'c', beltId: 'b', seconds: 2, ...part,
})

/** Runs on simulated time. `at` calls an action once that much time has passed. */
function setup(options: Partial<CategoryOptions> | (Partial<CategoryOptions> & Pick<ProgramOptions, 'program' | 'schedule'>), at: [ms: number, action: (s: TrainingSession) => void][] = []) {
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
const YOI = 'ようい'
const END = 'Das Training ist beendet.'

test('announces, counts and finishes the set after the time is up', async () => {
  const { session, spoken, times } = setup({})
  await session.run()
  expect(spoken).toEqual([START, YOI, 'A', 'いち', 'に', 'やめ', END])
  expect(times[4] - times[3]).toBe(3000)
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
  expect(spoken.slice(3, -1)).toEqual(['いち', 'に', 'はんたい', 'いち', 'に', 'やめ'])
})

test('mawate gets the full count in both directions and turns once more before the end', async () => {
  const { session, spoken, times } = setup({ techniques: [technique('A', { direction: 'mawate' })] })
  await session.run()
  expect(spoken.slice(3, -1)).toEqual(['いち', 'に', 'まわって', 'いち', 'に', 'まわって', 'やめ'])
  // 500 ms for speaking, then a short pause.
  expect(times[9] - times[8]).toBe(2000)
})

test('zenshin kotai counts forwards and backwards', async () => {
  const { session, spoken } = setup({ techniques: [technique('A', { direction: 'zenshinKotai' })] })
  await session.run()
  expect(spoken.slice(3, -1)).toEqual(['いち', 'に', 'こうたい', 'いち', 'に', 'やめ'])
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
  expect(times[12] - times[3]).toBeCloseTo(9.75 * 550, -2)
})

test('a single repetition starts with hajime instead of a count', async () => {
  const { session, spoken } = setup({ category: { ...category, repetitions: 1 } })
  await session.run()
  expect(spoken).toEqual([START, YOI, 'A', 'はじめ', 'やめ', END])
})

test('repeats sets with the configured probability, until the time is up', async () => {
  const draws = [0.2, 0.8]
  const once = setup({ durationMs: 20_000, repeatProbability: 0.5, random: () => draws.shift() ?? 0.8 })
  await once.session.run()
  expect(once.session.log[0].sets).toBe(2)
  expect(once.spoken.filter((s) => s === 'もういっかい')).toHaveLength(1)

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
    [2700, (s) => s.pause()], // while "A" is spoken
    [60_000, (s) => s.resume()],
  ])
  await session.run()
  expect(spoken.slice(0, 5)).toEqual([START, YOI, 'A', 'A', 'いち'])
  expect(session.elapsedMs()).toBeLessThan(15_000)
  expect(now()).toBeGreaterThan(60_000)
})

test('skip goes on with the next technique, also from a pause', async () => {
  const { session } = setup({ durationMs: 8000, techniques: [technique('A'), technique('B')] }, [
    [4000, (s) => s.pause()],
    [5000, (s) => s.skip()],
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

test('rests after a technique, then gets ready for the next one', async () => {
  const { session, spoken, times } = setup({ durationMs: 20_000, techniques: [technique('A'), technique('B')] })
  await session.run()
  const yame = spoken.indexOf('やめ')
  expect(spoken.slice(yame, yame + 2)).toEqual(['やめ', YOI])
  expect(times[yame + 1] - times[yame]).toBe(4500)
  expect(times[yame + 2] - times[yame + 1]).toBe(2000)
  expect(spoken[1]).toBe(YOI)
})

const breaks = { everyMs: 60_000, lengthMs: 30_000 }

test('takes breathing breaks after the current set', async () => {
  const { session, spoken, times } = setup({ durationMs: 260_000, breaks, repeatProbability: 0.9, random: () => 0 })
  await session.run()
  const starts = spoken.flatMap((s, i) => (s === 'しんこきゅう' ? [i] : []))
  expect(starts).toHaveLength(2)
  for (const i of starts) {
    expect(spoken[i - 1]).toBe('やめ')
    expect(spoken.slice(i + 1, i + 4)).toEqual(['やめ', YOI, 'A'])
    expect(times[i + 1] - times[i]).toBe(30_000)
  }
  expect(times[starts[0]]).toBeGreaterThanOrEqual(60_000)
  expect(times[starts[0]]).toBeLessThan(80_000)
  expect(times[starts[1]] - times[starts[0]]).toBeGreaterThanOrEqual(90_000)
})

test('takes no break that would last until the end', async () => {
  const { session, spoken } = setup({ durationMs: 110_000, breaks })
  await session.run()
  expect(spoken).not.toContain('しんこきゅう')
})

test('a break can be skipped', async () => {
  const { session, spoken, times } = setup({ durationMs: 200_000, breaks }, [[80_000, (s) => s.skip()]])
  await session.run()
  const i = spoken.indexOf('しんこきゅう')
  expect(spoken[i + 1]).toBe(YOI)
  expect(times[i + 1]).toBeLessThan(81_000)
})

test('gives more time after the first two counts, on each side', async () => {
  const { session, spoken, times } = setup({
    category: { ...category, repetitions: 4 },
    techniques: [technique('A', { direction: 'twoSided' })],
  })
  await session.run()
  const ones = spoken.flatMap((s, i) => (s === 'いち' ? [i] : []))
  expect(ones).toHaveLength(2)
  for (const i of ones) expect([0, 1, 2, 3].map((n) => times[i + n + 1] - times[i + n])).toEqual([3000, 2500, 2000, 2000])
})

test('the pace stretches repetitions, also uncounted ones', async () => {
  const counted = setup({ category: { ...category, repetitions: 3 }, pace: 2 })
  await counted.session.run()
  const i = counted.spoken.indexOf('さん')
  expect(counted.times[i + 1] - counted.times[i]).toBe(4000)

  const kata = setup({ category: { ...category, repetitions: 1 }, pace: 1.5 })
  await kata.session.run()
  const h = kata.spoken.indexOf('はじめ')
  expect(kata.times[h + 1] - kata.times[h]).toBe(3000)
})

test('a single repetition on two sides starts with hajime on each side', async () => {
  const { session, spoken } = setup({ category: { ...category, repetitions: 1 }, techniques: [technique('A', { direction: 'twoSided' })] })
  await session.run()
  expect(spoken.slice(3, -1)).toEqual(['はじめ', 'はんたい', 'はじめ', 'やめ'])
})

test('partner exercises cover every side and partner in the chosen order', async () => {
  const PARTNER = 'Partnerwechsel.'
  const partner = (order: PartnerOrder): Category => ({
    ...category,
    type: 'partner',
    orderChances: { sides: 0, partners: 0, alternating: 0, [order]: 100 },
    defaultDirection: 'twoSided',
  })
  const run = async (c: Category) => {
    const attacks: string[] = []
    const { session, spoken } = setup({
      category: c,
      durationMs: 15_000,
      onChange: (s) => {
        if (s.phase !== 'work') return
        const attack = `${s.attack!.partner} ${s.attack!.side} ${s.count}`
        if (attacks.at(-1) !== attack) attacks.push(attack)
      },
    })
    await session.run()
    return { spoken: spoken.slice(7, -4), attacks }
  }
  const sides = await run(partner('sides'))
  expect(sides.spoken).toEqual(['いち', 'に', 'はんたい', 'いち', 'に', PARTNER, 'いち', 'に', 'はんたい', 'いち', 'に'])
  expect(sides.attacks.filter((a) => a.endsWith('1'))).toEqual(['A right 1', 'A left 1', 'B right 1', 'B left 1'])

  const partners = await run(partner('partners'))
  expect(partners.spoken).toEqual(['いち', 'に', PARTNER, 'いち', 'に', PARTNER, 'はんたい', 'いち', 'に', PARTNER, 'いち', 'に'])
  expect(partners.attacks.filter((a) => a.endsWith('1'))).toEqual(['A right 1', 'B right 1', 'A left 1', 'B left 1'])

  const alternating = await run(partner('alternating'))
  expect(alternating.spoken).toEqual(['いち', 'に', 'さん', 'し', PARTNER, 'いち', 'に', 'さん', 'し'])
})

test('a kata starts with its ceremony and ignores repetitions', async () => {
  const { session, spoken, times } = setup({ category: { ...category, type: 'kata', repetitions: 5 }, techniques: [technique('A', { direction: 'twoSided' })] })
  await session.run()
  expect(spoken).toEqual([START, YOI, 'A', 'きをつけ', 'れい', 'かまえ', 'はじめ', 'やめ', END])
  // Speaking takes 500 ms here.
  expect([3, 4, 5].map((i) => times[i + 1] - times[i] - 500)).toEqual([2000, 3000, 3000])
})

test('a partner session draws one order and keeps it', async () => {
  const draws = [0.99]
  const { session, spoken } = setup({
    category: { ...category, type: 'partner', orderChances: { sides: 50, partners: 40, alternating: 10 } },
    durationMs: 120_000,
    random: () => draws.shift() ?? 0,
  })
  await session.run()
  expect(session.order).toBe('alternating')
  expect(spoken.slice(0, 6)).toEqual([START, ORDER_ANNOUNCEMENTS.alternating.text, 'きをつけ', 'おたがいにれい', 'かまえ', YOI])
  expect(spoken.slice(-4)).toEqual(['やめ', 'きをつけ', 'おたがいにれい', END])
  expect(spoken.filter((p) => p === 'おたがいにれい')).toHaveLength(2)
  expect(spoken.filter((p) => p === ORDER_ANNOUNCEMENTS.alternating.text)).toHaveLength(1)
  const sets = spoken.filter((p) => p === 'やめ').length
  expect(sets).toBeGreaterThan(1)
  expect(spoken.filter((p) => p === 'Partnerwechsel.')).toHaveLength(sets)
  expect(spoken).not.toContain('はんたい')
})

test('a free partner exercise is one round between two greetings', async () => {
  const { session, spoken, times } = setup({
    category: { ...category, type: 'free', repetitions: 5 },
    techniques: [technique('A', { seconds: 60, direction: 'twoSided' })],
    durationMs: 30_000,
    pace: 2,
  })
  await session.run()
  expect(spoken).toEqual([START, 'きをつけ', 'おたがいにれい', 'かまえ', YOI, 'A', 'はじめ', 'やめ', 'きをつけ', 'おたがいにれい', END])
  expect(times[7] - times[6]).toBe(60_000)
})

test('partners also greet each other after skipping the last technique, but not after stopping', async () => {
  const options = { category: { ...category, type: 'free' as const }, techniques: [technique('A', { seconds: 60 })], durationMs: 30_000 }
  const skipped = setup(options, [[40_000, (s) => s.skip()]])
  await skipped.session.run()
  expect(skipped.spoken.slice(-4)).toEqual(['はじめ', 'きをつけ', 'おたがいにれい', END])
  const stopped = setup(options, [[40_000, (s) => s.stop()]])
  await stopped.session.run()
  expect(stopped.spoken.at(-1)).toBe('はじめ')
})

const fixed: Category = { ...category, id: 'fixed', name: 'Kumite', type: 'partner' }
const free: Category = { ...category, id: 'free', name: 'Jiyu', type: 'free' }
const blocks: Block[] = [
  { category, techniques: [technique('A'), technique('B')] },
  { category: fixed, techniques: [technique('P')], order: 'sides' },
  { category: free, techniques: [technique('F')] },
  { category: { ...category, id: 'last', name: 'Kihon' }, techniques: [technique('Z')] },
]

test('a program runs all categories once, with one greeting around neighbouring partner exercises', async () => {
  const schedule = await planSchedule({ program: blocks }, () => 500)
  const { session, spoken, now } = setup({ program: blocks, schedule, repeatProbability: 0.9 })
  await session.run()
  const count = ['いち', 'に']
  expect(spoken).toEqual([
    START,
    ...['し', YOI, 'A', ...count, 'やめ', YOI, 'B', ...count, 'やめ'],
    ...['くみて', ORDER_ANNOUNCEMENTS.sides.text, 'きをつけ', 'おたがいにれい', 'かまえ', YOI, 'P'],
    ...[...count, 'はんたい', ...count, 'Partnerwechsel.', ...count, 'はんたい', ...count, 'やめ'],
    ...['じゆ', YOI, 'F', 'はじめ', 'やめ', 'きをつけ', 'おたがいにれい'],
    ...['きほん', YOI, 'Z', ...count, 'やめ', END],
  ].map((p) => (p === 'し' ? 'c' : p)))
  expect(session.log.map((e) => [e.technique.id, e.sets])).toEqual(['A', 'B', 'P', 'F', 'Z'].map((id) => [id, 1]))
  expect(schedule.totalMs).toBe(now())
  expect(schedule.starts).toEqual(session.starts)
})

test('the schedule includes breaks and speed, and skipped techniques shorten the remaining time', async () => {
  const breaks = { everyMs: 20_000, lengthMs: 60_000 }
  const plain = await planSchedule({ program: blocks }, () => 500)
  const paused = await planSchedule({ program: blocks, breaks }, () => 500)
  expect(paused.totalMs).toBeGreaterThan(plain.totalMs + 60_000)
  expect((await planSchedule({ program: blocks, pace: 2 }, () => 500)).totalMs).toBeGreaterThan(plain.totalMs)

  const remaining: number[] = []
  const { session } = setup({ program: blocks, schedule: plain }, [
    [plain.starts[0] + 2500, (s) => s.skip()],
    [plain.starts[0] + 2700, (s) => remaining.push(s.remainingMs())],
  ])
  await session.run()
  expect(Math.abs(remaining[0] - (plain.totalMs - plain.starts[1]))).toBeLessThan(1000)
  expect(session.remainingMs()).toBe(0)
})

test('a stopped program ends at once', async () => {
  const schedule = await planSchedule({ program: blocks }, () => 500)
  const { session, spoken } = setup({ program: blocks, schedule }, [[schedule.starts[2] + 5000, (s) => s.stop()]])
  await session.run()
  expect(session.log.map((e) => e.technique.id)).toEqual(['A', 'B'])
  expect(spoken).not.toContain(END)
})

test('a target time gives techniques of any length about the same time, at any speed', async () => {
  const run = async (part: Partial<Technique>, pace = 1) => {
    const { session, spoken, times } = setup({ category: { ...category, targetSeconds: 30, pauseSeconds: 0 }, techniques: [technique('A', part)], pace })
    await session.run()
    const work = (times[spoken.indexOf('やめ')] - times[3]) / 1000
    return [session.repetitions(technique('A', part)), work]
  }
  expect(await run({ seconds: 1 })).toEqual([29, 29.75])
  expect(await run({ seconds: 10 })).toEqual([2, 27.5])
  expect(await run({ seconds: 1 }, 2)).toEqual([14, 29.5])
  // 35 s are closer to 30 s than a single repetition of 12.7 s would be.
  expect((await run({ seconds: 12.7 }))[0]).toBe(2)
  // Both sides together, plus the "Hantai" between them.
  expect(await run({ seconds: 1, direction: 'twoSided' })).toEqual([14, 30])
  expect((await run({ seconds: 40 }))[0]).toBe(1)
})

test('gives a different hint before each set until none is left', async () => {
  const hints = ['Tipp 1', 'Tipp 2', 'Tipp 3']
  const options = { durationMs: 120_000, repeatProbability: 0.9, techniques: [technique('A', { hints })] }
  const { session, spoken } = setup({ ...options, hints: true, random: () => 0.5 })
  await session.run()
  const given = spoken.filter((s) => hints.includes(s))
  expect([...given].sort()).toEqual(hints)
  expect(spoken.slice(0, 5)).toEqual([START, YOI, 'A', given[0], 'いち'])
  const second = spoken.indexOf('もういっかい')
  expect(spoken.slice(second, second + 3)).toEqual(['もういっかい', given[1], 'いち'])
  // The fourth set has no hint any more.
  expect(spoken.filter((s) => s === 'もういっかい').length).toBeGreaterThan(3)

  const without = setup(options)
  await without.session.run()
  expect(without.spoken).not.toContain('Tipp 1')
})

test('a program gives hints, and its schedule includes them', async () => {
  const program: Block[] = [{ category, techniques: [technique('A', { hints: ['Tipp'] }), technique('B')] }]
  const plain = await planSchedule({ program }, () => 500)
  const schedule = await planSchedule({ program, hints: true }, () => 500)
  expect(schedule.totalMs - plain.totalMs).toBe(1200)
  const { session, spoken, now } = setup({ program, schedule, hints: true })
  await session.run()
  expect(spoken.filter((s) => s === 'Tipp')).toHaveLength(1)
  expect(now()).toBe(schedule.totalMs)
})
