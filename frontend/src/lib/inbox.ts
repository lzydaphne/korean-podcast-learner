export interface PlaylistVideo {
  id: string
  title: string
  url: string
}

export interface SkippedVideo extends PlaylistVideo {
  error: string
}

export interface InboxStatus {
  /** Empty when no playlist is connected. */
  playlist: string
  title: string
  /** Videos of the playlist that are not submitted yet. */
  waiting: number
  /** How many videos a day are analyzed without being asked. */
  limit: number
  limit_reached: boolean
  error: string
  skipped: SkippedVideo[]
  /** Videos in the playlist when it was last read; null before that. */
  total: number | null
  /** When that was, in seconds since 1970. */
  checked_at: number
  /** Handled before, but not on this computer: deleted, or not synced. */
  missing: PlaylistVideo[]
}

/** Describe what the inbox is doing, in Chinese. */
export function inboxMessage(status: InboxStatus): string {
  if (status.error) {
    return status.error
  }
  if (status.waiting === 0) {
    return '沒有等待中的影片。'
  }
  if (status.limit_reached) {
    return `今天已自動處理 ${status.limit} 部，其餘 ${status.waiting} 部明天繼續。`
  }
  return `還有 ${status.waiting} 部影片在等待，會一部一部處理。`
}

/** Tell what the last look at the playlist found, in Chinese. */
export function inboxChecked(status: InboxStatus): string {
  if (status.total === null) {
    return '還沒讀到清單的內容。'
  }
  const time = new Date(status.checked_at * 1000).toLocaleTimeString('zh-TW', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  return `${time} 檢查時，清單裡有 ${status.total} 部影片。`
}
