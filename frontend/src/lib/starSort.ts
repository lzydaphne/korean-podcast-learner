import { LEVELS } from '../types/video'
import type { Level } from '../types/video'

export type StarSort = 'newest' | 'oldest' | 'count' | 'level' | 'forgotten'

export const STAR_SORTS: { value: StarSort; label: string }[] = [
  { value: 'newest', label: '最近加星號' },
  { value: 'oldest', label: '最早加星號' },
  { value: 'count', label: '依出現次數' },
  { value: 'level', label: '依難度' },
  { value: 'forgotten', label: '依忘記次數' },
]

const KEY = 'star-sort'

export function loadStarSort(): StarSort {
  try {
    const stored = localStorage.getItem(KEY)
    return STAR_SORTS.find(({ value }) => value === stored)?.value ?? 'newest'
  } catch {
    return 'newest'
  }
}

export function saveStarSort(sort: StarSort) {
  try {
    localStorage.setItem(KEY, sort)
  } catch {
    // Private browsing can refuse storage. The order still changes.
  }
}

interface Card {
  id: string
  level: Level
  count: number
}

/**
 * The cards that are in `stars`, which holds the star added last at its end.
 * Cards that compare equal go by their star, the latest first.
 */
export function sortStarred<T extends Card>(
  cards: T[],
  stars: ReadonlySet<string>,
  sort: StarSort,
  forgotten: ReadonlyMap<string, number> = new Map(),
): T[] {
  const byId = new Map(cards.map((card) => [card.id, card]))
  const oldest = [...stars].flatMap((id) => byId.get(id) ?? [])
  if (sort === 'oldest') {
    return oldest
  }
  const newest = oldest.reverse()
  if (sort === 'count') {
    return newest.sort((a, b) => b.count - a.count)
  }
  if (sort === 'forgotten') {
    const times = ({ id }: T) => forgotten.get(id) ?? 0
    return newest.sort((a, b) => times(b) - times(a))
  }
  if (sort === 'level') {
    // Hardest first, as in the word list of a video.
    return newest.sort(
      (a, b) => LEVELS.indexOf(b.level) - LEVELS.indexOf(a.level),
    )
  }
  return newest
}
