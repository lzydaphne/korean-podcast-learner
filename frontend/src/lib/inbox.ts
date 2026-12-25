export interface PlaylistVideo {
  id: string
  title: string
  url: string
  /**
   * `missing` was handled before but is not on this computer. `skipped`
   * cannot be analyzed, and `waiting` is next. The others are the status of
   * the video in the app.
   */
  state:
    | 'ready'
    | 'queued'
    | 'processing'
    | 'failed'
    | 'missing'
    | 'skipped'
    | 'waiting'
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
  /** When the playlist was last read, in seconds since 1970, or 0. */
  checked_at: number
  /** The videos that it had then, in its order. */
  videos: PlaylistVideo[]
}

/** Describe what the inbox is doing, in Chinese. */
export function inboxMessage(status: InboxStatus): string {
  if (status.error) {
    return status.error
  }
  if (status.waiting === 0) {
    const failed = status.videos.filter(({ state }) => state === 'failed')
    return failed.length
      ? `有 ${failed.length} 部分析失敗，不會自動重試。`
      : '沒有等待中的影片。'
  }
  if (status.limit_reached) {
    return `今天已自動處理 ${status.limit} 部，其餘 ${status.waiting} 部明天繼續。`
  }
  return `還有 ${status.waiting} 部影片在等待，會一部一部處理。`
}

/** Tell what the last look at the playlist found, in Chinese. */
export function inboxChecked(status: InboxStatus): string {
  if (!status.checked_at) {
    return '還沒讀到清單的內容。'
  }
  const time = new Date(status.checked_at * 1000).toLocaleTimeString('zh-TW', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  return `${time} 檢查時，清單裡有 ${status.videos.length} 部影片。`
}

/** Say what became of a video of the playlist, in Chinese. */
export function videoState({ state, error }: PlaylistVideo): string {
  switch (state) {
    case 'ready':
      return '已分析'
    case 'queued':
    case 'processing':
      return '分析中'
    case 'failed':
      return `分析失敗：${error}`
    case 'missing':
      return '以前刪除或取消過，或在另一台電腦分析過（先按「同步」）'
    case 'skipped':
      return `不能分析：${error}`
    case 'waiting':
      return error ? `等待重試：${error}` : '等待中'
  }
}
