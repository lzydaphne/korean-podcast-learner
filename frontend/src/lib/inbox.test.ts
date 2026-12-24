import { inboxMessage } from './inbox'

const status = {
  playlist: 'PL1',
  title: '韓文',
  waiting: 0,
  limit: 5,
  limit_reached: false,
  error: '',
  skipped: [],
}

describe('inboxMessage', () => {
  it('tells idle from waiting', () => {
    expect(inboxMessage(status)).toBe('沒有等待中的影片。')
    expect(inboxMessage({ ...status, waiting: 2 })).toContain('2 部')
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
