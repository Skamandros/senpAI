import { japaneseNumber, romajiToKana } from './japanese'
import { countOf, directionOf, hasPartner, LEAD_IN, pickOrder, type Category, type PartnerOrder, type Technique } from './model'

export type Phrase = { lang: 'de'; text: string } | { lang: 'ja'; text: string; fallback: string; fast?: boolean }

export interface Speaker {
  /** Resolves when the phrase was spoken or cancelled. */
  speak(phrase: Phrase): Promise<void>
  cancel(): void
}

export interface Clock {
  now(): number
  sleep(ms: number): Promise<void>
  /** How often a wait checks for a pause or a skip. */
  tickMs?: number
}

export type Phase = 'start' | 'category' | 'yoi' | 'ready' | 'hint' | 'work' | 'mawate' | 'kotai' | 'side' | 'partner' | 'kiotsuke' | 'rei' | 'otagainirei' | 'kamae' | 'rest' | 'break' | 'done'

export interface Attack {
  partner: 'A' | 'B'
  side: 'right' | 'left'
}

export interface SessionState {
  phase: Phase
  paused: boolean
  technique?: Technique
  /** Number of the current set of this technique, from 1. */
  set: number
  side: 1 | 2
  /** Who attacks with which side, in partner exercises. */
  attack?: Attack
  /** Current repetition, 0 before the first one. */
  count: number
  /** The advice for this set, in the phase 'hint'. */
  hint?: string
}

export interface LogEntry {
  technique: Technique
  sets: number
}

interface CommonOptions {
  /** Factor for the time of a repetition: 1 is the minimum time that is set for a technique. */
  pace?: number
  /** Breathing breaks. They count towards the duration of the session. */
  breaks?: { everyMs: number; lengthMs: number }
  /** Gives a random hint before each set, as long as the technique has one left. */
  hints?: boolean
  speaker: Speaker
  onChange?: (state: SessionState) => void
  clock?: Clock
  random?: () => number
}

/** Random techniques of one category until the time is up. */
export interface CategoryOptions extends CommonOptions {
  category: Category
  techniques: Technique[]
  durationMs: number
  repeatProbability: number
}

/** The part of a program with the techniques of one category. */
export interface Block {
  category: Category
  techniques: Technique[]
  /** For fixed partner exercises. */
  order?: PartnerOrder
}

/** When things happen in a program, in training time. */
export interface Schedule {
  totalMs: number
  /** Start of each technique. */
  starts: number[]
}

/** Every technique of the given blocks once, in this order. */
export interface ProgramOptions extends CommonOptions {
  program: Block[]
  schedule: Schedule
}

export type SessionOptions = CategoryOptions | ProgramOptions

const de = (text: string): Phrase => ({ lang: 'de', text })
const ja = (text: string, fallback: string): Phrase => ({ lang: 'ja', text, fallback })

/** Techniques and categories are announced by their name. */
export function namePhrase(t: { name: string; spoken?: string }): Phrase {
  return ja(t.spoken?.trim() || romajiToKana(t.name), t.name)
}

/** Line breaks and extra spaces do not change how a hint sounds. */
export function hintPhrase(hint: string): Phrase {
  return de(hint.trim().replace(/\s+/g, ' '))
}

export const HAJIME = ja('はじめ', 'Hadschime')
export const YAME = ja('やめ', 'Jame')
export const MAWATE = ja('まわって', 'Mawatte')
export const KOTAI = ja('こうたい', 'Kootai')
export const HANTAI = ja('はんたい', 'Hantai')
export const YOI = ja('ようい', 'Joi')
export const AGAIN = ja('もういっかい', 'Moo ikkai')
export const BREATHE = ja('しんこきゅう', 'Schin kokjuu')
export const KI_O_TSUKE = ja('きをつけ', 'Ki o tske')
export const REI = ja('れい', 'Reh')
/** "Bow to each other", for partners. */
export const OTAGAI_NI_REI = ja('おたがいにれい', 'Otagai ni reh')
export const KAMAE = ja('かまえ', 'Kamae')
/** Not called "kōtai", because that sounds like the command for going backwards. */
export const PARTNER_CHANGE = de('Partnerwechsel.')
export const BEGIN = de('Das Training beginnt.')
/** Said once at the start of a partner session, so that nobody has to look at the phone. */
export const ORDER_ANNOUNCEMENTS: Record<PartnerOrder, Phrase> = {
  sides: de('Partner A greift erst rechts an, dann links. Danach greift Partner B an.'),
  partners: de('Erst greifen beide Partner nacheinander rechts an, dann beide links.'),
  alternating: de('Partner A wechselt nach jedem Angriff die Seite. Danach greift Partner B an.'),
}
export const END = de('Das Training ist beendet.')
/** For testing the voices before a session. */
export const VOICE_TEST_GERMAN = de('Ich zähle für dich.')
export const VOICE_TEST = ja('いち、に、さん', 'Itschi, Ni, Sann')
// What a German voice should read when the device has no Japanese voice.
const NUMBER_FALLBACK = ['Itschi', 'Ni', 'Sann', 'Schi', 'Go', 'Rokku', 'Schitschi', 'Hatschi', 'Ku', 'Dschu']

function numberPhrase(n: number, fast: boolean): Phrase {
  return { lang: 'ja', text: japaneseNumber(n), fallback: NUMBER_FALLBACK[n - 1] ?? String(n), fast }
}

/** The turns of a partner exercise, each with the commands that lead to it. */
const PARTNER_TURNS: Record<PartnerOrder, { attack: Attack; cues: ('partner' | 'side')[] }[]> = {
  sides: [
    { attack: { partner: 'A', side: 'right' }, cues: [] },
    { attack: { partner: 'A', side: 'left' }, cues: ['side'] },
    { attack: { partner: 'B', side: 'right' }, cues: ['partner'] },
    { attack: { partner: 'B', side: 'left' }, cues: ['side'] },
  ],
  partners: [
    { attack: { partner: 'A', side: 'right' }, cues: [] },
    { attack: { partner: 'B', side: 'right' }, cues: ['partner'] },
    { attack: { partner: 'A', side: 'left' }, cues: ['partner', 'side'] },
    { attack: { partner: 'B', side: 'left' }, cues: ['partner'] },
  ],
  alternating: [
    { attack: { partner: 'A', side: 'right' }, cues: [] },
    { attack: { partner: 'B', side: 'right' }, cues: ['partner'] },
  ],
}

/** Bow and stance before a Kata, with the pause after each command. */
const KATA_OPENING = [
  { phase: 'kiotsuke', phrase: KI_O_TSUKE, pauseMs: 2000 },
  { phase: 'rei', phrase: REI, pauseMs: 3000 },
  { phase: 'kamae', phrase: KAMAE, pauseMs: 3000 },
] as const
/** The same between partners, at the start of the session. */
const PARTNER_OPENING = KATA_OPENING.map((step) =>
  step.phase === 'rei' ? { ...step, phase: 'otagainirei' as const, phrase: OTAGAI_NI_REI } : step,
)
/** The bow between partners at the end. */
const PARTNER_CLOSING = PARTNER_OPENING.slice(0, 2)

const TURN_MS = 1500
/** Between "Yame" and "Yoi" for the next technique. */
const REST_MS = 4000
/** Between two commands. */
const SHORT_MS = 1500
/** A break is only worth it if at least this much time is left for training after it. */
export const MIN_AFTER_BREAK_MS = 30_000
/** Between the announcement and a hint. */
const HINT_MS = 700
const TICK_MS = 50
/** Below this time per repetition, numbers are spoken in a shorter form. */
const FAST_BELOW_SECONDS = 1

const browserClock: Clock = {
  now: () => performance.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}

/** Thrown inside the session to leave the current technique or the whole session. */
class Leave extends Error {}

/**
 * Runs one training session: either a program, or techniques of one category in random order, where none comes
 * again before all others had their turn. When the time is up or a break is due, the current set is finished first.
 */
export class TrainingSession {
  readonly log: LogEntry[] = []
  private state: SessionState = { phase: 'start', paused: false, set: 1, side: 1, count: 0 }
  private readonly clock: Clock
  private readonly random: () => number
  /** The current one. It only changes in a program. */
  category: Category
  /** For fixed partner exercises, the same for the whole category. */
  order?: PartnerOrder
  /** When the techniques of a program started so far. */
  readonly starts: number[] = []
  private startedAt = 0
  private pausedMs = 0
  private pausedAt?: number
  private pauses = 0
  private skipping = false
  private stopped = false
  private bag: Technique[] = []
  private last?: Technique
  private lastBreakMs = 0
  private breakEndMs = 0

  constructor(private readonly options: SessionOptions) {
    this.clock = options.clock ?? browserClock
    this.random = options.random ?? Math.random
    if ('program' in options) {
      if (options.program.length === 0) throw new Error('No techniques to train')
      ;({ category: this.category, order: this.order } = options.program[0])
    } else {
      if (options.techniques.length === 0) throw new Error('No techniques to train')
      this.category = options.category
      if (this.category.type === 'partner') this.order = pickOrder(this.category, this.random())
    }
    this.startedAt = this.clock.now()
  }

  /** How many techniques a program has. */
  get techniqueCount(): number | undefined {
    return 'program' in this.options ? this.options.program.reduce((sum, b) => sum + b.techniques.length, 0) : undefined
  }

  /** How far one count of this technique goes. */
  repetitions(technique: Technique): number {
    return countOf(this.category, technique, this.order, this.options.pace)
  }

  /** Training time so far, without pauses. */
  elapsedMs(): number {
    return (this.pausedAt ?? this.clock.now()) - this.startedAt - this.pausedMs
  }

  remainingMs(): number {
    if (!('program' in this.options)) return Math.max(0, this.options.durationMs - this.elapsedMs())
    const { totalMs, starts } = this.options.schedule
    // Measured from the current technique, so that skipped ones do not count any more.
    const current = this.starts.length - 1
    return Math.max(0, current < 0 ? totalMs - this.elapsedMs() : totalMs - starts[current] - (this.elapsedMs() - this.starts[current]))
  }

  /** Time until the current breathing break ends. */
  breakRemainingMs(): number {
    return Math.max(0, this.breakEndMs - this.elapsedMs())
  }

  pause(): void {
    if (this.pausedAt !== undefined || this.stopped || this.state.phase === 'done') return
    this.pausedAt = this.clock.now()
    this.pauses++
    this.options.speaker.cancel()
    this.update({ paused: true })
  }

  resume(): void {
    if (this.pausedAt === undefined) return
    this.pausedMs += this.clock.now() - this.pausedAt
    this.pausedAt = undefined
    this.update({ paused: false })
  }

  /** Goes on with the next technique, also from a break. */
  skip(): void {
    if (!this.state.technique && this.state.phase !== 'break') return
    this.skipping = true
    this.options.speaker.cancel()
    this.resume()
  }

  stop(): void {
    this.stopped = true
    this.options.speaker.cancel()
    this.resume()
  }

  /** Must be called directly from a tap: phones only allow speech that starts there. */
  async run(): Promise<void> {
    await this.guard(() => this.say(BEGIN))
    if ('program' in this.options) await this.runProgram(this.options.program)
    else await this.runCategory(this.options)
    if (!this.stopped) await this.guard(() => this.say(END))
    this.update({ phase: 'done', paused: false })
  }

  private async runCategory({ techniques, repeatProbability }: CategoryOptions): Promise<void> {
    await this.guard(() => this.meetPartner(true))
    for (let first = true; ; first = false) {
      if (!first) await this.rest()
      if (this.stopped || this.timeUp()) break
      this.skipping = false
      const technique = this.next(techniques)
      await this.guard(() => this.practise(technique, repeatProbability))
    }
    if (hasPartner(this.category)) await this.leavePartner()
  }

  private async runProgram(blocks: Block[]): Promise<void> {
    for (const [i, { category, techniques, order }] of blocks.entries()) {
      if (this.stopped) return
      this.skipping = false
      this.category = category
      this.order = order
      this.update({ phase: 'category', technique: undefined, attack: undefined, count: 0 })
      await this.guard(async () => {
        await this.say(namePhrase(category))
        await this.wait(SHORT_MS)
        // Partners greet each other once around neighbouring categories.
        await this.meetPartner(i === 0 || !hasPartner(blocks[i - 1].category))
      })
      const last = i === blocks.length - 1
      const leaves = hasPartner(category) && (last || !hasPartner(blocks[i + 1].category))
      for (const [j, technique] of techniques.entries()) {
        if (this.stopped) return
        this.skipping = false
        this.starts.push(this.elapsedMs())
        await this.guard(() => this.practise(technique, 0))
        if (j < techniques.length - 1 || !(last || leaves)) await this.rest()
      }
      if (leaves) {
        await this.leavePartner()
        if (!last && this.breakDue()) await this.takeBreak()
      }
    }
  }

  /** The start of partner exercises. */
  private async meetPartner(greet: boolean): Promise<void> {
    if (this.order) {
      await this.say(ORDER_ANNOUNCEMENTS[this.order])
      await this.wait(SHORT_MS)
    }
    if (greet && hasPartner(this.category)) await this.ceremony(PARTNER_OPENING)
  }

  /** The end of partner exercises. */
  private async leavePartner(): Promise<void> {
    if (this.stopped) return
    const skipped = this.skipping
    this.skipping = false
    if (!skipped) await this.guard(() => this.relax())
    this.skipping = false
    this.update({ technique: undefined, attack: undefined })
    await this.guard(() => this.ceremony(PARTNER_CLOSING))
  }

  private async ceremony(steps: readonly { phase: Phase; phrase: Phrase; pauseMs: number }[]): Promise<void> {
    for (const { phase, phrase, pauseMs } of steps) {
      this.update({ phase })
      await this.say(phrase)
      await this.wait(pauseMs)
    }
  }

  private async guard(action: () => Promise<void>): Promise<void> {
    try {
      await action()
    } catch (e) {
      if (!(e instanceof Leave)) throw e
    }
  }

  private next(techniques: Technique[]): Technique {
    if (this.bag.length === 0) {
      this.bag = [...techniques]
      for (let i = this.bag.length - 1; i > 0; i--) {
        const j = Math.floor(this.random() * (i + 1))
        ;[this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]]
      }
      // The bag is emptied from the end. Avoid the same technique twice in a row across two rounds.
      if (this.bag.length > 1 && this.bag.at(-1) === this.last) this.bag.unshift(this.bag.pop()!)
    }
    this.last = this.bag.pop()!
    return this.last
  }

  /** A program has no time limit. */
  private timeUp(): boolean {
    return !('program' in this.options) && this.remainingMs() <= 0
  }

  private breakDue(): boolean {
    const { breaks } = this.options
    if (!breaks || this.elapsedMs() - this.lastBreakMs < breaks.everyMs) return false
    return 'program' in this.options || this.remainingMs() >= breaks.lengthMs + MIN_AFTER_BREAK_MS
  }

  /** What comes between two techniques: a short rest, or a breathing break if one is due. */
  private async rest(): Promise<void> {
    if (this.stopped || this.timeUp()) return
    const skipped = this.skipping
    this.skipping = false
    if (this.breakDue()) await this.takeBreak()
    else if (!skipped) await this.guard(() => this.relax())
  }

  private async relax(): Promise<void> {
    this.update({ phase: 'rest', count: 0 })
    await this.wait(REST_MS)
  }

  private async takeBreak(): Promise<void> {
    const { lengthMs } = this.options.breaks!
    await this.guard(async () => {
      await this.wait(SHORT_MS)
      this.breakEndMs = this.elapsedMs() + lengthMs
      this.update({ phase: 'break', technique: undefined, count: 0 })
      await this.say(BREATHE)
      await this.wait(this.breakRemainingMs())
      await this.say(YAME)
      await this.wait(SHORT_MS)
    })
    this.lastBreakMs = this.elapsedMs()
  }

  private async practise(technique: Technique, repeatProbability: number): Promise<void> {
    const attack = this.order && PARTNER_TURNS[this.order][0].attack
    this.update({ phase: 'yoi', technique: undefined, set: 1, side: 1, attack, count: 0 })
    await this.say(YOI)
    await this.wait(SHORT_MS)
    this.update({ phase: 'ready', technique })
    await this.say(namePhrase(technique))
    const entry: LogEntry = { technique, sets: 0 }
    const hints = this.options.hints ? [...(technique.hints ?? [])] : []
    for (let set = 1; ; set++) {
      if (set > 1) {
        this.update({ phase: 'rest', count: 0 })
        await this.wait(SHORT_MS)
        this.update({ phase: 'ready', set, side: 1, attack })
        await this.say(AGAIN)
      }
      if (hints.length > 0) await this.giveHint(hints.splice(Math.floor(this.random() * hints.length), 1)[0])
      await this.wait(this.category.pauseSeconds * 1000)
      await this.performSet(technique)
      if (entry.sets++ === 0) this.log.push(entry)
      if (this.timeUp() || this.breakDue() || this.random() >= repeatProbability) return
    }
  }

  /** The hint stays on the screen while everyone gets ready. */
  private async giveHint(hint: string): Promise<void> {
    await this.wait(HINT_MS)
    this.update({ phase: 'hint', hint })
    await this.say(hintPhrase(hint))
  }

  private async performSet(technique: Technique): Promise<void> {
    if (this.order) await this.performWithPartner(technique, this.order)
    else if (this.category.type === 'kata') {
      await this.ceremony(KATA_OPENING)
      await this.count(technique)
    } else await this.performAlone(technique)
    await this.say(YAME)
  }

  private async performWithPartner(technique: Technique, order: PartnerOrder): Promise<void> {
    const { pauseSeconds } = this.category
    for (const { attack, cues } of PARTNER_TURNS[order]) {
      for (const phase of cues) {
        this.update({ phase, attack, count: 0 })
        await this.say(phase === 'partner' ? PARTNER_CHANGE : HANTAI)
      }
      if (cues.length > 0) await this.wait(pauseSeconds * 1000)
      await this.count(technique, order === 'alternating' ? attack : undefined)
    }
  }

  private async performAlone(technique: Technique): Promise<void> {
    await this.count(technique)
    switch (directionOf(technique, this.category)) {
      case 'twoSided':
        this.update({ phase: 'side', side: 2, count: 0 })
        await this.say(HANTAI)
        await this.wait(this.category.pauseSeconds * 1000)
        await this.count(technique)
        break
      case 'mawate':
        await this.turn()
        await this.count(technique)
        // Back to where the technique started.
        await this.turn()
        break
      case 'zenshinKotai':
        this.update({ phase: 'kotai', count: 0 })
        await this.say(KOTAI)
        await this.wait(TURN_MS)
        await this.count(technique)
        break
    }
  }

  private async turn(): Promise<void> {
    this.update({ phase: 'mawate', count: 0 })
    await this.say(MAWATE)
    await this.wait(TURN_MS)
  }

  /** Counts one turn. With `alternating`, the attack changes its side each time, starting with the given one. */
  private async count(technique: Technique, alternating?: Attack): Promise<void> {
    const repetitions = this.repetitions(technique)
    // The duration of a free exercise is the length of the round, so the speed does not apply.
    const seconds = technique.seconds * (this.category.type === 'free' ? 1 : (this.options.pace ?? 1))
    const interval = seconds * 1000
    let end = this.elapsedMs()
    for (let n = 1; n <= repetitions; n++) {
      // Catch up on small delays, so that they do not add up at a fast pace, but never rush after a long one.
      end = Math.max(end, this.elapsedMs() - interval / 2) + interval * (repetitions > 1 ? (LEAD_IN[n - 1] ?? 1) : 1)
      this.update({ phase: 'work', count: n })
      if (alternating) this.update({ attack: { ...alternating, side: n % 2 === 1 ? 'right' : 'left' } })
      await this.say(repetitions > 1 ? numberPhrase(n, seconds < FAST_BELOW_SECONDS) : HAJIME)
      await this.wait(end - this.elapsedMs())
    }
  }

  /** Speaks a phrase, and speaks it again after a pause that cut it off. */
  private async say(phrase: Phrase): Promise<void> {
    let pauses: number
    do {
      pauses = this.pauses
      await this.options.speaker.speak(phrase)
      await this.wait(0)
    } while (pauses !== this.pauses)
  }

  /** Waits for training time to pass, so a pause extends the wait. */
  private async wait(ms: number): Promise<void> {
    const end = this.elapsedMs() + ms
    for (;;) {
      if (this.stopped || this.skipping) throw new Leave()
      const left = end - this.elapsedMs()
      if (this.pausedAt === undefined && left <= 0) return
      const tick = this.clock.tickMs ?? TICK_MS
      await this.clock.sleep(this.pausedAt === undefined ? Math.min(tick, left) : tick)
    }
  }

  private update(change: Partial<SessionState>): void {
    this.state = { ...this.state, ...change }
    this.options.onChange?.(this.state)
  }
}

/** Plays through a program on simulated time, so that the result always matches the real flow. */
export async function planSchedule(
  { program, pace, breaks, hints }: Pick<ProgramOptions, 'program' | 'pace' | 'breaks' | 'hints'>,
  lengthOf: (phrase: Phrase) => number,
): Promise<Schedule> {
  let now = 0
  const pass = async (ms: number) => {
    now += ms
  }
  const session = new TrainingSession({
    program,
    pace,
    breaks,
    hints,
    // Which hints will be given is open, but the same choice each time keeps the result steady.
    random: () => 0.5,
    schedule: { totalMs: 0, starts: [] },
    clock: { now: () => now, sleep: pass, tickMs: Infinity },
    speaker: { speak: (phrase) => pass(lengthOf(phrase)), cancel: () => {} },
  })
  await session.run()
  return { totalMs: now, starts: session.starts }
}
