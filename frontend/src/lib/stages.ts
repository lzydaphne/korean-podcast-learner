import type { VideoMeta } from '../types/video'

const STAGES: Record<string, string> = {
  queued: '排隊中',
  metadata: '取得影片資訊',
  video: '下載影片到本機',
  subtitles: '下載韓文字幕',
  audio: '下載音訊',
  transcribe: '本機語音辨識中（Whisper）',
  screen: '讀取畫面上的韓文字幕',
  proofread: '校對韓文逐字稿',
  analyze: '翻譯並整理單字與文法',
  done: '完成',
}

export function isActive(meta: Pick<VideoMeta, 'status'>): boolean {
  return meta.status === 'queued' || meta.status === 'processing'
}

/** Ask before a video is deleted, or cancelled when it is not done. */
export function deleteQuestion(
  meta: Pick<VideoMeta, 'status' | 'title' | 'url'>,
): string {
  const name = meta.title || meta.url
  return isActive(meta)
    ? `不要分析「${name}」了嗎？它會從清單移除。`
    : `確定要刪除「${name}」嗎？`
}

/** Whether the stage reports how far along it is. */
export function hasProgress(meta: Pick<VideoMeta, 'stage'>): boolean {
  return ['video', 'screen', 'proofread', 'analyze'].includes(meta.stage)
}

/** Describe what the backend is doing with a video, in Chinese. */
export function stageLabel(meta: Pick<VideoMeta, 'stage' | 'progress'>) {
  const label = STAGES[meta.stage] ?? '處理中'
  if (hasProgress(meta)) {
    return `${label}（${Math.round(meta.progress * 100)}%）`
  }
  return label
}
