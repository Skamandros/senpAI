export interface Belt {
  id: string
  name: string
  /** As #rrggbb. */
  color: string
  /** Second colour of a two-coloured belt. */
  color2?: string
  /** What an exam asks for besides the techniques, as text with the simple structure from structuredText.ts. */
  requirements?: string
  /** For entries that only group techniques. The exam requirements leave them out. */
  noExam?: boolean
}

/** What follows after the full count. A technique has only one of these. */
export const DIRECTIONS = {
  none: 'Keine',
  twoSided: 'Zwei Seiten',
  mawate: 'Mawate',
  zenshinKotai: 'Zenshin-Kotai',
} as const
export type Direction = keyof typeof DIRECTIONS

export const CATEGORY_TYPES = {
  normal: 'Einzelübung',
  partner: 'Festgelegte Partnerübung',
  free: 'Freie Partnerübung',
  kata: 'Kata',
} as const
export type CategoryType = keyof typeof CATEGORY_TYPES

/** In which order two partners practise both sides of an attack. */
export const PARTNER_ORDERS = {
  sides: 'Erst beide Seiten, dann Partnerwechsel',
  partners: 'Partnerwechsel nach jeder Seite',
  alternating: 'Seitenwechsel nach jedem Angriff',
} as const
export type PartnerOrder = keyof typeof PARTNER_ORDERS
const DEFAULT_ORDER_CHANCES: Record<PartnerOrder, number> = { sides: 34, partners: 33, alternating: 33 }

export interface Category {
  id: string
  name: string
  /** Hiragana for the voice, if the name does not lead to the right pronunciation. */
  spoken?: string
  /** Without it, that is 'normal'. */
  type?: CategoryType
  /** For partner exercises: how likely a session uses each order, in percent. Without it, all are about equally likely. */
  orderChances?: Record<PartnerOrder, number>
  /** Repetitions per side and direction in one set. 1 means "no counting". Ignored for Kata and free partner exercises, which have one. */
  repetitions: number
  /** For single exercises: practise each technique for about this long, instead of a fixed number of repetitions. */
  targetSeconds?: number
  /** Suggested chance (0 to MAX_REPEAT) that another set of the same technique follows. */
  repeatProbability: number
  /** Time to get ready between the announcement and "Hajime". */
  pauseSeconds: number
  /** For techniques without an own direction. Without it, that is 'none'. */
  defaultDirection?: Direction
  /** The easier category that this one replaces in exams, from the first belt with a technique of this one. */
  buildsOn?: string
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
  /** The easier technique that this one replaces, for belts that include both. It has the same category and a lower belt. */
  buildsOn?: string
  /** German advice. A session can speak a random one before each set. */
  hints?: string[]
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
  0.5, 0.75, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 6, 7, 8, 9, 10, 12, 15, 20, 25, 30, 40, 50, 60, 75, 90, 105, 120, 150, 180, 240, 300,
]

export function orderChances(category: Category): Record<PartnerOrder, number> {
  return category.orderChances ?? DEFAULT_ORDER_CHANCES
}

/** In percent, without the tiny errors of adding decimals. */
export function sumOfChances(chances: Record<PartnerOrder, number>): number {
  const sum = (Object.keys(PARTNER_ORDERS) as PartnerOrder[]).reduce((total, order) => total + chances[order], 0)
  return Math.round(sum * 100) / 100
}

/** Picks the order for one training session, with `random` from 0 to below 1. */
export function pickOrder(category: Category, random: number): PartnerOrder {
  const chances = (Object.entries(orderChances(category)) as [PartnerOrder, number][]).filter(([, chance]) => chance > 0)
  let rest = random * chances.reduce((sum, [, chance]) => sum + chance, 0)
  for (const [order, chance] of chances) {
    rest -= chance
    if (rest < 0) return order
  }
  return chances.at(-1)?.[0] ?? 'sides'
}

export const MAX_COUNT = 99
/** Extra time after the first counts, to get into the technique. */
export const LEAD_IN = [1.5, 1.25]
const LEAD_IN_EXTRA = LEAD_IN.reduce((sum, factor) => sum + factor - 1, 0)

/** Only single exercises can have a target time instead of a fixed number of repetitions. */
export function hasTargetTime(category: Category): boolean {
  return category.targetSeconds !== undefined && hasDirection(category)
}

/**
 * How far one count goes. Partners who change sides after each attack count both sides together. With a target
 * time, it is the number that comes closest to it, including both sides or directions. `pace` stretches repetitions,
 * so a slower speed means fewer of them.
 */
export function countOf(category: Category, technique: Technique, order?: PartnerOrder, pace = 1): number {
  if (category.type === 'kata' || category.type === 'free') return 1
  if (hasTargetTime(category)) {
    const turns = directionOf(technique, category) === 'none' ? 1 : 2
    const fitting = category.targetSeconds! / turns / (technique.seconds * pace)
    const count = Math.max(2, Math.round(fitting - LEAD_IN_EXTRA))
    // A single repetition has no lead-in.
    if (Math.abs(1 - fitting) < Math.abs(count + LEAD_IN_EXTRA - fitting)) return 1
    return Math.min(MAX_COUNT, count)
  }
  return category.type === 'partner' && order === 'alternating' ? category.repetitions * 2 : category.repetitions
}

/** The highest number that a session of this category can need, at the fastest speed. */
export function highestCount(category: Category, techniques: Technique[]): number {
  const order = orderChances(category).alternating > 0 ? 'alternating' : undefined
  return Math.max(0, ...techniques.filter((t) => t.categoryId === category.id).map((t) => countOf(category, t, order)))
}

/** Partners greet each other at the start and the end of the session. */
export function hasPartner(category: Category): boolean {
  return category.type === 'partner' || category.type === 'free'
}

/** Partner exercises and Kata have their own sequence, so the direction does not apply to them. */
export function hasDirection(category: Category | undefined): boolean {
  return !category?.type || category.type === 'normal'
}

export function directionOf(technique: Technique, category: Category | undefined): Direction {
  if (!hasDirection(category)) return 'none'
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

/** Techniques of a category up to and including the given belt, without those that a harder one of them builds on. */
export function eligibleTechniques(catalog: Catalog, categoryId: string, beltId: string): Technique[] {
  const rank = new Map(catalog.belts.map((b, i) => [b.id, i]))
  const max = rank.get(beltId) ?? -1
  const all = catalog.techniques.filter((t) => t.categoryId === categoryId && (rank.get(t.beltId) ?? Infinity) <= max)
  // Harder techniques have a higher belt, so the links between the included ones have no gaps.
  const replaced = new Set(all.map((t) => t.buildsOn))
  return all.filter((t) => !replaced.has(t.id))
}

/** Techniques and categories can both build on an easier one of their kind. */
interface Link {
  id: string
  buildsOn?: string
}

/** Everything easier that this item builds on, from the hardest to the easiest. Ends where an invalid chain runs in circles. */
export function easierOnes<T extends Link>(list: T[], item: T): T[] {
  const byId = new Map(list.map((x) => [x.id, x]))
  const chain = new Set<T>()
  let next = byId.get(item.buildsOn ?? '')
  while (next && !chain.has(next)) {
    chain.add(next)
    next = byId.get(next.buildsOn ?? '')
  }
  return [...chain]
}

/** The lowest belt with a technique of the category. */
export function firstBelt({ belts, techniques }: Catalog, categoryId: string): Belt | undefined {
  const used = new Set(techniques.filter((t) => t.categoryId === categoryId).map((t) => t.beltId))
  return belts.find((b) => used.has(b.id))
}

/**
 * Categories that an exam for the belt covers. One that others build on drops out as soon as one of those has a
 * technique for the belt, even if a category between them has none yet.
 */
export function examCategories(catalog: Catalog, beltId: string): Category[] {
  const { belts, categories } = catalog
  const reached = new Set(belts.slice(0, belts.findIndex((b) => b.id === beltId) + 1))
  const replaced = new Set(
    categories
      .filter((c) => {
        const first = firstBelt(catalog, c.id)
        return first && reached.has(first)
      })
      .flatMap((c) => easierOnes(categories, c)),
  )
  return categories.filter((c) => !replaced.has(c))
}

/** Categories that this one can build on: all others that do not build on it themselves. */
export function possibleBaseCategories(categories: Category[], category: Category): Category[] {
  return categories.filter((c) => c !== category && !easierOnes(categories, c).includes(category))
}

/** Techniques that this one can build on: same category and a lower belt. Sorted from the lowest belt to the highest. */
export function possibleBases({ belts, techniques }: Catalog, technique: Technique): Technique[] {
  const rank = new Map(belts.map((b, i) => [b.id, i]))
  const rankOf = (t: Technique) => rank.get(t.beltId) ?? 0
  return techniques
    .filter((t) => t.categoryId === technique.categoryId && rankOf(t) < rankOf(technique))
    .sort((a, b) => rankOf(a) - rankOf(b))
}

/**
 * Moves a technique to another place among those of the same category and belt. They only swap the places they
 * already have in the list, so nothing else changes its order.
 */
export function moveTechnique(techniques: Technique[], id: string, to: number): Technique[] {
  const moved = techniques.find((t) => t.id === id)
  if (!moved) return techniques
  const inGroup = (t: Technique) => t.categoryId === moved.categoryId && t.beltId === moved.beltId
  const group = techniques.filter((t) => inGroup(t) && t !== moved)
  group.splice(to, 0, moved)
  let next = 0
  return techniques.map((t) => (inGroup(t) ? group[next++] : t))
}

/** Takes an item out of its chain, for example before deleting it. Harder ones then build on the next easier one. */
export function unlink<T extends Link>(list: T[], id: string): T[] {
  const base = list.find((x) => x.id === id)?.buildsOn
  return list.map((x) => (x.id === id ? { ...x, buildsOn: undefined } : x.buildsOn === id ? { ...x, buildsOn: base } : x))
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
    if (x.requirements !== undefined && typeof x.requirements !== 'string') problems.push(`${label(x)}: Weitere Anforderungen sind ungültig.`)
    if (x.noExam !== undefined && typeof x.noExam !== 'boolean') problems.push(`${label(x)}: Angabe zur Prüfung ist ungültig.`)
  }
  const isDirection = (v: unknown) => v === undefined || (typeof v === 'string' && Object.hasOwn(DIRECTIONS, v))
  for (const x of c.categories) {
    if (!isDirection(x.defaultDirection)) problems.push(`${label(x)}: Richtung ist ungültig.`)
    if (!Number.isInteger(x.repetitions) || !inRange(x.repetitions, 1, 99)) {
      problems.push(`${label(x)}: Wiederholungen müssen zwischen 1 und 99 liegen.`)
    }
    if (x.targetSeconds !== undefined && !inRange(x.targetSeconds, 5, 600)) {
      problems.push(`${label(x)}: Zeit pro Technik muss zwischen 5 und 600 Sekunden liegen.`)
    }
    if (x.type !== undefined && !(typeof x.type === 'string' && Object.hasOwn(CATEGORY_TYPES, x.type))) {
      problems.push(`${label(x)}: Art ist ungültig.`)
    }
    const chances: unknown = x.orderChances === undefined ? DEFAULT_ORDER_CHANCES : x.orderChances
    if (
      !isObject(chances) ||
      !(Object.keys(PARTNER_ORDERS) as PartnerOrder[]).every((order) => inRange(chances[order], 0, 100)) ||
      sumOfChances(chances as Record<PartnerOrder, number>) !== 100
    ) {
      problems.push(`${label(x)}: Die Wahrscheinlichkeiten der Reihenfolgen müssen zusammen 100 % ergeben.`)
    } else if (x.type === 'partner' && (chances.alternating as number) > 0 && (x.repetitions as number) * 2 > MAX_COUNT) problems.push(`${label(x)}: Bei Seitenwechsel nach jedem Angriff sind höchstens 49 Wiederholungen möglich.`)
    if (x.spoken !== undefined && typeof x.spoken !== 'string') problems.push(`${label(x)}: Aussprache ist ungültig.`)
    if (x.buildsOn !== undefined) {
      if (!c.categories.some((y) => y.id === x.buildsOn)) problems.push(`${label(x)}: Die einfachere Kategorie fehlt.`)
      else if (easierOnes(c.categories, x).includes(x)) problems.push(`${label(x)}: Die Kategorie baut auf sich selbst auf.`)
    }
    if (!inRange(x.repeatProbability, 0, MAX_REPEAT)) problems.push(`${label(x)}: Wahrscheinlichkeit ist ungültig.`)
    if (!inRange(x.pauseSeconds, 0, 60)) problems.push(`${label(x)}: Pause muss zwischen 0 und 60 Sekunden liegen.`)
  }
  for (const x of c.techniques) {
    if (!isDirection(x.direction)) problems.push(`${label(x)}: Richtung ist ungültig.`)
    if (!inRange(x.seconds, 0.5, 600)) problems.push(`${label(x)}: Dauer ist ungültig.`)
    if (x.spoken !== undefined && typeof x.spoken !== 'string') problems.push(`${label(x)}: Aussprache ist ungültig.`)
    if (x.hints !== undefined && !(Array.isArray(x.hints) && x.hints.every((h) => typeof h === 'string'))) {
      problems.push(`${label(x)}: Tipps sind ungültig.`)
    } else if (x.hints?.some((h) => !h.trim())) problems.push(`${label(x)}: Ein Tipp ist leer.`)
    if (!c.categories.some((y) => y.id === x.categoryId)) problems.push(`${label(x)}: Kategorie fehlt.`)
    if (!c.belts.some((y) => y.id === x.beltId)) problems.push(`${label(x)}: Gürtel fehlt.`)
    if (x.buildsOn === undefined) continue
    const base = c.techniques.find((y) => y.id === x.buildsOn)
    const rankOf = (t: Technique) => c.belts.findIndex((b) => b.id === t.beltId)
    if (!base || base.categoryId !== x.categoryId) {
      problems.push(`${label(x)}: Die einfachere Technik fehlt in dieser Kategorie.`)
    } else if (rankOf(base) >= rankOf(x)) {
      problems.push(`${label(x)}: Der Gürtel muss höher sein als bei ${label(base)}, worauf die Technik aufbaut.`)
    }
  }
  return [...new Set(problems)]
}
