import { japaneseNumber } from './japanese'
import type { Catalog } from './model'
import { HAJIME, KOTAI, MAWATE, techniquePhrase, YAME, VOICE_TEST } from './session'

function numbers(catalog: Catalog): string[] {
  const highest = Math.max(3, ...catalog.categories.map((c) => c.repetitions))
  return Array.from({ length: highest }, (_, i) => japaneseNumber(i + 1))
}

/** Every Japanese text that the app can say with this catalog. voice/generate.py records them. */
export function japanesePhrases(catalog: Catalog): string[] {
  return [
    ...new Set([
      ...[HAJIME, YAME, MAWATE, KOTAI, VOICE_TEST].map((p) => p.text),
      ...numbers(catalog),
      ...catalog.techniques.map((t) => techniquePhrase(t).text),
    ]),
  ]
}

/** Input for voice/generate.py. Numbers are also recorded in a short form for fast techniques. */
export function recordingList(catalog: Catalog): { phrases: string[]; fast: string[] } {
  return { phrases: japanesePhrases(catalog), fast: numbers(catalog) }
}
