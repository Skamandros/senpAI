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

export class BrowserSpeaker implements Speaker {
  // Keeping the utterance referenced stops browsers from dropping it before its end event.
  private current?: { utterance: SpeechSynthesisUtterance; finish: () => void }

  speak(phrase: Phrase): Promise<void> {
    if (!speechSupported()) return Promise.resolve()
    this.cancel()
    const japanese = phrase.lang === 'ja' && hasJapaneseVoice()
    const lang = japanese ? 'ja' : 'de'
    const text = phrase.lang === 'ja' && !japanese ? phrase.fallback : phrase.text
    return new Promise((resolve) => {
      const utterance = new SpeechSynthesisUtterance(text)
      utterance.lang = lang === 'ja' ? 'ja-JP' : 'de-DE'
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
