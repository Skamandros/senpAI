import { toKatakana } from 'wanakana'
import type { Phrase, Speaker } from './session'

// Voices that iOS lists for every language and that are hard to understand. For Japanese and German,
// iOS often lists only these although better ones exist, so then only the language is set.
const POOR_VOICES = /^(eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley)\b/i

const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)

function findVoice(lang: 'ja' | 'de'): SpeechSynthesisVoice | undefined {
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith(lang) && !POOR_VOICES.test(v.name))
  return voices.find((v) => v.localService) ?? voices[0]
}

export function speechSupported(): boolean {
  return 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window
}

/** False only if the device clearly has no Japanese voice. iOS can speak Japanese without listing a voice. */
export function hasJapaneseVoice(): boolean {
  if (!speechSupported()) return false
  const voices = speechSynthesis.getVoices()
  return voices.length === 0 || isIOS() || voices.some((v) => v.lang.toLowerCase().startsWith('ja'))
}

/** The voice of the device. */
class DeviceSpeaker implements Speaker {
  // Keeping the utterance referenced stops browsers from dropping it before its end event.
  private current?: { utterance: SpeechSynthesisUtterance; finish: () => void }

  speak(phrase: Phrase): Promise<void> {
    if (!speechSupported()) return Promise.resolve()
    this.cancel()
    const japanese = phrase.lang === 'ja' && hasJapaneseVoice()
    const lang = japanese ? 'ja' : 'de'
    // In Hiragana, the first syllable of "hachi" can be taken for the particle "wa". Katakana is unambiguous.
    const text = phrase.lang === 'de' ? phrase.text : japanese ? toKatakana(phrase.text) : phrase.fallback
    return new Promise((resolve) => {
      const utterance = new SpeechSynthesisUtterance(text)
      utterance.lang = lang === 'ja' ? 'ja-JP' : 'de-DE'
      if (phrase.lang === 'ja' && phrase.fast) utterance.rate = 1.5
      const voice = findVoice(lang)
      if (voice) utterance.voice = voice
      // The end event is not reliable everywhere, and a session must never hang on it.
      const timer = setTimeout(() => finish(), 2000 + text.length * 200)
      const finish = () => {
        clearTimeout(timer)
        if (this.current?.utterance === utterance) this.current = undefined
        resolve()
      }
      utterance.onend = finish
      utterance.onerror = finish
      this.current = { utterance, finish }
      speechSynthesis.speak(utterance)
    })
  }

  cancel(): void {
    if (!speechSupported()) return
    const { current } = this
    if (current || speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel()
    current?.finish()
  }
}

/** Marks the short form of a number in the index of the recordings, see voice/generate.py. */
const FAST = '#fast'
/** Hints have a folder of their own, because they are only loaded when a training needs them. */
const HINTS = './voice/hints/'

// A very short silent WAV file.
const SILENCE = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAAAAA=='

// voice/generate.py writes MP3 files with constant 64 kbit/s, and WAV files with 16 bits at 24 kHz.
const MP3_BYTES_PER_SECOND = 8000
const WAV_BYTES_PER_SECOND = 48_000

/** Plays the recordings that are made when the site is deployed. The voice of the device is the fallback. */
class AppSpeaker implements Speaker {
  private readonly device = new DeviceSpeaker()
  // One element for all recordings: phones let it play later on once a tap has started it.
  private readonly audio = new Audio()
  private recordings = new Map<string, string>()
  private readonly lengths = new Map<string, number>()
  /** Resolves when all recordings are there, or none could be loaded. */
  readonly loaded: Promise<void>
  private finish?: () => void

  constructor() {
    this.audio.preload = 'auto'
    this.loaded = this.load()
  }

  private async load(): Promise<void> {
    try {
      const response = await fetch('./voice/index.json', { cache: 'no-cache' })
      const index: Record<string, string> = await response.json()
      for (const [text, file] of Object.entries(index)) this.recordings.set(text, `./voice/${file}`)
      // Keep the sounds in memory, so that counting never waits for the network.
      await Promise.all([...this.recordings].filter(([, url]) => !url.startsWith(HINTS)).map(([text]) => this.keep(text)))
    } catch {
      // Without recordings the device speaks as well as it can.
    }
  }

  private async keep(text: string): Promise<void> {
    const url = this.recordings.get(text)
    if (!url || url.startsWith('blob:')) return
    const sound = await fetch(url)
    if (!sound.ok) return
    const blob = await sound.blob()
    this.lengths.set(text, (blob.size / (url.endsWith('.wav') ? WAV_BYTES_PER_SECOND : MP3_BYTES_PER_SECOND)) * 1000)
    this.recordings.set(text, URL.createObjectURL(blob))
  }

  /** Loads the recordings of hints. Until then, they are played over the network. */
  async prepare(phrases: Phrase[]): Promise<void> {
    await this.loaded
    await Promise.allSettled(phrases.map((p) => this.keep(p.text)))
  }

  hasRecordings(): boolean {
    return this.recordings.size > 0
  }

  hasRecording(phrase: Phrase): boolean {
    return this.recordings.has(phrase.text)
  }

  /** In milliseconds. A guess as long as the recording is not loaded. */
  lengthOf(phrase: Phrase): number {
    const fast = phrase.lang === 'ja' && phrase.fast ? this.lengths.get(phrase.text + FAST) : undefined
    return fast ?? this.lengths.get(phrase.text) ?? 300 + phrase.text.length * (phrase.lang === 'ja' ? 130 : 60)
  }

  /** Must be called directly from a tap, before the first recording is played. */
  unlock(): void {
    this.audio.src = SILENCE
    this.audio.play().catch(() => {})
  }

  async speak(phrase: Phrase): Promise<void> {
    const fast = phrase.lang === 'ja' && phrase.fast ? this.recordings.get(phrase.text + FAST) : undefined
    const url = fast ?? this.recordings.get(phrase.text)
    if (!url || !(await this.play(url, this.lengthOf(phrase)))) await this.device.speak(phrase)
  }

  /** Resolves to false if the recording could not be played. */
  private play(url: string, lengthMs: number): Promise<boolean> {
    this.cancel()
    return new Promise((resolve) => {
      const { audio } = this
      let settled = false
      const done = (played: boolean) => {
        // Cancelling also rejects play(), possibly when the next recording has already started.
        if (settled) return
        settled = true
        clearTimeout(timer)
        audio.onended = audio.onerror = null
        this.finish = undefined
        resolve(played)
      }
      const timer = setTimeout(() => done(true), lengthMs * 1.5 + 6000)
      this.finish = () => done(true)
      audio.onended = () => done(true)
      audio.onerror = () => done(false)
      audio.src = url
      audio.play().catch(() => done(false))
    })
  }

  cancel(): void {
    this.device.cancel()
    if (this.finish) {
      this.audio.pause()
      this.finish()
    }
  }
}

/** Shared by all pages, so that the recordings are loaded once. */
export const appSpeaker = new AppSpeaker()
