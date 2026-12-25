/** A set of strings in localStorage that components can subscribe to. */

type Listener = () => void

const cache = new Map<string, ReadonlySet<string>>()
const listeners = new Set<Listener>()

function parse(stored: string | null): ReadonlySet<string> {
  try {
    const items: unknown = JSON.parse(stored ?? '[]')
    return new Set(
      Array.isArray(items)
        ? items.filter((item) => typeof item === 'string')
        : [],
    )
  } catch {
    return new Set()
  }
}

/** The same object until the set changes, as React needs. */
export function readSet(key: string): ReadonlySet<string> {
  let items = cache.get(key)
  if (!items) {
    try {
      items = parse(localStorage.getItem(key))
    } catch {
      items = new Set<string>()
    }
    cache.set(key, items)
  }
  return items
}

export function changeSet(key: string, item: string, present: boolean) {
  let stored: ReadonlySet<string>
  try {
    // Another tab may have written since the last read.
    stored = parse(localStorage.getItem(key))
  } catch {
    stored = readSet(key)
  }
  const items = new Set(stored)
  if (present) {
    items.add(item)
  } else {
    items.delete(item)
  }
  cache.set(key, items)
  try {
    localStorage.setItem(key, JSON.stringify([...items]))
  } catch {
    // Private browsing can refuse storage. It works until a reload.
  }
  listeners.forEach((listener) => listener())
}

/** Replace the whole set and its order, as when other devices changed it. */
export function replaceSet(key: string, items: Iterable<string>) {
  const next = new Set(items)
  const old = readSet(key)
  const order = [...old]
  if (
    next.size === old.size &&
    [...next].every((item, index) => item === order[index])
  ) {
    return
  }
  cache.set(key, next)
  localStorage.setItem(key, JSON.stringify([...next]))
  listeners.forEach((listener) => listener())
}

function onStorage(event: StorageEvent) {
  if (event.key === null) {
    cache.clear()
  } else {
    cache.delete(event.key)
  }
  listeners.forEach((listener) => listener())
}

export function subscribe(listener: Listener): () => void {
  if (listeners.size === 0) {
    window.addEventListener('storage', onStorage)
    // Changes made while nothing listened are not in the cache.
    cache.clear()
  }
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      window.removeEventListener('storage', onStorage)
    }
  }
}
