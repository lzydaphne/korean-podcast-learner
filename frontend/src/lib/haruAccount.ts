import type { HaruCard } from './haru'
import { connectHaru, haruKey, SYNC_URL } from './starSync'

/**
 * Saves cards straight to the Haru account, with the key of the stars. The
 * viewer stays on the page; Haru takes the cards the next time it is open.
 * Without a key, one trip to Haru gets it, and the cards are saved on return.
 * Needs Haru 1.35.
 */

const PENDING = 'haru-pending-cards'
/** Cards of a connection that was given up must not turn up much later. */
const PENDING_MS = 60 * 60 * 1000
/** The most cards that Haru takes at once. */
const BATCH_CARDS = 100
const TIMEOUT_MS = 15_000

/** Lists of cards that Haru each takes at once. */
export function cardBatches(cards: HaruCard[]): HaruCard[][] {
  const batches = []
  for (let start = 0; start < cards.length; start += BATCH_CARDS) {
    batches.push(cards.slice(start, start + BATCH_CARDS))
  }
  return batches
}

/** False when Haru no longer knows the key. */
async function send(cards: HaruCard[], key: string): Promise<boolean> {
  for (const batch of cardBatches(cards)) {
    let response: Response
    try {
      response = await fetch(`${SYNC_URL}?mode=add`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ cards: batch }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
    } catch {
      throw new Error('連不上 Haru，請確認網路後再按一次。')
    }
    if (response.status === 401) {
      return false
    }
    if (!response.ok) {
      const reply = (await response.json().catch(() => null)) as {
        error?: string
      } | null
      throw new Error(reply?.error ?? '暫時無法收藏，請再按一次。')
    }
  }
  return true
}

/**
 * Save the cards. False when the page leaves for Haru to connect first;
 * `sendPending` then saves them.
 */
export async function addToHaru(cards: HaruCard[]): Promise<boolean> {
  const key = haruKey()
  if (key && (await send(cards, key))) {
    return true
  }
  localStorage.setItem(PENDING, JSON.stringify({ at: Date.now(), cards }))
  connectHaru(location.pathname + location.search)
  return false
}

export interface Notice {
  text: string
  failed: boolean
}

let notice: Notice | null = null
const listeners = new Set<() => void>()

export const currentNotice = () => notice

export function subscribeNotice(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function showNotice(next: Notice | null) {
  notice = next
  listeners.forEach((listener) => listener())
}

/** Save the cards that waited for the connection. Call it once at the start. */
export async function sendPending(): Promise<void> {
  try {
    const text = localStorage.getItem(PENDING)
    const key = haruKey()
    if (!text || !key) {
      return
    }
    localStorage.removeItem(PENDING)
    const { at, cards } = JSON.parse(text) as { at: number; cards: HaruCard[] }
    if (Date.now() - at > PENDING_MS) {
      return
    }
    if (!(await send(cards, key))) {
      throw new Error('沒有連上 Haru，請再按一次收藏。')
    }
    showNotice({
      text: '已收藏到 Haru。之後按收藏會直接存，不用再離開。',
      failed: false,
    })
  } catch (error) {
    showNotice({
      text: error instanceof Error ? error.message : '收藏失敗，請再按一次。',
      failed: true,
    })
  }
}
