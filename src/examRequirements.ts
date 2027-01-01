import { eligibleTechniques, examCategories, type Catalog, type Category, type Technique } from './model'

export interface CategoryRequirements {
  category: Category
  /** No earlier belt has a technique of this category. */
  isNew: boolean
  /** Techniques that are new for the belt. */
  fresh: Technique[]
  /** Techniques of earlier belts, from the lowest belt to the highest. */
  earlier: Technique[]
}

/** What an exam for the belt can ask for, by category. As in training, harder variants replace the easier ones, and the same goes for categories. */
export function examRequirements(catalog: Catalog, beltId: string): CategoryRequirements[] {
  const rank = new Map(catalog.belts.map((b, i) => [b.id, i]))
  const rankOf = (t: Technique) => rank.get(t.beltId) ?? 0
  return examCategories(catalog, beltId)
    .map((category) => {
      const all = eligibleTechniques(catalog, category.id, beltId)
      return {
        category,
        // Every link leads to a lower belt, so a new technique that replaces others belongs to a known category.
        isNew: all.every((t) => t.beltId === beltId && !t.buildsOn),
        fresh: all.filter((t) => t.beltId === beltId),
        earlier: all.filter((t) => t.beltId !== beltId).sort((a, b) => rankOf(a) - rankOf(b)),
      }
    })
    .filter(({ fresh, earlier }) => fresh.length + earlier.length > 0)
}
