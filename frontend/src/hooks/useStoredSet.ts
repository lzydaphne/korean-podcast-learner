import { useCallback, useSyncExternalStore } from 'react'
import { changeSet, readSet, subscribe } from '../lib/storedSet'

/** The words marked as known. Their ids are the same in every video. */
export const KNOWN_WORDS = 'known-words'

/** The starred cards: words by id, grammar by `grammarKey`. */
export const STARRED_WORDS = 'starred-words'
export const STARRED_GRAMMAR = 'starred-grammar'

/** A set that survives a reload and is shared by all components. */
export function useStoredSet(key: string) {
  const items = useSyncExternalStore(subscribe, () => readSet(key))
  const change = useCallback(
    (item: string, present: boolean) => changeSet(key, item, present),
    [key],
  )
  return [items, change] as const
}
