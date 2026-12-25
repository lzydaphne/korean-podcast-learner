import { useSyncExternalStore } from 'react'
import type { SyncState } from '../lib/starSync'
import {
  connectStars,
  disconnectStars,
  subscribeSync,
  syncState,
} from '../lib/starSync'

const TEXT: Record<SyncState, string> = {
  off: '星號目前只存在這個瀏覽器。連接 Haru 之後，手機和電腦會有一樣的星號。',
  syncing: '星號同步中…',
  synced: '星號已同步。其他裝置打開這個網站時會更新。',
  waiting: '星號暫時無法同步，先存在這裡，稍後會自動重試。',
  expired: '和 Haru 的連接已失效。星號都還在，請重新連接。',
}

/** Connects this browser to Haru, and tells whether the stars are saved. */
export default function StarSync() {
  const state = useSyncExternalStore(subscribeSync, syncState)
  const connected = state !== 'off' && state !== 'expired'
  return (
    <section className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted">
      <p role="status" className="min-w-0 flex-1 basis-60">
        {TEXT[state]}
      </p>
      <button
        type="button"
        className={`min-h-11 rounded-xl px-4 font-semibold ${
          connected ? 'hover:bg-line' : 'bg-fill text-white'
        }`}
        onClick={connected ? disconnectStars : connectStars}
      >
        {connected ? '停止同步' : '連接 Haru'}
      </button>
    </section>
  )
}
