import { FORGOTTEN_GRAMMAR, FORGOTTEN_WORDS } from './forgotten'
import { HARU_URL } from './site'
import { importOldStars, STARRED_SENTENCES } from './stars'
import { readSet, replaceSet, subscribe } from './storedSet'

/**
 * Keeps the starred cards and sentences the same on all devices, in the Haru account.
 * Haru hands this site a key for the stars and for adding cards, never its
 * session, and the key reads no cards. The stars also stay in the browser, so that they work without a connection.
 */

/** The starred cards: words by id, grammar by `grammarKey`. */
export const STARRED_WORDS = 'starred-words'
export const STARRED_GRAMMAR = 'starred-grammar'
const LISTS = [
  STARRED_WORDS,
  STARRED_GRAMMAR,
  STARRED_SENTENCES,
  FORGOTTEN_WORDS,
  FORGOTTEN_GRAMMAR,
]

/** When each star was last changed; negative when it was taken off. */
export type StarTimes = Record<string, Record<string, number>>

const TOKEN = 'haru-stars-token'
const CODE = 'haru-stars-code'
const TIMES = 'star-times'
const RETURN = '#haru-stars='
export const SYNC_URL = `${HARU_URL}.netlify/functions/podcast-stars`
/** Waits for more changes before it sends them. */
const SETTLE_MS = 1500
const RETRY_MS = [3000, 10_000, 30_000]
/** Browsers refuse a larger request from a page that is closing. */
const CLOSING_BYTES = 60_000

/** The latest change of each star wins; at the same moment a star stays. */
export function mergeTimes(a: StarTimes, b: StarTimes): StarTimes {
  const merged: StarTimes = {}
  for (const lists of [a, b]) {
    for (const [name, items] of Object.entries(lists)) {
      const target = new Map(Object.entries(merged[name] ?? {}))
      for (const [id, at] of Object.entries(items)) {
        const old = target.get(id) ?? 0
        if (Math.abs(at) > Math.abs(old) || (at === -old && at > 0)) {
          target.set(id, at)
        }
      }
      merged[name] = Object.fromEntries(target)
    }
  }
  return merged
}

/** Add the changes of one list that `times` does not have yet. */
export function noteChanges(
  times: Record<string, number>,
  stars: ReadonlySet<string>,
  now: number,
): Record<string, number> {
  const noted = new Map(Object.entries(times))
  // A device with a slow clock must still be able to change a star.
  const after = (id: string) =>
    Math.max(now, Math.abs(noted.get(id) ?? 0) + 1)
  for (const id of stars) {
    if (!((noted.get(id) ?? 0) > 0)) {
      noted.set(id, after(id))
    }
  }
  for (const [id, at] of [...noted]) {
    if (at > 0 && !stars.has(id)) {
      noted.set(id, -after(id))
    }
  }
  return Object.fromEntries(noted)
}

export type SyncState = 'off' | 'syncing' | 'synced' | 'waiting' | 'expired'

let state: SyncState = 'off'
const listeners = new Set<() => void>()

function setState(next: SyncState) {
  state = next
  listeners.forEach((listener) => listener())
}

export const syncState = () => state

export function subscribeSync(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function readTimes(): StarTimes {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(TIMES) ?? '{}')
    return value && typeof value === 'object' ? (value as StarTimes) : {}
  } catch {
    return {}
  }
}

/** Record the changes since the last look. True when there were any. */
function note(): boolean {
  const times = readTimes()
  const noted: StarTimes = {}
  for (const name of LISTS) {
    noted[name] = noteChanges(times[name] ?? {}, readSet(name), Date.now())
  }
  const text = JSON.stringify(noted)
  if (text === localStorage.getItem(TIMES)) {
    return false
  }
  localStorage.setItem(TIMES, text)
  return true
}

/** Show the stars of all devices, with the changes made here meanwhile. */
function apply(remote: StarTimes) {
  note()
  const merged = mergeTimes(readTimes(), remote)
  const kept: StarTimes = {}
  for (const name of LISTS) {
    kept[name] = merged[name] ?? {}
  }
  // First the times: the changed sets then hold nothing new to note.
  localStorage.setItem(TIMES, JSON.stringify(kept))
  for (const name of LISTS) {
    // In the order they were added, which the page of the stars can show.
    const stars = Object.entries(kept[name])
      .filter(([, at]) => at > 0)
      .sort(([, a], [, b]) => a - b)
    replaceSet(
      name,
      stars.map(([id]) => id),
    )
  }
}

let timer: ReturnType<typeof setTimeout> | undefined
let running = false
/** Changed again while a request was under way. */
let again = false
let failures = 0

function plan(wait: number) {
  clearTimeout(timer)
  timer = setTimeout(() => void sync(), wait)
}

async function sync(): Promise<void> {
  const token = localStorage.getItem(TOKEN)
  if (!token) {
    return
  }
  if (running) {
    again = true
    return
  }
  clearTimeout(timer)
  running = true
  again = false
  note()
  if (state !== 'synced') {
    setState('syncing')
  }
  const body = JSON.stringify({ lists: readTimes() })
  let next: SyncState = 'waiting'
  try {
    const response = await fetch(`${SYNC_URL}?mode=sync`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body,
      keepalive: body.length * 3 < CLOSING_BYTES,
    })
    if (response.status === 401) {
      next = 'expired'
    } else if (response.ok) {
      const { lists } = (await response.json()) as { lists: StarTimes }
      // The viewer may have disconnected meanwhile.
      if (localStorage.getItem(TOKEN) === token) {
        apply(lists)
      }
      next = 'synced'
    }
  } catch {
    // No connection. The stars stay here and go out later.
  }
  running = false
  if (localStorage.getItem(TOKEN) !== token) {
    return
  }
  setState(next)
  if (next === 'waiting') {
    plan(RETRY_MS[Math.min(failures++, RETRY_MS.length - 1)])
  } else if (next === 'synced') {
    failures = 0
    if (again) {
      plan(0)
    }
  }
}

/** The key of the Haru account, once this browser is connected. */
export const haruKey = () => localStorage.getItem(TOKEN)

/**
 * Open Haru, which sends the viewer back to `path` with a key. It asks for a
 * sign-in when there is none, and confirms only a copy on a private address.
 */
export function connectHaru(path: string) {
  // Not randomUUID: a page from another computer at home has no HTTPS.
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  const code = [...bytes].map((byte) => byte.toString(16)).join('').padEnd(16, '0')
  localStorage.setItem(CODE, code)
  const request = {
    back: `${location.origin}${path}`,
    state: code,
  }
  location.href = `${HARU_URL}#podcast=${encodeURIComponent(
    JSON.stringify(request),
  )}`
}

export const connectStars = () =>
  connectHaru(`${import.meta.env.BASE_URL}stars`)

/** Stop on this device. The stars stay here and in the account. */
export function disconnectStars() {
  const token = localStorage.getItem(TOKEN)
  localStorage.removeItem(TOKEN)
  localStorage.removeItem(TIMES)
  clearTimeout(timer)
  setState('off')
  if (token) {
    fetch(`${SYNC_URL}?mode=disconnect`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => {
      // The key is gone here, so nothing uses it any more.
    })
  }
}

/** Take the key that Haru put after the #, if this site asked for it. */
function receiveKey() {
  if (!location.hash.startsWith(RETURN)) {
    return
  }
  const [token, code] = location.hash.slice(RETURN.length).split('.')
  history.replaceState(
    history.state,
    '',
    location.pathname + location.search,
  )
  if (token && code && code === localStorage.getItem(CODE)) {
    localStorage.setItem(TOKEN, token)
  }
  localStorage.removeItem(CODE)
}

/** Call once, before the app renders. */
export function startStarSync() {
  try {
    importOldStars()
  } catch {
    // The old stars stay where they are, for the next start.
  }
  try {
    receiveKey()
    if (localStorage.getItem(TOKEN)) {
      setState('syncing')
    }
  } catch {
    return // Without storage there is nothing to keep in step.
  }
  subscribe(() => {
    if (localStorage.getItem(TOKEN) && note()) {
      again = true
      plan(SETTLE_MS)
    }
  })
  document.addEventListener('visibilitychange', () => {
    // Shown: fetch the changes of other devices. Hidden: send ours now.
    void sync()
  })
  window.addEventListener('online', () => void sync())
  void sync()
}
