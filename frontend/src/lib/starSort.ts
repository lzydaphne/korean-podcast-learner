import { LEVELS } from '../types/video'
import type { Level } from '../types/video'

export type StarSort = 'newest' | 'oldest' | 'count' | 'level' | 'name'

export const STAR_SORTS: { value: StarSort; label: string }[] = [
  { value: 'newest', label: '最近加星號' },
  { value: 'oldest', label: '最早加星號' },
  { value: 'count', label: '依出現次數' },
  { value: 'level', label: '依難度' },
  { value: 'name', label: '依韓文字母' },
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
  name: (card: T) => string,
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
  if (sort === 'level') {
    // Hardest first, as in the word list of a video.
    return newest.sort(
      (a, b) => LEVELS.indexOf(b.level) - LEVELS.indexOf(a.level),
    )
  }
  if (sort === 'name') {
    return newest.sort((a, b) => name(a).localeCompare(name(b), 'ko'))
  }
  return newest
}
