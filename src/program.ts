import { eligibleTechniques, examCategories, hasPartner, pickOrder, type Catalog } from './model'
import type { Block } from './session'

export interface ProgramChoice {
  beltId: string
  /** How many of the techniques of earlier belts are practised, in percent. */
  completeness: number
  /** With an odd number of people, someone would have no partner. */
  odd: boolean
}

/** Random numbers from 0 to below 1, by id. They stay the same while the user changes the options. */
export type Draw = Record<string, number>

export function drawProgram({ categories, techniques }: Catalog): Draw {
  return Object.fromEntries([...categories, ...techniques].map(({ id }) => [id, Math.random()]))
}

export interface Program {
  blocks: Block[]
  /** Techniques that are new for the belt. */
  fresh: number
  /** Techniques of earlier belts, chosen and in total. */
  earlier: number
  earlierTotal: number
}

/** All categories of the exam in their order: everything new for the belt, and a random part of what earlier belts need. */
export function buildProgram(catalog: Catalog, { beltId, completeness, odd }: ProgramChoice, draw: Draw): Program {
  const rank = new Map(catalog.belts.map((b, i) => [b.id, i]))
  const result: Program = { blocks: [], fresh: 0, earlier: 0, earlierTotal: 0 }
  for (const category of examCategories(catalog, beltId)) {
    if (odd && hasPartner(category)) continue
    const all = eligibleTechniques(catalog, category.id, beltId)
    const earlier = all.filter((t) => t.beltId !== beltId).sort((a, b) => (draw[a.id] ?? 0) - (draw[b.id] ?? 0))
    // Rounded up, so that no category is left out unless only new techniques are wanted.
    const chosen = new Set(earlier.slice(0, Math.ceil((earlier.length * completeness) / 100)))
    result.fresh += all.length - earlier.length
    result.earlier += chosen.size
    result.earlierTotal += earlier.length
    const techniques = all
      .filter((t) => t.beltId === beltId || chosen.has(t))
      .sort((a, b) => (rank.get(a.beltId) ?? 0) - (rank.get(b.beltId) ?? 0))
    if (techniques.length === 0) continue
    result.blocks.push({ category, techniques, order: category.type === 'partner' ? pickOrder(category, draw[category.id] ?? 0) : undefined })
  }
  return result
}
