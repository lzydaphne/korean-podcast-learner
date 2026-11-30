import { syncMessage } from './sync'

const nothing = { pulled: 0, pushed: 0, added: 0, removed: 0 }

describe('syncMessage', () => {
  it('says when there was nothing to do', () => {
    expect(syncMessage(nothing)).toBe('同步完成，已經是最新的了。')
  })

  it('lists the videos that came, went, and were sent', () => {
    expect(
      syncMessage({ pulled: 2, pushed: 1, added: 2, removed: 1 }),
    ).toBe('同步完成：新增 2 部影片，移除 1 部影片，已上傳這台電腦的影片。')
  })

  it('does not claim new videos for a pull of other changes', () => {
    expect(syncMessage({ ...nothing, pulled: 1 })).toBe('同步完成。')
  })
})
