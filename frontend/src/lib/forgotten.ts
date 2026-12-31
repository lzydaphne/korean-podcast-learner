import { changeSet, readSet } from './storedSet'

/**
 * How often the viewer met a word or a pattern and had forgotten it. Each time
 * is an item `<id>|<moment>` of a set that syncs like the stars, so that times
 * noted on two devices add up. Haru reads the same items. The id is that of
 * the star: a word id, or the `grammarKey` of a pattern.
 */
export const FORGOTTEN_WORDS = 'forgotten-words'
export const FORGOTTEN_GRAMMAR = 'forgotten-grammar'

const idOf = (item: string) => item.slice(0, item.lastIndexOf('|'))

/** How often each word or pattern was forgotten, by its id. */
export function countForgotten(
  items: ReadonlySet<string>,
): ReadonlyMap<string, number> {
  const counts = new Map<string, number>()
  for (const item of items) {
    const id = idOf(item)
    counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  return counts
}

/** Note one more time. The result undoes exactly this one. */
export function noteForgotten(
  list: string,
  id: string,
  now = Date.now(),
): () => void {
  const items = readSet(list)
  let moment = now
  while (items.has(`${id}|${moment.toString(36)}`)) {
    moment += 1
  }
  const item = `${id}|${moment.toString(36)}`
  changeSet(list, item, true)
  return () => changeSet(list, item, false)
}
