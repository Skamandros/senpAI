import { toHiragana } from 'wanakana'

const ONES = ['', 'いち', 'に', 'さん', 'し', 'ご', 'ろく', 'しち', 'はち', 'く']
const TENS = ['', 'じゅう', 'にじゅう', 'さんじゅう', 'よんじゅう', 'ごじゅう', 'ろくじゅう', 'ななじゅう', 'はちじゅう', 'きゅうじゅう']

/** 1 to 99, in the readings used for counting in the dojo (shi, shichi, ku). */
export function japaneseNumber(n: number): string {
  return TENS[Math.floor(n / 10)] + ONES[n % 10]
}

const MACRONS: Record<string, string> = { ā: 'aa', ī: 'ii', ū: 'uu', ē: 'ei', ō: 'ou' }

/** Japanese voices spell out or mangle Latin letters, so they are given Hiragana instead. */
export function romajiToKana(text: string): string {
  return toHiragana(
    text
      .toLowerCase()
      .normalize('NFC')
      .replace(/[āīūēō]/g, (c) => MACRONS[c])
      .replace(/[-–/]/g, ' '),
  )
}
