import { loadSpeed, saveSpeed } from './speed'

beforeEach(() => localStorage.clear())

describe('playback speed', () => {
  it('is normal when nothing is stored', () => {
    expect(loadSpeed()).toBe(1)
  })

  it('is remembered', () => {
    saveSpeed(0.75)
    expect(loadSpeed()).toBe(0.75)
  })

  it('ignores a speed that is not offered', () => {
    localStorage.setItem('playback-speed', '9')
    expect(loadSpeed()).toBe(1)
  })
})
