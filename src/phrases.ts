import { japaneseNumber } from './japanese'
import { highestCount, type Catalog } from './model'
import {
  AGAIN,
  BEGIN,
  BREATHE,
  END,
  HAJIME,
  HANTAI,
  hintPhrase,
  KAMAE,
  KI_O_TSUKE,
  KOTAI,
  MAWATE,
  namePhrase,
  ORDER_ANNOUNCEMENTS,
  OTAGAI_NI_REI,
  PARTNER_CHANGE,
  REI,
  VOICE_TEST,
  VOICE_TEST_GERMAN,
  YAME,
  YOI,
} from './session'

function numbers(catalog: Catalog): string[] {
  const highest = Math.max(3, ...catalog.categories.map((c) => highestCount(c, catalog.techniques)))
  return Array.from({ length: highest }, (_, i) => japaneseNumber(i + 1))
}

/** Every Japanese text that the app can say with this catalog. voice/generate.py records them. */
export function japanesePhrases(catalog: Catalog): string[] {
  return [
    ...new Set([
      ...[YOI, HAJIME, HANTAI, YAME, AGAIN, BREATHE, MAWATE, KOTAI, KI_O_TSUKE, REI, OTAGAI_NI_REI, KAMAE, VOICE_TEST].map((p) => p.text),
      ...numbers(catalog),
      ...[...catalog.categories, ...catalog.techniques].map((x) => namePhrase(x).text),
    ]),
  ]
}

/** Input for voice/generate.py. Numbers are also recorded in a short form for fast techniques. Hints are German, too, but not known in advance. */
export function recordingList(catalog: Catalog): { phrases: string[]; fast: string[]; german: string[]; hints: string[] } {
  return {
    phrases: japanesePhrases(catalog),
    fast: numbers(catalog),
    german: [BEGIN, ...Object.values(ORDER_ANNOUNCEMENTS), END, PARTNER_CHANGE, VOICE_TEST_GERMAN].map((p) => p.text),
    hints: [...new Set(catalog.techniques.flatMap((t) => t.hints ?? []).map((h) => hintPhrase(h).text))],
  }
}
