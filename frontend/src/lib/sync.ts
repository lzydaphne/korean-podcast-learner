export interface SyncResult {
  /** Commits that came from GitHub. */
  pulled: number
  /** Commits that went to GitHub. */
  pushed: number
  /** Videos that appeared or disappeared on this computer. */
  added: number
  removed: number
}

/** Describe what a sync did, in Chinese. */
export function syncMessage(result: SyncResult): string {
  const parts = []
  if (result.added > 0) {
    parts.push(`新增 ${result.added} 部影片`)
  }
  if (result.removed > 0) {
    parts.push(`移除 ${result.removed} 部影片`)
  }
  if (result.pushed > 0) {
    parts.push('已上傳這台電腦的影片')
  }
  if (parts.length === 0) {
    return result.pulled > 0 ? '同步完成。' : '同步完成，已經是最新的了。'
  }
  return `同步完成：${parts.join('，')}。`
}
