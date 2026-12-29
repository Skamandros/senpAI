export interface Belt {
  id: string
  name: string
  /** As #rrggbb. */
  color: string
  /** Second colour of a two-coloured belt. */
  color2?: string
}

/** What follows after the full count. A technique has only one of these. */
export const DIRECTIONS = {
  none: 'Keine',
  twoSided: 'Zwei Seiten',
  mawate: 'Mawate',
  zenshinKotai: 'Zenshin-Kotai',
} as const
export type Direction = keyof typeof DIRECTIONS

export interface Category {
  id: string
  name: string
  /** Repetitions per side and direction in one set. 1 means "no counting", e.g. for Kata. */
  repetitions: number
  /** Suggested chance (0 to MAX_REPEAT) that another set of the same technique follows. */
  repeatProbability: number
  /** Time to get ready between the announcement and "Hajime". */
  pauseSeconds: number
  /** For techniques without an own direction. Without it, that is 'none'. */
  defaultDirection?: Direction
}

export interface Technique {
  id: string
  name: string
  /** Optional Japanese spelling for the voice. Without it, the name is converted to Hiragana. */
  spoken?: string
  categoryId: string
  /** Minimum belt. */
  beltId: string
  /** Minimum time for one proper repetition. A session can be slower. */
  seconds: number
  /** Overrides the default of the category. */
  direction?: Direction
}

export interface Catalog {
  version: 1
  /** Ordered from lowest to highest rank. */
  belts: Belt[]
  categories: Category[]
  techniques: Technique[]
}

/** CSS background that shows a belt, with two colours split lengthwise. */
export function beltBackground({ color, color2 }: Belt): string {
  return color2 ? `linear-gradient(${color} 50%, ${color2} 50%)` : color
}

export const MAX_REPEAT = 0.9

/** Slider positions for the duration of one repetition: fine for single techniques, coarse for Kata. */
export const SECOND_STEPS = [
  0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 6, 7, 8, 9, 10, 12, 15, 20, 25, 30, 40, 50, 60, 75, 90, 105, 120, 150, 180, 240, 300,
]

export function directionOf(technique: Technique, category: Category | undefined): Direction {
  return technique.direction ?? category?.defaultDirection ?? 'none'
}

/** Converts techniques from the time when "two sides" and "Mawate" were separate checkboxes. */
export function upgradeCatalog(value: unknown): unknown {
  if (!isObject(value) || !Array.isArray(value.techniques)) return value
  return {
    ...value,
    techniques: value.techniques.map((t: unknown) => {
      if (!isObject(t) || !('twoSided' in t || 'mawate' in t)) return t
      const { twoSided, mawate, ...rest } = t
      return { ...rest, ...(mawate ? { direction: 'mawate' } : twoSided ? { direction: 'twoSided' } : {}) }
    }),
  }
}

/** Techniques of a category up to and including the given belt. */
export function eligibleTechniques(catalog: Catalog, categoryId: string, beltId: string): Technique[] {
  const rank = new Map(catalog.belts.map((b, i) => [b.id, i]))
  const max = rank.get(beltId) ?? -1
  return catalog.techniques.filter((t) => t.categoryId === categoryId && (rank.get(t.beltId) ?? Infinity) <= max)
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null
}

/** Checks a loaded or edited catalog. Returns German messages, empty when it is valid. */
export function catalogProblems(value: unknown): string[] {
  if (!isObject(value) || value.version !== 1) return ['Unbekanntes Datenformat.']
  const { belts, categories, techniques } = value
  if (![belts, categories, techniques].every((l) => Array.isArray(l) && l.every(isObject))) {
    return ['Unbekanntes Datenformat.']
  }
  const c = value as unknown as Catalog
  const problems: string[] = []
  const inRange = (n: unknown, min: number, max: number) => typeof n === 'number' && n >= min && n <= max
  const label = (x: { name: unknown }) => (typeof x.name === 'string' && x.name.trim()) || 'Ohne Namen'

  for (const list of [c.belts, c.categories, c.techniques]) {
    const ids = list.map((x) => x.id)
    if (ids.some((id) => typeof id !== 'string' || !id) || new Set(ids).size !== ids.length) {
      problems.push('Fehlende oder doppelte ID.')
    }
    if (list.some((x) => typeof x.name !== 'string' || !x.name.trim())) problems.push('Es fehlt ein Name.')
  }
  const isColor = (v: unknown) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)
  for (const x of c.belts) {
    if (!isColor(x.color) || (x.color2 !== undefined && !isColor(x.color2))) problems.push(`${label(x)}: Farbe ist ungültig.`)
  }
  const isDirection = (v: unknown) => v === undefined || (typeof v === 'string' && Object.hasOwn(DIRECTIONS, v))
  for (const x of c.categories) {
    if (!isDirection(x.defaultDirection)) problems.push(`${label(x)}: Richtung ist ungültig.`)
    if (!Number.isInteger(x.repetitions) || !inRange(x.repetitions, 1, 99)) {
      problems.push(`${label(x)}: Wiederholungen müssen zwischen 1 und 99 liegen.`)
    }
    if (!inRange(x.repeatProbability, 0, MAX_REPEAT)) problems.push(`${label(x)}: Wahrscheinlichkeit ist ungültig.`)
    if (!inRange(x.pauseSeconds, 0, 60)) problems.push(`${label(x)}: Pause muss zwischen 0 und 60 Sekunden liegen.`)
  }
  for (const x of c.techniques) {
    if (!isDirection(x.direction)) problems.push(`${label(x)}: Richtung ist ungültig.`)
    if (!inRange(x.seconds, 0.5, 600)) problems.push(`${label(x)}: Dauer ist ungültig.`)
    if (x.spoken !== undefined && typeof x.spoken !== 'string') problems.push(`${label(x)}: Aussprache ist ungültig.`)
    if (!c.categories.some((y) => y.id === x.categoryId)) problems.push(`${label(x)}: Kategorie fehlt.`)
    if (!c.belts.some((y) => y.id === x.beltId)) problems.push(`${label(x)}: Gürtel fehlt.`)
  }
  return [...new Set(problems)]
}
