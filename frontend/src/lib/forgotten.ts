import { changeSet, readSet } from './storedSet'

/**
 * How often the viewer met a word and had forgotten it. Each time is an item
 * `<word id>|<moment>` of a set that syncs like the stars, so that times
 * noted on two devices add up. Haru reads the same items.
 */
export const FORGOTTEN_WORDS = 'forgotten-words'

const wordOf = (item: string) => item.slice(0, item.lastIndexOf('|'))

/** How often each word was forgotten, by its id. */
export function countForgotten(
  items: ReadonlySet<string>,
): ReadonlyMap<string, number> {
  const counts = new Map<string, number>()
  for (const item of items) {
    const word = wordOf(item)
    counts.set(word, (counts.get(word) ?? 0) + 1)
  }
  return counts
}

/** Note one more time. The result undoes exactly this one. */
export function noteForgotten(word: string, now = Date.now()): () => void {
  const items = readSet(FORGOTTEN_WORDS)
  let moment = now
  while (items.has(`${word}|${moment.toString(36)}`)) {
    moment += 1
  }
  const item = `${word}|${moment.toString(36)}`
  changeSet(FORGOTTEN_WORDS, item, true)
  return () => changeSet(FORGOTTEN_WORDS, item, false)
}
