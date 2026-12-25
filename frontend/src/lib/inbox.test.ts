import { inboxChecked, inboxMessage, videoState } from './inbox'
import type { PlaylistVideo } from './inbox'

const video: PlaylistVideo = {
  id: 'a', title: '영상', url: 'https://youtu.be/a', state: 'ready', error: '',
}

const status = {
  playlist: 'PL1',
  title: '韓文',
  waiting: 0,
  limit: 5,
  limit_reached: false,
  error: '',
  checked_at: 1,
  videos: [video],
}

describe('inboxMessage', () => {
  it('tells idle from waiting', () => {
    expect(inboxMessage(status)).toBe('沒有等待中的影片。')
    expect(inboxMessage({ ...status, waiting: 2 })).toContain('2 部')
  })

  it('does not call it quiet when an analysis failed', () => {
    const failed: PlaylistVideo = { ...video, state: 'failed', error: '額度' }
    expect(inboxMessage({ ...status, videos: [video, failed] })).toBe(
      '有 1 部分析失敗，不會自動重試。',
    )
    expect(videoState(failed)).toBe('分析失敗：額度')
  })

  it('explains why waiting videos do not start', () => {
    const limited = { ...status, waiting: 3, limit_reached: true }
    expect(inboxMessage(limited)).toBe(
      '今天已自動處理 5 部，其餘 3 部明天繼續。',
    )
  })

  it('puts a failure first', () => {
    expect(inboxMessage({ ...status, waiting: 3, error: '讀不到' })).toBe(
      '讀不到',
    )
  })
})

describe('inboxChecked', () => {
  it('tells how many videos the playlist had, so that one can be missed', () => {
    expect(inboxChecked(status)).toMatch(/^\d\d:\d\d 檢查時，清單裡有 1 部影片。$/)
    expect(inboxChecked({ ...status, checked_at: 0 })).toBe(
      '還沒讀到清單的內容。',
    )
  })
})
