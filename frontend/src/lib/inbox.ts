export interface SkippedVideo {
  id: string
  title: string
  url: string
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
