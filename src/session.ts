import { japaneseNumber, romajiToKana } from './japanese'
import type { Category, Technique } from './model'

export type Phrase = { lang: 'de'; text: string } | { lang: 'ja'; text: string; fallback: string }

export interface Speaker {
  /** Resolves when the phrase was spoken or cancelled. */
  speak(phrase: Phrase): Promise<void>
  cancel(): void
}

export interface Clock {
  now(): number
  sleep(ms: number): Promise<void>
}

export type Phase = 'start' | 'ready' | 'work' | 'mawate' | 'side' | 'done'

export interface SessionState {
  phase: Phase
  paused: boolean
  technique?: Technique
  /** Number of the current set of this technique, from 1. */
  set: number
  side: 1 | 2
  /** Current repetition, 0 before the first one. */
  count: number
}

export interface LogEntry {
  technique: Technique
  sets: number
}

export interface SessionOptions {
  category: Category
  techniques: Technique[]
  durationMs: number
  repeatProbability: number
  speaker: Speaker
  onChange?: (state: SessionState) => void
  clock?: Clock
  random?: () => number
}

const de = (text: string): Phrase => ({ lang: 'de', text })
const ja = (text: string, fallback: string): Phrase => ({ lang: 'ja', text, fallback })

export function techniquePhrase(t: Technique): Phrase {
  return ja(t.spoken?.trim() || romajiToKana(t.name), t.name)
}

export const HAJIME = ja('はじめ', 'Hadschime')
export const YAME = ja('やめ', 'Jame')
export const MAWATE = ja('まわって', 'Mawatte')
/** For testing the voice before a session. */
export const VOICE_TEST = ja('いち、に、さん', 'Itschi, Ni, Sann')
// What a German voice should read when the device has no Japanese voice.
const NUMBER_FALLBACK = ['Itschi', 'Ni', 'Sann', 'Schi', 'Go', 'Rokku', 'Schitschi', 'Hatschi', 'Ku', 'Dschu']

const TURN_MS = 1500
const TICK_MS = 50

const browserClock: Clock = {
  now: () => performance.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}

/** Thrown inside the session to leave the current technique or the whole session. */
class Leave extends Error {}

/**
 * Runs one training session. Techniques come in random order, and none comes again before all others had
 * their turn. When the time is up, the current set is finished first.
 */
export class TrainingSession {
  readonly log: LogEntry[] = []
  private state: SessionState = { phase: 'start', paused: false, set: 1, side: 1, count: 0 }
  private readonly clock: Clock
  private readonly random: () => number
  private startedAt = 0
  private pausedMs = 0
  private pausedAt?: number
  private pauses = 0
  private skipping = false
  private stopped = false
  private bag: Technique[] = []
  private last?: Technique

  constructor(private readonly options: SessionOptions) {
    this.clock = options.clock ?? browserClock
    this.random = options.random ?? Math.random
    this.startedAt = this.clock.now()
  }

  /** Training time so far, without pauses. */
  elapsedMs(): number {
    return (this.pausedAt ?? this.clock.now()) - this.startedAt - this.pausedMs
  }

  remainingMs(): number {
    return Math.max(0, this.options.durationMs - this.elapsedMs())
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

  /** Goes on with the next technique. */
  skip(): void {
    if (!this.state.technique) return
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
    if (this.options.techniques.length === 0) throw new Error('No techniques to train')
    await this.guard(() => this.say(de('Das Training beginnt.')))
    while (!this.stopped && this.remainingMs() > 0) {
      this.skipping = false
      const technique = this.next()
      await this.guard(() => this.practise(technique))
    }
    if (!this.stopped) await this.guard(() => this.say(de('Das Training ist beendet.')))
    this.update({ phase: 'done', paused: false })
  }

  private async guard(action: () => Promise<void>): Promise<void> {
    try {
      await action()
    } catch (e) {
      if (!(e instanceof Leave)) throw e
    }
  }

  private next(): Technique {
    if (this.bag.length === 0) {
      this.bag = [...this.options.techniques]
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

  private async practise(technique: Technique): Promise<void> {
    const { category, repeatProbability } = this.options
    this.update({ phase: 'ready', technique, set: 1, side: 1, count: 0 })
    await this.say(techniquePhrase(technique))
    const entry: LogEntry = { technique, sets: 0 }
    for (let set = 1; ; set++) {
      this.update({ phase: 'ready', set, side: 1, count: 0 })
      if (set > 1) await this.say(de('Noch ein Satz.'))
      await this.wait(category.pauseSeconds * 1000)
      await this.performSet(technique)
      if (entry.sets++ === 0) this.log.push(entry)
      if (this.remainingMs() <= 0 || this.random() >= repeatProbability) return
    }
  }

  private async performSet(technique: Technique): Promise<void> {
    await this.say(HAJIME)
    for (const side of technique.twoSided ? ([1, 2] as const) : ([1] as const)) {
      if (side === 2) {
        this.update({ phase: 'side', side, count: 0 })
        await this.say(de('Seitenwechsel.'))
        await this.wait(this.options.category.pauseSeconds * 1000)
      }
      await this.count(technique)
      if (technique.mawate) {
        this.update({ phase: 'mawate', count: 0 })
        await this.say(MAWATE)
        await this.wait(TURN_MS)
        await this.count(technique)
      }
    }
    await this.say(YAME)
  }

  private async count(technique: Technique): Promise<void> {
    const { repetitions } = this.options.category
    for (let n = 1; n <= repetitions; n++) {
      const end = this.elapsedMs() + technique.seconds * 1000
      this.update({ phase: 'work', count: n })
      if (repetitions > 1) await this.say(ja(japaneseNumber(n), NUMBER_FALLBACK[n - 1] ?? String(n)))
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
      await this.clock.sleep(this.pausedAt === undefined ? Math.min(TICK_MS, left) : TICK_MS)
    }
  }

  private update(change: Partial<SessionState>): void {
    this.state = { ...this.state, ...change }
    this.options.onChange?.(this.state)
  }
}
