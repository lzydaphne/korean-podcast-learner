import { useEffect, useSyncExternalStore } from 'react'
import {
  currentNotice,
  showNotice,
  subscribeNotice,
} from '../lib/haruAccount'

const NOTE_MS = 6000

/** Tells what became of the card that waited for the connection to Haru. */
export default function HaruNotice() {
  const notice = useSyncExternalStore(subscribeNotice, currentNotice)

  useEffect(() => {
    if (notice) {
      const timer = setTimeout(() => showNotice(null), NOTE_MS)
      return () => clearTimeout(timer)
    }
  }, [notice])

  return notice ? (
    <p
      role="status"
      className={`fixed inset-x-4 top-4 z-50 mx-auto w-fit max-w-sm rounded-xl px-4 py-3 text-sm shadow-lg ${
        notice.failed ? 'bg-red-600 text-white' : 'bg-ink text-paper'
      }`}
    >
      {notice.text}
    </p>
  ) : null
}
