import { japaneseNumber } from './japanese'
import type { Catalog } from './model'
import { HAJIME, MAWATE, techniquePhrase, YAME, VOICE_TEST } from './session'

/** Every Japanese text that the app can say with this catalog. voice/generate.py records them. */
export function japanesePhrases(catalog: Catalog): string[] {
  const numbers = Math.max(3, ...catalog.categories.map((c) => c.repetitions))
  return [
    ...new Set([
      ...[HAJIME, YAME, MAWATE, VOICE_TEST].map((p) => p.text),
      ...Array.from({ length: numbers }, (_, i) => japaneseNumber(i + 1)),
      ...catalog.techniques.map((t) => techniquePhrase(t).text),
    ]),
  ]
}
